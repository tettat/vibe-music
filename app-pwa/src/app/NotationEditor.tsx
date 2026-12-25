import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Braces,
  CircleHelp,
  FileAudio,
  Mic,
  Play,
  Sparkles,
  Volume2,
} from "lucide-react";
import type { ParsedEvent, Track, TrackAnalysis } from "../domain/model";
import {
  DRUM_LABELS,
  DYNAMIC_LEVELS,
  isAtomicToken,
  transposeToken,
} from "../domain/notation";
import { chordForRoot, DRUM_PATTERNS } from "../domain/smartChords";
import { auditionEvent } from "../audio/engine";
import { IconButton, Modal } from "./ui";

export function NotationEditor({
  track,
  analysis,
  playhead,
  onChange,
  onPlayFrom,
  onHumming,
  onImportHumming,
  onSmart,
  onError,
  busy,
  resetPlainModeToken,
  isPlaying,
}: {
  track: Track;
  analysis: TrackAnalysis;
  playhead: number | null;
  onChange: (notation: string, discrete?: boolean) => void;
  onPlayFrom: (beat: number) => void;
  onHumming: () => void;
  onImportHumming: () => void;
  onSmart: () => void;
  onError: (message: string) => void;
  busy: boolean;
  resetPlainModeToken: number;
  isPlaying: boolean;
}) {
  const [mode, setMode] = useState<"text" | "bubbles">("text"),
    [root, setRoot] = useState(1),
    [help, setHelp] = useState(false),
    [selected, setSelected] = useState<number | null>(null);
  useEffect(() => {
    setMode("text");
    setSelected(null);
    setRoot(1);
  }, [resetPlainModeToken, track.id]);
  const textarea = useRef<HTMLTextAreaElement>(null),
    cursor = useRef({ start: 0, end: 0 });
  useEffect(() => {
    setSelected(null);
    cursor.current = { start: 0, end: 0 };
  }, [track.id]);
  const capture = () => {
    if (textarea.current)
      cursor.current = {
        start: textarea.current.selectionStart,
        end: textarea.current.selectionEnd,
      };
  };
  const insert = (token: string) => {
    const { start, end } = cursor.current;
    const before = track.notation.slice(0, start),
      after = track.notation.slice(end);
    const prefix = before && !/\s$/.test(before) ? " " : "",
      suffix = after && !/^\s/.test(after) ? " " : "";
    const value = before + prefix + token + suffix + after,
      nextCursor = before.length + prefix.length + token.length + suffix.length;
    onChange(value, true);
    cursor.current = { start: nextCursor, end: nextCursor };
    if (mode === "text")
      requestAnimationFrame(() => {
        textarea.current?.focus();
        textarea.current?.setSelectionRange(nextCursor, nextCursor);
      });
  };
  const audition = (event: ParsedEvent) => {
    if (isPlaying) return;
    void auditionEvent(track, event).catch((error) =>
      onError(error instanceof Error ? error.message : "试听失败"),
    );
  };
  const selectedEvent =
    selected === null ? undefined : analysis.events[selected];
  const adjust = (delta: number) => {
    if (!selectedEvent) return;
    const linked = selectedEvent.tieGroupId
      ? analysis.events.filter((e) => e.tieGroupId === selectedEvent.tieGroupId)
      : [selectedEvent];
    let notation = track.notation;
    for (const event of [...linked].sort(
      (a, b) => b.sourceStart - a.sourceStart,
    )) {
      const next = transposeToken(event.source, delta);
      if (!next) return;
      notation =
        notation.slice(0, event.sourceStart) +
        next +
        notation.slice(event.sourceEnd);
    }
    onChange(notation, true);
  };
  const quickButton = (label: string, token: string, preview = false) => (
    <button
      key={label}
      className="token-key"
      aria-label={label}
      title={token}
      onPointerDown={(e) => e.preventDefault()}
      onClick={() => insert(token)}
    >
      <span>{label}</span>
      {preview && <code className="token-preview">{token}</code>}
    </button>
  );
  return (
    <div className={`notation-editor ${track.type}-notation`}>
      <div className="view-heading">
        <div className="inline">
          <h2>简谱编辑</h2>
          <span className="muted">
            <span className="native-only">当前音轨：</span>
            {track.name}
          </span>
        </div>
        <IconButton
          icon={CircleHelp}
          label="简谱规则"
          mobileLabel="? 规则"
          onClick={() => setHelp(true)}
        />
      </div>
      <div className="notation-tools">
        <div
          className="segmented small notation-mode"
          aria-label="简谱编辑模式"
        >
          <button
            aria-pressed={mode === "text"}
            onClick={() => setMode("text")}
          >
            文本
          </button>
          <button
            aria-pressed={mode === "bubbles"}
            onClick={() => setMode("bubbles")}
          >
            气泡
          </button>
        </div>
        {track.type === "melody" && (
          <div className="inline">
            <button
              className="text-command"
              disabled={busy}
              onClick={onHumming}
            >
              <Mic size={16} />
              哼唱录入
            </button>
            <button
              className="icon-button import-humming"
              aria-label="导入录音转简谱"
              title="导入录音转简谱"
              disabled={busy}
              onClick={onImportHumming}
            >
              <FileAudio size={16} />
              <span className="native-only">导入录音</span>
            </button>
          </div>
        )}
        {track.type === "chord" && (
          <button className="text-command" disabled={busy} onClick={onSmart}>
            <Sparkles size={16} />
            智能和弦
          </button>
        )}
      </div>
      {mode === "text" ? (
        <textarea
          ref={textarea}
          className="notation-input"
          aria-label={`${track.name}简谱`}
          value={track.notation}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          onSelect={capture}
          onBlur={capture}
          onChange={(e) => {
            onChange(e.target.value);
            cursor.current = {
              start: e.target.selectionStart,
              end: e.target.selectionEnd,
            };
          }}
        />
      ) : (
        <div className="bubble-stage" aria-label="简谱气泡">
          {analysis.events.length ? (
            analysis.events.map((event, index) => (
              <button
                key={event.id}
                className={`note-bubble ${!event.notes.length ? "rest" : ""} ${playhead !== null && playhead >= event.startBeat && playhead < event.startBeat + event.durationBeat ? "sounding" : ""}`}
                aria-label={`音符 ${event.source}，第 ${Number((event.startBeat + 1).toFixed(2))} 拍`}
                onClick={() => {
                  setSelected(index);
                  audition(event);
                }}
              >
                <strong>
                  {track.type === "drum"
                    ? event.pitches
                        .map((p) => DRUM_LABELS[p.degree - 1])
                        .join("·") || "休"
                    : event.source}
                </strong>
                <small>{Number(event.durationBeat.toFixed(3))} 拍</small>
              </button>
            ))
          ) : (
            <span className="empty-state">当前音轨没有音符</span>
          )}
        </div>
      )}
      <div className="quick-input" data-no-swipe>
        <div className="quick-row note-keys">
          {["1", "2", "3", "4", "5", "6", "7", "0"].map((token) =>
            quickButton(
              track.type === "drum" && token !== "0"
                ? DRUM_LABELS[Number(token) - 1]
                : token,
              token,
            ),
          )}
        </div>
        {track.type === "drum" ? (
          <div className="quick-row">
            {DRUM_PATTERNS.map((pattern) => (
              <button
                className="token-key"
                key={pattern.label}
                onClick={() => onChange(pattern.notation, true)}
              >
                {pattern.label}
              </button>
            ))}
          </div>
        ) : (
          <>
            <div
              className="quick-row native-root-keys"
              role="group"
              aria-label="选择和弦根音"
            >
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <button
                  key={n}
                  className="token-key"
                  aria-pressed={root === n}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => setRoot(n)}
                >
                  根音 {n}
                </button>
              ))}
            </div>
            <div className="quick-row">
              <label className="root-select">
                根音
                <select
                  aria-label="和弦根音"
                  value={root}
                  onChange={(e) => setRoot(Number(e.target.value))}
                >
                  {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              {(
                [
                  ["大三", "major"],
                  ["小三", "minor"],
                  ["属七", "seventh"],
                  ["大七", "maj7"],
                  ["小七", "min7"],
                  ["sus2", "sus2"],
                  ["sus4", "sus"],
                  ["dim", "diminished"],
                  ["aug", "aug"],
                ] as const
              ).flatMap(([label, quality]) => [
                quickButton(
                  label,
                  chordForRoot(root, quality, false) + "-",
                  true,
                ),
                quickButton(
                  `${label}短`,
                  "-" + chordForRoot(root, quality, false),
                  true,
                ),
              ])}
            </div>
            <div className="quick-row">
              {[...Object.keys(DYNAMIC_LEVELS), "<<", ">>", "!<", "!>"].map(
                (mark) => quickButton(mark, mark),
              )}
            </div>
          </>
        )}
      </div>
      <div className="diagnostics" aria-live="polite">
        {analysis.diagnostics.length ? (
          analysis.diagnostics.slice(0, 4).map((d, i) => (
            <button
              key={i}
              className={d.severity === "error" ? "error-text" : "warning-text"}
              onClick={() => {
                setMode("text");
                requestAnimationFrame(() => {
                  textarea.current?.focus();
                  textarea.current?.setSelectionRange(
                    d.position,
                    Math.min(track.notation.length, d.position + 1),
                  );
                });
              }}
            >
              {d.severity === "error" ? "语法" : "节拍"} · {d.message}
            </button>
          ))
        ) : (
          <span className="success-text">语法检查通过</span>
        )}
        <span>
          {analysis.events.length} 个事件 ·{" "}
          {Number(analysis.durationBeat.toFixed(2))} 拍
        </span>
      </div>
      {selectedEvent && (
        <Modal
          title={`音符 ${selectedEvent.source}`}
          onClose={() => setSelected(null)}
        >
          <div className="event-actions">
            <button
              className="primary"
              onClick={() => {
                onPlayFrom(selectedEvent.startBeat);
                setSelected(null);
              }}
            >
              <Play size={16} />
              从这里播放
            </button>
            <button onClick={() => audition(selectedEvent)}>
              <Volume2 size={16} />
              试听
            </button>
          </div>
          <div className="event-actions">
            <button
              disabled={!isAtomicToken(selectedEvent.source)}
              onClick={() => adjust(-1)}
            >
              <ArrowDown size={16} />
              半音
            </button>
            <button
              disabled={!isAtomicToken(selectedEvent.source)}
              onClick={() => adjust(1)}
            >
              <ArrowUp size={16} />
              半音
            </button>
            <button
              disabled={!isAtomicToken(selectedEvent.source)}
              onClick={() => adjust(-12)}
            >
              <ArrowDown size={16} />
              八度
            </button>
            <button
              disabled={!isAtomicToken(selectedEvent.source)}
              onClick={() => adjust(12)}
            >
              <ArrowUp size={16} />
              八度
            </button>
          </div>
          <p className="muted">
            {Number(selectedEvent.startBeat.toFixed(3))} 拍起 · 时值{" "}
            {Number(selectedEvent.durationBeat.toFixed(3))} 拍
          </p>
        </Modal>
      )}
      {help && (
        <Modal title="简谱规则" onClose={() => setHelp(false)}>
          <div className="notation-rules">
            <Braces size={24} />
            {[
              ["1 2 3 4 5 6 7 · 0", "音级与休止符；默认音符为半拍"],
              ["-1 · 1 · 1- · 1--", "四分之一拍 · 半拍 · 一拍 · 两拍"],
              ["#1 · b3 · n4", "升半音 · 降半音 · 还原"],
              ["1^ · 1_", "高八度 · 低八度"],
              ["[1 3 5]-", "和弦同时发声，整体一拍"],
              ["1 + 1-", "同音延音，合计一拍半"],
              ["(1 2 3)", "顺序分组，保持原时值"],
              ["ppp … fff · << … !<", "力度；渐强（渐弱使用 >> … !>）"],
            ].map(([syntax, meaning]) => (
              <div key={syntax}>
                <code>{syntax}</code>
                <span>{meaning}</span>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
