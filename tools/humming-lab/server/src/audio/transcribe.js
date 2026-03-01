import { detectYinPitchHz } from "./yin.js";
import { decodePcmWav } from "./wav.js";

function computeRms(frame) {
  let sum = 0;
  for (let i = 0; i < frame.length; i += 1) {
    sum += frame[i] * frame[i];
  }
  return Math.sqrt(sum / Math.max(1, frame.length));
}

function hzToMidi(hz) {
  return 69 + 12 * (Math.log(hz / 440) / Math.log(2));
}

function quantize(value, step) {
  if (step <= 0) return value;
  return Math.round(value / step) * step;
}

function splitDuration(totalBeat) {
  let remain = Math.max(0, totalBeat);
  const pieces = [];
  const powers = [4, 2, 1, 0.5, 0.25, 0.125];
  let guard = 0;

  while (remain > 1e-6 && guard < 64) {
    guard += 1;
    const piece = powers.find((p) => p <= remain + 1e-6) ?? 0.125;
    pieces.push(piece);
    remain -= piece;
  }
  return pieces;
}

function durationToToken(baseToken, beat) {
  const baseBeat = 0.5;
  const ratio = Math.max(0.03125, beat / baseBeat);
  const exponent = Math.round(Math.log(ratio) / Math.log(2));
  if (exponent >= 0) {
    return `${baseToken}${"-".repeat(exponent)}`;
  }
  return `${"-".repeat(-exponent)}${baseToken}`;
}

function floorDiv(a, b) {
  let q = Math.trunc(a / b);
  const r = a % b;
  if (r !== 0 && (r < 0) !== (b < 0)) {
    q -= 1;
  }
  return q;
}

function midiToNotationBase(midi) {
  const pc = ((midi % 12) + 12) % 12;
  const octaveShift = floorDiv(midi - 60, 12);
  const core = (() => {
    switch (pc) {
      case 0: return "1";
      case 1: return "#1";
      case 2: return "2";
      case 3: return "b3";
      case 4: return "3";
      case 5: return "4";
      case 6: return "#4";
      case 7: return "5";
      case 8: return "b6";
      case 9: return "6";
      case 10: return "b7";
      default: return "7";
    }
  })();
  const octave = octaveShift > 0
    ? "^".repeat(octaveShift)
    : "_".repeat(Math.abs(Math.min(0, octaveShift)));
  return `${core}${octave}`;
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function medianSmooth(input, radius) {
  return input.map((value, idx) => {
    if (value == null) return null;
    const start = Math.max(0, idx - radius);
    const end = Math.min(input.length - 1, idx + radius);
    const window = [];
    for (let i = start; i <= end; i += 1) {
      if (input[i] != null) {
        window.push(input[i]);
      }
    }
    return median(window) ?? value;
  });
}

function downsampleWaveform(samples, sampleRate, targetPoints = 1400) {
  const points = [];
  if (!samples.length) return points;
  const hop = Math.max(1, Math.floor(samples.length / targetPoints));

  for (let i = 0; i < samples.length; i += hop) {
    const end = Math.min(samples.length, i + hop);
    let peak = 0;
    for (let j = i; j < end; j += 1) {
      const amp = Math.abs(samples[j]);
      if (amp > peak) peak = amp;
    }
    points.push({ t: i / sampleRate, amp: peak });
  }
  return points;
}

function buildSegments(framePitches, hopSize, sampleRate) {
  const segments = [];
  let i = 0;

  while (i < framePitches.length) {
    const current = framePitches[i];
    if (current == null) {
      i += 1;
      continue;
    }

    const start = i;
    const votes = [current];
    i += 1;

    while (i < framePitches.length) {
      const next = framePitches[i];
      if (next == null) break;
      const pivot = votes[votes.length - 1];
      if (Math.abs(next - pivot) <= 1) {
        votes.push(next);
        i += 1;
      } else {
        break;
      }
    }

    const durationFrames = i - start;
    if (durationFrames < 3) continue;

    const midi = Math.round(votes.reduce((a, b) => a + b, 0) / votes.length);
    segments.push({
      midi,
      startSec: (start * hopSize) / sampleRate,
      endSec: (i * hopSize) / sampleRate,
    });
  }

  return segments;
}

function isRestToken(token) {
  return /^-*0-*$/.test(token);
}

function trimEdgeRests(tokens) {
  const out = [...tokens];
  while (out.length && isRestToken(out[0])) {
    out.shift();
  }
  while (out.length && isRestToken(out[out.length - 1])) {
    out.pop();
  }
  return out;
}

export function runYinTranscription(wavFilePath, options = {}) {
  const bpm = Number(options.bpm ?? 96);
  const boundedBpm = Math.max(40, Math.min(220, Number.isFinite(bpm) ? bpm : 96));
  const effectiveTransposeSemitone = Number(options.effectiveTransposeSemitone ?? 0);
  const maxDurationSec = Number(options.maxDurationSec ?? 15);
  const frameSize = Number(options.frameSize ?? 2048);
  const hopSize = Number(options.hopSize ?? 128);
  const rmsGate = Number(options.rmsGate ?? 0.010);
  const yinThreshold = Number(options.yinThreshold ?? 0.12);

  const wav = decodePcmWav(wavFilePath);
  const maxSamples = Math.floor(wav.sampleRate * maxDurationSec);
  const samples = wav.samples.length > maxSamples ? wav.samples.slice(0, maxSamples) : wav.samples;

  if (samples.length < frameSize) {
    throw new Error("Recording is too short to transcribe.");
  }

  const rawPitchMidi = [];
  const rawPitchPoints = [];

  for (let start = 0; start + frameSize <= samples.length; start += hopSize) {
    const frame = samples.subarray(start, start + frameSize);
    const rms = computeRms(frame);
    let midi = null;
    if (rms >= rmsGate) {
      const hz = detectYinPitchHz(frame, wav.sampleRate, { threshold: yinThreshold });
      if (hz != null) {
        midi = Math.round(hzToMidi(hz));
      }
    }
    rawPitchMidi.push(midi);
    rawPitchPoints.push({ t: start / wav.sampleRate, midi });
  }

  const smoothPitchMidi = medianSmooth(rawPitchMidi, 2);
  const smoothPitchPoints = smoothPitchMidi.map((midi, index) => ({
    t: (index * hopSize) / wav.sampleRate,
    midi,
  }));

  const segments = buildSegments(smoothPitchMidi, hopSize, wav.sampleRate);

  const beatsPerSecond = boundedBpm / 60;
  const quantizeStepBeat = 0.25;
  const notationTokens = [];
  const detailSegments = [];
  let cursorBeat = 0;

  for (const segment of segments) {
    const startBeatRaw = segment.startSec * beatsPerSecond;
    const endBeatRaw = segment.endSec * beatsPerSecond;
    const startBeat = Math.max(cursorBeat, quantize(startBeatRaw, quantizeStepBeat));
    let endBeat = Math.max(startBeat + quantizeStepBeat, quantize(endBeatRaw, quantizeStepBeat));
    if (endBeat <= startBeat) {
      endBeat = startBeat + quantizeStepBeat;
    }

    const gapBeat = Math.max(0, startBeat - cursorBeat);
    if (gapBeat > 1e-6) {
      const restParts = splitDuration(gapBeat);
      for (const part of restParts) {
        notationTokens.push(durationToToken("0", part));
      }
    }

    const durationBeat = Math.max(quantizeStepBeat, endBeat - startBeat);
    const mappedMidi = segment.midi - effectiveTransposeSemitone;
    const noteBase = midiToNotationBase(mappedMidi);
    const parts = splitDuration(durationBeat);
    const segmentTokens = parts.map((part) => durationToToken(noteBase, part));
    if (segmentTokens.length) {
      notationTokens.push(segmentTokens.join(" + "));
    }

    detailSegments.push({
      ...segment,
      mappedMidi,
      noteBase,
      quantizedStartBeat: startBeat,
      quantizedEndBeat: endBeat,
      durationBeat,
      token: segmentTokens.join(" + "),
    });

    cursorBeat = endBeat;
  }

  const trimmedTokens = trimEdgeRests(notationTokens);
  const notationText = trimmedTokens.join(" ").trim();

  return {
    params: {
      bpm: boundedBpm,
      effectiveTransposeSemitone,
      frameSize,
      hopSize,
      rmsGate,
      yinThreshold,
      maxDurationSec,
    },
    recognition: {
      notationText,
      noteCount: detailSegments.length,
      tokenCount: trimmedTokens.length,
      tokens: trimmedTokens,
    },
    visualization: {
      durationSec: samples.length / wav.sampleRate,
      sampleRate: wav.sampleRate,
      waveform: downsampleWaveform(samples, wav.sampleRate),
      rawPitch: rawPitchPoints,
      smoothPitch: smoothPitchPoints,
      segments: detailSegments,
      stats: {
        totalFrames: rawPitchMidi.length,
        voicedFrames: rawPitchMidi.filter((v) => v != null).length,
      },
    },
  };
}
