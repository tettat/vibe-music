import SwiftUI

// MARK: - PianoRollView

struct PianoRollView: View {
    let tracks: [Track]
    let analysis: [String: TrackAnalysis]
    let playheadBeat: Float?

    // Layout constants
    private static let ppq: CGFloat = 480
    private static let beatWidth: CGFloat = 80
    private static let rowHeight: CGFloat = 16
    private static let keyboardWidth: CGFloat = 52
    private static let headerHeight: CGFloat = 28
    private static let totalMidiPitches = 128 // 0-127

    var body: some View {
        let allNotes = gatherVisualNotes()

        if allNotes.isEmpty {
            emptyState
        } else {
            pianoRollContent(notes: allNotes)
        }
    }

    // MARK: - Gather Notes

    private func gatherVisualNotes() -> [PianoRollNote] {
        tracks.enumerated().flatMap { (index, track) -> [PianoRollNote] in
            guard let trackAnalysis = analysis[track.id] else { return [] }
            return trackAnalysis.notes.map { PianoRollNote(trackIndex: index, note: $0) }
        }
    }

    // MARK: - Empty State

    private var emptyState: some View {
        ZStack {
            VibePalette.card
            VStack(spacing: 8) {
                Image(systemName: "pianokeys")
                    .font(.system(size: 32))
                    .foregroundStyle(VibePalette.borderSoft)
                Text("暂无音符")
                    .foregroundStyle(VibePalette.textSecondary)
                    .font(.subheadline)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 260)
    }

    // MARK: - Content

    private func pianoRollContent(notes: [PianoRollNote]) -> some View {
        let pitchRange = computePitchRange(notes: notes)
        let maxTick = notes.map { $0.note.startTick + $0.note.durationTick }.max() ?? 1
        let totalBeats = max(Float(maxTick) / Float(Self.ppq), 4)
        let beatsPerBar = 4 // assume 4/4 for grid
        let totalBars = Int(ceil(totalBeats / Float(beatsPerBar))) + 1
        let contentWidth = Self.keyboardWidth + CGFloat(totalBars * beatsPerBar) * Self.beatWidth + 40
        let contentHeight = Self.headerHeight + CGFloat(pitchRange.count) * Self.rowHeight

        // Compute initial scroll position to center on notes
        let midPitchRow = CGFloat(pitchRange.upperBound - ((pitchRange.lowerBound + pitchRange.upperBound) / 2)) * Self.rowHeight
        let midBeat = CGFloat((notes.map { Float($0.note.startTick) / Float(Self.ppq) }.min() ?? 0))
        let initialXOffset = max(Self.keyboardWidth + midBeat * Self.beatWidth - 100, 0)
        let _ = midPitchRow // stored for reference

        let maxVisibleHeight: CGFloat = 360

        return ScrollView([.horizontal, .vertical], showsIndicators: true) {
            Canvas { context, size in
                drawPianoRoll(
                    context: &context,
                    size: size,
                    notes: notes,
                    pitchRange: pitchRange,
                    totalBeats: totalBeats,
                    beatsPerBar: beatsPerBar
                )
            }
            .frame(width: contentWidth, height: contentHeight)
        }
        .frame(maxHeight: min(contentHeight + 4, maxVisibleHeight))
        .defaultScrollAnchor(.center)
        .background(VibePalette.card)
        .clipShape(RoundedRectangle(cornerRadius: 8))
        .padding(8)
    }

    // MARK: - Pitch Range

    private func computePitchRange(notes: [PianoRollNote]) -> Range<Int> {
        let minPitch = max((notes.map(\.note.pitch).min() ?? 60) - 4, 0)
        let maxPitch = min((notes.map(\.note.pitch).max() ?? 72) + 4, 127)
        // Ensure at least 1 octave visible
        let range = maxPitch - minPitch + 1
        if range < 12 {
            let center = (minPitch + maxPitch) / 2
            let low = max(center - 6, 0)
            let high = min(low + 12, 127)
            return low..<(high + 1)
        }
        return minPitch..<(maxPitch + 1)
    }

    // MARK: - Drawing

    private func drawPianoRoll(
        context: inout GraphicsContext,
        size: CGSize,
        notes: [PianoRollNote],
        pitchRange: Range<Int>,
        totalBeats: Float,
        beatsPerBar: Int
    ) {
        let rowH = Self.rowHeight
        let beatW = Self.beatWidth
        let kbWidth = Self.keyboardWidth
        let headerH = Self.headerHeight

        // Colors — VibePalette for dark mode support
        let bgWarm = VibePalette.card
        let whiteKeyRowColor = VibePalette.card
        let blackKeyRowColor = VibePalette.cardAlt
        let gridLight = VibePalette.borderSoft
        let gridMedium = VibePalette.textSecondary.opacity(0.6)
        let gridStrong = VibePalette.textSecondary
        let keyboardBg = VibePalette.backgroundMid
        let blackKeyBg = VibePalette.textPrimary
        let keyBorder = VibePalette.borderSoft
        let headerBg = VibePalette.backgroundTop
        let headerText = VibePalette.textSecondary

        // Full background
        context.fill(Path(CGRect(origin: .zero, size: size)), with: .color(bgWarm))

        // Header bar background
        context.fill(
            Path(CGRect(x: 0, y: 0, width: size.width, height: headerH)),
            with: .color(headerBg)
        )

        // Draw header separator
        var headerLine = Path()
        headerLine.move(to: CGPoint(x: 0, y: headerH))
        headerLine.addLine(to: CGPoint(x: size.width, y: headerH))
        context.stroke(headerLine, with: .color(gridMedium), lineWidth: 1.0)

        let pitchCount = pitchRange.count

        // -- Row backgrounds (white/black key alternation) --
        for i in 0..<pitchCount {
            let pitch = pitchRange.upperBound - 1 - i
            let y = headerH + CGFloat(i) * rowH
            let isBlack = Self.isBlackKey(pitch)
            let rowColor = isBlack ? blackKeyRowColor : whiteKeyRowColor
            context.fill(
                Path(CGRect(x: kbWidth, y: y, width: size.width - kbWidth, height: rowH)),
                with: .color(rowColor)
            )
        }

        // -- Horizontal grid lines (pitch rows) --
        for i in 0...pitchCount {
            let y = headerH + CGFloat(i) * rowH
            let pitch = pitchRange.upperBound - i
            let isC = pitch % 12 == 0
            var path = Path()
            path.move(to: CGPoint(x: kbWidth, y: y))
            path.addLine(to: CGPoint(x: size.width, y: y))
            context.stroke(
                path,
                with: .color(isC ? gridStrong : gridLight),
                lineWidth: isC ? 1.2 : 0.5
            )
        }

        // -- Vertical grid lines (beats/bars) + bar numbers --
        let maxBeat = Int(ceil(totalBeats)) + beatsPerBar
        for beat in 0...maxBeat {
            let x = kbWidth + CGFloat(beat) * beatW
            guard x < size.width else { break }
            let isBar = beat % beatsPerBar == 0
            let isHalfBeat = !isBar && beat % 1 == 0

            var path = Path()
            path.move(to: CGPoint(x: x, y: headerH))
            path.addLine(to: CGPoint(x: x, y: size.height))

            if isBar {
                context.stroke(path, with: .color(gridStrong), lineWidth: 1.4)
                // Bar number in header
                let barNumber = beat / beatsPerBar + 1
                let barText = context.resolve(
                    Text("\(barNumber)")
                        .font(.system(size: 11, weight: .semibold, design: .rounded))
                        .foregroundColor(headerText)
                )
                context.draw(barText, at: CGPoint(x: x + 14, y: headerH / 2))
            } else if isHalfBeat {
                context.stroke(path, with: .color(gridLight), lineWidth: 0.5)
            }
        }

        // -- Keyboard separator --
        var kbSepPath = Path()
        kbSepPath.move(to: CGPoint(x: kbWidth, y: 0))
        kbSepPath.addLine(to: CGPoint(x: kbWidth, y: size.height))
        context.stroke(kbSepPath, with: .color(gridMedium), lineWidth: 1.5)

        // -- Piano keyboard on the left --
        // Keyboard background
        context.fill(
            Path(CGRect(x: 0, y: headerH, width: kbWidth, height: size.height - headerH)),
            with: .color(keyboardBg)
        )

        // Draw corner (top-left header area for keyboard)
        context.fill(
            Path(CGRect(x: 0, y: 0, width: kbWidth, height: headerH)),
            with: .color(headerBg)
        )

        for i in 0..<pitchCount {
            let pitch = pitchRange.upperBound - 1 - i
            let y = headerH + CGFloat(i) * rowH
            let isBlack = Self.isBlackKey(pitch)

            // Key background
            if isBlack {
                context.fill(
                    Path(CGRect(x: 0, y: y, width: kbWidth - 4, height: rowH)),
                    with: .color(blackKeyBg)
                )
            }

            // Border line between keys
            var borderPath = Path()
            borderPath.move(to: CGPoint(x: 0, y: y + rowH))
            borderPath.addLine(to: CGPoint(x: kbWidth, y: y + rowH))

            let nextPitch = pitch - 1
            let drawBorder = pitch % 12 == 0 || pitch % 12 == 5 // C or F (natural note boundaries)
            context.stroke(
                borderPath,
                with: .color(drawBorder ? gridMedium : keyBorder.opacity(0.4)),
                lineWidth: drawBorder ? 1.0 : 0.4
            )

            // Note name labels on white keys and C notes
            let isC = pitch % 12 == 0
            if isC || (!isBlack && pitch % 12 == 4) || (!isBlack && pitch % 12 == 7) || (!isBlack && pitch % 12 == 9) {
                // Show label for C, E, G, A to help orientation, but always for C
                if isC {
                    let octave = pitch / 12 - 1
                    let label = context.resolve(
                        Text("C\(octave)")
                            .font(.system(size: 10, weight: .bold, design: .rounded))
                            .foregroundColor(isBlack ? .white : VibePalette.textPrimary)
                    )
                    context.draw(label, at: CGPoint(x: kbWidth / 2, y: y + rowH / 2))
                }
            }
        }

        // -- Note blocks --
        for visual in notes {
            let pitchIndex = pitchRange.upperBound - 1 - visual.note.pitch
            guard pitchIndex >= 0, pitchIndex < pitchCount else { continue }

            let startBeat = CGFloat(visual.note.startTick) / Self.ppq
            let durationBeat = CGFloat(visual.note.durationTick) / Self.ppq
            let x = kbWidth + startBeat * beatW
            let width = max(4.0, durationBeat * beatW - 1)
            let y = headerH + CGFloat(pitchIndex) * rowH + 1

            // Velocity affects opacity: range [0.45, 1.0]
            let velocityAlpha = 0.45 + 0.55 * (Double(visual.note.velocity) / 127.0)

            let isActive: Bool = {
                guard let beat = playheadBeat else { return false }
                let b = CGFloat(beat)
                return b >= startBeat && b < startBeat + durationBeat
            }()

            let baseColor = isActive ? VibePalette.accentStrong : trackColor(visual.trackIndex)
            let noteColor = baseColor.opacity(velocityAlpha)

            let noteRect = CGRect(x: x, y: y, width: width, height: rowH - 2)
            let notePath = Path(roundedRect: noteRect, cornerRadius: 3)
            context.fill(notePath, with: .color(noteColor))

            // Subtle top highlight for depth
            let highlightRect = CGRect(x: x + 1, y: y, width: max(width - 2, 1), height: max((rowH - 2) * 0.35, 1))
            let highlightPath = Path(roundedRect: highlightRect, cornerRadius: 2)
            context.fill(highlightPath, with: .color(Color.white.opacity(0.18)))

            // Active note glow
            if isActive {
                let glowRect = CGRect(x: x - 1, y: y - 1, width: width + 2, height: rowH)
                let glowPath = Path(roundedRect: glowRect, cornerRadius: 4)
                context.stroke(glowPath, with: .color(VibePalette.accentStrong.opacity(0.6)), lineWidth: 1.5)
            }

            // Note name inside the block if wide enough
            if width > 30 {
                let noteName = Self.midiNoteName(visual.note.pitch)
                let label = context.resolve(
                    Text(noteName)
                        .font(.system(size: 9, weight: .medium, design: .rounded))
                        .foregroundColor(.white.opacity(0.85))
                )
                let labelSize = label.measure(in: CGSize(width: width, height: rowH))
                if labelSize.width < width - 4 {
                    context.draw(label, at: CGPoint(x: x + 4 + labelSize.width / 2, y: y + (rowH - 2) / 2))
                }
            }
        }

        // -- Playhead cursor --
        if let cursorBeat = playheadBeat {
            let cursorX = kbWidth + CGFloat(cursorBeat) * beatW

            // Subtle glow behind playhead
            let glowRect = CGRect(x: cursorX - 3, y: 0, width: 6, height: size.height)
            context.fill(Path(glowRect), with: .color(VibePalette.accentStrong.opacity(0.08)))

            var cursorPath = Path()
            cursorPath.move(to: CGPoint(x: cursorX, y: 0))
            cursorPath.addLine(to: CGPoint(x: cursorX, y: size.height))
            context.stroke(
                cursorPath,
                with: .color(VibePalette.accentStrong),
                style: StrokeStyle(lineWidth: 2.0, lineCap: .round)
            )

            // Playhead triangle at top
            var triangle = Path()
            triangle.move(to: CGPoint(x: cursorX - 5, y: 0))
            triangle.addLine(to: CGPoint(x: cursorX + 5, y: 0))
            triangle.addLine(to: CGPoint(x: cursorX, y: 8))
            triangle.closeSubpath()
            context.fill(triangle, with: .color(VibePalette.accentStrong))
        }
    }

    // MARK: - Helpers

    private static func isBlackKey(_ midi: Int) -> Bool {
        let pc = midi % 12
        return pc == 1 || pc == 3 || pc == 6 || pc == 8 || pc == 10
    }

    private static func midiNoteName(_ midi: Int) -> String {
        let noteNames = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
        let octave = midi / 12 - 1
        let pc = midi % 12
        return "\(noteNames[pc])\(octave)"
    }
}

// MARK: - PianoRollNote

private struct PianoRollNote {
    let trackIndex: Int
    let note: Note
}

// MARK: - Track Color

func trackColor(_ index: Int) -> Color {
    let palette: [Color] = [
        VibePalette.info,         // blue-purple
        VibePalette.accent,       // warm terracotta
        VibePalette.success,      // green
        VibePalette.accentStrong, // deep terracotta
        VibePalette.warning,      // amber
        VibePalette.chipSelected, // soft rose
    ]
    return palette[index % palette.count]
}

// MARK: - Track Type Short Label

func trackTypeShortLabel(_ type: TrackType) -> String {
    switch type {
    case .melody: return "旋律"
    case .chord:  return "伴奏"
    case .drum:   return "鼓组"
    }
}

// MARK: - Semitone Label

func semitoneLabel(_ value: Int) -> String {
    if value == 0 { return "0" }
    let sign = value > 0 ? "+" : ""
    return "\(sign)\(value)"
}
