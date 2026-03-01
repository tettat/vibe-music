package com.vibemusic.offline.b001

import android.content.ContentValues
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.FileProvider
import com.vibemusic.core.model.Note
import com.vibemusic.core.model.Track
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.OutputStream
import kotlin.math.PI
import kotlin.math.asin
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.sin

class OfflineAudioEngine {

    private val sampleSources: Map<SampleProfile, SampleSource> by lazy {
        SampleProfile.entries.associateWith { createSampleSource(it) }
    }

    suspend fun play(
        renderPlan: RenderPlan,
        startSecond: Double = 0.0,
    ) {
        stop()
        val fullPcm = withContext(Dispatchers.Default) { renderPcm(renderPlan) }
        if (fullPcm.isEmpty()) return
        val startSample = (startSecond * SAMPLE_RATE)
            .toInt()
            .coerceIn(0, fullPcm.size)
        val pcm = if (startSample <= 0) {
            fullPcm
        } else {
            fullPcm.copyOfRange(startSample, fullPcm.size)
        }
        if (pcm.isEmpty()) return

        withContext(Dispatchers.Default) {
            val byteData = shortArrayToLittleEndianBytes(pcm)
            val audioTrack = AudioTrack.Builder()
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build(),
                )
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(SAMPLE_RATE)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build(),
                )
                .setTransferMode(AudioTrack.MODE_STATIC)
                .setBufferSizeInBytes(byteData.size)
                .build()

            activeTrack = audioTrack
            audioTrack.write(byteData, 0, byteData.size)
            audioTrack.play()

            while (audioTrack.playState == AudioTrack.PLAYSTATE_PLAYING) {
                if (audioTrack.playbackHeadPosition >= pcm.size) break
                delay(50)
            }

            audioTrack.stopSafely()
            audioTrack.release()
            if (activeTrack === audioTrack) {
                activeTrack = null
            }
        }
    }

    suspend fun previewNote(
        track: Track,
        midiPitch: Int,
        velocity: Int = 96,
        durationMs: Int = 320,
    ) {
        val previewBpm = 120
        val previewPpq = 480
        val durationTick = ((durationMs / 1000.0) * previewBpm * previewPpq / 60.0)
            .toLong()
            .coerceAtLeast(96L)
        val previewTrack = track.copy(
            volume = track.volume.coerceIn(0.2f, 1f),
            humanizeEnabled = false,
        )
        val plan = RenderPlan(
            bpm = previewBpm,
            ppq = previewPpq,
            tracks = listOf(
                RenderedTrack(
                    track = previewTrack,
                    notes = listOf(
                        Note(
                            pitch = midiPitch.coerceIn(0, 127),
                            startTick = 0L,
                            durationTick = durationTick,
                            velocity = velocity.coerceIn(1, 127),
                        ),
                    ),
                ),
            ),
            totalDurationSec = durationMs / 1000.0,
        )
        play(renderPlan = plan, startSecond = 0.0)
    }

    fun stop() {
        activeTrack?.let { track ->
            track.stopSafely()
            track.release()
        }
        activeTrack = null
    }

    suspend fun exportWavToDownloads(
        context: Context,
        renderPlan: RenderPlan,
        fileName: String,
    ): ExportedAudio = withContext(Dispatchers.IO) {
        val pcm = renderPcm(renderPlan)
        val byteData = shortArrayToLittleEndianBytes(pcm)
        val displayName = "$fileName.wav"

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val resolver = context.contentResolver
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, displayName)
                put(MediaStore.MediaColumns.MIME_TYPE, "audio/wav")
                put(MediaStore.MediaColumns.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/VibeMusic")
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: throw IllegalStateException("Unable to create download entry")

            resolver.openOutputStream(uri)?.use { out ->
                writeWavStream(
                    out = out,
                    pcmDataSize = byteData.size,
                    sampleRate = SAMPLE_RATE,
                    channels = 1,
                    bitsPerSample = 16,
                )
                out.write(byteData)
            } ?: throw IllegalStateException("Unable to open output stream")

            val finalizeValues = ContentValues().apply {
                put(MediaStore.MediaColumns.IS_PENDING, 0)
            }
            resolver.update(uri, finalizeValues, null, null)
            ExportedAudio(uri = uri, locationHint = "Downloads/VibeMusic/$displayName")
        } else {
            val musicDir = context.getExternalFilesDir(Environment.DIRECTORY_MUSIC)
                ?: context.filesDir
            val exportDir = File(musicDir, "exports").apply { mkdirs() }
            val file = File(exportDir, displayName)
            FileOutputStream(file).use { out ->
                writeWavStream(
                    out = out,
                    pcmDataSize = byteData.size,
                    sampleRate = SAMPLE_RATE,
                    channels = 1,
                    bitsPerSample = 16,
                )
                out.write(byteData)
            }
            val contentUri = FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                file,
            )
            ExportedAudio(uri = contentUri, locationHint = file.absolutePath)
        }
    }

    fun renderPcm(renderPlan: RenderPlan): ShortArray {
        if (renderPlan.tracks.isEmpty()) return ShortArray(0)
        val ticksPerSecond = renderPlan.bpm * renderPlan.ppq / 60.0
        if (ticksPerSecond <= 0.0) return ShortArray(0)

        var lastTick = 0L
        renderPlan.tracks.forEach { track ->
            track.notes.forEach { note ->
                lastTick = max(lastTick, note.startTick + note.durationTick)
            }
        }
        if (lastTick <= 0L) return ShortArray(0)

        val totalSeconds = lastTick / ticksPerSecond
        val totalSamples = (totalSeconds * SAMPLE_RATE).toInt().coerceAtLeast(1)
        val mix = FloatArray(totalSamples)

        renderPlan.tracks.forEach { track ->
            val preset = InstrumentCatalog.byId(track.track.instrument)
            val sampleSource = preset.sampleProfile?.let { sampleSources[it] }
            val amp = track.track.volume.coerceIn(0f, 1f) * 0.22f * preset.gain
            if (amp <= 0f) return@forEach
            val humanizeEnabled = track.track.humanizeEnabled
            val humanizeAmount = track.track.humanizeAmount.coerceIn(0f, 1f)

            track.notes.forEach { note ->
                val startSeconds = note.startTick / ticksPerSecond
                val durationSeconds = note.durationTick / ticksPerSecond
                val baseStartSample = (startSeconds * SAMPLE_RATE).toInt().coerceAtLeast(0)
                val durationSamples = (durationSeconds * SAMPLE_RATE).toInt().coerceAtLeast(1)

                var startSample = baseStartSample
                var frequency = midiToFrequency(note.pitch)
                var attackMs = preset.attackMs.toDouble()
                var releaseMs = preset.releaseMs.toDouble()
                var velocityGain = note.velocity.coerceIn(1, 127) / 127f
                val noteSeed = (
                    note.pitch * 31 +
                        baseStartSample +
                        track.track.channel * 997 +
                        track.track.instrument * 131
                    ).toDouble()

                if (humanizeEnabled && humanizeAmount > 0f) {
                    val timingRangeMs = 2.0 + 16.0 * humanizeAmount
                    val startJitterMs = timingRangeMs * randomSigned(seed = noteSeed, salt = 1.0)
                    val startSampleJitter = (SAMPLE_RATE * (startJitterMs / 1000.0)).toInt()
                    startSample = (baseStartSample + startSampleJitter).coerceAtLeast(0)

                    val velocityScale = 1.0 + 0.18 * humanizeAmount * randomSigned(seed = noteSeed, salt = 2.0)
                    velocityGain = (velocityGain * velocityScale.toFloat()).coerceIn(0.08f, 1.5f)

                    if (!preset.drumLike) {
                        val centsRange = 3.0 + 9.0 * humanizeAmount
                        val centsJitter = centsRange * randomSigned(seed = noteSeed, salt = 3.0)
                        frequency *= 2.0.pow(centsJitter / 1200.0)
                    }

                    val attackScale = 1.0 + 0.35 * humanizeAmount * randomSigned(seed = noteSeed, salt = 4.0)
                    val releaseScale = 1.0 + 0.35 * humanizeAmount * randomSigned(seed = noteSeed, salt = 5.0)
                    attackMs = (attackMs * attackScale).coerceAtLeast(1.0)
                    releaseMs = (releaseMs * releaseScale).coerceAtLeast(1.0)
                }

                if (startSample >= mix.size) return@forEach
                val attackSamples = (SAMPLE_RATE * (attackMs / 1000.0)).toInt().coerceAtLeast(1)
                val releaseSamples = (SAMPLE_RATE * (releaseMs / 1000.0)).toInt().coerceAtLeast(1)
                val playbackRate = samplePlaybackRate(
                    source = sampleSource,
                    preset = preset,
                    frequency = frequency,
                    midi = note.pitch,
                )

                var i = 0
                while (i < durationSamples) {
                    val index = startSample + i
                    if (index >= mix.size) break

                    val envelope = when {
                        i < attackSamples -> i / attackSamples.toFloat()
                        i > durationSamples - releaseSamples ->
                            (durationSamples - i).coerceAtLeast(0) / releaseSamples.toFloat()

                        else -> 1f
                    }

                    val time = i / SAMPLE_RATE.toDouble()
                    val voiceValue = renderVoiceSample(
                        preset = preset,
                        sampleSource = sampleSource,
                        playbackRate = playbackRate,
                        frequency = frequency,
                        timeSeconds = time,
                        sampleIndex = i,
                        seed = noteSeed,
                        midi = note.pitch,
                    )
                    val value = (voiceValue * amp * envelope * velocityGain).toFloat()
                    mix[index] += value
                    i += 1
                }
            }
        }

        val peak = mix.maxOf { abs(it) }.coerceAtLeast(1e-6f)
        val normalize = if (peak > 0.92f) 0.92f / peak else 1f

        return ShortArray(mix.size) { index ->
            (mix[index] * normalize * Short.MAX_VALUE)
                .toInt()
                .coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt())
                .toShort()
        }
    }

    private fun renderVoiceSample(
        preset: InstrumentPreset,
        sampleSource: SampleSource?,
        playbackRate: Double,
        frequency: Double,
        timeSeconds: Double,
        sampleIndex: Int,
        seed: Double,
        midi: Int,
    ): Double {
        if (preset.drumLike) {
            return drumWaveSample(
                midi = midi,
                timeSeconds = timeSeconds,
                sampleIndex = sampleIndex,
                seed = seed,
                profile = preset.sampleProfile,
            )
        }
        if (sampleSource == null) {
            return waveformSample(
                voice = preset.voice,
                frequency = frequency,
                timeSeconds = timeSeconds,
                sampleIndex = sampleIndex,
                seed = seed,
            )
        }
        return sampleValueAt(sampleSource, sampleIndex * playbackRate)
    }

    private fun samplePlaybackRate(
        source: SampleSource?,
        preset: InstrumentPreset,
        frequency: Double,
        midi: Int,
    ): Double {
        source ?: return 1.0
        if (!preset.drumLike) {
            return (frequency / source.rootFrequency).coerceIn(0.2, 5.0)
        }
        val pitchOffset = (midi - 60) / 48.0
        return (1.0 + pitchOffset).coerceIn(0.65, 1.35)
    }

    private fun sampleValueAt(
        source: SampleSource,
        rawPosition: Double,
    ): Double {
        if (source.data.isEmpty() || rawPosition < 0.0) return 0.0
        val position = when {
            source.oneShot -> {
                if (rawPosition >= source.data.lastIndex) return 0.0
                rawPosition
            }

            else -> {
                val loopStart = source.loopStart.coerceIn(0, source.data.lastIndex)
                val loopEnd = source.loopEnd.coerceIn(loopStart + 1, source.data.size)
                if (rawPosition < loopEnd) {
                    rawPosition
                } else {
                    val loopLength = (loopEnd - loopStart).toDouble().coerceAtLeast(1.0)
                    loopStart + ((rawPosition - loopStart) % loopLength)
                }
            }
        }
        return linearSampleAt(source.data, position)
    }

    private fun linearSampleAt(
        samples: FloatArray,
        position: Double,
    ): Double {
        val index0 = position.toInt().coerceIn(0, samples.lastIndex)
        val index1 = (index0 + 1).coerceAtMost(samples.lastIndex)
        val frac = (position - index0).coerceIn(0.0, 1.0)
        return samples[index0] * (1.0 - frac) + samples[index1] * frac
    }

    private fun createSampleSource(profile: SampleProfile): SampleSource {
        val rootMidi = when (profile) {
            SampleProfile.BASS, SampleProfile.SYNTH_BASS -> 40
            SampleProfile.DRUM_ACOUSTIC, SampleProfile.DRUM_ELECTRO -> 48
            else -> 60
        }
        val oneShot = profile == SampleProfile.DRUM_ACOUSTIC || profile == SampleProfile.DRUM_ELECTRO
        val durationSeconds = when (profile) {
            SampleProfile.PAD -> 2.4
            SampleProfile.STRINGS, SampleProfile.VIOLIN -> 2.0
            SampleProfile.BRASS -> 1.6
            SampleProfile.DRUM_ACOUSTIC, SampleProfile.DRUM_ELECTRO -> 0.45
            else -> 1.2
        }
        val rootFrequency = midiToFrequency(rootMidi)
        val totalSamples = (SAMPLE_RATE * durationSeconds).toInt().coerceAtLeast(1024)
        val data = FloatArray(totalSamples)

        for (i in 0 until totalSamples) {
            val t = i / SAMPLE_RATE.toDouble()
            val phase = 2.0 * PI * rootFrequency * t
            val noise = randomSigned(seed = i.toDouble(), salt = profile.ordinal.toDouble() + 0.7)
            val harmonic = when (profile) {
                SampleProfile.PIANO -> 0.78 * sin(phase) + 0.32 * sin(2.01 * phase) + 0.16 * sin(3.02 * phase)
                SampleProfile.GUITAR -> 0.84 * sin(phase) + 0.24 * sin(2.0 * phase) + 0.12 * sin(5.0 * phase)
                SampleProfile.STRINGS -> 0.62 * sin(phase) + 0.28 * sin(2.0 * phase) + 0.22 * sin(3.0 * phase)
                SampleProfile.BASS -> 0.72 * sin(phase * 0.5) + 0.54 * sin(phase) + 0.15 * sin(2.0 * phase)
                SampleProfile.LEAD -> 0.7 * sin(phase) + 0.28 * sin(2.0 * phase) + 0.2 * sin(4.0 * phase)
                SampleProfile.FLUTE -> 0.9 * sin(phase) + 0.12 * sin(2.0 * phase) + 0.05 * noise
                SampleProfile.EP -> 0.74 * sin(phase) + 0.34 * sin(2.0 * phase) + 0.2 * sin(3.0 * phase)
                SampleProfile.PAD -> 0.5 * sin(phase) + 0.35 * sin(2.0 * phase) + 0.25 * sin(3.0 * phase + 0.7)
                SampleProfile.BRASS -> 0.68 * sin(phase) + 0.38 * sin(2.0 * phase) + 0.26 * sin(3.0 * phase)
                SampleProfile.VIOLIN -> 0.66 * sin(phase) + 0.34 * sin(2.0 * phase) + 0.17 * sin(4.0 * phase)
                SampleProfile.XYLOPHONE -> 0.72 * sin(phase) + 0.4 * sin(3.0 * phase) + 0.2 * sin(5.0 * phase)
                SampleProfile.PLUCK -> 0.8 * sin(phase) + 0.3 * sin(2.0 * phase) + 0.1 * noise
                SampleProfile.SYNTH_BASS -> 0.72 * sin(phase * 0.5) + 0.45 * sin(phase) + 0.22 * sin(2.0 * phase)
                SampleProfile.DRUM_ACOUSTIC -> 0.9 * noise + 0.28 * sin(phase * 0.25)
                SampleProfile.DRUM_ELECTRO -> 0.78 * noise + 0.4 * sin(phase * 0.33)
            }

            val envelope = when (profile) {
                SampleProfile.DRUM_ACOUSTIC, SampleProfile.DRUM_ELECTRO -> {
                    val decay = kotlin.math.exp(-t * 14.0)
                    (decay * (1.0 + 0.2 * sin(t * 90.0))).coerceIn(0.0, 1.0)
                }

                SampleProfile.PAD, SampleProfile.STRINGS, SampleProfile.VIOLIN -> {
                    val attack = (t / 0.2).coerceIn(0.0, 1.0)
                    val hold = 1.0 - (t / durationSeconds) * 0.35
                    (attack * hold).coerceIn(0.0, 1.0)
                }

                else -> {
                    val attack = (t / 0.04).coerceIn(0.0, 1.0)
                    val decay = kotlin.math.exp(-t * 2.6)
                    (attack * decay).coerceIn(0.0, 1.0)
                }
            }
            data[i] = (harmonic * envelope).toFloat()
        }

        val peak = data.maxOf { abs(it) }.coerceAtLeast(1e-6f)
        if (peak > 0f) {
            for (i in data.indices) {
                data[i] /= peak
            }
        }

        val loopStart = (totalSamples * 0.35).toInt()
        val loopEnd = (totalSamples * 0.9).toInt().coerceAtLeast(loopStart + 1)
        return SampleSource(
            rootFrequency = rootFrequency,
            data = data,
            loopStart = loopStart,
            loopEnd = loopEnd,
            oneShot = oneShot,
        )
    }

    private fun shortArrayToLittleEndianBytes(samples: ShortArray): ByteArray {
        val output = ByteArrayOutputStream(samples.size * 2)
        samples.forEach { sample ->
            output.write(sample.toInt() and 0xFF)
            output.write((sample.toInt() shr 8) and 0xFF)
        }
        return output.toByteArray()
    }

    private fun writeWavStream(
        out: OutputStream,
        pcmDataSize: Int,
        sampleRate: Int,
        channels: Int,
        bitsPerSample: Int,
    ) {
        val byteRate = sampleRate * channels * bitsPerSample / 8
        val blockAlign = channels * bitsPerSample / 8
        val chunkSize = 36 + pcmDataSize

        fun writeAscii(text: String) = out.write(text.toByteArray(Charsets.US_ASCII))
        fun writeIntLE(value: Int) {
            out.write(value and 0xFF)
            out.write((value shr 8) and 0xFF)
            out.write((value shr 16) and 0xFF)
            out.write((value shr 24) and 0xFF)
        }

        fun writeShortLE(value: Int) {
            out.write(value and 0xFF)
            out.write((value shr 8) and 0xFF)
        }

        writeAscii("RIFF")
        writeIntLE(chunkSize)
        writeAscii("WAVE")
        writeAscii("fmt ")
        writeIntLE(16)
        writeShortLE(1)
        writeShortLE(channels)
        writeIntLE(sampleRate)
        writeIntLE(byteRate)
        writeShortLE(blockAlign)
        writeShortLE(bitsPerSample)
        writeAscii("data")
        writeIntLE(pcmDataSize)
    }

    private fun midiToFrequency(midi: Int): Double =
        440.0 * 2.0.pow((midi - 69) / 12.0)

    private fun randomSigned(seed: Double, salt: Double): Double =
        sin((seed + salt * 78.233) * 12.9898 + salt * 43758.5453)

    private fun waveformSample(
        voice: SynthVoice,
        frequency: Double,
        timeSeconds: Double,
        sampleIndex: Int,
        seed: Double,
    ): Double {
        val phase = 2.0 * PI * frequency * timeSeconds
        return when (voice) {
            SynthVoice.SINE -> sin(phase)
            SynthVoice.TRIANGLE -> (2.0 / PI) * asin(sin(phase))
            SynthVoice.SQUARE -> if (sin(phase) >= 0.0) 1.0 else -1.0
            SynthVoice.SAW -> {
                val cycle = phase / (2.0 * PI)
                2.0 * (cycle - floor(cycle + 0.5))
            }
            SynthVoice.BELL -> {
                val base = sin(phase)
                val over2 = 0.45 * sin(2.0 * phase)
                val over3 = 0.25 * sin(3.0 * phase)
                base + over2 + over3
            }
            SynthVoice.BASS -> {
                val sub = sin(phase * 0.5)
                val body = sin(phase)
                val upper = 0.15 * sin(2.0 * phase)
                0.6 * body + 0.3 * sub + upper
            }
            SynthVoice.NOISE -> {
                val noise = sin((sampleIndex + 1.0 + seed) * 12.9898) * 0.8
                val body = sin(phase * 0.5) * 0.2
                noise + body
            }
        }
    }

    private fun drumWaveSample(
        midi: Int,
        timeSeconds: Double,
        sampleIndex: Int,
        seed: Double,
        profile: SampleProfile?,
    ): Double {
        if (timeSeconds < 0.0) return 0.0
        val kind = drumKindForMidi(midi)
        val electro = profile == SampleProfile.DRUM_ELECTRO
        val noise = randomSigned(seed = sampleIndex.toDouble() + seed, salt = midi.toDouble() + 0.37)

        return when (kind) {
            DrumKind.KICK -> {
                val baseFreq = if (electro) 58.0 else 48.0
                val startFreq = if (electro) 190.0 else 150.0
                val sweep = startFreq * exp(-timeSeconds * 28.0) + baseFreq
                val phase = 2.0 * PI * sweep * timeSeconds
                val body = sin(phase) * exp(-timeSeconds * 8.5)
                val click = noise * exp(-timeSeconds * 120.0) * (if (electro) 0.22 else 0.14)
                (body + click).coerceIn(-1.0, 1.0)
            }

            DrumKind.SNARE -> {
                val decay = exp(-timeSeconds * if (electro) 18.0 else 14.0)
                val snap = exp(-timeSeconds * 90.0)
                val toneFreq = if (electro) 240.0 else 180.0
                val tone = sin(2.0 * PI * toneFreq * timeSeconds) * exp(-timeSeconds * 24.0) * 0.14
                ((noise * 0.82 * decay) + (tone + noise * 0.15) * snap).coerceIn(-1.0, 1.0)
            }

            DrumKind.HIHAT_CLOSED -> {
                val decay = exp(-timeSeconds * if (electro) 58.0 else 46.0)
                val metal = (
                    sin(2.0 * PI * 6200.0 * timeSeconds) +
                        0.7 * sin(2.0 * PI * 8400.0 * timeSeconds) +
                        0.45 * sin(2.0 * PI * 10200.0 * timeSeconds)
                    ) / 2.15
                ((noise * 0.7 + metal * 0.3) * decay).coerceIn(-1.0, 1.0)
            }

            DrumKind.HIHAT_OPEN -> {
                val decay = exp(-timeSeconds * if (electro) 16.0 else 12.0)
                val metal = (
                    sin(2.0 * PI * 5300.0 * timeSeconds) +
                        0.8 * sin(2.0 * PI * 7600.0 * timeSeconds) +
                        0.5 * sin(2.0 * PI * 9700.0 * timeSeconds)
                    ) / 2.3
                ((noise * 0.68 + metal * 0.32) * decay).coerceIn(-1.0, 1.0)
            }

            DrumKind.CLAP -> {
                val burstA = exp(-((timeSeconds - 0.0) * 90.0).pow(2.0))
                val burstB = exp(-((timeSeconds - 0.02) * 90.0).pow(2.0))
                val burstC = exp(-((timeSeconds - 0.04) * 90.0).pow(2.0))
                val env = (burstA + 0.9 * burstB + 0.75 * burstC) * exp(-timeSeconds * 9.0)
                (noise * env).coerceIn(-1.0, 1.0)
            }

            DrumKind.TOM -> {
                val base = midiToFrequency(midi).coerceIn(70.0, 240.0)
                val freq = base + (if (electro) 44.0 else 26.0) * exp(-timeSeconds * 16.0)
                val tone = sin(2.0 * PI * freq * timeSeconds) * exp(-timeSeconds * 7.2)
                val strike = noise * exp(-timeSeconds * 35.0) * 0.18
                (tone + strike).coerceIn(-1.0, 1.0)
            }

            DrumKind.CYMBAL,
            DrumKind.RIDE,
            DrumKind.OTHER,
            -> {
                val decay = exp(-timeSeconds * if (kind == DrumKind.RIDE) 7.5 else 11.0)
                val metal = (
                    sin(2.0 * PI * 4200.0 * timeSeconds) +
                        0.8 * sin(2.0 * PI * 6400.0 * timeSeconds) +
                        0.55 * sin(2.0 * PI * 9100.0 * timeSeconds)
                    ) / 2.35
                ((noise * 0.62 + metal * 0.38) * decay).coerceIn(-1.0, 1.0)
            }
        }
    }

    private fun drumKindForMidi(midi: Int): DrumKind = when (midi) {
        35, 36 -> DrumKind.KICK
        37, 38, 40 -> DrumKind.SNARE
        39 -> DrumKind.CLAP
        41, 43, 45, 47, 48, 50 -> DrumKind.TOM
        42, 44 -> DrumKind.HIHAT_CLOSED
        46 -> DrumKind.HIHAT_OPEN
        49, 52, 55, 57 -> DrumKind.CYMBAL
        51, 53, 59 -> DrumKind.RIDE
        else -> DrumKind.OTHER
    }

    private fun AudioTrack.stopSafely() {
        runCatching { stop() }
    }

    companion object {
        private const val SAMPLE_RATE = 44_100
        @Volatile
        private var activeTrack: AudioTrack? = null
    }
}

private enum class DrumKind {
    KICK,
    SNARE,
    HIHAT_CLOSED,
    HIHAT_OPEN,
    CLAP,
    TOM,
    CYMBAL,
    RIDE,
    OTHER,
}

data class RenderPlan(
    val bpm: Int,
    val ppq: Int,
    val tracks: List<RenderedTrack>,
    val sectionTimeline: List<RenderSectionTimeline> = emptyList(),
    val totalDurationSec: Double = 0.0,
)

data class RenderSectionTimeline(
    val sectionId: String,
    val startSecond: Double,
    val endSecond: Double,
    val bpm: Int,
)

private data class SampleSource(
    val rootFrequency: Double,
    val data: FloatArray,
    val loopStart: Int,
    val loopEnd: Int,
    val oneShot: Boolean,
)

data class RenderedTrack(
    val track: Track,
    val notes: List<Note>,
)

data class ExportedAudio(
    val uri: Uri,
    val locationHint: String,
)

