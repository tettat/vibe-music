package com.vibemusic.core.model

import kotlinx.serialization.Serializable

@Serializable
data class Project(
    val id: String,
    val name: String,
    val saveVersion: Int = 0,
    val bpm: Int = 96,
    val timeSignature: TimeSignature = TimeSignature(),
    val keySignature: KeySignature = KeySignature.C,
    val ppq: Int = 480,
    val loopRange: LoopRange? = null,
    val displayTransposeSemitone: Int = 0,
    val tracks: List<Track> = emptyList(),
    val sections: List<Section> = emptyList(),
    val activeSectionId: String? = null,
)

@Serializable
data class Section(
    val id: String,
    val name: String,
    val bpm: Int = 96,
    val timeSignature: TimeSignature = TimeSignature(),
    val keySignature: KeySignature = KeySignature.C,
    val displayTransposeSemitone: Int = 0,
    val tracks: List<Track> = emptyList(),
)

@Serializable
data class TimeSignature(
    val numerator: Int = 4,
    val denominator: Int = 4,
)

@Serializable
data class LoopRange(
    val startTick: Long,
    val endTick: Long,
)

@Serializable
enum class TrackType {
    MELODY,
    CHORD,
    DRUM,
}

@Serializable
enum class InstrumentEngine {
    SYNTH,
    SAMPLED,
}

@Serializable
data class Track(
    val id: String,
    val name: String,
    val type: TrackType = TrackType.MELODY,
    val channel: Int = 0,
    val relativeTransposeSemitone: Int = 0,
    val instrumentEngine: InstrumentEngine = InstrumentEngine.SYNTH,
    val instrument: Int = 0,
    val volume: Float = 0.85f,
    val pan: Float = 0f,
    val mute: Boolean = false,
    val solo: Boolean = false,
    val humanizeEnabled: Boolean = false,
    val humanizeAmount: Float = 0.35f,
    val notationBlock: NotationBlock = NotationBlock(rawText = ""),
)

@Serializable
data class Note(
    val pitch: Int,
    val startTick: Long,
    val durationTick: Long,
    val velocity: Int = 92,
    val tieGroupId: String? = null,
)

@Serializable
data class ChordEvent(
    val root: String,
    val quality: ChordQuality,
    val inversion: Int = 0,
    val startTick: Long,
    val durationTick: Long,
)

@Serializable
enum class ChordQuality {
    MAJ,
    MIN,
    DOM7,
    SUS,
    DIM,
    AUG,
}

@Serializable
data class NotationBlock(
    val rawText: String,
    val parseTree: String? = null,
    val diagnostics: List<NotationDiagnostic> = emptyList(),
)

@Serializable
data class NotationDiagnostic(
    val message: String,
    val position: Int,
    val severity: DiagnosticSeverity = DiagnosticSeverity.ERROR,
)

@Serializable
enum class DiagnosticSeverity {
    ERROR,
    WARNING,
}

@Serializable
enum class KeySignature(
    val displayName: String,
    val semitoneOffsetFromC: Int,
) {
    C("C", 0),
    DB("Db", 1),
    D("D", 2),
    EB("Eb", 3),
    E("E", 4),
    F("F", 5),
    GB("Gb", 6),
    G("G", 7),
    AB("Ab", 8),
    A("A", 9),
    BB("Bb", 10),
    B("B", 11),
}

@Serializable
data class ParsedNoteEvent(
    val startUnit: Double,
    val durationUnit: Double,
    val degree: Int?,
    val accidentalSemitone: Int,
    val octaveShift: Int,
    val tieGroupId: String? = null,
    val source: String,
)

