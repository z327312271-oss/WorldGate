import type {
  ActionResolution,
  DirectorCard,
  ExplorationPlan,
  RegionActionPayload,
  Scenario,
  SceneSnapshot,
  VisualGenerationMode,
} from "../../types/game";
import {
  describeFastEntryRegion,
  inferSpaceTopology,
  isGenericEntryTitle,
  normalizeFallbackPlaceName,
} from "./entryTransition";
import { getUsableImageVariants } from "./imageVariants";
import { getRegionEntrySceneMode } from "./regionHotspots";
import { inferMapPlacementFromAction } from "./mapCoordinates";
import { withDirectorCardImageGuidance } from "./directorCards";

const NATURAL_ENTRY_IMAGE_GUIDANCE =
  "Light interaction panorama: one strong playable environment with a few specific, story-relevant details and meaningful objects.";

export function shouldUseNaturalPanoramaBranch(scene: SceneSnapshot | null | undefined) {
  const plan = scene?.explorationPlan;
  if (!plan) return false;
  if (plan.visualGenerationMode === "natural_panorama") return true;
  if (plan.visualGenerationMode === "state_package") return false;
  return (
    (plan.role === "connector" || plan.role === "hub") &&
    plan.interactionDensity !== "full"
  );
}

function summarizeRecentLocationHistory(
  sceneHistory: SceneSnapshot[] | undefined,
  sourceScene: SceneSnapshot,
) {
  const seen = new Set<string>();
  return (sceneHistory || [])
    .filter((scene) => scene.id !== sourceScene.id)
    .slice(-8)
    .reverse()
    .map((scene) => {
      const title = String(scene.title || "").trim();
      const subtitle = String(scene.subtitle || "").trim();
      const key = `${title}|${subtitle}|${scene.locationKey || ""}`;
      if (!title || seen.has(key)) return "";
      seen.add(key);
      return subtitle ? `${title}（${subtitle}）` : title;
    })
    .filter(Boolean)
    .slice(0, 5)
    .reverse();
}

function buildFastEntryDesignBrief({
  activeScenario,
  sourceScene,
  regionAction,
  actionText,
  entrySceneMode,
  sceneHistory,
}: {
  activeScenario: Scenario;
  sourceScene: SceneSnapshot;
  regionAction: RegionActionPayload;
  actionText: string;
  entrySceneMode: VisualGenerationMode;
  sceneHistory?: SceneSnapshot[];
}) {
  const regionContext = describeFastEntryRegion(regionAction);
  const isInteractiveScene = entrySceneMode === "state_package";
  const spaceTopology = inferSpaceTopology({
    actionText,
    sourceScene,
    regionAction,
    entrySceneMode,
  });
  const recentLocations = summarizeRecentLocationHistory(sceneHistory, sourceScene);
  const sourceAnchor = [
    `Entered from the ${regionContext.directionLabel} side of "${sourceScene.title || "the previous place"}".`,
    actionText ? `Player intent: ${actionText}.` : "",
    regionContext.promptLine,
  ]
    .filter(Boolean)
    .join(" ");
  const repetitionGuidance = [
    "Choose a fresh playable place with its own layout, silhouette, room/corridor shape, object focus, and wording.",
    recentLocations.length
      ? `Use a different idea from these recent map ideas: ${recentLocations.join(" / ")}.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
  const locationDesignBrief = [
    actionText || `A connected place beyond the ${regionContext.directionLabel} selected region.`,
    isInteractiveScene
      ? "Important characters, items, mechanisms, clues, or events may belong here if the place naturally supports them."
      : "Atmospheric, readable, environmentally suggestive.",
  ]
    .filter(Boolean)
    .join("\n");
  return {
    regionContext,
    sourceAnchor,
    repetitionGuidance,
    locationDesignBrief,
    spaceTopology,
  };
}

export function withNaturalEntryImageGuidance(scene: SceneSnapshot) {
  if (scene.imagePrompt.includes(NATURAL_ENTRY_IMAGE_GUIDANCE)) {
    return scene;
  }
  const branchPrompt = NATURAL_ENTRY_IMAGE_GUIDANCE;
  const fallbackPrompt = [scene.imagePrompt, branchPrompt].filter(Boolean).join("\n");
  return {
    ...scene,
    imagePrompt: fallbackPrompt,
    imagePrompts:
      scene.imagePrompts && scene.imagePrompts.length > 0
        ? scene.imagePrompts.map((prompt) => [prompt, branchPrompt].filter(Boolean).join("\n"))
        : fallbackPrompt
          ? [fallbackPrompt]
          : scene.imagePrompts,
  };
}

export function actionLooksLikeNewLocation(action: string, narrativeText = "") {
  const text = `${action}\n${narrativeText}`;
  return /全新|新的地点|新地点|从未|未走过|前往|抵达|进入|离开|走向|沿着|穿过|来到|可达场景|不要停留|不要复用/.test(text);
}

export function createLocationTitleFromAction(action: string, narrativeText: string, fallback: string) {
  const source = action || narrativeText;
  const explicit = source.match(/(?:地点|抵达|前往|来到)[：:，, ]*([^。！？\n]{2,28})/);
  const title = (explicit?.[1] || "").replace(/^一个|^一处|^全新的?/, "").trim();
  if (title) return title.slice(0, 24);

  const narrativeCandidate = narrativeText
    .split(/[。！？\n]/)
    .map((part) => part.trim())
    .find((part) => /茶棚|竹林|山道|祠|房间|大厅|门口|庭院|街|巷|桥|湖|洞|塔|站|港/.test(part));
  if (narrativeCandidate) return narrativeCandidate.slice(0, 18);
  return fallback;
}

export function findReusableLocationScene(
  scene: SceneSnapshot,
  scenesById: Record<string, SceneSnapshot>,
) {
  return Object.values(scenesById)
    .filter(
      (candidate) =>
        candidate.locationKey === scene.locationKey &&
        candidate.id !== scene.id &&
        getUsableImageVariants(candidate).length,
    )
    .sort((a, b) => b.createdAt - a.createdAt)[0];
}

function createFastEntryTitle(actionText?: string) {
  const actionName = normalizeFallbackPlaceName(String(actionText || ""));
  if (actionName && !isGenericEntryTitle(actionName)) {
    return actionName.slice(0, 18);
  }
  return "新地点";
}

function createFastEntryLocationKey(
  sourceScene: SceneSnapshot,
  actionText: string,
  regionAction?: RegionActionPayload,
) {
  const base =
    String(sourceScene.locationKey || sourceScene.id || "scene")
      .toLowerCase()
      .replace(/[^a-z0-9_\-\u4e00-\u9fa5]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48) || "scene";
  const target =
    String(actionText || "entry")
      .toLowerCase()
      .replace(/[^a-z0-9_\-\u4e00-\u9fa5]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 24) || "entry";
  const regionSuffix = regionAction
    ? describeFastEntryRegion(regionAction).keySuffix.toLowerCase().slice(0, 32)
    : "unknown";
  return `${base}_fast_${target}_${regionSuffix}_${Date.now().toString(36)}`;
}

function inferFastEntrySceneTags(params: {
  sourceScene: SceneSnapshot;
  regionAction: RegionActionPayload;
  entrySceneMode: VisualGenerationMode;
  spaceTopology?: ExplorationPlan["spaceTopology"];
}) {
  const tags = new Set<string>();
  const addTag = (value: unknown) => {
    const cleaned = String(value || "").trim().toLowerCase();
    if (!cleaned) return;
    cleaned
      .split(/[,\s，、|/]+/)
      .map((tag) => tag.trim())
      .filter(Boolean)
      .forEach((tag) => tags.add(tag));
  };
  (params.sourceScene.sceneTags || []).slice(0, 4).forEach(addTag);
  addTag(params.sourceScene.explorationPlan?.role);
  addTag(params.sourceScene.explorationPlan?.spaceTopology);
  addTag(params.spaceTopology);
  addTag(params.entrySceneMode === "state_package" ? "interactive" : "outdoor");
  const actionText = params.regionAction.actionText || "";
  if (/室内|屋|房|殿|馆|店|inside|indoor|room|hall|shop/i.test(actionText)) addTag("indoor");
  if (/街|路|道|村|市|street|road|village|market/i.test(actionText)) addTag("street");
  if (/神社|鸟居|赛钱|shrine|torii/i.test(actionText)) addTag("shrine");
  if (/森林|竹林|树林|forest|woods|bamboo/i.test(actionText)) addTag("forest");
  if (/山|坡|崖|mountain|cliff/i.test(actionText)) addTag("mountain");
  if (/夜|月|night|moon/i.test(actionText)) addTag("night");
  if (/危险|妖怪|陷阱|战斗|danger|trap|threat/i.test(actionText)) addTag("danger");
  if (/私人|卧室|钱包|抽屉|private|bedroom|wallet|drawer/i.test(actionText)) addTag("private");
  if (!tags.has("indoor") && !tags.has("outdoor")) {
    addTag(params.spaceTopology === "enclosed" ? "indoor" : "outdoor");
  }
  return Array.from(tags).slice(0, 8);
}

export function createFastEntryResolution({
  activeScenario,
  sourceScene,
  regionAction,
  actionText,
  sceneHistory,
  directorCard,
}: {
  activeScenario: Scenario;
  sourceScene: SceneSnapshot;
  regionAction: RegionActionPayload;
  actionText: string;
  sceneHistory?: SceneSnapshot[];
  directorCard?: DirectorCard | null;
}): ActionResolution {
  const now = Date.now();
  const entrySceneMode = getRegionEntrySceneMode(regionAction);
  const isInteractiveScene = entrySceneMode === "state_package";
  const {
    regionContext,
    sourceAnchor,
    repetitionGuidance,
    locationDesignBrief,
    spaceTopology,
  } = buildFastEntryDesignBrief({
    activeScenario,
    sourceScene,
    regionAction,
    actionText,
    entrySceneMode,
    sceneHistory,
  });
  const title = createFastEntryTitle(actionText);
  const locationKey = createFastEntryLocationKey(sourceScene, actionText, regionAction);
  const sceneTags = inferFastEntrySceneTags({
    sourceScene,
    regionAction,
    entrySceneMode,
    spaceTopology,
  });
  const narrativeText = [
    `你沿着刚刚框选的${regionContext.directionLabel}方向前进，离开“${sourceScene.title || "当前位置"}”的视野边界。`,
    isInteractiveScene
      ? "新的空间会作为重互动生成：适合重要人物、多动作素材或需要完整人物分层的场景。"
      : "新的空间会作为轻互动生成：先完成可看的全景，再后台识别值得点击的静态热点。",
  ].join("\n\n");
  const explorationPlan: ExplorationPlan = {
    role: isInteractiveScene ? "content_room" : "connector",
    interactionDensity: isInteractiveScene ? "full" : "light",
    visualGenerationMode: entrySceneMode,
    spaceTopology,
    mapPlacement: inferMapPlacementFromAction(regionAction),
    reason: isInteractiveScene
      ? "玩家选择重互动：后台会先完整生成场景、空背景和人物分层贴片，全部完成后才允许进入。"
      : "玩家选择轻互动：后台先生成轻互动全景，之后再轻量识别物品、痕迹、装置或普通人物热点。",
    navigationFocus: [
      `${regionContext.directionLabel}的框选区域`,
      actionText,
      "继续寻找可进入的方向",
      "观察这个地点通向哪里",
    ],
    inSceneInteractionFocus: isInteractiveScene
      ? [
          actionText,
          "角色、物品、机关、线索、威胁、背景事件等任何适合当前世界的互动对象",
          "互动对象应该像正在做自己的事，而不是为了玩家排队展示",
        ]
      : [],
    ambientLifeGuidance:
      isInteractiveScene
        ? "Make the place feel alive through natural activity, purposeful interactable entities, and environmental information that belongs to this world."
        : "Make the place feel alive and worth exploring through environmental storytelling, background activity, readable in-world information when natural, and only the next-destination affordances that the selected target physically justifies.",
    locationDesignBrief,
    avoidRepetitionGuidance: repetitionGuidance,
    sourceSceneAnchor: sourceAnchor,
  };
  const imagePrompt =
    actionText || `A connected place beyond the ${regionContext.directionLabel} selected region`;
  const nextSceneBase: SceneSnapshot = {
    id: `scene_${now}_${Math.random().toString(36).slice(2, 8)}`,
    title,
    subtitle: isInteractiveScene ? "重互动" : "轻互动",
    locationKey,
    narrativeText,
    segments: [{ text: narrativeText, imageIndex: 0 }],
    state: {
      ...(sourceScene.state || {}),
      location: title,
      flags: {
        ...(sourceScene.state?.flags || {}),
        fastEntryScene: true,
      },
    },
    objects: [
      {
        id: "selected_region",
        name: "框选方向",
        description: isInteractiveScene
          ? `玩家选择把${regionContext.directionLabel}的框选区域生成为重互动；后台会完成全状态图、空场景和人物分层后再开放入口。`
          : `玩家选择把${regionContext.directionLabel}的框选区域生成为轻互动，后台会先生成轻互动全景再识别轻量热点。`,
        state: {
          actionText,
          fastEntry: true,
          entrySceneMode,
          entityKind: "background",
          entityName: "框选方向",
          objectClass: "background",
          pickupMode: "none",
          pickupDisabledReason: "这是从全景里框选出来的进入方向，不是可直接拿走的独立物品。",
          interactionMode: "inspect",
          selectionDirection: regionContext.directionLabel,
          selection: regionAction.selection,
          worldPosition: regionAction.worldPosition || null,
        },
      },
    ],
    hotspots: [],
    options: [
      { id: "look_around_fast_entry", iconName: "Eye", label: "环顾四周" },
      { id: "custom", iconName: "PenLine", label: "自由行动" },
    ],
    imagePrompt,
    imagePrompts: [imagePrompt],
    imageVariants: [],
    sceneTags,
    parentSceneId: sourceScene.id,
    createdByAction: actionText,
    createdAt: now,
    needsNewImage: true,
    explorationPlan,
  };
  const nextScene = directorCard
    ? withDirectorCardImageGuidance(nextSceneBase, directorCard)
    : nextSceneBase;

  return {
    actionType: "move",
    targetObjectId: "selected_region",
    outcome: "success",
    resultText: narrativeText,
    statePatch: {},
    nextScene,
    needsNewImage: true,
    imagePrompt,
    interactionType: "enter_scene",
    recognizedTarget: "玩家框选的可进入区域",
    statusUpdates: [],
    explorationPlan,
  };
}
