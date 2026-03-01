import fs from "node:fs";
import path from "node:path";
import { runYinTranscription } from "../server/src/audio/transcribe.js";
import { evaluateRecognition } from "../server/src/evaluation.js";

const DB_PATH = path.resolve("server/data/db.json");
const UPLOADS_DIR = path.resolve("server/uploads");

function parseArgs(argv) {
  const args = {
    mode: "token",
    top: 10,
    quick: false,
    out: "",
  };

  for (let i = 0; i < argv.length; i += 1) {
    const current = argv[i];
    if (current === "--mode" && argv[i + 1]) {
      args.mode = argv[i + 1];
      i += 1;
    } else if (current === "--top" && argv[i + 1]) {
      args.top = Number(argv[i + 1]);
      i += 1;
    } else if (current === "--quick") {
      args.quick = true;
    } else if (current === "--out" && argv[i + 1]) {
      args.out = argv[i + 1];
      i += 1;
    }
  }

  const validMode = ["token", "pitch", "pitch-no-rest"];
  if (!validMode.includes(args.mode)) {
    throw new Error(`Invalid --mode "${args.mode}". Allowed: ${validMode.join(", ")}`);
  }
  if (!Number.isFinite(args.top) || args.top <= 0) {
    args.top = 10;
  }
  return args;
}

function tokenizeNotation(text) {
  return (text ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function normalizePitchToken(token) {
  if (token === "+") return null;
  const core = token.replace(/^-+/, "").replace(/-+$/, "");
  if (!core) return null;
  return core;
}

function toPitchSequence(text, keepRest) {
  return tokenizeNotation(text)
    .map(normalizePitchToken)
    .filter((item) => Boolean(item) && (keepRest || item !== "0"));
}

function levenshtein(a, b) {
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i += 1) dp[i][0] = i;
  for (let j = 0; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
    }
  }
  return dp[a.length][b.length];
}

function sequenceScore(predictedSeq, expectedSeq) {
  const distance = levenshtein(predictedSeq, expectedSeq);
  const denominator = Math.max(1, predictedSeq.length, expectedSeq.length);
  return {
    distance,
    accuracyPercent: Number((((denominator - distance) / denominator) * 100).toFixed(2)),
    predictedCount: predictedSeq.length,
    expectedCount: expectedSeq.length,
  };
}

function evaluateByMode(predicted, expected, mode) {
  if (mode === "token") {
    return evaluateRecognition(predicted, expected);
  }
  if (mode === "pitch") {
    return sequenceScore(toPitchSequence(predicted, true), toPitchSequence(expected, true));
  }
  return sequenceScore(toPitchSequence(predicted, false), toPitchSequence(expected, false));
}

function accuracyFromEval(evalResult) {
  if (typeof evalResult.tokenAccuracyPercent === "number") {
    return evalResult.tokenAccuracyPercent;
  }
  if (typeof evalResult.accuracyPercent === "number") {
    return evalResult.accuracyPercent;
  }
  return 0;
}

function distanceFromEval(evalResult) {
  if (typeof evalResult.tokenEditDistance === "number") {
    return evalResult.tokenEditDistance;
  }
  if (typeof evalResult.distance === "number") {
    return evalResult.distance;
  }
  return null;
}

function buildGrid(quick) {
  if (quick) {
    return {
      frameSizes: [2048],
      hopSizes: [128, 256],
      rmsGates: [0.010, 0.012, 0.014],
      yinThresholds: [0.10, 0.12, 0.14],
    };
  }
  return {
    frameSizes: [1024, 2048],
    hopSizes: [128, 192, 256],
    rmsGates: [0.008, 0.010, 0.012, 0.014, 0.016],
    yinThresholds: [0.10, 0.12, 0.14, 0.16],
  };
}

function loadLabeledRecords() {
  if (!fs.existsSync(DB_PATH)) {
    return [];
  }
  const db = JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
  return (db.recordings ?? []).filter((record) => {
    const expected = (record.label?.expectedNotation ?? "").trim();
    if (!expected || !record.storedFileName) return false;
    const wavPath = path.join(UPLOADS_DIR, record.storedFileName);
    return fs.existsSync(wavPath);
  });
}

function summarizeBaseline(records, mode) {
  let sum = 0;
  let count = 0;
  for (const record of records) {
    const predicted = record.recognition?.notationText ?? "";
    const expected = record.label?.expectedNotation ?? "";
    const evalResult = evaluateByMode(predicted, expected, mode);
    sum += accuracyFromEval(evalResult);
    count += 1;
  }
  return Number((sum / Math.max(1, count)).toFixed(2));
}

function runGridSearch(records, mode, grid) {
  const results = [];

  for (const frameSize of grid.frameSizes) {
    for (const hopSize of grid.hopSizes) {
      if (hopSize >= frameSize) continue;
      for (const rmsGate of grid.rmsGates) {
        for (const yinThreshold of grid.yinThresholds) {
          let sum = 0;
          let count = 0;
          const perRecord = [];

          for (const record of records) {
            try {
              const run = runYinTranscription(path.join(UPLOADS_DIR, record.storedFileName), {
                bpm: record.params?.bpm ?? 96,
                effectiveTransposeSemitone: record.params?.effectiveTransposeSemitone ?? 0,
                maxDurationSec: 15,
                frameSize,
                hopSize,
                rmsGate,
                yinThreshold,
              });
              const evalResult = evaluateByMode(
                run.recognition.notationText,
                record.label.expectedNotation,
                mode,
              );
              const accuracy = accuracyFromEval(evalResult);
              sum += accuracy;
              count += 1;
              perRecord.push({
                id: record.id,
                fileName: record.fileName,
                accuracyPercent: accuracy,
                tokenDistance: distanceFromEval(evalResult),
                predicted: run.recognition.notationText,
              });
            } catch (error) {
              perRecord.push({
                id: record.id,
                fileName: record.fileName,
                error: error instanceof Error ? error.message : "transcription_failed",
              });
            }
          }

          if (count > 0) {
            results.push({
              frameSize,
              hopSize,
              rmsGate: Number(rmsGate.toFixed(3)),
              yinThreshold: Number(yinThreshold.toFixed(3)),
              avgAccuracyPercent: Number((sum / count).toFixed(2)),
              sampleCount: count,
              perRecord,
            });
          }
        }
      }
    }
  }

  results.sort((a, b) => b.avgAccuracyPercent - a.avgAccuracyPercent);
  return results;
}

function printSummary(summary, topN) {
  console.log(`Mode: ${summary.mode}`);
  console.log(`Labeled samples: ${summary.sampleCount}`);
  console.log(`Baseline average accuracy: ${summary.baselineAvgAccuracy}%`);
  console.log(`Best average accuracy: ${summary.topResults[0]?.avgAccuracyPercent ?? 0}%`);
  console.log("");
  console.log(`Top ${Math.min(topN, summary.topResults.length)} combos:`);
  summary.topResults.slice(0, topN).forEach((item, index) => {
    console.log(
      `${index + 1}. frame=${item.frameSize}, hop=${item.hopSize}, rms=${item.rmsGate}, yin=${item.yinThreshold}, avg=${item.avgAccuracyPercent}%`,
    );
  });
}

function sampleSizeHint(sampleCount) {
  if (sampleCount < 10) {
    return "样本非常少（<10），结果只可用于方向判断，不可作为最终参数结论。";
  }
  if (sampleCount < 30) {
    return "样本偏少（10-29），可以做小步迭代，但需要继续扩充。";
  }
  if (sampleCount < 80) {
    return "样本中等（30-79），可形成较稳定的调参结论。";
  }
  return "样本量较好（>=80），可以进行更细粒度的对照实验。";
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const labeled = loadLabeledRecords();
  if (labeled.length === 0) {
    console.error("No labeled samples found in server/data/db.json.");
    process.exit(1);
  }

  const grid = buildGrid(args.quick);
  const baseline = summarizeBaseline(labeled, args.mode);
  const results = runGridSearch(labeled, args.mode, grid);

  const summary = {
    generatedAt: new Date().toISOString(),
    mode: args.mode,
    quick: args.quick,
    sampleCount: labeled.length,
    sampleHint: sampleSizeHint(labeled.length),
    baselineAvgAccuracy: baseline,
    topResults: results,
  };

  printSummary(summary, args.top);
  console.log("");
  console.log(`Sample size hint: ${summary.sampleHint}`);

  if (args.out) {
    const outPath = path.resolve(args.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(summary, null, 2), "utf8");
    console.log(`Report written: ${outPath}`);
  }
}

main();
