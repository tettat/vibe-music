import SwiftUI

// MARK: - TopControlPanel

/// The top card containing project controls: title, file menu, playback, BPM, key/time signature,
/// section management, and status info. Mirrors Android's TopControlCard composable.
struct TopControlPanel: View {
    let state: EditorUiState
    let onPlay: () -> Void
    let onPause: () -> Void
    let onStop: () -> Void
    let onBpmChange: (Int) -> Void
    let onChangeTimeSignature: (Int, Int) -> Void
    let onChangeKey: (KeySignature) -> Void
    let onNewDraft: () -> Void
    let onSaveProject: () -> Void
    let onSaveAsProject: (String) -> Void
    let onRenameProject: (String) -> Void
    let onLoadProject: (String) -> Void
    let onDeleteSavedProject: (String) -> Void
    let onExportWav: () -> Void
    let onShareWav: () -> Void
    let onSelectSection: (String) -> Void
    let onAddSection: () -> Void
    let onDeleteSection: () -> Void

    // MARK: - Local State

    @State private var showSaveAsSheet = false
    @State private var showRenameSheet = false
    @State private var showProjectFiles = false
    @State private var showNewDraftConfirmation = false
    @State private var saveAsText = ""
    @State private var renameText = ""

    // MARK: - Body

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            titleRow
            fileAndNameRow
            versionLabel
            playbackProgressSection
            sectionChipsRow
            bpmSliderRow
            signatureRow
            statusInfoRow
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 8)
        .background(VibePalette.card)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .shadow(color: .black.opacity(0.08), radius: 10, y: 4)

        // Save As alert
        .alert("另存为", isPresented: $showSaveAsSheet) {
            TextField("工程名称", text: $saveAsText)
            Button("保存") {
                onSaveAsProject(saveAsText)
            }
            Button("取消", role: .cancel) {}
        }

        // Rename alert
        .alert("重命名当前工程", isPresented: $showRenameSheet) {
            TextField("工程名称", text: $renameText)
            Button("确定") {
                onRenameProject(renameText)
            }
            Button("取消", role: .cancel) {}
        }

        // Project files sheet
        .sheet(isPresented: $showProjectFiles) {
            ProjectFilesSheet(
                savedProjects: state.savedProjects,
                onLoadProject: { projectId in
                    onLoadProject(projectId)
                    showProjectFiles = false
                },
                onDeleteProject: onDeleteSavedProject,
                onDismiss: { showProjectFiles = false }
            )
        }

        // New draft confirmation
        .confirmationDialog("新建工程", isPresented: $showNewDraftConfirmation, titleVisibility: .visible) {
            Button("新建", role: .destructive) {
                onNewDraft()
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text("当前未保存的更改将会丢失，确定要新建工程吗？")
        }
    }

    // MARK: - Title

    private var titleRow: some View {
        Text("VibeMusic")
            .font(.title2.weight(.heavy).italic())
            .tracking(1.2)
            .foregroundStyle(VibePalette.accentStrong)
            .shadow(color: .white.opacity(0.27), radius: 4, y: 2)
    }

    // MARK: - File Menu + Project Name + Playback Buttons

    private var fileAndNameRow: some View {
        HStack(spacing: 8) {
            fileMenuButton
            projectNameColumn
            Spacer(minLength: 0)
            playbackButtons
        }
    }

    private var fileMenuButton: some View {
        Menu {
            Button("新建") { showNewDraftConfirmation = true }
            Button("保存") {
                UINotificationFeedbackGenerator().notificationOccurred(.success)
                onSaveProject()
            }
            Button("另存为") {
                saveAsText = state.project.name
                showSaveAsSheet = true
            }
            Button("打开") { showProjectFiles = true }
            Divider()
            Button("导出 WAV") { onExportWav() }
            Button("分享 WAV") { onShareWav() }
        } label: {
            Text("文件")
                .font(.subheadline.weight(.medium))
                .padding(.horizontal, 12)
                .padding(.vertical, 7)
                .background(VibePalette.chipSelected, in: RoundedRectangle(cornerRadius: 8))
                .foregroundStyle(VibePalette.textPrimary)
        }
    }

    private var projectNameColumn: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(state.project.name)
                .font(.headline)
                .foregroundStyle(VibePalette.textPrimary)
                .lineLimit(1)

            Text("v\(state.project.saveVersion) · \(state.isCurrentProjectSaved ? "已保存" : "草稿中")")
                .font(.caption)
                .foregroundStyle(VibePalette.textSecondary)
                .lineLimit(1)
        }
        .contentShape(Rectangle())
        .onTapGesture {
            renameText = state.project.name
            showRenameSheet = true
        }
    }

    private var playbackButtons: some View {
        HStack(spacing: 6) {
            Button {
                UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                if state.isPlaying { onPause() } else { onPlay() }
            } label: {
                Text(state.isPlaying ? "暂停" : "播放")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(
                        state.isPlaying ? VibePalette.warning : VibePalette.accent,
                        in: RoundedRectangle(cornerRadius: 8)
                    )
            }
            .buttonStyle(.plain)

            Button {
                UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                onStop()
            } label: {
                Text("停止")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(
                        stopEnabled ? VibePalette.error : VibePalette.chipDanger,
                        in: RoundedRectangle(cornerRadius: 8)
                    )
            }
            .buttonStyle(.plain)
            .disabled(!stopEnabled)
            .opacity(stopEnabled ? 1.0 : 0.6)
        }
    }

    private var stopEnabled: Bool {
        state.isPlaying || state.isPaused || state.playbackCursorSec > 0.01
    }

    // MARK: - Version Label

    private var versionLabel: some View {
        Text("VibeMusic \(appVersionString)")
            .font(.caption)
            .foregroundStyle(VibePalette.textSecondary)
    }

    private var appVersionString: String {
        Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0"
    }

    // MARK: - Playback Progress

    private var playbackProgressSection: some View {
        VStack(alignment: .leading, spacing: 4) {
            ProgressView(value: playbackProgress)
                .tint(VibePalette.accent)
                .background(VibePalette.cardAlt)
                .clipShape(RoundedRectangle(cornerRadius: 2))

            Text("播放进度 \(Int(playbackProgress * 100))% · \(playbackStatusText)")
                .font(.caption)
                .foregroundStyle(VibePalette.textSecondary)
        }
    }

    private var playbackProgress: Double {
        guard state.playbackTotalSec > 0 else { return 0 }
        return min(max(state.playbackCursorSec / state.playbackTotalSec, 0), 1)
    }

    private var playbackStatusText: String {
        if state.isPlaying { return "播放中" }
        if state.isPaused { return "已暂停" }
        return "已停止"
    }

    // MARK: - Section Chips

    private var sectionChipsRow: some View {
        HStack(spacing: 8) {
            Text("片段")
                .font(.subheadline)
                .foregroundStyle(VibePalette.textPrimary)

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(state.project.sections, id: \.id) { section in
                        let selected = section.id == state.project.activeSectionId
                        Button {
                            onSelectSection(section.id)
                        } label: {
                            Text(section.name)
                                .font(.subheadline)
                                .padding(.horizontal, 10)
                                .padding(.vertical, 5)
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

            Button {
                onDeleteSection()
            } label: {
                Text("-片段")
                    .font(.subheadline)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 5)
                    .background(VibePalette.chipDanger, in: RoundedRectangle(cornerRadius: 8))
                    .foregroundStyle(VibePalette.textPrimary)
            }
            .buttonStyle(.plain)
            .disabled(state.project.sections.count <= 1)
            .opacity(state.project.sections.count <= 1 ? 0.5 : 1.0)

            Button {
                onAddSection()
            } label: {
                Text("+片段")
                    .font(.subheadline)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 5)
                    .background(VibePalette.chip, in: RoundedRectangle(cornerRadius: 8))
                    .foregroundStyle(VibePalette.textPrimary)
            }
            .buttonStyle(.plain)
        }
    }

    // MARK: - BPM Slider

    private var bpmSliderRow: some View {
        HStack(spacing: 8) {
            Text("BPM \(state.project.bpm)")
                .font(.subheadline)
                .foregroundStyle(VibePalette.textPrimary)
                .frame(width: 76, alignment: .leading)

            Slider(
                value: Binding<Double>(
                    get: { Double(state.project.bpm) },
                    set: { onBpmChange(Int($0)) }
                ),
                in: 40...220,
                step: 1
            )
            .tint(VibePalette.accent)
        }
    }

    // MARK: - Key / Time Signature

    private var signatureRow: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
                KeySignaturePicker(
                    selected: state.project.keySignature,
                    onSelect: onChangeKey
                )
                TimeSignaturePicker(
                    numerator: state.project.timeSignature.numerator,
                    denominator: state.project.timeSignature.denominator,
                    onSelect: onChangeTimeSignature
                )
            }

            Text("音高映射：\(state.project.keySignature.displayName) 调")
                .font(.caption)
                .foregroundStyle(VibePalette.textPrimary)

            Text("拍号设置：\(state.project.timeSignature.numerator)/\(state.project.timeSignature.denominator)")
                .font(.caption)
                .foregroundStyle(VibePalette.textSecondary)
        }
    }

    // MARK: - Status Info

    private var statusInfoRow: some View {
        Text("片段 \(state.project.sections.count) · 音轨 \(state.project.tracks.count) · 拍号 \(state.project.timeSignature.numerator)/\(state.project.timeSignature.denominator)")
            .font(.caption)
            .foregroundStyle(VibePalette.textSecondary)
            .lineLimit(1)
            .truncationMode(.tail)
    }
}
