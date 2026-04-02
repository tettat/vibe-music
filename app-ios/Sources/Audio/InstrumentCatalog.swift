import Foundation

// MARK: - SynthVoice

enum SynthVoice: String, Codable {
    case sine = "SINE"
    case triangle = "TRIANGLE"
    case saw = "SAW"
    case square = "SQUARE"
    case bell = "BELL"
    case bass = "BASS"
    case noise = "NOISE"
}

// MARK: - SampleProfile

enum SampleProfile: String, Codable, CaseIterable {
    case piano = "PIANO"
    case guitar = "GUITAR"
    case strings = "STRINGS"
    case bass = "BASS"
    case lead = "LEAD"
    case flute = "FLUTE"
    case ep = "EP"
    case pad = "PAD"
    case brass = "BRASS"
    case violin = "VIOLIN"
    case xylophone = "XYLOPHONE"
    case pluck = "PLUCK"
    case synthBass = "SYNTH_BASS"
    case drumAcoustic = "DRUM_ACOUSTIC"
    case drumElectro = "DRUM_ELECTRO"
}

// MARK: - InstrumentPreset

struct InstrumentPreset: Equatable {
    let id: Int
    let label: String
    let gmProgram: Int
    let engine: InstrumentEngine
    let voice: SynthVoice
    let gain: Float
    let attackMs: Int
    let releaseMs: Int
    let drumLike: Bool
    let sampleProfile: SampleProfile?

    init(
        id: Int,
        label: String,
        gmProgram: Int,
        engine: InstrumentEngine,
        voice: SynthVoice,
        gain: Float,
        attackMs: Int,
        releaseMs: Int,
        drumLike: Bool = false,
        sampleProfile: SampleProfile? = nil
    ) {
        self.id = id
        self.label = label
        self.gmProgram = gmProgram
        self.engine = engine
        self.voice = voice
        self.gain = gain
        self.attackMs = attackMs
        self.releaseMs = releaseMs
        self.drumLike = drumLike
        self.sampleProfile = sampleProfile
    }
}

// MARK: - InstrumentCatalog

enum InstrumentCatalog {

    // MARK: - Melodic Synth Presets (id 0–12)

    private static let melodicSynthPresets: [InstrumentPreset] = [
        InstrumentPreset(id: 0,  label: "钢琴（合成）",     gmProgram: 0,  engine: .synth,   voice: .bell,     gain: 1.0,  attackMs: 8,  releaseMs: 60),
        InstrumentPreset(id: 1,  label: "原声吉他（合成）", gmProgram: 24, engine: .synth,   voice: .saw,      gain: 0.9,  attackMs: 5,  releaseMs: 45),
        InstrumentPreset(id: 2,  label: "弦乐（合成）",     gmProgram: 48, engine: .synth,   voice: .triangle, gain: 0.85, attackMs: 30, releaseMs: 120),
        InstrumentPreset(id: 3,  label: "电贝斯（合成）",   gmProgram: 33, engine: .synth,   voice: .bass,     gain: 0.95, attackMs: 6,  releaseMs: 70),
        InstrumentPreset(id: 4,  label: "主音合成",         gmProgram: 80, engine: .synth,   voice: .square,   gain: 0.85, attackMs: 5,  releaseMs: 50),
        InstrumentPreset(id: 5,  label: "长笛（合成）",     gmProgram: 73, engine: .synth,   voice: .sine,     gain: 0.8,  attackMs: 20, releaseMs: 80),
        InstrumentPreset(id: 6,  label: "电钢琴（合成）",   gmProgram: 4,  engine: .synth,   voice: .bell,     gain: 0.9,  attackMs: 6,  releaseMs: 65),
        InstrumentPreset(id: 7,  label: "Pad 氛围（合成）", gmProgram: 89, engine: .synth,   voice: .triangle, gain: 0.75, attackMs: 45, releaseMs: 180),
        InstrumentPreset(id: 8,  label: "铜管（合成）",     gmProgram: 61, engine: .synth,   voice: .saw,      gain: 0.82, attackMs: 15, releaseMs: 80),
        InstrumentPreset(id: 9,  label: "小提琴（合成）",   gmProgram: 40, engine: .synth,   voice: .triangle, gain: 0.86, attackMs: 25, releaseMs: 130),
        InstrumentPreset(id: 10, label: "木琴（合成）",     gmProgram: 13, engine: .synth,   voice: .bell,     gain: 0.88, attackMs: 2,  releaseMs: 40),
        InstrumentPreset(id: 11, label: "拨弦（合成）",     gmProgram: 45, engine: .synth,   voice: .square,   gain: 0.82, attackMs: 4,  releaseMs: 50),
        InstrumentPreset(id: 12, label: "合成贝斯",         gmProgram: 38, engine: .synth,   voice: .bass,     gain: 0.9,  attackMs: 5,  releaseMs: 75),
    ]

    // MARK: - Melodic Sample Presets (id 200–212)

    private static let melodicSamplePresets: [InstrumentPreset] = [
        InstrumentPreset(id: 200, label: "钢琴（采样）",       gmProgram: 0,  engine: .sampled, voice: .bell,     gain: 1.0,  attackMs: 5,  releaseMs: 120, sampleProfile: .piano),
        InstrumentPreset(id: 201, label: "原声吉他（采样）",   gmProgram: 24, engine: .sampled, voice: .saw,      gain: 0.9,  attackMs: 4,  releaseMs: 80,  sampleProfile: .guitar),
        InstrumentPreset(id: 202, label: "弦乐（采样）",       gmProgram: 48, engine: .sampled, voice: .triangle, gain: 0.82, attackMs: 30, releaseMs: 200, sampleProfile: .strings),
        InstrumentPreset(id: 203, label: "电贝斯（采样）",     gmProgram: 33, engine: .sampled, voice: .bass,     gain: 0.95, attackMs: 6,  releaseMs: 120, sampleProfile: .bass),
        InstrumentPreset(id: 204, label: "主音（采样）",       gmProgram: 80, engine: .sampled, voice: .square,   gain: 0.84, attackMs: 5,  releaseMs: 80,  sampleProfile: .lead),
        InstrumentPreset(id: 205, label: "长笛（采样）",       gmProgram: 73, engine: .sampled, voice: .sine,     gain: 0.78, attackMs: 20, releaseMs: 120, sampleProfile: .flute),
        InstrumentPreset(id: 206, label: "电钢琴（采样）",     gmProgram: 4,  engine: .sampled, voice: .bell,     gain: 0.9,  attackMs: 5,  releaseMs: 100, sampleProfile: .ep),
        InstrumentPreset(id: 207, label: "Pad（采样）",        gmProgram: 89, engine: .sampled, voice: .triangle, gain: 0.72, attackMs: 40, releaseMs: 250, sampleProfile: .pad),
        InstrumentPreset(id: 208, label: "铜管（采样）",       gmProgram: 61, engine: .sampled, voice: .saw,      gain: 0.8,  attackMs: 12, releaseMs: 120, sampleProfile: .brass),
        InstrumentPreset(id: 209, label: "小提琴（采样）",     gmProgram: 40, engine: .sampled, voice: .triangle, gain: 0.84, attackMs: 22, releaseMs: 180, sampleProfile: .violin),
        InstrumentPreset(id: 210, label: "木琴（采样）",       gmProgram: 13, engine: .sampled, voice: .bell,     gain: 0.85, attackMs: 2,  releaseMs: 80,  sampleProfile: .xylophone),
        InstrumentPreset(id: 211, label: "拨弦（采样）",       gmProgram: 45, engine: .sampled, voice: .square,   gain: 0.82, attackMs: 3,  releaseMs: 90,  sampleProfile: .pluck),
        InstrumentPreset(id: 212, label: "合成贝斯（采样）",   gmProgram: 38, engine: .sampled, voice: .bass,     gain: 0.9,  attackMs: 4,  releaseMs: 140, sampleProfile: .synthBass),
    ]

    // MARK: - Synth Drum Presets (id 128–131)

    private static let synthDrumPreset = InstrumentPreset(
        id: 128, label: "鼓组（标准合成）", gmProgram: 0,  engine: .synth, voice: .noise, gain: 0.75, attackMs: 1, releaseMs: 35, drumLike: true
    )
    private static let synthElectronicDrumPreset = InstrumentPreset(
        id: 129, label: "鼓组（电子合成）", gmProgram: 24, engine: .synth, voice: .noise, gain: 0.7,  attackMs: 1, releaseMs: 18, drumLike: true
    )
    private static let synthTightDrumPreset = InstrumentPreset(
        id: 130, label: "鼓组（紧凑合成）", gmProgram: 16, engine: .synth, voice: .noise, gain: 0.8,  attackMs: 1, releaseMs: 12, drumLike: true
    )
    private static let synthLofiDrumPreset = InstrumentPreset(
        id: 131, label: "鼓组（LoFi 合成）", gmProgram: 25, engine: .synth, voice: .noise, gain: 0.64, attackMs: 2, releaseMs: 60, drumLike: true
    )

    // MARK: - Sampled Drum Presets (id 228–231)

    private static let sampledDrumPreset = InstrumentPreset(
        id: 228, label: "鼓组（标准采样）", gmProgram: 0,  engine: .sampled, voice: .noise, gain: 0.75, attackMs: 1, releaseMs: 50, drumLike: true, sampleProfile: .drumAcoustic
    )
    private static let sampledElectronicDrumPreset = InstrumentPreset(
        id: 229, label: "鼓组（电子采样）", gmProgram: 24, engine: .sampled, voice: .noise, gain: 0.72, attackMs: 1, releaseMs: 35, drumLike: true, sampleProfile: .drumElectro
    )
    private static let sampledTrapDrumPreset = InstrumentPreset(
        id: 230, label: "鼓组（Trap 采样）", gmProgram: 25, engine: .sampled, voice: .noise, gain: 0.8,  attackMs: 1, releaseMs: 24, drumLike: true, sampleProfile: .drumElectro
    )
    private static let sampledLofiDrumPreset = InstrumentPreset(
        id: 231, label: "鼓组（LoFi 采样）", gmProgram: 1,  engine: .sampled, voice: .noise, gain: 0.68, attackMs: 2, releaseMs: 70, drumLike: true, sampleProfile: .drumAcoustic
    )

    // MARK: - Grouped Drum Lists

    private static let synthDrumPresets: [InstrumentPreset] = [
        synthDrumPreset,
        synthElectronicDrumPreset,
        synthTightDrumPreset,
        synthLofiDrumPreset,
    ]

    private static let sampledDrumPresets: [InstrumentPreset] = [
        sampledDrumPreset,
        sampledElectronicDrumPreset,
        sampledTrapDrumPreset,
        sampledLofiDrumPreset,
    ]

    // MARK: - All Presets

    static let allPresets: [InstrumentPreset] =
        melodicSynthPresets + melodicSamplePresets + synthDrumPresets + sampledDrumPresets

    // MARK: - Query Methods

    /// Returns the default instrument preset id for a given track type and engine.
    static func defaultForType(type: TrackType, engine: InstrumentEngine = .synth) -> Int {
        switch type {
        case .drum:
            switch engine {
            case .synth:   return synthDrumPreset.id
            case .sampled: return sampledDrumPreset.id
            }
        case .melody, .chord:
            switch engine {
            case .synth:   return melodicSynthPresets[0].id
            case .sampled: return melodicSamplePresets[0].id
            }
        }
    }

    /// Returns the list of selectable presets for a given track type and engine.
    static func selectableForType(type: TrackType, engine: InstrumentEngine) -> [InstrumentPreset] {
        switch type {
        case .drum:
            switch engine {
            case .synth:   return synthDrumPresets
            case .sampled: return sampledDrumPresets
            }
        case .melody, .chord:
            switch engine {
            case .synth:   return melodicSynthPresets
            case .sampled: return melodicSamplePresets
            }
        }
    }

    /// Looks up a preset by id. Falls back to the first melodic synth preset if not found.
    static func byId(_ id: Int) -> InstrumentPreset {
        allPresets.first { $0.id == id } ?? melodicSynthPresets[0]
    }

    /// Ensures the current instrument id is valid for the given type/engine combination.
    /// If the current id is not among the selectable presets, returns the default.
    static func normalizeInstrument(type: TrackType, engine: InstrumentEngine, currentInstrumentId: Int) -> Int {
        let options = selectableForType(type: type, engine: engine)
        if options.contains(where: { $0.id == currentInstrumentId }) {
            return currentInstrumentId
        } else {
            return defaultForType(type: type, engine: engine)
        }
    }

    /// Returns the display label for a preset id.
    static func labelFor(id: Int) -> String {
        byId(id).label
    }
}
