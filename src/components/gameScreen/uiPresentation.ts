import type { BackgroundGenerationTask, SceneEventParticipant, WorldState } from "../../types/game";
import { DEFAULT_WORLD_MONEY_NAME, WORLD_MONEY_ITEM_ID } from "../../lib/worldState";

export function createUiBackgroundTaskId(prefix: string) {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 42) || "task";
  return `task_ui_${safePrefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getBackgroundTaskKindLabel(kind: BackgroundGenerationTask["kind"]) {
  switch (kind) {
    case "enter_scene": return "新地点";
    case "region_note": return "观察";
    case "visual_patch": return "局部变化";
    case "dialogue_hotspot": return "互动对象";
    case "state_package": return "互动场景";
    case "scene_refresh": return "场景版本";
    case "focus_visual": return "聚焦素材";
    case "character_portrait": return "人物素材";
    case "character_promotion": return "人物升格";
    case "interaction_evaluation": return "人物结算";
    default: return "后台任务";
  }
}

export function getBackgroundTaskStatusLabel(status: BackgroundGenerationTask["status"]) {
  if (status === "ready") return "完成";
  if (status === "failed") return "失败";
  return "进行中";
}

export function getWorldMoneyName(worldState: WorldState) {
  return worldState.money.currencyName && !/^[?\uFFFD]+$/.test(worldState.money.currencyName)
    ? worldState.money.currencyName
    : DEFAULT_WORLD_MONEY_NAME;
}

export function formatWorldMoney(worldState: WorldState) {
  return `${worldState.money.amount} ${getWorldMoneyName(worldState)}`;
}

export function formatInventorySummary(worldState: WorldState) {
  const moneyKindCount = worldState.money.amount > 0 ? 1 : 0;
  return `${worldState.inventory.length + moneyKindCount} 种物品`;
}

export function buildSelectedInventoryNarration(params: {
  worldState: WorldState;
  itemIds: string[];
  quantities: Record<string, number | undefined>;
}) {
  const { worldState, itemIds, quantities } = params;
  const parts: string[] = [];
  if (itemIds.includes(WORLD_MONEY_ITEM_ID) && worldState.money.amount > 0) {
    const amount = Math.min(worldState.money.amount, Math.max(1, Math.floor(Number(quantities[WORLD_MONEY_ITEM_ID]) || 1)));
    parts.push(`${getWorldMoneyName(worldState)} x${amount}`);
  }
  for (const id of itemIds) {
    if (id === WORLD_MONEY_ITEM_ID) continue;
    const item = worldState.inventory.find((entry) => entry.id === id && entry.quantity > 0);
    if (!item) continue;
    const quantity = Math.min(item.quantity, Math.max(1, Math.floor(Number(quantities[id]) || 1)));
    parts.push(quantity > 1 ? `${item.name} x${quantity}` : item.name);
  }
  return parts.join("、");
}

export function buildSceneEventPlayerHistoryText(params: {
  text: string;
  selectedParticipant?: SceneEventParticipant | null;
  selectedInventoryNames?: string;
}) {
  const contextLines = [
    params.selectedParticipant
      ? `当前舞台默认目标：${params.selectedParticipant.name}（${params.selectedParticipant.kind === "character" ? "角色" : "对象"}）。`
      : "",
    params.selectedInventoryNames
      ? `本回合玩家主动带出的物品/金钱：${params.selectedInventoryNames}。`
      : "",
  ].filter(Boolean);
  return params.text.trim();
}

export function stripSceneEventPlayerWrapper(value: unknown) {
  return String(value || "")
    .replace(/^(?:当前舞台默认目标[:：][^\n]*\n)?(?:本回合玩家主动带出的物品\/金钱[:：][^\n]*\n)?玩家输入[:：]\s*/, "")
    .trim();
}
