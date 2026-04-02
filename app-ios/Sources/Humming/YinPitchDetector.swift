import Foundation

/// YIN algorithm pitch detector.
/// All parameters and thresholds are identical to the Android implementation.
final class YinPitchDetector {

    private let sampleRate: Int
    private let minFrequencyHz: Double
    private let maxFrequencyHz: Double
    private let threshold: Double

    init(
        sampleRate: Int,
        minFrequencyHz: Double = 80.0,
        maxFrequencyHz: Double = 1000.0,
        threshold: Double = 0.12
    ) {
        self.sampleRate = sampleRate
        self.minFrequencyHz = minFrequencyHz
        self.maxFrequencyHz = maxFrequencyHz
        self.threshold = threshold
    }

    func detectPitchHz(frame: [Float]) -> Double? {
        guard frame.count >= 128 else { return nil }

        let maxTau = min(frame.count - 2, Int(Double(sampleRate) / minFrequencyHz))
        let minTau = max(2, Int(Double(sampleRate) / maxFrequencyHz))
        guard maxTau > minTau else { return nil }

        // Step 1: Difference function
        var difference = [Double](repeating: 0.0, count: maxTau + 1)
        for tau in 1...maxTau {
            var sum = 0.0
            let upperBound = frame.count - tau
            for i in 0..<upperBound {
                let delta = Double(frame[i]) - Double(frame[i + tau])
                sum += delta * delta
            }
            difference[tau] = sum
        }

        // Step 2: Cumulative mean normalized difference (CMND)
        var cmnd = [Double](repeating: 0.0, count: maxTau + 1)
        cmnd[0] = 1.0
        var runningSum = 0.0
        for tau in 1...maxTau {
            runningSum += difference[tau]
            cmnd[tau] = runningSum <= 0.0 ? 1.0 : difference[tau] * Double(tau) / runningSum
        }

        // Step 3: Absolute threshold search
        var tauEstimate = -1
        var tau = minTau
        while tau <= maxTau {
            if cmnd[tau] < threshold {
                var bestTau = tau
                while bestTau + 1 <= maxTau && cmnd[bestTau + 1] < cmnd[bestTau] {
                    bestTau += 1
                }
                tauEstimate = bestTau
                break
            }
            tau += 1
        }

        // Fallback: pick global minimum if threshold never crossed
        if tauEstimate < 0 {
            var bestTau = minTau
            var bestValue = cmnd[minTau]
            for i in (minTau + 1)...maxTau {
                if cmnd[i] < bestValue {
                    bestValue = cmnd[i]
                    bestTau = i
                }
            }
            if bestValue > 0.25 { return nil }
            tauEstimate = bestTau
        }

        // Step 4: Parabolic interpolation
        let refinedTau = parabolicInterpolation(values: cmnd, tau: tauEstimate)
        guard refinedTau > 0.0 else { return nil }
        let frequencyHz = Double(sampleRate) / refinedTau
        guard frequencyHz >= minFrequencyHz && frequencyHz <= maxFrequencyHz else { return nil }
        return frequencyHz
    }

    private func parabolicInterpolation(values: [Double], tau: Int) -> Double {
        if tau <= 1 || tau >= values.count - 1 { return Double(tau) }
        let s0 = values[tau - 1]
        let s1 = values[tau]
        let s2 = values[tau + 1]
        let denominator = 2.0 * (2.0 * s1 - s2 - s0)
        if denominator == 0.0 { return Double(tau) }
        return Double(tau) + (s2 - s0) / denominator
    }
}
