package com.vibemusic.core.notation

object PitchMapper {

    private val degreeToSemitone = mapOf(
        1 to 0,
        2 to 2,
        3 to 4,
        4 to 5,
        5 to 7,
        6 to 9,
        7 to 11,
    )

    private val pitchClassNames = listOf(
        "C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B",
    )

    fun toMidiPitch(
        degree: Int,
        accidentalSemitone: Int,
        octaveShift: Int,
        transposeSemitone: Int,
        c4Midi: Int = 60,
    ): Int {
        val base = degreeToSemitone[degree] ?: 0
        return (c4Midi + base + accidentalSemitone + octaveShift * 12 + transposeSemitone)
            .coerceIn(0, 127)
    }

    fun midiToName(midi: Int): String {
        val pitchClass = (midi % 12 + 12) % 12
        val octave = midi / 12 - 1
        return "${pitchClassNames[pitchClass]}$octave"
    }

    fun semitoneToKeyLabel(semitone: Int): String {
        val normalized = ((semitone % 12) + 12) % 12
        return pitchClassNames[normalized]
    }
}

