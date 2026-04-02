import Foundation

// MARK: - Project

struct Project: Codable, Equatable {
    let id: String
    var name: String
    var saveVersion: Int = 0
    var bpm: Int = 96
    var timeSignature: TimeSignature = TimeSignature()
    var keySignature: KeySignature = .c
    var ppq: Int = 480
    var loopRange: LoopRange? = nil
    var displayTransposeSemitone: Int = 0
    var tracks: [Track] = []
    var sections: [Section] = []
    var activeSectionId: String? = nil
}

// MARK: - Section

struct Section: Codable, Equatable {
    let id: String
    var name: String
    var bpm: Int = 96
    var timeSignature: TimeSignature = TimeSignature()
    var keySignature: KeySignature = .c
    var displayTransposeSemitone: Int = 0
    var tracks: [Track] = []
}

// MARK: - TimeSignature

struct TimeSignature: Codable, Equatable {
    var numerator: Int = 4
    var denominator: Int = 4
}

// MARK: - LoopRange

struct LoopRange: Codable, Equatable {
    let startTick: Int64
    let endTick: Int64
}

// MARK: - TrackType

enum TrackType: String, Codable {
    case melody = "MELODY"
    case chord = "CHORD"
    case drum = "DRUM"
}

// MARK: - InstrumentEngine

enum InstrumentEngine: String, Codable {
    case synth = "SYNTH"
    case sampled = "SAMPLED"
}

// MARK: - Track

struct Track: Codable, Equatable {
    let id: String
    var name: String
    var type: TrackType = .melody
    var channel: Int = 0
    var relativeTransposeSemitone: Int = 0
    var instrumentEngine: InstrumentEngine = .synth
    var instrument: Int = 0
    var volume: Float = 0.85
    var pan: Float = 0
    var mute: Bool = false
    var solo: Bool = false
    var humanizeEnabled: Bool = false
    var humanizeAmount: Float = 0.35
    var notationBlock: NotationBlock = NotationBlock(rawText: "")
}

// MARK: - Note

struct Note: Codable, Equatable {
    let pitch: Int
    let startTick: Int64
    let durationTick: Int64
    var velocity: Int = 92
    var tieGroupId: String? = nil
}

// MARK: - ChordEvent

struct ChordEvent: Codable, Equatable {
    let root: String
    let quality: ChordQuality
    var inversion: Int = 0
    let startTick: Int64
    let durationTick: Int64
}

// MARK: - ChordQuality

enum ChordQuality: String, Codable {
    case maj = "MAJ"
    case min = "MIN"
    case dom7 = "DOM7"
    case sus = "SUS"
    case dim = "DIM"
    case aug = "AUG"
}

// MARK: - NotationBlock

struct NotationBlock: Codable, Equatable {
    var rawText: String
    var parseTree: String? = nil
    var diagnostics: [NotationDiagnostic] = []
}

// MARK: - NotationDiagnostic

struct NotationDiagnostic: Codable, Equatable {
    let message: String
    let position: Int
    var severity: DiagnosticSeverity = .error
}

// MARK: - DiagnosticSeverity

enum DiagnosticSeverity: String, Codable {
    case error = "ERROR"
    case warning = "WARNING"
}

// MARK: - KeySignature

enum KeySignature: String, Codable, CaseIterable {
    case c = "C"
    case db = "DB"
    case d = "D"
    case eb = "EB"
    case e = "E"
    case f = "F"
    case gb = "GB"
    case g = "G"
    case ab = "AB"
    case a = "A"
    case bb = "BB"
    case b = "B"

    var displayName: String {
        switch self {
        case .c:  return "C"
        case .db: return "Db"
        case .d:  return "D"
        case .eb: return "Eb"
        case .e:  return "E"
        case .f:  return "F"
        case .gb: return "Gb"
        case .g:  return "G"
        case .ab: return "Ab"
        case .a:  return "A"
        case .bb: return "Bb"
        case .b:  return "B"
        }
    }

    var semitoneOffsetFromC: Int {
        switch self {
        case .c:  return 0
        case .db: return 1
        case .d:  return 2
        case .eb: return 3
        case .e:  return 4
        case .f:  return 5
        case .gb: return 6
        case .g:  return 7
        case .ab: return 8
        case .a:  return 9
        case .bb: return 10
        case .b:  return 11
        }
    }
}

// MARK: - ParsedNoteEvent

struct ParsedNoteEvent: Codable, Equatable {
    let startUnit: Double
    let durationUnit: Double
    let degree: Int?
    let accidentalSemitone: Int
    let octaveShift: Int
    var tieGroupId: String? = nil
    let source: String
}
