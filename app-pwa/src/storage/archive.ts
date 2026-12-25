import { strFromU8, strToU8, unzip, zip } from "fflate";
import type { Project } from "../domain/model";
import {
  normalizeProject,
  selectSection,
  syncActiveSection,
  uid,
} from "../domain/project";
import {
  deleteAudioClipBlob,
  loadAudioClipBlob,
  saveAudioClipBlob,
} from "./projectStore";

export async function exportArchive(project: Project): Promise<Blob> {
  const normalized = syncActiveSection(project);
  const files: Record<string, Uint8Array> = {
    "project.json": strToU8(JSON.stringify(normalized)),
  };
  const clips = new Map(
    normalized.sections
      .flatMap((s) => s.tracks)
      .flatMap((t) =>
        t.audioClip ? [[t.audioClip.id, t.audioClip] as const] : [],
      ),
  );
  for (const [id, clip] of clips) {
    const blob = await loadAudioClipBlob(id);
    if (!blob) throw new Error(`找不到音频 ${clip.fileName}，请重新导入后备份`);
    files[`audio/${id}`] = new Uint8Array(await blob.arrayBuffer());
  }
  const bytes = await new Promise<Uint8Array>((resolve, reject) =>
    zip(files, { level: 0 }, (error, data) =>
      error ? reject(error) : resolve(data),
    ),
  );
  return new Blob([bytes as BlobPart], { type: "application/zip" });
}

export async function importArchive(file: File): Promise<Project> {
  if (file.size > 200 * 1024 * 1024) throw new Error("工程文件超过 200 MB");
  const data = new Uint8Array(await file.arrayBuffer());
  let files: Record<string, Uint8Array> = {};
  if (data[0] === 0x50 && data[1] === 0x4b) {
    let expandedBytes = 0;
    files = await new Promise((resolve, reject) =>
      unzip(
        data,
        {
          filter: (entry) => {
            expandedBytes += entry.originalSize;
            return (
              expandedBytes <= 300 * 1024 * 1024 &&
              (entry.name === "project.json" || entry.name.startsWith("audio/"))
            );
          },
        },
        (error, result) => (error ? reject(error) : resolve(result)),
      ),
    );
    if (expandedBytes > 300 * 1024 * 1024)
      throw new Error("工程解压后超过 300 MB");
    if (!files["project.json"]) throw new Error("工程中缺少 project.json");
  } else files["project.json"] = data;
  const project = normalizeProject(
    JSON.parse(strFromU8(files["project.json"])),
  );
  const remap = new Map<string, string>();
  const pending: Array<{ id: string; blob: Blob }> = [];
  project.sections.forEach((section) =>
    section.tracks.forEach((track) => {
      const clip = track.audioClip;
      if (!clip) return;
      const bytes = files[`audio/${clip.id}`];
      if (!bytes)
        throw new Error(
          `工程缺少音频 ${clip.fileName}；请导入包含音频的 .vibe 备份`,
        );
      if (!remap.has(clip.id)) {
        const id = uid();
        remap.set(clip.id, id);
        pending.push({
          id,
          blob: new Blob([bytes as BlobPart], { type: clip.mimeType }),
        });
      }
      track.audioClip = { ...clip, id: remap.get(clip.id)! };
    }),
  );
  const saved: string[] = [];
  try {
    for (const item of pending) {
      await saveAudioClipBlob(item.id, item.blob);
      saved.push(item.id);
    }
  } catch (error) {
    await Promise.allSettled(saved.map(deleteAudioClipBlob));
    throw error;
  }
  const section = project.sections.find(
    (s) => s.id === project.activeSectionId,
  )!;
  return selectSection(
    {
      ...project,
      id: uid(),
      version: 0,
      savedAt: undefined,
      tracks: section.tracks,
      updatedAt: Date.now(),
    },
    project.activeSectionId,
  );
}
