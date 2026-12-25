import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, RotateCcw, Volume2 } from "lucide-react";
import type { Track } from "../domain/model";
import { clamp } from "../domain/project";
import { IconButton, NumberField, timeLabel } from "./ui";
import { useTheme } from "./useTheme";

export function AudioTrackEditor({
  track,
  bpm,
  onChange,
}: {
  track: Track;
  bpm: number;
  onChange: (patch: Partial<Track>) => void;
}) {
  const theme = useTheme();
  const clip = track.audioClip;
  const host = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    drag = useRef<{ x: number; offset: number; pps: number }>();
  const [width, setWidth] = useState(600),
    [snap, setSnap] = useState(false),
    [zoom, setZoom] = useState(1);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    if (host.current) observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  const preRoll = Math.min(5, clip?.durationSec ?? 0),
    range =
      Math.max(
        12,
        (clip?.durationSec ?? 0) + Math.max(0, clip?.startOffsetSec ?? 0) + 2,
      ) / zoom;
  const pps = Math.max(1, (width - 28) / (range + preRoll));
  const origin = 14 + preRoll * pps;
  useEffect(() => {
    const el = canvas.current;
    if (!el || !clip) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = width * dpr;
    el.height = 200 * dpr;
    const ctx = el.getContext("2d")!;
    ctx.scale(dpr, dpr);
    ctx.fillStyle = theme.paper;
    ctx.fillRect(0, 0, width, 200);
    const step = Math.max(0.5, Math.ceil(range / 10));
    ctx.font = "10px system-ui";
    for (let sec = -Math.floor(preRoll); sec < range; sec += step) {
      const x = origin + sec * pps;
      ctx.strokeStyle = theme.grid;
      ctx.beginPath();
      ctx.moveTo(x, 26);
      ctx.lineTo(x, 200);
      ctx.stroke();
      ctx.fillStyle = theme.muted;
      ctx.fillText(`${sec}s`, x + 4, 18);
    }
    const left = origin + clip.startOffsetSec * pps,
      clipWidth = clip.durationSec * pps;
    ctx.fillStyle = theme.dark ? "#29473b" : "#d6e9dd";
    ctx.fillRect(left, 42, clipWidth, 128);
    ctx.strokeStyle = "#29836e";
    ctx.strokeRect(left + 0.5, 42.5, clipWidth, 128);
    ctx.fillStyle = "#2a866e";
    clip.waveform.forEach((peak, i) => {
      const x = left + (i / clip.waveform.length) * clipWidth;
      ctx.fillRect(
        x,
        106 - Math.max(1.5, peak * 52),
        Math.max(1, (clipWidth / clip.waveform.length) * 0.55),
        Math.max(3, peak * 104),
      );
    });
    ctx.fillStyle = "#c05846";
    ctx.fillRect(origin, 26, 2, 156);
    ctx.fillStyle = theme.ink;
    ctx.fillText(
      `${clip.startOffsetSec >= 0 ? "+" : ""}${clip.startOffsetSec.toFixed(3)} s`,
      Math.max(5, left + 6),
      188,
    );
  }, [clip, origin, pps, preRoll, range, width, theme.dark, theme.mobile]);
  if (!clip) return <p className="empty-state">请导入音频</p>;
  const offset = (value: number, quantize = false) => {
    const snapped =
      quantize && snap ? Math.round(value / (60 / bpm)) * (60 / bpm) : value;
    onChange({
      audioClip: {
        ...clip,
        startOffsetSec:
          Math.round(clamp(snapped, -clip.durationSec + 0.01, 3600) * 1000) /
          1000,
      },
    });
  };
  return (
    <div className="audio-editor" data-no-swipe>
      <div className="view-heading">
        <div className="inline">
          <Volume2 size={18} />
          <h2>{track.name}</h2>
        </div>
        <span className="muted">
          {timeLabel(clip.durationSec, true)} ·{" "}
          {clip.sampleRate
            ? `${Math.round(clip.sampleRate / 100) / 10} kHz`
            : "音频"}
        </span>
      </div>
      <p className="clip-file">{clip.fileName}</p>
      <div ref={host} className="waveform-wrap">
        <canvas
          ref={canvas}
          style={{ width: "100%", height: 200 }}
          tabIndex={0}
          role="slider"
          aria-label="拖动音频对齐时间"
          aria-valuemin={-clip.durationSec}
          aria-valuemax={3600}
          aria-valuenow={clip.startOffsetSec}
          aria-valuetext={`${clip.startOffsetSec.toFixed(3)} 秒`}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, offset: clip.startOffsetSec, pps };
          }}
          onPointerMove={(e) => {
            if (drag.current)
              offset(
                drag.current.offset +
                  (e.clientX - drag.current.x) / drag.current.pps,
                true,
              );
          }}
          onPointerUp={() => {
            drag.current = undefined;
          }}
          onPointerCancel={() => {
            drag.current = undefined;
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              offset(
                clip.startOffsetSec +
                  (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 0.25 : 0.05),
              );
            }
          }}
        />
      </div>
      <div className="alignment-controls">
        <label>
          起点（秒）
          <NumberField
            ariaLabel="音频起点秒数"
            min={-clip.durationSec + 0.01}
            max={3600}
            step={0.01}
            value={Number(clip.startOffsetSec.toFixed(3))}
            onChange={offset}
          />
        </label>
        <div className="inline">
          <IconButton
            icon={ChevronLeft}
            label="提前 50 毫秒"
            onClick={() => offset(clip.startOffsetSec - 0.05)}
          />
          <IconButton
            icon={RotateCcw}
            label="起点归零"
            onClick={() => offset(0)}
          />
          <IconButton
            icon={ChevronRight}
            label="延后 50 毫秒"
            onClick={() => offset(clip.startOffsetSec + 0.05)}
          />
        </div>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={snap}
            onChange={(e) => setSnap(e.target.checked)}
          />
          吸附节拍
        </label>
      </div>
      <label className="slider-field">
        <span>时间微调</span>
        <input
          aria-label="音频时间微调"
          type="range"
          min={Math.max(-30, -clip.durationSec + 0.01)}
          max={Math.max(30, clip.startOffsetSec)}
          step={0.01}
          value={clip.startOffsetSec}
          onChange={(e) => offset(Number(e.target.value))}
        />
      </label>
      <label className="slider-field">
        <span>波形缩放</span>
        <input
          aria-label="波形缩放"
          type="range"
          min={0.5}
          max={4}
          step={0.25}
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
        />
      </label>
    </div>
  );
}
