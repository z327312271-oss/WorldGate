import type {
  LightSceneBlueprint,
  LightSceneDirectorPlan,
  LightSceneHotspotPlacement,
  LightSceneRegistryPlan,
  SceneHotspot,
  SceneObject,
  SceneSnapshot,
  WorldCharacterState,
} from "../../types/game";
import { clampPitch, clampUnit, getRegionCenter, normalizeYaw } from "./mapCoordinates";
import {
  cleanInteractionTargetName,
  createDialogueHotspot,
  getEntityInteractionContent,
  getEntityInteractionLabel,
  normalizeDialogueWorldBounds,
  normalizeInteractionMode,
  normalizeInteractiveEntityKind,
} from "./interactionTargets";
import { createWorldCharacterId } from "../../lib/worldCharacters";
import {
  createFallbackLightScenePlacement,
  isWeakLightSceneFixedObject,
  sanitizeLightSceneActionLabel,
  sanitizeLightSceneInteractionContent,
} from "./lightBlueprint";
import { normalizeSceneHotspotPickupForWorldRules } from "../../lib/scenePresence";
import { createHotspotId } from "./regionHotspots";
import { characterProfileMatchKey } from "./characterLookup";
import { normalizeGameplayRule } from "../../lib/gameplayRules";

function normalizeLightScenePlacementSelection(placement: LightSceneHotspotPlacement) {
  const width = Math.min(0.32, Math.max(0.035, Number(placement.width) || 0.12));
  const height = Math.min(0.34, Math.max(0.045, Number(placement.height) || 0.12));
  return {
    x: Math.min(1 - width, Math.max(0, clampUnit(Number(placement.x) - width / 2))),
    y: Math.min(1 - height, Math.max(0, clampUnit(Number(placement.y) - height / 2))),
    width,
    height,
    viewportWidth: 1,
    viewportHeight: 1,
  };
}

function lightScenePlacementToHotspot(params: {
  sceneId: string;
  placement: LightSceneHotspotPlacement;
  baseImageId?: string;
  registry?: LightSceneRegistryPlan | null;
}) {
  const placement = params.placement;
  if (placement.targetKind === "return") return null;
  const isCharacterPlacement =
    placement.targetKind === "fixed_character" || placement.targetKind === "mobile_character";
  const entityKind = normalizeInteractiveEntityKind(
    placement.entityKind || (isCharacterPlacement ? "character" : "item"),
  );
  const entityName = cleanInteractionTargetName(
    placement.targetName || placement.label,
    "可互动对象",
    60,
  );
  const interactionMode = normalizeInteractionMode(placement.interactionMode, entityKind);
  const selection = normalizeLightScenePlacementSelection(placement);
  const pickupMode =
    placement.targetKind === "pickup_item"
      ? placement.pickupMode === "requires_condition"
        ? "requires_condition"
        : "allowed"
      : placement.pickupMode === "allowed" || placement.pickupMode === "requires_condition"
        ? placement.pickupMode
        : "none";
  const objectClass =
    placement.objectClass === "background" ||
    placement.objectClass === "scene" ||
    placement.objectClass === "fixed" ||
    placement.objectClass === "independent"
      ? placement.objectClass
      : placement.targetKind === "pickup_item"
        ? "independent"
        : placement.targetKind === "fixed_object"
          ? "scene"
          : undefined;
  const characterRecord = (params.registry?.characters || []).find(
    (character) =>
      character.id === placement.targetId ||
      character.name === entityName ||
      character.name === placement.targetName,
  );
  if (entityKind === "character" || isCharacterPlacement) {
    const hotspot: SceneHotspot = {
      ...createDialogueHotspot({
      sceneId: params.sceneId,
      payload: {
        label: getEntityInteractionLabel("character", entityName, "dialogue"),
        characterName: entityName,
        entityKind: "character",
        entityName,
        interactionMode: "dialogue",
        initialText: placement.content || `${entityName}注意到你走近。`,
        selection,
        baseImageId: params.baseImageId,
        worldPosition: {
          yaw: placement.yaw ?? normalizeYaw((selection.x + selection.width / 2 - 0.5) * Math.PI * 2),
          pitch: placement.pitch ?? clampPitch(Math.PI / 2 - (selection.y + selection.height / 2) * Math.PI),
        },
        worldBounds: normalizeDialogueWorldBounds(placement.bounds),
        characterId:
          characterRecord?.id ||
          placement.targetId ||
          createWorldCharacterId(entityName),
        pickupMode: "none",
      },
      }),
      focusImageUrl: placement.focusImageUrl,
      focusCutoutImageUrl: placement.focusCutoutImageUrl,
      focusCutoutMeta: placement.focusCutoutMeta,
      focusVisualStatus:
        placement.focusVisualStatus ||
        (placement.focusImageUrl || placement.focusCutoutImageUrl ? "ready" : undefined),
      focusVisualMessage: placement.focusVisualMessage,
    };
    return placement.targetKind === "mobile_character"
      ? {
          ...hotspot,
          focusVisualKind: "character" as const,
          focusDisplayMode: "dialogue-bust" as const,
          objectClass: "independent" as const,
        }
      : hotspot;
  }

  const center = getRegionCenter(selection);
  const fallbackLabel =
    placement.targetKind === "pickup_item"
        ? cleanInteractionTargetName(placement.pickupItemName || entityName, entityName, 60)
        : getEntityInteractionLabel(entityKind, entityName, interactionMode);
  const actionLabel = sanitizeLightSceneActionLabel(
    placement.targetKind === "pickup_item"
      ? placement.pickupItemName || entityName
      : entityName,
    fallbackLabel,
    {
      targetKind: placement.targetKind,
      entityKind,
      interactionMode,
      pickupMode,
    },
  );
  const interactionContent = sanitizeLightSceneInteractionContent(
    placement.content,
    getEntityInteractionContent(entityKind, entityName, interactionMode),
  );
  return normalizeSceneHotspotPickupForWorldRules({
    id: createHotspotId(
      placement.targetKind === "pickup_item"
          ? "pickup"
          : "light_note",
    ),
    type: "note",
    label: actionLabel || "互动",
    x: center.x,
    y: center.y,
    yaw: placement.yaw,
    pitch: placement.pitch,
    width: center.width,
    height: center.height,
    bounds: {
      minX: clampUnit(selection.x),
      maxX: clampUnit(selection.x + selection.width),
      minY: clampUnit(selection.y),
      maxY: clampUnit(selection.y + selection.height),
      ...(placement.bounds || {}),
    },
    content: interactionContent,
    sourceSceneId: params.sceneId,
    baseImageId: params.baseImageId,
    entityKind,
    entityName,
    interactionMode,
    gameplayFunction: placement.gameplayFunction,
    gameplayRule: placement.gameplayRule,
    objectClass,
    pickupMode,
    pickupDisabledReason: placement.pickupDisabledReason,
    pickupItemId: placement.pickupItemId || placement.targetId,
    pickupItemName:
      pickupMode === "none"
        ? undefined
        : cleanInteractionTargetName(placement.pickupItemName || entityName, entityName, 80),
    pickupItemType: placement.pickupItemType,
    pickupQuantity: placement.pickupQuantity,
    pickupDescription: placement.pickupDescription || placement.content,
    pickupUsable: placement.pickupUsable,
    pickupRemoveHotspot: placement.pickupRemoveHotspot !== false,
    focusReferenceImageUrl: placement.focusReferenceImageUrl,
    focusReferenceImageSize: placement.focusReferenceImageSize,
    focusImageUrl: placement.focusImageUrl,
    focusCutoutImageUrl: placement.focusCutoutImageUrl,
    focusCutoutMeta: placement.focusCutoutMeta,
    focusVisualStatus:
      placement.focusVisualStatus ||
      (placement.focusImageUrl || placement.focusCutoutImageUrl ? "ready" : undefined),
    focusVisualMessage: placement.focusVisualMessage,
    focusVisualKind:
      placement.focusVisualKind ||
      (entityKind === "mechanism"
        ? "device"
        : entityKind === "clue"
          ? "paper"
          : "object"),
    focusDisplayMode:
      placement.focusDisplayMode ||
      (entityKind === "clue" ? "readable-panel" : "inspect-object"),
    createdByAction: `轻互动场景定位：${entityName}`,
    createdAt: Date.now(),
    expandedByDefault: false,
  });
}

export function ensureLightScenePlacementCoverage(params: {
  placements: LightSceneHotspotPlacement[];
  scene: SceneSnapshot;
  blueprint?: LightSceneBlueprint | null;
  registry?: LightSceneRegistryPlan | null;
  worldCharacters?: Record<string, WorldCharacterState>;
  directorEvent?: LightSceneDirectorPlan | null;
}) {
  const playableFixedObjects = (params.blueprint?.fixedObjects || [])
    .filter((object) => !isWeakLightSceneFixedObject(object))
    .slice(0, 2);
  const fixedCharacterKeys = new Set(
    (params.blueprint?.fixedCharacters || [])
      .flatMap((character) => [character.id, character.name])
      .map((name) => characterProfileMatchKey(name))
      .filter(Boolean),
  );
  const presentCharacterKeys = new Set(
    (params.registry?.presentCharacterIds || [])
      .map((value) => characterProfileMatchKey(value))
      .filter(Boolean),
  );
  const mobileCharacterKeys = new Set(
    [
      ...(params.registry?.characters || []),
      ...Object.values(params.worldCharacters || {}),
    ]
      .filter((character) => {
        const idKey = characterProfileMatchKey(character.id);
        const nameKey = characterProfileMatchKey(character.name);
        return (
          character.mobilityMode !== "fixed" &&
          (presentCharacterKeys.has(idKey) || presentCharacterKeys.has(nameKey))
        );
      })
      .flatMap((character) => [character.id, character.name])
      .map((value) => characterProfileMatchKey(value))
      .filter(Boolean),
  );
  const fixedObjectKeys = new Set(
    playableFixedObjects
      .map((object) => characterProfileMatchKey(object.name))
      .filter(Boolean),
  );
  const fixedObjectIds = new Set(
    playableFixedObjects
      .map((object) => String(object.id || "").trim())
      .filter(Boolean),
  );
  const pickupItemKeys = new Set(
    (params.registry?.pickupItems || [])
      .map((item) => characterProfileMatchKey(item.name))
      .filter(Boolean),
  );
  const pickupItemIds = new Set(
    (params.registry?.pickupItems || [])
      .map((item) => String(item.id || "").trim())
      .filter(Boolean),
  );
  let keptFixedObjects = 0;
  let keptPickupItems = 0;
  const placements = params.placements.filter((placement) => {
    if (placement.targetKind === "return") return true;
    if (placement.targetKind === "region" && placement.anchorOnly) return true;
    const targetKey = characterProfileMatchKey(
      placement.targetName || placement.pickupItemName || placement.label,
    );
    const targetId = String(placement.targetId || placement.pickupItemId || "").trim();
    if (placement.targetKind === "fixed_character") {
      return (
        Boolean(targetKey && fixedCharacterKeys.has(targetKey)) ||
        Boolean(targetId && fixedCharacterKeys.has(characterProfileMatchKey(targetId)))
      );
    }
    if (placement.targetKind === "mobile_character") {
      return (
        Boolean(targetKey && mobileCharacterKeys.has(targetKey)) ||
        Boolean(targetId && mobileCharacterKeys.has(characterProfileMatchKey(targetId)))
      );
    }
    if (placement.targetKind === "fixed_object") {
      const allowed = Boolean(
        (targetKey && fixedObjectKeys.has(targetKey)) ||
          (targetId && fixedObjectIds.has(targetId)),
      );
      if (!allowed || keptFixedObjects >= 2) return false;
      keptFixedObjects += 1;
      return true;
    }
    if (placement.targetKind === "pickup_item") {
      const allowed = Boolean(
        (targetKey && pickupItemKeys.has(targetKey)) ||
          (targetId && pickupItemIds.has(targetId)),
      );
      if (!allowed || keptPickupItems >= 4) return false;
      keptPickupItems += 1;
      return true;
    }
    return false;
  });
  const directorTargetKey = characterProfileMatchKey(params.directorEvent?.targetName);
  return placements.map((placement) => {
    let nextPlacement = placement;
    if (placement.targetKind === "fixed_object") {
      const targetId = String(placement.targetId || "").trim();
      const targetKey = characterProfileMatchKey(placement.targetName);
      const sourceObject = playableFixedObjects.find((object) =>
        (targetId && object.id === targetId) ||
        characterProfileMatchKey(object.name) === targetKey,
      );
      if (sourceObject?.gameplayFunction) {
        nextPlacement = {
          ...placement,
          gameplayFunction: sourceObject.gameplayFunction,
          gameplayRule: sourceObject.gameplayRule,
        };
      }
    }
    if (nextPlacement.targetKind !== "pickup_item" || !directorTargetKey) return nextPlacement;
    const placementKey = characterProfileMatchKey(nextPlacement.targetName || nextPlacement.pickupItemName);
    if (placementKey !== directorTargetKey) return nextPlacement;
    return {
      ...nextPlacement,
      label: nextPlacement.label || `互动 ${nextPlacement.pickupItemName || nextPlacement.targetName}`,
    };
  });
}

function lightScenePlacementToCharacterAnchor(params: {
  sceneId: string;
  placement: LightSceneHotspotPlacement;
  baseImageId?: string;
  index: number;
}): SceneHotspot {
  const selection = normalizeLightScenePlacementSelection(params.placement);
  const center = getRegionCenter(selection);
  return {
    id: `character_anchor_${params.sceneId}_${params.index + 1}`,
    type: "note",
    label: "人物落点",
    x: center.x,
    y: center.y,
    yaw: params.placement.yaw,
    pitch: params.placement.pitch,
    width: center.width,
    height: center.height,
    bounds: {
      minX: clampUnit(selection.x),
      maxX: clampUnit(selection.x + selection.width),
      minY: clampUnit(selection.y),
      maxY: clampUnit(selection.y + selection.height),
      ...(params.placement.bounds || {}),
    },
    content: params.placement.reason,
    sourceSceneId: params.sceneId,
    baseImageId: params.baseImageId,
    visible: false,
    characterAnchorSlot: true,
    characterAnchorReferenceHeightCm: 170,
    createdByAction: "scene_character_anchor_slot",
    createdAt: Date.now(),
  };
}

export function createLightSceneHotspots(params: {
  scene: SceneSnapshot;
  placements: LightSceneHotspotPlacement[];
  returnHotspotId?: string;
  baseImageId?: string;
  registry?: LightSceneRegistryPlan | null;
}) {
  const hotspots: SceneHotspot[] = [];
  let characterAnchorIndex = 0;
  for (const placement of params.placements) {
    if (placement.targetKind === "return") continue;
    if (placement.targetKind === "region" && placement.anchorOnly) {
      hotspots.push(
        lightScenePlacementToCharacterAnchor({
          sceneId: params.scene.id,
          placement,
          baseImageId: params.baseImageId,
          index: characterAnchorIndex,
        }),
      );
      characterAnchorIndex += 1;
      continue;
    }
    const hotspot = lightScenePlacementToHotspot({
      sceneId: params.scene.id,
      placement,
      baseImageId: params.baseImageId,
      registry: params.registry,
    });
    if (hotspot) hotspots.push(hotspot);
  }
  const seen = new Set<string>();
  return hotspots.filter((hotspot) => {
    const key = `${hotspot.type}:${hotspot.label}:${Math.round((hotspot.x || 0) * 100)}:${Math.round((hotspot.y || 0) * 100)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function ensureLightSceneObjectHotspots(scene: SceneSnapshot): SceneSnapshot {
  const existingHotspots = scene.hotspots || [];
  const existingNames = new Set(
    existingHotspots
      .map((hotspot) =>
        characterProfileMatchKey(
          hotspot.entityName ||
            hotspot.characterName ||
            hotspot.pickupItemName ||
            hotspot.label,
        ),
      )
      .filter(Boolean),
  );
  const existingIds = new Set(existingHotspots.map((hotspot) => hotspot.id).filter(Boolean));
  const missingPlacements: LightSceneHotspotPlacement[] = [];
  let fallbackIndex = existingHotspots.length;
  for (const object of scene.objects || []) {
    const state = object.state || {};
    const source = String(state.source || "");
    if (source !== "light_scene_hotspot") continue;
    const name = String(state.entityName || object.name || "").trim();
    if (!name || existingNames.has(characterProfileMatchKey(name))) continue;
    const entityKind = normalizeInteractiveEntityKind(state.entityKind);
    const pickupMode =
      state.pickupMode === "allowed" || state.pickupMode === "requires_condition"
        ? state.pickupMode
        : "none";
    const focusImageUrl =
      typeof state.focusImageUrl === "string"
        ? state.focusImageUrl
        : typeof state.imageUrl === "string"
          ? state.imageUrl
          : undefined;
    const focusCutoutImageUrl =
      typeof state.focusCutoutImageUrl === "string"
        ? state.focusCutoutImageUrl
        : typeof state.cutoutImageUrl === "string"
          ? state.cutoutImageUrl
          : undefined;
    const focusReferenceImageUrl =
      typeof state.focusReferenceImageUrl === "string" ? state.focusReferenceImageUrl : undefined;
    const focusCutoutMeta =
      state.focusCutoutMeta && typeof state.focusCutoutMeta === "object" && !Array.isArray(state.focusCutoutMeta)
        ? state.focusCutoutMeta as Record<string, unknown>
        : undefined;
    const focusVisualKind =
      state.focusVisualKind === "character" ||
      state.focusVisualKind === "object" ||
      state.focusVisualKind === "paper" ||
      state.focusVisualKind === "screen" ||
      state.focusVisualKind === "device"
        ? state.focusVisualKind
        : undefined;
    const focusDisplayMode =
      state.focusDisplayMode === "dialogue-portrait" ||
      state.focusDisplayMode === "dialogue-bust" ||
      state.focusDisplayMode === "inspect-object" ||
      state.focusDisplayMode === "readable-panel"
        ? state.focusDisplayMode
        : undefined;
    const focusVisualStatus =
      state.focusVisualStatus === "idle" ||
      state.focusVisualStatus === "generating" ||
      state.focusVisualStatus === "ready" ||
      state.focusVisualStatus === "failed"
        ? state.focusVisualStatus
        : focusImageUrl || focusCutoutImageUrl
          ? "ready"
          : undefined;
    missingPlacements.push(
      createFallbackLightScenePlacement(
        entityKind === "character" ? "fixed_character" : "fixed_object",
        name,
        fallbackIndex++,
        {
          targetId: String(state.hotspotId || object.id || "").trim() || undefined,
          label: getEntityInteractionLabel(
            entityKind,
            name,
            state.interactionMode === "dialogue" ||
              state.interactionMode === "use" ||
              state.interactionMode === "inspect"
              ? state.interactionMode
              : normalizeInteractionMode(undefined, entityKind),
          ),
          content:
            object.description ||
            getEntityInteractionContent(
              entityKind,
              name,
              state.interactionMode === "dialogue" ||
                state.interactionMode === "use" ||
                state.interactionMode === "inspect"
                ? state.interactionMode
                : normalizeInteractionMode(undefined, entityKind),
            ),
          entityKind,
          interactionMode:
            state.interactionMode === "dialogue" ||
            state.interactionMode === "use" ||
            state.interactionMode === "inspect"
              ? state.interactionMode
              : normalizeInteractionMode(undefined, entityKind),
          objectClass:
            state.objectClass === "background" ||
            state.objectClass === "scene" ||
            state.objectClass === "fixed" ||
            state.objectClass === "independent"
              ? state.objectClass
              : "scene",
          pickupMode,
          pickupDisabledReason:
            typeof state.pickupDisabledReason === "string"
              ? state.pickupDisabledReason
              : undefined,
          pickupItemId:
            typeof state.pickupItemId === "string"
              ? state.pickupItemId
              : object.id,
          pickupItemName:
            pickupMode === "none"
              ? undefined
              : typeof state.pickupItemName === "string"
                ? state.pickupItemName
                : name,
          pickupItemType:
            state.pickupItemType === "key" ||
            state.pickupItemType === "quest" ||
            state.pickupItemType === "clue" ||
            state.pickupItemType === "consumable" ||
            state.pickupItemType === "common"
              ? state.pickupItemType
              : undefined,
          focusReferenceImageUrl,
          focusImageUrl,
          focusCutoutImageUrl,
          focusCutoutMeta,
          focusVisualKind,
          focusDisplayMode,
          focusVisualStatus,
          focusVisualMessage:
            typeof state.focusVisualMessage === "string"
              ? state.focusVisualMessage
              : focusImageUrl || focusCutoutImageUrl
                ? "已从对象记录恢复聚焦素材。"
                : undefined,
          gameplayFunction:
            state.gameplayFunction === "rest" ||
            state.gameplayFunction === "shared_storage" ||
            state.gameplayFunction === "rule_action"
              ? state.gameplayFunction
              : undefined,
          gameplayRule:
            state.gameplayFunction === "rule_action"
              ? normalizeGameplayRule(state.gameplayRule, String(state.hotspotId || object.id || "rule_action")) || undefined
              : undefined,
        },
      ),
    );
  }
  if (!missingPlacements.length) return scene;
  const restoredHotspots = createLightSceneHotspots({
    scene,
    placements: missingPlacements,
    baseImageId: scene.activeImageId,
  }).filter((hotspot) => !existingIds.has(hotspot.id));
  if (!restoredHotspots.length) return scene;
  return {
    ...scene,
    hotspots: [...existingHotspots, ...restoredHotspots],
  };
}

export function lightScenePickupHotspotNeedsVisual(hotspot: SceneHotspot) {
  return (
    hotspot.objectClass === "independent" &&
    hotspot.pickupMode !== "none" &&
    Boolean(hotspot.pickupItemName || hotspot.entityName) &&
    !hotspot.focusImageUrl &&
    !hotspot.focusCutoutImageUrl
  );
}

export function isNonNullable<T>(value: T | null | undefined): value is T {
  return value != null;
}

export function createLightSceneObjectRecords(scene: SceneSnapshot, hotspots: SceneHotspot[]) {
  const existingIds = new Set((scene.objects || []).map((object) => object.id));
  const existingNames = new Set(
    (scene.objects || [])
      .map((object) => characterProfileMatchKey(object.name || object.state?.entityName))
      .filter(Boolean),
  );
  const records: Array<SceneObject | null> = hotspots
    .filter((hotspot) => hotspot.type !== "entrance" && hotspot.type !== "return")
    .map((hotspot): SceneObject | null => {
      if (hotspot.characterAnchorSlot) return null;
      if (hotspot.createdByAction?.startsWith("轻互动事件锚点：") || hotspot.id.startsWith("event_anchor")) {
        return null;
      }
      const entityKind = normalizeInteractiveEntityKind(hotspot.entityKind);
      const name =
        hotspot.characterName ||
        hotspot.pickupItemName ||
        hotspot.entityName ||
        hotspot.label;
      const id =
        entityKind === "character"
          ? `character_hotspot_${hotspot.characterId || createWorldCharacterId(name)}`
          : hotspot.pickupItemId ||
            (hotspot as SceneHotspot & { objectId?: string }).objectId ||
            (scene.objects || []).find(
              (object) =>
                characterProfileMatchKey(object.name || object.state?.entityName) ===
                characterProfileMatchKey(name),
            )?.id ||
            hotspot.entityName ||
            `light_scene_object_${hotspot.id}`;
      const nameKey = characterProfileMatchKey(name);
      if (!name || existingIds.has(id) || (nameKey && existingNames.has(nameKey))) return null;
      existingIds.add(id);
      if (nameKey) existingNames.add(nameKey);
      return {
        id,
        name,
        description: hotspot.content || hotspot.label,
        state: {
          hotspotId: hotspot.id,
          hotspotType: hotspot.type,
          entityKind,
          entityName: hotspot.entityName || name,
          characterId: hotspot.characterId,
          characterName: hotspot.characterName,
          interactionMode: hotspot.interactionMode,
          gameplayFunction: hotspot.gameplayFunction,
          gameplayRule: hotspot.gameplayRule,
          objectClass: hotspot.objectClass,
          pickupMode: hotspot.pickupMode,
          pickupItemId: hotspot.pickupItemId,
          pickupItemName: hotspot.pickupItemName,
          pickupItemType: hotspot.pickupItemType,
          pickupDisabledReason: hotspot.pickupDisabledReason,
          source: "light_scene_hotspot",
        },
      };
    });
  return records.filter((object): object is SceneObject => Boolean(object));
}
