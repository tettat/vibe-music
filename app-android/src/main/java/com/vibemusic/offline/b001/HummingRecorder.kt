package com.vibemusic.offline.b001

import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

data class HummingCapture(
    val samples: ShortArray,
    val sampleRate: Int,
)

class HummingRecorder(
    private val sampleRate: Int = 22050,
) {
    @Volatile
    private var stopRequested = false

    suspend fun record(
        maxDurationSec: Int,
        onProgressSec: (Int) -> Unit,
    ): HummingCapture = withContext(Dispatchers.Default) {
        stopRequested = false
        val maxSamples = (sampleRate * maxDurationSec).coerceAtLeast(sampleRate)
        val minBuffer = AudioRecord.getMinBufferSize(
            sampleRate,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
        )
        require(minBuffer > 0) { "麦克风不可用" }

        val frameSize = maxOf(1024, minBuffer)
        val record = AudioRecord(
            MediaRecorder.AudioSource.MIC,
            sampleRate,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
            frameSize,
        )

        require(record.state == AudioRecord.STATE_INITIALIZED) { "录音初始化失败" }

        val output = ShortArray(maxSamples)
        val chunk = ShortArray(frameSize)
        var cursor = 0
        var lastReportedSec = -1

        try {
            record.startRecording()
            while (!stopRequested && cursor < maxSamples) {
                val remaining = maxSamples - cursor
                val requested = minOf(chunk.size, remaining)
                val read = record.read(chunk, 0, requested)
                if (read <= 0) continue
                System.arraycopy(chunk, 0, output, cursor, read)
                cursor += read

                val elapsedSec = (cursor / sampleRate.toFloat()).toInt().coerceAtMost(maxDurationSec)
                if (elapsedSec != lastReportedSec) {
                    lastReportedSec = elapsedSec
                    onProgressSec(elapsedSec)
                }
            }
        } finally {
            runCatching { record.stop() }
            record.release()
        }

        if (cursor <= sampleRate / 4) {
            throw IllegalStateException("录音时长太短")
        }

        HummingCapture(
            samples = output.copyOf(cursor),
            sampleRate = sampleRate,
        )
    }

    fun requestStop() {
        stopRequested = true
    }
}

