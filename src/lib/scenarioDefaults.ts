import type {
  Scenario,
  ScenarioOpeningSceneBlueprint,
  ScenarioOpeningScene,
  ScenarioPresetLocation,
  ScenarioPresetLocationOpeningMode,
  ScenarioPresetLocationOpeningPriority,
  ScenarioPresetLocationRole,
  ScenarioStatusPanel,
  SceneObject,
  StatusPanelItem,
  StatusValueBand,
} from "../types/game";
import { normalizeScenarioLocationVisualFacts } from "../../shared/locationVisualFacts";
import { normalizeLocationImagePrompt, previousLocationImagePrompt } from "../../shared/locationImagePrompt";
import { normalizeCreatorPendingVisuals } from "../../shared/creatorPendingVisuals";
import { createInitialStatusValues } from "./statusPanel";
import { createInitialWorldState, normalizeWorldState } from "./worldState";
import { normalizeOpeningFirstMomentEvent } from "./openingFirstMoment";
import { normalizeWorldCharacterArtStyle, normalizeWorldExtensions } from "./worldExtensions";
import {
  normalizeScenarioEquipmentSlots,
  normalizeScenarioItemDefinitions,
} from "./gameplayItems";
import {
  deriveMapRegionsFromLocations,
  ensureLocationRegionIds,
  MAX_PRESET_LOCATIONS,
  normalizeMapRegions,
} from "./presetLocationBlueprint";

const SINGLE_IMAGE_COUNT = "1";
const SINGLE_IMAGE_POSITION: Scenario["imagePosition"] = "interleaved";
const AUTO_START_LOCATION_ID = "auto_start";
const AUTO_LOCATION_PREFIX = "auto_location_";
const AUTO_OPENING_ID = "auto_opening_start";
const AUTO_OPENING_SCENE_ID = "auto_opening_scene";
const PLACEHOLDER_IMAGE_SIZE = "2048x1024";
const AUTO_STATUS_ITEM_IDS = [
  "player_condition",
  "stamina",
  "risk_level",
  "alert_level",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function cleanText(value: unknown, maxLength = 2000) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function cleanLongText(value: unknown, maxLength = 8000) {
  return String(value || "").trim().slice(0, maxLength);
}

function cleanAssetUrl(value: unknown) {
  return String(value || "").trim();
}

export function normalizeStyleReferenceImages(
  value: unknown,
  legacyReferenceImage?: unknown,
  limit = 12,
) {
  const source = Array.isArray(value) ? value : [];
  const used = new Set<string>();
  return [...source, legacyReferenceImage]
    .map((item) => cleanAssetUrl(item))
    .filter(Boolean)
    .filter((item) => {
      const key = item.toLowerCase();
      if (used.has(key)) return false;
      used.add(key);
      return true;
    })
    .slice(0, limit);
}

function normalizeParagraphCount(value: unknown, fallback = "4") {
  const text = String(value || "").trim();
  const numbers = text.match(/\d+/g)?.map(Number).filter(Number.isFinite) || [];
  if (numbers.length === 0) return fallback;
  if (numbers.length >= 2) {
    const low = Math.min(numbers[0], numbers[1]);
    const high = Math.max(numbers[0], numbers[1]);
    return `${Math.max(1, Math.min(6, low))}-${Math.max(1, Math.min(6, high))}`;
  }
  return String(Math.max(1, Math.min(6, numbers[0])));
}

function normalizeTextList(value: unknown, limit = 30) {
  const source = Array.isArray(value)
    ? value
    : String(value || "").split(/\r?\n/);
  const used = new Set<string>();
  return source
    .map((item) => cleanText(item, 120))
    .filter(Boolean)
    .filter((item) => {
      const key = item.toLowerCase();
      if (used.has(key)) return false;
      used.add(key);
      return true;
    })
    .slice(0, limit);
}

function normalizeStatusInitialValue(
  type: StatusPanelItem["type"],
  value: StatusPanelItem["initialValue"],
): StatusPanelItem["initialValue"] {
  if (type === "number") {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  }
  if (type === "toggle") return Boolean(value);
  if (type === "list" || type === "tags") {
    return Array.isArray(value) ? value.map(String).filter(Boolean) : normalizeTextList(value, 20);
  }
  return String(value || "");
}

function normalizeStatusPanel(value: unknown): ScenarioStatusPanel | undefined {
  if (!isRecord(value)) return undefined;
  const items = Array.isArray(value.items) ? value.items : [];
  const usedIds = new Set<string>();
  const isV2 = value.version === 2;
  const normalizedItems = items
    .map((item, index) => {
      if (!isRecord(item)) return null;
      const rawType = cleanText(item.type, 20) as StatusPanelItem["type"];
      const type: StatusPanelItem["type"] = isV2
        ? "number"
        : rawType === "number" ||
            rawType === "text" ||
            rawType === "list" ||
            rawType === "tags" ||
            rawType === "toggle"
          ? rawType
          : "text";
      const label = cleanText(item.label || `状态 ${index + 1}`, 24);
      if (!label) return null;
      const baseId =
        cleanText(item.id, 48)
          .toLowerCase()
          .replace(/[^a-z0-9_\-\u4e00-\u9fa5]+/g, "_")
          .replace(/^_+|_+$/g, "")
          .slice(0, 40) || `status_${index + 1}`;
      let id = baseId;
      let suffix = 2;
      while (usedIds.has(id)) {
        id = `${baseId}_${suffix}`;
        suffix += 1;
      }
      usedIds.add(id);
      const group = cleanText(item.group, 20);
      const normalizedGroup: NonNullable<StatusPanelItem["group"]> =
        group === "player" ||
        group === "character" ||
        group === "world" ||
        (!isV2 && (group === "quest" || group === "custom"))
          ? group
          : "player";
      const min = type === "number" && Number.isFinite(Number(item.min)) ? Number(item.min) : undefined;
      const max = type === "number" && Number.isFinite(Number(item.max))
        ? Math.max(min ?? Number(item.max), Number(item.max))
        : undefined;
      const bands = type === "number" && Array.isArray(item.bands)
        ? item.bands
            .map((band) => {
              if (!isRecord(band)) return null;
              const bandMin = Number(band.min);
              const bandMax = Number(band.max);
              const bandLabel = cleanText(band.label, 24);
              if (!Number.isFinite(bandMin) || !Number.isFinite(bandMax) || !bandLabel) return null;
              return {
                min: Math.max(min ?? bandMin, bandMin),
                max: Math.min(max ?? bandMax, Math.max(bandMin, bandMax)),
                label: bandLabel,
                meaning: cleanText(band.meaning, 180) || undefined,
              } satisfies StatusValueBand;
            })
            .filter(Boolean)
            .slice(0, 12) as StatusValueBand[]
        : undefined;
      return {
        id,
        label,
        type,
        group: normalizedGroup,
        initialValue: normalizeStatusInitialValue(
          type,
          item.initialValue as StatusPanelItem["initialValue"],
        ),
        min,
        max,
        step: type === "number" && Number.isFinite(Number(item.step))
          ? Math.max(0.01, Math.abs(Number(item.step)))
          : type === "number"
            ? 1
            : undefined,
        bands,
        visible: item.visible !== false,
        aiWritable: item.aiWritable !== false,
        description: cleanText(item.description, 180),
      } satisfies StatusPanelItem;
    })
    .filter(Boolean) as StatusPanelItem[];

  if (normalizedItems.length === 0) return undefined;

  const normalizedPanel: ScenarioStatusPanel = {
    version: value.version === 2 ? 2 : undefined,
    enabled: value.enabled !== false && normalizedItems.length > 0,
    title: cleanText(value.title || "状态栏", 18) || "状态栏",
    autoGenerated:
      value.autoGenerated === true &&
      normalizedItems.length === AUTO_STATUS_ITEM_IDS.length &&
      AUTO_STATUS_ITEM_IDS.every((id) => normalizedItems.some((item) => item.id === id)),
    items: normalizedItems,
  };
  return normalizedPanel;
}

function normalizeLocationRole(value: unknown): ScenarioPresetLocationRole {
  const role = cleanText(value, 30);
  if (
    role === "start" ||
    role === "home" ||
    role === "market" ||
    role === "transit" ||
    role === "safe" ||
    role === "danger" ||
    role === "goal" ||
    role === "service" ||
    role === "landmark" ||
    role === "other"
  ) {
    return role;
  }
  return "other";
}

function normalizeOpeningMode(value: unknown): ScenarioPresetLocationOpeningMode | undefined {
  const mode = cleanText(value, 30);
  if (
    mode === "auto" ||
    mode === "natural_panorama" ||
    mode === "state_package" ||
    mode === "seed_only"
  ) {
    return mode;
  }
  return undefined;
}

function normalizeOpeningPriority(
  value: unknown,
): ScenarioPresetLocationOpeningPriority | undefined {
  const priority = cleanText(value, 30);
  if (priority === "core" || priority === "nearby" || priority === "optional") {
    return priority;
  }
  return undefined;
}

function normalizeCoordinate(value: unknown, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Number(numeric.toFixed(2)) : fallback;
}

function normalizePresetLocations(value: unknown): NonNullable<Scenario["presetLocations"]> {
  const source = Array.isArray(value) ? value : [];
  const used = new Set<string>();
  return source
    .map((item, index) => {
      const fromText = typeof item === "string";
      if (!fromText && !isRecord(item)) return null;
      const record = item as Record<string, unknown>;
      const name = cleanText(fromText ? item : record.name, 80);
      if (!name) return null;
      const rawId = cleanText(fromText ? "" : record.id, 80);
      const id = rawId || `preset_location_${index + 1}`;
      const key = id.toLowerCase();
      if (used.has(key)) return null;
      used.add(key);
      const angle = (index / Math.max(1, source.length)) * Math.PI * 2 - Math.PI / 2;
      const radius = index === 0 ? 0 : 1.7 + Math.floor(index / 8) * 0.72;
      const x = Number(fromText ? Math.cos(angle) * radius : record.x);
      const y = Number(fromText ? Math.sin(angle) * radius : record.y);
      const markerX = Number(fromText ? undefined : record.markerX);
      const markerY = Number(fromText ? undefined : record.markerY);
      return {
        id,
        name,
        description: cleanText(fromText ? "" : record.description, 220),
        role: normalizeLocationRole(fromText ? (index === 0 ? "start" : "other") : record.role),
        connectionRole: ["leaf", "ordinary", "hub"].includes(cleanText(fromText ? "" : record.connectionRole, 30))
          ? cleanText(record.connectionRole, 30) as ScenarioPresetLocation["connectionRole"]
          : undefined,
        regionId: cleanText(fromText ? "" : record.regionId, 80),
        x: Number.isFinite(x) ? Number(x.toFixed(2)) : 0,
        y: Number.isFinite(y) ? Number(y.toFixed(2)) : 0,
        z: normalizeCoordinate(fromText ? 0 : record.z),
        floorLabel: cleanText(fromText ? "" : record.floorLabel, 80),
        connections: normalizeTextList(fromText ? [] : record.connections, 20),
        openingMode: normalizeOpeningMode(fromText ? undefined : record.openingMode),
        openingPriority: normalizeOpeningPriority(
          fromText ? undefined : record.openingPriority,
        ),
        imagePromptHint: normalizeLocationImagePrompt(fromText ? "" : record.imagePromptHint),
        previousImagePromptHint: fromText ? undefined : previousLocationImagePrompt(record),
        visualFacts: normalizeScenarioLocationVisualFacts(fromText ? undefined : record.visualFacts),
        interactionFocus: cleanText(fromText ? "" : record.interactionFocus, 500),
        navigationHint: cleanText(fromText ? "" : record.navigationHint, 500),
        characterProfileId:
          cleanText(fromText ? "" : record.characterProfileId, 120) || undefined,
        markerX: Number.isFinite(markerX)
          ? Math.max(0.08, Math.min(0.92, markerX))
          : undefined,
        markerY: Number.isFinite(markerY)
          ? Math.max(0.12, Math.min(0.88, markerY))
          : undefined,
        generationMode: cleanText(fromText ? "" : record.generationMode, 30) === "connector"
          ? "connector"
          : "text",
        connectionCandidateRegionIds: Array.isArray(record.connectionCandidateRegionIds)
          ? record.connectionCandidateRegionIds
              .map((value) => cleanText(value, 80))
              .filter(Boolean)
              .slice(0, 4)
          : undefined,
      } satisfies ScenarioPresetLocation;
    })
    .filter(Boolean)
    .slice(0, MAX_PRESET_LOCATIONS) as NonNullable<Scenario["presetLocations"]>;
}

function normalizeOpeningScenes(value: unknown): NonNullable<Scenario["openingScenes"]> {
  const source = Array.isArray(value) ? value : [];
  const used = new Set<string>();
  return source
    .map((item, index) => {
      if (!isRecord(item) || !isRecord(item.scene)) return null;
      const title = cleanText(item.title || item.scene.title, 80);
      if (!title) return null;
      const rawId = cleanText(item.id, 80);
      const id = rawId || `opening_scene_${index + 1}`;
      const key = id.toLowerCase();
      if (used.has(key)) return null;
      used.add(key);
      return {
        ...item,
        id,
        title,
        description: cleanText(item.description, 220),
        scene: item.scene as unknown as ScenarioOpeningScene["scene"],
        scenes: Array.isArray(item.scenes)
          ? (item.scenes as unknown as NonNullable<ScenarioOpeningScene["scenes"]>)
          : undefined,
        mapNodes: Array.isArray(item.mapNodes) ? item.mapNodes : undefined,
        mapEdges: Array.isArray(item.mapEdges) ? item.mapEdges : undefined,
        statusValues: isRecord(item.statusValues)
          ? (item.statusValues as unknown as ScenarioOpeningScene["statusValues"])
          : undefined,
        worldCharacters: isRecord(item.worldCharacters)
          ? (item.worldCharacters as unknown as ScenarioOpeningScene["worldCharacters"])
          : undefined,
        worldState: isRecord(item.worldState)
          ? normalizeWorldState(item.worldState)
          : undefined,
        worldExtensions: isRecord(item.worldExtensions)
          ? (item.worldExtensions as unknown as ScenarioOpeningScene["worldExtensions"])
          : undefined,
      } satisfies ScenarioOpeningScene;
    })
    .filter(Boolean)
    .slice(0, 99) as NonNullable<Scenario["openingScenes"]>;
}

function normalizeOpeningStageSceneType(
  value: unknown,
): NonNullable<ScenarioOpeningSceneBlueprint["sceneType"]> {
  return value === "room" ||
    value === "shop" ||
    value === "outdoor" ||
    value === "base" ||
    value === "event_site"
    ? value
    : "room";
}

function normalizeOpeningStageCharacters(
  value: unknown,
): NonNullable<ScenarioOpeningSceneBlueprint["presentCharacters"]> {
  const source = Array.isArray(value) ? value : [];
  const used = new Set<string>();
  return source
    .map((item, index) => {
      if (!isRecord(item)) return null;
      const name = cleanText(item.name, 80);
      const profileId = cleanText(item.profileId, 120);
      if (!name && !profileId) return null;
      const id = cleanText(item.id, 120) || profileId || `opening_character_${index + 1}`;
      const key = id.toLowerCase();
      if (used.has(key)) return null;
      used.add(key);
      const rawRole = cleanText(item.role, 40);
      return {
        id,
        profileId: profileId || undefined,
        name: name || profileId,
        role:
          rawRole === "nearby" || rawRole === "fixed" || rawRole === "present"
            ? rawRole
            : "present",
        note: cleanLongText(item.note, 300) || undefined,
      };
    })
    .filter(Boolean)
    .slice(0, 8) as NonNullable<ScenarioOpeningSceneBlueprint["presentCharacters"]>;
}

function normalizeOpeningStageObjects(
  value: unknown,
): NonNullable<ScenarioOpeningSceneBlueprint["fixedObjects"]> {
  const source = Array.isArray(value) ? value : [];
  const used = new Set<string>();
  return source
    .map((item, index) => {
      if (!isRecord(item)) return null;
      const name = cleanText(item.name, 80);
      if (!name) return null;
      const id = cleanText(item.id, 120) || `opening_object_${index + 1}`;
      const key = id.toLowerCase();
      if (used.has(key)) return null;
      used.add(key);
      return {
        id,
        name,
        description: cleanLongText(item.description, 500) || undefined,
        placementHint: cleanLongText(item.placementHint, 300) || undefined,
      };
    })
    .filter(Boolean)
    .slice(0, 12) as NonNullable<ScenarioOpeningSceneBlueprint["fixedObjects"]>;
}

function normalizeOpeningStagePickups(
  value: unknown,
): NonNullable<ScenarioOpeningSceneBlueprint["pickupItems"]> {
  const source = Array.isArray(value) ? value : [];
  const used = new Set<string>();
  return source
    .map((item, index) => {
      if (!isRecord(item)) return null;
      const name = cleanText(item.name, 80);
      if (!name) return null;
      const id = cleanText(item.id, 120) || `opening_pickup_${index + 1}`;
      const key = id.toLowerCase();
      if (used.has(key)) return null;
      used.add(key);
      return {
        id,
        name,
        description: cleanLongText(item.description, 500) || undefined,
        pickupMode: item.pickupMode === "requires_condition" ? "requires_condition" : "allowed",
      };
    })
    .filter(Boolean)
    .slice(0, 12) as NonNullable<ScenarioOpeningSceneBlueprint["pickupItems"]>;
}

function normalizeOpeningStageEvent(
  value: unknown,
): NonNullable<ScenarioOpeningSceneBlueprint["firstEvent"]> {
  if (!isRecord(value)) {
    return { enabled: false, targetKind: "auto" };
  }
  const rawTargetKind = cleanText(value.targetKind, 40);
  return {
    enabled: value.enabled === true,
    title: cleanText(value.title, 80) || undefined,
    targetName: cleanText(value.targetName, 80) || undefined,
    targetKind:
      rawTargetKind === "character" ||
      rawTargetKind === "object" ||
      rawTargetKind === "item" ||
      rawTargetKind === "auto"
        ? rawTargetKind
        : "auto",
    intent: cleanLongText(value.intent, 1000) || undefined,
  };
}

export function normalizeOpeningSceneBlueprint(
  value: unknown,
  scenario?: Pick<Scenario, "startingLocation" | "customOpening" | "mainObjective">,
): ScenarioOpeningSceneBlueprint {
  const record = isRecord(value) ? value : {};
  const locationName =
    cleanText(record.locationName, 120) ||
    cleanText(scenario?.startingLocation, 120) ||
    "开局场景";
  return {
    enabled: record.enabled !== false,
    locationName,
    locationDescription:
      cleanLongText(record.locationDescription, 1200) ||
      cleanLongText(scenario?.customOpening || scenario?.mainObjective, 1200) ||
      undefined,
    sceneType: normalizeOpeningStageSceneType(record.sceneType),
    presentCharacters: normalizeOpeningStageCharacters(record.presentCharacters),
    fixedObjects: normalizeOpeningStageObjects(record.fixedObjects),
    pickupItems: normalizeOpeningStagePickups(record.pickupItems),
    firstEvent: normalizeOpeningStageEvent(record.firstEvent),
    updatedAt: Number(record.updatedAt) || undefined,
  };
}

function defaultPlayerIdentity(title: string) {
  return `你是《${title}》中的探索者，拥有进入未知区域、记录异常地点并做出现场判断的理由。`;
}

function defaultStartingLocation(title: string) {
  return `${title}的起点`;
}

function defaultMainObjective() {
  return "弄清当前地点的结构，找到值得继续深入的方向。";
}

function createDefaultStatusPanel(_startingLocation: string, _mainObjective: string): ScenarioStatusPanel {
  return {
    enabled: true,
    title: "状态栏",
    autoGenerated: true,
    items: [
      {
        id: "player_condition",
        label: "体况",
        type: "text",
        group: "player",
        initialValue: "正常",
        visible: true,
        aiWritable: true,
        description: "只记录会影响行动能力的身体状态，例如受伤、中毒、疲惫或异常。",
      },
      {
        id: "stamina",
        label: "体力",
        type: "number",
        group: "player",
        initialValue: 80,
        min: 0,
        max: 100,
        visible: true,
        aiWritable: true,
        description: "奔跑、战斗、搬运、长距离探索会消耗；休息或安全等待会恢复。",
      },
      {
        id: "risk_level",
        label: "风险",
        type: "number",
        group: "world",
        initialValue: 0,
        min: 0,
        max: 100,
        visible: true,
        aiWritable: true,
        description: "环境危险、敌意、污染、陷阱或失控局势会提高；脱离危险后降低。",
      },
      {
        id: "alert_level",
        label: "警戒",
        type: "number",
        group: "world",
        initialValue: 0,
        min: 0,
        max: 100,
        visible: true,
        aiWritable: true,
        description: "被监视、暴露、触发警报或进入禁区时提高；隐藏、绕路或解除警报时降低。",
      },
    ],
  };
}

function isAutoStatusPanel(panel: ScenarioStatusPanel | undefined) {
  if (!panel?.autoGenerated) return false;
  const ids = new Set((panel.items || []).map((item) => item.id));
  return (
    ids.size === AUTO_STATUS_ITEM_IDS.length &&
    AUTO_STATUS_ITEM_IDS.every((id) => ids.has(id))
  );
}

function isAutoPresetLocations(locations: ScenarioPresetLocation[]) {
  return (
    locations.length === 0 ||
    locations.every(
      (location) =>
        location.id === AUTO_START_LOCATION_ID || location.id.startsWith(AUTO_LOCATION_PREFIX),
    )
  );
}

export function isAutoOpeningScene(openingScene: ScenarioOpeningScene) {
  if (openingScene.scene?.state?.flags?.openingWorldPackage === true) return false;
  return (
    openingScene.id === AUTO_OPENING_ID ||
    openingScene.id.startsWith("auto_opening_") ||
    openingScene.scene?.state?.flags?.autoOpeningScene === true
  );
}

function inferLocationRole(name: string, index: number): ScenarioPresetLocationRole {
  if (index === 0) return "start";
  if (/家|住所|房间|宿舍|公寓|home/i.test(name)) return "home";
  if (/市集|市场|商店|集市|交易|market|shop/i.test(name)) return "market";
  if (/入口|车站|电梯|港口|桥|通道|路口|门|站|transit/i.test(name)) return "transit";
  if (/安全|营地|避难|safe/i.test(name)) return "safe";
  if (/禁区|危险|战场|怪物|深处|污染|danger/i.test(name)) return "danger";
  if (/目标|终点|核心|王座|明日|出口|goal/i.test(name)) return "goal";
  if (/诊所|工坊|酒馆|旅店|服务|service/i.test(name)) return "service";
  if (/塔|广场|地标|遗迹|神殿|landmark/i.test(name)) return "landmark";
  return "other";
}

function getScenarioLocationNames(scenario: Scenario) {
  const names = [
    scenario.startingLocation,
    ...(scenario.seedLocations || []),
  ]
    .map((name) => cleanText(name, 80))
    .filter(Boolean);
  const used = new Set<string>();
  return names.filter((name) => {
    const key = name.toLowerCase();
    if (used.has(key)) return false;
    used.add(key);
    return true;
  });
}

function createPresetLocations(scenario: Scenario): ScenarioPresetLocation[] {
  const names = getScenarioLocationNames(scenario);
  return names.map((name, index) => {
    const id = index === 0 ? AUTO_START_LOCATION_ID : `${AUTO_LOCATION_PREFIX}${index}`;
    const angle =
      index === 0 ? 0 : ((index - 1) / Math.max(1, names.length - 1)) * Math.PI * 2 - Math.PI / 2;
    const radius = index === 0 ? 0 : 1.7 + Math.floor((index - 1) / 8) * 0.72;
    const x = index === 0 ? 0 : Math.cos(angle) * radius;
    const y = index === 0 ? 0 : Math.sin(angle) * radius;
    return {
      id,
      name,
      role: inferLocationRole(name, index),
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      z: 0,
      floorLabel: "",
      description:
        index === 0
          ? "世界卡自动派生的开局地点。玩家可以从这里直接进入已有开局。"
          : `世界卡自带地点种子：${name}。AI 生成新场景时会把它当成已知锚点。`,
      openingMode: index === 0 ? "natural_panorama" : "auto",
      openingPriority: index === 0 ? "core" : index <= 6 ? "nearby" : "optional",
      interactionFocus: "",
      navigationHint:
        index === 0
          ? "开局画面应能看出至少一个继续探索的方向。"
          : `如果相邻场景通往${name}，画面里应出现能被识别的入口、路牌或路线。`,
      connections:
        index === 0
          ? names.slice(1, 7).map((_, connectionIndex) => `${AUTO_LOCATION_PREFIX}${connectionIndex + 1}`)
          : [],
    };
  });
}

function createPlaceholderImage() {
  return "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=";
}

function buildOpeningNarrative(scenario: Scenario, knownLocations: ScenarioPresetLocation[]) {
  const playerIdentity = cleanLongText(scenario.playerIdentity, 700);
  const startingLocation = cleanText(scenario.startingLocation, 120);
  const mainObjective = cleanLongText(scenario.mainObjective, 700);
  const setting = cleanLongText(scenario.customOpening || scenario.description || scenario.systemPrompt, 1200);
  const seedNames = knownLocations
    .filter((location) => location.role !== "start")
    .slice(0, 6)
    .map((location) => location.name);

  return [
    playerIdentity,
    `你现在位于${startingLocation}。`,
    setting,
    mainObjective ? `当前目标：${mainObjective}` : "",
    seedNames.length > 0
      ? `这张世界卡已经记录了一批自带地点：${seedNames.join("、")}。它们不一定都在眼前，但会作为后续生成、地图连续性和目的地提示的锚点。`
      : "",
    "你可以先观察四周，也可以直接在画面里框选想进入的方向。系统会把框选区域当成一次明确的探索行动。",
  ]
    .filter(Boolean)
    .join("\n\n");
}

function createOpeningObjects(locations: ScenarioPresetLocation[], mainObjective: string): SceneObject[] {
  const objects: SceneObject[] = [
    {
      id: "auto_start_anchor",
      name: "开局位置",
      description: "这是世界卡自动派生的起点，用来让玩家无需等待生成就能进入游戏。",
    },
  ];
  if (mainObjective) {
    objects.push({
      id: "auto_objective_anchor",
      name: "当前目标",
      description: mainObjective,
    });
  }
  locations
    .filter((location) => location.role !== "start")
    .slice(0, 4)
    .forEach((location, index) => {
      objects.push({
        id: `auto_known_location_${index + 1}`,
        name: location.name,
        description: location.description || "世界卡记录的自带地点种子。",
      });
    });
  return objects;
}

function createOpeningScene(scenario: Scenario): ScenarioOpeningScene {
  const startingLocation = cleanText(scenario.startingLocation, 120);
  const locations = normalizePresetLocations(scenario.presetLocations);
  const sceneId = `${AUTO_OPENING_SCENE_ID}_${cleanText(scenario.id, 60).replace(/[^a-z0-9_-]+/gi, "_") || "scenario"}`;
  const imagePrompt =
    cleanLongText(scenario.imagePrompt, 1200) ||
    `画出${startingLocation || scenario.title}。画面清晰干净，光线自然。`;
  const imageUrl =
    cleanAssetUrl(scenario.coverImage) ||
    cleanAssetUrl(scenario.referenceImage) ||
    createPlaceholderImage();
  const imageId = `${sceneId}_image_1`;
  const narrativeText = buildOpeningNarrative(scenario, locations);
  const firstDestination = locations.find((location) => location.role !== "start")?.name || "可进入区域";

  return {
    id: AUTO_OPENING_ID,
    title: `开局：${startingLocation}`,
    description: "由世界卡基础字段自动生成的可直接游玩开局；不调用文字或图片生成。",
    scene: {
      id: sceneId,
      title: startingLocation,
      subtitle: `${scenario.title} / 世界卡开局`,
      locationKey: startingLocation,
      narrativeText,
      segments: [{ text: narrativeText, imageIndex: 0 }],
      state: {
        location: startingLocation,
        time: "开局",
        mood: "等待探索",
        inventory: [],
        flags: {
          autoOpeningScene: true,
          autoOpeningSceneId: AUTO_OPENING_ID,
          mainObjective: scenario.mainObjective,
          knownLocations: locations.map((location) => location.name),
        },
      },
      objects: createOpeningObjects(locations, scenario.mainObjective || ""),
      hotspots: [],
      options: [
        { id: "observe_surroundings", iconName: "Eye", label: "观察四周" },
        { id: "enter_first_direction", iconName: "DoorOpen", label: `框选进入${firstDestination}` },
        { id: "check_known_locations", iconName: "Search", label: "整理已知地点" },
        { id: "free_action", iconName: "PenLine", label: "自由行动" },
      ],
      imagePrompt,
      imagePrompts: [imagePrompt],
      imageVariants: [
        {
          id: imageId,
          url: imageUrl,
          prompt: imagePrompt,
          createdAt: 0,
          imageIndex: 0,
          size: PLACEHOLDER_IMAGE_SIZE,
          ownerSceneId: sceneId,
          ownerLocationKey: startingLocation,
          generatedReason: "initial",
        },
      ],
      activeImageId: imageId,
      createdByAction: "世界卡自动开局",
      createdAt: 0,
      needsNewImage: false,
      explorationPlan: {
        role: "hub",
        interactionDensity: "light",
        visualGenerationMode: "natural_panorama",
        spaceTopology: "hub",
        reason: "世界卡自动派生开局，重点让玩家立即理解身份、地点、目标和可框选方向。",
        navigationFocus: locations.slice(0, 6).map((location) => location.name),
        inSceneInteractionFocus: ["观察", "框选进入", "整理已知地点", "自由行动"],
        ambientLifeGuidance:
          "保持世界卡自身的题材、画风和空间逻辑；不要把自动开局写成泛用观光介绍。",
      },
    },
    mapNodes: [
      {
        locationKey: startingLocation,
        sceneId,
        x: 0,
        y: 0,
        z: 0,
        floorLabel: "",
        visits: 1,
      },
    ],
    statusValues: createInitialStatusValues(scenario),
    worldState: createInitialWorldState(scenario),
  };
}

export function prepareScenarioForPlayOrSave(scenario: Scenario): Scenario {
  const seedLocations = normalizeTextList(scenario.seedLocations);
  const title = cleanText(scenario.title, 80) || "未命名世界卡";
  const isCreatorDraftWithoutLocations =
    scenario.creativeBrief?.creatorDraft === true &&
    !cleanLongText(scenario.startingLocation, 120) &&
    seedLocations.length === 0 &&
    !(scenario.presetLocations || []).length &&
    !(scenario.openingScenes || []).length;
  const isCreatorDraftWithoutMap =
    isCreatorDraftWithoutLocations && !(scenario.mapRegions || []).length;
  const isBlankCreatorDraft =
    isCreatorDraftWithoutMap &&
    !cleanLongText(scenario.description, 3000) &&
    !cleanLongText(scenario.playerIdentity, 700) &&
    !cleanLongText(scenario.mainObjective, 700) &&
    !cleanLongText(scenario.systemPrompt, 8000);
  if (isBlankCreatorDraft) {
    return normalizeCreatorPendingVisuals({
      ...scenario,
      title,
      description: "",
      playerIdentity: "",
      startingLocation: "",
      seedLocations: [],
      mainObjective: "",
      systemPrompt: "",
      imagePrompt: normalizeLocationImagePrompt(scenario.imagePrompt, "共同画风"),
      illustratedMapArtGuide: cleanLongText(scenario.illustratedMapArtGuide, 1200),
      illustratedMapArtReferenceImage: cleanAssetUrl(scenario.illustratedMapArtReferenceImage),
      illustratedMapStyleReferenceImage: cleanAssetUrl(
        scenario.illustratedMapStyleReferenceImage,
      ),
      illustratedMapAnchorRegionId: cleanText(scenario.illustratedMapAnchorRegionId, 160),
      mapRegions: [],
      presetLocations: [],
      openingScenes: [],
    });
  }
  const startingLocation =
    cleanText(scenario.startingLocation, 120) ||
    seedLocations[0] ||
    (isCreatorDraftWithoutLocations ? "" : defaultStartingLocation(title));
  const mainObjective =
    cleanLongText(scenario.mainObjective, 700) ||
    (isCreatorDraftWithoutMap ? "" : defaultMainObjective());
  const playerIdentity =
    cleanLongText(scenario.playerIdentity, 700) ||
    (isCreatorDraftWithoutMap ? "" : defaultPlayerIdentity(title));
  const normalizedStatusPanel = normalizeStatusPanel(scenario.statusPanel);
  const statusPanel = isCreatorDraftWithoutMap
    ? normalizedStatusPanel
    : !normalizedStatusPanel || isAutoStatusPanel(normalizedStatusPanel)
      ? createDefaultStatusPanel(startingLocation, mainObjective)
      : normalizedStatusPanel;
  const styleReferenceImages = normalizeStyleReferenceImages(
    scenario.styleReferenceImages,
    scenario.referenceImage,
  );
  const characterArtStyle = normalizeWorldCharacterArtStyle({
    ...(scenario.characterArtStyle || {}),
    prompt:
      cleanLongText(scenario.characterArtGuide, 3000) ||
      scenario.characterArtStyle?.prompt,
  });
  const equipmentSlots = normalizeScenarioEquipmentSlots(scenario.equipmentSlots);
  const playerStatusIds = (statusPanel?.items || [])
    .filter((item) => item.type === "number" && item.group === "player")
    .map((item) => item.id);
  const itemDefinitions = normalizeScenarioItemDefinitions(scenario.itemDefinitions, {
    equipmentSlots,
    playerStatusIds,
  });

  const baseScenario: Scenario = {
    ...scenario,
    title,
    description: cleanLongText(scenario.description, 3000),
    playerIdentity,
    startingLocation,
    seedLocations,
    mainObjective,
    economyGuide: cleanLongText(scenario.economyGuide, 3000),
    openingFirstMomentEvent: normalizeOpeningFirstMomentEvent(
      scenario.openingFirstMomentEvent,
    ),
    locationDesignGuide: cleanLongText(scenario.locationDesignGuide, 4000),
    characterArtGuide: cleanLongText(characterArtStyle?.prompt || scenario.characterArtGuide, 3000),
    characterArtStyle,
    equipmentSlots,
    itemDefinitions,
    systemPrompt:
      cleanLongText(scenario.systemPrompt, 8000) ||
      cleanLongText(scenario.description, 3000) ||
      `${title}的世界设定。`,
    imagePrompt: normalizeLocationImagePrompt(scenario.imagePrompt, "共同画风"),
    illustratedMapArtGuide: cleanLongText(scenario.illustratedMapArtGuide, 1200),
    illustratedMapArtReferenceImage: cleanAssetUrl(scenario.illustratedMapArtReferenceImage),
    illustratedMapStyleReferenceImage: cleanAssetUrl(
      scenario.illustratedMapStyleReferenceImage,
    ),
    illustratedMapAnchorRegionId: cleanText(scenario.illustratedMapAnchorRegionId, 160),
    styleReferenceImages,
    illustratedRegionMaps: normalizeWorldExtensions({
      mapSpaces: scenario.mapSpaces,
      illustratedRegionMaps: scenario.illustratedRegionMaps,
    }).illustratedRegionMaps,
    referenceImage: styleReferenceImages[0] || cleanAssetUrl(scenario.referenceImage),
    paragraphCount: normalizeParagraphCount(scenario.paragraphCount),
    imageCount: SINGLE_IMAGE_COUNT,
    imagePosition: SINGLE_IMAGE_POSITION,
    puzzleModeEnabled: false,
    statusPanel,
    initialWorldState: normalizeWorldState(scenario.initialWorldState, {
      ...scenario,
      statusPanel,
      equipmentSlots,
      itemDefinitions,
    }),
  };

  if (isCreatorDraftWithoutLocations) {
    return normalizeCreatorPendingVisuals({
      ...baseScenario,
      mapRegions: normalizeMapRegions(scenario.mapRegions),
      presetLocations: [],
      openingScenes: [],
    });
  }

  const normalizedPresetLocations = normalizePresetLocations(scenario.presetLocations);
  const basePresetLocations = isAutoPresetLocations(normalizedPresetLocations)
    ? createPresetLocations(baseScenario)
    : normalizedPresetLocations;
  const mapRegions = deriveMapRegionsFromLocations(
    basePresetLocations,
    normalizeMapRegions(scenario.mapRegions),
  );
  const presetLocations = ensureLocationRegionIds(basePresetLocations, mapRegions);

  const withLocations: Scenario = {
    ...baseScenario,
    mapRegions,
    presetLocations,
    openingSceneBlueprint: normalizeOpeningSceneBlueprint(
      scenario.openingSceneBlueprint,
      {
        startingLocation: baseScenario.startingLocation,
        customOpening: baseScenario.customOpening,
        mainObjective: baseScenario.mainObjective,
      },
    ),
  };
  const normalizedOpeningScenes = normalizeOpeningScenes(scenario.openingScenes);
  const openingScenes =
    normalizedOpeningScenes.length === 0 ||
    normalizedOpeningScenes.every(isAutoOpeningScene)
      ? [createOpeningScene(withLocations)]
      : normalizedOpeningScenes;

  return normalizeCreatorPendingVisuals({
    ...withLocations,
    openingScenes,
  });
}

export function prepareScenariosForPlayOrSave(scenarios: Scenario[]) {
  return scenarios.map((scenario) => prepareScenarioForPlayOrSave(scenario));
}
