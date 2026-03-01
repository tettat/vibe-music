package com.vibemusic.core.notation

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.test.fail

class NotationParserTest {

    private val parser = NotationParser()

    @Test
    fun parsesDashDurationsByFormula() {
        val result = parser.parse("--1 1 1--")

        assertEquals(3, result.events.size)
        assertEquals(0.25, result.events[0].durationUnit)
        assertEquals(1.0, result.events[1].durationUnit)
        assertEquals(4.0, result.events[2].durationUnit)
    }

    @Test
    fun parsesChordWithSharedDurationSuffix() {
        val result = parser.parse("[1 3 5]-")

        assertEquals(3, result.events.size)
        assertTrue(result.events.all { it.durationUnit == 2.0 })
    }

    @Test
    fun parsesChordWithDurationPrefix() {
        val result = parser.parse("-[1 b3 5]")

        assertEquals(3, result.events.size)
        assertTrue(result.events.all { it.durationUnit == 0.5 })
    }

    @Test
    fun parsesChordWithBothPrefixAndSuffix() {
        val result = parser.parse("--[1 3 5]-")

        assertEquals(3, result.events.size)
        assertTrue(result.events.all { it.durationUnit == 0.5 })
    }

    @Test
    fun flagsInvalidTiePitch() {
        val result = parser.parse("1 + 2")

        assertTrue(result.diagnostics.any { it.message.contains("同一最终音高") })
    }

    @Test
    fun parsesAccidentalsAndOctave() {
        val result = parser.parse("#1 b3 n4 5^^ 6_")

        assertEquals(5, result.events.size)
        assertEquals(1, result.events[0].accidentalSemitone)
        assertEquals(-1, result.events[1].accidentalSemitone)
        assertEquals(2, result.events[3].octaveShift)
        assertEquals(-1, result.events[4].octaveShift)
    }

    @Test
    fun parsesDynamicMarksWithoutAdvancingTimeline() {
        val result = parser.parse("mp 1 2 ff 3 << 4 !<")

        assertEquals(4, result.events.size)
        assertEquals(4, result.dynamicMarks.size)
        assertEquals(0.0, result.events[0].startUnit)
        assertEquals(2.0, result.events[2].startUnit)
        assertEquals(DynamicMarkType.SET_LEVEL, result.dynamicMarks[0].type)
        assertEquals(DynamicLevel.MP, result.dynamicMarks[0].level)
        assertEquals(DynamicMarkType.CRESC_START, result.dynamicMarks[2].type)
    }

    @Test
    fun doesNotCrashOnIncompleteInputDuringDeletion() {
        val candidates = listOf(
            "-",
            "1 +",
            "[1 3 5",
            "(1 2 3",
            "1 + ",
            "##",
            "mf ",
            "<<",
        )

        candidates.forEach { sample ->
            runCatching { parser.parse(sample) }
                .onFailure { fail("parser should not crash for '$sample': ${it.message}") }
        }
    }
}
