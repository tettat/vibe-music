package com.vibemusic.offline.b001

import com.vibemusic.core.model.NotationBlock
import com.vibemusic.core.model.Project
import com.vibemusic.core.model.Section
import com.vibemusic.core.model.TimeSignature
import com.vibemusic.core.model.Track
import com.vibemusic.core.model.InstrumentEngine
import com.vibemusic.core.model.TrackType
import java.util.UUID

object ProjectFactory {

    fun createDefaultProject(): Project {
        val melody = newTrack(name = "主旋律", type = TrackType.MELODY, channel = 0)
            .copy(notationBlock = NotationBlock(rawText = "1 2 3- 5 6 5- 3 2 1--"))
        val chords = newTrack(name = "和声伴奏", type = TrackType.CHORD, channel = 1)
            .copy(notationBlock = NotationBlock(rawText = "[1 3 5]- [4 6 1^]- [5 7 2^]- [1 3 5]-"))
        val sectionId = UUID.randomUUID().toString()

        return Project(
            id = UUID.randomUUID().toString(),
            name = "未命名草稿",
            bpm = 96,
            timeSignature = TimeSignature(4, 4),
            displayTransposeSemitone = 0,
            tracks = listOf(melody, chords),
            sections = listOf(
                Section(
                    id = sectionId,
                    name = "片段1",
                    bpm = 96,
                    timeSignature = TimeSignature(4, 4),
                    tracks = listOf(melody, chords),
                ),
            ),
            activeSectionId = sectionId,
        )
    }

    fun newTrack(
        name: String,
        type: TrackType,
        channel: Int,
    ): Track {
        val normalizedChannel = when (type) {
            TrackType.DRUM -> 9
            else -> channel.coerceIn(0, 15).let { if (it == 9) 8 else it }
        }
        return Track(
            id = UUID.randomUUID().toString(),
            name = name,
            type = type,
            channel = normalizedChannel,
            instrumentEngine = InstrumentEngine.SYNTH,
            instrument = InstrumentCatalog.defaultForType(type, InstrumentEngine.SYNTH),
            notationBlock = NotationBlock(
                rawText = if (type == TrackType.DRUM) {
                    "[1 3] [2 3] [1 3] [2 3] [1 3] [2 3] [1 3] [2 3]"
                } else {
                    "1 0 1 0"
                },
            ),
        )
    }
}
