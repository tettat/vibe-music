import fs from "node:fs";

function readChunkHeader(view, offset) {
  if (offset + 8 > view.byteLength) return null;
  const id = String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );
  const size = view.getUint32(offset + 4, true);
  return { id, size };
}

export function decodePcmWav(filePath) {
  const bytes = fs.readFileSync(filePath);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const view = new DataView(buffer);

  const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  const wave = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11));
  if (riff !== "RIFF" || wave !== "WAVE") {
    throw new Error("Only RIFF/WAVE files are supported.");
  }

  let offset = 12;
  let fmt = null;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= view.byteLength) {
    const header = readChunkHeader(view, offset);
    if (!header) break;
    const chunkDataStart = offset + 8;

    if (header.id === "fmt ") {
      const audioFormat = view.getUint16(chunkDataStart, true);
      const channels = view.getUint16(chunkDataStart + 2, true);
      const sampleRate = view.getUint32(chunkDataStart + 4, true);
      const bitsPerSample = view.getUint16(chunkDataStart + 14, true);
      fmt = { audioFormat, channels, sampleRate, bitsPerSample };
    } else if (header.id === "data") {
      dataOffset = chunkDataStart;
      dataSize = header.size;
    }

    offset = chunkDataStart + header.size + (header.size % 2);
  }

  if (!fmt) throw new Error("WAV is missing 'fmt ' chunk.");
  if (dataOffset < 0 || dataSize <= 0) throw new Error("WAV is missing 'data' chunk.");
  if (fmt.audioFormat !== 1) throw new Error("Only PCM encoded WAV is supported.");
  if (fmt.bitsPerSample !== 16) throw new Error("Only 16-bit PCM WAV is supported.");
  if (fmt.channels < 1 || fmt.channels > 2) throw new Error("Only mono/stereo WAV is supported.");

  const frameCount = Math.floor(dataSize / (fmt.channels * 2));
  const samples = new Float32Array(frameCount);

  let ptr = dataOffset;
  for (let i = 0; i < frameCount; i += 1) {
    let mixed = 0;
    for (let c = 0; c < fmt.channels; c += 1) {
      const s = view.getInt16(ptr, true);
      ptr += 2;
      mixed += s / 32768;
    }
    samples[i] = mixed / fmt.channels;
  }

  return {
    sampleRate: fmt.sampleRate,
    samples,
    durationSec: samples.length / fmt.sampleRate,
    channels: fmt.channels,
    bitsPerSample: fmt.bitsPerSample,
  };
}
