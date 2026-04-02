import Foundation

// MARK: - DrumKind

private enum DrumKind {
    case kick
    case snare
    case hihatClosed
    case hihatOpen
    case clap
    case tom
    case cymbal
    case ride
    case other
}

// MARK: - SampleSource

struct SampleSource {
    let rootFrequency: Double
    let data: [Float]
    let loopStart: Int
    let loopEnd: Int
    let oneShot: Bool
}

// MARK: - AudioRenderer

final class AudioRenderer {

    static let sampleRate = 44_100

    // Lazy-initialized sample sources keyed by SampleProfile.
    private lazy var sampleSources: [SampleProfile: SampleSource] = {
        var map = [SampleProfile: SampleSource]()
        for profile in SampleProfile.allCases {
            map[profile] = AudioRenderer.createSampleSource(profile: profile)
        }
        return map
    }()

    // MARK: - Public render entry point

    /// Renders a full RenderPlan into mono 16-bit PCM data (matching Android ShortArray).
    func renderPcm(renderPlan: RenderPlan) -> [Int16] {
        if renderPlan.tracks.isEmpty { return [] }
        let ticksPerSecond = Double(renderPlan.bpm) * Double(renderPlan.ppq) / 60.0
        if ticksPerSecond <= 0.0 { return [] }

        var lastTick: Int64 = 0
        for renderedTrack in renderPlan.tracks {
            for note in renderedTrack.notes {
                let endTick = note.startTick + note.durationTick
                if endTick > lastTick { lastTick = endTick }
            }
        }
        if lastTick <= 0 { return [] }

        let totalSeconds = Double(lastTick) / ticksPerSecond
        let totalSamples = max(Int(totalSeconds * Double(AudioRenderer.sampleRate)), 1)
        var mix = [Float](repeating: 0, count: totalSamples)

        for renderedTrack in renderPlan.tracks {
            let preset = InstrumentCatalog.byId(renderedTrack.track.instrument)
            let sampleSource: SampleSource? = {
                if let profile = preset.sampleProfile {
                    return sampleSources[profile]
                }
                return nil
            }()
            let amp = min(max(renderedTrack.track.volume, 0), 1) * 0.22 * preset.gain
            if amp <= 0 { continue }
            let humanizeEnabled = renderedTrack.track.humanizeEnabled
            let humanizeAmount = min(max(renderedTrack.track.humanizeAmount, 0), 1)

            for note in renderedTrack.notes {
                let startSeconds = Double(note.startTick) / ticksPerSecond
                let durationSeconds = Double(note.durationTick) / ticksPerSecond
                let baseStartSample = max(Int(startSeconds * Double(AudioRenderer.sampleRate)), 0)
                let durationSamples = max(Int(durationSeconds * Double(AudioRenderer.sampleRate)), 1)

                var startSample = baseStartSample
                var frequency = AudioRenderer.midiToFrequency(midi: note.pitch)
                var attackMs = Double(preset.attackMs)
                var releaseMs = Double(preset.releaseMs)
                var velocityGain = Float(min(max(note.velocity, 1), 127)) / 127.0
                let noteSeed = Double(
                    note.pitch * 31
                    + baseStartSample
                    + renderedTrack.track.channel * 997
                    + renderedTrack.track.instrument * 131
                )

                if humanizeEnabled && humanizeAmount > 0 {
                    let timingRangeMs = 2.0 + 16.0 * Double(humanizeAmount)
                    let startJitterMs = timingRangeMs * AudioRenderer.randomSigned(seed: noteSeed, salt: 1.0)
                    let startSampleJitter = Int(Double(AudioRenderer.sampleRate) * (startJitterMs / 1000.0))
                    startSample = max(baseStartSample + startSampleJitter, 0)

                    let velocityScale = 1.0 + 0.18 * Double(humanizeAmount) * AudioRenderer.randomSigned(seed: noteSeed, salt: 2.0)
                    velocityGain = min(max(velocityGain * Float(velocityScale), 0.08), 1.5)

                    if !preset.drumLike {
                        let centsRange = 3.0 + 9.0 * Double(humanizeAmount)
                        let centsJitter = centsRange * AudioRenderer.randomSigned(seed: noteSeed, salt: 3.0)
                        frequency *= pow(2.0, centsJitter / 1200.0)
                    }

                    let attackScale = 1.0 + 0.35 * Double(humanizeAmount) * AudioRenderer.randomSigned(seed: noteSeed, salt: 4.0)
                    let releaseScale = 1.0 + 0.35 * Double(humanizeAmount) * AudioRenderer.randomSigned(seed: noteSeed, salt: 5.0)
                    attackMs = max(attackMs * attackScale, 1.0)
                    releaseMs = max(releaseMs * releaseScale, 1.0)
                }

                if startSample >= mix.count { continue }
                let attackSamples = max(Int(Double(AudioRenderer.sampleRate) * (attackMs / 1000.0)), 1)
                let releaseSamples = max(Int(Double(AudioRenderer.sampleRate) * (releaseMs / 1000.0)), 1)
                let playbackRate = AudioRenderer.samplePlaybackRate(
                    source: sampleSource,
                    preset: preset,
                    frequency: frequency,
                    midi: note.pitch
                )

                var i = 0
                while i < durationSamples {
                    let index = startSample + i
                    if index >= mix.count { break }

                    let envelope: Float
                    if i < attackSamples {
                        envelope = Float(i) / Float(attackSamples)
                    } else if i > durationSamples - releaseSamples {
                        envelope = Float(max(durationSamples - i, 0)) / Float(releaseSamples)
                    } else {
                        envelope = 1.0
                    }

                    let time = Double(i) / Double(AudioRenderer.sampleRate)
                    let voiceValue = AudioRenderer.renderVoiceSample(
                        preset: preset,
                        sampleSource: sampleSource,
                        playbackRate: playbackRate,
                        frequency: frequency,
                        timeSeconds: time,
                        sampleIndex: i,
                        seed: noteSeed,
                        midi: note.pitch
                    )
                    let value = Float(voiceValue) * amp * envelope * velocityGain
                    mix[index] += value
                    i += 1
                }
            }
        }

        // Normalize
        var peak: Float = 1e-6
        for sample in mix {
            let absSample = abs(sample)
            if absSample > peak { peak = absSample }
        }
        let normalize: Float = peak > 0.92 ? 0.92 / peak : 1.0

        var result = [Int16](repeating: 0, count: mix.count)
        for idx in 0 ..< mix.count {
            let scaled = Int(mix[idx] * normalize * Float(Int16.max))
            result[idx] = Int16(clamping: min(max(scaled, Int(Int16.min)), Int(Int16.max)))
        }
        return result
    }

    // MARK: - Voice sample dispatch

    private static func renderVoiceSample(
        preset: InstrumentPreset,
        sampleSource: SampleSource?,
        playbackRate: Double,
        frequency: Double,
        timeSeconds: Double,
        sampleIndex: Int,
        seed: Double,
        midi: Int
    ) -> Double {
        if preset.drumLike {
            return drumWaveSample(
                midi: midi,
                timeSeconds: timeSeconds,
                sampleIndex: sampleIndex,
                seed: seed,
                profile: preset.sampleProfile
            )
        }
        if let source = sampleSource {
            return sampleValueAt(source: source, rawPosition: Double(sampleIndex) * playbackRate)
        }
        return waveformSample(
            voice: preset.voice,
            frequency: frequency,
            timeSeconds: timeSeconds,
            sampleIndex: sampleIndex,
            seed: seed
        )
    }

    // MARK: - Sample playback rate

    private static func samplePlaybackRate(
        source: SampleSource?,
        preset: InstrumentPreset,
        frequency: Double,
        midi: Int
    ) -> Double {
        guard let source = source else { return 1.0 }
        if !preset.drumLike {
            return min(max(frequency / source.rootFrequency, 0.2), 5.0)
        }
        let pitchOffset = Double(midi - 60) / 48.0
        return min(max(1.0 + pitchOffset, 0.65), 1.35)
    }

    // MARK: - Sample value with looping

    private static func sampleValueAt(source: SampleSource, rawPosition: Double) -> Double {
        if source.data.isEmpty || rawPosition < 0.0 { return 0.0 }
        let position: Double
        if source.oneShot {
            if rawPosition >= Double(source.data.count - 1) { return 0.0 }
            position = rawPosition
        } else {
            let loopStart = min(max(source.loopStart, 0), source.data.count - 1)
            let loopEnd = min(max(source.loopEnd, loopStart + 1), source.data.count)
            if rawPosition < Double(loopEnd) {
                position = rawPosition
            } else {
                let loopLength = max(Double(loopEnd - loopStart), 1.0)
                position = Double(loopStart) + (rawPosition - Double(loopStart)).truncatingRemainder(dividingBy: loopLength)
            }
        }
        return linearSampleAt(samples: source.data, position: position)
    }

    private static func linearSampleAt(samples: [Float], position: Double) -> Double {
        let index0 = min(max(Int(position), 0), samples.count - 1)
        let index1 = min(index0 + 1, samples.count - 1)
        let frac = min(max(position - Double(index0), 0.0), 1.0)
        return Double(samples[index0]) * (1.0 - frac) + Double(samples[index1]) * frac
    }

    // MARK: - Waveform synthesis (7 voices)

    private static func waveformSample(
        voice: SynthVoice,
        frequency: Double,
        timeSeconds: Double,
        sampleIndex: Int,
        seed: Double
    ) -> Double {
        let phase = 2.0 * Double.pi * frequency * timeSeconds
        switch voice {
        case .sine:
            return sin(phase)

        case .triangle:
            return (2.0 / Double.pi) * asin(sin(phase))

        case .square:
            return sin(phase) >= 0.0 ? 1.0 : -1.0

        case .saw:
            let cycle = phase / (2.0 * Double.pi)
            return 2.0 * (cycle - floor(cycle + 0.5))

        case .bell:
            let base = sin(phase)
            let over2 = 0.45 * sin(2.0 * phase)
            let over3 = 0.25 * sin(3.0 * phase)
            return base + over2 + over3

        case .bass:
            let sub = sin(phase * 0.5)
            let body = sin(phase)
            let upper = 0.15 * sin(2.0 * phase)
            return 0.6 * body + 0.3 * sub + upper

        case .noise:
            let noise = sin((Double(sampleIndex) + 1.0 + seed) * 12.9898) * 0.8
            let body = sin(phase * 0.5) * 0.2
            return noise + body
        }
    }

    // MARK: - Drum synthesis (9 drum kinds)

    private static func drumWaveSample(
        midi: Int,
        timeSeconds: Double,
        sampleIndex: Int,
        seed: Double,
        profile: SampleProfile?
    ) -> Double {
        if timeSeconds < 0.0 { return 0.0 }
        let kind = drumKindForMidi(midi: midi)
        let electro = profile == .drumElectro
        let noise = randomSigned(seed: Double(sampleIndex) + seed, salt: Double(midi) + 0.37)

        switch kind {
        case .kick:
            let baseFreq = electro ? 58.0 : 48.0
            let startFreq = electro ? 190.0 : 150.0
            let sweep = startFreq * exp(-timeSeconds * 28.0) + baseFreq
            let phase = 2.0 * Double.pi * sweep * timeSeconds
            let body = sin(phase) * exp(-timeSeconds * 8.5)
            let click = noise * exp(-timeSeconds * 120.0) * (electro ? 0.22 : 0.14)
            return min(max(body + click, -1.0), 1.0)

        case .snare:
            let decay = exp(-timeSeconds * (electro ? 18.0 : 14.0))
            let snap = exp(-timeSeconds * 90.0)
            let toneFreq = electro ? 240.0 : 180.0
            let tone = sin(2.0 * Double.pi * toneFreq * timeSeconds) * exp(-timeSeconds * 24.0) * 0.14
            return min(max((noise * 0.82 * decay) + (tone + noise * 0.15) * snap, -1.0), 1.0)

        case .hihatClosed:
            let decay = exp(-timeSeconds * (electro ? 58.0 : 46.0))
            let metal = (
                sin(2.0 * Double.pi * 6200.0 * timeSeconds)
                + 0.7 * sin(2.0 * Double.pi * 8400.0 * timeSeconds)
                + 0.45 * sin(2.0 * Double.pi * 10200.0 * timeSeconds)
            ) / 2.15
            return min(max((noise * 0.7 + metal * 0.3) * decay, -1.0), 1.0)

        case .hihatOpen:
            let decay = exp(-timeSeconds * (electro ? 16.0 : 12.0))
            let metal = (
                sin(2.0 * Double.pi * 5300.0 * timeSeconds)
                + 0.8 * sin(2.0 * Double.pi * 7600.0 * timeSeconds)
                + 0.5 * sin(2.0 * Double.pi * 9700.0 * timeSeconds)
            ) / 2.3
            return min(max((noise * 0.68 + metal * 0.32) * decay, -1.0), 1.0)

        case .clap:
            let burstA = exp(-pow((timeSeconds - 0.0) * 90.0, 2.0))
            let burstB = exp(-pow((timeSeconds - 0.02) * 90.0, 2.0))
            let burstC = exp(-pow((timeSeconds - 0.04) * 90.0, 2.0))
            let env = (burstA + 0.9 * burstB + 0.75 * burstC) * exp(-timeSeconds * 9.0)
            return min(max(noise * env, -1.0), 1.0)

        case .tom:
            let base = min(max(midiToFrequency(midi: midi), 70.0), 240.0)
            let freq = base + (electro ? 44.0 : 26.0) * exp(-timeSeconds * 16.0)
            let tone = sin(2.0 * Double.pi * freq * timeSeconds) * exp(-timeSeconds * 7.2)
            let strike = noise * exp(-timeSeconds * 35.0) * 0.18
            return min(max(tone + strike, -1.0), 1.0)

        case .cymbal, .ride, .other:
            let decay = exp(-timeSeconds * (kind == .ride ? 7.5 : 11.0))
            let metal = (
                sin(2.0 * Double.pi * 4200.0 * timeSeconds)
                + 0.8 * sin(2.0 * Double.pi * 6400.0 * timeSeconds)
                + 0.55 * sin(2.0 * Double.pi * 9100.0 * timeSeconds)
            ) / 2.35
            return min(max((noise * 0.62 + metal * 0.38) * decay, -1.0), 1.0)
        }
    }

    // MARK: - Drum kind MIDI mapping

    private static func drumKindForMidi(midi: Int) -> DrumKind {
        switch midi {
        case 35, 36:             return .kick
        case 37, 38, 40:        return .snare
        case 39:                 return .clap
        case 41, 43, 45, 47, 48, 50: return .tom
        case 42, 44:            return .hihatClosed
        case 46:                return .hihatOpen
        case 49, 52, 55, 57:   return .cymbal
        case 51, 53, 59:       return .ride
        default:                return .other
        }
    }

    // MARK: - Sample source creation

    private static func createSampleSource(profile: SampleProfile) -> SampleSource {
        let rootMidi: Int
        switch profile {
        case .bass, .synthBass:
            rootMidi = 40
        case .drumAcoustic, .drumElectro:
            rootMidi = 48
        default:
            rootMidi = 60
        }
        let oneShot = profile == .drumAcoustic || profile == .drumElectro
        let durationSeconds: Double
        switch profile {
        case .pad:
            durationSeconds = 2.4
        case .strings, .violin:
            durationSeconds = 2.0
        case .brass:
            durationSeconds = 1.6
        case .drumAcoustic, .drumElectro:
            durationSeconds = 0.45
        default:
            durationSeconds = 1.2
        }
        let rootFrequency = midiToFrequency(midi: rootMidi)
        let totalSamples = max(Int(Double(sampleRate) * durationSeconds), 1024)
        var data = [Float](repeating: 0, count: totalSamples)

        let profileOrdinal = profile.ordinal

        for i in 0 ..< totalSamples {
            let t = Double(i) / Double(sampleRate)
            let phase = 2.0 * Double.pi * rootFrequency * t
            let noise = randomSigned(seed: Double(i), salt: Double(profileOrdinal) + 0.7)

            let harmonic: Double
            switch profile {
            case .piano:
                harmonic = 0.78 * sin(phase) + 0.32 * sin(2.01 * phase) + 0.16 * sin(3.02 * phase)
            case .guitar:
                harmonic = 0.84 * sin(phase) + 0.24 * sin(2.0 * phase) + 0.12 * sin(5.0 * phase)
            case .strings:
                harmonic = 0.62 * sin(phase) + 0.28 * sin(2.0 * phase) + 0.22 * sin(3.0 * phase)
            case .bass:
                harmonic = 0.72 * sin(phase * 0.5) + 0.54 * sin(phase) + 0.15 * sin(2.0 * phase)
            case .lead:
                harmonic = 0.7 * sin(phase) + 0.28 * sin(2.0 * phase) + 0.2 * sin(4.0 * phase)
            case .flute:
                harmonic = 0.9 * sin(phase) + 0.12 * sin(2.0 * phase) + 0.05 * noise
            case .ep:
                harmonic = 0.74 * sin(phase) + 0.34 * sin(2.0 * phase) + 0.2 * sin(3.0 * phase)
            case .pad:
                harmonic = 0.5 * sin(phase) + 0.35 * sin(2.0 * phase) + 0.25 * sin(3.0 * phase + 0.7)
            case .brass:
                harmonic = 0.68 * sin(phase) + 0.38 * sin(2.0 * phase) + 0.26 * sin(3.0 * phase)
            case .violin:
                harmonic = 0.66 * sin(phase) + 0.34 * sin(2.0 * phase) + 0.17 * sin(4.0 * phase)
            case .xylophone:
                harmonic = 0.72 * sin(phase) + 0.4 * sin(3.0 * phase) + 0.2 * sin(5.0 * phase)
            case .pluck:
                harmonic = 0.8 * sin(phase) + 0.3 * sin(2.0 * phase) + 0.1 * noise
            case .synthBass:
                harmonic = 0.72 * sin(phase * 0.5) + 0.45 * sin(phase) + 0.22 * sin(2.0 * phase)
            case .drumAcoustic:
                harmonic = 0.9 * noise + 0.28 * sin(phase * 0.25)
            case .drumElectro:
                harmonic = 0.78 * noise + 0.4 * sin(phase * 0.33)
            }

            let envelope: Double
            switch profile {
            case .drumAcoustic, .drumElectro:
                let decay = exp(-t * 14.0)
                envelope = min(max(decay * (1.0 + 0.2 * sin(t * 90.0)), 0.0), 1.0)
            case .pad, .strings, .violin:
                let attack = min(max(t / 0.2, 0.0), 1.0)
                let hold = 1.0 - (t / durationSeconds) * 0.35
                envelope = min(max(attack * hold, 0.0), 1.0)
            default:
                let attack = min(max(t / 0.04, 0.0), 1.0)
                let decay = exp(-t * 2.6)
                envelope = min(max(attack * decay, 0.0), 1.0)
            }

            data[i] = Float(harmonic * envelope)
        }

        // Normalize sample data to [-1, 1]
        var peak: Float = 1e-6
        for sample in data {
            let absSample = abs(sample)
            if absSample > peak { peak = absSample }
        }
        if peak > 0 {
            for i in 0 ..< data.count {
                data[i] /= peak
            }
        }

        let loopStart = Int(Double(totalSamples) * 0.35)
        let loopEnd = max(Int(Double(totalSamples) * 0.9), loopStart + 1)
        return SampleSource(
            rootFrequency: rootFrequency,
            data: data,
            loopStart: loopStart,
            loopEnd: loopEnd,
            oneShot: oneShot
        )
    }

    // MARK: - Utility: MIDI to frequency

    static func midiToFrequency(midi: Int) -> Double {
        440.0 * pow(2.0, Double(midi - 69) / 12.0)
    }

    // MARK: - Utility: deterministic pseudo-random [-1, 1]

    static func randomSigned(seed: Double, salt: Double) -> Double {
        sin((seed + salt * 78.233) * 12.9898 + salt * 43758.5453)
    }

    // MARK: - Utility: PCM Int16 array to little-endian bytes (for WAV export)

    static func shortArrayToLittleEndianBytes(samples: [Int16]) -> Data {
        var data = Data(capacity: samples.count * 2)
        for sample in samples {
            var le = sample.littleEndian
            data.append(Data(bytes: &le, count: 2))
        }
        return data
    }
}

// MARK: - SampleProfile ordinal helper

extension SampleProfile {

    /// Returns the declaration order index, matching Android's enum ordinal.
    var ordinal: Int {
        switch self {
        case .piano:        return 0
        case .guitar:       return 1
        case .strings:      return 2
        case .bass:         return 3
        case .lead:         return 4
        case .flute:        return 5
        case .ep:           return 6
        case .pad:          return 7
        case .brass:        return 8
        case .violin:       return 9
        case .xylophone:    return 10
        case .pluck:        return 11
        case .synthBass:    return 12
        case .drumAcoustic: return 13
        case .drumElectro:  return 14
        }
    }
}

