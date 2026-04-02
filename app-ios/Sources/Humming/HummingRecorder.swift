import AVFoundation
import Foundation

// MARK: - HummingCapture

struct HummingCapture {
    let samples: [Int16]
    let sampleRate: Int
}

// MARK: - HummingRecorderError

enum HummingRecorderError: LocalizedError {
    case microphoneUnavailable
    case permissionDenied
    case recordingTooShort

    var errorDescription: String? {
        switch self {
        case .microphoneUnavailable: return "麦克风不可用"
        case .permissionDenied:      return "未授予麦克风权限"
        case .recordingTooShort:     return "录音时间太短"
        }
    }
}

// MARK: - HummingRecorder

final class HummingRecorder {

    private let sampleRate: Int
    private var stopRequested = false

    init(sampleRate: Int = 22050) {
        self.sampleRate = sampleRate
    }

    /// Record from microphone using AVAudioEngine.
    func record(
        maxDurationSec: Int,
        onProgressSec: @escaping (Int) -> Void
    ) async throws -> HummingCapture {
        stopRequested = false

        // Request microphone permission
        let granted: Bool
        if #available(iOS 17.0, *) {
            granted = await AVAudioApplication.requestRecordPermission()
        } else {
            granted = await withCheckedContinuation { continuation in
                AVAudioSession.sharedInstance().requestRecordPermission { allowed in
                    continuation.resume(returning: allowed)
                }
            }
        }
        guard granted else {
            throw HummingRecorderError.permissionDenied
        }

        // Configure audio session
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker])
        try session.setActive(true)

        let engine = AVAudioEngine()
        let inputNode = engine.inputNode

        // Remove any stale tap from a previous session that didn't clean up
        inputNode.removeTap(onBus: 0)

        // Use the hardware's native format and convert afterwards
        let hardwareFormat = inputNode.outputFormat(forBus: 0)
        guard hardwareFormat.sampleRate > 0, hardwareFormat.channelCount > 0 else {
            throw HummingRecorderError.microphoneUnavailable
        }

        let targetSampleRate = self.sampleRate
        let maxSamples = max(targetSampleRate * maxDurationSec, targetSampleRate)

        return try await withCheckedThrowingContinuation { continuation in
            var floatSamples = [Float]()
            floatSamples.reserveCapacity(maxSamples)
            var lastReportedSec = -1
            var finished = false

            let finish = {
                guard !finished else { return }
                finished = true

                inputNode.removeTap(onBus: 0)
                engine.stop()
                try? session.setActive(false, options: .notifyOthersOnDeactivation)

                // Resample to target sample rate and convert to Int16
                let resampled: [Float]
                let hwRate = hardwareFormat.sampleRate
                if abs(hwRate - Double(targetSampleRate)) > 1.0 && hwRate > 0 {
                    let ratio = Double(targetSampleRate) / hwRate
                    let newCount = Int(Double(floatSamples.count) * ratio)
                    resampled = (0..<newCount).map { i in
                        let srcIdx = Double(i) / ratio
                        let idx = Int(srcIdx)
                        guard idx < floatSamples.count - 1 else {
                            return floatSamples.last ?? 0
                        }
                        let frac = Float(srcIdx - Double(idx))
                        return floatSamples[idx] * (1 - frac) + floatSamples[idx + 1] * frac
                    }
                } else {
                    resampled = floatSamples
                }

                let int16Samples = resampled.map { sample -> Int16 in
                    let clamped = max(-1.0, min(1.0, sample))
                    return Int16(clamped * Float(Int16.max))
                }

                if int16Samples.count <= targetSampleRate / 4 {
                    continuation.resume(throwing: HummingRecorderError.recordingTooShort)
                } else {
                    continuation.resume(returning: HummingCapture(
                        samples: int16Samples,
                        sampleRate: targetSampleRate
                    ))
                }
            }

            inputNode.installTap(
                onBus: 0,
                bufferSize: AVAudioFrameCount(4096),
                format: hardwareFormat
            ) { [weak self] buffer, _ in
                guard let self = self else { return }
                if self.stopRequested || floatSamples.count >= maxSamples * Int(hardwareFormat.sampleRate) / targetSampleRate {
                    finish()
                    return
                }

                let frameCount = Int(buffer.frameLength)
                guard frameCount > 0,
                      let channelData = buffer.floatChannelData else { return }

                let ptr = channelData[0]
                let bufferPtr = UnsafeBufferPointer(start: ptr, count: frameCount)
                floatSamples.append(contentsOf: bufferPtr)

                let elapsedSec = min(Int(Double(floatSamples.count) / hardwareFormat.sampleRate), maxDurationSec)
                if elapsedSec != lastReportedSec {
                    lastReportedSec = elapsedSec
                    let sec = elapsedSec
                    DispatchQueue.main.async {
                        onProgressSec(sec)
                    }
                }

                if floatSamples.count >= maxSamples * Int(hardwareFormat.sampleRate) / targetSampleRate {
                    finish()
                }
            }

            do {
                try engine.start()
            } catch {
                finished = true
                inputNode.removeTap(onBus: 0)
                continuation.resume(throwing: HummingRecorderError.microphoneUnavailable)
            }
        }
    }

    func requestStop() {
        stopRequested = true
    }
}
