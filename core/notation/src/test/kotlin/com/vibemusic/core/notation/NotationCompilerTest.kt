package com.vibemusic.core.notation

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class NotationCompilerTest {

    private val parser = NotationParser()

    @Test
    fun appliesSetLevelDynamicsToVelocity() {
        val parsed = parser.parse("mf 1 2 f 3 p 4")
        val compiler = NotationCompiler(ppq = 480)

        val notes = compiler.toNotes(
            events = parsed.events,
            dynamicMarks = parsed.dynamicMarks,
            transposeSemitone = 0,
            velocity = 90,
        )

        assertEquals(4, notes.size)
        assertEquals(84, notes[0].velocity)
        assertEquals(84, notes[1].velocity)
        assertEquals(100, notes[2].velocity)
        assertEquals(52, notes[3].velocity)
    }

    @Test
    fun appliesCrescendoWithinMarkedRange() {
        val parsed = parser.parse("mp 1 << 2 3 !< 4")
        val compiler = NotationCompiler(ppq = 480)

        val notes = compiler.toNotes(
            events = parsed.events,
            dynamicMarks = parsed.dynamicMarks,
            transposeSemitone = 0,
            velocity = 90,
        )

        assertEquals(4, notes.size)
        assertEquals(68, notes[0].velocity)
        assertEquals(68, notes[1].velocity)
        assertTrue(notes[2].velocity > notes[1].velocity)
        assertEquals(68, notes[3].velocity)
    }
}
