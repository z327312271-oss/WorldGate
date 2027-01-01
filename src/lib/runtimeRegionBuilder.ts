import { layerNumber } from "../../shared/worldLayers";
import type { GameSettings } from "../config/defaultSettings";
import type {
  CharacterStateCandidatePlan,
  IllustratedRegionMapTile,
  LightSceneBlueprint,
  LightSceneHotspotPlacement,
  LightSceneRegistryPickupItem,
  Scenario,
  ScenarioCharacterProfile,
  ScenarioMapRegion,
  ScenarioOpeningScene,
  ScenarioPresetLocation,
  SceneHotspot,
  SceneMapEdge,
  SceneMapNode,
  SceneObject,
  SceneSnapshot,
  StatusPanelValues,
  ProviderRequestTrace,
  RuntimeRegionGenerationTiming,
  WorldCharacterState,
  WorldState,
} from "../types/game";
import { creationDraft } from "./creationDraftStorage";
import {
  applyCharacterPackageToOpeningScene,
  generateOpeningWorldPackage,
} from "./openingWorldBuilder";
import { materializeRuntimeRegionCharacterSchedules } from "./characterSchedules";
import { normalizeWorldRuntime } from "./worldRuntime";
import { registerScenarioCharacterProfiles } from "./worldCharacters";
import {
  attachProviderRequestTrace,
  compositeRuntimeRegionFixedObjects,
  generateBreachVisualOverride,
  generateCharacterDesignImage,
  generateCharacterStatePackage,
  generateRuntimeRegionMapImage,
  generateLocationVisualBriefs,
  generateSceneImage,
  getProviderRequestTrace,
  placeOpeningHotspots,
  placeReturnHotspot,
  placeLightSceneHotspots,
  type BreachVisualOverrideResult,
  type OpeningHotspotPlacement,
  type SceneTransitionReferenceImage,
} from "./api";
import {
  bindSceneResourceEcology,
  createSceneResourceEcology,
} from "./resourceEcology";
import { applyMechanicalScenePresence } from "./scenePresence";
import type {
  RuntimeRegionFunctionSkin,
  RuntimeRegionMapContext,
  RuntimeRegionPlan,
  RuntimeRegionPlanV6,
  RuntimeRegionSceneSlot,
} from "./runtimeRegionPlan";
import {
  buildRuntimeRegionSceneImagePrompt,
  getRuntimeRegionFallbackWorldPosition,
  RUNTIME_REGION_CONNECTION_SLOTS,
  RUNTIME_REGION_SOURCE,
} from "./runtimeRegionPlan";
import {
  CROPPED_ILLUSTRATED_MAP_STITCH_VERSION,
  getAvailableAdjacentMapTargets,
  getMapGridNeighbors,
  ILLUSTRATED_MAP_OVERLAP_RATIO,
  ILLUSTRATED_MAP_OVERLAP_SIZE,
  ILLUSTRATED_MAP_SEAM_CORRECTION_VERSION,
  MAP_GRID_DIRECTIONS,
  ROOT_MAP_SPACE_ID,
} from "./worldExtensions";

export type RuntimeRegionPackage = {
  region: ScenarioMapRegion;
  scenario: Scenario;
  scenesById: Record<string, SceneSnapshot>;
  sceneOrder: string[];
  mapNodes: SceneMapNode[];
  mapEdges: SceneMapEdge[];
  rootSceneId: string;
  sourceReturnHotspotId: string;
  worldCharacters: Record<string, WorldCharacterState>;
  illustratedMapTile?: IllustratedRegionMapTile;
  generationTimings?: RuntimeRegionGenerationTiming[];
  providerTrace?: ProviderRequestTrace[];
};

export type RuntimeRegionRootReadyPayload = {
  region: ScenarioMapRegion;
  rootScene: SceneSnapshot;
  rootMapNode: SceneMapNode;
  sourceReturnHotspotId: string;
  worldCharacters: Record<string, WorldCharacterState>;
};

type GenerateRuntimeRegionPackageParams = {
  plan: RuntimeRegionPlan;
  scenario: Scenario;
  settings: GameSettings;
  sourceScene: SceneSnapshot;
  sourceHotspotId: string;
  transitionReferenceImage: SceneTransitionReferenceImage;
  statusValues: StatusPanelValues;
  worldState: WorldState;
  worldCharacters: Record<string, WorldCharacterState>;
  existingScenes: Record<string, SceneSnapshot>;
  mapContext?: RuntimeRegionMapContext;
  creatorImageMode?: "panorama";
  checkpointKey?: string;
  onProgress?: (message: string) => void;
  onProviderTrace?: (traces: ProviderRequestTrace[]) => void;
  onPanoramaReady?: (index: number, scene: SceneSnapshot) => void;
  onRootSceneReady?: (payload: RuntimeRegionRootReadyPayload) => void | Promise<void>;
};

export function selectRuntimeRegionOpening(
  opening: ScenarioOpeningScene,
  plan: Pick<RuntimeRegionPlan, "id" | "scenes">,
) {
  const plannedIds = new Set(plan.scenes.map((scene) => scene.id));
  const scenesByLocation = new Map<string, SceneSnapshot>();
  // The shared opening builder also returns preserved scenes from other regions.
  for (const scene of [opening.scene, ...(opening.scenes || [])]) {
    const flags = scene.state?.flags;
    const locationId = String(flags?.presetLocationId || "");
    if (!plannedIds.has(locationId) && flags?.presetRegionId !== plan.id) continue;
    if (!plannedIds.has(locationId) || scenesByLocation.has(locationId)) {
      throw new Error(`新区场景不在规划中或重复：${scene.title}。`);
    }
    scenesByLocation.set(locationId, scene);
  }
  const scenes = plan.scenes.map((planned) => {
    const scene = scenesByLocation.get(planned.id);
    if (!scene) throw new Error(`新区缺少真实场景：${planned.name}`);
    return scene;
  });
  const sceneIds = new Set(scenes.map((scene) => scene.id));
  if (sceneIds.size !== scenes.length) throw new Error("新区场景标识重复。");
  const mapNodes = (opening.mapNodes || []).filter((node) => sceneIds.has(node.sceneId));
  for (const scene of scenes) {
    if (mapNodes.filter((node) => node.sceneId === scene.id).length !== 1) {
      throw new Error(`新区地图节点缺失或重复：${scene.title}。`);
    }
  }
  const mapEdges = (opening.mapEdges || []).filter(
    (edge) => sceneIds.has(edge.fromSceneId) && sceneIds.has(edge.toSceneId),
  );
  return { scenes, mapNodes, mapEdges };
}

function clampUnit(value: number, fallback = 0.5) {
  return Number.isFinite(value) ? Math.max(0.04, Math.min(0.96, value)) : fallback;
}

type RuntimeContentPlacement = {
  x: number;
  y: number;
  width: number;
  height: number;
  yaw?: number;
  pitch?: number;
  bounds?: SceneHotspot["bounds"];
};

type RuntimeRegionObjectVisual = {
  image: string;
  cutoutImage?: string;
  cutoutMeta?: Record<string, unknown>;
  providerTrace?: ProviderRequestTrace[];
};

type RuntimeRegionObjectVisualJob = {
  id: string;
  name: string;
  description: string;
  kind: "fixed" | "resource";
  scene: SceneSnapshot;
};

export type RuntimeRegionGenerationTask<T> = {
  key: string;
  run: (attempt: number) => Promise<T>;
};

/** Validate the player-selected grid and collect every real neighbor in the same map space. */
export function buildRuntimeRegionMapContext(params: {
  tiles: IllustratedRegionMapTile[];
  sourceSceneId: string;
  sourceRegionId?: string;
  sourceTileId?: string;
  sourceMapSpaceId?: string;
  layer?: number;
  layerName?: string;
  suggestLayerName?: boolean;
  targetGridX?: number;
  targetGridY?: number;
  childSpace?: {
    id: string;
    name: string;
    parentSceneId: string;
    direction: "up" | "down" | "inward" | "special";
    label: string;
    visibleFeature: string;
  };
}): RuntimeRegionMapContext {
  const sourceMapSpaceId = params.sourceMapSpaceId || ROOT_MAP_SPACE_ID;
  const layerInfo = params.layer === undefined ? {} : { layer: params.layer, layerName: params.layerName, suggestLayerName: params.suggestLayerName };
  if (params.childSpace) {
    const targetId = params.childSpace.id;
    const existingTiles = params.tiles.filter(t => !t.hidden && (t.mapSpaceId || ROOT_MAP_SPACE_ID) === targetId);
    let placement: Partial<RuntimeRegionMapContext> = {};
    if (existingTiles.length) {
      const target = existingTiles.flatMap(tile => getAvailableAdjacentMapTargets({tiles: existingTiles, sourceTileId: tile.id, mapSpaceId: targetId}).map(cell => ({tile, cell})))[0];
      if (!target) throw new Error("目标层没有找到可放置新区的空格。");
      const adjacent = buildRuntimeRegionMapContext({...params, childSpace: undefined, sourceMapSpaceId: targetId, sourceTileId: target.tile.id, targetGridX: target.cell.gridX, targetGridY: target.cell.gridY});
      placement = {targetGridX: adjacent.targetGridX, targetGridY: adjacent.targetGridY, targetCreatorLayout: adjacent.targetCreatorLayout, neighbors: adjacent.neighbors, entrySide: adjacent.entrySide, requireNeighborEdges: true};
    }
    return {
      ...layerInfo,
      mapSpaceId: params.childSpace.id,
      sourceMapSpaceId,
      placementMode: "child",
      targetGridX: 0,
      targetGridY: 0,
      entrySide: "left",
      neighbors: [],
      ...placement,
      parentSceneId: params.childSpace.parentSceneId,
      childSpaceName: params.childSpace.name,
      portalDirection: params.childSpace.direction,
      portalLabel: params.childSpace.label,
      portalVisibleFeature: params.childSpace.visibleFeature,
    };
  }
  const tiles = params.tiles.filter(
    (tile) => !tile.hidden && (tile.mapSpaceId || ROOT_MAP_SPACE_ID) === sourceMapSpaceId,
  );
  const sourceTile =
    tiles.find((tile) => tile.id === params.sourceTileId) ||
    tiles.find((tile) => tile.markers.some((marker) => marker.sceneId === params.sourceSceneId)) ||
    tiles.find((tile) => tile.regionId === params.sourceRegionId) ||
    tiles.at(-1);
  if (!sourceTile) throw new Error("当前场景没有对应的绘卷区域图块，无法选择新区落点。");
  const targets = getAvailableAdjacentMapTargets({
    tiles,
    sourceTileId: sourceTile.id,
    mapSpaceId: sourceMapSpaceId,
  });
  const target = targets.find(
    (candidate) => candidate.gridX === params.targetGridX && candidate.gridY === params.targetGridY,
  );
  if (!target) throw new Error("所选地图格已被占用或不在来源区域四周，请在绘卷上重新选择空格。");
  const neighbors = getMapGridNeighbors(tiles, { ...target, mapSpaceId: sourceMapSpaceId }).filter(({ neighbor }) =>
    Math.abs((neighbor.creatorLayout?.offsetX || 0) - (target.creatorLayout?.offsetX || 0)) < 0.001
    && Math.abs((neighbor.creatorLayout?.offsetY || 0) - (target.creatorLayout?.offsetY || 0)) < 0.001
    && Math.abs((neighbor.creatorLayout?.elevation || 0) - (target.creatorLayout?.elevation || 0)) < 0.001
  ).map(({ side, neighbor }) => ({
    side,
    tileId: neighbor.id,
    regionId: neighbor.regionId,
    name: neighbor.name,
    imageUrl: neighbor.imageUrl,
  }));
  return {
    mapSpaceId: sourceMapSpaceId,
    sourceMapSpaceId,
    ...layerInfo,
    placementMode: "adjacent",
    targetGridX: target.gridX,
    targetGridY: target.gridY,
    targetCreatorLayout: target.creatorLayout,
    entrySide: target.entrySide,
    neighbors,
    requireNeighborEdges: true,
  };
}

export function startRuntimeRegionSceneImageGraph<T>(params: {
  mainTasks: Array<{ key: string; run: () => Promise<T> }>;
  bridgeTasks: Array<{
    key: string;
    leftKey: string;
    rightKey: string;
    run: (left: T, right: T) => Promise<T>;
  }>;
}) {
  const promises = new Map<string, Promise<T>>(
    params.mainTasks.map((task) => [task.key, task.run()]),
  );
  for (const task of params.bridgeTasks) {
    const left = promises.get(task.leftKey);
    const right = promises.get(task.rightKey);
    if (!left || !right) {
      throw new Error(`Bridge ${task.key} is missing ${!left ? task.leftKey : task.rightKey}.`);
    }
    promises.set(
      task.key,
      Promise.all([left, right]).then(([leftResult, rightResult]) =>
        task.run(leftResult, rightResult),
      ),
    );
  }
  return promises;
}

export function getRuntimeRegionEntranceReferenceMode(mapContext?: RuntimeRegionMapContext) {
  return mapContext?.placementMode === "child" ? "text_reset" as const : "image" as const;
}

export class RuntimeRegionGenerationError extends Error {
  readonly stage: string;
  readonly failures: Array<{ key: string; error: unknown }>;

  constructor(stage: string, failures: Array<{ key: string; error: unknown }>) {
    const detail = failures
      .map(({ key, error }) => `${key}: ${error instanceof Error ? error.message : String(error)}`)
      .join("；");
    super(`${stage}失败，未写入新区存档。失败任务：${detail}`);
    this.name = "RuntimeRegionGenerationError";
    this.stage = stage;
    this.failures = failures;
  }
}

/**
 * Run one generation wave concurrently, retaining successful results while retrying only failures.
 * The caller still receives no package until every task succeeds, so the save boundary stays atomic.
 */
export async function runRuntimeRegionTaskBatch<T>(params: {
  stage: string;
  tasks: RuntimeRegionGenerationTask<T>[];
  onProgress?: (message: string) => void;
  maxAttempts?: number;
}) {
  // Provider gateways can occasionally close a request after accepting the
  // work (especially during an image wave). Keep successful results and give
  // only failed tasks one additional chance before the whole package fails.
  const maxAttempts = Math.max(1, Math.floor(Number(params.maxAttempts) || 3));
  const results = new Map<string, T>();
  let pending = [...params.tasks];
  let attempt = 1;
  while (pending.length) {
    const settled = await Promise.allSettled(pending.map((task) => task.run(attempt)));
    const failures: Array<{ task: RuntimeRegionGenerationTask<T>; error: unknown }> = [];
    settled.forEach((result, index) => {
      const task = pending[index];
      if (result.status === "fulfilled") results.set(task.key, result.value);
      else failures.push({ task, error: result.reason });
    });
    if (!failures.length) return results;
    if (attempt >= maxAttempts) {
      throw new RuntimeRegionGenerationError(
        params.stage,
        failures.map(({ task, error }) => ({ key: task.key, error })),
      );
    }
    params.onProgress?.(
      `${params.stage}有 ${failures.length} 个任务失败，保留已完成结果，仅重试：${failures
        .map(({ task }) => task.key)
        .join("、")}`,
    );
    pending = failures.map(({ task }) => task);
    attempt += 1;
  }
  return results;
}

function sceneSlot(scene: SceneSnapshot): RuntimeRegionSceneSlot | null {
  const locationId = String((scene.state?.flags as Record<string, unknown> | undefined)?.presetLocationId || "");
  if (locationId.endsWith("_hub")) return "hub";
  if (locationId.endsWith("_character")) return "character";
  if (locationId.endsWith("_gathering")) return "gathering";
  if (locationId.endsWith("_workshop")) return "workshop";
  if (locationId.endsWith("_boundary")) return "boundary";
  return null;
}

function assertRuntimeRegionConnections(
  scenesBySlot: Map<RuntimeRegionSceneSlot, SceneSnapshot>,
  mapEdges: SceneMapEdge[],
) {
  const missingConnections: string[] = [];
  for (const [fromSlot, toSlot] of RUNTIME_REGION_CONNECTION_SLOTS) {
    const fromScene = scenesBySlot.get(fromSlot);
    const toScene = scenesBySlot.get(toSlot);
    if (!fromScene || !toScene) {
      missingConnections.push(`${fromSlot} -> ${toSlot}`);
      continue;
    }
    const hasForwardHotspot = (fromScene.hotspots || []).some(
      (hotspot) =>
        (hotspot.type === "entrance" || hotspot.type === "return") &&
        hotspot.targetSceneId === toScene.id,
    );
    const hasReturnHotspot = (toScene.hotspots || []).some(
      (hotspot) =>
        (hotspot.type === "entrance" || hotspot.type === "return") &&
        hotspot.targetSceneId === fromScene.id,
    );
    const hasMapEdge = mapEdges.some(
      (edge) =>
        (edge.fromSceneId === fromScene.id && edge.toSceneId === toScene.id) ||
        (edge.fromSceneId === toScene.id && edge.toSceneId === fromScene.id),
    );
    if (!hasForwardHotspot || !hasReturnHotspot || !hasMapEdge) {
      missingConnections.push(`${fromScene.title} -> ${toScene.title}`);
    }
  }
  if (missingConnections.length) {
    throw new Error(
      `区域合同要求四条双向内部路线，但以下连接不完整：${missingConnections.join("、")}。`,
    );
  }
}

function getActiveImageUrl(scene: SceneSnapshot) {
  return (
    scene.imageVariants.find((image) => image.id === scene.activeImageId)?.url ||
    scene.imageVariants.at(-1)?.url ||
    ""
  );
}

async function loadImageAsDataUrl(url: string) {
  if (url.startsWith("data:image")) return url;
  const requestUrl =
    typeof window === "undefined" && url.startsWith("/")
      ? `${String(
          typeof process !== "undefined" && process.env?.API_BASE_URL
            ? process.env.API_BASE_URL
            : "http://localhost:3000",
        ).replace(/\/api\/?$/, "")}${url}`
      : url;
  const response = await fetch(requestUrl);
  if (!response.ok) throw new Error(`读取生成全景图失败：HTTP ${response.status}`);
  const blob = await response.blob();
  if (typeof FileReader === "undefined") {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (typeof Buffer !== "undefined") {
      return `data:${blob.type || "image/png"};base64,${Buffer.from(bytes).toString("base64")}`;
    }
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return `data:${blob.type || "image/png"};base64,${btoa(binary)}`;
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("无法读取生成全景图。"));
    reader.readAsDataURL(blob);
  });
}

function findReusableObjectVisual(params: {
  id: string;
  worldState: WorldState;
  existingScenes: Record<string, SceneSnapshot>;
}) {
  const registered = params.worldState.entities?.items?.[params.id];
  if (registered?.imageUrl || registered?.focusImageUrl || registered?.cutoutImageUrl || registered?.focusCutoutImageUrl) {
    return {
      image: registered.focusImageUrl || registered.imageUrl || "",
      cutoutImage: registered.focusCutoutImageUrl || registered.cutoutImageUrl,
      cutoutMeta: { generationSource: "runtime_region_existing_entity" },
    } satisfies RuntimeRegionObjectVisual;
  }
  for (const scene of Object.values(params.existingScenes)) {
    const resource = scene.resourceEcology?.pool.find((item) => item.id === params.id);
    if (resource?.focusImageUrl || resource?.focusCutoutImageUrl) {
      return {
        image: resource.focusImageUrl || "",
        cutoutImage: resource.focusCutoutImageUrl,
        cutoutMeta: { generationSource: "runtime_region_existing_resource" },
      } satisfies RuntimeRegionObjectVisual;
    }
    const hotspot = (scene.hotspots || []).find((item) =>
      item.id === params.id || item.pickupItemId === params.id || item.resourceDefinitionId === params.id,
    );
    if (hotspot?.focusImageUrl || hotspot?.focusCutoutImageUrl) {
      return {
        image: hotspot.focusImageUrl || "",
        cutoutImage: hotspot.focusCutoutImageUrl,
        cutoutMeta: hotspot.focusCutoutMeta,
      } satisfies RuntimeRegionObjectVisual;
    }
  }
  return null;
}

async function generateRuntimeRegionObjectVisuals(params: {
  jobs: RuntimeRegionObjectVisualJob[];
  settings: GameSettings;
  scenario: Scenario;
  worldState: WorldState;
  worldCharacters: Record<string, WorldCharacterState>;
  existingScenes: Record<string, SceneSnapshot>;
  onProgress?: (message: string) => void;
}) {
  const results = await runRuntimeRegionTaskBatch({
    stage: "固定物素材",
    maxAttempts: 5,
    onProgress: params.onProgress,
    tasks: params.jobs.map((job) => ({
      key: job.id,
      run: async () => {
      const reusable = findReusableObjectVisual({
        id: job.id,
        worldState: params.worldState,
        existingScenes: params.existingScenes,
      });
      if (reusable && (job.kind === "fixed" ? reusable.image || reusable.cutoutImage : reusable.cutoutImage)) {
        return reusable;
      }
      const visual: BreachVisualOverrideResult = await generateBreachVisualOverride({
        settings: params.settings,
        activeScenario: params.scenario,
        currentScene: job.scene,
        targetKind: "object",
        targetName: job.name,
        request: [
          `画一个完整的“${job.name}”。`,
          job.description,
          "只画这个物品本体，不画场景、地面、人物、底座或投影；物品四周留边，完整边缘都在画面内。",
        ].filter(Boolean).join("\n"),
        worldState: params.worldState,
        worldCharacters: params.worldCharacters,
      });
      if (!visual.image || (job.kind === "resource" && !visual.cutoutImage)) {
        throw new Error(`${job.kind === "resource" ? "资源透明立绘" : "固定物精细图"}生成不完整：${job.name}`);
      }
      return {
        image: visual.image,
        cutoutImage: visual.cutoutImage,
        providerTrace: getProviderRequestTrace(visual),
        cutoutMeta: {
          ...(visual.cutoutMeta || {}),
          prompt: visual.prompt,
          promptDebug: visual.promptDebug,
          timings: visual.timings,
          generationSource:
            job.kind === "resource"
              ? "runtime_region_resource_prebuilt"
              : "runtime_region_fixed_object_parallel",
          generatedAt: visual.createdAt || Date.now(),
        },
        } satisfies RuntimeRegionObjectVisual;
      },
    })),
  });
  return results;
}

function functionSkin(
  plan: RuntimeRegionPlan,
  slot: RuntimeRegionSceneSlot,
  functionId: RuntimeRegionFunctionSkin["functionId"],
) {
  const skin = plan.scenes
    .find((scene) => scene.slot === slot)
    ?.functionSkins.find((item) => item.functionId === functionId);
  if (!skin) throw new Error(`区域合同缺少固定功能：${functionId}`);
  return skin;
}

function buildRuntimeRegionScenarioV6(
  plan: RuntimeRegionPlanV6,
  scenario: Scenario,
  mapContext?: RuntimeRegionMapContext,
) {
  const actionsBySceneId = new Map(
    plan.scenes.map((scene) => [
      scene.id,
      plan.characters.flatMap((character) =>
        character.actions
          .filter((action) => action.sceneId === scene.id)
          .map((action) => ({ character, action })),
      ),
    ]),
  );
  const region: ScenarioMapRegion = {
    id: plan.id,
    name: plan.name,
    description: plan.description,
    visualGuide: plan.visualGuide,
    ...(plan.lightMode ? { lightMode: plan.lightMode } : {}),
    ...(plan.fixedLight ? { fixedLight: plan.fixedLight } : {}),
    type: "unknown",
    plannedLocationCount: plan.size,
    order: (scenario.mapRegions || []).length,
  };
  const childSpaceVisualBrief = mapContext?.placementMode === "child"
    ? mapContext.portalDirection === "down"
      ? "整张画面都位于地下；所有可见通路只通向地下石室、甬道或向上返回的入口。不要出现直射日光、天空、庭院或地上房间。"
      : mapContext.portalDirection === "up"
        ? "场景的空间构造、视野和光线必须清楚表现这里位于入口上方或正在向高处延伸。"
        : mapContext.portalDirection === "inward"
          ? "场景的空间构造必须清楚表现这里位于入口内部，并与外侧形成明确空间差异。"
          : "场景必须用玩家选中的可见通路表现它与来源地点之间的特殊空间关系。"
    : "";
  const childReturnHint = mapContext?.placementMode === "child"
    ? mapContext.portalDirection === "down"
      ? "画面保留一处明确向上返回的石阶、楼梯或同构通路。"
      : mapContext.portalDirection === "up"
        ? "画面保留一处明确向下返回的楼梯、台阶或同构通路。"
        : `画面保留一处可以返回入口外侧的“${mapContext.portalVisibleFeature || "通路"}”。`
    : "";
  const locations: ScenarioPresetLocation[] = plan.scenes.map((scene, index) => {
    const neighbors = [plan.scenes[index - 1]?.id, plan.scenes[index + 1]?.id].filter(Boolean) as string[];
    const characterEntries = actionsBySceneId.get(scene.id) || [];
    const fixedObjectBrief = scene.fixedObjects.length
      ? [
          "画面中真实画出以下固定物，让每件物品完整可见、彼此分开且不被人物或其他物体遮挡：",
          ...scene.fixedObjects.map((object) =>
            `- ${object.name.trim().slice(0, 32)}：${object.description.replace(/\s+/g, " ").trim().slice(0, 60)}`,
          ),
        ].join("\n")
      : "";
    const characterBrief = characterEntries.length
      ? [
          "空场景中不出现人物，保留相互分开的开阔地面和完整站立空间。",
        ].join("\n")
      : "";
    const routeStructureBrief = index === 0
      ? [
          childReturnHint || "画面边缘保留一条自然可辨认的来路。",
          "画面另一侧有一条继续延伸的自然通路。",
        ].join("\n")
      : index === plan.scenes.length - 1
        ? "画面一侧保留自然来路，另一侧画出尚未展开的外侧边界。"
        : "画面两侧各有一条自然通路，二者在当前地点的真实空间中连通。";
    return {
      id: scene.id,
      name: scene.name,
      description: scene.description,
      role: index === 0 ? "start" : index === plan.scenes.length - 1 ? "transit" : "other",
      regionId: plan.id,
      x: Number((scene.mapX * 4).toFixed(2)),
      y: Number((scene.mapY * 4).toFixed(2)),
      connections: neighbors,
      generationMode: plan.fastProgressive ? "text" : scene.role === "bridge" ? "connector" : "text",
      openingMode: "natural_panorama",
      openingPriority: "core",
      ...(scene.lightMode ? { lightMode: scene.lightMode } : {}),
      ...(scene.fixedLight ? { fixedLight: scene.fixedLight } : {}),
      imagePromptHint: scene.visualBrief
        ? scene.visualBrief
        : [scene.imagePrompt, fixedObjectBrief, childSpaceVisualBrief, routeStructureBrief, characterBrief]
            .filter(Boolean)
            .join("\n"),
      navigationHint: index === 0
        ? [
            childReturnHint || "画面保留返回上一区域的来路。",
            `画面保留通往“${plan.scenes[index + 1]?.name || "下一地点"}”的清楚通路。`,
          ].join("\n")
        : index === plan.scenes.length - 1
          ? `画面保留返回“${plan.scenes[index - 1]?.name || "上一地点"}”的来路，并画出一个尚未展开、以后仍可继续框选的外侧边界。`
          : `画面同时保留返回“${plan.scenes[index - 1]?.name}”和前往“${plan.scenes[index + 1]?.name}”的清楚通路。`,
      interactionFocus: "",
    } satisfies ScenarioPresetLocation;
  });
  const existingProfilesById = new Map((scenario.characterProfiles || []).map((profile) => [profile.id, profile]));
  const characterProfiles: ScenarioCharacterProfile[] = plan.characters.flatMap((character) => {
    const existing = existingProfilesById.get(character.characterId);
    if (character.source === "existing") return existing ? [existing] : [];
    const profile = character.profile;
    if (!profile) return [];
    return [{
      id: profile.id,
      name: profile.name,
      identity: profile.identity,
      role: profile.identity,
      description: [profile.identity, profile.personality].filter(Boolean).join("；"),
      appearance: profile.appearance,
      visualPrompt: profile.visualPrompt,
      personality: profile.personality,
      speakingStyle: profile.speakingStyle,
      mobilityMode: "mobile",
      importance: "promoted",
      activityLocations: character.activityLocations.map((location) => ({
        sceneId: location.sceneId,
        locationKey: location.locationKey || location.sceneId,
        title: location.title,
        weight: location.weight,
        source: "ai",
        updatedAt: Date.now(),
      })),
    } satisfies ScenarioCharacterProfile];
  });
  const runtimeScenario: Scenario = {
    ...scenario,
    mapRegions: [...(scenario.mapRegions || []), region],
    presetLocations: [...(scenario.presetLocations || []), ...locations],
    characterProfiles,
    openingSceneBlueprint: scenario.openingSceneBlueprint
      ? { ...scenario.openingSceneBlueprint, presentCharacters: [] }
      : undefined,
  };
  return { region, runtimeScenario };
}

function buildRuntimeRegionScenario(plan: RuntimeRegionPlan, scenario: Scenario) {
  if (plan.version === 6) return buildRuntimeRegionScenarioV6(plan, scenario);
  const hub = plan.scenes.find((scene) => scene.slot === "hub")!;
  const characterScene = plan.scenes.find((scene) => scene.slot === "character")!;
  const gathering = plan.scenes.find((scene) => scene.slot === "gathering")!;
  const workshop = plan.scenes.find((scene) => scene.slot === "workshop")!;
  const boundary = plan.scenes.find((scene) => scene.slot === "boundary")!;
  const rest = functionSkin(plan, "hub", "rest");
  const storage = functionSkin(plan, "hub", "shared_storage");
  const actionsBySceneId = new Map(
    plan.scenes.map((scene) => [
      scene.id,
      plan.characters.flatMap((character) =>
        character.actions
          .filter((action) => action.sceneId === scene.id)
          .map((action) => ({ character, action })),
      ),
    ]),
  );
  const openingModeFor = (sceneId: string) =>
    (actionsBySceneId.get(sceneId)?.length || 0) > 0 ? "state_package" as const : "natural_panorama" as const;
  const firstCharacterFor = (sceneId: string) => actionsBySceneId.get(sceneId)?.[0]?.character.characterId;
  const actionEnvironmentBrief = (sceneId: string) => {
    const entries = actionsBySceneId.get(sceneId) || [];
    if (!entries.length) return "";
    return [
      "本场景登记了以下人物作息动作；人物本身由后续原版状态包绘制和裁切，当前环境必须给这些动作留出自然发生的空间：",
      ...entries.map(({ character, action }) =>
        `- ${character.characterName} / ${action.stateLabel}：${action.visualDescription}`,
      ),
    ].join("\n");
  };
  const region: ScenarioMapRegion = {
    id: plan.id,
    name: plan.name,
    description: plan.description,
    visualGuide: plan.visualGuide,
    type: "unknown",
    plannedLocationCount: 5,
    order: (scenario.mapRegions || []).length,
  };
  const locations: ScenarioPresetLocation[] = [
    {
      id: hub.id,
      name: hub.name,
      description: hub.description,
      role: "safe",
      regionId: plan.id,
      x: 0,
      y: 0,
      connections: [characterScene.id, gathering.id],
      openingMode: openingModeFor(hub.id),
      openingPriority: "core",
      characterProfileId: firstCharacterFor(hub.id),
      navigationHint: `画面必须分别保留通往“${characterScene.name}”和“${gathering.name}”的清楚通路。`,
      interactionFocus: [
        hub.imagePrompt,
        `固定画出“${rest.name}”：${rest.description}`,
        `固定画出“${storage.name}”：${storage.description}`,
        "这是休息与存储场景，不要画可采集资源或资源刷新点。",
        actionEnvironmentBrief(hub.id),
      ].join("\n"),
    },
    {
      id: characterScene.id,
      name: characterScene.name,
      description: characterScene.description,
      role: "other",
      regionId: plan.id,
      x: 0.7,
      y: 1.1,
      connections: [hub.id],
      openingMode: openingModeFor(characterScene.id),
      openingPriority: "core",
      characterProfileId: firstCharacterFor(characterScene.id),
      navigationHint: `画面必须保留返回“${hub.name}”的清楚通路。`,
      interactionFocus: [characterScene.imagePrompt, actionEnvironmentBrief(characterScene.id)].filter(Boolean).join("\n"),
    },
    {
      id: gathering.id,
      name: gathering.name,
      description: gathering.description,
      role: "other",
      regionId: plan.id,
      x: 1.3,
      y: 0,
      connections: [hub.id, workshop.id],
      openingMode: openingModeFor(gathering.id),
      openingPriority: "core",
      characterProfileId: firstCharacterFor(gathering.id),
      navigationHint: `画面必须同时保留返回“${hub.name}”和前往“${workshop.name}”的清楚通路。`,
      interactionFocus: [
        gathering.imagePrompt,
        "这是资源采集场景，但可拾取资源会作为独立透明立绘叠加；全景背景里不要画任何候选资源。保留清楚、自然、互不拥挤的地面、台面、架面或植物旁落点。",
        "不要画休息物或共享存储物。",
        actionEnvironmentBrief(gathering.id),
      ].join("\n"),
    },
    {
      id: workshop.id,
      name: workshop.name,
      description: workshop.description,
      role: "other",
      regionId: plan.id,
      x: 2.6,
      y: 0,
      connections: [gathering.id, boundary.id],
      openingMode: openingModeFor(workshop.id),
      openingPriority: "core",
      characterProfileId: firstCharacterFor(workshop.id),
      navigationHint: `画面必须同时保留返回“${gathering.name}”和前往“${boundary.name}”的清楚通路。`,
      interactionFocus: [
        workshop.imagePrompt,
        "这是连接采集地与区域边缘的独立场景，不强制安排处理台、交换装置或其他功能物。",
        actionEnvironmentBrief(workshop.id),
      ].join("\n"),
    },
    {
      id: boundary.id,
      name: boundary.name,
      description: boundary.description,
      role: "transit",
      regionId: plan.id,
      x: 3.9,
      y: 0,
      connections: [workshop.id],
      openingMode: openingModeFor(boundary.id),
      openingPriority: "core",
      characterProfileId: firstCharacterFor(boundary.id),
      navigationHint: "画面必须保留返回本区域的来路，并清楚画出一个尚未展开、可继续框选的外侧边缘。",
      interactionFocus: [boundary.imagePrompt, actionEnvironmentBrief(boundary.id)].filter(Boolean).join("\n"),
    },
  ];
  const runtimeScenario: Scenario = {
    ...scenario,
    mapRegions: [...(scenario.mapRegions || []), region],
    presetLocations: [...(scenario.presetLocations || []), ...locations],
    characterProfiles: (scenario.characterProfiles || []).filter((profile) =>
      plan.characters.some((character) => character.characterId === profile.id),
    ),
    openingSceneBlueprint: scenario.openingSceneBlueprint
      ? { ...scenario.openingSceneBlueprint, presentCharacters: [] }
      : undefined,
  };
  return { region, runtimeScenario };
}

function placementFor(
  placements: LightSceneHotspotPlacement[],
  id: string,
  name: string,
  fallback: RuntimeContentPlacement,
): RuntimeContentPlacement {
  const normalizedName = name.trim().toLocaleLowerCase();
  const placement = placements.find((item) =>
    item.targetId === id ||
    item.pickupItemId === id ||
    item.targetName?.trim().toLocaleLowerCase() === normalizedName ||
    item.pickupItemName?.trim().toLocaleLowerCase() === normalizedName,
  );
  const resolved = !placement
    ? fallback
    : {
    x: clampUnit(placement.x, fallback.x),
    y: clampUnit(placement.y, fallback.y),
    width: Math.max(0.045, Math.min(0.28, placement.width || fallback.width)),
    height: Math.max(0.055, Math.min(0.3, placement.height || fallback.height)),
    yaw: placement.yaw,
    pitch: placement.pitch,
    bounds: placement.bounds,
  };
  const fallbackWorldPosition = getRuntimeRegionFallbackWorldPosition({
    createdByAction: RUNTIME_REGION_SOURCE,
    x: resolved.x,
    y: resolved.y,
  });
  return {
    ...resolved,
    yaw: Number.isFinite(resolved.yaw) ? resolved.yaw : fallbackWorldPosition?.yaw,
    pitch: Number.isFinite(resolved.pitch) ? resolved.pitch : fallbackWorldPosition?.pitch,
  };
}

export function requirePlacementFor(
  placements: LightSceneHotspotPlacement[],
  id: string,
  name: string,
): RuntimeContentPlacement {
  const normalizedName = name.trim().toLocaleLowerCase();
  const placement = placements.find((item) =>
    item.targetId === id ||
    item.pickupItemId === id ||
    item.targetName?.trim().toLocaleLowerCase() === normalizedName ||
    item.pickupItemName?.trim().toLocaleLowerCase() === normalizedName,
  );
  if (!placement) throw new Error(`场景画面中没有定位到固定物“${name}”。`);
  if (!Number.isFinite(placement.x) || !Number.isFinite(placement.y)) {
    throw new Error(`固定物“${name}”没有有效的画面坐标。`);
  }
  return placementFor([placement], id, name, {
    x: Number.NaN,
    y: Number.NaN,
    width: 0.12,
    height: 0.16,
  });
}

export function createFixedObjectFallbackPlacements(
  fixedObjects: RuntimeRegionPlanV6["scenes"][number]["fixedObjects"],
): LightSceneHotspotPlacement[] {
  const count = Math.max(1, fixedObjects.length);
  return fixedObjects.map((object, index) => {
    const x = count === 1 ? 0.5 : 0.28 + (0.44 * index) / Math.max(1, count - 1);
    const width = Math.min(0.105, Math.max(0.065, 0.13 / Math.sqrt(count)));
    const height = Math.min(0.19, width * 1.65);
    return {
      targetKind: "fixed_object",
      targetId: object.id,
      targetName: object.name,
      entityKind: "item",
      interactionMode: "inspect",
      objectClass: "fixed",
      x,
      y: 0.66,
      width,
      height,
    };
  });
}

function addFixedObjectRetryPrompt(
  scene: SceneSnapshot,
  fixedObjects: RuntimeRegionPlanV6["scenes"][number]["fixedObjects"],
  attempt: number,
) {
  if (attempt <= 1 || !fixedObjects.length) return scene;
  const objectNames = fixedObjects.map((object) => "“" + object.name + "”").join("、");
  return {
    ...scene,
    imagePrompt: [
      scene.imagePrompt,
      "补正：保持现有场景不变，按照附带的物品参考图，清楚、完整地画出" + objectNames + "，不能省略或遮挡。",
    ].filter(Boolean).join("\n"),
  };
}

export function buildFixedObjectRetryReferences(params: {
  scene: SceneSnapshot;
  previousAttemptImage: SceneSnapshot["imageVariants"][number];
  fixedObjects: RuntimeRegionPlanV6["scenes"][number]["fixedObjects"];
  objectVisuals: Map<string, RuntimeRegionObjectVisual>;
}) {
  const previousScene = attachPreparedSceneImage(params.scene, params.previousAttemptImage);
  const objectReferences = params.fixedObjects.flatMap((object, index) => {
    const imageUrl = params.objectVisuals.get(object.id)?.image;
    if (!imageUrl) return [];
    const imageId = `${object.id}_retry_reference`;
    return [{
      ...params.scene,
      id: `${params.scene.id}_fixed_object_reference_${index + 1}`,
      title: `物品参考：${object.name}`,
      narrativeText: object.description,
      imageVariants: [{
        id: imageId,
        url: imageUrl,
        prompt: object.description,
        createdAt: Date.now(),
      }],
      activeImageId: imageId,
    } satisfies SceneSnapshot];
  });
  return [previousScene, ...objectReferences];
}

export function createRuntimeRegionIllustratedMapTile(params: {
  plan: RuntimeRegionPlanV6;
  scenes: SceneSnapshot[];
  mapContext?: RuntimeRegionMapContext;
  mapImage: {
    image: string;
    displayImage?: string;
    depth?: IllustratedRegionMapTile["depth"];
    createdAt: number;
    markers: Array<{ sceneIndex: number; x: number; y: number }>;
  };
}): IllustratedRegionMapTile {
  return {
    id: `${params.plan.id}_illustrated_map`,
    regionId: params.plan.id,
    mapSpaceId: params.mapContext?.mapSpaceId || ROOT_MAP_SPACE_ID,
    name: params.plan.name,
    imageUrl: params.mapImage.image,
    displayImageUrl: params.mapImage.displayImage,
    depth: params.mapImage.depth,
    gridX: params.mapContext?.targetGridX ?? 0,
    gridY: params.mapContext?.targetGridY ?? 0,
    creatorLayout: params.mapContext?.targetCreatorLayout
      ? { ...params.mapContext.targetCreatorLayout } : undefined,
    overlapRatio: ILLUSTRATED_MAP_OVERLAP_RATIO,
    stitchVersion: CROPPED_ILLUSTRATED_MAP_STITCH_VERSION,
    workingCanvasSize: 2048,
    tileSize: 2048,
    contextBorder: ILLUSTRATED_MAP_OVERLAP_SIZE,
    displayOverlap: ILLUSTRATED_MAP_OVERLAP_RATIO,
    seamCorrectionVersion: ILLUSTRATED_MAP_SEAM_CORRECTION_VERSION,
    markers: params.scenes.map((scene, index) => {
      const marker = params.mapImage.markers.find((candidate) => candidate.sceneIndex === index);
      if (!marker) throw new Error(`新区地图缺少“${scene.title}”的真实地标定位。`);
      return {
        id: `${params.plan.id}_marker_${index + 1}`,
        sceneId: scene.id,
        label: scene.title,
        x: marker.x,
        y: marker.y,
      };
    }),
    createdAt: params.mapImage.createdAt,
  };
}

function createFixedHotspot(params: {
  scene: SceneSnapshot;
  skin: Pick<RuntimeRegionFunctionSkin, "id" | "name" | "description"> & {
    functionId?: RuntimeRegionFunctionSkin["functionId"];
  };
  placement: ReturnType<typeof placementFor>;
  visual?: RuntimeRegionObjectVisual;
}) {
  const { scene, skin, placement } = params;
  const width = placement.width;
  const height = placement.height;
  const hotspot: SceneHotspot = {
    id: skin.id,
    type: "note",
    label: skin.name,
    content: skin.description,
    x: placement.x,
    y: placement.y,
    yaw: placement.yaw,
    pitch: placement.pitch,
    width,
    height,
    bounds: placement.bounds || {
      minX: Math.max(0, placement.x - width / 2),
      maxX: Math.min(1, placement.x + width / 2),
      minY: Math.max(0, placement.y - height / 2),
      maxY: Math.min(1, placement.y + height / 2),
    },
    visible: true,
    entityKind: skin.functionId && skin.functionId !== "rest" ? "mechanism" : "item",
    entityName: skin.name,
    objectClass: "fixed",
    interactionMode: skin.functionId ? "use" : "inspect",
    gameplayFunction: skin.functionId,
    focusImageUrl: params.visual?.image,
    focusCutoutImageUrl: params.visual?.cutoutImage,
    focusCutoutMeta: params.visual?.cutoutMeta,
    focusVisualStatus: params.visual ? "ready" : undefined,
    focusVisualMessage: params.visual ? "固定物独立精细图已生成。" : undefined,
    focusVisualKind: skin.functionId === "rule_action" ? "device" : "object",
    focusDisplayMode: "inspect-object",
    sourceSceneId: scene.id,
    baseImageId: scene.activeImageId,
    createdByAction: RUNTIME_REGION_SOURCE,
    createdAt: Date.now(),
    expandedByDefault: false,
  };
  return hotspot;
}

function hotspotObject(hotspot: SceneHotspot): SceneObject {
  return {
    id: hotspot.id,
    name: hotspot.entityName || hotspot.label,
    description: hotspot.content || hotspot.label,
    state: {
      source: RUNTIME_REGION_SOURCE,
      hotspotId: hotspot.id,
      entityKind: hotspot.entityKind,
      entityName: hotspot.entityName,
      objectClass: hotspot.objectClass,
      interactionMode: hotspot.interactionMode,
      gameplayFunction: hotspot.gameplayFunction,
      gameplayRule: hotspot.gameplayRule,
      imageUrl: hotspot.focusImageUrl,
      cutoutImageUrl: hotspot.focusCutoutImageUrl,
      focusImageUrl: hotspot.focusImageUrl,
      focusCutoutImageUrl: hotspot.focusCutoutImageUrl,
      focusCutoutMeta: hotspot.focusCutoutMeta,
      focusVisualStatus: hotspot.focusVisualStatus,
      focusVisualMessage: hotspot.focusVisualMessage,
      visible: true,
    },
  };
}

async function locateSceneContents(params: {
  scene: SceneSnapshot;
  sourceScene: SceneSnapshot;
  scenario: Scenario;
  settings: GameSettings;
  transitionReferenceImage?: SceneTransitionReferenceImage;
  blueprint: LightSceneBlueprint;
  pickupItems?: LightSceneRegistryPickupItem[];
  worldCharacters: Record<string, WorldCharacterState>;
}) {
  try {
    const imageUrl = getActiveImageUrl(params.scene);
    if (!imageUrl) return [];
    const imageDataUrl = await loadImageAsDataUrl(imageUrl);
    return await placeLightSceneHotspots({
      targetScene: params.scene,
      sourceScene: params.sourceScene,
      settings: params.settings,
      activeScenario: params.scenario,
      worldCharacters: params.worldCharacters,
      imageDataUrl,
      transitionReferenceImage: params.transitionReferenceImage,
      blueprint: params.blueprint,
      registry: { pickupItems: params.pickupItems || [] },
    });
  } catch (error) {
    console.warn("[runtime-region:content-placement]", error);
    return [];
  }
}

function addRuntimeSceneFlags(
  scene: SceneSnapshot,
  plan: RuntimeRegionPlan,
  slot: RuntimeRegionSceneSlot,
) {
  const slotTags: Record<RuntimeRegionSceneSlot, string[]> = {
    hub: ["region_hub", "rest", "shared_storage"],
    character: ["character_room", "heavy_interaction"],
    gathering: ["region_gathering", "renewable_resources"],
    workshop: ["region_secondary"],
    boundary: ["region_edge", "boundary"],
  };
  return {
    ...scene,
    sceneTags: Array.from(new Set([...(scene.sceneTags || []), ...slotTags[slot]])),
    state: {
      ...scene.state,
      flags: {
        ...(scene.state?.flags || {}),
        presetRegionId: plan.id,
        presetRegionName: plan.name,
        runtimeRegionContractVersion: 5,
        runtimeRegionSlot: slot,
        runtimeRegionBoundary: slot === "boundary",
      },
    },
  } satisfies SceneSnapshot;
}

function buildRequiredCharacterStatesByLocationId(plan: RuntimeRegionPlan) {
  const entries = plan.scenes.flatMap((scene) => {
    const requiredStates: CharacterStateCandidatePlan[] = [];
    const seenCharacters = new Set<string>();
    for (const character of plan.characters) {
      const action = character.actions.find((candidate) => candidate.sceneId === scene.id);
      if (!action || seenCharacters.has(character.characterId)) continue;
      seenCharacters.add(character.characterId);
      requiredStates.push({
        id: action.id,
        entityKind: "character" as const,
        entityName: character.characterName,
        interactionMode: "dialogue" as const,
        characterId: character.characterId,
        characterName: character.characterName,
        stateLabel: action.stateLabel,
        visualDescription: action.visualDescription,
        dialogueContext: action.dialogueContext,
        interactionContext: action.dialogueContext,
        initialInteractionText: action.initialInteractionText,
        initiallyActive: false,
      });
    }
    return requiredStates.length ? [[scene.id, requiredStates] as const] : [];
  });
  return Object.fromEntries(entries);
}

function buildInitialCharacterStatesByLocationId(plan: RuntimeRegionPlanV6) {
  return buildRequiredCharacterStatesByLocationId({
    ...plan,
    scenes: plan.scenes.filter((scene) => scene.initialCharacterPackage),
  });
}

function attachPreparedSceneImage(scene: SceneSnapshot, image: SceneSnapshot["imageVariants"][number]) {
  const namedImage = image.versionName ? image : { ...image, versionName: scene.title };
  return {
    ...scene,
    imageVariants: [...(scene.imageVariants || []), namedImage],
    activeImageId: namedImage.id,
  } satisfies SceneSnapshot;
}

function createRuntimeRegionImageScene(
  scene: SceneSnapshot,
  scenePlan: RuntimeRegionPlanV6["scenes"][number],
  allScenePlans: RuntimeRegionPlanV6["scenes"],
  creatorImageMode?: "panorama",
) {
  const imagePrompt = creatorImageMode === "panorama"
    ? scene.imagePrompt
    : buildRuntimeRegionSceneImagePrompt(scenePlan, allScenePlans);
  return {
    ...scene,
    imagePrompt,
    imagePrompts: [imagePrompt],
    state: {
      ...scene.state,
      flags: {
        ...(scene.state?.flags || {}),
        runtimeRegionContractVersion: 6,
        runtimeRegionRole: scenePlan.role,
      },
    },
  };
}

function assertRuntimeRegionLinearConnections(
  scenes: SceneSnapshot[],
  mapEdges: SceneMapEdge[],
) {
  for (let index = 0; index < scenes.length - 1; index += 1) {
    const from = scenes[index];
    const to = scenes[index + 1];
    const forward = (from.hotspots || []).find((hotspot) => hotspot.targetSceneId === to.id);
    const backward = (to.hotspots || []).find((hotspot) => hotspot.targetSceneId === from.id);
    const edge = mapEdges.find((candidate) =>
      (candidate.fromSceneId === from.id && candidate.toSceneId === to.id) ||
      (candidate.fromSceneId === to.id && candidate.toSceneId === from.id),
    );
    if (!forward || !backward || !edge) {
      throw new Error(`新区内部路线不完整：${from.title} -> ${to.title}。`);
    }
  }
}

async function generateRuntimeRegionPackageV6(
  params: GenerateRuntimeRegionPackageParams & { plan: RuntimeRegionPlanV6 },
): Promise<RuntimeRegionPackage> {
  params = {
    ...params,
    plan: {
      ...params.plan,
      scenes: params.plan.scenes.map((scene) => ({ ...scene, fixedObjects: [] })),
    },
  };
  const generationTimings: RuntimeRegionGenerationTiming[] = [];
  type Assets = {
    briefs?: Record<string, string>;
    images?: Record<string, SceneSnapshot["imageVariants"][number]>;
    map?: Awaited<ReturnType<typeof generateRuntimeRegionMapImage>>;
  };
  const assets = params.checkpointKey ? await creationDraft<Assets>(params.checkpointKey) || {} : {};
  let checkpointWrite = Promise.resolve();
  const saveAssets = () => {
    if (!params.checkpointKey) return;
    const snapshot = structuredClone(assets);
    checkpointWrite = checkpointWrite.then(() => creationDraft(params.checkpointKey!, snapshot)).then(() => undefined)
      .catch(error => { console.warn("Region checkpoint failed", error); params.onProgress?.("本机进度保存失败，请勿刷新页面。"); });
  };
  const providerTraceById = new Map<string, ProviderRequestTrace>();
  const collectProviderTrace = (...results: unknown[]) => {
    let added = false;
    for (const result of results) {
      for (const trace of getProviderRequestTrace(result)) {
        providerTraceById.set(trace.id, trace);
        added = true;
      }
    }
    if (added && params.onProviderTrace) {
      params.onProviderTrace(
        [...providerTraceById.values()].sort((a, b) => a.queueStartedAt - b.queueStartedAt),
      );
    }
  };
  const { region, runtimeScenario } = buildRuntimeRegionScenarioV6(
    params.plan,
    params.scenario,
    params.mapContext,
  );
  const isFastProgressive = params.plan.fastProgressive === true;
  const allScenesHaveVisualBrief = params.plan.scenes.every((scene) => Boolean(scene.visualBrief));
  if (params.creatorImageMode === "panorama" && !allScenesHaveVisualBrief) {
    params.onProgress?.("正在准备新区的全景作画说明");
    const targets = runtimeScenario.presetLocations!.filter(location => location.regionId === region.id)
      .map(location => ({ ...location, imagePromptHint: undefined }));
    const sourceLocation: ScenarioPresetLocation = {
      id: `${region.id}_source_context`, name: params.sourceScene.title,
      description: params.sourceScene.narrativeText || params.sourceScene.title,
      x: 0, y: 0, role: "other", connections: [targets[0].id],
    };
    const briefs = assets.briefs ? { briefs: Object.entries(assets.briefs).map(([id, imagePromptHint]) => ({ id, imagePromptHint })) } : await generateLocationVisualBriefs({
      settings: params.settings, targetRegion: region, locations: targets,
      scenario: { ...runtimeScenario, presetLocations: [...targets, sourceLocation] },
    });
    const byId = new Map(briefs.briefs.map(brief => [brief.id, brief.imagePromptHint]));
    assets.briefs = Object.fromEntries(byId);
    saveAssets();
    runtimeScenario.presetLocations = runtimeScenario.presetLocations!.map(location => ({
      ...location, imagePromptHint: byId.get(location.id) || location.imagePromptHint,
    }));
  }
  const requiredCharacterStatesByLocationId = isFastProgressive
    ? {}
    : buildInitialCharacterStatesByLocationId(params.plan);
  const newCharacterProfiles = (runtimeScenario.characterProfiles || []).filter((profile) =>
    params.plan.characters.some((character) => character.source === "new" && character.characterId === profile.id),
  );

  params.onProgress?.(
    isFastProgressive
      ? `「${params.plan.name}」方案已就绪，正在并发绘制 ${params.plan.size} 张全景与大地图块（首景画好立刻开门）…`
      : `新区文字方案已通过检查，开始并行生成 ${Math.ceil(params.plan.size / 2)} 张主场景和 ${newCharacterProfiles.length} 张人物设计图。`,
  );
  type CharacterDesignEntry = {
    profile: ScenarioCharacterProfile;
    design: Awaited<ReturnType<typeof generateCharacterDesignImage>>;
  };
  const characterDesignPromises = new Map<string, Promise<CharacterDesignEntry>>(
    newCharacterProfiles.map((profile) => [
      profile.id,
      runRuntimeRegionTaskBatch({
        stage: "人物设计图",
        onProgress: params.onProgress,
        tasks: [{
          key: profile.id,
          run: async () => {
            const startedAt = Date.now();
            try {
              const design = await generateCharacterDesignImage({
                settings: params.settings,
                activeScenario: runtimeScenario,
                characterProfile: profile,
              });
              collectProviderTrace(design);
              return { profile, design };
            } finally {
              generationTimings.push({
                phase: "character-design",
                key: profile.id,
                startedAt,
                finishedAt: Date.now(),
              });
            }
          },
        }],
      }).then((results) => results.get(profile.id)!),
    ]),
  );
  const characterDesignsPromise = Promise.all(characterDesignPromises.values()).then(
    (entries) => new Map(entries.map((entry) => [entry.profile.id, entry])),
  );
  // Prevent unhandled rejections if another parallel stage throws before characterDesignsPromise is awaited.
  void characterDesignsPromise.catch(() => undefined);
  const buildDesignedScenario = (characterDesigns: Map<string, CharacterDesignEntry>) => {
    const designedProfiles = (runtimeScenario.characterProfiles || []).map((profile) => {
      const generatedDesign = characterDesigns.get(profile.id)?.design;
      if (!generatedDesign) return profile;
      return {
        ...profile,
        referenceImages: [generatedDesign.referenceImage, ...(profile.referenceImages || [])].slice(0, 8),
      } satisfies ScenarioCharacterProfile;
    });
    return { ...runtimeScenario, characterProfiles: designedProfiles } satisfies Scenario;
  };
  const designedScenarioPromise = characterDesignsPromise.then(buildDesignedScenario);
  void designedScenarioPromise.catch(() => undefined);
  let initialMainCharacterPackagesPromise: Promise<
    Array<{
      scenePlanId: string;
      result: Awaited<ReturnType<typeof generateCharacterStatePackage>>;
      worldCharacters: Record<string, WorldCharacterState>;
    }>
  > | null = null;
  // A map uses the approved plan and neighboring tiles, not the new panoramas.
  const mapImagePromise = assets.map ? Promise.resolve(assets.map) : runRuntimeRegionTaskBatch({
    stage: "大地图块",
    maxAttempts: isFastProgressive ? 1 : 3,
    onProgress: params.onProgress,
    tasks: [{
      key: params.plan.id,
      run: async () => {
        return generateRuntimeRegionMapImage({
          settings: params.settings,
          activeScenario: runtimeScenario,
          plan: params.plan,
          mapContext: params.mapContext,
        });
      },
    }],
  }).then((results) => {
    const result = results.get(params.plan.id)!;
    collectProviderTrace(result);
    assets.map = result;
    saveAssets();
    return result;
  });
  void mapImagePromise.catch(() => undefined);
  const startInitialMainCharacterPackages = (
    preparedImages: Record<string, SceneSnapshot["imageVariants"][number]>,
    preparedImagePromises: Map<string, Promise<SceneSnapshot["imageVariants"][number]>>,
    draftById: Map<string, { scene: SceneSnapshot }>,
  ) => {
    if (isFastProgressive) {
      initialMainCharacterPackagesPromise = Promise.resolve([]);
      return;
    }
    const mainScenePlans = params.plan.scenes.filter(
      (scenePlan) => scenePlan.initialCharacterPackage && requiredCharacterStatesByLocationId[scenePlan.id]?.length,
    );
    initialMainCharacterPackagesPromise = Promise.all(
      mainScenePlans.map((scenePlan) => {
        const draft = draftById.get(scenePlan.id);
        const preparedImagePromise = preparedImagePromises.get(scenePlan.id);
        if (!draft || !preparedImagePromise) {
          return Promise.reject(new Error(`主场景人物包缺少母图任务：${scenePlan.name}`));
        }
        const requiredStates = requiredCharacterStatesByLocationId[scenePlan.id] || [];
        const relevantDesignPromises = Array.from(new Set(
          requiredStates.map((state) => state.characterId).filter(Boolean) as string[],
        ))
          .map((characterId) => characterDesignPromises.get(characterId))
          .filter(Boolean) as Promise<CharacterDesignEntry>[];
        const packageContextPromise = Promise.all(relevantDesignPromises).then((entries) => {
          const designedScenario = buildDesignedScenario(
            new Map(entries.map((entry) => [entry.profile.id, entry])),
          );
          return {
            designedScenario,
            worldCharacters: registerScenarioCharacterProfiles({
              scenario: designedScenario,
              currentCharacters: params.worldCharacters,
            }),
          };
        });
        return Promise.all([preparedImagePromise, packageContextPromise]).then(async ([image, {
          designedScenario,
          worldCharacters,
        }]) => {
          const scene = attachPreparedSceneImage(draft.scene, image);
          const sceneHistory = [
            params.sourceScene,
            ...mainScenePlans
              .filter((candidate) => candidate.id !== scenePlan.id)
              .map((candidate) => {
                const candidateImage = preparedImages[candidate.id];
                const candidateDraft = draftById.get(candidate.id);
                return candidateImage && candidateDraft
                  ? attachPreparedSceneImage(candidateDraft.scene, candidateImage)
                  : null;
              })
              .filter(Boolean) as SceneSnapshot[],
          ];
          const startedAt = Date.now();
          try {
            const result = (await runRuntimeRegionTaskBatch({
              stage: "character-state-package",
              onProgress: params.onProgress,
              tasks: [{
                key: scenePlan.id,
                run: () => generateCharacterStatePackage({
                  currentScene: scene,
                  sceneHistory,
                  settings: params.settings,
                  activeScenario: designedScenario,
                  statusValues: params.statusValues,
                  worldCharacters,
                  requiredCharacterStates: requiredStates,
                  baseImageUrl: getActiveImageUrl(scene),
                  directorEventType: "first_enter_scene",
                }),
              }],
            })).get(scenePlan.id);
            if (!result) throw new Error(`${scenePlan.name} state package returned no result`);
            collectProviderTrace(result);
            const applied = applyCharacterPackageToOpeningScene({
              scene,
              result,
              worldCharacters,
              characterProfiles: params.scenario.characterProfiles,
            });
            const readyIds = new Set(
              (applied.scene.hotspots || [])
                .filter((hotspot) => hotspot.type === "visual_patch" && hotspot.patchImageUrl && hotspot.patchTextureRect)
                .map((hotspot) => hotspot.characterStateId),
            );
            const missing = requiredStates.filter((state) => !readyIds.has(state.id));
            if (missing.length) {
              throw new Error(`${scenePlan.name} 缺少人物贴片：${missing.map((state) => state.characterName).join("、")}`);
            }
            return {
              scenePlanId: scenePlan.id,
              result,
              worldCharacters: applied.worldCharacters,
            };
          } finally {
            generationTimings.push({
              phase: "character-state-package",
              key: scenePlan.id,
              startedAt,
              finishedAt: Date.now(),
            });
          }
        });
      }),
    );
    // Attach catch immediately so if generateOpeningWorldPackage throws first, no unhandledRejection leaks out.
    void initialMainCharacterPackagesPromise.catch(() => undefined);
  };

  let generated: Awaited<ReturnType<typeof generateOpeningWorldPackage>>;
  try {
    generated = await generateOpeningWorldPackage({
    scenario: runtimeScenario,
    settings: params.settings,
    scope: "all",
    regionId: params.plan.id,
    initialStatusValues: params.statusValues,
    initialWorldCharacters: params.worldCharacters,
    entryContext: {
      sourceScene: params.sourceScene,
      sourceHotspotId: params.sourceHotspotId,
      transitionReferenceImage: params.transitionReferenceImage,
    },
    requireSingleConnectedComponent: true,
    // V6 starts the A/C/E packages itself as soon as each main panorama and
    // the relevant character design are ready. Let the generic opening-world
    // builder produce clean scene images only, or it will generate the same
    // character/scene package a second time.
    skipAutomaticStatePackages: true,
    createMarkedPanorama:
      typeof window === "undefined" ? (imageUrl) => loadImageAsDataUrl(imageUrl) : undefined,
    prepareInitialSceneImages: async ({ drafts, activeScenario, gameSeed }) => {
      const draftById = new Map(drafts.map((draft) => [draft.location.id, draft]));
      const mainScenes = isFastProgressive
        ? params.plan.scenes
        : params.plan.scenes.filter((scene) => scene.role === "main");
      const entranceReferenceMode = isFastProgressive
        ? "text" as const
        : getRuntimeRegionEntranceReferenceMode(params.mapContext);
      const prepared: Record<string, SceneSnapshot["imageVariants"][number]> = {};
      const preparedImagePromises = startRuntimeRegionSceneImageGraph({
        mainTasks: mainScenes.map((scenePlan) => ({
          key: scenePlan.id,
          run: async () => {
          const draft = draftById.get(scenePlan.id);
          if (!draft) throw new Error(`找不到主场景草稿：${scenePlan.name}`);
          if (assets.images?.[scenePlan.id]?.url) {
            prepared[scenePlan.id] = assets.images[scenePlan.id];
            return prepared[scenePlan.id];
          }
          const isEntrance = scenePlan.index === 0;
          const startedAt = Date.now();
          try {
            const image = await runRuntimeRegionTaskBatch({
              stage: "主场景空景",
              onProgress: params.onProgress,
              tasks: [{
                key: scenePlan.id,
                run: async (attempt) => {
                  const imageScene = createRuntimeRegionImageScene(draft.scene, scenePlan, params.plan.scenes, params.creatorImageMode);
                  const useEntranceImageEdit = !isFastProgressive && attempt === 1 && isEntrance;
                  let image = await generateSceneImage({
                    creatorImageMode: params.creatorImageMode,
                    scene: imageScene,
                    settings: !isFastProgressive && attempt > 1
                      ? { ...params.settings, imageGenerationMode: "contextual" }
                      : params.settings,
                    activeScenario,
                    sceneHistory: useEntranceImageEdit ? [params.sourceScene] : [],
                    gameSeed: gameSeed + scenePlan.index + (attempt - 1) * 1009,
                    reason: "initial",
                    imageIndex: 0,
                    transitionReferenceImage:
                      useEntranceImageEdit ? params.transitionReferenceImage : undefined,
                    panoramaReferenceMode:
                      useEntranceImageEdit ? entranceReferenceMode : "text",
                    panoramaReferenceDepth: useEntranceImageEdit && entranceReferenceMode === "image"
                      ? Math.max(1, Number(params.transitionReferenceImage.sourceImageDepth || 0) + 1)
                      : 0,
                    panoramaParentImageId:
                      useEntranceImageEdit && entranceReferenceMode === "image"
                        ? params.transitionReferenceImage.sourceImageId
                        : undefined,
                  });
                  collectProviderTrace(image);
                  return image;
                },
              }],
            }).then((results) => results.get(scenePlan.id)!);
            collectProviderTrace(image);
            prepared[scenePlan.id] = image;
            assets.images = { ...assets.images, [scenePlan.id]: image };
            saveAssets();
            return image;
          } finally {
            generationTimings.push({
              phase: "scene-image",
              key: scenePlan.id,
              startedAt,
              finishedAt: Date.now(),
            });
          }
          },
        })),
        bridgeTasks: isFastProgressive
          ? []
          : params.plan.scenes
          .filter((scenePlan) => scenePlan.role === "bridge")
          .map((scenePlan) => {
            const leftPlan = params.plan.scenes[scenePlan.index - 1];
            const rightPlan = params.plan.scenes[scenePlan.index + 1];
            return {
              key: scenePlan.id,
              leftKey: leftPlan.id,
              rightKey: rightPlan.id,
              run: async (leftImage: SceneSnapshot["imageVariants"][number], rightImage: SceneSnapshot["imageVariants"][number]) => {
                if (assets.images?.[scenePlan.id]?.url) {
                  prepared[scenePlan.id] = assets.images[scenePlan.id];
                  return prepared[scenePlan.id];
                }
                const draft = draftById.get(scenePlan.id);
                const leftDraft = draftById.get(leftPlan.id);
                const rightDraft = draftById.get(rightPlan.id);
                if (!draft || !leftDraft || !rightDraft) {
                  throw new Error(`连接场景缺少左右参考图：${scenePlan.name}`);
                }
                params.onProgress?.(`${scenePlan.name} 的左右主场景已就绪，立即开始生成连接场景。`);
                const leftScene = attachPreparedSceneImage(leftDraft.scene, leftImage);
                const rightScene = attachPreparedSceneImage(rightDraft.scene, rightImage);
                const startedAt = Date.now();
                try {
                  const image = await runRuntimeRegionTaskBatch({
                    stage: "连接场景",
                    onProgress: params.onProgress,
                    tasks: [{
                      key: scenePlan.id,
                      run: async (attempt) => {
                        const imageScene = createRuntimeRegionImageScene(draft.scene, scenePlan, params.plan.scenes, params.creatorImageMode);
                        let image = await generateSceneImage({
                          creatorImageMode: params.creatorImageMode,
                          scene: imageScene,
                          settings: { ...params.settings, imageGenerationMode: "contextual" },
                          activeScenario,
                          sceneHistory: [leftScene, rightScene],
                          connectorReferences: [
                            { sceneId: leftScene.id, description: leftPlan.painterPlaceDescription },
                            { sceneId: rightScene.id, description: rightPlan.painterPlaceDescription },
                          ],
                          gameSeed: gameSeed + scenePlan.index + (attempt - 1) * 1009,
                          reason: "initial",
                          imageIndex: 0,
                          panoramaReferenceMode: "text",
                          panoramaReferenceDepth: 0,
                        });
                        collectProviderTrace(image);
                        return image;
                      },
                    }],
                  }).then((results) => results.get(scenePlan.id)!);
                  collectProviderTrace(image);
                  prepared[scenePlan.id] = image;
                  assets.images = { ...assets.images, [scenePlan.id]: image };
                  saveAssets();
                  return image;
                } finally {
                  generationTimings.push({
                    phase: "scene-image",
                    key: scenePlan.id,
                    startedAt,
                    finishedAt: Date.now(),
                  });
                }
              },
            };
          }),
      });

      // Each A/C/E package waits only for its own panorama and the designs of
      // characters that actually appear there.
      startInitialMainCharacterPackages(prepared, preparedImagePromises, draftById);

      const locateNavigation = async (scenePlan: RuntimeRegionPlanV6["scenes"][number]) => {
        const draft = draftById.get(scenePlan.id);
        const image = await preparedImagePromises.get(scenePlan.id);
        if (!draft || !image) throw new Error(`路线定位缺少场景：${scenePlan.name}`);
        const sourceLocation = draft.location;
        const destinations = [
          params.plan.scenes[scenePlan.index - 1],
          params.plan.scenes[scenePlan.index + 1],
        ]
          .filter(Boolean)
          .map((neighbor) => draftById.get(neighbor.id)?.location)
          .filter(Boolean) as ScenarioPresetLocation[];
        const scene = attachPreparedSceneImage(draft.scene, image);
        // Also fires for images restored from the creation checkpoint.
        if (isFastProgressive) params.onPanoramaReady?.(scenePlan.index, scene);
        const request = (targets: ScenarioPresetLocation[], key: string) =>
          runRuntimeRegionTaskBatch({
            stage: "路线热点定位",
            onProgress: params.onProgress,
            tasks: [{
              key,
              run: () => placeOpeningHotspots({
                scene,
                settings: {
                  ...params.settings,
                  textModel: params.settings.textModel === "gpt-5.6-terra"
                    ? "gpt-5.6-sol"
                    : params.settings.textModel,
                },
                activeScenario,
                imageUrl: image.url,
                sourceLocation,
                destinations: targets,
              }),
            }],
          }).then((results) => results.get(key) || []);
        const startedAt = Date.now();
        try {
          const placements = await request(destinations, scenePlan.id);
          collectProviderTrace(placements);
          const found = new Map(placements.map((placement) => [placement.destinationLocationId, placement]));
          const missing = destinations.filter((destination) => !found.has(destination.id));
          if (missing.length) {
            const focused = await Promise.allSettled(
              missing.map((destination) => request([destination], `${scenePlan.id}->${destination.id}`)),
            );
            focused.forEach((result) => {
              if (result.status === "fulfilled") {
                collectProviderTrace(result.value);
                result.value.forEach((placement) => found.set(placement.destinationLocationId, placement));
              }
            });
          }
          const unresolved = destinations.filter((destination) => !found.has(destination.id));
          if (unresolved.length) {
            throw new Error(
              `${sourceLocation.name} 全景中没有识别到通往 ${unresolved.map((item) => item.name).join("、")} 的可验证入口。`,
            );
          }
          return [...found.values()];
        } finally {
          generationTimings.push({
            phase: "route-placement",
            key: scenePlan.id,
            startedAt,
            finishedAt: Date.now(),
          });
        }
      };
      const navigationPlacementPromises = new Map(
        params.plan.scenes.map((scenePlan) => [scenePlan.id, locateNavigation(scenePlan)]),
      );

      const rootPlan = params.plan.scenes[0];
      const entryReturnPlacementPromise = preparedImagePromises.get(rootPlan.id)!.then(async (image) => {
        const draft = draftById.get(rootPlan.id);
        if (!draft) throw new Error("新区入口缺少场景草稿。");
        const startedAt = Date.now();
        try {
          const placement = await runRuntimeRegionTaskBatch({
            stage: "新区返回路线定位",
            onProgress: params.onProgress,
            tasks: [{
              key: rootPlan.id,
              run: () => placeReturnHotspot({
                currentScene: attachPreparedSceneImage(draft.scene, image),
                settings: params.settings,
                activeScenario,
                imageDataUrl: image.url,
                transitionReferenceImage: params.transitionReferenceImage,
              }),
            }],
          }).then((results) => results.get(rootPlan.id));
          if (!placement) {
            throw new Error(`${rootPlan.name} 全景中没有识别到可验证的返回入口。`);
          }
          collectProviderTrace(placement);
            return placement;
          } finally {
            generationTimings.push({
              phase: "route-placement",
              key: `${rootPlan.id}:source-return`,
              startedAt,
              finishedAt: Date.now(),
            });
          }
        });
      void entryReturnPlacementPromise.then(async (placement) => {
        if (!isFastProgressive || !params.onRootSceneReady || !placement) return;
        const draft = draftById.get(rootPlan.id);
        const image = prepared[rootPlan.id];
        if (!draft || !image) return;
        const returnHotspotId = `${draft.scene.id}_return_to_${params.sourceScene.id}`;
        const returnHotspot: SceneHotspot = {
          id: returnHotspotId,
          type: "return",
          label: `返回 ${params.sourceScene.title}`,
          content: `从这里返回「${params.sourceScene.title}」。`,
          x: clampUnit(placement.x, 0.5),
          y: clampUnit(placement.y, 0.56),
          yaw: placement.yaw,
          pitch: placement.pitch,
          width: Math.max(0.04, Math.min(0.28, placement.width || 0.12)),
          height: Math.max(0.05, Math.min(0.32, placement.height || 0.16)),
          bounds: placement.bounds,
          visible: true,
          targetSceneId: params.sourceScene.id,
          targetLocationKey: params.sourceScene.locationKey,
          pairedHotspotId: params.sourceHotspotId,
          baseImageId: image.id,
          createdByAction: RUNTIME_REGION_SOURCE,
          createdAt: Date.now(),
          expandedByDefault: false,
        };
        const baseRoot = attachPreparedSceneImage(draft.scene, image);
        const provisionalRootScene: SceneSnapshot = {
          ...baseRoot,
          parentSceneId: params.sourceScene.id,
          sceneTags: Array.from(new Set([...(baseRoot.sceneTags || []), "heavy_interaction", "runtime_region"])),
          hotspots: [returnHotspot, ...(baseRoot.hotspots || []).filter((h) => h.id !== returnHotspotId)],
          state: {
            ...baseRoot.state,
            flags: {
              ...(baseRoot.state?.flags || {}),
              presetRegionId: params.plan.id,
              presetRegionName: params.plan.name,
              runtimeRegionContractVersion: 6,
              runtimeRegionFastProgressive: true,
              runtimeRegionIndex: 0,
              runtimeRegionRole: rootPlan.role,
              ...(rootPlan.lightMode ? { lightMode: rootPlan.lightMode } : {}),
              ...(rootPlan.fixedLight ? { fixedLight: rootPlan.fixedLight } : {}),
              mapSpaceId: params.mapContext?.mapSpaceId || ROOT_MAP_SPACE_ID,
              mapSpaceName:
                params.mapContext?.childSpaceName ||
                params.mapContext?.layerName ||
                layerNumber(params.mapContext?.layer ?? 0),
              mapSpacePlacementMode: params.mapContext?.placementMode || "adjacent",
              mapPortalDirection: params.mapContext?.portalDirection,
            },
          },
        };
        const rootMapNode: SceneMapNode = {
          locationKey: provisionalRootScene.locationKey,
          sceneId: provisionalRootScene.id,
          regionId: params.plan.id,
          x: Number((rootPlan.mapX * 4).toFixed(2)),
          y: Number((rootPlan.mapY * 4).toFixed(2)),
          z: 0,
          visits: 0,
          visitState: "unvisited",
        };
        params.onProgress?.(
          `「${params.plan.name}」首景「${rootPlan.name}」已开门，现在就能走进去逛！其余地点与 3D 地图正在后台补齐…`,
        );
        try {
          await params.onRootSceneReady({
            region,
            rootScene: provisionalRootScene,
            rootMapNode,
            sourceReturnHotspotId: returnHotspotId,
            worldCharacters: params.worldCharacters,
          });
        } catch (err) {
          console.warn("[runtime-region:root-ready]", err);
        }
      }).catch(() => undefined);

      await Promise.all(preparedImagePromises.values());
      const navigationEntries = await Promise.all(
        [...navigationPlacementPromises.entries()].map(async ([id, promise]) => [id, await promise] as const),
      );
      return {
        imagesByLocationId: prepared,
        navigationPlacementsByLocationId: Object.fromEntries(navigationEntries),
        entryReturnPlacement: await entryReturnPlacementPromise,
      };
    },
    onProgress: (progress) => params.onProgress?.(progress.message),
    });
  } catch (error) {
    if (error && typeof error === "object") {
      attachProviderRequestTrace(
        error,
        [...providerTraceById.values()].sort((a, b) => a.queueStartedAt - b.queueStartedAt),
      );
    }
    throw error;
  }

  const regionOpening = selectRuntimeRegionOpening(generated.openingScene, params.plan);
  const generatedScenes = regionOpening.scenes;
  if (generatedScenes.length !== params.plan.size) {
    throw new Error(`新区需要 ${params.plan.size} 个完整场景，但只成功生成 ${generatedScenes.length} 个。`);
  }
  const sceneByPlannedId = new Map(
    generatedScenes.map((scene) => [
      String((scene.state?.flags as Record<string, unknown> | undefined)?.presetLocationId || ""),
      scene,
    ]),
  );
  const orderedBaseScenes = params.plan.scenes.map((scenePlan) => {
    const scene = sceneByPlannedId.get(scenePlan.id);
    if (!scene) throw new Error(`新区缺少真实场景：${scenePlan.name}`);
    return {
      ...scene,
      sceneTags: Array.from(new Set([
        ...(scene.sceneTags || []),
        scenePlan.role === "main" ? "heavy_interaction" : "region_bridge",
        scenePlan.index === params.plan.size - 1 ? "boundary" : "runtime_region",
      ])),
      state: {
        ...scene.state,
        flags: {
          ...(scene.state?.flags || {}),
          presetRegionId: params.plan.id,
          presetRegionName: params.plan.name,
          runtimeRegionContractVersion: 6,
          ...(isFastProgressive ? { runtimeRegionFastProgressive: true } : {}),
          runtimeRegionIndex: scenePlan.index,
          runtimeRegionRole: scenePlan.role,
          runtimeRegionInitialCharacterPackage: scenePlan.initialCharacterPackage,
          runtimeRegionDeferredCharacterPackage: !scenePlan.initialCharacterPackage,
          runtimeRegionBoundary: scenePlan.index === params.plan.size - 1,
          ...(scenePlan.lightMode ? { lightMode: scenePlan.lightMode } : {}),
          ...(scenePlan.fixedLight ? { fixedLight: scenePlan.fixedLight } : {}),
          mapSpaceId: params.mapContext?.mapSpaceId || ROOT_MAP_SPACE_ID,
          mapSpaceName: params.mapContext?.childSpaceName || params.mapContext?.layerName || layerNumber(params.mapContext?.layer ?? 0),
          mapSpacePlacementMode: params.mapContext?.placementMode || "adjacent",
          mapPortalDirection: params.mapContext?.portalDirection,
        },
      },
    } satisfies SceneSnapshot;
  });
  assertRuntimeRegionLinearConnections(orderedBaseScenes, regionOpening.mapEdges);

  const characterDesigns = [...(await characterDesignsPromise).values()];
  const designedProfiles = (runtimeScenario.characterProfiles || []).map((profile) => {
    const generatedDesign = characterDesigns.find((entry) => entry.profile.id === profile.id)?.design;
    if (!generatedDesign) return profile;
    return {
      ...profile,
      referenceImages: [generatedDesign.referenceImage, ...(profile.referenceImages || [])].slice(0, 8),
    } satisfies ScenarioCharacterProfile;
  });
  const designedScenario = { ...runtimeScenario, characterProfiles: designedProfiles };
  let nextWorldCharacters = { ...(generated.openingScene.worldCharacters || params.worldCharacters) };
  for (const entry of characterDesigns) {
    const existingEntry = Object.entries(nextWorldCharacters).find(
      ([key, character]) =>
        key === entry.profile.id ||
        character.profileId === entry.profile.id ||
        character.name === entry.profile.name,
    );
    const existing = existingEntry?.[1];
    if (!existing) throw new Error(`新人物没有进入世界人物表：${entry.profile.name}`);
    nextWorldCharacters[existingEntry![0]] = {
      ...existing,
      followPortrait:
        existing.followPortrait ||
        (entry.design.referenceImage.cutoutImage || entry.design.referenceImage.image
          ? {
              src: entry.design.referenceImage.cutoutImage || entry.design.referenceImage.image,
              portraitId: entry.design.referenceImage.id,
              profileId: entry.profile.id,
              label: "人物设计图",
            }
          : undefined),
      artProfile: {
        ...(existing.artProfile || {}),
        visualPrompt: entry.profile.visualPrompt,
        selectedReferenceId: entry.design.referenceImage.id,
        references: [
          {
            ...entry.design.referenceImage,
            label: "人物设计图",
            prompt: entry.design.prompt,
          },
          ...(existing.artProfile?.references || []),
        ].slice(0, 8),
        updatedAt: Date.now(),
      },
      updatedAt: Date.now(),
    };
  }

  params.onProgress?.(params.plan.characters.length
    ? isFastProgressive
      ? "空场景与人物立绘已就绪，正在整理入口与 3D 地图。"
      : "空场景和人物设计图已就绪，正在并行生成人物母图和裁切贴片。"
    : "空场景已就绪，正在整理入口与地图。");
  const packagedScenes = await Promise.all(orderedBaseScenes.map(async (scene) => {
    const plannedId = String((scene.state?.flags as Record<string, unknown> | undefined)?.presetLocationId || "");
    // 首轮人物包已在 A/C/E 母图完成后启动；这里不再重复生成。
    const requiredStates = undefined as typeof requiredCharacterStatesByLocationId[string] | undefined;
    if (!requiredStates?.length) return { scene, worldCharacters: null as Record<string, WorldCharacterState> | null };
    const startedAt = Date.now();
    try {
      const taskKey = plannedId || scene.id;
      const result = (await runRuntimeRegionTaskBatch({
        stage: "character-state-package",
        onProgress: params.onProgress,
        tasks: [{
          key: taskKey,
          run: async () => {
            const result = await generateCharacterStatePackage({
              currentScene: scene,
              sceneHistory: orderedBaseScenes.filter((candidate) => candidate.id !== scene.id),
              settings: params.settings,
              activeScenario: designedScenario,
              statusValues: params.statusValues,
              worldCharacters: nextWorldCharacters,
              requiredCharacterStates: requiredStates,
              baseImageUrl: getActiveImageUrl(scene),
              directorEventType: "first_enter_scene",
            });
            const applied = applyCharacterPackageToOpeningScene({
              scene,
              result,
              worldCharacters: nextWorldCharacters,
              characterProfiles: params.scenario.characterProfiles,
            });
            const readyIds = new Set(
              (applied.scene.hotspots || [])
                .filter((hotspot) => hotspot.type === "visual_patch" && hotspot.patchImageUrl && hotspot.patchTextureRect)
                .map((hotspot) => hotspot.characterStateId),
            );
            const missing = requiredStates.filter((state) => !readyIds.has(state.id));
            if (missing.length) {
              throw new Error(`${scene.title} 缺少人物贴片：${missing.map((state) => state.characterName).join("、")}`);
            }
            return result;
          },
        }],
      })).get(taskKey);
      if (!result) throw new Error(`${scene.title} state package returned no result`);
      const applied = applyCharacterPackageToOpeningScene({
        scene,
        result,
        worldCharacters: nextWorldCharacters,
        characterProfiles: params.scenario.characterProfiles,
      });
      const readyIds = new Set(
        (applied.scene.hotspots || [])
        .filter((hotspot) => hotspot.type === "visual_patch" && hotspot.patchImageUrl && hotspot.patchTextureRect)
        .map((hotspot) => hotspot.characterStateId),
    );
      const missing = requiredStates.filter((state) => !readyIds.has(state.id));
      if (missing.length) {
        throw new Error(`${scene.title} 缺少人物贴片：${missing.map((state) => state.characterName).join("、")}`);
      }
      return applied;
    } finally {
      generationTimings.push({
        phase: "character-state-package",
        key: plannedId || scene.id,
        startedAt,
        finishedAt: Date.now(),
      });
    }
  }));
  const initialMainCharacterPackages = initialMainCharacterPackagesPromise
    ? await initialMainCharacterPackagesPromise
    : [];
  let scenesById = Object.fromEntries(packagedScenes.map((entry) => [entry.scene.id, entry.scene]));
  const sceneIdByPlannedId = new Map(
    orderedBaseScenes.map((scene) => [
      String((scene.state?.flags as Record<string, unknown> | undefined)?.presetLocationId || ""),
      scene.id,
    ]),
  );
  for (const entry of initialMainCharacterPackages) {
    const sceneId = sceneIdByPlannedId.get(entry.scenePlanId);
    const scene = sceneId ? scenesById[sceneId] : undefined;
    if (!scene) throw new Error(`人物贴包缺少相应场景：${entry.scenePlanId}`);
    const applied = applyCharacterPackageToOpeningScene({
      scene,
      result: entry.result,
      worldCharacters: nextWorldCharacters,
      characterProfiles: params.scenario.characterProfiles,
    });
    const requiredStates = requiredCharacterStatesByLocationId[entry.scenePlanId] || [];
    const readyIds = new Set(
      (applied.scene.hotspots || [])
        .filter((hotspot) => hotspot.type === "visual_patch" && hotspot.patchImageUrl && hotspot.patchTextureRect)
        .map((hotspot) => hotspot.characterStateId),
    );
    const missing = requiredStates.filter((state) => !readyIds.has(state.id));
    if (missing.length) {
      throw new Error(`${scene.title} 缺少人物贴片：${missing.map((state) => state.characterName).join("、")}`);
    }
    scenesById[scene.id] = applied.scene;
    nextWorldCharacters = { ...nextWorldCharacters, ...entry.worldCharacters, ...applied.worldCharacters };
  }

  const scheduled = materializeRuntimeRegionCharacterSchedules({
    plan: params.plan,
    scenesById,
    worldCharacters: nextWorldCharacters,
    previousWorldCharacters: params.worldCharacters,
    totalMinutes: normalizeWorldRuntime(params.worldState.runtime).totalMinutes,
  });
  scenesById = scheduled.scenesById;
  nextWorldCharacters = scheduled.worldCharacters;
  const orderedScenes = params.plan.scenes.map((scenePlan) => {
    const scene = Object.values(scenesById).find(
      (candidate) => (candidate.state?.flags as Record<string, unknown> | undefined)?.presetLocationId === scenePlan.id,
    );
    if (!scene) throw new Error(`新区提交前缺少场景：${scenePlan.name}`);
    return scene;
  });
  assertRuntimeRegionLinearConnections(orderedScenes, regionOpening.mapEdges);
  const orderedSceneIds = new Set(orderedScenes.map((scene) => scene.id));
  for (const node of regionOpening.mapNodes) {
    if (!orderedSceneIds.has(node.sceneId)) {
      throw new Error(`新区地图节点没有可进入的正式场景：${node.locationKey || node.sceneId}。`);
    }
  }
  const rootScene = orderedScenes[0];
  const sourceReturnHotspot = (rootScene.hotspots || []).find(
    (hotspot) => hotspot.type === "return" && hotspot.pairedHotspotId === params.sourceHotspotId,
  );
  if (!sourceReturnHotspot) throw new Error("新区入口缺少返回上一区域的双向连接。");
  let mapImage: Awaited<ReturnType<typeof generateRuntimeRegionMapImage>> | null = null;
  try {
    mapImage = await mapImagePromise;
  } catch (mapErr) {
    if (!isFastProgressive) throw mapErr;
    console.warn("[runtime-region:fast-map-fallback] map tile failed; keeping generated scenes", mapErr);
  }
  await checkpointWrite;
  const illustratedMapTile = mapImage
    ? createRuntimeRegionIllustratedMapTile({
        plan: params.plan,
        scenes: orderedScenes,
        mapContext: params.mapContext,
        mapImage,
      })
    : undefined;

  return {
    region,
    scenario: designedScenario,
    scenesById,
    sceneOrder: orderedScenes.map((scene) => scene.id),
    mapNodes: regionOpening.mapNodes.map((node) => ({
      ...node,
      regionId: params.plan.id,
      visits: 0,
      visitState: "unvisited",
    })),
    mapEdges: regionOpening.mapEdges,
    rootSceneId: rootScene.id,
    sourceReturnHotspotId: sourceReturnHotspot.id,
    worldCharacters: nextWorldCharacters,
    illustratedMapTile,
    generationTimings,
    providerTrace: [...providerTraceById.values()].sort((a, b) => a.queueStartedAt - b.queueStartedAt),
  };
}

export async function generateRuntimeRegionPackage(
  params: GenerateRuntimeRegionPackageParams,
): Promise<RuntimeRegionPackage> {
  if (params.plan.version === 6) {
    return generateRuntimeRegionPackageV6({ ...params, plan: params.plan });
  }
  const { region, runtimeScenario } = buildRuntimeRegionScenario(params.plan, params.scenario);
  const requiredCharacterStatesByLocationId = buildRequiredCharacterStatesByLocationId(params.plan);
  const requiredStatePackageCount = Object.keys(requiredCharacterStatesByLocationId).length;
  params.onProgress?.(
    `AI 已填完区域内容和人物全天作息，正在生成五个场景及 ${requiredStatePackageCount} 个人物动作状态包。`,
  );
  const generated = await generateOpeningWorldPackage({
    scenario: runtimeScenario,
    settings: params.settings,
    scope: "all",
    regionId: params.plan.id,
    initialStatusValues: params.statusValues,
    initialWorldCharacters: params.worldCharacters,
    entryContext: {
      sourceScene: params.sourceScene,
      sourceHotspotId: params.sourceHotspotId,
      transitionReferenceImage: params.transitionReferenceImage,
    },
    requireSingleConnectedComponent: true,
    requiredCharacterStatesByLocationId,
    createMarkedPanorama:
      typeof window === "undefined" ? (imageUrl) => loadImageAsDataUrl(imageUrl) : undefined,
    onProgress: (progress) => params.onProgress?.(progress.message),
  });
  const regionOpening = selectRuntimeRegionOpening(generated.openingScene, params.plan);
  const generatedScenes = regionOpening.scenes;
  if (generatedScenes.length !== 5) {
    throw new Error(`区域合同要求 5 个完整场景，但本次只成功生成 ${generatedScenes.length} 个。`);
  }
  if (
    generated.report.statePackageCount !== requiredStatePackageCount ||
    generated.report.statePackageFailures.length
  ) {
    throw new Error(
      `区域人物动作状态包生成不完整（需要 ${requiredStatePackageCount}，成功 ${generated.report.statePackageCount}）：${generated.report.statePackageFailures.join("；") || "缺少状态包"}`,
    );
  }
  const bySlot = new Map<RuntimeRegionSceneSlot, SceneSnapshot>();
  for (const scene of generatedScenes) {
    const slot = sceneSlot(scene);
    if (slot) bySlot.set(slot, addRuntimeSceneFlags(scene, params.plan, slot));
  }
  const hubBase = bySlot.get("hub");
  const characterScene = bySlot.get("character");
  const gatheringBase = bySlot.get("gathering");
  const workshopBase = bySlot.get("workshop");
  const boundary = bySlot.get("boundary");
  if (!hubBase || !characterScene || !gatheringBase || !workshopBase || !boundary) {
    throw new Error("生成结果没有通过五场景槽位校验。");
  }
  assertRuntimeRegionConnections(bySlot, regionOpening.mapEdges);

  const pickupItems: LightSceneRegistryPickupItem[] = params.plan.resources.map((resource) => ({
    id: resource.id,
    name: resource.name,
    description: resource.description,
    itemType: "common",
    rarity: resource.rarity,
    pickupMode: "allowed",
    quantity: 1,
    placementHint: "放在前景可触及的地面、台面或植物旁，不要悬空。",
  }));
  const createdEcology = createSceneResourceEcology({
    scene: gatheringBase,
    pickupItems,
    scenes: {},
    totalMinutes: params.worldState.runtime.totalMinutes,
  });
  if (
    !createdEcology ||
    createdEcology.pool.length !== 8 ||
    createdEcology.currentBatch.length < 3 ||
    createdEcology.currentBatch.length > 4
  ) {
    throw new Error("区域资源生态没有通过 8 种候选、每日 3-4 种可见的校验。");
  }
  const visibleResources = createdEcology.currentBatch.flatMap((entry) => {
    const definition = createdEcology.pool.find((item) => item.id === entry.resourceId);
    return definition ? [{ entry, definition }] : [];
  });
  const rest = functionSkin(params.plan, "hub", "rest");
  const storage = functionSkin(params.plan, "hub", "shared_storage");
  const generatedWorldCharacters = generated.openingScene.worldCharacters || params.worldCharacters;
  const objectVisualsPromise = generateRuntimeRegionObjectVisuals({
    jobs: [
      { id: rest.id, name: rest.name, description: rest.description, kind: "fixed", scene: hubBase },
      { id: storage.id, name: storage.name, description: storage.description, kind: "fixed", scene: hubBase },
      ...createdEcology.pool.map((resource) => ({
        id: resource.id,
        name: resource.name,
        description: resource.description || "",
        kind: "resource" as const,
        scene: gatheringBase,
      })),
    ],
    settings: params.settings,
    scenario: runtimeScenario,
    worldState: params.worldState,
    worldCharacters: generatedWorldCharacters,
    existingScenes: params.existingScenes,
  });
  const hubPlacementsPromise = locateSceneContents({
    scene: hubBase,
    sourceScene: params.sourceScene,
    scenario: runtimeScenario,
    settings: params.settings,
    transitionReferenceImage: params.transitionReferenceImage,
    worldCharacters: generatedWorldCharacters,
    blueprint: {
      title: hubBase.title,
      imagePrompt: hubBase.imagePrompt,
      fixedObjects: [
        { id: rest.id, name: rest.name, description: rest.description, entityKind: "item", objectClass: "fixed", interactionMode: "use", gameplayFunction: "rest" },
        { id: storage.id, name: storage.name, description: storage.description, entityKind: "mechanism", objectClass: "fixed", interactionMode: "use", gameplayFunction: "shared_storage" },
      ],
    },
  });
  const gatheringPlacementsPromise = locateSceneContents({
    scene: gatheringBase,
    sourceScene: hubBase,
    scenario: runtimeScenario,
    settings: params.settings,
    worldCharacters: generatedWorldCharacters,
    blueprint: {
      title: gatheringBase.title,
      imagePrompt: gatheringBase.imagePrompt,
      fixedObjects: [],
    },
    pickupItems: visibleResources.map(({ entry, definition }) => ({
      id: definition.id,
      name: definition.name,
      description: definition.description,
      itemType: definition.itemType,
      rarity: definition.localRarity,
      pickupMode: "allowed",
      quantity: entry.quantity,
      placementHint: definition.placementHint,
    })),
  });

  params.onProgress?.("五张全景图和人物状态包已生成，正在生成固定物精细图和全部 8 种资源透明立绘，并定位本日 3～4 种资源。");
  const [hubPlacements, gatheringPlacements, objectVisuals] = await Promise.all([
    hubPlacementsPromise,
    gatheringPlacementsPromise,
    objectVisualsPromise,
  ]);
  const ecology = {
    ...createdEcology,
    pool: createdEcology.pool.map((definition) => {
      const visual = objectVisuals.get(definition.id);
      if (!visual?.cutoutImage) throw new Error(`区域资源透明立绘缺失：${definition.name}`);
      return {
        ...definition,
        focusImageUrl: visual.image,
        focusCutoutImageUrl: visual.cutoutImage,
      };
    }),
  };

  const restHotspot = createFixedHotspot({
    scene: hubBase,
    skin: rest,
    placement: placementFor(hubPlacements, rest.id, rest.name, { x: 0.2, y: 0.66, width: 0.13, height: 0.14 }),
    visual: objectVisuals.get(rest.id),
  });
  const storageHotspot = createFixedHotspot({
    scene: hubBase,
    skin: storage,
    placement: placementFor(hubPlacements, storage.id, storage.name, { x: 0.78, y: 0.66, width: 0.13, height: 0.14 }),
    visual: objectVisuals.get(storage.id),
  });
  const resourceFallbacks = [
    { x: 0.16, y: 0.56, width: 0.08, height: 0.1 },
    { x: 0.38, y: 0.61, width: 0.08, height: 0.1 },
    { x: 0.61, y: 0.58, width: 0.08, height: 0.1 },
    { x: 0.84, y: 0.62, width: 0.08, height: 0.1 },
  ];
  const resourceHotspots = visibleResources.map(({ entry, definition }, index): SceneHotspot => {
    const visual = objectVisuals.get(definition.id);
    const placement = placementFor(
      gatheringPlacements,
      definition.id,
      definition.name,
      resourceFallbacks[index] || resourceFallbacks[0],
    );
    return {
      id: `${gatheringBase.id}_resource_seed_${entry.id}`,
      type: "note",
      label: definition.name,
      content: definition.description || `${definition.name}就在这里。`,
      x: placement.x,
      y: placement.y,
      yaw: placement.yaw,
      pitch: placement.pitch,
      width: placement.width,
      height: placement.height,
      bounds: placement.bounds,
      visible: true,
      entityKind: "item",
      entityName: definition.name,
      objectClass: "independent",
      interactionMode: "inspect",
      pickupMode: "allowed",
      pickupItemId: definition.id,
      pickupItemName: definition.name,
      pickupItemType: definition.itemType,
      pickupQuantity: entry.quantity,
      pickupDescription: definition.description,
      pickupRemoveHotspot: true,
      focusImageUrl: visual?.image,
      focusCutoutImageUrl: visual?.cutoutImage,
      focusCutoutMeta: visual?.cutoutMeta,
      focusVisualStatus: "ready",
      focusVisualMessage: "区域资源透明立绘已预生成。",
      focusVisualKind: "object",
      focusDisplayMode: "inspect-object",
      sourceSceneId: gatheringBase.id,
      baseImageId: gatheringBase.activeImageId,
      createdByAction: RUNTIME_REGION_SOURCE,
      createdAt: Date.now(),
      expandedByDefault: false,
    };
  });
  let hub: SceneSnapshot = {
    ...hubBase,
    hotspots: [
      ...(hubBase.hotspots || []),
      restHotspot,
      storageHotspot,
    ],
    objects: [
      ...(hubBase.objects || []),
      hotspotObject(restHotspot),
      hotspotObject(storageHotspot),
    ],
  };
  const gathering = bindSceneResourceEcology(
    {
      ...gatheringBase,
      hotspots: [...(gatheringBase.hotspots || []), ...resourceHotspots],
    },
    ecology,
  );

  let nextWorldCharacters = generated.openingScene.worldCharacters || params.worldCharacters;
  let finalScenes = [hub, characterScene, gathering, workshopBase, boundary];
  let scenesById = Object.fromEntries(finalScenes.map((scene) => [scene.id, scene]));
  const scheduled = materializeRuntimeRegionCharacterSchedules({
    plan: params.plan,
    scenesById,
    worldCharacters: nextWorldCharacters,
    totalMinutes: normalizeWorldRuntime(params.worldState.runtime).totalMinutes,
  });
  nextWorldCharacters = scheduled.worldCharacters;
  scenesById = scheduled.scenesById;
  const presence = applyMechanicalScenePresence({
    scene: scenesById[hub.id],
    worldCharacters: nextWorldCharacters,
    worldState: params.worldState,
  });
  scenesById = { ...scenesById, [hub.id]: presence.scene };
  nextWorldCharacters = presence.worldCharacters;
  finalScenes = finalScenes.map((scene) => scenesById[scene.id]);
  const sourceReturnHotspot = (scenesById[hub.id]?.hotspots || []).find(
    (hotspot) => hotspot.type === "return" && hotspot.pairedHotspotId === params.sourceHotspotId,
  );
  if (!sourceReturnHotspot) {
    throw new Error("新区域入口没有通过返回上一区域的双向连接校验。");
  }
  return {
    region,
    scenario: generated.scenario,
    scenesById,
    sceneOrder: finalScenes.map((scene) => scene.id),
    mapNodes: regionOpening.mapNodes.map((node) => ({
      ...node,
      regionId: params.plan.id,
      visits: 0,
      visitState: "unvisited",
    })),
    mapEdges: regionOpening.mapEdges,
    rootSceneId: hub.id,
    sourceReturnHotspotId: sourceReturnHotspot.id,
    worldCharacters: nextWorldCharacters,
  };
}
