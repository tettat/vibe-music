import SwiftUI

// MARK: - ProjectFilesSheet

/// A sheet that displays the list of saved projects, allowing the user to open or delete them.
struct ProjectFilesSheet: View {
    let savedProjects: [SavedProjectSummary]
    let onLoadProject: (String) -> Void
    let onDeleteProject: (String) -> Void
    let onDismiss: () -> Void

    @State private var showDeleteConfirmation = false
    @State private var pendingDeleteProjectId: String?

    var body: some View {
        NavigationStack {
            Group {
                if savedProjects.isEmpty {
                    emptyState
                } else {
                    projectList
                }
            }
            .navigationTitle("已保存工程")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("关闭") {
                        onDismiss()
                    }
                }
            }
        }
        .presentationDetents([.medium, .large])
        .confirmationDialog("删除工程", isPresented: $showDeleteConfirmation, titleVisibility: .visible) {
            Button("删除", role: .destructive) {
                if let projectId = pendingDeleteProjectId {
                    onDeleteProject(projectId)
                    pendingDeleteProjectId = nil
                }
            }
            Button("取消", role: .cancel) {
                pendingDeleteProjectId = nil
            }
        } message: {
            Text("删除后无法恢复，确定要删除该工程吗？")
        }
    }

    // MARK: - Empty State

    private var emptyState: some View {
        VStack(spacing: 12) {
            Image(systemName: "doc.text.magnifyingglass")
                .font(.system(size: 40))
                .foregroundStyle(VibePalette.textSecondary)
            Text("还没有保存过工程。")
                .font(.body)
                .foregroundStyle(VibePalette.textSecondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(VibePalette.backgroundTop)
    }

    // MARK: - Project List

    private var projectList: some View {
        List {
            ForEach(savedProjects, id: \.id) { item in
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(item.name)
                            .font(.body.weight(.medium))
                            .foregroundStyle(VibePalette.textPrimary)
                            .lineLimit(1)
                        Text("v\(item.saveVersion)")
                            .font(.caption)
                            .foregroundStyle(VibePalette.textSecondary)
                    }

                    Spacer()

                    HStack(spacing: 8) {
                        Button {
                            onLoadProject(item.id)
                        } label: {
                            Text("打开")
                                .font(.subheadline.weight(.medium))
                                .padding(.horizontal, 10)
                                .padding(.vertical, 5)
                                .background(VibePalette.chip, in: RoundedRectangle(cornerRadius: 8))
                                .foregroundStyle(VibePalette.textPrimary)
                        }
                        .buttonStyle(.plain)

                        Button {
                            UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
                            pendingDeleteProjectId = item.id
                            showDeleteConfirmation = true
                        } label: {
                            Text("删除")
                                .font(.subheadline.weight(.medium))
                                .padding(.horizontal, 10)
                                .padding(.vertical, 5)
                                .background(VibePalette.chipDanger, in: RoundedRectangle(cornerRadius: 8))
                                .foregroundStyle(VibePalette.textPrimary)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .listRowBackground(VibePalette.card)
            }
        }
        .scrollContentBackground(.hidden)
        .background(VibePalette.backgroundTop)
    }
}
