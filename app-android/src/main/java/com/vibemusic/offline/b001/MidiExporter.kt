package com.vibemusic.offline.b001

import android.content.Context
import android.os.Environment
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import kotlin.math.roundToInt

object MidiExporter {

    fun export(
        context: Context,
        renderPlan: RenderPlan,
        fileName: String,
    ): File {
        val musicDir = context.getExternalFilesDir(Environment.DIRECTORY_MUSIC)
            ?: context.filesDir
        val exportDir = File(musicDir, "exports").apply { mkdirs() }
        val file = File(exportDir, "$fileName.mid")

        val midiBytes = buildMidi(renderPlan)
        FileOutputStream(file).use { it.write(midiBytes) }
        return file
    }

    private fun buildMidi(plan: RenderPlan): ByteArray {
        val trackBytes = ByteArrayOutputStream()
        val events = mutableListOf<MidiEvent>()

        val microsPerQuarter = (60_000_000.0 / plan.bpm.coerceAtLeast(1)).roundToInt()
        events += MidiEvent(
            tick = 0,
            order = 0,
            data = byteArrayOf(
                0xFF.toByte(), 0x51, 0x03,
                ((microsPerQuarter shr 16) and 0xFF).toByte(),
                ((microsPerQuarter shr 8) and 0xFF).toByte(),
                (microsPerQuarter and 0xFF).toByte(),
            ),
        )

        plan.tracks.forEach { renderedTrack ->
            val channel = renderedTrack.track.channel.coerceIn(0, 15)
            val gmProgram = InstrumentCatalog.byId(renderedTrack.track.instrument).gmProgram.coerceIn(0, 127)
            if (channel != DRUM_CHANNEL) {
                events += MidiEvent(
                    tick = 0,
                    order = 1,
                    data = byteArrayOf(
                        (0xC0 + channel).toByte(),
                        gmProgram.toByte(),
                    ),
                )
            }
            renderedTrack.notes.forEach { note ->
                val noteOn = byteArrayOf(
                    (0x90 + channel).toByte(),
                    note.pitch.coerceIn(0, 127).toByte(),
                    note.velocity.coerceIn(1, 127).toByte(),
                )
                val noteOff = byteArrayOf(
                    (0x80 + channel).toByte(),
                    note.pitch.coerceIn(0, 127).toByte(),
                    0,
                )

                events += MidiEvent(tick = note.startTick, order = 3, data = noteOn)
                events += MidiEvent(tick = note.startTick + note.durationTick, order = 2, data = noteOff)
            }
        }

        val sorted = events.sortedWith(compareBy<MidiEvent>({ it.tick }, { it.order }))
        var currentTick = 0L
        sorted.forEach { event ->
            val delta = (event.tick - currentTick).coerceAtLeast(0)
            trackBytes.write(encodeVariableLength(delta))
            trackBytes.write(event.data)
            currentTick = event.tick
        }

        trackBytes.write(0)
        trackBytes.write(byteArrayOf(0xFF.toByte(), 0x2F, 0x00))

        val trackData = trackBytes.toByteArray()
        val output = ByteArrayOutputStream()

        fun writeAscii(text: String) = output.write(text.toByteArray(Charsets.US_ASCII))
        fun writeIntBE(value: Int) {
            output.write((value shr 24) and 0xFF)
            output.write((value shr 16) and 0xFF)
            output.write((value shr 8) and 0xFF)
            output.write(value and 0xFF)
        }

        fun writeShortBE(value: Int) {
            output.write((value shr 8) and 0xFF)
            output.write(value and 0xFF)
        }

        writeAscii("MThd")
        writeIntBE(6)
        writeShortBE(0) // format 0
        writeShortBE(1) // one track
        writeShortBE(plan.ppq.coerceIn(96, 960))

        writeAscii("MTrk")
        writeIntBE(trackData.size)
        output.write(trackData)

        return output.toByteArray()
    }

    private fun encodeVariableLength(value: Long): ByteArray {
        var buffer = value.toInt() and 0x0FFFFFFF
        val bytes = ByteArrayOutputStream()
        var stack = intArrayOf(buffer and 0x7F)
        buffer = buffer shr 7

        while (buffer > 0) {
            stack += (buffer and 0x7F) or 0x80
            buffer = buffer shr 7
        }

        for (i in stack.size - 1 downTo 0) {
            bytes.write(stack[i])
        }
        return bytes.toByteArray()
    }

    private data class MidiEvent(
        val tick: Long,
        val order: Int,
        val data: ByteArray,
    )

    private const val DRUM_CHANNEL = 9
}

