import Foundation

// MARK: - HummingTranscriptionResult

struct HummingTranscriptionResult {
    let notationText: String
    let noteCount: Int
}

// MARK: - HummingNotationTranscriber

final class HummingNotationTranscriber {

    // MARK: - Public

    func transcribeToNotation(
        capture: HummingCapture,
        bpm: Int,
        effectiveTransposeSemitone: Int
    ) -> HummingTranscriptionResult? {
        let samples = capture.samples
        guard !samples.isEmpty else { return nil }

        // Step 1: Normalize Int16 -> Float
        let normalized = samples.map { Float($0) / 32768.0 }

        let frameSize = 2048
        let hopSize = 256
        guard normalized.count >= frameSize else { return nil }

        // Step 2: Frame-wise YIN pitch detection
        let detector = YinPitchDetector(sampleRate: capture.sampleRate)
        let rmsGate = 0.012
        var framePitches = [Int?]()
        var frameStart = 0
        while frameStart + frameSize <= normalized.count {
            let frame = Array(normalized[frameStart..<(frameStart + frameSize)])
            let rms = computeRms(frame)
            if rms < rmsGate {
                framePitches.append(nil)
            } else {
                let hz = detector.detectPitchHz(frame: frame)
                let midi = hz.map { Int(hzToMidi($0).rounded()) }
                framePitches.append(midi)
            }
            frameStart += hopSize
        }

        // Step 3: Median smooth
        let smoothed = medianSmooth(framePitches, radius: 2)

        // Step 4: Build pitch events
        let events = buildEvents(smoothed, hopSize: hopSize, sampleRate: capture.sampleRate)
        guard !events.isEmpty else { return nil }

        // Step 5-8: Quantize and generate notation
        let beatsPerSecond = Double(min(max(bpm, 40), 220)) / 60.0
        let quantizeStepBeat = 0.25
        var notationTokens = [String]()
        var cursorBeat = 0.0
        var noteCount = 0

        for event in events {
            let startBeatRaw = event.startSec * beatsPerSecond
            let endBeatRaw = event.endSec * beatsPerSecond
            let startBeat = max(quantize(startBeatRaw, step: quantizeStepBeat), cursorBeat)
            var endBeat = max(quantize(endBeatRaw, step: quantizeStepBeat), startBeat + quantizeStepBeat)

            if endBeat <= startBeat {
                endBeat = startBeat + quantizeStepBeat
            }

            // Insert rest gap
            let gapBeat = max(startBeat - cursorBeat, 0.0)
            if gapBeat > 1e-6 {
                notationTokens += splitDuration(gapBeat).map { durationToToken(baseToken: "0", beat: $0) }
            }

            // Note
            let noteDuration = max(endBeat - startBeat, quantizeStepBeat)
            let mappedMidi = event.midi - effectiveTransposeSemitone
            let noteBase = midiToNotationBase(mappedMidi)
            let parts = splitDuration(noteDuration)
            if !parts.isEmpty {
                let chained = parts.map { durationToToken(baseToken: noteBase, beat: $0) }.joined(separator: " + ")
                notationTokens.append(chained)
                noteCount += 1
            }

            cursorBeat = endBeat
        }

        // Step 8: Trim leading/trailing rests
        trimEdgeRests(&notationTokens)
        guard !notationTokens.isEmpty else { return nil }

        let notation = notationTokens.joined(separator: " ").trimmingCharacters(in: .whitespaces)
        guard !notation.isEmpty else { return nil }

        return HummingTranscriptionResult(
            notationText: notation,
            noteCount: noteCount
        )
    }

    // MARK: - Internal types

    private struct PitchEvent {
        let midi: Int
        let startSec: Double
        let endSec: Double
    }

    // MARK: - RMS

    private func computeRms(_ frame: [Float]) -> Double {
        var sum = 0.0
        for value in frame {
            sum += Double(value) * Double(value)
        }
        return (sum / Double(max(frame.count, 1))).squareRoot()
    }

    // MARK: - Hz to MIDI

    private func hzToMidi(_ hz: Double) -> Double {
        return 69.0 + 12.0 * (log(hz / 440.0) / log(2.0))
    }

    // MARK: - Median smooth

    private func medianSmooth(_ input: [Int?], radius: Int) -> [Int?] {
        guard !input.isEmpty else { return input }
        return input.indices.map { index in
            guard let current = input[index] else { return nil }
            var window = [Int]()
            let start = max(index - radius, 0)
            let end = min(index + radius, input.count - 1)
            for i in start...end {
                if let v = input[i] {
                    window.append(v)
                }
            }
            if window.isEmpty { return current }
            let sorted = window.sorted()
            return sorted[sorted.count / 2]
        }
    }

    // MARK: - Build events

    private func buildEvents(
        _ framePitches: [Int?],
        hopSize: Int,
        sampleRate: Int
    ) -> [PitchEvent] {
        guard !framePitches.isEmpty else { return [] }
        var events = [PitchEvent]()

        var index = 0
        while index < framePitches.count {
            guard let current = framePitches[index] else {
                index += 1
                continue
            }

            let start = index
            var midiVotes = [current]
            index += 1

            while index < framePitches.count {
                guard let next = framePitches[index] else { break }
                let pivot = midiVotes.last!
                if abs(next - pivot) <= 1 {
                    midiVotes.append(next)
                    index += 1
                } else {
                    break
                }
            }

            let durationFrames = index - start
            if durationFrames < 3 {
                continue
            }

            let average = Double(midiVotes.reduce(0, +)) / Double(midiVotes.count)
            let representativeMidi = Int(average.rounded())
            let startSec = Double(start * hopSize) / Double(sampleRate)
            let endSec = Double(index * hopSize) / Double(sampleRate)
            events.append(PitchEvent(
                midi: representativeMidi,
                startSec: startSec,
                endSec: endSec
            ))
        }

        return events
    }

    // MARK: - Quantize

    private func quantize(_ value: Double, step: Double) -> Double {
        guard step > 0.0 else { return value }
        return (value / step).rounded() * step
    }

    // MARK: - Duration splitting (powers of 2)

    private func splitDuration(_ totalBeat: Double) -> [Double] {
        var remain = max(totalBeat, 0.0)
        var units = [Double]()
        let powers: [Double] = [4.0, 2.0, 1.0, 0.5, 0.25, 0.125]
        var guard_ = 0
        while remain > 1e-6 && guard_ < 64 {
            guard_ += 1
            let piece = powers.first(where: { $0 <= remain + 1e-6 }) ?? 0.125
            units.append(piece)
            remain -= piece
        }
        return units
    }

    // MARK: - Duration to notation token

    private func durationToToken(baseToken: String, beat: Double) -> String {
        let baseBeat = 0.5
        let ratio = max(beat / baseBeat, 0.03125)
        let exponent = log(ratio) / log(2.0)
        let rounded = Int(exponent.rounded())
        if rounded >= 0 {
            return baseToken + String(repeating: "-", count: rounded)
        } else {
            return String(repeating: "-", count: -rounded) + baseToken
        }
    }

    // MARK: - MIDI to notation base

    private func midiToNotationBase(_ midi: Int) -> String {
        let pc = ((midi % 12) + 12) % 12
        let octaveShift = floorDiv(midi - 60, 12)
        let core: String
        switch pc {
        case 0:  core = "1"
        case 1:  core = "#1"
        case 2:  core = "2"
        case 3:  core = "b3"
        case 4:  core = "3"
        case 5:  core = "4"
        case 6:  core = "#4"
        case 7:  core = "5"
        case 8:  core = "b6"
        case 9:  core = "6"
        case 10: core = "b7"
        default: core = "7"
        }

        let octave: String
        if octaveShift > 0 {
            octave = String(repeating: "^", count: octaveShift)
        } else if octaveShift < 0 {
            octave = String(repeating: "_", count: -octaveShift)
        } else {
            octave = ""
        }
        return core + octave
    }

    /// Integer floor division matching Kotlin's behavior for negative dividends.
    private func floorDiv(_ a: Int, _ b: Int) -> Int {
        var q = a / b
        let r = a % b
        if r != 0 && ((r < 0) != (b < 0)) {
            q -= 1
        }
        return q
    }

    // MARK: - Trim edge rests

    private func trimEdgeRests(_ tokens: inout [String]) {
        while let first = tokens.first, isRestToken(first) {
            tokens.removeFirst()
        }
        while let last = tokens.last, isRestToken(last) {
            tokens.removeLast()
        }
    }

    private func isRestToken(_ token: String) -> Bool {
        let pattern = #"^-*0-*$"#
        return token.range(of: pattern, options: .regularExpression) != nil
    }
}
