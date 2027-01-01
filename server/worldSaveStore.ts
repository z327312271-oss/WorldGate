import fs from "node:fs/promises";
import path from "node:path";
import { replaceFileAtomically } from "./atomicProjectFile";
import { sanitizeBaicangPortraitVariantsInData } from "../src/lib/baicangPortraitCleanup";
import { repairWorldSaveSession } from "../src/lib/worldSaveRepair";

export const WORLD_SAVE_VERSION = 1;
export const WORLD_SAVE_ROUTE = "/world-saves";
export const WORLD_SAVE_DIR = path.join(process.cwd(), "output", "world-saves");

type WorldSaveSession = {
  currentSceneId?: string | null;
  scenesById?: Record<string, any>;
  sceneOrder?: string[];
  selectedScenarioId?: string;
  activeWorldSaveId?: string | null;
  activeWorldSaveName?: string | null;
  lastWorldSavedAt?: string | null;
};

export type WorldSaveData = {
  version: number;
  id: string;
  name: string;
  scenarioId: string;
  scenarioTitle: string;
  createdAt: string;
  updatedAt: string;
  thumbnailUrl?: string;
  session: WorldSaveSession;
};

export function sanitizeSaveId(value: string) {
  const safe = String(value || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  return safe || `save_${Date.now()}`;
}

export function createSaveId() {
  return `save_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function sanitizeSaveName(value: unknown) {
  const text = String(value || "").trim().replace(/\s+/g, " ").slice(0, 60);
  return text || "未命名世界";
}

function getSavePaths(id: string) {
  const saveId = sanitizeSaveId(id);
  const dir = path.join(WORLD_SAVE_DIR, saveId);
  return {
    id: saveId,
    dir,
    jsonPath: path.join(dir, "save.json"),
  };
}

function getThumbnailUrl(id: string) {
  return `${WORLD_SAVE_ROUTE}/${id}/thumbnail.jpg`;
}

export async function writeSaveFile(save: WorldSaveData) {
  const repairedSession = repairWorldSaveSession(save.session);
  const repairedSave = {
    ...save,
    session: repairedSession.data,
  };
  const cleanSave = sanitizeBaicangPortraitVariantsInData(repairedSave).data;
  const { jsonPath } = getSavePaths(cleanSave.id);
  await replaceFileAtomically(jsonPath, JSON.stringify(cleanSave, null, 2));
  summaries.delete(cleanSave.id);
}

export async function copyThumbnailIfPresent(sourceId: string, targetId: string) {
  const source = getSavePaths(sourceId);
  const target = getSavePaths(targetId);
  const sourceThumbnail = path.join(source.dir, "thumbnail.jpg");
  const targetThumbnail = path.join(target.dir, "thumbnail.jpg");
  try {
    await fs.mkdir(target.dir, { recursive: true });
    await fs.copyFile(sourceThumbnail, targetThumbnail);
    return getThumbnailUrl(target.id);
  } catch (error: any) {
    if (error?.code === "ENOENT") return undefined;
    throw error;
  }
}

export function countHotspots(session: WorldSaveSession) {
  return Object.values(session.scenesById || {}).reduce(
    (sum, scene) => sum + (Array.isArray(scene?.hotspots) ? scene.hotspots.length : 0),
    0,
  );
}

export function summarizeSave(save: WorldSaveData) {
  const currentScene = save.session?.currentSceneId
    ? save.session.scenesById?.[save.session.currentSceneId]
    : null;
  const sceneCount =
    Array.isArray(save.session?.sceneOrder) && save.session.sceneOrder.length > 0
      ? save.session.sceneOrder.length
      : Object.keys(save.session?.scenesById || {}).length;

  return {
    id: save.id,
    name: save.name,
    scenarioId: save.scenarioId,
    scenarioTitle: save.scenarioTitle,
    createdAt: save.createdAt,
    updatedAt: save.updatedAt,
    thumbnailUrl: save.thumbnailUrl,
    currentSceneTitle: currentScene?.title,
    sceneCount,
    hotspotCount: countHotspots(save.session || {}),
  };
}

function parseSaveTimestamp(value: string | undefined) {
  const timestamp = Date.parse(value || "");
  return Number.isFinite(timestamp) ? timestamp : 0;
}

export async function readSave(id: string): Promise<WorldSaveData | null> {
  const { id: saveId, jsonPath } = getSavePaths(id);
  try {
    const raw = await fs.readFile(jsonPath, "utf8");
    const parsed = JSON.parse(raw) as WorldSaveData;
    const repairedSession = repairWorldSaveSession(parsed.session);
    const repaired = {
      data: {
        ...parsed,
        session: repairedSession.data,
      },
      changed: repairedSession.changed,
    };
    const cleaned = sanitizeBaicangPortraitVariantsInData(repaired.data);
    const save = {
      ...cleaned.data,
      id: saveId,
    };
    if (cleaned.changed || repaired.changed || parsed.id !== saveId) {
      await writeSaveFile(save);
    }
    return {
      ...save,
      id: saveId,
      session: {
        ...(save.session || {}),
        activeWorldSaveId: saveId,
      },
    };
  } catch (error: any) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

// A legacy read can repair and rewrite a save. Serialize the whole read/modify/
// write operation, including reads from the home page, within this server.
const pending = new Map<string, Promise<void>>();
export async function withSave<T>(id: string, operation: () => Promise<T>): Promise<T> {
  const key = sanitizeSaveId(id).toLowerCase();
  const previous = pending.get(key) ?? Promise.resolve();
  const result = previous.then(operation);
  const tail = result.then(() => {}, () => {});
  pending.set(key, tail);
  try {
    return await result;
  } finally {
    if (pending.get(key) === tail) pending.delete(key);
  }
}

export async function deleteSave(id: string) {
  const target = getSavePaths(id);
  await fs.rm(target.dir, { recursive: true, force: true });
  summaries.delete(target.id);
}

type Summary = ReturnType<typeof summarizeSave>;
const summaries = new Map<string, { stamp: string; summary: Summary }>();

async function readSummary(id: string) {
  const { jsonPath } = getSavePaths(id);
  const stat = await fs.stat(jsonPath, { bigint: true });
  const stamp = `${stat.dev}/${stat.ino}/${stat.size}/${stat.mtimeNs}/${stat.ctimeNs}`;
  const cached = summaries.get(id);
  if (cached?.stamp === stamp) return cached.summary;
  const save = await readSave(id);
  if (!save) return null;
  const summary = summarizeSave(save);
  // A repair that replaced the file will naturally miss on the next lookup.
  summaries.set(id, { stamp, summary });
  return summary;
}

export async function listSaves() {
  await fs.mkdir(WORLD_SAVE_DIR, { recursive: true });
  const entries = await fs.readdir(WORLD_SAVE_DIR, { withFileTypes: true });
  const ids = [...new Set(entries.filter(entry => entry.isDirectory()).map(entry => sanitizeSaveId(entry.name)))];
  const live = new Set(ids);
  for (const id of summaries.keys()) if (!live.has(id)) summaries.delete(id);
  // Keep directory order for tied timestamps, and bound the number of full
  // sessions resident at once even on the first request after server startup.
  const rows: (Summary | null)[] = [];
  let next = 0;
  async function collect() {
    while (next < ids.length) {
      const index = next++;
      const id = ids[index];
      rows[index] = await withSave(id, () => readSummary(id)).catch(() => null);
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, ids.length) }, collect));
  return rows.filter((row): row is Summary => row !== null).sort(
    (a, b) => parseSaveTimestamp(b.updatedAt) - parseSaveTimestamp(a.updatedAt),
  );
}

export async function writeThumbnailIfPresent(id: string, thumbnailDataUrl?: string) {
  if (!thumbnailDataUrl) return undefined;
  const match = thumbnailDataUrl.match(/^data:image\/(?:jpeg|jpg);base64,(.+)$/i);
  if (!match) return undefined;
  const { dir } = getSavePaths(id);
  await replaceFileAtomically(path.join(dir, "thumbnail.jpg"), Buffer.from(match[1], "base64"));
  return getThumbnailUrl(id);
}

export function assertValidSave(save: WorldSaveData) {
  if (!save.session?.currentSceneId) {
    throw new Error("当前还没有可保存的场景。");
  }
  if (!save.session.scenesById?.[save.session.currentSceneId]) {
    throw new Error("当前场景数据不完整，无法保存。");
  }
}
