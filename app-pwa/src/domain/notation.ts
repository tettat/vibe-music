import {
  KEY_OFFSETS,
  type CompiledNote,
  type Diagnostic,
  type ParsedEvent,
  type PitchSpec,
  type Project,
  type RenderPlan,
  type Section,
  type Track,
  type TrackAnalysis,
} from "./model";
import { clamp, syncActiveSection } from "./project";

export const DYNAMIC_LEVELS: Record<string, number> = {
  ppp: 28,
  pp: 40,
  p: 52,
  mp: 68,
  mf: 84,
  f: 100,
  ff: 114,
  fff: 124,
};
export const SCALE = [0, 2, 4, 5, 7, 9, 11];
const DRUM_MIDI = [
  [35, 36, 41],
  [37, 38, 40],
  [44, 42, 46],
  [42, 46, 55],
  [37, 39, 57],
  [43, 45, 47],
  [49, 51, 57],
];
export const DRUM_LABELS = [
  "底鼓",
  "军鼓",
  "闭镲",
  "开镲",
  "拍手",
  "通鼓",
  "叮叮镲",
];
export interface RawEvent {
  startUnit: number;
  durationUnit: number;
  pitches: PitchSpec[];
  source: string;
  sourceStart: number;
  sourceEnd: number;
  tieGroupId?: string;
}
interface DynamicMark {
  startUnit: number;
  token: string;
}
export interface ParseResult {
  events: RawEvent[];
  dynamicMarks: DynamicMark[];
  diagnostics: Diagnostic[];
  durationUnit: number;
}

// Port of core/notation/NotationParser.kt, retaining exact source ranges for bubble edits.
export function parseNotation(source: string): ParseResult {
  let index = 0,
    tieCounter = 0;
  const diagnostics: Diagnostic[] = [];
  const report = (
    message: string,
    position = index,
    severity: Diagnostic["severity"] = "error",
  ) => {
    if (diagnostics.length < 100)
      diagnostics.push({ message, position, severity });
  };
  const whitespace = () => {
    while (/\s/.test(source[index] ?? "")) index++;
  };
  const dashes = () => {
    const start = index;
    while (source[index] === "-") index++;
    const count = index - start;
    if (count > 10) report("时值超出支持范围", start);
    return Math.min(count, 10);
  };
  const atomic = (allowDuration: boolean): RawEvent => {
    const start = index;
    const prefix = allowDuration ? dashes() : 0;
    let accidentalSemitone = 0;
    if (
      source[index] === "#" ||
      source[index] === "b" ||
      source[index] === "n"
    ) {
      accidentalSemitone =
        source[index] === "#" ? 1 : source[index] === "b" ? -1 : 0;
      index++;
    }
    const character = source[index];
    let degree = 0,
      octaveShift = 0;
    if (character && /[0-7]/.test(character)) {
      degree = Number(character);
      index++;
    } else {
      report(
        character ? `非法音级 '${character}'` : "音符 token 不完整",
        index,
      );
      if (index < source.length) index++;
      return {
        startUnit: 0,
        durationUnit: 1,
        pitches: [],
        source: source.slice(start, index),
        sourceStart: start,
        sourceEnd: index,
      };
    }
    while (source[index] === "^" || source[index] === "_") {
      octaveShift += source[index] === "^" ? 1 : -1;
      index++;
    }
    const suffix = allowDuration ? dashes() : 0;
    return {
      startUnit: 0,
      durationUnit: 2 ** (suffix - prefix),
      pitches: degree ? [{ degree, accidentalSemitone, octaveShift }] : [],
      source: source.slice(start, index),
      sourceStart: start,
      sourceEnd: index,
    };
  };
  const sequence = (stop?: string, depth = 0): ParseResult => {
    const events: RawEvent[] = [],
      dynamicMarks: DynamicMark[] = [];
    let timeline = 0;
    while (index < source.length) {
      whitespace();
      if (index >= source.length) break;
      if (source[index] === stop) {
        index++;
        return { events, dynamicMarks, diagnostics, durationUnit: timeline };
      }
      const start = index;
      if (source[index] === "(") {
        index++;
        if (depth >= 32) {
          report("分组嵌套过深", start);
          continue;
        }
        const inner = sequence(")", depth + 1);
        events.push(
          ...inner.events.map((e) => ({
            ...e,
            startUnit: e.startUnit + timeline,
          })),
        );
        dynamicMarks.push(
          ...inner.dynamicMarks.map((m) => ({
            ...m,
            startUnit: m.startUnit + timeline,
          })),
        );
        if (inner.durationUnit === 0)
          report("空分组不会产生声音", start, "warning");
        timeline += inner.durationUnit;
      } else if (source[index] === ")" || source[index] === "]") {
        report(`存在多余的 '${source[index]}'`);
        index++;
      } else if (/[pPmMfF<>!]/.test(source[index])) {
        while (index < source.length && !/[\s()[\]]/.test(source[index]))
          index++;
        const token = source.slice(start, index).toLowerCase();
        if (
          Object.prototype.hasOwnProperty.call(DYNAMIC_LEVELS, token) ||
          ["<<", ">>", "!<", "!>"].includes(token)
        )
          dynamicMarks.push({ startUnit: timeline, token });
        else report(`非法力度记号 '${token}'`, start);
      } else {
        const prefix = dashes();
        if (source[index] === "[") {
          index++;
          const pitches: PitchSpec[] = [];
          while (index < source.length && source[index] !== "]") {
            whitespace();
            if (index >= source.length || source[index] === "]") break;
            const item = atomic(false);
            if (!item.pitches.length)
              report("和弦中不允许休止符或无效音符", item.sourceStart);
            pitches.push(...item.pitches);
          }
          if (source[index] === "]") index++;
          else report("和弦缺少 ']'", start);
          const durationUnit = 2 ** (dashes() - prefix);
          if (pitches.length)
            events.push({
              startUnit: timeline,
              durationUnit,
              pitches,
              source: source.slice(start, index),
              sourceStart: start,
              sourceEnd: index,
            });
          else report("空和弦已忽略", start, "warning");
          timeline += durationUnit;
        } else {
          index = start;
          const tied: RawEvent[] = [atomic(true)];
          whitespace();
          while (source[index] === "+") {
            index++;
            whitespace();
            tied.push(atomic(true));
            whitespace();
          }
          const tieGroupId =
            tied.length > 1 ? `tie-${++tieCounter}` : undefined;
          if (tieGroupId) {
            const fingerprint = JSON.stringify(tied[0].pitches);
            tied.slice(1).forEach((e) => {
              if (
                !e.pitches.length ||
                JSON.stringify(e.pitches) !== fingerprint
              )
                report("'+' 两侧必须是同一最终音高", e.sourceStart);
            });
          }
          for (const event of tied) {
            events.push({ ...event, startUnit: timeline, tieGroupId });
            timeline += event.durationUnit;
          }
        }
      }
      if (index <= start) index++;
      if (events.length > 20000) {
        report("音符数量超过单轨上限", start);
        index = source.length;
        break;
      }
    }
    if (stop) report(`缺少结束符 '${stop}'`);
    return { events, dynamicMarks, diagnostics, durationUnit: timeline };
  };
  return sequence();
}

export function velocityAt(
  unit: number,
  parsed: ParseResult,
  defaultVelocity = 92,
): number {
  const levelAt = (time: number) =>
    [...parsed.dynamicMarks]
      .reverse()
      .find((m) => m.startUnit <= time && DYNAMIC_LEVELS[m.token])?.token;
  const level = (time: number) =>
    DYNAMIC_LEVELS[levelAt(time) ?? ""] ?? defaultVelocity;
  let velocity = level(unit);
  parsed.dynamicMarks.forEach((mark, index) => {
    if (mark.token !== "<<" && mark.token !== ">>") return;
    const stop = parsed.dynamicMarks
      .slice(index + 1)
      .find(
        (m) =>
          m.token === (mark.token === "<<" ? "!<" : "!>") ||
          DYNAMIC_LEVELS[m.token] ||
          m.token === "<<" ||
          m.token === ">>",
      );
    const end = stop?.startUnit ?? parsed.durationUnit;
    if (unit < mark.startUnit || unit >= end || end <= mark.startUnit) return;
    const startVelocity = level(mark.startUnit);
    const endVelocity =
      stop && DYNAMIC_LEVELS[stop.token]
        ? DYNAMIC_LEVELS[stop.token]
        : clamp(startVelocity + (mark.token === "<<" ? 24 : -24), 1, 127);
    velocity = Math.round(
      startVelocity +
        ((endVelocity - startVelocity) * (unit - mark.startUnit)) /
          (end - mark.startUnit),
    );
  });
  return clamp(velocity, 1, 127);
}

export function pitchToMidi(
  pitch: PitchSpec,
  track: Track,
  section: Pick<Section, "keySignature" | "displayTransposeSemitone">,
): number {
  if (track.type === "drum") {
    const variation = pitch.accidentalSemitone + pitch.octaveShift;
    return (
      DRUM_MIDI[pitch.degree - 1]?.[
        variation > 0 ? 2 : variation < 0 ? 0 : 1
      ] ?? 36
    );
  }
  return clamp(
    60 +
      SCALE[pitch.degree - 1] +
      pitch.accidentalSemitone +
      pitch.octaveShift * 12 +
      (section.displayTransposeSemitone ?? KEY_OFFSETS[section.keySignature]) +
      track.transposeSemitone,
    0,
    127,
  );
}

export function analyzeTrack(
  track: Track,
  section: Pick<
    Section,
    "bpm" | "keySignature" | "timeSignature" | "displayTransposeSemitone"
  >,
): TrackAnalysis {
  if (track.type === "audio")
    return {
      trackId: track.id,
      events: [],
      notes: [],
      diagnostics: [],
      durationBeat: secondsToBeats(
        Math.max(
          0,
          (track.audioClip?.startOffsetSec ?? 0) +
            (track.audioClip?.durationSec ?? 0),
        ),
        section.bpm,
      ),
    };
  const parsed = parseNotation(track.notation);
  const events: ParsedEvent[] = parsed.events.map((event, i) => {
    const notes = event.pitches.map((p) => pitchToMidi(p, track, section));
    return {
      ...event,
      id: `${track.id}-${i}`,
      trackId: track.id,
      startBeat: event.startUnit * 0.5,
      durationBeat: event.durationUnit * 0.5,
      notes,
      degree: event.pitches[0]?.degree ?? null,
      midi: notes[0] ?? null,
      velocity: velocityAt(event.startUnit, parsed),
    };
  });
  const notes: CompiledNote[] = [];
  for (const event of events)
    for (const midi of event.notes) {
      const previous = notes[notes.length - 1];
      if (
        track.type !== "drum" &&
        event.tieGroupId &&
        previous?.tieGroupId === event.tieGroupId &&
        previous.midi === midi &&
        Math.abs(previous.startBeat + previous.durationBeat - event.startBeat) <
          1e-8
      )
        previous.durationBeat += event.durationBeat;
      else
        notes.push({
          midi,
          startBeat: event.startBeat,
          durationBeat: event.durationBeat,
          velocity: event.velocity,
          tieGroupId: event.tieGroupId,
        });
    }
  const durationBeat = parsed.durationUnit * 0.5;
  const bar = barBeats(section.timeSignature);
  const remainder = durationBeat % bar;
  if (events.length && remainder > 1e-6 && bar - remainder > 1e-6)
    parsed.diagnostics.push({
      message: `末小节 ${Number(remainder.toFixed(3))} / ${bar} 拍`,
      severity: "warning",
      position: track.notation.length,
    });
  return {
    trackId: track.id,
    events,
    notes,
    diagnostics: parsed.diagnostics,
    durationBeat,
  };
}

export function analyzeProject(project: Project): RenderPlan {
  const synced = syncActiveSection(project);
  let startSecond = 0,
    startBeat = 0;
  const sections = synced.sections.map((section) => {
    const analyses = section.tracks.map((track) =>
      analyzeTrack(track, section),
    );
    const durationBeat = Math.max(
      barBeats(section.timeSignature),
      ...analyses.map((a) => a.durationBeat),
    );
    const durationSec = beatsToSeconds(durationBeat, section.bpm);
    const result = {
      section,
      analyses,
      startSecond,
      durationSec,
      durationBeat,
      startBeat,
    };
    startSecond += durationSec;
    startBeat += durationBeat;
    return result;
  });
  return {
    sections,
    analyses:
      sections.find((s) => s.section.id === project.activeSectionId)
        ?.analyses ?? [],
    totalDurationSec: startSecond,
  };
}

export const barBeats = (time: Section["timeSignature"]) =>
  (time.numerator * 4) / time.denominator;
export const beatsToSeconds = (beats: number, bpm: number) =>
  (beats * 60) / clamp(bpm, 40, 220);
export const secondsToBeats = (seconds: number, bpm: number) =>
  (seconds * clamp(bpm, 40, 220)) / 60;
export const tokenize = (input: string) =>
  parseNotation(input).events.map((e) => e.source);
export const isAtomicToken = (source: string) =>
  /^-*[#bn]?[1-7][_^]*-*$/.test(source);
export function midiToToken(midi: number): string {
  const pitch = Math.round(midi) - 60,
    octave = Math.floor(pitch / 12),
    semitone = ((pitch % 12) + 12) % 12;
  const degree = SCALE.findIndex((s) => s === semitone);
  const token =
    degree >= 0
      ? `${degree + 1}`
      : `#${SCALE.findIndex((s) => s === semitone - 1) + 1}`;
  return token + (octave < 0 ? "_" : "^").repeat(Math.abs(octave));
}
export function transposeToken(source: string, delta: number): string | null {
  if (!isAtomicToken(source)) return null;
  const event = parseNotation(source).events[0];
  const p = event.pitches[0];
  const midi = clamp(
    60 +
      SCALE[p.degree - 1] +
      p.accidentalSemitone +
      p.octaveShift * 12 +
      delta,
    0,
    127,
  );
  return (
    (source.match(/^-*/)?.[0] ?? "") +
    midiToToken(midi) +
    (source.match(/-*$/)?.[0] ?? "")
  );
}
export function durationToken(base: string, beats: number): string {
  const exponent = Math.round(Math.log2(beats / 0.5));
  return (
    "-".repeat(Math.max(0, -exponent)) +
    base +
    "-".repeat(Math.max(0, exponent))
  );
}
export function splitDuration(beats: number): number[] {
  const result: number[] = [];
  for (const value of [8, 4, 2, 1, 0.5, 0.25, 0.125, 0.0625]) {
    while (beats >= value - 1e-7 && result.length < 128) {
      result.push(value);
      beats -= value;
    }
  }
  return result;
}
