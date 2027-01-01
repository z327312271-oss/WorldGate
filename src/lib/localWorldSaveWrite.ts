import type { WorldSaveData, WorldSaveSession } from "../types/game";
import { normalizeSave, requestToPromise, withStore } from "./localWorldSaveStore";

const WORLD_SAVE_VERSION = 1;

export type WriteLocalWorldSaveParams = {
  id?: string | null;
  name: string;
  scenarioId: string;
  scenarioTitle: string;
  session: WorldSaveSession;
  thumbnailDataUrl?: string | null;
  thumbnailUrl?: string | null;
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

function assertValidSave(save: WorldSaveData) {
  if (!save.session?.currentSceneId) {
    throw new Error("当前还没有可保存的场景。");
  }
  if (!save.session.scenesById?.[save.session.currentSceneId]) {
    throw new Error("当前场景数据不完整，无法保存。");
  }
}

export async function commitLocalWorldSave(params: WriteLocalWorldSaveParams, databaseName?: string): Promise<WorldSaveData> {
  const id = params.id ? sanitizeSaveId(params.id) : createSaveId();
  return withStore("readwrite", async store => {
    // Only the header survives an overwrite. Do not repair the outgoing session.
    const existing = params.id ? await requestToPromise<WorldSaveData | undefined>(store.get(id)) : undefined;
    const now = new Date().toISOString();
    const name = sanitizeSaveName(params.name || existing?.name);
    const save: WorldSaveData = {
      version: WORLD_SAVE_VERSION,
      id,
      name,
      scenarioId: String(params.scenarioId || params.session?.selectedScenarioId || ""),
      scenarioTitle: String(params.scenarioTitle || existing?.scenarioTitle || "未知剧本"),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      storage: "local",
      thumbnailUrl: params.thumbnailDataUrl || existing?.thumbnailUrl || params.thumbnailUrl || undefined,
      session: {
        ...params.session,
        activeWorldSaveId: id,
        activeWorldSaveName: name,
        activeWorldSaveStorage: "local",
        lastWorldSavedAt: now,
      },
    };
    assertValidSave(save);
    const normalized = normalizeSave(save).data;
    await requestToPromise(params.id ? store.put(normalized) : store.add(normalized));
    return normalized;
  }, databaseName);
}

export type SaveReceipt = Pick<WorldSaveData, "id" | "name" | "updatedAt">;
