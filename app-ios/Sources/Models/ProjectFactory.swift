import Foundation

enum ProjectFactory {

    static func createDefaultProject() -> Project {
        let melody = newTrack(name: "主旋律", type: .melody, channel: 0)
            .withNotationBlock(NotationBlock(rawText: "1 2 3- 5 6 5- 3 2 1--"))
        let chords = newTrack(name: "和声伴奏", type: .chord, channel: 1)
            .withNotationBlock(NotationBlock(rawText: "[1 3 5]- [4 6 1^]- [5 7 2^]- [1 3 5]-"))
        let sectionId = UUID().uuidString

        return Project(
            id: UUID().uuidString,
            name: "未命名草稿",
            bpm: 96,
            timeSignature: TimeSignature(numerator: 4, denominator: 4),
            displayTransposeSemitone: 0,
            tracks: [melody, chords],
            sections: [
                Section(
                    id: sectionId,
                    name: "片段1",
                    bpm: 96,
                    timeSignature: TimeSignature(numerator: 4, denominator: 4),
                    tracks: [melody, chords]
                ),
            ],
            activeSectionId: sectionId
        )
    }

    static func newTrack(name: String, type: TrackType, channel: Int) -> Track {
        let normalizedChannel: Int
        switch type {
        case .drum:
            normalizedChannel = 9
        default:
            let clamped = min(max(channel, 0), 15)
            normalizedChannel = clamped == 9 ? 8 : clamped
        }

        let defaultRawText: String
        switch type {
        case .drum:
            defaultRawText = "[1 3] [2 3] [1 3] [2 3] [1 3] [2 3] [1 3] [2 3]"
        default:
            defaultRawText = "1 0 1 0"
        }

        return Track(
            id: UUID().uuidString,
            name: name,
            type: type,
            channel: normalizedChannel,
            instrumentEngine: .synth,
            instrument: InstrumentCatalog.defaultForType(type: type, engine: .synth),
            notationBlock: NotationBlock(rawText: defaultRawText)
        )
    }
}

// MARK: - Track convenience

private extension Track {
    func withNotationBlock(_ block: NotationBlock) -> Track {
        var copy = self
        copy.notationBlock = block
        return copy
    }
}
