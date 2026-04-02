import Foundation

// MARK: - NotationCompiler

class NotationCompiler {

    private let ppq: Int
    private let baseUnitInBeat: Double

    init(ppq: Int = 480, baseUnitInBeat: Double = 0.5) {
        self.ppq = ppq
        self.baseUnitInBeat = baseUnitInBeat
    }

    func toNotes(
        events: [ParsedNoteEvent],
        transposeSemitone: Int,
        velocity: Int = 92,
        mergeTies: Bool = true,
        dynamicMarks: [ParsedDynamicMark] = []
    ) -> [Note] {
        let clampedVelocity = min(max(velocity, 1), 127)

        let noteDrafts: [NoteDraft] = events.compactMap { event in
            guard let degree = event.degree else { return nil }
            let pitch = PitchMapper.toMidiPitch(
                degree: degree,
                accidentalSemitone: event.accidentalSemitone,
                octaveShift: event.octaveShift,
                transposeSemitone: transposeSemitone
            )

            let startTick = unitsToTick(event.startUnit)
            let durationTick = max(unitsToTick(event.durationUnit), 1)
            let note = Note(
                pitch: pitch,
                startTick: startTick,
                durationTick: durationTick,
                velocity: clampedVelocity,
                tieGroupId: event.tieGroupId
            )
            return NoteDraft(note: note, startUnit: event.startUnit)
        }.sorted { $0.note.startTick < $1.note.startTick }

        if noteDrafts.isEmpty { return [] }

        let totalUnits = events.map { $0.startUnit + $0.durationUnit }.max() ?? 0.0
        let velocityResolver = DynamicVelocityResolver(
            defaultVelocity: clampedVelocity,
            dynamicMarks: dynamicMarks,
            totalUnits: totalUnits
        )

        let notesWithVelocity = noteDrafts.map { draft in
            Note(
                pitch: draft.note.pitch,
                startTick: draft.note.startTick,
                durationTick: draft.note.durationTick,
                velocity: velocityResolver.velocityAt(unit: draft.startUnit),
                tieGroupId: draft.note.tieGroupId
            )
        }

        return mergeTies ? mergeTieSegments(notesWithVelocity) : notesWithVelocity
    }

    // MARK: - Private helpers

    private func unitsToTick(_ units: Double) -> Int64 {
        let raw = (units * baseUnitInBeat * Double(ppq)).rounded()
        return max(Int64(raw), 0)
    }

    private func mergeTieSegments(_ notes: [Note]) -> [Note] {
        if notes.isEmpty { return notes }

        var merged: [Note] = []
        var pending: Note? = nil

        for current in notes {
            guard let active = pending else {
                pending = current
                continue
            }

            let canMerge =
                active.tieGroupId != nil &&
                active.tieGroupId == current.tieGroupId &&
                active.pitch == current.pitch &&
                active.startTick + active.durationTick == current.startTick

            if canMerge {
                pending = Note(
                    pitch: active.pitch,
                    startTick: active.startTick,
                    durationTick: active.durationTick + current.durationTick,
                    velocity: active.velocity,
                    tieGroupId: active.tieGroupId
                )
            } else {
                merged.append(active)
                pending = current
            }
        }

        if let last = pending {
            merged.append(last)
        }

        return merged
    }

    // MARK: - NoteDraft

    private struct NoteDraft {
        let note: Note
        let startUnit: Double
    }
}

// MARK: - DynamicVelocityResolver

private class DynamicVelocityResolver {

    private let defaultVelocity: Int
    private let setMarks: [ParsedDynamicMark]
    private let ramps: [RampSegment]

    init(
        defaultVelocity: Int,
        dynamicMarks: [ParsedDynamicMark],
        totalUnits: Double
    ) {
        self.defaultVelocity = defaultVelocity
        self.setMarks = dynamicMarks
            .filter { $0.type == .setLevel && $0.level != nil }
            .sorted { $0.startUnit < $1.startUnit }

        let sortedMarks = dynamicMarks.sorted { $0.startUnit < $1.startUnit }
        self.ramps = DynamicVelocityResolver.buildRampSegments(
            marks: sortedMarks,
            totalUnits: totalUnits,
            defaultVelocity: defaultVelocity,
            setMarks: self.setMarks
        )
    }

    func velocityAt(unit: Double) -> Int {
        let base = levelVelocityAtUnit(unit)
        guard let ramp = ramps.last(where: { unit >= $0.startUnit && unit < $0.endUnit }) else {
            return base
        }
        let length = max(ramp.endUnit - ramp.startUnit, 1e-6)
        let t = min(max((unit - ramp.startUnit) / length, 0.0), 1.0)
        let interpolated = Double(ramp.startVelocity) + Double(ramp.endVelocity - ramp.startVelocity) * t
        return min(max(Int(interpolated.rounded()), 1), 127)
    }

    private func levelVelocityAtUnit(_ unit: Double) -> Int {
        guard let mark = setMarks.last(where: { $0.startUnit <= unit }) else {
            return defaultVelocity
        }
        return min(max(mark.level?.velocity ?? defaultVelocity, 1), 127)
    }

    private static func buildRampSegments(
        marks: [ParsedDynamicMark],
        totalUnits: Double,
        defaultVelocity: Int,
        setMarks: [ParsedDynamicMark]
    ) -> [RampSegment] {
        if marks.isEmpty || totalUnits <= 0.0 { return [] }
        var segments: [RampSegment] = []

        for (idx, mark) in marks.enumerated() {
            let isStart = mark.type == .crescStart || mark.type == .descrescStart
            if !isStart { continue }

            let startUnit = mark.startUnit
            let stopIndex = findRampStopIndex(
                marks: marks,
                fromExclusive: idx,
                rampType: mark.type
            )
            let endUnit: Double
            if stopIndex >= 0 {
                endUnit = marks[stopIndex].startUnit
            } else {
                endUnit = totalUnits
            }
            if endUnit <= startUnit + 1e-6 { continue }

            // Compute startVelocity using same logic as levelVelocityAtUnit
            let startVelocity: Int
            if let lastSet = setMarks.last(where: { $0.startUnit <= startUnit }) {
                startVelocity = min(max(lastSet.level?.velocity ?? defaultVelocity, 1), 127)
            } else {
                startVelocity = defaultVelocity
            }

            let stopMark: ParsedDynamicMark? = stopIndex >= 0 ? marks[stopIndex] : nil
            let endVelocity: Int
            if stopMark?.type == .setLevel {
                endVelocity = stopMark?.level?.velocity ?? startVelocity
            } else if mark.type == .crescStart {
                endVelocity = min(max(startVelocity + 24, 1), 127)
            } else {
                endVelocity = min(max(startVelocity - 24, 1), 127)
            }

            segments.append(RampSegment(
                startUnit: startUnit,
                endUnit: endUnit,
                startVelocity: startVelocity,
                endVelocity: endVelocity
            ))
        }

        return segments
    }

    private static func findRampStopIndex(
        marks: [ParsedDynamicMark],
        fromExclusive: Int,
        rampType: DynamicMarkType
    ) -> Int {
        var i = fromExclusive + 1
        while i < marks.count {
            let type = marks[i].type
            let isStop: Bool
            switch rampType {
            case .crescStart:
                isStop = type == .crescEnd ||
                    type == .setLevel ||
                    type == .crescStart ||
                    type == .descrescStart
            case .descrescStart:
                isStop = type == .descrescEnd ||
                    type == .setLevel ||
                    type == .crescStart ||
                    type == .descrescStart
            default:
                isStop = false
            }
            if isStop { return i }
            i += 1
        }
        return -1
    }

    private struct RampSegment {
        let startUnit: Double
        let endUnit: Double
        let startVelocity: Int
        let endVelocity: Int
    }
}
