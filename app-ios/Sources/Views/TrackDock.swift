import SwiftUI

// MARK: - TrackDock

/// The track management panel, faithfully replicating the Android TrackDock composable.
/// Displays a horizontally scrollable list of track cards with full editing controls,
/// plus buttons to add new tracks.
struct TrackDock: View {
    @Bindable var viewModel: EditorViewModel

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            // Header: title + add-track chips
            HStack {
                Text("音轨")
                    .font(.headline)
                    .foregroundStyle(VibePalette.textPrimary)

                Spacer()

                HStack(spacing: 6) {
                    addTrackChip(label: "+旋律", type: .melody)
                    addTrackChip(label: "+和弦", type: .chord)
                    addTrackChip(label: "+鼓组", type: .drum)
                }
            }

            // Horizontally scrollable track cards
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(viewModel.uiState.project.tracks, id: \.id) { track in
                        TrackCard(
                            track: track,
                            isSelected: track.id == viewModel.uiState.selectedTrackId,
                            canDelete: viewModel.uiState.project.tracks.count > 1,
                            viewModel: viewModel
                        )
                    }
                }
                .padding(.vertical, 2)
            }
        }
        .padding(12)
        .background(VibePalette.card)
        .clipShape(RoundedRectangle(cornerRadius: 20))
        .shadow(color: .black.opacity(0.08), radius: 10, x: 0, y: 4)
    }

    // MARK: - Add Track Chip

    private func addTrackChip(label: String, type: TrackType) -> some View {
        Button {
            viewModel.addTrack(type: type)
        } label: {
            Text(label)
                .font(.subheadline)
                .foregroundStyle(VibePalette.textPrimary)
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(VibePalette.chip)
                .clipShape(Capsule())
        }
        .buttonStyle(.plain)
    }
}

// MARK: - TrackCard

/// A single track card with full editing controls: mute/solo, delete,
/// instrument engine/preset selection, volume, transpose, and humanize.
private struct TrackCard: View {
    let track: Track
    let isSelected: Bool
    let canDelete: Bool
    @Bindable var viewModel: EditorViewModel

    @State private var showDeleteConfirmation = false

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            // Track name + channel
            Text("\(track.name) · 通道\(track.channel + 1)")
                .font(.subheadline.weight(.medium))
                .foregroundStyle(VibePalette.textPrimary)
                .lineLimit(1)
                .truncationMode(.tail)

            // Mute / Solo / Delete row
            HStack(spacing: 6) {
                trackChip(
                    label: track.mute ? "已静音" : "静音",
                    color: VibePalette.chip
                ) {
                    UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                    viewModel.toggleMute(trackId: track.id)
                }
                trackChip(
                    label: track.solo ? "独奏中" : "独奏",
                    color: VibePalette.chip
                ) {
                    UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                    viewModel.toggleSolo(trackId: track.id)
                }
                if canDelete {
                    trackChip(
                        label: "删除",
                        color: VibePalette.chipDanger
                    ) {
                        UINotificationFeedbackGenerator().notificationOccurred(.warning)
                        showDeleteConfirmation = true
                    }
                }
            }

            // Instrument engine + preset selection
            InstrumentSelector(track: track, viewModel: viewModel)

            // Volume slider
            HStack {
                Text("音量 \(Int(track.volume * 100))%")
                    .font(.subheadline)
                    .foregroundStyle(VibePalette.textPrimary)
                    .frame(width: 86, alignment: .leading)
                Slider(
                    value: Binding(
                        get: { track.volume },
                        set: { viewModel.setTrackVolume(trackId: track.id, value: $0) }
                    ),
                    in: 0...1
                )
                .frame(width: 126)
                .tint(VibePalette.accent)
            }

            // Transpose section
            Text("相对升降调 \(semitoneLabel(track.relativeTransposeSemitone))（相对片段调号）")
                .font(.caption)
                .foregroundStyle(VibePalette.textPrimary)

            HStack {
                trackChip(label: "-12", color: VibePalette.chip) {
                    viewModel.setTrackRelativeTranspose(
                        trackId: track.id,
                        semitone: track.relativeTransposeSemitone - 12
                    )
                }
                Spacer()
                trackChip(label: "\u{21BA}", color: VibePalette.chip) {
                    viewModel.setTrackRelativeTranspose(trackId: track.id, semitone: 0)
                }
                Spacer()
                trackChip(label: "+12", color: VibePalette.chip) {
                    viewModel.setTrackRelativeTranspose(
                        trackId: track.id,
                        semitone: track.relativeTransposeSemitone + 12
                    )
                }
            }

            Slider(
                value: Binding(
                    get: { Float(track.relativeTransposeSemitone) },
                    set: { viewModel.setTrackRelativeTranspose(trackId: track.id, semitone: Int($0)) }
                ),
                in: Float(EditorViewModel.TRACK_TRANSPOSE_MIN)...Float(EditorViewModel.TRACK_TRANSPOSE_MAX),
                step: 1
            )
            .tint(VibePalette.accent)

            // Humanize toggle
            HStack {
                Text("随机扰动")
                    .font(.caption)
                    .foregroundStyle(VibePalette.textPrimary)
                Spacer()
                Toggle("", isOn: Binding(
                    get: { track.humanizeEnabled },
                    set: { viewModel.setTrackHumanizeEnabled(trackId: track.id, enabled: $0) }
                ))
                .labelsHidden()
                .tint(VibePalette.accent)
            }

            // Humanize amount (shown only when enabled)
            if track.humanizeEnabled {
                HStack {
                    Text("强度 \(Int(track.humanizeAmount * 100))%")
                        .font(.subheadline)
                        .foregroundStyle(VibePalette.textPrimary)
                        .frame(width: 86, alignment: .leading)
                    Slider(
                        value: Binding(
                            get: { track.humanizeAmount },
                            set: { viewModel.setTrackHumanizeAmount(trackId: track.id, amount: $0) }
                        ),
                        in: 0...1
                    )
                    .frame(width: 126)
                    .tint(VibePalette.accent)
                }
            }
        }
        .padding(10)
        .frame(width: 274)
        .background(isSelected ? VibePalette.cardSelected : VibePalette.cardAlt)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .shadow(color: .black.opacity(0.06), radius: 8, x: 0, y: 3)
        .onTapGesture {
            viewModel.selectTrack(trackId: track.id)
        }
        .confirmationDialog(
            "确认删除音轨「\(track.name)」？",
            isPresented: $showDeleteConfirmation,
            titleVisibility: .visible
        ) {
            Button("删除", role: .destructive) {
                viewModel.removeTrack(trackId: track.id)
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text("此操作不可撤销")
        }
    }

    // MARK: - Helpers

    private func semitoneLabel(_ value: Int) -> String {
        if value == 0 { return "0" }
        let sign = value > 0 ? "+" : ""
        return "\(sign)\(value)"
    }

    private func trackChip(label: String, color: Color, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label)
                .font(.subheadline)
                .foregroundStyle(VibePalette.textPrimary)
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(color)
                .clipShape(Capsule())
        }
        .buttonStyle(.plain)
    }
}

// MARK: - InstrumentSelector

/// Synth/Sampled engine toggle + instrument preset picker, matching the Android InstrumentSelector.
private struct InstrumentSelector: View {
    let track: Track
    @Bindable var viewModel: EditorViewModel

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            // Engine toggle chips
            HStack(spacing: 6) {
                engineChip(label: "合成", engine: .synth)
                engineChip(label: "采样", engine: .sampled)
            }

            // Instrument preset picker
            Menu {
                let options = InstrumentCatalog.selectableForType(type: track.type, engine: track.instrumentEngine)
                ForEach(options, id: \.id) { preset in
                    Button(preset.label) {
                        viewModel.setTrackInstrument(trackId: track.id, instrumentId: preset.id)
                    }
                }
            } label: {
                HStack(spacing: 4) {
                    Text("乐器：\(InstrumentCatalog.labelFor(id: track.instrument))")
                        .font(.subheadline)
                        .foregroundStyle(VibePalette.textPrimary)
                        .lineLimit(1)
                    Image(systemName: "chevron.down")
                        .font(.caption2)
                        .foregroundStyle(VibePalette.textSecondary)
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(VibePalette.chip)
                .clipShape(Capsule())
            }
            .buttonStyle(.plain)
        }
    }

    private func engineChip(label: String, engine: InstrumentEngine) -> some View {
        let isActive = track.instrumentEngine == engine
        return Button {
            viewModel.setTrackInstrumentEngine(trackId: track.id, engine: engine)
        } label: {
            Text(label)
                .font(.subheadline)
                .foregroundStyle(VibePalette.textPrimary)
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(isActive ? VibePalette.chipSelected : VibePalette.chip)
                .clipShape(Capsule())
        }
        .buttonStyle(.plain)
    }
}
