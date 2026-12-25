import { useEffect, useRef } from "react";
import {
  ChevronDown,
  FileAudio,
  Headphones,
  Mic,
  Minus,
  Plus,
  Trash2,
  Volume2,
  VolumeX,
  AudioLines,
  Music2,
  Piano,
  Drum,
} from "lucide-react";
import type { Track, TrackType } from "../domain/model";
import { INSTRUMENT_LABELS, TRACK_TYPE_LABELS } from "../domain/model";
import {
  drumPresetLabel,
  DRUM_INSTRUMENTS,
  MELODIC_INSTRUMENTS,
} from "../audio/instruments";
import { IconButton, trackColors, nativeTrackColors } from "./ui";

export const trackIcon = (type: TrackType) =>
  ({ melody: Music2, chord: Piano, drum: Drum, audio: AudioLines })[type];
export function TrackDock({
  tracks,
  activeId,
  onSelect,
  onChange,
  onAdd,
  onImport,
  onRecord,
  onDelete,
  busy,
}: {
  tracks: Track[];
  activeId: string;
  onSelect: (id: string) => void;
  onChange: (id: string, patch: Partial<Track>, mix?: boolean) => void;
  onAdd: (type: TrackType) => void;
  onImport: () => void;
  onRecord: () => void;
  onDelete: (track: Track) => void;
  busy: boolean;
}) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = list.current;
    if (!strip || strip.scrollWidth <= strip.clientWidth) return;
    const card = [...strip.children].find(
      (child) => (child as HTMLElement).dataset.trackId === activeId,
    ) as HTMLElement | undefined;
    if (!card) return;
    const left =
      card.getBoundingClientRect().left -
      strip.getBoundingClientRect().left +
      strip.scrollLeft;
    strip.scrollTo({ left, behavior: "instant" });
  }, [activeId]);
  return (
    <aside className="track-dock" aria-label="音轨控制">
      <div className="dock-heading">
        <div className="inline">
          <h2>音轨</h2>
          <span className="count">{tracks.length}</span>
        </div>
        <div className="native-add-tracks" aria-label="快速添加音轨">
          {(["melody", "chord", "drum"] as TrackType[]).map((type) => (
            <button
              key={type}
              aria-label={`添加${TRACK_TYPE_LABELS[type]}`}
              disabled={busy || tracks.length >= 64}
              onClick={() => onAdd(type)}
            >
              <Plus size={15} />
              {TRACK_TYPE_LABELS[type]}
            </button>
          ))}
        </div>
        <details className="add-menu">
          <summary aria-label="添加音轨" title="添加音轨">
            <Plus size={18} />
            <ChevronDown size={12} />
          </summary>
          <div className="menu-panel">
            {(["melody", "chord", "drum"] as TrackType[]).map((type) => {
              const Icon = trackIcon(type);
              return (
                <button
                  key={type}
                  disabled={busy || tracks.length >= 64}
                  onClick={(e) => {
                    e.currentTarget.closest("details")?.removeAttribute("open");
                    onAdd(type);
                  }}
                >
                  <Icon size={16} />
                  添加{TRACK_TYPE_LABELS[type]}
                </button>
              );
            })}
            <hr />
            <button
              disabled={busy}
              onClick={(e) => {
                e.currentTarget.closest("details")?.removeAttribute("open");
                onImport();
              }}
            >
              <FileAudio size={16} />
              导入音频文件
            </button>
            <button
              disabled={busy}
              onClick={(e) => {
                e.currentTarget.closest("details")?.removeAttribute("open");
                onRecord();
              }}
            >
              <Mic size={16} />
              录制音频轨
            </button>
          </div>
        </details>
      </div>
      <div className="track-list" ref={list} data-scroll-x>
        {tracks.map((track, index) => {
          const selected = track.id === activeId,
            Icon = trackIcon(track.type),
            color = trackColors[index % trackColors.length];
          const instruments =
            track.type === "drum" ? DRUM_INSTRUMENTS : MELODIC_INSTRUMENTS;
          return (
            <article
              key={track.id}
              data-track-id={track.id}
              aria-label={`音轨 ${track.name}`}
              className={`track-item ${selected ? "selected" : ""}`}
              style={
                {
                  "--track-color": color,
                  "--native-track-color":
                    nativeTrackColors[index % nativeTrackColors.length],
                } as React.CSSProperties
              }
              onFocusCapture={() => {
                if (!selected) onSelect(track.id);
              }}
            >
              <div className="track-head">
                <button
                  className="track-select"
                  aria-pressed={selected}
                  onClick={() => onSelect(track.id)}
                >
                  <Icon size={18} />
                  <span>
                    <strong>{track.name}</strong>
                    <small>
                      {TRACK_TYPE_LABELS[track.type]}
                      {track.type !== "audio"
                        ? ` · ${INSTRUMENT_LABELS[track.instrument]}`
                        : ""}
                    </small>
                  </span>
                </button>
                <div className="inline compact">
                  <IconButton
                    icon={track.mute ? VolumeX : Volume2}
                    label={`${track.mute ? "取消静音" : "静音"} ${track.name}`}
                    aria-pressed={track.mute}
                    className={track.mute ? "active" : ""}
                    onClick={() =>
                      onChange(track.id, { mute: !track.mute }, true)
                    }
                  />
                  <IconButton
                    icon={Headphones}
                    label={`独奏 ${track.name}`}
                    aria-pressed={track.solo}
                    className={track.solo ? "active" : ""}
                    onClick={() =>
                      onChange(track.id, { solo: !track.solo }, true)
                    }
                  />
                </div>
              </div>
              <div className="track-settings">
                <label className="track-name">
                  名称
                  <input
                    aria-label="音轨名称"
                    value={track.name}
                    maxLength={50}
                    onChange={(e) =>
                      onChange(track.id, { name: e.target.value })
                    }
                  />
                </label>
                {track.type !== "audio" && (
                  <>
                    <div className="segmented small">
                      <button
                        aria-pressed={track.instrumentEngine === "synth"}
                        onClick={() =>
                          onChange(track.id, { instrumentEngine: "synth" })
                        }
                      >
                        合成
                      </button>
                      <button
                        aria-pressed={track.instrumentEngine === "sampled"}
                        onClick={() =>
                          onChange(track.id, { instrumentEngine: "sampled" })
                        }
                      >
                        采样
                      </button>
                    </div>
                    <label className="instrument-select">
                      乐器
                      <select
                        aria-label="乐器"
                        value={track.instrument}
                        onChange={(e) =>
                          onChange(track.id, {
                            instrument: e.target.value as Track["instrument"],
                          })
                        }
                      >
                        {instruments.map((id) => (
                          <option key={id} value={id}>
                            {id === "tight"
                              ? (drumPresetLabel({
                                  ...track,
                                  instrument: id,
                                }) ?? INSTRUMENT_LABELS[id])
                              : INSTRUMENT_LABELS[id]}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
                <label className="slider-field">
                  <span>
                    音量 <output>{Math.round(track.volume * 100)}%</output>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    aria-label={`${track.name}音量`}
                    value={track.volume}
                    style={
                      {
                        "--range-progress": `${track.volume * 100}%`,
                      } as React.CSSProperties
                    }
                    onChange={(e) =>
                      onChange(
                        track.id,
                        { volume: Number(e.target.value) },
                        true,
                      )
                    }
                  />
                </label>
                <label className="slider-field">
                  <span>
                    声像{" "}
                    <output>
                      {track.pan === 0
                        ? "中央"
                        : `${track.pan < 0 ? "L" : "R"} ${Math.round(Math.abs(track.pan) * 100)}`}
                    </output>
                  </span>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.01}
                    aria-label={`${track.name}声像`}
                    value={track.pan}
                    style={
                      {
                        "--range-progress": `${((track.pan + 1) / 2) * 100}%`,
                      } as React.CSSProperties
                    }
                    onChange={(e) =>
                      onChange(track.id, { pan: Number(e.target.value) }, true)
                    }
                  />
                </label>
                {track.type !== "audio" && track.type !== "drum" && (
                  <div className="transpose-field">
                    <span>移调</span>
                    <IconButton
                      icon={Minus}
                      label="音轨降低半音"
                      disabled={track.transposeSemitone <= -24}
                      onClick={() =>
                        onChange(track.id, {
                          transposeSemitone: track.transposeSemitone - 1,
                        })
                      }
                    />
                    <output>
                      {track.transposeSemitone > 0 ? "+" : ""}
                      {track.transposeSemitone}
                    </output>
                    <IconButton
                      icon={Plus}
                      label="音轨升高半音"
                      disabled={track.transposeSemitone >= 24}
                      onClick={() =>
                        onChange(track.id, {
                          transposeSemitone: track.transposeSemitone + 1,
                        })
                      }
                    />
                    <input
                      type="range"
                      aria-label="音轨移调"
                      min={-24}
                      max={24}
                      value={track.transposeSemitone}
                      style={
                        {
                          "--range-progress": `${((track.transposeSemitone + 24) / 48) * 100}%`,
                        } as React.CSSProperties
                      }
                      onChange={(e) =>
                        onChange(track.id, {
                          transposeSemitone: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                )}
                {track.type !== "audio" && (
                  <>
                    <label className="checkbox-label humanize-toggle">
                      <input
                        type="checkbox"
                        checked={track.humanizeEnabled}
                        onChange={(e) =>
                          onChange(track.id, {
                            humanizeEnabled: e.target.checked,
                          })
                        }
                      />
                      人性化演奏
                    </label>
                    {track.humanizeEnabled && (
                      <label className="slider-field">
                        <span>
                          强度{" "}
                          <output>{Math.round(track.humanize * 100)}%</output>
                        </span>
                        <input
                          type="range"
                          aria-label="人性化强度"
                          min={0}
                          max={1}
                          step={0.01}
                          value={track.humanize}
                          style={
                            {
                              "--range-progress": `${track.humanize * 100}%`,
                            } as React.CSSProperties
                          }
                          onChange={(e) =>
                            onChange(track.id, {
                              humanize: Number(e.target.value),
                            })
                          }
                        />
                      </label>
                    )}
                  </>
                )}
                <div className="track-footer">
                  <span>
                    {track.type === "audio"
                      ? `${track.audioClip?.startOffsetSec.toFixed(3) ?? "0"} s 起`
                      : track.instrumentEngine === "sampled"
                        ? "采样引擎"
                        : "合成引擎"}
                  </span>
                  <IconButton
                    icon={Trash2}
                    label={`删除 ${track.name}`}
                    disabled={tracks.length <= 1 || busy}
                    onClick={() => onDelete(track)}
                  />
                </div>
              </div>
            </article>
          );
        })}
      </div>
      <div className="dock-actions">
        <button className="text-command" disabled={busy} onClick={onImport}>
          <FileAudio size={16} />
          导入音频
        </button>
        <button className="text-command" disabled={busy} onClick={onRecord}>
          <Mic size={16} />
          录音
        </button>
      </div>
    </aside>
  );
}
