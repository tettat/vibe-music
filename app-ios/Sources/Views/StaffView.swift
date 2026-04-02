import SwiftUI

// MARK: - Constants

private let jianpuBaseUnitBeat: Double = 0.5

// MARK: - StaffView

struct StaffView: View {
    let tracks: [Track]
    let analysis: [String: TrackAnalysis]
    let timeSignature: TimeSignature
    let keySignature: KeySignature
    let playheadBeat: Float?

    var body: some View {
        let groupedTracks: [StaffTrackVisual] = tracks.enumerated().compactMap { index, track in
            guard let trackAnalysis = analysis[track.id] else { return nil }
            return buildStaffTrackVisual(
                track: track,
                trackIndex: index,
                analysis: trackAnalysis,
                transposeSemitone: keySignature.semitoneOffsetFromC + track.relativeTransposeSemitone
            )
        }

        if groupedTracks.isEmpty {
            ZStack {
                VibePalette.card
                VStack(spacing: 8) {
                    Text("\u{1D11E}")
                        .font(.system(size: 40))
                        .foregroundColor(VibePalette.borderSoft)
                    Text("暂无五线谱音符")
                        .foregroundColor(VibePalette.textSecondary)
                        .font(.subheadline)
                }
            }
            .frame(maxWidth: .infinity, minHeight: 260)
        } else {
            staffContent(groupedTracks: groupedTracks)
        }
    }

    private func staffContent(groupedTracks: [StaffTrackVisual]) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("按轨道分谱 · 拍号 \(timeSignature.numerator)/\(timeSignature.denominator) · 调号 \(keySignature.displayName)")
                .font(.caption)
                .foregroundColor(VibePalette.textSecondary)

            ScrollView(.vertical, showsIndicators: true) {
                VStack(spacing: 10) {
                    ForEach(groupedTracks.indices, id: \.self) { idx in
                        StaffTrackPanel(
                            staffTrack: groupedTracks[idx],
                            timeSignature: timeSignature,
                            keySignature: keySignature,
                            playheadBeat: playheadBeat
                        )
                    }
                }
            }
            .frame(maxHeight: 400)
        }
        .padding(12)
        .background(
            RoundedRectangle(cornerRadius: 14)
                .fill(VibePalette.card)
        )
        .padding(8)
    }
}

// MARK: - StaffTrackPanel

private struct StaffTrackPanel: View {
    let staffTrack: StaffTrackVisual
    let timeSignature: TimeSignature
    let keySignature: KeySignature
    let playheadBeat: Float?

    var body: some View {
        let beatsPerBar = max(
            Float(timeSignature.numerator) * (4.0 / Float(max(timeSignature.denominator, 1))),
            0.25
        )
        let totalBeats = max(
            staffTrack.events.map { $0.startBeat + $0.durationBeat }.max() ?? beatsPerBar,
            beatsPerBar
        )

        GeometryReader { geometry in
            let containerWidthPx = geometry.size.width
            let leftPad: CGFloat = 64
            let rightPad: CGFloat = 14
            let barsPerRow = max(Int((containerWidthPx - leftPad - rightPad) / 240.0), 1)
            let beatsPerRow = beatsPerBar * Float(barsPerRow)
            let rowCount = max(Int(ceil(totalBeats / beatsPerRow)), 1)
            let rowHeightPx: CGFloat = 110
            let canvasHeight = CGFloat(rowCount) * rowHeightPx + 8

            VStack(alignment: .leading, spacing: 4) {
                headerRow
                Canvas { context, size in
                    drawStaffCanvas(
                        context: &context,
                        size: size,
                        staffTrack: staffTrack,
                        beatsPerBar: beatsPerBar,
                        beatsPerRow: beatsPerRow,
                        barsPerRow: barsPerRow,
                        rowCount: rowCount,
                        rowHeightPx: rowHeightPx,
                        leftPad: leftPad,
                        rightPad: rightPad
                    )
                }
                .frame(height: canvasHeight)
            }
        }
        .frame(height: computeHeight(beatsPerBar: beatsPerBar, totalBeats: totalBeats))
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .background(
            RoundedRectangle(cornerRadius: 14)
                .fill(VibePalette.cardAlt)
                .shadow(color: Color.black.opacity(0.08), radius: 4, x: 0, y: 2)
        )
    }

    private func computeHeight(beatsPerBar: Float, totalBeats: Float) -> CGFloat {
        let estimatedWidth: CGFloat = UIScreen.main.bounds.width - 80
        let leftPad: CGFloat = 64
        let rightPad: CGFloat = 14
        let barsPerRow = max(Int((estimatedWidth - leftPad - rightPad) / 240.0), 1)
        let beatsPerRow = beatsPerBar * Float(barsPerRow)
        let rowCount = max(Int(ceil(totalBeats / beatsPerRow)), 1)
        let rowHeightPx: CGFloat = 110
        let canvasHeight = CGFloat(rowCount) * rowHeightPx + 8
        // header (~24) + spacing(4) + canvas
        return canvasHeight + 28
    }

    // MARK: - Header

    private var headerRow: some View {
        HStack {
            HStack(spacing: 6) {
                Circle()
                    .fill(trackColor(staffTrack.trackIndex))
                    .frame(width: 12, height: 12)
                Text("[\(trackTypeShortLabel(staffTrack.track.type))] \(staffTrack.track.name)")
                    .font(.subheadline.weight(.semibold))
                    .foregroundColor(VibePalette.textPrimary)
                    .lineLimit(1)
            }
            Spacer()
            Text("通道\(staffTrack.track.channel + 1) · 相对\(semitoneLabel(staffTrack.track.relativeTransposeSemitone))")
                .font(.caption2)
                .foregroundColor(VibePalette.textSecondary)
        }
    }

    // MARK: - Canvas Drawing

    private func drawStaffCanvas(
        context: inout GraphicsContext,
        size: CGSize,
        staffTrack: StaffTrackVisual,
        beatsPerBar: Float,
        beatsPerRow: Float,
        barsPerRow: Int,
        rowCount: Int,
        rowHeightPx: CGFloat,
        leftPad: CGFloat,
        rightPad: CGFloat
    ) {
        let lineGap: CGFloat = 14
        let systemTopOffset: CGFloat = 18
        let systemWidth = max(size.width - leftPad - rightPad, 80)
        let beatWidth = systemWidth / CGFloat(max(beatsPerRow, 1))

        // Background
        context.fill(
            Path(CGRect(origin: .zero, size: size)),
            with: .color(VibePalette.backgroundTop)
        )

        for row in 0..<rowCount {
            let rowStartBeat = Float(row) * beatsPerRow
            let rowEndBeat = rowStartBeat + beatsPerRow
            let topPad = CGFloat(row) * rowHeightPx + systemTopOffset

            // Staff lines (5 lines)
            for line in 0...4 {
                let y = topPad + CGFloat(line) * lineGap
                var linePath = Path()
                linePath.move(to: CGPoint(x: leftPad - 4, y: y))
                linePath.addLine(to: CGPoint(x: size.width - rightPad, y: y))
                context.stroke(
                    linePath,
                    with: .color(VibePalette.textSecondary),
                    lineWidth: 1.2
                )
            }

            // Bar lines
            for bar in 0...barsPerRow {
                let x = leftPad + CGFloat(bar) * CGFloat(beatsPerBar) * beatWidth
                var barPath = Path()
                barPath.move(to: CGPoint(x: x, y: topPad))
                barPath.addLine(to: CGPoint(x: x, y: topPad + lineGap * 4))
                context.stroke(
                    barPath,
                    with: .color(VibePalette.borderSoft),
                    lineWidth: bar == 0 ? 2.0 : 1.4
                )
            }

            // Playhead cursor
            if let cursorBeat = playheadBeat,
               cursorBeat >= rowStartBeat,
               cursorBeat < rowEndBeat {
                let cursorX = leftPad + CGFloat(cursorBeat - rowStartBeat) * beatWidth
                var cursorPath = Path()
                cursorPath.move(to: CGPoint(x: cursorX, y: topPad - 8))
                cursorPath.addLine(to: CGPoint(x: cursorX, y: topPad + lineGap * 4 + 8))
                context.stroke(
                    cursorPath,
                    with: .color(VibePalette.accentStrong),
                    style: StrokeStyle(lineWidth: 2.1, lineCap: .round)
                )
            }

            // Treble clef symbol at the start of each system
            let clefColor = VibePalette.textPrimary
            let clefText = context.resolve(
                Text("\u{1D11E}")
                    .font(.system(size: 46))
                    .foregroundColor(clefColor)
            )
            context.draw(clefText, at: CGPoint(x: 22, y: topPad + lineGap * 2.0))

            // Key signature and time signature text (positioned after clef)
            let textColor = clefColor
            let sigStartX: CGFloat = 44
            let keyText = context.resolve(
                Text(keySignature.displayName)
                    .font(.system(size: 13, weight: .bold, design: .serif))
                    .foregroundColor(textColor)
            )
            context.draw(keyText, at: CGPoint(x: sigStartX, y: topPad + lineGap * 1.2))

            let tsText = context.resolve(
                Text("\(timeSignature.numerator)/\(timeSignature.denominator)")
                    .font(.system(size: 13, weight: .bold, design: .serif))
                    .foregroundColor(textColor)
            )
            context.draw(tsText, at: CGPoint(x: sigStartX, y: topPad + lineGap * 3.1))

            // Draw note events for this row
            for event in staffTrack.events {
                let startBeat = event.startBeat
                guard startBeat >= rowStartBeat, startBeat < rowEndBeat else { continue }

                let x = leftPad + CGFloat(startBeat - rowStartBeat) * beatWidth
                let durationBeat = event.durationBeat
                let isActive: Bool = {
                    guard let beat = playheadBeat else { return false }
                    return beat >= startBeat && beat < startBeat + durationBeat
                }()

                if event.midiPitch == nil {
                    drawStaffRest(
                        context: &context,
                        x: x,
                        glyph: event.glyph,
                        color: isActive ? VibePalette.accentStrong : VibePalette.textSecondary,
                        topPad: topPad,
                        lineGap: lineGap
                    )
                } else {
                    drawStaffNote(
                        context: &context,
                        x: x,
                        midi: event.midiPitch!,
                        glyph: event.glyph,
                        color: isActive ? VibePalette.accentStrong : trackColor(staffTrack.trackIndex),
                        lineColor: VibePalette.textPrimary,
                        topPad: topPad,
                        lineGap: lineGap
                    )
                }
            }

            // Draw tie arcs for this row
            for tie in staffTrack.ties {
                guard let fromPitch = tie.from.midiPitch,
                      tie.to.midiPitch != nil else { continue }
                guard tie.from.startBeat >= rowStartBeat,
                      tie.from.startBeat < rowEndBeat,
                      tie.to.startBeat >= rowStartBeat,
                      tie.to.startBeat < rowEndBeat else { continue }

                let fromX = leftPad + CGFloat(tie.from.startBeat - rowStartBeat) * beatWidth + 8
                let toX = leftPad + CGFloat(tie.to.startBeat - rowStartBeat) * beatWidth - 8
                let y = midiToStaffY(midi: fromPitch, topPad: topPad, lineGap: lineGap)
                drawStaffTieArc(
                    context: &context,
                    startX: fromX,
                    endX: toX,
                    y: y + 9,
                    color: VibePalette.textPrimary
                )
            }
        }
    }
}

// MARK: - Staff Drawing Helpers

private func midiToStaffY(midi: Int, topPad: CGFloat, lineGap: CGFloat) -> CGFloat {
    let pitchClass = ((midi % 12) + 12) % 12
    let octave = midi / 12 - 1
    let letterIndex: Int
    switch pitchClass {
    case 0, 1:   letterIndex = 0 // C, C#
    case 2, 3:   letterIndex = 1 // D, Eb
    case 4:      letterIndex = 2 // E
    case 5, 6:   letterIndex = 3 // F, F#
    case 7, 8:   letterIndex = 4 // G, Ab
    case 9, 10:  letterIndex = 5 // A, Bb
    default:     letterIndex = 6 // B
    }

    let diatonic = octave * 7 + letterIndex
    let e4Diatonic = 4 * 7 + 2 // E4 sits on the bottom line of treble clef
    let steps = diatonic - e4Diatonic
    let bottomLineY = topPad + lineGap * 4
    return bottomLineY - CGFloat(steps) * (lineGap / 2.0)
}

private func drawLedgerIfNeeded(
    context: inout GraphicsContext,
    y: CGFloat,
    x: CGFloat,
    topPad: CGFloat,
    lineGap: CGFloat
) {
    let highestLine = topPad
    let lowestLine = topPad + lineGap * 4
    let ledgerColor = VibePalette.textSecondary

    if y < highestLine - lineGap / 2.0 {
        var current = highestLine - lineGap
        while current >= y - 0.1 {
            var path = Path()
            path.move(to: CGPoint(x: x - 11, y: current))
            path.addLine(to: CGPoint(x: x + 11, y: current))
            context.stroke(path, with: .color(ledgerColor), lineWidth: 1.2)
            current -= lineGap
        }
    } else if y > lowestLine + lineGap / 2.0 {
        var current = lowestLine + lineGap
        while current <= y + 0.1 {
            var path = Path()
            path.move(to: CGPoint(x: x - 11, y: current))
            path.addLine(to: CGPoint(x: x + 11, y: current))
            context.stroke(path, with: .color(ledgerColor), lineWidth: 1.2)
            current += lineGap
        }
    }
}

private func drawStaffNote(
    context: inout GraphicsContext,
    x: CGFloat,
    midi: Int,
    glyph: StaffGlyph,
    color: Color,
    lineColor: Color,
    topPad: CGFloat,
    lineGap: CGFloat
) {
    let y = midiToStaffY(midi: midi, topPad: topPad, lineGap: lineGap)
    let headWidth: CGFloat = 14
    let headHeight: CGFloat = 10
    let headRect = CGRect(
        x: x - headWidth / 2,
        y: y - headHeight / 2,
        width: headWidth,
        height: headHeight
    )

    let filledHead = glyph.base == .quarter || glyph.base == .eighth || glyph.base == .sixteenth

    // Note head
    if filledHead {
        context.fill(
            Path(ellipseIn: headRect),
            with: .color(color.opacity(0.92))
        )
        // Subtle highlight on top half for depth
        let highlightRect = CGRect(
            x: headRect.minX + 2,
            y: headRect.minY + 1,
            width: headRect.width - 4,
            height: headRect.height * 0.4
        )
        context.fill(
            Path(ellipseIn: highlightRect),
            with: .color(Color.white.opacity(0.15))
        )
    } else {
        // Hollow head: fill warm background then stroke outline
        context.fill(
            Path(ellipseIn: headRect),
            with: .color(VibePalette.backgroundTop) // match staff background
        )
        context.stroke(
            Path(ellipseIn: headRect),
            with: .color(color.opacity(0.85)),
            lineWidth: 2.0
        )
    }

    // Stem
    if glyph.base != .whole {
        let middleLineY = topPad + lineGap * 2
        let stemUp = y >= middleLineY
        let stemX = stemUp ? x + headWidth / 2 - 1 : x - headWidth / 2 + 1
        let stemYEnd = stemUp ? y - 30 : y + 30

        var stemPath = Path()
        stemPath.move(to: CGPoint(x: stemX, y: y))
        stemPath.addLine(to: CGPoint(x: stemX, y: stemYEnd))
        context.stroke(stemPath, with: .color(lineColor), lineWidth: 1.8)

        // Flags
        let flagCount: Int
        switch glyph.base {
        case .eighth:    flagCount = 1
        case .sixteenth: flagCount = 2
        default:         flagCount = 0
        }

        for index in 0..<flagCount {
            let verticalOffset = CGFloat(index) * 7
            var flagPath = Path()
            if stemUp {
                flagPath.move(to: CGPoint(x: stemX, y: stemYEnd + verticalOffset))
                flagPath.addQuadCurve(
                    to: CGPoint(x: stemX + 2, y: stemYEnd + 12 + verticalOffset),
                    control: CGPoint(x: stemX + 10, y: stemYEnd + 4 + verticalOffset)
                )
            } else {
                flagPath.move(to: CGPoint(x: stemX, y: stemYEnd - verticalOffset))
                flagPath.addQuadCurve(
                    to: CGPoint(x: stemX - 2, y: stemYEnd - 12 - verticalOffset),
                    control: CGPoint(x: stemX - 10, y: stemYEnd - 4 - verticalOffset)
                )
            }
            context.stroke(flagPath, with: .color(lineColor), lineWidth: 1.6)
        }
    }

    // Dot
    if glyph.dotted {
        let dotRect = CGRect(x: x + 10 - 2.2, y: y - 0.8 - 2.2, width: 4.4, height: 4.4)
        context.fill(Path(ellipseIn: dotRect), with: .color(lineColor))
    }

    // Ledger lines
    drawLedgerIfNeeded(context: &context, y: y, x: x, topPad: topPad, lineGap: lineGap)
}

private func drawStaffRest(
    context: inout GraphicsContext,
    x: CGFloat,
    glyph: StaffGlyph,
    color: Color,
    topPad: CGFloat,
    lineGap: CGFloat
) {
    let centerY = topPad + lineGap * 2

    switch glyph.base {
    case .whole:
        // Filled rectangle hanging from second line
        let rect = CGRect(x: x - 7, y: topPad + lineGap - 1, width: 14, height: 4)
        context.fill(Path(rect), with: .color(color))

    case .half:
        // Filled rectangle sitting on third line
        let rect = CGRect(x: x - 7, y: topPad + lineGap * 2 - 2, width: 14, height: 4)
        context.fill(Path(rect), with: .color(color))

    case .quarter:
        // Zigzag shape
        var path = Path()
        path.move(to: CGPoint(x: x, y: centerY - 17))
        path.addQuadCurve(
            to: CGPoint(x: x - 2, y: centerY - 4),
            control: CGPoint(x: x + 6, y: centerY - 10)
        )
        path.addQuadCurve(
            to: CGPoint(x: x - 1, y: centerY + 8),
            control: CGPoint(x: x + 5, y: centerY + 2)
        )
        path.addLine(to: CGPoint(x: x + 3, y: centerY + 14))
        context.stroke(path, with: .color(color), lineWidth: 2.1)

    case .eighth, .sixteenth:
        // Diagonal line with dot(s)
        var linePath = Path()
        linePath.move(to: CGPoint(x: x, y: centerY - 14))
        linePath.addLine(to: CGPoint(x: x - 2, y: centerY + 10))
        context.stroke(linePath, with: .color(color), lineWidth: 1.9)

        let dotRect1 = CGRect(x: x + 4 - 3.1, y: centerY - 4 - 3.1, width: 6.2, height: 6.2)
        context.fill(Path(ellipseIn: dotRect1), with: .color(color))

        if glyph.base == .sixteenth {
            let dotRect2 = CGRect(x: x + 5 - 3.1, y: centerY + 5 - 3.1, width: 6.2, height: 6.2)
            context.fill(Path(ellipseIn: dotRect2), with: .color(color))
        }
    }

    // Dot for dotted rest
    if glyph.dotted {
        let dotRect = CGRect(x: x + 10 - 2.2, y: centerY - 1 - 2.2, width: 4.4, height: 4.4)
        context.fill(Path(ellipseIn: dotRect), with: .color(color))
    }
}

private func drawStaffTieArc(
    context: inout GraphicsContext,
    startX: CGFloat,
    endX: CGFloat,
    y: CGFloat,
    color: Color
) {
    guard endX - startX > 6 else { return }
    var path = Path()
    path.move(to: CGPoint(x: startX, y: y))
    path.addQuadCurve(
        to: CGPoint(x: endX, y: y),
        control: CGPoint(x: (startX + endX) / 2, y: y + 10)
    )
    context.stroke(path, with: .color(color), lineWidth: 1.6)
}

// MARK: - Staff Visual Types

private struct StaffTrackVisual {
    let track: Track
    let trackIndex: Int
    let events: [StaffEventVisual]
    let ties: [StaffTieVisual]
}

private struct StaffEventVisual {
    let startBeat: Float
    let durationBeat: Float
    let midiPitch: Int?
    let tieGroupId: String?
    let glyph: StaffGlyph
}

private struct StaffTieVisual {
    let from: StaffEventVisual
    let to: StaffEventVisual
}

private struct StaffGlyph: Equatable {
    let base: StaffBaseValue
    let dotted: Bool
}

private enum StaffBaseValue: Equatable {
    case whole
    case half
    case quarter
    case eighth
    case sixteenth
}

// MARK: - Build Staff Track Visual

private func buildStaffTrackVisual(
    track: Track,
    trackIndex: Int,
    analysis: TrackAnalysis,
    transposeSemitone: Int
) -> StaffTrackVisual? {
    let events: [StaffEventVisual] = analysis.events
        .sorted { $0.startUnit < $1.startUnit }
        .map { event in
            let startBeat = Float(event.startUnit * jianpuBaseUnitBeat)
            let durationBeat = max(Float(event.durationUnit * jianpuBaseUnitBeat), 0.0625)
            let midiPitch: Int? = event.degree.map { degree in
                PitchMapper.toMidiPitch(
                    degree: degree,
                    accidentalSemitone: event.accidentalSemitone,
                    octaveShift: event.octaveShift,
                    transposeSemitone: transposeSemitone
                )
            }
            return StaffEventVisual(
                startBeat: startBeat,
                durationBeat: durationBeat,
                midiPitch: midiPitch,
                tieGroupId: event.tieGroupId,
                glyph: glyphForDurationBeat(durationBeat)
            )
        }

    guard !events.isEmpty else { return nil }

    let ties: [StaffTieVisual] = Dictionary(grouping: events.filter { $0.tieGroupId != nil && $0.midiPitch != nil }) { $0.tieGroupId! }
        .values
        .flatMap { group -> [StaffTieVisual] in
            let sorted = group.sorted { $0.startBeat < $1.startBeat }
            return zip(sorted, sorted.dropFirst())
                .filter { $0.0.midiPitch == $0.1.midiPitch }
                .map { StaffTieVisual(from: $0.0, to: $0.1) }
        }

    return StaffTrackVisual(
        track: track,
        trackIndex: trackIndex,
        events: events,
        ties: ties
    )
}

// MARK: - Glyph for Duration

private func glyphForDurationBeat(_ durationBeat: Float) -> StaffGlyph {
    let candidates: [(Float, StaffGlyph)] = [
        (4.0,   StaffGlyph(base: .whole, dotted: false)),
        (3.0,   StaffGlyph(base: .half, dotted: true)),
        (2.0,   StaffGlyph(base: .half, dotted: false)),
        (1.5,   StaffGlyph(base: .quarter, dotted: true)),
        (1.0,   StaffGlyph(base: .quarter, dotted: false)),
        (0.75,  StaffGlyph(base: .eighth, dotted: true)),
        (0.5,   StaffGlyph(base: .eighth, dotted: false)),
        (0.375, StaffGlyph(base: .sixteenth, dotted: true)),
        (0.25,  StaffGlyph(base: .sixteenth, dotted: false)),
    ]
    let normalized = max(durationBeat, 0.125)
    let best = candidates.min { abs($0.0 - normalized) < abs($1.0 - normalized) }
    return best?.1 ?? candidates.last!.1
}
