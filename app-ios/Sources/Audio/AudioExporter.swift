import Foundation

// MARK: - AudioExporter

/// Exports rendered audio to WAV files in the Documents/VibeMusic directory.
/// WAV header format matches Android's `writeWavStream` byte-for-byte.
enum AudioExporter {

    // MARK: - Public

    /// Renders the plan to PCM, writes a standard WAV file, and returns ExportedAudio.
    static func exportWav(renderPlan: RenderPlan, fileName: String) throws -> ExportedAudio {
        let renderer = AudioRenderer()
        let pcm = renderer.renderPcm(renderPlan: renderPlan)
        let byteData = AudioRenderer.shortArrayToLittleEndianBytes(samples: pcm)

        let displayName = "\(fileName).wav"
        let exportDir = try vibeMusicExportDirectory()
        let fileURL = exportDir.appendingPathComponent(displayName)

        var outputData = Data()
        // 44-byte WAV header
        writeWavHeader(
            to: &outputData,
            pcmDataSize: byteData.count,
            sampleRate: AudioRenderer.sampleRate,
            channels: 1,
            bitsPerSample: 16
        )
        // PCM payload
        outputData.append(byteData)

        try outputData.write(to: fileURL, options: .atomic)

        let locationHint = "Documents/VibeMusic/\(displayName)"
        return ExportedAudio(url: fileURL, locationHint: locationHint)
    }

    // MARK: - WAV Header (44 bytes, matches Android writeWavStream exactly)

    /// Writes the standard 44-byte RIFF/WAVE header.
    ///
    /// Layout (identical to Android):
    /// ```
    /// "RIFF" + chunkSize(LE32) + "WAVE"
    /// "fmt " + 16(LE32) + audioFormat(LE16) + channels(LE16)
    ///        + sampleRate(LE32) + byteRate(LE32)
    ///        + blockAlign(LE16) + bitsPerSample(LE16)
    /// "data" + pcmDataSize(LE32)
    /// ```
    private static func writeWavHeader(
        to data: inout Data,
        pcmDataSize: Int,
        sampleRate: Int,
        channels: Int,
        bitsPerSample: Int
    ) {
        let byteRate = sampleRate * channels * bitsPerSample / 8
        let blockAlign = channels * bitsPerSample / 8
        let chunkSize = 36 + pcmDataSize

        // Helper closures matching Android's writeAscii / writeIntLE / writeShortLE
        func writeAscii(_ text: String) {
            data.append(contentsOf: text.utf8)
        }
        func writeIntLE(_ value: Int) {
            data.append(UInt8(value & 0xFF))
            data.append(UInt8((value >> 8) & 0xFF))
            data.append(UInt8((value >> 16) & 0xFF))
            data.append(UInt8((value >> 24) & 0xFF))
        }
        func writeShortLE(_ value: Int) {
            data.append(UInt8(value & 0xFF))
            data.append(UInt8((value >> 8) & 0xFF))
        }

        // RIFF header
        writeAscii("RIFF")
        writeIntLE(chunkSize)
        writeAscii("WAVE")

        // fmt sub-chunk
        writeAscii("fmt ")
        writeIntLE(16)              // sub-chunk size
        writeShortLE(1)             // audio format = PCM
        writeShortLE(channels)
        writeIntLE(sampleRate)
        writeIntLE(byteRate)
        writeShortLE(blockAlign)
        writeShortLE(bitsPerSample)

        // data sub-chunk header
        writeAscii("data")
        writeIntLE(pcmDataSize)
    }

    // MARK: - Directory Helpers

    /// Returns (and creates if needed) the Documents/VibeMusic directory.
    private static func vibeMusicExportDirectory() throws -> URL {
        let documentsURL = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let exportDir = documentsURL.appendingPathComponent("VibeMusic", isDirectory: true)
        try FileManager.default.createDirectory(at: exportDir, withIntermediateDirectories: true)
        return exportDir
    }
}
