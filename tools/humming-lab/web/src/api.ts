import type { RecordingDetail, RecordingListItem } from "./types";

async function parseJson<T>(response: Response): Promise<T> {
  const payload = await response.json();
  if (!response.ok) {
    const message = payload?.message ?? payload?.error ?? "请求失败";
    throw new Error(message);
  }
  return payload as T;
}

export async function fetchRecordings(): Promise<RecordingListItem[]> {
  const response = await fetch("/api/recordings");
  const data = await parseJson<{ items: RecordingListItem[] }>(response);
  return data.items;
}

export async function fetchRecordingDetail(id: string): Promise<RecordingDetail> {
  const response = await fetch(`/api/recordings/${id}`);
  const data = await parseJson<{ item: RecordingDetail }>(response);
  return data.item;
}

export async function uploadRecording(
  file: File,
  bpm: number,
  effectiveTransposeSemitone: number,
): Promise<RecordingDetail> {
  const form = new FormData();
  form.append("audio", file);
  form.append("bpm", String(bpm));
  form.append("effectiveTransposeSemitone", String(effectiveTransposeSemitone));

  const response = await fetch("/api/recordings/upload", {
    method: "POST",
    body: form,
  });
  const data = await parseJson<{ item: RecordingDetail }>(response);
  return data.item;
}

export async function saveLabel(
  id: string,
  expectedNotation: string,
  notes: string,
  tag: string,
): Promise<RecordingDetail> {
  const response = await fetch(`/api/recordings/${id}/label`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expectedNotation, notes, tag }),
  });
  const data = await parseJson<{ item: RecordingDetail }>(response);
  return data.item;
}

export async function deleteRecording(id: string): Promise<void> {
  const response = await fetch(`/api/recordings/${id}`, { method: "DELETE" });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload?.error ?? "删除失败");
  }
}
