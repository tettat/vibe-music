import { useEffect, useMemo, useRef, useState } from "react";
import type { Project, Track } from "../domain/model";
import { analyzeProject } from "../domain/notation";
import {
  createDefaultProject,
  selectSection,
  syncActiveSection,
  touchProject,
} from "../domain/project";
import { playProject, type PlayerHandle } from "../audio/engine";
import { oxTelemetry } from "../telemetry/oxTelemetry";
import {
  loadAudioClipBlob,
  loadAutosavedProject,
  saveSnapshot,
} from "../storage/projectStore";

export function useEditor() {
  const [project, setProject] = useState(createDefaultProject);
  const current = useRef(project);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState("");
  const [saveState, setSaveState] = useState<"saving" | "saved" | "error">(
    "saving",
  );
  const [transport, setTransport] = useState<
    "stopped" | "loading" | "playing" | "paused"
  >("stopped");
  const [cursor, setCursor] = useState(0);
  const [plainModeToken, setPlainModeToken] = useState(0);
  const cursorRef = useRef(0),
    transportRef = useRef(transport),
    playStartMsRef = useRef<number | null>(null);
  const player = useRef<PlayerHandle>(),
    pending = useRef<AbortController>();
  const undoStack = useRef<Project[]>([]),
    redoStack = useRef<Project[]>([]);
  const lastGroup = useRef({ key: "", time: 0 });
  const [historyVersion, setHistoryVersion] = useState(0);
  const plan = useMemo(() => analyzeProject(project), [project]);
  const apply = (next: Project) => {
    current.current = next;
    setProject(next);
  };
  const moveCursor = (value: number) => {
    cursorRef.current = value;
    setCursor(value);
  };
  const changeTransport = (value: typeof transport) => {
    transportRef.current = value;
    setTransport(value);
  };

  useEffect(() => {
    let active = true;
    void loadAutosavedProject()
      .then((saved) => {
        if (active && saved) apply(saved);
      })
      .catch(() => {
        if (active) setStatus("无法恢复本地草稿，请检查浏览器存储权限");
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
      pending.current?.abort();
      player.current?.stop(false);
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    setSaveState("saving");
    const timer = window.setTimeout(() => {
      void saveSnapshot(project)
        .then(() => {
          if (current.current === project) setSaveState("saved");
        })
        .catch(() => {
          setSaveState("error");
          setStatus("自动保存失败：请检查剩余空间，或导出工程备份");
        });
    }, 350);
    return () => clearTimeout(timer);
  }, [project, ready]);

  useEffect(() => {
    const persist = () => {
      if (ready) void saveSnapshot(current.current).catch(() => {});
    };
    window.addEventListener("pagehide", persist);
    const hidden = () => {
      if (document.visibilityState === "hidden") persist();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", persist);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [ready]);

  function halt(reset = false) {
    const startedAt = playStartMsRef.current;
    playStartMsRef.current = null;
    const wasPlaying = transportRef.current === "playing";
    pending.current?.abort();
    pending.current = undefined;
    player.current?.stop(false);
    player.current = undefined;
    if (reset) moveCursor(0);
    const nextState = reset || cursorRef.current === 0 ? "stopped" : "paused";
    changeTransport(nextState);
    if (wasPlaying && startedAt !== null) {
      const durationMs = Math.max(0, Date.now() - startedAt);
      const ev = nextState === "stopped" ? "play_stop" : "play_pause";
      oxTelemetry.track(ev, { duration_ms: durationMs });
      oxTelemetry.recordPerf(ev, durationMs, true);
    }
  }

  function stop() {
    halt(true);
    setPlainModeToken((value) => value + 1);
    const first = current.current.sections[0];
    if (first && current.current.activeSectionId !== first.id)
      apply(selectSection(current.current, first.id));
  }

  function change(
    update: (p: Project) => Project,
    options: {
      history?: boolean;
      group?: string;
      mix?: boolean;
      keepPlaying?: boolean;
    } = {},
  ) {
    const before = current.current;
    const next = touchProject(update(before));
    if (options.history !== false) {
      const now = Date.now();
      if (
        !options.group ||
        options.group !== lastGroup.current.key ||
        now - lastGroup.current.time > 750
      ) {
        undoStack.current.push(before);
        if (undoStack.current.length > 60) undoStack.current.shift();
      }
      redoStack.current = [];
      lastGroup.current = { key: options.group ?? "", time: now };
      setHistoryVersion((v) => v + 1);
    }
    if (
      !options.mix &&
      !options.keepPlaying &&
      transportRef.current !== "stopped"
    )
      halt();
    apply(next);
    if (options.mix) player.current?.updateMix(next);
  }

  function updateTrack(
    id: string,
    patch: Partial<Track>,
    mix = false,
    group = true,
  ) {
    change(
      (p) => ({
        ...p,
        tracks: p.tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      }),
      {
        mix,
        group: group ? `${id}:${Object.keys(patch).join(",")}` : undefined,
      },
    );
  }

  async function play(from = cursorRef.current) {
    halt();
    const controller = new AbortController();
    pending.current = controller;
    const snapshot = syncActiveSection(current.current);
    const timeline = analyzeProject(snapshot);
    const start =
      from >= timeline.totalDurationSec - 0.01 ? 0 : Math.max(0, from);
    moveCursor(start);
    changeTransport("loading");
    try {
      const handle = await playProject(
        snapshot,
        loadAudioClipBlob,
        (second) => {
          if (controller.signal.aborted) return;
          moveCursor(second);
          const section = timeline.sections.find(
            (s) =>
              second >= s.startSecond && second < s.startSecond + s.durationSec,
          );
          if (section && current.current.activeSectionId !== section.section.id)
            apply(selectSection(current.current, section.section.id));
        },
        start,
        () => {
          if (!controller.signal.aborted) {
            const startedAt = playStartMsRef.current;
            playStartMsRef.current = null;
            if (startedAt !== null) {
              const durationMs = Math.max(0, Date.now() - startedAt);
              oxTelemetry.track("play_complete", { duration_ms: durationMs });
              oxTelemetry.recordPerf("play_complete", durationMs, true);
            }
            player.current = undefined;
            pending.current = undefined;
            stop();
          }
        },
        controller.signal,
      );
      if (controller.signal.aborted) {
        handle.stop(false);
        return;
      }
      player.current = handle;
      playStartMsRef.current = Date.now();
      changeTransport("playing");
      oxTelemetry.track("play_start", {
        track_count: snapshot.tracks.length,
        bpm: snapshot.bpm,
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      changeTransport("stopped");
      oxTelemetry.recordError("PlayStartError", "play_start");
      setStatus(error instanceof Error ? error.message : "播放失败");
    }
  }

  function seek(second: number) {
    const resume = transportRef.current === "playing";
    halt();
    moveCursor(second);
    if (!resume) changeTransport("paused");
    if (resume) void play(second);
  }
  function switchSection(id: string) {
    halt();
    const part = analyzeProject(current.current).sections.find(
      (s) => s.section.id === id,
    );
    change((p) => selectSection(p, id), { history: false, keepPlaying: true });
    moveCursor(part?.startSecond ?? 0);
  }
  function restore(next: Project, undoable = false) {
    halt(true);
    undoStack.current = undoable ? [current.current] : [];
    redoStack.current = [];
    setHistoryVersion((v) => v + 1);
    apply(next);
  }
  function undo(redo = false) {
    const stack = redo ? redoStack : undoStack,
      other = redo ? undoStack : redoStack;
    const next = stack.current.pop();
    if (!next) return;
    halt();
    other.current.push(current.current);
    apply(touchProject(next));
    lastGroup.current = { key: "", time: 0 };
    setHistoryVersion((v) => v + 1);
  }
  void historyVersion;
  return {
    project,
    current,
    ready,
    status,
    notify: setStatus,
    saveState,
    transport,
    cursor,
    plan,
    plainModeToken,
    change,
    updateTrack,
    switchSection,
    restore,
    play,
    halt,
    stop,
    seek,
    undo,
    canUndo: undoStack.current.length > 0,
    canRedo: redoStack.current.length > 0,
  };
}
export type EditorController = ReturnType<typeof useEditor>;
