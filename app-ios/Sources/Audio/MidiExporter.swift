import Foundation

// MARK: - MidiExporter

/// Exports a RenderPlan as a Standard MIDI File (Format-0).
/// 1:1 port of Android's MidiExporter -- identical byte output for the same input.
enum MidiExporter {

    private static let drumChannel = 9

    // MARK: - Public

    /// Builds a Format-0 MIDI file from the render plan and writes it to Documents/VibeMusic.
    static func export(renderPlan: RenderPlan, fileName: String) throws -> URL {
        let midiData = buildMidi(plan: renderPlan)

        let documentsURL = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let exportDir = documentsURL.appendingPathComponent("VibeMusic", isDirectory: true)
        try FileManager.default.createDirectory(at: exportDir, withIntermediateDirectories: true)

        let fileURL = exportDir.appendingPathComponent("\(fileName).mid")
        try midiData.write(to: fileURL, options: .atomic)
        return fileURL
    }

    // MARK: - MIDI Construction

    /// Builds the complete MIDI byte stream (MThd + MTrk) for a Format-0 file.
    private static func buildMidi(plan: RenderPlan) -> Data {
        var trackBytes = Data()
        var events = [MidiEvent]()

        // -- Tempo meta event: FF 51 03 tt tt tt
        let microsPerQuarter = Int((60_000_000.0 / Double(max(plan.bpm, 1))).rounded())
        events.append(MidiEvent(
            tick: 0,
            order: 0,
            data: Data([
                0xFF, 0x51, 0x03,
                UInt8((microsPerQuarter >> 16) & 0xFF),
                UInt8((microsPerQuarter >> 8) & 0xFF),
                UInt8(microsPerQuarter & 0xFF),
            ])
        ))

        // -- Per-track: program change + note on/off events
        for renderedTrack in plan.tracks {
            let channel = min(max(renderedTrack.track.channel, 0), 15)
            let gmProgram = min(max(InstrumentCatalog.byId(renderedTrack.track.instrument).gmProgram, 0), 127)

            // Program change (skip for drum channel, matching Android)
            if channel != drumChannel {
                events.append(MidiEvent(
                    tick: 0,
                    order: 1,
                    data: Data([
                        UInt8(0xC0 + channel),
                        UInt8(gmProgram),
                    ])
                ))
            }

            for note in renderedTrack.notes {
                let pitch = UInt8(min(max(note.pitch, 0), 127))
                let velocity = UInt8(min(max(note.velocity, 1), 127))

                let noteOn = Data([
                    UInt8(0x90 + channel),
                    pitch,
                    velocity,
                ])
                let noteOff = Data([
                    UInt8(0x80 + channel),
                    pitch,
                    0x00,
                ])

                events.append(MidiEvent(tick: note.startTick, order: 3, data: noteOn))
                events.append(MidiEvent(tick: note.startTick + note.durationTick, order: 2, data: noteOff))
            }
        }

        // Sort by tick first, then by order (matches Android: compareBy tick, then order)
        let sorted = events.sorted { a, b in
            if a.tick != b.tick { return a.tick < b.tick }
            return a.order < b.order
        }

        // Write delta-time + event data into the track chunk
        var currentTick: Int64 = 0
        for event in sorted {
            let delta = max(event.tick - currentTick, 0)
            trackBytes.append(contentsOf: encodeVariableLength(delta))
            trackBytes.append(event.data)
            currentTick = event.tick
        }

        // End-of-track meta event: delta=0, FF 2F 00
        trackBytes.append(0x00)
        trackBytes.append(contentsOf: [0xFF, 0x2F, 0x00] as [UInt8])

        // -- Assemble final file: MThd + MTrk
        var output = Data()

        // MThd header
        writeAscii("MThd", to: &output)
        writeIntBE(6, to: &output)                                // header length
        writeShortBE(0, to: &output)                              // format 0
        writeShortBE(1, to: &output)                              // one track
        writeShortBE(min(max(plan.ppq, 96), 960), to: &output)   // ticks per quarter note

        // MTrk header + data
        writeAscii("MTrk", to: &output)
        writeIntBE(trackBytes.count, to: &output)
        output.append(trackBytes)

        return output
    }

    // MARK: - Variable-Length Encoding (MIDI VLQ)

    /// Encodes a non-negative integer as a MIDI variable-length quantity.
    /// Matches Android's `encodeVariableLength` exactly.
    private static func encodeVariableLength(_ value: Int64) -> [UInt8] {
        var buffer = Int(value) & 0x0FFFFFFF
        // Build stack: least-significant 7 bits first, then prepend continuation bits.
        var stack = [buffer & 0x7F]
        buffer >>= 7
        while buffer > 0 {
            stack.append((buffer & 0x7F) | 0x80)
            buffer >>= 7
        }
        // Reverse so the most-significant group comes first.
        return stack.reversed().map { UInt8($0) }
    }

    // MARK: - Big-Endian Write Helpers

    private static func writeAscii(_ text: String, to data: inout Data) {
        data.append(contentsOf: text.utf8)
    }

    private static func writeIntBE(_ value: Int, to data: inout Data) {
        data.append(UInt8((value >> 24) & 0xFF))
        data.append(UInt8((value >> 16) & 0xFF))
        data.append(UInt8((value >> 8) & 0xFF))
        data.append(UInt8(value & 0xFF))
    }

    private static func writeShortBE(_ value: Int, to data: inout Data) {
        data.append(UInt8((value >> 8) & 0xFF))
        data.append(UInt8(value & 0xFF))
    }

    // MARK: - Internal Event Type

    private struct MidiEvent {
        let tick: Int64
        let order: Int
        let data: Data
    }
}
