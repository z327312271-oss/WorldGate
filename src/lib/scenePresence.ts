import type {
  SceneHotspot,
  DirectorEventBoard,
  ScenePresenceLedger,
  SceneSnapshot,
  WorldCharacterState,
  WorldEntityRegistry,
  WorldItemEntity,
  WorldState,
} from "../types/game";
import {
  createWorldCharacterId,
  findWorldCharacterEntryForHotspot,
  getHotspotWorldCharacterId,
  getHotspotWorldCharacterName,
  isNavigationCharacterName,
  worldCharacterAllowsHotspot,
} from "./worldCharacters";
import { normalizeWorldState } from "./worldState";
import {
  characterCanAppearInSceneByDossier,
  getCharacterMobilityMode,
  normalizeActivityLocations,
  rollCharacterPresentByActivityLocation,
} from "./characterDossiers";
import { hasHotspotSceneWorldAnchor } from "./hotspotAnchors";
import { hasFormalCharacterSchedule } from "./characterSchedules";
import { resolveCharacterSceneConflicts } from "./characterSceneConflicts";

export type CharacterPresenceEntry = {
  id: string;
  name: string;
  stateLabel?: string | null;
  source: "hotspot" | "world";
  tier?: string;
  hotspotId?: string;
  present: boolean;
  nearby: boolean;
  fixed: boolean;
};

type SceneItemClass = "pickup" | "conditional" | "fixed" | "background" | "scene";
type ItemObjectClass = "background" | "scene" | "independent" | "fixed";

type SceneItemEntry = {
  id: string;
  name: string;
  itemClass: SceneItemClass;
  scope?: string;
  pickupMode?: "none" | "allowed" | "requires_condition";
  hotspotId?: string;
  reason?: string;
};

type SceneObjectStatePatch = Record<string, unknown> & {
  objectClass?: ItemObjectClass;
  pickupMode?: "none" | "allowed" | "requires_condition";
  pickupDisabledReason?: string;
};

export type ScenePresenceSummary = {
  ledger: ScenePresenceLedger;
  presentCharacters: CharacterPresenceEntry[];
  nearbyCharacters: CharacterPresenceEntry[];
  fixedCharacters: CharacterPresenceEntry[];
  sceneItems: SceneItemEntry[];
  backgroundItems: SceneItemEntry[];
  pickupItems: SceneItemEntry[];
};

const sceneTagRules: Array<[string, RegExp]> = [
  ["shrine", /神社|赛钱|鸟居|巫女|shrine|torii/i],
  ["shop", /店|铺|摊|柜台|货架|shop|store|market/i],
  ["home", /家|房间|卧室|客厅|住处|小屋|home|house|room/i],
  ["street", /街|路|巷|桥|广场|street|road|alley|square/i],
  ["forest", /林|森林|树|竹|森|forest|woods|bamboo/i],
  ["danger", /危险|妖怪|陷阱|战斗|封印|danger|threat|trap/i],
  ["night", /夜|月|灯|晚|night|moon/i],
  ["indoor", /室内|房间|屋内|大厅|inside|indoor|hall/i],
  ["outdoor", /室外|庭院|山道|天空|outside|outdoor|yard/i],
  ["private", /私人|卧室|钱包|抽屉|书桌|private|desk|drawer/i],
  ["mechanism", /机关|装置|终端|配电|密码|锁|mechanism|terminal|lock|device/i],
];

const fixedObjectPattern =
  /墙|地板|天花|门框|窗|招牌|路牌|告示|雕像|水池|喷泉|机器|装置|机关|管道|赛钱箱|配电|电表|终端|柜台|货架|建筑|车辆|入口|出口|wall|floor|ceiling|sign|board|statue|fountain|machine|device|mechanism|pipe|terminal|meter|counter|shelf|building|vehicle|entrance|exit/i;

const loosePickupPattern =
  /石头|钥匙|纸条|便签|信|书|文件|地图|照片|票|硬币|钱币|药|瓶|盒|袋|徽章|碎片|零件|工具|芯片|样本|食物|卷轴|护符|戒指|项链|宝石|花|玫瑰|key|note|letter|book|file|map|photo|ticket|coin|medicine|bottle|box|bag|badge|fragment|part|tool|chip|sample|food|scroll|charm|ring|gem|flower|rose/i;

function cleanText(value: unknown, maxLength = 120) {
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

function isOpeningEventAnchorItem(item: WorldItemEntity) {
  const name = cleanText(item.name, 80);
  const label = cleanText(item.sourceHotspotLabel, 80);
  return (
    isOpeningEventAnchorId(item.sourceHotspotId) ||
    ((name === "开场事件" || label === "开场事件") && item.pickupMode === "none")
  );
}

function isSystemSceneMetadataItem(id: string, item: WorldItemEntity) {
  return (
    isSystemSceneMetadataId(id) ||
    isSystemSceneMetadataId(item.sourceHotspotId) ||
    item.sourceHotspotId === "entry_transition_plan"
  );
}

function cleanStringList(value: unknown, limit = 12) {
  const source = Array.isArray(value)
    ? value
    : String(value || "").split(/[,\n，、/|]+/);
  const used = new Set<string>();
  return source
    .map((item) => cleanText(item, 60).toLowerCase())
    .filter(Boolean)
    .filter((item) => {
      if (used.has(item)) return false;
      used.add(item);
      return true;
    })
    .slice(0, limit);
}

function stableNumber(key: string) {
  let hash = 0;
  for (let index = 0; index < key.length; index += 1) {
    hash = (hash * 31 + key.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}

function uniqueStrings(values: Array<string | null | undefined>, limit = 12) {
  const used = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const cleaned = cleanText(value, 80).toLowerCase();
    if (!cleaned || used.has(cleaned)) continue;
    used.add(cleaned);
    result.push(cleaned);
    if (result.length >= limit) break;
  }
  return result;
}

export function inferSceneTags(scene: SceneSnapshot | null | undefined) {
  if (!scene) return [];
  const existing = cleanStringList((scene as SceneSnapshot & { sceneTags?: string[] }).sceneTags, 12);
  const text = [
    scene.title,
    scene.subtitle,
    scene.locationKey,
    scene.narrativeText,
    scene.state?.location,
    scene.state?.mood,
    scene.explorationPlan?.role,
    scene.explorationPlan?.spaceTopology,
    scene.explorationPlan?.ambientLifeGuidance,
    scene.explorationPlan?.locationDesignBrief,
    ...(scene.objects || []).flatMap((object) => [
      object.name,
      object.description,
      cleanText(object.state?.entityKind, 40),
      cleanText(object.state?.objectClass, 40),
    ]),
  ].filter(Boolean).join(" ");
  const inferred = sceneTagRules
    .filter(([, pattern]) => pattern.test(text))
    .map(([tag]) => tag);
  if (scene.explorationPlan?.spaceTopology === "enclosed") inferred.push("indoor");
  if (scene.explorationPlan?.spaceTopology === "open_area") inferred.push("outdoor");
  return uniqueStrings([...existing, ...inferred], 12);
}

function isCharacterHotspot(hotspot: SceneHotspot) {
  if (hotspot.type === "entrance" || hotspot.type === "return") return false;
  if (hotspot.entityKind && hotspot.entityKind !== "character") return false;
  if (isNavigationCharacterName(hotspot.characterName || hotspot.entityName || hotspot.label)) return false;
  return (
    hotspot.entityKind === "character" ||
    Boolean(hotspot.characterName || hotspot.characterId) ||
    (hotspot.type === "dialogue" && hotspot.focusVisualKind === "character")
  );
}

function isVisibleHotspot(
  hotspot: SceneHotspot,
  scene: SceneSnapshot,
  worldCharacters: Record<string, WorldCharacterState>,
) {
  if (hotspot.visible === false || hotspot.generationStatus === "failed") return false;
  if (
    isCharacterHotspot(hotspot) &&
    !hasHotspotSceneWorldAnchor(
      hotspot,
      new Map((scene.hotspots || []).map((item) => [item.id, item])),
    )
  ) {
    return false;
  }
  return worldCharacterAllowsHotspot({
    hotspot,
    currentSceneId: scene.id,
    currentLocationKey: scene.locationKey,
    worldCharacters,
    hotspotsById: new Map((scene.hotspots || []).map((item) => [item.id, item])),
  });
}

function getCharacterPresence(
  character: WorldCharacterState,
  scene: SceneSnapshot,
): "present" | "nearby" | "away" | "unknown" {
  // 跟着玩家的人总在玩家当前的场景里。
  if (character.mobilityMode === "following" || character.companion === true) return "present";
  if (character.currentSceneId && character.currentSceneId === scene.id) {
    return character.presence === "nearby" ? "nearby" : "present";
  }
  if (!character.currentSceneId && character.currentLocationKey && character.currentLocationKey === scene.locationKey) {
    return character.presence === "nearby" ? "nearby" : "present";
  }
  if (character.currentSceneId || character.currentLocationKey) return "away";
  if (character.presence === "present") return "present";
  if (character.presence === "nearby") return "nearby";
  if (character.presence === "away") return "away";
  return "unknown";
}

function pushUniqueCharacter(
  entries: Map<string, CharacterPresenceEntry>,
  entry: CharacterPresenceEntry,
) {
  const existing = entries.get(entry.id);
  if (!existing) {
    entries.set(entry.id, entry);
    return;
  }
  entries.set(entry.id, {
    ...existing,
    ...entry,
    present: existing.present || entry.present,
    nearby: existing.nearby || entry.nearby,
    fixed: existing.fixed || entry.fixed,
    hotspotId: existing.hotspotId || entry.hotspotId,
    stateLabel: existing.stateLabel || entry.stateLabel,
    source: existing.source === "hotspot" ? existing.source : entry.source,
  });
}

function inferHotspotItemClass(hotspot: SceneHotspot): SceneItemClass {
  if (hotspot.entityKind === "background") return "background";
  const objectClass = cleanText((hotspot as SceneHotspot & { objectClass?: string }).objectClass, 40);
  if (objectClass === "background") return "background";
  if (objectClass === "fixed") return "fixed";
  if (hotspot.pickupMode === "allowed") return "pickup";
  if (hotspot.pickupMode === "requires_condition") return "conditional";
  if (hotspot.entityKind === "mechanism" || hotspot.pickupMode === "none") return "fixed";
  if (hotspot.entityKind === "clue") return "scene";
  return "scene";
}

function itemEntityClass(item: WorldItemEntity): SceneItemClass {
  if (item.scope === "inventory") return "pickup";
  if (item.scope === "fixed") return "fixed";
  if (item.scope === "clue") return "scene";
  if (item.entityKind === "background") return "background";
  if (item.pickupMode === "allowed") return "pickup";
  if (item.pickupMode === "requires_condition") return "conditional";
  if (item.pickupMode === "none") return "fixed";
  return "scene";
}

function sceneItemPriority(itemClass: SceneItemClass) {
  const priority: Record<SceneItemClass, number> = {
    pickup: 5,
    conditional: 4,
    scene: 3,
    fixed: 2,
    background: 1,
  };
  return priority[itemClass] || 0;
}

function getSceneItemDisplayKey(item: SceneItemEntry) {
  const name = cleanText(item.name, 100).toLowerCase();
  if (name) return `name:${name}`;
  return `id:${item.id}`;
}

function mergeSceneItemEntry(existing: SceneItemEntry, entry: SceneItemEntry) {
  const preferred =
    sceneItemPriority(entry.itemClass) > sceneItemPriority(existing.itemClass) ||
    (sceneItemPriority(entry.itemClass) === sceneItemPriority(existing.itemClass) &&
      Boolean(entry.hotspotId) &&
      !existing.hotspotId)
      ? entry
      : existing;
  const fallback = preferred === entry ? existing : entry;
  return {
    ...preferred,
    hotspotId: preferred.hotspotId || fallback.hotspotId,
    reason: preferred.reason || fallback.reason,
  };
}

function pushUniqueItem(entries: Map<string, SceneItemEntry>, entry: SceneItemEntry) {
  const existing = entries.get(entry.id);
  if (!existing) {
    entries.set(entry.id, entry);
    return;
  }
  entries.set(entry.id, mergeSceneItemEntry(existing, entry));
}

function dedupeSceneItemEntries(entries: SceneItemEntry[]) {
  const byDisplayKey = new Map<string, SceneItemEntry>();
  for (const entry of entries) {
    const key = getSceneItemDisplayKey(entry);
    const existing = byDisplayKey.get(key);
    byDisplayKey.set(key, existing ? mergeSceneItemEntry(existing, entry) : entry);
  }
  return [...byDisplayKey.values()];
}

type PresenceWorld = {
  worldCharacters?: Record<string, WorldCharacterState> | null;
  worldState?: WorldState | null;
  eventBoard?: DirectorEventBoard | null;
};

// An opening is a single synchronous pass. Share only its world inputs, never
// a scene's mutable summary or any state from a previous turn.
function presenceInputs(params: PresenceWorld) {
  const worldCharacters = params.worldCharacters || {};
  const registry: WorldEntityRegistry = normalizeWorldState(params.worldState).entities;
  const itemEntries = Object.entries(registry.items || {});
  const inventoryItemIds = new Set<string>();
  const inventorySourceHotspotIds = new Set<string>();
  for (const [id, item] of itemEntries) {
    if (item.scope !== "inventory") continue;
    inventoryItemIds.add(id);
    if (item.sourceHotspotId) inventorySourceHotspotIds.add(item.sourceHotspotId);
  }

  return {
    registry, worldCharacters, characterEntries: Object.entries(worldCharacters), eventBoard: params.eventBoard,
    itemEntries, inventoryItemIds, inventorySourceHotspotIds,
  };
}

export function buildScenePresenceSummary(params: PresenceWorld & {
  scene: SceneSnapshot | null | undefined;
}): ScenePresenceSummary {
  return summarizePresence(params.scene, presenceInputs(params));
}

function summarizePresence(scene: SceneSnapshot | null | undefined, inputs: ReturnType<typeof presenceInputs>): ScenePresenceSummary {
  const { registry, worldCharacters, characterEntries, eventBoard, itemEntries, inventoryItemIds, inventorySourceHotspotIds } = inputs;
  const characters = new Map<string, CharacterPresenceEntry>();
  const items = new Map<string, SceneItemEntry>();

  if (!scene) {
    const emptyLedger: ScenePresenceLedger = {
      version: 1,
      sceneId: "",
      locationKey: "",
      presentCharacterIds: [],
      nearbyCharacterIds: [],
      fixedCharacterIds: [],
      sceneItemIds: [],
      backgroundItemIds: [],
      pickupItemIds: [],
      pendingEventIds: [],
      updatedAt: Date.now(),
    };
    return {
      ledger: emptyLedger,
      presentCharacters: [],
      nearbyCharacters: [],
      fixedCharacters: [],
      sceneItems: [],
      backgroundItems: [],
      pickupItems: [],
    };
  }
  const sceneTags = inferSceneTags(scene);
  for (const hotspot of scene.hotspots || []) {
    if (hotspot.type === "entrance" || hotspot.type === "return") continue;
    if (hotspot.pickedUpAt) continue;
    if (
      hotspot.pickupMode === "allowed" &&
      (
        (hotspot.pickupItemId && inventoryItemIds.has(hotspot.pickupItemId)) ||
        inventorySourceHotspotIds.has(hotspot.id)
      )
    ) {
      continue;
    }
    if (!isVisibleHotspot(hotspot, scene, worldCharacters)) continue;
    if (isCharacterHotspot(hotspot)) {
      const name = cleanText(getHotspotWorldCharacterName(hotspot) || hotspot.entityName || hotspot.label, 80);
      if (!name) continue;
      // 只带名字的人物热点按名字认回世界人物，避免同一个人在名单里出现两次（另一个是按名字算的 char_xxx）。
      const id =
        findWorldCharacterEntryForHotspot(hotspot, worldCharacters)?.[0] ||
        getHotspotWorldCharacterId(hotspot) ||
        createWorldCharacterId(name);
      const character = worldCharacters[id];
      pushUniqueCharacter(characters, {
        id,
        name: character?.name || name,
        stateLabel: character?.currentStateLabel || hotspot.label,
        source: "hotspot",
        tier: registry.characters[id]?.entityTier,
        hotspotId: hotspot.id,
        present: true,
        nearby: false,
        fixed: Boolean(hotspot.characterStatePackageId || registry.characters[id]?.entityTier === "scene_fixed"),
      });
      continue;
    }

    const hasObjectMeaning =
      Boolean(hotspot.entityKind && hotspot.entityKind !== "character") ||
      Boolean(hotspot.pickupMode || hotspot.pickupItemName || hotspot.pickupItemId) ||
      Boolean(hotspot.focusVisualKind || hotspot.focusImageUrl || hotspot.patchImageUrl);
    if (!hasObjectMeaning) continue;
    if (isOpeningEventAnchorHotspot(hotspot)) continue;
    const name = cleanText(hotspot.pickupItemName || hotspot.entityName || hotspot.label, 80);
    if (!name) continue;
    const itemClass = inferHotspotItemClass(hotspot);
    const id = cleanText(hotspot.pickupItemId, 100) || `hotspot_item_${hotspot.id}`;
    pushUniqueItem(items, {
      id,
      name,
      itemClass,
      pickupMode: hotspot.pickupMode || "none",
      hotspotId: hotspot.id,
      reason: hotspot.pickupDisabledReason || hotspot.content,
    });
  }

  for (const [id, character] of characterEntries) {
    const presence = getCharacterPresence(character, scene);
    if (presence === "away") continue;
    if (presence === "unknown" && !registry.characters[id]) continue;
    pushUniqueCharacter(characters, {
      id,
      name: character.name || registry.characters[id]?.name || id,
      stateLabel: character.currentStateLabel || registry.characters[id]?.currentStateLabel,
      source: "world",
      tier: registry.characters[id]?.entityTier,
      present: presence === "present",
      nearby: presence === "nearby" || presence === "unknown",
      fixed: Boolean(character.homeSceneId === scene.id || character.homeLocationKey === scene.locationKey),
    });
  }

  for (const [id, item] of itemEntries) {
    if (item.scope === "inventory") continue;
    if (inventoryItemIds.has(id)) continue;
    if (isSystemSceneMetadataItem(id, item)) continue;
    if (isOpeningEventAnchorItem(item)) continue;
    if (
      item.pickupMode === "allowed" &&
      item.sourceHotspotId &&
      inventorySourceHotspotIds.has(item.sourceHotspotId)
    ) {
      continue;
    }
    const inScene =
      (item.sourceSceneId && item.sourceSceneId === scene.id) ||
      (!item.sourceSceneId && item.sourceLocationKey && item.sourceLocationKey === scene.locationKey);
    if (!inScene) continue;
    const sourceHotspot = item.sourceHotspotId
      ? (scene.hotspots || []).find((hotspot) => hotspot.id === item.sourceHotspotId)
      : null;
    if (isOpeningEventAnchorHotspot(sourceHotspot)) continue;
    pushUniqueItem(items, {
      id,
      name: item.name || id,
      itemClass: itemEntityClass(item),
      scope: item.scope,
      pickupMode: item.pickupMode,
      hotspotId: item.sourceHotspotId,
      reason: item.description,
    });
  }

  const allCharacters = [...characters.values()];
  const presentCharacters = allCharacters.filter((item) => item.present);
  const nearbyCharacters = allCharacters.filter((item) => !item.present && item.nearby);
  const fixedCharacters = allCharacters.filter((item) => item.fixed);
  const allItems = dedupeSceneItemEntries([...items.values()]);
  const pickupItems = allItems.filter((item) => item.itemClass === "pickup" || item.itemClass === "conditional");
  const backgroundItems = allItems.filter((item) => item.itemClass === "background" || item.itemClass === "fixed");
  const sceneItems = allItems.filter((item) => item.itemClass === "scene");
  const pendingEventIds = (eventBoard?.eventMines || [])
    .filter((mine) => {
      if (!mine || mine.status !== "armed") return false;
      if (mine.sceneId && mine.sceneId === scene.id) return true;
      return Boolean(
        !mine.sceneId &&
          mine.locationKey &&
          scene.locationKey &&
          mine.locationKey === scene.locationKey,
      );
    })
    .map((mine) => mine.id)
    .filter(Boolean)
    .slice(0, 12);

  const ledger: ScenePresenceLedger = {
    version: 1,
    sceneId: scene.id,
    locationKey: scene.locationKey,
    sceneTags,
    presentCharacterIds: presentCharacters.map((item) => item.id),
    nearbyCharacterIds: nearbyCharacters.map((item) => item.id),
    fixedCharacterIds: fixedCharacters.map((item) => item.id),
    sceneItemIds: sceneItems.map((item) => item.id),
    backgroundItemIds: backgroundItems.map((item) => item.id),
    pickupItemIds: pickupItems.map((item) => item.id),
    pendingEventIds,
    updatedAt: Date.now(),
  };

  return {
    ledger,
    presentCharacters,
    nearbyCharacters,
    fixedCharacters,
    sceneItems,
    backgroundItems,
    pickupItems,
  };
}

function isImportantCharacter(character: WorldCharacterState) {
  if (character.importance === "temporary") {
    return Boolean(character.promoted || character.companion);
  }
  return Boolean(
    character.promoted ||
      character.companion ||
      character.importance === "promoted" ||
      character.importance === "key" ||
      character.importance === "preset" ||
      character.profileId,
  );
}

function getCharacterFrequency(character: WorldCharacterState) {
  if (character.appearanceFrequency) return character.appearanceFrequency;
  if (character.companion) return "common";
  if (character.promoted || character.importance === "promoted" || character.importance === "key") {
    return "occasional";
  }
  if (character.importance === "temporary") return "rare";
  return "occasional";
}

function isPinnedAway(character: WorldCharacterState) {
  return getCharacterMobilityMode(character) === "fixed";
}

function getSceneCharacterScore(params: {
  character: WorldCharacterState;
  scene: SceneSnapshot;
  sceneTags: string[];
  id: string;
}) {
  const { character, scene, sceneTags, id } = params;
  const isHome = Boolean(
    (character.homeSceneId && character.homeSceneId === scene.id) ||
      (character.homeLocationKey && character.homeLocationKey === scene.locationKey),
  );
  const tagMatched = tagsMatch(sceneTags, character.activityTags);
  const frequency = getCharacterFrequency(character);
  return (
    (isHome ? 100 : 0) +
    (character.companion ? 80 : 0) +
    (tagMatched ? 42 : 0) +
    (frequency === "common" ? 22 : frequency === "occasional" ? 12 : 4) +
    (isImportantCharacter(character) ? 10 : 0) -
    (character.lastPresenceSceneId === scene.id ? 8 : 0) +
    (stableNumber(`${scene.id}:${scene.locationKey}:${id}:score`) % 9)
  );
}

function tagsMatch(sceneTags: string[], activityTags: string[] | undefined) {
  const activity = cleanStringList(activityTags, 12);
  if (!activity.length || !sceneTags.length) return false;
  const broadTags = new Set([
    "home",
    "indoor",
    "outdoor",
    "public",
    "private",
    "interactive",
    "connector",
    "content_room",
    "open_area",
    "enclosed",
  ]);
  const tagSet = new Set(
    sceneTags
      .map((tag) => tag.toLowerCase())
      .filter((tag) => tag && !broadTags.has(tag)),
  );
  if (!tagSet.size) return false;
  return activity
    .map((tag) => tag.toLowerCase())
    .filter((tag) => tag && !broadTags.has(tag))
    .some((tag) => tagSet.has(tag));
}

function hotspotCharacterIds(
  scene: SceneSnapshot,
  worldCharacters: Record<string, WorldCharacterState>,
) {
  const result = new Set<string>();
  for (const hotspot of scene.hotspots || []) {
    if (!isCharacterHotspot(hotspot)) continue;
    if (!isVisibleHotspot(hotspot, scene, worldCharacters)) continue;
    const id =
      findWorldCharacterEntryForHotspot(hotspot, worldCharacters)?.[0] ||
      getHotspotWorldCharacterId(hotspot) ||
      createWorldCharacterId(getHotspotWorldCharacterName(hotspot));
    if (id) result.add(id);
  }
  return result;
}

function withLedger(scene: SceneSnapshot, inputs: ReturnType<typeof presenceInputs>, now?: number) {
  const { ledger } = summarizePresence(scene, inputs);
  return {
    ...scene,
    sceneTags: ledger.sceneTags || inferSceneTags(scene),
    presenceLedger: { ...ledger, updatedAt: now || Date.now() },
  };
}

export function normalizeSceneWithPresenceLedger(params: PresenceWorld & { scene: SceneSnapshot; now?: number }) {
  return withLedger(params.scene, presenceInputs(params), params.now);
}

export function normalizeOpeningLedgers(scenes: SceneSnapshot[], world: PresenceWorld) {
  if (!scenes.length) return [];
  const inputs = presenceInputs(world);
  return scenes.map(scene => withLedger(scene, inputs));
}

export function bindPresentCharactersToSceneAnchors(params: {
  scene: SceneSnapshot;
  worldCharacters?: Record<string, WorldCharacterState> | null;
  now?: number;
}) {
  const { scene } = params;
  const worldCharacters = params.worldCharacters || {};
  const now = params.now || Date.now();
  const anchors = (scene.hotspots || [])
    .filter(
      (hotspot) =>
        hotspot.characterAnchorSlot === true &&
        (!hotspot.baseImageId || !scene.activeImageId || hotspot.baseImageId === scene.activeImageId),
    )
    .sort((left, right) => left.id.localeCompare(right.id));
  if (!anchors.length) return scene;

  const representedCharacterIds = new Set<string>();
  const representedCharacterNames = new Set<string>();
  const boundHotspots = new Map<string, SceneHotspot>();
  for (const hotspot of scene.hotspots || []) {
    if (!isCharacterHotspot(hotspot)) continue;
    const characterId = getHotspotWorldCharacterId(hotspot);
    const characterName = cleanText(getHotspotWorldCharacterName(hotspot), 80).toLowerCase();
    if (hotspot.characterAnchorSlotId) {
      if (characterId) boundHotspots.set(characterId, hotspot);
      continue;
    }
    if (!hasHotspotSceneWorldAnchor(hotspot)) continue;
    if (characterId) representedCharacterIds.add(characterId);
    if (characterName) representedCharacterNames.add(characterName);
  }

  const candidates = Object.entries(worldCharacters)
    .filter(([, character]) => {
      if (getCharacterMobilityMode(character) === "fixed") return false;
      if (getCharacterMobilityMode(character) === "following") return false;
      if (getCharacterPresence(character, scene) !== "present") return false;
      if (representedCharacterIds.has(character.id)) return false;
      return !representedCharacterNames.has(cleanText(character.name, 80).toLowerCase());
    })
    .sort(([left], [right]) => left.localeCompare(right));
  if (!candidates.length) return scene;

  const globallyBoundAnchorIds = new Set(
    [...boundHotspots.values()]
      .map((hotspot) => hotspot.characterAnchorSlotId)
      .filter((id): id is string => Boolean(id)),
  );
  const usedAnchorIds = new Set<string>();
  const replacements = new Map<string, SceneHotspot>();
  const additions: SceneHotspot[] = [];

  for (const [characterId, character] of candidates) {
    const existing = boundHotspots.get(characterId);
    const existingAnchor = anchors.find(
      (anchor) => anchor.id === existing?.characterAnchorSlotId && !usedAnchorIds.has(anchor.id),
    );
    const anchor =
      existingAnchor ||
      anchors.find((item) => !usedAnchorIds.has(item.id) && !globallyBoundAnchorIds.has(item.id)) ||
      anchors.find((item) => !usedAnchorIds.has(item.id));
    if (!anchor) continue;
    usedAnchorIds.add(anchor.id);

    const next: SceneHotspot = {
      ...(existing || {}),
      id: existing?.id || `scene_character_${stableNumber(`${scene.id}:${characterId}`)}`,
      type: "dialogue",
      label: `互动 ${character.name}`,
      x: anchor.x,
      y: anchor.y,
      yaw: anchor.yaw,
      pitch: anchor.pitch,
      width: anchor.width,
      height: anchor.height,
      bounds: anchor.bounds,
      content: existing?.content || `${character.name}正在这里。`,
      sourceSceneId: scene.id,
      baseImageId: anchor.baseImageId,
      visible: true,
      focusVisualKind: "character",
      focusDisplayMode: "dialogue-bust",
      objectClass: "independent",
      pickupMode: "none",
      entityKind: "character",
      entityName: character.name,
      interactionMode: "dialogue",
      characterName: character.name,
      characterId,
      characterAnchorSlotId: anchor.id,
      characterAnchorReferenceHeightCm: anchor.characterAnchorReferenceHeightCm || 170,
      dialogueHistory: existing?.dialogueHistory || [],
      createdByAction: existing?.createdByAction || "scene_character_anchor_binding",
      createdAt: existing?.createdAt || now,
      expandedByDefault: existing?.expandedByDefault ?? false,
    };
    if (existing) replacements.set(existing.id, next);
    else additions.push(next);
  }

  if (!replacements.size && !additions.length) return scene;
  return {
    ...scene,
    hotspots: [
      ...(scene.hotspots || []).map((hotspot) => replacements.get(hotspot.id) || hotspot),
      ...additions,
    ],
  };
}

function hasPersistentRoutinePresence(character: WorldCharacterState | null | undefined) {
  if (!character) return false;
  if (character.mobilityMode === "following" || character.companion === true) return false;
  return Boolean(
    hasFormalCharacterSchedule(character) ||
      (character.routineProfile?.rules && character.routineProfile.rules.length > 0) ||
      character.movement?.destinationSceneId,
  );
}

export function applyMechanicalScenePresence(params: {
  scene: SceneSnapshot;
  worldCharacters?: Record<string, WorldCharacterState> | null;
  worldState?: WorldState | null;
  eventBoard?: DirectorEventBoard | null;
  forcePresentCharacterIds?: string[];
  forceNearbyCharacterIds?: string[];
  now?: number;
}) {
  const scene = params.scene;
  const now = params.now || Date.now();
  const sceneTags = inferSceneTags(scene);
  const currentCharacters = params.worldCharacters || {};
  const visibleHotspotIds = hotspotCharacterIds(scene, currentCharacters);
  const entries = Object.entries(currentCharacters);
  const presentIds = new Set<string>(visibleHotspotIds);
  const nearbyIds = new Set<string>();
  const fixedIds = new Set<string>();
  const forcedPresentIds = new Set((params.forcePresentCharacterIds || []).filter((id) => Boolean(currentCharacters[id])));
  const forcedNearbyIds = new Set((params.forceNearbyCharacterIds || []).filter((id) => Boolean(currentCharacters[id])));

  for (const [id, character] of entries) {
    if (isNavigationCharacterName(character.name)) continue;
    if (hasPersistentRoutinePresence(character)) {
      const effectiveSceneId = character.currentSceneId || character.homeSceneId || null;
      if (
        effectiveSceneId === scene.id ||
        (!effectiveSceneId && character.currentLocationKey === scene.locationKey)
      ) {
        presentIds.add(id);
        fixedIds.add(id);
      }
      continue;
    }
    const activityLocations = normalizeActivityLocations(character.activityLocations, []);
    const mobilityMode = getCharacterMobilityMode(character);
    const isHome = Boolean(
      (character.homeSceneId && character.homeSceneId === scene.id) ||
        (character.homeLocationKey && character.homeLocationKey === scene.locationKey),
    );
    const matchesActivityLocation = characterCanAppearInSceneByDossier(character, scene);
    if (mobilityMode === "following") {
      presentIds.add(id);
      continue;
    }
    if (isHome || (mobilityMode === "fixed" && matchesActivityLocation)) fixedIds.add(id);
    if (visibleHotspotIds.has(id)) {
      presentIds.add(id);
      continue;
    }
    if (mobilityMode === "fixed") {
      if (isHome || matchesActivityLocation) nearbyIds.add(id);
      continue;
    }
    const hasExplicitActivityModel = activityLocations.length > 0;
    if (hasExplicitActivityModel) {
      const moveTick = Number.isFinite(character.lastPresenceMoveTick)
        ? character.lastPresenceMoveTick
        : undefined;
      const roll = rollCharacterPresentByActivityLocation(character, scene, moveTick);
      if (roll === "present") presentIds.add(id);
      else if (roll === "nearby") nearbyIds.add(id);
      continue;
    }
    if (isPinnedAway(character)) {
      if (isHome) nearbyIds.add(id);
      continue;
    }
    if (
      character.currentSceneId === scene.id
    ) {
      presentIds.add(id);
      continue;
    }
    if (!character.currentSceneId && character.currentLocationKey === scene.locationKey) {
      if (character.presence === "nearby") nearbyIds.add(id);
      else presentIds.add(id);
      continue;
    }
    if (isHome) {
      presentIds.add(id);
      continue;
    }
    if (!isImportantCharacter(character)) continue;
    if (
      character.mobilityMode === "mobile" ||
      character.importance === "promoted" ||
      character.importance === "preset" ||
      character.importance === "key"
    ) {
      continue;
    }
    const frequency = getCharacterFrequency(character);
    const tagMatched = tagsMatch(sceneTags, character.activityTags);
    if (!tagMatched) {
      if (frequency === "common") nearbyIds.add(id);
      continue;
    }
    const roll = stableNumber(`${scene.id}:${scene.locationKey}:${id}`) % 100;
    const threshold = frequency === "common" ? 58 : frequency === "occasional" ? 32 : 14;
    if (roll < threshold) presentIds.add(id);
    else nearbyIds.add(id);
  }

  for (const id of forcedNearbyIds) {
    if (!presentIds.has(id)) nearbyIds.add(id);
  }
  for (const id of forcedPresentIds) {
    presentIds.add(id);
    nearbyIds.delete(id);
  }

  const cappedPresentIds = new Set<string>();
  const maxPresentCharacters = (scene.hotspots || []).some(hotspot => Array.isArray(hotspot.conflictingStateIds))
    ? Infinity : Math.min(4, Math.max(2, visibleHotspotIds.size));
  const fixedPresent = [...presentIds]
    .filter((id) => fixedIds.has(id))
    .sort((left, right) => {
      const leftCharacter = currentCharacters[left];
      const rightCharacter = currentCharacters[right];
      const leftScore = getSceneCharacterScore({ character: leftCharacter, scene, sceneTags, id: left });
      const rightScore = getSceneCharacterScore({ character: rightCharacter, scene, sceneTags, id: right });
      return rightScore - leftScore;
    });
  const visiblePresent = [...presentIds].filter((id) => visibleHotspotIds.has(id));
  const forcedPresent = [...presentIds].filter((id) => forcedPresentIds.has(id) && !visibleHotspotIds.has(id));
  const followingPresent = [...presentIds].filter(
    (id) =>
      !visibleHotspotIds.has(id) &&
      !forcedPresentIds.has(id) &&
      !fixedIds.has(id) &&
      Boolean(currentCharacters[id]) &&
      getCharacterMobilityMode(currentCharacters[id]) === "following",
  );
  const otherPresent = [...presentIds]
    .filter(
      (id) =>
        !fixedIds.has(id) &&
        !visibleHotspotIds.has(id) &&
        !forcedPresentIds.has(id) &&
        getCharacterMobilityMode(currentCharacters[id]) !== "following",
    )
    .sort((left, right) => {
      const leftCharacter = currentCharacters[left];
      const rightCharacter = currentCharacters[right];
      const leftScore = getSceneCharacterScore({ character: leftCharacter, scene, sceneTags, id: left });
      const rightScore = getSceneCharacterScore({ character: rightCharacter, scene, sceneTags, id: right });
      return rightScore - leftScore;
    });
  for (const id of [...visiblePresent, ...fixedPresent, ...forcedPresent, ...followingPresent, ...otherPresent]) {
    cappedPresentIds.add(id);
    if (
      cappedPresentIds.size >= maxPresentCharacters &&
      followingPresent.every((followingId) => cappedPresentIds.has(followingId)) &&
      forcedPresent.every((forcedId) => cappedPresentIds.has(forcedId))
    ) {
      break;
    }
  }
  for (const id of presentIds) {
    if (!cappedPresentIds.has(id)) nearbyIds.add(id);
  }
  for (const id of cappedPresentIds) nearbyIds.delete(id);

  let charactersChanged = false;
  const nextCharacters: Record<string, WorldCharacterState> = {};
  for (const [id, character] of entries) {
    if (hasPersistentRoutinePresence(character)) {
      // Never wipe currentSceneId of era-routine / scheduled / in-transit characters when player visits other scenes.
      // Also self-heal legacy saves whose currentSceneId was previously cleared to null.
      if (!character.currentSceneId && character.homeSceneId) {
        nextCharacters[id] = {
          ...character,
          currentSceneId: character.homeSceneId,
          currentLocationKey: character.currentLocationKey || character.homeLocationKey || null,
          presence: "present",
        };
        charactersChanged = true;
      } else if (character.currentSceneId === scene.id && character.presence !== "present") {
        nextCharacters[id] = { ...character, presence: "present" };
        charactersChanged = true;
      } else {
        nextCharacters[id] = character;
      }
      continue;
    }
    const normalizedActivityLocations = normalizeActivityLocations(character.activityLocations, []);
    const shouldBePresent = cappedPresentIds.has(id);
    const shouldBeNearby = nearbyIds.has(id);
    const presence: WorldCharacterState["presence"] = shouldBePresent
      ? "present"
      : shouldBeNearby
        ? "nearby"
        : isPinnedAway(character) || getCharacterMobilityMode(character) === "fixed"
          ? "away"
          : character.presence === "present" || character.presence === "nearby"
          ? "away"
          : character.presence || "unknown";
    const patch: WorldCharacterState = {
      ...character,
      activityLocations: normalizedActivityLocations,
      presence,
      currentSceneId: shouldBePresent ? scene.id : shouldBeNearby ? null : presence === "away" ? null : character.currentSceneId,
      currentLocationKey: shouldBePresent || shouldBeNearby ? scene.locationKey : presence === "away" ? null : character.currentLocationKey,
      updatedAt: shouldBePresent || shouldBeNearby ? now : character.updatedAt,
      lastSeenAt: shouldBePresent ? now : character.lastSeenAt,
      lastPresenceRollAt: now,
      lastPresenceSceneId: scene.id,
      lastPresenceMoveTick: character.lastPresenceMoveTick,
    };
    nextCharacters[id] = patch;
    if (
      patch.presence !== character.presence ||
      patch.currentSceneId !== character.currentSceneId ||
      patch.currentLocationKey !== character.currentLocationKey ||
      JSON.stringify(patch.activityLocations || []) !== JSON.stringify(character.activityLocations || []) ||
      patch.lastPresenceSceneId !== character.lastPresenceSceneId
    ) {
      charactersChanged = true;
    }
  }

  const resolved = resolveCharacterSceneConflicts({
    scenesById: { [scene.id]: scene },
    worldCharacters: charactersChanged ? nextCharacters : currentCharacters,
    totalMinutes: params.worldState?.runtime?.totalMinutes,
  });
  const sceneWithCharacterAnchors = bindPresentCharactersToSceneAnchors({
    scene: {
      ...resolved.scenesById[scene.id],
      sceneTags,
    },
    worldCharacters: resolved.worldCharacters,
    now,
  });
  const summary = buildScenePresenceSummary({
    scene: sceneWithCharacterAnchors,
    worldCharacters: resolved.worldCharacters,
    worldState: params.worldState,
    eventBoard: params.eventBoard,
  });
  const nextScene: SceneSnapshot = {
    ...sceneWithCharacterAnchors,
    sceneTags,
    presenceLedger: {
      ...summary.ledger,
      updatedAt: now,
    },
  };

  return {
    scene: nextScene,
    worldCharacters: resolved.worldCharacters,
    changed: charactersChanged || resolved.changed ||
      sceneWithCharacterAnchors.hotspots !== scene.hotspots ||
      JSON.stringify(scene.presenceLedger || null) !== JSON.stringify(nextScene.presenceLedger || null) ||
      JSON.stringify((scene as SceneSnapshot & { sceneTags?: string[] }).sceneTags || []) !== JSON.stringify(sceneTags),
    summary,
  };
}

export function normalizeSceneObjectClass(params: {
  entityKind?: unknown;
  objectClass?: unknown;
  pickupMode?: unknown;
  name?: unknown;
  description?: unknown;
}): ItemObjectClass {
  const objectClass = cleanText(params.objectClass, 40).toLowerCase();
  if (objectClass === "background" || objectClass === "fixed" || objectClass === "scene" || objectClass === "independent") {
    return objectClass as ItemObjectClass;
  }
  const entityKind = cleanText(params.entityKind, 40).toLowerCase();
  const pickupMode = cleanText(params.pickupMode, 40);
  const text = `${cleanText(params.name, 120)} ${cleanText(params.description, 300)}`;
  if (entityKind === "background") return "background";
  if (entityKind === "mechanism" || fixedObjectPattern.test(text)) return "fixed";
  if (pickupMode === "allowed" && loosePickupPattern.test(text)) return "independent";
  return "scene";
}

export function normalizeSceneHotspotPickupForWorldRules(hotspot: SceneHotspot): SceneHotspot {
  if (isCharacterHotspot(hotspot)) return hotspot;
  const objectClass = normalizeSceneObjectClass({
    entityKind: hotspot.entityKind,
    objectClass: (hotspot as SceneHotspot & { objectClass?: unknown }).objectClass,
    pickupMode: hotspot.pickupMode,
    name: hotspot.pickupItemName || hotspot.entityName || hotspot.label,
    description: hotspot.pickupDescription || hotspot.content,
  });
  if (objectClass === "independent") {
    if (hotspot.pickupMode === "allowed" || hotspot.pickupMode === "requires_condition") return hotspot;
    return hotspot;
  }
  if (hotspot.pickupMode === "allowed") {
    return {
      ...hotspot,
      pickupMode: objectClass === "scene" ? "requires_condition" : "none",
      pickupDisabledReason:
        hotspot.pickupDisabledReason ||
        (objectClass === "scene"
          ? "它属于场景中的真实对象，需要先通过互动、许可、工具或交换确认，不能直接从全景图里拿走。"
          : "它是背景或固定场景物，不能直接放入背包。"),
    };
  }
  if (!hotspot.pickupMode && (objectClass === "background" || objectClass === "fixed")) {
    return {
      ...hotspot,
      pickupMode: "none",
      pickupDisabledReason:
        hotspot.pickupDisabledReason ||
        "它是背景或固定场景物，不能直接放入背包。",
    };
  }
  return hotspot;
}

export function normalizeSceneObjectsForWorldRules(scene: SceneSnapshot): SceneSnapshot {
  const objects = (scene.objects || []).map((object) => {
    const state = object.state && typeof object.state === "object"
      ? { ...object.state }
      : {};
    const objectClass = normalizeSceneObjectClass({
      entityKind: state.entityKind,
      objectClass: state.objectClass,
      pickupMode: state.pickupMode,
      name: state.pickupItemName || state.entityName || object.name,
      description: object.description || state.description,
    });
    const nextState: SceneObjectStatePatch = {
      ...state,
      objectClass,
    };
    if (nextState.pickupMode === "allowed" && objectClass !== "independent") {
      nextState.pickupMode = objectClass === "scene" ? "requires_condition" : "none";
      nextState.pickupDisabledReason =
        nextState.pickupDisabledReason ||
        (objectClass === "scene"
          ? "它需要先通过互动、许可、工具或交换确认，不能直接从全景图里拿走。"
          : "它是背景或固定场景物，不能直接放入背包。");
    }
    return {
      ...object,
      state: nextState,
    };
  });
  const hotspots = (scene.hotspots || []).map(normalizeSceneHotspotPickupForWorldRules);
  return {
    ...scene,
    objects,
    hotspots,
  };
}
