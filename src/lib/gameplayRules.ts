import type {
  GameplayRule,
  GameplayRuleComparison,
  GameplayRuleCost,
  GameplayRuleEffect,
  GameplayRuleRequirement,
  Scenario,
  StatusPanelLogEntry,
  StatusPanelValue,
  StatusPanelValues,
  WorldCharacterState,
  WorldInventoryItem,
  WorldInventoryItemType,
  WorldQuestStatus,
  WorldState,
  WorldStateUpdate,
} from "../types/game";
import { hydrateWorldStateGameplay } from "./gameplayItems";
import {
  applyStatusUpdates,
  createInitialCharacterStatusValues,
  formatStatusValue,
  normalizeStatusPanel,
} from "./statusPanel";
import { applyWorldUpdates } from "./worldState";
import { formatWorldDuration, settleWorldRuntimeAction } from "./worldRuntime";

const requirementKinds = new Set<GameplayRuleRequirement["kind"]>([
  "money",
  "inventory",
  "player_status",
  "character_status",
  "quest",
  "time",
]);
const costKinds = new Set<GameplayRuleCost["kind"]>(["time", "energy", "money", "inventory"]);
const effectKinds = new Set<GameplayRuleEffect["kind"]>([
  "money",
  "inventory",
  "player_status",
  "character_status",
  "quest",
]);
const comparisons = new Set<GameplayRuleComparison>(["gte", "lte", "eq", "neq"]);
const itemTypes = new Set<WorldInventoryItemType>([
  "common",
  "consumable",
  "equipment",
  "skill",
  "key",
  "quest",
  "clue",
]);
const questStatuses = new Set<WorldQuestStatus>(["active", "completed", "failed", "hidden"]);

function cleanText(value: unknown, maxLength = 160) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function finiteInteger(value: unknown, fallback: number, min: number, max: number) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, Math.round(number)));
}

function normalizeStatusValue(value: unknown): StatusPanelValue | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value;
  if (Array.isArray(value)) {
    return value.map((item) => cleanText(item, 80)).filter(Boolean).slice(0, 20);
  }
  if (typeof value === "string") return cleanText(value, 120);
  return undefined;
}

function normalizeRequirement(value: unknown): GameplayRuleRequirement | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<GameplayRuleRequirement>;
  const kind = cleanText(record.kind, 40) as GameplayRuleRequirement["kind"];
  if (!requirementKinds.has(kind)) return null;
  const normalized: GameplayRuleRequirement = {
    kind,
    label: cleanText(record.label, 100) || undefined,
    itemId: cleanText(record.itemId, 80) || undefined,
    itemName: cleanText(record.itemName, 80) || undefined,
    amount: Number.isFinite(Number(record.amount))
      ? finiteInteger(record.amount, 0, 0, 999_999)
      : undefined,
    quantity: finiteInteger(record.quantity, 1, 1, 999),
    statusId: cleanText(record.statusId, 80) || undefined,
    characterId: cleanText(record.characterId, 80) || undefined,
    characterName: cleanText(record.characterName, 80) || undefined,
    operator: comparisons.has(record.operator as GameplayRuleComparison)
      ? record.operator as GameplayRuleComparison
      : "gte",
    value: normalizeStatusValue(record.value),
    questId: cleanText(record.questId, 80) || undefined,
    questTitle: cleanText(record.questTitle, 100) || undefined,
    questStatus: questStatuses.has(record.questStatus as WorldQuestStatus)
      ? record.questStatus as WorldQuestStatus
      : "active",
    minTotalMinutes: Number.isFinite(Number(record.minTotalMinutes))
      ? finiteInteger(record.minTotalMinutes, 0, 0, 100_000_000)
      : undefined,
    maxTotalMinutes: Number.isFinite(Number(record.maxTotalMinutes))
      ? finiteInteger(record.maxTotalMinutes, 0, 0, 100_000_000)
      : undefined,
    startMinuteOfDay: Number.isFinite(Number(record.startMinuteOfDay))
      ? finiteInteger(record.startMinuteOfDay, 0, 0, 1439)
      : undefined,
    endMinuteOfDay: Number.isFinite(Number(record.endMinuteOfDay))
      ? finiteInteger(record.endMinuteOfDay, 1439, 0, 1439)
      : undefined,
  };
  if (kind === "money" && normalized.amount === undefined) return null;
  if (kind === "inventory" && !normalized.itemId && !normalized.itemName) return null;
  if ((kind === "player_status" || kind === "character_status") && !normalized.statusId) return null;
  if ((kind === "player_status" || kind === "character_status") && normalized.value === undefined) return null;
  if (kind === "quest" && !normalized.questId && !normalized.questTitle) return null;
  if (
    kind === "time" &&
    normalized.minTotalMinutes === undefined &&
    normalized.maxTotalMinutes === undefined &&
    normalized.startMinuteOfDay === undefined &&
    normalized.endMinuteOfDay === undefined
  ) return null;
  return normalized;
}

function normalizeCost(value: unknown): GameplayRuleCost | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<GameplayRuleCost>;
  const kind = cleanText(record.kind, 40) as GameplayRuleCost["kind"];
  if (!costKinds.has(kind)) return null;
  const amount = finiteInteger(
    record.amount,
    0,
    0,
    kind === "inventory" ? 999 : kind === "money" ? 999_999 : 1440,
  );
  const itemId = cleanText(record.itemId, 80) || undefined;
  const itemName = cleanText(record.itemName, 80) || undefined;
  if (amount <= 0 || (kind === "inventory" && !itemId && !itemName)) return null;
  return {
    kind,
    amount,
    itemId,
    itemName,
    label: cleanText(record.label, 100) || undefined,
  };
}

function normalizeEffect(value: unknown): GameplayRuleEffect | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<GameplayRuleEffect>;
  const kind = cleanText(record.kind, 40) as GameplayRuleEffect["kind"];
  if (!effectKinds.has(kind)) return null;
  let operation = cleanText(record.operation, 40) as GameplayRuleEffect["operation"];
  if (kind === "money" && operation !== "add" && operation !== "remove" && operation !== "set") {
    operation = "add";
  }
  if (kind === "inventory" && operation !== "add" && operation !== "remove" && operation !== "set") {
    operation = "add";
  }
  if ((kind === "player_status" || kind === "character_status") && operation !== "add" && operation !== "set") {
    operation = "add";
  }
  if (kind === "quest" && operation !== "complete" && operation !== "fail" && operation !== "set") {
    operation = "complete";
  }
  const steps = Number.isFinite(Number(record.steps))
    ? finiteInteger(record.steps, 0, -3, 3)
    : undefined;
  const normalized: GameplayRuleEffect = {
    kind,
    operation,
    label: cleanText(record.label, 100) || undefined,
    itemId: cleanText(record.itemId, 80) || undefined,
    itemName: cleanText(record.itemName, 80) || undefined,
    amount: finiteInteger(record.amount, 1, 0, 999_999),
    itemType: itemTypes.has(record.itemType as WorldInventoryItemType)
      ? record.itemType as WorldInventoryItemType
      : "common",
    quantity: finiteInteger(record.quantity, 1, 1, 999),
    description: cleanText(record.description, 500) || undefined,
    usable: typeof record.usable === "boolean" ? record.usable : undefined,
    statusId: cleanText(record.statusId, 80) || undefined,
    characterId: cleanText(record.characterId, 80) || undefined,
    characterName: cleanText(record.characterName, 80) || undefined,
    steps: steps === 0 ? undefined : steps,
    value: normalizeStatusValue(record.value),
    questId: cleanText(record.questId, 80) || undefined,
    questTitle: cleanText(record.questTitle, 100) || undefined,
    progress: cleanText(record.progress, 300) || undefined,
  };
  if (kind === "money" && normalized.operation !== "set" && (normalized.amount || 0) <= 0) return null;
  if (kind === "inventory" && !normalized.itemId && !normalized.itemName) return null;
  if ((kind === "player_status" || kind === "character_status") && !normalized.statusId) return null;
  if (
    (kind === "player_status" || kind === "character_status") &&
    normalized.steps === undefined &&
    normalized.value === undefined
  ) return null;
  if (kind === "quest" && !normalized.questId && !normalized.questTitle) return null;
  return normalized;
}

export function normalizeGameplayRule(value: unknown, fallbackId?: string): GameplayRule | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<GameplayRule>;
  const effects = (Array.isArray(record.effects) ? record.effects : [])
    .map(normalizeEffect)
    .filter(Boolean)
    .slice(0, 12) as GameplayRuleEffect[];
  if (!effects.length) return null;
  const repeatMode = record.repeat?.mode === "unlimited" ||
    record.repeat?.mode === "cooldown" ||
    record.repeat?.mode === "once"
    ? record.repeat.mode
    : "once";
  return {
    id: cleanText(fallbackId, 100) || cleanText(record.id, 100) || "rule_action",
    actionLabel: cleanText(record.actionLabel, 40) || "执行行动",
    description: cleanText(record.description, 300) || undefined,
    requirements: (Array.isArray(record.requirements) ? record.requirements : [])
      .map(normalizeRequirement)
      .filter(Boolean)
      .slice(0, 12) as GameplayRuleRequirement[],
    costs: (Array.isArray(record.costs) ? record.costs : [])
      .map(normalizeCost)
      .filter(Boolean)
      .slice(0, 8) as GameplayRuleCost[],
    effects,
    repeat: {
      mode: repeatMode,
      cooldownMinutes: repeatMode === "cooldown"
        ? finiteInteger(record.repeat?.cooldownMinutes, 1440, 1, 100_000_000)
        : undefined,
    },
    successMessage: cleanText(record.successMessage, 240) || undefined,
  };
}

function findInventoryItem(
  inventory: WorldInventoryItem[],
  itemId?: string,
  itemName?: string,
) {
  const normalizedName = cleanText(itemName, 80).toLowerCase();
  return inventory.find((item) =>
    Boolean(itemId && item.id === itemId) ||
    Boolean(normalizedName && item.name.trim().toLowerCase() === normalizedName)
  ) || null;
}

function inventoryReferenceKey(
  inventory: WorldInventoryItem[],
  itemId?: string,
  itemName?: string,
) {
  const item = findInventoryItem(inventory, itemId, itemName);
  if (item) return `id:${item.id}`;
  const normalizedId = cleanText(itemId, 80);
  if (normalizedId) return `id:${normalizedId}`;
  return `name:${cleanText(itemName, 80).toLowerCase()}`;
}

function findCharacter(
  characters: Record<string, WorldCharacterState>,
  characterId?: string,
  characterName?: string,
) {
  if (characterId && characters[characterId]) return characters[characterId];
  const name = cleanText(characterName, 80).toLowerCase();
  return Object.values(characters).find((character) =>
    Boolean(characterId && (character.id === characterId || character.profileId === characterId)) ||
    Boolean(name && character.name.trim().toLowerCase() === name)
  ) || null;
}

function compareValues(
  current: StatusPanelValue | undefined,
  operator: GameplayRuleComparison,
  expected: StatusPanelValue | undefined,
) {
  if (current === undefined || expected === undefined) return false;
  if (operator === "gte" || operator === "lte") {
    const left = Number(current);
    const right = Number(expected);
    if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
    return operator === "gte" ? left >= right : left <= right;
  }
  const left = Array.isArray(current) ? JSON.stringify(current) : String(current);
  const right = Array.isArray(expected) ? JSON.stringify(expected) : String(expected);
  return operator === "neq" ? left !== right : left === right;
}

function comparisonLabel(operator: GameplayRuleComparison) {
  if (operator === "gte") return "至少";
  if (operator === "lte") return "至多";
  if (operator === "neq") return "不等于";
  return "等于";
}

function questStatusLabel(status: WorldQuestStatus) {
  if (status === "completed") return "已完成";
  if (status === "failed") return "已失败";
  if (status === "hidden") return "未公开";
  return "进行中";
}

function formatMinuteOfDay(value: number) {
  const minute = ((Math.round(value) % 1440) + 1440) % 1440;
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

function isMinuteInWindow(current: number, start: number, end: number) {
  if (start <= end) return current >= start && current <= end;
  return current >= start || current <= end;
}

export interface GameplayRuleEvaluationLine {
  key: string;
  label: string;
  met: boolean;
}

export interface GameplayRuleEvaluation {
  rule: GameplayRule | null;
  available: boolean;
  requirements: GameplayRuleEvaluationLine[];
  costs: GameplayRuleEvaluationLine[];
  effects: string[];
  repeatLabel: string;
  availabilityMessage: string;
}

export function evaluateGameplayRule(params: {
  rule: unknown;
  fallbackId?: string;
  scenario?: Scenario | null;
  worldState: WorldState;
  statusValues: StatusPanelValues;
  worldCharacters: Record<string, WorldCharacterState>;
  characterId?: string;
  characterName?: string;
}): GameplayRuleEvaluation {
  const rule = normalizeGameplayRule(params.rule, params.fallbackId);
  if (!rule) {
    return {
      rule: null,
      available: false,
      requirements: [],
      costs: [],
      effects: [],
      repeatLabel: "规则无效",
      availabilityMessage: "这个对象没有可执行的有效规则。",
    };
  }
  const statusPanel = normalizeStatusPanel(params.scenario);
  const statusItems = new Map(statusPanel.items.map((item) => [item.id, item]));
  const inventoryDebitTotals = new Map<string, number>();
  for (const debit of [
    ...rule.costs.filter((cost) => cost.kind === "inventory").map((cost) => ({
      itemId: cost.itemId,
      itemName: cost.itemName,
      quantity: cost.amount,
    })),
    ...rule.effects.filter((effect) => effect.kind === "inventory" && effect.operation === "remove").map((effect) => ({
      itemId: effect.itemId,
      itemName: effect.itemName,
      quantity: effect.quantity || 1,
    })),
  ]) {
    const key = inventoryReferenceKey(params.worldState.inventory, debit.itemId, debit.itemName);
    inventoryDebitTotals.set(key, (inventoryDebitTotals.get(key) || 0) + debit.quantity);
  }
  const moneyDebitTotal = [
    ...rule.costs
      .filter((cost) => cost.kind === "money")
      .map((cost) => cost.amount),
    ...rule.effects
      .filter((effect) => effect.kind === "money" && effect.operation === "remove")
      .map((effect) => effect.amount || 0),
  ].reduce((total, amount) => total + amount, 0);
  const requirements = rule.requirements.map((requirement, index) => {
    if (requirement.kind === "money") {
      const current = params.worldState.money.amount;
      const expected = requirement.amount || 0;
      const operator = requirement.operator || "gte";
      return {
        key: `requirement_${index}`,
        label: `${params.worldState.money.currencyName} ${comparisonLabel(operator)} ${expected}（当前 ${current}）`,
        met: compareValues(current, operator, expected),
      };
    }
    if (requirement.kind === "inventory") {
      const item = findInventoryItem(params.worldState.inventory, requirement.itemId, requirement.itemName);
      const quantity = requirement.quantity || 1;
      return {
        key: `requirement_${index}`,
        label: `持有 ${item?.name || requirement.itemName || requirement.itemId} x${quantity}（当前 x${item?.quantity || 0}）`,
        met: (item?.quantity || 0) >= quantity,
      };
    }
    if (requirement.kind === "player_status") {
      const current = params.statusValues[requirement.statusId || ""];
      const operator = requirement.operator || "gte";
      return {
        key: `requirement_${index}`,
        label: `玩家 · ${statusItems.get(requirement.statusId || "")?.label || requirement.statusId} ${comparisonLabel(operator)} ${formatStatusValue(requirement.value)}（当前 ${formatStatusValue(current) || "无"}）`,
        met: compareValues(current, operator, requirement.value),
      };
    }
    if (requirement.kind === "character_status") {
      const character = findCharacter(
        params.worldCharacters,
        requirement.characterId || params.characterId,
        requirement.characterName || params.characterName,
      );
      const current = character?.statusValues?.[requirement.statusId || ""];
      const operator = requirement.operator || "gte";
      return {
        key: `requirement_${index}`,
        label: `${character?.name || requirement.characterName || "指定人物"} · ${statusItems.get(requirement.statusId || "")?.label || requirement.statusId} ${comparisonLabel(operator)} ${formatStatusValue(requirement.value)}（当前 ${formatStatusValue(current) || "无"}）`,
        met: compareValues(current, operator, requirement.value),
      };
    }
    if (requirement.kind === "quest") {
      const titleKey = cleanText(requirement.questTitle, 100).toLowerCase();
      const quest = params.worldState.quests.find((item) =>
        Boolean(requirement.questId && item.id === requirement.questId) ||
        Boolean(titleKey && item.title.trim().toLowerCase() === titleKey)
      );
      const expected = requirement.questStatus || "active";
      return {
        key: `requirement_${index}`,
        label: `任务“${quest?.title || requirement.questTitle || requirement.questId}”${questStatusLabel(expected)}（当前 ${quest ? questStatusLabel(quest.status) : "不存在"}）`,
        met: quest?.status === expected,
      };
    }
    const totalMinutes = params.worldState.runtime.totalMinutes;
    const minuteOfDay = totalMinutes % 1440;
    const parts: string[] = [];
    let met = true;
    if (requirement.minTotalMinutes !== undefined) {
      parts.push(`世界时间 ≥ ${requirement.minTotalMinutes}`);
      met = met && totalMinutes >= requirement.minTotalMinutes;
    }
    if (requirement.maxTotalMinutes !== undefined) {
      parts.push(`世界时间 ≤ ${requirement.maxTotalMinutes}`);
      met = met && totalMinutes <= requirement.maxTotalMinutes;
    }
    if (requirement.startMinuteOfDay !== undefined || requirement.endMinuteOfDay !== undefined) {
      const start = requirement.startMinuteOfDay ?? 0;
      const end = requirement.endMinuteOfDay ?? 1439;
      parts.push(`时段 ${formatMinuteOfDay(start)}-${formatMinuteOfDay(end)}`);
      met = met && isMinuteInWindow(minuteOfDay, start, end);
    }
    return { key: `requirement_${index}`, label: parts.join("；"), met };
  });

  const costs = rule.costs.map((cost, index) => {
    if (cost.kind === "time") {
      return { key: `cost_${index}`, label: `时间 - ${formatWorldDuration(cost.amount)}`, met: true };
    }
    if (cost.kind === "energy") {
      return { key: `cost_${index}`, label: `精力 - ${cost.amount}`, met: true };
    }
    if (cost.kind === "money") {
      return {
        key: `cost_${index}`,
        label: `${params.worldState.money.currencyName} - ${cost.amount}（当前 ${params.worldState.money.amount}${moneyDebitTotal > cost.amount ? `，本行动合计需 ${moneyDebitTotal}` : ""}）`,
        met: params.worldState.money.amount >= moneyDebitTotal,
      };
    }
    const item = findInventoryItem(params.worldState.inventory, cost.itemId, cost.itemName);
    const totalDebit = inventoryDebitTotals.get(
      inventoryReferenceKey(params.worldState.inventory, cost.itemId, cost.itemName),
    ) || cost.amount;
    return {
      key: `cost_${index}`,
      label: `${item?.name || cost.itemName || cost.itemId} - ${cost.amount}（当前 x${item?.quantity || 0}${totalDebit > cost.amount ? `，本行动合计需 x${totalDebit}` : ""}）`,
      met: (item?.quantity || 0) >= totalDebit,
    };
  });

  const effects = rule.effects.map((effect) => {
    if (effect.label) return effect.label;
    if (effect.kind === "money") {
      const operation = effect.operation === "remove" ? "-" : effect.operation === "set" ? "=" : "+";
      return `${params.worldState.money.currencyName} ${operation}${effect.amount || 0}`;
    }
    if (effect.kind === "inventory") {
      const sign = effect.operation === "remove" ? "-" : "+";
      return `${effect.itemName || effect.itemId} ${sign}${effect.quantity || 1}`;
    }
    if (effect.kind === "quest") {
      const result = effect.operation === "fail" ? "失败" : effect.operation === "complete" ? "完成" : "更新";
      return `任务“${effect.questTitle || effect.questId}”${result}`;
    }
    const item = statusItems.get(effect.statusId || "");
    const target = effect.kind === "character_status"
      ? findCharacter(
          params.worldCharacters,
          effect.characterId || params.characterId,
          effect.characterName || params.characterName,
        )?.name || effect.characterName || "指定人物"
      : "玩家";
    if (effect.steps !== undefined) {
      const delta = effect.steps * Math.max(0.01, Number(item?.step) || 1);
      return `${target} · ${item?.label || effect.statusId} ${delta > 0 ? "+" : ""}${delta}`;
    }
    return `${target} · ${item?.label || effect.statusId} = ${formatStatusValue(effect.value)}`;
  });

  const invalidEffectMessage = rule.effects
    .map((effect) => {
      if (effect.kind === "money") {
        return effect.operation === "remove" && params.worldState.money.amount < moneyDebitTotal
          ? `本行动需要扣除 ${moneyDebitTotal} ${params.worldState.money.currencyName}，当前余额不足`
          : "";
      }
      if (effect.kind === "inventory") {
        if (effect.operation !== "remove") return "";
        const item = findInventoryItem(params.worldState.inventory, effect.itemId, effect.itemName);
        const totalDebit = inventoryDebitTotals.get(
          inventoryReferenceKey(params.worldState.inventory, effect.itemId, effect.itemName),
        ) || (effect.quantity || 1);
        return (item?.quantity || 0) >= totalDebit
          ? ""
          : `本行动需要扣除 ${effect.itemName || effect.itemId} x${totalDebit}，当前数量不足`;
      }
      if (effect.kind === "quest") {
        const titleKey = cleanText(effect.questTitle, 100).toLowerCase();
        const quest = params.worldState.quests.find((item) =>
          Boolean(effect.questId && item.id === effect.questId) ||
          Boolean(titleKey && item.title.trim().toLowerCase() === titleKey)
        );
        return quest ? "" : `结果引用了不存在的任务：${effect.questTitle || effect.questId}`;
      }
      const item = statusItems.get(effect.statusId || "");
      if (!item) return `结果引用了不存在的状态：${effect.statusId}`;
      if (effect.kind === "player_status" && item.group === "character") {
        return `结果把人物状态误写成了玩家状态：${item.label}`;
      }
      if (effect.kind === "character_status" && item.group !== "character") {
        return `结果把非人物状态写给了人物：${item.label}`;
      }
      if (statusPanel.version === 2 && (item.type !== "number" || effect.steps === undefined)) {
        return `状态“${item.label}”不支持这条数值变化规则`;
      }
      if (effect.kind === "character_status") {
        const character = findCharacter(
          params.worldCharacters,
          effect.characterId || params.characterId,
          effect.characterName || params.characterName,
        );
        if (!character) {
          return `结果引用了不存在的人物：${effect.characterName || effect.characterId || "未指定人物"}`;
        }
      }
      return "";
    })
    .find(Boolean) || "";

  const ruleState = params.worldState.ruleStates?.[rule.id];
  const nowMinutes = params.worldState.runtime.totalMinutes;
  const repeatBlocked = rule.repeat.mode === "once"
    ? Boolean(ruleState?.completed || (ruleState?.triggerCount || 0) > 0)
    : rule.repeat.mode === "cooldown"
      ? Number(ruleState?.nextAvailableAtMinutes || 0) > nowMinutes
      : false;
  const repeatLabel = rule.repeat.mode === "once"
    ? (repeatBlocked ? "仅一次 · 已完成" : "仅一次")
    : rule.repeat.mode === "cooldown"
      ? repeatBlocked
        ? `刷新剩余 ${formatWorldDuration(Number(ruleState?.nextAvailableAtMinutes) - nowMinutes)}`
        : `每 ${formatWorldDuration(rule.repeat.cooldownMinutes || 1440)} 刷新`
      : "可重复";
  const unmetRequirement = requirements.find((item) => !item.met);
  const unmetCost = costs.find((item) => !item.met);
  const availabilityMessage = repeatBlocked
    ? repeatLabel
    : invalidEffectMessage
      ? `规则无效：${invalidEffectMessage}`
    : unmetRequirement
      ? `条件未满足：${unmetRequirement.label}`
      : unmetCost
        ? `无法支付：${unmetCost.label}`
        : "条件已满足，可以执行。";
  return {
    rule,
    available: !repeatBlocked && !invalidEffectMessage && !unmetRequirement && !unmetCost,
    requirements,
    costs,
    effects,
    repeatLabel,
    availabilityMessage,
  };
}

function createStatusUpdate(effect: GameplayRuleEffect) {
  return {
    itemId: effect.statusId || "",
    operation: effect.steps !== undefined ? "add" as const : "set" as const,
    stepDelta: effect.steps,
    value: effect.value,
    reason: effect.label || "规则行动结算",
  };
}

export interface GameplayRuleSettlement {
  changed: boolean;
  message: string;
  evaluation: GameplayRuleEvaluation;
  worldState: WorldState;
  statusValues: StatusPanelValues;
  worldCharacters: Record<string, WorldCharacterState>;
  statusLogs: StatusPanelLogEntry[];
  expiredQuestIds: string[];
  forcedRestAnchor: ReturnType<typeof settleWorldRuntimeAction>["forcedRestAnchor"];
}

export function settleGameplayRuleAction(params: {
  rule: unknown;
  fallbackId?: string;
  scenario?: Scenario | null;
  worldState: WorldState;
  statusValues: StatusPanelValues;
  worldCharacters: Record<string, WorldCharacterState>;
  characterId?: string;
  characterName?: string;
  preferredRegionId?: string | null;
  sceneId?: string | null;
  locationKey?: string | null;
}): GameplayRuleSettlement {
  const evaluation = evaluateGameplayRule(params);
  const unchanged = (message: string): GameplayRuleSettlement => ({
    changed: false,
    message,
    evaluation,
    worldState: params.worldState,
    statusValues: params.statusValues,
    worldCharacters: params.worldCharacters,
    statusLogs: [],
    expiredQuestIds: [],
    forcedRestAnchor: null,
  });
  const rule = evaluation.rule;
  if (!rule || !evaluation.available) return unchanged(evaluation.availabilityMessage);

  let worldState = params.worldState;
  let statusValues = params.statusValues;
  let worldCharacters = { ...params.worldCharacters };
  const statusLogs: StatusPanelLogEntry[] = [];
  const worldContext = { sceneId: params.sceneId, locationKey: params.locationKey };

  const itemCostUpdates: WorldStateUpdate[] = rule.costs
    .filter((cost) => cost.kind === "inventory")
    .map((cost) => ({
      kind: "inventory" as const,
      operation: "remove" as const,
      id: cost.itemId,
      name: cost.itemName,
      quantity: cost.amount,
      reason: rule.actionLabel,
    }));
  worldState = applyWorldUpdates(worldState, itemCostUpdates, worldContext);
  const moneyCostUpdates: WorldStateUpdate[] = rule.costs
    .filter((cost) => cost.kind === "money")
    .map((cost) => ({
      kind: "money" as const,
      operation: "remove" as const,
      amount: cost.amount,
      reason: rule.actionLabel,
    }));
  worldState = applyWorldUpdates(worldState, moneyCostUpdates, worldContext);

  for (const effect of rule.effects) {
    if (effect.kind === "money") {
      worldState = applyWorldUpdates(worldState, [{
        kind: "money",
        operation: effect.operation,
        amount: effect.amount,
        reason: effect.label || rule.actionLabel,
      }], worldContext);
      continue;
    }
    if (effect.kind === "inventory") {
      worldState = applyWorldUpdates(worldState, [{
        kind: "inventory",
        operation: effect.operation,
        id: effect.itemId,
        name: effect.itemName,
        itemType: effect.itemType,
        quantity: effect.quantity,
        description: effect.description,
        usable: effect.usable,
        source: effect.label || rule.actionLabel,
        sourceSceneId: params.sceneId || undefined,
        sourceLocationKey: params.locationKey || undefined,
      }], worldContext);
      continue;
    }
    if (effect.kind === "quest") {
      worldState = applyWorldUpdates(worldState, [{
        kind: "quest",
        operation: effect.operation,
        id: effect.questId,
        title: effect.questTitle,
        progress: effect.progress || effect.label,
      }], worldContext);
      continue;
    }
    if (effect.kind === "player_status") {
      const applied = applyStatusUpdates(
        params.scenario,
        statusValues,
        [createStatusUpdate(effect)],
        { allowLocked: true },
      );
      statusValues = applied.values;
      statusLogs.push(...applied.logs);
      continue;
    }
    const character = findCharacter(
      worldCharacters,
      effect.characterId || params.characterId,
      effect.characterName || params.characterName,
    );
    if (!character) continue;
    const characterValues = {
      ...createInitialCharacterStatusValues(params.scenario, character.statusValues),
      ...(character.statusValues || {}),
    };
    const applied = applyStatusUpdates(
      params.scenario,
      { ...statusValues, ...characterValues },
      [{
        ...createStatusUpdate(effect),
        targetCharacterId: character.id,
        targetCharacterName: character.name,
      }],
      { allowLocked: true },
    );
    const characterStatusIds = new Set(
      normalizeStatusPanel(params.scenario).items
        .filter((item) => item.group === "character")
        .map((item) => item.id),
    );
    worldCharacters[character.id] = {
      ...character,
      statusValues: Object.fromEntries(
        Object.entries(applied.values).filter(([id]) => characterStatusIds.has(id)),
      ),
      updatedAt: Date.now(),
    };
    statusLogs.push(...applied.logs);
  }

  const timeCost = rule.costs
    .filter((cost) => cost.kind === "time")
    .reduce((total, cost) => total + cost.amount, 0);
  const energyCost = rule.costs
    .filter((cost) => cost.kind === "energy")
    .reduce((total, cost) => total + cost.amount, 0);
  const runtimeSettlement = settleWorldRuntimeAction(worldState, {
    kind: "interaction",
    minutes: timeCost,
    energyCost,
    preferredRegionId: params.preferredRegionId,
  });
  const completedAtMinutes = runtimeSettlement.worldState.runtime.totalMinutes;
  const previousRuleState = runtimeSettlement.worldState.ruleStates?.[rule.id];
  worldState = hydrateWorldStateGameplay({
    ...runtimeSettlement.worldState,
    ruleStates: {
      ...(runtimeSettlement.worldState.ruleStates || {}),
      [rule.id]: {
        triggerCount: (previousRuleState?.triggerCount || 0) + 1,
        lastTriggeredAtMinutes: completedAtMinutes,
        nextAvailableAtMinutes: rule.repeat.mode === "cooldown"
          ? completedAtMinutes + (rule.repeat.cooldownMinutes || 1440)
          : undefined,
        completed: rule.repeat.mode === "once" ? true : undefined,
      },
    },
  }, params.scenario);

  return {
    changed: true,
    message: rule.successMessage || `已完成：${rule.actionLabel}`,
    evaluation: evaluateGameplayRule({ ...params, worldState, statusValues, worldCharacters }),
    worldState,
    statusValues,
    worldCharacters,
    statusLogs,
    expiredQuestIds: runtimeSettlement.expiredQuestIds,
    forcedRestAnchor: runtimeSettlement.forcedRestAnchor,
  };
}
