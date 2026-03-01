package com.vibemusic.offline.b001

import kotlin.math.ln
import kotlin.math.pow
import kotlin.math.roundToInt

data class HummingTranscriptionResult(
    val notationText: String,
    val noteCount: Int,
)

class HummingNotationTranscriber {

    fun transcribeToNotation(
        capture: HummingCapture,
        bpm: Int,
        effectiveTransposeSemitone: Int,
    ): HummingTranscriptionResult? {
        val samples = capture.samples
        if (samples.isEmpty()) return null

        val normalized = FloatArray(samples.size) { idx ->
            samples[idx] / 32768f
        }

        val frameSize = 2048
        val hopSize = 256
        if (normalized.size < frameSize) return null

        val detector = YinPitchDetector(sampleRate = capture.sampleRate)
        val rmsGate = 0.012
        val framePitches = mutableListOf<Int?>()
        var frameStart = 0
        while (frameStart + frameSize <= normalized.size) {
            val frame = normalized.copyOfRange(frameStart, frameStart + frameSize)
            val rms = computeRms(frame)
            if (rms < rmsGate) {
                framePitches += null
            } else {
                val hz = detector.detectPitchHz(frame)
                val midi = hz?.let { hzToMidi(it).roundToInt() }
                framePitches += midi
            }
            frameStart += hopSize
        }

        val smoothed = medianSmooth(framePitches, radius = 2)
        val events = buildEvents(smoothed, hopSize, capture.sampleRate)
        if (events.isEmpty()) return null

        val beatsPerSecond = bpm.coerceIn(40, 220) / 60.0
        val quantizeStepBeat = 0.25
        val notationTokens = mutableListOf<String>()
        var cursorBeat = 0.0
        var noteCount = 0

        events.forEach { event ->
            val startBeatRaw = event.startSec * beatsPerSecond
            val endBeatRaw = event.endSec * beatsPerSecond
            val startBeat = quantize(startBeatRaw, quantizeStepBeat).coerceAtLeast(cursorBeat)
            var endBeat = quantize(endBeatRaw, quantizeStepBeat).coerceAtLeast(startBeat + quantizeStepBeat)

            if (endBeat <= startBeat) {
                endBeat = startBeat + quantizeStepBeat
            }

            val gapBeat = (startBeat - cursorBeat).coerceAtLeast(0.0)
            if (gapBeat > 1e-6) {
                notationTokens += splitDuration(gapBeat).map { durationToToken("0", it) }
            }

            val noteDuration = (endBeat - startBeat).coerceAtLeast(quantizeStepBeat)
            val mappedMidi = event.midi - effectiveTransposeSemitone
            val noteBase = midiToNotationBase(mappedMidi)
            val parts = splitDuration(noteDuration)
            if (parts.isNotEmpty()) {
                val chained = parts.map { durationToToken(noteBase, it) }.joinToString(" + ")
                notationTokens += chained
                noteCount += 1
            }

            cursorBeat = endBeat
        }

        val trimmedTokens = notationTokens.toMutableList().apply {
            trimEdgeRests(this)
        }
        if (trimmedTokens.isEmpty()) return null

        val notation = trimmedTokens.joinToString(" ").trim()
        if (notation.isBlank()) return null
        return HummingTranscriptionResult(
            notationText = notation,
            noteCount = noteCount,
        )
    }

    private fun computeRms(frame: FloatArray): Double {
        var sum = 0.0
        for (value in frame) {
            sum += value * value
        }
        return kotlin.math.sqrt(sum / frame.size.coerceAtLeast(1))
    }

    private fun hzToMidi(hz: Double): Double {
        return 69.0 + 12.0 * (ln(hz / 440.0) / ln(2.0))
    }

    private fun medianSmooth(
        input: List<Int?>,
        radius: Int,
    ): List<Int?> {
        if (input.isEmpty()) return input
        return input.indices.map { index ->
            val current = input[index] ?: return@map null
            val window = mutableListOf<Int>()
            val start = (index - radius).coerceAtLeast(0)
            val end = (index + radius).coerceAtMost(input.lastIndex)
            for (i in start..end) {
                val v = input[i]
                if (v != null) window += v
            }
            if (window.isEmpty()) current else {
                val sorted = window.sorted()
                sorted[sorted.size / 2]
            }
        }
    }

    private fun buildEvents(
        framePitches: List<Int?>,
        hopSize: Int,
        sampleRate: Int,
    ): List<PitchEvent> {
        if (framePitches.isEmpty()) return emptyList()
        val events = mutableListOf<PitchEvent>()

        var index = 0
        while (index < framePitches.size) {
            val current = framePitches[index]
            if (current == null) {
                index += 1
                continue
            }

            val start = index
            val midiVotes = mutableListOf(current)
            index += 1

            while (index < framePitches.size) {
                val next = framePitches[index] ?: break
                val pivot = midiVotes.last()
                if (kotlin.math.abs(next - pivot) <= 1) {
                    midiVotes += next
                    index += 1
                } else {
                    break
                }
            }

            val durationFrames = index - start
            if (durationFrames < 3) {
                continue
            }

            val representativeMidi = midiVotes.average().roundToInt()
            val startSec = start * hopSize / sampleRate.toDouble()
            val endSec = index * hopSize / sampleRate.toDouble()
            events += PitchEvent(
                midi = representativeMidi,
                startSec = startSec,
                endSec = endSec,
            )
        }

        return events
    }

    private fun quantize(value: Double, step: Double): Double {
        if (step <= 0.0) return value
        return (value / step).roundToInt() * step
    }

    private fun splitDuration(totalBeat: Double): List<Double> {
        var remain = totalBeat.coerceAtLeast(0.0)
        val units = mutableListOf<Double>()
        val powers = listOf(4.0, 2.0, 1.0, 0.5, 0.25, 0.125)
        var guard = 0
        while (remain > 1e-6 && guard < 64) {
            guard += 1
            val piece = powers.firstOrNull { it <= remain + 1e-6 } ?: 0.125
            units += piece
            remain -= piece
        }
        return units
    }

    private fun durationToToken(baseToken: String, beat: Double): String {
        val baseBeat = 0.5
        val ratio = (beat / baseBeat).coerceAtLeast(0.03125)
        val exponent = ln(ratio) / ln(2.0)
        val rounded = exponent.roundToInt()
        val normalizedRatio = 2.0.pow(rounded.toDouble())
        val stableExponent = if (kotlin.math.abs(normalizedRatio - ratio) < 1e-4) rounded else rounded
        return if (stableExponent >= 0) {
            baseToken + "-".repeat(stableExponent)
        } else {
            "-".repeat(-stableExponent) + baseToken
        }
    }

    private fun midiToNotationBase(midi: Int): String {
        val pc = ((midi % 12) + 12) % 12
        val octaveShift = floorDiv(midi - 60, 12)
        val core = when (pc) {
            0 -> "1"
            1 -> "#1"
            2 -> "2"
            3 -> "b3"
            4 -> "3"
            5 -> "4"
            6 -> "#4"
            7 -> "5"
            8 -> "b6"
            9 -> "6"
            10 -> "b7"
            else -> "7"
        }

        val octave = when {
            octaveShift > 0 -> "^".repeat(octaveShift)
            octaveShift < 0 -> "_".repeat(-octaveShift)
            else -> ""
        }
        return core + octave
    }

    private fun floorDiv(a: Int, b: Int): Int {
        var q = a / b
        val r = a % b
        if (r != 0 && (r < 0) != (b < 0)) {
            q -= 1
        }
        return q
    }

    private fun trimEdgeRests(tokens: MutableList<String>) {
        while (tokens.isNotEmpty() && isRestToken(tokens.first())) {
            tokens.removeAt(0)
        }
        while (tokens.isNotEmpty() && isRestToken(tokens.last())) {
            tokens.removeAt(tokens.lastIndex)
        }
    }

    private fun isRestToken(token: String): Boolean {
        return token.matches(Regex("^-*0-*$"))
    }

    private data class PitchEvent(
        val midi: Int,
        val startSec: Double,
        val endSec: Double,
    )
}
