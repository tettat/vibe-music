export interface RecordingHandle {
  stop: () => Promise<File>;
  cancel: () => void;
}

export async function startRecording(
  onElapsed: (seconds: number, level: number) => void,
  maxSeconds: number,
  onLimit: () => void,
  signal?: AbortSignal,
): Promise<RecordingHandle> {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
    throw new Error("录音需要 HTTPS 或 localhost。可以先导入已有录音文件。");
  if (typeof MediaRecorder === "undefined")
    throw new Error("当前浏览器不支持录音，请导入录音文件");
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });
  if (signal?.aborted) {
    stream.getTracks().forEach((t) => t.stop());
    throw new DOMException("已取消", "AbortError");
  }
  let context: AudioContext | undefined, recorder: MediaRecorder;
  try {
    const type = [
      "audio/webm;codecs=opus",
      "audio/mp4",
      "audio/ogg;codecs=opus",
      "audio/webm",
    ].find((t) => MediaRecorder.isTypeSupported(t));
    recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    context = new AudioContext();
    await context.resume();
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize),
      chunks: Blob[] = [];
    let timer = 0,
      stopped = false,
      canceled = false;
    const started = performance.now();
    const cleanup = () => {
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      if (context?.state !== "closed") void context?.close();
    };
    const done = new Promise<File>((resolve, reject) => {
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onerror = () => {
        cleanup();
        reject(new Error("录音中断，请重试"));
      };
      recorder.onstop = () => {
        cleanup();
        if (canceled) {
          reject(new DOMException("已取消", "AbortError"));
          return;
        }
        const mime = recorder.mimeType || chunks[0]?.type || "audio/webm";
        const ext = mime.includes("mp4")
          ? "m4a"
          : mime.includes("ogg")
            ? "ogg"
            : "webm";
        const file = new File(
          chunks,
          `录音-${new Date().toISOString().replace(/[:.]/g, "-")}.${ext}`,
          { type: mime },
        );
        if (!file.size) reject(new Error("没有录到音频，请检查麦克风"));
        else resolve(file);
      };
    });
    void done.catch(() => {});
    const stop = () => {
      if (!stopped) {
        stopped = true;
        if (recorder.state !== "inactive") recorder.stop();
      }
      return done;
    };
    const cancel = () => {
      canceled = true;
      void stop();
    };
    signal?.addEventListener("abort", cancel, { once: true });
    recorder.start(200);
    timer = window.setInterval(() => {
      analyser.getByteTimeDomainData(samples);
      const level = Math.sqrt(
        samples.reduce((sum, v) => sum + ((v - 128) / 128) ** 2, 0) /
          samples.length,
      );
      const elapsed = Math.min(
        maxSeconds,
        (performance.now() - started) / 1000,
      );
      onElapsed(elapsed, level);
      if (elapsed >= maxSeconds && !stopped) {
        void stop();
        onLimit();
      }
    }, 60);
    return { stop, cancel };
  } catch (error) {
    stream.getTracks().forEach((t) => t.stop());
    if (context?.state !== "closed") void context?.close();
    throw error;
  }
}
