import type { Scenario } from "../types/game";
import {
  checkpointCreatorProjectCommit, completeCreatorProjectCommit, packageCreatorProjectFile, retainCreatorProjectPrevious,
  resolveCreatorProjectBudget,
} from "./creatorProjectAssets";
import { createFileProof, sameFileProof, type FileProof } from "./creatorProjectArchive";
import { creatorFileProofKey } from "./creatorProjectFiles";
import { commitCreatorProjectFile } from "./creatorProjectSafeWrite";
import { sanitizeShareFileName } from "./shareFiles";

type WritableDirectory = FileSystemDirectoryHandle & {
  queryPermission(options: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission(options: { mode: "readwrite" }): Promise<PermissionState>;
};
type DirectoryWindow = Window & {
  showDirectoryPicker?: (options: { id: string; mode: "readwrite" }) => Promise<WritableDirectory>;
};
type DirectoryRecord = {
  handle: WritableDirectory;
  folder: string;
  files: Record<string, { name: string; hash: string; proof?: FileProof; sourceHash: string; revision?: number }>;
  savedAt?: string;
};
export type CreatorDirectoryStatus = {
  phase: "loading" | "unsupported" | "off" | "ready" | "writing" | "permission" | "error";
  directory?: string;
  savedAt?: string;
  message?: string;
};

const DB_NAME = "world-gate-creator-directory";
const LOCK_NAME = "world-gate:creator-directory";
let status: CreatorDirectoryStatus = { phase: "loading" };
let currentRecord: DirectoryRecord | undefined;
let initialization: Promise<void> | undefined;
const listeners = new Set<() => void>();

export const getCreatorDirectorySnapshot = () => status;
export function subscribeCreatorDirectory(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function publish(next: CreatorDirectoryStatus) {
  status = next;
  for (const listener of listeners) listener();
}
function location(record: DirectoryRecord) {
  return `${record.handle.name} / ${record.folder}`;
}
function available() {
  return typeof window !== "undefined" && window.isSecureContext &&
    typeof (window as DirectoryWindow).showDirectoryPicker === "function" &&
    Boolean(globalThis.indexedDB && navigator.locks);
}

// Keep the granted handle out of exported projects and API settings.
async function storedRecord(value?: DirectoryRecord | null): Promise<DirectoryRecord | undefined> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("settings");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction("settings", value === undefined ? "readonly" : "readwrite");
      const store = transaction.objectStore("settings");
      const request = value === undefined ? store.get("directory")
        : value === null ? store.delete("directory") : store.put(value, "directory");
      transaction.oncomplete = () => resolve(value === undefined ? request.result : value || undefined);
      transaction.onabort = transaction.onerror = () => reject(transaction.error || new Error("无法记住保存目录。"));
    });
  } finally {
    db.close();
  }
}
function reportError(error: unknown, record = currentRecord) {
  const permission = error instanceof DOMException && error.name === "NotAllowedError";
  const message = error instanceof DOMException && error.name === "QuotaExceededError"
    ? "磁盘或浏览器存储空间不足，请清理空间后重试。"
    : error instanceof DOMException && error.name === "NotFoundError"
      ? "文件夹已移动、移除或无法访问，请重新选择。"
      : error instanceof Error ? error.message : "无法写入文件夹。";
  publish({
    phase: permission ? "permission" : "error",
    directory: record && location(record),
    savedAt: record?.savedAt,
    message: permission ? "文件夹授权已失效，自动副本暂停。"
      : `本机副本未完成：${message}`,
  });
}
async function refreshStatus(record: DirectoryRecord | undefined) {
  currentRecord = record;
  if (!record) {
    publish({ phase: "off" });
    return;
  }
  const granted = await record.handle.queryPermission({ mode: "readwrite" }) === "granted";
  publish({
    phase: granted ? "ready" : "permission",
    directory: location(record),
    savedAt: record.savedAt,
  });
}
export function initializeCreatorDirectory() {
  initialization ??= (async () => {
    if (!available()) {
      publish({ phase: "unsupported" });
      return;
    }
    try {
      await refreshStatus(await storedRecord());
    } catch (error) {
      reportError(error);
    }
  })();
  return initialization;
}

export async function chooseCreatorDirectory() {
  if (!available()) throw new Error("此环境不支持选择文件夹，请继续使用工程文件下载。");
  // Invoke the picker before any asynchronous work so browser user activation is retained.
  let handle: WritableDirectory;
  try {
    handle = await (window as DirectoryWindow).showDirectoryPicker!({
      id: "world-gate-creator", mode: "readwrite",
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return false;
    throw error;
  }
  await navigator.locks.request(LOCK_NAME, async () => {
    const previous = await storedRecord();
    const same = previous && await handle.isSameEntry(previous.handle);
    const record: DirectoryRecord = same ? { ...previous, handle } : {
      handle,
      folder: `WorldGate-projects-${crypto.randomUUID().slice(0, 8)}`,
      files: {},
    };
    await storedRecord(record);
    await refreshStatus(record);
  });
  return true;
}

export async function authorizeCreatorDirectory() {
  const record = currentRecord;
  if (!record) throw new Error("请先选择本机文件夹。");
  const permission = await record.handle.requestPermission({ mode: "readwrite" });
  if (permission !== "granted") {
    throw new DOMException("没有获得文件夹写入授权。", "NotAllowedError");
  }
  await refreshStatus(record);
}

export async function disconnectCreatorDirectory() {
  await navigator.locks.request(LOCK_NAME, async () => {
    await storedRecord(null);
    await refreshStatus(undefined);
  });
}

async function digest(text: string) {
  const buffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function readExisting(directory: FileSystemDirectoryHandle, name: string) {
  try {
    return (await directory.getFileHandle(name)).getFile();
  } catch (error) {
    if (error instanceof DOMException && error.name === "NotFoundError") return undefined;
    throw error;
  }
}

export async function backupCreatorProjects(scenarios: Scenario[]) {
  await initializeCreatorDirectory();
  if (!available()) return;
  // Serialize with directory changes and writes from other tabs of this origin.
  return navigator.locks.request(LOCK_NAME, async () => {
    let record: DirectoryRecord | undefined;
    try {
      record = await storedRecord();
      currentRecord = record;
      if (!record) return;
      if (await record.handle.queryPermission({ mode: "readwrite" }) !== "granted") {
        throw new DOMException("文件夹需要重新授权。", "NotAllowedError");
      }
      const budget = await resolveCreatorProjectBudget();
      publish({ phase: "writing", directory: location(record), savedAt: record.savedAt });
      const projects = scenarios.filter((scenario) => !scenario.isBuiltin &&
        (scenario.creativeBrief?.creatorDraft === true || scenario.creativeBrief?.creatorSession ||
          Object.hasOwn(record!.files, scenario.id)));
      const directory = await record.handle.getDirectoryHandle(record.folder, { create: true });
      for (const scenario of projects) {
        const old = Object.hasOwn(record.files, scenario.id) ? record.files[scenario.id] : undefined;
        const current = old?.name.endsWith(".worldproject") ? old : undefined;
        if (current?.revision && current.revision > Number(scenario.creativeBrief?.updatedAt || 0)) {
          throw new Error(`「${scenario.title}」的文件夹副本较新，已停止旧页面覆盖。请重新打开最新工程。`);
        }
        const name = current?.name ||
          `${sanitizeShareFileName(scenario.title, "project").slice(0, 45)}__${(await digest(scenario.id)).slice(0, 16)}.worldproject`;
        // Normalization may fill time-dependent defaults. Compare the input as well as the file.
        const sourceHash = await digest(JSON.stringify(scenario));
        const existing = await readExisting(directory, name);
        const before = await createFileProof(existing ?? new Blob([]), undefined, budget);
        if (existing !== undefined) {
          if (current && !current.proof) {
            throw new Error(`「${name}」的旧校验记录需要升级，请选择新的备份目录，原副本保留。`);
          }
          if (!current || !sameFileProof(before, current.proof)) {
            throw new Error(`「${name}」已被外部修改，已停止覆盖。请保留该文件，并更换备份文件夹。`);
          }
          if (sourceHash === current.sourceHash) continue;
        }
        const archive = await packageCreatorProjectFile(scenario, undefined, budget);
        const hash = await creatorFileProofKey(archive.proof);
        const file = await directory.getFileHandle(name, { create: true });
        await commitCreatorProjectFile({
          target: file, prepared: archive.handle, expected: before, preparedProof: archive.proof, budget,
          locks: navigator.locks,
          retainPrevious: retainCreatorProjectPrevious, checkpoint: checkpointCreatorProjectCommit,
        });
        record.files[scenario.id] = { name, hash, proof: archive.proof, sourceHash, revision: Number(scenario.creativeBrief?.updatedAt || 0) };
        // Checkpoint each closed file so a later failure does not lose its write baseline.
        record.savedAt = new Date().toISOString();
        await storedRecord(record);
        await completeCreatorProjectCommit(archive.handle).catch(() => {});
      }
      await storedRecord(record);
      await refreshStatus(record);
    } catch (error) {
      reportError(error, record);
    }
  });
}
