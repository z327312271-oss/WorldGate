import { masterImageUrl } from "./masterImageUrl";
import type { Scenario } from "../types/game";
import type { GameSettings } from "../config/defaultSettings";
import { projectMediaSlots } from "./creatorProjectMedia";
import {
  ASSET_REF, archiveSource, copyArchiveSource, createCreatorArchive, createFileProof, creatorArchiveBudget, inspectCreatorZip, openCreatorArchive,
  projectDigest, readArchiveRange, sameFileProof, writeCreatorArchive, PROJECT_LIMITS, PROJECT_FILE_BUDGET,
  type ArchiveBudget, type ArchiveInput, type ArchiveProgress, type AssetReader, type ArchiveSink, type FileProof,
} from "./creatorProjectArchive";
import type { ProjectCommitRecord } from "./creatorProjectSafeWrite";
import { sanitizeShareFileName } from "./shareFiles";
import {
  animationPortraits, CHARACTER_RUNTIME, DEFAULT_ANIMATION_SETTINGS, portableAnimationBinding, validateAnimationReport,
  type CharacterAnimationBinding,
} from "./characterAnimationAssets";

const CACHE = "world-gate-project-assets-v1";
export const PROJECT_ASSET_PREFIX = "/__worldproject_assets/";
const localId = (url: string) => url.match(/^\/__worldproject_assets\/([a-f0-9]{64})$/)?.[1] || url.match(ASSET_REF)?.[1];
const ASSET_DB = "world-gate-project-file-assets";
type WorkingDirectory = FileSystemDirectoryHandle & {
  queryPermission(options: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission(options: { mode: "readwrite" }): Promise<PermissionState>;
};
export type CreatorArchiveMode = "standard" | "large-file";
type WorkRecord = { handle: WorkingDirectory; folder: string; archiveMode?: CreatorArchiveMode };
type FileAsset = { id: string; handle: FileSystemFileHandle; offset: number; bytes: number; mimeType: string };
type StageRecord = {
  kind: string; name: string; directory: FileSystemDirectoryHandle; handle: FileSystemFileHandle;
  createdAt: string; proof?: FileProof; budget?: ArchiveBudget;
  phase: "preparing" | "ready" | "mounted" | "failed" | "download-pending" | "downloading" | "downloaded" | "download-failed";
  downloadName?: string;
};
const ASSET_LOCK = "world-gate:project-assets";
// ponytail: one origin-wide lock; split only if measured asset reads need more concurrency.
const withAssetLock = <T>(action: () => Promise<T>): Promise<T> =>
  navigator.locks ? navigator.locks.request(ASSET_LOCK, action) : action();
export type CreatorWorkStatus = {
  phase: "loading" | "unsupported" | "default" | "ready" | "permission" | "error";
  directory?: string; message?: string; archiveMode?: CreatorArchiveMode;
};
let workStatus: CreatorWorkStatus = { phase: "loading" }, workInitialization: Promise<void> | undefined;
let currentWorkRecord: WorkRecord | undefined;
const workListeners = new Set<() => void>();
export const getCreatorWorkSnapshot = () => workStatus;
export function subscribeCreatorWork(listener: () => void) { workListeners.add(listener); return () => { workListeners.delete(listener); }; }
function workChanged(next: CreatorWorkStatus) { workStatus = next; for (const listener of workListeners) listener(); }
async function assetDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(ASSET_DB, 1);
    request.onupgradeneeded = () => {
      for (const store of ["settings", "assets", "operations"]) request.result.createObjectStore(store);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function assetRecord<T>(store: string, key: string, value?: T): Promise<T | undefined> {
  const db = await assetDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(store, value === undefined ? "readonly" : "readwrite");
      const request = value === undefined ? tx.objectStore(store).get(key) : tx.objectStore(store).put(value, key);
      tx.oncomplete = () => resolve(value === undefined ? request.result : value);
      tx.onerror = tx.onabort = () => reject(tx.error || new Error("无法保存工程文件索引。"));
    });
  } finally { db.close(); }
}
async function assetEntries<T>(store: string): Promise<[string, T][]> {
  const db = await assetDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(store, "readonly"), entries = tx.objectStore(store);
      const keys = entries.getAllKeys(), values = entries.getAll();
      tx.oncomplete = () => resolve(keys.result.map((key, i) => [String(key), values.result[i]]));
      tx.onerror = tx.onabort = () => reject(tx.error || new Error("无法读取工程文件索引。"));
    });
  } finally { db.close(); }
}
async function removeAssetRecord(key: string) {
  const db = await assetDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("operations", "readwrite");
      tx.objectStore("operations").delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error || new Error("无法清理工程文件索引。"));
    });
  } finally { db.close(); }
}
const isCommit = (entry: [string, StageRecord | ProjectCommitRecord]): entry is [string, ProjectCommitRecord] =>
  entry[0].startsWith("commit:") && "prepared" in entry[1] && "target" in entry[1];
function ownsStage(name: string, record: StageRecord) {
  return record?.directory?.kind === "directory" && record.handle?.kind === "file" &&
    record.handle.name === name && (record.name === name || record.name === undefined) &&
    typeof record.createdAt === "string" && ["prepared", "opened", "converted", "previous"].includes(record.kind) &&
    new RegExp(`^${record.kind}-[a-f0-9-]{36}\\.worldproject$`).test(name);
}
async function ownedStageHandle(name: string, record: StageRecord) {
  if (!ownsStage(name, record)) throw new Error("无法核验暂存文件归属，原文件保留。");
  const found = await record.directory.getFileHandle(name);
  if (!await found.isSameEntry(record.handle)) throw new Error("暂存文件已被替换，原文件保留。");
  return found;
}
async function cleanupStages(discard?: FileSystemFileHandle) {
  const entries = await assetEntries<StageRecord | ProjectCommitRecord>("operations");
  const commits = entries.filter(isCommit);
  const assets = await assetEntries<FileAsset>("assets");
  const stages = new Map(entries.filter(entry => !isCommit(entry)) as [string, StageRecord][]);
  const protectedHandles = [
    ...assets.map(([, asset]) => asset.handle),
    ...commits.flatMap(([, commit]) => [
      commit.target, ...(!commit.settled || commit.phase !== "verified" ? [commit.prepared, ...(commit.backup ? [commit.backup] : [])] : []),
    ]),
  ];
  const candidates = new Set<string>();
  for (const [name, stage] of stages) {
    if (stage.phase === "mounted" || stage.phase === "downloaded" ||
        (discard && stage.phase === "ready" && await discard.isSameEntry(stage.handle))) candidates.add(name);
  }
  for (const [, commit] of commits) {
    if (!commit.settled || commit.phase !== "verified") continue;
    if (stages.get(commit.prepared.name)?.handle &&
        await commit.prepared.isSameEntry(stages.get(commit.prepared.name)!.handle)) candidates.add(commit.prepared.name);
    let newer = false;
    for (const [, other] of commits) {
      if (other.settled && other.phase === "verified" && (other.sequence || 0) > (commit.sequence || 0) &&
          await other.target.isSameEntry(commit.target)) { newer = true; break; }
    }
    if (commit.backup) {
      if (newer && stages.get(commit.backup.name)?.handle &&
          await commit.backup.isSameEntry(stages.get(commit.backup.name)!.handle)) candidates.add(commit.backup.name);
      else protectedHandles.push(commit.backup);
    }
  }
  const retained: string[] = [];
  for (const name of candidates) {
    const stage = stages.get(name);
    if (!stage || !ownsStage(name, stage) ||
        !["ready", "mounted", "downloaded"].includes(stage.phase)) continue;
    try {
      let pinned = false;
      for (const handle of protectedHandles) {
        if (await stage.handle.isSameEntry(handle)) { pinned = true; break; }
      }
      if (pinned) continue;
      try {
        await ownedStageHandle(name, stage);
        await stage.directory.removeEntry(name);
      } catch (error) {
        // Missing files may leave metadata after an interrupted cleanup. Never follow replacements.
        if (!(error instanceof DOMException && error.name === "NotFoundError")) throw error;
      }
      await removeAssetRecord(name);
      stages.delete(name);
    } catch { retained.push(name); }
  }
  for (const [key, commit] of commits) {
    if (!commit.settled || commit.phase !== "verified" || stages.has(commit.prepared.name) ||
        (commit.backup && stages.has(commit.backup.name))) continue;
    // A first save has no previous file; the public association already stores its baseline.
    await removeAssetRecord(key);
  }
  return { retained };
}
export function cleanupCreatorProjectStages() {
  return withAssetLock(() => cleanupStages());
}
export async function completeCreatorProjectCommit(prepared: FileSystemFileHandle) {
  return withAssetLock(async () => {
    const key = `commit:${prepared.name}`;
    const record = await assetRecord<ProjectCommitRecord>("operations", key);
    if (!record || record.phase !== "verified" || !await prepared.isSameEntry(record.prepared)) {
      throw new Error("工程提交尚未核验，恢复材料保留。");
    }
    const commits = (await assetEntries<StageRecord | ProjectCommitRecord>("operations")).filter(isCommit);
    const sequence = Math.max(0, ...commits.map(([, entry]) => entry.sequence || 0)) + 1;
    await assetRecord("operations", key, { ...record, settled: true, sequence });
    return cleanupStages();
  });
}
export type CreatorProjectRecovery = {
  id: string; kind: "commit" | "stage"; phase: string; pending: boolean; targetName: string;
  failurePhase?: string; preparedBytes?: number; previousBytes?: number; createdAt?: string;
  preparedDirectory?: FileSystemDirectoryHandle; previousDirectory?: FileSystemDirectoryHandle;
};
export async function listCreatorProjectRecovery(): Promise<CreatorProjectRecovery[]> {
  const entries = await assetEntries<StageRecord | ProjectCommitRecord>("operations");
  const commits = entries.filter(isCommit);
  const stages = new Map(entries.filter(entry => !isCommit(entry)) as [string, StageRecord][]);
  const results: CreatorProjectRecovery[] = commits
    .filter(([, record]) => !record.settled || record.backup)
    .map(([id, record]) => ({ id, kind: "commit", phase: record.phase, failurePhase: record.failurePhase,
      pending: !record.settled, targetName: record.target.name,
      createdAt: stages.get(record.prepared.name)?.createdAt || (record.backup && stages.get(record.backup.name)?.createdAt),
      preparedDirectory: record.settled ? undefined : stages.get(record.prepared.name)?.directory,
      previousDirectory: record.backup ? stages.get(record.backup.name)?.directory : undefined,
      preparedBytes: record.settled ? undefined : record.after.bytes, previousBytes: record.backup ? record.before.bytes : undefined }));
  for (const [id, value] of entries) {
    if (id.startsWith("commit:")) continue;
    const stage = value as StageRecord;
    if (!ownsStage(id, stage) || !["failed", "download-pending", "downloading", "download-failed"].includes(stage.phase)) continue;
    if (commits.some(([, record]) => record.prepared.name === id || record.backup?.name === id)) continue;
    results.push({ id, kind: "stage", phase: stage.phase, pending: true,
      targetName: stage.downloadName || id, preparedBytes: stage.proof?.bytes, createdAt: stage.createdAt,
      preparedDirectory: stage.directory });
  }
  return results.sort((a, b) => Number(b.pending) - Number(a.pending) || (b.createdAt || "").localeCompare(a.createdAt || ""));
}
export async function readCreatorProjectRecoveryFile(id: string, version: "prepared" | "previous", allowedBudget?: ArchiveBudget) {
  return withAssetLock(async () => {
    if (!id.startsWith("commit:")) {
      const stage = await assetRecord<StageRecord>("operations", id);
      if (version !== "prepared" || !stage?.proof ||
          !["failed", "download-pending", "downloading", "download-failed"].includes(stage.phase)) throw new Error("没有这份恢复材料。");
      const file = await (await ownedStageHandle(id, stage)).getFile();
      const budget = creatorArchiveBudget(allowedBudget ?? stage.budget);
      if (!sameFileProof(await createFileProof(file, undefined, budget), stage.proof)) throw new Error("恢复材料已改变，未加载。");
      return { file, name: stage.downloadName || id, proof: stage.proof, budget, handle: stage.handle };
    }
    const record = await assetRecord<ProjectCommitRecord>("operations", id);
    const handle = version === "previous" ? record?.backup : record?.prepared;
    if (!record || !handle || (record.settled && version === "prepared")) throw new Error("没有这份恢复材料。");
    const stage = await assetRecord<StageRecord>("operations", handle.name);
    if (!stage || !await handle.isSameEntry(stage.handle)) throw new Error("恢复材料归属不一致。");
    const file = await (await ownedStageHandle(handle.name, stage)).getFile();
    const proof = version === "previous" ? record.before : record.after;
    const budget = creatorArchiveBudget(allowedBudget ?? stage.budget ?? record.budget);
    if (!sameFileProof(await createFileProof(file, undefined, budget), proof)) throw new Error("恢复材料已改变，未加载。");
    return { file, name: record.target.name, proof, budget, handle };
  });
}
export async function downloadCreatorProjectRecovery(id: string, version: "prepared" | "previous") {
  const recovery = await readCreatorProjectRecoveryFile(id, version, PROJECT_LIMITS);
  const suffix = version === "prepared" ? "恢复-本次" : "恢复-上次";
  const name = `${sanitizeShareFileName(recovery.name.replace(/\.worldproject$/i, ""), "creator-project")}-${suffix}.worldproject`;
  downloadCreatorArchive(recovery.file, name);
  return name;
}
export async function authorizeCreatorProjectRecovery(entry: CreatorProjectRecovery, version: "prepared" | "previous") {
  const directory = (version === "prepared" ? entry.preparedDirectory : entry.previousDirectory) as
    (FileSystemDirectoryHandle & { requestPermission(options: { mode: "read" }): Promise<PermissionState> }) | undefined;
  if (!directory?.requestPermission) throw new Error("此浏览器无法重新授权恢复目录，请重新选择原工作目录。");
  // Request the actual recovery directory during the click, before any IndexedDB await.
  if (await directory.requestPermission({ mode: "read" }) !== "granted") {
    throw new Error("恢复目录未获授权，未下载或更改原文件。");
  }
}
function canChooseWorkDirectory() {
  return typeof window !== "undefined" && window.isSecureContext &&
    typeof (window as Window & { showDirectoryPicker?: unknown }).showDirectoryPicker === "function";
}
export function supportsCreatorLargeFiles() {
  const host = typeof window !== "undefined" ? window as Window & {
    showSaveFilePicker?: unknown; showOpenFilePicker?: unknown;
  } : undefined;
  return canChooseWorkDirectory() && typeof host?.showSaveFilePicker === "function" &&
    typeof host.showOpenFilePicker === "function" && Boolean(globalThis.indexedDB && navigator.locks);
}
function archiveMode(record?: WorkRecord): CreatorArchiveMode {
  const mode = record?.archiveMode ?? "standard";
  if (mode !== "standard" && mode !== "large-file") throw new Error("工程容量设置无效，请重新选择容量模式。");
  return mode;
}
async function requireLargeWorkDirectory(record?: WorkRecord) {
  if (!supportsCreatorLargeFiles()) throw new Error("大工程需要支持原生文件保存和打开的浏览器。");
  if (!record?.handle || !record.folder) throw new Error("请先选择并授权工程工作目录。");
  if (await record.handle.queryPermission({ mode: "readwrite" }) !== "granted") {
    workChanged({ ...workStatus, phase: "permission" });
    throw new Error("请先重新授权工程工作目录。");
  }
}
export async function resolveCreatorProjectBudget(): Promise<ArchiveBudget> {
  if (!globalThis.indexedDB) return creatorArchiveBudget(PROJECT_LIMITS);
  const record = await assetRecord<WorkRecord>("settings", "work");
  if (archiveMode(record) === "standard") return creatorArchiveBudget(PROJECT_LIMITS);
  await requireLargeWorkDirectory(record);
  return creatorArchiveBudget(PROJECT_FILE_BUDGET);
}
export async function setCreatorArchiveMode(mode: CreatorArchiveMode) {
  if (mode !== "standard" && mode !== "large-file") throw new Error("工程容量模式无效。");
  return withAssetLock(async () => {
    const record = await assetRecord<WorkRecord>("settings", "work");
    if (mode === "large-file") await requireLargeWorkDirectory(record);
    if (record) {
      const updated = { ...record, archiveMode: mode };
      await assetRecord("settings", "work", updated);
      currentWorkRecord = updated;
    }
    workChanged({ ...workStatus, archiveMode: mode });
  });
}
export function initializeCreatorWorkDirectory() {
  workInitialization ??= (async () => {
    await cleanupCreatorProjectStages().catch(() => {});
    if (!globalThis.indexedDB) { workChanged({ phase: "unsupported", archiveMode: "standard" }); return; }
    try {
      const saved = currentWorkRecord = await assetRecord<WorkRecord>("settings", "work");
      if (!canChooseWorkDirectory()) {
        workChanged({ phase: "unsupported", archiveMode: archiveMode(saved) });
        return;
      }
      workChanged(saved ? { phase: await saved.handle.queryPermission({ mode: "readwrite" }) === "granted" ? "ready" : "permission",
        directory: `${saved.handle.name} / ${saved.folder}`, archiveMode: archiveMode(saved) } : { phase: "default", archiveMode: "standard" });
    } catch (error) { workChanged({ phase: "error", message: (error as Error).message }); }
  })();
  return workInitialization;
}
export async function chooseCreatorWorkDirectory() {
  if (!canChooseWorkDirectory()) throw new Error("此浏览器不支持选择工程工作目录。");
  let handle: WorkingDirectory;
  try {
    handle = await (window as Window & { showDirectoryPicker?: (options: object) => Promise<WorkingDirectory> })
      .showDirectoryPicker!({ id: "world-gate-work", mode: "readwrite" });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return false;
    throw error;
  }
  await withAssetLock(async () => {
    const previous = await assetRecord<WorkRecord>("settings", "work");
    const record: WorkRecord = previous && await handle.isSameEntry(previous.handle) ? { ...previous, handle }
      : { handle, folder: `WorldGate-work-${crypto.randomUUID()}`, archiveMode: "standard" };
    await assetRecord("settings", "work", record);
    currentWorkRecord = record;
    workChanged({ phase: "ready", directory: `${handle.name} / ${record.folder}`, archiveMode: archiveMode(record) });
  });
  return true;
}
export async function authorizeCreatorWorkDirectory() {
  const record = currentWorkRecord;
  if (!record) throw new Error("尚未选择工程工作目录。");
  if (await record.handle.requestPermission({ mode: "readwrite" }) !== "granted") {
    workChanged({ ...workStatus, phase: "permission" });
    throw new Error("工作目录未获授权；工程文件未更改。");
  }
  workChanged({ phase: "ready", directory: `${record.handle.name} / ${record.folder}`, archiveMode: archiveMode(record) });
}
async function workDirectory(required: number, budget: ArchiveBudget) {
  const record = await assetRecord<WorkRecord>("settings", "work");
  if (record) {
    if (await record.handle.queryPermission({ mode: "readwrite" }) !== "granted") {
      workChanged({ ...workStatus, phase: "permission" });
      throw new Error("请在工程文件夹设置中重新授权工作目录，或重新打开原工程。");
    }
    return record.handle.getDirectoryHandle(record.folder, { create: true });
  }
  if (budget.archive > PROJECT_LIMITS.archive || budget.total > PROJECT_LIMITS.total) {
    throw new Error("大工程需要已授权的外部工作目录，不能使用浏览器默认暂存空间。");
  }
  if (!navigator.storage?.getDirectory) throw new Error("请使用支持工作目录的浏览器保存完整工程。");
  const estimate = await navigator.storage.estimate();
  if (typeof estimate.quota === "number" && typeof estimate.usage === "number" &&
      estimate.quota - estimate.usage < required + 16 * 1024 ** 2) {
    throw new Error("浏览器暂存空间不足，请在工程文件夹设置中选择空间充足的工作目录。");
  }
  return (await navigator.storage.getDirectory()).getDirectoryHandle("world-gate-project-work", { create: true });
}
export type CreatorFileStage = {
  handle: FileSystemFileHandle; file: File; proof: FileProof; budget: ArchiveBudget;
  discard(): Promise<void>;
};
async function stageFile(kind: string, required: number, write: (sink: ArchiveSink) => Promise<unknown>,
  budget: ArchiveBudget = PROJECT_LIMITS): Promise<CreatorFileStage> {
  budget = creatorArchiveBudget(budget);
  if (!Number.isSafeInteger(required) || required < 0 || required > budget.archive) throw new Error("工程暂存预估超过容量预算。");
  const directory = await workDirectory(required, budget), name = `${kind}-${crypto.randomUUID()}.worldproject`;
  const handle = await directory.getFileHandle(name, { create: true });
  const operation: StageRecord = { kind, name, directory, handle, budget, createdAt: new Date().toISOString(), phase: "preparing" };
  let writable: FileSystemWritableFileStream | undefined;
  try {
    await assetRecord("operations", name, operation);
    writable = await handle.createWritable();
    let written = 0;
    await write({ write: async bytes => {
      written += bytes.length;
      if (written > required || written > budget.archive) throw new Error("实际工程超过暂存预估，已停止写入；请重新预检。");
      await writable!.write(bytes as FileSystemWriteChunkType);
    } });
    await writable.close();
    const file = await handle.getFile();
    if (file.size !== written) throw new Error("工程暂存写入长度不一致。");
    const proof = await createFileProof(file, undefined, budget);
    await assetRecord("operations", name, { ...operation, phase: "ready", proof });
    return { handle, file, proof, budget, discard: async () => {
      await withAssetLock(() => cleanupStages(handle));
    } };
  } catch (error) {
    await writable?.abort().catch(() => {});
    await assetRecord("operations", name, { ...operation, phase: "failed" }).catch(() => {});
    throw error;
  }
}
export async function retainCreatorProjectPrevious(file: File, expected: FileProof, budget: ArchiveBudget = PROJECT_LIMITS) {
  const stage = await stageFile("previous", file.size, sink => copyArchiveSource(file, sink, undefined, budget), budget);
  if (!sameFileProof(stage.proof, expected)) {
    await stage.discard();
    throw new Error("上一版本在复制时发生变化，未覆盖。");
  }
  return stage.handle;
}
export async function prepareCreatorRecoveryCopy(file: File, expected: FileProof, budget: ArchiveBudget) {
  // A fresh stage gives this copy its own commit key, leaving the original recovery untouched.
  const stage = await stageFile("prepared", file.size, sink => copyArchiveSource(file, sink, undefined, budget), budget);
  if (!sameFileProof(stage.proof, expected)) {
    await stage.discard();
    throw new Error("恢复材料在复制时发生变化，未写入目标。");
  }
  return stage;
}
export async function assertCreatorRecoveryTarget(target: FileSystemFileHandle) {
  return withAssetLock(async () => {
    for (const entry of await assetEntries<StageRecord | ProjectCommitRecord>("operations")) {
      const handles = isCommit(entry) ? [entry[1].target, entry[1].prepared, entry[1].backup]
        : [(entry[1] as StageRecord).handle];
      for (const handle of handles) {
        if (handle && await target.isSameEntry(handle)) {
          throw new Error("恢复副本必须另存为新文件，不能覆盖原工程或工作目录暂存。");
        }
      }
    }
  });
}
export async function checkpointCreatorProjectCommit(record: ProjectCommitRecord) {
  await withAssetLock(async () => {
    if (record.phase !== "failed") {
      for (const [name, stage] of await assetEntries<StageRecord>("operations")) {
        if (ownsStage(name, stage) && await record.target.isSameEntry(stage.handle)) {
          throw new Error("工作目录暂存文件不能作为正式保存目标，请另选文件。");
        }
      }
    }
    await assetRecord("operations", `commit:${record.prepared.name}`, record);
  });
}
async function fileAssetBytes(asset: FileAsset) {
  if (!/^[a-f0-9]{64}$/.test(asset.id) || !Number.isSafeInteger(asset.offset) ||
      !Number.isSafeInteger(asset.bytes) || asset.offset < 0 || asset.bytes <= 0 || asset.bytes > PROJECT_LIMITS.file) {
    throw new Error("工程素材文件索引损坏，请重新打开原工程。");
  }
  const file = await asset.handle.getFile();
  const bytes = await readArchiveRange(file, asset.offset, asset.bytes);
  if (await projectDigest(bytes) !== asset.id) throw new Error("工程工作目录中的素材已改变，请重新打开原工程。");
  return { bytes, mimeType: asset.mimeType };
}
let runtime: Promise<void> | undefined;
export function ensureProjectAssetRuntime(): Promise<void> {
  runtime ??= (async () => {
    if (!window.isSecureContext || !navigator.serviceWorker || !globalThis.caches) {
      throw new Error("完整工程素材需要 HTTPS 或 localhost，以及支持本地存储的浏览器。");
    }
    await navigator.serviceWorker.register("/worldproject-assets-sw.js", { scope: "/" });
    await Promise.race([
      (async () => {
        await navigator.serviceWorker.ready;
        if (!navigator.serviceWorker.controller) await new Promise<void>(resolve => {
          navigator.serviceWorker.addEventListener("controllerchange", () => resolve(), { once: true });
        });
      })(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("本地素材服务未就绪，请刷新后重试。")), 12000)),
    ]);
  })().catch(error => { runtime = undefined; throw error; });
  return runtime;
}
async function boundedBytes(response: Response, max: number) {
  if (!response.ok) throw new Error(`读取失败（HTTP ${response.status}）`);
  if (Number(response.headers.get("content-length")) > max) throw new Error("素材超过读取大小限制。");
  if (!response.body) throw new Error("素材没有内容。");
  const chunks: Uint8Array[] = [], reader = response.body.getReader();
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > max) throw new Error("素材超过读取大小限制。");
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}
export const readProjectAsset: AssetReader = url => readAsset(url, false);
// Shared exports carry the server's delivery copies (server/deliveryImages.ts:
// JPEG q85, transparent PNG -> WebP with lossless alpha) instead of masters.
// Pixels that other data is checked against stay masters: a map tile whose
// depth stores the source hash (server/mapDepth.ts), the depth map, and masks.
const EXACT_PIXEL_FIELDS = new Set(["maskImageUrl", "maskUrl", "patchSilhouetteUrl"]);
export function exportMasterUrls(scenario: unknown) {
  const keep = new Set<string>();
  for (const { object, key } of projectMediaSlots(scenario)) {
    const record = object as Record<string, any>, url = record[key as string];
    if (typeof url !== "string") continue;
    if (typeof key === "string" && EXACT_PIXEL_FIELDS.has(key)) keep.add(url);
    else if (key === "imageUrl" && record.depth?.sourceImageUrl === url) keep.add(url);
    else if (typeof record.sourceHash === "string" && (key === "imageUrl" || key === "sourceImageUrl")) keep.add(url);
  }
  return keep;
}
export function createDeliveryAssetReader(keepMaster: Set<string>): AssetReader {
  return url => readAsset(url, !keepMaster.has(url));
}
async function readAsset(url: string, delivery: boolean) {
  const id = localId(url);
  let response: Response | undefined;
  if (id) {
    const mounted = await withAssetLock(async () => {
      const asset = await assetRecord<FileAsset>("assets", id);
      return asset ? fileAssetBytes(asset) : undefined;
    });
    if (mounted) return mounted;
    response = await (await caches.open(CACHE)).match(PROJECT_ASSET_PREFIX + id);
    if (!response) throw new Error("包内素材已从本机移除，请重新打开原工程文件。");
  } else {
    const parsed = new URL(url, location.href);
    if (!["https:", "http:", "data:", "blob:"].includes(parsed.protocol) || parsed.username || parsed.password ||
        (parsed.origin === location.origin && parsed.pathname.startsWith("/api/"))) {
      throw new Error("不允许读取这个素材地址。");
    }
    response = await fetch(delivery ? url : masterImageUrl(url), {
      credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(30000),
      // The delivery middleware only converts PNG to WebP when WebP is accepted.
      headers: delivery ? { Accept: "image/webp,image/*;q=0.9,*/*;q=0.8" } : undefined,
    });
  }
  let mimeType = response.headers.get("content-type")?.split(";")[0] || "";
  // Static gzip/JSON files can be served as generic binary data.
  if (["application/octet-stream", "application/x-gzip", ""].includes(mimeType)) {
    if (/\.gz(?:[?#]|$)/.test(url)) mimeType = "application/gzip";
    else if (/\.json(?:[?#]|$)/.test(url)) mimeType = "application/json";
  }
  return { bytes: await boundedBytes(response, PROJECT_LIMITS.file), mimeType };
}
export async function createAnimationBinding(
  portrait: Pick<CharacterAnimationBinding, "characterId" | "portraitKind" | "portraitId" | "source">,
  reportUrl: string,
): Promise<CharacterAnimationBinding> {
  const report = JSON.parse(new TextDecoder().decode((await readProjectAsset(reportUrl)).bytes));
  const names = validateAnimationReport(report);
  const base = new URL(".", new URL(reportUrl, location.href));
  return portableAnimationBinding({
    ...portrait, runtimeVersion: report.version || CHARACTER_RUNTIME, report: reportUrl,
    files: Object.fromEntries(names.map(name => [name, new URL(name, base).href])),
    settings: { ...DEFAULT_ANIMATION_SETTINGS, mouthStrength: 0 },
  });
}

export async function prepareCreatorPortraitAnimation(
  portrait: Pick<CharacterAnimationBinding, "characterId" | "portraitKind" | "portraitId" | "source"> & { label: string },
  settings: GameSettings,
  signal: AbortSignal,
  assertCurrent: () => void,
  onProgress: (stage: string) => void,
): Promise<{ binding?: CharacterAnimationBinding; error?: string }> {
  const check = () => { signal.throwIfAborted(); assertCurrent(); };
  check();
  const { image } = await resolveProjectAssetsForRequest({ image: portrait.source });
  check();
  const request = async (path: string, body?: unknown) => {
    check();
    const response = await fetch(`/api/character-animations/${path}`, {
      method: body === undefined ? "GET" : "POST",
      ...(body === undefined ? {} : {
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
    });
    check();
    const value = await response.json();
    check();
    if (!response.ok || value.error) throw new Error(value.error || "本机人物动画接口暂不可用。");
    return value;
  };
  onProgress("检查已有动画");
  let { job } = await request("lookup", { image });
  if (!job || ["error", "cancelled"].includes(job.status)) {
    const availability = await request("status");
    if (!availability.available) throw new Error(availability.reason || "本机人物动画环境尚未就绪。");
    if (availability.activeJobs >= 4) throw new Error("本机人物动画队列已满，请稍后继续补齐。");
    onProgress("提交本地动画任务");
    ({ job } = await request("jobs", { image, name: portrait.label, settings }));
  }
  while (job && ["queued", "analyzing", "rendering"].includes(job.status)) {
    if (!/^[a-f0-9]{32}$/.test(job.id)) throw new Error("人物动画任务编号无效。");
    onProgress(job.stage || "等待本地动画");
    await new Promise<void>((resolve, reject) => {
      const abort = () => { clearTimeout(timer); reject(signal.reason); };
      const timer = setTimeout(() => { signal.removeEventListener("abort", abort); resolve(); }, 1500);
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort();
    });
    ({ job } = await request(`jobs/${job.id}`));
  }
  check();
  if (job?.status === "error" || job?.status === "cancelled") {
    return { error: job.error || "本张人物动画未完成。" };
  }
  if (job?.status !== "ready" || !job.manifestUrl) throw new Error("人物动画未返回完整资源。");
  const binding = await createAnimationBinding({
    characterId: portrait.characterId, portraitKind: portrait.portraitKind,
    portraitId: portrait.portraitId, source: portrait.source,
  }, job.manifestUrl);
  check();
  return { binding };
}

async function discoverLegacyAnimations(scenario: Scenario, progress: ArchiveProgress) {
  if (scenario.characterAnimationBindingsComplete) return;
  const bindings: CharacterAnimationBinding[] = [...(scenario.characterAnimations || [])];
  const found = new Map<string, string | null>();
  for (const portrait of animationPortraits(scenario)) {
    if (!portrait.source) continue;
    if (bindings.some(b => b.characterId === portrait.characterId && b.portraitId === portrait.portraitId &&
        b.portraitKind === portrait.portraitKind && b.source === portrait.source)) continue;
    // Old experiments were only created from these local input formats.
    if (!/^\/(?:generated-images|src\/assets)\//.test(portrait.source) && !portrait.source.startsWith("data:image/")) continue;
    if (!import.meta.env?.DEV) {
      throw new Error("此旧工程的人物动画尚未登记，请在原创作环境打开动态立绘并转存完整工程后再导入。");
    }
    progress(`正在登记旧人物动画：${portrait.label}`);
    if (!found.has(portrait.source)) {
      const response = await fetch("/api/character-animations/lookup", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: portrait.source }), signal: AbortSignal.timeout(30000),
      });
      const value = await response.json();
      if (!response.ok || value.error) throw new Error(`无法确认「${portrait.label}」的旧动画：${value.error || response.status}`);
      if (value.job?.status === "error") throw new Error(`「${portrait.label}」的旧动画不可用：${value.job.error}`);
      found.set(portrait.source, value.job?.status === "ready" ? value.job.manifestUrl : null);
    }
    const report = found.get(portrait.source);
    if (report) bindings.push(await createAnimationBinding(portrait, report));
  }
  scenario.characterAnimations = bindings;
  scenario.characterAnimationBindingsComplete = true;
}
async function stageCreatorArchive(kind: string, scenario: Scenario, read: AssetReader, progress: ArchiveProgress, budget: ArchiveBudget) {
  progress("正在预检完整工程容量");
  // A count-only pass includes deduplication, animation dependencies, JSON and ZIP overhead.
  const estimate = await writeCreatorArchive(scenario, read, { write: async () => {} }, progress, undefined, budget);
  return stageFile(kind, estimate.byteLength,
    sink => writeCreatorArchive(scenario, read, sink, progress, undefined, budget), budget);
}
// Saving the author's own project keeps masters; `deliveryCopies` is for files handed to others.
export async function packageCreatorProjectFile(scenario: Scenario, progress: ArchiveProgress = () => {},
  budget: ArchiveBudget = PROJECT_LIMITS, options: { deliveryCopies?: boolean } = {}) {
  budget = creatorArchiveBudget(budget);
  await cleanupCreatorProjectStages().catch(() => {});
  const snapshot = structuredClone(scenario);
  await discoverLegacyAnimations(snapshot, progress);
  const read = options.deliveryCopies ? createDeliveryAssetReader(exportMasterUrls(snapshot)) : readProjectAsset;
  const stage = await stageCreatorArchive("prepared", snapshot, read, progress, budget);
  try {
    progress("正在复核完整工程包");
    const opened = await openCreatorArchive(stage.file, progress, undefined, budget);
    return { ...stage, manifest: opened.manifest };
  } catch (error) { await stage.discard().catch(() => {}); throw error; }
}
// Preserve the existing array contract for export and older callers.
export async function packageCreatorProject(scenario: Scenario, progress: ArchiveProgress = () => {}) {
  const snapshot = structuredClone(scenario);
  await discoverLegacyAnimations(snapshot, progress);
  return createCreatorArchive(snapshot, readProjectAsset, progress);
}
export async function mountCreatorArchive(input: ArchiveInput, progress: ArchiveProgress = () => {},
  budget: ArchiveBudget = PROJECT_LIMITS) {
  budget = creatorArchiveBudget(budget, input);
  const entries = await inspectCreatorZip(input, undefined, budget);
  if ([...entries.values()].some(entry => entry.method !== 0) &&
      (archiveSource(input).size > PROJECT_LIMITS.archive ||
       [...entries.values()].reduce((sum, entry) => sum + entry.bytes, 0) > PROJECT_LIMITS.total)) {
    throw new Error("大压缩工程暂不支持转换；请在原环境另存为未压缩的 STORE 工程。");
  }
  await ensureProjectAssetRuntime();
  progress("正在将独立工程快照写入工作目录");
  const originalProof = await createFileProof(input, undefined, budget);
  let stage = await stageFile("opened", originalProof.bytes, sink => copyArchiveSource(input, sink, undefined, budget), budget);
  const stages = [stage];
  let registered = false;
  try {
  if (!sameFileProof(stage.proof, originalProof)) throw new Error("工程在打开期间发生变化，未加载。");
  let opened = await openCreatorArchive(stage.file, progress, undefined, budget);
  if ([...opened.entries.values()].some(entry => entry.method !== 0)) {
    const previous = stage, source = opened;
    const scenario = { ...source.scenario, characterAnimations: source.animationBindings };
    stage = await stageCreatorArchive("converted", scenario,
      ref => source.readAsset(ref.match(ASSET_REF)![1]), progress, budget);
    stages.push(stage);
    opened = await openCreatorArchive(stage.file, progress, undefined, budget);
    await previous.discard();
  }
  await withAssetLock(async () => {
  const operation = await assetRecord<StageRecord>("operations", stage.handle.name);
  if (!operation || !ownsStage(stage.handle.name, operation)) throw new Error("暂存记录已丢失，未加载。");
  const db = await assetDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["assets", "operations"], "readwrite");
      for (const [id, asset] of opened.assets) {
        const entry = opened.entries.get(asset.path)!;
        tx.objectStore("assets").put({ id, handle: stage.handle, offset: entry.dataOffset,
          bytes: asset.bytes, mimeType: asset.mimeType } satisfies FileAsset, id);
      }
      tx.objectStore("operations").put({ ...operation, phase: "mounted", proof: stage.proof }, stage.handle.name);
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error || new Error("无法记住工程素材文件。"));
    });
    registered = true;
  } finally { db.close(); }
  await cleanupStages().catch(() => {});
  });
  const resolve = (ref: string) => PROJECT_ASSET_PREFIX + ref.match(ASSET_REF)![1];
  for (const slot of projectMediaSlots(opened.scenario)) slot.object[slot.key] = resolve(slot.object[slot.key]);
  for (const binding of opened.animationBindings) {
    binding.source = resolve(binding.source); binding.report = resolve(binding.report);
    for (const name of Object.keys(binding.files)) binding.files[name] = resolve(binding.files[name]);
  }
  opened.scenario.characterAnimations = opened.animationBindings;
  opened.scenario.characterAnimationBindingsComplete = true;
  return opened;
  } catch (error) {
    if (!registered) for (const prepared of stages) await prepared.discard().catch(() => {});
    throw error;
  }
}
export async function downloadCreatorProjectFile(stage: CreatorFileStage, name: string) {
  if (stage.file.size > PROJECT_LIMITS.archive || stage.proof.bytes > PROJECT_LIMITS.archive) {
    throw new Error("下载回退最多 512MiB；大工程请使用原生文件保存。");
  }
  try {
    await ensureProjectAssetRuntime();
    // Refuse an old controlling worker instead of accidentally downloading the SPA fallback page.
    await new Promise<void>((resolve, reject) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => {
        channel.port1.close();
        reject(new Error("工程下载服务尚未更新，请刷新后重新导出。"));
      }, 3000);
      channel.port1.onmessage = event => {
        clearTimeout(timer);
        channel.port1.close();
        if (event.data === "worldproject-download-v1") resolve();
        else reject(new Error("工程下载服务版本不匹配，请刷新后重试。"));
      };
      navigator.serviceWorker.controller!.postMessage("worldproject-download-version", [channel.port2]);
    });
    await withAssetLock(async () => {
      const record = await assetRecord<StageRecord>("operations", stage.handle.name);
      if (!record || record.phase !== "ready" || !await stage.handle.isSameEntry(record.handle)) {
        throw new Error("下载暂存尚未就绪。");
      }
      await ownedStageHandle(stage.handle.name, record);
      await assetRecord("operations", stage.handle.name, { ...record, phase: "download-pending", downloadName: name });
    });
    const link = document.createElement("a");
    link.href = `/__worldproject_downloads/${stage.handle.name}`;
    link.download = name;
    link.click();
  } catch (error) {
    await withAssetLock(async () => {
      const record = await assetRecord<StageRecord>("operations", stage.handle.name);
      if (record?.phase === "download-pending") {
        await assetRecord("operations", stage.handle.name, { ...record, phase: "ready" });
      }
      await cleanupStages(stage.handle);
    }).catch(() => {});
    throw error;
  }
}
export function downloadCreatorArchive(bytes: Blob | Uint8Array, name: string) {
  if ((bytes instanceof Blob ? bytes.size : bytes.byteLength) > PROJECT_LIMITS.archive) {
    throw new Error("下载回退最多 512MiB；大工程请使用原生文件保存。");
  }
  const url = URL.createObjectURL(bytes instanceof Blob ? bytes : new Blob([bytes as BlobPart], { type: "application/zip" }));
  const link = document.createElement("a");
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Resolve only actual mounted references in model inputs, not source links or prose.
export async function resolveProjectAssetsForRequest<T>(body: T): Promise<T> {
  const cache = new Map<string, string>();
  const visit = async (value: any): Promise<any> => {
    if (typeof value === "string" && (localId(value))) {
      if (!cache.has(value)) {
        const asset = await readProjectAsset(value);
        if (!asset.mimeType.startsWith("image/")) throw new Error("此接口不接受工程中的非图片素材。");
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(new Blob([asset.bytes as BlobPart], { type: asset.mimeType }));
        });
        cache.set(value, data);
      }
      return cache.get(value);
    }
    if (!value || typeof value !== "object") return value;
    if (Array.isArray(value)) return Promise.all(value.map(visit));
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      // Animation binaries are never model inputs.
      if (key !== "characterAnimations") result[key] = await visit(entry);
    }
    return result;
  };
  return visit(body);
}
