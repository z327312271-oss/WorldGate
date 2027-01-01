import type {
  LightSceneRegistryPickupItem,
  RenewableResourceBatchEntry,
  RenewableResourceDefinition,
  RenewableResourceRarity,
  RenewableResourceSpawnSlot,
  SceneHotspot,
  SceneResourceEcology,
  SceneSnapshot,
  StatusStepEffect,
  WorldInventoryItemType,
} from "../types/game";

const DAY_MINUTES = 1440;
const DEFAULT_POOL_SIZE = 8;
const MAX_POOL_SIZE = 12;
const MAX_WORLD_RESOURCE_TYPES = 48;
const rarityOrder: RenewableResourceRarity[] = ["common", "uncommon", "rare"];
function cleanText(value: unknown, maxLength = 180) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function resourceKey(value: unknown) {
  return cleanText(value, 100).toLowerCase().replace(/\s+/g, "");
}

function hash(value: string) {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return result >>> 0;
}

function normalizeRarity(value: unknown): RenewableResourceRarity {
  return rarityOrder.includes(value as RenewableResourceRarity)
    ? value as RenewableResourceRarity
    : "common";
}

function normalizeConsumableEffects(value: unknown, allowedStatusIds: Set<string>): StatusStepEffect[] {
  const effects: StatusStepEffect[] = [];
  const used = new Set<string>();
  for (const raw of Array.isArray(value) ? value : []) {
    if (!raw || typeof raw !== "object") continue;
    const record = raw as Partial<StatusStepEffect>;
    const statusId = cleanText(record.statusId, 80);
    const steps = Number(record.steps);
    if (
      !allowedStatusIds.has(statusId) ||
      used.has(statusId) ||
      !Number.isInteger(steps) ||
      steps === 0
    ) continue;
    used.add(statusId);
    effects.push({ statusId, steps: Math.max(-3, Math.min(3, steps)) });
    if (effects.length >= 2) break;
  }
  return effects;
}

function shiftLocalRarity(base: RenewableResourceRarity, seed: string) {
  const roll = hash(seed) % 10;
  const baseIndex = rarityOrder.indexOf(base);
  const shift = roll < 2 ? -1 : roll > 7 ? 1 : 0;
  return rarityOrder[Math.max(0, Math.min(rarityOrder.length - 1, baseIndex + shift))];
}

function quantityRange(rarity: RenewableResourceRarity) {
  if (rarity === "rare") return [1, 1] as const;
  if (rarity === "uncommon") return [1, 2] as const;
  return [1, 3] as const;
}

function normalizeDefinition(
  item: LightSceneRegistryPickupItem,
  ecologyId: string,
  allowedStatusIds: Set<string>,
): RenewableResourceDefinition | null {
  const name = cleanText(item.name, 80);
  if (!name || item.pickupMode !== "allowed") return null;
  const id = cleanText(item.id, 100) || `resource_${resourceKey(name)}`;
  const baseRarity = normalizeRarity(item.rarity);
  const localRarity = shiftLocalRarity(baseRarity, `${ecologyId}:${id}`);
  const [quantityMin, quantityMax] = quantityRange(localRarity);
  const useEffects = item.itemType === "consumable"
    ? normalizeConsumableEffects(item.useEffects, allowedStatusIds)
    : [];
  const itemType: WorldInventoryItemType = useEffects.length ? "consumable" : "common";
  return {
    id,
    name,
    description: cleanText(item.description, 500) || undefined,
    itemType,
    usable: useEffects.length > 0,
    consumeOnUse: useEffects.length > 0,
    useEffects: useEffects.length ? useEffects : undefined,
    placementHint: cleanText(item.placementHint, 180) || undefined,
    baseRarity,
    localRarity,
    quantityMin,
    quantityMax,
  };
}

function uniqueDefinitions(definitions: RenewableResourceDefinition[]) {
  const seen = new Set<string>();
  return definitions.filter((definition) => {
    const key = resourceKey(definition.name) || resourceKey(definition.id);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function orderedSample(
  definitions: RenewableResourceDefinition[],
  count: number,
  seed: string,
) {
  return [...definitions]
    .sort((left, right) => hash(`${seed}:${left.id}`) - hash(`${seed}:${right.id}`))
    .slice(0, Math.max(0, count));
}

function collectWorldDefinitions(scenes: Record<string, SceneSnapshot>) {
  return uniqueDefinitions(
    Object.values(scenes).flatMap((scene) =>
      Array.isArray(scene.resourceEcology?.pool) ? scene.resourceEcology.pool : [],
    ),
  ).slice(0, MAX_WORLD_RESOURCE_TYPES);
}

function hasUsableEcology(value: SceneResourceEcology | undefined): value is SceneResourceEcology {
  return Boolean(
    value &&
      Array.isArray(value.pool) &&
      Array.isArray(value.currentBatch) &&
      Array.isArray(value.spawnSlots) &&
      Number.isFinite(value.nextRefreshAtMinutes) &&
      Number.isFinite(value.refreshEveryMinutes) &&
      value.refreshEveryMinutes > 0,
  );
}

function applyLocalRarity(definition: RenewableResourceDefinition, ecologyId: string) {
  const localRarity = shiftLocalRarity(definition.baseRarity, `${ecologyId}:${definition.id}`);
  const [quantityMin, quantityMax] = quantityRange(localRarity);
  return { ...definition, localRarity, quantityMin, quantityMax };
}

function composePool(params: {
  ecologyId: string;
  pickupItems: LightSceneRegistryPickupItem[];
  allowedStatusIds: Set<string>;
  parentSceneId?: string;
  scenes: Record<string, SceneSnapshot>;
}) {
  const modelDefinitions = uniqueDefinitions(
    params.pickupItems
      .map((item) => normalizeDefinition(item, params.ecologyId, params.allowedStatusIds))
      .filter((item): item is RenewableResourceDefinition => Boolean(item)),
  ).slice(0, MAX_POOL_SIZE);
  const worldDefinitions = collectWorldDefinitions(params.scenes);
  if (!worldDefinitions.length) return modelDefinitions.slice(0, DEFAULT_POOL_SIZE);

  const worldByKey = new Map(
    worldDefinitions.flatMap((definition) => [
      [resourceKey(definition.id), definition],
      [resourceKey(definition.name), definition],
    ]),
  );
  const parentEcology = params.parentSceneId
    ? params.scenes[params.parentSceneId]?.resourceEcology
    : undefined;
  const parentPool = Array.isArray(parentEcology?.pool) ? parentEcology.pool : [];
  const inherited = orderedSample(parentPool, 3, `${params.ecologyId}:inherit`);
  const modelReuse = modelDefinitions
    .map((definition) => worldByKey.get(resourceKey(definition.id)) || worldByKey.get(resourceKey(definition.name)))
    .filter((item): item is RenewableResourceDefinition => Boolean(item));
  const reused = orderedSample(
    uniqueDefinitions([...modelReuse, ...worldDefinitions]).filter(
      (definition) => !inherited.some((item) => resourceKey(item.name) === resourceKey(definition.name)),
    ),
    4,
    `${params.ecologyId}:reuse`,
  );
  const mayAddNewType = worldDefinitions.length < MAX_WORLD_RESOURCE_TYPES;
  const novel = mayAddNewType
    ? modelDefinitions.find(
        (definition) =>
          !worldByKey.has(resourceKey(definition.id)) &&
          !worldByKey.has(resourceKey(definition.name)),
      )
    : undefined;
  const selected = uniqueDefinitions([
    ...inherited,
    ...reused,
    ...(novel ? [novel] : []),
    ...orderedSample(worldDefinitions, DEFAULT_POOL_SIZE, `${params.ecologyId}:fill`),
  ]).slice(0, DEFAULT_POOL_SIZE);
  return selected.map((definition) => applyLocalRarity(definition, params.ecologyId));
}

function createBatch(ecology: Pick<SceneResourceEcology, "id" | "pool" | "refreshIndex">) {
  const visibleCount = Math.min(
    ecology.pool.length,
    ecology.pool.length >= 4 && hash(`${ecology.id}:${ecology.refreshIndex}:count`) % 2 ? 4 : 3,
  );
  const weights: Record<RenewableResourceRarity, number> = {
    common: 100,
    uncommon: 35,
    rare: 10,
  };
  return ecology.pool
    .map((definition) => {
      const unit = (hash(`${ecology.id}:${ecology.refreshIndex}:${definition.id}:pick`) + 1) / 4294967297;
      return { definition, score: -Math.log(unit) / weights[definition.localRarity] };
    })
    .sort((left, right) => left.score - right.score)
    .slice(0, visibleCount)
    .map(({ definition }, slotIndex): RenewableResourceBatchEntry => {
      const spread = definition.quantityMax - definition.quantityMin + 1;
      const quantity = definition.quantityMin + (
        hash(`${ecology.id}:${ecology.refreshIndex}:${definition.id}:quantity`) % spread
      );
      return {
        id: `${ecology.id}_${ecology.refreshIndex}_${slotIndex}_${definition.id}`,
        resourceId: definition.id,
        quantity,
        slotIndex,
      };
    });
}

export function createSceneResourceEcology(params: {
  scene: SceneSnapshot;
  pickupItems: LightSceneRegistryPickupItem[];
  scenes: Record<string, SceneSnapshot>;
  totalMinutes: number;
  playerStatusIds?: Iterable<string>;
}) {
  const ecologyId = `resource_ecology_${params.scene.id}`;
  const pool = composePool({
    ecologyId,
    pickupItems: params.pickupItems,
    allowedStatusIds: new Set(params.playerStatusIds || []),
    parentSceneId: params.scene.parentSceneId,
    scenes: params.scenes,
  });
  if (!pool.length) return null;
  const ecology: SceneResourceEcology = {
    version: 1,
    id: ecologyId,
    sceneId: params.scene.id,
    locationKey: params.scene.locationKey,
    refreshEveryMinutes: DAY_MINUTES,
    nextRefreshAtMinutes: (Math.floor(Math.max(0, params.totalMinutes) / DAY_MINUTES) + 1) * DAY_MINUTES,
    refreshIndex: 0,
    pool,
    currentBatch: [],
    spawnSlots: [],
  };
  ecology.currentBatch = createBatch(ecology);
  return ecology;
}

export function getCurrentResourcePickupItems(ecology: SceneResourceEcology) {
  return ecology.currentBatch
    .filter((entry) => entry.collectedAtMinutes == null)
    .map((entry): LightSceneRegistryPickupItem | null => {
      const definition = ecology.pool.find((item) => item.id === entry.resourceId);
      if (!definition) return null;
      return {
        id: definition.id,
        name: definition.name,
        description: definition.description,
        itemType: definition.itemType,
        rarity: definition.localRarity,
        pickupMode: "allowed",
        quantity: entry.quantity,
        usable: definition.usable,
        consumeOnUse: definition.consumeOnUse,
        useEffects: definition.useEffects,
        placementHint: definition.placementHint,
      };
    })
    .filter((item): item is LightSceneRegistryPickupItem => Boolean(item));
}

const fallbackSlots: RenewableResourceSpawnSlot[] = [
  { x: 0.2, y: 0.62, width: 0.08, height: 0.1 },
  { x: 0.4, y: 0.52, width: 0.08, height: 0.1 },
  { x: 0.62, y: 0.64, width: 0.08, height: 0.1 },
  { x: 0.82, y: 0.54, width: 0.08, height: 0.1 },
];

function slotFromHotspot(hotspot: SceneHotspot): RenewableResourceSpawnSlot {
  return {
    x: hotspot.x,
    y: hotspot.y,
    yaw: hotspot.yaw,
    pitch: hotspot.pitch,
    width: hotspot.width,
    height: hotspot.height,
    bounds: hotspot.bounds,
  };
}

function createResourceHotspot(
  scene: SceneSnapshot,
  ecology: SceneResourceEcology,
  entry: RenewableResourceBatchEntry,
  definition: RenewableResourceDefinition,
  slot: RenewableResourceSpawnSlot,
  existing?: SceneHotspot,
): SceneHotspot {
  const width = slot.width || 0.08;
  const height = slot.height || 0.1;
  return {
    ...(existing || {}),
    id: existing?.id || `resource_${scene.id}_${ecology.refreshIndex}_${entry.slotIndex}_${definition.id}`,
    type: "note",
    label: definition.name,
    x: slot.x,
    y: slot.y,
    yaw: slot.yaw,
    pitch: slot.pitch,
    width,
    height,
    bounds: slot.bounds || {
      minX: Math.max(0, slot.x - width / 2),
      maxX: Math.min(1, slot.x + width / 2),
      minY: Math.max(0, slot.y - height / 2),
      maxY: Math.min(1, slot.y + height / 2),
    },
    content: definition.description || `${definition.name}就在这里，可以拾取。`,
    sourceSceneId: scene.id,
    baseImageId: scene.activeImageId,
    entityKind: "item",
    entityName: definition.name,
    interactionMode: "inspect",
    objectClass: "independent",
    pickupMode: "allowed",
    pickupItemId: definition.id,
    pickupItemName: definition.name,
    pickupItemType: definition.itemType,
    pickupQuantity: entry.quantity,
    pickupDescription: definition.description,
    pickupUsable: definition.usable,
    pickupConsumeOnUse: definition.consumeOnUse,
    pickupUseEffects: definition.useEffects,
    pickupRemoveHotspot: true,
    focusImageUrl: existing?.focusImageUrl || definition.focusImageUrl,
    focusCutoutImageUrl: existing?.focusCutoutImageUrl || definition.focusCutoutImageUrl,
    focusVisualStatus:
      existing?.focusVisualStatus ||
      (definition.focusImageUrl || definition.focusCutoutImageUrl ? "ready" : undefined),
    focusVisualKind: "object",
    focusDisplayMode: "inspect-object",
    resourceEcologyId: ecology.id,
    resourceBatchEntryId: entry.id,
    resourceDefinitionId: definition.id,
    createdByAction: "renewable_resource_ecology",
    createdAt: existing?.createdAt || Date.now(),
    expandedByDefault: false,
  };
}

function captureResourceAssets(ecology: SceneResourceEcology, hotspots: SceneHotspot[]) {
  return {
    ...ecology,
    pool: ecology.pool.map((definition) => {
      const hotspot = hotspots.find(
        (item) => item.resourceDefinitionId === definition.id &&
          Boolean(item.focusImageUrl || item.focusCutoutImageUrl),
      );
      return hotspot
        ? {
            ...definition,
            focusImageUrl: hotspot.focusImageUrl || definition.focusImageUrl,
            focusCutoutImageUrl: hotspot.focusCutoutImageUrl || definition.focusCutoutImageUrl,
          }
        : definition;
    }),
  };
}

export function bindSceneResourceEcology(
  scene: SceneSnapshot,
  sourceEcology: SceneResourceEcology,
) {
  let ecology = captureResourceAssets(sourceEcology, scene.hotspots || []);
  const claimedIds = new Set<string>();
  const resourceHotspots = ecology.currentBatch
    .filter((entry) => entry.collectedAtMinutes == null)
    .map((entry) => {
      const definition = ecology.pool.find((item) => item.id === entry.resourceId);
      if (!definition) return null;
      const existing = (scene.hotspots || []).find((hotspot) => {
        if (claimedIds.has(hotspot.id) || hotspot.pickupMode !== "allowed") return false;
        return hotspot.pickupItemId === definition.id || resourceKey(hotspot.pickupItemName) === resourceKey(definition.name);
      });
      if (existing) claimedIds.add(existing.id);
      const sourceSlot = existing
        ? slotFromHotspot(existing)
        : ecology.spawnSlots[entry.slotIndex] || fallbackSlots[entry.slotIndex] || fallbackSlots[0];
      const slot = {
        ...sourceSlot,
        yaw: typeof sourceSlot.yaw === "number"
          ? sourceSlot.yaw
          : (Math.min(0.96, Math.max(0.04, sourceSlot.x)) - 0.5) * 1.05,
        pitch: typeof sourceSlot.pitch === "number"
          ? sourceSlot.pitch
          : (0.5 - Math.min(0.96, Math.max(0.04, sourceSlot.y))) * 1.25,
      };
      ecology = {
        ...ecology,
        spawnSlots: ecology.spawnSlots.map((item, index) => index === entry.slotIndex ? slot : item),
      };
      if (!ecology.spawnSlots[entry.slotIndex]) {
        const slots = [...ecology.spawnSlots];
        slots[entry.slotIndex] = slot;
        ecology = { ...ecology, spawnSlots: slots };
      }
      return createResourceHotspot(scene, ecology, entry, definition, slot, existing);
    })
    .filter((hotspot): hotspot is SceneHotspot => Boolean(hotspot));
  const previousResourceIds = new Set(
    (scene.hotspots || [])
      .filter((hotspot) => hotspot.resourceEcologyId === ecology.id || claimedIds.has(hotspot.id))
      .map((hotspot) => hotspot.id),
  );
  const objects = (scene.objects || []).filter((object) => {
    const hotspotId = cleanText(object.state?.hotspotId, 140);
    return object.state?.resourceEcologyId !== ecology.id && !previousResourceIds.has(hotspotId);
  });
  const resourceObjects = resourceHotspots.map((hotspot) => ({
    id: hotspot.id,
    name: hotspot.pickupItemName || hotspot.label,
    description: hotspot.content || hotspot.label,
    state: {
      source: "renewable_resource_ecology",
      hotspotId: hotspot.id,
      resourceEcologyId: ecology.id,
      resourceDefinitionId: hotspot.resourceDefinitionId,
      entityKind: "item",
      entityName: hotspot.pickupItemName,
      objectClass: "independent",
      pickupMode: "allowed",
      pickupItemId: hotspot.pickupItemId,
      pickupItemName: hotspot.pickupItemName,
      pickupItemType: hotspot.pickupItemType,
    },
  }));
  return {
    ...scene,
    resourceEcology: ecology,
    hotspots: [
      ...(scene.hotspots || []).filter((hotspot) => !previousResourceIds.has(hotspot.id)),
      ...resourceHotspots,
    ],
    objects: [...objects, ...resourceObjects].slice(-60),
  };
}

export function markResourceHotspotCollected(
  scene: SceneSnapshot,
  hotspot: SceneHotspot,
  totalMinutes: number,
) {
  if (!hasUsableEcology(scene.resourceEcology) || hotspot.resourceEcologyId !== scene.resourceEcology.id) return scene;
  const ecology = captureResourceAssets(scene.resourceEcology, [hotspot]);
  return {
    ...scene,
    resourceEcology: {
      ...ecology,
      currentBatch: ecology.currentBatch.map((entry) =>
        entry.id === hotspot.resourceBatchEntryId
          ? { ...entry, collectedAtMinutes: Math.max(0, Math.floor(totalMinutes)) }
          : entry,
      ),
    },
  };
}

export function refreshRenewableResourcesInScenes(
  scenes: Record<string, SceneSnapshot>,
  totalMinutes: number,
) {
  let changed = false;
  const nextScenes = Object.fromEntries(
    Object.entries(scenes).map(([sceneId, scene]) => {
      const current = scene.resourceEcology;
      if (!hasUsableEcology(current)) return [sceneId, scene];
      const needsAnchorRepair = current.currentBatch.some((entry) =>
        entry.collectedAtMinutes == null && !(scene.hotspots || []).some((hotspot) =>
          hotspot.resourceBatchEntryId === entry.id &&
          typeof hotspot.yaw === "number" &&
          typeof hotspot.pitch === "number",
        ),
      );
      if (totalMinutes < current.nextRefreshAtMinutes) {
        if (!needsAnchorRepair) return [sceneId, scene];
        changed = true;
        return [sceneId, bindSceneResourceEcology(scene, current)];
      }
      const elapsed = Math.floor(
        (totalMinutes - current.nextRefreshAtMinutes) / current.refreshEveryMinutes,
      ) + 1;
      const ecology = captureResourceAssets({
        ...current,
        refreshIndex: current.refreshIndex + elapsed,
        nextRefreshAtMinutes: current.nextRefreshAtMinutes + elapsed * current.refreshEveryMinutes,
        currentBatch: [],
      }, scene.hotspots || []);
      ecology.currentBatch = createBatch(ecology);
      changed = true;
      return [sceneId, bindSceneResourceEcology(scene, ecology)];
    }),
  );
  return { changed, scenes: changed ? nextScenes : scenes };
}
