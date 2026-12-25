import { decodeFile } from "./engine";

export async function transcribeFile(
  file: File,
  bpm: number,
  transpose: number,
) {
  const decoded = await decodeFile(file);
  const sampleRate = 22050,
    seconds = Math.min(15, decoded.duration);
  const offline = new OfflineAudioContext(
    1,
    Math.max(1, Math.floor(seconds * sampleRate)),
    sampleRate,
  );
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start(0);
  const samples = (await offline.startRendering()).getChannelData(0);
  const worker = new Worker(new URL("./humming.worker.ts", import.meta.url), {
    type: "module",
  });
  return new Promise<{
    notation: string;
    noteCount: number;
    truncated: boolean;
  }>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      worker.terminate();
      reject(new Error("识别超时，请缩短录音"));
    }, 30000);
    worker.onmessage = (event) => {
      clearTimeout(timer);
      worker.terminate();
      if (event.data.error) reject(new Error(event.data.error));
      else resolve({ ...event.data.result, truncated: decoded.duration > 15 });
    };
    worker.onerror = () => {
      clearTimeout(timer);
      worker.terminate();
      reject(new Error("识别服务未能启动，请重新打开应用"));
    };
    worker.postMessage({ samples, sampleRate, bpm, transpose }, [
      samples.buffer,
    ]);
  });
}
