import fs from "node:fs";
import path from "node:path";

function ensureStoreDir(dbFilePath) {
  const dbDir = path.dirname(dbFilePath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
}

export function ensureStore(dbFilePath) {
  ensureStoreDir(dbFilePath);
  if (!fs.existsSync(dbFilePath)) {
    fs.writeFileSync(dbFilePath, JSON.stringify({ recordings: [] }, null, 2), "utf8");
  }
}

export function readStore(dbFilePath) {
  ensureStore(dbFilePath);
  try {
    const raw = fs.readFileSync(dbFilePath, "utf8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.recordings)) {
      return { recordings: [] };
    }
    return parsed;
  } catch {
    return { recordings: [] };
  }
}

export function writeStore(dbFilePath, data) {
  ensureStoreDir(dbFilePath);
  fs.writeFileSync(dbFilePath, JSON.stringify(data, null, 2), "utf8");
}

export function upsertRecording(dbFilePath, record) {
  const db = readStore(dbFilePath);
  const index = db.recordings.findIndex((r) => r.id === record.id);
  if (index >= 0) {
    db.recordings[index] = record;
  } else {
    db.recordings.unshift(record);
  }
  writeStore(dbFilePath, db);
  return record;
}

export function getRecordingById(dbFilePath, id) {
  const db = readStore(dbFilePath);
  return db.recordings.find((r) => r.id === id) ?? null;
}
