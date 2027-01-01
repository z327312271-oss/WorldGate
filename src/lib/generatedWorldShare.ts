import { masterImageUrl } from "./masterImageUrl";
import type { IllustratedRegionMapTile, Scenario, SceneHotspot, SceneImageVariant, SceneSnapshot, WorldSaveData } from "../types/game";
import { persistClientImage } from "./api";
import { createEmptyEventBoard } from "./eventBoard";
import { createInitialStatusValues } from "./statusPanel";
import { downloadJsonFile, sanitizeShareFileName } from "./shareFiles";
import { isAutoOpeningScene } from "./scenarioDefaults";
import { normalizeWorldState } from "./worldState";
import {
  WORLD_CARD_FORMAT,
  createWorldCardPackage,
  normalizeImportedScenario,
} from "./scenarioShare";

export const GENERATED_WORLD_FORMAT = "world-gate.generated-world";
export const GENERATED_WORLD_VERSION = 1;

export type GeneratedWorldShareMode = "world_only" | "with_current_state";

export type GeneratedWorldPackage = {
  format: typeof GENERATED_WORLD_FORMAT;
  version: typeof GENERATED_WORLD_VERSION;
  exportedAt: string;
  shareMode: GeneratedWorldShareMode;
  scenario: Scenario;
  save: WorldSaveData;
};

type ImportedGeneratedWorld = {
  scenario: Scenario;
  save: WorldSaveData;
  thumbnailDataUrl?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function createImportedSaveName(value: unknown) {
  const text = String(value || "").trim().replace(/\s+/g, " ").slice(0, 60);
  return text ? `${text}（导入）` : "导入的生成世界";
}

function getFirstSceneId(save: WorldSaveData) {
  const ordered = (save.session.sceneOrder || []).find(
    (sceneId) => save.session.scenesById?.[sceneId],
  );
  return ordered || Object.keys(save.session.scenesById || {})[0] || null;
}

export function createInitialWorldSaveFromScenario(scenario: Scenario): WorldSaveData {
  const opening = (scenario.openingScenes || []).find(
    (candidate) => !isAutoOpeningScene(candidate),
  );
  if (!opening?.scene?.id) {
    throw new Error("这张世界卡还没有可导出的初始世界。");
  }

  const now = new Date().toISOString();
  const scenes = [opening.scene, ...(opening.scenes || [])];
  return {
    version: 1,
    id: "",
    name: scenario.title,
    scenarioId: scenario.id,
    scenarioTitle: scenario.title,
    createdAt: now,
    updatedAt: now,
    thumbnailUrl: scenario.coverImage,
    session: {
      version: 1,
      selectedScenarioId: scenario.id,
      gameState: "playing",
      scenesById: Object.fromEntries(scenes.map((scene) => [scene.id, scene])),
      sceneOrder: scenes.map((scene) => scene.id),
      sceneMapNodes: opening.mapNodes || [],
      sceneMapEdges: opening.mapEdges || [],
      currentSceneId: opening.scene.id,
      currentSegmentIndex: 0,
      currentPageIndex: 0,
      inputValue: "",
      currentGameSeed: 0,
      storyLog: [],
      choiceFeedback: null,
      statusValues: opening.statusValues || createInitialStatusValues(scenario),
      statusLog: [],
      worldCharacters: opening.worldCharacters || {},
      worldState: normalizeWorldState(opening.worldState || scenario.initialWorldState),
      eventBoard: createEmptyEventBoard(),
      worldExtensions: opening.worldExtensions,
      backgroundTasks: [],
      activeWorldSaveId: null,
      activeWorldSaveName: null,
      activeWorldSaveStorage: "local",
      lastWorldSavedAt: null,
    },
  };
}

function resetSessionProgress(save: WorldSaveData, scenario: Scenario) {
  const firstSceneId = getFirstSceneId(save);
  save.session.gameState = "playing";
  save.session.currentSceneId = firstSceneId;
  save.session.currentSegmentIndex = 0;
  save.session.currentPageIndex = 0;
  save.session.inputValue = "";
  save.session.storyLog = [];
  save.session.choiceFeedback = null;
  save.session.statusValues = createInitialStatusValues(scenario);
  save.session.statusLog = [];
  save.session.eventBoard = createEmptyEventBoard();
}

function detachLocalSaveIdentity(save: WorldSaveData, scenario: Scenario) {
  const now = new Date().toISOString();
  save.id = "";
  save.name = createImportedSaveName(save.name);
  save.scenarioId = scenario.id;
  save.scenarioTitle = scenario.title;
  save.createdAt = now;
  save.updatedAt = now;
  save.session.selectedScenarioId = scenario.id;
  save.session.activeWorldSaveId = null;
  save.session.activeWorldSaveName = null;
  save.session.lastWorldSavedAt = null;
}

// Shared packages embed the smaller delivery copy (server/deliveryImages.ts).
// Map tiles with depth keep masters: the depth stores the source image hash.
async function imageUrlToDataUrl(url: string, cache: Map<string, string>, master = false) {
  if (!url || url.startsWith("data:image/")) return url;
  const key = master ? `master:${url}` : url;
  if (cache.has(key)) return cache.get(key) || url;
  try {
    const response = await fetch(master ? masterImageUrl(url) : url, master ? undefined : {
      headers: { Accept: "image/webp,image/*;q=0.9,*/*;q=0.8" },
    });
    if (!response.ok) return url;
    const blob = await response.blob();
    if (!blob.type.startsWith("image/")) return url;
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error || new Error("读取图片失败"));
      reader.readAsDataURL(blob);
    });
    cache.set(key, dataUrl);
    return dataUrl;
  } catch {
    return url;
  }
}

async function inlineImageVariantImages(image: SceneImageVariant, cache: Map<string, string>) {
  if (image.url) image.url = await imageUrlToDataUrl(image.url, cache);
  if (image.placementGuideImageUrl) {
    image.placementGuideImageUrl = await imageUrlToDataUrl(image.placementGuideImageUrl, cache);
  }
}

async function inlineHotspotImages(hotspot: SceneHotspot, cache: Map<string, string>) {
  await transformInteractionImages(hotspot, async (url) => {
    const embedded = await imageUrlToDataUrl(url, cache);
    if (!embedded.startsWith("data:image/")) throw new Error("互动插图素材无法读取，请重试导出。");
    return embedded;
  });
  if (hotspot.patchImageUrl) {
    hotspot.patchImageUrl = await imageUrlToDataUrl(hotspot.patchImageUrl, cache);
  }
  if (hotspot.compositeImageUrl) {
    hotspot.compositeImageUrl = await imageUrlToDataUrl(hotspot.compositeImageUrl, cache);
  }
  if (hotspot.patchSilhouetteUrl) {
    hotspot.patchSilhouetteUrl = await imageUrlToDataUrl(hotspot.patchSilhouetteUrl, cache, true);
  }
}

async function transformInteractionImages(hotspot: SceneHotspot, transform: (url: string) => Promise<string>) {
  if (!(hotspot.dialogueHistory || []).some(turn => turn.interactionCg)) return;
  if (hotspot.focusReferenceImageUrl) hotspot.focusReferenceImageUrl = await transform(hotspot.focusReferenceImageUrl);
  for (const turn of hotspot.dialogueHistory || []) {
    const cg = turn.interactionCg;
    if (!cg) continue;
    for (const field of ["imageUrl", "characterReferenceImage", "objectReferenceImage"] as const) {
      if (cg[field]) cg[field] = await transform(cg[field]);
    }
  }
}

async function inlineSceneImages(scene: SceneSnapshot, cache: Map<string, string>) {
  for (const image of scene.imageVariants || []) {
    await inlineImageVariantImages(image, cache);
  }
  for (const hotspot of scene.hotspots || []) {
    await inlineHotspotImages(hotspot, cache);
  }
  if (scene.pendingTransitionReferenceImage?.url) {
    scene.pendingTransitionReferenceImage.url = await imageUrlToDataUrl(
      scene.pendingTransitionReferenceImage.url,
      cache,
    );
  }
}

async function inlineWorldImages(save: WorldSaveData) {
  const cache = new Map<string, string>();
  if (save.thumbnailUrl) {
    save.thumbnailUrl = await imageUrlToDataUrl(save.thumbnailUrl, cache);
  }
  for (const scene of Object.values(save.session.scenesById || {})) {
    await inlineSceneImages(scene, cache);
  }
  for (const override of save.session.worldExtensions?.portraitOverrides || []) {
    override.image = await imageUrlToDataUrl(override.image, cache);
    if (override.cutoutImage) {
      override.cutoutImage = await imageUrlToDataUrl(override.cutoutImage, cache);
    }
  }
  for (const override of save.session.worldExtensions?.objectVisualOverrides || []) {
    override.image = await imageUrlToDataUrl(override.image, cache);
    if (override.cutoutImage) {
      override.cutoutImage = await imageUrlToDataUrl(override.cutoutImage, cache);
    }
  }
  await transformMapImages(save.session.worldExtensions?.illustratedRegionMaps, (url, master) => imageUrlToDataUrl(url, cache, master));
}

async function transformMapImages(
  tiles: IllustratedRegionMapTile[] | undefined,
  transform: (url: string, master?: boolean) => Promise<string>,
) {
  for (const tile of tiles || []) {
    const source = tile.imageUrl;
    const linkedDepth = tile.depth?.sourceImageUrl === source;
    tile.imageUrl = await transform(source, linkedDepth);
    if (tile.displayImageUrl) tile.displayImageUrl = await transform(tile.displayImageUrl);
    if (linkedDepth && tile.depth) {
      tile.depth.imageUrl = await transform(tile.depth.imageUrl, true);
      tile.depth.sourceImageUrl = tile.imageUrl;
    } else tile.depth = undefined;
  }
}

async function transformScenarioMapImages(scenario: Scenario, transform: (url: string, master?: boolean) => Promise<string>) {
  await transformMapImages(scenario.illustratedRegionMaps, transform);
  for (const opening of scenario.openingScenes || []) {
    await transformMapImages(opening.worldExtensions?.illustratedRegionMaps, transform);
  }
}

export async function createGeneratedWorldPackage(
  save: WorldSaveData,
  scenario: Scenario,
  shareMode: GeneratedWorldShareMode,
): Promise<GeneratedWorldPackage> {
  const exportedScenario = createWorldCardPackage(scenario).scenario;
  const exportedSave = shareMode === "world_only"
    ? createInitialWorldSaveFromScenario(exportedScenario)
    : cloneJson(save);
  await inlineWorldImages(exportedSave);
  const mapCache = new Map<string, string>();
  await transformScenarioMapImages(exportedScenario, (url, master) => imageUrlToDataUrl(url, mapCache, master));
  return {
    format: GENERATED_WORLD_FORMAT,
    version: GENERATED_WORLD_VERSION,
    exportedAt: new Date().toISOString(),
    shareMode,
    scenario: exportedScenario,
    save: exportedSave,
  };
}

export function downloadGeneratedWorldPackage(pkg: GeneratedWorldPackage) {
  const title = sanitizeShareFileName(pkg.save.name || pkg.scenario.title, "generated-world");
  downloadJsonFile(pkg, `${title}.generated-world.json`);
}

export async function downloadInitialWorldPackage(scenario: Scenario) {
  const initialSave = createInitialWorldSaveFromScenario(scenario);
  const pkg = await createGeneratedWorldPackage(initialSave, scenario, "world_only");
  downloadGeneratedWorldPackage(pkg);
}

async function persistDataUrl(value: string | undefined, prefix: string) {
  if (!value?.startsWith("data:image/")) return value;
  return persistClientImage(value, prefix);
}

async function persistImportedSceneImages(scene: SceneSnapshot) {
  for (const image of scene.imageVariants || []) {
    image.url = (await persistDataUrl(image.url, "shared_world_image")) || image.url;
    image.placementGuideImageUrl =
      (await persistDataUrl(image.placementGuideImageUrl, "shared_world_guide")) ||
      image.placementGuideImageUrl;
  }
  for (const hotspot of scene.hotspots || []) {
    await transformInteractionImages(hotspot, async url => (await persistDataUrl(url, "shared_world_interaction")) || url);
    hotspot.patchImageUrl =
      (await persistDataUrl(hotspot.patchImageUrl, "shared_world_patch")) ||
      hotspot.patchImageUrl;
    hotspot.compositeImageUrl =
      (await persistDataUrl(hotspot.compositeImageUrl, "shared_world_composite")) ||
      hotspot.compositeImageUrl;
    if (hotspot.patchSilhouetteUrl) {
      hotspot.patchSilhouetteUrl =
        (await persistDataUrl(hotspot.patchSilhouetteUrl, "shared_world_silhouette")) ||
        hotspot.patchSilhouetteUrl;
    }
  }
  if (scene.pendingTransitionReferenceImage?.url) {
    scene.pendingTransitionReferenceImage.url =
      (await persistDataUrl(
        scene.pendingTransitionReferenceImage.url,
        "shared_world_transition",
      )) || scene.pendingTransitionReferenceImage.url;
  }
}

async function persistImportedWorldExtensionImages(save: WorldSaveData) {
  for (const override of save.session.worldExtensions?.portraitOverrides || []) {
    override.image = (await persistDataUrl(override.image, "shared_world_portrait")) || override.image;
    override.cutoutImage =
      (await persistDataUrl(override.cutoutImage, "shared_world_portrait_cutout")) ||
      override.cutoutImage;
  }
  for (const override of save.session.worldExtensions?.objectVisualOverrides || []) {
    override.image = (await persistDataUrl(override.image, "shared_world_object")) || override.image;
    override.cutoutImage =
      (await persistDataUrl(override.cutoutImage, "shared_world_object_cutout")) ||
      override.cutoutImage;
  }
}

export async function prepareImportedGeneratedWorld(input: unknown): Promise<ImportedGeneratedWorld> {
  const record = isRecord(input) ? input : null;
  const rawSave =
    record?.format === GENERATED_WORLD_FORMAT && isRecord(record.save)
      ? record.save
      : record;

  if (!isRecord(rawSave) || !isRecord(rawSave.session)) {
    throw new Error("这个文件不是可导入的生成世界。");
  }
  if (!rawSave.session.currentSceneId && !Array.isArray(rawSave.session.sceneOrder)) {
    throw new Error("这个生成世界缺少场景数据。");
  }

  const rawScenario = record?.format === GENERATED_WORLD_FORMAT && isRecord(record.scenario)
    ? cloneJson(record.scenario)
    : {
        title: rawSave.scenarioTitle || "导入的世界卡",
        description: "从生成世界文件导入。",
        systemPrompt: "这是从生成世界文件导入的世界设定，请根据已有场景继续推进。",
      };
  const importedMaps = new Map<string, Promise<string>>();
  const persistMap = (url: string) => {
    if (!url?.startsWith("data:image/")) return Promise.resolve(url);
    let pending = importedMaps.get(url);
    if (!pending) {
      pending = persistClientImage(url, "shared_world_map");
      importedMaps.set(url, pending);
    }
    return pending;
  };
  await transformScenarioMapImages(rawScenario as unknown as Scenario, persistMap);
  const scenario = normalizeImportedScenario({
    format: WORLD_CARD_FORMAT,
    scenario: rawScenario,
  });

  let save = cloneJson(rawSave) as unknown as WorldSaveData;
  await transformMapImages(save.session.worldExtensions?.illustratedRegionMaps, persistMap);
  save.version = Number(save.version || 1);
  save.session.version = Number(save.session.version || 1);
  if (record?.format === GENERATED_WORLD_FORMAT && record.shareMode !== "with_current_state") {
    try {
      const initialSave = createInitialWorldSaveFromScenario(scenario);
      initialSave.name = save.name;
      save = initialSave;
    } catch {
      resetSessionProgress(save, scenario);
    }
  }
  detachLocalSaveIdentity(save, scenario);
  if (record?.format !== GENERATED_WORLD_FORMAT) {
    resetSessionProgress(save, scenario);
  }

  const thumbnailDataUrl = save.thumbnailUrl?.startsWith("data:image/")
    ? save.thumbnailUrl
    : undefined;
  if (thumbnailDataUrl) {
    save.thumbnailUrl = undefined;
  }

  for (const scene of Object.values(save.session.scenesById || {})) {
    await persistImportedSceneImages(scene);
  }
  await persistImportedWorldExtensionImages(save);

  return { scenario, save, thumbnailDataUrl };
}
