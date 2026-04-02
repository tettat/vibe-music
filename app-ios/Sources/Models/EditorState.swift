import Foundation

// MARK: - EditorUiState

struct EditorUiState {
    var isLoading: Bool = true
    var project: Project = ProjectFactory.createDefaultProject()
    var selectedTrackId: String? = nil
    var activeView: EditorViewMode = .jianpu
    var isPlaying: Bool = false
    var isPaused: Bool = false
    var playbackCursorSec: Double = 0.0
    var playbackTotalSec: Double = 0.0
    var playbackSectionId: String? = nil
    var playbackTimeline: [RenderSectionTimeline] = []
    var requestedJianpuPlainModeToken: Int = 0
    var isCurrentProjectSaved: Bool = false
    var savedProjects: [SavedProjectSummary] = []
    var trackAnalysis: [String: TrackAnalysis] = [:]
    var isHummingRecording: Bool = false
    var isHummingProcessing: Bool = false
    var hummingElapsedSec: Int = 0
    var hummingMaxSec: Int = 15
    var isAudioImportProcessing: Bool = false
    var statusMessage: String? = nil
    var shareWavURL: URL? = nil
}

// MARK: - EditorViewMode

enum EditorViewMode {
    case jianpu
    case pianoRoll
    case staff
}

// MARK: - SmartChordMode

enum SmartChordMode {
    case template
    case style
}

// MARK: - SmartChordStyle

enum SmartChordStyle: CaseIterable {
    case bright
    case balanced
    case dark

    var id: String {
        switch self {
        case .bright:   return "bright"
        case .balanced: return "balanced"
        case .dark:     return "dark"
        }
    }

    var label: String {
        switch self {
        case .bright:   return "明亮"
        case .balanced: return "均衡"
        case .dark:     return "阴郁"
        }
    }
}

// MARK: - SmartChordTemplate

struct SmartChordTemplate {
    let id: String
    let label: String
}

let smartChordTemplates: [SmartChordTemplate] = [
    SmartChordTemplate(id: "1564", label: "常见 1564"),
    SmartChordTemplate(id: "4536251", label: "流行 4536251"),
    SmartChordTemplate(id: "6415", label: "抒情 6415"),
    SmartChordTemplate(id: "1625", label: "经典 1625"),
    SmartChordTemplate(id: "251", label: "终止 251"),
]

// MARK: - TrackAnalysis

struct TrackAnalysis {
    let events: [ParsedNoteEvent]
    let diagnostics: [NotationDiagnostic]
    let notes: [Note]
}

// MARK: - SavedProjectSummary

struct SavedProjectSummary {
    let id: String
    let name: String
    let saveVersion: Int
    let savedAtEpochMs: Int64
}

// MARK: - EditorSnapshot

struct EditorSnapshot: Codable {
    let project: Project
    let selectedTrackId: String?
}

// MARK: - RenderPlan

struct RenderPlan {
    let bpm: Int
    let ppq: Int
    let tracks: [RenderedTrack]
    var sectionTimeline: [RenderSectionTimeline] = []
    var totalDurationSec: Double = 0.0
}

// MARK: - RenderedTrack

struct RenderedTrack {
    let track: Track
    let notes: [Note]
}

// MARK: - RenderSectionTimeline

struct RenderSectionTimeline {
    let sectionId: String
    let startSecond: Double
    let endSecond: Double
    let bpm: Int
}

// MARK: - ExportedAudio

struct ExportedAudio {
    let url: URL
    let locationHint: String
}
