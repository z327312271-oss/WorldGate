import { AI_RULEBOOK_CATEGORIES, validRulebookScopes } from "../../shared/aiContentRules";
import {
  normalizeDialogueStyle,
  dialogueCharTarget,
  normalizeDialogueReasoningEffort,
} from "../../shared/dialogueLength";
import {
  normalizeProactiveGreetingFrequency,
  normalizeProactiveGreetingInterval,
} from "../../shared/worldStoryteller";
import { normalizeDailyMapEventCount } from "../../shared/dailyChronicle";
import {
  DEFAULT_IMAGE_BASE_URL,
  DEFAULT_IMAGE_MODEL,
  DEFAULT_TEXT_BASE_URL,
  defaultSettings,
  VECTORENGINE_BASE_URL,
  type GameSettings,
} from "../config/defaultSettings";
import {
  normalizeTextContextTokenLimit,
  normalizeTextSummaryTriggerTokens,
} from "./contextBudget";
import { DEFAULT_PANORAMA_IMAGE_SIZE, isPanoramaResolution } from "./settingsLogic";
import type { Scenario, ScenarioStatusPanel } from "../types/game";
import { normalizeScenarioLocationVisualFacts } from "../../shared/locationVisualFacts";
import { LocationImagePromptBudgetError, normalizeLocationImagePrompt, previousLocationImagePrompt } from "../../shared/locationImagePrompt";
import {
  isAutoOpeningScene,
  normalizeStyleReferenceImages,
  prepareScenarioForPlayOrSave,
  prepareScenariosForPlayOrSave,
} from "./scenarioDefaults";
import { normalizeOpeningFirstMomentEvent } from "./openingFirstMoment";
import { MAX_PRESET_LOCATIONS, normalizeMapRegions } from "./presetLocationBlueprint";
import { normalizeWorldState } from "./worldState";
import { sanitizeBaicangPortraitVariantsInData } from "./baicangPortraitCleanup";
import {
  isLocalScenarioLibraryConflictError,
  loadLocalScenarioLibrary,
  rememberLocalScenarioLibraryView,
  queueScenarioSnapshots,
} from "./localProjectStorage";
import { captureCard } from "./scenarioCardSnapshot";
import { isCurrentCreatorIllustratedMapTile } from "./creatorWorldPlan";
import { backupCreatorProjects } from "./creatorDirectoryStorage";

const SINGLE_IMAGE_POSITION: Scenario["imagePosition"] = "interleaved";

export const SETTINGS_STORAGE_KEY = "avgSettings";
export const SCENARIOS_STORAGE_KEY = "avgScenarios";
const INTERACTION_REPLY_SENTENCE_TARGET_MAX = 30;
const MERGED_AI_RULEBOOK_PATCH_IDS: Record<string, string> = {
  "ai_rulebook_response-length": "ai_rulebook_world-writing",
  "ai_rulebook_avoid-repetition": "ai_rulebook_player-agency",
  "ai_rulebook_character-autonomy": "ai_rulebook_character-personality",
  "ai_rulebook_interaction-basics": "ai_rulebook_interaction-performance",
  "ai_rulebook_event-progression": "ai_rulebook_interaction-performance",
  "ai_rulebook_item-witnesses": "ai_rulebook_item-feedback",
  "ai_rulebook_scene-object-placement": "ai_rulebook_new-space-design",
  "ai_rulebook_scene-clarity": "ai_rulebook_scene-image",
};

function scenarioProgressSnapshot(scenario: Scenario) {
  const roster = scenario.creativeBrief?.characterRoster || [];
  const assignedCharacterCount = roster.filter((entry) =>
    Boolean(entry.primaryLocationId) || Boolean(entry.frequentLocationIds?.length),
  ).length;
  const activityAssignmentCount = roster.reduce((total, entry) => total + new Set([
    entry.primaryLocationId,
    ...(entry.frequentLocationIds || []),
  ].filter(Boolean)).size, 0);
  return {
    revision: Number(scenario.creativeBrief?.updatedAt || 0),
    assignedCharacterCount,
    activityAssignmentCount,
    rosterCount: roster.length,
    profileCount: (scenario.characterProfiles || []).length,
    locationCount: (scenario.presetLocations || []).length,
  };
}

function chooseNewestScenario(left: Scenario, right: Scenario) {
  const leftProgress = scenarioProgressSnapshot(left);
  const rightProgress = scenarioProgressSnapshot(right);
  if (rightProgress.revision !== leftProgress.revision) {
    return rightProgress.revision > leftProgress.revision ? right : left;
  }
  if (rightProgress.assignedCharacterCount !== leftProgress.assignedCharacterCount) {
    return rightProgress.assignedCharacterCount > leftProgress.assignedCharacterCount ? right : left;
  }
  if (rightProgress.activityAssignmentCount !== leftProgress.activityAssignmentCount) {
    return rightProgress.activityAssignmentCount > leftProgress.activityAssignmentCount ? right : left;
  }
  if (rightProgress.profileCount !== leftProgress.profileCount) {
    return rightProgress.profileCount > leftProgress.profileCount ? right : left;
  }
  if (rightProgress.rosterCount !== leftProgress.rosterCount) {
    return rightProgress.rosterCount > leftProgress.rosterCount ? right : left;
  }
  if (rightProgress.locationCount !== leftProgress.locationCount) {
    return rightProgress.locationCount > leftProgress.locationCount ? right : left;
  }
  return left;
}

function mergeCompleteDiskIllustratedMaps(
  preferred: Scenario,
  diskScenario: Scenario,
) {
  const regionIds = (diskScenario.mapRegions || []).map((region) => region.id);
  const preferredRegionIds = new Set(
    (preferred.mapRegions || []).map((region) => region.id),
  );
  if (
    !regionIds.length ||
    regionIds.length !== preferredRegionIds.size ||
    regionIds.some((regionId) => !preferredRegionIds.has(regionId))
  ) {
    return preferred;
  }
  const diskTileByRegionId = new Map(
    (diskScenario.illustratedRegionMaps || []).map((tile) => [tile.regionId, tile]),
  );
  const hasCompleteCurrentBatch = regionIds.every((regionId) => {
    const tile = diskTileByRegionId.get(regionId);
    return Boolean(tile?.imageUrl && isCurrentCreatorIllustratedMapTile(tile));
  });
  if (!hasCompleteCurrentBatch) return preferred;
  return {
    ...preferred,
    mapSpaces: diskScenario.mapSpaces || preferred.mapSpaces,
    illustratedRegionMaps: diskScenario.illustratedRegionMaps,
  };
}

/** Keep newer in-memory creator work when the project-folder read finishes late. */
export function mergeScenarioLibraries(current: Scenario[], loaded: Scenario[], initialView?: Scenario[]) {
  const loadedById = new Map(loaded.map((scenario) => [scenario.id, scenario]));
  const merged = current.map((scenario) => {
    const diskScenario = loadedById.get(scenario.id);
    if (!diskScenario) return scenario;
    loadedById.delete(scenario.id);
    return mergeCompleteDiskIllustratedMaps(
      chooseNewestScenario(scenario, diskScenario),
      diskScenario,
    );
  });
  const result = [...merged, ...loadedById.values()];
  if (initialView) {
    // Hydration can select a richer browser/built-in view. This is not an edit.
    // Changes made while the disk read was pending must keep the disk baseline.
    const initial = new Map(initialView.map(scenario => [scenario.id, scenario]));
    const edited = new Set(current.filter(scenario => {
      const before = initial.get(scenario.id);
      return before !== scenario && JSON.stringify(before) !== JSON.stringify(scenario);
    }).map(scenario => scenario.id));
    rememberLocalScenarioLibraryView(result.filter(scenario => !edited.has(scenario.id)), false);
  }
  return result;
}

const STALE_DUNGEON_COVER_URL =
  "https://images.unsplash.com/photo-1519098901909-b1553a1190af";
const RING_SPINE_COLONY_SCENARIO_ID = "ring_spine_colony";
const MEGASTRUCTURE_SCENARIO_ID = "megastructure_ring_tower";
const TOUHOU_SCENARIO_ID = "touhou_fantasy_night";
const STALE_MEGASTRUCTURE_IMAGE_FRAGMENT = "megastructure-ring-platform-cover";
const STALE_MEGASTRUCTURE_TITLE = "塔尔塔罗斯环城";
const STALE_MEGASTRUCTURE_DESCRIPTION =
  "巨构主义路径测绘卡：从第九居住脊的 4162号隔室出发，在塔尔塔罗斯环城的失落文明残骸里测绘官方地图上不存在的通道。";
const PROJECT_BUNDLED_ASSET_PREFIXES = ["/assets/", "/src/assets/"];
const STALE_MEGASTRUCTURE_REGION_IDS = new Set([
  "region_service_and_market_layers",
  "region_outer_shell",
  "region_hidden_lower_voids",
  "region_far_well",
]);

function mergeBuiltInStatusPanel(
  scenario: Scenario,
  builtIn: Scenario,
): ScenarioStatusPanel | undefined {
  const builtInPanel = builtIn.statusPanel;
  const scenarioPanel = scenario.statusPanel;
  if (!builtInPanel?.items?.length) return scenarioPanel || builtInPanel;
  if (!scenarioPanel?.items?.length) return builtInPanel;

  const existingIds = new Set(
    scenarioPanel.items.map((item) => String(item.id || "").trim()).filter(Boolean),
  );
  const missingBuiltInItems = builtInPanel.items.filter((item) => {
    const id = String(item.id || "").trim();
    return id && !existingIds.has(id);
  });

  if (missingBuiltInItems.length === 0) return scenarioPanel;

  return {
    ...scenarioPanel,
    enabled: scenarioPanel.enabled ?? builtInPanel.enabled,
    title: scenarioPanel.title || builtInPanel.title,
    items: [...scenarioPanel.items, ...missingBuiltInItems],
  };
}
const OLD_DEFAULT_IMAGE_PRESET =
  "masterpiece, best quality, cinematic visual novel CG, rich environmental storytelling, consistent characters, no text, no watermark";
const OLD_DEFAULT_SYSTEM_ROLE_PRESET =
  "你是一个互动视觉小说 AVG/Galgame 的游戏主持人。所有剧情文本必须使用规范简体中文，描写要有场景感、角色反应和可操作的推进点。";
const OLD_DEFAULT_NAI_POSITIVE_PROMPT =
  "masterpiece, best quality, very aesthetic, absurdres";
const OLD_DEFAULT_IMAGE_PRESET_V10 = "high quality";
const OLD_DEFAULT_IMAGE_PRESET_V14 =
  "high quality, first-person point of view for panorama scenes, do not show the player character or protagonist in frame, no visible protagonist body, back view, or silhouette, NPCs, crowds, enemies, and companions may appear when appropriate";
const OLD_DEFAULT_IMAGE_PRESET_V15 =
  "high quality, first-person point of view for panorama scenes, stable standing adult eye level about 1.7-1.8 meters above the floor or ground, level horizon at natural eye line, no low-angle floor-level shot, no bird's-eye or drone view, no tilted camera, do not show the player character or protagonist in frame, no visible protagonist body, back view, or silhouette, NPCs, crowds, enemies, and companions may appear when appropriate";
const OLD_DEFAULT_IMAGE_PRESET_V26 =
  "high quality, first-person point of view for panorama scenes, ordinary standing or walking scenes default to stable adult eye level about 1.7-1.8 meters above the floor or ground with a natural level horizon; allow different camera height or angle when the story, location, selected transition, player action, cramped space, stairs, balcony, climbing, crouching, looking up/down, or dramatic staging clearly requires it, do not show the player character or protagonist in frame, no visible protagonist body, back view, or silhouette, NPCs, crowds, enemies, and companions may appear when appropriate";
const OLD_DEFAULT_IMAGE_PRESET_V27 =
  "high quality, coherent playable environment, strong composition, believable materials";
const OLD_IMAGE_STYLE_RULE_PREFIX = "为 imagePrompts 编写可执行的英文视觉提示词";
const OLD_IMAGE_STYLE_RULE_V15 =
  "为 imagePrompts 编写可执行的英文视觉提示词，包含镜头、光线、空间关系、角色一致性、关键道具和氛围。360°全景图应模拟玩家/主角的第一人称视角：稳定站立成人视野，眼高约 1.7-1.8 米，地平线保持在自然眼平线，不要低机位、贴地视角、俯拍、无人机视角、歪斜镜头或夸张近景。不要把玩家或主角本人、身体、背影、剪影画进画面；可以根据场景出现路人、敌人、同伴或其他非玩家角色。线索推进模式下，视觉线索必须自然藏在画面细节中，不要出现文字标签或直接答案。";
const OLD_IMAGE_STYLE_RULE_RIGID_CAMERA_PHRASE =
  "不要低机位、贴地视角、俯拍、无人机视角、歪斜镜头或夸张近景";
const OLD_IMAGE_STYLE_RULE_NO_TEXT_PHRASE = "不要出现文字标签或直接答案";
const OLD_IMAGE_STYLE_RULE_EXTERNAL_TEXT_PHRASE = "不要出现外部 UI 标签、调试标记、说明字幕或直接答案";
const OLD_IMAGE_STYLE_RULE_RICH_TEXT_PHRASE = "鼓励把可读文字设计成世界里的真实物件";
const OLD_IMAGE_STYLE_RULE_SPARSE_TEXT_PHRASE = "宁可少而有用，不要为了添加文字而添加文字";
const OLD_IMAGE_STYLE_RULE_SCENE_TEXT_PHRASE = "场景文字要合适、符合场景、有设计感";
const OLD_IMAGE_STYLE_RULE_VERBOSE_V33_PHRASE = "不要写长设定";
const OLD_IMAGE_STYLE_RULE_V34 =
  "imagePrompt 就写一句短中文：这里是什么地方，画面里有什么，光线和气氛怎样。";
const OLD_IMAGE_STYLE_RULE_V38 =
  "imagePrompt 就写一句短中文。整体画风先用风格名概括；具体人物、具体地点、具体场景才写它自己的特征。";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function normalizeParagraphCount(value: string | undefined, fallback = "4") {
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

function normalizeTextList(value: unknown) {
  const source = Array.isArray(value)
    ? value
    : String(value || "").split(/\r?\n/);
  const used = new Set<string>();
  return source
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .filter((item) => {
      const key = item.toLowerCase();
      if (used.has(key)) return false;
      used.add(key);
      return true;
    })
    .slice(0, 30);
}

function normalizeOpeningMode(value: unknown) {
  const mode = String(value || "").trim();
  return mode === "auto" ||
    mode === "natural_panorama" ||
    mode === "state_package" ||
    mode === "seed_only"
    ? mode
    : undefined;
}

function normalizeOpeningPriority(value: unknown) {
  const priority = String(value || "").trim();
  return priority === "core" || priority === "nearby" || priority === "optional"
    ? priority
    : undefined;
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
      if (!fromText && (!item || typeof item !== "object" || Array.isArray(item))) {
        return null;
      }
      const record = item as Record<string, unknown>;
      const name = String(fromText ? item : record.name || "").trim();
      if (!name) return null;
      const rawId = String(fromText ? "" : record.id || "").trim();
      const id = rawId || `preset_location_${index + 1}`;
      const key = id.toLowerCase();
      if (used.has(key)) return null;
      used.add(key);
      const angle = (index / Math.max(1, source.length)) * Math.PI * 2 - Math.PI / 2;
      const radius = 1.7 + Math.floor(index / 8) * 0.72;
      const x = Number(fromText ? Math.cos(angle) * radius : record.x);
      const y = Number(fromText ? Math.sin(angle) * radius : record.y);
      return {
        id,
        name,
        description: String(fromText ? "" : record.description || "").trim(),
        role: (String(fromText ? "other" : record.role || "other").trim() ||
          "other") as NonNullable<Scenario["presetLocations"]>[number]["role"],
        connectionRole: ["leaf", "ordinary", "hub"].includes(
          String(fromText ? "" : record.connectionRole || "").trim(),
        )
          ? String(record.connectionRole).trim() as NonNullable<Scenario["presetLocations"]>[number]["connectionRole"]
          : undefined,
        regionId: String(fromText ? "" : record.regionId || "")
          .trim()
          .slice(0, 80),
        x: Number.isFinite(x) ? Number(x.toFixed(2)) : 0,
        y: Number.isFinite(y) ? Number(y.toFixed(2)) : 0,
        z: normalizeCoordinate(fromText ? 0 : record.z),
        floorLabel: String(fromText ? "" : record.floorLabel || "")
          .trim()
          .slice(0, 80),
        connections: normalizeTextList(fromText ? [] : record.connections),
        openingMode: normalizeOpeningMode(fromText ? undefined : record.openingMode),
        openingPriority: normalizeOpeningPriority(fromText ? undefined : record.openingPriority),
        imagePromptHint: normalizeLocationImagePrompt(fromText ? "" : record.imagePromptHint),
        previousImagePromptHint: fromText ? undefined : previousLocationImagePrompt(record),
        visualFacts: normalizeScenarioLocationVisualFacts(fromText ? undefined : record.visualFacts),
        interactionFocus: String(fromText ? "" : record.interactionFocus || "")
          .trim()
          .slice(0, 500),
        navigationHint: String(fromText ? "" : record.navigationHint || "")
          .trim()
          .slice(0, 500),
        characterProfileId:
          String(fromText ? "" : record.characterProfileId || "")
            .trim()
            .slice(0, 120) || undefined,
        markerX: Number.isFinite(Number(record.markerX))
          ? Math.max(0.08, Math.min(0.92, Number(record.markerX)))
          : undefined,
        markerY: Number.isFinite(Number(record.markerY))
          ? Math.max(0.12, Math.min(0.88, Number(record.markerY)))
          : undefined,
        generationMode:
          String(fromText ? "" : record.generationMode || "").trim() === "connector"
            ? "connector"
            : "text",
        connectionCandidateRegionIds: Array.isArray(record.connectionCandidateRegionIds)
          ? record.connectionCandidateRegionIds
              .map((value) => String(value || "").trim().slice(0, 80))
              .filter(Boolean)
              .slice(0, 4)
          : undefined,
      };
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
      const title = String(item.title || item.scene.title || "").trim();
      const rawId = String(item.id || "").trim();
      const id = rawId || `opening_scene_${index + 1}`;
      const key = id.toLowerCase();
      if (!title || used.has(key)) return null;
      used.add(key);
      return {
        ...item,
        id,
        title,
        description: String(item.description || "").trim(),
        scene: item.scene as unknown as NonNullable<Scenario["openingScenes"]>[number]["scene"],
        scenes: Array.isArray(item.scenes)
          ? (item.scenes as unknown as NonNullable<Scenario["openingScenes"]>[number]["scenes"])
          : undefined,
        mapNodes: Array.isArray(item.mapNodes) ? item.mapNodes : undefined,
        mapEdges: Array.isArray(item.mapEdges) ? item.mapEdges : undefined,
        statusValues: isRecord(item.statusValues) ? item.statusValues : undefined,
        worldCharacters: isRecord(item.worldCharacters) ? item.worldCharacters : undefined,
        worldState: isRecord(item.worldState) ? normalizeWorldState(item.worldState) : undefined,
      } as unknown as NonNullable<Scenario["openingScenes"]>[number];
    })
    .filter(Boolean)
    .slice(0, 99) as NonNullable<Scenario["openingScenes"]>;
}

function isProjectBundledAssetUrl(value: unknown) {
  const url = String(value || "");
  return PROJECT_BUNDLED_ASSET_PREFIXES.some((prefix) => url.startsWith(prefix));
}

function shouldRefreshBuiltInBundledImage(savedImage: unknown, builtInImage: unknown) {
  const savedUrl = String(savedImage || "");
  const builtInUrl = String(builtInImage || "");
  return (
    Boolean(builtInUrl) &&
    savedUrl !== builtInUrl &&
    isProjectBundledAssetUrl(savedUrl) &&
    isProjectBundledAssetUrl(builtInUrl)
  );
}

function shouldRefreshBuiltInCover(scenario: Scenario, builtIn: Scenario) {
  return (
    (scenario.id === RING_SPINE_COLONY_SCENARIO_ID &&
      isProjectBundledAssetUrl(scenario.coverImage)) ||
    (scenario.id === "dungeon_rescue" &&
      typeof scenario.coverImage === "string" &&
      scenario.coverImage.includes(STALE_DUNGEON_COVER_URL)) ||
    (scenario.id === MEGASTRUCTURE_SCENARIO_ID &&
      typeof scenario.coverImage === "string" &&
      scenario.coverImage.includes(STALE_MEGASTRUCTURE_IMAGE_FRAGMENT)) ||
    shouldRefreshBuiltInBundledImage(scenario.coverImage, builtIn.coverImage)
  );
}

function getPlayableOpeningScenes(scenario: Scenario) {
  return normalizeOpeningScenes(scenario.openingScenes).filter(
    (openingScene) => !isAutoOpeningScene(openingScene),
  );
}

function shouldRefreshBuiltInOpeningScenes(scenario: Scenario, builtIn: Scenario) {
  if (getPlayableOpeningScenes(scenario).length > 0) return false;
  return (
    JSON.stringify(normalizeOpeningScenes(scenario.openingScenes)) !==
    JSON.stringify(normalizeOpeningScenes(builtIn.openingScenes))
  );
}

function mergeBuiltInOpeningScenes(scenario: Scenario, builtIn: Scenario) {
  const playableSavedOpenings = getPlayableOpeningScenes(scenario);
  const builtInOpenings = normalizeOpeningScenes(builtIn.openingScenes).filter(
    (openingScene) => !isAutoOpeningScene(openingScene),
  );
  const usedIds = new Set(playableSavedOpenings.map((openingScene) => openingScene.id));
  return [
    ...playableSavedOpenings,
    ...builtInOpenings.filter((openingScene) => !usedIds.has(openingScene.id)),
  ].slice(0, 99);
}

function shouldForceBuiltInCover(scenario: Scenario) {
  return scenario.id === TOUHOU_SCENARIO_ID;
}

function shouldRefreshBuiltInReferenceImage(scenario: Scenario, builtIn: Scenario) {
  return (
    (scenario.id === MEGASTRUCTURE_SCENARIO_ID &&
      typeof scenario.referenceImage === "string" &&
      scenario.referenceImage.includes(STALE_MEGASTRUCTURE_IMAGE_FRAGMENT)) ||
    shouldRefreshBuiltInBundledImage(scenario.referenceImage, builtIn.referenceImage)
  );
}

function shouldRefreshBuiltInStyleReferenceImages(scenario: Scenario, builtIn: Scenario) {
  const savedImages = normalizeStyleReferenceImages(
    scenario.styleReferenceImages,
    scenario.referenceImage,
  );
  const builtInImages = normalizeStyleReferenceImages(
    builtIn.styleReferenceImages,
    builtIn.referenceImage,
  );
  if (scenario.id === RING_SPINE_COLONY_SCENARIO_ID && savedImages.some(isProjectBundledAssetUrl)) {
    return true;
  }
  if (builtInImages.length === 0) return false;
  if (shouldRefreshBuiltInReferenceImage(scenario, builtIn)) return true;
  if (savedImages.length === 0) return true;
  if (savedImages.some((image) => image.includes(STALE_MEGASTRUCTURE_IMAGE_FRAGMENT))) {
    return true;
  }
  if (
    JSON.stringify(savedImages) !== JSON.stringify(builtInImages) &&
    savedImages.every(isProjectBundledAssetUrl) &&
    builtInImages.every(isProjectBundledAssetUrl)
  ) {
    return true;
  }
  return false;
}

function shouldRefreshBuiltInCharacterReferenceImage(scenario: Scenario, builtIn: Scenario) {
  return (
    Boolean(builtIn.characterRefImage) &&
    (!scenario.characterRefImage ||
      (scenario.id === MEGASTRUCTURE_SCENARIO_ID &&
        typeof scenario.characterRefImage === "string" &&
        scenario.characterRefImage.includes(STALE_MEGASTRUCTURE_IMAGE_FRAGMENT)) ||
      shouldRefreshBuiltInBundledImage(scenario.characterRefImage, builtIn.characterRefImage))
  );
}

function getBuiltInTextIdentity(scenario: Scenario, builtIn: Scenario) {
  if (scenario.id === RING_SPINE_COLONY_SCENARIO_ID && builtIn.isBuiltin) {
    return {
      changed:
        scenario.title !== builtIn.title ||
        scenario.description !== builtIn.description ||
        scenario.systemPrompt !== builtIn.systemPrompt,
      title: builtIn.title,
      description: builtIn.description,
      systemPrompt: builtIn.systemPrompt,
    };
  }

  if (scenario.id !== MEGASTRUCTURE_SCENARIO_ID || !builtIn.isBuiltin) {
    return {
      changed: false,
      title: scenario.title ?? builtIn.title,
      description: scenario.description ?? builtIn.description,
      systemPrompt: scenario.systemPrompt ?? builtIn.systemPrompt,
    };
  }

  const shouldRefreshTitle = scenario.title === STALE_MEGASTRUCTURE_TITLE;
  const shouldRefreshDescription = scenario.description === STALE_MEGASTRUCTURE_DESCRIPTION;
  const oldBuiltInSystemPrompt = String(builtIn.systemPrompt || "").replace(
    "构造体：环脊群落不是一座普通城市。",
    "塔尔塔罗斯环城不是一座普通城市。",
  );
  const savedSystemPrompt = String(scenario.systemPrompt || "").trim();
  const shouldRefreshSystemPrompt =
    Boolean(oldBuiltInSystemPrompt) && savedSystemPrompt === oldBuiltInSystemPrompt.trim();

  return {
    changed: shouldRefreshTitle || shouldRefreshDescription || shouldRefreshSystemPrompt,
    title: shouldRefreshTitle ? builtIn.title : scenario.title ?? builtIn.title,
    description: shouldRefreshDescription
      ? builtIn.description
      : scenario.description ?? builtIn.description,
    systemPrompt: shouldRefreshSystemPrompt
      ? builtIn.systemPrompt
      : scenario.systemPrompt ?? builtIn.systemPrompt,
  };
}

function shouldRefreshBuiltInAuthoringDefaults(scenario: Scenario, builtIn: Scenario) {
  if (scenario.id !== RING_SPINE_COLONY_SCENARIO_ID || !builtIn.isBuiltin) return false;
  return (
    scenario.playerIdentity !== builtIn.playerIdentity ||
    scenario.customOpening !== builtIn.customOpening ||
    scenario.mainObjective !== builtIn.mainObjective ||
    JSON.stringify(normalizeTextList(scenario.seedLocations)) !==
      JSON.stringify(normalizeTextList(builtIn.seedLocations)) ||
    scenario.imagePrompt !== builtIn.imagePrompt ||
    scenario.locationDesignGuide !== builtIn.locationDesignGuide ||
    scenario.characterArtGuide !== builtIn.characterArtGuide ||
    JSON.stringify(normalizeWorldState(scenario.initialWorldState)) !==
      JSON.stringify(normalizeWorldState(builtIn.initialWorldState)) ||
    JSON.stringify(scenario.openingFirstMomentEvent || null) !==
      JSON.stringify(builtIn.openingFirstMomentEvent || null)
  );
}

function shouldRefreshBuiltInVisualPrompts(scenario: Scenario, builtIn: Scenario) {
  if (!builtIn.isBuiltin || scenario.id === RING_SPINE_COLONY_SCENARIO_ID) return false;

  if (scenario.id === MEGASTRUCTURE_SCENARIO_ID) {
    return (
      scenario.imagePrompt !== builtIn.imagePrompt ||
      scenario.locationDesignGuide !== builtIn.locationDesignGuide ||
      scenario.characterArtGuide !== builtIn.characterArtGuide
    );
  }

  if (scenario.id === TOUHOU_SCENARIO_ID) {
    return (
      scenario.imagePrompt !== builtIn.imagePrompt ||
      scenario.characterArtGuide !== builtIn.characterArtGuide
    );
  }

  return false;
}

function mergeBuiltInCharacterProfiles(scenario: Scenario, builtIn: Scenario) {
  const savedProfiles = scenario.characterProfiles;
  const builtInProfiles = builtIn.characterProfiles;
  if (!savedProfiles || !builtInProfiles) return savedProfiles ?? builtInProfiles;

  const builtInById = new Map(builtInProfiles.map((profile) => [profile.id, profile]));
  let changed = false;
  const mergedProfiles = savedProfiles.map((profile) => {
    const builtInProfile = builtInById.get(profile.id);
    if (scenario.id === TOUHOU_SCENARIO_ID && builtInProfile) {
      const selectedReferenceId = profile.artProfile?.selectedReferenceId;
      const targetReferenceId =
        profile.referenceImages?.find((reference) => reference.id === selectedReferenceId)?.id ||
        profile.referenceImages?.[0]?.id;
      const builtInPortraitVariants = builtInProfile.portraitVariants || [];
      if ((profile.portraitVariants || []).length > 0 || !targetReferenceId || !builtInPortraitVariants.length) {
        return profile;
      }
      changed = true;
      return {
        ...profile,
        portraitVariants: builtInPortraitVariants.map((variant) => ({
          ...variant,
          sourceReferenceImageId: targetReferenceId,
        })),
      };
    }
    if (scenario.id === RING_SPINE_COLONY_SCENARIO_ID && builtInProfile) {
      const hasSavedReferenceImages = Object.prototype.hasOwnProperty.call(
        profile,
        "referenceImages",
      );
      const hasSavedPortraitVariants = Object.prototype.hasOwnProperty.call(
        profile,
        "portraitVariants",
      );
      const hasSavedArtProfile = Object.prototype.hasOwnProperty.call(profile, "artProfile");
      const savedReferenceImages = profile.referenceImages || [];
      const savedReferencesAreOnlyBundled = savedReferenceImages.length > 0 &&
        savedReferenceImages.every((reference) => isProjectBundledAssetUrl(reference.image));
      const referenceImages = builtInProfile.referenceImages?.length
        ? hasSavedReferenceImages
          ? savedReferenceImages
          : builtInProfile.referenceImages
        : savedReferencesAreOnlyBundled
          ? []
          : savedReferenceImages;
      const portraitVariants = hasSavedPortraitVariants
        ? profile.portraitVariants
        : builtInProfile.portraitVariants;
      const artProfile = hasSavedArtProfile ? profile.artProfile : builtInProfile.artProfile;
      const refreshed = {
        ...profile,
        ...builtInProfile,
        referenceImages,
        portraitVariants,
        artProfile,
      };
      if (JSON.stringify(refreshed) !== JSON.stringify(profile)) changed = true;
      return refreshed;
    }

    if (!builtInProfile?.referenceImages?.length || !profile.referenceImages?.length) {
      return profile;
    }

    const builtInReferenceById = new Map(
      builtInProfile.referenceImages.map((reference) => [reference.id, reference]),
    );
    const referenceImages = profile.referenceImages.map((reference) => {
      const builtInReference = builtInReferenceById.get(reference.id);
      if (
        builtInReference &&
        shouldRefreshBuiltInBundledImage(reference.image, builtInReference.image)
      ) {
        changed = true;
        return {
          ...reference,
          image: builtInReference.image,
        };
      }
      return reference;
    });

    return referenceImages === profile.referenceImages ? profile : { ...profile, referenceImages };
  });

  const savedIds = new Set(mergedProfiles.map((profile) => profile.id));
  const appendedBuiltInProfiles = builtInProfiles.filter((profile) => !savedIds.has(profile.id));
  if (!changed && appendedBuiltInProfiles.length === 0) return savedProfiles;
  return [...mergedProfiles, ...appendedBuiltInProfiles];
}

function mergeBuiltInMapBlueprint(scenario: Scenario, builtIn: Scenario) {
  const savedRegions = normalizeMapRegions(scenario.mapRegions);
  const builtInRegions = normalizeMapRegions(builtIn.mapRegions);
  const savedLocations = normalizePresetLocations(scenario.presetLocations);
  const builtInLocations = normalizePresetLocations(builtIn.presetLocations);

  if (!builtIn.isBuiltin || (builtInRegions.length === 0 && builtInLocations.length === 0)) {
    const mapRegions = normalizeMapRegions(scenario.mapRegions || builtIn.mapRegions);
    const presetLocations = normalizePresetLocations(
      scenario.presetLocations || builtIn.presetLocations,
    );
    return {
      mapRegions,
      presetLocations,
      changed:
        JSON.stringify(mapRegions) !== JSON.stringify(savedRegions) ||
        JSON.stringify(presetLocations) !== JSON.stringify(savedLocations),
    };
  }

  const builtInLocationById = new Map(builtInLocations.map((location) => [location.id, location]));
  const builtInLocationByName = new Map(
    builtInLocations.map((location) => [location.name, location]),
  );
  const isMegastructureScenario = scenario.id === MEGASTRUCTURE_SCENARIO_ID;
  const isRingSpineScenario = scenario.id === RING_SPINE_COLONY_SCENARIO_ID;

  if (isRingSpineScenario && builtIn.isBuiltin) {
    const builtInRegionIds = new Set(builtInRegions.map((region) => region.id));
    const customRegions = savedRegions.filter((region) => !builtInRegionIds.has(region.id));
    const builtInLocationIds = new Set(builtInLocations.map((location) => location.id));
    const builtInLocationNames = new Set(builtInLocations.map((location) => location.name));
    const customLocations = savedLocations.filter(
      (location) =>
        !builtInLocationIds.has(location.id) &&
        !builtInLocationNames.has(location.name),
    );
    const mapRegions = normalizeMapRegions([...builtInRegions, ...customRegions]);
    const validRegionIds = new Set(mapRegions.map((region) => region.id));
    const fallbackRegionId = builtInRegions[0]?.id || mapRegions[0]?.id || "";
    const presetLocations = normalizePresetLocations([...builtInLocations, ...customLocations]).map(
      (location) =>
        location.regionId && validRegionIds.has(location.regionId)
          ? location
          : {
              ...location,
              regionId: fallbackRegionId,
            },
    );
    return {
      mapRegions,
      presetLocations,
      changed:
        JSON.stringify(mapRegions) !== JSON.stringify(savedRegions) ||
        JSON.stringify(presetLocations) !== JSON.stringify(savedLocations),
    };
  }

  const savedLocationRegionIds = new Set(
    savedLocations.map((location) => location.regionId || "").filter(Boolean),
  );
  const builtInMatchedRegionIds = new Set(
    savedLocations
      .map((location) => {
        const builtInLocation =
          builtInLocationById.get(location.id) || builtInLocationByName.get(location.name);
        return builtInLocation?.regionId || "";
      })
      .filter(Boolean),
  );
  const savedRegionIds = new Set(savedRegions.map((region) => region.id));
  const savedCollapsedToOneRegion =
    savedLocations.length > 0 &&
    savedLocationRegionIds.size <= 1 &&
    builtInMatchedRegionIds.size > 1;
  const savedUsesOnlyStaleMegastructureRegions =
    isMegastructureScenario &&
    savedLocationRegionIds.size > 0 &&
    Array.from(savedLocationRegionIds).every(
      (regionId) =>
        regionId === "region_ninth_habitation_spine" ||
        STALE_MEGASTRUCTURE_REGION_IDS.has(regionId),
    ) &&
    savedRegions.every(
      (region) =>
        region.id === "region_ninth_habitation_spine" ||
        STALE_MEGASTRUCTURE_REGION_IDS.has(region.id),
    );

  const baseLocations = savedLocations.length > 0 ? savedLocations : builtInLocations;
  const mergedLocations = baseLocations.map((location) => {
    const builtInLocation =
      builtInLocationById.get(location.id) || builtInLocationByName.get(location.name);
    if (!builtInLocation?.regionId) return location;
    if (
      !location.regionId ||
      !savedRegionIds.has(location.regionId) ||
      savedCollapsedToOneRegion ||
      savedUsesOnlyStaleMegastructureRegions
    ) {
      return {
        ...location,
        regionId: builtInLocation.regionId,
      };
    }
    return location;
  });

  const regionById = new Map<string, NonNullable<Scenario["mapRegions"]>[number]>();
  builtInRegions.forEach((region) => {
    regionById.set(region.id, region);
  });
  const savedRegionsToMerge = savedUsesOnlyStaleMegastructureRegions ? [] : savedRegions;
  savedRegionsToMerge.forEach((region) => {
    const builtInRegion = regionById.get(region.id);
    regionById.set(
      region.id,
      builtInRegion
        ? {
            ...builtInRegion,
            ...region,
            id: builtInRegion.id,
            order: region.order ?? builtInRegion.order,
          }
        : region,
    );
  });
  let mapRegions = normalizeMapRegions(Array.from(regionById.values()));
  if (mapRegions.length === 0) {
    mapRegions = normalizeMapRegions(builtInRegions.length > 0 ? builtInRegions : savedRegions);
  }

  const regionIds = new Set(mapRegions.map((region) => region.id));
  const fallbackRegionId = mapRegions[0]?.id || "";
  const presetLocations = mergedLocations.map((location) => {
    if (location.regionId && regionIds.has(location.regionId)) return location;
    const builtInLocation =
      builtInLocationById.get(location.id) || builtInLocationByName.get(location.name);
    const builtInRegionId = builtInLocation?.regionId || "";
    return {
      ...location,
      regionId:
        builtInRegionId && regionIds.has(builtInRegionId)
          ? builtInRegionId
          : fallbackRegionId,
    };
  });
  const usedRegionIds = new Set(
    presetLocations.map((location) => location.regionId || "").filter(Boolean),
  );
  const builtInRegionIds = new Set(builtInRegions.map((region) => region.id));
  const builtInRegionNameKeys = new Set(
    builtInRegions
      .flatMap((region) => [region.name, region.floorLabel])
      .map((name) => String(name || "").trim().toLowerCase())
      .filter(Boolean),
  );
  mapRegions = mapRegions.filter((region) => {
    if (builtInRegionIds.has(region.id) || usedRegionIds.has(region.id)) return true;
    const regionNameKey = String(region.name || region.floorLabel || "").trim().toLowerCase();
    if (builtInRegionNameKeys.has(regionNameKey)) return false;
    return !savedCollapsedToOneRegion && !savedUsesOnlyStaleMegastructureRegions;
  });

  return {
    mapRegions,
    presetLocations,
    changed:
      JSON.stringify(mapRegions) !== JSON.stringify(savedRegions) ||
      JSON.stringify(presetLocations) !== JSON.stringify(savedLocations),
  };
}

function normalizeInteractionReplySentenceTarget(value: unknown) {
  const numberValue = Math.round(Number(value));
  if (!Number.isFinite(numberValue)) {
    return defaultSettings.interactionReplySentenceTarget;
  }
  return Math.min(INTERACTION_REPLY_SENTENCE_TARGET_MAX, Math.max(1, numberValue));
}

export function normalizeRuntimePromptPatches(value: unknown): GameSettings["runtimePromptPatches"] {
  const source = Array.isArray(value) ? value : [];
  const usedIds = new Set<string>();
  return source
    .map((item, index) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const record = item as Record<string, unknown>;
      const rawId = String(record.id || "").trim();
      const id = MERGED_AI_RULEBOOK_PATCH_IDS[rawId] || rawId || `runtime_prompt_${index + 1}`;
      const idKey = id.toLowerCase();
      if (usedIds.has(idKey)) return null;
      usedIds.add(idKey);
      const target = String(record.target || "all");
      const mode = String(record.mode || "append");
      const rulebookCategory = AI_RULEBOOK_CATEGORIES.find(c => c.id === record.rulebookCategory)?.id;
      const rulebookScopeIds = validRulebookScopes(record.rulebookScopeIds);
      const rawRulebookOrder = Number(record.rulebookOrder);
      return {
        id,
        name: String(record.name || (record.rulebookCustom ? "自定义规则" : `实时规则 ${index + 1}`)).trim().slice(0, 80),
        target: target === "text" || target === "image" ? target : "all",
        mode: mode === "replace" ? "replace" : "append",
        match: String(record.match || "").trim().slice(0, 120),
        content: String(record.content || "").trim().slice(0, 12000),
        enabled: record.enabled !== false,
        ...(rulebookCategory ? { rulebookCategory } : {}),
        ...(Array.isArray(record.rulebookScopeIds) ? { rulebookScopeIds } : {}),
        ...(record.rulebookCustom === true ? { rulebookCustom: true } : {}),
        ...(Number.isFinite(rawRulebookOrder) ? { rulebookOrder: rawRulebookOrder } : {}),
        ...(record.rulebookUsesDefault === true ? { rulebookUsesDefault: true } : {}),
      };
    })
    .filter(Boolean) as GameSettings["runtimePromptPatches"];
}

function migrateSettings(parsed: Partial<GameSettings>): GameSettings {
  const merged = { ...defaultSettings, ...parsed };

  merged.configVersion = defaultSettings.configVersion;
  merged.dialogueCharTarget = dialogueCharTarget(parsed.dialogueCharTarget);
  merged.autoOptions = parsed.autoOptions !== false;
  merged.dialogueStyle = normalizeDialogueStyle(parsed.dialogueStyle);
  merged.dialogueReasoningEffort = normalizeDialogueReasoningEffort(
    parsed.dialogueReasoningEffort,
    defaultSettings.dialogueReasoningEffort,
  );
  const parsedConfigVersion = Number(parsed.configVersion || 0);
  if (String(parsed.textModel || "").trim() === "gpt-5.6-terra") {
    merged.textModel = "gpt-5.6-sol";
  }
  merged.textApiType = "custom";
  merged.imageApiType = parsed.imageApiType === "novelai" ? "novelai" : "custom";
  if (Number(parsed.configVersion || 0) < 37) {
    if (String(parsed.textBaseUrl || "").includes("tokenstation.top")) {
      merged.textBaseUrl = "";
      merged.textApiKey = "";
    }
    if (String(parsed.imageBaseUrl || "").includes("vectorengine.cn")) {
      merged.imageBaseUrl = "";
      merged.imageApiKey = "";
    }
  }
  if (Number(parsed.configVersion || 0) < 40 && merged.imageApiType === "custom") {
    merged.imageBaseUrl = String(merged.textBaseUrl || "").trim() || defaultSettings.imageBaseUrl;
    merged.imageApiKey = String(merged.textApiKey || "").trim() || defaultSettings.imageApiKey;
    merged.imageModel = "gpt-image-2";
  }
  if (
    Number(parsed.configVersion || 0) < 42 &&
    merged.imageApiType === "custom" &&
    String(merged.imageBaseUrl || "").includes("tokenstation.top") &&
    String(merged.imageApiKey || "").trim() &&
    String(merged.imageApiKey || "").trim() === String(merged.textApiKey || "").trim()
  ) {
    merged.imageApiKey = "";
  }
  if (Number(parsed.configVersion || 0) < 44 && merged.imageApiType === "custom") {
    const previousImageBaseUrl = String(merged.imageBaseUrl || "").toLowerCase();
    if (previousImageBaseUrl.includes("tokenstation.top")) {
      merged.imageBaseUrl = VECTORENGINE_BASE_URL;
      merged.imageApiKey = "";
      merged.imageModel = "gpt-image-2";
    } else if (previousImageBaseUrl.includes("api.vectorengine.cn")) {
      merged.imageBaseUrl = VECTORENGINE_BASE_URL;
    }
  }
  if (
    Number(parsed.configVersion || 0) < 45 &&
    merged.imageApiType === "custom" &&
    !String(merged.imageApiKey || "").trim() &&
    String(merged.imageBaseUrl || "").replace(/\/+$/, "").toLowerCase() ===
      VECTORENGINE_BASE_URL.toLowerCase()
  ) {
    merged.imageBaseUrl = DEFAULT_IMAGE_BASE_URL;
    merged.imageModel = "gpt-image-2";
  }
  if (Number(parsed.configVersion || 0) < 46 && merged.imageApiType === "custom") {
    const previousImageBaseUrl = String(merged.imageBaseUrl || "")
      .replace(/\/+$/, "")
      .toLowerCase();
    if (previousImageBaseUrl === VECTORENGINE_BASE_URL.toLowerCase()) {
      merged.imageBaseUrl = DEFAULT_IMAGE_BASE_URL;
      merged.imageApiKey = "";
      merged.imageModel = "gpt-image-2";
    }
  }
  if (Number(parsed.configVersion || 0) < 47 && merged.textApiType === "custom") {
    const previousTextBaseUrl = String(merged.textBaseUrl || "")
      .replace(/\/+$/, "")
      .toLowerCase();
    if (!previousTextBaseUrl || previousTextBaseUrl.includes("tokenstation.top")) {
      merged.textBaseUrl = DEFAULT_TEXT_BASE_URL;
      merged.textApiKey = "";
      merged.textModel = "gpt-5.6-sol";
    }
  }
  if (
    parsedConfigVersion < 48 &&
    merged.imageApiType === "custom" &&
    String(merged.imageBaseUrl || "").replace(/\/+$/, "").toLowerCase() ===
      DEFAULT_IMAGE_BASE_URL.replace(/\/+$/, "").toLowerCase() &&
    String(merged.imageModel || "").trim() === "gpt-image-2"
  ) {
    merged.imageModel = DEFAULT_IMAGE_MODEL;
  }
  if (parsedConfigVersion < 49 && merged.textApiType === "custom" &&
      !String(merged.textApiKey || "").trim() &&
      /^https:\/\/ahriapi\.com(?:\/v1)?\/?$/i.test(String(merged.textBaseUrl || ""))) {
    merged.textBaseUrl = DEFAULT_TEXT_BASE_URL;
  }
  if (parsedConfigVersion < 50 && merged.imageApiType === "custom" &&
      /^https:\/\/ahriapi\.com(?:\/v1)?\/?$/i.test(String(merged.imageBaseUrl || ""))) {
    // Same provider and key; the cn host downloads images far faster here.
    merged.imageBaseUrl = DEFAULT_IMAGE_BASE_URL;
  }
  if (parsed.enablePanorama === undefined || Number(parsed.configVersion || 0) < 7) {
    merged.enablePanorama = defaultSettings.enablePanorama;
  }
  if (parsed.enableAutoScenePreload === undefined || Number(parsed.configVersion || 0) < 24) {
    merged.enableAutoScenePreload = defaultSettings.enableAutoScenePreload;
  }
  merged.sceneTransitionMode =
    String(parsed.sceneTransitionMode || "") === "none" ? "none" : "push";
  if (parsed.cameraMotionMode === undefined || Number(parsed.configVersion || 0) < 29) {
    merged.cameraMotionMode = defaultSettings.cameraMotionMode;
  }
  merged.proactiveGreetingFrequency = normalizeProactiveGreetingFrequency(
    parsed.proactiveGreetingFrequency,
    typeof parsed.proactiveCharacterGreetings === "boolean"
      ? parsed.proactiveCharacterGreetings
      : undefined,
  );
  merged.proactiveGreetingInterval = normalizeProactiveGreetingInterval(
    parsed.proactiveGreetingInterval,
    parsed.proactiveGreetingFrequency,
    typeof parsed.proactiveCharacterGreetings === "boolean"
      ? parsed.proactiveCharacterGreetings
      : undefined,
  );
  merged.proactiveCharacterGreetings = merged.proactiveGreetingInterval.enabled;
  merged.dailyMapEventCount = normalizeDailyMapEventCount(parsed.dailyMapEventCount);
  if (
    parsed.textContextTokenLimit === undefined ||
    Number(parsed.configVersion || 0) < 31
  ) {
    merged.textContextTokenLimit = defaultSettings.textContextTokenLimit;
  } else {
    merged.textContextTokenLimit = normalizeTextContextTokenLimit(
      parsed.textContextTokenLimit,
    );
  }
  if (
    parsed.textSummaryTriggerTokens === undefined ||
    Number(parsed.configVersion || 0) < 31
  ) {
    merged.textSummaryTriggerTokens = defaultSettings.textSummaryTriggerTokens;
  } else {
    merged.textSummaryTriggerTokens = normalizeTextSummaryTriggerTokens(
      parsed.textSummaryTriggerTokens,
      merged.textContextTokenLimit,
    );
  }
  if (
    parsed.interactionReplySentenceTarget === undefined ||
    Number(parsed.configVersion || 0) < 32
  ) {
    merged.interactionReplySentenceTarget = defaultSettings.interactionReplySentenceTarget;
  } else {
    merged.interactionReplySentenceTarget = normalizeInteractionReplySentenceTarget(
      parsed.interactionReplySentenceTarget,
    );
  }
  merged.runtimePromptPatches = normalizeRuntimePromptPatches(parsed.runtimePromptPatches);
  if (
    merged.enablePanorama !== false &&
    (
      !merged.imageSize ||
      merged.imageSize === "1024x1024" ||
      !isPanoramaResolution(merged.imageSize)
    )
  ) {
    merged.imageSize = DEFAULT_PANORAMA_IMAGE_SIZE;
    merged.imageWidth = defaultSettings.imageWidth;
    merged.imageHeight = defaultSettings.imageHeight;
  }
  if (
    Number(parsed.configVersion || 0) < 38 &&
    merged.enablePanorama !== false &&
    parsed.imageSize === "2048x1024"
  ) {
    merged.imageSize = DEFAULT_PANORAMA_IMAGE_SIZE;
    merged.imageWidth = defaultSettings.imageWidth;
    merged.imageHeight = defaultSettings.imageHeight;
  }

  if (!merged.globalPresets || merged.globalPresets.length === 0) {
    merged.globalPresets = defaultSettings.globalPresets;
  }
  if (Number(parsed.configVersion || 0) < 9 && Array.isArray(merged.globalPresets)) {
    const defaultImagePreset = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-image-global",
    );
    merged.globalPresets = merged.globalPresets.map((preset) => {
      if (
        preset.id === "preset-image-global" &&
        String(preset.content || "").trim() === OLD_DEFAULT_IMAGE_PRESET &&
        defaultImagePreset
      ) {
        return { ...preset, content: defaultImagePreset.content };
      }
      return preset;
    });
  }
  if (
    Number(parsed.configVersion || 0) < 10 &&
    merged.imagePositivePrompt === OLD_DEFAULT_NAI_POSITIVE_PROMPT
  ) {
    merged.imagePositivePrompt = defaultSettings.imagePositivePrompt;
  }
  if (
    Number(parsed.configVersion || 0) < 10 &&
    merged.enablePanorama !== false &&
    merged.imageSize === "2560x1280"
  ) {
    merged.imageSize = DEFAULT_PANORAMA_IMAGE_SIZE;
    merged.imageWidth = defaultSettings.imageWidth;
    merged.imageHeight = defaultSettings.imageHeight;
  }
  if (Number(parsed.configVersion || 0) < 11 && Array.isArray(merged.globalPresets)) {
    const defaultImagePreset = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-image-global",
    );
    const defaultImageStyleRule = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-image-style",
    );
    merged.globalPresets = merged.globalPresets.map((preset) => {
      const content = String(preset.content || "").trim();
      if (
        preset.id === "preset-image-global" &&
        content === OLD_DEFAULT_IMAGE_PRESET_V10 &&
        defaultImagePreset
      ) {
        return { ...preset, content: defaultImagePreset.content };
      }
      if (
        preset.id === "preset-image-style" &&
        content.startsWith(OLD_IMAGE_STYLE_RULE_PREFIX) &&
        !content.includes("第一人称视角") &&
        defaultImageStyleRule
      ) {
        return { ...preset, content: defaultImageStyleRule.content };
      }
      return preset;
    });
  }
  if (
    Number(parsed.configVersion || 0) < 13 &&
    merged.enablePanorama !== false &&
    (!parsed.imageSize || parsed.imageSize === "2048x1024")
  ) {
    merged.imageSize = DEFAULT_PANORAMA_IMAGE_SIZE;
    merged.imageWidth = defaultSettings.imageWidth;
    merged.imageHeight = defaultSettings.imageHeight;
  }
  if (
    Number(parsed.configVersion || 0) < 14 &&
    merged.enablePanorama !== false &&
    (!parsed.imageSize || parsed.imageSize === "1920x960")
  ) {
    merged.imageSize = DEFAULT_PANORAMA_IMAGE_SIZE;
    merged.imageWidth = defaultSettings.imageWidth;
    merged.imageHeight = defaultSettings.imageHeight;
  }
  if (Number(parsed.configVersion || 0) < 15 && Array.isArray(merged.globalPresets)) {
    const defaultImagePreset = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-image-global",
    );
    const defaultImageStyleRule = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-image-style",
    );
    merged.globalPresets = merged.globalPresets.map((preset) => {
      const content = String(preset.content || "").trim();
      if (
        preset.id === "preset-image-global" &&
        content === OLD_DEFAULT_IMAGE_PRESET_V14 &&
        defaultImagePreset
      ) {
        return { ...preset, content: defaultImagePreset.content };
      }
      if (
        preset.id === "preset-image-style" &&
        content.startsWith(OLD_IMAGE_STYLE_RULE_PREFIX) &&
        !content.includes("眼高") &&
        defaultImageStyleRule
      ) {
        return { ...preset, content: defaultImageStyleRule.content };
      }
      return preset;
    });
  }
  if (Number(parsed.configVersion || 0) < 16 && Array.isArray(merged.globalPresets)) {
    const defaultImagePreset = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-image-global",
    );
    const defaultImageStyleRule = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-image-style",
    );
    merged.globalPresets = merged.globalPresets.map((preset) => {
      const content = String(preset.content || "").trim();
      if (
        preset.id === "preset-image-global" &&
        content === OLD_DEFAULT_IMAGE_PRESET_V15 &&
        defaultImagePreset
      ) {
        return { ...preset, content: defaultImagePreset.content };
      }
      if (
        preset.id === "preset-image-style" &&
        content === OLD_IMAGE_STYLE_RULE_V15 &&
        defaultImageStyleRule
      ) {
        return { ...preset, content: defaultImageStyleRule.content };
      }
      return preset;
    });
  }
  if (Number(parsed.configVersion || 0) < 17 && Array.isArray(merged.globalPresets)) {
    const defaultImagePreset = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-image-global",
    );
    const defaultImageStyleRule = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-image-style",
    );
    merged.globalPresets = merged.globalPresets.map((preset) => {
      const content = String(preset.content || "").trim();
      if (
        preset.id === "preset-image-global" &&
        content === OLD_DEFAULT_IMAGE_PRESET_V15 &&
        defaultImagePreset
      ) {
        return { ...preset, content: defaultImagePreset.content };
      }
      if (
        preset.id === "preset-image-style" &&
        content.startsWith(OLD_IMAGE_STYLE_RULE_PREFIX) &&
        content.includes(OLD_IMAGE_STYLE_RULE_RIGID_CAMERA_PHRASE) &&
        defaultImageStyleRule
      ) {
        return { ...preset, content: defaultImageStyleRule.content };
      }
      return preset;
    });
  }
  if (Number(parsed.configVersion || 0) < 18 && Array.isArray(merged.globalPresets)) {
    const defaultSystemRolePreset = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-system-role",
    );
    merged.globalPresets = merged.globalPresets.map((preset) => {
      const content = String(preset.content || "").trim();
      if (
        preset.id === "preset-system-role" &&
        content === OLD_DEFAULT_SYSTEM_ROLE_PRESET &&
        defaultSystemRolePreset
      ) {
        return { ...preset, content: defaultSystemRolePreset.content };
      }
      return preset;
    });
  }
  if (Number(parsed.configVersion || 0) < 19) {
    if (Array.isArray(merged.globalPresets)) {
      const defaultImageStyleRule = defaultSettings.globalPresets.find(
        (preset) => preset.id === "preset-image-style",
      );
      merged.globalPresets = merged.globalPresets.map((preset) => {
        const content = String(preset.content || "").trim();
        if (
          preset.id === "preset-image-style" &&
          content.startsWith(OLD_IMAGE_STYLE_RULE_PREFIX) &&
          content.includes(OLD_IMAGE_STYLE_RULE_NO_TEXT_PHRASE) &&
          defaultImageStyleRule
        ) {
          return { ...preset, content: defaultImageStyleRule.content };
        }
        return preset;
      });
    }
    merged.imageNegativePrompt = String(merged.imageNegativePrompt || "")
      .split(",")
      .map((token) => token.trim())
      .filter((token) => token.toLowerCase() !== "text")
      .join(", ");
  }
  if (Number(parsed.configVersion || 0) < 20 && Array.isArray(merged.globalPresets)) {
    const defaultImageStyleRule = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-image-style",
    );
    merged.globalPresets = merged.globalPresets.map((preset) => {
      const content = String(preset.content || "").trim();
      if (
        preset.id === "preset-image-style" &&
        content.startsWith(OLD_IMAGE_STYLE_RULE_PREFIX) &&
        content.includes(OLD_IMAGE_STYLE_RULE_EXTERNAL_TEXT_PHRASE) &&
        defaultImageStyleRule
      ) {
        return { ...preset, content: defaultImageStyleRule.content };
      }
      return preset;
    });
  }
  if (Number(parsed.configVersion || 0) < 21 && Array.isArray(merged.globalPresets)) {
    const defaultImageStyleRule = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-image-style",
    );
    merged.globalPresets = merged.globalPresets.map((preset) => {
      const content = String(preset.content || "").trim();
      if (
        preset.id === "preset-image-style" &&
        content.startsWith(OLD_IMAGE_STYLE_RULE_PREFIX) &&
        content.includes(OLD_IMAGE_STYLE_RULE_RICH_TEXT_PHRASE) &&
        defaultImageStyleRule
      ) {
        return { ...preset, content: defaultImageStyleRule.content };
      }
      return preset;
    });
  }
  if (Number(parsed.configVersion || 0) < 22 && Array.isArray(merged.globalPresets)) {
    const defaultImageStyleRule = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-image-style",
    );
    merged.globalPresets = merged.globalPresets.map((preset) => {
      const content = String(preset.content || "").trim();
      if (
        preset.id === "preset-image-style" &&
        content.startsWith(OLD_IMAGE_STYLE_RULE_PREFIX) &&
        content.includes(OLD_IMAGE_STYLE_RULE_SPARSE_TEXT_PHRASE) &&
        defaultImageStyleRule
      ) {
        return { ...preset, content: defaultImageStyleRule.content };
      }
      return preset;
    });
  }
  if (Number(parsed.configVersion || 0) < 23 && Array.isArray(merged.globalPresets)) {
    const defaultImageStyleRule = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-image-style",
    );
    merged.globalPresets = merged.globalPresets.map((preset) => {
      const content = String(preset.content || "").trim();
      if (
        preset.id === "preset-image-style" &&
        content.startsWith(OLD_IMAGE_STYLE_RULE_PREFIX) &&
        content.includes(OLD_IMAGE_STYLE_RULE_SCENE_TEXT_PHRASE) &&
        defaultImageStyleRule
      ) {
        return { ...preset, content: defaultImageStyleRule.content };
      }
      return preset;
    });
  }
  if (Number(parsed.configVersion || 0) < 26 && Array.isArray(merged.globalPresets)) {
    const defaultInteractionPreset = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-interaction-global",
    );
    if (
      defaultInteractionPreset &&
      !merged.globalPresets.some((preset) => preset.id === defaultInteractionPreset.id)
    ) {
      merged.globalPresets = [
        ...merged.globalPresets,
        defaultInteractionPreset,
      ];
    }
  }
  if (Number(parsed.configVersion || 0) < 27 && Array.isArray(merged.globalPresets)) {
    const defaultImagePreset = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-image-global",
    );
    merged.globalPresets = merged.globalPresets.map((preset) => {
      const content = String(preset.content || "").trim();
      if (
        preset.id === "preset-image-global" &&
        defaultImagePreset &&
        (content === OLD_DEFAULT_IMAGE_PRESET_V26 ||
          content.includes("NPCs, crowds, enemies, and companions may appear when appropriate"))
      ) {
        return { ...preset, content: defaultImagePreset.content };
      }
      return preset;
    });
  }
  if (Number(parsed.configVersion || 0) < 28 && Array.isArray(merged.globalPresets)) {
    const defaultImagePreset = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-image-global",
    );
    merged.globalPresets = merged.globalPresets.map((preset) => {
      const content = String(preset.content || "").trim();
      if (
        preset.id === "preset-image-global" &&
        defaultImagePreset &&
        content === OLD_DEFAULT_IMAGE_PRESET_V27
      ) {
        return { ...preset, content: defaultImagePreset.content };
      }
      return preset;
    });
  }
  if (Number(parsed.configVersion || 0) < 33 && Array.isArray(merged.globalPresets)) {
    const defaultImageStyleRule = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-image-style",
    );
    merged.globalPresets = merged.globalPresets.map((preset) => {
      const content = String(preset.content || "").trim();
      if (
        preset.id === "preset-image-style" &&
        defaultImageStyleRule &&
        (content.includes("英文视觉提示词") ||
          content.includes("360°全景图应模拟") ||
          content.includes("眼高约 1.7-1.8 米"))
      ) {
        return { ...preset, content: defaultImageStyleRule.content };
      }
      return preset;
    });
  }
  if (Number(parsed.configVersion || 0) < 34 && Array.isArray(merged.globalPresets)) {
    const defaultImageStyleRule = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-image-style",
    );
    merged.globalPresets = merged.globalPresets.map((preset) => {
      const content = String(preset.content || "").trim();
      if (
        preset.id === "preset-image-style" &&
        defaultImageStyleRule &&
        (content.includes(OLD_IMAGE_STYLE_RULE_VERBOSE_V33_PHRASE) ||
          content.includes("360规则或第一人称规则"))
      ) {
        return { ...preset, content: defaultImageStyleRule.content };
      }
      return preset;
    });
  }
  if (Number(parsed.configVersion || 0) < 35 && Array.isArray(merged.globalPresets)) {
    const defaultImageStyleRule = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-image-style",
    );
    merged.globalPresets = merged.globalPresets.map((preset) => {
      const content = String(preset.content || "").trim();
      if (
        preset.id === "preset-image-style" &&
        defaultImageStyleRule &&
        content === OLD_IMAGE_STYLE_RULE_V34
      ) {
        return { ...preset, content: defaultImageStyleRule.content };
      }
      return preset;
    });
  }
  if (Number(parsed.configVersion || 0) < 39 && Array.isArray(merged.globalPresets)) {
    const defaultImageStyleRule = defaultSettings.globalPresets.find(
      (preset) => preset.id === "preset-image-style",
    );
    merged.globalPresets = merged.globalPresets.map((preset) => {
      const content = String(preset.content || "").trim();
      if (
        preset.id === "preset-image-style" &&
        defaultImageStyleRule &&
        content === OLD_IMAGE_STYLE_RULE_V38
      ) {
        return { ...preset, content: defaultImageStyleRule.content };
      }
      return preset;
    });
  }

  return merged;
}

function readBrowserRecord(key: string) {
  try { return localStorage.getItem(key); }
  catch { return null; }
}

export function loadSettings(): GameSettings {
  const saved = readBrowserRecord(SETTINGS_STORAGE_KEY);
  const initial = import.meta.env?.VITE_LOCAL_PLAYTEST === "yes"
    ? { ...defaultSettings, textBaseUrl: "", textModel: "", imageBaseUrl: "", imageModel: "" }
    : defaultSettings;
  if (!saved) return initial;

  try {
    const parsed = JSON.parse(saved);
    const migrated = migrateSettings(parsed);
    if (JSON.stringify(parsed) !== JSON.stringify(migrated)) {
      saveSettings(migrated);
    }
    return migrated;
  } catch {
    return initial;
  }
}

export function saveSettings(settings: GameSettings) {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

export function loadScenarios(
  fallback: Scenario[],
  options: { persistMigrations?: boolean } = {},
): Scenario[] {
  const saved = readBrowserRecord(SCENARIOS_STORAGE_KEY);
  if (!saved) {
    return sanitizeBaicangPortraitVariantsInData(prepareScenariosForPlayOrSave(fallback)).data;
  }

  try {
    const parsed = JSON.parse(saved);
    if (parsed && Array.isArray(parsed) && parsed.length > 0) {
      const fallbackById = new Map(fallback.map((scenario) => [scenario.id, scenario]));
      const parsedIds = new Set<string>();
      let changed = false;
      const migrated: Scenario[] = parsed.map((scenario: Scenario) => {
        parsedIds.add(scenario.id);
        const builtIn = fallbackById.get(scenario.id);
        if (!builtIn) {
          return {
            ...scenario,
            playerIdentity: String(scenario.playerIdentity || "").trim(),
            startingLocation: String(scenario.startingLocation || "").trim(),
            seedLocations: normalizeTextList(scenario.seedLocations),
            mapRegions: normalizeMapRegions(scenario.mapRegions),
            presetLocations: normalizePresetLocations(scenario.presetLocations),
            openingScenes: normalizeOpeningScenes(scenario.openingScenes),
            openingFirstMomentEvent: normalizeOpeningFirstMomentEvent(
              scenario.openingFirstMomentEvent,
            ),
            mainObjective: String(scenario.mainObjective || "").trim(),
            locationDesignGuide: String(scenario.locationDesignGuide || "").trim(),
            characterArtGuide: String(scenario.characterArtGuide || "").trim(),
            initialWorldState: normalizeWorldState(scenario.initialWorldState),
            paragraphCount: normalizeParagraphCount(scenario.paragraphCount),
            imageCount: "1",
            imagePosition: SINGLE_IMAGE_POSITION,
          };
        }

        const refreshBuiltInCover =
          shouldForceBuiltInCover(scenario) || shouldRefreshBuiltInCover(scenario, builtIn);
        const refreshBuiltInStyleReferenceImages = shouldRefreshBuiltInStyleReferenceImages(
          scenario,
          builtIn,
        );
        const refreshBuiltInCharacterReferenceImage =
          shouldRefreshBuiltInCharacterReferenceImage(scenario, builtIn) ||
          (!builtIn.characterRefImage && Boolean(scenario.characterRefImage));
        const characterProfiles = mergeBuiltInCharacterProfiles(scenario, builtIn);
        const refreshBuiltInCharacterProfiles = characterProfiles !== scenario.characterProfiles;
        const refreshBuiltInOpeningScenes = shouldRefreshBuiltInOpeningScenes(
          scenario,
          builtIn,
        );
        const mapBlueprint = mergeBuiltInMapBlueprint(scenario, builtIn);
        const textIdentity = getBuiltInTextIdentity(scenario, builtIn);
        const statusPanel = mergeBuiltInStatusPanel(scenario, builtIn);
        const refreshBuiltInStatusPanel = statusPanel !== scenario.statusPanel;
        const refreshBuiltInAuthoringDefaults = shouldRefreshBuiltInAuthoringDefaults(
          scenario,
          builtIn,
        );
        const refreshBuiltInVisualPrompts = shouldRefreshBuiltInVisualPrompts(scenario, builtIn);
        const shouldRefreshBuiltIn =
          Boolean(builtIn.isBuiltin) &&
          (refreshBuiltInCover ||
            refreshBuiltInOpeningScenes ||
            refreshBuiltInStyleReferenceImages ||
            refreshBuiltInCharacterReferenceImage ||
            refreshBuiltInCharacterProfiles ||
            refreshBuiltInStatusPanel ||
            refreshBuiltInAuthoringDefaults ||
            refreshBuiltInVisualPrompts ||
            textIdentity.changed ||
            mapBlueprint.changed ||
            scenario.isBuiltin !== builtIn.isBuiltin);

        if (shouldRefreshBuiltIn) {
          const coverImage =
            refreshBuiltInCover ? builtIn.coverImage : scenario.coverImage || builtIn.coverImage;
          const styleReferenceImages = refreshBuiltInStyleReferenceImages
            ? normalizeStyleReferenceImages(builtIn.styleReferenceImages, builtIn.referenceImage)
            : normalizeStyleReferenceImages(
                scenario.styleReferenceImages,
                scenario.referenceImage || builtIn.referenceImage,
              );
          const referenceImage = styleReferenceImages[0] || builtIn.referenceImage;
          const characterRefImage = refreshBuiltInCharacterReferenceImage
            ? builtIn.characterRefImage
            : scenario.characterRefImage || builtIn.characterRefImage || "";

          changed = true;
          return {
            ...builtIn,
            ...scenario,
            title: textIdentity.title,
            description: textIdentity.description,
            systemPrompt: textIdentity.systemPrompt,
            playerIdentity: refreshBuiltInAuthoringDefaults
              ? builtIn.playerIdentity
              : scenario.playerIdentity ?? builtIn.playerIdentity,
            customOpening: refreshBuiltInAuthoringDefaults
              ? builtIn.customOpening
              : scenario.customOpening ?? builtIn.customOpening,
            openingSceneScript: scenario.openingSceneScript ?? builtIn.openingSceneScript,
            seedLocations: refreshBuiltInAuthoringDefaults
              ? normalizeTextList(builtIn.seedLocations)
              : normalizeTextList(scenario.seedLocations || builtIn.seedLocations),
            mainObjective: refreshBuiltInAuthoringDefaults
              ? builtIn.mainObjective
              : scenario.mainObjective ?? builtIn.mainObjective,
            imagePrompt: refreshBuiltInAuthoringDefaults
              ? builtIn.imagePrompt
              : refreshBuiltInVisualPrompts
                ? builtIn.imagePrompt
                : scenario.imagePrompt ?? builtIn.imagePrompt,
            locationDesignGuide: refreshBuiltInAuthoringDefaults
              ? builtIn.locationDesignGuide
              : refreshBuiltInVisualPrompts
                ? builtIn.locationDesignGuide
                : scenario.locationDesignGuide ?? builtIn.locationDesignGuide,
            characterArtGuide: refreshBuiltInAuthoringDefaults
              ? builtIn.characterArtGuide
              : refreshBuiltInVisualPrompts
                ? builtIn.characterArtGuide
                : scenario.characterArtGuide ?? builtIn.characterArtGuide,
            mapRegions: mapBlueprint.mapRegions,
            presetLocations: mapBlueprint.presetLocations,
            openingScenes: mergeBuiltInOpeningScenes(scenario, builtIn),
            openingFirstMomentEvent: normalizeOpeningFirstMomentEvent(
              refreshBuiltInAuthoringDefaults
                ? builtIn.openingFirstMomentEvent
                : scenario.openingFirstMomentEvent || builtIn.openingFirstMomentEvent,
            ),
            isBuiltin: builtIn.isBuiltin,
            paragraphCount: normalizeParagraphCount(
              scenario.paragraphCount || builtIn.paragraphCount,
              builtIn.paragraphCount || "4",
            ),
            imageCount: "1",
            imagePosition: SINGLE_IMAGE_POSITION,
            puzzleModeEnabled:
              scenario.puzzleModeEnabled ?? builtIn.puzzleModeEnabled,
            statusPanel,
            initialWorldState: refreshBuiltInAuthoringDefaults
              ? normalizeWorldState(builtIn.initialWorldState)
              : isRecord(scenario.initialWorldState)
                ? normalizeWorldState(scenario.initialWorldState)
                : normalizeWorldState(builtIn.initialWorldState),
            coverImage,
            styleReferenceImages,
            referenceImage,
            characterRefImage,
            characterProfiles,
          };
        }

        const coverImage =
          refreshBuiltInCover ? builtIn.coverImage : scenario.coverImage || builtIn.coverImage;
        const styleReferenceImages = refreshBuiltInStyleReferenceImages
          ? normalizeStyleReferenceImages(builtIn.styleReferenceImages, builtIn.referenceImage)
          : normalizeStyleReferenceImages(
              scenario.styleReferenceImages,
              scenario.referenceImage || builtIn.referenceImage,
            );
        const referenceImage = styleReferenceImages[0] || builtIn.referenceImage;
        const characterRefImage = refreshBuiltInCharacterReferenceImage
          ? builtIn.characterRefImage
          : scenario.characterRefImage || builtIn.characterRefImage || "";

        return {
          ...builtIn,
          ...scenario,
          title: textIdentity.title,
          description: textIdentity.description,
          systemPrompt: textIdentity.systemPrompt,
          coverImage,
          styleReferenceImages,
          referenceImage,
          characterRefImage,
          playerIdentity: scenario.playerIdentity ?? builtIn.playerIdentity,
          startingLocation: scenario.startingLocation ?? builtIn.startingLocation,
          seedLocations: normalizeTextList(scenario.seedLocations || builtIn.seedLocations),
          mapRegions: mapBlueprint.mapRegions,
          presetLocations: mapBlueprint.presetLocations,
          openingScenes: normalizeOpeningScenes(
            scenario.openingScenes || builtIn.openingScenes,
          ),
          openingFirstMomentEvent: normalizeOpeningFirstMomentEvent(
            scenario.openingFirstMomentEvent || builtIn.openingFirstMomentEvent,
          ),
          mainObjective: scenario.mainObjective ?? builtIn.mainObjective,
          locationDesignGuide: scenario.locationDesignGuide ?? builtIn.locationDesignGuide,
          characterArtGuide: scenario.characterArtGuide ?? builtIn.characterArtGuide,
          characterProfiles,
          initialWorldState: isRecord(scenario.initialWorldState)
            ? normalizeWorldState(scenario.initialWorldState)
            : normalizeWorldState(builtIn.initialWorldState),
          paragraphCount: normalizeParagraphCount(
            scenario.paragraphCount || builtIn.paragraphCount,
            builtIn.paragraphCount || "4",
          ),
          imageCount: "1",
          imagePosition: SINGLE_IMAGE_POSITION,
          puzzleModeEnabled:
            scenario.puzzleModeEnabled ?? builtIn.puzzleModeEnabled,
          statusPanel,
        };
      });

      for (const scenario of fallback) {
        if (!parsedIds.has(scenario.id)) {
          changed = true;
          migrated.push({
            ...scenario,
            seedLocations: normalizeTextList(scenario.seedLocations),
            mapRegions: normalizeMapRegions(scenario.mapRegions),
            presetLocations: normalizePresetLocations(scenario.presetLocations),
            openingScenes: normalizeOpeningScenes(scenario.openingScenes),
            openingFirstMomentEvent: normalizeOpeningFirstMomentEvent(
              scenario.openingFirstMomentEvent,
            ),
            initialWorldState: normalizeWorldState(scenario.initialWorldState),
            paragraphCount: normalizeParagraphCount(scenario.paragraphCount),
            imageCount: "1",
            imagePosition: SINGLE_IMAGE_POSITION,
          });
        }
      }

      const preparedMigrated = prepareScenariosForPlayOrSave(migrated);
      const cleaned = sanitizeBaicangPortraitVariantsInData(preparedMigrated);
      if (options.persistMigrations !== false && (
        changed ||
        cleaned.changed ||
        JSON.stringify(migrated) !== JSON.stringify(preparedMigrated)
      )) {
        saveScenarios(cleaned.data);
      }

      return cleaned.data;
    }
  } catch (error) {
    if (error instanceof LocationImagePromptBudgetError) throw error;
    return sanitizeBaicangPortraitVariantsInData(prepareScenariosForPlayOrSave(fallback)).data;
  }

  return sanitizeBaicangPortraitVariantsInData(prepareScenariosForPlayOrSave(fallback)).data;
}

export async function loadScenariosFromLocalProjectLibrary(
  fallback: Scenario[],
): Promise<Scenario[] | null> {
  const fallbackById = new Map(fallback.map(scenario => [scenario.id, scenario]));
  const saved = await loadLocalScenarioLibrary(scenario => {
    const builtIn = fallbackById.get(scenario.id);
    return prepareLibraryCard(builtIn?.isBuiltin ? { ...builtIn, ...scenario, isBuiltin: true } : scenario);
  });
  // Only a missing file may be initialized. A saved empty library stays empty.
  if (!saved?.length) return saved;
  const savedIds = new Set(saved.map(scenario => scenario.id));
  const view = [...saved, ...fallback.filter(scenario => !savedIds.has(scenario.id)).map(prepareLibraryCard)];
  return view;
}

let latestScenarioSave: { result: Promise<void>; scenarios: Scenario[] } | undefined;

async function finishScenarioSave(save: NonNullable<typeof latestScenarioSave>) {
  try {
    try {
      await save.result;
    } catch (error) {
      if (isLocalScenarioLibraryConflictError(error)) {
        console.warn("A newer local project library is already saved; the stale page was not allowed to overwrite it.");
        return;
      }
      console.warn("Local project library is unavailable; using browser storage:", error);
      try {
        localStorage.setItem(SCENARIOS_STORAGE_KEY, JSON.stringify(save.scenarios));
      } catch (storageError) {
        console.warn("Browser scenario storage is also unavailable:", storageError);
      }
    }
    await backupCreatorProjects(save.scenarios)
      .catch((error) => console.warn("Creator directory backup unavailable:", error));
  } finally {
    if (latestScenarioSave === save) latestScenarioSave = undefined;
  }
}

// Only private snapshots are valid cache keys. A public editor object can be
// reused and modified again before the previous save completes.
const preparedCards = new WeakMap<Scenario, Scenario>();
function prepareLibraryCard(scenario: Scenario) {
  const prepared = sanitizeBaicangPortraitVariantsInData(prepareScenarioForPlayOrSave(scenario)).data;
  preparedCards.set(prepared, prepared);
  return prepared;
}

export function saveScenarios(scenarios: Scenario[], changedId?: string) {
  const snapshots = scenarios.map(card => captureCard(card, changedId));
  const cleaned = snapshots.map(card => {
    const cached = preparedCards.get(card);
    if (cached) return cached;
    const prepared = prepareLibraryCard(card);
    preparedCards.set(card, prepared);
    return prepared;
  });
  const result = queueScenarioSnapshots(cleaned, snapshots);
  // Coalesced writes also share one backup/fallback callback, not a retained
  // full-library closure for every progress event.
  if (latestScenarioSave?.result === result) {
    latestScenarioSave.scenarios = cleaned;
    return;
  }
  latestScenarioSave = { result, scenarios: cleaned };
  void finishScenarioSave(latestScenarioSave);
}
