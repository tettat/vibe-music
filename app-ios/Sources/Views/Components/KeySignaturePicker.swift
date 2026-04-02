import SwiftUI

// MARK: - KeySignaturePicker

/// A picker for selecting a musical key signature, using a Menu dropdown.
struct KeySignaturePicker: View {
    let selected: KeySignature
    let onSelect: (KeySignature) -> Void

    var body: some View {
        Menu {
            ForEach(KeySignature.allCases, id: \.self) { key in
                Button {
                    onSelect(key)
                } label: {
                    if key == selected {
                        Label(key.displayName, systemImage: "checkmark")
                    } else {
                        Text(key.displayName)
                    }
                }
            }
        } label: {
            HStack(spacing: 4) {
                Text("调号 \(selected.displayName)")
                    .font(.subheadline.weight(.medium))
                Image(systemName: "chevron.up.chevron.down")
                    .font(.caption2)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 7)
            .background(VibePalette.chipSelected, in: RoundedRectangle(cornerRadius: 8))
            .foregroundStyle(VibePalette.textPrimary)
        }
    }
}
