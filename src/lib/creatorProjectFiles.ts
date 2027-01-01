import type { Scenario } from "../types/game";
import { normalizeImportedScenario } from "./scenarioShare";
import { sanitizeShareFileName } from "./shareFiles";
import {
  checkpointCreatorProjectCommit, completeCreatorProjectCommit, downloadCreatorProjectFile, mountCreatorArchive,
  packageCreatorProjectFile, retainCreatorProjectPrevious, resolveCreatorProjectBudget,
  assertCreatorRecoveryTarget, prepareCreatorRecoveryCopy, readCreatorProjectRecoveryFile, type CreatorProjectRecovery,
} from "./creatorProjectAssets";
import {
  createFileProof, creatorArchiveBudget, projectDigest, readArchiveRange, sameFileProof, PROJECT_LIMITS,
  type ArchiveBudget, type ArchiveProgress, type FileProof,
} from "./creatorProjectArchive";
import { commitCreatorProjectFile } from "./creatorProjectSafeWrite";

type ProjectHandle = FileSystemFileHandle & {
  requestPermission(options: { mode: "readwrite" }): Promise<PermissionState>;
};
type ProjectWindow = Window & {
  showOpenFilePicker?: (options: object) => Promise<ProjectHandle[]>;
  showSaveFilePicker?: (options: object) => Promise<ProjectHandle>;
};
export type CreatorProjectFile = {
  handle: ProjectHandle;
  diskHash: string;
  proof?: FileProof;
  snapshot: Scenario;
  savedAt: string;
  legacy?: boolean;
  budget?: ArchiveBudget;
};
export type ProjectSaveResult =
  | { kind: "saved"; file: CreatorProjectFile; warning?: string }
  | { kind: "cancelled" | "downloaded" };

const DB = "world-gate-project-files";
const LOCK = "world-gate:project-files";
// Picker suffixes are limited to 16 characters; the full suggested filename is not.
const fileTypes = [{ description: "完整创作工程", accept: { "application/zip": [".worldproject"] } }];
const openFileTypes = [...fileTypes, { description: "旧版 JSON 工程", accept: { "application/json": [".json"] } }];
const liveFiles = new Map<string, CreatorProjectFile>();

export function supportsCreatorFileSave() {
  return typeof window !== "undefined" && window.isSecureContext &&
    typeof (window as ProjectWindow).showSaveFilePicker === "function" &&
    Boolean(globalThis.indexedDB && navigator.locks);
}

// Handles and write baselines stay private to this browser, never in the shared package.
async function records(id?: string, value?: CreatorProjectFile): Promise<CreatorProjectFile[]> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("files");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("files", value ? "readwrite" : "readonly");
      const store = tx.objectStore("files");
      const request = value ? store.put(value, id!) : id ? store.get(id) : store.getAll();
      tx.oncomplete = () => resolve(value ? [value] : id ? request.result ? [request.result] : [] : request.result);
      tx.onabort = tx.onerror = () => reject(tx.error || new Error("无法记住工程文件，请检查浏览器存储空间。"));
    });
  } finally {
    db.close();
  }
}

export async function loadCreatorProjectFile(id: string) {
  if (!supportsCreatorFileSave()) return undefined;
  const file = liveFiles.get(id) || (await records(id))[0];
  if (file) {
    // Bindings saved by the previous JSON-only application have no format marker.
    file.legacy ??= file.handle.name.toLowerCase().endsWith(".json");
    liveFiles.set(id, file);
  }
  return file;
}

export function creatorProjectValue(scenario: Scenario | null): string {
  const stable = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(stable);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .filter(([key]) => key !== "updatedAt")
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, entry]) => [key, stable(entry)]));
  };
  return JSON.stringify(stable(scenario));
}

async function checkFile(file: File, budget: ArchiveBudget) {
  if (file.size > budget.archive) throw new Error("工程文件超过本次容量预算。");
  return readArchiveRange(file, 0, Math.min(file.size, 2));
}
export async function creatorFileProofKey(proof: FileProof) {
  return `blocks-v1:${await projectDigest(new TextEncoder().encode(JSON.stringify(proof)))}`;
}
function cancelled(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}
function inputFile(): Promise<File | undefined> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".worldproject,.worldproject.json,.worldcard.json,.json,application/json,application/zip";
    input.onchange = () => resolve(input.files?.[0]);
    input.oncancel = () => resolve(undefined);
    input.click();
  });
}

export async function openCreatorProjectFile(requestedBudget?: ArchiveBudget): Promise<Scenario | null> {
  let handle: ProjectHandle | undefined;
  let file: File | undefined;
  try {
    if (supportsCreatorFileSave() && (window as ProjectWindow).showOpenFilePicker) {
      // Pick before any await that might consume transient user activation.
      [handle] = await (window as ProjectWindow).showOpenFilePicker!({ types: openFileTypes, multiple: false });
      file = await handle.getFile();
    } else {
      file = await inputFile();
    }
  } catch (error) {
    if (cancelled(error)) return null;
    throw error;
  }
  if (!file) return null;
  const budget = requestedBudget ? creatorArchiveBudget(requestedBudget) : await resolveCreatorProjectBudget();
  const header = await checkFile(file, budget);
  const legacy = !(header[0] === 0x50 && header[1] === 0x4b);
  let scenario: Scenario;
  if (legacy) {
    if (file.size > PROJECT_LIMITS.json) throw new Error("旧工程 JSON 超过 16MiB 限制。");
    const parsed = JSON.parse(new TextDecoder().decode(await readArchiveRange(file, 0, file.size)));
    if (parsed?.format === "world-gate.generated-world" || parsed?.save?.session || parsed?.session?.scenesById) {
      throw new Error("这是游玩世界包，请从首页的“导入世界包”打开。");
    }
    scenario = normalizeImportedScenario(parsed);
  } else {
    scenario = (await mountCreatorArchive(file, undefined, budget)).scenario;
    scenario.id = `imported_${crypto.randomUUID()}`;
    scenario.isBuiltin = false;
  }
  scenario.creativeBrief = { ...scenario.creativeBrief, creatorDraft: true };
  if (handle) {
    const selected = handle;
    await navigator.locks.request(LOCK, async () => {
      // Same file resumes its local identity; a copied file never overwrites an unrelated draft.
      const known = await records();
      for (const record of known) {
        if (await selected.isSameEntry(record.handle)) {
          scenario.id = record.snapshot.id;
          break;
        }
      }
      const proof = await createFileProof(file!, undefined, budget);
      const record = { handle: selected, proof, diskHash: await creatorFileProofKey(proof), snapshot: structuredClone(scenario), savedAt: "", legacy, budget };
      await records(scenario.id, record);
      liveFiles.set(scenario.id, record);
    });
  }
  return scenario;
}

export async function saveCreatorProjectFile(
  scenario: Scenario,
  previous: CreatorProjectFile | undefined,
  saveAs = false,
  progress: ArchiveProgress = () => {},
  requestedBudget?: ArchiveBudget,
): Promise<ProjectSaveResult> {
  const snapshot = structuredClone(scenario);
  const name = `${sanitizeShareFileName(scenario.title, "creator-project")}.worldproject`;
  if (!supportsCreatorFileSave()) {
    const budget = requestedBudget ? creatorArchiveBudget(requestedBudget) : await resolveCreatorProjectBudget();
    if (budget.archive > PROJECT_LIMITS.archive || budget.total > PROJECT_LIMITS.total) {
      throw new Error("下载回退最多 512MiB；大工程请使用支持原生文件保存的浏览器。");
    }
    const archive = await packageCreatorProjectFile(snapshot, progress);
    await downloadCreatorProjectFile(archive, name);
    return { kind: "downloaded" };
  }
  let handle: ProjectHandle;
  try {
    if (saveAs || !previous || previous.legacy) {
      handle = await (window as ProjectWindow).showSaveFilePicker!({
        suggestedName: name, types: fileTypes,
      });
    } else {
      handle = previous.handle;
      if (await handle.requestPermission({ mode: "readwrite" }) !== "granted") {
        throw new Error("没有获得工程文件写入权限。请重新授权，或选择“另存为”。");
      }
    }
  } catch (error) {
    if (cancelled(error)) return { kind: "cancelled" };
    throw error;
  }
  const budget = requestedBudget ? creatorArchiveBudget(requestedBudget) : await resolveCreatorProjectBudget();
  return navigator.locks.request(LOCK, async () => {
    if (previous?.legacy && await handle.isSameEntry(previous.handle)) {
      throw new Error("旧 JSON 工程必须另存为新的 .worldproject 文件，原文件保留。");
    }
    const stored = (await records(snapshot.id))[0];
    // A different tab may have saved or changed the target while this editor was open.
    if (stored && (!previous || stored.diskHash !== previous.diskHash ||
        !await stored.handle.isSameEntry(previous.handle))) {
      // Saving a new independent version remains available even after a conflict.
      if (!saveAs || await handle.isSameEntry(stored.handle)) {
        throw new Error("另一个页面已更新此工程的保存记录。请重新打开工程，或另存为新文件。");
      }
    }
    for (const other of await records()) {
      if (other.snapshot.id !== snapshot.id && await handle.isSameEntry(other.handle)) {
        throw new Error("该文件属于另一个已打开的工程。请选择新文件名，避免覆盖它。");
      }
    }
    const before = await createFileProof(await handle.getFile(), undefined, budget);
    if (previous && await handle.isSameEntry(previous.handle)) {
      if (!previous.proof) throw new Error("此文件关联需要升级校验，请重新打开工程，或另存为独立文件。");
      if (!sameFileProof(before, previous.proof)) {
        throw new Error("工程文件已被外部修改，未覆盖。请重新打开最新文件，或另存为新文件。");
      }
    }
    const archive = await packageCreatorProjectFile(snapshot, progress, budget);
    const next: CreatorProjectFile = {
      handle, proof: archive.proof, diskHash: await creatorFileProofKey(archive.proof),
      snapshot, savedAt: new Date().toISOString(), legacy: false, budget,
    };
    await commitCreatorProjectFile({
      target: handle, prepared: archive.handle, expected: before, preparedProof: archive.proof, budget,
      locks: navigator.locks,
      retainPrevious: retainCreatorProjectPrevious,
      checkpoint: async record => {
        await checkpointCreatorProjectCommit(record);
        if (record.phase === "writing") progress("正在写入完整工程文件");
        if (record.phase === "closed") progress("正在读回核验");
      },
    });
    liveFiles.set(snapshot.id, next);
    try {
      await records(snapshot.id, next);
    } catch {
      return { kind: "saved", file: next, warning: "文件已写入，但浏览器无法记住它。下次请用“打开创作工程”重新打开。" };
    }
    const cleanup = await completeCreatorProjectCommit(archive.handle).catch(() => ({ retained: [archive.handle.name] }));
    if (cleanup.retained.length) return { kind: "saved", file: next, warning: "文件已保存；部分旧暂存未能清理，已保留待下次重试。" };
    return { kind: "saved", file: next };
  });
}

export async function saveCreatorProjectRecovery(entry: CreatorProjectRecovery, version: "prepared" | "previous") {
  if (!supportsCreatorFileSave()) throw new Error("此浏览器不支持恢复副本另存。");
  const suffix = version === "prepared" ? "恢复-本次" : "恢复-上次";
  const name = `${sanitizeShareFileName(entry.targetName.replace(/\.worldproject$/i, ""), "creator-project")}-${suffix}.worldproject`;
  let target: ProjectHandle;
  try {
    // The picker must precede settings, permissions and recovery file reads.
    target = await (window as ProjectWindow).showSaveFilePicker!({ suggestedName: name, types: fileTypes });
  } catch (error) {
    if (cancelled(error)) return null;
    throw error;
  }
  const budget = await resolveCreatorProjectBudget();
  return navigator.locks.request(LOCK, async () => {
    await assertCreatorRecoveryTarget(target);
    for (const record of await records()) {
      if (await target.isSameEntry(record.handle)) throw new Error("该文件已关联工程，请为恢复副本选择新文件。");
    }
    const existing = await target.getFile();
    if (existing.size) throw new Error("恢复副本只能另存为新的空文件，已有文件保留。");
    const before = await createFileProof(existing, undefined, budget);
    const recovery = await readCreatorProjectRecoveryFile(entry.id, version, budget);
    const prepared = await prepareCreatorRecoveryCopy(recovery.file, recovery.proof, budget);
    await commitCreatorProjectFile({
      target, prepared: prepared.handle, expected: before, preparedProof: prepared.proof, budget,
      locks: navigator.locks, retainPrevious: retainCreatorProjectPrevious, checkpoint: checkpointCreatorProjectCommit,
    });
    await completeCreatorProjectCommit(prepared.handle).catch(() => {});
    return target.name;
  });
}
