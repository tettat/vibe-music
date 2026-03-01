export interface RecordingListItem {
  id: string;
  fileName: string;
  createdAt: string;
  bpm: number;
  notationText: string;
  noteCount: number;
  hasLabel: boolean;
  audioUrl: string;
  evaluation: {
    tokenEditDistance: number;
    tokenAccuracyPercent: number;
  } | null;
}

export interface Point {
  t: number;
  amp?: number;
  midi?: number | null;
}

export interface Segment {
  midi: number;
  mappedMidi: number;
  noteBase: string;
  startSec: number;
  endSec: number;
  quantizedStartBeat: number;
  quantizedEndBeat: number;
  durationBeat: number;
  token: string;
}

export interface RecordingDetail {
  id: string;
  fileName: string;
  storedFileName?: string;
  createdAt: string;
  updatedAt: string;
  audioUrl: string;
  params: {
    bpm: number;
    effectiveTransposeSemitone: number;
    frameSize: number;
    hopSize: number;
    rmsGate: number;
    yinThreshold: number;
    maxDurationSec: number;
  };
  recognition: {
    notationText: string;
    noteCount: number;
    tokenCount: number;
    tokens: string[];
  };
  visualization: {
    durationSec: number;
    sampleRate: number;
    waveform: Point[];
    rawPitch: Point[];
    smoothPitch: Point[];
    segments: Segment[];
    stats: {
      totalFrames: number;
      voicedFrames: number;
    };
  };
  label: {
    expectedNotation: string;
    notes: string;
    tag: string;
    updatedAt: string;
  } | null;
  evaluation: {
    predicted: string;
    expected: string;
    predictedTokenCount: number;
    expectedTokenCount: number;
    tokenEditDistance: number;
    tokenAccuracyPercent: number;
  } | null;
}
