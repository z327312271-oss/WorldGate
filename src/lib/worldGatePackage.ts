import { Zip, ZipDeflate, ZipPassThrough, unzipSync } from "three/addons/libs/fflate.module.js";
import type { IllustratedRegionMapTile, Scenario, WorldSaveData } from "../types/game";
import { persistClientImage } from "./api";
import { ASSET_REF, PROJECT_FORMAT } from "./creatorProjectArchive";
import { cleanProjectData, projectMediaSlots } from "./creatorProjectMedia";
import { createEmptyEventBoard } from "./eventBoard";
import {
  GENERATED_WORLD_FORMAT,
  createInitialWorldSaveFromScenario,
  prepareImportedGeneratedWorld,
  type GeneratedWorldShareMode,
} from "./generatedWorldShare";
import { masterImageUrl } from "./masterImageUrl";
import {
  WORLD_CARD_FORMAT,
  createWorldCardPackage,
  normalizeImportedScenario,
} from "./scenarioShare";
import { sanitizeShareFileName } from "./shareFiles";
import { createInitialStatusValues } from "./statusPanel";
import { normalizeWorldState } from "./worldState";

export const WORLD_GATE_PACKAGE_FORMAT = "world-gate.world-package";
export const WORLD_GATE_PACKAGE_VERSION = 1;
export const WORLD_GATE_FILE_EXTENSION = ".worldgate";

const MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/ogg": "ogg",
};

const EXT_TO_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
};

export type WorldGateAssetEntry = {
  id: string;
  path: string;
  mimeType: string;
  bytes: number;
};

export type WorldGatePackageSummary = {
  sceneCount: number;
  characterCount: number;
  mapTileCount: number;
  hasProgress: boolean;
  storyLogCount: number;
};

export type WorldGatePackageManifest = {
  format: typeof WORLD_GATE_PACKAGE_FORMAT;
  version: typeof WORLD_GATE_PACKAGE_VERSION;
  exportedAt: string;
  shareMode: GeneratedWorldShareMode;
  title: string;
  summary: WorldGatePackageSummary;
  assets: WorldGateAssetEntry[];
};

export type WorldGateExportResult = {
  blob: Blob;
  fileName: string;
  byteLength: number;
  manifest: WorldGatePackageManifest;
  skippedAssets: number;
};

export type WorldGateImportProgress = (message: string) => void;

export type ImportedWorldResult =
  | {
      kind: "world_package";
      scenario: Scenario;
      save: WorldSaveData | null;
      shareMode: GeneratedWorldShareMode;
      summary: WorldGatePackageSummary;
      thumbnailDataUrl?: string;
    }
  | {
      kind: "legacy_creator_project";
      file: File;
    }
  | {
      kind: "legacy_scenario";
      scenario: Scenario;
    };

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
    return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  // Lightweight deterministic fallback for non-secure HTTP contexts
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < bytes.length; i++) {
    const ch = bytes[i];
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex = `${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0).toString(16).padStart(8, "0")}${bytes.length.toString(16).padStart(8, "0")}`;
  return hex.padEnd(64, "0").slice(0, 64);
}

function decodeDataUrl(dataUrl: string): { bytes: Uint8Array; mimeType: string } | null {
  const match = dataUrl.match(/^data:([^;,]+)(?:;charset=[^;,]+)?;base64,(.+)$/i);
  if (!match) return null;
  const mimeType = match[1].trim().toLowerCase();
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { bytes, mimeType };
}

function bytesToDataUrl(bytes: Uint8Array, mimeType: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([bytes as BlobPart], { type: mimeType });
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("读取图片字节失败"));
    reader.readAsDataURL(blob);
  });
}

function collectMasterRequiredUrls(root: { scenario: Scenario; save: WorldSaveData | null }): Set<string> {
  const masters = new Set<string>();
  const scanTiles = (tiles?: IllustratedRegionMapTile[]) => {
    for (const tile of tiles || []) {
      if (tile.depth?.sourceImageUrl && tile.depth.sourceImageUrl === tile.imageUrl) {
        masters.add(tile.imageUrl);
        if (tile.depth.imageUrl) masters.add(tile.depth.imageUrl);
      }
    }
  };
  scanTiles(root.scenario.illustratedRegionMaps);
  for (const opening of root.scenario.openingScenes || []) {
    scanTiles(opening.worldExtensions?.illustratedRegionMaps);
  }
  if (root.save) {
    scanTiles(root.save.session.worldExtensions?.illustratedRegionMaps);
    for (const scene of Object.values(root.save.session.scenesById || {})) {
      for (const hotspot of scene.hotspots || []) {
        if (hotspot.patchSilhouetteUrl) masters.add(hotspot.patchSilhouetteUrl);
      }
    }
  }
  return masters;
}

function relinkDepthSources(tiles?: IllustratedRegionMapTile[]) {
  for (const tile of tiles || []) {
    if (tile.depth?.imageUrl && tile.imageUrl) {
      tile.depth.sourceImageUrl = tile.imageUrl;
    }
  }
}

function resetSaveToCleanWorld(save: WorldSaveData, scenario: Scenario): WorldSaveData {
  const clean = cloneJson(save);
  const firstSceneId =
    (clean.session.sceneOrder || []).find((id) => clean.session.scenesById?.[id]) ||
    Object.keys(clean.session.scenesById || {})[0] ||
    null;
  clean.id = "";
  clean.name = scenario.title;
  clean.scenarioId = scenario.id;
  clean.scenarioTitle = scenario.title;
  clean.session.gameState = "playing";
  clean.session.currentSceneId = firstSceneId;
  clean.session.currentSegmentIndex = 0;
  clean.session.currentPageIndex = 0;
  clean.session.inputValue = "";
  clean.session.storyLog = [];
  clean.session.choiceFeedback = null;
  clean.session.statusValues = createInitialStatusValues(scenario);
  clean.session.statusLog = [];
  clean.session.eventBoard = createEmptyEventBoard();
  clean.session.worldState = normalizeWorldState(scenario.initialWorldState);
  clean.session.activeWorldSaveId = null;
  clean.session.activeWorldSaveName = null;
  clean.session.lastWorldSavedAt = null;
  // Clear per-turn dialogue histories while keeping world scenes & characters intact
  for (const scene of Object.values(clean.session.scenesById || {})) {
    for (const hotspot of scene.hotspots || []) {
      if (Array.isArray(hotspot.dialogueHistory)) {
        hotspot.dialogueHistory = [];
      }
    }
  }
  return clean;
}

export function computeWorldSummary(
  scenario: Scenario,
  save: WorldSaveData | null,
  shareMode: GeneratedWorldShareMode,
): WorldGatePackageSummary {
  const saveScenes = save ? Object.keys(save.session.scenesById || {}).length : 0;
  const openingScenes = (scenario.openingScenes || []).reduce(
    (sum, item) => sum + 1 + (item.scenes?.length || 0),
    0,
  );
  const sceneCount = Math.max(saveScenes, openingScenes, scenario.presetLocations?.length || 0);
  const saveChars = save ? Object.keys(save.session.worldCharacters || {}).length : 0;
  const presetChars = scenario.characterProfiles?.length || 0;
  const characterCount = Math.max(saveChars, presetChars);
  const saveTiles = save?.session.worldExtensions?.illustratedRegionMaps?.length || 0;
  const scenarioTiles = scenario.illustratedRegionMaps?.length || 0;
  const mapTileCount = Math.max(saveTiles, scenarioTiles);
  const storyLogCount = save?.session.storyLog?.length || 0;
  return {
    sceneCount,
    characterCount,
    mapTileCount,
    hasProgress: shareMode === "with_current_state" && Boolean(save),
    storyLogCount,
  };
}

async function fetchMediaBytes(
  url: string,
  preferMaster: boolean,
): Promise<{ bytes: Uint8Array; mimeType: string } | null> {
  if (!url) return null;
  if (url.startsWith("data:")) {
    return decodeDataUrl(url);
  }
  const targetUrl = preferMaster ? masterImageUrl(url) : url;
  try {
    const response = await fetch(
      targetUrl,
      preferMaster
        ? undefined
        : { headers: { Accept: "image/webp,image/*;q=0.9,*/*;q=0.8" } },
    );
    if (!response.ok) return null;
    const blob = await response.blob();
    const mimeType = (blob.type || "").split(";")[0].trim().toLowerCase();
    if (!mimeType || !MIME_TO_EXT[mimeType]) return null;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (!bytes.length) return null;
    return { bytes, mimeType };
  } catch {
    return null;
  }
}

function buildZipBlob(entries: Array<{ name: string; bytes: Uint8Array; compress?: boolean }>): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    const zip = new Zip((err, chunk, final) => {
      if (err) {
        reject(err);
        return;
      }
      if (chunk.length) chunks.push(chunk);
      if (final) {
        resolve(new Blob(chunks as BlobPart[], { type: "application/zip" }));
      }
    });
    try {
      for (const entry of entries) {
        const stream = entry.compress ? new ZipDeflate(entry.name, { level: 6 }) : new ZipPassThrough(entry.name);
        zip.add(stream);
        stream.push(entry.bytes, true);
      }
      zip.end();
    } catch (error) {
      reject(error);
    }
  });
}

export async function createWorldGatePackage(params: {
  scenario: Scenario;
  save?: WorldSaveData | null;
  shareMode: GeneratedWorldShareMode;
  onProgress?: WorldGateImportProgress;
}): Promise<WorldGateExportResult> {
  const { scenario, save = null, shareMode, onProgress = () => {} } = params;
  onProgress("正在整理世界设定与结构…");

  const exportedScenario = cleanProjectData(createWorldCardPackage(scenario).scenario);
  delete exportedScenario.isBuiltin;

  let exportedSave: WorldSaveData | null = null;
  if (shareMode === "with_current_state" && save) {
    exportedSave = cleanProjectData(cloneJson(save));
    exportedSave.id = "";
    exportedSave.scenarioId = exportedScenario.id;
    exportedSave.scenarioTitle = exportedScenario.title;
    exportedSave.session.selectedScenarioId = exportedScenario.id;
    exportedSave.session.activeWorldSaveId = null;
    exportedSave.session.activeWorldSaveName = null;
    exportedSave.session.lastWorldSavedAt = null;
    exportedSave.session.backgroundTasks = [];
  } else {
    try {
      const initialSave = cleanProjectData(createInitialWorldSaveFromScenario(exportedScenario));
      const initialSceneCount = Object.keys(initialSave.session.scenesById || {}).length;
      const currentSceneCount = save ? Object.keys(save.session.scenesById || {}).length : 0;
      const initialTileCount = initialSave.session.worldExtensions?.illustratedRegionMaps?.length || 0;
      const currentTileCount = save?.session.worldExtensions?.illustratedRegionMaps?.length || 0;
      exportedSave =
        save && (currentSceneCount > initialSceneCount || currentTileCount > initialTileCount)
          ? cleanProjectData(resetSaveToCleanWorld(save, exportedScenario))
          : initialSave;
    } catch {
      exportedSave = save ? cleanProjectData(resetSaveToCleanWorld(save, exportedScenario)) : null;
    }
  }

  const payload = { scenario: exportedScenario, save: exportedSave };
  const masterUrls = collectMasterRequiredUrls(payload);
  const slots = projectMediaSlots(payload);

  const uniqueUrls = new Map<string, boolean>();
  for (const slot of slots) {
    const raw = String(slot.object[slot.key] || "").trim();
    if (!raw || raw.startsWith("asset://")) continue;
    if (!uniqueUrls.has(raw)) {
      uniqueUrls.set(raw, masterUrls.has(raw));
    } else if (masterUrls.has(raw)) {
      uniqueUrls.set(raw, true);
    }
  }

  const urlToAssetRef = new Map<string, string>();
  const assetsById = new Map<string, { meta: WorldGateAssetEntry; bytes: Uint8Array }>();
  let skippedAssets = 0;
  let processed = 0;
  const totalUrls = uniqueUrls.size;

  const entriesToFetch = [...uniqueUrls.entries()];
  const concurrency = 4;
  for (let i = 0; i < entriesToFetch.length; i += concurrency) {
    const batch = entriesToFetch.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async ([url, preferMaster]) => {
        const fetched = await fetchMediaBytes(url, preferMaster);
        processed += 1;
        onProgress(`正在收集图片与素材 (${processed}/${totalUrls})…`);
        if (!fetched) {
          skippedAssets += 1;
          return;
        }
        const id = await sha256Hex(fetched.bytes);
        if (!assetsById.has(id)) {
          const ext = MIME_TO_EXT[fetched.mimeType] || "bin";
          assetsById.set(id, {
            meta: {
              id,
              path: `assets/${id}.${ext}`,
              mimeType: fetched.mimeType,
              bytes: fetched.bytes.byteLength,
            },
            bytes: fetched.bytes,
          });
        }
        urlToAssetRef.set(url, `asset://sha256/${id}`);
      }),
    );
  }

  // Rewrite all collected URLs to deduplicated asset://sha256/<hash> references
  for (const slot of slots) {
    const raw = String(slot.object[slot.key] || "").trim();
    const ref = urlToAssetRef.get(raw);
    if (ref) {
      slot.object[slot.key] = ref;
    }
  }
  relinkDepthSources(exportedScenario.illustratedRegionMaps);
  for (const opening of exportedScenario.openingScenes || []) {
    relinkDepthSources(opening.worldExtensions?.illustratedRegionMaps);
  }
  if (exportedSave) {
    relinkDepthSources(exportedSave.session.worldExtensions?.illustratedRegionMaps);
  }

  const summary = computeWorldSummary(exportedScenario, exportedSave, shareMode);
  const manifest: WorldGatePackageManifest = {
    format: WORLD_GATE_PACKAGE_FORMAT,
    version: WORLD_GATE_PACKAGE_VERSION,
    exportedAt: new Date().toISOString(),
    shareMode,
    title: exportedScenario.title || "未命名世界",
    summary,
    assets: [...assetsById.values()].map((item) => item.meta),
  };

  onProgress(`正在压缩打包（${manifest.assets.length} 份素材）…`);
  const encoder = new TextEncoder();
  const zipEntries: Array<{ name: string; bytes: Uint8Array; compress?: boolean }> = [
    { name: "manifest.json", bytes: encoder.encode(JSON.stringify(manifest, null, 2)), compress: true },
    { name: "world.json", bytes: encoder.encode(JSON.stringify(payload)), compress: true },
    ...[...assetsById.values()].map((item) => ({
      name: item.meta.path,
      bytes: item.bytes,
      compress: false,
    })),
  ];

  const blob = await buildZipBlob(zipEntries);
  const baseName = sanitizeShareFileName(
    shareMode === "with_current_state" && save?.name ? save.name : exportedScenario.title,
    "world-gate",
  );
  const suffix = shareMode === "with_current_state" ? "-含进度" : "";
  const fileName = `${baseName}${suffix}${WORLD_GATE_FILE_EXTENSION}`;

  return {
    blob,
    fileName,
    byteLength: blob.size,
    manifest,
    skippedAssets,
  };
}

export function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function formatPackageBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function isZipFile(file: File): Promise<boolean> {
  if (file.size < 4) return false;
  const header = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  return header[0] === 0x50 && header[1] === 0x4b && (header[2] === 0x03 || header[2] === 0x05);
}

export async function unpackWorldGateZip(
  file: File,
  onProgress: WorldGateImportProgress = () => {},
): Promise<ImportedWorldResult> {
  onProgress("正在读取世界包…");
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const files = unzipSync(rawBytes);
  const decoder = new TextDecoder("utf-8", { fatal: true });

  const manifestBytes = files["manifest.json"];
  if (!manifestBytes) {
    throw new Error("这个压缩包缺少 manifest.json，不是有效的世界包。");
  }
  const manifest = cleanProjectData(JSON.parse(decoder.decode(manifestBytes))) as Record<string, unknown>;

  if (manifest.format === PROJECT_FORMAT) {
    return { kind: "legacy_creator_project", file };
  }
  if (manifest.format !== WORLD_GATE_PACKAGE_FORMAT) {
    throw new Error("无法识别这个压缩包的世界格式。");
  }

  const worldBytes = files["world.json"];
  if (!worldBytes) {
    throw new Error("世界包缺少核心 world.json 数据。");
  }
  const payload = cleanProjectData(JSON.parse(decoder.decode(worldBytes))) as {
    scenario: Scenario;
    save?: WorldSaveData | null;
  };

  const assetMetaById = new Map<string, WorldGateAssetEntry>();
  const manifestAssets = Array.isArray(manifest.assets) ? (manifest.assets as WorldGateAssetEntry[]) : [];
  for (const item of manifestAssets) {
    if (item?.id && item?.path) assetMetaById.set(item.id, item);
  }

  // Persist every referenced asset://sha256/<id> to local server storage
  const slots = projectMediaSlots(payload);
  const neededIds = new Set<string>();
  for (const slot of slots) {
    const val = String(slot.object[slot.key] || "");
    const match = val.match(ASSET_REF);
    if (match?.[1]) neededIds.add(match[1]);
  }

  const resolvedUrls = new Map<string, string>();
  const idList = [...neededIds];
  let restored = 0;
  const concurrency = 4;

  for (let i = 0; i < idList.length; i += concurrency) {
    const batch = idList.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async (id) => {
        const meta = assetMetaById.get(id);
        let entryPath = meta?.path;
        let mimeType = meta?.mimeType;
        if (!entryPath) {
          const foundKey = Object.keys(files).find((k) => k.startsWith(`assets/${id}.`));
          if (foundKey) {
            entryPath = foundKey;
            const ext = foundKey.split(".").pop()?.toLowerCase() || "";
            mimeType = EXT_TO_MIME[ext] || "image/png";
          }
        }
        const assetBytes = entryPath ? files[entryPath] : undefined;
        restored += 1;
        onProgress(`正在恢复世界素材 (${restored}/${idList.length})…`);
        if (!assetBytes || !mimeType) return;
        const dataUrl = await bytesToDataUrl(assetBytes, mimeType);
        if (mimeType.startsWith("image/")) {
          try {
            const persistedUrl = await persistClientImage(dataUrl, "imported_world_asset");
            resolvedUrls.set(id, persistedUrl);
          } catch {
            resolvedUrls.set(id, dataUrl);
          }
        } else {
          resolvedUrls.set(id, dataUrl);
        }
      }),
    );
  }

  for (const slot of slots) {
    const val = String(slot.object[slot.key] || "");
    const match = val.match(ASSET_REF);
    if (match?.[1] && resolvedUrls.has(match[1])) {
      slot.object[slot.key] = resolvedUrls.get(match[1])!;
    }
  }

  relinkDepthSources(payload.scenario.illustratedRegionMaps);
  for (const opening of payload.scenario.openingScenes || []) {
    relinkDepthSources(opening.worldExtensions?.illustratedRegionMaps);
  }

  const normalizedScenario = normalizeImportedScenario({
    format: WORLD_CARD_FORMAT,
    scenario: payload.scenario,
  });

  const shareMode: GeneratedWorldShareMode =
    manifest.shareMode === "with_current_state" ? "with_current_state" : "world_only";

  let normalizedSave: WorldSaveData | null = null;
  if (payload.save && payload.save.session) {
    normalizedSave = cloneJson(payload.save);
    relinkDepthSources(normalizedSave.session.worldExtensions?.illustratedRegionMaps);
    const now = new Date().toISOString();
    const rawName = String(normalizedSave.name || normalizedScenario.title || "导入的世界").trim();
    normalizedSave.id = "";
    normalizedSave.name = rawName.endsWith("（导入）") ? rawName : `${rawName}（导入）`;
    normalizedSave.scenarioId = normalizedScenario.id;
    normalizedSave.scenarioTitle = normalizedScenario.title;
    normalizedSave.createdAt = now;
    normalizedSave.updatedAt = now;
    normalizedSave.session.selectedScenarioId = normalizedScenario.id;
    normalizedSave.session.activeWorldSaveId = null;
    normalizedSave.session.activeWorldSaveName = null;
    normalizedSave.session.lastWorldSavedAt = null;
    normalizedSave.session.backgroundTasks = [];
  }

  const summary = computeWorldSummary(normalizedScenario, normalizedSave, shareMode);
  const thumbnailDataUrl = normalizedSave?.thumbnailUrl?.startsWith("data:image/")
    ? normalizedSave.thumbnailUrl
    : undefined;
  if (thumbnailDataUrl && normalizedSave) {
    normalizedSave.thumbnailUrl = undefined;
  }

  return {
    kind: "world_package",
    scenario: normalizedScenario,
    save: normalizedSave,
    shareMode,
    summary,
    thumbnailDataUrl,
  };
}

export async function importAnyWorldFile(
  file: File,
  onProgress: WorldGateImportProgress = () => {},
): Promise<ImportedWorldResult> {
  if (await isZipFile(file)) {
    return unpackWorldGateZip(file, onProgress);
  }

  onProgress("正在解析 JSON 世界文件…");
  const text = await file.text();
  const parsed = JSON.parse(text);
  const isGeneratedWorld =
    parsed?.format === GENERATED_WORLD_FORMAT ||
    Boolean(parsed?.save?.session) ||
    Boolean(parsed?.session?.scenesById);

  if (isGeneratedWorld) {
    onProgress("正在恢复旧版世界包素材…");
    const imported = await prepareImportedGeneratedWorld(parsed);
    const shareMode: GeneratedWorldShareMode =
      parsed?.shareMode === "with_current_state" ? "with_current_state" : "world_only";
    return {
      kind: "world_package",
      scenario: imported.scenario,
      save: imported.save,
      shareMode,
      summary: computeWorldSummary(imported.scenario, imported.save, shareMode),
      thumbnailDataUrl: imported.thumbnailDataUrl,
    };
  }

  const scenario = normalizeImportedScenario(parsed);
  return {
    kind: "legacy_scenario",
    scenario,
  };
}
