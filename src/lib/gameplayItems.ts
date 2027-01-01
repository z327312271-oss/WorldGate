import type {
  Scenario,
  ScenarioEquipmentSlot,
  ScenarioEquipmentTargetId,
  ScenarioItemDefinition,
  StatusPanelLogEntry,
  StatusPanelValues,
  StatusStepEffect,
  WorldInventoryItem,
  WorldInventoryItemType,
  WorldState,
} from "../types/game";
import {
  applyStatusUpdates,
  normalizeStatusPanel,
} from "./statusPanel";

const itemTypes = new Set<WorldInventoryItemType>([
  "common",
  "consumable",
  "equipment",
  "skill",
  "key",
  "quest",
  "clue",
]);

export const equipmentTargetOptions: Array<{ id: ScenarioEquipmentTargetId; label: string }> = [
  { id: "head", label: "头部" },
  { id: "body", label: "身体" },
  { id: "legs", label: "腿部" },
  { id: "hand", label: "手持" },
  { id: "accessory", label: "配饰" },
];

const standardEquipmentSlots: ScenarioEquipmentSlot[] = [
  { id: "head", targetId: "head", label: "头部", description: "帽子、头盔和头部装备。" },
  { id: "body", targetId: "body", label: "身体", description: "衣服、护甲和身体装备。" },
  { id: "legs", targetId: "legs", label: "腿部", description: "裤装、腿甲和鞋类装备。" },
  { id: "left_hand", targetId: "hand", label: "左手", description: "武器、工具和手持物。" },
  { id: "right_hand", targetId: "hand", label: "右手", description: "武器、工具和手持物。" },
  { id: "accessory_1", targetId: "accessory", label: "配饰 1", description: "护符、戒指、眼镜等配饰。" },
  { id: "accessory_2", targetId: "accessory", label: "配饰 2", description: "护符、戒指、眼镜等配饰。" },
  { id: "accessory_3", targetId: "accessory", label: "配饰 3", description: "护符、戒指、眼镜等配饰。" },
];

const equipmentTargetIds = new Set<ScenarioEquipmentTargetId>(
  equipmentTargetOptions.map((option) => option.id),
);

function cleanText(value: unknown, maxLength = 240) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function createSafeId(value: unknown, prefix: string, index: number, used: Set<string>) {
  const raw = cleanText(value, 80)
    .toLowerCase()
    .replace(/[^a-z0-9_\-\u4e00-\u9fa5]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 42);
  const base = raw || `${prefix}_${index + 1}`;
  let id = base;
  let suffix = 2;
  while (used.has(id)) {
    id = `${base}_${suffix}`;
    suffix += 1;
  }
  used.add(id);
  return id;
}

function normalizeEffects(value: unknown, allowedStatusIds: Set<string>): StatusStepEffect[] {
  const byStatusId = new Map<string, number>();
  for (const raw of Array.isArray(value) ? value : []) {
    if (!raw || typeof raw !== "object") continue;
    const record = raw as Partial<StatusStepEffect>;
    const statusId = cleanText(record.statusId, 80);
    const steps = Number(record.steps);
    if (!allowedStatusIds.has(statusId) || !Number.isInteger(steps) || steps === 0) continue;
    byStatusId.set(statusId, Math.max(-3, Math.min(3, steps)));
  }
  return [...byStatusId.entries()].slice(0, 8).map(([statusId, steps]) => ({ statusId, steps }));
}

export function normalizeScenarioEquipmentSlots(_value: unknown): ScenarioEquipmentSlot[] {
  return standardEquipmentSlots.map((slot) => ({ ...slot }));
}

export function normalizeEquipmentTargetId(
  value: unknown,
  equipmentSlots: ScenarioEquipmentSlot[] = standardEquipmentSlots,
): ScenarioEquipmentTargetId | undefined {
  const text = cleanText(value, 80).toLowerCase();
  if (!text) return undefined;
  if (equipmentTargetIds.has(text as ScenarioEquipmentTargetId)) {
    return text as ScenarioEquipmentTargetId;
  }
  const exactSlot = equipmentSlots.find((slot) => slot.id === text);
  if (exactSlot) return exactSlot.targetId;
  if (/accessory|talisman|charm|ring|glasses|necklace|饰|配饰|护符|戒|眼镜|项链/.test(text)) return "accessory";
  if (/head|helmet|hat|头|帽/.test(text)) return "head";
  if (/body|torso|armor|armour|身体|躯|胸|衣|甲/.test(text)) return "body";
  if (/leg|pants|boot|shoe|腿|裤|鞋/.test(text)) return "legs";
  if (/hand|weapon|tool|shield|手|武器|工具|盾/.test(text)) return "hand";
  return "accessory";
}

export function canEquipItemInSlot(
  item: Pick<WorldInventoryItem, "equipSlotId">,
  slot: ScenarioEquipmentSlot,
) {
  return normalizeEquipmentTargetId(item.equipSlotId) === slot.targetId;
}

export function getEquipmentTargetLabel(value: unknown) {
  const targetId = normalizeEquipmentTargetId(value);
  return equipmentTargetOptions.find((option) => option.id === targetId)?.label;
}

export function normalizeScenarioItemDefinitions(
  value: unknown,
  options: {
    equipmentSlots?: ScenarioEquipmentSlot[];
    playerStatusIds?: Iterable<string>;
  } = {},
): ScenarioItemDefinition[] {
  const used = new Set<string>();
  const equipmentSlots = options.equipmentSlots || standardEquipmentSlots;
  const playerStatusIds = new Set(options.playerStatusIds || []);
  return (Array.isArray(value) ? value : [])
    .slice(0, 40)
    .map((raw, index) => {
      if (!raw || typeof raw !== "object") return null;
      const record = raw as Partial<ScenarioItemDefinition>;
      const name = cleanText(record.name, 80);
      if (!name) return null;
      const type = itemTypes.has(record.type || "common") ? record.type : "common";
      const equipSlotId = normalizeEquipmentTargetId(record.equipSlotId, equipmentSlots)
        || (type === "equipment" ? "accessory" : undefined);
      const useEffects = normalizeEffects(record.useEffects, playerStatusIds);
      const equipmentModifiers = equipSlotId
        ? normalizeEffects(record.equipmentModifiers, playerStatusIds)
        : [];
      return {
        id: createSafeId(record.id || name, "item", index, used),
        name,
        type: equipSlotId ? "equipment" : type,
        description: cleanText(record.description, 500) || undefined,
        usable: record.usable === true || useEffects.length > 0,
        consumeOnUse: record.consumeOnUse === true && useEffects.length > 0,
        equipSlotId,
        useEffects: useEffects.length ? useEffects : undefined,
        equipmentModifiers: equipmentModifiers.length ? equipmentModifiers : undefined,
      } satisfies ScenarioItemDefinition;
    })
    .filter(Boolean) as ScenarioItemDefinition[];
}

export function getScenarioGameplayCatalog(scenario: Scenario | null | undefined) {
  const equipmentSlots = normalizeScenarioEquipmentSlots(scenario?.equipmentSlots);
  const playerStatusIds = normalizeStatusPanel(scenario).items
    .filter((item) => item.type === "number" && item.group === "player")
    .map((item) => item.id);
  const itemDefinitions = normalizeScenarioItemDefinitions(scenario?.itemDefinitions, {
    equipmentSlots,
    playerStatusIds,
  });
  return { equipmentSlots, itemDefinitions };
}

export function findScenarioItemDefinition(
  scenario: Scenario | null | undefined,
  item: Pick<WorldInventoryItem, "id" | "name" | "definitionId"> | null | undefined,
) {
  if (!item) return undefined;
  const definitions = getScenarioGameplayCatalog(scenario).itemDefinitions;
  const definitionId = cleanText(item.definitionId, 80);
  const itemId = cleanText(item.id, 80);
  const nameKey = cleanText(item.name, 80).toLowerCase();
  return definitions.find((definition) => definition.id === definitionId)
    || definitions.find((definition) => definition.id === itemId)
    || definitions.find((definition) => definition.name.toLowerCase() === nameKey);
}

export function hydrateInventoryItem(
  item: WorldInventoryItem,
  scenario: Scenario | null | undefined,
): WorldInventoryItem {
  const definition = findScenarioItemDefinition(scenario, item);
  if (!definition) {
    const playerStatusIds = new Set(
      normalizeStatusPanel(scenario).items
        .filter((status) => status.type === "number" && (status.group || "player") === "player")
        .map((status) => status.id),
    );
    const runtimeEffects = item.type === "consumable"
      ? normalizeEffects(item.useEffects, playerStatusIds).slice(0, 2)
      : [];
    const {
      definitionId: _definitionId,
      usable: _usable,
      consumeOnUse: _consumeOnUse,
      equipSlotId: _equipSlotId,
      useEffects: _useEffects,
      equipmentModifiers: _equipmentModifiers,
      ...narrativeItem
    } = item;
    return runtimeEffects.length
      ? {
          ...narrativeItem,
          type: "consumable",
          usable: true,
          consumeOnUse: true,
          useEffects: runtimeEffects,
        }
      : {
          ...narrativeItem,
          type: item.type === "consumable" ? "common" : item.type,
        };
  }
  return {
    ...item,
    definitionId: definition.id,
    name: item.name || definition.name,
    type: definition.type || item.type,
    description: item.description || definition.description,
    usable: definition.usable === true,
    consumeOnUse: definition.consumeOnUse === true,
    equipSlotId: definition.equipSlotId,
    useEffects: definition.useEffects,
    equipmentModifiers: definition.equipmentModifiers,
  };
}

export function hydrateWorldStateGameplay(
  state: WorldState,
  scenario: Scenario | null | undefined,
): WorldState {
  const { equipmentSlots } = getScenarioGameplayCatalog(scenario);
  const inventory = state.inventory.map((item) => hydrateInventoryItem(item, scenario));
  const sharedStorage = (state.sharedStorage || []).map((item) => hydrateInventoryItem(item, scenario));
  const itemById = new Map(inventory.map((item) => [item.id, item]));
  const equipment: Record<string, string> = {};
  for (const slot of equipmentSlots) {
    const itemId = cleanText(state.equipment?.[slot.id], 80);
    const item = itemById.get(itemId);
    if (item && item.quantity > 0 && canEquipItemInSlot(item, slot)) {
      equipment[slot.id] = item.id;
    }
  }
  for (const itemId of Object.values(state.equipment || {})) {
    if (Object.values(equipment).includes(itemId)) continue;
    const item = itemById.get(cleanText(itemId, 80));
    const targetSlot = item && item.quantity > 0
      ? equipmentSlots.find((slot) => !equipment[slot.id] && canEquipItemInSlot(item, slot))
      : undefined;
    if (item && targetSlot) equipment[targetSlot.id] = item.id;
  }
  return { ...state, inventory, sharedStorage, equipment };
}

export function getPlayerEquipmentModifiers(
  scenario: Scenario | null | undefined,
  state: WorldState,
) {
  const hydrated = hydrateWorldStateGameplay(state, scenario);
  const itemsById = new Map(hydrated.inventory.map((item) => [item.id, item]));
  const statusItems = new Map(
    normalizeStatusPanel(scenario).items
      .filter((item) => item.type === "number" && item.group === "player")
      .map((item) => [item.id, item]),
  );
  const modifiers: Record<string, number> = {};
  for (const itemId of Object.values(hydrated.equipment || {})) {
    const item = itemsById.get(itemId);
    for (const effect of item?.equipmentModifiers || []) {
      const statusItem = statusItems.get(effect.statusId);
      if (!statusItem) continue;
      modifiers[effect.statusId] = (modifiers[effect.statusId] || 0)
        + effect.steps * Number(statusItem.step || 1);
    }
  }
  return modifiers;
}

export function getEffectivePlayerStatusValues(
  scenario: Scenario | null | undefined,
  state: WorldState,
  baseValues: StatusPanelValues,
) {
  const modifiers = getPlayerEquipmentModifiers(scenario, state);
  const values = { ...baseValues };
  for (const item of normalizeStatusPanel(scenario).items) {
    if (item.type !== "number" || item.group !== "player") continue;
    const base = Number(baseValues[item.id]);
    const effective = (Number.isFinite(base) ? base : Number(item.initialValue) || 0)
      + (modifiers[item.id] || 0);
    values[item.id] = Math.max(Number(item.min ?? effective), Math.min(Number(item.max ?? effective), effective));
  }
  return { values, modifiers };
}

export type InventoryItemAction = "use" | "equip" | "unequip";

export interface InventoryItemActionResult {
  changed: boolean;
  message: string;
  worldState: WorldState;
  statusValues: StatusPanelValues;
  statusLogs: StatusPanelLogEntry[];
}

export function applyInventoryItemAction(
  scenario: Scenario | null | undefined,
  currentState: WorldState,
  currentStatusValues: StatusPanelValues,
  itemId: string,
  action: InventoryItemAction,
  targetSlotId?: string,
): InventoryItemActionResult {
  const state = hydrateWorldStateGameplay(currentState, scenario);
  const item = state.inventory.find((entry) => entry.id === itemId);
  const unchanged = (message: string): InventoryItemActionResult => ({
    changed: false,
    message,
    worldState: state,
    statusValues: currentStatusValues,
    statusLogs: [],
  });
  if (!item || item.quantity <= 0) return unchanged("这个物品已经不在背包里了。");

  if (action === "equip") {
    if (!item.equipSlotId) return unchanged("这个物品没有可用的装备位置。");
    if (Object.values(state.equipment || {}).includes(item.id)) return unchanged(`${item.name}已经装备。`);
    const compatibleSlots = getScenarioGameplayCatalog(scenario).equipmentSlots
      .filter((slot) => canEquipItemInSlot(item, slot));
    const requestedSlot = compatibleSlots.find((slot) => slot.id === targetSlotId);
    const targetSlot = requestedSlot
      || compatibleSlots.find((slot) => !state.equipment?.[slot.id])
      || compatibleSlots[0];
    if (!targetSlot) return unchanged("这个物品没有可用的装备位置。");
    return {
      changed: true,
      message: `已装备到${targetSlot.label}：${item.name}`,
      worldState: {
        ...state,
        equipment: { ...(state.equipment || {}), [targetSlot.id]: item.id },
      },
      statusValues: currentStatusValues,
      statusLogs: [],
    };
  }

  if (action === "unequip") {
    const slotId = Object.entries(state.equipment || {}).find(([, equippedId]) => equippedId === item.id)?.[0];
    if (!slotId) return unchanged(`${item.name}当前没有装备。`);
    const equipment = { ...(state.equipment || {}) };
    delete equipment[slotId];
    return {
      changed: true,
      message: `已卸下：${item.name}`,
      worldState: { ...state, equipment },
      statusValues: currentStatusValues,
      statusLogs: [],
    };
  }

  if (!item.usable || !item.useEffects?.length) {
    return unchanged("这个物品没有登记可执行的数值效果，可以在场景互动中继续使用它。");
  }
  const settlement = applyStatusUpdates(
    scenario,
    currentStatusValues,
    item.useEffects.map((effect) => ({
      itemId: effect.statusId,
      operation: "add" as const,
      stepDelta: effect.steps,
      reason: `使用 ${item.name}`,
    })),
    { allowLocked: true },
  );
  let inventory = state.inventory;
  let equipment = { ...(state.equipment || {}) };
  if (item.consumeOnUse) {
    inventory = item.quantity > 1
      ? inventory.map((entry) => entry.id === item.id
          ? { ...entry, quantity: entry.quantity - 1, updatedAt: Date.now() }
          : entry)
      : inventory.filter((entry) => entry.id !== item.id);
    if (!inventory.some((entry) => entry.id === item.id)) {
      equipment = Object.fromEntries(
        Object.entries(equipment).filter(([, equippedId]) => equippedId !== item.id),
      );
    }
  }
  return {
    changed: settlement.logs.length > 0 || item.consumeOnUse === true,
    message: settlement.logs.length > 0
      ? `已使用：${item.name}`
      : `${item.name}没有产生可结算的变化。`,
    worldState: { ...state, inventory, equipment },
    statusValues: settlement.values,
    statusLogs: settlement.logs,
  };
}
