import { useEffect, useMemo, useRef, useState } from "react";
import { deleteRecording, fetchRecordingDetail, fetchRecordings, saveLabel, uploadRecording } from "./api";
import type { Point, RecordingDetail, RecordingListItem, Segment } from "./types";

type PolyPoint = { x: number; y: number };

type RecorderRuntime = {
  stream: MediaStream;
  audioContext: AudioContext;
  source: MediaStreamAudioSourceNode;
  processor: ScriptProcessorNode;
  silentGain: GainNode;
  chunks: Float32Array[];
  sampleRate: number;
  timerId: number;
};

type HoverData = {
  t: number;
  midi: number;
  x: number;
  y: number;
};

const MAX_RECORD_SECONDS = 15;

function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function toPolyline(points: PolyPoint[]) {
  return points.map((p) => `${p.x},${p.y}`).join(" ");
}

function midiToNoteName(midi: number) {
  const names = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
  const name = names[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${name}${octave}`;
}

function midiToFrequencyHz(midi: number) {
  return 440 * 2 ** ((midi - 69) / 12);
}

function buildLinearTicks(min: number, max: number, maxCount = 8) {
  const span = Math.max(1, max - min);
  const rough = span / Math.max(1, maxCount - 1);
  const steps = [0.25, 0.5, 1, 2, 3, 4, 6, 8, 12];
  const step = steps.find((item) => item >= rough) ?? Math.ceil(rough);
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let value = start; value <= end + 1e-9; value += step) {
    ticks.push(Number(value.toFixed(3)));
  }
  return ticks;
}

function mergeChunks(chunks: Float32Array[]) {
  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

function encodeWavPcm16(samples: Float32Array, sampleRate: number) {
  const bytesPerSample = 2;
  const blockAlign = bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const pcm = clamped < 0 ? clamped * 32768 : clamped * 32767;
    view.setInt16(44 + i * 2, Math.round(pcm), true);
  }

  return new Blob([buffer], { type: "audio/wav" });
}

function WaveformChart({ points }: { points: Point[] }) {
  const width = 900;
  const height = 190;

  const polyline = useMemo(() => {
    if (!points.length) return "";
    const maxTime = points[points.length - 1]?.t || 1;
    const mapped = points.map((p) => ({
      x: (p.t / maxTime) * width,
      y: height - (Math.min(1, p.amp ?? 0) * (height - 20) + 10),
    }));
    return toPolyline(mapped);
  }, [points]);

  if (!points.length) return <div className="empty-box">暂无波形数据</div>;
  return (
    <svg className="plot" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      <rect x="0" y="0" width={width} height={height} fill="transparent" />
      <polyline points={polyline} fill="none" stroke="#45aa8a" strokeWidth="2.2" />
    </svg>
  );
}

function PitchChart({ raw, smooth, segments }: { raw: Point[]; smooth: Point[]; segments: Segment[] }) {
  const width = 960;
  const height = 320;
  const margin = { top: 20, right: 20, bottom: 38, left: 110 };
  const plotLeft = margin.left;
  const plotTop = margin.top;
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const plotRight = plotLeft + plotWidth;
  const plotBottom = plotTop + plotHeight;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hover, setHover] = useState<HoverData | null>(null);

  const allMidi = [...raw, ...smooth].map((p) => p.midi).filter((m): m is number => m != null);
  if (!allMidi.length) return <div className="empty-box">暂无音高轨迹</div>;

  const minMidi = Math.floor(Math.min(...allMidi)) - 1;
  const maxMidi = Math.ceil(Math.max(...allMidi)) + 1;
  const maxTime = Math.max(raw[raw.length - 1]?.t ?? 1, smooth[smooth.length - 1]?.t ?? 1, 0.1);

  const mapX = (timeSec: number) => plotLeft + (timeSec / maxTime) * plotWidth;
  const mapY = (midi: number) =>
    plotTop + (1 - (midi - minMidi) / Math.max(1e-6, maxMidi - minMidi)) * plotHeight;

  const rawPolyline = toPolyline(
    raw
      .map((point) =>
        point.midi == null
          ? null
          : {
              x: mapX(point.t),
              y: mapY(point.midi),
            },
      )
      .filter((point): point is PolyPoint => point !== null),
  );

  const smoothMapped = smooth
    .map((point) =>
      point.midi == null
        ? null
        : {
            t: point.t,
            midi: point.midi,
            x: mapX(point.t),
            y: mapY(point.midi),
          },
    )
    .filter((point): point is HoverData => point !== null);

  const smoothPolyline = toPolyline(smoothMapped.map((point) => ({ x: point.x, y: point.y })));
  const yTicks = buildLinearTicks(minMidi, maxMidi, maxMidi - minMidi <= 16 ? maxMidi - minMidi + 1 : 8);
  const xTicks = buildLinearTicks(0, maxTime, 9);

  function handleMouseMove(event: React.MouseEvent<SVGSVGElement>) {
    if (!svgRef.current || smoothMapped.length === 0) return;
    const rect = svgRef.current.getBoundingClientRect();
    const localX = ((event.clientX - rect.left) / rect.width) * width;
    const clampedX = Math.max(plotLeft, Math.min(plotRight, localX));
    const targetTime = ((clampedX - plotLeft) / plotWidth) * maxTime;

    let nearest = smoothMapped[0];
    let minDistance = Math.abs(smoothMapped[0].t - targetTime);
    for (let i = 1; i < smoothMapped.length; i += 1) {
      const candidate = smoothMapped[i];
      const distance = Math.abs(candidate.t - targetTime);
      if (distance < minDistance) {
        minDistance = distance;
        nearest = candidate;
      }
    }
    setHover(nearest);
  }

  return (
    <>
      <svg
        ref={svgRef}
        className="plot pitch-plot"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHover(null)}
      >
        <rect x="0" y="0" width={width} height={height} fill="transparent" />

        {segments.map((segment, index) => {
          const startX = mapX(segment.startSec);
          const endX = mapX(segment.endSec);
          return (
            <g key={`${segment.startSec}-${segment.endSec}-${index}`}>
              <rect
                x={startX}
                y={plotTop}
                width={Math.max(1, endX - startX)}
                height={plotHeight}
                fill={index % 2 === 0 ? "rgba(97, 154, 214, 0.06)" : "rgba(79, 179, 151, 0.06)"}
              />
              <line x1={startX} y1={plotTop} x2={startX} y2={plotBottom} stroke="#6f9fcf" strokeDasharray="3 3" />
              <line x1={endX} y1={plotTop} x2={endX} y2={plotBottom} stroke="#cc8f5a" strokeDasharray="3 3" />
            </g>
          );
        })}

        {yTicks.map((tick) => {
          const y = mapY(tick);
          const midi = Math.round(tick);
          const note = midiToNoteName(midi);
          const hz = midiToFrequencyHz(midi);
          return (
            <g key={`y-${tick}`}>
              <line x1={plotLeft} y1={y} x2={plotRight} y2={y} stroke="#e6eff5" />
              <text x={plotLeft - 8} y={y + 4} fontSize="10" fill="#597488" textAnchor="end">
                {note} {hz.toFixed(1)}Hz
              </text>
            </g>
          );
        })}

        {xTicks.map((tick) => {
          const x = mapX(tick);
          return (
            <g key={`x-${tick}`}>
              <line x1={x} y1={plotTop} x2={x} y2={plotBottom} stroke="#eef5f9" />
              <text x={x} y={plotBottom + 14} fontSize="10" fill="#5f788c" textAnchor="middle">
                {tick.toFixed(2)}s
              </text>
            </g>
          );
        })}

        <line x1={plotLeft} y1={plotBottom} x2={plotRight} y2={plotBottom} stroke="#8da4b5" />
        <line x1={plotLeft} y1={plotTop} x2={plotLeft} y2={plotBottom} stroke="#8da4b5" />
        <text x={(plotLeft + plotRight) / 2} y={height - 8} textAnchor="middle" fontSize="11" fill="#466176">
          时间（秒）
        </text>
        <text x={plotLeft + 6} y={plotTop - 5} fontSize="11" fill="#466176">
          音高（音名 + 频率）
        </text>

        <polyline points={rawPolyline} fill="none" stroke="#6e90c6" strokeWidth="1.2" opacity="0.4" />
        <polyline points={smoothPolyline} fill="none" stroke="#de715f" strokeWidth="2.5" />

        {hover && (
          <g>
            <line x1={hover.x} y1={plotTop} x2={hover.x} y2={plotBottom} stroke="#6489af" strokeDasharray="4 3" />
            <line x1={plotLeft} y1={hover.y} x2={plotRight} y2={hover.y} stroke="#6489af" strokeDasharray="4 3" />
            <circle cx={hover.x} cy={hover.y} r="4" fill="#de715f" />
            <rect
              x={Math.min(plotRight - 180, hover.x + 8)}
              y={Math.max(plotTop + 4, hover.y - 52)}
              width="176"
              height="48"
              rx="6"
              fill="rgba(28, 41, 54, 0.88)"
            />
            <text
              x={Math.min(plotRight - 172, hover.x + 14)}
              y={Math.max(plotTop + 20, hover.y - 36)}
              fill="#ffffff"
              fontSize="10"
            >
              t={hover.t.toFixed(3)}s
            </text>
            <text
              x={Math.min(plotRight - 172, hover.x + 14)}
              y={Math.max(plotTop + 34, hover.y - 22)}
              fill="#ffffff"
              fontSize="10"
            >
              MIDI={hover.midi.toFixed(2)} ({midiToNoteName(Math.round(hover.midi))})
            </text>
            <text
              x={Math.min(plotRight - 172, hover.x + 14)}
              y={Math.max(plotTop + 48, hover.y - 8)}
              fill="#ffffff"
              fontSize="10"
            >
              freq={midiToFrequencyHz(hover.midi).toFixed(2)}Hz
            </text>
          </g>
        )}
      </svg>
      {segments.length > 0 && (
        <div className="segment-chip-row">
          {segments.map((segment, index) => (
            <span key={`${segment.startSec}-${segment.endSec}-${index}`} className="segment-chip">
              #{index + 1} {segment.startSec.toFixed(3)}s - {segment.endSec.toFixed(3)}s
            </span>
          ))}
        </div>
      )}
    </>
  );
}

function ProcessRail({ hasDetail }: { hasDetail: boolean }) {
  const steps = ["1. 上传或录音", "2. YIN 逐帧音高", "3. 平滑与切分", "4. 量化转简谱", "5. 打标与评估"];
  return (
    <div className="process-rail">
      {steps.map((step, idx) => (
        <div key={step} className={`process-item ${hasDetail || idx === 0 ? "active" : ""}`}>
          {step}
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const [items, setItems] = useState<RecordingListItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<RecordingDetail | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [bpm, setBpm] = useState(96);
  const [transpose, setTranspose] = useState(0);

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const [labelText, setLabelText] = useState("");
  const [labelNotes, setLabelNotes] = useState("");
  const [labelTag, setLabelTag] = useState("");

  const recorderRef = useRef<RecorderRuntime | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);

  async function refreshList() {
    setLoadingList(true);
    try {
      const next = await fetchRecordings();
      setItems(next);

      if (!selectedId && next[0]) {
        setSelectedId(next[0].id);
      } else if (selectedId && !next.find((item) => item.id === selectedId)) {
        setSelectedId(next[0]?.id ?? null);
      }

      if (playingId && !next.find((item) => item.id === playingId)) {
        audioRef.current?.pause();
        setPlayingId(null);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingList(false);
    }
  }

  useEffect(() => {
    const audio = new Audio();
    audio.preload = "metadata";
    const onEnded = () => setPlayingId(null);
    audio.addEventListener("ended", onEnded);
    audioRef.current = audio;

    return () => {
      audio.pause();
      audio.removeEventListener("ended", onEnded);
      audio.src = "";
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    void refreshList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }

    setLoadingDetail(true);
    fetchRecordingDetail(selectedId)
      .then((data) => {
        setDetail(data);
        setLabelText(data.label?.expectedNotation ?? "");
        setLabelNotes(data.label?.notes ?? "");
        setLabelTag(data.label?.tag ?? "");
      })
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoadingDetail(false));
  }, [selectedId]);

  function isMicAllowedContext() {
    if (window.isSecureContext) return true;
    const host = window.location.hostname;
    return host === "localhost" || host === "127.0.0.1";
  }

  async function stopRecording(options?: { auto?: boolean; upload?: boolean }) {
    const runtime = recorderRef.current;
    if (!runtime) return null;

    recorderRef.current = null;
    window.clearInterval(runtime.timerId);
    setIsRecording(false);
    setRecordingSeconds(0);

    runtime.processor.disconnect();
    runtime.source.disconnect();
    runtime.silentGain.disconnect();
    runtime.stream.getTracks().forEach((track) => track.stop());
    await runtime.audioContext.close();

    const merged = mergeChunks(runtime.chunks);
    if (!merged.length) {
      setError("录音为空，未生成文件。");
      return null;
    }

    const blob = encodeWavPcm16(merged, runtime.sampleRate);
    const nextFile = new File([blob], `recording-${Date.now()}.wav`, { type: "audio/wav" });
    setFile(nextFile);

    if (options?.auto) {
      setInfo("已录满 15 秒，自动停止并生成 WAV 文件。");
    } else {
      setInfo("录音完成，已生成 WAV 文件。");
    }

    if (options?.upload) {
      await handleUpload(nextFile);
    }

    return nextFile;
  }

  async function startRecording() {
    if (isRecording || busy) return;
    setError(null);
    setInfo(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setError("当前浏览器不支持麦克风录音。");
      return;
    }
    if (!isMicAllowedContext()) {
      setError("当前地址不是安全上下文，浏览器可能禁止麦克风。请使用 localhost 或 HTTPS。");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioContextCtor =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

      if (!AudioContextCtor) {
        stream.getTracks().forEach((track) => track.stop());
        setError("当前浏览器不支持 WebAudio 录音。");
        return;
      }

      const audioContext = new AudioContextCtor();
      await audioContext.resume();

      const source = audioContext.createMediaStreamSource(stream);
      const processor = audioContext.createScriptProcessor(4096, 1, 1);
      const silentGain = audioContext.createGain();
      silentGain.gain.value = 0;
      const chunks: Float32Array[] = [];

      processor.onaudioprocess = (event) => {
        const input = event.inputBuffer.getChannelData(0);
        chunks.push(new Float32Array(input));
      };

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(audioContext.destination);

      const startedAt = Date.now();
      const timerId = window.setInterval(() => {
        const elapsed = (Date.now() - startedAt) / 1000;
        setRecordingSeconds(elapsed);
        if (elapsed >= MAX_RECORD_SECONDS) {
          void stopRecording({ auto: true });
        }
      }, 100);

      recorderRef.current = {
        stream,
        audioContext,
        source,
        processor,
        silentGain,
        chunks,
        sampleRate: audioContext.sampleRate,
        timerId,
      };

      setIsRecording(true);
      setRecordingSeconds(0);
      setInfo(`开始录音（最多 ${MAX_RECORD_SECONDS} 秒）`);
    } catch (e) {
      setError(`无法开始录音：${(e as Error).message}`);
    }
  }

  async function handleUpload(fileOverride?: File) {
    const targetFile = fileOverride ?? file;
    if (!targetFile) {
      setError("请先选择 WAV 文件或录音。");
      return;
    }

    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const created = await uploadRecording(targetFile, bpm, transpose);
      await refreshList();
      setSelectedId(created.id);
      setFile(null);
      setInfo("上传并识别完成。");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveLabel() {
    if (!detail) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await saveLabel(detail.id, labelText, labelNotes, labelTag);
      setDetail(updated);
      await refreshList();
      setInfo("标注已保存。");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function togglePlayback(id: string, audioUrl: string) {
    const audio = audioRef.current;
    if (!audio) return;

    if (playingId === id && !audio.paused) {
      audio.pause();
      setPlayingId(null);
      return;
    }

    try {
      const absoluteUrl = new URL(audioUrl, window.location.origin).toString();
      if (audio.src !== absoluteUrl) {
        audio.src = absoluteUrl;
      }
      await audio.play();
      setPlayingId(id);
      setInfo("正在播放样本音频。");
    } catch (e) {
      setError(`播放失败：${(e as Error).message}`);
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm("确定删除这条录音记录吗？")) return;
    setBusy(true);
    setError(null);
    try {
      if (playingId === id) {
        audioRef.current?.pause();
        setPlayingId(null);
      }
      await deleteRecording(id);
      await refreshList();
      setInfo("样本已删除。");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    return () => {
      if (recorderRef.current) {
        void stopRecording();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="page">
      <header className="hero">
        <div>
          <h1>Humming Lab</h1>
          <p>上传/录音 → 识别 → 可视化 → 结果输出 → 人工打标</p>
        </div>
        <div className="chip">{loadingList ? "同步中..." : `样本 ${items.length}`}</div>
      </header>

      {error && <div className="error-banner">{error}</div>}
      {info && <div className="info-banner">{info}</div>}

      <ProcessRail hasDetail={Boolean(detail)} />

      <div className="layout">
        <aside className="left-pane card">
          <h2>上传识别</h2>
          <label className="field">
            <span>音频文件（WAV）</span>
            <input
              type="file"
              accept=".wav,audio/wav"
              disabled={isRecording}
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </label>

          <div className="recorder-panel">
            <div className="recorder-top">
              <strong>直接录音</strong>
              <span>{isRecording ? `录音中 ${recordingSeconds.toFixed(1)}s / ${MAX_RECORD_SECONDS}s` : "未录音"}</span>
            </div>
            <div className="upload-actions">
              {!isRecording && (
                <button className="ghost" disabled={busy} onClick={() => void startRecording()}>
                  开始录音
                </button>
              )}
              {isRecording && (
                <>
                  <button className="ghost" disabled={busy} onClick={() => void stopRecording()}>
                    停止录音
                  </button>
                  <button className="ghost" disabled={busy} onClick={() => void stopRecording({ upload: true })}>
                    停止并上传
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="row">
            <label className="field">
              <span>BPM</span>
              <input type="number" min={40} max={220} value={bpm} onChange={(event) => setBpm(Number(event.target.value))} />
            </label>
            <label className="field">
              <span>移调补偿（半音）</span>
              <input
                type="number"
                min={-24}
                max={24}
                value={transpose}
                onChange={(event) => setTranspose(Number(event.target.value))}
              />
            </label>
          </div>

          {file && <div className="selected-file">当前待上传：{file.name}</div>}

          <button className="primary" disabled={busy || isRecording} onClick={() => void handleUpload()}>
            {busy ? "处理中..." : "上传并识别"}
          </button>

          <h3>历史样本（点击可播放/暂停）</h3>
          <div className="record-list">
            {items.map((item) => (
              <button
                key={item.id}
                className={`record-item ${item.id === selectedId ? "active" : ""} ${item.id === playingId ? "playing" : ""}`}
                onClick={() => {
                  setSelectedId(item.id);
                  void togglePlayback(item.id, item.audioUrl);
                }}
              >
                <div className="record-item-head">
                  <strong>{item.fileName}</strong>
                  <span>{item.hasLabel ? "已标注" : "未标注"}</span>
                </div>
                <div className="record-item-sub">
                  <span>{formatTime(item.createdAt)}</span>
                  <span>{item.noteCount} 音符</span>
                </div>
                <div className="record-item-state">{item.id === playingId ? "播放中，点击暂停" : "点击播放"}</div>
                {item.evaluation && (
                  <div className="record-item-eval">准确率 {item.evaluation.tokenAccuracyPercent}%</div>
                )}
              </button>
            ))}
            {!items.length && <div className="empty-box">还没有录音样本</div>}
          </div>
        </aside>

        <main className="main-pane">
          <section className="card">
            <div className="section-head">
              <h2>识别可视化</h2>
              <div className="section-actions">
                {detail && (
                  <button className="ghost" onClick={() => void togglePlayback(detail.id, detail.audioUrl)}>
                    {playingId === detail.id ? "暂停播放" : "播放样本"}
                  </button>
                )}
                {detail && (
                  <button className="ghost" onClick={() => void handleDelete(detail.id)}>
                    删除样本
                  </button>
                )}
              </div>
            </div>

            {!selectedId && <div className="empty-box">请先上传或选择录音样本</div>}
            {selectedId && loadingDetail && <div className="empty-box">正在加载详情...</div>}

            {detail && !loadingDetail && (
              <>
                <div className="metrics-grid">
                  <div className="metric">
                    <span>最终识别简谱</span>
                    <code>{detail.recognition.notationText || "(空)"}</code>
                  </div>
                  <div className="metric">
                    <span>识别音符数</span>
                    <strong>{detail.recognition.noteCount}</strong>
                  </div>
                  <div className="metric">
                    <span>有声帧占比</span>
                    <strong>
                      {detail.visualization.stats.voicedFrames}/{detail.visualization.stats.totalFrames}
                    </strong>
                  </div>
                  <div className="metric">
                    <span>识别参数</span>
                    <strong>
                      BPM {detail.params.bpm} | hop {detail.params.hopSize} | gate {detail.params.rmsGate}
                    </strong>
                  </div>
                </div>

                <h3>输入波形</h3>
                <WaveformChart points={detail.visualization.waveform} />

                <h3>音高轨迹（蓝色=原始，红色=平滑后）</h3>
                <PitchChart
                  raw={detail.visualization.rawPitch}
                  smooth={detail.visualization.smoothPitch}
                  segments={detail.visualization.segments}
                />

                <h3>切分结果（可观察每段时长和映射 token）</h3>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>起点(s)</th>
                        <th>终点(s)</th>
                        <th>MIDI</th>
                        <th>简谱基元</th>
                        <th>Token</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.visualization.segments.map((segment, index) => (
                        <tr key={`${segment.startSec}-${segment.endSec}-${index}`}>
                          <td>{index + 1}</td>
                          <td>{segment.startSec.toFixed(3)}</td>
                          <td>{segment.endSec.toFixed(3)}</td>
                          <td>{segment.midi}</td>
                          <td>{segment.noteBase}</td>
                          <td>
                            <code>{segment.token}</code>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          <section className="card">
            <h2>人工打标</h2>
            {!detail && <div className="empty-box">先选择一条识别记录</div>}
            {detail && (
              <>
                <label className="field">
                  <span>期望简谱（你认为应识别成的结果）</span>
                  <textarea rows={4} value={labelText} onChange={(event) => setLabelText(event.target.value)} />
                </label>

                <div className="row">
                  <label className="field">
                    <span>标签</span>
                    <input value={labelTag} onChange={(event) => setLabelTag(event.target.value)} placeholder="例如：起音漏检" />
                  </label>
                  <label className="field">
                    <span>备注</span>
                    <input value={labelNotes} onChange={(event) => setLabelNotes(event.target.value)} placeholder="可记录误差模式" />
                  </label>
                </div>

                <button className="primary" disabled={busy} onClick={() => void handleSaveLabel()}>
                  保存标注
                </button>

                {detail.evaluation && (
                  <div className="evaluation">
                    <h3>识别对比</h3>
                    <p>Token 编辑距离: {detail.evaluation.tokenEditDistance}</p>
                    <p>Token 准确率: {detail.evaluation.tokenAccuracyPercent}%</p>
                  </div>
                )}
              </>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
