import Foundation

// MARK: - PitchMapper

enum PitchMapper {

    private static let degreeToSemitone: [Int: Int] = [
        1: 0,
        2: 2,
        3: 4,
        4: 5,
        5: 7,
        6: 9,
        7: 11,
    ]

    private static let pitchClassNames: [String] = [
        "C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B",
    ]

    static func toMidiPitch(
        degree: Int,
        accidentalSemitone: Int,
        octaveShift: Int,
        transposeSemitone: Int,
        c4Midi: Int = 60
    ) -> Int {
        let base = degreeToSemitone[degree] ?? 0
        let raw = c4Midi + base + accidentalSemitone + octaveShift * 12 + transposeSemitone
        return min(max(raw, 0), 127)
    }

    static func midiToName(midi: Int) -> String {
        let pitchClass = ((midi % 12) + 12) % 12
        let octave = midi / 12 - 1
        return "\(pitchClassNames[pitchClass])\(octave)"
    }

    static func semitoneToKeyLabel(semitone: Int) -> String {
        let normalized = ((semitone % 12) + 12) % 12
        return pitchClassNames[normalized]
    }
}
