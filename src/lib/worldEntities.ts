import type {
  Scenario,
  SceneDirectorEntityRole,
  SceneHotspot,
  SceneSnapshot,
  WorldCharacterEntity,
  WorldCharacterEntityTier,
  WorldCharacterState,
  WorldEntityRegistry,
  WorldInventoryItem,
  WorldInventoryItemType,
  WorldItemEntity,
  WorldItemEntityScope,
  WorldState,
  WorldStateUpdate,
} from "../types/game";
import { createWorldCharacterId, isNavigationCharacterName, isNavigationHotspot } from "./worldCharacters";

const ENTITY_REGISTRY_VERSION = 1 as const;

const characterTiers: WorldCharacterEntityTier[] = [
  "dossier",
  "world",
  "scene_fixed",
  "promoted",
  "temporary",
];

const itemScopes: WorldItemEntityScope[] = [
  "scene",
  "inventory",
  "shop",
  "fixed",
  "clue",
  "temporary",
];

const entityRoles: SceneDirectorEntityRole[] = [
  "character",
  "item",
  "mechanism",
  "clue",
  "threat",
  "background",
];

const itemTypes: WorldInventoryItemType[] = [
  "common",
  "consumable",
  "equipment",
  "skill",
  "key",
  "quest",
  "clue",
];

function cleanText(value: unknown, maxLength = 240) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function isOpeningEventAnchorId(value: unknown) {
  const text = cleanText(value, 140);
  return text.startsWith("event_anchor") || text.startsWith("opening_anchor");
}

function isSystemSceneMetadataId(value: unknown) {
  const text = cleanText(value, 140);
  return text === "selected_region" || text === "director_discovery_card" || text === "entry_transition_plan";
}

function isOpeningEventAnchorHotspot(hotspot: SceneHotspot | null | undefined) {
  if (!hotspot) return false;
  const label = cleanText(hotspot.label, 80);
  const entityName = cleanText(hotspot.entityName, 80);
  const createdByAction = cleanText(hotspot.createdByAction, 160);
  const pickupDisabledReason = cleanText(hotspot.pickupDisabledReason, 180);
  return (
    isOpeningEventAnchorId(hotspot.id) ||
    createdByAction.includes("轻互动事件锚点") ||
    ((label === "开场事件" || entityName === "开场事件") &&
      pickupDisabledReason.includes("场景开场事件"))
  );
}

function isOpeningEventAnchorObject(object: SceneSnapshot["objects"][number] | null | undefined) {
  if (!object) return false;
  const state = object.state && typeof object.state === "object"
    ? object.state as Record<string, unknown>
    : {};
  const name = cleanText(object.name || state.entityName || state.pickupItemName || state.name, 80);
  return (
    isOpeningEventAnchorId(object.id) ||
    isOpeningEventAnchorId(state.hotspotId) ||
    ((name === "开场事件" || cleanText(state.entityName, 80) === "开场事件") &&
      cleanText(state.pickupDisabledReason, 180).includes("场景开场事件"))
  );
}

function cleanLongText(value: unknown, maxLength = 900) {
  return String(value || "").trim().slice(0, maxLength);
}

function cleanStringList(value: unknown, limit = 8) {
  const source = Array.isArray(value)
    ? value
    : String(value || "").split(/[,\n，、]/);
  const used = new Set<string>();
  return source
    .map((item) => cleanText(item, 80))
    .filter(Boolean)
    .filter((item) => {
      const key = item.toLowerCase();
      if (used.has(key)) return false;
      used.add(key);
      return true;
    })
    .slice(0, limit);
}

function normalizeTimestamp(value: unknown, fallback = Date.now()) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function normalizeEntityRole(value: unknown): SceneDirectorEntityRole | undefined {
  const role = cleanText(value, 40) as SceneDirectorEntityRole;
  return entityRoles.includes(role) ? role : undefined;
}

function normalizeItemType(value: unknown): WorldInventoryItemType {
  const type = cleanText(value, 40) as WorldInventoryItemType;
  return itemTypes.includes(type) ? type : "common";
}

function normalizeCharacterTier(value: unknown): WorldCharacterEntityTier {
  const tier = cleanText(value, 40) as WorldCharacterEntityTier;
  return characterTiers.includes(tier) ? tier : "temporary";
}

function normalizeItemScope(value: unknown): WorldItemEntityScope {
  const scope = cleanText(value, 40) as WorldItemEntityScope;
  return itemScopes.includes(scope) ? scope : "temporary";
}

function normalizeQuantity(value: unknown) {
  const number = Number(value);
  if (!Number.isFinite(number)) return undefined;
  return Math.max(0, Math.min(999, Math.floor(number)));
}

function normalizePickupMode(value: unknown): WorldItemEntity["pickupMode"] {
  if (value === "allowed" || value === "requires_condition" || value === "none") {
    return value;
  }
  return undefined;
}

function stableHash(value: string) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash).toString(36) || "0";
}

function stableEntityTimestamp(...parts: unknown[]) {
  const key = parts.map((part) => cleanText(part, 120)).filter(Boolean).join("|") || "entity";
  const numeric = Number.parseInt(stableHash(key).slice(0, 8), 36);
  return 1_700_000_000_000 + (Number.isFinite(numeric) ? numeric % 1_000_000_000 : 0);
}

export function createWorldItemEntityId(
  name: string,
  context: {
    id?: string | null;
    sceneId?: string | null;
    hotspotId?: string | null;
    scope?: WorldItemEntityScope | null;
  } = {},
) {
  const explicitId = cleanText(context.id, 100);
  if (explicitId) return explicitId;
  const cleanedName = cleanText(name, 100) || "item";
  const scope = context.scope || "scene";
  const scopedKey =
    context.sceneId || context.hotspotId
      ? `${scope}:${context.sceneId || ""}:${context.hotspotId || ""}:${cleanedName.toLowerCase()}`
      : `${scope}:${cleanedName.toLowerCase()}`;
  return `item_${stableHash(scopedKey)}`;
}

function hasVisual(entity: {
  portraitImageUrl?: string;
  portraitCutoutImageUrl?: string;
  imageUrl?: string;
  cutoutImageUrl?: string;
  patchImageUrl?: string;
}) {
  return Boolean(
    entity.portraitCutoutImageUrl ||
      entity.portraitImageUrl ||
      entity.cutoutImageUrl ||
      entity.imageUrl ||
      entity.patchImageUrl,
  );
}

function hasCharacterDossierVisual(entity: {
  portraitImageUrl?: string;
  portraitCutoutImageUrl?: string;
}) {
  return Boolean(entity.portraitCutoutImageUrl || entity.portraitImageUrl);
}

function characterTierRank(tier: WorldCharacterEntityTier) {
  if (tier === "dossier") return 4;
  if (tier === "promoted") return 3.5;
  if (tier === "world") return 3;
  if (tier === "scene_fixed") return 2;
  return 1;
}

// Only private builders created by normalizeWorldEntityRegistry reach these
// helpers. Never write into the caller's world state or an old save snapshot.
function setEntry<T>(table: Record<string, T>, id: string, value: T) {
  Object.defineProperty(table, id, { value, enumerable: true, writable: true, configurable: true });
}

function mergeCharacterEntity(
  registry: WorldEntityRegistry,
  patch: WorldCharacterEntity,
) {
  const existing = registry.characters[patch.id];
  const entityTier =
    existing && characterTierRank(existing.entityTier) > characterTierRank(patch.entityTier)
      ? existing.entityTier
      : patch.entityTier;
  const aliases = [
    ...(existing?.aliases || []),
    ...(patch.aliases || []),
  ].filter(Boolean);
  const aliasSet = new Set<string>();
  const mergedAliases = aliases.filter((alias) => {
    const key = alias.toLowerCase();
    if (aliasSet.has(key)) return false;
    aliasSet.add(key);
    return true;
  }).slice(0, 12);
  const next: WorldCharacterEntity = {
    ...(existing || {}),
    ...patch,
    name: patch.name || existing?.name || patch.id,
    aliases: mergedAliases.length ? mergedAliases : undefined,
    entityTier,
    profileId: patch.profileId ?? existing?.profileId ?? null,
    source: patch.source || existing?.source,
    currentSceneId: patch.currentSceneId ?? existing?.currentSceneId ?? null,
    currentLocationKey: patch.currentLocationKey ?? existing?.currentLocationKey ?? null,
    currentStateId: patch.currentStateId ?? existing?.currentStateId ?? null,
    currentStateLabel: patch.currentStateLabel ?? existing?.currentStateLabel ?? null,
    sourceHotspotId: patch.sourceHotspotId || existing?.sourceHotspotId,
    sourceHotspotLabel: patch.sourceHotspotLabel || existing?.sourceHotspotLabel,
    portraitImageUrl: patch.portraitImageUrl || existing?.portraitImageUrl,
    portraitCutoutImageUrl: patch.portraitCutoutImageUrl || existing?.portraitCutoutImageUrl,
    updatedAt: Math.max(existing?.updatedAt || 0, patch.updatedAt || 0) || Date.now(),
    lastSeenAt: Math.max(existing?.lastSeenAt || 0, patch.lastSeenAt || 0) || undefined,
  };
  next.visualReady = hasCharacterDossierVisual(next);
  setEntry(registry.characters, patch.id, next);
  registry.updatedAt = Math.max(registry.updatedAt, next.updatedAt);
}

function mergeItemEntity(registry: WorldEntityRegistry, patch: WorldItemEntity) {
  const existing = registry.items[patch.id];
  const scope =
    patch.scope === "inventory" ||
    !existing ||
    existing.scope === "temporary" ||
    existing.scope === "scene"
      ? patch.scope
      : existing.scope;
  const next: WorldItemEntity = {
    ...(existing || {}),
    ...patch,
    name: patch.name || existing?.name || patch.id,
    entityKind: patch.entityKind || existing?.entityKind,
    itemType: patch.itemType || existing?.itemType,
    scope,
    stackKey: patch.stackKey || existing?.stackKey,
    stackable: patch.stackable ?? existing?.stackable,
    quantity: patch.quantity ?? existing?.quantity,
    description: patch.description || existing?.description,
    source: patch.source || existing?.source,
    ownerCharacterId: patch.ownerCharacterId || existing?.ownerCharacterId,
    sourceSceneId: patch.sourceSceneId || existing?.sourceSceneId,
    sourceLocationKey: patch.sourceLocationKey || existing?.sourceLocationKey,
    sourceHotspotId: patch.sourceHotspotId || existing?.sourceHotspotId,
    sourceHotspotLabel: patch.sourceHotspotLabel || existing?.sourceHotspotLabel,
    pickupMode: patch.pickupMode || existing?.pickupMode,
    pickupItemId: patch.pickupItemId || existing?.pickupItemId,
    imageUrl: patch.imageUrl || existing?.imageUrl,
    cutoutImageUrl: patch.cutoutImageUrl || existing?.cutoutImageUrl,
    focusImageUrl: patch.focusImageUrl || existing?.focusImageUrl,
    focusCutoutImageUrl: patch.focusCutoutImageUrl || existing?.focusCutoutImageUrl,
    patchImageUrl: patch.patchImageUrl || existing?.patchImageUrl,
    updatedAt: Math.max(existing?.updatedAt || 0, patch.updatedAt || 0) || Date.now(),
    lastSeenAt: Math.max(existing?.lastSeenAt || 0, patch.lastSeenAt || 0) || undefined,
  };
  next.visualReady = hasVisual(next);
  setEntry(registry.items, patch.id, next);
  registry.updatedAt = Math.max(registry.updatedAt, next.updatedAt);
}

export function normalizeWorldEntityRegistry(value: unknown): WorldEntityRegistry {
  const record = value && typeof value === "object"
    ? value as Record<string, unknown>
    : {};
  const now = Date.now();
  const registry: WorldEntityRegistry = {
    version: ENTITY_REGISTRY_VERSION,
    characters: {},
    items: {},
    updatedAt: normalizeTimestamp(record.updatedAt, now),
  };

  const rawCharacters = record.characters && typeof record.characters === "object"
    ? record.characters as Record<string, unknown>
    : {};
  for (const [key, value] of Object.entries(rawCharacters)) {
    const item = value && typeof value === "object"
      ? value as Record<string, unknown>
      : {};
    const id = cleanText(item.id || key, 100);
    const name = cleanText(item.name, 100);
    if (!id || !name) continue;
    mergeCharacterEntity(registry, {
      id,
      name,
      aliases: cleanStringList(item.aliases),
      entityTier: normalizeCharacterTier(item.entityTier),
      profileId: cleanText(item.profileId, 100) || null,
      source: cleanText(item.source, 100) || undefined,
      currentSceneId: cleanText(item.currentSceneId, 100) || null,
      currentLocationKey: cleanText(item.currentLocationKey, 140) || null,
      currentStateId: cleanText(item.currentStateId, 100) || null,
      currentStateLabel: cleanText(item.currentStateLabel, 120) || null,
      sourceHotspotId: cleanText(item.sourceHotspotId, 100) || undefined,
      sourceHotspotLabel: cleanText(item.sourceHotspotLabel, 140) || undefined,
      portraitImageUrl: cleanText(item.portraitImageUrl, 700) || undefined,
      portraitCutoutImageUrl: cleanText(item.portraitCutoutImageUrl, 700) || undefined,
      updatedAt: normalizeTimestamp(item.updatedAt, now),
      lastSeenAt: normalizeTimestamp(item.lastSeenAt, 0) || undefined,
    });
  }

  const rawItems = record.items && typeof record.items === "object"
    ? record.items as Record<string, unknown>
    : {};
  for (const [key, value] of Object.entries(rawItems)) {
    const item = value && typeof value === "object"
      ? value as Record<string, unknown>
      : {};
    const id = cleanText(item.id || key, 100);
    const name = cleanText(item.name, 100);
    if (!id || !name) continue;
    mergeItemEntity(registry, {
      id,
      name,
      entityKind: normalizeEntityRole(item.entityKind),
      itemType: normalizeItemType(item.itemType),
      scope: normalizeItemScope(item.scope),
      stackKey: cleanText(item.stackKey, 120) || undefined,
      stackable: typeof item.stackable === "boolean" ? item.stackable : undefined,
      quantity: normalizeQuantity(item.quantity),
      description: cleanLongText(item.description, 500) || undefined,
      source: cleanText(item.source, 140) || undefined,
      ownerCharacterId: cleanText(item.ownerCharacterId, 100) || undefined,
      sourceSceneId: cleanText(item.sourceSceneId, 100) || undefined,
      sourceLocationKey: cleanText(item.sourceLocationKey, 140) || undefined,
      sourceHotspotId: cleanText(item.sourceHotspotId, 100) || undefined,
      sourceHotspotLabel: cleanText(item.sourceHotspotLabel, 140) || undefined,
      pickupMode: normalizePickupMode(item.pickupMode),
      pickupItemId: cleanText(item.pickupItemId, 100) || undefined,
      imageUrl: cleanText(item.imageUrl, 700) || undefined,
      cutoutImageUrl: cleanText(item.cutoutImageUrl, 700) || undefined,
      focusImageUrl: cleanText(item.focusImageUrl, 700) || undefined,
      focusCutoutImageUrl: cleanText(item.focusCutoutImageUrl, 700) || undefined,
      patchImageUrl: cleanText(item.patchImageUrl, 700) || undefined,
      updatedAt: normalizeTimestamp(item.updatedAt, now),
      lastSeenAt: normalizeTimestamp(item.lastSeenAt, 0) || undefined,
    });
  }

  return registry;
}

export function registerScenarioCharacterEntities(
  registryValue: WorldEntityRegistry | null | undefined,
  scenario: Scenario | null | undefined,
) {
  const registry = normalizeWorldEntityRegistry(registryValue);
  for (const profile of scenario?.characterProfiles || []) {
    const name = cleanText(profile.name, 100);
    if (!name) continue;
    const id = cleanText(profile.id, 100) || createWorldCharacterId(name);
    const portrait =
      profile.portraitVariants?.find((variant) => variant.cutoutImage || variant.image) ||
      profile.portraitVariants?.[0];
    mergeCharacterEntity(registry, {
      id,
      name,
      aliases: cleanStringList(profile.aliases),
      entityTier: "dossier",
      profileId: id,
      source: "scenario_profile",
      portraitImageUrl: portrait?.image,
      portraitCutoutImageUrl: portrait?.cutoutImage,
      updatedAt: normalizeTimestamp(portrait?.createdAt, stableEntityTimestamp("scenario_profile", id)),
      lastSeenAt: undefined,
    });
  }
  return registry;
}

export function registerWorldCharacterEntities(
  registryValue: WorldEntityRegistry | null | undefined,
  worldCharacters: Record<string, WorldCharacterState> | null | undefined,
) {
  const registry = normalizeWorldEntityRegistry(registryValue);
  for (const [key, character] of Object.entries(worldCharacters || {})) {
    const id = cleanText(character.id || key, 100);
    const name = cleanText(character.name, 100);
    if (!id || !name) continue;
    if (isNavigationCharacterName(name)) continue;
    const entityTier: WorldCharacterEntityTier = character.profileId
      ? "dossier"
      : character.companion
        ? "world"
        : character.promoted || character.importance === "promoted" || character.importance === "key"
          ? "promoted"
        : character.source === "character_state_package"
          ? "scene_fixed"
          : "world";
    mergeCharacterEntity(registry, {
      id,
      name,
      entityTier,
      profileId: character.profileId || null,
      source: character.source || "world_characters",
      currentSceneId: character.currentSceneId ?? null,
      currentLocationKey: character.currentLocationKey ?? null,
      currentStateId: character.currentStateId ?? null,
      currentStateLabel: character.currentStateLabel ?? null,
      updatedAt: normalizeTimestamp(character.updatedAt, stableEntityTimestamp("world_character", id)),
      lastSeenAt: normalizeTimestamp(character.lastSeenAt, 0) || undefined,
    });
  }
  return registry;
}

function getHotspotEntityName(hotspot: SceneHotspot) {
  return cleanText(
    hotspot.entityName ||
      hotspot.characterName ||
      hotspot.pickupItemName ||
      hotspot.label,
    100,
  );
}

function getHotspotItemScope(
  hotspot: SceneHotspot,
  entityKind: SceneDirectorEntityRole | undefined,
): WorldItemEntityScope {
  if (entityKind === "clue") return "clue";
  if (hotspot.pickupMode === "allowed" || hotspot.pickupMode === "requires_condition") {
    return "scene";
  }
  if (entityKind === "mechanism" || entityKind === "background") return "fixed";
  return "scene";
}

function normalizeSceneObjectPickupMode(value: unknown): WorldItemEntity["pickupMode"] {
  return normalizePickupMode(value) || "none";
}

function getSceneObjectItemScope(
  state: Record<string, unknown>,
  entityKind: SceneDirectorEntityRole | undefined,
): WorldItemEntityScope {
  const scope = normalizeItemScope(state.entityScope || state.scope);
  if (scope !== "temporary") return scope;
  const pickupMode = normalizeSceneObjectPickupMode(state.pickupMode || state.takeMode || state.collectMode);
  if (entityKind === "clue") return "clue";
  if (entityKind === "mechanism" || entityKind === "background" || pickupMode === "none") return "fixed";
  return "scene";
}

function sceneObjectHasEntityMeaning(state: Record<string, unknown>) {
  return Boolean(
    state.entityKind ||
      state.objectClass ||
      state.pickupMode ||
      state.pickupItemName ||
      state.pickupItemId ||
      state.interactionMode ||
      state.hotspotType,
  );
}

function shouldRegisterHotspot(hotspot: SceneHotspot) {
  if (hotspot.generationStatus === "generating" || hotspot.generationStatus === "failed") {
    return false;
  }
  if (hotspot.visible === false && hotspot.patchVisible === false) return false;
  if (hotspot.pickedUpAt) return false;
  return true;
}

function getSceneItemNameKey(value: unknown) {
  return cleanText(value, 120).toLowerCase();
}

export function registerSceneEntities(
  registryValue: WorldEntityRegistry | null | undefined,
  scene: SceneSnapshot | null | undefined,
  worldCharacters?: Record<string, WorldCharacterState> | null,
) {
  return appendSceneEntities(normalizeWorldEntityRegistry(registryValue), scene, worldCharacters);
}

// The single-scene API accepts old save data. A world sync already owns a clean
// registry, so it need not re-read every earlier character for every location.
function appendSceneEntities(
  registry: WorldEntityRegistry,
  scene: SceneSnapshot | null | undefined,
  worldCharacters?: Record<string, WorldCharacterState> | null,
  normalizeChanges = false,
) {
  if (!scene) return registry;
  const changedCharacters: string[] = [];
  const changedItems: string[] = [];
  const now = Date.now();
  const registeredItemHotspotIds = new Set<string>();
  const registeredItemNameKeys = new Set<string>();
  const registeredItemEntityIds = new Set<string>();

  for (const hotspot of scene.hotspots || []) {
    if (!shouldRegisterHotspot(hotspot)) continue;
    if (isNavigationHotspot(hotspot)) continue;
    if (isOpeningEventAnchorHotspot(hotspot)) continue;
    const entityKind = normalizeEntityRole(hotspot.entityKind);
    const explicitCharacter = Boolean(
      hotspot.characterName ||
        hotspot.characterId ||
        hotspot.focusVisualKind === "character" ||
        hotspot.focusDisplayMode === "dialogue-portrait" ||
        hotspot.focusDisplayMode === "dialogue-bust",
    );
    const explicitObject =
      Boolean(entityKind) ||
      Boolean(hotspot.pickupMode || hotspot.pickupItemName || hotspot.pickupItemId) ||
      Boolean(
        entityKind !== "character" &&
          hotspot.focusVisualKind &&
          hotspot.focusVisualKind !== "character",
      ) ||
      Boolean(hotspot.focusImageUrl || hotspot.focusCutoutImageUrl) ||
      Boolean(hotspot.patchImageUrl);
    if (
      (hotspot.type === "entrance" || hotspot.type === "return") &&
      !explicitCharacter &&
      !explicitObject
    ) {
      continue;
    }
    if (!explicitCharacter && !explicitObject) continue;
    const entityName = getHotspotEntityName(hotspot);
    if (!entityName) continue;
    const sourceUpdatedAt = normalizeTimestamp(
      hotspot.createdAt,
      stableEntityTimestamp("scene_hotspot", scene.id, hotspot.id),
    );

    if (entityKind === "character" || explicitCharacter) {
      const id = cleanText(hotspot.characterId, 100) || createWorldCharacterId(entityName);
      const character = worldCharacters?.[id];
      changedCharacters.push(id);
      mergeCharacterEntity(registry, {
        id,
        name: cleanText(hotspot.characterName || hotspot.entityName || character?.name, 100) || entityName,
        entityTier: character?.profileId
          ? "dossier"
          : character?.companion
            ? "world"
            : "scene_fixed",
        profileId: character?.profileId || null,
        source: hotspot.characterStatePackageId ? "scene_state_package" : "scene_hotspot",
        currentSceneId: scene.id,
        currentLocationKey: scene.locationKey,
        currentStateId: hotspot.characterStateId || character?.currentStateId || null,
        currentStateLabel: hotspot.label || character?.currentStateLabel || null,
        sourceHotspotId: hotspot.id,
        sourceHotspotLabel: hotspot.label,
        updatedAt: sourceUpdatedAt,
        lastSeenAt: now,
      });
      continue;
    }

    const scope = getHotspotItemScope(hotspot, entityKind);
    const entityHotspotKey =
      hotspot.directorEntityId ||
      hotspot.linkedPatchHotspotId ||
      hotspot.id;
    const id =
      cleanText(hotspot.pickupItemId, 100) ||
      (hotspot.pickupMode === "allowed"
        ? `picked_${hotspot.id}`
        : createWorldItemEntityId(entityName, {
            sceneId: scene.id,
            hotspotId: entityHotspotKey,
            scope,
          }));
    changedItems.push(id);
    mergeItemEntity(registry, {
      id,
      name: cleanText(hotspot.pickupItemName || entityName, 100) || id,
      entityKind: entityKind || "item",
      itemType: normalizeItemType(hotspot.pickupItemType),
      scope,
      stackKey: cleanText(hotspot.pickupItemName || entityName, 100).toLowerCase() || id,
      stackable: true,
      quantity: normalizeQuantity(hotspot.pickupQuantity),
      description: cleanLongText(hotspot.pickupDescription || hotspot.content, 500) || undefined,
      source: scene.title || scene.locationKey,
      sourceSceneId: scene.id,
      sourceLocationKey: scene.locationKey,
      sourceHotspotId: hotspot.id,
      sourceHotspotLabel: hotspot.label,
      pickupMode: normalizePickupMode(hotspot.pickupMode) || "none",
      pickupItemId: cleanText(hotspot.pickupItemId, 100) || undefined,
      imageUrl: hotspot.focusImageUrl || hotspot.patchImageUrl || hotspot.compositeImageUrl,
      cutoutImageUrl: hotspot.focusCutoutImageUrl,
      focusImageUrl: hotspot.focusImageUrl,
      focusCutoutImageUrl: hotspot.focusCutoutImageUrl,
      patchImageUrl: hotspot.patchImageUrl,
      updatedAt: sourceUpdatedAt,
      lastSeenAt: now,
    });
    registeredItemHotspotIds.add(hotspot.id);
    const itemNameKey = getSceneItemNameKey(hotspot.pickupItemName || entityName);
    if (itemNameKey) registeredItemNameKeys.add(itemNameKey);
    const pickupItemId = cleanText(hotspot.pickupItemId, 100);
    if (pickupItemId) registeredItemEntityIds.add(pickupItemId);
    const directorEntityId = cleanText(hotspot.directorEntityId, 100);
    if (directorEntityId) registeredItemEntityIds.add(directorEntityId);
  }

  const hotspotIds = new Set((scene.hotspots || []).map((hotspot) => hotspot.id));
  for (const object of scene.objects || []) {
    if (!object || !object.id || hotspotIds.has(object.id)) continue;
    if (isOpeningEventAnchorObject(object)) continue;
    if (isSystemSceneMetadataId(object.id)) continue;
    const state = object.state && typeof object.state === "object"
      ? object.state as Record<string, unknown>
      : {};
    if (state.visible === false || state.hiddenByNewCharacterPackage) continue;
    if (!sceneObjectHasEntityMeaning(state)) continue;
    const entityName = cleanText(
      state.entityName ||
        state.pickupItemName ||
        state.name ||
        object.name,
      100,
    );
    if (!entityName) continue;
    const entityKind = normalizeEntityRole(state.entityKind || state.objectClass || state.kind);
    if (entityKind === "character") continue;
    const sourceHotspotId = cleanText(state.hotspotId, 100);
    const objectEntityId = cleanText(state.pickupItemId, 100) || cleanText(state.entityId, 100) || cleanText(object.id, 100);
    const objectNameKey = getSceneItemNameKey(state.pickupItemName || entityName);
    const objectSource = cleanText(state.source, 100);
    if (
      (sourceHotspotId && registeredItemHotspotIds.has(sourceHotspotId)) ||
      (objectEntityId && registeredItemEntityIds.has(objectEntityId)) ||
      (objectNameKey && registeredItemNameKeys.has(objectNameKey)) ||
      (objectSource === "light_scene_blueprint" && objectNameKey && registeredItemNameKeys.has(objectNameKey))
    ) {
      continue;
    }
    const scope = getSceneObjectItemScope(state, entityKind);
    const pickupMode = normalizeSceneObjectPickupMode(
      state.pickupMode || state.takeMode || state.collectMode,
    );
    const id =
      cleanText(state.pickupItemId, 100) ||
      cleanText(state.entityId, 100) ||
      createWorldItemEntityId(entityName, {
        sceneId: scene.id,
        hotspotId: object.id,
        scope,
      });
    const sourceUpdatedAt = stableEntityTimestamp("scene_object", scene.id, object.id);
    changedItems.push(id);
    mergeItemEntity(registry, {
      id,
      name: cleanText(state.pickupItemName || entityName, 100) || id,
      entityKind: entityKind || "item",
      itemType: normalizeItemType(state.pickupItemType || state.itemType || state.type),
      scope,
      stackKey: cleanText(state.pickupItemName || entityName, 100).toLowerCase() || id,
      stackable: true,
      quantity: normalizeQuantity(state.pickupQuantity || state.quantity),
      description: cleanLongText(object.description || state.description || state.content, 500) || undefined,
      source: scene.title || scene.locationKey,
      sourceSceneId: scene.id,
      sourceLocationKey: scene.locationKey,
      sourceHotspotId: object.id,
      sourceHotspotLabel: object.name,
      pickupMode,
      pickupItemId: cleanText(state.pickupItemId, 100) || undefined,
      imageUrl: cleanText(state.imageUrl || state.focusImageUrl || state.patchImageUrl, 700) || undefined,
      cutoutImageUrl: cleanText(state.cutoutImageUrl || state.focusCutoutImageUrl, 700) || undefined,
      focusImageUrl: cleanText(state.focusImageUrl, 700) || undefined,
      focusCutoutImageUrl: cleanText(state.focusCutoutImageUrl, 700) || undefined,
      patchImageUrl: cleanText(state.patchImageUrl, 700) || undefined,
      updatedAt: sourceUpdatedAt,
      lastSeenAt: now,
    });
  }

  if (!normalizeChanges || !(changedCharacters.length || changedItems.length)) return registry;
  // Preserve the single-scene API's normalization between locations, including
  // aliases, truncated fields and duplicate ids in imported worlds. Noncanonical
  // keys can collide with other rows, so those still need the full merge.
  const noncanonical = (id: string) => cleanText(id, 100) !== id;
  if (changedCharacters.some(noncanonical) || changedItems.some(noncanonical)) {
    return normalizeWorldEntityRegistry(registry);
  }
  const changed = normalizeWorldEntityRegistry({
    characters: Object.fromEntries(changedCharacters.map(id => [id, registry.characters[id]])),
    items: Object.fromEntries(changedItems.map(id => [id, registry.items[id]])),
    updatedAt: registry.updatedAt,
  });
  for (const id of changedCharacters) setEntry(registry.characters, id, changed.characters[id]);
  for (const id of changedItems) setEntry(registry.items, id, changed.items[id]);
  return registry;
}

export function registerInventoryEntities(
  registryValue: WorldEntityRegistry | null | undefined,
  inventory: WorldInventoryItem[] | null | undefined,
) {
  let registry = normalizeWorldEntityRegistry(registryValue);
  const inventoryIds = new Set(
    (inventory || []).map((item) => cleanText(item.entityId || item.id, 100)).filter(Boolean),
  );
  const items = { ...registry.items };
  for (const [id, item] of Object.entries(items)) {
    if (item.scope === "inventory" && !inventoryIds.has(id)) {
      delete items[id];
    }
  }
  registry = {
    ...registry,
    items,
  };

  for (const item of inventory || []) {
    const name = cleanText(item.name, 100);
    if (!name) continue;
    const id = cleanText(item.entityId || item.id, 100) || createWorldItemEntityId(name, { scope: "inventory" });
    mergeItemEntity(registry, {
      id,
      name,
      entityKind: "item",
      itemType: normalizeItemType(item.type),
      scope: "inventory",
      stackKey: name.toLowerCase(),
      stackable: true,
      quantity: normalizeQuantity(item.quantity) || 1,
      description: cleanLongText(item.description, 500) || undefined,
      source: cleanText(item.source, 140) || undefined,
      sourceSceneId: item.sourceSceneId,
      sourceLocationKey: item.sourceLocationKey,
      sourceHotspotId: item.sourceHotspotId,
      sourceHotspotLabel: item.sourceHotspotLabel,
      imageUrl: item.imageUrl,
      cutoutImageUrl: item.cutoutImageUrl,
      updatedAt: normalizeTimestamp(item.updatedAt, stableEntityTimestamp("inventory", id, name)),
      lastSeenAt: normalizeTimestamp(item.updatedAt),
    });
  }
  return registry;
}

export function registerWorldUpdateEntities(
  registryValue: WorldEntityRegistry | null | undefined,
  updates: WorldStateUpdate[] | null | undefined,
  context?: { sceneId?: string | null; locationKey?: string | null },
) {
  let registry = normalizeWorldEntityRegistry(registryValue);
  if (!Array.isArray(updates)) return registry;
  const now = Date.now();

  for (const update of updates) {
    if (!update || typeof update !== "object") continue;
    if (update.kind === "character") {
      const name = cleanText(update.characterName || update.name || update.title, 100);
      if (isNavigationCharacterName(name)) continue;
      const id =
        cleanText(update.characterId || update.entityId || update.id, 100) ||
        (name ? createWorldCharacterId(name) : "");
      if (!id || !name) continue;
      if (update.operation === "remove") {
        const { [id]: _removed, ...characters } = registry.characters;
        registry = { ...registry, characters, updatedAt: now };
        continue;
      }
      mergeCharacterEntity(registry, {
        id,
        name,
        entityTier: "world",
        source: "world_update",
        currentSceneId: update.currentSceneId ?? context?.sceneId ?? null,
        currentLocationKey: update.currentLocationKey ?? context?.locationKey ?? null,
        currentStateId: update.currentStateId ?? null,
        currentStateLabel: update.currentStateLabel ?? null,
        updatedAt: now,
        lastSeenAt: now,
      });
      continue;
    }

    if (update.kind === "inventory") {
      const name = cleanText(update.name || update.title, 100);
      const id =
        cleanText(update.entityId || update.id, 100) ||
        (name ? createWorldItemEntityId(name, { scope: "inventory" }) : "");
      if (!id || !name) continue;
      if (update.operation === "remove") {
        const existing = registry.items[id];
        if (existing?.scope === "inventory") {
          const { [id]: _removed, ...items } = registry.items;
          registry = { ...registry, items, updatedAt: now };
        }
        continue;
      }
      mergeItemEntity(registry, {
        id,
        name,
        entityKind: normalizeEntityRole(update.entityKind) || "item",
        itemType: normalizeItemType(update.itemType || update.type),
        scope: update.entityScope || "inventory",
        stackKey: name.toLowerCase(),
        stackable: true,
        quantity: normalizeQuantity(update.quantity) || 1,
        description: cleanLongText(update.description || update.content, 500) || undefined,
        source: cleanText(update.source || update.reason, 140) || undefined,
        ownerCharacterId: cleanText(update.ownerCharacterId, 100) || undefined,
        sourceSceneId: cleanText(update.sourceSceneId || context?.sceneId, 100) || undefined,
        sourceLocationKey: cleanText(update.sourceLocationKey || context?.locationKey, 140) || undefined,
        sourceHotspotId: cleanText(update.sourceHotspotId, 100) || undefined,
        sourceHotspotLabel: cleanText(update.sourceHotspotLabel, 140) || undefined,
        imageUrl: cleanText(update.imageUrl, 700) || undefined,
        cutoutImageUrl: cleanText(update.cutoutImageUrl, 700) || undefined,
        updatedAt: now,
        lastSeenAt: now,
      });
    }
  }

  return registry;
}

export function syncWorldEntityRegistryInState(
  state: WorldState,
  options: {
    scenario?: Scenario | null;
    scenes?: SceneSnapshot[] | null;
    worldCharacters?: Record<string, WorldCharacterState> | null;
  } = {},
): WorldState {
  const existing = normalizeWorldEntityRegistry(state.entities);
  const inventoryItems = (state.inventory || [])
    .map((item) => ({
      id: cleanText(item.entityId || item.id, 100),
      sourceHotspotId: cleanText(item.sourceHotspotId, 100),
    }))
    .filter((item) => item.id || item.sourceHotspotId);
  const inventoryItemIds = new Set(inventoryItems.map((item) => item.id).filter(Boolean));
  const inventorySourceHotspotIds = new Set(
    inventoryItems.map((item) => item.sourceHotspotId).filter(Boolean),
  );
  let registry: WorldEntityRegistry = {
    version: 1,
    characters: Object.fromEntries(
      Object.entries(existing.characters).filter(
        ([, character]) =>
          !isNavigationCharacterName(character.name) &&
          (character.entityTier === "temporary" || hasVisual(character)),
      ),
    ),
    items: Object.fromEntries(
      Object.entries(existing.items).filter(([, item]) => item.scope === "shop" || item.scope === "temporary"),
    ),
    updatedAt: existing.updatedAt,
  };
  registry = registerScenarioCharacterEntities(registry, options.scenario);
  registry = registerWorldCharacterEntities(registry, options.worldCharacters);
  const scenes = options.scenes || [];
  if (scenes.length) registry = normalizeWorldEntityRegistry(registry);
  for (let i = 0; i < scenes.length; i++) {
    registry = appendSceneEntities(registry, scenes[i], options.worldCharacters, i + 1 < scenes.length);
  }
  if (inventoryItemIds.size || inventorySourceHotspotIds.size) {
    registry = {
      ...registry,
      items: Object.fromEntries(
        Object.entries(registry.items).filter(([id, item]) => {
          if (item.scope === "inventory") return true;
          if (inventoryItemIds.has(id)) return false;
          if (
            item.pickupMode === "allowed" &&
            item.sourceHotspotId &&
            inventorySourceHotspotIds.has(item.sourceHotspotId)
          ) {
            return false;
          }
          return true;
        }),
      ),
    };
  }
  registry = registerInventoryEntities(registry, state.inventory);
  return {
    ...state,
    entities: registry,
  };
}

export function getWorldEntityRegistrySignature(registryValue: unknown) {
  const registry = normalizeWorldEntityRegistry(registryValue);
  const characters = Object.values(registry.characters)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((item) => [
      item.id,
      item.name,
      item.entityTier,
      item.profileId || "",
      item.currentSceneId || "",
      item.currentLocationKey || "",
      item.currentStateId || "",
      item.visualReady ? 1 : 0,
      item.updatedAt || 0,
    ]);
  const items = Object.values(registry.items)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((item) => [
      item.id,
      item.name,
      item.scope,
      item.entityKind || "",
      item.itemType || "",
      item.quantity || 0,
      item.sourceSceneId || "",
      item.sourceHotspotId || "",
      item.visualReady ? 1 : 0,
      item.updatedAt || 0,
    ]);
  return JSON.stringify({ characters, items });
}
