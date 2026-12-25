import type { Section } from "./model";
import {
  analyzeTrack,
  barBeats,
  durationToken,
  splitDuration,
} from "./notation";

export const CHORD_TEMPLATES = ["1564", "4536251", "6415", "1625", "251"];
export const CHORD_STYLES = [
  { id: "pop", label: "流行" },
  { id: "bright", label: "明亮" },
  { id: "dark", label: "暗色" },
];
type Quality = "major" | "minor" | "seventh" | "diminished";
const qualityFor = (root: number): Quality =>
  [1, 4].includes(root)
    ? "major"
    : root === 5
      ? "seventh"
      : [2, 3, 6].includes(root)
        ? "minor"
        : "diminished";
export function chordForRoot(
  root: number,
  quality: Quality | "sus" | "sus2" | "maj7" | "min7" | "aug" = "major",
  includeOctave = true,
) {
  const formula = {
    major: ["1", "3", "5"],
    minor: ["1", "b3", "5"],
    seventh: ["1", "3", "5", "b7"],
    diminished: ["1", "b3", "b5"],
    sus: ["1", "4", "5"],
    maj7: ["1", "3", "5", "7"],
    min7: ["1", "b3", "5", "b7"],
    sus2: ["1", "2", "5"],
    aug: ["1", "3", "#5"],
  }[quality];
  return `[${formula
    .map((token) => {
      const degree = Number(token.at(-1));
      const absolute = root - 1 + degree - 1;
      return (
        token.slice(0, -1) +
        ((absolute % 7) + 1) +
        (includeOctave ? "^".repeat(Math.floor(absolute / 7)) : "")
      );
    })
    .join(" ")}]`;
}

export function generateSmartChords(
  section: Section,
  mode: "template" | "style",
  option: string,
): { notation: string; bars: number } {
  const melody = section.tracks.find((t) => t.type === "melody");
  if (!melody) throw new Error("未找到主旋律轨");
  const analysis = analyzeTrack(melody, section);
  const events = analysis.events.filter((e) => e.degree);
  if (!events.length) throw new Error("主旋律为空，无法生成和弦");
  const bar = barBeats(section.timeSignature);
  const bars = Math.min(
    512,
    Math.max(1, Math.ceil(analysis.durationBeat / bar)),
  );
  const anchors = Array.from(
    { length: bars },
    (_, i) =>
      (
        events.find(
          (e) => e.startBeat >= i * bar && e.startBeat < (i + 1) * bar,
        ) ?? [...events].reverse().find((e) => e.startBeat < (i + 1) * bar)
      )?.degree ?? 1,
  );
  let previous: number | undefined;
  const roots = (CHORD_TEMPLATES.includes(option) ? option : "1564")
    .split("")
    .map(Number);
  const generated = anchors.map((anchor, i) => {
    let root: number;
    if (mode === "template") root = roots[i % roots.length];
    else {
      const candidates =
        option === "bright"
          ? [1, 4, 5, 6, 2]
          : option === "dark"
            ? [6, 2, 3, 1, 4, 5]
            : [1, 6, 4, 5, 2, 3];
      const score = (candidate: number) => {
        const quality = qualityFor(candidate);
        const degrees = (quality === "seventh" ? [1, 3, 5, 7] : [1, 3, 5]).map(
          (d) => ((candidate + d - 2) % 7) + 1,
        );
        const step =
          previous === undefined ? -1 : (candidate - previous + 7) % 7;
        return (
          (degrees.includes(anchor) ? 5 : 0) +
          (candidate === anchor ? 2 : 0) +
          (step === 3
            ? 1.2
            : step === 0
              ? -0.2
              : step === 1 || step === 6
                ? 0.25
                : 0) +
          (option === "bright" && ["major", "seventh"].includes(quality)
            ? 1
            : option === "dark" && quality === "minor"
              ? 1.2
              : option === "dark" && quality === "seventh"
                ? -0.3
                : 0)
        );
      };
      root = candidates.reduce((best, candidate) =>
        score(candidate) > score(best) ? candidate : best,
      );
    }
    previous = root;
    return splitDuration(bar)
      .map((duration) =>
        durationToken(chordForRoot(root, qualityFor(root)), duration),
      )
      .join(" ");
  });
  return { notation: generated.join("\n"), bars };
}

export const DRUM_PATTERNS = [
  {
    label: "动次打次",
    notation: "[1 3] [2 3] [1 3] [2 3] [1 3] [2 3] [1 3] [2 3]",
  },
  { label: "咚咚咚咚", notation: "1- 1- 1- 1-" },
  { label: "次次次次", notation: "2- 2- 2- 2-" },
  { label: "8分踩镲", notation: "[1 3] 3 [2 3] 3 [1 3] 3 [2 3] 3" },
  { label: "摇滚八拍", notation: "[1 3] 3 [2 3] 3 [1 3] [1 3] [2 4] 3" },
  { label: "电子切分", notation: "[1 3] 0 [2 3] 3 [1 3] 0 [2 4] 3" },
];
