import AVFoundation
import Foundation

// MARK: - AnalyzedProject

private struct AnalyzedProject {
    let project: Project
    let analysis: [String: TrackAnalysis]
}

// MARK: - AtomicPitchToken

private struct AtomicPitchToken {
    let leftDash: String
    let accidentalSemitone: Int
    let degree: Int
    let octaveShift: Int
    let rightDash: String
}

// MARK: - JianpuPitchComponents

private struct JianpuPitchComponents {
    let degree: Int
    let accidentalSemitone: Int
    let octaveShift: Int
}

// MARK: - GeneratedChordQuality

private enum GeneratedChordQuality {
    case maj
    case min
    case dom7
    case dim
}

// MARK: - GeneratedChord

private struct GeneratedChord {
    let rootDegree: Int
    let quality: GeneratedChordQuality

    init(_ rootDegree: Int, _ quality: GeneratedChordQuality) {
        self.rootDegree = rootDegree
        self.quality = quality
    }
}

// MARK: - DrumMidiTriple

private struct DrumMidiTriple {
    let low: Int
    let base: Int
    let high: Int
}

// MARK: - EditorViewModel

@Observable
final class EditorViewModel {

    // MARK: - Constants

    static let BASE_UNIT_BEAT: Double = 0.5
    static let TRACK_TRANSPOSE_MIN = -36
    static let TRACK_TRANSPOSE_MAX = 36
    static let HUMMING_MAX_SECONDS = 15
    static let DRUM_DEFAULT_MIDI = 36

    private static let ATOMIC_PITCH_TOKEN = try! NSRegularExpression(
        pattern: #"^(-*)([#bn]?)([0-7])([_^]*)(-*)$"#
    )

    static let DRUM_MIDI_MAP: [Int: (low: Int, base: Int, high: Int)] = [
        1: (low: 35, base: 36, high: 41), // kick/floor
        2: (low: 37, base: 38, high: 40), // side stick/snare/e-snare
        3: (low: 44, base: 42, high: 46), // hihat pedal/closed/open
        4: (low: 42, base: 46, high: 55), // closed/open/splash
        5: (low: 37, base: 39, high: 57), // side stick/clap/crash2
        6: (low: 43, base: 45, high: 47), // high floor/low-mid tom
        7: (low: 49, base: 51, high: 57), // crash/ride/crash2
    ]

    // MARK: - Published state

    var uiState = EditorUiState()

    // MARK: - Dependencies

    let repository = ProjectRepository()
    let parser = NotationParser()
    let audioEngine = AudioEngine()
    let audioRenderer = AudioRenderer()
    let hummingRecorder = HummingRecorder()
    let hummingTranscriber = HummingNotationTranscriber()

    // MARK: - Private state

    private var playbackTask: Task<Void, Never>?
    private var playbackTickerTask: Task<Void, Never>?
    private var hummingTask: Task<Void, Never>?
    private var persistTask: Task<Void, Never>?
    private var playbackWallStartDate: Date = Date()
    private var playbackStartSec: Double = 0.0

    // MARK: - Init

    init() {
        Task { @MainActor in
            let snapshot = repository.load()
            let seedProject = snapshot?.project ?? ProjectFactory.createDefaultProject()
            let selectedTrackId = snapshot?.selectedTrackId ?? seedProject.tracks.first?.id
            applyProject(project: seedProject, selectedTrackId: selectedTrackId, persist: false)
            refreshSavedProjects()
        }
    }

    // MARK: - View mode

    func setActiveView(mode: EditorViewMode) {
        uiState.activeView = mode
    }

    // MARK: - Apply project

    func applyProject(project: Project, selectedTrackId: String?, persist: Bool = true) {
        let normalizedProject = normalizeProjectWithSections(project: project)
        let analyzed = analyzeProject(project: normalizedProject)
        let timeline = buildSectionTimeline(project: analyzed.project)
        let totalDuration = timeline.last?.endSecond ?? 0.0
        let boundedCursor = min(max(uiState.playbackCursorSec, 0.0), totalDuration)
        let cursorSectionId = resolveSectionAtSecond(timeline: timeline, second: boundedCursor)?.sectionId
        let resolvedSelection: String?
        if let wantedId = selectedTrackId,
           analyzed.project.tracks.contains(where: { $0.id == wantedId }) {
            resolvedSelection = wantedId
        } else {
            resolvedSelection = analyzed.project.tracks.first?.id
        }

        uiState.isLoading = false
        uiState.project = analyzed.project
        uiState.selectedTrackId = resolvedSelection
        uiState.trackAnalysis = analyzed.analysis
        uiState.isCurrentProjectSaved = uiState.savedProjects.contains(where: { $0.id == analyzed.project.id })
        uiState.playbackTimeline = timeline
        uiState.playbackTotalSec = totalDuration
        uiState.playbackCursorSec = boundedCursor
        uiState.playbackSectionId = cursorSectionId ?? analyzed.project.activeSectionId

        if persist {
            schedulePersist()
        }
    }

    // MARK: - Analyze project

    func analyzeProject(project: Project) -> (project: Project, analysis: [String: TrackAnalysis]) {
        let compiler = NotationCompiler(ppq: project.ppq)
        var analyzedTracks: [Track] = []
        var analysis: [String: TrackAnalysis] = [:]

        for track in project.tracks {
            let parseResult = parseNotationSafely(rawText: track.notationBlock.rawText)
            let barDiagnostics = buildBarDiagnostics(events: parseResult.events, timeSignature: project.timeSignature)
            let mergedDiagnostics = parseResult.diagnostics + barDiagnostics
            let notes = compileTrackNotes(
                compiler: compiler,
                track: track,
                parseResult: parseResult,
                ppq: project.ppq,
                transposeSemitone: project.displayTransposeSemitone + track.relativeTransposeSemitone
            )

            var updatedTrack = track
            updatedTrack.notationBlock.diagnostics = mergedDiagnostics

            analyzedTracks.append(updatedTrack)
            analysis[track.id] = TrackAnalysis(
                events: parseResult.events,
                diagnostics: mergedDiagnostics,
                notes: notes
            )
        }

        var result = project
        result.tracks = analyzedTracks
        return (project: result, analysis: analysis)
    }

    // MARK: - Normalize project with sections

    func normalizeProjectWithSections(project: Project) -> Project {
        var fallbackTrack = ProjectFactory.newTrack(name: "主旋律 1", type: .melody, channel: 0)
        fallbackTrack.notationBlock = NotationBlock(rawText: "1 2 3 5")
        let seedTracks = project.tracks.isEmpty ? [fallbackTrack] : project.tracks

        let rawSections: [Section]
        if project.sections.isEmpty {
            rawSections = [
                Section(
                    id: UUID().uuidString,
                    name: "片段1",
                    bpm: min(max(project.bpm, 40), 220),
                    timeSignature: TimeSignature(
                        numerator: min(max(project.timeSignature.numerator, 1), 12),
                        denominator: normalizeDenominator(value: project.timeSignature.denominator)
                    ),
                    keySignature: project.keySignature,
                    displayTransposeSemitone: project.keySignature.semitoneOffsetFromC,
                    tracks: seedTracks
                ),
            ]
        } else {
            rawSections = project.sections
        }

        let normalizedSections: [Section] = rawSections.enumerated().map { (index, section) in
            let resolvedTracks: [Track]
            if section.tracks.isEmpty {
                resolvedTracks = seedTracks.map { track in
                    var copy = track
                    copy = Track(
                        id: UUID().uuidString,
                        name: copy.name,
                        type: copy.type,
                        channel: copy.channel,
                        relativeTransposeSemitone: min(max(copy.relativeTransposeSemitone, Self.TRACK_TRANSPOSE_MIN), Self.TRACK_TRANSPOSE_MAX),
                        instrumentEngine: copy.instrumentEngine,
                        instrument: InstrumentCatalog.normalizeInstrument(
                            type: copy.type,
                            engine: copy.instrumentEngine,
                            currentInstrumentId: copy.instrument
                        ),
                        volume: copy.volume,
                        pan: copy.pan,
                        mute: copy.mute,
                        solo: copy.solo,
                        humanizeEnabled: copy.humanizeEnabled,
                        humanizeAmount: copy.humanizeAmount,
                        notationBlock: copy.notationBlock
                    )
                    return copy
                }
            } else {
                resolvedTracks = section.tracks.map { track in
                    var copy = track
                    copy.relativeTransposeSemitone = min(max(track.relativeTransposeSemitone, Self.TRACK_TRANSPOSE_MIN), Self.TRACK_TRANSPOSE_MAX)
                    copy.instrument = InstrumentCatalog.normalizeInstrument(
                        type: track.type,
                        engine: track.instrumentEngine,
                        currentInstrumentId: track.instrument
                    )
                    return copy
                }
            }

            let normalizedKey = section.keySignature
            let normalizedSignature = TimeSignature(
                numerator: min(max(section.timeSignature.numerator, 1), 12),
                denominator: normalizeDenominator(value: section.timeSignature.denominator)
            )

            return Section(
                id: section.id,
                name: section.name.trimmingCharacters(in: .whitespaces).isEmpty ? "片段\(index + 1)" : section.name,
                bpm: min(max(section.bpm, 40), 220),
                timeSignature: normalizedSignature,
                keySignature: normalizedKey,
                displayTransposeSemitone: normalizedKey.semitoneOffsetFromC,
                tracks: resolvedTracks
            )
        }

        let activeId: String
        if let wantedId = project.activeSectionId,
           normalizedSections.contains(where: { $0.id == wantedId }) {
            activeId = wantedId
        } else {
            activeId = normalizedSections.first?.id ?? ""
        }

        let fromTopLevelTracks: [Track]? =
            (!project.tracks.isEmpty && !project.sections.isEmpty) ? project.tracks : nil

        let mergedSections = normalizedSections.map { section in
            if section.id == activeId, let topLevelTracks = fromTopLevelTracks {
                var copy = section
                copy.tracks = topLevelTracks
                return copy
            }
            return section
        }

        var merged = project
        merged.sections = mergedSections
        merged.activeSectionId = activeId
        return projectWithActiveSection(project: merged, activeSectionId: activeId)
    }

    // MARK: - Project with active section

    func projectWithActiveSection(project: Project, activeSectionId: String) -> Project {
        guard let section = project.sections.first(where: { $0.id == activeSectionId }) ?? project.sections.first else { return project }
        var result = project
        result.bpm = min(max(section.bpm, 40), 220)
        result.timeSignature = TimeSignature(
            numerator: min(max(section.timeSignature.numerator, 1), 12),
            denominator: normalizeDenominator(value: section.timeSignature.denominator)
        )
        result.keySignature = section.keySignature
        result.displayTransposeSemitone = section.displayTransposeSemitone
        result.tracks = section.tracks
        result.activeSectionId = section.id
        return result
    }

    // MARK: - Update active section

    func updateActiveSection(selectedTrackId: String?, transform: (Section) -> Section) {
        let normalized = normalizeProjectWithSections(project: uiState.project)
        guard let activeId = normalized.activeSectionId else { return }
        let updatedSections = normalized.sections.map { section in
            section.id == activeId ? transform(section) : section
        }
        var updatedProject = normalized
        updatedProject.sections = updatedSections
        updatedProject.activeSectionId = activeId
        let applied = projectWithActiveSection(project: updatedProject, activeSectionId: activeId)
        let resolvedSelection: String?
        if let wantedId = selectedTrackId,
           applied.tracks.contains(where: { $0.id == wantedId }) {
            resolvedSelection = wantedId
        } else {
            resolvedSelection = applied.tracks.first?.id
        }
        applyProject(project: applied, selectedTrackId: resolvedSelection)
    }

    // MARK: - Update active tracks

    func updateActiveTracks(selectedTrackId: String?, transform: ([Track]) -> [Track]) {
        updateActiveSection(selectedTrackId: selectedTrackId) { section in
            let updatedTracks = transform(section.tracks)
            var copy = section
            copy.tracks = updatedTracks
            return copy
        }
    }

    // MARK: - Persist

    func schedulePersist() {
        persistTask?.cancel()
        persistTask = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: 350_000_000) // 350ms debounce
            guard !Task.isCancelled else { return }
            guard let self else { return }
            repository.save(snapshot: EditorSnapshot(
                project: uiState.project,
                selectedTrackId: uiState.selectedTrackId
            ))
        }
    }

    // MARK: - Status

    func postStatus(message: String) {
        uiState.statusMessage = message
    }

    func consumeStatus() {
        uiState.statusMessage = nil
    }

    // MARK: - Accessors

    func currentTrack() -> Track? {
        uiState.project.tracks.first(where: { $0.id == uiState.selectedTrackId })
    }

    func currentAnalysis() -> TrackAnalysis? {
        analysisFor(trackId: uiState.selectedTrackId)
    }

    func analysisFor(trackId: String?) -> TrackAnalysis? {
        guard let trackId else { return nil }
        return uiState.trackAnalysis[trackId]
    }

    // MARK: - Parse notation

    func parseNotationSafely(rawText: String) -> NotationParseResult {
        do {
            return parser.parse(input: rawText)
        } catch {
            return NotationParseResult(
                events: [],
                dynamicMarks: [],
                diagnostics: [
                    NotationDiagnostic(
                        message: "语法不对劲：\(error.localizedDescription)",
                        position: 0,
                        severity: .error
                    ),
                ]
            )
        }
    }

    // MARK: - Compile track notes

    func compileTrackNotes(
        compiler: NotationCompiler,
        track: Track,
        parseResult: NotationParseResult,
        ppq: Int,
        transposeSemitone: Int
    ) -> [Note] {
        let velocity = min(max(Int(track.volume * 127), 24), 127)
        if track.type == .drum {
            return compileDrumNotes(
                compiler: compiler,
                parseResult: parseResult,
                velocity: velocity,
                ppq: ppq
            )
        } else {
            return compiler.toNotes(
                events: parseResult.events,
                transposeSemitone: transposeSemitone,
                velocity: velocity,
                dynamicMarks: parseResult.dynamicMarks
            )
        }
    }

    // MARK: - Compile drum notes

    func compileDrumNotes(
        compiler: NotationCompiler,
        parseResult: NotationParseResult,
        velocity: Int,
        ppq: Int
    ) -> [Note] {
        let baseNotes = compiler.toNotes(
            events: parseResult.events,
            transposeSemitone: 0,
            velocity: velocity,
            mergeTies: false,
            dynamicMarks: parseResult.dynamicMarks
        )
        if baseNotes.isEmpty { return [] }

        let eventsWithPitch = parseResult.events
            .filter { $0.degree != nil }
            .sorted(by: { $0.startUnit < $1.startUnit })

        if eventsWithPitch.count == baseNotes.count {
            return zip(baseNotes, eventsWithPitch).map { (note, event) in
                Note(
                    pitch: drumMidiForEvent(event: event),
                    startTick: note.startTick,
                    durationTick: note.durationTick,
                    velocity: note.velocity,
                    tieGroupId: note.tieGroupId
                )
            }
        }

        // Fallback: derive timing directly from parse events
        return eventsWithPitch.map { event in
            Note(
                pitch: drumMidiForEvent(event: event),
                startTick: max(Int64((event.startUnit * Self.BASE_UNIT_BEAT * Double(ppq)).rounded()), 0),
                durationTick: max(Int64((event.durationUnit * Self.BASE_UNIT_BEAT * Double(ppq)).rounded()), 1),
                velocity: velocity,
                tieGroupId: event.tieGroupId
            )
        }.sorted(by: { $0.startTick < $1.startTick })
    }

    // MARK: - Drum MIDI mapping

    func drumMidiForEvent(event: ParsedNoteEvent) -> Int {
        guard let degree = event.degree else { return Self.DRUM_DEFAULT_MIDI }
        let clampedDegree = min(max(degree, 1), 7)
        let variation = event.accidentalSemitone + event.octaveShift
        guard let triple = Self.DRUM_MIDI_MAP[clampedDegree] else { return Self.DRUM_DEFAULT_MIDI }
        if variation > 0 {
            return triple.high
        } else if variation < 0 {
            return triple.low
        } else {
            return triple.base
        }
    }

    // MARK: - Bar diagnostics

    func buildBarDiagnostics(events: [ParsedNoteEvent], timeSignature: TimeSignature) -> [NotationDiagnostic] {
        let barBeats = Double(timeSignature.numerator) * (4.0 / Double(max(timeSignature.denominator, 1)))
        if barBeats <= 0.0 { return [] }

        var diagnostics: [NotationDiagnostic] = []
        for event in events {
            let startBeat = event.startUnit * Self.BASE_UNIT_BEAT
            let endBeat = (event.startUnit + event.durationUnit) * Self.BASE_UNIT_BEAT
            let startBar = floor(startBeat / barBeats)
            let endBar = floor((endBeat - 1e-6) / barBeats)
            let crossingBars = endBar > startBar
            if crossingBars && abs(endBeat - startBar * barBeats) > 1e-6 {
                diagnostics.append(NotationDiagnostic(
                    message: "音符跨越小节边界，建议切分或使用 '+' 连音",
                    position: 0,
                    severity: .warning
                ))
            }
        }
        return diagnostics
    }

    // MARK: - Section name helper

    func nextSectionName(sections: [Section]) -> String {
        let occupied = Set(sections.map { $0.name })
        var index = 1
        while true {
            let candidate = "片段\(index)"
            if !occupied.contains(candidate) { return candidate }
            index += 1
        }
    }

    // MARK: - Normalize denominator

    func normalizeDenominator(value: Int) -> Int {
        let options = [2, 4, 8, 16]
        return options.min(by: { abs($0 - value) < abs($1 - value) }) ?? 4
    }

    // MARK: - Saved projects helper

    func setSavedProjects(list: [SavedProjectSummary], currentProjectId: String? = nil) {
        let pid = currentProjectId ?? uiState.project.id
        uiState.savedProjects = list
        uiState.isCurrentProjectSaved = list.contains(where: { $0.id == pid })
    }

    // MARK: - Build section timeline

    private func buildSectionTimeline(project: Project) -> [RenderSectionTimeline] {
        if project.sections.isEmpty { return [] }
        var timeline: [RenderSectionTimeline] = []
        var offsetSec: Double = 0.0

        for section in project.sections {
            let ticksPerSecond = Double(min(max(section.bpm, 40), 220)) * Double(project.ppq) / 60.0
            if ticksPerSecond <= 0.0 { continue }

            var sectionLengthTick: Int64 = 0
            for track in section.tracks {
                let parseResult = parseNotationSafely(rawText: track.notationBlock.rawText)
                for event in parseResult.events {
                    let endTick = Int64((event.startUnit + event.durationUnit) * Self.BASE_UNIT_BEAT * Double(project.ppq))
                    if endTick > sectionLengthTick {
                        sectionLengthTick = endTick
                    }
                }
            }
            if sectionLengthTick <= 0 {
                let barBeats = Double(section.timeSignature.numerator) *
                    (4.0 / Double(max(section.timeSignature.denominator, 1)))
                sectionLengthTick = max(Int64(barBeats * Double(project.ppq)), Int64(project.ppq))
            }
            let durationSec = Double(sectionLengthTick) / ticksPerSecond
            timeline.append(RenderSectionTimeline(
                sectionId: section.id,
                startSecond: offsetSec,
                endSecond: offsetSec + durationSec,
                bpm: min(max(section.bpm, 40), 220)
            ))
            offsetSec += durationSec
        }
        return timeline
    }

    // MARK: - Resolve section at second

    private func resolveSectionAtSecond(timeline: [RenderSectionTimeline], second: Double) -> RenderSectionTimeline? {
        if timeline.isEmpty { return nil }
        return timeline.first(where: { second >= $0.startSecond && second < $0.endSecond })
            ?? timeline.last
    }

    // MARK: - Playback

    func playOrStop() {
        if uiState.isPlaying {
            stopPlayback()
        } else {
            playPlayback()
        }
    }

    func playPlayback() {
        if uiState.isPlaying { return }

        guard let plan = buildRenderPlan() else {
            postStatus(message: "当前没有可播放音符")
            return
        }
        let totalSec = max(plan.totalDurationSec, 0.0)
        var startSec = max(uiState.playbackCursorSec, 0.0)
        if totalSec > 0.0 && startSec >= totalSec - 0.01 {
            startSec = 0.0
        }

        playbackTask?.cancel()
        playbackTickerTask?.cancel()
        audioEngine.stop()

        uiState.isPlaying = true
        uiState.isPaused = false
        uiState.playbackTimeline = plan.sectionTimeline
        uiState.playbackTotalSec = totalSec
        updatePlaybackCursor(targetSecond: startSec, followSection: true)

        playbackStartSec = startSec
        playbackWallStartDate = Date()
        startPlaybackTicker()

        playbackTask = Task { @MainActor [weak self] in
            guard let self else { return }
            await audioEngine.play(renderPlan: plan, startSecond: startSec)
            if self.uiState.isPlaying {
                self.onPlaybackCompletedNaturally()
            }
        }
    }

    func pausePlayback() {
        if !uiState.isPlaying { return }
        let currentSec = currentPlaybackSecond()
        playbackTask?.cancel()
        playbackTask = nil
        playbackTickerTask?.cancel()
        playbackTickerTask = nil
        audioEngine.stop()
        updatePlaybackCursor(targetSecond: currentSec, followSection: true)
        uiState.isPlaying = false
        uiState.isPaused = true
    }

    func stopPlayback() {
        playbackTask?.cancel()
        playbackTask = nil
        playbackTickerTask?.cancel()
        playbackTickerTask = nil
        audioEngine.stop()
        uiState.isPlaying = false
        uiState.isPaused = false
        uiState.requestedJianpuPlainModeToken = uiState.requestedJianpuPlainModeToken + 1
        updatePlaybackCursor(targetSecond: 0.0, followSection: true)
    }

    func setPlaybackFromCurrentEvent(eventIndex: Int) {
        guard let sectionId = uiState.project.activeSectionId else { return }
        guard let section = uiState.project.sections.first(where: { $0.id == sectionId }) else { return }
        guard let event = currentAnalysis()?.events[safe: eventIndex] else { return }
        let timeline = ensurePlaybackTimeline()
        guard let sectionTimeline = timeline.first(where: { $0.sectionId == section.id }) else { return }
        let localSeconds = event.startUnit * Self.BASE_UNIT_BEAT * 60.0 / Double(min(max(section.bpm, 40), 220))
        let target = max(sectionTimeline.startSecond + localSeconds, 0.0)
        updatePlaybackCursor(targetSecond: target, followSection: true)
        if !uiState.isPlaying {
            uiState.isPaused = true
        }
        postStatus(message: "已设置从该音开始播放")
    }

    func auditionCurrentEvent(eventIndex: Int) {
        if uiState.isPlaying { return }
        guard let track = currentTrack() else { return }
        guard let sectionId = uiState.project.activeSectionId,
              let section = uiState.project.sections.first(where: { $0.id == sectionId }) else { return }
        guard let event = currentAnalysis()?.events[safe: eventIndex] else { return }
        guard let _ = event.degree else { return }
        let midi: Int
        if track.type == .drum {
            midi = drumMidiForEvent(event: event)
        } else {
            let transpose = section.displayTransposeSemitone + track.relativeTransposeSemitone
            midi = PitchMapper.toMidiPitch(
                degree: event.degree!,
                accidentalSemitone: event.accidentalSemitone,
                octaveShift: event.octaveShift,
                transposeSemitone: transpose
            )
        }
        Task {
            await audioEngine.previewNote(
                track: track,
                midiPitch: midi,
                velocity: min(max(Int(track.volume * 127), 24), 127)
            )
        }
    }

    func adjustCurrentEventPitch(eventIndex: Int, semitoneDelta: Int) {
        guard let track = currentTrack() else { return }
        if track.type == .drum {
            postStatus(message: "鼓组轨道请直接编辑数字或使用鼓点模板")
            return
        }
        guard let analysis = currentAnalysis() else { return }
        guard let event = analysis.events[safe: eventIndex] else { return }
        let token = event.source.trimmingCharacters(in: .whitespaces)
        guard let parsedToken = parseAtomicPitchToken(token: token),
              parsedToken.degree != 0 else {
            postStatus(message: "该事件暂不支持气泡调音（仅支持单音 token）")
            return
        }

        guard let range = locateEventSourceRange(
            rawText: track.notationBlock.rawText,
            events: analysis.events,
            targetEventIndex: eventIndex
        ) else {
            postStatus(message: "未能定位该音符在简谱中的位置")
            return
        }

        guard let transposed = transposeAtomicPitchToken(token: token, semitoneDelta: semitoneDelta) else {
            postStatus(message: "该音符无法继续升降")
            return
        }

        let oldText = track.notationBlock.rawText
        let startIdx = oldText.index(oldText.startIndex, offsetBy: range.lowerBound)
        let endIdx = oldText.index(oldText.startIndex, offsetBy: range.upperBound + 1)
        let updatedText = String(oldText[oldText.startIndex..<startIdx]) + transposed + String(oldText[endIdx...])

        updateActiveTracks(selectedTrackId: track.id) { tracks in
            tracks.map { item in
                if item.id == track.id {
                    var copy = item
                    copy.notationBlock.rawText = updatedText
                    return copy
                }
                return item
            }
        }
        previewTokenPitch(track: track, token: transposed)
    }

    // MARK: - Smart chord generation

    func generateSmartChordsForTrack(trackId: String, mode: SmartChordMode, optionId: String) {
        guard let activeSectionId = uiState.project.activeSectionId else { return }
        guard let section = uiState.project.sections.first(where: { $0.id == activeSectionId }) else { return }
        guard let chordTrack = section.tracks.first(where: { $0.id == trackId }) else { return }
        if chordTrack.type != .chord {
            postStatus(message: "智能和弦仅支持伴奏轨")
            return
        }

        guard let melodyTrack = section.tracks.first(where: { $0.type == .melody }) else {
            postStatus(message: "未找到主旋律轨，无法生成智能和弦")
            return
        }

        let melodyParse = parseNotationSafely(rawText: melodyTrack.notationBlock.rawText)
        let barBeats = Double(section.timeSignature.numerator) *
            (4.0 / Double(max(section.timeSignature.denominator, 1)))
        if barBeats <= 0.0 {
            postStatus(message: "拍号不合法，无法生成和弦")
            return
        }

        let melodyEvents = melodyParse.events.filter { $0.degree != nil }
        if melodyEvents.isEmpty {
            postStatus(message: "主旋律为空，无法生成和弦")
            return
        }

        let maxEndBeat = max(
            melodyParse.events
                .map { ($0.startUnit + $0.durationUnit) * Self.BASE_UNIT_BEAT }
                .max() ?? barBeats,
            barBeats
        )
        let barCount = max(Int(ceil(maxEndBeat / barBeats)), 1)
        let anchors = resolveBarAnchors(noteEvents: melodyEvents, barBeats: barBeats, barCount: barCount)

        let generated: [GeneratedChord]
        switch mode {
        case .template:
            generated = generateTemplateChordPlan(templateId: optionId, barCount: barCount)
        case .style:
            generated = generateStyleChordPlan(styleId: optionId, anchors: anchors)
        }

        let unitsPerBar = max(barBeats / Self.BASE_UNIT_BEAT, 0.125)
        let notation = generated.map { chord in
            renderChordBarToken(rootDegree: chord.rootDegree, quality: chord.quality, totalUnits: unitsPerBar)
        }.joined(separator: " ")
            .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespaces)

        if notation.isEmpty {
            postStatus(message: "未生成可用和弦，请调整旋律后重试")
            return
        }

        updateActiveTracks(selectedTrackId: trackId) { tracks in
            tracks.map { track in
                if track.id == trackId {
                    var copy = track
                    copy.notationBlock.rawText = notation
                    return copy
                }
                return track
            }
        }
        postStatus(message: "智能和弦已生成：\(barCount) 小节（已覆盖当前伴奏）")
    }

    // MARK: - Humming

    func startHummingInput() {
        if uiState.isHummingRecording || uiState.isHummingProcessing { return }
        guard let track = currentTrack() else {
            postStatus(message: "请先选择要写入的音轨")
            return
        }
        if track.type == .drum {
            postStatus(message: "鼓组轨道不支持哼唱录入")
            return
        }

        let bpm = uiState.project.bpm
        let effectiveTranspose = uiState.project.displayTransposeSemitone + track.relativeTransposeSemitone
        let trackId = track.id

        // Stop any active playback to avoid AVAudioSession conflicts
        stopPlayback()

        uiState.isHummingRecording = true
        uiState.isHummingProcessing = false
        uiState.hummingElapsedSec = 0
        uiState.hummingMaxSec = Self.HUMMING_MAX_SECONDS
        postStatus(message: "开始录音（最长 \(Self.HUMMING_MAX_SECONDS) 秒）")

        hummingTask?.cancel()
        hummingTask = Task { @MainActor [weak self] in
            guard let self else { return }

            let capture: HummingCapture
            do {
                capture = try await hummingRecorder.record(
                    maxDurationSec: Self.HUMMING_MAX_SECONDS,
                    onProgressSec: { [weak self] sec in
                        Task { @MainActor in
                            guard let self, self.uiState.isHummingRecording else { return }
                            self.uiState.hummingElapsedSec = min(max(sec, 0), Self.HUMMING_MAX_SECONDS)
                        }
                    }
                )
            } catch {
                uiState.isHummingRecording = false
                uiState.isHummingProcessing = false
                uiState.hummingElapsedSec = 0
                postStatus(message: "录音失败：\(error.localizedDescription)")
                return
            }

            uiState.isHummingRecording = false
            uiState.isHummingProcessing = true
            postStatus(message: "录音完成，正在识别简谱...")

            let result = hummingTranscriber.transcribeToNotation(
                capture: capture,
                bpm: bpm,
                effectiveTransposeSemitone: effectiveTranspose
            )

            if result == nil || (result?.notationText.trimmingCharacters(in: .whitespaces).isEmpty ?? true) {
                uiState.isHummingProcessing = false
                uiState.hummingElapsedSec = 0
                postStatus(message: "未识别到稳定音高，请在安静环境重试")
                return
            }

            appendNotationToTrack(trackId: trackId, notationText: result!.notationText)
            uiState.isHummingProcessing = false
            uiState.hummingElapsedSec = 0
            postStatus(message: "哼唱录入完成：识别 \(result!.noteCount) 个音符")
        }
    }

    func stopHummingInput() {
        if !uiState.isHummingRecording { return }
        hummingRecorder.requestStop()
        postStatus(message: "停止录音，正在识别...")
    }

    func onMicrophonePermissionDenied() {
        postStatus(message: "未授予麦克风权限，无法进行哼唱录入")
    }

    // MARK: - Audio File Import

    func importAudioFile(url: URL) {
        guard !uiState.isAudioImportProcessing else { return }
        guard let track = currentTrack() else {
            postStatus(message: "请先选择要写入的音轨")
            return
        }
        if track.type == .drum {
            postStatus(message: "鼓组轨道不支持录音导入")
            return
        }

        let bpm = uiState.project.bpm
        let effectiveTranspose = uiState.project.displayTransposeSemitone + track.relativeTransposeSemitone
        let trackId = track.id

        uiState.isAudioImportProcessing = true
        postStatus(message: "正在读取音频文件...")

        Task { @MainActor [weak self] in
            guard let self else { return }

            let capture: HummingCapture
            do {
                capture = try Self.readAudioFile(url: url)
            } catch {
                uiState.isAudioImportProcessing = false
                postStatus(message: "音频读取失败：\(error.localizedDescription)")
                return
            }

            postStatus(message: "音频读取完成，正在识别简谱...")

            let result = hummingTranscriber.transcribeToNotation(
                capture: capture,
                bpm: bpm,
                effectiveTransposeSemitone: effectiveTranspose
            )

            if result == nil || (result?.notationText.trimmingCharacters(in: .whitespaces).isEmpty ?? true) {
                uiState.isAudioImportProcessing = false
                postStatus(message: "未识别到稳定音高，请尝试单旋律录音")
                return
            }

            appendNotationToTrack(trackId: trackId, notationText: result!.notationText)
            uiState.isAudioImportProcessing = false
            postStatus(message: "录音导入完成：识别 \(result!.noteCount) 个音符")
        }
    }

    /// Read an audio file (mp3, wav, m4a, caf, aiff, etc.) into HummingCapture at 22050 Hz mono Int16.
    private static func readAudioFile(url: URL) throws -> HummingCapture {
        let accessGranted = url.startAccessingSecurityScopedResource()
        defer { if accessGranted { url.stopAccessingSecurityScopedResource() } }

        let audioFile = try AVAudioFile(forReading: url)
        let sourceSampleRate = audioFile.processingFormat.sampleRate
        let sourceFrameCount = AVAudioFrameCount(audioFile.length)
        guard sourceFrameCount > 0 else {
            throw NSError(domain: "AudioImport", code: -1, userInfo: [NSLocalizedDescriptionKey: "音频文件为空"])
        }

        // Read entire file into a buffer
        guard let sourceBuffer = AVAudioPCMBuffer(
            pcmFormat: audioFile.processingFormat,
            frameCapacity: sourceFrameCount
        ) else {
            throw NSError(domain: "AudioImport", code: -2, userInfo: [NSLocalizedDescriptionKey: "无法创建音频缓冲区"])
        }
        try audioFile.read(into: sourceBuffer)

        // Convert to mono Float
        let channelCount = Int(sourceBuffer.format.channelCount)
        let frameCount = Int(sourceBuffer.frameLength)
        var monoFloats = [Float](repeating: 0, count: frameCount)

        if let floatData = sourceBuffer.floatChannelData {
            if channelCount == 1 {
                monoFloats = Array(UnsafeBufferPointer(start: floatData[0], count: frameCount))
            } else {
                for i in 0..<frameCount {
                    var sum: Float = 0
                    for ch in 0..<channelCount {
                        sum += floatData[ch][i]
                    }
                    monoFloats[i] = sum / Float(channelCount)
                }
            }
        }

        // Resample to 22050 Hz
        let targetSampleRate = 22050
        let resampled: [Float]
        if abs(sourceSampleRate - Double(targetSampleRate)) > 1.0 {
            let ratio = Double(targetSampleRate) / sourceSampleRate
            let newCount = Int(Double(monoFloats.count) * ratio)
            resampled = (0..<newCount).map { i in
                let srcIdx = Double(i) / ratio
                let idx = Int(srcIdx)
                guard idx < monoFloats.count - 1 else {
                    return monoFloats.last ?? 0
                }
                let frac = Float(srcIdx - Double(idx))
                return monoFloats[idx] * (1 - frac) + monoFloats[idx + 1] * frac
            }
        } else {
            resampled = monoFloats
        }

        // Convert to Int16
        let int16Samples = resampled.map { sample -> Int16 in
            let clamped = max(-1.0, min(1.0, sample))
            return Int16(clamped * Float(Int16.max))
        }

        return HummingCapture(samples: int16Samples, sampleRate: targetSampleRate)
    }

    // MARK: - Export

    func exportMidi() {
        guard let plan = buildRenderPlan() else {
            postStatus(message: "当前没有可导出内容")
            return
        }
        Task { [weak self] in
            guard let self else { return }
            do {
                let url = try MidiExporter.export(renderPlan: plan, fileName: exportBaseName())
                await MainActor.run {
                    self.postStatus(message: "MIDI 已导出：\(url.path)")
                }
            } catch {
                await MainActor.run {
                    self.postStatus(message: "MIDI 导出失败：\(error.localizedDescription)")
                }
            }
        }
    }

    func exportWav() {
        guard let plan = buildRenderPlan() else {
            postStatus(message: "当前没有可导出内容")
            return
        }
        Task { [weak self] in
            guard let self else { return }
            do {
                let exported = try AudioExporter.exportWav(renderPlan: plan, fileName: exportBaseName())
                await MainActor.run {
                    self.postStatus(message: "WAV 已保存：\(exported.locationHint)")
                }
            } catch {
                await MainActor.run {
                    self.postStatus(message: "WAV 导出失败：\(error.localizedDescription)")
                }
            }
        }
    }

    func shareWav() {
        guard let plan = buildRenderPlan() else {
            postStatus(message: "当前没有可导出内容")
            return
        }
        Task { [weak self] in
            guard let self else { return }
            do {
                let exported = try AudioExporter.exportWav(renderPlan: plan, fileName: exportBaseName())
                await MainActor.run {
                    self.uiState.shareWavURL = exported.url
                }
            } catch {
                await MainActor.run {
                    self.postStatus(message: "WAV 导出失败：\(error.localizedDescription)")
                }
            }
        }
    }

    func consumeShareWavURL() {
        uiState.shareWavURL = nil
    }

    // MARK: - Build render plan

    func buildRenderPlan() -> RenderPlan? {
        let project = normalizeProjectWithSections(project: uiState.project)
        if project.sections.isEmpty { return nil }

        let compiler = NotationCompiler(ppq: project.ppq)
        var renderedTracks: [RenderedTrack] = []
        var sectionTimeline: [RenderSectionTimeline] = []
        let renderBpm = min(max(project.sections.first?.bpm ?? 96, 40), 220)
        let renderTicksPerSecond = Double(renderBpm) * Double(project.ppq) / 60.0
        var sectionOffsetSeconds: Double = 0.0

        for section in project.sections {
            let tracks = section.tracks
            if tracks.isEmpty { continue }

            let sectionBpm = min(max(section.bpm, 40), 220)
            let sectionTicksPerSecond = Double(sectionBpm) * Double(project.ppq) / 60.0
            if sectionTicksPerSecond <= 0.0 { continue }

            let hasSolo = tracks.contains(where: { $0.solo })
            var sectionLengthTick: Int64 = 0

            for track in tracks {
                let parseResult = parseNotationSafely(rawText: track.notationBlock.rawText)
                for event in parseResult.events {
                    let endTick = Int64((event.startUnit + event.durationUnit) * Self.BASE_UNIT_BEAT * Double(project.ppq))
                    if endTick > sectionLengthTick {
                        sectionLengthTick = endTick
                    }
                }

                let includeTrack = hasSolo ? track.solo : !track.mute
                if !includeTrack { continue }

                let notes = compileTrackNotes(
                    compiler: compiler,
                    track: track,
                    parseResult: parseResult,
                    ppq: project.ppq,
                    transposeSemitone: section.displayTransposeSemitone + track.relativeTransposeSemitone
                )
                if notes.isEmpty { continue }

                renderedTracks.append(RenderedTrack(
                    track: track,
                    notes: notes.map { note in
                        let startSeconds = Double(note.startTick) / sectionTicksPerSecond
                        let durationSeconds = Double(note.durationTick) / sectionTicksPerSecond
                        let mappedStartTick = max(Int64((sectionOffsetSeconds + startSeconds) * renderTicksPerSecond), 0)
                        let mappedDurationTick = max(Int64(durationSeconds * renderTicksPerSecond), 1)
                        return Note(
                            pitch: note.pitch,
                            startTick: mappedStartTick,
                            durationTick: mappedDurationTick,
                            velocity: note.velocity,
                            tieGroupId: note.tieGroupId
                        )
                    }
                ))
            }

            if sectionLengthTick <= 0 {
                let barBeats = Double(section.timeSignature.numerator) *
                    (4.0 / Double(max(section.timeSignature.denominator, 1)))
                sectionLengthTick = max(Int64(barBeats * Double(project.ppq)), Int64(project.ppq))
            }
            let sectionDuration = Double(sectionLengthTick) / sectionTicksPerSecond
            sectionTimeline.append(RenderSectionTimeline(
                sectionId: section.id,
                startSecond: sectionOffsetSeconds,
                endSecond: sectionOffsetSeconds + sectionDuration,
                bpm: sectionBpm
            ))
            sectionOffsetSeconds += sectionDuration
        }

        if renderedTracks.isEmpty { return nil }

        return RenderPlan(
            bpm: renderBpm,
            ppq: project.ppq,
            tracks: renderedTracks,
            sectionTimeline: sectionTimeline,
            totalDurationSec: sectionTimeline.last?.endSecond ?? 0.0
        )
    }

    // MARK: - Playback helpers (private)

    private func startPlaybackTicker() {
        playbackTickerTask?.cancel()
        playbackTickerTask = Task { @MainActor [weak self] in
            guard let self else { return }
            while self.uiState.isPlaying && !Task.isCancelled {
                let position = self.currentPlaybackSecond()
                self.updatePlaybackCursor(targetSecond: position, followSection: true)
                if self.uiState.playbackTotalSec > 0.0 && position >= self.uiState.playbackTotalSec - 0.01 {
                    break
                }
                try? await Task.sleep(nanoseconds: 33_000_000) // ~30fps
            }
        }
    }

    private func currentPlaybackSecond() -> Double {
        if !uiState.isPlaying { return uiState.playbackCursorSec }
        let elapsed = max(-playbackWallStartDate.timeIntervalSinceNow, 0.0)
        let total = uiState.playbackTotalSec
        let raw = playbackStartSec + elapsed
        return total > 0.0 ? min(max(raw, 0.0), total) : max(raw, 0.0)
    }

    private func onPlaybackCompletedNaturally() {
        playbackTask = nil
        playbackTickerTask?.cancel()
        playbackTickerTask = nil
        uiState.isPlaying = false
        uiState.isPaused = false
        uiState.requestedJianpuPlainModeToken = uiState.requestedJianpuPlainModeToken + 1
        updatePlaybackCursor(targetSecond: 0.0, followSection: true)
    }

    private func updatePlaybackCursor(targetSecond: Double, followSection: Bool) {
        let timeline = ensurePlaybackTimeline()
        let totalDuration = timeline.last?.endSecond ?? 0.0
        let bounded: Double
        if totalDuration > 0.0 {
            bounded = min(max(targetSecond, 0.0), totalDuration)
        } else {
            bounded = 0.0
        }
        let section = resolveSectionAtSecond(timeline: timeline, second: bounded)
        if followSection {
            if let targetSectionId = section?.sectionId,
               targetSectionId != uiState.project.activeSectionId {
                switchSectionForPlayback(targetSectionId: targetSectionId)
            }
        }
        uiState.playbackCursorSec = bounded
        uiState.playbackTotalSec = totalDuration
        uiState.playbackSectionId = section?.sectionId ?? uiState.project.activeSectionId
    }

    private func ensurePlaybackTimeline() -> [RenderSectionTimeline] {
        let existing = uiState.playbackTimeline
        if !existing.isEmpty { return existing }
        let rebuilt = buildSectionTimeline(project: uiState.project)
        uiState.playbackTimeline = rebuilt
        uiState.playbackTotalSec = rebuilt.last?.endSecond ?? 0.0
        return rebuilt
    }

    private func switchSectionForPlayback(targetSectionId: String) {
        let project = normalizeProjectWithSections(project: uiState.project)
        guard let currentId = project.activeSectionId else { return }
        if currentId == targetSectionId { return }

        guard let currentSection = project.sections.first(where: { $0.id == currentId }) else { return }
        guard let targetSection = project.sections.first(where: { $0.id == targetSectionId }) else { return }
        let selectedIndex = currentSection.tracks.firstIndex(where: { $0.id == uiState.selectedTrackId })
        let selectedTrackId: String?
        if let idx = selectedIndex {
            selectedTrackId = targetSection.tracks[safe: idx]?.id ?? targetSection.tracks.first?.id
        } else {
            selectedTrackId = targetSection.tracks.first?.id
        }

        let switched = projectWithActiveSection(project: project, activeSectionId: targetSection.id)
        applyProject(project: switched, selectedTrackId: selectedTrackId, persist: false)
    }

    // MARK: - Atomic pitch token parsing

    private func parseAtomicPitchToken(token: String) -> AtomicPitchToken? {
        let trimmed = token.trimmingCharacters(in: .whitespaces)
        let range = NSRange(trimmed.startIndex..., in: trimmed)
        guard let match = Self.ATOMIC_PITCH_TOKEN.firstMatch(in: trimmed, range: range) else { return nil }

        func group(_ index: Int) -> String {
            let r = match.range(at: index)
            guard r.location != NSNotFound, let swiftRange = Range(r, in: trimmed) else { return "" }
            return String(trimmed[swiftRange])
        }

        let leftDash = group(1)
        let accidentalRaw = group(2)
        guard let degree = Int(group(3)) else { return nil }
        let octaveRaw = group(4)
        let rightDash = group(5)

        let accidental: Int
        switch accidentalRaw {
        case "#": accidental = 1
        case "b": accidental = -1
        default:  accidental = 0
        }
        let octaveShift = octaveRaw.filter({ $0 == "^" }).count - octaveRaw.filter({ $0 == "_" }).count

        return AtomicPitchToken(
            leftDash: leftDash,
            accidentalSemitone: accidental,
            degree: degree,
            octaveShift: octaveShift,
            rightDash: rightDash
        )
    }

    private func transposeAtomicPitchToken(token: String, semitoneDelta: Int) -> String? {
        guard let parsed = parseAtomicPitchToken(token: token) else { return nil }
        if parsed.degree == 0 { return token }

        let midi = PitchMapper.toMidiPitch(
            degree: parsed.degree,
            accidentalSemitone: parsed.accidentalSemitone,
            octaveShift: parsed.octaveShift,
            transposeSemitone: 0
        )
        let nextMidi = min(max(midi + semitoneDelta, 0), 127)
        let components = midiToJianpuComponents(midi: nextMidi)

        var result = parsed.leftDash
        switch components.accidentalSemitone {
        case 1:  result += "#"
        case -1: result += "b"
        default: break
        }
        result += "\(components.degree)"
        if components.octaveShift > 0 {
            result += String(repeating: "^", count: components.octaveShift)
        } else if components.octaveShift < 0 {
            result += String(repeating: "_", count: -components.octaveShift)
        }
        result += parsed.rightDash
        return result
    }

    private func midiToJianpuComponents(midi: Int) -> JianpuPitchComponents {
        let relative = midi - 60
        let octaveShift = floorDiv(relative, 12)
        let pitchClass = ((relative % 12) + 12) % 12
        let (degree, accidental): (Int, Int) = {
            switch pitchClass {
            case 0:  return (1, 0)
            case 1:  return (1, 1)
            case 2:  return (2, 0)
            case 3:  return (2, 1)
            case 4:  return (3, 0)
            case 5:  return (4, 0)
            case 6:  return (4, 1)
            case 7:  return (5, 0)
            case 8:  return (5, 1)
            case 9:  return (6, 0)
            case 10: return (6, 1)
            default: return (7, 0)
            }
        }()
        return JianpuPitchComponents(degree: degree, accidentalSemitone: accidental, octaveShift: octaveShift)
    }

    private func locateEventSourceRange(
        rawText: String,
        events: [ParsedNoteEvent],
        targetEventIndex: Int
    ) -> ClosedRange<Int>? {
        guard targetEventIndex >= 0, targetEventIndex < events.count else { return nil }
        var searchCursor = rawText.startIndex

        for (index, event) in events.enumerated() {
            let source = event.source
            if source.trimmingCharacters(in: .whitespaces).isEmpty { continue }

            var found: Range<String.Index>?
            found = rawText.range(of: source, range: searchCursor..<rawText.endIndex)
            if found == nil {
                found = rawText.range(of: source)
            }
            guard let foundRange = found else { continue }

            let startOffset = rawText.distance(from: rawText.startIndex, to: foundRange.lowerBound)
            let endOffset = rawText.distance(from: rawText.startIndex, to: foundRange.upperBound) - 1

            if index == targetEventIndex {
                return startOffset...endOffset
            }
            searchCursor = foundRange.upperBound
        }
        return nil
    }

    private func previewTokenPitch(track: Track, token: String) {
        if uiState.isPlaying { return }
        guard let parsed = parseAtomicPitchToken(token: token) else { return }
        if parsed.degree == 0 { return }
        guard let sectionId = uiState.project.activeSectionId,
              let section = uiState.project.sections.first(where: { $0.id == sectionId }) else { return }

        let midi: Int
        if track.type == .drum {
            midi = drumMidiForEvent(event: ParsedNoteEvent(
                startUnit: 0.0,
                durationUnit: 1.0,
                degree: parsed.degree,
                accidentalSemitone: parsed.accidentalSemitone,
                octaveShift: parsed.octaveShift,
                source: token
            ))
        } else {
            let transpose = section.displayTransposeSemitone + track.relativeTransposeSemitone
            midi = PitchMapper.toMidiPitch(
                degree: parsed.degree,
                accidentalSemitone: parsed.accidentalSemitone,
                octaveShift: parsed.octaveShift,
                transposeSemitone: transpose
            )
        }
        Task {
            await audioEngine.previewNote(
                track: track,
                midiPitch: midi,
                velocity: min(max(Int(track.volume * 127), 24), 127)
            )
        }
    }

    func appendNotationToTrack(trackId: String, notationText: String) {
        let normalized = notationText.trimmingCharacters(in: .whitespaces)
        if normalized.isEmpty { return }
        updateActiveTracks(selectedTrackId: trackId) { tracks in
            tracks.map { track in
                if track.id != trackId { return track }
                let existing = track.notationBlock.rawText.trimmingCharacters(in: .whitespaces)
                let merged: String
                if existing.isEmpty {
                    merged = normalized
                } else {
                    merged = "\(existing) \(normalized)"
                        .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
                        .trimmingCharacters(in: .whitespaces)
                }
                var copy = track
                copy.notationBlock.rawText = merged
                return copy
            }
        }
    }

    private func exportBaseName() -> String {
        let safeName = uiState.project.name
            .trimmingCharacters(in: .whitespaces)
            .replacingOccurrences(of: #"[\\/:*?"<>|]"#, with: "_", options: .regularExpression)
        let finalName = safeName.isEmpty ? "未命名工程" : safeName
        let version = max(uiState.project.saveVersion, 0)
        let suffix = String(Int(Date().timeIntervalSince1970 * 1000)).suffix(6)
        return "\(finalName)-v\(version)-\(suffix)"
    }

    // MARK: - Smart chord helpers (private)

    private func resolveBarAnchors(noteEvents: [ParsedNoteEvent], barBeats: Double, barCount: Int) -> [Int] {
        let sorted = noteEvents.sorted(by: { $0.startUnit < $1.startUnit })
        return (0..<barCount).map { barIndex in
            let barStartBeat = Double(barIndex) * barBeats
            let barEndBeat = barStartBeat + barBeats
            let inBar = sorted.first { event in
                let startBeat = event.startUnit * Self.BASE_UNIT_BEAT
                return startBeat >= barStartBeat && startBeat < barEndBeat
            }
            let fallback = sorted.last { event in
                let startBeat = event.startUnit * Self.BASE_UNIT_BEAT
                return startBeat < barEndBeat
            }
            return min(max((inBar ?? fallback)?.degree ?? 1, 1), 7)
        }
    }

    private func generateTemplateChordPlan(templateId: String, barCount: Int) -> [GeneratedChord] {
        let roots: [Int]
        switch templateId {
        case "4536251": roots = [4, 5, 3, 6, 2, 5, 1]
        case "6415":    roots = [6, 4, 1, 5]
        case "1564":    roots = [1, 5, 6, 4]
        case "1625":    roots = [1, 6, 2, 5]
        case "251":     roots = [2, 5, 1]
        default:        roots = [1, 5, 6, 4]
        }
        return (0..<barCount).map { index in
            let root = roots[index % roots.count]
            return GeneratedChord(root, qualityForTemplateRoot(rootDegree: root))
        }
    }

    private func generateStyleChordPlan(styleId: String, anchors: [Int]) -> [GeneratedChord] {
        var previous: GeneratedChord?
        return anchors.map { anchor in
            let candidates: [GeneratedChord]
            switch styleId {
            case SmartChordStyle.bright.id:
                candidates = [
                    GeneratedChord(1, .maj), GeneratedChord(4, .maj),
                    GeneratedChord(5, .dom7), GeneratedChord(6, .min),
                    GeneratedChord(2, .min),
                ]
            case SmartChordStyle.dark.id:
                candidates = [
                    GeneratedChord(6, .min), GeneratedChord(2, .min),
                    GeneratedChord(3, .min), GeneratedChord(1, .maj),
                    GeneratedChord(4, .maj), GeneratedChord(5, .dom7),
                ]
            default:
                candidates = [
                    GeneratedChord(1, .maj), GeneratedChord(6, .min),
                    GeneratedChord(4, .maj), GeneratedChord(5, .dom7),
                    GeneratedChord(2, .min), GeneratedChord(3, .min),
                ]
            }

            let best = candidates.max(by: {
                scoreChordCandidate(candidate: $0, anchorDegree: anchor, previous: previous, styleId: styleId)
                < scoreChordCandidate(candidate: $1, anchorDegree: anchor, previous: previous, styleId: styleId)
            }) ?? candidates[0]
            previous = best
            return best
        }
    }

    private func scoreChordCandidate(
        candidate: GeneratedChord,
        anchorDegree: Int,
        previous: GeneratedChord?,
        styleId: String
    ) -> Double {
        var score = 0.0
        let chordDegrees = chordDegreesFor(rootDegree: candidate.rootDegree, quality: candidate.quality)
        if chordDegrees.contains(anchorDegree) { score += 5.0 }
        if candidate.rootDegree == anchorDegree { score += 2.0 }

        if let last = previous {
            let step = (candidate.rootDegree - last.rootDegree + 7) % 7
            if step == 3 { score += 1.2 }
            if step == 0 { score -= 0.2 }
            if step == 1 || step == 6 { score += 0.25 }
        }

        switch styleId {
        case SmartChordStyle.bright.id:
            if candidate.quality == .maj || candidate.quality == .dom7 { score += 1.0 }
        case SmartChordStyle.dark.id:
            if candidate.quality == .min { score += 1.2 }
            if candidate.quality == .dom7 { score -= 0.3 }
        default:
            break
        }
        return score
    }

    private func qualityForTemplateRoot(rootDegree: Int) -> GeneratedChordQuality {
        switch rootDegree {
        case 1, 4: return .maj
        case 5:    return .dom7
        case 2, 3, 6: return .min
        default:   return .dim
        }
    }

    private func chordDegreesFor(rootDegree: Int, quality: GeneratedChordQuality) -> Set<Int> {
        let relative: [Int]
        switch quality {
        case .maj:  relative = [1, 3, 5]
        case .min:  relative = [1, 3, 5]
        case .dom7: relative = [1, 3, 5, 7]
        case .dim:  relative = [1, 3, 5]
        }
        return Set(relative.map { degree in
            ((rootDegree - 1 + degree - 1) % 7) + 1
        })
    }

    private func renderChordBarToken(rootDegree: Int, quality: GeneratedChordQuality, totalUnits: Double) -> String {
        let notes = chordNoteSpecsFor(rootDegree: rootDegree, quality: quality)
        let parts = decomposeDurationUnits(totalUnits: totalUnits)
        return parts.map { units in
            chordTokenWithUnits(notes: notes, units: units)
        }.joined(separator: " ")
    }

    private func chordNoteSpecsFor(rootDegree: Int, quality: GeneratedChordQuality) -> [String] {
        let formula: [String]
        switch quality {
        case .maj:  formula = ["1", "3", "5"]
        case .min:  formula = ["1", "b3", "5"]
        case .dom7: formula = ["1", "3", "5", "b7"]
        case .dim:  formula = ["1", "b3", "b5"]
        }
        return formula.map { relative in
            mapRelativeChordNoteWithOctave(rootDegree: rootDegree, relative: relative)
        }
    }

    private func mapRelativeChordNoteWithOctave(rootDegree: Int, relative: String) -> String {
        let accidental = String(relative.prefix(while: { $0 == "#" || $0 == "b" || $0 == "n" }))
        let degree = min(max(Int(relative.dropFirst(accidental.count)) ?? 1, 1), 7)
        let absoluteZero = (rootDegree - 1) + (degree - 1)
        let mappedDegree = (absoluteZero % 7) + 1
        let octaveShift = absoluteZero / 7
        let octaveText = octaveShift > 0 ? String(repeating: "^", count: octaveShift) : ""
        return "\(accidental)\(mappedDegree)\(octaveText)"
    }

    private func chordTokenWithUnits(notes: [String], units: Double) -> String {
        let normalized = max(units, 0.125)
        let (prefix, suffix) = durationAffixForUnits(units: normalized)
        let body = "[\(notes.joined(separator: " "))]"
        return "\(String(repeating: "-", count: prefix))\(body)\(String(repeating: "-", count: suffix))"
    }

    private func durationAffixForUnits(units: Double) -> (prefix: Int, suffix: Int) {
        if units >= 1.0 {
            let suffix = max(Int(log2(units).rounded()), 0)
            return (0, suffix)
        } else {
            let prefix = max(Int(log2(1.0 / units).rounded()), 0)
            return (prefix, 0)
        }
    }

    private func decomposeDurationUnits(totalUnits: Double) -> [Double] {
        var remain = max(totalUnits, 0.125)
        var pieces: [Double] = []
        let powers: [Double] = [16.0, 8.0, 4.0, 2.0, 1.0, 0.5, 0.25, 0.125]
        var guard_ = 0
        while remain > 1e-6 && guard_ < 64 {
            guard_ += 1
            let piece = powers.first(where: { $0 <= remain + 1e-6 }) ?? powers.last!
            pieces.append(piece)
            remain -= piece
        }
        return pieces
    }

    private func log2(_ value: Double) -> Double {
        Foundation.log(value) / Foundation.log(2.0)
    }

    /// Integer floor division matching Kotlin's behavior for negative dividends.
    private func floorDiv(_ a: Int, _ b: Int) -> Int {
        var q = a / b
        let r = a % b
        if r != 0 && ((r < 0) != (b < 0)) {
            q -= 1
        }
        return q
    }
}

// MARK: - Collection safe subscript

private extension Collection {
    subscript(safe index: Index) -> Element? {
        indices.contains(index) ? self[index] : nil
    }
}

// MARK: - Array safe subscript for Int index

extension Array {
    subscript(safe index: Int) -> Element? {
        guard index >= 0, index < count else { return nil }
        return self[index]
    }
}
