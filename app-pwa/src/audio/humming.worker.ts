import { transcribePcm } from "../domain/humming";
self.onmessage = (
  event: MessageEvent<{
    samples: Float32Array;
    sampleRate: number;
    bpm: number;
    transpose: number;
  }>,
) => {
  try {
    const { samples, sampleRate, bpm, transpose } = event.data;
    self.postMessage({
      result: transcribePcm(samples, sampleRate, bpm, transpose),
    });
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : "识别失败",
    });
  }
};
