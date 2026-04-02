import SwiftUI

// MARK: - EditorView

/// The main editor screen skeleton. Contains a vertical ScrollView with three major sections:
/// TopControlPanel, EditorTabView (Phase 11), and TrackDock (Phase 13).
/// A snackbar-style toast is overlaid at the bottom for status messages.
struct EditorView: View {
    @Bindable var viewModel: EditorViewModel

    // MARK: - Toast State

    @State private var toastMessage: String?
    @State private var toastVisible = false

    // MARK: - Body

    var body: some View {
        ZStack(alignment: .bottom) {
            VibePalette.backgroundGradient
                .ignoresSafeArea()

            if viewModel.uiState.isLoading {
                ProgressView()
                    .progressViewStyle(.circular)
                    .tint(VibePalette.accent)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                mainContent
            }

            // Snackbar toast overlay
            if toastVisible, let message = toastMessage {
                toastView(message: message)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .padding(.horizontal, 16)
                    .padding(.bottom, 8)
            }
        }
        .onChange(of: viewModel.uiState.statusMessage) { _, newValue in
            guard let message = newValue else { return }
            showToast(message)
            viewModel.consumeStatus()
        }
        .sheet(item: shareWavBinding) { item in
            ShareSheet(activityItems: [item.url])
        }
    }

    /// Converts the optional shareWavURL into a Binding<IdentifiableURL?> for sheet presentation.
    private var shareWavBinding: Binding<IdentifiableURL?> {
        Binding<IdentifiableURL?>(
            get: {
                viewModel.uiState.shareWavURL.map { IdentifiableURL(url: $0) }
            },
            set: { newValue in
                if newValue == nil {
                    viewModel.consumeShareWavURL()
                }
            }
        )
    }

    // MARK: - Main Content

    private var mainContent: some View {
        ScrollView(.vertical, showsIndicators: true) {
            VStack(spacing: 12) {
                TopControlPanel(
                    state: viewModel.uiState,
                    onPlay: viewModel.playPlayback,
                    onPause: viewModel.pausePlayback,
                    onStop: viewModel.stopPlayback,
                    onBpmChange: viewModel.updateBpm,
                    onChangeTimeSignature: viewModel.updateTimeSignature,
                    onChangeKey: viewModel.updateKeySignature,
                    onNewDraft: viewModel.createNewDraft,
                    onSaveProject: viewModel.saveProject,
                    onSaveAsProject: viewModel.saveProjectAs,
                    onRenameProject: viewModel.renameProject,
                    onLoadProject: viewModel.loadSavedProject,
                    onDeleteSavedProject: viewModel.deleteSavedProject,
                    onExportWav: viewModel.exportWav,
                    onShareWav: viewModel.shareWav,
                    onSelectSection: viewModel.selectSection,
                    onAddSection: viewModel.addSectionAfterCurrent,
                    onDeleteSection: viewModel.deleteCurrentSection
                )

                // Phase 11 — Editor Tab View (jianpu / pianoRoll / staff)
                EditorTabView(viewModel: viewModel)

                // Phase 13 — Track Dock
                TrackDock(viewModel: viewModel)
            }
            .padding(.horizontal, 12)
            .padding(.top, 14)
            .padding(.bottom, 8)
        }
        .scrollDismissesKeyboard(.interactively)
        .simultaneousGesture(
            TapGesture().onEnded {
                UIApplication.shared.sendAction(
                    #selector(UIResponder.resignFirstResponder),
                    to: nil, from: nil, for: nil
                )
            }
        )
    }

    // MARK: - Toast

    private func toastView(message: String) -> some View {
        Text(message)
            .font(.subheadline.weight(.medium))
            .foregroundStyle(.white)
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .background(.black.opacity(0.78), in: RoundedRectangle(cornerRadius: 10))
    }

    private func showToast(_ message: String) {
        toastMessage = message
        withAnimation(.easeInOut(duration: 0.25)) {
            toastVisible = true
        }
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(2.5))
            withAnimation(.easeInOut(duration: 0.3)) {
                toastVisible = false
            }
            try? await Task.sleep(for: .seconds(0.3))
            toastMessage = nil
        }
    }
}

// MARK: - IdentifiableURL

/// Wraps a URL to conform to Identifiable, enabling `.sheet(item:)` usage.
struct IdentifiableURL: Identifiable {
    let id = UUID()
    let url: URL
}

// MARK: - ShareSheet (UIActivityViewController wrapper)

/// Wraps UIActivityViewController for use in SwiftUI share sheets.
struct ShareSheet: UIViewControllerRepresentable {
    let activityItems: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: activityItems, applicationActivities: nil)
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}
