import type {
  SceneHotspot,
  SceneImageVariant,
  SceneMapEdge,
  SceneSnapshot,
  WorldCharacterState,
} from "../types/game";
import { ensureCharacterLocationAssignments } from "./presetLocationBlueprint";
import {
  RUNTIME_REGION_CONNECTION_SLOTS,
  RUNTIME_REGION_SOURCE,
  type RuntimeRegionSceneSlot,
} from "./runtimeRegionPlan";

export type WorldSaveRepairResult<T> = {
  data: T;
  changed: boolean;
};

type RepairableWorldSaveSession = {
  scenesById?: Record<string, SceneSnapshot> | null;
  sceneMapEdges?: SceneMapEdge[] | null;
  worldCharacters?: Record<string, WorldCharacterState> | null;
};

function cleanText(value: unknown, maxLength = 1000) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function runtimeRegionSceneSlot(scene: SceneSnapshot): RuntimeRegionSceneSlot | null {
  const locationId = cleanText(scene.state?.flags?.presetLocationId, 160);
  if (locationId.endsWith("_hub")) return "hub";
  if (locationId.endsWith("_character")) return "character";
  if (locationId.endsWith("_gathering")) return "gathering";
  if (locationId.endsWith("_workshop")) return "workshop";
  if (locationId.endsWith("_boundary")) return "boundary";
  return null;
}

const runtimeConnectionFallbacks: Record<
  string,
  { forward: { x: number; y: number }; reverse: { x: number; y: number } }
> = {
  "hub->character": { forward: { x: 0.82, y: 0.52 }, reverse: { x: 0.12, y: 0.63 } },
  "hub->gathering": { forward: { x: 0.7, y: 0.62 }, reverse: { x: 0.27, y: 0.6 } },
  "gathering->workshop": { forward: { x: 0.76, y: 0.44 }, reverse: { x: 0.18, y: 0.48 } },
  "workshop->boundary": { forward: { x: 0.54, y: 0.46 }, reverse: { x: 0.25, y: 0.67 } },
};

function createRuntimeRepairHotspot(params: {
  id: string;
  source: SceneSnapshot;
  target: SceneSnapshot;
  point: { x: number; y: number };
  type: "entrance" | "return";
  pairedHotspotId: string;
}): SceneHotspot {
  const { id, source, target, point, type, pairedHotspotId } = params;
  const width = 0.18;
  const height = 0.24;
  return {
    id,
    type,
    label: `前往 ${target.title}`,
    x: point.x,
    y: point.y,
    yaw: (point.x - 0.5) * Math.PI * 2,
    pitch: Math.PI / 2 - point.y * Math.PI,
    width,
    height,
    bounds: {
      minX: Math.max(0, point.x - width / 2),
      maxX: Math.min(1, point.x + width / 2),
      minY: Math.max(0, point.y - height / 2),
      maxY: Math.min(1, point.y + height / 2),
    },
    content: `前往“${target.title}”。旧区域合同恢复时补回的相邻场景通路。`,
    targetSceneId: target.id,
    targetLocationKey: target.locationKey,
    sourceSceneId: source.id,
    createdByAction: RUNTIME_REGION_SOURCE,
    createdAt: Date.now(),
    visible: true,
    generationStatus: "ready",
    expandedByDefault: false,
    pickupMode: "none",
    pickupDisabledReason: "这是场景之间的通路，不能拾取。",
    pairedHotspotId,
  };
}

function repairRuntimeRegionConnectivity<T extends RepairableWorldSaveSession>(
  session: T,
): WorldSaveRepairResult<T> {
  const scenesById = session.scenesById || {};
  const sceneMapEdges = session.sceneMapEdges || [];
  const regionScenes = new Map<string, Map<RuntimeRegionSceneSlot, SceneSnapshot>>();
  Object.values(scenesById).forEach((scene) => {
    const regionId = cleanText(scene.state?.flags?.presetRegionId, 160);
    const slot = runtimeRegionSceneSlot(scene);
    if (!regionId.startsWith("runtime_region_") || !slot) return;
    const slots = regionScenes.get(regionId) || new Map<RuntimeRegionSceneSlot, SceneSnapshot>();
    slots.set(slot, scene);
    regionScenes.set(regionId, slots);
  });

  let changed = false;
  let nextScenes = scenesById;
  let nextEdges = sceneMapEdges;
  for (const [regionId, slots] of regionScenes) {
    if (slots.size !== 5) continue;
    for (const [fromSlot, toSlot] of RUNTIME_REGION_CONNECTION_SLOTS) {
      const fromScene = slots.get(fromSlot);
      const toScene = slots.get(toSlot);
      if (!fromScene || !toScene) continue;
      let forwardHotspot = (nextScenes[fromScene.id]?.hotspots || []).find(
        (hotspot) => hotspot.targetSceneId === toScene.id,
      );
      let reverseHotspot = (nextScenes[toScene.id]?.hotspots || []).find(
        (hotspot) => hotspot.targetSceneId === fromScene.id,
      );
      const edgeExists = nextEdges.some(
        (edge) =>
          (edge.fromSceneId === fromScene.id && edge.toSceneId === toScene.id) ||
          (edge.fromSceneId === toScene.id && edge.toSceneId === fromScene.id),
      );
      if (forwardHotspot && reverseHotspot && edgeExists) continue;

      const pairKey = `${fromSlot}->${toSlot}`;
      const fallback = runtimeConnectionFallbacks[pairKey];
      if (!fallback) continue;
      const safeRegionId = regionId.replace(/[^a-zA-Z0-9_-]+/g, "_");
      const forwardId = forwardHotspot?.id || `runtime_repair_${safeRegionId}_${fromSlot}_${toSlot}`;
      const reverseId = reverseHotspot?.id || `runtime_repair_${safeRegionId}_${toSlot}_${fromSlot}`;
      if (!forwardHotspot) {
        forwardHotspot = createRuntimeRepairHotspot({
          id: forwardId,
          source: fromScene,
          target: toScene,
          point: fallback.forward,
          type: "entrance",
          pairedHotspotId: reverseId,
        });
        if (nextScenes === scenesById) nextScenes = { ...scenesById };
        nextScenes[fromScene.id] = {
          ...nextScenes[fromScene.id],
          hotspots: [...(nextScenes[fromScene.id].hotspots || []), forwardHotspot],
        };
        changed = true;
      }
      if (!reverseHotspot) {
        reverseHotspot = createRuntimeRepairHotspot({
          id: reverseId,
          source: toScene,
          target: fromScene,
          point: fallback.reverse,
          type: "return",
          pairedHotspotId: forwardId,
        });
        if (nextScenes === scenesById) nextScenes = { ...scenesById };
        nextScenes[toScene.id] = {
          ...nextScenes[toScene.id],
          hotspots: [...(nextScenes[toScene.id].hotspots || []), reverseHotspot],
        };
        changed = true;
      }
      if (!edgeExists && forwardHotspot && reverseHotspot) {
        if (nextEdges === sceneMapEdges) nextEdges = [...sceneMapEdges];
        nextEdges.push({
          id: `runtime_repair_edge_${safeRegionId}_${fromSlot}_${toSlot}`,
          fromSceneId: fromScene.id,
          toSceneId: toScene.id,
          label: `${fromScene.title} / ${toScene.title}`,
          relation: "adjacent",
          connectionType: "path",
          sourceHotspotId: forwardHotspot.id,
          targetHotspotId: reverseHotspot.id,
          createdAt: Date.now(),
        });
        changed = true;
      }
    }
  }
  if (!changed) return { data: session, changed: false };
  return {
    data: {
      ...session,
      scenesById: nextScenes,
      sceneMapEdges: nextEdges,
    },
    changed: true,
  };
}

function repairRuntimeRegionV6Connectivity<T extends RepairableWorldSaveSession>(
  session: T,
): WorldSaveRepairResult<T> {
  const scenesById = session.scenesById || {};
  const sceneMapEdges = session.sceneMapEdges || [];
  const regions = new Map<string, Map<number, SceneSnapshot>>();

  Object.values(scenesById).forEach((scene) => {
    const flags = scene.state?.flags || {};
    const regionId = cleanText(flags.presetRegionId, 160);
    const index = Number(flags.runtimeRegionIndex);
    if (Number(flags.runtimeRegionContractVersion) !== 6 || !regionId || !Number.isInteger(index)) {
      return;
    }
    const indexedScenes = regions.get(regionId) || new Map<number, SceneSnapshot>();
    indexedScenes.set(index, scene);
    regions.set(regionId, indexedScenes);
  });

  let changed = false;
  let nextScenes = scenesById;
  let nextEdges = sceneMapEdges;
  for (const [regionId, indexedScenes] of regions) {
    const indexes = [...indexedScenes.keys()].sort((left, right) => left - right);
    for (let position = 0; position < indexes.length - 1; position += 1) {
      const fromIndex = indexes[position];
      const toIndex = indexes[position + 1];
      if (toIndex !== fromIndex + 1) continue;
      const fromScene = indexedScenes.get(fromIndex);
      const toScene = indexedScenes.get(toIndex);
      if (!fromScene || !toScene) continue;

      let forwardHotspot = (nextScenes[fromScene.id]?.hotspots || []).find(
        (hotspot) => hotspot.targetSceneId === toScene.id,
      );
      let reverseHotspot = (nextScenes[toScene.id]?.hotspots || []).find(
        (hotspot) => hotspot.targetSceneId === fromScene.id,
      );
      const edgeExists = nextEdges.some(
        (edge) =>
          (edge.fromSceneId === fromScene.id && edge.toSceneId === toScene.id) ||
          (edge.fromSceneId === toScene.id && edge.toSceneId === fromScene.id),
      );
      if (forwardHotspot && reverseHotspot && edgeExists) continue;

      const safeRegionId = regionId.replace(/[^a-zA-Z0-9_-]+/g, "_");
      const forwardId = forwardHotspot?.id || `runtime_repair_${safeRegionId}_${fromIndex}_${toIndex}`;
      const reverseId = reverseHotspot?.id || `runtime_repair_${safeRegionId}_${toIndex}_${fromIndex}`;
      if (!forwardHotspot) {
        forwardHotspot = createRuntimeRepairHotspot({
          id: forwardId,
          source: fromScene,
          target: toScene,
          point: { x: 0.82, y: 0.54 },
          type: "entrance",
          pairedHotspotId: reverseId,
        });
        if (nextScenes === scenesById) nextScenes = { ...scenesById };
        nextScenes[fromScene.id] = {
          ...nextScenes[fromScene.id],
          hotspots: [...(nextScenes[fromScene.id].hotspots || []), forwardHotspot],
        };
        changed = true;
      }
      if (!reverseHotspot) {
        reverseHotspot = createRuntimeRepairHotspot({
          id: reverseId,
          source: toScene,
          target: fromScene,
          point: { x: 0.16, y: 0.62 },
          type: "return",
          pairedHotspotId: forwardId,
        });
        if (nextScenes === scenesById) nextScenes = { ...scenesById };
        nextScenes[toScene.id] = {
          ...nextScenes[toScene.id],
          hotspots: [...(nextScenes[toScene.id].hotspots || []), reverseHotspot],
        };
        changed = true;
      }
      if (!edgeExists && forwardHotspot && reverseHotspot) {
        if (nextEdges === sceneMapEdges) nextEdges = [...sceneMapEdges];
        nextEdges.push({
          id: `runtime_repair_edge_${safeRegionId}_${fromIndex}_${toIndex}`,
          fromSceneId: fromScene.id,
          toSceneId: toScene.id,
          label: `${fromScene.title} / ${toScene.title}`,
          relation: "adjacent",
          connectionType: "path",
          sourceHotspotId: forwardHotspot.id,
          targetHotspotId: reverseHotspot.id,
          createdAt: Date.now(),
        });
        changed = true;
      }
    }
  }

  if (!changed) return { data: session, changed: false };
  return {
    data: { ...session, scenesById: nextScenes, sceneMapEdges: nextEdges },
    changed: true,
  };
}

function repairLegacyVideoDemoExpansionBoundary<T extends RepairableWorldSaveSession>(
  session: T,
): WorldSaveRepairResult<T> {
  const scenesById = session.scenesById || {};
  const scene = scenesById.video_back_forest;
  if (!scene || scene.state?.flags?.videoDemoSave !== true) {
    return { data: session, changed: false };
  }
  const tags = new Set((scene.sceneTags || []).map((tag) => String(tag).trim().toLowerCase()));
  if (
    tags.has("region_edge") &&
    tags.has("boundary") &&
    scene.state?.flags?.runtimeRegionBoundary === true &&
    scene.explorationPlan?.role === "map_edge"
  ) {
    return { data: session, changed: false };
  }
  return {
    data: {
      ...session,
      scenesById: {
        ...scenesById,
        [scene.id]: {
          ...scene,
          sceneTags: Array.from(new Set([...(scene.sceneTags || []), "region_edge", "boundary"])),
          state: {
            ...scene.state,
            flags: {
              ...(scene.state?.flags || {}),
              runtimeRegionBoundary: true,
            },
          },
          explorationPlan: {
            ...(scene.explorationPlan || {}),
            role: "map_edge",
          },
        },
      },
    },
    changed: true,
  };
}

function getPresetLocationDescription(scene: SceneSnapshot) {
  const presetObject = (scene.objects || []).find((object) =>
    Boolean(object.state?.presetLocationId),
  );
  return cleanText(presetObject?.description || scene.narrativeText, 700);
}

function createFallbackCharacterAnchor(scene: SceneSnapshot, profileId: string) {
  const existingHotspots = scene.hotspots || [];
  if (existingHotspots.some((hotspot) => hotspot.characterAnchorSlot === true)) {
    return scene;
  }
  if (
    existingHotspots.some(
      (hotspot) =>
        hotspot.entityKind === "character" ||
        Boolean(hotspot.characterId || hotspot.characterName),
    )
  ) {
    return scene;
  }

  const candidates = [
    { x: 0.5, y: 0.58 },
    { x: 0.34, y: 0.58 },
    { x: 0.66, y: 0.58 },
    { x: 0.2, y: 0.6 },
    { x: 0.8, y: 0.6 },
  ];
  const occupied = existingHotspots
    .filter((hotspot) => hotspot.visible !== false)
    .map((hotspot) => ({ x: Number(hotspot.x), y: Number(hotspot.y) }))
    .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
  const selected = candidates
    .map((candidate, index) => ({
      ...candidate,
      index,
      clearance: occupied.length
        ? Math.min(
            ...occupied.map((point) => {
              const horizontal = Math.min(
                Math.abs(candidate.x - point.x),
                1 - Math.abs(candidate.x - point.x),
              );
              return Math.hypot(horizontal, candidate.y - point.y);
            }),
          )
        : 1,
    }))
    .sort((left, right) => right.clearance - left.clearance || left.index - right.index)[0];
  const width = 0.14;
  const height = 0.24;
  const x = selected?.x ?? 0.5;
  const y = selected?.y ?? 0.58;
  const anchor: SceneHotspot = {
    id: `legacy_character_anchor_${cleanText(profileId, 80).replace(/[^a-zA-Z0-9_-]+/g, "_")}`,
    type: "note",
    label: "人物落点",
    x,
    y,
    yaw: (x - 0.5) * Math.PI * 2,
    pitch: (0.5 - y) * Math.PI,
    width,
    height,
    bounds: {
      minX: Math.max(0, x - width / 2),
      maxX: Math.min(1, x + width / 2),
      minY: Math.max(0, y - height / 2),
      maxY: Math.min(1, y + height / 2),
    },
    content: "旧存档迁移生成的可复用站立落点。",
    sourceSceneId: scene.id,
    baseImageId: scene.activeImageId,
    visible: false,
    characterAnchorSlot: true,
    characterAnchorReferenceHeightCm: 170,
    createdByAction: "legacy_world_character_location_repair",
    createdAt: scene.createdAt || 0,
  };
  return {
    ...scene,
    hotspots: [...existingHotspots, anchor],
  };
}

function repairUnassignedWorldCardCharacters<T extends RepairableWorldSaveSession>(
  session: T,
): WorldSaveRepairResult<T> {
  const scenesById = session.scenesById || {};
  const worldCharacters = session.worldCharacters || {};
  const sceneEntries = Object.entries(scenesById);
  const characterEntries = Object.entries(worldCharacters);
  if (!sceneEntries.length || !characterEntries.length) {
    return { data: session, changed: false };
  }

  const worldCardCharacters = characterEntries.filter(
    ([, character]) =>
      character.source === "world_card" &&
      Boolean(character.profileId || character.id) &&
      !character.homeSceneId &&
      !character.homeLocationKey &&
      !character.currentSceneId &&
      !character.currentLocationKey,
  );
  if (!worldCardCharacters.length) return { data: session, changed: false };

  const profileIdToCharacterId = new Map<string, string>();
  const profiles = worldCardCharacters.map(([characterId, character]) => {
    const profileId = cleanText(character.profileId || character.id, 120);
    profileIdToCharacterId.set(profileId, characterId);
    return {
      id: profileId,
      name: character.name,
      role: character.role,
      identity: character.identity,
      description: character.memory,
      personality: character.personality,
      presenceRules: character.dossierNotes,
    };
  });
  const sceneIdByLocationId = new Map<string, string>();
  const locations = sceneEntries.map(([sceneId, scene], index) => {
    const locationId = cleanText(scene.locationKey || sceneId, 120) || `scene_${index + 1}`;
    sceneIdByLocationId.set(locationId, sceneId);
    return {
      id: locationId,
      name: scene.title || scene.state?.location || `地点 ${index + 1}`,
      description: getPresetLocationDescription(scene),
      role: "other" as const,
      x: 0,
      y: 0,
      connections: [],
    };
  });
  const assignments = ensureCharacterLocationAssignments(locations, profiles).filter(
    (location) => Boolean(location.characterProfileId),
  );
  if (!assignments.length) return { data: session, changed: false };

  let changed = false;
  const nextCharacters = { ...worldCharacters };
  let nextScenes = scenesById;
  assignments.forEach((location) => {
    const profileId = cleanText(location.characterProfileId, 120);
    const characterId = profileIdToCharacterId.get(profileId);
    const sceneId = sceneIdByLocationId.get(location.id);
    const scene = sceneId ? nextScenes[sceneId] : null;
    const character = characterId ? nextCharacters[characterId] : null;
    if (!characterId || !sceneId || !scene || !character) return;
    const activityLocations = [
      {
        sceneId,
        locationKey: scene.locationKey,
        title: scene.title,
        weight: 100,
        source: "home" as const,
        updatedAt: character.updatedAt || scene.createdAt || 0,
      },
      ...(character.activityLocations || []).filter(
        (item) => item.sceneId !== sceneId && item.locationKey !== scene.locationKey,
      ),
    ].slice(0, 12);
    nextCharacters[characterId] = {
      ...character,
      homeSceneId: sceneId,
      homeLocationKey: scene.locationKey,
      activityLocations,
    };
    const anchoredScene = createFallbackCharacterAnchor(scene, profileId);
    if (anchoredScene !== scene) {
      if (nextScenes === scenesById) nextScenes = { ...scenesById };
      nextScenes[sceneId] = anchoredScene;
    }
    changed = true;
  });

  if (!changed) return { data: session, changed: false };
  return {
    data: {
      ...session,
      scenesById: nextScenes,
      worldCharacters: nextCharacters,
    },
    changed: true,
  };
}

function isFallbackImageVariant(image: SceneImageVariant | null | undefined) {
  return Boolean(
    image?.error ||
      image?.url?.startsWith("data:image/svg+xml") ||
      image?.url?.includes("Fallback/Error"),
  );
}

function getUsableImageVariants(scene: SceneSnapshot | null | undefined) {
  return (scene?.imageVariants || []).filter(
    (image) =>
      !isFallbackImageVariant(image) &&
      !image.patchOfHotspotId &&
      !image.sourceImageId &&
      !image.transient,
  );
}

function imageExplicitlyBelongsToScene(
  image: SceneImageVariant,
  scene: SceneSnapshot | null | undefined,
) {
  if (!scene) return false;
  if (image.ownerSceneId) return image.ownerSceneId === scene.id;
  if (image.ownerLocationKey) return image.ownerLocationKey === scene.locationKey;
  return false;
}

function sceneHasExplicitOwnedImage(scene: SceneSnapshot | null | undefined) {
  return getUsableImageVariants(scene).some((image) =>
    imageExplicitlyBelongsToScene(image, scene),
  );
}

function sceneHasGeneratedCore(scene: SceneSnapshot | null | undefined) {
  if (!scene) return false;
  if (sceneHasExplicitOwnedImage(scene)) return true;
  if ((scene.hotspots || []).some((hotspot) => hotspot.characterStatePackageId)) {
    return true;
  }
  if (scene.needsNewImage || scene.pendingTransitionReferenceImage?.url) return false;
  return getUsableImageVariants(scene).length > 0;
}

function recoverCompletedGeneratedScene(scene: SceneSnapshot): WorldSaveRepairResult<SceneSnapshot> {
  if (!scene.needsNewImage && !scene.pendingTransitionReferenceImage?.url) {
    return { data: scene, changed: false };
  }
  if (!sceneHasGeneratedCore(scene)) return { data: scene, changed: false };
  return {
    data: {
      ...scene,
      needsNewImage: false,
      pendingTransitionReferenceImage: undefined,
    },
    changed: true,
  };
}

function targetSceneReadyForNavigation(scene: SceneSnapshot | null | undefined) {
  if (!scene) return false;
  return sceneHasGeneratedCore(scene);
}

function sameRuntimeRegionMapPlacement(
  left: SceneHotspot["retryRuntimeRegionOptions"],
  right: SceneHotspot["retryRuntimeRegionOptions"],
) {
  const leftPlacement = left?.mapPlacement;
  const rightPlacement = right?.mapPlacement;
  if (!leftPlacement || !rightPlacement) return false;
  if (
    leftPlacement.mode !== rightPlacement.mode ||
    leftPlacement.sourceMapSpaceId !== rightPlacement.sourceMapSpaceId
  ) {
    return false;
  }
  return leftPlacement.mode === "child"
    ? leftPlacement.portalDirection === rightPlacement.portalDirection
    : leftPlacement.targetGridX === rightPlacement.targetGridX &&
        leftPlacement.targetGridY === rightPlacement.targetGridY;
}

function repairSupersededRuntimeRegionFailures(
  scene: SceneSnapshot,
): WorldSaveRepairResult<SceneSnapshot> {
  const readyEntrances = (scene.hotspots || []).filter(
    (hotspot) =>
      hotspot.type === "entrance" &&
      hotspot.generationStatus === "ready" &&
      hotspot.targetSceneId &&
      hotspot.retryRuntimeRegionOptions?.mapPlacement,
  );
  if (!readyEntrances.length) return { data: scene, changed: false };

  const removedIds = new Set(
    (scene.hotspots || [])
      .filter(
        (hotspot) =>
          hotspot.type === "entrance" &&
          hotspot.generationStatus === "failed" &&
          readyEntrances.some((ready) =>
            sameRuntimeRegionMapPlacement(
              hotspot.retryRuntimeRegionOptions,
              ready.retryRuntimeRegionOptions,
            ),
          ),
      )
      .map((hotspot) => hotspot.id),
  );
  if (!removedIds.size) return { data: scene, changed: false };
  return {
    data: {
      ...scene,
      hotspots: (scene.hotspots || []).filter((hotspot) => !removedIds.has(hotspot.id)),
      objects: (scene.objects || []).filter((object) => !removedIds.has(object.id)),
    },
    changed: true,
  };
}

function getRecoveredNavigationMessage(
  hotspot: SceneHotspot,
  targetScene: SceneSnapshot,
) {
  if (hotspot.type === "return") return "目标地点已就绪，可返回。";
  const hasLightSceneCore = Boolean(
    (targetScene.state?.world as Record<string, unknown> | undefined)?.lightSceneRegistry ||
      (targetScene.state?.world as Record<string, unknown> | undefined)?.lightSceneDirectorEvent,
  );
  return hasLightSceneCore
    ? "新地点核心内容已生成，可进入；若人物或物品补图未完成，会在后台继续补齐。"
    : "新地点已生成，可进入。";
}

function repairNavigationHotspots(
  scene: SceneSnapshot,
  scenesById: Record<string, SceneSnapshot>,
): WorldSaveRepairResult<SceneSnapshot> {
  let changed = false;
  const hotspots = (scene.hotspots || []).map((hotspot) => {
    if (
      (hotspot.type !== "entrance" && hotspot.type !== "return") ||
      hotspot.generationStatus !== "generating" ||
      !hotspot.targetSceneId
    ) {
      return hotspot;
    }
    const targetScene = scenesById[hotspot.targetSceneId];
    if (!targetSceneReadyForNavigation(targetScene)) return hotspot;
    changed = true;
    return {
      ...hotspot,
      generationStatus: "ready" as const,
      generationMessage: getRecoveredNavigationMessage(hotspot, targetScene),
    };
  });
  return changed
    ? {
        data: {
          ...scene,
          hotspots,
        },
        changed: true,
      }
    : { data: scene, changed: false };
}

export function repairWorldSaveSceneCollection(
  scenesById: Record<string, SceneSnapshot>,
): WorldSaveRepairResult<Record<string, SceneSnapshot>> {
  // The first two repairs are local. All entrances must see the completed
  // first pass, regardless of which scene was inserted first in the save.
  const ids = Object.keys(scenesById);
  let cleaned = scenesById;
  for (const id of ids) {
    const scene = scenesById[id];
    const recovered = recoverCompletedGeneratedScene(scene);
    const repaired = repairSupersededRuntimeRegionFailures(recovered.data);
    if (!recovered.changed && !repaired.changed) continue;
    if (cleaned === scenesById) cleaned = { ...scenesById };
    cleaned[id] = repaired.data;
  }
  let result = cleaned;
  for (const id of ids) {
    const repaired = repairNavigationHotspots(cleaned[id], cleaned);
    if (!repaired.changed) continue;
    if (result === cleaned) result = { ...cleaned };
    result[id] = repaired.data;
  }
  return { data: result, changed: result !== scenesById };
}

/**
 * A runtime-region request is not persisted as a live task. After a refresh
 * or a lost server connection, its pending entrance must become retryable.
 */
export function repairStaleRuntimeRegionHotspots(
  scenesById: Record<string, SceneSnapshot>,
): WorldSaveRepairResult<Record<string, SceneSnapshot>> {
  let changed = false;
  const repairedScenes = Object.fromEntries(
    Object.entries(scenesById).map(([sceneId, scene]) => {
      const hotspots = (scene.hotspots || []).map((hotspot) => {
        if (
          hotspot.type !== "entrance" ||
          hotspot.generationStatus !== "generating" ||
          hotspot.targetSceneId ||
          !hotspot.retryRuntimeRegionOptions
        ) {
          return hotspot;
        }
        changed = true;
        return {
          ...hotspot,
          generationStatus: "failed" as const,
          generationMessage: "上次新区生成没有完成，现有世界没有被修改，可以用原参数重试。",
          content: "上次新区生成没有完成，现有世界没有被修改，可以用原参数重试。",
        };
      });
      return [sceneId, hotspots === scene.hotspots ? scene : { ...scene, hotspots }];
    }),
  );
  return { data: changed ? repairedScenes : scenesById, changed };
}

export function repairWorldSaveSession<
  T extends RepairableWorldSaveSession,
>(session: T): WorldSaveRepairResult<T> {
  if (!session?.scenesById) return { data: session, changed: false };
  const repairedScenes = repairWorldSaveSceneCollection(session.scenesById);
  const sceneRepairedSession = repairedScenes.changed
    ? {
        ...session,
        scenesById: repairedScenes.data,
      }
    : session;
  const boundaryRepair = repairLegacyVideoDemoExpansionBoundary(sceneRepairedSession);
  const connectivityRepair = repairRuntimeRegionConnectivity(boundaryRepair.data);
  const v6ConnectivityRepair = repairRuntimeRegionV6Connectivity(connectivityRepair.data);
  const characterRepair = repairUnassignedWorldCardCharacters(v6ConnectivityRepair.data);
  return {
    data: characterRepair.data,
    changed:
      repairedScenes.changed ||
      boundaryRepair.changed ||
      connectivityRepair.changed ||
      v6ConnectivityRepair.changed ||
      characterRepair.changed,
  };
}
