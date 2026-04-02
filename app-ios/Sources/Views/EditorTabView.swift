import SwiftUI

// MARK: - EditorTabView

/// The main editor views container with track quick-selector and view mode tabs.
/// Mirrors Android EditorScreen.kt EditorViews + TrackQuickSelector (lines 791-914).
struct EditorTabView: View {
    @Bindable var viewModel: EditorViewModel

    var body: some View {
        let state = viewModel.uiState
        let currentTrack = viewModel.currentTrack()
        let currentAnalysis = viewModel.currentAnalysis()
        let playbackInfo = activeSectionPlaybackInfo(state: state)

        VStack(spacing: 0) {
            // Track quick selector
            TrackQuickSelector(
                tracks: state.project.tracks,
                selectedTrackId: state.selectedTrackId,
                onSelectTrack: { viewModel.selectTrack(trackId: $0) }
            )

            // View mode picker (Jianpu / PianoRoll / Staff)
            Picker("View Mode", selection: Binding(
                get: { state.activeView },
                set: { viewModel.setActiveView(mode: $0) }
            )) {
                Text("简谱").tag(EditorViewMode.jianpu)
                Text("卷帘").tag(EditorViewMode.pianoRoll)
                Text("五线谱").tag(EditorViewMode.staff)
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, 10)
            .padding(.vertical, 6)

            // Content area
            switch state.activeView {
            case .jianpu:
                JianpuEditorView(
                    viewModel: viewModel,
                    track: currentTrack,
                    analysis: currentAnalysis,
                    playbackUnit: playbackInfo?.localUnit,
                    resetBubbleToken: state.requestedJianpuPlainModeToken
                )
            case .pianoRoll:
                PianoRollView(
                    tracks: state.project.tracks,
                    analysis: state.trackAnalysis,
                    playheadBeat: playbackInfo?.localBeat
                )
            case .staff:
                StaffView(
                    tracks: state.project.tracks,
                    analysis: state.trackAnalysis,
                    timeSignature: state.project.timeSignature,
                    keySignature: state.project.keySignature,
                    playheadBeat: playbackInfo?.localBeat
                )
            }
        }
        .background(VibePalette.card)
        .clipShape(RoundedRectangle(cornerRadius: 20))
        .shadow(color: .black.opacity(0.08), radius: 8, y: 4)
    }
}

// MARK: - TrackQuickSelector

private struct TrackQuickSelector: View {
    let tracks: [Track]
    let selectedTrackId: String?
    let onSelectTrack: (String) -> Void

    var body: some View {
        if !tracks.isEmpty {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(tracks, id: \.id) { track in
                        let selected = track.id == selectedTrackId
                        Button {
                            onSelectTrack(track.id)
                        } label: {
                            Text("\(track.name) (\(trackTypeShortLabel(track.type)))")
                                .font(.subheadline)
                                .padding(.horizontal, 12)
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
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
            }
        }
    }
}

// MARK: - ActiveSectionPlaybackInfo

struct ActiveSectionPlaybackInfo {
    let localBeat: Float
    let localUnit: Double
}

/// Compute the playback position in local section coordinates.
func activeSectionPlaybackInfo(state: EditorUiState) -> ActiveSectionPlaybackInfo? {
    guard let activeSectionId = state.project.activeSectionId else { return nil }
    guard let sectionTimeline = state.playbackTimeline.first(where: { $0.sectionId == activeSectionId }) else {
        return nil
    }
    let localSec = max(state.playbackCursorSec - sectionTimeline.startSecond, 0.0)
    let bpm = Double(min(max(state.project.bpm, 40), 220))
    let ticksPerSecond = bpm * Double(state.project.ppq) / 60.0
    if ticksPerSecond <= 0.0 { return nil }
    let localTick = localSec * ticksPerSecond
    let localBeat = Float(localTick / Double(state.project.ppq))
    let localUnit = Double(localBeat) / EditorViewModel.BASE_UNIT_BEAT
    return ActiveSectionPlaybackInfo(localBeat: localBeat, localUnit: localUnit)
}
