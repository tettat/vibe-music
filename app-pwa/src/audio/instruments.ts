import { type InstrumentId, type Track } from "../domain/model";

export const MELODIC_INSTRUMENTS: InstrumentId[] = [
  "piano",
  "guitar",
  "strings",
  "bass",
  "lead",
  "flute",
  "ep",
  "pad",
  "brass",
  "violin",
  "xylophone",
  "pluck",
  "synth-bass",
];
export const DRUM_INSTRUMENTS: InstrumentId[] = [
  "drum",
  "electronic",
  "tight",
  "lofi",
];
export const GM_PROGRAMS = [0, 24, 48, 33, 80, 73, 4, 89, 61, 40, 13, 45, 38];
export const drumPresetLabel = (track: Track) =>
  track.instrument === "tight" && track.instrumentEngine === "sampled"
    ? "Trap 鼓组"
    : undefined;
export const gmProgram = (track: Track) =>
  track.type === "drum"
    ? ({
        drum: 0,
        electronic: 24,
        tight: track.instrumentEngine === "sampled" ? 25 : 16,
        lofi: track.instrumentEngine === "sampled" ? 1 : 25,
      }[track.instrument as "drum" | "electronic" | "tight" | "lofi"] ?? 0)
    : (GM_PROGRAMS[MELODIC_INSTRUMENTS.indexOf(track.instrument)] ?? 0);
export const randomSigned = (seed: number, salt: number) => {
  const value = Math.sin(seed * 12.9898 + salt * 78.233) * 43758.5453;
  return (value - Math.floor(value)) * 2 - 1;
};
export const frequencyFor = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

const harmonics: Record<string, number[]> = {
  piano: [0.78, 0.32, 0.16],
  guitar: [0.84, 0.24, 0, 0, 0.12],
  strings: [0.62, 0.28, 0.22],
  bass: [0.9, 0.15],
  lead: [0.7, 0.28, 0, 0.2],
  flute: [0.9, 0.12],
  ep: [0.74, 0.34, 0.2],
  pad: [0.5, 0.35, 0.25],
  brass: [0.68, 0.38, 0.26],
  violin: [0.66, 0.34, 0, 0.17],
  xylophone: [0.72, 0, 0.4, 0, 0.2],
  pluck: [0.8, 0.3],
  "synth-bass": [0.9, 0.22],
};
export function periodicWave(
  context: BaseAudioContext,
  instrument: InstrumentId,
) {
  const partials = harmonics[instrument] ?? harmonics.piano;
  return context.createPeriodicWave(
    new Float32Array(partials.length + 1),
    Float32Array.from([0, ...partials]),
  );
}

// Native SAMPLED presets are procedural samples, not a downloaded soundfont.
export function createInstrumentSample(
  context: BaseAudioContext,
  instrument: InstrumentId,
) {
  const sustained = ["pad", "strings", "violin"].includes(instrument);
  const duration =
    instrument === "pad"
      ? 2.4
      : sustained
        ? 2
        : instrument === "brass"
          ? 1.6
          : 1.2;
  const root = ["bass", "synth-bass"].includes(instrument) ? 40 : 60;
  const buffer = context.createBuffer(
    1,
    Math.floor(context.sampleRate * duration),
    context.sampleRate,
  );
  const data = buffer.getChannelData(0);
  const partials = harmonics[instrument] ?? harmonics.piano;
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / context.sampleRate,
      phase = Math.PI * 2 * frequencyFor(root) * t;
    let value = 0;
    partials.forEach((gain, h) => {
      value +=
        gain *
        Math.sin(phase * (h + 1 + (instrument === "piano" ? h * 0.01 : 0)));
    });
    if (instrument === "bass" || instrument === "synth-bass")
      value += 0.72 * Math.sin(phase * 0.5);
    if (["flute", "pluck"].includes(instrument))
      value += randomSigned(i, 0.7) * 0.05;
    const envelope = sustained
      ? Math.min(1, t / 0.2) * (1 - (t / duration) * 0.35)
      : Math.min(1, t / 0.04) * Math.exp(-t * 2.6);
    data[i] = value * envelope;
    peak = Math.max(peak, Math.abs(data[i]));
  }
  if (peak) for (let i = 0; i < data.length; i++) data[i] /= peak;
  return { buffer, root, loopStart: duration * 0.35, loopEnd: duration * 0.9 };
}

// Port of native drumWaveSample: synth has no sample profile, sampled
// electronic/Trap use DRUM_ELECTRO. Every GM drum piece has its own envelope.
export function drumWaveSample(
  midi: number,
  t: number,
  index: number,
  electro: boolean,
) {
  if (t < 0) return 0;
  const noise = randomSigned(index, midi + 0.37);
  const sin = (hz: number) => Math.sin(2 * Math.PI * hz * t);
  const decay = (rate: number) => Math.exp(-t * rate);
  const metal = (a: number, b: number, c: number, gb: number, gc: number) =>
    (sin(a) + gb * sin(b) + gc * sin(c)) / (1 + gb + gc);
  let value: number;
  if ([35, 36].includes(midi)) {
    const sweep = (electro ? 190 : 150) * decay(28) + (electro ? 58 : 48);
    value =
      sin(sweep) * decay(8.5) + noise * decay(120) * (electro ? 0.22 : 0.14);
  } else if ([37, 38, 40].includes(midi)) {
    value =
      noise * 0.82 * decay(electro ? 18 : 14) +
      (sin(electro ? 240 : 180) * decay(24) * 0.14 + noise * 0.15) * decay(90);
  } else if (midi === 39) {
    const burst = (offset: number) => Math.exp(-(((t - offset) * 90) ** 2));
    value =
      noise * (burst(0) + 0.9 * burst(0.02) + 0.75 * burst(0.04)) * decay(9);
  } else if ([41, 43, 45, 47, 48, 50].includes(midi)) {
    const base = Math.max(70, Math.min(240, frequencyFor(midi)));
    value =
      sin(base + (electro ? 44 : 26) * decay(16)) * decay(7.2) +
      noise * decay(35) * 0.18;
  } else if ([42, 44].includes(midi)) {
    value =
      (noise * 0.7 + metal(6200, 8400, 10200, 0.7, 0.45) * 0.3) *
      decay(electro ? 58 : 46);
  } else if (midi === 46) {
    value =
      (noise * 0.68 + metal(5300, 7600, 9700, 0.8, 0.5) * 0.32) *
      decay(electro ? 16 : 12);
  } else {
    value =
      (noise * 0.62 + metal(4200, 6400, 9100, 0.8, 0.55) * 0.38) *
      decay([51, 53, 59].includes(midi) ? 7.5 : 11);
  }
  return Math.max(-1, Math.min(1, value));
}

export function createDrumSample(
  context: BaseAudioContext,
  midi: number,
  instrument: InstrumentId,
  engine: Track["instrumentEngine"] = "synth",
) {
  const sampled = engine === "sampled";
  const electro = sampled && ["electronic", "tight"].includes(instrument);
  const release =
    instrument === "tight"
      ? sampled
        ? 0.024
        : 0.012
      : instrument === "lofi"
        ? sampled
          ? 0.07
          : 0.06
        : instrument === "electronic"
          ? sampled
            ? 0.035
            : 0.018
          : sampled
            ? 0.05
            : 0.035;
  const duration = [42, 44].includes(midi) ? 0.16 : 0.6;
  const buffer = context.createBuffer(
    1,
    Math.ceil(duration * context.sampleRate),
    context.sampleRate,
  );
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const t = i / context.sampleRate;
    const attack = Math.min(1, t / (instrument === "lofi" ? 0.002 : 0.001));
    const tail = Math.min(1, (duration - t) / release);
    data[i] = drumWaveSample(midi, t, i, electro) * attack * tail;
  }
  return buffer;
}
