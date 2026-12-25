import { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import {
  Accidental,
  Formatter,
  Renderer,
  Stave,
  StaveNote,
  StaveTie,
  Voice,
} from "vexflow";
import type { SectionPlan } from "../domain/model";
import { barBeats, splitDuration } from "../domain/notation";
import { IconButton } from "./ui";
import { useTheme } from "./useTheme";

function useWidth() {
  const ref = useRef<HTMLDivElement>(null),
    [width, setWidth] = useState(700);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.floor(entry.contentRect.width)),
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

export function PianoRoll({
  part,
  playhead,
  onSeek,
}: {
  part: SectionPlan;
  playhead: number | null;
  onSeek: (beat: number) => void;
}) {
  const theme = useTheme();
  const { ref, width } = useWidth();
  const canvas = useRef<HTMLCanvasElement>(null),
    scroll = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const allNotes = part.analyses.flatMap((a) => a.notes);
  const low = Math.max(24, Math.min(48, ...allNotes.map((n) => n.midi)) - 2),
    high = Math.min(100, Math.max(76, ...allNotes.map((n) => n.midi)) + 2);
  const row = theme.mobile ? 16 : 10,
    height = Math.max(320, (high - low + 1) * row + 30);
  const pixelsPerBeat = 64 * zoom,
    canvasWidth = Math.min(
      30000,
      Math.max(width, part.durationBeat * pixelsPerBeat + 64),
    );
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = canvasWidth * dpr;
    el.height = height * dpr;
    const ctx = el.getContext("2d")!;
    ctx.scale(dpr, dpr);
    ctx.fillStyle = theme.paper;
    ctx.fillRect(0, 0, canvasWidth, height);
    ctx.font = "10px system-ui";
    for (let pitch = low; pitch <= high; pitch++) {
      const y = 26 + (high - pitch) * row;
      if ([1, 3, 6, 8, 10].includes(pitch % 12)) {
        ctx.fillStyle = theme.subtle;
        ctx.fillRect(0, y, canvasWidth, row);
      }
      ctx.strokeStyle = theme.grid;
      ctx.beginPath();
      ctx.moveTo(0, y + row);
      ctx.lineTo(canvasWidth, y + row);
      ctx.stroke();
      if (pitch % 12 === 0) {
        ctx.fillStyle = theme.muted;
        ctx.fillText(`C${Math.floor(pitch / 12) - 1}`, 8, y + 8);
      }
    }
    const bar = barBeats(part.section.timeSignature);
    for (let beat = 0; beat <= part.durationBeat + 1; beat += 0.5) {
      const x = 42 + beat * pixelsPerBeat;
      const isBar = Math.abs(beat % bar) < 0.001;
      ctx.strokeStyle = isBar
        ? theme.dark
          ? "#63756a"
          : "#b6c4bd"
        : theme.grid;
      ctx.beginPath();
      ctx.moveTo(x, 26);
      ctx.lineTo(x, height);
      ctx.stroke();
      if (isBar) {
        ctx.fillStyle = theme.muted;
        ctx.fillText(`${Math.floor(beat / bar) + 1}`, x + 4, 17);
      }
    }
    part.section.tracks.forEach((track, i) => {
      const color = theme.trackColors[i % theme.trackColors.length];
      ctx.globalAlpha = track.mute ? 0.25 : 0.82;
      for (const note of part.analyses.find((a) => a.trackId === track.id)
        ?.notes ?? []) {
        const x = 42 + note.startBeat * pixelsPerBeat,
          y = 26 + (high - note.midi) * row;
        const active =
          playhead !== null &&
          playhead >= note.startBeat &&
          playhead < note.startBeat + note.durationBeat;
        ctx.fillStyle = active ? (theme.dark ? "#ecede3" : "#172c26") : color;
        ctx.fillRect(
          x + 1,
          y + 1,
          Math.max(3, note.durationBeat * pixelsPerBeat - 2),
          row - 2,
        );
        if (theme.mobile && note.durationBeat * pixelsPerBeat > 26) {
          ctx.fillStyle = active && theme.dark ? theme.paper : "#fff";
          ctx.font = "11px system-ui";
          const pitch = [
            "C",
            "C#",
            "D",
            "D#",
            "E",
            "F",
            "F#",
            "G",
            "G#",
            "A",
            "A#",
            "B",
          ][note.midi % 12];
          ctx.fillText(
            `${pitch}${Math.floor(note.midi / 12) - 1}`,
            x + 4,
            y + 12,
          );
          ctx.font = "10px system-ui";
        }
      }
      if (track.audioClip) {
        const clip = track.audioClip,
          x =
            42 +
            ((Math.max(0, clip.startOffsetSec) * part.section.bpm) / 60) *
              pixelsPerBeat;
        const w =
          ((Math.max(0, clip.durationSec + Math.min(0, clip.startOffsetSec)) *
            part.section.bpm) /
            60) *
          pixelsPerBeat;
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.18;
        ctx.fillRect(x, height - 42, w, 32);
        ctx.globalAlpha = 0.9;
        ctx.fillText(track.name, x + 5, height - 28);
        clip.waveform.forEach((value, j) =>
          ctx.fillRect(
            x + (j / clip.waveform.length) * w,
            height - 18 - value * 9,
            Math.max(1, w / clip.waveform.length / 2),
            Math.max(1, value * 18),
          ),
        );
      }
    });
    ctx.globalAlpha = 1;
    if (playhead !== null && playhead >= 0 && playhead <= part.durationBeat) {
      const x = 42 + playhead * pixelsPerBeat;
      ctx.fillStyle = "#c95743";
      ctx.fillRect(x, 22, 2, height - 22);
    }
  }, [
    part,
    playhead,
    pixelsPerBeat,
    canvasWidth,
    height,
    high,
    low,
    theme.dark,
    theme.mobile,
  ]);
  useEffect(() => {
    const el = scroll.current;
    if (!el || playhead === null) return;
    const x = 42 + playhead * pixelsPerBeat;
    if (x > el.scrollLeft + el.clientWidth - 36 || x < el.scrollLeft)
      el.scrollLeft = Math.max(0, x - el.clientWidth * 0.35);
  }, [playhead, pixelsPerBeat]);
  return (
    <div ref={ref} className="score-view">
      <div className="view-heading">
        <h2>卷帘</h2>
        <div className="inline">
          <IconButton
            icon={Minus}
            label="缩小卷帘"
            disabled={zoom <= 0.5}
            onClick={() => setZoom((z) => z - 0.25)}
          />
          <output>{Math.round(zoom * 100)}%</output>
          <IconButton
            icon={Plus}
            label="放大卷帘"
            disabled={zoom >= 2}
            onClick={() => setZoom((z) => z + 0.25)}
          />
        </div>
      </div>
      <div className="score-scroll" ref={scroll} data-scroll-x>
        <canvas
          ref={canvas}
          style={{ width: canvasWidth, height }}
          role="img"
          aria-label="多音轨钢琴卷帘"
          onDoubleClick={(e) =>
            onSeek(
              Math.max(
                0,
                (e.clientX -
                  e.currentTarget.getBoundingClientRect().left -
                  42) /
                  pixelsPerBeat,
              ),
            )
          }
        />
      </div>
      <div className="score-legend">
        {part.section.tracks.map((track, i) => (
          <span key={track.id}>
            <i
              style={{
                background: theme.trackColors[i % theme.trackColors.length],
              }}
            />
            {track.name}
          </span>
        ))}
      </div>
    </div>
  );
}

const pitchKeys = [
  "c",
  "c#",
  "d",
  "d#",
  "e",
  "f",
  "f#",
  "g",
  "g#",
  "a",
  "a#",
  "b",
];
const vexKey = (midi: number) =>
  `${pitchKeys[midi % 12]}/${Math.floor(midi / 12) - 1}`;
const vexDuration = (beats: number) =>
  ({
    8: "1/2",
    4: "w",
    2: "h",
    1: "q",
    0.5: "8",
    0.25: "16",
    0.125: "32",
    0.0625: "64",
  })[beats] ?? "8";

export function StaffScore({
  part,
  playhead,
}: {
  part: SectionPlan;
  playhead: number | null;
}) {
  const theme = useTheme();
  const { ref, width } = useWidth();
  const holder = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const bar = barBeats(part.section.timeSignature),
    bars = Math.max(1, Math.ceil(part.durationBeat / bar));
  const [page, setPage] = useState(0);
  const pageBars = 12,
    pages = Math.ceil(bars / pageBars);
  const firstBar = Math.min(page, pages - 1) * pageBars;
  const playBar = playhead === null ? -1 : Math.floor(playhead / bar);
  useEffect(() => {
    if (playBar >= 0) setPage(Math.floor(playBar / pageBars));
  }, [playBar]);
  useEffect(() => {
    if (!holder.current) return;
    const host = holder.current;
    host.replaceChildren();
    setError("");
    try {
      const tracks = part.section.tracks.filter((t) => t.type !== "audio");
      const barsOnPage = Math.min(pageBars, bars - firstBar);
      const columns = Math.min(
        barsOnPage,
        Math.max(1, Math.floor(width / 265)),
      );
      const rows = Math.ceil(barsOnPage / columns),
        rowHeight = 140;
      const canvas = document.createElement("canvas");
      host.append(canvas);
      const renderer = new Renderer(canvas, Renderer.Backends.CANVAS);
      renderer.resize(
        Math.max(280, width),
        Math.max(140, tracks.length * (rows * rowHeight + 34)),
      );
      const ctx = renderer.getContext();
      ctx.setFillStyle(theme.ink).setStrokeStyle(theme.ink);
      tracks.forEach((track, trackIndex) => {
        const events =
          part.analyses.find((a) => a.trackId === track.id)?.events ?? [];
        const yBase = trackIndex * (rows * rowHeight + 34) + 25;
        ctx
          .setFont("sans-serif", 12, "bold")
          .fillText(track.name, 12, yBase - 7);
        const tieLast = new Map<string, StaveNote>();
        for (let localBar = 0; localBar < barsOnPage; localBar++) {
          const barIndex = firstBar + localBar;
          const col = localBar % columns,
            row = Math.floor(localBar / columns);
          const staveWidth = Math.max(260, (width - 16) / columns);
          const stave = new Stave(
            8 + col * staveWidth,
            yBase + row * rowHeight,
            staveWidth - 4,
          );
          const clef =
            track.type === "drum"
              ? "percussion"
              : track.instrument === "bass" || track.instrument === "synth-bass"
                ? "bass"
                : "treble";
          if (col === 0) {
            stave.addClef(clef);
            if (track.type !== "drum")
              stave.addKeySignature(part.section.keySignature);
            stave.addTimeSignature(
              `${part.section.timeSignature.numerator}/${part.section.timeSignature.denominator}`,
            );
          }
          stave
            .setStyle({ strokeStyle: theme.ink, fillStyle: theme.ink })
            .setContext(ctx)
            .draw();
          ctx
            .setFont("sans-serif", 9, "")
            .fillText(
              String(barIndex + 1),
              stave.getX() + 6,
              stave.getY() + 12,
            );
          const notes: StaveNote[] = [],
            ties: StaveTie[] = [];
          const barStart = barIndex * bar,
            barEnd = barStart + bar;
          const inBar = events.filter(
            (e) =>
              e.startBeat < barEnd - 1e-6 &&
              e.startBeat + e.durationBeat > barStart + 1e-6,
          );
          let cursor = barStart;
          const addNotes = (
            midi: number[],
            duration: number,
            tieKey?: string,
          ) => {
            const parts = splitDuration(duration).flatMap((beats) =>
              beats > 4 ? [4, 4] : [beats],
            );
            parts.forEach((beats, piece) => {
              const rest = !midi.length;
              const keys = rest
                ? [clef === "bass" ? "d/3" : "b/4"]
                : track.type === "drum"
                  ? midi.map((_, i) => `${["f", "a", "c", "e"][i % 4]}/5`)
                  : [...midi].sort((a, b) => a - b).map(vexKey);
              const note = new StaveNote({
                clef,
                keys,
                duration: vexDuration(beats) + (rest ? "r" : ""),
                auto_stem: true,
              });
              note.setStyle({ fillStyle: theme.ink, strokeStyle: theme.ink });
              if (barIndex === playBar)
                note.setStyle({ fillStyle: "#be5b45", strokeStyle: "#be5b45" });
              if (tieKey && !rest && track.type !== "drum") {
                const previous = tieLast.get(tieKey);
                if (previous) {
                  const indices = keys.map((_, i) => i);
                  if (previous.getStave()?.getY() !== stave.getY()) {
                    ties.push(
                      new StaveTie({
                        first_note: previous,
                        first_indices: indices,
                        last_indices: indices,
                      }),
                    );
                    ties.push(
                      new StaveTie({
                        last_note: note,
                        first_indices: indices,
                        last_indices: indices,
                      }),
                    );
                  } else
                    ties.push(
                      new StaveTie({
                        first_note: previous,
                        last_note: note,
                        first_indices: indices,
                        last_indices: indices,
                      }),
                    );
                }
                tieLast.set(tieKey, note);
              }
              void piece;
              notes.push(note);
            });
          };
          inBar.forEach((event) => {
            const start = Math.max(barStart, event.startBeat),
              end = Math.min(barEnd, event.startBeat + event.durationBeat);
            if (start > cursor + 1e-6) addNotes([], start - cursor);
            addNotes(event.notes, end - start, event.tieGroupId ?? event.id);
            cursor = end;
          });
          if (cursor < barEnd - 1e-6) addNotes([], barEnd - cursor);
          const voice = new Voice({
            num_beats: part.section.timeSignature.numerator,
            beat_value: part.section.timeSignature.denominator,
          })
            .setStrict(false)
            .addTickables(notes);
          if (track.type !== "drum")
            Accidental.applyAccidentals([voice], part.section.keySignature);
          new Formatter()
            .joinVoices([voice])
            .format(
              [voice],
              Math.max(80, stave.getNoteEndX() - stave.getNoteStartX() - 12),
            );
          voice.draw(ctx, stave);
          ties.forEach((tie) => {
            try {
              tie.setContext(ctx).draw();
            } catch {
              /* A tie can start outside the visible score page. */
            }
          });
        }
      });
      host.querySelector("canvas")?.setAttribute("aria-label", "五线谱预览");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? `谱面排版失败：${cause.message}`
          : "谱面排版失败",
      );
    }
  }, [part, width, firstBar, bars, bar, playBar, theme.dark, theme.mobile]);
  return (
    <div ref={ref} className="score-view">
      <div className="view-heading">
        <h2>五线谱</h2>
        <div className="inline">
          <button onClick={() => setPage((p) => p - 1)} disabled={page <= 0}>
            上一页
          </button>
          <output>
            {Math.min(page + 1, pages)} / {pages}
          </output>
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={page >= pages - 1}
          >
            下一页
          </button>
        </div>
      </div>
      {error ? (
        <p className="error-text" role="alert">
          {error}
        </p>
      ) : null}
      <div className="staff-canvas" ref={holder} />
      {!part.section.tracks.some((t) => t.type !== "audio") && (
        <p className="empty-state">当前片段只有音频轨</p>
      )}
    </div>
  );
}
