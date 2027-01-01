import type { WorldSaveData, WorldSaveSession, WorldSaveSummary } from "../types/game";
import { sanitizeBaicangPortraitVariantsInData } from "./baicangPortraitCleanup";
import { repairWorldSaveSession } from "./worldSaveRepair";

const DB_NAME = "world-gate-local";
const DB_VERSION = 1;
const STORE_NAME = "worldSaves";

function getIndexedDb() {
  return globalThis.indexedDB;
}

export function requestToPromise<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB request failed"));
  });
}

function transactionDone(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error || new Error("IndexedDB transaction aborted"));
    // A failed request rejects its own promise, then aborts the transaction.
  });
}

async function openDb(name = DB_NAME) {
  const indexedDb = getIndexedDb();
  if (!indexedDb) {
    throw new Error("当前浏览器不支持本地 IndexedDB 存档。");
  }

  const request = indexedDb.open(name, DB_VERSION);
  request.onupgradeneeded = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains(STORE_NAME)) {
      db.createObjectStore(STORE_NAME, { keyPath: "id" });
    }
  };
  return requestToPromise(request);
}

export async function withStore<T>(
  mode: IDBTransactionMode,
  callback: (store: IDBObjectStore) => Promise<T> | T,
  databaseName?: string,
) {
  const db = await openDb(databaseName);
  try {
    const transaction = db.transaction(STORE_NAME, mode);
    const done = transactionDone(transaction);
    const store = transaction.objectStore(STORE_NAME);
    try {
      const result = await callback(store);
      await done;
      return result;
    } catch (error) {
      // Also roll back earlier requests if a later transform or put throws.
      try { transaction.abort(); } catch { /* already finished */ }
      await done.catch(() => {});
      throw error;
    }
  } finally {
    db.close();
  }
}

function parseSaveTimestamp(value: string | undefined) {
  const timestamp = Date.parse(value || "");
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function countHotspots(session: WorldSaveSession) {
  return Object.values(session.scenesById || {}).reduce(
    (sum, scene) => sum + (Array.isArray(scene?.hotspots) ? scene.hotspots.length : 0),
    0,
  );
}

export function summarizeSave(save: WorldSaveData): WorldSaveSummary {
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
    hotspotCount: countHotspots(save.session || ({} as WorldSaveSession)),
    storage: "local",
  };
}

export function normalizeSave(save: WorldSaveData, id = save.id) {
  const repaired = repairWorldSaveSession(save.session);
  const cleaned = sanitizeBaicangPortraitVariantsInData({ ...save, session: repaired.data });
  const changed = repaired.changed || cleaned.changed || save.id !== id || save.storage !== "local"
    || save.session?.activeWorldSaveId !== id || save.session?.activeWorldSaveStorage !== "local";
  const data: WorldSaveData = changed ? {
    ...cleaned.data,
    id,
    storage: "local",
    session: { ...cleaned.data.session, activeWorldSaveId: id, activeWorldSaveStorage: "local" },
  } : save;
  return { data, changed };
}

export async function readSaveSummaries(databaseName?: string): Promise<WorldSaveSummary[]> {
  // One read transaction keeps a consistent snapshot, without materializing
  // every full game session simultaneously or changing the v1 database.
  const summaries = await withStore("readonly", store => new Promise<WorldSaveSummary[]>((resolve, reject) => {
    const rows: WorldSaveSummary[] = [];
    const request = store.openCursor();
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return resolve(rows);
      try {
        rows.push(summarizeSave(normalizeSave(cursor.value).data));
        cursor.continue();
      } catch (error) { reject(error); }
    };
  }), databaseName);
  return summaries.sort((a, b) => parseSaveTimestamp(b.updatedAt) - parseSaveTimestamp(a.updatedAt));
}
