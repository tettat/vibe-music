import type {
  AudioClipMeta,
  ParsedEvent,
  Project,
  SectionPlan,
  Track,
} from "../domain/model";
import { analyzeProject, beatsToSeconds } from "../domain/notation";
import { clamp, uid } from "../domain/project";
import {
  createDrumSample,
  createInstrumentSample,
  frequencyFor,
  periodicWave,
  randomSigned,
} from "./instruments";

export type ClipBlobLoader = (clipId: string) => Promise<Blob | null>;
export interface PlayerHandle {
  stop: (resetProgress?: boolean) => void;
  durationSec: number;
  updateMix: (project: Project) => void;
}
export interface ImportedClipInfo {
  meta: AudioClipMeta;
  blob: Blob;
}
export const AUDIO_ACCEPT =
  "audio/*,.wav,.mp3,.m4a,.aac,.ogg,.oga,.opus,.flac,.webm,.aif,.aiff,.mp4";

export async function decodeFile(file: Blob): Promise<AudioBuffer> {
  const context = new AudioContext();
  try {
    return await context.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error(
      "浏览器无法解码这个音频，请换用 WAV、MP3、M4A 或 FLAC 文件",
    );
  } finally {
    await context.close();
  }
}

export async function createImportedClipInfo(
  file: File,
): Promise<ImportedClipInfo> {
  if (file.size > 150 * 1024 * 1024)
    throw new Error("音频超过 150 MB，请先裁剪后导入");
  const buffer = await decodeFile(file);
  if (buffer.duration > 600)
    throw new Error("单个音频最长 10 分钟，请先裁剪后导入");
  if (!buffer.length) throw new Error("音频文件为空");
  return {
    meta: {
      id: uid(),
      fileName: file.name,
      mimeType: file.type || "audio/wav",
      durationSec: buffer.duration,
      startOffsetSec: 0,
      waveform: buildWaveform(buffer),
      sampleRate: buffer.sampleRate,
    },
    blob: file,
  };
}

interface MixNode {
  key: string;
  gain: GainNode;
  pan: StereoPannerNode;
}
interface Graph {
  sources: AudioScheduledSourceNode[];
  mix: MixNode[];
  buffers: Map<string, AudioBuffer>;
}
const audible = (track: Track, tracks: Track[]) =>
  !track.mute && (!tracks.some((t) => t.solo) || track.solo);

async function loadBuffers(
  context: BaseAudioContext,
  sections: SectionPlan[],
  load: ClipBlobLoader,
  signal?: AbortSignal,
) {
  const buffers = new Map<string, AudioBuffer>();
  for (const section of sections)
    for (const track of section.section.tracks) {
      if (signal?.aborted) throw new DOMException("已取消", "AbortError");
      const clip = track.audioClip;
      if (!clip || buffers.has(clip.id)) continue;
      const blob = await load(clip.id);
      if (!blob) throw new Error(`音频 ${clip.fileName} 已丢失，请重新导入`);
      try {
        buffers.set(
          clip.id,
          await context.decodeAudioData(await blob.arrayBuffer()),
        );
      } catch {
        throw new Error(`无法解码 ${clip.fileName}，请用当前浏览器重新导入`);
      }
    }
  return buffers;
}

function schedule(
  context: BaseAudioContext,
  sections: SectionPlan[],
  buffers: Map<string, AudioBuffer>,
  absoluteStart: number,
  fromSecond: number,
): Graph {
  const graph: Graph = { sources: [], mix: [], buffers };
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -5;
  compressor.knee.value = 5;
  compressor.ratio.value = 10;
  compressor.connect(context.destination);
  const sampleCache = new Map<
    string,
    ReturnType<typeof createInstrumentSample>
  >();
  const drumCache = new Map<string, AudioBuffer>();
  for (const part of sections)
    for (const track of part.section.tracks) {
      const gain = context.createGain(),
        pan = context.createStereoPanner();
      gain.gain.value = audible(track, part.section.tracks) ? track.volume : 0;
      pan.pan.value = track.pan;
      gain.connect(pan);
      pan.connect(compressor);
      graph.mix.push({ key: `${part.section.id}:${track.id}`, gain, pan });
      if (track.audioClip) {
        const buffer = buffers.get(track.audioClip.id)!;
        // Negative clip offsets trim its leading samples within its own section.
        const localStart = track.audioClip.startOffsetSec;
        const visibleStart = part.startSecond + Math.max(0, localStart);
        const elapsed = Math.max(0, fromSecond - visibleStart);
        const offset = Math.max(0, -localStart) + elapsed;
        if (offset >= buffer.duration) continue;
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(gain);
        source.start(
          absoluteStart + Math.max(0, visibleStart - fromSecond),
          offset,
          buffer.duration - offset,
        );
        graph.sources.push(source);
        continue;
      }
      const analysis = part.analyses.find((a) => a.trackId === track.id);
      for (const [index, note] of (analysis?.notes ?? []).entries()) {
        const seed = note.midi * 13.7 + index * 3.1;
        const amount = track.humanizeEnabled ? track.humanize : 0;
        const jitter = amount
          ? randomSigned(seed, 1) * (0.002 + 0.016 * amount)
          : 0;
        const noteStart =
          part.startSecond +
          Math.max(
            0,
            beatsToSeconds(note.startBeat, part.section.bpm) + jitter,
          );
        const length = beatsToSeconds(note.durationBeat, part.section.bpm);
        if (noteStart + length <= fromSecond) continue;
        const start = absoluteStart + Math.max(0, noteStart - fromSecond);
        const offset = Math.max(0, fromSecond - noteStart);
        const duration = Math.max(0.006, length - offset);
        const velocity =
          (note.velocity / 127) * (1 + randomSigned(seed, 2) * 0.18 * amount);
        const envelope = context.createGain();
        envelope.connect(gain);
        let source: AudioScheduledSourceNode;
        if (track.type === "drum") {
          const key = `${track.instrument}:${note.midi}:${track.instrumentEngine}`;
          if (!drumCache.has(key))
            drumCache.set(
              key,
              createDrumSample(
                context,
                note.midi,
                track.instrument,
                track.instrumentEngine,
              ),
            );
          const drum = context.createBufferSource();
          drum.buffer = drumCache.get(key)!;
          drum.connect(envelope);
          envelope.gain.value = velocity * 0.5;
          if (offset >= drum.buffer.duration) continue;
          drum.start(start, offset);
          drum.stop(
            start + Math.min(duration, drum.buffer.duration - offset) + 0.015,
          );
          source = drum;
        } else {
          const sustained = [
            "strings",
            "pad",
            "violin",
            "flute",
            "brass",
          ].includes(track.instrument);
          const attack = Math.min(duration / 3, sustained ? 0.035 : 0.008);
          const amp = velocity * (sustained ? 0.15 : 0.2);
          envelope.gain.setValueAtTime(0, start);
          envelope.gain.linearRampToValueAtTime(amp, start + attack);
          envelope.gain.setValueAtTime(
            amp,
            start + Math.max(attack, duration - Math.min(duration / 3, 0.08)),
          );
          envelope.gain.linearRampToValueAtTime(0, start + duration);
          if (track.instrumentEngine === "sampled") {
            if (!sampleCache.has(track.instrument))
              sampleCache.set(
                track.instrument,
                createInstrumentSample(context, track.instrument),
              );
            const sample = sampleCache.get(track.instrument)!;
            const sampler = context.createBufferSource();
            sampler.buffer = sample.buffer;
            sampler.loop = true;
            sampler.loopStart = sample.loopStart;
            sampler.loopEnd = sample.loopEnd;
            sampler.playbackRate.value = 2 ** ((note.midi - sample.root) / 12);
            sampler.detune.value = randomSigned(seed, 3) * 12 * amount;
            sampler.connect(envelope);
            sampler.start(start, offset % sample.loopEnd);
            sampler.stop(start + duration + 0.01);
            source = sampler;
          } else {
            const oscillator = context.createOscillator();
            oscillator.setPeriodicWave(periodicWave(context, track.instrument));
            oscillator.frequency.value = frequencyFor(note.midi);
            oscillator.detune.value = randomSigned(seed, 3) * 12 * amount;
            oscillator.connect(envelope);
            oscillator.start(start);
            oscillator.stop(start + duration + 0.01);
            source = oscillator;
          }
        }
        graph.sources.push(source);
      }
    }
  return graph;
}

export async function playProject(
  project: Project,
  loadClipBlob: ClipBlobLoader,
  onProgress: (second: number) => void,
  fromSecond = 0,
  onEnd?: () => void,
  signal?: AbortSignal,
): Promise<PlayerHandle> {
  const context = new AudioContext();
  let graph: Graph | undefined;
  try {
    await context.resume();
    const plan = analyzeProject(project);
    assertDuration(plan.totalDurationSec);
    const buffers = await loadBuffers(
      context,
      plan.sections,
      loadClipBlob,
      signal,
    );
    if (signal?.aborted) throw new DOMException("已取消", "AbortError");
    const start = context.currentTime + 0.05;
    graph = schedule(context, plan.sections, buffers, start, fromSecond);
    let stopped = false;
    const interval = window.setInterval(() => {
      const second = Math.min(
        plan.totalDurationSec,
        Math.max(fromSecond, fromSecond + context.currentTime - start),
      );
      onProgress(second);
      if (second >= plan.totalDurationSec) {
        stop(false);
        onEnd?.();
      }
    }, 25);
    function stop(resetProgress = true) {
      if (stopped) return;
      stopped = true;
      window.clearInterval(interval);
      graph?.sources.forEach((source) => {
        try {
          source.stop();
          source.disconnect();
        } catch {
          /* Source already ended. */
        }
      });
      if (context.state !== "closed") void context.close();
      if (resetProgress) onProgress(0);
    }
    signal?.addEventListener("abort", () => stop(false), { once: true });
    return {
      stop,
      durationSec: plan.totalDurationSec,
      updateMix: (current) => {
        for (const section of current.sections)
          for (const track of section.tracks) {
            const node = graph?.mix.find(
              (item) => item.key === `${section.id}:${track.id}`,
            );
            node?.gain.gain.setTargetAtTime(
              audible(track, section.tracks) ? track.volume : 0,
              context.currentTime,
              0.01,
            );
            node?.pan.pan.setTargetAtTime(track.pan, context.currentTime, 0.01);
          }
      },
    };
  } catch (error) {
    if (context.state !== "closed") await context.close();
    throw error;
  }
}

export async function renderProjectWav(
  project: Project,
  loadClipBlob: ClipBlobLoader,
): Promise<Blob> {
  const plan = analyzeProject(project);
  assertDuration(plan.totalDurationSec);
  const offline = new OfflineAudioContext(
    2,
    Math.max(1, Math.ceil((plan.totalDurationSec + 0.08) * 44100)),
    44100,
  );
  const buffers = await loadBuffers(offline, plan.sections, loadClipBlob);
  schedule(offline, plan.sections, buffers, 0, 0);
  return encodeWav(await offline.startRendering());
}

let auditionContext: AudioContext | undefined;
export async function auditionEvent(track: Track, event: ParsedEvent) {
  if (auditionContext && auditionContext.state !== "closed")
    await auditionContext.close();
  if (!event.notes.length) return;
  const context = new AudioContext();
  auditionContext = context;
  await context.resume();
  const section = {
    id: "audition",
    name: "",
    bpm: 96,
    keySignature: "C" as const,
    timeSignature: { numerator: 4, denominator: 4 },
    tracks: [{ ...track, volume: 0.85, mute: false, solo: false }],
  };
  const notes = event.notes.map((midi) => ({
    midi,
    startBeat: 0,
    durationBeat: 0.65,
    velocity: event.velocity,
  }));
  schedule(
    context,
    [
      {
        section,
        startSecond: 0,
        durationSec: 0.6,
        durationBeat: 1,
        startBeat: 0,
        analyses: [
          {
            trackId: track.id,
            events: [],
            diagnostics: [],
            durationBeat: 1,
            notes,
          },
        ],
      },
    ],
    new Map(),
    context.currentTime + 0.01,
    0,
  );
  window.setTimeout(() => {
    if (context.state !== "closed") void context.close();
  }, 700);
}

function assertDuration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds > 1200)
    throw new Error("工程超过 20 分钟，请拆分工程后播放或导出");
}
export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function buildWaveform(buffer: AudioBuffer): number[] {
  const waveform: number[] = [];
  for (let bucket = 0; bucket < 120; bucket++) {
    const start = Math.floor((bucket * buffer.length) / 120),
      end = Math.floor(((bucket + 1) * buffer.length) / 120);
    let peak = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const source = buffer.getChannelData(channel);
      for (let i = start; i < end; i++)
        peak = Math.max(peak, Math.abs(source[i]));
    }
    waveform.push(peak);
  }
  return waveform;
}
export function encodeWav(buffer: AudioBuffer): Blob {
  const channels = buffer.numberOfChannels,
    dataLength = buffer.length * channels * 2;
  const bytes = new ArrayBuffer(44 + dataLength),
    view = new DataView(bytes);
  const ascii = (offset: number, value: string) =>
    [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  ascii(0, "RIFF");
  view.setUint32(4, 36 + dataLength, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, dataLength, true);
  for (let channel = 0; channel < channels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0; i < samples.length; i++) {
      const sample = clamp(samples[i], -1, 1);
      view.setInt16(
        44 + (i * channels + channel) * 2,
        sample * (sample < 0 ? 32768 : 32767),
        true,
      );
    }
  }
  return new Blob([bytes], { type: "audio/wav" });
}
