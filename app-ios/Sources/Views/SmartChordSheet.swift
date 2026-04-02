import SwiftUI

// MARK: - SmartChordSheet

/// Sheet for smart chord generation with template-based and style-based modes.
/// Mirrors Android EditorScreen.kt SmartChordGenerateDialog (lines 1371-1466).
struct SmartChordSheet: View {
    let onGenerate: (SmartChordMode, String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var selectedMode: SmartChordMode = .template
    @State private var selectedTemplateId: String = smartChordTemplates.first?.id ?? "1564"
    @State private var selectedStyleId: String = SmartChordStyle.balanced.id

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 16) {
                // Description
                Text("将覆盖当前伴奏轨全部内容，长度会按第一个主旋律轨的小节数生成。")
                    .font(.caption)
                    .foregroundStyle(VibePalette.textSecondary)

                // Mode selector
                HStack(spacing: 8) {
                    modeChip(label: "模板进行", mode: .template)
                    modeChip(label: "风格智能", mode: .style)
                }

                // Options for selected mode
                if selectedMode == .template {
                    templateOptions
                } else {
                    styleOptions
                }

                Spacer()

                // Confirm button
                Button {
                    let optionId = selectedMode == .template
                        ? selectedTemplateId
                        : selectedStyleId
                    onGenerate(selectedMode, optionId)
                } label: {
                    Text("覆盖生成")
                        .font(.headline)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                        .background(VibePalette.chipSelected, in: RoundedRectangle(cornerRadius: 12))
                        .foregroundStyle(VibePalette.textPrimary)
                }
                .buttonStyle(.plain)
            }
            .padding(20)
            .navigationTitle("智能和弦生成")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium])
    }

    // MARK: - Mode Chip

    @ViewBuilder
    private func modeChip(label: String, mode: SmartChordMode) -> some View {
        let selected = selectedMode == mode
        Button {
            selectedMode = mode
        } label: {
            Text(label)
                .font(.subheadline)
                .padding(.horizontal, 14)
                .padding(.vertical, 7)
                .background(
                    selected ? VibePalette.chipSelected : VibePalette.chip,
                    in: RoundedRectangle(cornerRadius: 8)
                )
                .foregroundStyle(VibePalette.textPrimary)
        }
        .buttonStyle(.plain)
    }

    // MARK: - Template Options

    private var templateOptions: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(smartChordTemplates, id: \.id) { template in
                    let selected = selectedTemplateId == template.id
                    Button {
                        selectedTemplateId = template.id
                    } label: {
                        Text(template.label)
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
        }
    }

    // MARK: - Style Options

    private var styleOptions: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(SmartChordStyle.allCases, id: \.id) { style in
                    let selected = selectedStyleId == style.id
                    Button {
                        selectedStyleId = style.id
                    } label: {
                        Text(style.label)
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
        }
    }
}
