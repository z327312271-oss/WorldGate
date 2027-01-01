import type {
  SceneDirectorEntityRole,
  SceneHotspot,
  SceneSnapshot,
  Scenario,
  WorldInventoryItemType,
  WorldStateUpdate,
} from "../types/game";
import { findScenarioItemDefinition } from "./gameplayItems";

export type HotspotPickupMode = "none" | "allowed" | "requires_condition";

export interface HotspotPickupAvailability {
  mode: HotspotPickupMode;
  canPickup: boolean;
  itemName: string;
  itemType: WorldInventoryItemType;
  quantity: number;
  description: string;
  blockedReason?: string;
}

const fixedObjectPattern =
  /配电箱|电箱|控制台|终端|电脑|床|门|窗|墙|地板|天花|楼梯|电梯|柜台|货架|架子|机器|装置|机关|管道|祭坛|建筑|房间|屏幕|显示器|面板|路牌|告示牌|招牌|雕像|水池|喷泉|车辆|船|塔|平台|入口|出口|赛钱箱|电表|power\s*box|terminal|computer|bed|door|window|wall|floor|ceiling|stairs|elevator|console|shelf|machine|device|mechanism|pipe|building|screen|panel|vehicle|entrance|exit/i;

const collectiblePattern =
  /钥匙|门卡|卡片|卡|纸条|便签|信|笔记|书|文件|档案|地图|照片|票|硬币|钱|药|药剂|瓶|罐|盒|箱|包|衣服|外套|徽章|碎片|零件|工具|螺丝刀|芯片|数据|样本|花|果|食物|卷轴|符|护符|戒指|项链|宝石|刀|剑|枪|弓|针|key|card|note|letter|book|file|map|photo|ticket|coin|medicine|potion|bottle|jar|box|bag|coat|badge|fragment|part|tool|chip|sample|food|scroll|charm|ring|gem|knife|sword|gun/i;

function cleanText(value: unknown, maxLength = 220) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function cleanHotspotTargetName(value: unknown, maxLength = 80) {
  return cleanText(value, maxLength)
    .replace(
      /^(事件[:：]?|观察点|查看细节|观察|查看|细看|端详|看一看|看看|拿起|拾取|捡起|收起|取得|尝试取得|打开|操作|启动|拉动|按下|使用|询问|交谈|对话|检查|调查|触碰|应对|互动)\s*[:：-]?\s*/u,
      "",
    )
    .trim();
}

function getHotspotName(hotspot: SceneHotspot) {
  return (
    cleanHotspotTargetName(
      hotspot.pickupItemName ||
        hotspot.entityName ||
        hotspot.characterName ||
        hotspot.label,
      80,
    ) || "物品"
  );
}

function inferItemType(hotspot: SceneHotspot, itemName: string): WorldInventoryItemType {
  if (hotspot.pickupItemType) return hotspot.pickupItemType;
  if (hotspot.entityKind === "clue" || hotspot.focusVisualKind === "paper") return "clue";
  if (/钥匙|门卡|通行证|凭证|令牌|芯片|密码|核心|key|card|pass|token|chip|code|core/i.test(itemName)) {
    return "key";
  }
  if (/药|食物|饮料|弹药|消耗|补给|medicine|potion|food|drink|ammo|supply/i.test(itemName)) {
    return "consumable";
  }
  return "common";
}

function isFixedObject(hotspot: SceneHotspot, itemName: string) {
  const text = cleanText(
    `${itemName} ${hotspot.label || ""} ${hotspot.entityName || ""} ${hotspot.content || ""}`,
    420,
  );
  return fixedObjectPattern.test(text);
}

function getHotspotObjectClass(hotspot: SceneHotspot) {
  return String((hotspot as SceneHotspot & { objectClass?: unknown }).objectClass || "").trim().toLowerCase();
}

function getObjectClassBlockedReason(objectClass: string, mode: HotspotPickupMode) {
  if (objectClass === "background") {
    return "这是画在全景图里的背景物。可以查看或互动，但不能直接拿进背包。";
  }
  if (objectClass === "fixed") {
    return "这是固定、安装、较大或有归属的场景物，不能直接拿进背包。";
  }
  if (objectClass === "scene") {
    return mode === "requires_condition"
      ? "这是场景里的真实对象，需要先通过互动、许可、工具、交易或解锁确认能否取得。"
      : "这是场景里的真实对象，不会直接从全景图中消失并进入背包。";
  }
  return "";
}

function isLikelyIndependentPickup(hotspot: SceneHotspot, itemName: string) {
  const objectClass = getHotspotObjectClass(hotspot);
  if (objectClass === "independent") return true;
  if (objectClass === "background" || objectClass === "fixed" || objectClass === "scene") {
    return false;
  }
  const text = cleanText(
    `${itemName} ${hotspot.label || ""} ${hotspot.entityName || ""} ${hotspot.pickupDescription || ""} ${hotspot.content || ""}`,
    500,
  );
  return collectiblePattern.test(text) && !isFixedObject(hotspot, itemName);
}

function inferPickupMode(hotspot: SceneHotspot, itemName: string): HotspotPickupMode {
  if (hotspot.pickedUpAt) return "none";
  const objectClass = getHotspotObjectClass(hotspot);
  if (objectClass === "background" || objectClass === "fixed") return "none";
  if (objectClass === "scene" && hotspot.pickupMode === "allowed") return "requires_condition";
  if (hotspot.pickupMode === "allowed") {
    return isLikelyIndependentPickup(hotspot, itemName) ? "allowed" : "requires_condition";
  }
  if (hotspot.pickupMode) return hotspot.pickupMode;

  const entityKind = hotspot.entityKind as SceneDirectorEntityRole | undefined;
  if (
    entityKind === "character" ||
    entityKind === "mechanism" ||
    entityKind === "threat" ||
    entityKind === "background"
  ) {
    return "none";
  }

  if (isFixedObject(hotspot, itemName)) return "none";
  if ((entityKind === "item" || entityKind === "clue" || hotspot.focusVisualKind === "paper") && isLikelyIndependentPickup(hotspot, itemName)) {
    return "allowed";
  }
  if (entityKind === "item" || entityKind === "clue" || hotspot.focusVisualKind === "paper") return "requires_condition";
  if (hotspot.type === "note" && isLikelyIndependentPickup(hotspot, itemName)) return "allowed";
  return "none";
}

export function getHotspotPickupAvailability(hotspot: SceneHotspot): HotspotPickupAvailability {
  const itemName = getHotspotName(hotspot);
  const mode = inferPickupMode(hotspot, itemName);
  const objectClass = getHotspotObjectClass(hotspot);
  const itemType = inferItemType(hotspot, itemName);
  const quantity = Math.max(1, Math.min(99, Math.floor(Number(hotspot.pickupQuantity) || 1)));
  const description =
    cleanText(hotspot.pickupDescription || hotspot.content, 500) ||
    `从场景中拾取的「${itemName}」。`;

  if (mode === "allowed") {
    return {
      mode,
      canPickup: true,
      itemName,
      itemType,
      quantity,
      description,
    };
  }

  return {
    mode,
    canPickup: false,
    itemName,
    itemType,
    quantity,
    description,
    blockedReason:
      cleanText(hotspot.pickupDisabledReason, 120) ||
      getObjectClassBlockedReason(objectClass, mode) ||
      (mode === "requires_condition"
        ? "需要满足条件后才能拿走。"
        : "这个对象属于场景固定物，不能直接拾取。"),
  };
}

export function createPickupWorldUpdate(
  scene: SceneSnapshot,
  hotspot: SceneHotspot,
  scenario?: Scenario | null,
): WorldStateUpdate | null {
  const pickup = getHotspotPickupAvailability(hotspot);
  if (!pickup.canPickup) return null;
  const inventoryId = cleanText(hotspot.pickupItemId, 80) || `picked_${hotspot.id}`;
  const definition = findScenarioItemDefinition(scenario, {
    id: inventoryId,
    name: pickup.itemName,
  });
  return {
    kind: "inventory",
    operation: "add",
    id: inventoryId,
    definitionId: definition?.id,
    entityId: inventoryId,
    entityKind: "item",
    entityScope: "inventory",
    name: pickup.itemName,
    itemType: pickup.itemType,
    quantity: pickup.quantity,
    description: pickup.description,
    source: scene.title || scene.locationKey || "场景拾取",
    usable: hotspot.pickupUsable,
    consumeOnUse: hotspot.pickupConsumeOnUse,
    useEffects: hotspot.pickupUseEffects,
    imageUrl: hotspot.focusImageUrl || hotspot.patchImageUrl || hotspot.compositeImageUrl,
    cutoutImageUrl: hotspot.focusCutoutImageUrl,
    sourceSceneId: scene.id,
    sourceLocationKey: scene.locationKey,
    sourceHotspotId: hotspot.id,
    sourceHotspotLabel: hotspot.label,
  };
}
