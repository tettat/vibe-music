import type { Project } from "../domain/model";
import { normalizeProject, syncActiveSection } from "../domain/project";

const DB_NAME = "vibe-music-pwa";
let database: Promise<IDBDatabase> | undefined;
export interface ProjectSummary {
  id: string;
  name: string;
  version: number;
  updatedAt: number;
  sectionCount: number;
  trackCount: number;
}

function openDb(): Promise<IDBDatabase> {
  return (database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("projects"))
        db.createObjectStore("projects", { keyPath: "id" });
      if (!db.objectStoreNames.contains("audioClips"))
        db.createObjectStore("audioClips");
      if (!db.objectStoreNames.contains("editor"))
        db.createObjectStore("editor");
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        database = undefined;
      };
      resolve(request.result);
    };
    request.onerror = () => {
      database = undefined;
      reject(request.error);
    };
    request.onblocked = () => {
      database = undefined;
      reject(new Error("请关闭其他 Vibe Music 标签页后重试"));
    };
  }));
}

function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function write(
  store: string,
  value: unknown,
  key?: IDBValidKey,
  remove = false,
) {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    if (remove) tx.objectStore(store).delete(key!);
    else if (key === undefined) tx.objectStore(store).put(value);
    else tx.objectStore(store).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("本地存储写入失败"));
    tx.onabort = () => reject(tx.error ?? new Error("本地存储空间不足"));
  });
}

async function read<T>(
  store: string,
  key: IDBValidKey,
): Promise<T | undefined> {
  const db = await openDb();
  return requestValue(db.transaction(store).objectStore(store).get(key));
}

export const saveSnapshot = (project: Project) =>
  write("editor", syncActiveSection(project), "snapshot");
export const saveProject = (project: Project) =>
  write("projects", syncActiveSection(project));
export async function loadAutosavedProject(): Promise<Project | null> {
  const snapshot = await read<unknown>("editor", "snapshot");
  if (snapshot) return normalizeProject(snapshot);
  const id = localStorage.getItem("vibe-music-autosave-id");
  return id ? loadProject(id) : null;
}
export async function loadProject(id: string): Promise<Project | null> {
  const value = await read<unknown>("projects", id);
  return value ? normalizeProject(value) : null;
}
export async function listProjects(): Promise<ProjectSummary[]> {
  const db = await openDb();
  const rows = await requestValue<unknown[]>(
    db.transaction("projects").objectStore("projects").getAll(),
  );
  return rows
    .flatMap((value) => {
      try {
        const p = normalizeProject(value);
        return [
          {
            id: p.id,
            name: p.name,
            version: p.version,
            updatedAt: p.savedAt ?? p.updatedAt,
            sectionCount: p.sections.length,
            trackCount: p.sections.reduce((sum, s) => sum + s.tracks.length, 0),
          },
        ];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);
}
export const deleteProject = (id: string) =>
  write("projects", undefined, id, true);
export const saveAudioClipBlob = (id: string, blob: Blob) =>
  write("audioClips", blob, id);
export const deleteAudioClipBlob = (id: string) =>
  write("audioClips", undefined, id, true);
export async function loadAudioClipBlob(id: string): Promise<Blob | null> {
  return (await read<Blob>("audioClips", id)) ?? null;
}
export async function requestPersistentStorage() {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
