import AVFoundation
import Foundation

// MARK: - AudioEngine

/// Plays rendered PCM audio using AVAudioEngine + AVAudioPlayerNode.
/// Mirrors Android's OfflineAudioEngine play/previewNote/stop behavior.
final class AudioEngine {

    private let engine = AVAudioEngine()
    private let playerNode = AVAudioPlayerNode()
    private let renderer = AudioRenderer()

    /// The PCM format used for playback: mono, 44100 Hz, Float32 (compatible with AVAudioEngine mixer).
    private let pcmFormat: AVAudioFormat

    /// Guards concurrent access to the active playback continuation.
    private let lock = NSLock()
    private var activeContinuation: CheckedContinuation<Void, Never>?

    private var isSetUp = false

    // MARK: - Init

    init() {
        pcmFormat = AVAudioFormat(standardFormatWithSampleRate: Double(AudioRenderer.sampleRate), channels: 1)
            ?? AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 44100, channels: 1, interleaved: false)!
    }

    /// Configures AVAudioSession and connects nodes. Called lazily before first playback.
    private func ensureSetUp() {
        guard !isSetUp else { return }
        isSetUp = true
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .default)
            try session.setActive(true)
        } catch {
            // Audio session setup failed — playback will fail gracefully later
        }
        engine.attach(playerNode)
        engine.connect(playerNode, to: engine.mainMixerNode, format: pcmFormat)
    }

    // MARK: - Play

    /// Renders the plan to PCM, optionally skips to `startSecond`, and plays through AVAudioPlayerNode.
    /// Suspends until playback completes or `stop()` is called.
    func play(renderPlan: RenderPlan, startSecond: Double = 0.0) async {
        ensureSetUp()
        stop()

        let fullPcm = renderer.renderPcm(renderPlan: renderPlan)
        if fullPcm.isEmpty { return }

        let startSample = min(max(Int(startSecond * Double(AudioRenderer.sampleRate)), 0), fullPcm.count)
        let pcm: [Int16]
        if startSample <= 0 {
            pcm = fullPcm
        } else {
            pcm = Array(fullPcm[startSample...])
        }
        if pcm.isEmpty { return }

        guard let buffer = pcmBufferFromInt16(samples: pcm) else { return }

        do {
            if !engine.isRunning {
                try engine.start()
            }
        } catch {
            return
        }

        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            lock.lock()
            activeContinuation = continuation
            lock.unlock()

            playerNode.scheduleBuffer(buffer) { [weak self] in
                self?.resolveActiveContinuation()
            }
            playerNode.play()
        }
    }

    // MARK: - Preview Note

    /// Builds a minimal RenderPlan for a single note and plays it.
    /// Mirrors Android's `previewNote` 1:1.
    func previewNote(
        track: Track,
        midiPitch: Int,
        velocity: Int = 96,
        durationMs: Int = 320
    ) async {
        let previewBpm = 120
        let previewPpq = 480
        let durationTick = max(
            Int64(Double(durationMs) / 1000.0 * Double(previewBpm) * Double(previewPpq) / 60.0),
            96
        )
        var previewTrack = track
        previewTrack.volume = min(max(track.volume, 0.2), 1.0)
        previewTrack.humanizeEnabled = false

        let plan = RenderPlan(
            bpm: previewBpm,
            ppq: previewPpq,
            tracks: [
                RenderedTrack(
                    track: previewTrack,
                    notes: [
                        Note(
                            pitch: min(max(midiPitch, 0), 127),
                            startTick: 0,
                            durationTick: durationTick,
                            velocity: min(max(velocity, 1), 127)
                        ),
                    ]
                ),
            ],
            totalDurationSec: Double(durationMs) / 1000.0
        )
        await play(renderPlan: plan, startSecond: 0.0)
    }

    // MARK: - Stop

    /// Stops any active playback immediately.
    func stop() {
        playerNode.stop()
        resolveActiveContinuation()
    }

    // MARK: - Private Helpers

    /// Resolves and clears the active continuation so the awaiting `play` call can return.
    private func resolveActiveContinuation() {
        lock.lock()
        let continuation = activeContinuation
        activeContinuation = nil
        lock.unlock()
        continuation?.resume()
    }

    /// Converts an [Int16] PCM array into a Float32 AVAudioPCMBuffer suitable for AVAudioPlayerNode.
    private func pcmBufferFromInt16(samples: [Int16]) -> AVAudioPCMBuffer? {
        let frameCount = AVAudioFrameCount(samples.count)
        guard let buffer = AVAudioPCMBuffer(pcmFormat: pcmFormat, frameCapacity: frameCount) else {
            return nil
        }
        buffer.frameLength = frameCount

        guard let channelData = buffer.floatChannelData else { return nil }
        let scale: Float = 1.0 / 32768.0
        for i in 0..<samples.count {
            channelData[0][i] = Float(samples[i]) * scale
        }
        return buffer
    }
}
