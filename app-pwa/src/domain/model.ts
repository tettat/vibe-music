export type TrackType = "melody" | "chord" | "drum" | "audio";

export type InstrumentId =
  | "piano"
  | "guitar"
  | "strings"
  | "bass"
  | "lead"
  | "pad"
  | "flute"
  | "ep"
  | "brass"
  | "violin"
  | "xylophone"
  | "pluck"
  | "synth-bass"
  | "drum"
  | "electronic"
  | "tight"
  | "lofi";

export interface TimeSignature {
  numerator: number;
  denominator: number;
}

export interface AudioClipMeta {
  id: string;
  fileName: string;
  mimeType: string;
  durationSec: number;
  startOffsetSec: number;
  waveform: number[];
  sampleRate?: number;
}

export interface Track {
  id: string;
  name: string;
  type: TrackType;
  notation: string;
  instrument: InstrumentId;
  instrumentEngine: "synth" | "sampled";
  volume: number;
  pan: number;
  mute: boolean;
  solo: boolean;
  transposeSemitone: number;
  humanize: number;
  humanizeEnabled: boolean;
  audioClip?: AudioClipMeta;
}

export interface Project {
  id: string;
  name: string;
  version: number;
  bpm: number;
  timeSignature: TimeSignature;
  keySignature: KeySignatureId;
  /** Native key mapping; absent in older PWA projects. */
  displayTransposeSemitone?: number;
  tracks: Track[];
  activeTrackId: string;
  updatedAt: number;
  schemaVersion: 2;
  sections: Section[];
  activeSectionId: string;
  savedAt?: number;
}

export interface Section {
  id: string;
  name: string;
  bpm: number;
  timeSignature: TimeSignature;
  keySignature: KeySignatureId;
  /** Native key mapping; absent in older PWA projects. */
  displayTransposeSemitone?: number;
  tracks: Track[];
}

export type KeySignatureId =
  | "C"
  | "Db"
  | "D"
  | "Eb"
  | "E"
  | "F"
  | "Gb"
  | "G"
  | "Ab"
  | "A"
  | "Bb"
  | "B";

export interface ParsedEvent {
  id: string;
  trackId: string;
  source: string;
  startBeat: number;
  durationBeat: number;
  midi: number | null;
  degree: number | null;
  velocity: number;
  notes: number[];
  sourceStart: number;
  sourceEnd: number;
  tieGroupId?: string;
  pitches: PitchSpec[];
}

export interface PitchSpec {
  degree: number;
  accidentalSemitone: number;
  octaveShift: number;
}
export interface Diagnostic {
  message: string;
  position: number;
  severity: "error" | "warning";
}
export interface CompiledNote {
  midi: number;
  startBeat: number;
  durationBeat: number;
  velocity: number;
  tieGroupId?: string;
}

export interface TrackAnalysis {
  trackId: string;
  events: ParsedEvent[];
  diagnostics: Diagnostic[];
  durationBeat: number;
  notes: CompiledNote[];
}

export interface RenderPlan {
  analyses: TrackAnalysis[];
  totalDurationSec: number;
  sections: SectionPlan[];
}

export interface SectionPlan {
  section: Section;
  analyses: TrackAnalysis[];
  startSecond: number;
  durationSec: number;
  durationBeat: number;
  startBeat: number;
}

export const KEY_SIGNATURES: KeySignatureId[] = [
  "C",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "Gb",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
];

export const KEY_OFFSETS: Record<KeySignatureId, number> = {
  C: 0,
  Db: 1,
  D: 2,
  Eb: 3,
  E: 4,
  F: 5,
  Gb: 6,
  G: 7,
  Ab: 8,
  A: 9,
  Bb: 10,
  B: 11,
};

export const INSTRUMENT_LABELS: Record<InstrumentId, string> = {
  piano: "钢琴",
  guitar: "吉他",
  strings: "弦乐",
  bass: "贝斯",
  lead: "主音",
  pad: "Pad",
  drum: "鼓组",
  flute: "长笛",
  ep: "电钢琴",
  brass: "铜管",
  violin: "小提琴",
  xylophone: "木琴",
  pluck: "拨弦",
  "synth-bass": "合成贝斯",
  electronic: "电子鼓",
  tight: "紧凑 / Trap 鼓",
  lofi: "LoFi 鼓",
};

export const TRACK_TYPE_LABELS: Record<TrackType, string> = {
  melody: "旋律",
  chord: "和弦",
  drum: "鼓组",
  audio: "音频",
};
