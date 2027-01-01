import type { DialogueHotspotPayload, SceneDirectorEntityRole, SceneHotspot, WorldState } from "../../types/game";
import { isNavigationCharacterName, isNavigationHotspot } from "../../lib/worldCharacters";
import { WORLD_MONEY_ITEM_ID, normalizeWorldState } from "../../lib/worldState";
import type { LightInteractionHotspotSuggestion } from "../../lib/api";
import { clampPitch, clampUnit, getRegionCenter, normalizeYaw } from "./mapCoordinates";
import { createHotspotId } from "./regionHotspots";

const interactiveEntityKinds = new Set<SceneDirectorEntityRole>([
  "character",
  "item",
  "mechanism",
  "clue",
  "threat",
  "background",
]);

export function normalizeInteractiveEntityKind(value: unknown): SceneDirectorEntityRole {
  const normalized = String(value || "").trim().toLowerCase() as SceneDirectorEntityRole;
  return interactiveEntityKinds.has(normalized) ? normalized : "character";
}

export function isHotspotCharacterLike(hotspot: SceneHotspot | null | undefined) {
  if (!hotspot) return false;
  if (isNavigationHotspot(hotspot)) return false;
  if (isNavigationCharacterName(hotspot.characterName || hotspot.entityName || hotspot.label)) return false;
  if (hotspot.entityKind) return normalizeInteractiveEntityKind(hotspot.entityKind) === "character";
  return Boolean(hotspot.characterId || hotspot.characterName);
}

export function normalizeInteractionMode(
  value: unknown,
  entityKind: SceneDirectorEntityRole,
): "dialogue" | "inspect" | "use" {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "dialogue" || normalized === "inspect" || normalized === "use") return normalized;
  if (entityKind === "character" || entityKind === "threat") return "dialogue";
  if (entityKind === "mechanism") return "use";
  return "inspect";
}

export function normalizeSelectedInventoryItemIds(
  rawIds: unknown,
  state: WorldState,
) {
  const normalizedState = normalizeWorldState(state);
  const availableIds = new Set(
    normalizedState.inventory
      .filter((item) => item.quantity > 0)
      .map((item) => item.id),
  );
  if (normalizedState.money.amount > 0) {
    availableIds.add(WORLD_MONEY_ITEM_ID);
  }
  const used = new Set<string>();
  return (Array.isArray(rawIds) ? rawIds : [])
    .map((id) => String(id || "").trim())
    .filter((id) => {
      if (!id || !availableIds.has(id) || used.has(id)) return false;
      used.add(id);
      return true;
    })
    .slice(0, 4);
}

export function normalizeDialogueWorldBounds(
  bounds: LightInteractionHotspotSuggestion["bounds"] | undefined,
): DialogueHotspotPayload["worldBounds"] {
  if (
    !bounds ||
    typeof bounds.minYaw !== "number" ||
    typeof bounds.maxYaw !== "number" ||
    typeof bounds.minPitch !== "number" ||
    typeof bounds.maxPitch !== "number"
  ) {
    return undefined;
  }
  return {
    minYaw: bounds.minYaw,
    maxYaw: bounds.maxYaw,
    minPitch: bounds.minPitch,
    maxPitch: bounds.maxPitch,
  };
}

export function getEntityInteractionLabel(
  entityKind: SceneDirectorEntityRole,
  entityName: string,
  interactionMode: "dialogue" | "inspect" | "use",
) {
  void entityKind;
  void interactionMode;
  const targetName =
    entityName
      .replace(/^(事件[:：]?|拿起|拾取|捡起|收起|取得|尝试取得|打开|操作|启动|拉动|按下|使用|询问|交谈|对话|检查|调查|触碰|应对|互动)\s*/u, "")
      .trim() || entityName || "对象";
  return `互动 ${targetName}`.slice(0, 40);
}

export function cleanInteractionTargetName(value: unknown, fallback = "对象", maxLength = 60) {
  const cleaned = String(value || "")
    .replace(/\s+/g, " ")
    .replace(
      /^(事件[:：]?|观察点|查看细节|观察|查看|细看|端详|看一看|看看|拿起|拾取|捡起|收起|取得|尝试取得|打开|操作|启动|拉动|按下|使用|询问|交谈|对话|检查|调查|触碰|应对|互动)\s*[:：-]?\s*/u,
      "",
    )
    .trim()
    .slice(0, maxLength);
  return cleaned || fallback;
}

export function getEntityInteractionContent(
  entityKind: SceneDirectorEntityRole,
  entityName: string,
  interactionMode: "dialogue" | "inspect" | "use",
) {
  if (entityKind === "character") return `和${entityName}互动。`;
  if (interactionMode === "use" || entityKind === "mechanism") return `操作${entityName}。`;
  if (entityKind === "clue") return `调查${entityName}，看看它能不能提供线索或触发变化。`;
  if (entityKind === "threat") return `应对${entityName}。`;
  return `尝试和${entityName}互动。`;
}

export function createDialogueHotspot({
  sceneId,
  payload,
}: {
  sceneId: string;
  payload: DialogueHotspotPayload;
}): SceneHotspot {
  const center = getRegionCenter(payload.selection);
  const entityKind = normalizeInteractiveEntityKind(payload.entityKind);
  const entityName = String(payload.entityName || payload.characterName || "对方").trim().slice(0, 30) || "对方";
  const interactionMode = normalizeInteractionMode(payload.interactionMode, entityKind);
  const isCharacterEntity = entityKind === "character";
  const characterName = entityKind === "character" ? entityName : "";
  const initialText = String(payload.initialText || "").trim().slice(0, 900);
  const focusVisualKind = isCharacterEntity
    ? undefined
    : payload.focusVisualKind || "object";
  const focusDisplayMode =
    isCharacterEntity
      ? undefined
      : payload.focusDisplayMode ||
      (focusVisualKind === "paper" || focusVisualKind === "screen"
        ? "readable-panel"
        : "inspect-object");
  const objectClass =
    payload.objectClass === "background" ||
    payload.objectClass === "scene" ||
    payload.objectClass === "independent" ||
    payload.objectClass === "fixed"
      ? payload.objectClass
      : payload.pickupMode === "allowed"
        ? "independent"
        : payload.pickupMode === "requires_condition"
          ? "scene"
          : undefined;
  return {
    id: createHotspotId("dialogue"),
    type: "dialogue",
    label:
      String(payload.label || "").trim().slice(0, 40) ||
      getEntityInteractionLabel(entityKind, entityName, interactionMode),
    x: center.x,
    y: center.y,
    yaw: payload.worldPosition?.yaw,
    pitch: payload.worldPosition?.pitch,
    width: center.width,
    height: center.height,
    bounds: {
      minX: clampUnit(payload.selection.x),
      maxX: clampUnit(payload.selection.x + payload.selection.width),
      minY: clampUnit(payload.selection.y),
      maxY: clampUnit(payload.selection.y + payload.selection.height),
      ...(payload.worldBounds || {}),
    },
    content: initialText || getEntityInteractionContent(entityKind, entityName, interactionMode),
    sourceSceneId: sceneId,
    baseImageId: payload.baseImageId || undefined,
    focusReferenceImageUrl: isCharacterEntity ? undefined : payload.focusReferenceImageUrl || undefined,
    focusReferenceImageSize: isCharacterEntity ? undefined : payload.focusReferenceImageSize || undefined,
    focusImageUrl: isCharacterEntity ? undefined : payload.focusImageUrl || undefined,
    focusCutoutImageUrl: isCharacterEntity ? undefined : payload.focusCutoutImageUrl || undefined,
    focusVisualKind,
    focusDisplayMode,
    objectClass,
    pickupMode: payload.pickupMode,
    pickupDisabledReason: payload.pickupDisabledReason,
    pickupItemId: payload.pickupItemId,
    pickupItemName: payload.pickupItemName,
    pickupItemType: payload.pickupItemType,
    pickupQuantity: payload.pickupQuantity,
    pickupDescription: payload.pickupDescription,
    pickupUsable: payload.pickupUsable,
    pickupRemoveHotspot: payload.pickupRemoveHotspot,
    entityKind,
    entityName,
    interactionMode,
    characterName,
    characterId: payload.characterId,
    portraitOptions: isCharacterEntity ? payload.portraitOptions : undefined,
    activePortraitVariantId: isCharacterEntity ? payload.activePortraitVariantId : undefined,
    activePortraitMood: isCharacterEntity ? payload.activePortraitMood : undefined,
    dialogueHistory: initialText
      ? [
          {
            id: createHotspotId("dialogue_initial"),
            role: isCharacterEntity ? ("character" as const) : ("narration" as const),
            text: initialText,
            createdAt: Date.now(),
          },
        ]
      : [],
    dialogueSettings: {
      tailSide: "auto",
      width: 332,
      opacity: 82,
      offsetX: 0,
      offsetY: 0,
    },
    createdByAction: `添加互动热点：${entityName}`,
    createdAt: Date.now(),
    expandedByDefault: false,
  };
}

export function createLightInteractionHotspot(
  sceneId: string,
  suggestion: LightInteractionHotspotSuggestion,
  baseImageId?: string,
): SceneHotspot | null {
  const width = Math.min(0.32, Math.max(0.035, Number(suggestion.width) || 0.1));
  const height = Math.min(0.32, Math.max(0.04, Number(suggestion.height) || 0.1));
  const selection = {
    x: Math.min(1 - width, Math.max(0, clampUnit(Number(suggestion.x) - width / 2))),
    y: Math.min(1 - height, Math.max(0, clampUnit(Number(suggestion.y) - height / 2))),
    width,
    height,
    viewportWidth: 1,
    viewportHeight: 1,
  };
  const entityKind = normalizeInteractiveEntityKind(suggestion.entityKind);
  const entityName =
    cleanInteractionTargetName(
      suggestion.entityName || suggestion.label,
      "可互动对象",
      30,
    );
  const interactionMode = normalizeInteractionMode(suggestion.interactionMode, entityKind);
  const pickupMode =
    suggestion.pickupMode === "allowed" || suggestion.pickupMode === "requires_condition"
      ? suggestion.pickupMode
      : "none";
  const objectClass =
    suggestion.objectClass === "background" ||
    suggestion.objectClass === "scene" ||
    suggestion.objectClass === "independent" ||
    suggestion.objectClass === "fixed"
      ? suggestion.objectClass
      : pickupMode === "allowed"
        ? "independent"
        : pickupMode === "requires_condition"
          ? "scene"
          : undefined;
  const pickupItemType =
    suggestion.pickupItemType === "common" ||
    suggestion.pickupItemType === "consumable" ||
    suggestion.pickupItemType === "key" ||
    suggestion.pickupItemType === "quest" ||
    suggestion.pickupItemType === "clue"
      ? suggestion.pickupItemType
      : undefined;
  const pickupQuantity = Number(suggestion.pickupQuantity);
  const worldPosition =
    typeof suggestion.yaw === "number" && typeof suggestion.pitch === "number"
      ? {
          yaw: normalizeYaw(suggestion.yaw),
          pitch: clampPitch(suggestion.pitch),
        }
      : undefined;
  const worldBounds = suggestion.bounds;

  if (suggestion.type === "dialogue" || entityKind === "character") {
    const dialogueHotspot = createDialogueHotspot({
      sceneId,
      payload: {
        characterName: entityName,
        entityKind,
        entityName,
        interactionMode: "dialogue",
        selection,
        baseImageId,
        worldPosition,
        worldBounds: normalizeDialogueWorldBounds(worldBounds),
        pickupMode: "none",
        objectClass: undefined,
      },
    });
    const initialText = String(suggestion.content || "").trim();
    return {
      ...dialogueHotspot,
      label: getEntityInteractionLabel("character", entityName, "dialogue"),
      content: initialText || dialogueHotspot.content,
      dialogueHistory: initialText
        ? [
            {
              id: createHotspotId("light_dialogue"),
              role: "character",
              text: initialText,
              createdAt: Date.now(),
            },
          ]
        : dialogueHotspot.dialogueHistory,
      createdByAction: `轻互动识别：${entityName}`,
    };
  }

  const center = getRegionCenter(selection);
  return {
    id: createHotspotId("light_note"),
    type: "note",
    label: getEntityInteractionLabel(entityKind, entityName, interactionMode),
    x: center.x,
    y: center.y,
    yaw: worldPosition?.yaw,
    pitch: worldPosition?.pitch,
    width: center.width,
    height: center.height,
    bounds: {
      minX: clampUnit(selection.x),
      maxX: clampUnit(selection.x + selection.width),
      minY: clampUnit(selection.y),
      maxY: clampUnit(selection.y + selection.height),
      ...(worldBounds || {}),
    },
    content:
      String(suggestion.content || "").trim().slice(0, 420) ||
      getEntityInteractionContent(entityKind, entityName, interactionMode),
    sourceSceneId: sceneId,
    baseImageId,
    entityKind,
    entityName,
    interactionMode,
    objectClass,
    pickupMode,
    pickupDisabledReason: suggestion.pickupDisabledReason,
    pickupItemId: suggestion.pickupItemId,
    pickupItemName: pickupMode === "none" ? undefined : suggestion.pickupItemName || entityName,
    pickupItemType,
    pickupQuantity: Number.isFinite(pickupQuantity)
      ? Math.max(1, Math.min(99, Math.floor(pickupQuantity)))
      : undefined,
    pickupDescription: suggestion.pickupDescription,
    pickupUsable: suggestion.pickupUsable,
    pickupRemoveHotspot: suggestion.pickupRemoveHotspot,
    focusVisualKind:
      entityKind === "mechanism"
        ? "device"
        : entityKind === "clue"
          ? "paper"
          : "object",
    focusDisplayMode: entityKind === "clue" ? "readable-panel" : "inspect-object",
    createdByAction: `轻互动识别：${entityName}`,
    createdAt: Date.now(),
    expandedByDefault: false,
  };
}
