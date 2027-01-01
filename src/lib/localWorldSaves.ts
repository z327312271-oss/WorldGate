import { commitDiskSave, diskRequest, diskRows, diskSave, isDiskId, localDiskEnabled, writeToDisk } from "./localPlayerFiles";
import type { WorldSaveData, WorldSaveSummary } from "../types/game";
import { normalizeSave, readSaveSummaries, requestToPromise, withStore } from "./localWorldSaveStore";

import { commitLocalWorldSave, createSaveId, sanitizeSaveId, sanitizeSaveName,
  type SaveReceipt, type WriteLocalWorldSaveParams } from "./localWorldSaveWrite";
export type { SaveReceipt, WriteLocalWorldSaveParams } from "./localWorldSaveWrite";

// A worker may still be starting when the player renames, copies or deletes a
// save. Submit local writes in order even when a new game resets its UI queue.
let writes = Promise.resolve();
function orderedWrite<T>(run: () => Promise<T>) {
  const result = writes.then(run);
  writes = result.then(() => {}, () => {});
  return result;
}

// Only reuse an idle reader, never the previous result. A rename or a save
// in another tab must be visible on the next refresh.
let idleReader: Worker | undefined;
let releaseReader: ReturnType<typeof setTimeout> | undefined;

export async function listLocalWorldSaves(): Promise<WorldSaveSummary[]> {
  await writes;
  if (!localDiskEnabled()) return browserRows();
  const [disk, browser] = await Promise.allSettled([diskRows(), browserRows()]);
  if (disk.status === "rejected" && browser.status === "rejected") throw disk.reason;
  const rows = [disk, browser].flatMap(result => {
    if (result.status === "fulfilled") return result.value;
    console.warn("[world-save:list]", result.reason);
    return [];
  });
  return rows.sort((a,b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

async function browserRows(): Promise<WorldSaveSummary[]> {
  if (typeof Worker === "undefined") return readSaveSummaries();
  const databaseName = await withStore("readonly", async store =>
    (await requestToPromise(store.count())) ? store.transaction.db.name : null,
  );
  if (!databaseName) return [];
  let worker = idleReader;
  idleReader = undefined;
  clearTimeout(releaseReader);
  try {
    const reader = worker ?? new Worker(new URL("./localWorldSaveList.worker.ts", import.meta.url), { type: "module" });
    worker = reader;
    const rows = await new Promise<WorldSaveSummary[]>((resolve, reject) => {
      reader.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data.rows);
      reader.onerror = reader.onmessageerror = reject;
      reader.postMessage(databaseName);
    });
    reader.onmessage = reader.onerror = reader.onmessageerror = null;
    if (idleReader) reader.terminate();
    else {
      idleReader = reader;
      releaseReader = setTimeout(() => {
        reader.terminate();
        idleReader = undefined;
      }, 15000);
    }
    return rows;
  } catch {
    worker?.terminate();
    return readSaveSummaries();
  }
}

async function readInTransaction(store: IDBObjectStore, id: string) {
  const raw = await requestToPromise<WorldSaveData | undefined>(store.get(id));
  if (!raw) return null;
  const result = normalizeSave(raw, id);
  if (result.changed) await requestToPromise(store.put(result.data));
  return result.data;
}

export async function readLocalWorldSave(id: string): Promise<WorldSaveData | null> {
  await writes;
  if (localDiskEnabled() && isDiskId(id)) return diskSave("read", id);
  // Older saves may need repair. Do not let a late repair overwrite a newer save.
  return withStore("readwrite", store => readInTransaction(store, sanitizeSaveId(id)));
}

export function writeLocalWorldSave(params: WriteLocalWorldSaveParams) {
  return orderedWrite(() => writeToDisk(params.id) ? commitDiskSave(params, false) : commitLocalWorldSave(params));
}

export function writeLocalAutosave(params: WriteLocalWorldSaveParams): Promise<SaveReceipt> {
  if (typeof Worker === "undefined" || params.session.sceneOrder.length < 32) return writeLocalWorldSave(params);
  return orderedWrite(async () => {
    const disk = writeToDisk(params.id);
    const databaseName = disk ? undefined : await withStore("readonly", store => store.transaction.db.name);
    let worker: Worker | undefined;
    let dispatched = false;
    try {
      const writer = new Worker(new URL("./localWorldSaveWrite.worker.ts", import.meta.url), { type: "module" });
      worker = writer;
      return await new Promise<SaveReceipt>((resolve, reject) => {
        writer.onerror = writer.onmessageerror = () => reject(new Error("本地存档写入线程中断。"));
        writer.onmessage = ({ data }) => {
          if (data.ready) {
            try {
              writer.postMessage({ disk, databaseName, params });
              dispatched = true;
            } catch (error) { reject(error); }
          } else if (data.error) reject(new Error(data.error));
          else resolve(data.receipt);
        };
      });
    } catch (error) {
      // A missing reply after dispatch may mean the transaction already committed.
      // Never create a second slot or overwrite a later operation by guessing.
      if (dispatched) throw error;
      return disk ? commitDiskSave(params, true) : commitLocalWorldSave(params);
    } finally {
      worker?.terminate();
    }
  });
}

export async function renameLocalWorldSave(id: string, name: string): Promise<WorldSaveData> {
  if (localDiskEnabled() && isDiskId(id)) return orderedWrite(() => diskSave("rename", id, name));
  const saveId = sanitizeSaveId(id);
  return orderedWrite(() => withStore("readwrite", async store => {
    const raw = await requestToPromise<WorldSaveData | undefined>(store.get(saveId));
    if (!raw) throw new Error("没有找到这个本地存档。");
    const save = normalizeSave(raw, saveId).data;
    const now = new Date().toISOString();
    const nextName = sanitizeSaveName(name || save.name);
    const updated: WorldSaveData = {
      ...save,
      name: nextName,
      updatedAt: now,
      session: { ...save.session, activeWorldSaveName: nextName, lastWorldSavedAt: now },
    };
    await requestToPromise(store.put(updated));
    return updated;
  }));
}

export async function duplicateLocalWorldSave(id: string, name?: string): Promise<WorldSaveData> {
  if (localDiskEnabled() && isDiskId(id)) return orderedWrite(() => diskSave("duplicate", id, name));
  return orderedWrite(() => withStore("readwrite", async store => {
    const source = await readInTransaction(store, sanitizeSaveId(id));
    if (!source) throw new Error("没有找到这个本地存档。");
    const now = new Date().toISOString();
    const newId = createSaveId();
    const nextName = sanitizeSaveName(name || `${source.name} 副本`);
    const save: WorldSaveData = {
      ...source,
      id: newId,
      name: nextName,
      createdAt: now,
      updatedAt: now,
      session: {
        ...source.session,
        activeWorldSaveId: newId,
        activeWorldSaveName: nextName,
        lastWorldSavedAt: now,
      },
    };
    await requestToPromise(store.add(save));
    return save;
  }));
}

export async function deleteLocalWorldSave(id: string): Promise<void> {
  if (localDiskEnabled() && isDiskId(id)) return orderedWrite(() => diskRequest<void>("delete", { id }));
  const saveId = sanitizeSaveId(id);
  await orderedWrite(() => withStore("readwrite", async store => {
    await requestToPromise(store.delete(saveId));
  }));
}
