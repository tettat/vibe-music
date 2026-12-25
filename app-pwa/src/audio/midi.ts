import { writeMidi, type MidiEvent } from "midi-file";
import type { Project } from "../domain/model";
import { analyzeProject } from "../domain/notation";
import { clamp } from "../domain/project";
import { gmProgram } from "./instruments";

export function exportMidi(project: Project): Uint8Array {
  const plan = analyzeProject(project),
    ppq = 480;
  const events: Array<{ tick: number; order: number; event: MidiEvent }> = [];
  const add = (tick: number, order: number, event: MidiEvent) =>
    events.push({ tick: Math.round(tick), order, event });
  for (const part of plan.sections) {
    const start = part.startBeat * ppq;
    add(start, 0, {
      deltaTime: 0,
      type: "setTempo",
      microsecondsPerBeat: Math.round(60000000 / part.section.bpm),
    });
    add(start, 0, {
      deltaTime: 0,
      type: "timeSignature",
      ...part.section.timeSignature,
      metronome: 24,
      thirtyseconds: 8,
    });
    const tracks = part.section.tracks.filter(
      (t) =>
        t.type !== "audio" &&
        !t.mute &&
        (!part.section.tracks.some((t) => t.solo) || t.solo),
    );
    if (tracks.filter((t) => t.type !== "drum").length > 15)
      throw new Error("MIDI 每个片段最多支持 15 个旋律 / 和弦轨");
    let melodicChannel = 0;
    for (const track of tracks) {
      if (melodicChannel === 9) melodicChannel++;
      const channel = track.type === "drum" ? 9 : melodicChannel++;
      add(start, 1, {
        deltaTime: 0,
        type: "programChange",
        channel,
        programNumber: gmProgram(track),
      });
      add(start, 1, {
        deltaTime: 0,
        type: "controller",
        channel,
        controllerType: 7,
        value: Math.round(track.volume * 127),
      });
      add(start, 1, {
        deltaTime: 0,
        type: "controller",
        channel,
        controllerType: 10,
        value: Math.round(((track.pan + 1) / 2) * 127),
      });
      for (const note of part.analyses.find((a) => a.trackId === track.id)
        ?.notes ?? []) {
        add(start + note.startBeat * ppq, 3, {
          deltaTime: 0,
          type: "noteOn",
          channel,
          noteNumber: note.midi,
          velocity: clamp(note.velocity, 1, 127),
        });
        add(start + (note.startBeat + note.durationBeat) * ppq, -1, {
          deltaTime: 0,
          type: "noteOff",
          channel,
          noteNumber: note.midi,
          velocity: 0,
        });
      }
    }
  }
  const last = plan.sections.at(-1)!;
  add((last.startBeat + last.durationBeat) * ppq, 4, {
    deltaTime: 0,
    type: "endOfTrack",
  });
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);
  let previous = 0;
  const track = events.map(({ tick, event }) => {
    const next = { ...event, deltaTime: Math.max(0, tick - previous) };
    previous = tick;
    return next;
  });
  return Uint8Array.from(
    writeMidi({
      header: { format: 0, numTracks: 1, ticksPerBeat: ppq },
      tracks: [track],
    }),
  );
}
