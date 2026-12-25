import { YIN } from "pitchfinder";
import { durationToken, midiToToken, splitDuration } from "./notation";

export function transcribePcm(
  samples: Float32Array,
  sampleRate: number,
  bpm: number,
  transpose: number,
): { notation: string; noteCount: number } {
  const frameSize = 2048,
    hop = 256;
  const detect = YIN({
    sampleRate,
    threshold: 0.15,
    probabilityThreshold: 0.85,
  });
  const pitches: Array<number | null> = [];
  for (let start = 0; start + frameSize <= samples.length; start += hop) {
    const frame = samples.subarray(start, start + frameSize);
    let energy = 0;
    for (const value of frame) energy += value * value;
    const hz = Math.sqrt(energy / frameSize) < 0.012 ? null : detect(frame);
    pitches.push(
      hz && hz > 65 && hz < 1400
        ? Math.round(69 + 12 * Math.log2(hz / 440))
        : null,
    );
  }
  const smoothed = pitches.map((pitch, i) => {
    if (pitch === null) return null;
    const window = pitches
      .slice(Math.max(0, i - 2), i + 3)
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);
    return window[Math.floor(window.length / 2)];
  });
  const events: Array<{ midi: number; start: number; end: number }> = [];
  for (let i = 0; i < smoothed.length; ) {
    const pitch = smoothed[i];
    if (pitch === null) {
      i++;
      continue;
    }
    const start = i,
      votes = [pitch];
    i++;
    while (
      i < smoothed.length &&
      smoothed[i] !== null &&
      Math.abs(smoothed[i]! - votes[votes.length - 1]) <= 1
    ) {
      votes.push(smoothed[i]!);
      i++;
    }
    if (i - start >= 3)
      events.push({
        midi: Math.round(votes.reduce((sum, v) => sum + v, 0) / votes.length),
        start: (start * hop) / sampleRate,
        end: (i * hop) / sampleRate,
      });
  }
  let cursor = 0;
  const tokens: string[] = [];
  const quantize = (sec: number) => Math.round((sec * bpm) / 60 / 0.25) * 0.25;
  events.forEach((event) => {
    const start = Math.max(cursor, quantize(event.start));
    const end = Math.max(start + 0.25, quantize(event.end));
    if (tokens.length && start > cursor)
      tokens.push(
        ...splitDuration(start - cursor).map((d) => durationToken("0", d)),
      );
    tokens.push(
      splitDuration(end - start)
        .map((d) => durationToken(midiToToken(event.midi - transpose), d))
        .join(" + "),
    );
    cursor = end;
  });
  if (!tokens.length)
    throw new Error("没有识别到稳定旋律，请靠近麦克风单声部哼唱");
  return { notation: tokens.join(" "), noteCount: events.length };
}
