import SwiftUI

// MARK: - TimeSignaturePicker

/// A combined picker for time signature numerator (1-12) and denominator (2, 4, 8, 16).
struct TimeSignaturePicker: View {
    let numerator: Int
    let denominator: Int
    let onSelect: (Int, Int) -> Void

    private static let denominatorOptions = [2, 4, 8, 16]

    var body: some View {
        HStack(spacing: 6) {
            Text("拍号")
                .font(.subheadline)
                .foregroundStyle(VibePalette.textPrimary)

            // Numerator picker
            Menu {
                ForEach(1...12, id: \.self) { value in
                    Button {
                        onSelect(value, denominator)
                    } label: {
                        if value == numerator {
                            Label("\(value)", systemImage: "checkmark")
                        } else {
                            Text("\(value)")
                        }
                    }
                }
            } label: {
                chipLabel("\(numerator)")
            }

            Text("/")
                .foregroundStyle(VibePalette.textPrimary)

            // Denominator picker
            Menu {
                ForEach(Self.denominatorOptions, id: \.self) { value in
                    Button {
                        onSelect(numerator, value)
                    } label: {
                        if value == denominator {
                            Label("\(value)", systemImage: "checkmark")
                        } else {
                            Text("\(value)")
                        }
                    }
                }
            } label: {
                chipLabel("\(denominator)")
            }
        }
    }

    @ViewBuilder
    private func chipLabel(_ text: String) -> some View {
        Text(text)
            .font(.subheadline.weight(.medium))
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(VibePalette.chip, in: RoundedRectangle(cornerRadius: 8))
            .foregroundStyle(VibePalette.textPrimary)
    }
}
