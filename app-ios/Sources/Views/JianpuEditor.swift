import SwiftUI
import UniformTypeIdentifiers

// MARK: - JianpuEditorView

/// Full-featured Jianpu (numbered musical notation) editor.
/// Mirrors Android EditorScreen.kt JianpuEditor (lines 916-1369).
struct JianpuEditorView: View {
    @Bindable var viewModel: EditorViewModel
    let track: Track?
    let analysis: TrackAnalysis?
    let playbackUnit: Double?
    let resetBubbleToken: Int

    @State private var notationText: String = ""
    @State private var cursorPosition: Int = 0
    @State private var selectedRoot: Int = 1
    @State private var showNotationHelp: Bool = false
    @State private var showSmartChordSheet: Bool = false
    @State private var bubbleMode: Bool = false
    @State private var bubbleActionEventIndex: BubbleActionIndex? = nil
    @State private var lastTrackId: String? = nil
    @State private var showAudioImporter: Bool = false
    @FocusState private var isTextEditorFocused: Bool

    var body: some View {
        if let track {
            editorContent(track: track)
                .onChange(of: resetBubbleToken) { _, _ in
                    bubbleMode = false
                    bubbleActionEventIndex = .none
                }
                .onChange(of: track.id) { _, newId in
                    syncTextState(track: track)
                    selectedRoot = 1
                    bubbleMode = false
                    bubbleActionEventIndex = .none
                    lastTrackId = newId
                }
                .onChange(of: track.notationBlock.rawText) { _, _ in
                    syncTextState(track: track)
                }
                .onAppear {
                    syncTextState(track: track)
                    lastTrackId = track.id
                }
                .sheet(isPresented: $showNotationHelp) {
                    NotationHelpSheet()
                }
                .sheet(isPresented: $showSmartChordSheet) {
                    SmartChordSheet(
                        onGenerate: { mode, optionId in
                            viewModel.generateSmartChordsForTrack(
                                trackId: track.id,
                                mode: mode,
                                optionId: optionId
                            )
                            showSmartChordSheet = false
                        }
                    )
                }
                .sheet(item: $bubbleActionEventIndex) { wrapper in
                    bubbleActionSheet(track: track, eventIndex: wrapper.index)
                }
        } else {
            ZStack {
                Color.clear
                Text("暂无音轨")
                    .foregroundStyle(VibePalette.textSecondary)
            }
            .frame(maxWidth: .infinity, minHeight: 300)
        }
    }

    // MARK: - Main Content

    @ViewBuilder
    private func editorContent(track: Track) -> some View {
        let bubbleItems = buildBubbleItems(track: track, analysis: analysis)
        let activeBubbleIndices = computeActiveBubbleIndices(
            bubbleItems: bubbleItems, playbackUnit: playbackUnit
        )

        ZStack(alignment: .bottomTrailing) {
            ScrollView(.vertical, showsIndicators: true) {
                VStack(alignment: .leading, spacing: 10) {
                    // Title row
                    titleRow(track: track)

                    // Track-type-specific controls
                    trackSpecificControls(track: track)

                    // Text / Bubble mode
                    if !bubbleMode {
                        textEditorSection(track: track)
                    } else {
                        bubbleSection(
                            track: track,
                            bubbleItems: bubbleItems,
                            activeBubbleIndices: activeBubbleIndices
                        )
                    }

                    // Quick panels
                    quickPanelSection(track: track)

                    // Diagnostics
                    diagnosticsSection()
                }
                .padding(12)
                .padding(.bottom, 42)
            }

            // Bubble / Text mode toggle
            Button {
                bubbleMode.toggle()
                bubbleActionEventIndex = nil
            } label: {
                Text(bubbleMode ? "文本模式" : "气泡模式")
                    .font(.subheadline)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 6)
                    .background(VibePalette.chipSelected, in: RoundedRectangle(cornerRadius: 8))
                    .foregroundStyle(VibePalette.textPrimary)
            }
            .buttonStyle(.plain)
            .padding([.trailing, .bottom], 8)
        }
    }

    // MARK: - Title Row

    @ViewBuilder
    private func titleRow(track: Track) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text("简谱编辑")
                    .font(.headline)
                    .foregroundStyle(VibePalette.textPrimary)
                Text("当前音轨：\(track.name)")
                    .font(.caption)
                    .foregroundStyle(VibePalette.textSecondary)
            }
            Spacer()
            Button {
                showNotationHelp = true
            } label: {
                Text("? 规则")
                    .font(.subheadline)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 6)
                    .background(VibePalette.chip, in: RoundedRectangle(cornerRadius: 8))
                    .foregroundStyle(VibePalette.textPrimary)
            }
            .buttonStyle(.plain)
        }
    }

    // MARK: - Track-Specific Controls

    @ViewBuilder
    private func trackSpecificControls(track: Track) -> some View {
        let state = viewModel.uiState

        if track.type == .melody {
            // Humming input + Audio import
            HStack(spacing: 8) {
                Button {
                    if state.isHummingRecording {
                        viewModel.stopHummingInput()
                    } else {
                        viewModel.startHummingInput()
                    }
                } label: {
                    Group {
                        if state.isHummingRecording {
                            Text("停止哼唱")
                        } else if state.isHummingProcessing {
                            Text("识别中...")
                        } else {
                            Text("哼唱录入")
                        }
                    }
                    .font(.subheadline)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 6)
                    .background(
                        state.isHummingRecording ? VibePalette.error : VibePalette.chipSelected,
                        in: RoundedRectangle(cornerRadius: 8)
                    )
                    .foregroundStyle(.white)
                }
                .buttonStyle(.plain)
                .disabled(state.isHummingProcessing || state.isAudioImportProcessing)

                Button {
                    showAudioImporter = true
                } label: {
                    Text(state.isAudioImportProcessing ? "识别中..." : "导入录音")
                        .font(.subheadline)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .background(VibePalette.chip, in: RoundedRectangle(cornerRadius: 8))
                        .foregroundStyle(VibePalette.textPrimary)
                }
                .buttonStyle(.plain)
                .disabled(state.isHummingRecording || state.isHummingProcessing || state.isAudioImportProcessing)

                Text(hummingStatusText(state: state))
                    .font(.caption)
                    .foregroundStyle(VibePalette.textSecondary)
            }
            .fileImporter(
                isPresented: $showAudioImporter,
                allowedContentTypes: [.audio, .mp3, .wav, .aiff, .mpeg4Audio],
                allowsMultipleSelection: false
            ) { result in
                switch result {
                case .success(let urls):
                    if let url = urls.first {
                        viewModel.importAudioFile(url: url)
                    }
                case .failure(let error):
                    viewModel.postStatus(message: "文件选择失败：\(error.localizedDescription)")
                }
            }

            if state.isHummingRecording {
                ProgressView(
                    value: Float(state.hummingElapsedSec),
                    total: Float(max(state.hummingMaxSec, 1))
                )
                .tint(VibePalette.accent)
            }
        } else if track.type == .chord {
            // Smart chord button
            HStack(spacing: 8) {
                Button {
                    showSmartChordSheet = true
                } label: {
                    Text("智能和弦")
                        .font(.subheadline)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .background(VibePalette.chipSelected, in: RoundedRectangle(cornerRadius: 8))
                        .foregroundStyle(VibePalette.textPrimary)
                }
                .buttonStyle(.plain)

                Text("按主旋律小节智能生成，生成后覆盖当前伴奏")
                    .font(.caption)
                    .foregroundStyle(VibePalette.textSecondary)
            }
        } else if track.type == .drum {
            // Drum mapping description
            Text("鼓组映射：1=咚(底鼓) 2=次(军鼓) 3=嚓(闭镲) 4=开镲 5=拍手 6=通鼓 7=镲片")
                .font(.caption)
                .foregroundStyle(VibePalette.textSecondary)
        }
    }

    // MARK: - Text Editor

    @ViewBuilder
    private func textEditorSection(track: Track) -> some View {
        ZStack(alignment: .topLeading) {
            TextEditor(text: $notationText)
                .font(.system(.body, design: .monospaced))
                .scrollContentBackground(.hidden)
                .foregroundStyle(VibePalette.textPrimary)
                .frame(minHeight: 170)
                .focused($isTextEditorFocused)
                .toolbar {
                    ToolbarItemGroup(placement: .keyboard) {
                        Spacer()
                        Button("完成") {
                            isTextEditorFocused = false
                        }
                    }
                }
                .onChange(of: notationText) { _, newValue in
                    if newValue != track.notationBlock.rawText {
                        viewModel.updateNotationText(text: newValue)
                    }
                }

            if notationText.isEmpty {
                Text("简谱输入")
                    .font(.body)
                    .foregroundStyle(VibePalette.textSecondary.opacity(0.5))
                    .padding(.horizontal, 5)
                    .padding(.vertical, 8)
                    .allowsHitTesting(false)
            }
        }
        .padding(8)
        .background(VibePalette.card, in: RoundedRectangle(cornerRadius: 14))
    }

    // MARK: - Bubble Mode

    @ViewBuilder
    private func bubbleSection(
        track: Track,
        bubbleItems: [JianpuBubbleItem],
        activeBubbleIndices: Set<Int>
    ) -> some View {
        ZStack {
            RoundedRectangle(cornerRadius: 14)
                .fill(VibePalette.card)
                .shadow(color: .black.opacity(0.04), radius: 1, y: 1)

            if bubbleItems.isEmpty {
                Text("暂无可展示音符")
                    .foregroundStyle(VibePalette.textSecondary)
                    .frame(maxWidth: .infinity, minHeight: 170)
            } else {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(bubbleItems) { item in
                            let isActive = activeBubbleIndices.contains(item.eventIndex)
                            let containerColor: Color = {
                                if isActive { return VibePalette.accent }
                                if item.editable { return VibePalette.chip }
                                return VibePalette.cardAlt
                            }()
                            let labelColor: Color = isActive ? .white : VibePalette.textPrimary

                            Button {
                                bubbleActionEventIndex = BubbleActionIndex(index: item.eventIndex)
                                viewModel.auditionCurrentEvent(eventIndex: item.eventIndex)
                            } label: {
                                Text(item.label)
                                    .font(.subheadline)
                                    .foregroundStyle(labelColor)
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 6)
                                    .background(containerColor, in: RoundedRectangle(cornerRadius: 8))
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(10)
                }
                .frame(minHeight: 170)
            }
        }
    }

    // MARK: - Bubble Action Sheet

    @ViewBuilder
    private func bubbleActionSheet(track: Track, eventIndex: Int) -> some View {
        let bubbleItems = buildBubbleItems(track: track, analysis: analysis)
        let selectedBubble = bubbleItems.first(where: { $0.eventIndex == eventIndex })

        NavigationStack {
            VStack(spacing: 16) {
                if let bubble = selectedBubble {
                    Text("音符操作：\(bubble.label)")
                        .font(.headline)
                        .foregroundStyle(VibePalette.textPrimary)

                    HStack(spacing: 8) {
                        chipButton("从这里播放") {
                            viewModel.setPlaybackFromCurrentEvent(eventIndex: bubble.eventIndex)
                        }
                        chipButton("试听") {
                            viewModel.auditionCurrentEvent(eventIndex: bubble.eventIndex)
                        }
                    }

                    if bubble.editable {
                        HStack(spacing: 8) {
                            chipButton("低一点") {
                                viewModel.adjustCurrentEventPitch(eventIndex: bubble.eventIndex, semitoneDelta: -1)
                            }
                            chipButton("高一点") {
                                viewModel.adjustCurrentEventPitch(eventIndex: bubble.eventIndex, semitoneDelta: 1)
                            }
                        }
                        HStack(spacing: 8) {
                            chipButton("低八度") {
                                viewModel.adjustCurrentEventPitch(eventIndex: bubble.eventIndex, semitoneDelta: -12)
                            }
                            chipButton("高八度") {
                                viewModel.adjustCurrentEventPitch(eventIndex: bubble.eventIndex, semitoneDelta: 12)
                            }
                        }
                    } else {
                        Text("该事件是和弦/复杂结构，暂不支持直接改音高。")
                            .font(.caption)
                            .foregroundStyle(VibePalette.textSecondary)
                    }
                } else {
                    Text("未找到对应音符")
                        .foregroundStyle(VibePalette.textSecondary)
                }

                Spacer()
            }
            .padding(20)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("关闭") {
                        bubbleActionEventIndex = .none
                    }
                }
            }
        }
        .presentationDetents([.medium])
    }

    // MARK: - Quick Panel

    @ViewBuilder
    private func quickPanelSection(track: Track) -> some View {
        if track.type == .drum {
            drumQuickPanel(track: track)
        } else {
            melodyChordQuickPanel(track: track)
        }
    }

    @ViewBuilder
    private func drumQuickPanel(track: Track) -> some View {
        let drumPatterns = drumPatternTemplates()
        let drumHitTokens: [(label: String, token: String)] = [
            ("咚", "1"), ("次", "2"), ("嚓", "3"), ("开嚓", "4"),
            ("拍手", "5"), ("通鼓", "6"), ("镲片", "7"),
        ]

        Text("鼓点类型（点击后覆盖当前鼓轨）")
            .font(.caption)
            .foregroundStyle(VibePalette.textSecondary)

        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(drumPatterns, id: \.label) { pattern in
                    chipButton(pattern.label) {
                        notationText = pattern.token
                        viewModel.updateNotationText(text: pattern.token)
                    }
                }
            }
        }

        Text("快速插入鼓件")
            .font(.caption)
            .foregroundStyle(VibePalette.textSecondary)

        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(drumHitTokens, id: \.label) { hit in
                    chipButton("\(hit.label) \(hit.token)") {
                        let inserted = insertNotationAtCursor(
                            text: notationText,
                            cursorPosition: notationText.count,
                            token: hit.token
                        )
                        notationText = inserted
                        viewModel.updateNotationText(text: inserted)
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func melodyChordQuickPanel(track: Track) -> some View {
        let chords = chordTemplatesForRoot(root: selectedRoot)
        let dynamicTokens = ["ppp", "pp", "p", "mp", "mf", "f", "ff", "fff", "<<", ">>", "!<", "!>"]

        // Root selector
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                ForEach(1...7, id: \.self) { root in
                    let selected = root == selectedRoot
                    Button {
                        selectedRoot = root
                    } label: {
                        Text("根音 \(root)")
                            .font(.subheadline)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 6)
                            .background(
                                selected ? VibePalette.chipSelected : VibePalette.chip,
                                in: RoundedRectangle(cornerRadius: 8)
                            )
                            .foregroundStyle(VibePalette.textPrimary)
                    }
                    .buttonStyle(.plain)
                }
            }
        }

        // Chord templates
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(chords, id: \.id) { chord in
                    chipButton("\(chord.label) \(chord.token)") {
                        let inserted = insertNotationAtCursor(
                            text: notationText,
                            cursorPosition: notationText.count,
                            token: chord.token
                        )
                        notationText = inserted
                        viewModel.updateNotationText(text: inserted)
                    }
                }
            }
        }

        // Dynamic markings
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(dynamicTokens, id: \.self) { token in
                    chipButton("力度 \(token)") {
                        let inserted = insertNotationAtCursor(
                            text: notationText,
                            cursorPosition: notationText.count,
                            token: token
                        )
                        notationText = inserted
                        viewModel.updateNotationText(text: inserted)
                    }
                }
            }
        }
    }

    // MARK: - Diagnostics

    @ViewBuilder
    private func diagnosticsSection() -> some View {
        let diagnostics = analysis?.diagnostics ?? []

        if diagnostics.isEmpty {
            Text("语法检查通过")
                .font(.subheadline)
                .foregroundStyle(VibePalette.success)
        } else {
            ForEach(Array(diagnostics.prefix(5).enumerated()), id: \.offset) { _, diagnostic in
                let color: Color = diagnostic.severity == .error
                    ? VibePalette.error
                    : VibePalette.warning
                Text("- \(diagnostic.message)")
                    .font(.subheadline)
                    .foregroundStyle(color)
            }
        }
    }

    // MARK: - Sync

    private func syncTextState(track: Track) {
        if notationText != track.notationBlock.rawText {
            notationText = track.notationBlock.rawText
        }
    }

    // MARK: - Chip Button

    @ViewBuilder
    private func chipButton(_ label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label)
                .font(.subheadline)
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(VibePalette.chip, in: RoundedRectangle(cornerRadius: 8))
                .foregroundStyle(VibePalette.textPrimary)
        }
        .buttonStyle(.plain)
    }

    // MARK: - Humming Status Text

    private func hummingStatusText(state: EditorUiState) -> String {
        if state.isHummingRecording {
            return "录音中 \(state.hummingElapsedSec)/\(state.hummingMaxSec) 秒"
        } else if state.isHummingProcessing {
            return "正在识别音高..."
        } else {
            return "最长 \(state.hummingMaxSec) 秒，自动停止并生成简谱"
        }
    }
}

// MARK: - BubbleActionIndex (Identifiable wrapper for sheet binding)

struct BubbleActionIndex: Identifiable {
    let index: Int
    var id: Int { index }
}

// MARK: - JianpuBubbleItem

struct JianpuBubbleItem: Identifiable {
    let eventIndex: Int
    let label: String
    let editable: Bool
    let event: ParsedNoteEvent

    var id: Int { eventIndex }
}

// MARK: - QuickChord

struct QuickChord: Identifiable {
    let label: String
    let token: String

    var id: String { "\(label)-\(token)" }
}

// MARK: - QuickDrumPattern

struct QuickDrumPattern {
    let label: String
    let token: String
}

// MARK: - Bubble Item Builders

private func buildBubbleItems(track: Track?, analysis: TrackAnalysis?) -> [JianpuBubbleItem] {
    guard let track, let events = analysis?.events else { return [] }
    return events.enumerated().map { index, event in
        let label: String
        if track.type == .drum {
            label = drumEventLabel(event: event)
        } else {
            label = event.source.trimmingCharacters(in: .whitespaces).isEmpty
                ? eventToLabel(event: event)
                : event.source
        }
        let editable = track.type != .drum
            && isEditableJianpuAtomicToken(token: event.source)
            && event.degree != nil
        return JianpuBubbleItem(
            eventIndex: index,
            label: label,
            editable: editable,
            event: event
        )
    }
}

private func computeActiveBubbleIndices(
    bubbleItems: [JianpuBubbleItem],
    playbackUnit: Double?
) -> Set<Int> {
    guard let playbackUnit else { return [] }
    return Set(
        bubbleItems
            .filter { item in
                playbackUnit >= item.event.startUnit
                    && playbackUnit < item.event.startUnit + item.event.durationUnit
            }
            .map(\.eventIndex)
    )
}

// MARK: - Helper Functions

/// Convert a ParsedNoteEvent to a human-readable label.
func eventToLabel(event: ParsedNoteEvent) -> String {
    guard let degree = event.degree else { return "0" }
    let accidental: String
    switch event.accidentalSemitone {
    case 1:  accidental = "#"
    case -1: accidental = "b"
    default: accidental = ""
    }
    var octaveMark = ""
    if event.octaveShift > 0 {
        octaveMark = String(repeating: "^", count: event.octaveShift)
    } else if event.octaveShift < 0 {
        octaveMark = String(repeating: "_", count: -event.octaveShift)
    }
    return "\(accidental)\(degree)\(octaveMark)"
}

/// Check whether a token is a simple, editable atomic pitch token.
func isEditableJianpuAtomicToken(token: String) -> Bool {
    let trimmed = token.trimmingCharacters(in: .whitespaces)
    if trimmed.isEmpty { return false }
    if trimmed.contains("[") || trimmed.contains("]") { return false }
    if trimmed.contains("(") || trimmed.contains(")") { return false }
    if trimmed.contains("+") { return false }
    let regex = try? NSRegularExpression(pattern: #"^(-*)([#bn]?)([0-7])([_^]*)(-*)$"#)
    let range = NSRange(trimmed.startIndex..., in: trimmed)
    return regex?.firstMatch(in: trimmed, range: range) != nil
}

/// Build drum event label from a ParsedNoteEvent.
func drumEventLabel(event: ParsedNoteEvent) -> String {
    guard let degree = event.degree else {
        let source = event.source.trimmingCharacters(in: .whitespaces)
        return source.isEmpty ? "休止" : source
    }
    let tone: String
    switch min(max(degree, 1), 7) {
    case 1: tone = "咚"
    case 2: tone = "次"
    case 3: tone = "嚓"
    case 4: tone = "开嚓"
    case 5: tone = "拍手"
    case 6: tone = "通鼓"
    default: tone = "镲片"
    }
    let source = event.source.trimmingCharacters(in: .whitespaces)
    return source.isEmpty ? tone : "\(tone) \(source)"
}

/// Generate chord template quick-insert items for a given root degree (1-7).
func chordTemplatesForRoot(root rootDegree: Int) -> [QuickChord] {
    let formulas: [(label: String, notes: [String])] = [
        ("大三", ["1", "3", "5"]),
        ("小三", ["1", "b3", "5"]),
        ("属七", ["1", "3", "5", "b7"]),
        ("大七", ["1", "3", "5", "7"]),
        ("小七", ["1", "b3", "5", "b7"]),
        ("sus2", ["1", "2", "5"]),
        ("sus4", ["1", "4", "5"]),
        ("dim", ["1", "b3", "b5"]),
        ("aug", ["1", "3", "#5"]),
    ]

    return formulas.flatMap { formula -> [QuickChord] in
        let mapped = formula.notes.map { note in
            mapRelativeChordNote(rootDegree: rootDegree, note: note)
        }.joined(separator: " ")

        return [
            QuickChord(label: formula.label, token: "[\(mapped)]-"),
            QuickChord(label: "\(formula.label)短", token: "-[\(mapped)]"),
        ]
    }
}

/// Map a relative chord note (e.g. "b3") to an absolute degree relative to the root.
private func mapRelativeChordNote(rootDegree: Int, note: String) -> String {
    let accidental = String(note.prefix(while: { $0 == "#" || $0 == "b" || $0 == "n" }))
    let degreeStr = String(note.dropFirst(accidental.count))
    let degree = min(max(Int(degreeStr) ?? 1, 1), 7)
    let mappedDegree = ((rootDegree - 1 + degree - 1) % 7) + 1
    return "\(accidental)\(mappedDegree)"
}

/// Generate standard drum pattern templates.
func drumPatternTemplates() -> [QuickDrumPattern] {
    [
        QuickDrumPattern(label: "动次打次", token: "[1 3] [2 3] [1 3] [2 3] [1 3] [2 3] [1 3] [2 3]"),
        QuickDrumPattern(label: "咚咚咚咚", token: "1- 1- 1- 1-"),
        QuickDrumPattern(label: "次次次次", token: "2- 2- 2- 2-"),
        QuickDrumPattern(label: "8分踩镲", token: "[1 3] 3 [2 3] 3 [1 3] 3 [2 3] 3"),
        QuickDrumPattern(label: "摇滚八拍", token: "[1 3] 3 [2 3] 3 [1 3] [1 3] [2 4] 3"),
        QuickDrumPattern(label: "电子切分", token: "[1 3] 0 [2 3] 3 [1 3] 0 [2 4] 3"),
    ]
}

/// Insert a notation token at the cursor position, adding spaces as needed.
func insertNotationAtCursor(text: String, cursorPosition: Int, token: String) -> String {
    let safeStart = min(max(cursorPosition, 0), text.count)

    let before = String(text.prefix(safeStart))
    let after = String(text.suffix(text.count - safeStart))

    let needsLeadingSpace = !before.isEmpty && !before.last!.isWhitespace
    let needsTrailingSpace = !after.isEmpty && !after.first!.isWhitespace

    var insertion = ""
    if needsLeadingSpace { insertion += " " }
    insertion += token
    if needsTrailingSpace { insertion += " " }

    return before + insertion + after
}
