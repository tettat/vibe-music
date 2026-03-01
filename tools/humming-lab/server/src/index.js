import cors from "cors";
import express from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import multer from "multer";
import { getRecordingById, readStore, ensureStore, upsertRecording, writeStore } from "./store.js";
import { runYinTranscription } from "./audio/transcribe.js";
import { evaluateRecognition } from "./evaluation.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 14310);
const HOST = process.env.HOST ?? "0.0.0.0";
const ROOT_DIR = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT_DIR, "data");
const UPLOAD_DIR = path.join(ROOT_DIR, "uploads");
const DB_FILE = path.join(DATA_DIR, "db.json");

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
ensureStore(DB_FILE);

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || ".wav") || ".wav";
    cb(null, `${Date.now()}-${randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 15 * 1024 * 1024,
  },
});

function withAudioUrl(record) {
  return {
    ...record,
    audioUrl: `/api/recordings/${record.id}/audio`,
  };
}

function listRecordingsBrief() {
  const db = readStore(DB_FILE);
  return db.recordings.map((record) => ({
    id: record.id,
    fileName: record.fileName,
    createdAt: record.createdAt,
    bpm: record.params?.bpm ?? 96,
    notationText: record.recognition?.notationText ?? "",
    noteCount: record.recognition?.noteCount ?? 0,
    hasLabel: Boolean(record.label?.expectedNotation),
    evaluation: record.evaluation ?? null,
    audioUrl: `/api/recordings/${record.id}/audio`,
  }));
}

function resolveAudioFilePath(record) {
  if (!record?.storedFileName) return null;
  const filePath = path.join(UPLOAD_DIR, record.storedFileName);
  return fs.existsSync(filePath) ? filePath : null;
}

function getLanUrls() {
  const nets = os.networkInterfaces();
  const urls = [];
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const net of entries) {
      if (net.family !== "IPv4" || net.internal) continue;
      urls.push(`http://${net.address}:${PORT}`);
    }
  }
  return urls;
}

app.get("/api/health", (_req, res) => {
  const db = readStore(DB_FILE);
  res.json({
    ok: true,
    records: db.recordings.length,
  });
});

app.get("/api/recordings", (_req, res) => {
  res.json({
    items: listRecordingsBrief(),
  });
});

app.get("/api/recordings/:id", (req, res) => {
  const record = getRecordingById(DB_FILE, req.params.id);
  if (!record) {
    return res.status(404).json({ error: "record_not_found" });
  }
  return res.json({ item: withAudioUrl(record) });
});

app.get("/api/recordings/:id/audio", (req, res) => {
  const record = getRecordingById(DB_FILE, req.params.id);
  if (!record) {
    return res.status(404).json({ error: "record_not_found" });
  }
  const filePath = resolveAudioFilePath(record);
  if (!filePath) {
    return res.status(404).json({ error: "audio_not_found" });
  }
  res.setHeader("Cache-Control", "no-store");
  return res.sendFile(filePath);
});

app.post("/api/recordings/upload", upload.single("audio"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "missing_audio_file" });
  }

  const bpm = Number(req.body?.bpm ?? 96);
  const effectiveTransposeSemitone = Number(req.body?.effectiveTransposeSemitone ?? 0);

  try {
    const run = runYinTranscription(req.file.path, {
      bpm,
      effectiveTransposeSemitone,
      maxDurationSec: 15,
    });
    const now = new Date().toISOString();
    const record = {
      id: randomUUID(),
      fileName: req.file.originalname,
      storedFileName: req.file.filename,
      createdAt: now,
      updatedAt: now,
      params: run.params,
      recognition: run.recognition,
      visualization: run.visualization,
      label: null,
      evaluation: null,
    };
    upsertRecording(DB_FILE, record);
    return res.status(201).json({ item: withAudioUrl(record) });
  } catch (error) {
    if (req.file?.path && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    return res.status(400).json({
      error: "transcription_failed",
      message: error instanceof Error ? error.message : "unknown_error",
    });
  }
});

app.post("/api/recordings/:id/label", (req, res) => {
  const db = readStore(DB_FILE);
  const index = db.recordings.findIndex((r) => r.id === req.params.id);
  if (index < 0) {
    return res.status(404).json({ error: "record_not_found" });
  }

  const expectedNotation = String(req.body?.expectedNotation ?? "").trim();
  const notes = String(req.body?.notes ?? "").trim();
  const tag = String(req.body?.tag ?? "").trim();

  const current = db.recordings[index];
  const updated = {
    ...current,
    updatedAt: new Date().toISOString(),
    label: {
      expectedNotation,
      notes,
      tag,
      updatedAt: new Date().toISOString(),
    },
    evaluation: evaluateRecognition(current.recognition?.notationText ?? "", expectedNotation),
  };

  db.recordings[index] = updated;
  writeStore(DB_FILE, db);
  return res.json({ item: withAudioUrl(updated) });
});

app.delete("/api/recordings/:id", (req, res) => {
  const db = readStore(DB_FILE);
  const target = db.recordings.find((r) => r.id === req.params.id);
  if (!target) {
    return res.status(404).json({ error: "record_not_found" });
  }

  db.recordings = db.recordings.filter((r) => r.id !== req.params.id);
  writeStore(DB_FILE, db);

  const filePath = resolveAudioFilePath(target);
  if (filePath && fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  return res.status(204).send();
});

app.listen(PORT, HOST, () => {
  const db = readStore(DB_FILE);
  console.log(`[humming-lab-server] listening on http://localhost:${PORT}`);
  for (const url of getLanUrls()) {
    console.log(`[humming-lab-server] LAN: ${url}`);
  }
  console.log(`[humming-lab-server] loaded records: ${db.recordings.length}`);
});
