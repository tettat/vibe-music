import {
  KEY_SIGNATURES,
  TRACK_TYPE_LABELS,
  type AudioClipMeta,
  type InstrumentId,
  type Project,
  type Section,
  type Track,
  type TrackType,
} from "./model";

export const uid = () =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now()}-${Math.random().toString(16).slice(2)}`;
export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));

export function createTrack(
  type: TrackType,
  name: string,
  _index = 0,
  clip?: AudioClipMeta,
): Track {
  return {
    id: uid(),
    name,
    type,
    notation:
      type === "audio"
        ? ""
        : type === "drum"
          ? "[1 3] [2 3] [1 3] [2 3] [1 3] [2 3] [1 3] [2 3]"
          : "1 0 1 0",
    instrument: type === "drum" ? "drum" : "piano",
    instrumentEngine: "synth",
    volume: 0.85,
    pan: 0,
    mute: false,
    solo: false,
    transposeSemitone: 0,
    humanize: 0.35,
    humanizeEnabled: false,
    audioClip: clip,
  };
}

export function createDefaultProject(): Project {
  const melody = {
    ...createTrack("melody", "主旋律"),
    notation: "1 2 3- 5 6 5- 3 2 1--",
  };
  const chords = {
    ...createTrack("chord", "和声伴奏"),
    notation: "[1 3 5]- [4 6 1^]- [5 7 2^]- [1 3 5]-",
  };
  const section: Section = {
    id: uid(),
    name: "片段1",
    bpm: 96,
    timeSignature: { numerator: 4, denominator: 4 },
    keySignature: "C",
    tracks: [melody, chords],
  };
  return {
    ...section,
    id: uid(),
    name: "未命名草稿",
    schemaVersion: 2,
    version: 0,
    activeTrackId: melody.id,
    activeSectionId: section.id,
    sections: [section],
    updatedAt: Date.now(),
  };
}

// Active-section mirrors preserve first-version drafts and match the native project model.
export function syncActiveSection(project: Project): Project {
  return {
    ...project,
    sections: project.sections.map((section) =>
      section.id === project.activeSectionId
        ? {
            ...section,
            tracks: project.tracks,
            bpm: project.bpm,
            keySignature: project.keySignature,
            displayTransposeSemitone: project.displayTransposeSemitone,
            timeSignature: project.timeSignature,
          }
        : section,
    ),
  };
}

export function selectSection(project: Project, id: string): Project {
  const synced = syncActiveSection(project);
  const section = synced.sections.find((s) => s.id === id);
  if (!section) return project;
  return {
    ...synced,
    bpm: section.bpm,
    keySignature: section.keySignature,
    displayTransposeSemitone: section.displayTransposeSemitone,
    timeSignature: section.timeSignature,
    tracks: section.tracks,
    activeSectionId: id,
    activeTrackId: section.tracks.some((t) => t.id === project.activeTrackId)
      ? project.activeTrackId
      : (section.tracks[0]?.id ?? ""),
  };
}

export function addSection(project: Project): Project {
  const synced = syncActiveSection(project);
  const index = synced.sections.findIndex(
    (s) => s.id === synced.activeSectionId,
  );
  const source = synced.sections[index];
  let number = synced.sections.length + 1;
  while (synced.sections.some((s) => s.name === `片段${number}`)) number++;
  const section = {
    ...source,
    id: uid(),
    name: `片段${number}`,
    tracks: source.tracks.map((t) => ({ ...t, id: uid() })),
  };
  const sections = [...synced.sections];
  sections.splice(index + 1, 0, section);
  return touchProject(selectSection({ ...synced, sections }, section.id));
}

export function removeSection(project: Project): Project {
  if (project.sections.length <= 1) return project;
  const synced = syncActiveSection(project);
  const index = synced.sections.findIndex(
    (s) => s.id === synced.activeSectionId,
  );
  const sections = synced.sections.filter(
    (s) => s.id !== synced.activeSectionId,
  );
  return touchProject(
    selectSection({ ...synced, sections }, sections[Math.max(0, index - 1)].id),
  );
}

export function duplicateProject(project: Project, name: string): Project {
  return {
    ...syncActiveSection(project),
    id: uid(),
    name: name.trim() || "未命名工程",
    version: 0,
    savedAt: undefined,
    updatedAt: Date.now(),
  };
}

export const touchProject = (project: Project): Project =>
  syncActiveSection({ ...project, updatedAt: Date.now() });

const instruments: InstrumentId[] = [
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
type RecordValue = Record<string, unknown>;
const record = (value: unknown): RecordValue =>
  value && typeof value === "object" ? (value as RecordValue) : {};
const numeric = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;
const string = (value: unknown, fallback: string) =>
  typeof value === "string" ? value : fallback;

export function normalizeProject(input: unknown): Project {
  const raw = record(input);
  if (!Array.isArray(raw.tracks) && !Array.isArray(raw.sections))
    throw new Error("不是有效的 Vibe Music 工程");
  const normalizeSection = (value: unknown, index: number): Section => {
    const s = record(value);
    const time = record(s.timeSignature);
    const key = string(s.keySignature, "C")
      .replace("DB", "Db")
      .replace("EB", "Eb")
      .replace("GB", "Gb")
      .replace("AB", "Ab")
      .replace("BB", "Bb");
    const tracks = (Array.isArray(s.tracks) ? s.tracks : [])
      .slice(0, 64)
      .map((value): Track => {
        const t = record(value);
        const typeText = string(t.type, "melody").toLowerCase();
        const type: TrackType = Object.hasOwn(TRACK_TYPE_LABELS, typeText)
          ? (typeText as TrackType)
          : "melody";
        const base = createTrack(type, string(t.name, TRACK_TYPE_LABELS[type]));
        const instrumentNumber = numeric(t.instrument, 0);
        const instrument =
          typeof t.instrument === "number"
            ? type === "drum"
              ? (["drum", "electronic", "tight", "lofi"][
                  (instrumentNumber - 128) % 100
                ] ?? "drum")
              : (instruments[instrumentNumber % 200] ?? "piano")
            : string(t.instrument, base.instrument);
        const c = record(t.audioClip);
        const durationSec = Math.max(0, numeric(c.durationSec, 0));
        return {
          ...base,
          id: string(t.id, uid()),
          notation: string(
            t.notation,
            string(record(t.notationBlock).rawText, ""),
          ).slice(0, 200000),
          instrument: (instruments.includes(instrument as InstrumentId) ||
          ["drum", "electronic", "tight", "lofi"].includes(instrument)
            ? instrument
            : base.instrument) as InstrumentId,
          instrumentEngine:
            string(t.instrumentEngine, "synth").toLowerCase() === "sampled"
              ? "sampled"
              : "synth",
          volume: clamp(numeric(t.volume, 0.85), 0, 1),
          pan: clamp(numeric(t.pan, 0), -1, 1),
          mute: t.mute === true,
          solo: t.solo === true,
          transposeSemitone: clamp(
            numeric(
              t.transposeSemitone,
              numeric(t.relativeTransposeSemitone, 0),
            ),
            -24,
            24,
          ),
          humanize: clamp(
            numeric(t.humanize, numeric(t.humanizeAmount, 0.35)),
            0,
            1,
          ),
          humanizeEnabled:
            t.humanizeEnabled === true ||
            (raw.schemaVersion !== 2 && numeric(t.humanize, 0) > 0),
          audioClip:
            typeof c.fileName === "string"
              ? {
                  id: string(c.id, c.fileName),
                  fileName: c.fileName,
                  mimeType: string(c.mimeType, "audio/wav"),
                  durationSec,
                  startOffsetSec: clamp(
                    numeric(c.startOffsetSec, 0),
                    -durationSec,
                    3600,
                  ),
                  waveform: Array.isArray(c.waveform)
                    ? c.waveform
                        .slice(0, 200)
                        .map((v) => clamp(numeric(v, 0), 0, 1))
                    : [],
                  sampleRate: numeric(c.sampleRate, 44100),
                }
              : undefined,
        };
      });
    return {
      id: string(s.id, uid()),
      name: string(s.name, `片段${index + 1}`),
      bpm: clamp(numeric(s.bpm, 96), 40, 220),
      displayTransposeSemitone:
        typeof s.displayTransposeSemitone === "number" &&
        Number.isFinite(s.displayTransposeSemitone)
          ? Math.round(clamp(s.displayTransposeSemitone, -48, 48))
          : undefined,
      keySignature: KEY_SIGNATURES.includes(key as Section["keySignature"])
        ? (key as Section["keySignature"])
        : "C",
      timeSignature: {
        numerator: Math.round(clamp(numeric(time.numerator, 4), 1, 12)),
        denominator: [2, 4, 8, 16].includes(numeric(time.denominator, 4))
          ? numeric(time.denominator, 4)
          : 4,
      },
      tracks,
    };
  };
  const sections =
    Array.isArray(raw.sections) && raw.sections.length
      ? raw.sections.slice(0, 100).map(normalizeSection)
      : [normalizeSection({ ...raw, id: uid(), name: "片段1" }, 0)];
  const section =
    sections.find((s) => s.id === raw.activeSectionId) ?? sections[0];
  return {
    ...section,
    schemaVersion: 2,
    id: string(raw.id, uid()),
    name: string(raw.name, "未命名工程"),
    version: numeric(raw.version, numeric(raw.saveVersion, 0)),
    updatedAt: numeric(raw.updatedAt, Date.now()),
    savedAt: typeof raw.savedAt === "number" ? raw.savedAt : undefined,
    sections,
    activeSectionId: section.id,
    activeTrackId: section.tracks.some((t) => t.id === raw.activeTrackId)
      ? (raw.activeTrackId as string)
      : (section.tracks[0]?.id ?? ""),
  };
}
