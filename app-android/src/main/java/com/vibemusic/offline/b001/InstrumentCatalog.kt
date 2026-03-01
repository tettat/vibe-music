package com.vibemusic.offline.b001

import com.vibemusic.core.model.InstrumentEngine
import com.vibemusic.core.model.TrackType

enum class SynthVoice {
    SINE,
    TRIANGLE,
    SAW,
    SQUARE,
    BELL,
    BASS,
    NOISE,
}

enum class SampleProfile {
    PIANO,
    GUITAR,
    STRINGS,
    BASS,
    LEAD,
    FLUTE,
    EP,
    PAD,
    BRASS,
    VIOLIN,
    XYLOPHONE,
    PLUCK,
    SYNTH_BASS,
    DRUM_ACOUSTIC,
    DRUM_ELECTRO,
}

data class InstrumentPreset(
    val id: Int,
    val label: String,
    val gmProgram: Int,
    val engine: InstrumentEngine,
    val voice: SynthVoice,
    val gain: Float,
    val attackMs: Int,
    val releaseMs: Int,
    val drumLike: Boolean = false,
    val sampleProfile: SampleProfile? = null,
)

object InstrumentCatalog {

    private val melodicSynthPresets = listOf(
        InstrumentPreset(id = 0, label = "钢琴（合成）", gmProgram = 0, engine = InstrumentEngine.SYNTH, voice = SynthVoice.BELL, gain = 1.0f, attackMs = 8, releaseMs = 60),
        InstrumentPreset(id = 1, label = "原声吉他（合成）", gmProgram = 24, engine = InstrumentEngine.SYNTH, voice = SynthVoice.SAW, gain = 0.9f, attackMs = 5, releaseMs = 45),
        InstrumentPreset(id = 2, label = "弦乐（合成）", gmProgram = 48, engine = InstrumentEngine.SYNTH, voice = SynthVoice.TRIANGLE, gain = 0.85f, attackMs = 30, releaseMs = 120),
        InstrumentPreset(id = 3, label = "电贝斯（合成）", gmProgram = 33, engine = InstrumentEngine.SYNTH, voice = SynthVoice.BASS, gain = 0.95f, attackMs = 6, releaseMs = 70),
        InstrumentPreset(id = 4, label = "主音合成", gmProgram = 80, engine = InstrumentEngine.SYNTH, voice = SynthVoice.SQUARE, gain = 0.85f, attackMs = 5, releaseMs = 50),
        InstrumentPreset(id = 5, label = "长笛（合成）", gmProgram = 73, engine = InstrumentEngine.SYNTH, voice = SynthVoice.SINE, gain = 0.8f, attackMs = 20, releaseMs = 80),
        InstrumentPreset(id = 6, label = "电钢琴（合成）", gmProgram = 4, engine = InstrumentEngine.SYNTH, voice = SynthVoice.BELL, gain = 0.9f, attackMs = 6, releaseMs = 65),
        InstrumentPreset(id = 7, label = "Pad 氛围（合成）", gmProgram = 89, engine = InstrumentEngine.SYNTH, voice = SynthVoice.TRIANGLE, gain = 0.75f, attackMs = 45, releaseMs = 180),
        InstrumentPreset(id = 8, label = "铜管（合成）", gmProgram = 61, engine = InstrumentEngine.SYNTH, voice = SynthVoice.SAW, gain = 0.82f, attackMs = 15, releaseMs = 80),
        InstrumentPreset(id = 9, label = "小提琴（合成）", gmProgram = 40, engine = InstrumentEngine.SYNTH, voice = SynthVoice.TRIANGLE, gain = 0.86f, attackMs = 25, releaseMs = 130),
        InstrumentPreset(id = 10, label = "木琴（合成）", gmProgram = 13, engine = InstrumentEngine.SYNTH, voice = SynthVoice.BELL, gain = 0.88f, attackMs = 2, releaseMs = 40),
        InstrumentPreset(id = 11, label = "拨弦（合成）", gmProgram = 45, engine = InstrumentEngine.SYNTH, voice = SynthVoice.SQUARE, gain = 0.82f, attackMs = 4, releaseMs = 50),
        InstrumentPreset(id = 12, label = "合成贝斯", gmProgram = 38, engine = InstrumentEngine.SYNTH, voice = SynthVoice.BASS, gain = 0.9f, attackMs = 5, releaseMs = 75),
    )

    private val melodicSamplePresets = listOf(
        InstrumentPreset(id = 200, label = "钢琴（采样）", gmProgram = 0, engine = InstrumentEngine.SAMPLED, voice = SynthVoice.BELL, gain = 1.0f, attackMs = 5, releaseMs = 120, sampleProfile = SampleProfile.PIANO),
        InstrumentPreset(id = 201, label = "原声吉他（采样）", gmProgram = 24, engine = InstrumentEngine.SAMPLED, voice = SynthVoice.SAW, gain = 0.9f, attackMs = 4, releaseMs = 80, sampleProfile = SampleProfile.GUITAR),
        InstrumentPreset(id = 202, label = "弦乐（采样）", gmProgram = 48, engine = InstrumentEngine.SAMPLED, voice = SynthVoice.TRIANGLE, gain = 0.82f, attackMs = 30, releaseMs = 200, sampleProfile = SampleProfile.STRINGS),
        InstrumentPreset(id = 203, label = "电贝斯（采样）", gmProgram = 33, engine = InstrumentEngine.SAMPLED, voice = SynthVoice.BASS, gain = 0.95f, attackMs = 6, releaseMs = 120, sampleProfile = SampleProfile.BASS),
        InstrumentPreset(id = 204, label = "主音（采样）", gmProgram = 80, engine = InstrumentEngine.SAMPLED, voice = SynthVoice.SQUARE, gain = 0.84f, attackMs = 5, releaseMs = 80, sampleProfile = SampleProfile.LEAD),
        InstrumentPreset(id = 205, label = "长笛（采样）", gmProgram = 73, engine = InstrumentEngine.SAMPLED, voice = SynthVoice.SINE, gain = 0.78f, attackMs = 20, releaseMs = 120, sampleProfile = SampleProfile.FLUTE),
        InstrumentPreset(id = 206, label = "电钢琴（采样）", gmProgram = 4, engine = InstrumentEngine.SAMPLED, voice = SynthVoice.BELL, gain = 0.9f, attackMs = 5, releaseMs = 100, sampleProfile = SampleProfile.EP),
        InstrumentPreset(id = 207, label = "Pad（采样）", gmProgram = 89, engine = InstrumentEngine.SAMPLED, voice = SynthVoice.TRIANGLE, gain = 0.72f, attackMs = 40, releaseMs = 250, sampleProfile = SampleProfile.PAD),
        InstrumentPreset(id = 208, label = "铜管（采样）", gmProgram = 61, engine = InstrumentEngine.SAMPLED, voice = SynthVoice.SAW, gain = 0.8f, attackMs = 12, releaseMs = 120, sampleProfile = SampleProfile.BRASS),
        InstrumentPreset(id = 209, label = "小提琴（采样）", gmProgram = 40, engine = InstrumentEngine.SAMPLED, voice = SynthVoice.TRIANGLE, gain = 0.84f, attackMs = 22, releaseMs = 180, sampleProfile = SampleProfile.VIOLIN),
        InstrumentPreset(id = 210, label = "木琴（采样）", gmProgram = 13, engine = InstrumentEngine.SAMPLED, voice = SynthVoice.BELL, gain = 0.85f, attackMs = 2, releaseMs = 80, sampleProfile = SampleProfile.XYLOPHONE),
        InstrumentPreset(id = 211, label = "拨弦（采样）", gmProgram = 45, engine = InstrumentEngine.SAMPLED, voice = SynthVoice.SQUARE, gain = 0.82f, attackMs = 3, releaseMs = 90, sampleProfile = SampleProfile.PLUCK),
        InstrumentPreset(id = 212, label = "合成贝斯（采样）", gmProgram = 38, engine = InstrumentEngine.SAMPLED, voice = SynthVoice.BASS, gain = 0.9f, attackMs = 4, releaseMs = 140, sampleProfile = SampleProfile.SYNTH_BASS),
    )

    private val synthDrumPreset = InstrumentPreset(
        id = 128,
        label = "鼓组（标准合成）",
        gmProgram = 0,
        engine = InstrumentEngine.SYNTH,
        voice = SynthVoice.NOISE,
        gain = 0.75f,
        attackMs = 1,
        releaseMs = 35,
        drumLike = true,
    )

    private val synthElectronicDrumPreset = InstrumentPreset(
        id = 129,
        label = "鼓组（电子合成）",
        gmProgram = 24,
        engine = InstrumentEngine.SYNTH,
        voice = SynthVoice.NOISE,
        gain = 0.7f,
        attackMs = 1,
        releaseMs = 18,
        drumLike = true,
    )

    private val synthTightDrumPreset = InstrumentPreset(
        id = 130,
        label = "鼓组（紧凑合成）",
        gmProgram = 16,
        engine = InstrumentEngine.SYNTH,
        voice = SynthVoice.NOISE,
        gain = 0.8f,
        attackMs = 1,
        releaseMs = 12,
        drumLike = true,
    )

    private val synthLofiDrumPreset = InstrumentPreset(
        id = 131,
        label = "鼓组（LoFi 合成）",
        gmProgram = 25,
        engine = InstrumentEngine.SYNTH,
        voice = SynthVoice.NOISE,
        gain = 0.64f,
        attackMs = 2,
        releaseMs = 60,
        drumLike = true,
    )

    private val sampledDrumPreset = InstrumentPreset(
        id = 228,
        label = "鼓组（标准采样）",
        gmProgram = 0,
        engine = InstrumentEngine.SAMPLED,
        voice = SynthVoice.NOISE,
        gain = 0.75f,
        attackMs = 1,
        releaseMs = 50,
        drumLike = true,
        sampleProfile = SampleProfile.DRUM_ACOUSTIC,
    )

    private val sampledElectronicDrumPreset = InstrumentPreset(
        id = 229,
        label = "鼓组（电子采样）",
        gmProgram = 24,
        engine = InstrumentEngine.SAMPLED,
        voice = SynthVoice.NOISE,
        gain = 0.72f,
        attackMs = 1,
        releaseMs = 35,
        drumLike = true,
        sampleProfile = SampleProfile.DRUM_ELECTRO,
    )

    private val sampledTrapDrumPreset = InstrumentPreset(
        id = 230,
        label = "鼓组（Trap 采样）",
        gmProgram = 25,
        engine = InstrumentEngine.SAMPLED,
        voice = SynthVoice.NOISE,
        gain = 0.8f,
        attackMs = 1,
        releaseMs = 24,
        drumLike = true,
        sampleProfile = SampleProfile.DRUM_ELECTRO,
    )

    private val sampledLofiDrumPreset = InstrumentPreset(
        id = 231,
        label = "鼓组（LoFi 采样）",
        gmProgram = 1,
        engine = InstrumentEngine.SAMPLED,
        voice = SynthVoice.NOISE,
        gain = 0.68f,
        attackMs = 2,
        releaseMs = 70,
        drumLike = true,
        sampleProfile = SampleProfile.DRUM_ACOUSTIC,
    )

    private val synthDrumPresets = listOf(
        synthDrumPreset,
        synthElectronicDrumPreset,
        synthTightDrumPreset,
        synthLofiDrumPreset,
    )

    private val sampledDrumPresets = listOf(
        sampledDrumPreset,
        sampledElectronicDrumPreset,
        sampledTrapDrumPreset,
        sampledLofiDrumPreset,
    )

    val allPresets: List<InstrumentPreset> =
        melodicSynthPresets + melodicSamplePresets + synthDrumPresets + sampledDrumPresets

    fun defaultForType(
        type: TrackType,
        engine: InstrumentEngine = InstrumentEngine.SYNTH,
    ): Int = when (type) {
        TrackType.DRUM -> when (engine) {
            InstrumentEngine.SYNTH -> synthDrumPreset.id
            InstrumentEngine.SAMPLED -> sampledDrumPreset.id
        }

        else -> when (engine) {
            InstrumentEngine.SYNTH -> melodicSynthPresets.first().id
            InstrumentEngine.SAMPLED -> melodicSamplePresets.first().id
        }
    }

    fun selectableForType(
        type: TrackType,
        engine: InstrumentEngine,
    ): List<InstrumentPreset> = when (type) {
        TrackType.DRUM -> when (engine) {
            InstrumentEngine.SYNTH -> synthDrumPresets
            InstrumentEngine.SAMPLED -> sampledDrumPresets
        }

        else -> when (engine) {
            InstrumentEngine.SYNTH -> melodicSynthPresets
            InstrumentEngine.SAMPLED -> melodicSamplePresets
        }
    }

    fun byId(id: Int): InstrumentPreset = allPresets.firstOrNull { it.id == id } ?: melodicSynthPresets.first()

    fun normalizeInstrument(
        type: TrackType,
        engine: InstrumentEngine,
        currentInstrumentId: Int,
    ): Int {
        val options = selectableForType(type, engine)
        return if (options.any { it.id == currentInstrumentId }) {
            currentInstrumentId
        } else {
            defaultForType(type, engine)
        }
    }

    fun labelFor(id: Int): String = byId(id).label
}
