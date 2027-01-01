import type {
  LightSceneBlueprint,
  LightSceneBlueprintFixedObject,
  LightSceneHotspotPlacement,
  LightSceneRegistryPickupItem,
  LightSceneRegistryPlan,
  RegionActionPayload,
  SceneDirectorEntityRole,
  SceneObject,
  SceneSnapshot,
} from "../../types/game";
import { characterProfileMatchKey } from "./characterLookup";
import { clampPitch, clampUnit, normalizeMapPlacement, normalizeYaw } from "./mapCoordinates";
import type { EntryTransitionPlan } from "../../lib/api";
import { getEntryTransitionPlanTitle, inferSpaceTopology, normalizeFallbackPlaceName } from "./entryTransition";
import { createNavigationHotspotLabel } from "./regionHotspots";
import { normalizeInteractionMode, normalizeInteractiveEntityKind } from "./interactionTargets";
import { normalizeSceneObjectsForWorldRules } from "../../lib/scenePresence";

function createFallbackPlacementRect(index: number) {
  const slots = [
    { x: 0.2, y: 0.66, width: 0.09, height: 0.1 },
    { x: 0.78, y: 0.58, width: 0.09, height: 0.11 },
    { x: 0.5, y: 0.72, width: 0.08, height: 0.08 },
    { x: 0.34, y: 0.46, width: 0.1, height: 0.13 },
    { x: 0.66, y: 0.42, width: 0.1, height: 0.13 },
    { x: 0.48, y: 0.38, width: 0.11, height: 0.12 },
  ];
  return slots[index % slots.length];
}

function getLightSceneObjectPlayabilityText(item: Partial<LightSceneBlueprintFixedObject> | null | undefined) {
  return [
    item?.name,
    item?.description,
    item?.placementHint,
    item?.reason,
  ].map((value) => String(value || "")).join(" ");
}

export function isWeakLightSceneFixedObject(item: Partial<LightSceneBlueprintFixedObject> | null | undefined) {
  const text = getLightSceneObjectPlayabilityText(item).toLowerCase();
  if (!text.trim()) return true;
  if (
    /回声|水口|排水|桥下|桥洞|桥影|桥面|桥栏|栏杆|树根|树枝|竹叶|雾|空气|光斑|光痕|痕迹|阴影|水声|风声|脚印|地面|墙面|石缝|裂缝|草丛|苔藓|普通栅栏|plain fence|echo|drain|outlet|bridge underside|bridge shadow|root|fog|air|light trace|scenery|ambient/i.test(text)
  ) {
    return true;
  }
  return !/箱|盒|柜|橱|抽屉|门|锁|钥匙|牌|告示|留言|纸|书|册|灯|炉|铃|绳|杠杆|开关|机关|按钮|工具|器具|容器|瓶|罐|袋|包|桌|床|椅|台|供台|赛钱|邮箱|信箱|终端|屏幕|钟|镜|祭具|护符|coin|key|box|cabinet|drawer|notice|sign|board|lamp|switch|lever|lock|tool|container|altar|terminal|screen|mailbox|offering/i.test(text);
}

export function sanitizeLightSceneActionLabel(
  label: string | undefined,
  fallback: string,
  options: {
    targetKind?: LightSceneHotspotPlacement["targetKind"];
    entityKind?: SceneDirectorEntityRole | string;
    interactionMode?: "dialogue" | "inspect" | "use" | string;
    pickupMode?: "none" | "allowed" | "requires_condition" | string;
  } = {},
) {
  void options;
  const raw = String(label || "")
    .replace(/\s+/g, " ")
    .trim();
  const cleaned = raw
    .replace(/^(事件|观察点|查看细节|观察|查看|细看|端详|看一看|看看|拿起|拾取|捡起|收起|取得|尝试取得|打开|操作|启动|拉动|按下|使用|询问|交谈|对话|检查|调查|触碰|应对|互动)\s*[:：-]?\s*/g, "")
    .trim();
  const base = cleaned || fallback || "互动";
  return `互动 ${base}`.slice(0, 40);
}

export function sanitizeLightSceneInteractionContent(content: string | undefined, fallback: string) {
  const raw = String(content || "").replace(/\s+/g, " ").trim();
  return (raw || fallback).slice(0, 520);
}

function createFallbackLightScenePickupItem(
  scene: SceneSnapshot,
  registry?: LightSceneRegistryPlan | null,
): LightSceneRegistryPickupItem | null {
  const existingNames = new Set(
    [
      ...(registry?.pickupItems || []).map((item) => item.name),
      ...(scene.objects || []).map((object) => object.name),
      ...(scene.hotspots || []).map((hotspot) => hotspot.pickupItemName || hotspot.entityName || hotspot.label),
    ]
      .map((name) => characterProfileMatchKey(name))
      .filter(Boolean),
  );
  const sceneText = `${scene.title} ${scene.subtitle || ""} ${scene.narrativeText || ""} ${(scene.sceneTags || []).join(" ")}`;
  const candidates: LightSceneRegistryPickupItem[] = /神社| shrine|祈|赛钱|御守|鳥居|torii/i.test(sceneText)
    ? [
        {
          id: `pickup_${scene.id}_coin_tag`,
          name: "旧木牌",
          description: "一枚被放在角落的旧木牌，背面似乎刻着简短记号。",
          itemType: "clue",
          pickupMode: "allowed",
          quantity: 1,
          usable: false,
          placementHint: "放在前景偏左的低处，不挡住主要人物。",
          reason: "神社或祭祀空间里常见的小型可携带线索。",
        },
        {
          id: `pickup_${scene.id}_small_offering_coin`,
          name: "磨旧硬币",
          description: "一枚边缘磨旧的硬币，可以拿起，也可能用于投进某个箱子或机关。",
          itemType: "common",
          pickupMode: "allowed",
          quantity: 1,
          usable: true,
          placementHint: "放在靠近地面的亮处，和固定物保持距离。",
          reason: "给玩家一个可使用的小道具。",
        },
      ]
    : /室|房|屋|间|bed|room|desk|柜|店|shop/i.test(sceneText)
      ? [
          {
            id: `pickup_${scene.id}_folded_note`,
            name: "折起的纸条",
            description: "一张折得很小的纸条，像是被人临时塞在这里。",
            itemType: "clue",
            pickupMode: "allowed",
            quantity: 1,
            usable: false,
            placementHint: "放在桌面、床边或柜角附近。",
            reason: "室内场景适合出现可拿起的信息载体。",
          },
        ]
      : [
          {
            id: `pickup_${scene.id}_loose_thread`,
            name: "系着结的细绳",
            description: "一小段打了结的细绳，像是从某个工具或包裹上脱落的。",
            itemType: "clue",
            pickupMode: "allowed",
            quantity: 1,
            usable: false,
            placementHint: "放在前景一侧，和固定物错开。",
            reason: "户外或通道里也应该有小型独立线索，而不是只有环境标注。",
          },
        ];
  return candidates.find((item) => !existingNames.has(characterProfileMatchKey(item.name))) || null;
}

export function ensurePlayableLightSceneRegistry(
  scene: SceneSnapshot,
  registry: LightSceneRegistryPlan,
) {
  const pickupItems = (registry.pickupItems || []).slice(0, 12);
  if (pickupItems.length > 0) {
    return {
      ...registry,
      pickupItems,
    };
  }
  const fallbackPickup = createFallbackLightScenePickupItem(scene, registry);
  if (!fallbackPickup) return registry;
  return {
    ...registry,
    pickupItems: [fallbackPickup],
    notes: [
      ...(registry.notes || []),
      "系统补入一个小型独立可拾取物，避免轻互动新地点只有静态点。",
    ].slice(0, 6),
  };
}

export function createFallbackLightScenePlacement(
  targetKind: LightSceneHotspotPlacement["targetKind"],
  targetName: string,
  index: number,
  patch: Partial<LightSceneHotspotPlacement> = {},
): LightSceneHotspotPlacement {
  const rect = createFallbackPlacementRect(index);
  const entityKind =
    patch.entityKind ||
    (targetKind === "fixed_character" ? "character" : "item");
  const interactionMode =
    patch.interactionMode ||
    (entityKind === "character" ? "dialogue" : entityKind === "mechanism" ? "use" : "inspect");
  const x = patch.x ?? rect.x;
  const y = patch.y ?? rect.y;
  const width = patch.width ?? rect.width;
  const height = patch.height ?? rect.height;
  return {
    targetKind,
    targetName,
    label: patch.label || targetName,
    content: patch.content,
    entityKind,
    interactionMode,
    objectClass: patch.objectClass || (targetKind === "pickup_item" ? "independent" : "scene"),
    pickupMode: patch.pickupMode || (targetKind === "pickup_item" ? "allowed" : "none"),
    pickupRemoveHotspot: patch.pickupRemoveHotspot ?? targetKind === "pickup_item",
    ...patch,
    x,
    y,
    width,
    height,
    yaw: patch.yaw ?? normalizeYaw((x - 0.5) * Math.PI * 2),
    pitch: patch.pitch ?? clampPitch(Math.PI / 2 - y * Math.PI),
    bounds: patch.bounds || {
      minX: clampUnit(x - width / 2),
      maxX: clampUnit(x + width / 2),
      minY: clampUnit(y - height / 2),
      maxY: clampUnit(y + height / 2),
      minYaw: (clampUnit(x - width / 2) - 0.5) * Math.PI * 2,
      maxYaw: (clampUnit(x + width / 2) - 0.5) * Math.PI * 2,
      minPitch: Math.PI / 2 - clampUnit(y + height / 2) * Math.PI,
      maxPitch: Math.PI / 2 - clampUnit(y - height / 2) * Math.PI,
    },
  };
}

export function createLightSceneBlueprintFallback(
  scene: SceneSnapshot,
  sourceScene: SceneSnapshot | null | undefined,
  regionAction?: RegionActionPayload,
  entryPlan?: EntryTransitionPlan | null,
): LightSceneBlueprint {
  const fallbackTitle =
    getEntryTransitionPlanTitle(entryPlan) ||
    normalizeFallbackPlaceName(regionAction?.actionText || "") ||
    scene.title ||
    "新地点";
  const spaceTopology =
    entryPlan?.spaceTopology ||
    scene.explorationPlan?.spaceTopology ||
    inferSpaceTopology({
      actionText: regionAction?.actionText || scene.createdByAction || "",
      sourceScene,
      regionAction,
      entrySceneMode: "natural_panorama",
    });
  return {
    title: fallbackTitle,
    label: fallbackTitle,
    actionText: regionAction?.actionText || scene.createdByAction || `前往${fallbackTitle}`,
    recognizedTarget: entryPlan?.recognizedTarget || fallbackTitle,
    targetDescription:
      entryPlan?.targetDescription ||
      scene.narrativeText ||
      `从${sourceScene?.title || "当前地点"}进入后抵达的相邻区域。`,
    narrativeText: scene.narrativeText,
    imagePrompt:
      entryPlan?.imagePromptHint ||
      scene.imagePrompt ||
      `A connected first-person 360 panorama location named ${fallbackTitle}.`,
    sceneTags: scene.sceneTags || [],
    spaceTopology,
    mapPlacement: entryPlan?.mapPlacement || scene.explorationPlan?.mapPlacement,
    fixedCharacters: [],
    fixedObjects: [],
    eventSeed: {
      title: `${fallbackTitle}的开场`,
      summary: `玩家刚进入${fallbackTitle}，需要先确认这里最值得注意的变化。`,
      targetKind: "region",
      targetName: fallbackTitle,
      openingLine: `你走进${fallbackTitle}，四周的细节还在慢慢显露。`,
      playerPrompt: "你要先看向哪里？",
    },
    reason: "本地兜底蓝图。",
    confidence: 0.25,
  };
}

export function lightSceneBlueprintToEntryTransitionPlan(
  blueprint: LightSceneBlueprint,
  regionAction?: RegionActionPayload,
): EntryTransitionPlan {
  return {
    title: blueprint.title || "新地点",
    label: blueprint.label || createNavigationHotspotLabel({ title: blueprint.title, subtitle: "", locationKey: "" }),
    actionText: blueprint.actionText || regionAction?.actionText,
    recognizedTarget: blueprint.recognizedTarget || blueprint.title,
    targetDescription: blueprint.targetDescription || blueprint.narrativeText,
    imagePromptHint: blueprint.imagePrompt,
    spaceTopology: blueprint.spaceTopology,
    mapPlacement: blueprint.mapPlacement,
    reason: blueprint.reason,
    confidence: blueprint.confidence,
  };
}

export function applyLightSceneBlueprintToScene(
  scene: SceneSnapshot,
  blueprint: LightSceneBlueprint,
): SceneSnapshot {
  const title = String(blueprint.title || scene.title || "新地点").trim().slice(0, 40) || "新地点";
  const playableFixedObjects = (blueprint.fixedObjects || [])
    .filter((object) => !isWeakLightSceneFixedObject(object))
    .slice(0, 2);
  const sceneTags = Array.from(
    new Set([
      ...(scene.sceneTags || []),
      ...(blueprint.sceneTags || []),
      blueprint.spaceTopology || "",
    ].map((tag) => String(tag || "").trim().toLowerCase()).filter(Boolean)),
  ).slice(0, 10);
  const fixedObjects: SceneObject[] = playableFixedObjects.map((object, index) => {
    const id = object.id || `fixed_object_${scene.id}_${index + 1}`;
    const entityKind = normalizeInteractiveEntityKind(object.entityKind || "item");
    return {
      id,
      name: object.name,
      description: object.description || `${object.name}是这个地点固定存在的一部分。`,
      state: {
        entityKind,
        entityName: object.name,
        objectClass: object.objectClass || "scene",
        interactionMode: object.interactionMode || normalizeInteractionMode(undefined, entityKind),
        pickupMode: object.pickupMode || "none",
        pickupDisabledReason: object.pickupDisabledReason,
        placementHint: object.placementHint,
        gameplayFunction: object.gameplayFunction,
        gameplayRule: object.gameplayRule,
        source: "light_scene_blueprint",
      },
    };
  });
  const imagePrompt = [
    blueprint.imagePrompt,
    blueprint.fixedCharacters?.length
      ? `Permanent painted-in local character(s): ${blueprint.fixedCharacters
          .map((character) => `${character.name}: ${character.visualPrompt || character.appearance || character.role || ""}`)
          .join("; ")}`
      : "",
    playableFixedObjects.length
      ? `Permanent painted-in fixed object(s): ${playableFixedObjects
          .map((object) => `${object.name}: ${object.description || object.placementHint || ""}`)
          .join("; ")}`
      : "",
  ].filter(Boolean).join("\n");
  const narrativeText = blueprint.narrativeText || scene.narrativeText || blueprint.targetDescription || title;
  return normalizeSceneObjectsForWorldRules({
    ...scene,
    title,
    subtitle: blueprint.targetDescription || scene.subtitle,
    locationKey: scene.locationKey || title,
    narrativeText,
    segments: [{ text: narrativeText, imageIndex: 0 }],
    imagePrompt,
    imagePrompts: [imagePrompt],
    sceneTags,
    explorationPlan: {
      ...(scene.explorationPlan || {
        role: "content_room",
        interactionDensity: "light",
        visualGenerationMode: "natural_panorama",
      }),
      interactionDensity: "light",
      visualGenerationMode: "natural_panorama",
      spaceTopology: blueprint.spaceTopology || scene.explorationPlan?.spaceTopology,
      mapPlacement: normalizeMapPlacement(blueprint.mapPlacement) || scene.explorationPlan?.mapPlacement,
      locationDesignBrief: blueprint.targetDescription || scene.explorationPlan?.locationDesignBrief,
      ambientLifeGuidance: [
        scene.explorationPlan?.ambientLifeGuidance,
        blueprint.fixedCharacters?.length
          ? `全景固定人物：${blueprint.fixedCharacters.map((character) => character.name).join("、")}。`
          : "",
        playableFixedObjects.length
          ? `全景固定物品：${playableFixedObjects.map((object) => object.name).join("、")}。`
          : "",
      ].filter(Boolean).join(" "),
      reason: blueprint.reason || scene.explorationPlan?.reason,
    },
    state: {
      ...scene.state,
      location: title,
      world: {
        ...scene.state?.world,
        lightSceneBlueprint: {
          title: blueprint.title,
          label: blueprint.label,
          actionText: blueprint.actionText,
          recognizedTarget: blueprint.recognizedTarget,
          targetDescription: blueprint.targetDescription,
          sceneTags: blueprint.sceneTags || [],
          spaceTopology: blueprint.spaceTopology,
          mapPlacement: blueprint.mapPlacement,
          fixedCharacters: blueprint.fixedCharacters || [],
          fixedObjects: playableFixedObjects,
          eventSeed: blueprint.eventSeed,
          reason: blueprint.reason,
          confidence: blueprint.confidence,
        },
      },
    },
    objects: [
      ...(scene.objects || []).filter(
        (object) => !fixedObjects.some((fixedObject) => fixedObject.id === object.id),
      ),
      ...fixedObjects,
    ],
  });
}
