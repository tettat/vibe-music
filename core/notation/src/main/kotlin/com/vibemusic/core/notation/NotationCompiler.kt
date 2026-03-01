package com.vibemusic.core.notation

import com.vibemusic.core.model.Note
import com.vibemusic.core.model.ParsedNoteEvent
import kotlin.math.roundToInt
import kotlin.math.roundToLong

class NotationCompiler(
    private val ppq: Int = 480,
    private val baseUnitInBeat: Double = 0.5,
) {

    fun toNotes(
        events: List<ParsedNoteEvent>,
        transposeSemitone: Int,
        velocity: Int = 92,
        mergeTies: Boolean = true,
        dynamicMarks: List<ParsedDynamicMark> = emptyList(),
    ): List<Note> {
        val noteDrafts = events.mapNotNull { event ->
            val degree = event.degree ?: return@mapNotNull null
            val pitch = PitchMapper.toMidiPitch(
                degree = degree,
                accidentalSemitone = event.accidentalSemitone,
                octaveShift = event.octaveShift,
                transposeSemitone = transposeSemitone,
            )

            val startTick = unitsToTick(event.startUnit)
            val durationTick = unitsToTick(event.durationUnit).coerceAtLeast(1L)
            NoteDraft(
                note = Note(
                    pitch = pitch,
                    startTick = startTick,
                    durationTick = durationTick,
                    velocity = velocity.coerceIn(1, 127),
                    tieGroupId = event.tieGroupId,
                ),
                startUnit = event.startUnit,
            )
        }.sortedBy { it.note.startTick }

        if (noteDrafts.isEmpty()) return emptyList()

        val totalUnits = events.maxOfOrNull { it.startUnit + it.durationUnit } ?: 0.0
        val velocityResolver = DynamicVelocityResolver(
            defaultVelocity = velocity.coerceIn(1, 127),
            dynamicMarks = dynamicMarks,
            totalUnits = totalUnits,
        )

        val notesWithVelocity = noteDrafts.map { draft ->
            draft.note.copy(velocity = velocityResolver.velocityAt(draft.startUnit))
        }

        return if (mergeTies) mergeTieSegments(notesWithVelocity) else notesWithVelocity
    }

    private fun unitsToTick(units: Double): Long =
        (units * baseUnitInBeat * ppq).roundToLong().coerceAtLeast(0)

    private fun mergeTieSegments(notes: List<Note>): List<Note> {
        if (notes.isEmpty()) return notes

        val merged = mutableListOf<Note>()
        var pending: Note? = null

        fun flushPending() {
            pending?.let { merged += it }
            pending = null
        }

        notes.forEach { current ->
            val active = pending
            if (active == null) {
                pending = current
                return@forEach
            }

            val canMerge =
                active.tieGroupId != null &&
                    active.tieGroupId == current.tieGroupId &&
                    active.pitch == current.pitch &&
                    active.startTick + active.durationTick == current.startTick

            if (canMerge) {
                pending = active.copy(durationTick = active.durationTick + current.durationTick)
            } else {
                flushPending()
                pending = current
            }
        }

        flushPending()
        return merged
    }

    private data class NoteDraft(
        val note: Note,
        val startUnit: Double,
    )
}

private class DynamicVelocityResolver(
    private val defaultVelocity: Int,
    dynamicMarks: List<ParsedDynamicMark>,
    totalUnits: Double,
) {
    private val setMarks = dynamicMarks
        .filter { it.type == DynamicMarkType.SET_LEVEL && it.level != null }
        .sortedBy { it.startUnit }

    private val ramps = buildRampSegments(
        marks = dynamicMarks.sortedBy { it.startUnit },
        totalUnits = totalUnits,
    )

    fun velocityAt(unit: Double): Int {
        val base = levelVelocityAtUnit(unit)
        val ramp = ramps.lastOrNull { unit >= it.startUnit && unit < it.endUnit } ?: return base
        val length = (ramp.endUnit - ramp.startUnit).coerceAtLeast(1e-6)
        val t = ((unit - ramp.startUnit) / length).coerceIn(0.0, 1.0)
        val interpolated = ramp.startVelocity + (ramp.endVelocity - ramp.startVelocity) * t
        return interpolated.roundToInt().coerceIn(1, 127)
    }

    private fun levelVelocityAtUnit(unit: Double): Int {
        val mark = setMarks.lastOrNull { it.startUnit <= unit }
        return mark?.level?.velocity?.coerceIn(1, 127) ?: defaultVelocity
    }

    private fun buildRampSegments(
        marks: List<ParsedDynamicMark>,
        totalUnits: Double,
    ): List<RampSegment> {
        if (marks.isEmpty() || totalUnits <= 0.0) return emptyList()
        val segments = mutableListOf<RampSegment>()

        marks.forEachIndexed { index, mark ->
            val isStart = mark.type == DynamicMarkType.CRESC_START || mark.type == DynamicMarkType.DECRESC_START
            if (!isStart) return@forEachIndexed

            val startUnit = mark.startUnit
            val stopIndex = findRampStopIndex(
                marks = marks,
                fromExclusive = index,
                rampType = mark.type,
            )
            val endUnit = if (stopIndex >= 0) {
                marks[stopIndex].startUnit
            } else {
                totalUnits
            }
            if (endUnit <= startUnit + 1e-6) return@forEachIndexed

            val startVelocity = levelVelocityAtUnit(startUnit)
            val stopMark = if (stopIndex >= 0) marks[stopIndex] else null
            val endVelocity = when {
                stopMark?.type == DynamicMarkType.SET_LEVEL -> stopMark.level?.velocity ?: startVelocity
                mark.type == DynamicMarkType.CRESC_START -> (startVelocity + 24).coerceIn(1, 127)
                else -> (startVelocity - 24).coerceIn(1, 127)
            }

            segments += RampSegment(
                startUnit = startUnit,
                endUnit = endUnit,
                startVelocity = startVelocity,
                endVelocity = endVelocity,
            )
        }

        return segments
    }

    private fun findRampStopIndex(
        marks: List<ParsedDynamicMark>,
        fromExclusive: Int,
        rampType: DynamicMarkType,
    ): Int {
        var i = fromExclusive + 1
        while (i < marks.size) {
            val type = marks[i].type
            val isStop = when (rampType) {
                DynamicMarkType.CRESC_START -> {
                    type == DynamicMarkType.CRESC_END ||
                        type == DynamicMarkType.SET_LEVEL ||
                        type == DynamicMarkType.CRESC_START ||
                        type == DynamicMarkType.DECRESC_START
                }
                DynamicMarkType.DECRESC_START -> {
                    type == DynamicMarkType.DECRESC_END ||
                        type == DynamicMarkType.SET_LEVEL ||
                        type == DynamicMarkType.CRESC_START ||
                        type == DynamicMarkType.DECRESC_START
                }
                else -> false
            }
            if (isStop) return i
            i += 1
        }
        return -1
    }

    private data class RampSegment(
        val startUnit: Double,
        val endUnit: Double,
        val startVelocity: Int,
        val endVelocity: Int,
    )
}
