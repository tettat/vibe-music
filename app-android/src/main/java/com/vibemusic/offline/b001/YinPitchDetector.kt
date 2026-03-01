package com.vibemusic.offline.b001

import kotlin.math.max

class YinPitchDetector(
    private val sampleRate: Int,
    private val minFrequencyHz: Double = 80.0,
    private val maxFrequencyHz: Double = 1000.0,
    private val threshold: Double = 0.12,
) {

    fun detectPitchHz(frame: FloatArray): Double? {
        if (frame.size < 128) return null

        val maxTau = minOf(frame.size - 2, (sampleRate / minFrequencyHz).toInt())
        val minTau = max(2, (sampleRate / maxFrequencyHz).toInt())
        if (maxTau <= minTau) return null

        val difference = DoubleArray(maxTau + 1)
        for (tau in 1..maxTau) {
            var sum = 0.0
            val upperBound = frame.size - tau
            for (i in 0 until upperBound) {
                val delta = frame[i] - frame[i + tau]
                sum += (delta * delta).toDouble()
            }
            difference[tau] = sum
        }

        val cmnd = DoubleArray(maxTau + 1)
        cmnd[0] = 1.0
        var runningSum = 0.0
        for (tau in 1..maxTau) {
            runningSum += difference[tau]
            cmnd[tau] = if (runningSum <= 0.0) 1.0 else difference[tau] * tau / runningSum
        }

        var tauEstimate = -1
        var tau = minTau
        while (tau <= maxTau) {
            if (cmnd[tau] < threshold) {
                var bestTau = tau
                while (bestTau + 1 <= maxTau && cmnd[bestTau + 1] < cmnd[bestTau]) {
                    bestTau += 1
                }
                tauEstimate = bestTau
                break
            }
            tau += 1
        }

        if (tauEstimate < 0) {
            var bestTau = minTau
            var bestValue = cmnd[minTau]
            for (i in (minTau + 1)..maxTau) {
                if (cmnd[i] < bestValue) {
                    bestValue = cmnd[i]
                    bestTau = i
                }
            }
            if (bestValue > 0.25) return null
            tauEstimate = bestTau
        }

        val refinedTau = parabolicInterpolation(cmnd, tauEstimate)
        if (refinedTau <= 0.0) return null
        val frequencyHz = sampleRate / refinedTau
        if (frequencyHz < minFrequencyHz || frequencyHz > maxFrequencyHz) return null
        return frequencyHz
    }

    private fun parabolicInterpolation(values: DoubleArray, tau: Int): Double {
        if (tau <= 1 || tau >= values.lastIndex) return tau.toDouble()
        val s0 = values[tau - 1]
        val s1 = values[tau]
        val s2 = values[tau + 1]
        val denominator = 2 * (2 * s1 - s2 - s0)
        if (denominator == 0.0) return tau.toDouble()
        return tau + (s2 - s0) / denominator
    }
}

