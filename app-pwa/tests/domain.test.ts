import assert from "node:assert/strict";
import test from "node:test";
import { parseMidi } from "midi-file";
import {
  analyzeProject,
  analyzeTrack,
  parseNotation,
  transposeToken,
  velocityAt,
} from "../src/domain/notation";
import {
  addSection,
  createDefaultProject,
  createTrack,
  normalizeProject,
  removeSection,
  selectSection,
  syncActiveSection,
} from "../src/domain/project";
import { generateSmartChords } from "../src/domain/smartChords";
import { transcribePcm } from "../src/domain/humming";
import { exportMidi } from "../src/audio/midi";

test("native dash/chord/accidental notation fixtures", () => {
  assert.deepEqual(
    parseNotation("--1 1 1--").events.map((e) => e.durationUnit),
    [0.25, 1, 4],
  );
  for (const [text, duration] of [
    ["[1 3 5]-", 2],
    ["-[1 b3 5]", 0.5],
    ["--[1 3 5]-", 0.5],
  ] as const) {
    const event = parseNotation(text).events[0];
    assert.equal(event.durationUnit, duration);
    assert.equal(event.pitches.length, 3);
  }
  assert.deepEqual(
    parseNotation("#1 b3 n4 5^^ 6_").events.map((e) => e.pitches[0]),
    [
      { degree: 1, accidentalSemitone: 1, octaveShift: 0 },
      { degree: 3, accidentalSemitone: -1, octaveShift: 0 },
      { degree: 4, accidentalSemitone: 0, octaveShift: 0 },
      { degree: 5, accidentalSemitone: 0, octaveShift: 2 },
      { degree: 6, accidentalSemitone: 0, octaveShift: -1 },
    ],
  );
});

test("dynamics consume no time, match native velocities and crescendo", () => {
  const p = createDefaultProject(),
    t = { ...p.tracks[0], notation: "mf 1 2 f 3 p 4" };
  assert.deepEqual(
    analyzeTrack(t, p).notes.map((n) => n.velocity),
    [84, 84, 100, 52],
  );
  const ramp = parseNotation("mp 1 << 2 3 !< 4");
  assert.deepEqual(
    ramp.events.map((e) => e.startUnit),
    [0, 1, 2, 3],
  );
  assert.deepEqual(
    ramp.events.map((e) => velocityAt(e.startUnit, ramp)),
    [68, 68, 80, 68],
  );
  assert.equal(parseNotation("mp 1 2 ff 3 << 4 !<").dynamicMarks.length, 4);
});

test("ties merge playback notes while retaining exact bubble source positions", () => {
  const project = createDefaultProject(),
    track = { ...project.tracks[0], notation: "mf (1 + 1-) [1 3 5] 1" };
  const analysis = analyzeTrack(track, project);
  assert.equal(analysis.events.length, 4);
  assert.equal(analysis.notes[0].durationBeat, 1.5);
  for (const event of analysis.events)
    assert.equal(
      track.notation.slice(event.sourceStart, event.sourceEnd),
      event.source,
    );
  assert.equal(transposeToken("--b3^-", 12), "--#2^^-");
  assert.equal(transposeToken("[1 3 5]", 1), null);
  assert.ok(
    parseNotation("1 + 2").diagnostics.some((d) =>
      d.message.includes("同一最终音高"),
    ),
  );
});

test("incomplete typing produces diagnostics without exceptions", () => {
  for (const text of [
    "-",
    "1 +",
    "[1 3 5",
    "(1 2 3",
    "##",
    "mf ",
    "<<",
    "])",
    "[---]",
    "(",
  ])
    assert.doesNotThrow(() => parseNotation(text));
  assert.ok(parseNotation("xyz").diagnostics.length);
  assert.ok(
    parseNotation("[0 3]").diagnostics.some((d) => d.severity === "error"),
  );
});

test("drum variants ignore key/track transpose; melodic notes use both", () => {
  const project = { ...createDefaultProject(), keySignature: "G" as const };
  const drum = {
    ...createTrack("drum", "鼓"),
    notation: "1 b1 #1 3 3^",
    transposeSemitone: 12,
  };
  assert.deepEqual(
    analyzeTrack(drum, project).notes.map((n) => n.midi),
    [36, 35, 41, 42, 46],
  );
  assert.equal(
    analyzeTrack(
      { ...project.tracks[0], notation: "1", transposeSemitone: 12 },
      project,
    ).notes[0].midi,
    79,
  );
});

test("sections retain independent tracks, tempo and meter across edits", () => {
  let project = createDefaultProject();
  const originalId = project.activeSectionId,
    firstTrackId = project.tracks[0].id;
  project = addSection(project);
  const nextId = project.activeSectionId;
  assert.notEqual(project.tracks[0].id, firstTrackId);
  project = syncActiveSection({
    ...project,
    bpm: 120,
    timeSignature: { numerator: 3, denominator: 4 },
    tracks: [{ ...project.tracks[0], notation: "1 2" }],
  });
  project = selectSection(project, originalId);
  assert.equal(project.bpm, 96);
  assert.equal(project.tracks.length, 2);
  assert.equal(project.tracks[0].notation, "1 2 3- 5 6 5- 3 2 1--");
  const plan = analyzeProject(project);
  assert.equal(plan.sections[1].section.id, nextId);
  assert.equal(plan.sections[1].durationSec, 1.5);
  assert.equal(plan.sections[1].startSecond, plan.sections[0].durationSec);
  assert.equal(removeSection(project).sections.length, 1);
});

test("first PWA drafts and native JSON migrate without dropping music", () => {
  const old = {
    id: "first",
    name: "Old",
    bpm: 96,
    tracks: [
      {
        id: "track",
        type: "melody",
        notation: "1 2 3-",
        instrument: "piano",
        humanize: 0.2,
      },
    ],
  };
  const migrated = normalizeProject(old);
  assert.equal(migrated.sections.length, 1);
  assert.equal(migrated.tracks[0].notation, "1 2 3-");
  assert.equal(migrated.tracks[0].humanizeEnabled, true);
  const native = normalizeProject({
    id: "native",
    saveVersion: 3,
    tracks: [
      {
        type: "MELODY",
        instrument: 202,
        instrumentEngine: "SAMPLED",
        notationBlock: { rawText: "[1 3 5]-" },
      },
    ],
    keySignature: "DB",
  });
  assert.equal(native.keySignature, "Db");
  assert.equal(native.version, 3);
  assert.equal(native.tracks[0].instrument, "strings");
  assert.equal(native.tracks[0].instrumentEngine, "sampled");
  assert.throws(() => normalizeProject({ nope: true }));
});

test("audio offsets extend a section and negative offsets trim only that section", () => {
  const project = createDefaultProject();
  project.tracks = [
    {
      ...createTrack("audio", "Vocal"),
      audioClip: {
        id: "clip",
        fileName: "v.wav",
        mimeType: "audio/wav",
        durationSec: 10,
        startOffsetSec: -2,
        waveform: [],
      },
    },
  ];
  assert.equal(analyzeProject(project).totalDurationSec, 8);
  project.tracks[0].audioClip!.startOffsetSec = 3;
  assert.equal(analyzeProject(project).totalDurationSec, 13);
});

test("smart chords follow Android template progression and section meter", () => {
  const section = createDefaultProject().sections[0];
  const result = generateSmartChords(section, "template", "1564");
  assert.equal(result.bars, 2);
  assert.equal(result.notation, "[1 3 5]---\n[5 7 2^ b4^]---");
  const inThree = generateSmartChords(
    { ...section, timeSignature: { numerator: 3, denominator: 4 } },
    "style",
    "dark",
  );
  assert.equal(
    analyzeTrack({ ...section.tracks[1], notation: inThree.notation }, section)
      .durationBeat,
    inThree.bars * 3,
  );
});

test("MIDI contains section tempo/meter changes and merged note lengths", () => {
  let project = createDefaultProject();
  project.tracks = [{ ...project.tracks[0], notation: "1 + 1-" }];
  project = addSection(project);
  project = syncActiveSection({
    ...project,
    bpm: 120,
    timeSignature: { numerator: 3, denominator: 4 },
  });
  const midi = parseMidi(exportMidi(project));
  assert.equal(midi.header.format, 0);
  assert.equal(midi.header.ticksPerBeat, 480);
  assert.deepEqual(
    midi.tracks[0]
      .filter((e) => e.type === "setTempo")
      .map((e) => e.type === "setTempo" && e.microsecondsPerBeat),
    [625000, 500000],
  );
  assert.equal(midi.tracks[0].filter((e) => e.type === "noteOn").length, 2);
  assert.equal(
    midi.tracks[0].filter((e) => e.type === "noteOff")[0].deltaTime,
    720,
  );
  assert.equal(midi.tracks[0].at(-1)?.type, "endOfTrack");
});

test("humming recognition detects an A4 reference and rejects silence", () => {
  const rate = 22050,
    samples = Float32Array.from(
      { length: rate },
      (_, i) => Math.sin((2 * Math.PI * 440 * i) / rate) * 0.35,
    );
  const result = transcribePcm(samples, rate, 120, 0);
  assert.ok(result.noteCount >= 1);
  assert.ok(
    parseNotation(result.notation).events.every(
      (e) => !e.pitches.length || e.pitches[0].degree === 6,
    ),
  );
  assert.throws(
    () => transcribePcm(new Float32Array(rate), rate, 120, 0),
    /没有识别/,
  );
});

test("native section key mapping survives import, switching and MIDI export", () => {
  const project = normalizeProject({
    sections: [
      {
        id: "first",
        keySignature: "D",
        displayTransposeSemitone: 5,
        tracks: [
          {
            id: "melody",
            type: "MELODY",
            notationBlock: { rawText: "1" },
            relativeTransposeSemitone: 2,
          },
          { id: "drum", type: "DRUM", notationBlock: { rawText: "1" } },
        ],
      },
      {
        id: "second",
        keySignature: "G",
        displayTransposeSemitone: -2,
        tracks: [{ type: "MELODY", notationBlock: { rawText: "1" } }],
      },
    ],
  });
  const plan = analyzeProject(project);
  assert.equal(plan.sections[0].analyses[0].notes[0].midi, 67);
  assert.equal(plan.sections[0].analyses[1].notes[0].midi, 36);
  assert.equal(plan.sections[1].analyses[0].notes[0].midi, 58);
  const switched = selectSection(project, "second");
  assert.equal(switched.displayTransposeSemitone, -2);
  const restored = normalizeProject(syncActiveSection(switched));
  assert.equal(restored.sections[0].displayTransposeSemitone, 5);
  assert.equal(restored.displayTransposeSemitone, -2);
  const midi = parseMidi(exportMidi(restored));
  assert.ok(
    midi.tracks
      .flat()
      .some((event) => event.type === "noteOn" && event.noteNumber === 67),
  );
  // Older PWA drafts continue using the selected key, without double transposition.
  const old = normalizeProject({
    keySignature: "D",
    tracks: [{ notation: "1" }],
  });
  assert.equal(analyzeProject(old).sections[0].analyses[0].notes[0].midi, 62);
});

test("native drum pieces and engine-specific kit programs are preserved", async () => {
  const { drumWaveSample, gmProgram, createDrumSample } = await import(
    "../src/audio/instruments"
  );
  const drum = createTrack("drum");
  assert.equal(gmProgram({ ...drum, instrument: "tight" }), 16);
  assert.equal(
    gmProgram({ ...drum, instrument: "tight", instrumentEngine: "sampled" }),
    25,
  );
  assert.equal(
    gmProgram({ ...drum, instrument: "lofi", instrumentEngine: "sampled" }),
    1,
  );
  for (const midi of [36, 38, 39, 41, 42, 46, 49, 51]) {
    for (const electro of [false, true]) {
      for (let i = 0; i < 1000; i++) {
        const value = drumWaveSample(midi, i / 44100, i, electro);
        assert.ok(Number.isFinite(value) && Math.abs(value) <= 1);
      }
    }
  }
  assert.notEqual(
    drumWaveSample(39, 0.02, 882, false),
    drumWaveSample(38, 0.02, 882, false),
  );
  assert.notEqual(
    drumWaveSample(41, 0.04, 1764, false),
    drumWaveSample(36, 0.04, 1764, false),
  );
  const context = {
    sampleRate: 44100,
    createBuffer: (_channels: number, length: number) => {
      const samples = new Float32Array(length);
      return { getChannelData: () => samples };
    },
  } as unknown as BaseAudioContext;
  const synth = createDrumSample(
    context,
    36,
    "electronic",
    "synth",
  ).getChannelData(0);
  const sampled = createDrumSample(
    context,
    36,
    "electronic",
    "sampled",
  ).getChannelData(0);
  assert.notDeepEqual(synth, sampled);
});
