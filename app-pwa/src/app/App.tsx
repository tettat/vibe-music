import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Check,
  ChevronDown,
  Download,
  FileAudio,
  FilePlus2,
  FolderOpen,
  HardDriveDownload,
  Loader2,
  Mic,
  Minus,
  Pause,
  Pencil,
  Play,
  Plus,
  Redo2,
  RefreshCw,
  Save,
  Share2,
  Smartphone,
  Square,
  Trash2,
  Undo2,
  Upload,
  WifiOff,
  X,
} from "lucide-react";
import {
  KEY_OFFSETS,
  KEY_SIGNATURES,
  TRACK_TYPE_LABELS,
  type Project,
  type Track,
  type TrackType,
} from "../domain/model";
import {
  addSection,
  createDefaultProject,
  createTrack,
  duplicateProject,
  removeSection,
  selectSection,
  touchProject,
} from "../domain/project";
import { beatsToSeconds, secondsToBeats } from "../domain/notation";
import {
  CHORD_STYLES,
  CHORD_TEMPLATES,
  generateSmartChords,
} from "../domain/smartChords";
import {
  AUDIO_ACCEPT,
  createImportedClipInfo,
  downloadBlob,
  renderProjectWav,
} from "../audio/engine";
import { exportMidi } from "../audio/midi";
import { startRecording, type RecordingHandle } from "../audio/recorder";
import { transcribeFile } from "../audio/transcribe";
import {
  deleteProject,
  listProjects,
  loadAudioClipBlob,
  loadProject,
  requestPersistentStorage,
  saveAudioClipBlob,
  saveProject,
  saveSnapshot,
  type ProjectSummary,
} from "../storage/projectStore";
import { exportArchive, importArchive } from "../storage/archive";
import { AudioTrackEditor } from "./AudioTrackEditor";
import { NotationEditor } from "./NotationEditor";
import { TrackDock, trackIcon } from "./TrackDock";
import {
  IconButton,
  Modal,
  NumberField,
  timeLabel,
  trackColors,
  nativeTrackColors,
} from "./ui";
import { useEditor } from "./useEditor";
import { usePwa } from "./usePwa";
import { useSwipe } from "./useSwipe";
import { oxTelemetry } from "../telemetry/oxTelemetry";

const views = ["简谱", "卷帘", "五线谱"];
const viewKeys = ["jianpu", "pianoroll", "staff"];
const PianoRoll = lazy(() =>
  import("./ScoreViews").then((module) => ({ default: module.PianoRoll })),
);
const StaffScore = lazy(() =>
  import("./ScoreViews").then((module) => ({ default: module.StaffScore })),
);
const safeName = (value: string) =>
  value.trim().replace(/[\\/:*?"<>|]/g, "_") || "Vibe Music";
type Confirmation = {
  title: string;
  message: string;
  action: () => void | Promise<void>;
};

export function App() {
  const editor = useEditor(),
    pwa = usePwa();
  const { project, plan, cursor, transport, notify } = editor;
  const [view, setView] = useState(0),
    [busy, setBusy] = useState("");
  const prevViewRef = useRef(0);
  useEffect(() => {
    if (prevViewRef.current === view) return;
    prevViewRef.current = view;
    const key = viewKeys[view] ?? "jianpu";
    oxTelemetry.track("view_switch", { view: key });
    oxTelemetry.trackScreen(`editor_${key}`);
  }, [view]);
  const busyRef = useRef(false);
  const [files, setFiles] = useState<ProjectSummary[] | null>(null),
    [nameAction, setNameAction] = useState<
      "rename" | "saveAs" | "section" | null
    >(null);
  const [confirm, setConfirm] = useState<Confirmation | null>(null),
    [smart, setSmart] = useState(false),
    [installHelp, setInstallHelp] = useState(false);
  const audioInput = useRef<HTMLInputElement>(null),
    archiveInput = useRef<HTMLInputElement>(null),
    importKind = useRef<"audio" | "humming">("audio");
  const [recordMode, setRecordMode] = useState<"audio" | "humming" | null>(
      null,
    ),
    [recordPhase, setRecordPhase] = useState<
      "idle" | "requesting" | "recording" | "processing"
    >("idle");
  const [elapsed, setElapsed] = useState(0),
    [level, setLevel] = useState(0),
    [recordError, setRecordError] = useState(""),
    [accompaniment, setAccompaniment] = useState(false);
  const recorder = useRef<RecordingHandle>(),
    recordingSignal = useRef<AbortController>(),
    recordTarget = useRef({ section: "", track: "", offset: 0 });
  const recordPhaseRef = useRef(recordPhase);
  const part = plan.sections.find(
    (s) => s.section.id === project.activeSectionId,
  )!;
  const activeTrack =
    project.tracks.find((t) => t.id === project.activeTrackId) ??
    project.tracks[0];
  const analysis = part.analyses.find((a) => a.trackId === activeTrack?.id);
  const localBeat =
    cursor >= part.startSecond && cursor < part.startSecond + part.durationSec
      ? secondsToBeats(cursor - part.startSecond, project.bpm)
      : null;
  const locked =
    !!busy ||
    recordPhase === "requesting" ||
    recordPhase === "recording" ||
    recordPhase === "processing";
  const swipe = useSwipe(view, views.length, setView);

  useEffect(() => {
    if (!editor.status) return;
    const timer = window.setTimeout(() => notify(""), 5500);
    return () => clearTimeout(timer);
  }, [editor.status]);
  useEffect(
    () => () => {
      recordingSignal.current?.abort();
      recorder.current?.cancel();
    },
    [],
  );
  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (
        (event.target as HTMLElement)?.closest(
          "input,textarea,select,dialog",
        ) ||
        document.querySelector("dialog[open]")
      )
        return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        editor.undo(event.shiftKey);
      } else if (event.code === "Space" && !locked) {
        event.preventDefault();
        if (transport === "playing" || transport === "loading") editor.halt();
        else void editor.play();
      }
    };
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [editor, locked, transport]);

  async function run(label: string, task: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(label);
    try {
      await task();
    } catch (error) {
      notify(error instanceof Error ? error.message : "操作失败，请重试");
    } finally {
      busyRef.current = false;
      setBusy("");
    }
  }
  async function save(copyName?: string) {
    const source = copyName
      ? duplicateProject(editor.current.current, copyName)
      : editor.current.current;
    const next = {
      ...source,
      version: source.version + 1,
      savedAt: Date.now(),
    };
    await saveProject(next);
    await saveSnapshot(next);
    if (copyName) editor.restore(next);
    else
      editor.change(
        (current) =>
          current.id === next.id
            ? { ...current, version: next.version, savedAt: next.savedAt }
            : current,
        { history: false, keepPlaying: true },
      );
    void requestPersistentStorage();
    oxTelemetry.track(copyName ? "project_save_as" : "project_save", {
      result: "success",
      track_count: next.tracks.length,
      section_count: next.sections.length,
    });
    notify(`已保存 ${next.name} · v${next.version}`);
  }
  const openFiles = () =>
    void run("读取工程", async () => setFiles(await listProjects()));
  const triggerImport = (kind: "audio" | "humming") => {
    importKind.current = kind;
    audioInput.current?.click();
  };
  function addTrack(type: TrackType) {
    const track = createTrack(
      type,
      `${TRACK_TYPE_LABELS[type]} ${project.tracks.filter((t) => t.type === type).length + 1}`,
      project.tracks.length,
    );
    editor.change((p) => ({
      ...p,
      tracks: [...p.tracks, track],
      activeTrackId: track.id,
    }));
    oxTelemetry.track("track_add", { track_type: type });
    setView(0);
  }
  async function attachAudio(file: File, sectionId: string, offset: number, source: "file" | "record" = "file") {
    const imported = await createImportedClipInfo(file);
    imported.meta.startOffsetSec = Math.max(
      -imported.meta.durationSec + 0.01,
      offset,
    );
    await saveAudioClipBlob(imported.meta.id, imported.blob);
    const track = createTrack(
      "audio",
      file.name.replace(/\.[^.]+$/, "").slice(0, 50),
      0,
      imported.meta,
    );
    editor.change((p) => {
      const selected = selectSection(p, sectionId);
      return {
        ...selected,
        tracks: [...selected.tracks, track],
        activeTrackId: track.id,
      };
    });
    oxTelemetry.track("audio_import", {
      source,
      result: "success",
      duration_ms: Math.round(imported.meta.durationSec * 1000),
    });
    setView(0);
    notify(`已添加 ${file.name}`);
  }
  async function appendTranscription(
    file: File,
    sectionId: string,
    trackId: string,
    source: "mic" | "file" = "mic",
  ) {
    const t0 = performance.now();
    const section = editor.current.current.sections.find(
        (s) => s.id === sectionId,
      ),
      track = section?.tracks.find((t) => t.id === trackId);
    if (!section || !track) throw new Error("原音轨已不存在");
    const result = await transcribeFile(
      file,
      section.bpm,
      KEY_OFFSETS[section.keySignature] + track.transposeSemitone,
    );
    const durationMs = Math.max(0, Math.round(performance.now() - t0));
    editor.change((p) => {
      const selected = selectSection(p, sectionId);
      return {
        ...selected,
        activeTrackId: trackId,
        tracks: selected.tracks.map((t) =>
          t.id === trackId
            ? {
                ...t,
                notation: [t.notation.trim(), result.notation]
                  .filter(Boolean)
                  .join(" "),
              }
            : t,
        ),
      };
    });
    oxTelemetry.track("humming_result", {
      source,
      result: result.noteCount > 0 ? "success" : "empty",
      note_count: result.noteCount,
      truncated: result.truncated,
      duration_ms: durationMs,
    });
    oxTelemetry.recordPerf("humming_transcribe", durationMs, result.noteCount > 0, {
      source,
      note_count: result.noteCount,
    });
    setView(0);
    notify(
      `已追加 ${result.noteCount} 个音符${result.truncated ? "（录音前 15 秒）" : ""}`,
    );
  }
  function audioSelected(file: File | undefined) {
    if (!file) return;
    const kind = importKind.current,
      section = project.activeSectionId,
      track = activeTrack?.id;
    editor.halt();
    void run(kind === "audio" ? "正在导入音频" : "正在识别旋律", async () => {
      if (kind === "audio") await attachAudio(file, section, 0, "file");
      else if (track) {
        oxTelemetry.track("humming_start", { source: "file" });
        await appendTranscription(file, section, track, "file");
      }
    });
  }
  const exportFile = (kind: "wav" | "midi" | "archive" | "share") =>
    void run(kind === "archive" ? "正在备份工程" : "正在导出", async () => {
      const t0 = performance.now();
      const snapshot = editor.current.current,
        name = safeName(snapshot.name);
      if (kind === "archive") {
        downloadBlob(await exportArchive(snapshot), `${name}.vibe`);
        const ms = Math.round(performance.now() - t0);
        oxTelemetry.track("archive_export", { result: "success", duration_ms: ms });
        oxTelemetry.recordPerf("archive_export", ms, true);
        notify("工程备份已导出，包含全部音频");
      } else if (kind === "midi") {
        downloadBlob(
          new Blob([exportMidi(snapshot) as BlobPart], { type: "audio/midi" }),
          `${name}.mid`,
        );
        const ms = Math.round(performance.now() - t0);
        oxTelemetry.track("export_midi", { result: "success", duration_ms: ms });
        notify(
          snapshot.sections.some((s) =>
            s.tracks.some((t) => t.type === "audio"),
          )
            ? "MIDI 已导出；音频轨请使用 WAV 或工程备份"
            : "MIDI 已导出",
        );
      } else {
        const blob = await renderProjectWav(snapshot, loadAudioClipBlob),
          file = new File([blob], `${name}.wav`, { type: "audio/wav" });
        const ms = Math.round(performance.now() - t0);
        if (kind === "share" && navigator.canShare?.({ files: [file] })) {
          try {
            await navigator.share({ files: [file], title: snapshot.name });
            oxTelemetry.track("share_wav", { result: "success", duration_ms: ms });
            oxTelemetry.recordPerf("export_wav", ms, true);
            notify("WAV 已分享");
          } catch (error) {
            if ((error as DOMException).name !== "AbortError") {
              downloadBlob(blob, file.name);
              oxTelemetry.track("export_wav", { result: "success", fallback: "share", duration_ms: ms });
              oxTelemetry.recordPerf("export_wav", ms, true);
              notify("分享不可用，WAV 已下载");
            }
          }
        } else {
          downloadBlob(blob, file.name);
          oxTelemetry.track("export_wav", { result: "success", duration_ms: ms });
          oxTelemetry.recordPerf("export_wav", ms, true);
          notify("WAV 已导出");
        }
      }
    });
  function phase(value: typeof recordPhase) {
    recordPhaseRef.current = value;
    setRecordPhase(value);
  }
  function closeRecord() {
    recordingSignal.current?.abort();
    recorder.current?.cancel();
    recorder.current = undefined;
    if (accompaniment) editor.halt();
    phase("idle");
    setRecordMode(null);
  }
  async function beginRecord() {
    phase("requesting");
    setRecordError("");
    setElapsed(0);
    setLevel(0);
    editor.halt();
    const controller = new AbortController();
    recordingSignal.current = controller;
    recordTarget.current = {
      section: project.activeSectionId,
      track: activeTrack?.id ?? "",
      offset:
        recordMode === "audio" ? Math.max(0, cursor - part.startSecond) : 0,
    };
    try {
      recorder.current = await startRecording(
        (time, rms) => {
          setElapsed(time);
          setLevel(rms);
        },
        recordMode === "humming" ? 15 : 180,
        () => {
          void finishRecord();
        },
        controller.signal,
      );
      if (controller.signal.aborted) {
        recorder.current.cancel();
        return;
      }
      phase("recording");
      if (recordMode === "humming") {
        oxTelemetry.track("humming_start", { source: "mic" });
      } else {
        oxTelemetry.track("audio_record_start", { accompaniment });
      }
      if (recordMode === "audio" && accompaniment) {
        const started = performance.now();
        await editor.play(cursor);
        recordTarget.current.offset -=
          (performance.now() - started) / 1000 + 0.05;
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      phase("idle");
      const denied = (error as DOMException).name === "NotAllowedError";
      if (denied) {
        oxTelemetry.track("humming_permission_denied", { mode: recordMode ?? "humming" });
      } else {
        oxTelemetry.recordError("RecordStartError", "begin_record", { mode: recordMode ?? "humming" });
      }
      setRecordError(
        denied
          ? "麦克风权限未开启。可以在浏览器设置中允许录音，或导入已有音频。"
          : error instanceof Error
            ? error.message
            : "无法启动录音",
      );
    }
  }
  async function finishRecord() {
    if (recordPhaseRef.current !== "recording" || !recorder.current) return;
    phase("processing");
    if (accompaniment) editor.halt();
    try {
      const file = await recorder.current.stop(),
        target = recordTarget.current;
      if (recordingSignal.current?.signal.aborted) return;
      if (recordMode === "humming")
        await appendTranscription(file, target.section, target.track, "mic");
      else await attachAudio(file, target.section, target.offset, "record");
      recorder.current = undefined;
      phase("idle");
      setRecordMode(null);
    } catch (error) {
      phase("idle");
      oxTelemetry.recordError("RecordFinishError", "finish_record", { mode: recordMode ?? "humming" });
      setRecordError(error instanceof Error ? error.message : "录音处理失败");
    }
  }
  const record = (mode: "audio" | "humming") => {
    setRecordMode(mode);
    setRecordError("");
    setElapsed(0);
    phase("idle");
  };
  const changeName = (name: string) => {
    if (nameAction === "saveAs") void run("保存工程", () => save(name));
    else if (nameAction === "rename") editor.change((p) => ({ ...p, name }));
    else if (nameAction === "section")
      editor.change((p) => ({
        ...p,
        sections: p.sections.map((s) =>
          s.id === p.activeSectionId ? { ...s, name } : s,
        ),
      }));
    setNameAction(null);
  };

  if (!editor.ready)
    return (
      <main className="loading-screen">
        <Loader2 className="spin" />
        <p>正在恢复工程</p>
      </main>
    );

  return (
    <div className="studio-shell">
      <div className="top-control-card">
        <header className="app-header">
          <div className="brand">
            <img src="/icons/icon-192.png" width="30" height="30" alt="" />
            <span>
              Vibe<span className="brand-space"> </span>Music
            </span>
            <small>STUDIO</small>
          </div>
          <div className="inline header-status">
            {!pwa.online && (
              <span className="offline-badge">
                <WifiOff size={14} />
                离线
              </span>
            )}
            <span className={`autosave ${editor.saveState}`}>
              {editor.saveState === "saving"
                ? "保存中"
                : editor.saveState === "saved"
                  ? "草稿已存本机"
                  : "保存失败"}
            </span>
            {pwa.canInstall && !pwa.installed && (
              <IconButton
                icon={Smartphone}
                label="安装 Vibe Music"
                onClick={() => void pwa.install()}
              />
            )}
          </div>
        </header>
        <section className="control-band" aria-label="工程与播放控制">
          <div className="project-row">
            <details className="file-menu">
              <summary>
                <FolderOpen size={18} />
                <span>文件</span>
                <ChevronDown size={12} />
              </summary>
              <div className="menu-panel">
                <button
                  disabled={locked}
                  onClick={(e) => {
                    e.currentTarget.closest("details")?.removeAttribute("open");
                    void run("新建工程", async () => {
                      await saveProject(editor.current.current);
                      editor.restore(createDefaultProject());
                      oxTelemetry.track("project_new");
                      setView(0);
                      notify("已新建工程，原草稿保留在工程列表");
                    });
                  }}
                >
                  <FilePlus2 size={16} />
                  新建工程
                </button>
                <button
                  disabled={locked}
                  onClick={(e) => {
                    e.currentTarget.closest("details")?.removeAttribute("open");
                    void run("保存工程", () => save());
                  }}
                >
                  <Save size={16} />
                  保存
                </button>
                <button
                  disabled={locked}
                  onClick={(e) => {
                    e.currentTarget.closest("details")?.removeAttribute("open");
                    setNameAction("saveAs");
                  }}
                >
                  <Pencil size={16} />
                  另存为
                </button>
                <button
                  disabled={locked}
                  onClick={(e) => {
                    e.currentTarget.closest("details")?.removeAttribute("open");
                    openFiles();
                  }}
                >
                  <FolderOpen size={16} />
                  打开工程
                </button>
                <hr />
                <button
                  disabled={locked}
                  onClick={(e) => {
                    e.currentTarget.closest("details")?.removeAttribute("open");
                    exportFile("wav");
                  }}
                >
                  <FileAudio size={16} />
                  导出 WAV
                </button>
                <button
                  disabled={locked}
                  onClick={(e) => {
                    e.currentTarget.closest("details")?.removeAttribute("open");
                    exportFile("midi");
                  }}
                >
                  <AudioLines size={16} />
                  导出 MIDI
                </button>
                <button
                  disabled={locked}
                  onClick={(e) => {
                    e.currentTarget.closest("details")?.removeAttribute("open");
                    exportFile("share");
                  }}
                >
                  <Share2 size={16} />
                  分享 WAV
                </button>
                <hr />
                <button
                  disabled={locked}
                  onClick={(e) => {
                    e.currentTarget.closest("details")?.removeAttribute("open");
                    exportFile("archive");
                  }}
                >
                  <HardDriveDownload size={16} />
                  备份工程（含音频）
                </button>
                <button
                  disabled={locked}
                  onClick={(e) => {
                    e.currentTarget.closest("details")?.removeAttribute("open");
                    archiveInput.current?.click();
                  }}
                >
                  <Upload size={16} />
                  导入工程
                </button>
                {!pwa.installed && (
                  <button
                    onClick={(e) => {
                      e.currentTarget
                        .closest("details")
                        ?.removeAttribute("open");
                      if (pwa.canInstall) void pwa.install();
                      else setInstallHelp(true);
                    }}
                  >
                    <Smartphone size={16} />
                    安装应用
                  </button>
                )}
              </div>
            </details>
            <button
              className="project-title"
              onClick={() => setNameAction("rename")}
              title="重命名工程"
            >
              <strong>{project.name}</strong>
              <small>
                v{project.version} · {project.version > 0 ? "本地工程" : "草稿"}
              </small>
            </button>
            <div className="transport">
              <IconButton
                icon={
                  transport === "loading"
                    ? Loader2
                    : transport === "playing"
                      ? Pause
                      : Play
                }
                className={`play-button ${transport === "loading" ? "spin-icon" : ""}`}
                label={
                  transport === "playing"
                    ? "暂停"
                    : transport === "loading"
                      ? "取消播放"
                      : "播放"
                }
                mobileLabel={
                  transport === "playing"
                    ? "暂停"
                    : transport === "loading"
                      ? "取消"
                      : "播放"
                }
                disabled={locked}
                onClick={() => {
                  if (transport === "playing" || transport === "loading")
                    editor.halt();
                  else void editor.play();
                }}
              />
              <IconButton
                icon={Square}
                label="停止"
                disabled={transport === "stopped" && cursor === 0}
                mobileLabel="停止"
                onClick={editor.stop}
              />
            </div>
            <span className="project-version native-only">VibeMusic 0.2.0</span>
            <div className="history-actions">
              <span className="toolbar-divider" />
              <IconButton
                icon={Undo2}
                label="撤销"
                disabled={!editor.canUndo || locked}
                onClick={() => editor.undo()}
              />
              <IconButton
                icon={Redo2}
                label="重做"
                disabled={!editor.canRedo || locked}
                onClick={() => editor.undo(true)}
              />
              <IconButton
                icon={Save}
                label="保存工程"
                disabled={locked}
                onClick={() => void run("保存工程", () => save())}
              />
            </div>
          </div>
          <div className="transport-position">
            <span
              className={transport === "playing" ? "playing-state" : "muted"}
            >
              <span className="native-only">
                播放进度{" "}
                {Math.round(
                  (cursor / Math.max(0.01, plan.totalDurationSec)) * 100,
                )}
                % ·{" "}
              </span>
              {
                {
                  stopped: "已停止",
                  loading: "准备播放",
                  playing: "播放中",
                  paused: "已暂停",
                }[transport]
              }
            </span>
            <input
              type="range"
              aria-label="播放进度"
              min={0}
              max={plan.totalDurationSec}
              step={0.01}
              value={cursor}
              onChange={(e) => editor.seek(Number(e.target.value))}
              disabled={locked}
            />
            <output>
              {timeLabel(cursor, true)}{" "}
              <span>/ {timeLabel(plan.totalDurationSec, true)}</span>
            </output>
          </div>
          <div className="section-row">
            <span className="field-label">片段</span>
            <div
              className="section-tabs"
              data-scroll-x
              role="tablist"
              aria-label="片段选择"
            >
              {project.sections.map((section, index) => (
                <button
                  key={section.id}
                  role="tab"
                  aria-selected={section.id === project.activeSectionId}
                  disabled={locked}
                  onClick={() => editor.switchSection(section.id)}
                  onDoubleClick={() => {
                    editor.switchSection(section.id);
                    setNameAction("section");
                  }}
                >
                  <small>{String(index + 1).padStart(2, "0")}</small>
                  {section.name}
                </button>
              ))}
            </div>
            <IconButton
              icon={Pencil}
              label="重命名片段"
              disabled={locked}
              onClick={() => setNameAction("section")}
            />
            <IconButton
              icon={Minus}
              label="删除片段"
              disabled={project.sections.length <= 1 || locked}
              onClick={() =>
                setConfirm({
                  title: "删除片段",
                  message: `删除「${part.section.name}」及其中的音轨？`,
                  action: () => {
                    editor.change(removeSection);
                    oxTelemetry.track("section_delete");
                    editor.halt(true);
                  },
                })
              }
            />
            <IconButton
              icon={Plus}
              label="添加片段"
              disabled={locked || project.sections.length >= 100}
              onClick={() => {
                editor.change(addSection);
                oxTelemetry.track("section_add");
                editor.halt(true);
              }}
            />
          </div>
          <div className="musical-settings">
            <label className="bpm-field">
              <span>BPM</span>
              <NumberField
                ariaLabel="BPM"
                value={project.bpm}
                min={40}
                max={220}
                onChange={(bpm) =>
                  editor.change((p) => ({ ...p, bpm }), { group: "bpm" })
                }
              />
              <input
                aria-label="速度"
                type="range"
                min={40}
                max={220}
                value={project.bpm}
                style={
                  {
                    "--range-progress": `${((project.bpm - 40) / 180) * 100}%`,
                  } as React.CSSProperties
                }
                onChange={(e) =>
                  editor.change(
                    (p) => ({ ...p, bpm: Number(e.target.value) }),
                    {
                      group: "bpm",
                    },
                  )
                }
              />
            </label>
            <label className="key-field">
              调号
              <select
                aria-label="调号"
                value={project.keySignature}
                onChange={(e) =>
                  editor.change((p) => ({
                    ...p,
                    keySignature: e.target.value as Project["keySignature"],
                    displayTransposeSemitone: undefined,
                  }))
                }
              >
                {KEY_SIGNATURES.map((key) => (
                  <option key={key}>{key}</option>
                ))}
              </select>
            </label>
            <div className="meter-field">
              <span>拍号</span>
              <select
                aria-label="拍号分子"
                value={project.timeSignature.numerator}
                onChange={(e) =>
                  editor.change((p) => ({
                    ...p,
                    timeSignature: {
                      ...p.timeSignature,
                      numerator: Number(e.target.value),
                    },
                  }))
                }
              >
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i + 1}>{i + 1}</option>
                ))}
              </select>
              <span>/</span>
              <select
                aria-label="拍号分母"
                value={project.timeSignature.denominator}
                onChange={(e) =>
                  editor.change((p) => ({
                    ...p,
                    timeSignature: {
                      ...p.timeSignature,
                      denominator: Number(e.target.value),
                    },
                  }))
                }
              >
                {[2, 4, 8, 16].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </div>
          </div>
          <p className="project-context native-only">
            <span>音高映射：{project.keySignature} 调</span>
            <span>
              片段 {project.sections.length} · 音轨 {project.tracks.length} ·
              拍号 {project.timeSignature.numerator}/
              {project.timeSignature.denominator}
            </span>
          </p>
        </section>
      </div>
      {pwa.needRefresh[0] && (
        <div className="update-bar">
          <RefreshCw size={16} />
          <span>新版本已准备好</span>
          <button
            disabled={locked || transport === "playing"}
            onClick={() =>
              void run("正在保存草稿", async () => {
                await saveSnapshot(editor.current.current);
                await pwa.updateServiceWorker(true);
              })
            }
          >
            保存并更新
          </button>
          <IconButton
            icon={X}
            label="稍后更新"
            onClick={() => pwa.needRefresh[1](false)}
          />
        </div>
      )}
      <main className="workspace">
        <section className="editor-panel" aria-label="谱面编辑">
          <div
            className="track-quick-selector"
            data-scroll-x
            role="tablist"
            aria-label="当前音轨"
          >
            {project.tracks.map((track, i) => {
              const Icon = trackIcon(track.type);
              return (
                <button
                  key={track.id}
                  role="tab"
                  aria-selected={track.id === project.activeTrackId}
                  style={
                    {
                      "--track-color": trackColors[i % trackColors.length],
                      "--native-track-color":
                        nativeTrackColors[i % nativeTrackColors.length],
                    } as React.CSSProperties
                  }
                  onClick={() =>
                    editor.change((p) => ({ ...p, activeTrackId: track.id }), {
                      history: false,
                      keepPlaying: true,
                    })
                  }
                >
                  <Icon size={15} />
                  {track.name}
                  <span className="native-only">
                    {" "}
                    (
                    {
                      {
                        melody: "旋律",
                        chord: "伴奏",
                        drum: "鼓组",
                        audio: "录音",
                      }[track.type]
                    }
                    )
                  </span>
                </button>
              );
            })}
          </div>
          <div
            className="view-tabs"
            role="tablist"
            aria-label="谱面视图"
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                e.preventDefault();
                const next = Math.max(
                  0,
                  Math.min(2, view + (e.key === "ArrowRight" ? 1 : -1)),
                );
                setView(next);
                (e.currentTarget.children[next] as HTMLElement).focus();
              }
            }}
          >
            {views.map((label, index) => (
              <button
                id={`view-tab-${index}`}
                aria-controls="score-panel"
                role="tab"
                tabIndex={view === index ? 0 : -1}
                aria-selected={view === index}
                key={label}
                onClick={() => setView(index)}
              >
                {label}
              </button>
            ))}
          </div>
          <div
            id="score-panel"
            role="tabpanel"
            aria-labelledby={`view-tab-${view}`}
            className="gesture-surface"
            {...swipe.handlers}
          >
            <div
              className="view-content"
              style={{ transform: `translateX(${swipe.shift}px)` }}
            >
              {view === 0 && activeTrack && analysis ? (
                activeTrack.type === "audio" ? (
                  <AudioTrackEditor
                    key={activeTrack.id}
                    track={activeTrack}
                    bpm={project.bpm}
                    onChange={(patch) =>
                      editor.updateTrack(activeTrack.id, patch)
                    }
                  />
                ) : (
                  <NotationEditor
                    key={activeTrack.id}
                    track={activeTrack}
                    analysis={analysis}
                    playhead={localBeat}
                    onChange={(notation, discrete) =>
                      editor.updateTrack(
                        activeTrack.id,
                        { notation },
                        false,
                        !discrete,
                      )
                    }
                    resetPlainModeToken={editor.plainModeToken}
                    isPlaying={transport === "playing"}
                    onPlayFrom={(beat) => {
                      editor.seek(
                        part.startSecond + beatsToSeconds(beat, project.bpm),
                      );
                      notify("已设置从该音开始播放");
                    }}
                    onHumming={() => record("humming")}
                    onImportHumming={() => triggerImport("humming")}
                    onSmart={() => setSmart(true)}
                    onError={notify}
                    busy={locked}
                  />
                )
              ) : view === 0 ? (
                <div className="empty-state">
                  当前片段没有音轨
                  <button onClick={() => addTrack("melody")}>
                    <Plus size={16} />
                    添加旋律
                  </button>
                </div>
              ) : null}
              <Suspense
                fallback={
                  <div className="empty-state">
                    <Loader2 className="spin" size={24} />
                    谱面加载中
                  </div>
                }
              >
                {view === 1 && (
                  <PianoRoll
                    part={part}
                    playhead={localBeat}
                    onSeek={(beat) =>
                      editor.seek(
                        part.startSecond + beatsToSeconds(beat, project.bpm),
                      )
                    }
                  />
                )}
                {view === 2 && <StaffScore part={part} playhead={localBeat} />}
              </Suspense>
            </div>
          </div>
          <footer className="editor-footer">
            <span>
              {part.section.name} · {project.keySignature} 调 ·{" "}
              {project.timeSignature.numerator}/
              {project.timeSignature.denominator}
            </span>
            <div className="page-indicators">
              {views.map((label, i) => (
                <button
                  key={label}
                  aria-label={`切换到${label}`}
                  aria-pressed={view === i}
                  onClick={() => setView(i)}
                />
              ))}
            </div>
            <span>{project.tracks.length} 轨</span>
          </footer>
        </section>
        <TrackDock
          tracks={project.tracks}
          activeId={project.activeTrackId}
          onSelect={(id) =>
            editor.change((p) => ({ ...p, activeTrackId: id }), {
              history: false,
              keepPlaying: true,
            })
          }
          onChange={editor.updateTrack}
          onAdd={addTrack}
          onImport={() => triggerImport("audio")}
          onRecord={() => record("audio")}
          onDelete={(track) =>
            setConfirm({
              title: "删除音轨",
              message: `删除「${track.name}」？`,
              action: () =>
                editor.change((p) => {
                  const tracks = p.tracks.filter((t) => t.id !== track.id);
                  return { ...p, tracks, activeTrackId: tracks[0]?.id ?? "" };
                }),
            })
          }
          busy={locked}
        />
      </main>
      <footer className="app-footer">
        <span>
          Vibe Music <span className="version">0.2.0</span>
        </span>
        <span>
          {pwa.offlineReady[0] || !pwa.online ? "离线可用" : "本地工作区"}
        </span>
      </footer>
      <input
        ref={audioInput}
        hidden
        type="file"
        accept={AUDIO_ACCEPT}
        onChange={(e) => {
          audioSelected(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={archiveInput}
        hidden
        type="file"
        accept=".vibe,.zip,.json,application/json,application/zip"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file)
            void run("正在导入工程", async () => {
              const imported = await importArchive(file);
              await saveProject(editor.current.current);
              editor.restore(touchProject(imported));
              oxTelemetry.track("archive_import", { result: "success" });
              notify("工程已导入");
            });
        }}
      />
      {(busy || editor.status) && (
        <div className={`toast ${busy ? "busy" : ""}`} role="status">
          {busy ? <Loader2 size={16} className="spin" /> : <Check size={16} />}
          <span>{busy || editor.status}</span>
        </div>
      )}
      {files && (
        <Modal title="本地工程" wide onClose={() => setFiles(null)}>
          <div className="project-file-list">
            {files.length ? (
              files.map((file) => (
                <div className="project-file-row" key={file.id}>
                  <button
                    disabled={locked}
                    onClick={() =>
                      void run("打开工程", async () => {
                        const loaded = await loadProject(file.id);
                        if (!loaded) throw new Error("工程不存在");
                        await saveSnapshot(editor.current.current);
                        if (file.id !== editor.current.current.id)
                          await saveProject(editor.current.current);
                        editor.restore(loaded, true);
                        oxTelemetry.track("project_load", { result: "success" });
                        setFiles(null);
                        setView(0);
                      })
                    }
                  >
                    <FolderOpen size={20} />
                    <span>
                      <strong>{file.name}</strong>
                      <small>
                        v{file.version} · {file.sectionCount} 片段 ·{" "}
                        {file.trackCount} 轨 ·{" "}
                        {new Date(file.updatedAt).toLocaleDateString()}
                      </small>
                    </span>
                  </button>
                  <IconButton
                    icon={Trash2}
                    label={`删除工程 ${file.name}`}
                    disabled={locked}
                    onClick={() =>
                      setConfirm({
                        title: "删除保存的工程",
                        message: `删除「${file.name}」的保存版本？当前编辑草稿会保留。`,
                        action: async () => {
                          await deleteProject(file.id);
                          oxTelemetry.track("project_delete", { result: "success" });
                          setFiles(await listProjects());
                        },
                      })
                    }
                  />
                </div>
              ))
            ) : (
              <p className="empty-state">还没有保存的工程</p>
            )}
          </div>
        </Modal>
      )}
      {nameAction && (
        <NameDialog
          title={
            nameAction === "saveAs"
              ? "另存为"
              : nameAction === "section"
                ? "片段名称"
                : "工程名称"
          }
          initial={
            nameAction === "saveAs"
              ? `${project.name} 副本`
              : nameAction === "section"
                ? part.section.name
                : project.name
          }
          onClose={() => setNameAction(null)}
          onSubmit={changeName}
        />
      )}
      {confirm && (
        <Modal
          presentation="alert"
          title={confirm.title}
          onClose={() => setConfirm(null)}
        >
          <p>{confirm.message}</p>
          <div className="dialog-actions">
            <button onClick={() => setConfirm(null)}>取消</button>
            <button
              className="danger"
              onClick={() => {
                const action = confirm.action;
                setConfirm(null);
                void run("正在处理", async () => {
                  await action();
                });
              }}
            >
              删除
            </button>
          </div>
        </Modal>
      )}
      {smart && (
        <SmartDialog
          onClose={() => setSmart(false)}
          onGenerate={(mode, option) => {
            try {
              const result = generateSmartChords(part.section, mode, option);
              editor.updateTrack(activeTrack.id, { notation: result.notation });
              oxTelemetry.track("smart_chord_generate", {
                result: "success",
                mode,
                option,
                bars: result.bars,
              });
              notify(`已生成 ${result.bars} 小节和弦`);
              setSmart(false);
            } catch (error) {
              oxTelemetry.track("smart_chord_generate", { result: "fail", mode });
              notify(error instanceof Error ? error.message : "生成失败");
            }
          }}
        />
      )}
      {recordMode && (
        <Modal
          title={recordMode === "humming" ? "哼唱录入" : "录制音频轨"}
          closeDisabled={recordPhase === "processing"}
          onClose={recordPhase === "processing" ? () => {} : closeRecord}
        >
          <div
            className={`recording-meter ${recordPhase === "recording" ? "recording" : ""}`}
          >
            <Mic size={28} />
            <output aria-live="off">{timeLabel(elapsed, true)}</output>
            <span>{recordMode === "humming" ? "15 秒" : "3 分钟"}</span>
            <div className="level-meter">
              <i style={{ width: `${Math.min(100, level * 400)}%` }} />
            </div>
          </div>
          {recordMode === "audio" && (
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={accompaniment}
                disabled={recordPhase !== "idle"}
                onChange={(e) => setAccompaniment(e.target.checked)}
              />
              播放伴奏
            </label>
          )}
          {recordError && (
            <p className="error-text" role="alert">
              {recordError}
            </p>
          )}
          <div className="dialog-actions">
            <button
              disabled={recordPhase === "processing"}
              onClick={closeRecord}
            >
              取消
            </button>
            {recordPhase === "recording" ? (
              <button className="danger" onClick={() => void finishRecord()}>
                <Square size={16} />
                停止并{recordMode === "humming" ? "转谱" : "添加"}
              </button>
            ) : (
              <button
                className="primary"
                disabled={recordPhase !== "idle"}
                onClick={() => void beginRecord()}
              >
                {recordPhase === "requesting" ||
                recordPhase === "processing" ? (
                  <Loader2 className="spin" size={16} />
                ) : (
                  <Mic size={16} />
                )}
                {recordPhase === "requesting"
                  ? "等待麦克风"
                  : recordPhase === "processing"
                    ? "处理中"
                    : "开始录音"}
              </button>
            )}
          </div>
        </Modal>
      )}
      {installHelp && (
        <Modal title="安装 Vibe Music" onClose={() => setInstallHelp(false)}>
          <Smartphone size={28} />
          <p>
            {/iPad|iPhone|iPod/.test(navigator.userAgent)
              ? "在 Safari 的分享菜单中选择“添加到主屏幕”。"
              : "通过浏览器菜单中的“安装应用”或“添加到主屏幕”安装。手机安装需要打开 HTTPS 版本。"}
          </p>
          <div className="dialog-actions">
            <button onClick={() => setInstallHelp(false)}>完成</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function NameDialog({
  title,
  initial,
  onClose,
  onSubmit,
}: {
  title: string;
  initial: string;
  onClose: () => void;
  onSubmit: (name: string) => void;
}) {
  const [name, setName] = useState(initial);
  return (
    <Modal presentation="alert" title={title} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onSubmit(name.trim());
        }}
      >
        <input
          className="name-input"
          autoFocus
          aria-label={title}
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="dialog-actions">
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button className="primary" disabled={!name.trim()}>
            确定
          </button>
        </div>
      </form>
    </Modal>
  );
}
function SmartDialog({
  onClose,
  onGenerate,
}: {
  onClose: () => void;
  onGenerate: (mode: "template" | "style", option: string) => void;
}) {
  const [mode, setMode] = useState<"template" | "style">("template"),
    [template, setTemplate] = useState("1564"),
    [style, setStyle] = useState("pop");
  return (
    <Modal title="智能和弦" onClose={onClose}>
      <div className="segmented">
        <button
          aria-pressed={mode === "template"}
          onClick={() => setMode("template")}
        >
          模板进行
        </button>
        <button
          aria-pressed={mode === "style"}
          onClick={() => setMode("style")}
        >
          风格智能
        </button>
      </div>
      <div className="chord-options">
        {mode === "template"
          ? CHORD_TEMPLATES.map((value) => (
              <label key={value}>
                <input
                  type="radio"
                  name="template"
                  checked={template === value}
                  onChange={() => setTemplate(value)}
                />
                <strong>{value.split("").join(" · ")}</strong>
              </label>
            ))
          : CHORD_STYLES.map((value) => (
              <label key={value.id}>
                <input
                  type="radio"
                  name="style"
                  checked={style === value.id}
                  onChange={() => setStyle(value.id)}
                />
                {value.label}
              </label>
            ))}
      </div>
      <div className="dialog-actions">
        <button onClick={onClose}>取消</button>
        <button
          className="primary"
          onClick={() =>
            onGenerate(mode, mode === "template" ? template : style)
          }
        >
          生成并替换
        </button>
      </div>
    </Modal>
  );
}
