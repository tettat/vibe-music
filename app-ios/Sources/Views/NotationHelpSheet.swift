import SwiftUI

// MARK: - NotationHelpSheet

/// Sheet displaying Jianpu notation editing rules as categorized cards.
/// Mirrors Android EditorScreen.kt JianpuNotationHelpDialog + NotationRuleCard (lines 1468-1599).
struct NotationHelpSheet: View {
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 12) {
                    NotationRuleCard(
                        title: "基础音符",
                        lines: [
                            "1..7：音级；0：休止符",
                            "默认基础时值是 1/2 拍（八分音符）",
                        ]
                    )

                    NotationRuleCard(
                        title: "升降还原",
                        lines: [
                            "#：升半音，如 #1",
                            "b：降半音，如 b3",
                            "n：还原，如 n4",
                            "仅作用于当前 token，不会自动继承到后续音符",
                        ]
                    )

                    NotationRuleCard(
                        title: "八度",
                        lines: [
                            "_：降八度，可重复，如 1__",
                            "^：升八度，可重复，如 5^^",
                        ]
                    )

                    NotationRuleCard(
                        title: "时值（左右减号）",
                        lines: [
                            "右侧 -：延长时值；左侧 -：缩短时值",
                            "公式：duration = base * 2^(右减号数 - 左减号数)",
                            "示例：1 = 1/2拍，1- = 1拍，-1 = 1/4拍，1-- = 1.5拍",
                            "减号必须紧贴 token，例如 -1 合法，- 1 不合法",
                        ]
                    )

                    NotationRuleCard(
                        title: "连接、分组、和弦",
                        lines: [
                            "+：同音连接（tie），两侧最终音高必须一致",
                            "(...)：分组，便于结构化输入",
                            "[...]：和弦，同起点多音；支持时值前后缀，如 [1 3 5]-、-[1 b3 5]",
                        ]
                    )

                    NotationRuleCard(
                        title: "力度记号（可选）",
                        lines: [
                            "固定力度：ppp pp p mp mf f ff fff（从当前位置开始生效）",
                            "渐强/渐弱：<< 与 >>，结束记号：!< 与 !>",
                            "力度会影响播放、导出 MIDI 与离线渲染音频响度",
                        ]
                    )

                    NotationRuleCard(
                        title: "输入建议",
                        lines: [
                            "事件之间用空格分隔（括号/和弦内部除外）",
                            "先保证语法正确，再使用和弦快捷按钮提高效率",
                            "出现红色语法错误时，优先检查括号、+ 两侧音高和减号位置",
                        ]
                    )
                }
                .padding(16)
            }
            .background(VibePalette.backgroundTop)
            .navigationTitle("简谱编辑规则")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("知道了") { dismiss() }
                }
            }
        }
        .presentationDetents([.large])
    }
}

// MARK: - NotationRuleCard

private struct NotationRuleCard: View {
    let title: String
    let lines: [String]

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(VibePalette.textPrimary)

            ForEach(Array(lines.enumerated()), id: \.offset) { _, line in
                Text("\u{2022} \(line)")
                    .font(.caption)
                    .foregroundStyle(VibePalette.textSecondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 10)
        .padding(.vertical, 8)
        .background(VibePalette.cardAlt, in: RoundedRectangle(cornerRadius: 12))
        .shadow(color: .black.opacity(0.04), radius: 1, y: 1)
    }
}
