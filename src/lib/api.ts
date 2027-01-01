import { dialogueCastForRequest, readDialogueStream } from "./dialogueStream";
import { eventForSpeakers, storyPreference } from "../../shared/dailyChronicle";
import { textConnection } from "./modelConnection";
import { isAiRulebookPatchId } from "../../shared/aiContentRules";
import { readJourney, type Arrival } from "../../shared/journey";
import { characterDesignInputs } from "../../shared/characterDesignReferences";
import { parseCgMoment } from "../../shared/interactionCg";
import { formatOpeningPremiseSummaryForPrompt, type ScenarioOpeningSceneScript } from "../../shared/worldOpening";
import type { GameSettings } from "../config/defaultSettings";
import { buildCreatorRegionFillRequest, buildCreatorVisualBriefRequest, stringifyCreatorTextRequest } from "../../shared/creatorTextRequests";
export { summarizeConnectedLocationForVisualBrief } from "../../shared/locationVisualBriefContext";
import { acceptCreatorResearchReport, fetchCreatorAware as fetch } from "./creatorResearchClient";
import type { RegionResearchEvent } from "../../shared/creatorRegionResearch";
import { buildCreatorRegionPlanInput } from "../../shared/creatorRegionPlan";
import { buildJointPlanningInput, type JointPlanningEvent } from "../../shared/creatorJointPlanning";
import type { ConnectedSceneEvent, CreatorPassage } from "../../shared/creatorConnectedScenes";
import { CREATOR_DEFAULT_CONNECTED_SCENE_STRATEGY } from "../../shared/creatorConnectionPolicy";
import { isCoordinatedCharacterPlanning, recommendCreatorCharacterCount } from "../../shared/creatorCharacterPlanning";
import type { CreatorWorldEditPatch } from "../../shared/creatorWorldEdits";
import { isCreatorRegionOnlyDraft } from "../../shared/creatorRegionOnlyDraft";
import { normalizeLocationImagePrompt, previousLocationImagePrompt } from "../../shared/locationImagePrompt";
import type { MapDepthAsset, DialogueEraActionContext } from "../types/game";
import {
  deleteLocalWorldSave,
  duplicateLocalWorldSave,
  listLocalWorldSaves,
  readLocalWorldSave,
  renameLocalWorldSave,
  writeLocalWorldSave,
} from "./localWorldSaves";
import { normalizeStyleReferenceImages } from "./scenarioDefaults";
import { buildTextContextPackMeta } from "./textContextPack";
import { projectMediaSlots } from "./creatorProjectMedia";
import { readProjectAsset } from "./creatorProjectAssets";
import { mergeCreatorDossierArtProfile } from "./characterDossiers";
import { IMAGE_STYLE_REFERENCE_INPUTS_ENABLED } from "./imagePromptRules";
import { normalizeCharacterPortraitLibraryTarget } from "../../shared/characterPortraitLibrary";
import type { CharacterPortraitWorldContext } from "../../shared/characterPortraitLibrary";
import type {
  RuntimeRegionMapContext,
  RuntimeRegionPlan,
} from "./runtimeRegionPlan";
import type {
  ActionResolution,
  CharacterStateCandidatePlan,
  CharacterStatePackageResult,
  DirectorCard,
  DirectorCardKind,
  DialogueTurn,
  DirectorEventBoard,
  DirectedEventTurnResult,
  LightSceneBlueprint,
  LightSceneDirectorPlan,
  LightSceneHotspotPlacement,
  LightSceneRegistryPlan,
  RuntimeEventMine,
  LiveWorldEvent,
  SceneEventParticipant,
  RegionActionPayload,
  RoundData,
  Scenario,
  CharacterPortraitActionPlan,
  CharacterPortraitStatePlan,
  ScenarioMapRegion,
  ScenarioCharacterPortraitVariant,
  ScenarioCharacterProfile,
  ScenarioCharacterRosterEntry,
  ScenarioCharacterRosterDraft,
  ScenarioCharacterLocationDraft,
  ScenarioGameplayLoop,
  ScenarioCreatorSession,
  ScenarioPresetLocation,
  ScenarioStatusPanel,
  SceneDirectorEntityRole,
  SceneDirectorEventType,
  SceneHotspot,
  SceneImageVariant,
  SceneMapPlacement,
  SceneSnapshot,
  SceneStreamEvent,
  SpaceTopology,
  StatusPanelUpdate,
  StatusPanelValues,
  WorldCharacterState,
  WorldInventoryItemType,
  WorldState,
  WorldStateUpdate,
  ProjectWorkflowDocument,
  ProviderRequestTrace,
  IllustratedRegionMapTile,
  WorldSaveData,
  WorldSaveSession,
  WorldSaveStorage,
  WorldSaveSummary,
  SharedContextProfile,
} from "../types/game";

const providerTraceByResult = new WeakMap<object, ProviderRequestTrace[]>();

function textOnlyCharacterArtStyle(style: Scenario["characterArtStyle"]) {
  if (!style || IMAGE_STYLE_REFERENCE_INPUTS_ENABLED) return style;
  return { ...style, referenceImages: [] };
}

function characterDesignCharacterArtStyle(
  style: Scenario["characterArtStyle"],
) {
  if (!style) return style;
  return {
    ...style,
    referenceImages: (style.referenceImages || [])
      .filter((reference) => Boolean(reference.image || reference.cutoutImage))
      .slice(0, 1),
  };
}

function rememberProviderTrace<T>(result: T, envelope: any): T {
  if (
    result &&
    typeof result === "object" &&
    Array.isArray(envelope?.providerTrace)
  ) {
    providerTraceByResult.set(result as object, envelope.providerTrace);
  }
  return result;
}

export function getProviderRequestTrace(
  result: unknown,
): ProviderRequestTrace[] {
  return result && typeof result === "object"
    ? (providerTraceByResult.get(result as object) || []).map((trace) => ({
        ...trace,
      }))
    : [];
}

export function attachProviderRequestTrace<T extends object>(
  result: T,
  traces: ProviderRequestTrace[],
): T {
  if (traces.length)
    providerTraceByResult.set(
      result,
      traces.map((trace) => ({ ...trace })),
    );
  return result;
}

export interface ImageOptionsResult {
  models?: string[];
  samplers?: string[];
}

export type ImageResolutionProbeResult = {
  requestedSize: string;
  providerReportedSize?: string;
  rawReturnedSize: string;
  exactMatch: boolean;
  normalized: false;
  imageUrl: string;
  model: string;
  durationMs: number;
};

export interface PreloadEntrySuggestion {
  shouldPreload: boolean;
  label: string;
  actionText?: string;
  targetDescription?: string;
  imagePromptHint?: string;
  reason?: string;
  confidence?: number;
  selection: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

export interface EntryTransitionPlan {
  title: string;
  label?: string;
  actionText?: string;
  recognizedTarget?: string;
  targetDescription?: string;
  imagePromptHint?: string;
  spaceTopology?: SpaceTopology;
  mapPlacement?: SceneMapPlacement;
  reason?: string;
  confidence?: number;
}

export interface OpeningHotspotPlacement {
  destinationLocationId: string;
  label: string;
  actionText?: string;
  reason?: string;
  confidence?: number;
  /** How the route anchor was obtained. AI/vision is the normal path; the
   * mechanical value is used only when visual placement is unavailable. */
  placementSource?: "vision" | "mechanical_fallback";
  /** false: no standable surface leads there (water, sky); the marker stands at the opening. */
  walkable?: boolean;
  x: number;
  y: number;
  width?: number;
  height?: number;
  yaw?: number;
  pitch?: number;
  bounds?: {
    minYaw?: number;
    maxYaw?: number;
    minPitch?: number;
    maxPitch?: number;
    minX?: number;
    maxX?: number;
    minY?: number;
    maxY?: number;
  };
}

export interface LightInteractionHotspotSuggestion {
  id?: string;
  type: "note" | "dialogue";
  label: string;
  content?: string;
  entityKind?: SceneDirectorEntityRole;
  entityName?: string;
  interactionMode?: "dialogue" | "inspect" | "use";
  objectClass?: "background" | "scene" | "independent" | "fixed";
  pickupMode?: "none" | "allowed" | "requires_condition";
  pickupDisabledReason?: string;
  pickupItemId?: string;
  pickupItemName?: string;
  pickupItemType?: WorldInventoryItemType;
  pickupQuantity?: number;
  pickupDescription?: string;
  pickupUsable?: boolean;
  pickupRemoveHotspot?: boolean;
  confidence?: number;
  reason?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  yaw?: number;
  pitch?: number;
  bounds?: {
    minYaw?: number;
    maxYaw?: number;
    minPitch?: number;
    maxPitch?: number;
    minX?: number;
    maxX?: number;
    minY?: number;
    maxY?: number;
  };
}

export type DialogueLineResult = {
  text: string;
  cgMoment?: import("../../shared/interactionCg").CgMoment;
  characterReferenceImage?: string;
  gameplayActionId?: string;
  statusUpdates?: StatusPanelUpdate[];
  worldUpdates?: WorldStateUpdate[];
  worldRumor?: string | null;
  portraitVariantId?: string;
  portraitMood?: string;
  hotspotUpdates?: Partial<
    Pick<
      SceneHotspot,
      | "pickupMode"
      | "pickupDisabledReason"
      | "pickupItemId"
      | "pickupItemName"
      | "pickupItemType"
      | "pickupQuantity"
      | "pickupDescription"
      | "pickupUsable"
      | "pickupRemoveHotspot"
      | "objectClass"
    >
  >;
  audit?: {
    prompt: string;
    rawText: string;
    normalized: Omit<DialogueLineResult, "audit">;
    model?: string;
    provider?: string;
    status?: string;
  };
};

export type RegionInteractionHotspotPlan = {
  entityKind: SceneDirectorEntityRole;
  entityName: string;
  interactionMode: "dialogue" | "inspect" | "use";
  label?: string;
  initialText?: string;
  focusVisualKind?: "character" | "object" | "paper" | "screen" | "device";
  focusDisplayMode?:
    "dialogue-portrait" | "dialogue-bust" | "inspect-object" | "readable-panel";
  objectClass?: "background" | "scene" | "independent" | "fixed";
  pickupMode?: "none" | "allowed" | "requires_condition";
  pickupDisabledReason?: string;
  pickupItemId?: string;
  pickupItemName?: string;
  pickupItemType?: WorldInventoryItemType;
  pickupQuantity?: number;
  pickupDescription?: string;
  pickupUsable?: boolean;
  pickupRemoveHotspot?: boolean;
  recognizedTarget?: string;
  reason?: string;
  confidence?: number;
};

export type CharacterDesignImageResult = {
  referenceImage: {
    id: string;
    image: string;
    cutoutImage?: string;
    cutoutMeta?: Record<string, unknown>;
    prompt?: string;
    usage: "identity";
    note: string;
    researchSources?: Array<{ title: string; url: string }>;
    researchImageCount?: number;
    researchReused?: boolean;
    researchDesignNotes?: string;
    researchReferenceUrls?: string[];
    researchReferenceDiagnostics?: Array<{
      attempt: number;
      url: string;
      reason: string;
    }>;
    researchMode?: "reference_only" | "reference_and_design_notes";
    researchFallbackToTextOnly?: boolean;
    createdAt?: number;
  };
  prompt: string;
  createdAt: number;
};

export type CharacterDesignImageBatchEvent = {
  profileId: string;
  name: string;
  ok: boolean;
  result?: CharacterDesignImageResult;
  error?: string;
  elapsedMs: number;
};

export type CharacterDossierDraftResult = {
  profile: ScenarioCharacterProfile;
  fallback?: boolean;
  warning?: string;
  audit?: {
    prompt: string;
    rawText: string;
    normalized: ScenarioCharacterProfile;
    model?: string;
    provider?: string;
    status?: string;
  };
};

export type CharacterDossierBatchItemResult = {
  index: number;
  ok: boolean;
  result?: CharacterDossierDraftResult;
  error?: string;
};

export type CreatorConceptImageResult = {
  image: string;
  prompt: string;
  createdAt: number;
  timings?: {
    totalMs: number;
    referencePreparationMs: number;
    requestPreparationMs?: number;
    providerRequestMs?: number;
    providerBodyMs?: number;
    imageResolveMs?: number;
    validationAndPersistMs?: number;
  };
};

export type CharacterPortraitVariantsResult = {
  variants: ScenarioCharacterPortraitVariant[];
};

export type CharacterPortraitBatchEvent = {
  profileId: string;
  name: string;
  ok: boolean;
  result?: CharacterPortraitVariantsResult;
  error?: string;
  elapsedMs: number;
};

export type BreachVisualOverrideResult = {
  image: string;
  cutoutImage?: string;
  cutoutMeta?: Record<string, unknown>;
  prompt: string;
  promptDebug?: Record<string, unknown>;
  timings?: {
    designMs?: number;
    imageGenerationMs?: number;
    cutoutMs?: number;
    totalMs?: number;
  };
  createdAt: number;
};

export type CharacterPortraitVariantPromptPlanResult = {
  variants: Array<{
    label: string;
    mood?: string;
    note: string;
  }>;
  fallback?: boolean;
};

export type CharacterPortraitLibraryPlanResult = {
  states: CharacterPortraitStatePlan[];
  fallback?: boolean;
};

export type RuntimeEventMinePlanResult = {
  mines: RuntimeEventMine[];
  skipped?: boolean;
  reason?: string;
};

export type DirectorCardPlanResult = {
  cards: DirectorCard[];
  skipped?: boolean;
  reason?: string;
};

export type MapBlueprintDraftResult = {
  characterProfiles?: Scenario["characterProfiles"];
  characterRoster?: NonNullable<Scenario["creativeBrief"]>["characterRoster"];
  regions?: ScenarioMapRegion[];
  locations: ScenarioPresetLocation[];
  mapSpaces?: Scenario["mapSpaces"];
  mapPortals?: Scenario["mapPortals"];
  notes?: string[];
};

export type MapRegionPlanResult = {
  locations?: ScenarioPresetLocation[];
  sceneLinks?: string[][];
  regionCatalog?: import("../../shared/creatorRegionPlan").CreatorRegionCatalog;
  planningReview?: import("../../shared/creatorRegionPlan").CreatorRegionPlanReview;
  regions: ScenarioMapRegion[];
  mapSpaces?: Scenario["mapSpaces"];
  notes?: string[];
};

export type LocationVisualBriefResult = {
  briefs: Array<{
    id: string;
    imagePromptHint: string;
  }>;
  failures?: Array<{ id: string; name: string; error: string }>;
  notes?: string[];
};

export type CreativeWorldPlanResult = {
  worldResearchCheckpoint?: import("../../shared/creatorRegionResearch").RegionResearchCheckpoint;
  worldSourceMode?: NonNullable<Scenario["creativeBrief"]>["worldSourceMode"];
  worldSourceName?: string;
  planText: string;
  title?: string;
  description?: string;
  playerIdentity?: string;
  startingLocation?: string;
  seedLocations?: string[];
  mainObjective?: string;
  economyGuide?: string;
  systemPrompt?: string;
  imagePrompt?: string;
  worldTimeOfDay?: string;
  locationDesignGuide?: string;
  characterArtGuide?: string;
  worldSpaceStructure?: string;
  worldCharacterStructure?: string;
  sceneConceptPrompt?: string;
  characterConceptPrompt?: string;
  characterProfiles?: ScenarioCharacterProfile[];
  statusPanel?: ScenarioStatusPanel;
  equipmentSlots?: Scenario["equipmentSlots"];
  itemDefinitions?: Scenario["itemDefinitions"];
  initialWorldState?: Partial<WorldState>;
  mapRegions?: ScenarioMapRegion[];
  presetLocations?: ScenarioPresetLocation[];
  openingFirstMomentEvent?: Scenario["openingFirstMomentEvent"];
  recommendedRegionCount?: number;
  regionCountReason?: string;
  recommendedCharacterCount?: number;
  characterCountReason?: string;
  gameplayLoops?: ScenarioGameplayLoop[];
  notes?: string[];
  audit?: {
    prompt: string;
    rawText: string;
    normalized: {
      planText: string;
      title?: string;
      description?: string;
      playerIdentity?: string;
      mainObjective?: string;
      systemPrompt?: string;
      imagePrompt?: string;
      locationDesignGuide?: string;
      characterArtGuide?: string;
      gameplayLoops?: ScenarioGameplayLoop[];
      notes?: string[];
    };
    model?: string;
    provider?: string;
    status?: string;
  };
};

export type CharacterRosterResult = {
  roster: ScenarioCharacterRosterEntry[];
  regionalCharacterPlans?: Array<{
    regionId: string;
    characters: Array<{
      name: string;
      role?: string;
      reason?: string;
      supportingLocationIds?: string[];
    }>;
    uncoveredNeeds?: string[];
  }>;
  worldCharacterPlans?: Array<{
    name: string;
    role?: string;
    reason?: string;
  }>;
  notes?: string[];
};

export type CharacterLocationPlanResult = CharacterRosterResult & {
  presenceRulesByCharacterId?: Record<string, string>;
  sceneGroups: Array<{
    locationId: string;
    characters: Array<{ characterId: string; weight: number }>;
  }>;
  selectedLocationIds?: string[];
  coveragePercent?: number;
  selectionNotes?: string[];
  regionalBasePlans?: Array<{
    regionId: string;
    groups: Array<{
      locationId: string;
      characters: Array<{ characterId: string; weight: number }>;
    }>;
    notes?: string[];
  }>;
};

export type CreativeWorldPlanApplyResult = {
  worldSourceMode?: NonNullable<Scenario["creativeBrief"]>["worldSourceMode"];
  worldSourceName?: string;
  planText?: string;
  title?: string;
  description?: string;
  playerIdentity?: string;
  startingLocation?: string;
  seedLocations?: string[];
  mainObjective?: string;
  economyGuide?: string;
  systemPrompt?: string;
  imagePrompt?: string;
  worldTimeOfDay?: string;
  locationDesignGuide?: string;
  characterArtGuide?: string;
  worldSpaceStructure?: string;
  worldCharacterStructure?: string;
  sceneConceptPrompt?: string;
  characterConceptPrompt?: string;
  characterProfiles?: ScenarioCharacterProfile[];
  statusPanel?: ScenarioStatusPanel;
  equipmentSlots?: Scenario["equipmentSlots"];
  itemDefinitions?: Scenario["itemDefinitions"];
  initialWorldState?: Partial<WorldState>;
  mapRegions?: ScenarioMapRegion[];
  presetLocations?: ScenarioPresetLocation[];
  openingFirstMomentEvent?: Scenario["openingFirstMomentEvent"];
  notes?: string[];
};

export type CreatorPromptPreviewCall = {
  id: string;
  kind: "text" | "image" | "vision";
  promptId: string;
  label: string;
  apiPath: string;
  prompt: string;
  inputImages: Array<{ label: string }>;
  repeat?: string;
  source?: string;
  basePrompt?: string;
  promptLayers?: Array<{
    id: "action" | "runtime" | "boundary" | "quality";
    label: string;
    text: string;
    applied: boolean;
  }>;
  promptCoverage?: "action-template" | "common-image-exit";
  dynamicAdditions?: string[];
  request?: {
    method: "POST";
    endpoint: string;
    transport: string;
    model: string;
    outputFormat: "jpeg";
    outputCompression: 95;
    quality: string;
  };
  role?:
    | "direct-text-output"
    | "image-prompt-author"
    | "image-generation"
    | "vision-registration";
  roleLabel?: string;
  outputTarget?: string;
};

export type CreatorPromptPreviewResult = {
  step: number;
  stepLabel: string;
  actionId?: string;
  actionLabel?: string;
  willCallProvider: false;
  calls: CreatorPromptPreviewCall[];
  notes: string[];
};

export type RoundStreamEvent =
  | { type: "text"; nextRound: RoundData }
  | { type: "image"; index: number; url: string }
  | { type: "error"; message: string };

const API_BASE =
  typeof process !== "undefined" && process.env?.API_BASE_URL
    ? process.env.API_BASE_URL.replace(/\/$/, "")
    : `${((import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL || "").replace(/\/$/, "")}/api`;

function apiUrl(path: string): string {
  return `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
}

async function fetchWithClientTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number,
  label: string,
) {
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  const externalSignal = init.signal;
  const signal = externalSignal
    ? AbortSignal.any([externalSignal, controller.signal])
    : controller.signal;
  try {
    return await fetch(input, {
      ...init,
      signal,
    });
  } catch (error) {
    if (
      (error as Error)?.name === "AbortError" &&
      !externalSignal?.aborted &&
      controller.signal.aborted
    ) {
      throw new Error(
        `${label} 等待超过 ${Math.round(timeoutMs / 1000)} 秒，已跳过这一项。`,
      );
    }
    throw error;
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

// The creator route may contain two dependent model calls plus one bounded
// structural repair. Streaming callers receive heartbeats while those calls
// run; this limit is only the client-side wait for a response to become
// available, so it must not be shorter than the full text planning chain.
const CREATOR_PLAN_REQUEST_TIMEOUT_MS = 900000;

function isRetryableCreatorPlanError(error: unknown): boolean {
  const candidate = error as { retryable?: boolean; code?: string; message?: string } | undefined;
  if (candidate?.retryable) return true;
  if (["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EAI_AGAIN"].includes(candidate?.code || "")) {
    return true;
  }
  return /Failed to fetch|NetworkError|网络|连接|等待超过|超时/i.test(candidate?.message || "");
}

async function requestCreatorPlan(
  path: string,
  body: BodyInit,
  label: string,
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetchWithClientTimeout(apiUrl(path), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      }, CREATOR_PLAN_REQUEST_TIMEOUT_MS, label);
      if (!response.ok) {
        const rawError = await response.text();
        let details: any = undefined;
        try { details = JSON.parse(rawError); } catch { /* keep text fallback */ }
        const message = typeof details?.error === "string"
          ? details.error
          : typeof details?.message === "string"
            ? details.message
            : rawError || `Request failed with status ${response.status}`;
        const error = Object.assign(new Error(message), {
          worldResearchCheckpoint: details?.worldResearchCheckpoint,
          retryable: !details?.worldResearchCheckpoint && (
            response.status === 408 || response.status === 425 || response.status === 429 || response.status >= 500
          ),
        });
        throw error;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt >= 3 || !isRetryableCreatorPlanError(error)) throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError || `${label}失败`));
}

async function requestCreatorStream(
  path: string,
  body: BodyInit,
  label: string,
  signal?: AbortSignal,
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetchWithClientTimeout(
        apiUrl(path),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          signal,
        },
        CREATOR_PLAN_REQUEST_TIMEOUT_MS,
        label,
      );
      if (!response.ok) {
        const error = Object.assign(
          new Error(await readApiError(response)),
          {
            retryable:
              response.status === 408 ||
              response.status === 425 ||
              response.status === 429 ||
              response.status >= 500,
          },
        );
        throw error;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (signal?.aborted || attempt >= 3 || !isRetryableCreatorPlanError(error)) {
        throw error;
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(String(lastError || `${label}失败`));
}

function buildScenarioStructureBody(
  scenario: Scenario,
  options: { includeLocationDesignGuide?: boolean } = {},
) {
  return {
    scenarioPlayerIdentity: scenario.playerIdentity,
    scenarioStartingLocation: scenario.startingLocation,
    scenarioSeedLocations: scenario.seedLocations,
    scenarioPresetLocations: scenario.presetLocations,
    scenarioMainObjective: scenario.mainObjective,
    scenarioEconomyGuide: scenario.economyGuide,
    scenarioCharacterArtGuide:
      scenario.characterArtStyle?.prompt || scenario.characterArtGuide,
    scenarioCharacterArtStyle: textOnlyCharacterArtStyle(
      scenario.characterArtStyle,
    ),
    scenarioOpeningSceneBlueprint: scenario.openingSceneBlueprint,
    scenarioEquipmentSlots: scenario.equipmentSlots,
    scenarioItemDefinitions: scenario.itemDefinitions,
    ...(options.includeLocationDesignGuide
      ? { scenarioLocationDesignGuide: scenario.locationDesignGuide }
      : {}),
    ...(scenario.dialogueStyleGuide?.trim()
      ? { scenarioDialogueStyleGuide: scenario.dialogueStyleGuide.trim() }
      : {}),
  };
}

export function buildScenarioReferenceBody(scenario: Scenario) {
  if (!IMAGE_STYLE_REFERENCE_INPUTS_ENABLED) {
    return {
      scenarioRefImage: "",
      scenarioRefImages: [],
      scenarioCharRefImage: "",
    };
  }
  const [selectedReferenceImage] = normalizeStyleReferenceImages(
    scenario.styleReferenceImages,
    scenario.referenceImage,
  );
  const scenarioRefImages = selectedReferenceImage
    ? [selectedReferenceImage]
    : [];
  return {
    scenarioRefImage: scenarioRefImages[0] || "",
    scenarioRefImages,
    scenarioCharRefImage: "",
  };
}

async function readApiError(response: Response): Promise<string> {
  const text = await response.text();
  if (!text) return `Request failed with status ${response.status}`;
  if (/<html[\s>]/i.test(text) || /<body[\s>]/i.test(text)) {
    if (response.status === 504 || /504 Gateway Time-out/i.test(text)) {
      return "图片生成超时：上游生图服务超过网页代理等待时间。已保留旧图，请稍后重试。";
    }
    return `服务器返回了网页错误页，状态码 ${response.status}`;
  }

  try {
    const data = JSON.parse(text);
    const message =
      data?.error?.message || data?.error || data?.message || text;
    return typeof message === "string" ? message : JSON.stringify(message);
  } catch {
    return text;
  }
}

async function requestNdjsonBatch<T>(params: {
  path: string;
  body: unknown;
  timeoutMs: number;
  timeoutLabel: string;
  onResult?: (event: T) => void | Promise<void>;
}) {
  const controller = new AbortController();
  let timeoutId: ReturnType<typeof globalThis.setTimeout> | undefined;
  const resetIdleTimeout = () => {
    if (timeoutId) globalThis.clearTimeout(timeoutId);
    timeoutId = globalThis.setTimeout(
      () => controller.abort(),
      params.timeoutMs,
    );
  };
  resetIdleTimeout();
  try {
    const response = await fetch(apiUrl(params.path), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify(params.body),
    });
    if (!response.ok) throw new Error(await readApiError(response));
    if (!response.body)
      throw new Error(`${params.timeoutLabel}没有返回结果流。`);

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const events: T[] = [];
    let pending = "";
    const consumeLine = async (line: string) => {
      if (!line.trim()) return;
      const event = JSON.parse(line) as T;
      events.push(event);
      await params.onResult?.(event);
    };
    while (true) {
      const { value, done } = await reader.read();
      if (value?.length) resetIdleTimeout();
      pending += decoder.decode(value || new Uint8Array(), { stream: !done });
      const lines = pending.split("\n");
      pending = lines.pop() || "";
      for (const line of lines) await consumeLine(line);
      if (done) break;
    }
    await consumeLine(pending);
    return events;
  } catch (error) {
    if ((error as Error)?.name === "AbortError") {
      throw new Error(
        `${params.timeoutLabel}连续 ${Math.round(params.timeoutMs / 1000)} 秒没有新结果，已停止等待。`,
      );
    }
    throw error;
  } finally {
    if (timeoutId) globalThis.clearTimeout(timeoutId);
  }
}

type GenerateSceneParams = {
  action: string;
  currentScene: SceneSnapshot | null;
  sceneHistory: SceneSnapshot[];
  settings: GameSettings;
  activeScenario: Scenario;
  statusValues?: StatusPanelValues;
  worldState?: WorldState;
  worldCharacters?: Record<string, WorldCharacterState>;
  eventBoard?: DirectorEventBoard;
  gameSeed: number;
  forceInitial?: boolean;
  streamPreviewId?: string;
  signal?: AbortSignal;
};

function buildSceneRequestBody(params: GenerateSceneParams, stream = false) {
  return {
    textContextPack: buildTextContextPackMeta("scene_generation", [
      "author_bible",
      "visual_bible",
      "runtime_ledger",
      "director_board",
      "current_interaction",
      "recent_history",
    ]),
    action: params.action,
    currentScene: params.currentScene,
    sceneHistory: params.sceneHistory,
    settings: params.settings,
    scenarioTitle: params.activeScenario.title,
    scenarioDescription: params.activeScenario.description,
    ...buildScenarioStructureBody(params.activeScenario, {
      includeLocationDesignGuide: Boolean(params.forceInitial),
    }),
    scenarioPrompt: params.activeScenario.systemPrompt,
    scenarioOpeningPrompt: params.activeScenario.customOpening,
    scenarioImagePrompt: params.activeScenario.imagePrompt,
    scenarioStatusPanel: params.activeScenario.statusPanel,
    statusValues: params.statusValues,
    worldState: params.worldState,
    worldCharacters: params.worldCharacters,
    eventBoard: params.eventBoard,
    ...buildScenarioReferenceBody(params.activeScenario),
    scenarioCharacterProfiles: params.activeScenario.characterProfiles,
    coverImage: params.activeScenario.coverImage,
    paragraphCount: params.activeScenario.paragraphCount,
    imageCount: params.activeScenario.imageCount,
    imagePosition: params.activeScenario.imagePosition,
    puzzleModeEnabled: false,
    gameSeed: params.gameSeed,
    forceInitial: params.forceInitial,
    __streamPreviewId: params.streamPreviewId,
    stream,
  };
}

export async function generateScene(
  params: GenerateSceneParams,
): Promise<SceneSnapshot> {
  const response = await fetch(apiUrl("/generate-scene"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildSceneRequestBody(params)),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  if (!data?.scene) {
    throw new Error("Scene API returned no scene");
  }
  return data.scene as SceneSnapshot;
}

export type SceneTransitionReferenceImage = {
  dataUrl: string;
  kind: "marked_panorama" | "context_image";
  purpose?: "transition" | "refresh";
  actionText?: string;
  sourceSceneId?: string;
  sourceSceneTitle?: string;
  sourceSceneDescription?: string;
  sourceImageId?: string;
  sourceImageDepth?: number;
  recognizedTarget?: string;
  referenceMode?: "image" | "text_reset";
};

export type GenerateSceneImageParams = {
  scene: SceneSnapshot;
  settings: GameSettings;
  activeScenario: Scenario;
  sceneHistory: SceneSnapshot[];
  gameSeed: number;
  reason: "initial" | "needed" | "manual";
  creatorImageMode?: "panorama";
  connectorReferences?: import("../../shared/creatorPanoramaPrompt").ConnectorSceneReference[];
  imageIndex?: number;
  transitionReferenceImage?: SceneTransitionReferenceImage;
  panoramaReferenceMode?: "text" | "image" | "text_reset";
  panoramaReferenceDepth?: number;
  panoramaParentImageId?: string;
  creatorRedraw?: {
    references: NonNullable<SceneImageVariant["creatorRedrawReferences"]>;
    instruction: string;
  };
};

function buildSceneImageSharedBody(
  settings: GameSettings,
  activeScenario: Scenario,
) {
  return {
    textContextPack: buildTextContextPackMeta("image_generation", [
      "author_bible",
      "visual_bible",
      "current_interaction",
      "recent_history",
      "image_evidence",
    ]),
    settings,
    ...buildScenarioStructureBody(activeScenario, {
      includeLocationDesignGuide: true,
    }),
    scenarioImagePrompt: activeScenario.imagePrompt,
    ...buildScenarioReferenceBody(activeScenario),
    scenarioCharacterProfiles: activeScenario.characterProfiles,
    imageCount: activeScenario.imageCount,
    traceProviderRequests: true,
  };
}

function buildSceneImageTaskBody(params: GenerateSceneImageParams) {
  return {
    settings: params.settings,
    scene: params.scene,
    imageIndex: params.imageIndex ?? 0,
    sceneHistory: params.sceneHistory,
    gameSeed: params.gameSeed,
    reason: params.reason,
    creatorImageMode: params.creatorImageMode,
    connectorReferences: params.connectorReferences,
    transitionReferenceImage: params.transitionReferenceImage,
    panoramaReferenceMode: params.panoramaReferenceMode,
    panoramaReferenceDepth: params.panoramaReferenceDepth,
    panoramaParentImageId: params.panoramaParentImageId,
    creatorRedraw: params.creatorRedraw,
    ...(params.creatorRedraw ? { scenarioMapPortals: params.activeScenario.mapPortals || [] } : {}),
  };
}

export async function checkCreatorSceneRedrawSupport() {
  const response = await fetchWithClientTimeout(apiUrl("/generate-scene-image"),
    { method: "GET" }, 15000, "检查场景重画服务");
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json")
    || (await response.json()).creatorRedrawVersion !== 1) {
    throw new Error("当前服务尚未载入场景重画功能，请更新服务后再试。原图未改变。");
  }
}

export async function generateSceneImage(
  params: GenerateSceneImageParams,
): Promise<SceneImageVariant> {
  const response = await fetchWithClientTimeout(
    apiUrl("/generate-scene-image"),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...buildSceneImageSharedBody(params.settings, params.activeScenario),
        ...buildSceneImageTaskBody(params),
      }),
    },
    480000,
    `场景图「${params.scene.title || params.scene.locationKey || "未命名场景"}」`,
  );

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  if (!data?.image) {
    throw new Error("Image API returned no image");
  }
  if (
    data.image.error ||
    String(data.image.url || "").startsWith("data:image/svg+xml")
  ) {
    throw new Error(
      data.image.error || data.warning || "Image API returned a fallback image",
    );
  }
  return rememberProviderTrace(data.image as SceneImageVariant, data);
}

export type SceneImageBatchEvent = {
  requestId: string;
  ok: boolean;
  image?: SceneImageVariant;
  error?: string;
  elapsedMs: number;
};

export function generateSceneImages(params: {
  settings: GameSettings;
  activeScenario: Scenario;
  requests: Array<{
    requestId: string;
    params: Omit<GenerateSceneImageParams, "settings" | "activeScenario"> & {
      settings?: GameSettings;
    };
  }>;
  onResult?: (event: SceneImageBatchEvent) => void | Promise<void>;
}) {
  return requestNdjsonBatch<SceneImageBatchEvent>({
    path: "/generate-scene-images",
    body: {
      sharedBody: buildSceneImageSharedBody(
        params.settings,
        params.activeScenario,
      ),
      requests: params.requests.map((request) => ({
        requestId: request.requestId,
        ...buildSceneImageTaskBody({
          ...request.params,
          settings: request.params.settings || params.settings,
          activeScenario: params.activeScenario,
        }),
      })),
    },
    timeoutMs: 900000,
    timeoutLabel: `批量场景图（${params.requests.length} 张）`,
    onResult: params.onResult,
  });
}

export async function resolveRegionAction(params: {
  currentScene: SceneSnapshot;
  sceneHistory: SceneSnapshot[];
  settings: GameSettings;
  activeScenario: Scenario;
  statusValues?: StatusPanelValues;
  worldState?: WorldState;
  worldCharacters?: Record<string, WorldCharacterState>;
  eventBoard?: DirectorEventBoard;
  gameSeed: number;
  regionAction: RegionActionPayload;
  signal?: AbortSignal;
}): Promise<ActionResolution> {
  const response = await fetch(apiUrl("/resolve-region-action"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: params.signal,
    body: JSON.stringify({
      textContextPack: buildTextContextPackMeta("region_action", [
        "author_bible",
        "visual_bible",
        "runtime_ledger",
        "director_board",
        "current_interaction",
        "recent_history",
        "image_evidence",
      ]),
      currentScene: params.currentScene,
      sceneHistory: params.sceneHistory,
      settings: params.settings,
      scenarioTitle: params.activeScenario.title,
      scenarioDescription: params.activeScenario.description,
      ...buildScenarioStructureBody(params.activeScenario),
      scenarioPrompt: params.activeScenario.systemPrompt,
      scenarioImagePrompt: params.activeScenario.imagePrompt,
      scenarioStatusPanel: params.activeScenario.statusPanel,
      statusValues: params.statusValues,
      worldState: params.worldState,
      worldCharacters: params.worldCharacters,
      eventBoard: params.eventBoard,
      ...buildScenarioReferenceBody(params.activeScenario),
      scenarioCharacterProfiles: params.activeScenario.characterProfiles,
      paragraphCount: params.activeScenario.paragraphCount,
      puzzleModeEnabled: false,
      gameSeed: params.gameSeed,
      regionAction: params.regionAction,
      traceProviderRequests: true,
    }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  if (!data?.resolution?.nextScene) {
    throw new Error("Region action API returned no scene");
  }
  return rememberProviderTrace(data.resolution as ActionResolution, data);
}

export async function planRegionInteractionHotspot(params: {
  currentScene: SceneSnapshot;
  sceneHistory: SceneSnapshot[];
  settings: GameSettings;
  activeScenario: Scenario;
  statusValues?: StatusPanelValues;
  worldState?: WorldState;
  worldCharacters?: Record<string, WorldCharacterState>;
  eventBoard?: DirectorEventBoard;
  regionAction: RegionActionPayload;
  signal?: AbortSignal;
}): Promise<RegionInteractionHotspotPlan> {
  const response = await fetch(apiUrl("/plan-region-interaction-hotspot"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: params.signal,
    body: JSON.stringify({
      textContextPack: buildTextContextPackMeta("region_interaction_hotspot", [
        "author_bible",
        "visual_bible",
        "runtime_ledger",
        "director_board",
        "current_interaction",
        "recent_history",
        "image_evidence",
      ]),
      currentScene: params.currentScene,
      sceneHistory: params.sceneHistory,
      settings: params.settings,
      scenarioTitle: params.activeScenario.title,
      scenarioDescription: params.activeScenario.description,
      ...buildScenarioStructureBody(params.activeScenario),
      scenarioPrompt: params.activeScenario.systemPrompt,
      scenarioImagePrompt: params.activeScenario.imagePrompt,
      scenarioStatusPanel: params.activeScenario.statusPanel,
      statusValues: params.statusValues,
      worldState: params.worldState,
      worldCharacters: params.worldCharacters,
      eventBoard: params.eventBoard,
      ...buildScenarioReferenceBody(params.activeScenario),
      scenarioCharacterProfiles: params.activeScenario.characterProfiles,
      regionAction: params.regionAction,
      traceProviderRequests: true,
    }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  if (!data?.plan?.entityName) {
    throw new Error("Region interaction planner returned no target");
  }
  return rememberProviderTrace(data.plan as RegionInteractionHotspotPlan, data);
}

export async function suggestPreloadEntry(params: {
  currentScene: SceneSnapshot;
  sceneHistory: SceneSnapshot[];
  settings: GameSettings;
  activeScenario: Scenario;
  imageDataUrl: string;
}): Promise<PreloadEntrySuggestion | null> {
  const response = await fetch(apiUrl("/suggest-preload-entry"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      textContextPack: buildTextContextPackMeta("utility", [
        "author_bible",
        "visual_bible",
        "current_interaction",
        "recent_history",
        "image_evidence",
      ]),
      currentScene: params.currentScene,
      sceneHistory: params.sceneHistory,
      settings: params.settings,
      scenarioTitle: params.activeScenario.title,
      scenarioDescription: params.activeScenario.description,
      ...buildScenarioStructureBody(params.activeScenario),
      scenarioPrompt: params.activeScenario.systemPrompt,
      scenarioImagePrompt: params.activeScenario.imagePrompt,
      scenarioStatusPanel: params.activeScenario.statusPanel,
      scenarioCharacterProfiles: params.activeScenario.characterProfiles,
      imageDataUrl: params.imageDataUrl,
      traceProviderRequests: true,
    }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  return rememberProviderTrace(data?.suggestion || null, data);
}

export async function planEntryTransition(params: {
  currentScene: SceneSnapshot;
  sourceScene?: SceneSnapshot;
  sceneHistory: SceneSnapshot[];
  settings: GameSettings;
  activeScenario: Scenario;
  regionAction: RegionActionPayload;
  imageDataUrl?: string;
  transitionReferenceImage?: SceneTransitionReferenceImage;
}): Promise<EntryTransitionPlan | null> {
  const response = await fetch(apiUrl("/plan-entry-transition"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      textContextPack: buildTextContextPackMeta("utility", [
        "author_bible",
        "visual_bible",
        "current_interaction",
        "recent_history",
        "image_evidence",
      ]),
      currentScene: params.currentScene,
      sourceScene: params.sourceScene,
      sceneHistory: params.sceneHistory,
      settings: params.settings,
      scenarioTitle: params.activeScenario.title,
      scenarioDescription: params.activeScenario.description,
      scenarioWorldSourceMode: params.activeScenario.creativeBrief?.worldSourceMode,
      scenarioWorldSourceName: params.activeScenario.creativeBrief?.worldSourceName,
      ...buildScenarioStructureBody(params.activeScenario, {
        includeLocationDesignGuide: true,
      }),
      scenarioPrompt: params.activeScenario.systemPrompt,
      scenarioImagePrompt: params.activeScenario.imagePrompt,
      scenarioCharacterProfiles: params.activeScenario.characterProfiles,
      regionAction: params.regionAction,
      imageDataUrl: params.imageDataUrl,
      transitionReferenceImage: params.transitionReferenceImage,
      traceProviderRequests: true,
    }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  return rememberProviderTrace(data?.plan || null, data);
}

export async function planLightSceneBlueprint(params: {
  sourceScene: SceneSnapshot;
  sceneHistory: SceneSnapshot[];
  settings: GameSettings;
  activeScenario: Scenario;
  statusValues?: StatusPanelValues;
  worldState?: WorldState;
  worldCharacters?: Record<string, WorldCharacterState>;
  eventBoard?: DirectorEventBoard;
  regionAction: RegionActionPayload;
  imageDataUrl?: string;
  transitionReferenceImage?: SceneTransitionReferenceImage;
}): Promise<LightSceneBlueprint | null> {
  const response = await fetch(apiUrl("/plan-light-scene-blueprint"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      textContextPack: buildTextContextPackMeta("region_action", [
        "author_bible",
        "visual_bible",
        "runtime_ledger",
        "director_board",
        "current_interaction",
        "recent_history",
        "image_evidence",
      ]),
      sourceScene: params.sourceScene,
      sceneHistory: params.sceneHistory,
      settings: params.settings,
      scenarioTitle: params.activeScenario.title,
      scenarioDescription: params.activeScenario.description,
      scenarioWorldSourceMode: params.activeScenario.creativeBrief?.worldSourceMode,
      scenarioWorldSourceName: params.activeScenario.creativeBrief?.worldSourceName,
      ...buildScenarioStructureBody(params.activeScenario, {
        includeLocationDesignGuide: true,
      }),
      scenarioPrompt: params.activeScenario.systemPrompt,
      scenarioImagePrompt: params.activeScenario.imagePrompt,
      scenarioStatusPanel: params.activeScenario.statusPanel,
      statusValues: params.statusValues,
      worldState: params.worldState,
      worldCharacters: params.worldCharacters,
      eventBoard: params.eventBoard,
      ...buildScenarioReferenceBody(params.activeScenario),
      scenarioCharacterProfiles: params.activeScenario.characterProfiles,
      regionAction: params.regionAction,
      imageDataUrl: params.imageDataUrl,
      transitionReferenceImage: params.transitionReferenceImage,
      traceProviderRequests: true,
    }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  return rememberProviderTrace(data?.blueprint || null, data);
}

export type PlanRuntimeRegionParams = {
  regionId: string;
  entryActionText?: string;
  currentScene: SceneSnapshot;
  sceneHistory: SceneSnapshot[];
  settings: GameSettings;
  activeScenario: Scenario;
  statusValues?: StatusPanelValues;
  worldState?: WorldState;
  worldCharacters?: Record<string, WorldCharacterState>;
  imageDataUrl?: string;
  transitionReferenceImage?: SceneTransitionReferenceImage;
  runtimeRegionOptions?: RegionActionPayload["runtimeRegionOptions"];
  existingScenes?: Record<string, SceneSnapshot>;
  mapContext?: RuntimeRegionMapContext;
};

export type RuntimeRegionPlanPreview = {
  plan: RuntimeRegionPlan;
  rawPlan: unknown;
  audit?: {
    prompt: string;
    rawText: string;
    inputImages: Array<{ label: string }>;
    normalized?: RuntimeRegionPlan;
  };
};

async function requestRuntimeRegionPlan(
  params: PlanRuntimeRegionParams,
  previewOnly: boolean,
): Promise<RuntimeRegionPlan | RuntimeRegionPlanPreview> {
  const response = await fetch(apiUrl("/plan-runtime-region"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      textContextPack: buildTextContextPackMeta("region_action", [
        "author_bible",
        "visual_bible",
        "runtime_ledger",
        "current_interaction",
        "recent_history",
        "image_evidence",
      ]),
      regionId: params.regionId,
      allowWebSearch: params.activeScenario.creativeBrief?.allowWebSearch === true,
      sceneKnowledge: params.activeScenario.creativeBrief?.creatorKnowledge?.filter(entry => !entry.supersededAt && entry.scope !== "character"),
      regionAction: params.entryActionText
        ? { actionText: params.entryActionText }
        : undefined,
      currentScene: params.currentScene,
      sceneHistory: params.sceneHistory,
      settings: params.settings,
      scenarioTitle: params.activeScenario.title,
      scenarioDescription: params.activeScenario.description,
      scenarioWorldSourceMode: params.activeScenario.creativeBrief?.worldSourceMode,
      scenarioWorldSourceName: params.activeScenario.creativeBrief?.worldSourceName,
      ...buildScenarioStructureBody(params.activeScenario, {
        includeLocationDesignGuide: true,
      }),
      scenarioPrompt: params.activeScenario.systemPrompt,
      scenarioImagePrompt: params.activeScenario.imagePrompt,
      scenarioStatusPanel: params.activeScenario.statusPanel,
      statusValues: params.statusValues,
      worldState: params.worldState,
      worldCharacters: params.worldCharacters,
      scenarioCharacterProfiles: params.activeScenario.characterProfiles,
      // transitionReferenceImage already contains this base64 image. Avoid
      // sending it twice because large panoramas can exceed the body limit.
      imageDataUrl: params.transitionReferenceImage?.dataUrl
        ? undefined
        : params.imageDataUrl,
      transitionReferenceImage: params.transitionReferenceImage,
      runtimeRegionOptions: params.runtimeRegionOptions,
      mapContext: params.mapContext,
      previewOnly,
      traceProviderRequests: true,
      existingLocations: Object.values(params.existingScenes || {})
        .map((scene) => ({
          sceneId: scene.id,
          locationKey: scene.locationKey,
          title: scene.title,
          sceneTags: scene.sceneTags,
        }))
        .slice(0, params.runtimeRegionOptions?.reviewMode ? 1000 : 160),
    }),
  });
  if (!response.ok) throw new Error(await readApiError(response));
  const data = await response.json();
  if (!data?.plan) throw new Error("区域填表没有返回有效计划。");
  if (previewOnly) {
    const preview = {
      plan: data.plan as RuntimeRegionPlan,
      rawPlan: data.rawPlan,
      audit: data.audit,
    } satisfies RuntimeRegionPlanPreview;
    return rememberProviderTrace(preview, data);
  }
  return rememberProviderTrace(data.plan as RuntimeRegionPlan, data);
}

export async function planRuntimeRegion(
  params: PlanRuntimeRegionParams,
): Promise<RuntimeRegionPlan> {
  return requestRuntimeRegionPlan(params, false) as Promise<RuntimeRegionPlan>;
}

export async function previewRuntimeRegionPlan(
  params: PlanRuntimeRegionParams,
): Promise<RuntimeRegionPlanPreview> {
  return requestRuntimeRegionPlan(
    params,
    true,
  ) as Promise<RuntimeRegionPlanPreview>;
}

export async function planLightSceneRegistry(params: {
  targetScene: SceneSnapshot;
  sourceScene?: SceneSnapshot;
  sceneHistory: SceneSnapshot[];
  settings: GameSettings;
  activeScenario: Scenario;
  statusValues?: StatusPanelValues;
  worldState?: WorldState;
  worldCharacters?: Record<string, WorldCharacterState>;
  blueprint?: LightSceneBlueprint | null;
}): Promise<LightSceneRegistryPlan> {
  const response = await fetch(apiUrl("/plan-light-scene-registry"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      textContextPack: buildTextContextPackMeta("region_action", [
        "author_bible",
        "visual_bible",
        "runtime_ledger",
        "current_interaction",
        "recent_history",
      ]),
      targetScene: params.targetScene,
      sourceScene: params.sourceScene,
      sceneHistory: params.sceneHistory,
      settings: params.settings,
      scenarioTitle: params.activeScenario.title,
      scenarioDescription: params.activeScenario.description,
      scenarioWorldSourceMode: params.activeScenario.creativeBrief?.worldSourceMode,
      scenarioWorldSourceName: params.activeScenario.creativeBrief?.worldSourceName,
      ...buildScenarioStructureBody(params.activeScenario, {
        includeLocationDesignGuide: true,
      }),
      scenarioPrompt: params.activeScenario.systemPrompt,
      scenarioImagePrompt: params.activeScenario.imagePrompt,
      scenarioStatusPanel: params.activeScenario.statusPanel,
      statusValues: params.statusValues,
      worldState: params.worldState,
      worldCharacters: params.worldCharacters,
      ...buildScenarioReferenceBody(params.activeScenario),
      scenarioCharacterProfiles: params.activeScenario.characterProfiles,
      blueprint: params.blueprint,
      traceProviderRequests: true,
    }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  return rememberProviderTrace(
    (data?.registry || {}) as LightSceneRegistryPlan,
    data,
  );
}

export async function planLightSceneDirectorEvent(params: {
  targetScene: SceneSnapshot;
  sourceScene?: SceneSnapshot;
  sceneHistory: SceneSnapshot[];
  settings: GameSettings;
  activeScenario: Scenario;
  statusValues?: StatusPanelValues;
  worldState?: WorldState;
  worldCharacters?: Record<string, WorldCharacterState>;
  eventBoard?: DirectorEventBoard;
  blueprint?: LightSceneBlueprint | null;
  registry?: LightSceneRegistryPlan | null;
}): Promise<LightSceneDirectorPlan | null> {
  const response = await fetch(apiUrl("/plan-light-scene-director-event"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      textContextPack: buildTextContextPackMeta("scene_director", [
        "author_bible",
        "visual_bible",
        "runtime_ledger",
        "director_board",
        "current_interaction",
        "recent_history",
      ]),
      targetScene: params.targetScene,
      sourceScene: params.sourceScene,
      sceneHistory: params.sceneHistory,
      settings: params.settings,
      scenarioTitle: params.activeScenario.title,
      scenarioDescription: params.activeScenario.description,
      scenarioWorldSourceMode: params.activeScenario.creativeBrief?.worldSourceMode,
      scenarioWorldSourceName: params.activeScenario.creativeBrief?.worldSourceName,
      ...buildScenarioStructureBody(params.activeScenario, {
        includeLocationDesignGuide: true,
      }),
      scenarioPrompt: params.activeScenario.systemPrompt,
      scenarioImagePrompt: params.activeScenario.imagePrompt,
      scenarioStatusPanel: params.activeScenario.statusPanel,
      statusValues: params.statusValues,
      worldState: params.worldState,
      worldCharacters: params.worldCharacters,
      eventBoard: params.eventBoard,
      ...buildScenarioReferenceBody(params.activeScenario),
      scenarioCharacterProfiles: params.activeScenario.characterProfiles,
      blueprint: params.blueprint,
      registry: params.registry,
      traceProviderRequests: true,
    }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  return rememberProviderTrace(data?.directorEvent || null, data);
}

export async function placeLightSceneHotspots(params: {
  targetScene: SceneSnapshot;
  sourceScene?: SceneSnapshot;
  settings: GameSettings;
  activeScenario: Scenario;
  worldCharacters?: Record<string, WorldCharacterState>;
  imageDataUrl: string;
  transitionReferenceImage?: SceneTransitionReferenceImage;
  blueprint?: LightSceneBlueprint | null;
  registry?: LightSceneRegistryPlan | null;
  directorEvent?: LightSceneDirectorPlan | null;
}): Promise<LightSceneHotspotPlacement[]> {
  const response = await fetch(apiUrl("/place-light-scene-hotspots"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      textContextPack: buildTextContextPackMeta("utility", [
        "author_bible",
        "visual_bible",
        "current_interaction",
        "image_evidence",
      ]),
      targetScene: params.targetScene,
      sourceScene: params.sourceScene,
      settings: params.settings,
      scenarioTitle: params.activeScenario.title,
      scenarioDescription: params.activeScenario.description,
      scenarioWorldSourceMode: params.activeScenario.creativeBrief?.worldSourceMode,
      scenarioWorldSourceName: params.activeScenario.creativeBrief?.worldSourceName,
      ...buildScenarioStructureBody(params.activeScenario, {
        includeLocationDesignGuide: true,
      }),
      scenarioPrompt: params.activeScenario.systemPrompt,
      scenarioImagePrompt: params.activeScenario.imagePrompt,
      scenarioCharacterProfiles: params.activeScenario.characterProfiles,
      worldCharacters: params.worldCharacters,
      imageDataUrl: params.imageDataUrl,
      transitionReferenceImage: params.transitionReferenceImage,
      blueprint: params.blueprint,
      registry: params.registry,
      directorEvent: params.directorEvent,
      traceProviderRequests: true,
    }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  return rememberProviderTrace(
    Array.isArray(data?.placements) ? data.placements : [],
    data,
  );
}

export async function placeReturnHotspot(params: {
  currentScene: SceneSnapshot;
  settings: GameSettings;
  activeScenario: Scenario;
  imageDataUrl: string;
  transitionReferenceImage?: SceneTransitionReferenceImage;
}): Promise<CharacterStatePackageResult["returnHotspotPlacement"] | null> {
  const response = await fetch(apiUrl("/place-return-hotspot"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      textContextPack: buildTextContextPackMeta("utility", [
        "author_bible",
        "visual_bible",
        "current_interaction",
        "image_evidence",
      ]),
      currentScene: params.currentScene,
      settings: params.settings,
      scenarioTitle: params.activeScenario.title,
      scenarioDescription: params.activeScenario.description,
      ...buildScenarioStructureBody(params.activeScenario),
      scenarioPrompt: params.activeScenario.systemPrompt,
      scenarioImagePrompt: params.activeScenario.imagePrompt,
      imageDataUrl: params.imageDataUrl,
      transitionReferenceImage: params.transitionReferenceImage,
      traceProviderRequests: true,
    }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  return rememberProviderTrace(data?.placement || null, data);
}

export async function placeOpeningHotspots(params: {
  scene: SceneSnapshot;
  settings: GameSettings;
  activeScenario: Scenario;
  imageUrl: string;
  sourceLocation: NonNullable<Scenario["presetLocations"]>[number];
  destinations: NonNullable<Scenario["presetLocations"]>;
  allowProgramConfirmedRouteFallback?: boolean;
  placementInstruction?: string;
  placementMode?: "calibrate";
}): Promise<OpeningHotspotPlacement[]> {
  const calibrating = params.placementMode === "calibrate";
  const response = await fetch(apiUrl("/place-opening-hotspots"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...(calibrating ? {
        textContextPack: buildTextContextPackMeta("utility", ["current_interaction", "image_evidence"]),
        scene: { id: params.scene.id },
        sourceLocation: {
          id: params.sourceLocation.id, name: params.sourceLocation.name,
          description: params.sourceLocation.description,
        },
        destinations: params.destinations.map(({ id, name, description, navigationHint }) =>
          ({ id, name, description, navigationHint })),
      } : {
        textContextPack: buildTextContextPackMeta("utility", [
          "author_bible",
          "visual_bible",
          "current_interaction",
          "image_evidence",
        ]),
        scene: params.scene,
        scenarioTitle: params.activeScenario.title,
        scenarioDescription: params.activeScenario.description,
        ...buildScenarioStructureBody(params.activeScenario, {
          includeLocationDesignGuide: true,
        }),
        scenarioPrompt: params.activeScenario.systemPrompt,
        scenarioImagePrompt: params.activeScenario.imagePrompt,
        scenarioStatusPanel: params.activeScenario.statusPanel,
        scenarioCharacterProfiles: params.activeScenario.characterProfiles,
        sourceLocation: params.sourceLocation,
        destinations: params.destinations,
      }),
      settings: params.settings,
      imageUrl: params.imageUrl,
      allowProgramConfirmedRouteFallback:
        calibrating ? false : params.allowProgramConfirmedRouteFallback,
      placementInstruction: params.placementInstruction?.trim().slice(0, 600),
      placementMode: params.placementMode,
      traceProviderRequests: true,
    }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  return rememberProviderTrace(
    Array.isArray(data?.placements) ? data.placements : [],
    data,
  );
}

export type OpeningHotspotBatchEvent = {
  requestId: string;
  ok: boolean;
  placements?: OpeningHotspotPlacement[];
  error?: string;
  elapsedMs: number;
};

export function placeOpeningHotspotsBatch(params: {
  settings: GameSettings;
  activeScenario: Scenario;
  requests: Array<{
    requestId: string;
    scene: SceneSnapshot;
    imageUrl: string;
    sourceLocation: NonNullable<Scenario["presetLocations"]>[number];
    destinations: NonNullable<Scenario["presetLocations"]>;
    allowProgramConfirmedRouteFallback?: boolean;
  }>;
  onResult?: (event: OpeningHotspotBatchEvent) => void | Promise<void>;
}) {
  return requestNdjsonBatch<OpeningHotspotBatchEvent>({
    path: "/place-opening-hotspots-batch",
    body: {
      sharedBody: {
        textContextPack: buildTextContextPackMeta("utility", [
          "author_bible",
          "visual_bible",
          "current_interaction",
          "image_evidence",
        ]),
        settings: params.settings,
        scenarioTitle: params.activeScenario.title,
        scenarioDescription: params.activeScenario.description,
        ...buildScenarioStructureBody(params.activeScenario, {
          includeLocationDesignGuide: true,
        }),
        scenarioPrompt: params.activeScenario.systemPrompt,
        scenarioImagePrompt: params.activeScenario.imagePrompt,
        scenarioStatusPanel: params.activeScenario.statusPanel,
        scenarioCharacterProfiles: params.activeScenario.characterProfiles,
        traceProviderRequests: true,
      },
      requests: params.requests,
    },
    timeoutMs: 600000,
    timeoutLabel: `批量入口识别（${params.requests.length} 个场景）`,
    onResult: params.onResult,
  });
}

export async function suggestLightInteractionHotspots(params: {
  currentScene: SceneSnapshot;
  sceneHistory: SceneSnapshot[];
  settings: GameSettings;
  activeScenario: Scenario;
  imageDataUrl: string;
}): Promise<LightInteractionHotspotSuggestion[]> {
  const response = await fetch(apiUrl("/suggest-light-interaction-hotspots"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      textContextPack: buildTextContextPackMeta("utility", [
        "author_bible",
        "visual_bible",
        "current_interaction",
        "recent_history",
        "image_evidence",
      ]),
      currentScene: params.currentScene,
      sceneHistory: params.sceneHistory,
      settings: params.settings,
      scenarioTitle: params.activeScenario.title,
      scenarioDescription: params.activeScenario.description,
      scenarioWorldSourceMode: params.activeScenario.creativeBrief?.worldSourceMode,
      scenarioWorldSourceName: params.activeScenario.creativeBrief?.worldSourceName,
      ...buildScenarioStructureBody(params.activeScenario, {
        includeLocationDesignGuide: true,
      }),
      scenarioPrompt: params.activeScenario.systemPrompt,
      scenarioImagePrompt: params.activeScenario.imagePrompt,
      scenarioCharacterProfiles: params.activeScenario.characterProfiles,
      imageDataUrl: params.imageDataUrl,
      traceProviderRequests: true,
    }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  return rememberProviderTrace(
    Array.isArray(data?.hotspots) ? data.hotspots : [],
    data,
  );
}

export async function generateRegionPatch(params: {
  currentScene: SceneSnapshot;
  settings: GameSettings;
  activeScenario: Scenario;
  regionAction: RegionActionPayload;
  resolution: ActionResolution;
  baseImageUrl: string;
  signal?: AbortSignal;
}): Promise<SceneImageVariant> {
  const response = await fetch(apiUrl("/generate-region-patch"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: params.signal,
    body: JSON.stringify({
      textContextPack: buildTextContextPackMeta("region_action", [
        "author_bible",
        "visual_bible",
        "current_interaction",
        "image_evidence",
      ]),
      currentScene: params.currentScene,
      settings: params.settings,
      scenarioTitle: params.activeScenario.title,
      scenarioDescription: params.activeScenario.description,
      ...buildScenarioStructureBody(params.activeScenario),
      scenarioPrompt: params.activeScenario.systemPrompt,
      scenarioImagePrompt: params.activeScenario.imagePrompt,
      ...buildScenarioReferenceBody(params.activeScenario),
      scenarioCharacterProfiles: params.activeScenario.characterProfiles,
      regionAction: params.regionAction,
      resolution: params.resolution,
      baseImageUrl: params.baseImageUrl,
      traceProviderRequests: true,
    }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  if (!data?.image?.url) {
    throw new Error("Region patch API returned no image");
  }
  return rememberProviderTrace(data.image as SceneImageVariant, data);
}

export async function persistClientImage(
  imageUrl: string,
  prefix = "client_image",
  meta?: Record<string, unknown>,
): Promise<string> {
  if (!imageUrl.startsWith("data:image/")) return imageUrl;

  const response = await fetch(apiUrl("/persist-client-image"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ imageUrl, prefix, meta }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  if (!data?.url) {
    throw new Error("Persist client image API returned no URL");
  }
  return data.url as string;
}

export async function compositeRuntimeRegionFixedObjects(params: {
  baseImageUrl: string;
  objects: Array<{
    id: string;
    name: string;
    imageUrl: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }>;
}): Promise<{ url: string; width: number; height: number }> {
  const response = await fetch(
    apiUrl("/composite-runtime-region-fixed-objects"),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    },
  );

  if (!response.ok) throw new Error(await readApiError(response));
  const data = await response.json();
  if (
    !data?.url ||
    !Number.isFinite(data?.width) ||
    !Number.isFinite(data?.height)
  ) {
    throw new Error("固定物本地合成没有返回有效图片。");
  }
  return data as { url: string; width: number; height: number };
}

export async function deleteGeneratedImage(url: string): Promise<void> {
  const response = await fetch(apiUrl("/generated-image"), {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }
}

export async function generateDialogueLine(params: {
  interactionCg?: boolean;
  selectedCharacterId?: string;
  currentScene: SceneSnapshot;
  sceneHistory: SceneSnapshot[];
  settings: GameSettings;
  activeScenario: Scenario;
  statusValues?: StatusPanelValues;
  worldState?: WorldState;
  worldCharacters?: Record<string, WorldCharacterState>;
  eventBoard?: DirectorEventBoard;
  characterName: string;
  entityKind?: SceneDirectorEntityRole;
  entityName?: string;
  interactionMode?: "dialogue" | "inspect" | "use";
  hotspot?: SceneHotspot;
  playerText?: string;
  dialogueHistory?: DialogueTurn[];
  characterProfile?: ScenarioCharacterProfile;
  selectedInventoryItemIds?: string[];
  selectedInventorySelections?: Array<{ id: string; quantity: number }>;
  scheduleGuidance?: string;
  previewOnly?: boolean;
  promptOnly?: boolean;
}): Promise<DialogueLineResult> {
  const response = await fetch(apiUrl("/generate-dialogue-line"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      textContextPack: buildTextContextPackMeta("dialogue", [
        "author_bible",
        "runtime_ledger",
        "actor_perspective",
        "director_board",
        "current_interaction",
        "recent_history",
      ]),
      currentScene: params.currentScene,
      sceneHistory: params.sceneHistory,
      settings: params.settings,
      scenarioTitle: params.activeScenario.title,
      scenarioDescription: params.activeScenario.description,
      ...buildScenarioStructureBody(params.activeScenario),
      scenarioPrompt: params.activeScenario.systemPrompt,
      scenarioOpeningPrompt: params.activeScenario.customOpening,
      scenarioStatusPanel: params.activeScenario.statusPanel,
      statusValues: params.statusValues,
      worldState: params.worldState,
      worldCharacters: params.worldCharacters,
      eventBoard: params.eventBoard,
      scenarioCharacterProfiles: params.activeScenario.characterProfiles,
      characterName: params.characterName,
      interactionCg: params.interactionCg === true,
      selectedCharacterId: params.selectedCharacterId,
      scenarioDialogueGameplay: params.activeScenario.dialogueGameplay,
      entityKind: params.entityKind,
      entityName: params.entityName,
      interactionMode: params.interactionMode,
      hotspot: params.hotspot,
      playerText: params.playerText,
      dialogueHistory: params.dialogueHistory || [],
      dialogueCharacterProfile: params.characterProfile,
      selectedInventoryItemIds: params.selectedInventoryItemIds || [],
      selectedInventorySelections: params.selectedInventorySelections || [],
      scheduleGuidance: params.scheduleGuidance || "",
      previewOnly: params.previewOnly === true,
      promptOnly: params.promptOnly === true,
    }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  const text = String(data?.text || "").trim();
  if (!text) throw new Error("Interaction API returned no text");
  return {
    text,
    cgMoment: parseCgMoment(data?.cgMoment),
    characterReferenceImage: typeof data?.characterReferenceImage === "string" ? data.characterReferenceImage : undefined,
    statusUpdates: Array.isArray(data?.statusUpdates) ? data.statusUpdates : [],
    worldUpdates: Array.isArray(data?.worldUpdates) ? data.worldUpdates : [],
    portraitVariantId:
      typeof data?.portraitVariantId === "string"
        ? data.portraitVariantId
        : undefined,
    portraitMood:
      typeof data?.portraitMood === "string" ? data.portraitMood : undefined,
    hotspotUpdates:
      data?.hotspotUpdates && typeof data.hotspotUpdates === "object"
        ? data.hotspotUpdates
        : undefined,
    audit: data?.audit,
    gameplayActionId: typeof data?.gameplayActionId === "string" ? data.gameplayActionId : undefined,
    worldRumor: typeof data?.worldRumor === "string" ? data.worldRumor : null,
  };
}

export async function planRuntimeEventMines(params: {
  currentScene: SceneSnapshot;
  sceneHistory: SceneSnapshot[];
  scenes: SceneSnapshot[];
  sceneMapNodes: Array<{
    sceneId: string;
    locationKey: string;
    visitState?: "visited" | "unvisited";
  }>;
  settings: GameSettings;
  activeScenario: Scenario;
  statusValues?: StatusPanelValues;
  worldState?: WorldState;
  worldCharacters?: Record<string, WorldCharacterState>;
  eventBoard: DirectorEventBoard;
  budget: {
    availableSceneCount: number;
    targetArmedMines: number;
    armedMineCount: number;
    maxNewMines: number;
    occupiedSceneIds: string[];
    occupiedLocationKeys: string[];
  };
  directorCard?: DirectorCard | null;
}): Promise<RuntimeEventMinePlanResult> {
  const response = await fetch(apiUrl("/plan-runtime-event-mines"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      textContextPack: buildTextContextPackMeta("runtime_event_mine", [
        "author_bible",
        "runtime_ledger",
        "director_board",
        "current_interaction",
        "recent_history",
      ]),
      currentScene: params.currentScene,
      sceneHistory: params.sceneHistory,
      scenes: params.scenes,
      sceneMapNodes: params.sceneMapNodes,
      settings: params.settings,
      scenarioTitle: params.activeScenario.title,
      scenarioDescription: params.activeScenario.description,
      ...buildScenarioStructureBody(params.activeScenario),
      scenarioPrompt: params.activeScenario.systemPrompt,
      scenarioStatusPanel: params.activeScenario.statusPanel,
      statusValues: params.statusValues,
      worldState: params.worldState,
      worldCharacters: params.worldCharacters,
      scenarioCharacterProfiles: params.activeScenario.characterProfiles,
      eventBoard: params.eventBoard,
      eventMineBudget: params.budget,
      directorCard: params.directorCard || null,
    }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  return {
    mines: Array.isArray(data?.mines) ? data.mines : [],
    skipped: Boolean(data?.skipped),
    reason: data?.reason ? String(data.reason) : undefined,
  };
}

export async function planDirectorCards(params: {
  kind: DirectorCardKind;
  targetCount: number;
  readyCount: number;
  currentScene: SceneSnapshot | null;
  sceneHistory: SceneSnapshot[];
  sceneMapNodes: Array<{
    sceneId: string;
    locationKey: string;
    visitState?: "visited" | "unvisited";
  }>;
  settings: GameSettings;
  activeScenario: Scenario;
  statusValues?: StatusPanelValues;
  worldState?: WorldState;
  worldCharacters?: Record<string, WorldCharacterState>;
  eventBoard: DirectorEventBoard;
}): Promise<DirectorCardPlanResult> {
  const response = await fetch(apiUrl("/plan-director-cards"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      textContextPack: buildTextContextPackMeta("director_cards", [
        "author_bible",
        "visual_bible",
        "runtime_ledger",
        "director_board",
        "current_interaction",
        "recent_history",
      ]),
      kind: params.kind,
      targetCount: params.targetCount,
      readyCount: params.readyCount,
      currentScene: params.currentScene,
      sceneHistory: params.sceneHistory,
      sceneMapNodes: params.sceneMapNodes,
      settings: params.settings,
      scenarioTitle: params.activeScenario.title,
      scenarioDescription: params.activeScenario.description,
      scenarioWorldSourceMode: params.activeScenario.creativeBrief?.worldSourceMode,
      scenarioWorldSourceName: params.activeScenario.creativeBrief?.worldSourceName,
      ...buildScenarioStructureBody(params.activeScenario, {
        includeLocationDesignGuide: true,
      }),
      scenarioPrompt: params.activeScenario.systemPrompt,
      scenarioImagePrompt: params.activeScenario.imagePrompt,
      scenarioStatusPanel: params.activeScenario.statusPanel,
      statusValues: params.statusValues,
      worldState: params.worldState,
      worldCharacters: params.worldCharacters,
      scenarioCharacterProfiles: params.activeScenario.characterProfiles,
      eventBoard: params.eventBoard,
    }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  return {
    cards: Array.isArray(data?.cards) ? data.cards : [],
    skipped: Boolean(data?.skipped),
    reason: data?.reason ? String(data.reason) : undefined,
  };
}

export async function resolveDirectedEventTurn(params: {
  currentScene: SceneSnapshot;
  sceneHistory: SceneSnapshot[];
  settings: GameSettings;
  activeScenario: Scenario;
  statusValues?: StatusPanelValues;
  worldState?: WorldState;
  worldCharacters?: Record<string, WorldCharacterState>;
  eventBoard: DirectorEventBoard;
  event: NonNullable<DirectorEventBoard["activeDirectedEvent"]>;
  hotspot: SceneHotspot;
  playerText: string;
  participants?: SceneEventParticipant[];
  candidateParticipants?: SceneEventParticipant[];
  dialogueHistory?: DialogueTurn[];
  selectedParticipantId?: string | null;
  selectedInventoryItemIds?: string[];
  selectedInventorySelections?: Array<{ id: string; quantity: number }>;
  interactionKind?: "dialogue" | "event";
  scheduleGuidance?: string;
  timeTransition?: {
    deltaMinutes: number;
    fromClockLabel: string;
    toClockLabel: string;
    departures: Array<{
      characterId: string;
      characterName: string;
      reason: "sleep" | "schedule" | "gravity" | "free";
      destinationSceneId: string;
      destinationName: string;
      activityLabel?: string;
      wasFollowing?: boolean;
    }>;
  };
  otherWorldActivities?: Array<{ name: string; locationName: string; activity: string }>;
  followContext?: DialogueEraActionContext;
  liveWorldEvent?: {
    id: string;
    eventTitle: string;
    hookSummary?: string;
    goalHint?: string;
  } | null;
  activeDailyEvent?: import("../../shared/dailyChronicle").DailyWorldEvent | null;
  scenePhotos?: [string, string];
  stageHarness?: {
    headpatReply?: boolean;
    mode: "proactive_encounter" | "arrival_continuation" | "player_turn";
    reachablePlaces?: import("../../shared/worldStoryteller").StorytellerReachablePlace[];
    recentFieldNotes?: import("../../shared/worldStoryteller").StageFieldNote[];
    storytellerPlan?: import("../../shared/worldStoryteller").StorytellerTriggerPlan | null;
    worldFactAnchor?: import("../../shared/stageDirectorHarness").StageWorldFactAnchor | null;
    arrivalContext?: {
      fromSceneTitle: string;
      routeTitles: string[];
      companionNames: string[];
      newlyMetLocalNames: string[];
    } | null;
    allowMoveTool?: boolean;
    allowQuickChoices?: boolean;
  } | null;
  onStreamDelta?: (accumulatedText: string) => void;
  signal?: AbortSignal;
}): Promise<DirectedEventTurnResult> {
  const isPlainDialogue =
    params.interactionKind === "dialogue" &&
    (!params.hotspot?.entityKind || params.hotspot.entityKind === "character");
  // Plain character dialogue doesn't need full scenario image arrays or entire sceneHistory snapshots on every turn.
  const participantKeySet = new Set(
    [
      ...(params.participants || []).flatMap((p) => [p.characterId, p.name]),
      ...(params.candidateParticipants || []).flatMap((p) => [p.characterId, p.name]),
      params.hotspot?.characterId,
      params.hotspot?.characterName,
      params.hotspot?.entityName,
    ]
      .map((v) => String(v || "").trim().toLowerCase())
      .filter(Boolean),
  );
  const compactProfiles = isPlainDialogue
    ? (params.activeScenario.characterProfiles || [])
        .filter((profile) =>
          participantKeySet.has(String(profile.id || "").trim().toLowerCase()) ||
          participantKeySet.has(String(profile.name || "").trim().toLowerCase()),
        )
        .map((profile) => ({
          id: profile.id,
          name: profile.name,
          role: profile.role,
          description: profile.description,
          personality: profile.personality,
          speakingStyle: profile.speakingStyle,
          speechExamples: profile.speechExamples,
          dossierNotes: profile.dossierNotes,
          activityLocations: profile.activityLocations,
          portraitVariants: (profile.portraitVariants || []).map((v) => ({
            id: v.id,
            label: v.label,
            mood: v.mood,
            note: v.note,
          })),
        }))
    : params.activeScenario.characterProfiles;
  const compactSceneHistory = isPlainDialogue
    ? params.sceneHistory.slice(-4).map((scene) => ({
        id: scene.id,
        title: scene.title,
        locationKey: scene.locationKey,
        narrativeText: String(scene.narrativeText || "").slice(0, 400),
      }))
    : params.sceneHistory;
  const compactWorldCharacters = isPlainDialogue && params.worldCharacters
    ? Object.fromEntries(
        Object.entries(params.worldCharacters)
          .filter(([, ch]) =>
            participantKeySet.has(String(ch.id || "").trim().toLowerCase()) ||
            participantKeySet.has(String(ch.profileId || "").trim().toLowerCase()) ||
            participantKeySet.has(String(ch.name || "").trim().toLowerCase()),
          )
          .map(([id, ch]) => [
            id,
            {
              id: ch.id,
              name: ch.name,
              profileId: ch.profileId,
              characterSetting: ch.characterSetting,
              hasMetPlayer: Boolean(ch.playerContact || (params.worldState?.openingScenePlayed &&
                params.worldState.journey?.script.characterId === ch.id)),
              identity: ch.identity,
              role: ch.role,
              description: ch.description,
              personality: ch.personality,
              speakingStyle: ch.speakingStyle,
              speechExamples: ch.speechExamples,
              dossierNotes: ch.dossierNotes,
              relationship: ch.relationship,
              relationshipValue: ch.relationshipValue,
              memory: ch.memory,
              livingCondition: ch.livingCondition,
              livingHistory: ch.livingHistory,
              workCompletedDay: ch.workCompletedDay,
              moodState: ch.moodState,
              moodReason: ch.moodReason,
              moodUpdatedAtMinutes: ch.moodUpdatedAtMinutes,
              currentStateLabel: ch.currentStateLabel,
              statusValues: ch.statusValues,
              companion: ch.companion,
              mobilityMode: ch.mobilityMode,
              presence: ch.presence,
            },
          ]),
      )
    : params.worldCharacters;
  const useStreamEndpoint = Boolean(params.onStreamDelta && isPlainDialogue);
  const response = await fetch(
    apiUrl(useStreamEndpoint ? "/resolve-directed-event-turn-stream" : "/resolve-directed-event-turn"),
    {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: params.signal,
    body: JSON.stringify({
      textContextPack: buildTextContextPackMeta("directed_event_turn", [
        "author_bible",
        "runtime_ledger",
        "actor_perspective",
        "director_board",
        "current_interaction",
        "recent_history",
      ]),
      currentScene: isPlainDialogue
        ? {
            id: params.currentScene.id,
            title: params.currentScene.title,
            locationKey: params.currentScene.locationKey,
            timeOfDay: params.activeScenario.worldTimeOfDay,
            narrativeText: String(params.currentScene.narrativeText || "").slice(0, 800),
            hotspots: (params.currentScene.hotspots || [])
              .filter((h) => h.type !== "entrance" && h.type !== "visual_patch" && h.entityKind !== "character")
              .slice(0, 12)
              .map((h) => ({
                id: h.id,
                type: h.type,
                label: h.label,
                entityKind: h.entityKind,
                entityName: h.entityName,
                patchVisible: h.patchVisible,
              })),
          }
        : params.currentScene,
      sceneHistory: compactSceneHistory,
      settings: params.settings,
      scenarioTitle: params.activeScenario.title,
      scenarioDescription: params.activeScenario.description,
      ...(isPlainDialogue
        ? {
            scenarioPlayerIdentity: params.activeScenario.playerIdentity,
            scenarioDialogueStyleGuide: params.activeScenario.dialogueStyleGuide?.trim() || undefined,
            scenarioOpeningPremise:
              formatOpeningPremiseSummaryForPrompt(params.activeScenario.openingSceneScript) || undefined,
          }
        : {
            ...buildScenarioStructureBody(params.activeScenario),
            scenarioOpeningPremise:
              formatOpeningPremiseSummaryForPrompt(params.activeScenario.openingSceneScript) || undefined,
          }),
      scenarioPrompt: params.activeScenario.systemPrompt,
      scenarioOpeningPrompt: isPlainDialogue ? undefined : params.activeScenario.customOpening,
      scenarioStatusPanel: params.activeScenario.statusPanel,
      statusValues: params.statusValues,
      // Ordinary chat has its own selected field notes and local event. Do not send the global log twice.
      worldState: isPlainDialogue && params.worldState
        ? { ...params.worldState, storyteller: undefined, recentWorldRumors: undefined, dailyChronicle: undefined }
        : params.worldState,
      worldCharacters: compactWorldCharacters,
      scenarioCharacterProfiles: compactProfiles,
      eventBoard: isPlainDialogue ? undefined : params.eventBoard,
      directedEvent: params.event,
      hotspot: params.hotspot,
      playerText: params.playerText,
      sceneEventParticipants: isPlainDialogue ? dialogueCastForRequest(params.participants) : params.participants || [],
      sceneEventCandidateParticipants: isPlainDialogue ? dialogueCastForRequest(params.candidateParticipants) : params.candidateParticipants || [],
      dialogueHistory: params.dialogueHistory || [],
      selectedSceneEventParticipantId: params.selectedParticipantId || null,
      selectedInventoryItemIds: params.selectedInventoryItemIds || [],
      selectedInventorySelections: params.selectedInventorySelections || [],
      interactionKind: params.interactionKind,
      scheduleGuidance: params.scheduleGuidance || undefined,
      timeTransition:
        params.timeTransition && params.timeTransition.departures.length > 0
          ? params.timeTransition
          : undefined,
      followContext: params.followContext || undefined,
      otherWorldActivities: params.otherWorldActivities || [],
      liveWorldEvent: params.liveWorldEvent || undefined,
      narratorPreference: storyPreference(params.worldState?.dailyChronicle?.narratorPreference) || undefined,
      activeDailyEvent: eventForSpeakers(params.activeDailyEvent, params.participants?.length ? params.participants : [
        { id: params.hotspot.id, characterId: params.hotspot.characterId, name: params.hotspot.characterName },
      ], params.selectedParticipantId),
      scenePhotos: params.scenePhotos,
      stageHarness: params.stageHarness || undefined,
    }, (key, value) => key === "quickChoices" || key === "suggestedActions" ? undefined : value),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = useStreamEndpoint && response.body
    ? await readDialogueStream(response.body, params.onStreamDelta!, params.signal)
    : await response.json();
  return {
    outcome:
      data?.outcome === "reward" ||
      data?.outcome === "penalty" ||
      data?.outcome === "settle" ||
      data?.outcome === "continue"
        ? data.outcome
        : "continue",
    text:
      String(data?.text || "").trim() ||
      "对方沉默片刻，似乎还在等待你的下一句话。",
    statusUpdates: Array.isArray(data?.statusUpdates) ? data.statusUpdates : [],
    worldUpdates: Array.isArray(data?.worldUpdates) ? data.worldUpdates : [],
    hotspotUpdates:
      data?.hotspotUpdates && typeof data.hotspotUpdates === "object"
        ? data.hotspotUpdates
        : undefined,
    portraitVariantId:
      typeof data?.portraitVariantId === "string"
        ? data.portraitVariantId
        : undefined,
    portraitMood:
      typeof data?.portraitMood === "string" ? data.portraitMood : undefined,
    participants: Array.isArray(data?.participants) ? data.participants : [],
    beats: Array.isArray(data?.beats) ? data.beats : undefined,
    reason: typeof data?.reason === "string" ? data.reason : undefined,
    settled: Boolean(data?.settled),
    worldRumor: typeof data?.worldRumor === "string" ? data.worldRumor : null,
    eventResolved: data?.eventResolved === true,
    eventOutcomeSummary:
      typeof data?.eventOutcomeSummary === "string" ? data.eventOutcomeSummary : null,
    followDecisions: Array.isArray(data?.followDecisions)
      ? data.followDecisions
      : undefined,
    eraConsequences:
      data?.eraConsequences && typeof data.eraConsequences === "object"
        ? data.eraConsequences
        : undefined,
    stageMove:
      data?.stageMove && typeof data.stageMove === "object"
        ? data.stageMove
        : undefined,
    stageDepartures: Array.isArray(data?.stageDepartures)
      ? data.stageDepartures
      : undefined,
    quickChoices: Array.isArray(data?.quickChoices)
      ? data.quickChoices
      : undefined,
    ripples: Array.isArray(data?.ripples) ? data.ripples : undefined,
    fieldNote:
      data?.fieldNote && typeof data.fieldNote === "object"
        ? data.fieldNote
        : undefined,
  };
}

export async function fetchLiveWorldEvents(
  params: {
    mode: "batch_plan" | "companion_collision";
    settings: GameSettings;
    scenarioTitle: string;
    scenarioDescription?: string;
    worldBrief?: string;
    scenarioDialogueStyleGuide?: string;
    playerIdentity?: string;
    timeLabel?: string;
    candidateScenes: Array<{
      sceneId: string;
      locationName: string;
      regionName?: string;
      summary?: string;
      visibleObjects?: string[];
      isCurrentScene?: boolean;
      characters: Array<{
        id: string;
        name: string;
        role?: string;
        personality?: string;
        speakingStyle?: string;
        speechExamples?: string[];
        currentAction?: string;
        relationship?: string;
        memorySnippet?: string;
        isFollowingPlayer?: boolean;
        availableMoods?: string[];
      }>;
    }>;
    recentWorldRumors?: Array<{ locationName: string; summary: string }>;
    completedEventTitles?: string[];
  },
  signal?: AbortSignal,
): Promise<LiveWorldEvent[]> {
  const response = await fetch(apiUrl("/world-live-events"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal,
  });
  if (!response.ok) {
    throw new Error(await readApiError(response));
  }
  const data = await response.json();
  return Array.isArray(data?.events) ? (data.events as LiveWorldEvent[]) : [];
}

export type ProactiveEncounterKind =
  | "passerby"
  | "arrived"
  | "companion_meet"
  | "stationed";

export interface ProactiveGreetingBeat {
  kind: "action" | "speech" | "narration";
  speakerId?: string;
  speakerName?: string;
  text: string;
  portraitMood?: string;
  portraitVariantId?: string;
  motion: "none" | "stepIn" | "stepBack" | "leanIn" | "recoil";
}

export interface ProactiveCharacterGreeting {
  quickChoices?: string[];
  id: string;
  sceneId: string;
  characterId: string;
  characterName: string;
  encounterKind: ProactiveEncounterKind;
  mood?: string;
  previewLine: string;
  beats: ProactiveGreetingBeat[];
  createdAt: number;
  fromBank?: boolean;
  bankLineId?: string;
  attitudeLabel?: string;
}

export async function fetchProactiveCharacterGreeting(
  params: {
    settings: GameSettings;
    encounterKind: ProactiveEncounterKind;
    scenarioTitle: string;
    worldBrief?: string;
    scenarioDialogueStyleGuide?: string;
    playerIdentity?: string;
    sceneId: string;
    locationName: string;
    sceneSummary?: string;
    timeLabel?: string;
    companionNames?: string[];
    otherPresentNames?: string[];
    allowSilence?: boolean;
    character: {
      id: string;
      name: string;
      hasMetPlayer?: boolean;
      characterSetting?: string;
      relationship?: string;
      memorySnippet?: string;
      currentAction?: string;
      activeJobActivity?: string;
      activeJobTimeRange?: string;
      destinationName?: string;
      availableMoods?: string[];
      portraitOptions?: Array<{ id?: string; mood?: string; label?: string }>;
    };
  },
  signal?: AbortSignal,
): Promise<ProactiveCharacterGreeting | null> {
  const response = await fetch(apiUrl("/proactive-greeting"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal,
  });
  if (!response.ok) {
    throw new Error(await readApiError(response));
  }
  const data = await response.json();
  return (data?.greeting as ProactiveCharacterGreeting) || null;
}

export async function fetchGenerateWorldOpening(
  params: {
    settings: GameSettings;
    scenarioTitle: string;
    worldBrief?: string;
    playerIdentity?: string;
    dialogueStyleGuide?: string;
    startingLocationName?: string;
    startingSceneSummary?: string;
    userIdea?: string;
    character: {
      id?: string;
      name: string;
      characterSetting?: string;
      availableMoods?: string[];
    };
  },
  signal?: AbortSignal,
): Promise<ScenarioOpeningSceneScript | null> {
  const response = await fetch(apiUrl("/generate-world-opening"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal,
  });
  if (!response.ok) {
    throw new Error(await readApiError(response));
  }
  const data = await response.json();
  return (data?.script || null) as ScenarioOpeningSceneScript | null;
}

function buildCharacterDesignImageSharedBody(
  settings: GameSettings,
  activeScenario: Scenario,
) {
  return {
    textContextPack: buildTextContextPackMeta("image_generation", [
      "author_bible",
      "visual_bible",
      "current_interaction",
      "image_evidence",
    ]),
    settings,
    scenarioTitle: activeScenario.title,
    scenarioDescription: activeScenario.description,
    projectId: activeScenario.id,
    scenarioPrompt: activeScenario.systemPrompt,
    scenarioImagePrompt: activeScenario.imagePrompt,
    scenarioCharacterArtGuide:
      activeScenario.characterArtStyle?.prompt ||
      activeScenario.characterArtGuide,
    scenarioCharacterArtStyle: characterDesignCharacterArtStyle(
      activeScenario.characterArtStyle,
    ),
    allowWebSearch: activeScenario.creativeBrief?.allowWebSearch !== false,
    worldSourceMode: activeScenario.creativeBrief?.worldSourceMode,
    worldSourceName: activeScenario.creativeBrief?.worldSourceName,
    characterReferenceResearchGuide:
      activeScenario.creativeBrief?.characterReferenceResearchGuide,
    traceProviderRequests: true,
  };
}

// A 2048x3072 design image regularly takes 3-4 minutes. The server allows
// 300 s for the image request and body, so the browser must wait longer
// than that or it abandons images the server is still receiving.
const CHARACTER_DESIGN_IMAGE_CLIENT_TIMEOUT_MS = 420000;

export async function generateCharacterDesignImage(params: {
  settings: GameSettings;
  activeScenario: Scenario;
  characterProfile: ScenarioCharacterProfile;
  webResearch?: boolean;
  researchMode?: "reference_only" | "reference_and_design_notes";
}): Promise<CharacterDesignImageResult> {
  const response = await fetchWithClientTimeout(
    apiUrl("/generate-character-design-image"),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...buildCharacterDesignImageSharedBody(
          params.settings,
          params.activeScenario,
        ),
        characterProfile: characterDesignInputs(params.characterProfile),
        webResearch: params.webResearch === true,
        characterDesignResearchMode:
          params.webResearch === true ? params.researchMode : undefined,
      }),
    },
    params.webResearch ? 900000 : CHARACTER_DESIGN_IMAGE_CLIENT_TIMEOUT_MS,
    `角色设计图「${params.characterProfile.name || "未命名角色"}」`,
  );

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  if (!data?.referenceImage?.image) {
    throw new Error("Character design API returned no image");
  }
  return rememberProviderTrace(data as CharacterDesignImageResult, data);
}

export async function generateCharacterDesignImages(params: {
  settings: GameSettings;
  activeScenario: Scenario;
  requests: Array<{
    profileId: string;
    characterProfile: ScenarioCharacterProfile;
    webResearch?: boolean;
    researchMode?: "reference_only" | "reference_and_design_notes";
  }>;
  onResult?: (event: CharacterDesignImageBatchEvent) => void | Promise<void>;
}): Promise<CharacterDesignImageBatchEvent[]> {
  const controller = new AbortController();
  const timeoutMs = params.requests.some((request) => request.webResearch)
    ? 900000
    : CHARACTER_DESIGN_IMAGE_CLIENT_TIMEOUT_MS;
  const timeoutId = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(apiUrl("/generate-character-design-images"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        ...buildCharacterDesignImageSharedBody(
          params.settings,
          params.activeScenario,
        ),
        requests: params.requests.map(request => ({ ...request, characterProfile: characterDesignInputs(request.characterProfile) })),
      }),
    });
    if (!response.ok) throw new Error(await readApiError(response));
    if (!response.body) throw new Error("批量人物设计接口没有返回结果流。");

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const events: CharacterDesignImageBatchEvent[] = [];
    let pending = "";
    const consumeLine = async (line: string) => {
      if (!line.trim()) return;
      const event = JSON.parse(line) as CharacterDesignImageBatchEvent;
      if (event.ok && !event.result?.referenceImage?.image) {
        throw new Error(
          `角色设计图「${event.name || event.profileId}」返回了空图片。`,
        );
      }
      events.push(event);
      await params.onResult?.(event);
    };

    while (true) {
      const { value, done } = await reader.read();
      pending += decoder.decode(value || new Uint8Array(), { stream: !done });
      const lines = pending.split("\n");
      pending = lines.pop() || "";
      for (const line of lines) await consumeLine(line);
      if (done) break;
    }
    await consumeLine(pending);
    return events;
  } catch (error) {
    if ((error as Error)?.name === "AbortError") {
      throw new Error(
        `批量人物设计等待超过 ${Math.round(timeoutMs / 1000)} 秒，已停止等待。`,
      );
    }
    throw error;
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

function characterDossierTextProfile(
  profile: Partial<ScenarioCharacterProfile> | undefined,
) {
  if (!profile) return profile;
  const { designReferenceImages, referenceImages, portraitVariants, artProfile, ...text } = profile;
  return {
    ...text,
    artProfile: artProfile ? { visualPrompt: artProfile.visualPrompt } : undefined,
  };
}

function characterDossierTextScenario(scenario: Scenario) {
  return {
    id: scenario.id,
    title: scenario.title,
    description: scenario.description,
    systemPrompt: scenario.systemPrompt,
    characterArtGuide: scenario.characterArtGuide,
    characterArtStyle: scenario.characterArtStyle
      ? { prompt: scenario.characterArtStyle.prompt }
      : undefined,
    statusPanel: scenario.statusPanel,
    presetLocations: scenario.presetLocations?.map(({ id, name, description }) => ({
      id, name, description,
    })),
    creativeBrief: scenario.creativeBrief ? {
      wish: scenario.creativeBrief.wish,
      allowWebSearch: scenario.creativeBrief.allowWebSearch,
      worldSourceMode: scenario.creativeBrief.worldSourceMode,
      worldSourceName: scenario.creativeBrief.worldSourceName,
      characterRoster: scenario.creativeBrief.characterRoster,
      characterPlanningVersion: scenario.creativeBrief.characterPlanningVersion,
    } : undefined,
  };
}

function restoreCharacterDossierMedia(
  result: CharacterDossierDraftResult,
  currentProfile: Partial<ScenarioCharacterProfile> | undefined,
): CharacterDossierDraftResult {
  if (!currentProfile) return result;
  // The composer shallow-merges the returned profile. Server empty arrays must
  // not erase images that were intentionally kept out of the text request.
  return {
    ...result,
    profile: {
      ...result.profile,
      designReferenceImages: currentProfile.designReferenceImages,
      referenceImages: currentProfile.referenceImages || [],
      portraitVariants: currentProfile.portraitVariants || [],
      artProfile: mergeCreatorDossierArtProfile(currentProfile, result.profile),
    },
  };
}

export async function generateCharacterDossier(params: {
  settings: GameSettings;
  activeScenario: Scenario;
  request: string;
  revision?: string;
  currentProfile?: Partial<ScenarioCharacterProfile>;
  previewOnly?: boolean;
  promptOnly?: boolean;
  allowWebSearch?: boolean;
}): Promise<CharacterDossierDraftResult> {
  const response = await fetchWithClientTimeout(
    apiUrl("/generate-character-dossier"),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: stringifyCreatorTextRequest({
        settings: params.settings,
        activeScenario: characterDossierTextScenario(params.activeScenario),
        request: params.request,
        revision: params.revision,
        currentProfile: characterDossierTextProfile(params.currentProfile),
        previewOnly: params.previewOnly === true,
        promptOnly: params.promptOnly === true,
        allowWebSearch: params.allowWebSearch !== false && params.activeScenario.creativeBrief?.allowWebSearch !== false,
      }),
    },
    // Web-enabled dossier generation may use one provider retry and, when the
    // returned text is malformed, one JSON-only repair call.
    780000,
    `人物设定「${params.currentProfile?.name || "新人物"}」`,
  );
  if (!response.ok) throw new Error(await readApiError(response));
  const data = await response.json();
  if (!data?.profile?.name) throw new Error("人物设定接口没有返回有效档案。");
  if (data.fallback === true && params.promptOnly !== true) {
    throw new Error(
      data.warning || "文字模型没有生成人物档案，已停止保存占位内容。",
    );
  }
  return restoreCharacterDossierMedia(data, params.currentProfile);
}

export async function generateCharacterDossiers(params: {
  settings: GameSettings;
  activeScenario: Scenario;
  requests: Array<{
    request: string;
    revision?: string;
    currentProfile?: Partial<ScenarioCharacterProfile>;
  }>;
}): Promise<{
  results: CharacterDossierBatchItemResult[];
}> {
  const response = await fetchWithClientTimeout(
    apiUrl("/generate-character-dossiers"),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: stringifyCreatorTextRequest({
        settings: params.settings,
        activeScenario: characterDossierTextScenario(params.activeScenario),
        allowWebSearch: params.activeScenario.creativeBrief?.allowWebSearch !== false,
        requests: params.requests.map((request) => ({
          ...request,
          currentProfile: characterDossierTextProfile(request.currentProfile),
        })),
      }),
    },
    780000,
    `批量人物设定（${params.requests.length} 人）`,
  );
  if (!response.ok) throw new Error(await readApiError(response));
  const data = await response.json();
  if (!Array.isArray(data?.results))
    throw new Error("批量人物设定接口没有返回有效结果。");
  return {
    results: (data.results as CharacterDossierBatchItemResult[]).map((item, index) =>
      item.result
        ? {
            ...item,
            result: restoreCharacterDossierMedia(
              item.result,
              params.requests[item.index ?? index]?.currentProfile,
            ),
          }
        : item,
    ),
  };
}

export async function generateCreatorConceptImage(params: {
  settings: GameSettings;
  activeScenario: Scenario;
  kind:
    | "overall"
    | "character-style"
    | "scene-style-reference"
    | "character-style-reference"
    | "region"
    | "panorama-style-sample"
    | "map-style-sample";
  region?: ScenarioMapRegion;
  referenceImages?: string[];
  timeoutMs?: number;
  /** RULES G33: what the style-sample panorama / map tile shows. */
  styleSample?: { content: string; lighting?: string; regionName?: string; mapContent?: string };
}): Promise<CreatorConceptImageResult> {
  const response = await fetchWithClientTimeout(
    apiUrl("/generate-creator-concept-image"),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params.styleSample ? {
        settings: params.settings,
        kind: params.kind,
        projectId: params.activeScenario.id,
        styleSample: params.styleSample,
        activeScenario: {
          imagePrompt: params.activeScenario.imagePrompt,
          illustratedMapArtGuide: params.activeScenario.illustratedMapArtGuide,
        },
        traceProviderRequests: true,
      } : {
        textContextPack: buildTextContextPackMeta("image_generation", [
          "author_bible", "visual_bible", "current_interaction",
        ]),
        settings: params.settings,
        kind: params.kind,
        region: params.region,
        creatorConceptReferenceImages: IMAGE_STYLE_REFERENCE_INPUTS_ENABLED
          ? (params.referenceImages || []).filter(Boolean).slice(0, 4)
          : [],
        scenarioTitle: params.activeScenario.title,
        scenarioDescription: params.activeScenario.description,
        ...buildScenarioStructureBody(params.activeScenario, {
          includeLocationDesignGuide: true,
        }),
        scenarioPrompt: params.activeScenario.systemPrompt,
        scenarioImagePrompt: params.activeScenario.imagePrompt,
        sceneConceptPrompt:
          params.activeScenario.creativeBrief?.sceneConceptPrompt ||
          params.activeScenario.description ||
          params.activeScenario.creativeBrief?.wish,
        characterConceptPrompt:
          params.activeScenario.creativeBrief?.characterConceptPrompt,
        scenarioCharacterArtGuide:
          params.activeScenario.characterArtStyle?.prompt ||
          params.activeScenario.characterArtGuide,
        scenarioCharacterArtStyle: textOnlyCharacterArtStyle(
          params.activeScenario.characterArtStyle,
        ),
        ...buildScenarioReferenceBody(params.activeScenario),
        scenarioCharacterProfiles: params.activeScenario.characterProfiles,
        traceProviderRequests: true,
      }),
    },
    params.timeoutMs ?? (params.styleSample ? 330000 : 180000),
    params.kind === "panorama-style-sample" ? "画风示意全景"
      : params.kind === "map-style-sample" ? "画风示意地图块"
      : params.kind === "region"
      ? `区域概念图「${params.region?.name || "未命名区域"}」`
      : params.kind === "scene-style-reference"
        ? "场景画风参考图"
        : params.kind === "character-style-reference"
          ? "人物画风参考图"
          : params.kind === "character-style"
            ? "人物画风概念图"
            : "场景画风概念图",
  );

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  if (!data?.image) {
    throw new Error("Creator concept image API returned no image");
  }
  return rememberProviderTrace(data as CreatorConceptImageResult, data);
}

export async function generateRuntimeRegionMapImage(params: {
  settings: GameSettings;
  activeScenario: Scenario;
  plan:
    | RuntimeRegionPlan
    | {
        id: string;
        name: string;
        description: string;
        scenes: Array<{
          name: string;
          description: string;
          mapLandmark?: string;
        }>;
        mapPrompt?: string;
        mapStylePrompt?: string;
      };
  mapContext?: RuntimeRegionMapContext;
}): Promise<{
  image: string;
  displayImage?: string;
  depth?: MapDepthAsset;
  prompt: string;
  createdAt: number;
  markers: Array<{
    sceneIndex: number;
    x: number;
    y: number;
    confidence?: number;
  }>;
}> {
  const response = await fetchWithClientTimeout(
    apiUrl("/generate-runtime-region-map-image"),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        settings: params.settings,
        scenarioTitle: params.activeScenario.title,
        worldSourceName: params.activeScenario.creativeBrief?.worldSourceName,
        scenarioImagePrompt: params.activeScenario.imagePrompt,
        illustratedMapArtGuide: params.activeScenario.illustratedMapArtGuide,
        illustratedMapArtReferenceImage: params.activeScenario.illustratedMapArtReferenceImage,
        plan: params.plan,
        mapContext: params.mapContext,
        traceProviderRequests: true,
      }),
    },
    360000,
    `新区地图“${params.plan.name}”`,
  );
  if (!response.ok) throw new Error(await readApiError(response));
  const data = await response.json();
  if (!data?.image) throw new Error("新区地图接口没有返回图片。");
  return rememberProviderTrace(data, data);
}

export type IllustratedMapVisualBriefResult = {
  sharedMapStyle: string;
  briefs: Array<{
    id: string;
    mapPrompt: string;
    mapDescription?: string;
    usedFallback?: boolean;
    sourceLocationCount?: number;
  }>;
  notes?: string[];
};

export async function prepareMapImageDepth(imageUrl: string): Promise<MapDepthAsset | undefined> {
  try {
    const response = await fetchWithClientTimeout(
      apiUrl("/map-depth/image"),
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ imageUrl }) },
      120000,
      "地图深度",
    );
    if (!response.ok) return undefined;
    return (await response.json()).depth;
  } catch { return undefined; }
}

export async function generateIllustratedMapVisualBriefs(params: {
  scenario: Scenario;
  settings: GameSettings;
  mapSpaceId: string;
  mapSpaceName: string;
  regions: ScenarioMapRegion[];
  locations: ScenarioPresetLocation[];
}): Promise<IllustratedMapVisualBriefResult> {
  const response = await fetchWithClientTimeout(
    apiUrl("/generate-illustrated-map-visual-briefs"),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: stringifyCreatorTextRequest({
        title: params.scenario.title,
        description: params.scenario.description,
        worldSetting: params.scenario.systemPrompt,
        locationDesignGuide: params.scenario.locationDesignGuide,
        scenarioImagePrompt: params.scenario.imagePrompt,
        illustratedMapArtGuide: params.scenario.illustratedMapArtGuide,
        mapSpaceId: params.mapSpaceId,
        mapSpaceName: params.mapSpaceName,
        regions: params.regions,
        locations: params.locations,
        settings: params.settings,
      }),
    },
    240000,
    `绘卷画面说明“${params.mapSpaceName}”`,
  );
  if (!response.ok) throw new Error(await readApiError(response));
  return parseJsonResponse<IllustratedMapVisualBriefResult>(
    response,
    "AI 绘卷地图画面说明返回格式错误",
  );
}

export type RuntimeRegionMapImageBatchEvent = {
  requestId: string;
  ok: boolean;
  result?: Awaited<ReturnType<typeof generateRuntimeRegionMapImage>>;
  error?: string;
  elapsedMs: number;
};

export function generateRuntimeRegionMapImages(params: {
  settings: GameSettings;
  activeScenario: Scenario;
  requests: Array<{
    requestId: string;
    plan: Parameters<typeof generateRuntimeRegionMapImage>[0]["plan"];
    mapContext?: RuntimeRegionMapContext;
  }>;
  onResult?: (event: RuntimeRegionMapImageBatchEvent) => void | Promise<void>;
}) {
  return requestNdjsonBatch<RuntimeRegionMapImageBatchEvent>({
    path: "/generate-runtime-region-map-images",
    body: {
      sharedBody: {
        settings: params.settings,
        scenarioTitle: params.activeScenario.title,
        worldSourceName: params.activeScenario.creativeBrief?.worldSourceName,
        scenarioImagePrompt: params.activeScenario.imagePrompt,
        illustratedMapArtGuide: params.activeScenario.illustratedMapArtGuide,
        illustratedMapArtReferenceImage: params.activeScenario.illustratedMapArtReferenceImage,
        traceProviderRequests: true,
      },
      requests: params.requests,
    },
    timeoutMs: 900000,
    timeoutLabel: `批量绘卷地图（${params.requests.length} 张）`,
    onResult: params.onResult,
  });
}

export async function reconcileRuntimeRegionMapImages(
  tiles: Array<
    Pick<
      IllustratedRegionMapTile,
      "id" | "regionId" | "mapSpaceId" | "imageUrl" | "gridX" | "gridY"
    >
  >,
): Promise<{
  seamCorrectionVersion: number;
  updates: Array<{
    id: string;
    regionId: string;
    image: string;
    changed: boolean;
  }>;
}> {
  const response = await fetchWithClientTimeout(
    apiUrl("/reconcile-runtime-region-map-images"),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tiles }),
    },
    300000,
    "绘卷地图接缝整理",
  );
  if (!response.ok) throw new Error(await readApiError(response));
  const data = await response.json();
  if (!Array.isArray(data?.updates))
    throw new Error("绘卷地图接缝整理没有返回图块结果。");
  return data;
}

export async function generateCharacterPortraitVariants(params: {
  settings: GameSettings;
  characterProfile: ScenarioCharacterProfile;
  referenceImageId?: string;
  stageHeightCm?: number;
  variantCount?: number;
  variantRequest?: string;
  variantMode?:
    | "stage"
    | "expression"
    | "expression_sheet"
    | "stage_sheet"
    | "library_action"
    | "library_action_pair_sheet"
    | "library_expression_sheet"
    | "library_state_pair_sheet"
    | "library_state";
  stageSheetCount?: 2 | 3 | 4;
  libraryAction?: CharacterPortraitActionPlan;
  libraryActions?: CharacterPortraitActionPlan[];
  libraryStates?: CharacterPortraitStatePlan[];
  sourceImageUrl?: string;
  identityReferenceImageUrl?: string;
  sourceBackgroundColorHex?: string;
  identityReferenceBackgroundColorHex?: string;
  keyColorHex?: string;
  excludeKeyColorHex?: string;
}): Promise<CharacterPortraitVariantsResult> {
  const response = await fetchWithClientTimeout(
    apiUrl("/generate-character-portrait-variants"),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        settings: params.settings,
        characterProfile: params.characterProfile,
        referenceImageId: params.referenceImageId,
        stageHeightCm: params.stageHeightCm,
        variantCount: params.variantCount,
        variantRequest: params.variantRequest,
        variantMode: params.variantMode,
        stageSheetCount: params.stageSheetCount,
        libraryAction: params.libraryAction,
        libraryActions: params.libraryActions,
        libraryStates: params.libraryStates,
        sourceImageUrl: params.sourceImageUrl,
        identityReferenceImageUrl: params.identityReferenceImageUrl,
        sourceBackgroundColorHex: params.sourceBackgroundColorHex,
        identityReferenceBackgroundColorHex:
          params.identityReferenceBackgroundColorHex,
        keyColorHex: params.keyColorHex,
        excludeKeyColorHex: params.excludeKeyColorHex,
      }),
    },
    780000,
    `角色立绘差分「${params.characterProfile.name || "未命名角色"}」`,
  );

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  if (!Array.isArray(data?.variants)) {
    throw new Error("Character portrait API returned no variants");
  }
  return {
    variants: data.variants as ScenarioCharacterPortraitVariant[],
  };
}

export function generateCharacterPortraitVariantBatches(params: {
  settings: GameSettings;
  requests: Array<{
    profileId: string;
    characterProfile: ScenarioCharacterProfile;
    referenceImageId?: string;
    stageHeightCm?: number;
    variantCount?: number;
    variantRequest?: string;
    variantMode?: Parameters<
      typeof generateCharacterPortraitVariants
    >[0]["variantMode"];
    stageSheetCount?: 2 | 3 | 4;
    libraryAction?: CharacterPortraitActionPlan;
    libraryActions?: CharacterPortraitActionPlan[];
    libraryStates?: CharacterPortraitStatePlan[];
    sourceImageUrl?: string;
    identityReferenceImageUrl?: string;
    sourceBackgroundColorHex?: string;
    identityReferenceBackgroundColorHex?: string;
    keyColorHex?: string;
    excludeKeyColorHex?: string;
  }>;
  onResult?: (event: CharacterPortraitBatchEvent) => void | Promise<void>;
}) {
  return requestNdjsonBatch<CharacterPortraitBatchEvent>({
    path: "/generate-character-portrait-variant-batches",
    body: { settings: params.settings, requests: params.requests },
    timeoutMs: 390000,
    timeoutLabel: `批量互动立绘（${params.requests.length} 组）`,
    onResult: params.onResult,
  });
}

export async function planCharacterPortraitLibrary(params: {
  settings: GameSettings;
  characterProfile: ScenarioCharacterProfile;
  referenceImageId: string;
  stageHeightCm?: number;
  instruction?: string;
  targetCount?: number;
  existingStates?: Array<{ label?: string; mood?: string }>;
  worldContext?: CharacterPortraitWorldContext;
}): Promise<CharacterPortraitLibraryPlanResult> {
  const response = await fetchWithClientTimeout(
    apiUrl("/plan-character-portrait-library"),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        settings: params.settings,
        characterProfile: params.characterProfile,
        referenceImageId: params.referenceImageId,
        stageHeightCm: params.stageHeightCm,
        instruction: params.instruction,
        targetCount: normalizeCharacterPortraitLibraryTarget(
          params.targetCount,
        ),
        existingStates: params.existingStates,
        worldContext: params.worldContext,
      }),
    },
    390000,
    `人物差分库规划“${params.characterProfile.name || "未命名角色"}”`,
  );

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  if (!Array.isArray(data?.states)) {
    throw new Error("人物差分库规划没有返回状态列表");
  }
  return data as CharacterPortraitLibraryPlanResult;
}

export async function generateBreachVisualOverride(params: {
  settings: GameSettings;
  activeScenario: Scenario;
  currentScene: SceneSnapshot;
  targetKind: "character" | "object";
  targetName: string;
  request: string;
  referenceImageUrl?: string;
  extraReferenceImageUrls?: string[];
  hotspot?: Partial<SceneHotspot>;
  regionAction?: Partial<RegionActionPayload>;
  statusValues?: StatusPanelValues;
  worldState?: WorldState;
  worldCharacters?: Record<string, WorldCharacterState>;
  eventBoard?: DirectorEventBoard;
  activeDirectedEvent?: DirectorEventBoard["activeDirectedEvent"];
}): Promise<BreachVisualOverrideResult> {
  const response = await fetchWithClientTimeout(
    apiUrl("/generate-breach-visual-override"),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        settings: params.settings,
        activeScenario: params.activeScenario,
        currentScene: {
          id: params.currentScene.id,
          title: params.currentScene.title,
          subtitle: params.currentScene.subtitle,
          locationKey: params.currentScene.locationKey,
          imagePrompt: params.currentScene.imagePrompt,
        },
        targetKind: params.targetKind,
        targetName: params.targetName,
        request: params.request,
        referenceImageUrl: params.referenceImageUrl,
        extraReferenceImageUrls: params.extraReferenceImageUrls,
        hotspot: params.hotspot,
        regionAction: params.regionAction,
        statusValues: params.statusValues,
        worldState: params.worldState,
        worldCharacters: params.worldCharacters,
        eventBoard: params.eventBoard,
        activeDirectedEvent: params.activeDirectedEvent,
        traceProviderRequests: true,
        textContextPack: buildTextContextPackMeta("focus_visual_asset", [
          "author_bible",
          "visual_bible",
          "runtime_ledger",
          "director_board",
          "current_interaction",
          "recent_history",
          "image_evidence",
        ]),
      }),
    },
    480000,
    `越界视觉改造「${params.targetName || "对象"}」`,
  );

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  if (!data?.image) {
    throw new Error("Breach visual override API returned no image");
  }
  return rememberProviderTrace(data as BreachVisualOverrideResult, data);
}

export async function planCharacterPortraitVariants(params: {
  settings: GameSettings;
  characterProfile: ScenarioCharacterProfile;
  referenceImageId?: string;
  stageHeightCm?: number;
  variantCount?: number;
  variantRequest?: string;
}): Promise<CharacterPortraitVariantPromptPlanResult> {
  const response = await fetch(apiUrl("/plan-character-portrait-variants"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      settings: params.settings,
      characterProfile: params.characterProfile,
      referenceImageId: params.referenceImageId,
      stageHeightCm: params.stageHeightCm,
      variantCount: params.variantCount,
      variantRequest: params.variantRequest,
    }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  if (!Array.isArray(data?.variants)) {
    throw new Error("Character portrait plan API returned no variants");
  }
  return {
    variants: data.variants.map((item: any) => ({
      label: typeof item?.label === "string" ? item.label : "差分",
      mood: typeof item?.mood === "string" ? item.mood : undefined,
      note: typeof item?.note === "string" ? item.note : "",
    })),
    fallback: Boolean(data?.fallback),
  };
}

export async function generateCharacterStatePackage(params: {
  currentScene: SceneSnapshot;
  sceneHistory: SceneSnapshot[];
  settings: GameSettings;
  activeScenario: Scenario;
  statusValues?: StatusPanelValues;
  worldCharacters?: Record<string, WorldCharacterState>;
  targetCharacterId?: string;
  requiredCharacterStates?: CharacterStateCandidatePlan[];
  gameSeed?: number;
  directorEventType?: SceneDirectorEventType;
  baseImageUrl?: string;
  transitionReferenceImage?: SceneTransitionReferenceImage;
  freshSceneFromTransition?: boolean;
  reuseExistingLayerMaterials?: boolean;
  reuseFullStateImageUrl?: string;
  reuseCleanBackgroundImageUrl?: string;
  cropComparisonMode?: "full_only" | "full_and_clean";
  creatorOwnedSceneIslandCrop?: boolean;
}): Promise<CharacterStatePackageResult> {
  const requestBody = {
    textContextPack: buildTextContextPackMeta("character_state_package", [
      "author_bible",
      "visual_bible",
      "runtime_ledger",
      "current_interaction",
      "recent_history",
      "image_evidence",
    ]),
    currentScene: params.currentScene,
    sceneHistory: params.sceneHistory,
    settings: params.settings,
    scenarioTitle: params.activeScenario.title,
    scenarioDescription: params.activeScenario.description,
    ...buildScenarioStructureBody(params.activeScenario, {
      includeLocationDesignGuide: true,
    }),
    scenarioPrompt: params.activeScenario.systemPrompt,
    scenarioOpeningPrompt: params.activeScenario.customOpening,
    scenarioImagePrompt: params.activeScenario.imagePrompt,
    scenarioStatusPanel: params.activeScenario.statusPanel,
    statusValues: params.statusValues,
    scenarioCharacterProfiles: params.activeScenario.characterProfiles,
    baseImageUrl: params.baseImageUrl,
    transitionReferenceImage: params.transitionReferenceImage,
    freshSceneFromTransition: params.freshSceneFromTransition,
    reuseExistingLayerMaterials: params.reuseExistingLayerMaterials,
    reuseFullStateImageUrl: params.reuseFullStateImageUrl,
    reuseCleanBackgroundImageUrl: params.reuseCleanBackgroundImageUrl,
    cropComparisonMode: params.cropComparisonMode,
    creatorOwnedSceneIslandCrop: params.creatorOwnedSceneIslandCrop,
    worldCharacters: params.worldCharacters,
    targetCharacterId: params.targetCharacterId,
    requiredCharacterStates: params.requiredCharacterStates,
    gameSeed: params.gameSeed,
    directorEventType: params.directorEventType,
    traceProviderRequests: true,
  };
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const response = await fetch(
        apiUrl("/generate-character-state-package"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
        },
      );

      if (!response.ok) {
        const message = await readApiError(response);
        const error = new Error(message);
        if (
          !/(fetch failed|network|连接失败|超时|aborted|429|500|502|503|504)/i.test(
            message,
          )
        ) {
          throw error;
        }
        throw Object.assign(error, { retryable: true });
      }

      const data = await response.json();
      if (!data?.materialImage?.url || !Array.isArray(data?.candidates)) {
        throw new Error("Character state package API returned invalid data");
      }
      return rememberProviderTrace(data as CharacterStatePackageResult, data);
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      const retryable =
        Boolean((error as { retryable?: boolean })?.retryable) ||
        /(fetch failed|network|连接失败|超时|aborted|429|500|502|503|504)/i.test(
          message,
        );
      if (attempt >= 2 || !retryable) throw error;
      console.warn("[character-state-package:client-retry]", {
        attempt,
        reason: message.slice(0, 240),
      });
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Character state package request failed");
}

export type CharacterStatePackageBatchEvent = {
  locationId: string;
  sceneId: string;
  name: string;
  ok: boolean;
  result?: CharacterStatePackageResult;
  error?: string;
  elapsedMs: number;
};

export function generateCharacterStatePackages(params: {
  settings: GameSettings;
  activeScenario: Scenario;
  statusValues?: StatusPanelValues;
  worldCharacters?: Record<string, WorldCharacterState>;
  sceneHistory: SceneSnapshot[];
  requests: Array<{
    locationId: string;
    name: string;
    currentScene: SceneSnapshot;
    targetCharacterId?: string;
    requiredCharacterStates: CharacterStateCandidatePlan[];
    gameSeed?: number;
    directorEventType?: SceneDirectorEventType;
    baseImageUrl?: string;
    creatorOwnedSceneIslandCrop?: boolean;
  }>;
  onResult?: (event: CharacterStatePackageBatchEvent) => void | Promise<void>;
}) {
  return requestNdjsonBatch<CharacterStatePackageBatchEvent>({
    path: "/generate-character-state-packages",
    body: {
      sharedBody: {
        textContextPack: buildTextContextPackMeta("character_state_package", [
          "author_bible",
          "visual_bible",
          "runtime_ledger",
          "current_interaction",
          "recent_history",
          "image_evidence",
        ]),
        sceneHistory: params.sceneHistory,
        settings: params.settings,
        scenarioTitle: params.activeScenario.title,
        scenarioDescription: params.activeScenario.description,
        ...buildScenarioStructureBody(params.activeScenario, {
          includeLocationDesignGuide: true,
        }),
        scenarioPrompt: params.activeScenario.systemPrompt,
        scenarioOpeningPrompt: params.activeScenario.customOpening,
        scenarioImagePrompt: params.activeScenario.imagePrompt,
        scenarioStatusPanel: params.activeScenario.statusPanel,
        statusValues: params.statusValues,
        scenarioCharacterProfiles: params.activeScenario.characterProfiles,
        worldCharacters: params.worldCharacters,
        traceProviderRequests: true,
      },
      requests: params.requests,
    },
    timeoutMs: 1200000,
    timeoutLabel: `批量人物状态贴图（${params.requests.length} 个场景）`,
    onResult: params.onResult,
  });
}

export async function planCreatorRegionCharacterActions(params: {
  settings: GameSettings;
  activeScenario: Scenario;
  region: { id: string; name: string };
  scenes: Array<{
    locationId: string;
    name: string;
    baseImageUrl: string;
    requiredCharacterStates: CharacterStateCandidatePlan[];
    currentMaterialImageUrl?: string;
  }>;
  edit?: {
    message: string;
    instruction: string;
    locationIds: string[];
    targetCharacterId?: string;
    creatorSession?: ScenarioCreatorSession;
  };
}) {
  const requiredStates = params.scenes.flatMap(scene => scene.requiredCharacterStates);
  const matchesRequiredCharacter = (item?: { id?: string; profileId?: string | null; name?: string }) =>
    Boolean(
      item &&
        requiredStates.some(
          state =>
            (state.characterId &&
              (state.characterId === item.id || state.characterId === item.profileId)) ||
            (state.characterName && state.characterName === item.name),
        ),
    );
  const openingSnapshots = (params.activeScenario.openingScenes || []).flatMap(opening => [
    ...(opening.scene ? [opening.scene] : []),
    ...(Array.isArray(opening.scenes) ? opening.scenes : []),
  ]);
  const scenesWithOpeningMeta = params.scenes.map(scene => {
    const matchedSnapshot = openingSnapshots.find(
      snapshot =>
        snapshot?.state?.flags?.presetLocationId === scene.locationId ||
        snapshot?.id === scene.locationId ||
        (snapshot?.title && snapshot.title.trim() === scene.name.trim()),
    );
    return {
      ...scene,
      ...(matchedSnapshot?.id ? { sceneId: matchedSnapshot.id } : {}),
      ...(matchedSnapshot?.locationKey ? { locationKey: matchedSnapshot.locationKey } : {}),
    };
  });
  const matchedWorldCharacters: Record<string, Record<string, unknown>> = {};
  for (const opening of params.activeScenario.openingScenes || []) {
    for (const [key, character] of Object.entries(opening.worldCharacters || {})) {
      if (!matchesRequiredCharacter(character)) continue;
      matchedWorldCharacters[key] = creatorAssistantFields(character, [
        "id",
        "profileId",
        "name",
        "characterSetting",
        "homeSceneId",
        "homeLocationKey",
        "routineProfile",
        "schedule",
        "activityLocations",
      ]);
    }
  }
  const matchedRoster = (params.activeScenario.creativeBrief?.characterRoster || [])
    .filter(entry => matchesRequiredCharacter(entry))
    .map(entry =>
      creatorAssistantFields(entry, ["id", "name", "primaryLocationId", "coreSchedule", "visitActionsByLocationId"]),
    );
  const session = params.edit?.creatorSession;
  const response = await fetch(apiUrl("/plan-creator-region-character-actions"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      settings: params.settings,
      region: params.region,
      scenes: scenesWithOpeningMeta,
      scenarioCharacterProfiles: params.activeScenario.characterProfiles?.filter(profile =>
        matchesRequiredCharacter(profile))
        .map(profile => creatorAssistantFields(profile, [
          "id",
          "name",
          "identity",
          "role",
          "description",
          "characterSetting",
          "personality",
          "presenceRules",
          "coreSchedule",
          "routineProfile",
          "activityLocations",
        ])),
      ...(matchedRoster.length ? { characterRoster: matchedRoster } : {}),
      ...(Object.keys(matchedWorldCharacters).length ? { worldCharacters: matchedWorldCharacters } : {}),
      edit: params.edit && { ...params.edit, creatorSession: session && {
        version: session.version,
        summary: session.summary && { content: session.summary.content.slice(0, 2400) },
        messages: session.messages.filter(message =>
          message.role === "user" || message.role === "assistant" && message.kind === "result")
          .slice(-8).map(message => ({
            role: message.role, kind: message.kind, content: message.content.slice(0, 1200),
          })),
      } },
    }),
  });
  if (!response.ok) throw new Error(await readApiError(response));
  return (await response.json()) as {
    regionId: string;
    regionName: string;
    actionsByLocationId: Record<string, CharacterStateCandidatePlan[]>;
  };
}

async function listServerWorldSaves(): Promise<WorldSaveSummary[]> {
  const response = await fetch(apiUrl("/world-saves"));
  if (!response.ok) throw new Error(await readApiError(response));
  const data = await response.json();
  return Array.isArray(data?.saves)
    ? data.saves.map((save: WorldSaveSummary) => ({
        ...save,
        storage: "server" as const,
      }))
    : [];
}

export async function listWorldSaves(): Promise<WorldSaveSummary[]> {
  const [localResult, serverResult] = await Promise.allSettled([
    listLocalWorldSaves(),
    listServerWorldSaves(),
  ]);
  const localSaves =
    localResult.status === "fulfilled" ? localResult.value : [];
  const serverSaves =
    serverResult.status === "fulfilled" ? serverResult.value : [];
  if (localResult.status === "rejected" && serverResult.status === "rejected") {
    throw serverResult.reason || localResult.reason;
  }
  if (localResult.status === "rejected")
    console.warn("[world-save:local:list]", localResult.reason);
  if (serverResult.status === "rejected")
    console.warn("[world-save:server:list]", serverResult.reason);
  return [...serverSaves, ...localSaves];
}

async function readServerWorldSave(id: string): Promise<WorldSaveData> {
  const response = await fetch(
    apiUrl(`/world-saves/${encodeURIComponent(id)}`),
  );
  if (!response.ok) {
    throw new Error(await readApiError(response));
  }
  const data = await response.json();
  if (!data?.save) throw new Error("World save API returned no save");
  const save = data.save as WorldSaveData;
  return {
    ...save,
    storage: "server",
    session: { ...save.session, activeWorldSaveStorage: "server" },
  };
}

export async function readWorldSave(
  id: string,
  storage?: WorldSaveStorage,
): Promise<WorldSaveData> {
  if (storage === "server") return readServerWorldSave(id);
  if (storage === "local") {
    const localSave = await readLocalWorldSave(id);
    if (!localSave) throw new Error("没有找到这个本机存档。");
    return localSave;
  }
  const localSave = await readLocalWorldSave(id);
  return localSave || readServerWorldSave(id);
}

export async function writeWorldSave(params: {
  id?: string | null;
  name: string;
  scenarioId: string;
  scenarioTitle: string;
  session: WorldSaveSession;
  thumbnailDataUrl?: string | null;
  thumbnailUrl?: string | null;
  storage?: WorldSaveStorage;
  publish?: boolean;
}): Promise<WorldSaveData> {
  if (params.storage !== "server") return writeLocalWorldSave(params);
  const response = await fetch(apiUrl("/world-saves"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!response.ok) throw new Error(await readApiError(response));
  const data = await response.json();
  if (!data?.save) throw new Error("World save API returned no save");
  return {
    ...data.save,
    storage: "server",
    session: { ...data.save.session, activeWorldSaveStorage: "server" },
  } as WorldSaveData;
}

export async function renameWorldSave(
  id: string,
  name: string,
  storage: WorldSaveStorage = "local",
): Promise<WorldSaveData> {
  if (storage === "local") return renameLocalWorldSave(id, name);
  const response = await fetch(
    apiUrl(`/world-saves/${encodeURIComponent(id)}`),
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    },
  );
  if (!response.ok) throw new Error(await readApiError(response));
  const data = await response.json();
  if (!data?.save) throw new Error("World save API returned no save");
  return { ...data.save, storage: "server" } as WorldSaveData;
}

export async function duplicateWorldSave(
  id: string,
  name?: string,
  storage: WorldSaveStorage = "local",
): Promise<WorldSaveData> {
  if (storage === "local") return duplicateLocalWorldSave(id, name);
  const sourceSave = await readServerWorldSave(id);
  return writeLocalWorldSave({
    name: name || `${sourceSave.name} 副本`,
    scenarioId: sourceSave.scenarioId,
    scenarioTitle: sourceSave.scenarioTitle,
    session: sourceSave.session,
    thumbnailUrl: sourceSave.thumbnailUrl,
  });
}

export async function deleteWorldSave(
  id: string,
  storage: WorldSaveStorage = "local",
): Promise<void> {
  if (storage === "local") return deleteLocalWorldSave(id);
  const response = await fetch(
    apiUrl(`/world-saves/${encodeURIComponent(id)}`),
    {
      method: "DELETE",
    },
  );
  if (!response.ok) throw new Error(await readApiError(response));
}

export async function checkWorkflowWorkbenchEnabled(): Promise<boolean> {
  try {
    const response = await fetch(apiUrl("/workflows/enabled"));
    if (!response.ok) return false;
    const data = await response.json();
    return Boolean(data?.enabled);
  } catch {
    return false;
  }
}

export async function readProjectWorkflows(): Promise<ProjectWorkflowDocument> {
  const response = await fetch(apiUrl("/workflows"));
  if (!response.ok) {
    throw new Error(await readApiError(response));
  }
  const data = await response.json();
  if (!data?.document?.workflows) {
    throw new Error("流程 API 没有返回流程数据");
  }
  return data.document as ProjectWorkflowDocument;
}

export async function saveProjectWorkflows(
  document: ProjectWorkflowDocument,
): Promise<ProjectWorkflowDocument> {
  const response = await fetch(apiUrl("/workflows"), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ document }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }
  const data = await response.json();
  if (!data?.document?.workflows) {
    throw new Error("流程 API 没有返回保存后的流程数据");
  }
  return data.document as ProjectWorkflowDocument;
}

export async function openSceneStream(params: GenerateSceneParams) {
  const response = await fetch(apiUrl("/generate-scene"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildSceneRequestBody(params, true)),
    signal: params.signal,
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error("Stream not supported by browser");
  return reader;
}

export async function readSceneStream(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  onEvent: (event: SceneStreamEvent) => void,
  onParseError?: (error: unknown, line: string) => boolean,
) {
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    while (buffer.includes("\n")) {
      const index = buffer.indexOf("\n");
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line) continue;

      try {
        onEvent(JSON.parse(line) as SceneStreamEvent);
      } catch (error) {
        if (!onParseError?.(error, line)) {
          throw error;
        }
      }
    }
  }
}

async function parseJsonResponse<T>(
  response: Response,
  parseErrorPrefix: string,
): Promise<T> {
  if (!response.ok) {
    const text = await response.text();
    try {
      const data = JSON.parse(text);
      const message =
        data?.error?.message || data?.error || data?.message || text;
      throw Object.assign(new Error(
        typeof message === "string" ? message : JSON.stringify(message),
      ), typeof data?.code === "string" ? { code: data.code } : {});
    } catch (error) {
      if (error instanceof Error && error.name === "Error") throw error;
      throw new Error(text || `Request failed with status ${response.status}`);
    }
  }

  const text = await response.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`${parseErrorPrefix}: ${text.substring(0, 100)}`);
  }
}

export async function testLatency(settings: GameSettings, target: "text" | "image") {
  const response = await fetch(apiUrl("/test-latency"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(target === "text" ? { target, ...textConnection(settings) } : {
      target, imageApiType: settings.imageApiType,
      ...(settings.imageApiType === "novelai"
        ? { naiBaseUrl: settings.naiBaseUrl, naiApiKey: settings.naiApiKey, naiModel: settings.naiModel }
        : { imageBaseUrl: settings.imageBaseUrl, imageApiKey: settings.imageApiKey, imageModel: settings.imageModel }),
      imageGenerationMode: settings.imageGenerationMode,
      imageSize: settings.imageSize,
      imageQuality: settings.imageQuality,
      imageWidth: settings.imageWidth,
      imageHeight: settings.imageHeight,
      imageSampler: settings.imageSampler,
      imageSteps: settings.imageSteps,
      imageCfg: settings.imageCfg,
      imageNegativePrompt: settings.imageNegativePrompt,
    }),
  });

  if (!response.ok) {
    throw new Error(await response.text());
  }

  return response.json();
}

// A small, deterministic image used only to verify that the configured text
// endpoint accepts image_url content. It is a 64x64 PNG with a red square on a
// light background, so a vision-capable model can answer a concrete question.
export const VISION_PROBE_IMAGE_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAb0lEQVR42u3bMREAMAzEsHAJf0al8XOLoABy0WAC2l1J7uYKAAAAAAAAAPDtdI8OAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGCYAAAAAAAAABYBPGkEPbM6siWEAAAAAElFTkSuQmCC";

export async function testVisionRecognition(
  settings: GameSettings,
  imageDataUrl = VISION_PROBE_IMAGE_DATA_URL,
) {
  const response = await fetch(apiUrl("/test-vision"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      textBaseUrl: settings.textBaseUrl,
      textApiKey: settings.textApiKey,
      textModel: settings.textModel,
      imageDataUrl,
    }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  return response.json();
}

export async function testImageResolution(
  settings: GameSettings,
  size: string,
): Promise<ImageResolutionProbeResult> {
  const response = await fetchWithClientTimeout(
    apiUrl("/test-image-resolution"),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ settings, size }),
    },
    390000,
    `分辨率测试 ${size}`,
  );
  if (!response.ok) {
    throw new Error(await readApiError(response));
  }
  return response.json() as Promise<ImageResolutionProbeResult>;
}

export async function generateLoaderTexts(
  scenario: Scenario,
  settings: GameSettings,
) {
  const response = await fetch(apiUrl("/generate-loader-texts"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: scenario.title,
      description: scenario.description,
      ...buildScenarioStructureBody(scenario),
      systemPrompt: scenario.systemPrompt,
      settings,
    }),
  });

  if (!response.ok) return null;
  return response.json();
}

export function buildCreativeWorldPlanBody(params: {
  scenario: Scenario;
  settings: GameSettings;
  wish: string;
  planText?: string;
  revision?: string;
  gameplayLoops?: ScenarioGameplayLoop[];
  selectedGameplayLoopId?: string;
  regionCount?: number;
  characterCount?: number;
  recommendRegionCount?: boolean;
  rewriteOverview?: boolean;
  previewOnly?: boolean;
}) {
  return {
    title: params.scenario.title,
    description: params.scenario.description,
    wish: params.wish,
    planText: params.planText,
    revision: params.revision,
    gameplayLoops:
      params.gameplayLoops ?? params.scenario.creativeBrief?.gameplayLoops,
    selectedGameplayLoopId:
      params.selectedGameplayLoopId ??
      params.scenario.creativeBrief?.selectedGameplayLoopId,
    regionCount: params.recommendRegionCount
      ? undefined
      : (params.regionCount ?? params.scenario.creativeBrief?.regionCount),
    recommendRegionCount: params.recommendRegionCount === true,
    rewriteOverview: params.rewriteOverview === true,
    characterCount:
      params.characterCount ?? params.scenario.creativeBrief?.characterCount,
    worldSize: params.scenario.creativeBrief?.worldSize,
    worldSourceMode: params.scenario.creativeBrief?.worldSourceMode,
    worldSourceName: params.scenario.creativeBrief?.worldSourceName,
    worldResearchCheckpoint: params.scenario.creativeBrief?.worldResearchCheckpoint,
    allowWebSearch: params.scenario.creativeBrief?.allowWebSearch,
    worldSpaceStructure: params.scenario.creativeBrief?.worldSpaceStructure,
    worldCharacterStructure:
      params.scenario.creativeBrief?.worldCharacterStructure,
    currentScenario: {
      regionCountTarget: params.scenario.creativeBrief?.regionCountTarget,
      characterCount: params.scenario.creativeBrief?.characterCount,
      characterCountManual: params.scenario.creativeBrief?.characterCountManual === true,
      worldSourceMode: params.scenario.creativeBrief?.worldSourceMode,
      worldSourceName: params.scenario.creativeBrief?.worldSourceName,
      worldResearchCheckpoint: params.scenario.creativeBrief?.worldResearchCheckpoint,
      playerIdentity: params.scenario.playerIdentity,
      startingLocation: params.scenario.startingLocation,
      seedLocations: params.scenario.seedLocations,
      mainObjective: params.scenario.mainObjective,
      economyGuide: params.scenario.economyGuide,
      systemPrompt: params.scenario.systemPrompt,
      imagePrompt: params.scenario.imagePrompt,
      worldTimeOfDay: params.scenario.worldTimeOfDay,
      locationDesignGuide: params.scenario.locationDesignGuide,
      characterArtGuide: params.scenario.characterArtGuide,
      sceneConceptPrompt: params.scenario.creativeBrief?.sceneConceptPrompt,
      characterConceptPrompt:
        params.scenario.creativeBrief?.characterConceptPrompt,
      worldSpaceStructure:
        params.scenario.creativeBrief?.worldSpaceStructure,
      worldCharacterStructure:
        params.scenario.creativeBrief?.worldCharacterStructure,
      characterProfiles: params.scenario.characterProfiles,
      statusPanel: params.scenario.statusPanel,
      equipmentSlots: params.scenario.equipmentSlots,
      itemDefinitions: params.scenario.itemDefinitions,
      initialWorldState: params.scenario.initialWorldState,
      mapRegions: params.scenario.mapRegions,
      presetLocations: params.scenario.presetLocations,
      openingFirstMomentEvent: params.scenario.openingFirstMomentEvent,
    },
    creatorSession: params.scenario.creativeBrief?.creatorSession,
    settings: params.settings,
    previewOnly: params.previewOnly === true,
  };
}

export async function generateCreativeWorldPlan(params: {
  scenario: Scenario;
  settings: GameSettings;
  wish: string;
  gameplayLoops?: ScenarioGameplayLoop[];
  selectedGameplayLoopId?: string;
  regionCount?: number;
  characterCount?: number;
  recommendRegionCount?: boolean;
}): Promise<CreativeWorldPlanResult> {
  const response = await requestCreatorPlan(
    "/generate-creative-world-plan",
    stringifyCreatorTextRequest(buildCreativeWorldPlanBody(params)),
    "世界基础规划",
  );

  return parseJsonResponse<CreativeWorldPlanResult>(
    response,
    "AI 世界企划案返回格式错误",
  );
}

export async function generateWorldReport(params: {
  wish: string; revision?: string; referenceImage?: string;
  current?: import("../../shared/worldReport").WorldReportContent; settings: GameSettings;
}): Promise<{ content: import("../../shared/worldReport").WorldReportContent; reply: string }> {
  const response = await fetchWithClientTimeout(apiUrl("/world-report"), {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params),
  }, 1200000, "世界报告");
  return parseJsonResponse(response, "世界报告返回格式错误");
}

export async function previewCreativeWorldPlan(params: {
  scenario: Scenario;
  settings: GameSettings;
  wish: string;
  gameplayLoops?: ScenarioGameplayLoop[];
  selectedGameplayLoopId?: string;
  regionCount?: number;
  recommendRegionCount?: boolean;
}): Promise<CreativeWorldPlanResult> {
  const response = await requestCreatorPlan(
    "/generate-creative-world-plan",
    stringifyCreatorTextRequest(buildCreativeWorldPlanBody({ ...params, previewOnly: true })),
    "世界基础预演",
  );
  return parseJsonResponse<CreativeWorldPlanResult>(
    response,
    "AI 世界企划预演返回格式错误",
  );
}

export async function reviseCreativeWorldPlan(params: {
  scenario: Scenario;
  settings: GameSettings;
  wish: string;
  planText: string;
  revision: string;
  gameplayLoops?: ScenarioGameplayLoop[];
  selectedGameplayLoopId?: string;
  regionCount?: number;
  characterCount?: number;
  rewriteOverview?: boolean;
}): Promise<CreativeWorldPlanResult> {
  const response = await requestCreatorPlan(
    "/revise-creative-world-plan",
    stringifyCreatorTextRequest(buildCreativeWorldPlanBody(params)),
    "世界基础修改",
  );

  return parseJsonResponse<CreativeWorldPlanResult>(
    response,
    "AI 世界企划案修改返回格式错误",
  );
}

export async function applyCreativeWorldPlan(params: {
  scenario: Scenario;
  settings: GameSettings;
  wish: string;
  planText: string;
  revision?: string;
  gameplayLoops?: ScenarioGameplayLoop[];
  selectedGameplayLoopId?: string;
  regionCount?: number;
  characterCount?: number;
}): Promise<CreativeWorldPlanApplyResult> {
  const response = await requestCreatorPlan(
    "/apply-creative-world-plan",
    stringifyCreatorTextRequest(buildCreativeWorldPlanBody(params)),
    "整理世界基础",
  );

  return parseJsonResponse<CreativeWorldPlanApplyResult>(
    response,
    "AI 世界企划案应用返回格式错误",
  );
}

export async function compactSharedContext(params: {
  profile: SharedContextProfile;
  session: ScenarioCreatorSession;
  settings: GameSettings;
}): Promise<{
  session: ScenarioCreatorSession;
  compacted: boolean;
  compactedMessageCount?: number;
}> {
  const response = await fetch(apiUrl("/compact-shared-context"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  return parseJsonResponse(response, "上下文整理返回格式错误");
}

export interface CreatorAssistantAction {
  type: "update_current_step" | "edit_world";
  instruction?: string;
  replacementWish?: string;
  /** Legacy six-step UI field; ignored by the five-step assistant. */
  scope?: "map" | "characters" | "both";
  targetId?: string;
  targetRegionId?: string;
  regionIds?: string[];
  locationIds?: string[];
  resumeOnly?: boolean;
}

export interface CreatorAssistantFocus {
  focusedRegionId?: string;
  focusedLocationId?: string;
  selectedCharacterId?: string;
}

export async function editCreatorWorld(params: {
  scenario: Scenario; instruction: string; settings: GameSettings;
  context?: CreatorAssistantFocus & {
    message: string;
    creatorSession: ScenarioCreatorSession;
  };
}): Promise<{ patch: CreatorWorldEditPatch; warnings: string[]; attempts: number }> {
  const source = params.scenario;
  const mapMetadata = ({ id, regionId, mapSpaceId, name, gridX, gridY, createdAt, imageUrl }:
    NonNullable<Scenario["illustratedRegionMaps"]>[number]) => ({
    id, regionId, mapSpaceId, name, gridX, gridY, createdAt, markers: [],
    imageUrl: imageUrl ? "creator-local-image" : "",
  });
  // Only structured text is needed; image bytes, character assets and credentials in saves stay local.
  const scenario: Scenario = {
    id: source.id, title: source.title, description: source.description, systemPrompt: source.systemPrompt,
    locationDesignGuide: source.locationDesignGuide,
    mapRegions: source.mapRegions?.map(({ conceptImages, ...region }) => ({
      ...region, conceptImages: conceptImages?.map(image => ({ id: image.id, image: "" })),
    })),
    illustratedMapAnchorRegionId: source.illustratedMapAnchorRegionId,
    illustratedRegionMaps: source.illustratedRegionMaps?.map(mapMetadata),
    presetLocations: source.presetLocations, mapSpaces: source.mapSpaces, mapPortals: source.mapPortals,
    creativeBrief: {
      wish: source.creativeBrief?.wish, planText: source.creativeBrief?.planText,
      worldSpaceStructure: source.creativeBrief?.worldSpaceStructure,
      worldSourceMode: source.creativeBrief?.worldSourceMode, worldSourceName: source.creativeBrief?.worldSourceName,
      worldEditNotes: source.creativeBrief?.worldEditNotes,
      worldEditArchivedMaps: source.creativeBrief?.worldEditArchivedMaps?.map(mapMetadata),
      characterRoster: source.creativeBrief?.characterRoster?.map(({
        id, name, homeRegionId, primaryRegionId, sourceRegionIds, frequentRegionIds,
      }) => ({ id, name, homeRegionId, primaryRegionId, sourceRegionIds, frequentRegionIds })),
      creatorCharacterActionsByLocationId: source.creativeBrief?.creatorCharacterActionsByLocationId
        && Object.fromEntries(Object.entries(source.creativeBrief.creatorCharacterActionsByLocationId)
          .map(([key, plans]) => [key, plans.map(({ id, characterName, stateLabel, visualDescription, regionId }) =>
            ({ id, characterName, stateLabel, visualDescription, regionId }))])),
      ...(isCreatorRegionOnlyDraft(source) ? creatorAssistantFields(source.creativeBrief, [
        "creatorDraft", "worldDesign", "worldDesignTarget", "worldDesignPassages", "worldDesignConnectedStrategy", "regionCatalog", "creatorSceneBatchMode",
      ]) : {}),
    },
  };
  const response = await fetch(apiUrl("/creator-world-edit"), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scenario, instruction: params.instruction, settings: params.settings, context: params.context }),
  });
  return parseJsonResponse(response, "世界修改返回格式错误，原工程未改变");
}

/** RULES G27: tidy the player's idea into a region intro, scenes and in-region links. */
export async function generateCreatorStudioRegion(params: {
  scenario: Scenario; settings: GameSettings; mode: "generate" | "relocate";
  regionName: string; idea: string; currentIntro: string; spaceId: string;
  currentScenes?: ScenarioPresetLocation[]; fromLayerName?: string; excludeRegionId?: string; suggestLayerName?: boolean;
}): Promise<import("../../shared/creatorStudioLayout").StudioGeneratedRegion & { suggestedLayerName?: string }> {
  const s = params.scenario;
  const space = (s.mapSpaces || []).find(item => item.id === params.spaceId);
  const response = await fetch(apiUrl(params.suggestLayerName ? "/creator-new-layer-region" : "/creator-studio-region"), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      settings: params.settings, mode: params.mode, allowWebSearch: s.creativeBrief?.allowWebSearch,
      world: {
        title: s.title, sourceMode: s.creativeBrief?.worldSourceMode, sourceName: s.creativeBrief?.worldSourceName,
        overview: s.creativeBrief?.planText || s.description, setting: s.systemPrompt,
      },
      layer: { name: space?.name || "地表", kind: space?.kind || "surface", relation: space?.parentRelation || "" },
      region: { name: params.regionName, idea: params.idea, currentIntro: params.currentIntro },
      otherRegionNames: (s.mapRegions || []).filter(region => region.id !== params.excludeRegionId).map(region => region.name),
      currentScenes: (params.currentScenes || []).map(location => ({
        name: location.name, description: location.description || "",
        spaceType: location.visualFacts?.spaceType || "", role: location.role || "other",
      })),
      fromLayerName: params.fromLayerName || "",
    }),
  });
  const result = await parseJsonResponse<{ region: import("../../shared/creatorStudioLayout").StudioGeneratedRegion }>(
    response, "区域生成返回格式错误，原工程未改变");
  if (!result?.region?.scenes?.length) throw new Error("区域生成没有返回场景，原工程未改变。");
  return result.region;
}

/** RULES T22: one text call decides, for regions that have no answer yet, whether their light follows the world time. */
export async function decideCreatorRegionLighting(params: {
  settings: GameSettings; scenario: Scenario; regionIds: string[];
}): Promise<Array<{ id: string; lightMode: "world" | "fixed"; fixedLight: string }>> {
  const s = params.scenario;
  const spaces = new Map((s.mapSpaces || []).map(space => [space.id, space.name]));
  const wanted = new Set(params.regionIds);
  const response = await fetch(apiUrl("/creator-region-lighting"), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      settings: params.settings,
      world: {
        title: s.title, sourceName: s.creativeBrief?.worldSourceName,
        overview: s.description, timeOfDay: s.worldTimeOfDay,
      },
      regions: (s.mapRegions || []).filter(region => wanted.has(region.id)).map(region => ({
        id: region.id, name: region.name, description: region.description || "",
        layerName: spaces.get(region.mapSpaceId || "") || "",
      })),
    }),
  });
  const result = await parseJsonResponse<{ regions: Array<{ id: string; lightMode: "world" | "fixed"; fixedLight: string }> }>(
    response, "区域光照返回格式错误");
  return Array.isArray(result?.regions) ? result.regions : [];
}

export interface CreatorAssistantImageInput {
  id: string;
  name: string;
  image: string;
}

export interface CreatorAssistantMessageInput {
  mode?: "interview";
  interviewAction?: "finalize";
  message: string;
  activeStep: number;
  creatorSession: ScenarioCreatorSession;
  scenario: Scenario;
  settings: GameSettings;
  allowWebSearch?: boolean;
  images?: CreatorAssistantImageInput[];
  visualContext?: CreatorAssistantFocus & {
    selectedRegionIds?: string[];
    workspaceMode?: "studio";
  };
}

export interface CreatorAssistantMessageResult {
  interview?: import("../../shared/creatorInterview").CreatorInterviewReply;
  planningResearch?: import("../../shared/creatorInterview").CreatorPlanningResearch;
  reply: string;
  action: CreatorAssistantAction | null;
  actionError?: string;
  sources?: Array<{ title?: string; url?: string }>;
  usedWebSearch?: boolean;
  inspectedSources?: string[];
  inspectedImages?: string[];
}

export async function finalizeCreatorPlanningWorld(
  params: CreatorAssistantMessageInput,
  onEvent: (event: import("../../shared/creatorPlanningFinalization").CreatorFinalizationEvent) => void,
  signal?: AbortSignal,
) {
  const { body } = buildCreatorAssistantTextRequest({ ...params, mode: "interview", interviewAction: "finalize" });
  const response = await requestCreatorStream("/creator-assistant-chat", JSON.stringify(body), "整理名单与连接", signal);
  if (!response.headers.get("content-type")?.includes("application/x-ndjson")) {
    const result = await parseJsonResponse<{ error?: string }>(response, "整理名单与连接未完成");
    throw new Error(result.error || "当前服务尚未支持整理名单与连接，请更新服务后再试。");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("没有收到整理进度，原草案保留。");
  const decoder = new TextDecoder();
  let buffer = "", completed = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let boundary: number;
      while ((boundary = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, boundary).trim();
        buffer = buffer.slice(boundary + 1);
        if (!line) continue;
        const event = JSON.parse(line) as import("../../shared/creatorPlanningFinalization").CreatorFinalizationEvent;
        if (event.type === "error") throw new Error(event.error);
        if (event.type === "result") completed = true;
        onEvent(event);
      }
    }
    if (!completed || buffer.trim()) throw new Error("整理连接已断开，已完成的部分保留，可以继续整理。");
  } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
}

function creatorAssistantFields(value: any, keys: string[]) {
  return Object.fromEntries(keys.filter(key => value?.[key] !== undefined).map(key => [key, value[key]]));
}

function creatorAssistantSceneText(scene: any) {
  return scene && { ...creatorAssistantFields(scene, [
    "id", "title", "locationId", "locationKey", "regionId", "activeImageId", "imageVariants",
  ]),
    state: { flags: creatorAssistantFields(scene.state?.flags, ["presetLocationId", "presetRegionId", "creatorCharacterActionRevision"]) },
    hotspots: scene.hotspots?.filter((hotspot: any) => hotspot.characterStatePackageId)
      .map((hotspot: any) => creatorAssistantFields(hotspot, [
        "id", "type", "characterId", "characterName", "characterStateId", "characterStatePackageId",
        "label", "content", "patchImageUrl", "patchImageId", "patchVisible", "baseImageId",
      ])),
  };
}

function buildCreatorAssistantTextRequest(params: CreatorAssistantMessageInput) {
  const source = params.scenario;
  const scenario = {
    ...creatorAssistantFields(source, [
      "id", "title", "description", "playerIdentity", "systemPrompt", "imagePrompt", "locationDesignGuide",
      "characterArtGuide", "characterArtStyle", "styleReferenceImages", "mapRegions", "presetLocations",
      "mapSpaces", "mapPortals", "characterProfiles", "illustratedRegionMaps", "illustratedMapArtGuide",
      "illustratedMapAnchorRegionId", "startingLocation", "seedLocations", "mainObjective", "economyGuide", "customOpening", "openingSceneScript",
    ]),
    creativeBrief: creatorAssistantFields(source.creativeBrief, [
      "wish", "planText", "regionCount", "regionCountTarget", "characterCount", "worldSpaceStructure", "creatorInterview",
      "worldSourceMode", "worldSourceName", "worldEditNotes", "characterRoster",
      "sceneStyleReferenceImage", "characterStyleReferenceImage", "characterTextDraft",
      "worldCharacterStructure", "worldEditPendingVisuals", "worldDesign", "creatorDraft", "worldSize",
      "worldDesignTarget", "worldDesignPassages", "worldDesignConnectedStrategy", "regionCatalog", "creatorSceneBatchMode",
      "regionPlanInstruction", "regionLocationCountMin", "regionLocationCountMax", "characterCountReason",
      "characterDesignInstruction", "characterReferenceResearchGuide", "revisionInstruction",
      "sceneConceptPrompt", "characterConceptPrompt", "gameplayLoops", "selectedGameplayLoopId",
      "creatorCharacterActionsByLocationId", "creatorCharacterActionEditsByLocationId",
    ]),
    openingScenes: source.openingScenes?.map((opening: any) => ({
      ...creatorAssistantFields(opening, ["id", "title"]),
      scene: creatorAssistantSceneText(opening.scene),
      scenes: opening.scenes?.map(creatorAssistantSceneText),
      worldExtensions: creatorAssistantFields(opening.worldExtensions, ["illustratedRegionMaps"]),
    })),
  };
  const mediaKeys = new WeakMap<object, Set<string>>();
  for (const { object, key } of projectMediaSlots(scenario)) {
    const keys = mediaKeys.get(object) || new Set<string>();
    keys.add(String(key));
    mediaKeys.set(object, keys);
  }
  const sourceIds = new Map<string, string>(), localImages = new Map<string, string>();
  // Keep image identity/ownership in the snapshot; bytes stay in the browser until a tool requests them.
  const text = JSON.stringify(scenario, function (key, value) {
    if (["characterAnimations", "providerTrace", "promptDebug", "researchReferenceDiagnostics",
      "cutoutMeta", "depthAsset", "creatorSession", "previousImagePromptHint"].includes(key)) return undefined;
    if (mediaKeys.get(this)?.has(key) && typeof value === "string"
      && /^(?:data:|blob:|\/__worldproject_assets\/|asset:\/\/sha256\/)/.test(value)) {
      if (!sourceIds.has(value)) {
        const id = `creator-local-image:${sourceIds.size + 1}`;
        sourceIds.set(value, id);
        localImages.set(id, value);
      }
      return sourceIds.get(value);
    }
    return value;
  });
  const body = JSON.parse(JSON.stringify({
    ...params, scenario: JSON.parse(text), images: undefined, imageProtocol: "creator-images-v1",
  }));
  if (new TextEncoder().encode(JSON.stringify(body)).length > 4 * 1024 ** 2) {
    throw new Error("当前创作对话的文字上下文超过 4MiB，未读取工程图片或发送请求。");
  }
  return { body, localImages };
}

function creatorAssistantImageBytes(image: string) {
  const comma = image.indexOf(",");
  if (comma < 0 || !/^data:image\/[a-zA-Z0-9.+-]+;base64,$/.test(image.slice(0, comma + 1))) return 0;
  const length = image.length - comma - 1;
  return Math.max(0, Math.floor(length * 3 / 4) - (image.endsWith("==") ? 2 : image.endsWith("=") ? 1 : 0));
}

async function readCreatorAssistantImage(source: string) {
  let image = source;
  if (!source.startsWith("data:")) {
    const asset = await readProjectAsset(source);
    if (!asset.mimeType.startsWith("image/") || asset.bytes.length > 8 * 1024 ** 2) {
      throw new Error("聊天看图仅支持不超过 8MiB 的图片。");
    }
    image = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error || new Error("无法读取这张图片。"));
      reader.readAsDataURL(new Blob([asset.bytes as BlobPart], { type: asset.mimeType }));
    });
  }
  const bytes = creatorAssistantImageBytes(image);
  if (!bytes || bytes > 8 * 1024 ** 2) throw new Error("聊天看图仅支持不超过 8MiB 的图片。");
  return { image, bytes };
}

export async function sendCreatorAssistantMessage(params: CreatorAssistantMessageInput): Promise<CreatorAssistantMessageResult> {
  const { body, localImages } = buildCreatorAssistantTextRequest(params);
  if ((params.images?.length || 0) > 3) throw new Error("一次创作对话最多附三张图片。");
  let imageBytes = 0;
  body.images = [];
  for (const attachment of params.images || []) {
    const loaded = await readCreatorAssistantImage(attachment.image);
    imageBytes += loaded.bytes;
    if (imageBytes > 18 * 1024 ** 2) throw new Error("本轮聊天图片合计超过 18MiB。");
    body.images.push({ ...attachment, image: loaded.image });
  }
  const seenTickets = new Set<string>(), requestedSources = new Map<string, string>();
  const resolved = new Map<string, { assetId: string; image: string }>();
  const unavailable = new Set<string>(), sourceCache = new Map<string, string | null>();
  let imageResponse: unknown;
  for (let transfer = 0; transfer < 3; transfer += 1) {
    const response = await fetch(apiUrl("/creator-assistant-chat"), {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, imageResponse }),
    });
    const result = await parseJsonResponse<CreatorAssistantMessageResult & {
      imageProtocol?: string;
      imageRequest?: { continuation: string; assets: Array<{ assetId: string; source: string }> };
    }>(response, "创作对话返回格式错误");
    if (result.imageProtocol !== "creator-images-v1") {
      throw new Error("当前文字服务尚未支持按需工程看图，请更新服务后重试；本次未执行修改。");
    }
    if (!result.imageRequest) return result;
    const request = result.imageRequest;
    if (transfer === 2 || result.action || typeof request.continuation !== "string"
      || !request.continuation || request.continuation.length > 256 * 1024
      || seenTickets.has(request.continuation) || !Array.isArray(request.assets)
      || !request.assets.length || request.assets.length > 4) {
      throw new Error("按需看图请求无效或超过本轮次数，本次未执行修改。");
    }
    seenTickets.add(request.continuation);
    const batchIds = new Set<string>();
    for (const asset of request.assets) {
      if (typeof asset.assetId !== "string" || !asset.assetId || asset.assetId.length > 180
        || batchIds.has(asset.assetId) || !localImages.has(asset.source)
        || requestedSources.has(asset.assetId) && requestedSources.get(asset.assetId) !== asset.source) {
        throw new Error("助手请求的图片不属于本轮工程索引，本次未执行修改。");
      }
      batchIds.add(asset.assetId);
      requestedSources.set(asset.assetId, asset.source);
    }
    if (requestedSources.size > 8) throw new Error("本轮按需看图超过八张，本次未执行修改。");
    for (const asset of request.assets) {
      if (!sourceCache.has(asset.source)) {
        try {
          const loaded = await readCreatorAssistantImage(localImages.get(asset.source)!);
          if (imageBytes + loaded.bytes > 18 * 1024 ** 2) throw new Error("本轮图片预算不足。");
          imageBytes += loaded.bytes;
          sourceCache.set(asset.source, loaded.image);
        } catch {
          sourceCache.set(asset.source, null);
        }
      }
      const image = sourceCache.get(asset.source);
      if (image) resolved.set(asset.assetId, { assetId: asset.assetId, image });
      else unavailable.add(asset.assetId);
    }
    imageResponse = {
      continuation: request.continuation,
      images: [...resolved.values()], unavailableAssetIds: [...unavailable],
    };
  }
  throw new Error("本轮按需看图未完成，本次未执行修改。");
}

export async function previewCreatorPrompts(params: {
  scenario: Scenario;
  settings?: GameSettings;
  step: number;
  actionId?: string;
  instruction?: string;
  phase?: "locations" | "connections";
  targetRegionId?: string;
}): Promise<CreatorPromptPreviewResult> {
  const previewScenario: Scenario = {
    ...params.scenario,
    coverImage: "",
    referenceImage: "",
    styleReferenceImages: [],
    characterArtStyle: params.scenario.characterArtStyle
      ? { ...params.scenario.characterArtStyle, referenceImages: [] }
      : params.scenario.characterArtStyle,
    characterProfiles: (params.scenario.characterProfiles || []).map(
      (profile) => ({
        ...profile,
        referenceImages: [],
        portraitVariants: [],
      }),
    ),
    openingScenes: [],
  };
  const response = await fetch(apiUrl("/creator-prompt-preview"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      scenario: previewScenario,
      settings: params.settings,
      step: params.step,
      actionId: params.actionId,
      instruction: params.instruction,
      phase: params.phase,
      targetRegionId: params.targetRegionId,
    }),
  });
  return parseJsonResponse<CreatorPromptPreviewResult>(
    response,
    "创作者提示词预览返回格式错误",
  );
}

export async function generateMapBlueprintDraft(params: {
  scenario: Scenario;
  settings: GameSettings;
  creatorBrief: string;
  seedWorld?: boolean;
  seedReferenceImage?: string;
  currentLocations?: ScenarioPresetLocation[];
  currentRegions?: ScenarioMapRegion[];
  fullWorld?: boolean;
  connectionOnly?: boolean;
  affectedLocationIds?: string[];
  structureOnly?: boolean;
  regionalScenePlanning?: boolean;
  reconnectOnly?: boolean;
  connectionDraft?: NonNullable<Scenario["creativeBrief"]>["worldDesignConnectionDraft"];
}): Promise<MapBlueprintDraftResult> {
  const response = await fetch(apiUrl("/generate-map-blueprint-draft"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: stringifyCreatorTextRequest({
      title: params.scenario.title,
      description: params.scenario.description,
      creatorBrief: params.creatorBrief,
      seedWorld: params.seedWorld === true,
      seedReferenceImage: params.seedWorld ? params.seedReferenceImage : undefined,
      creatorWish: params.scenario.creativeBrief?.wish,
      regionPlanningNotes: params.scenario.creativeBrief?.regionPlanReview?.notes || [],
      regionPlanningNotesByRegion: Object.fromEntries(
        (params.currentRegions || params.scenario.mapRegions || []).map(region => [
          region.id,
          (params.scenario.creativeBrief?.regionPlanReview?.evidence || [])
            .filter(evidence => evidence.regionId === region.id)
            .flatMap(evidence => evidence.uncertainties),
        ]),
      ),
      currentLocations:
        params.currentLocations || params.scenario.presetLocations || [],
      currentRegions: params.currentRegions || params.scenario.mapRegions || [],
      currentMapSpaces: params.scenario.mapSpaces || [],
      currentMapPortals: params.scenario.mapPortals || [],
      fullWorld: params.fullWorld === true,
      connectionOnly: params.connectionOnly === true,
      structureOnly: params.structureOnly === true,
      regionalScenePlanning: params.regionalScenePlanning === true,
      connectionPlanningVersion: params.scenario.creativeBrief?.connectionPlanningVersion,
      reconnectOnly: params.reconnectOnly === true,
      lockedSceneLinks: params.structureOnly && !params.regionalScenePlanning ? params.scenario.creativeBrief?.worldDesignSceneLinks : undefined,
      connectionDraft: params.reconnectOnly ? params.connectionDraft
        : (params.structureOnly || params.regionalScenePlanning) ? params.scenario.creativeBrief?.worldDesignConnectionDraft : undefined,
      affectedLocationIds: params.affectedLocationIds || [],
      scenarioPlayerIdentity: params.scenario.playerIdentity,
      scenarioMainObjective: params.scenario.mainObjective,
      scenarioPrompt: params.scenario.systemPrompt,
      scenarioImagePrompt: params.scenario.imagePrompt,
      scenarioLocationDesignGuide: params.scenario.locationDesignGuide,
      scenarioCharacterArtGuide:
        params.scenario.characterArtStyle?.prompt ||
        params.scenario.characterArtGuide,
      scenarioCharacterArtStyle: textOnlyCharacterArtStyle(
        params.scenario.characterArtStyle,
      ),
      scenarioCharacterProfiles: params.scenario.characterProfiles,
      creatorSession: params.scenario.creativeBrief?.creatorSession,
      worldSpaceStructure: params.scenario.creativeBrief?.worldSpaceStructure,
      worldCharacterStructure:
        params.scenario.creativeBrief?.worldCharacterStructure,
      regionCount: params.scenario.creativeBrief?.regionCount,
      regionLocationCountMin:
        params.scenario.creativeBrief?.regionLocationCountMin,
      regionLocationCountMax:
        params.scenario.creativeBrief?.regionLocationCountMax,
      worldSize: params.scenario.creativeBrief?.worldSize,
      settings: params.settings,
    }),
  });

  if (!response.ok && (params.structureOnly || params.regionalScenePlanning || params.reconnectOnly)) {
    const data = await response.json().catch(() => ({}));
    throw Object.assign(new Error(data.error || "场景内部连接未完成。"), { connectionDraft: data.connectionDraft });
  }
  return parseJsonResponse<MapBlueprintDraftResult>(
    response,
    "AI 地图蓝图返回格式错误",
  );
}

export async function generateMapRegionPlan(params: {
  scenario: Scenario;
  settings: GameSettings;
  creatorBrief: string;
  currentLocations?: ScenarioPresetLocation[];
  currentRegions?: ScenarioMapRegion[];
  regionCatalog?: import("../../shared/creatorRegionPlan").CreatorRegionCatalog;
}): Promise<MapRegionPlanResult> {
  const response = await fetch(apiUrl("/generate-map-region-plan"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: stringifyCreatorTextRequest({
      ...buildCreatorRegionPlanInput(params.scenario, params.creatorBrief),
      currentLocations:
        params.currentLocations || params.scenario.presetLocations || [],
      currentRegions: params.currentRegions || params.scenario.mapRegions || [],
      settings: params.settings,
      stage: "map",
      regionCatalog: params.regionCatalog,
    }),
  });

  if (!response.ok) {
    const data = await response.json().catch(() => null);
    const error = new Error(typeof data?.error === "string" ? data.error : `区域规划请求失败（${response.status}）。`);
    throw Object.assign(error, { regionCatalog: data?.regionCatalog });
  }
  const result = await parseJsonResponse<MapRegionPlanResult>(
    response,
    "AI 区域规划返回格式错误",
  );
  return result;
}

export async function generateJointWorldPlanning(
  scenario: Scenario,
  settings: GameSettings,
  creatorBrief: string,
  onEvent: (event: JointPlanningEvent) => Promise<void> | void,
  signal?: AbortSignal,
) {
  const response = await requestCreatorStream("/generate-creator-joint-plan", stringifyCreatorTextRequest({
    ...buildJointPlanningInput(scenario, creatorBrief), settings, allowWebSearch: scenario.creativeBrief?.allowWebSearch,
    checkpoint: scenario.creativeBrief?.jointPlanningDraft,
  }), "人物与地点共同规划", signal);
  if (!response.ok) return parseJsonResponse<never>(response, "共同规划失败");
  const reader = response.body?.getReader();
  if (!reader) throw new Error("没有收到共同规划进度。");
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index: number;
      while ((index = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (!line) continue;
        const event = JSON.parse(line) as JointPlanningEvent;
        if (event.type === "error") throw new Error(event.error);
        await onEvent(event);
        if (event.type === "result") return event;
      }
    }
    throw new Error("共同规划连接中断，已收到的候选保留。");
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export async function generateMapRegionCatalog(params: {
  scenario: Scenario;
  settings: GameSettings;
  creatorBrief: string;
  onEvent?: (event: RegionResearchEvent) => void;
  signal?: AbortSignal;
}): Promise<import("../../shared/creatorRegionPlan").CreatorRegionCatalog> {
  const response = await requestCreatorStream(
    "/generate-map-region-plan",
    stringifyCreatorTextRequest({
      ...buildCreatorRegionPlanInput(params.scenario, params.creatorBrief),
      settings: params.settings, stage: "catalog",
      streamProgress: Boolean(params.onEvent),
      traceProviderRequests: true,
      researchCheckpoint: params.scenario.creativeBrief?.regionResearchCheckpoint,
    }),
    "区域清单",
    params.signal,
  );
  const result = await readCreatorRegionResponse<{ regionCatalog: import("../../shared/creatorRegionPlan").CreatorRegionCatalog }>(
    response, params.onEvent,
  );
  return result.regionCatalog;
}

export class CharacterRosterGenerationError extends Error {
  constructor(message: string, public readonly rosterDraft?: ScenarioCharacterRosterDraft) {
    super(message);
    this.name = "CharacterRosterGenerationError";
  }
}

export async function generateCharacterRoster(params: {
  scenario: Scenario;
  settings: GameSettings;
  regions: ScenarioMapRegion[];
  locations?: ScenarioPresetLocation[];
  characterCount: number;
  currentRoster?: ScenarioCharacterRosterEntry[];
  revisionInstruction?: string;
  allowWebSearch?: boolean;
  rosterDraft?: ScenarioCharacterRosterDraft;
}): Promise<CharacterRosterResult> {
  const locations = params.locations || params.scenario.presetLocations || [];
  const characterCount = isCoordinatedCharacterPlanning(params.scenario.creativeBrief?.characterPlanningVersion)
    && !params.scenario.creativeBrief.characterCountManual
    ? recommendCreatorCharacterCount(new Set(locations.map(location => location.id)).size)
    : params.characterCount;
  const response = await fetch(apiUrl("/generate-character-roster"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: stringifyCreatorTextRequest({
      title: params.scenario.title,
      description: params.scenario.description,
      worldSetting: params.scenario.systemPrompt,
      planText: params.scenario.creativeBrief?.planText,
      creatorWish: params.scenario.creativeBrief?.wish,
      worldSourceMode: params.scenario.creativeBrief?.worldSourceMode,
      worldSourceName: params.scenario.creativeBrief?.worldSourceName,
      regions: params.regions,
      locations,
      characterCount,
      characterPlanningVersion: params.scenario.creativeBrief?.characterPlanningVersion,
      characterCountManual: params.scenario.creativeBrief?.characterCountManual === true,
      currentRoster:
        params.currentRoster ||
        params.scenario.creativeBrief?.characterRoster ||
        [],
      currentProfiles: params.scenario.characterProfiles || [],
      worldSpaceStructure: params.scenario.creativeBrief?.worldSpaceStructure,
      worldCharacterStructure:
        params.scenario.creativeBrief?.worldCharacterStructure,
      revisionInstruction: params.revisionInstruction,
      rosterDraft: params.rosterDraft,
      allowWebSearch: params.allowWebSearch !== false,
      settings: params.settings,
    }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new CharacterRosterGenerationError(
      data?.error || "AI 人物名单生成失败",
      data?.rosterDraft?.version === 1 && Array.isArray(data.rosterDraft.regions) ? data.rosterDraft : undefined,
    );
  }
  return parseJsonResponse<CharacterRosterResult>(
    response,
    "AI 人物名单返回格式错误",
  );
}

export class CharacterLocationPlanGenerationError extends Error {
  constructor(
    message: string,
    public readonly locationDraft?: ScenarioCharacterLocationDraft,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "CharacterLocationPlanGenerationError";
  }
}

export async function generateCharacterLocationPlan(params: {
  scenario: Scenario;
  settings: GameSettings;
  regions: ScenarioMapRegion[];
  locations: ScenarioPresetLocation[];
  roster: ScenarioCharacterRosterEntry[];
  locationDraft?: ScenarioCharacterLocationDraft;
  revisionInstruction?: string;
  allowWebSearch?: boolean;
}): Promise<CharacterLocationPlanResult> {
  const response = await fetch(apiUrl("/generate-character-location-plan"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: stringifyCreatorTextRequest({
      title: params.scenario.title,
      description: params.scenario.description,
      worldSetting: params.scenario.systemPrompt,
      planText: params.scenario.creativeBrief?.planText,
      creatorWish: params.scenario.creativeBrief?.wish,
      worldSourceMode: params.scenario.creativeBrief?.worldSourceMode,
      worldSourceName: params.scenario.creativeBrief?.worldSourceName,
      regions: params.regions,
      locations: params.locations,
      mapSpaces: params.scenario.mapSpaces || [],
      mapPortals: params.scenario.mapPortals || [],
      roster: params.roster,
      characterProfiles: (params.scenario.characterProfiles || []).map(characterDossierTextProfile),
      locationDraft: params.locationDraft,
      characterPlanningVersion: params.scenario.creativeBrief?.characterPlanningVersion,
      traceProviderRequests: true,
      worldSpaceStructure: params.scenario.creativeBrief?.worldSpaceStructure,
      worldCharacterStructure:
        params.scenario.creativeBrief?.worldCharacterStructure,
      revisionInstruction: params.revisionInstruction,
      allowWebSearch: params.allowWebSearch !== false,
      settings: params.settings,
    }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new CharacterLocationPlanGenerationError(
      data?.error || "AI 人物地点安排失败",
      [1, 2].includes(data?.locationDraft?.version) && Array.isArray(data.locationDraft.characters) ? data.locationDraft : undefined,
      typeof data?.code === "string" ? data.code : undefined,
    );
  }
  return parseJsonResponse<CharacterLocationPlanResult>(
    response,
    "AI 人物地点安排返回格式错误",
  );
}

export async function generateConnectedRegionPlan(scenario: Scenario, settings: GameSettings, creatorBrief: string,
  onEvent?: (event: RegionResearchEvent) => void, signal?: AbortSignal) {
  type Result = MapBlueprintDraftResult & {
    passages: CreatorPassage[];
    regionCatalog: import("../../shared/creatorRegionPlan").CreatorRegionCatalog;
    planningReview: import("../../shared/creatorRegionPlan").CreatorRegionPlanReview;
  };
  const response = await requestCreatorStream(
    "/generate-connected-region-plan",
    stringifyCreatorTextRequest({
      ...buildCreatorRegionPlanInput(scenario, creatorBrief),
      settings,
      traceProviderRequests: true,
      streamProgress: Boolean(onEvent),
      researchCheckpoint: scenario.creativeBrief?.regionResearchCheckpoint,
    }),
    "区域总体规划",
    signal,
  );
  return readCreatorRegionResponse<Result>(response, onEvent);
}

async function readCreatorRegionResponse<Result>(
  response: Response,
  onEvent?: (event: RegionResearchEvent) => void,
): Promise<Result> {
  if (!response.headers.get("content-type")?.includes("application/x-ndjson")) {
    return parseJsonResponse<Result>(response, "区域规划返回格式错误");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("未收到区域生成进度流。");
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index;
      while ((index = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (!line) continue;
        const event = JSON.parse(line);
        if (event.type === "result") {
          acceptCreatorResearchReport(event.data?.creatorResearch);
          return event.data as Result;
        }
        if (event.type === "error") {
          acceptCreatorResearchReport(event.creatorResearch);
          if (event.researchCheckpoint) onEvent?.({ type: "checkpoint", checkpoint: event.researchCheckpoint });
          throw Object.assign(new Error(event.error || "区域生成失败，资料记录保留。"), {
            regionCatalog: event.regionCatalog,
          });
        }
        if (event.type === "progress" || event.type === "checkpoint") onEvent?.(event);
      }
    }
    throw new Error("区域生成连接中断，已收到的资料保留，尚未收到完整规划。");
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export function buildConnectedSceneInput(scenario: Scenario) {
  return {
    ...buildCreatorRegionPlanInput(scenario, scenario.creativeBrief?.regionPlanInstruction || ""),
    passages: scenario.creativeBrief?.worldDesignPassages || [],
    planningNotes: scenario.creativeBrief?.regionPlanReview?.notes || [],
    connectedSceneStrategy: scenario.creativeBrief?.worldDesignConnectedStrategy || CREATOR_DEFAULT_CONNECTED_SCENE_STRATEGY,
    draft: scenario.creativeBrief?.worldDesignConnectedDraft,
  };
}

export async function generateConnectedWorldScenes(
  scenario: Scenario,
  settings: GameSettings,
  onEvent: (event: ConnectedSceneEvent) => void,
  diagnosticRegionIds?: string[],
  diagnosticReasoningEffort?: "low" | "medium",
) {
  const response = await requestCreatorStream(
    "/generate-connected-world-scenes",
    stringifyCreatorTextRequest({
      ...buildConnectedSceneInput(scenario),
      ...(diagnosticRegionIds ? { diagnosticRegionIds } : {}),
      ...(diagnosticReasoningEffort ? { diagnosticReasoningEffort } : {}),
      settings,
    }),
    "场景与连接",
  );
  const reader = response.body?.getReader();
  if (!reader) throw new Error("当前浏览器没有返回生成进度流。");
  const decoder = new TextDecoder();
  let buffer = "";
  let terminal = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index;
      while ((index = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (!line) continue;
        const event = JSON.parse(line) as ConnectedSceneEvent;
        if (event.type === "error") throw new Error(event.error);
        if (event.type === (diagnosticRegionIds ? "diagnosticComplete" : "complete")) {
          terminal = true;
        }
        onEvent(event);
      }
    }
    if (!terminal || buffer.trim()) throw new Error("生成连接已断开，已完成区域保留；尚未收到完整世界结果。");
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export async function prepareCreatorTopology(scenario: Scenario) {
  const response = await fetch(apiUrl("/prepare-creator-topology"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ regions: scenario.mapRegions || [], mapSpaces: scenario.mapSpaces || [], seed: scenario.id,
      connectionPlanningVersion: scenario.creativeBrief?.connectionPlanningVersion }),
  });
  return parseJsonResponse<import("../../shared/creatorTopologyFirst").CreatorTopologyDraft>(
    response, "空白场景结构返回格式错误",
  );
}

export async function expandMapRegionLocations(params: {
  scenario: Scenario;
  settings: GameSettings;
  creatorBrief: string;
  targetRegion: ScenarioMapRegion;
  targetRegions?: ScenarioMapRegion[];
  currentLocations?: ScenarioPresetLocation[];
  currentRegions?: ScenarioMapRegion[];
  replaceExisting?: boolean;
  allowWebSearch?: boolean;
  automaticSceneCount?: boolean;
  parallelTransport?: boolean;
}): Promise<MapBlueprintDraftResult & { regionalResults?: Array<{
  regionId: string; locations: ScenarioPresetLocation[]; notes: string[]; error?: string;
}> }> {
  const response = await fetch(apiUrl("/expand-map-region-locations"), {
    creatorParallel: params.parallelTransport,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: stringifyCreatorTextRequest({
      ...buildCreatorRegionFillRequest(params),
      settings: params.settings,
    }),
  });

  return parseJsonResponse<MapBlueprintDraftResult>(
    response,
    "AI 区域地点返回格式错误",
  );
}

export async function expandMapWorldLocations(params: {
  scenario: Scenario;
  settings: GameSettings;
  creatorBrief: string;
  targetRegions: ScenarioMapRegion[];
  currentLocations?: ScenarioPresetLocation[];
  currentRegions?: ScenarioMapRegion[];
  allowWebSearch?: boolean;
}): Promise<MapBlueprintDraftResult> {
  const response = await fetch(apiUrl("/expand-map-world-locations"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: stringifyCreatorTextRequest({
      title: params.scenario.title,
      description: params.scenario.description,
      creatorBrief: params.creatorBrief,
      targetRegions: params.targetRegions,
      currentLocations:
        params.currentLocations || params.scenario.presetLocations || [],
      currentRegions: params.currentRegions || params.scenario.mapRegions || [],
      allowWebSearch: params.allowWebSearch === true,
      scenarioPlayerIdentity: params.scenario.playerIdentity,
      scenarioMainObjective: params.scenario.mainObjective,
      scenarioPrompt: params.scenario.systemPrompt,
      scenarioImagePrompt: params.scenario.imagePrompt,
      scenarioLocationDesignGuide: params.scenario.locationDesignGuide,
      scenarioCharacterArtGuide:
        params.scenario.characterArtStyle?.prompt ||
        params.scenario.characterArtGuide,
      scenarioCharacterProfiles: params.scenario.characterProfiles,
      worldSourceMode: params.scenario.creativeBrief?.worldSourceMode,
      worldSourceName: params.scenario.creativeBrief?.worldSourceName,
      creatorSession: params.scenario.creativeBrief?.creatorSession,
      regionLocationCountMin:
        params.scenario.creativeBrief?.regionLocationCountMin,
      regionLocationCountMax:
        params.scenario.creativeBrief?.regionLocationCountMax,
      settings: params.settings,
    }),
  });

  return parseJsonResponse<MapBlueprintDraftResult>(
    response,
    "AI 全世界地点返回格式错误",
  );
}



export async function generateLocationVisualBriefs(params: {
  scenario: Scenario;
  settings: GameSettings;
  targetRegion: ScenarioMapRegion;
  targetRegions?: ScenarioMapRegion[];
  locations: ScenarioPresetLocation[];
  generationInstruction?: string;
  acceptPartial?: boolean;
  parallelTransport?: boolean;
}): Promise<LocationVisualBriefResult> {
  const response = await fetch(apiUrl("/generate-location-visual-briefs"), {
    creatorParallel: params.parallelTransport,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: stringifyCreatorTextRequest({
      ...buildCreatorVisualBriefRequest(params),
      settings: params.settings,
    }),
  });

  const result = await parseJsonResponse<LocationVisualBriefResult>(
    response,
    "AI 地点图片句返回格式错误",
  );
  if (!Array.isArray(result.briefs) || (result.failures !== undefined && !Array.isArray(result.failures))) {
    throw new Error("AI 地点图片句返回格式错误，本次结果未写入。");
  }
  const targets = new Map(params.locations.map(location => [location.id, location]));
  const seen = new Set<string>();
  const assertTarget = (id: string) => {
    if (!targets.has(id) || seen.has(id)) {
      throw new Error("AI 图片句含重复或非本次请求的地点，本次结果未写入。");
    }
    seen.add(id);
  };
  const briefs = result.briefs.map(brief => {
    assertTarget(brief?.id);
    const imagePromptHint = normalizeLocationImagePrompt(brief.imagePromptHint);
    if (!imagePromptHint) throw new Error("AI 返回了空图片句，本次结果未写入。");
    return { id: brief.id, imagePromptHint };
  });
  const failures = (result.failures || []).map(failure => {
    assertTarget(failure?.id);
    return {
      id: failure.id,
      name: targets.get(failure.id)!.name,
      error: String(failure.error || "未返回合格图片句").slice(0, 500),
    };
  });
  for (const location of params.locations) {
    if (!seen.has(location.id)) {
      failures.push({ id: location.id, name: location.name, error: "未返回该地点的图片句" });
    }
  }
  if (failures.length && (!params.acceptPartial || !briefs.length)) {
    throw new Error(`图片句尚未全部完成，本次要求未继续执行：${failures
      .map(failure => `${failure.name}：${failure.error}`).join("；")}`);
  }
  return { ...result, briefs, failures };
}

export async function completeScenario(
  title: string,
  description: string,
  settings: GameSettings,
) {
  const response = await fetch(apiUrl("/ai-complete-scenario"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, description, settings }),
  });

  if (!response.ok) return null;
  return response.json();
}

export async function generateScenarioFromImage(params: {
  image?: string;
  references?: Array<{
    image: string;
    useStyle: boolean;
    useElements: boolean;
    note?: string;
  }>;
  title?: string;
  description?: string;
  settings: GameSettings;
}) {
  const response = await fetch(apiUrl("/generate-scenario-from-image"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      image: params.image,
      references: params.references,
      title: params.title,
      description: params.description,
      settings: params.settings,
    }),
  });

  return parseJsonResponse<{
    title: string;
    description: string;
    playerIdentity?: string;
    startingLocation?: string;
    seedLocations?: string[];
    mainObjective?: string;
    systemPrompt: string;
    imagePrompt: string;
  }>(response, "图片生成角色/场景卡返回格式错误");
}

export async function fetchTextModels(
  settings: GameSettings,
): Promise<string[]> {
  const response = await fetch(apiUrl("/fetch-models"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      baseUrl: settings.textBaseUrl,
      apiKey: settings.textApiKey,
    }),
  });

  const data = await parseJsonResponse<{
    data?: Array<
      { id?: string; name?: string; model?: string; title?: string } | string
    >;
    models?: Array<
      { id?: string; name?: string; model?: string; title?: string } | string
    >;
  }>(response, "模型列表返回格式错误");
  const entries = Array.isArray(data.data)
    ? data.data
    : Array.isArray(data.models)
      ? data.models
      : [];
  const models = entries
    .map((model) => {
      if (typeof model === "string") return model;
      return model.id || model.name || model.model || model.title || "";
    })
    .filter(Boolean);

  if (models.length > 0) {
    return Array.from(new Set(models));
  }

  throw new Error("获取模型列表失败，格式不符");
}

export async function fetchImageOptions(
  settings: GameSettings,
): Promise<ImageOptionsResult> {
  const baseUrl =
    settings.imageApiType === "novelai"
      ? settings.naiBaseUrl
      : settings.imageBaseUrl;
  const apiKey =
    settings.imageApiType === "novelai"
      ? settings.naiApiKey
      : settings.imageApiKey;

  const response = await fetch(apiUrl("/fetch-image-options"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      baseUrl,
      apiKey,
      isNai: settings.imageApiType === "novelai",
    }),
  });

  return parseJsonResponse<ImageOptionsResult>(
    response,
    "图片模型列表返回格式错误",
  );
}

export async function openRoundStream(params: {
  action: string;
  contextHistory: string;
  gameHistory: RoundData[];
  settings: GameSettings;
  activeScenario: Scenario;
  gameSeed: number;
}) {
  let response: Response;

  try {
    response = await fetch(apiUrl("/generate-round"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: params.action,
        currentContext: params.contextHistory,
        gameHistory: params.gameHistory,
        settings: params.settings,
        ...buildScenarioStructureBody(params.activeScenario),
        scenarioPrompt: params.activeScenario.systemPrompt,
        scenarioOpeningPrompt: params.activeScenario.customOpening,
        scenarioImagePrompt: params.activeScenario.imagePrompt,
        ...buildScenarioReferenceBody(params.activeScenario),
        scenarioCharacterProfiles: params.activeScenario.characterProfiles,
        paragraphCount: params.activeScenario.paragraphCount,
        imageCount: params.activeScenario.imageCount,
        imagePosition: params.activeScenario.imagePosition,
        puzzleModeEnabled: params.activeScenario.puzzleModeEnabled,
        gameSeed: params.gameSeed,
      }),
    });
  } catch (error) {
    throw new Error("网络请求失败: " + (error as Error).message);
  }

  if (!response.ok) {
    let errorMessage = "网络请求失败";
    const text = await response.text();
    try {
      const data = JSON.parse(text);
      errorMessage = data.error || errorMessage;
    } catch {
      errorMessage = text || errorMessage;
    }
    throw new Error(errorMessage);
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error("Stream not supported by browser");
  return reader;
}

export async function readRoundStream(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  onEvent: (event: RoundStreamEvent) => void,
  onParseError?: (error: unknown, line: string) => boolean,
) {
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    let readResult: ReadableStreamReadResult<Uint8Array>;
    try {
      readResult = await reader.read();
    } catch {
      break;
    }

    const { value, done } = readResult;
    if (done) break;

    buffer += decoder.decode(value, { stream: true });

    while (buffer.includes("\n")) {
      const index = buffer.indexOf("\n");
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line) continue;

      try {
        onEvent(JSON.parse(line) as RoundStreamEvent);
      } catch (error) {
        if (!onParseError?.(error, line)) {
          throw error;
        }
      }
    }
  }
}

export async function generateInteractionCgImage(
  moment: NonNullable<DialogueTurn["interactionCg"]>, settings: GameSettings,
) {
  const response = await fetch(apiUrl("/generate-interaction-cg"), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ brief: moment.brief, characterId: moment.characterId,
      characterReferenceImage: moment.characterReferenceImage, objectReferenceImage: moment.objectReferenceImage,
      worldStyle: moment.worldStyle, settings }),
  });
  if (!response.ok) throw new Error(await readApiError(response));
  const data = await response.json();
  if (!data.imageUrl) throw new Error("这一幕没有返回图片");
  return data.imageUrl as string;
}

export async function requestCharacterInvitation(settings: GameSettings, brief: import('../../shared/characterInvitation').InvitationBrief, signal: AbortSignal) {
  const response = await fetch(apiUrl('/character-invitation'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
    body: JSON.stringify({ settings, brief }),
  });
  if (!response.ok) throw new Error(await readApiError(response));
  return await response.json() as {choice:number; script:unknown};
}

// Opening and planning use a deliberately narrow connection. Include the player's
// rulebook, not image credentials, editor overrides or legacy global presets.
function storyConnection(settings: GameSettings) {
  return {
    autoOptions: settings.autoOptions !== false,
    ...textConnection(settings),
    runtimePromptPatches: settings.runtimePromptPatches?.filter(p => isAiRulebookPatchId(p.id)),
  };
}

export async function generateJourney(settings: GameSettings, title: string, brief: string, identity: string, candidates: Arrival[], signal: AbortSignal, narratorPreference?: string, dialogueStyleGuide?: string) {
  const response = await fetch(apiUrl("/journey-opening"), {
    method: "POST", signal, headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ settings: storyConnection(settings), title, brief: brief.slice(0,900), identity, candidates, narratorPreference, dialogueStyleGuide }),
  });
  if (!response.ok) throw new Error("开场不可用");
  const journey = readJourney((await response.json()).journey);
  if (!journey || !candidates.some(c => c.sceneId === journey.sceneId && c.actorId === journey.script.characterId)) throw new Error("开场人物或地点不匹配");
  return journey;
}

export async function requestDailyChroniclePlanDay(
  payload: {
    settings: GameSettings;
    dayNumber: number;
    sleepStartHour: number;
    mapEventCount?: number;
    currentClockText?: string;
    scenarioTitle: string;
    worldBrief?: string;
    dialogueStyleGuide?: string;
    playerIdentity?: string;
    openingPremise?: string;
    playerWakeSceneTitle?: string;
    narratorPreference?: string;
    focusCharacterNames?: string[];
    characters: Array<{
      id: string;
      name: string;
      homeSceneId?: string | null;
      homeSceneTitle?: string;
      currentSceneId?: string | null;
      currentSceneTitle?: string;
      settingText?: string;
      hasMetPlayer?: boolean;
      relationship?: string;
      moodState?: string;
      moodReason?: string;
      livingCondition?: string;
      livingHistory?: string[];
      overlapSummary?: string;
      canDoorstepVisit?: boolean;
      canAppearInMapEvent?: boolean;
      activeDuringPlayerSleep?: boolean;
    }>;
    scenes: Array<{
      id: string;
      title: string;
      summary?: string;
      occupantNames?: string[];
    }>;
    recentChapters?: Array<{
      dayNumber: number;
      entries: Array<{
        title: string;
        locationName?: string;
        participationLabel: string;
        actors: string[];
        story: string;
      }>;
    }>;
    recentWorldRumors?: string[];
  },
  signal?: AbortSignal,
): Promise<{
  dayNumber: number;
  events: import("../../shared/dailyChronicle").DailyWorldEvent[];
}> {
  signal?.throwIfAborted();
  const response = await fetch(apiUrl("/daily-chronicle/plan-day"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({ ...payload, settings: storyConnection(payload.settings) }),
  });
  if (!response.ok) throw new Error(await readApiError(response));
  return response.json();
}

export async function requestDailyChronicleSettleDay(
  payload: {
    settings: GameSettings;
    dayNumber: number;
    sleepStartHour: number;
    currentClockText?: string;
    scenarioTitle: string;
    worldBrief?: string;
    dialogueStyleGuide?: string;
    playerIdentity?: string;
    narratorPreference?: string;
    characters: Array<{
      id: string;
      name: string;
      homeSceneTitle?: string;
      currentSceneTitle?: string;
      settingText?: string;
      routineText?: string;
      interaction?: import("../../shared/nightlyInteraction").NightlyInteractionInput;
      habitPlaces?: { sceneId: string; title: string }[];
      habitWindows?: { start: number; end: number }[];
      relationship?: string;
      livingCondition?: string;
      livingHistory?: string[];
      activeDuringPlayerSleep?: boolean;
    }>;
    engagedEvents: Array<{
      title: string;
      locationName: string;
      actorNames: string[];
      premise: string;
      openingProse?: string;
      storyPreference?: string;
      transcript: Array<{
        atMinutes?: number;
        sceneTitle: string;
        speakerNames: string[];
        playerText: string;
        aiText: string;
      }>;
    }>;
    unattendedEvents: Array<{
      title: string;
      locationName: string;
      actorNames: string[];
      premise: string;
      openingProse?: string;
      storyPreference?: string;
      delivery: string;
    }>;
    casualTalks: Array<{
      characterNames: string[];
      sceneTitle: string;
      turns: Array<{ atMinutes?: number; sceneTitle?: string; playerText: string; aiExcerpt: string }>;
    }>;
  },
  options?: {
    signal?: AbortSignal;
    onStreamDelta?: (accumulatedPreviewText: string) => void;
  },
): Promise<{
  dayNumber: number;
  entries: import("../../shared/dailyChronicle").DailyStorybookEntry[];
  evolutions: import("../../shared/dailyChronicle").DailyCharacterEvolution[];
}> {
  const useStream = Boolean(options?.onStreamDelta);
  const response = await fetch(
    apiUrl(useStream ? "/daily-chronicle/settle-day-stream" : "/daily-chronicle/settle-day"),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: options?.signal,
      body: JSON.stringify(payload),
    },
  );
  if (!response.ok) throw new Error(await readApiError(response));
  if (!useStream || !response.body) {
    return (await response.json()) as {
      dayNumber: number;
      entries: import("../../shared/dailyChronicle").DailyStorybookEntry[];
      evolutions: import("../../shared/dailyChronicle").DailyCharacterEvolution[];
    };
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let finalResult: {
    dayNumber: number;
    entries: import("../../shared/dailyChronicle").DailyStorybookEntry[];
    evolutions: import("../../shared/dailyChronicle").DailyCharacterEvolution[];
  } | null = null;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const rawLine of lines) {
        const trimmed = rawLine.trim();
        if (!trimmed) continue;
        const parsed = JSON.parse(trimmed);
        if (parsed.type === "delta" && typeof parsed.text === "string") {
          options?.onStreamDelta?.(parsed.text);
        } else if (parsed.type === "error") {
          throw new Error(parsed.error || "结算今日故事书失败");
        } else if (parsed.type === "final" && parsed.result) {
          finalResult = parsed.result;
        }
      }
    }
    if (buffer.trim()) {
      const parsed = JSON.parse(buffer.trim());
      if (parsed.type === "error") throw new Error(parsed.error || "结算今日故事书失败");
      if (parsed.type === "final" && parsed.result) finalResult = parsed.result;
    }
  } finally {
    reader.releaseLock();
  }
  if (!finalResult) throw new Error("今晚的故事书未能完整传回，请重试。");
  return finalResult;
}

// The map entry can otherwise spend a vision call on an older server before
// discovering that it cannot return a reviewable draft. No settings or model calls.
export async function checkResidentPlanner(signal: AbortSignal) {
  const response = await fetch(apiUrl("/plan-resident"), {
    method: "POST", headers: {"Content-Type":"application/json"},
    body: JSON.stringify({probeOnly:true}), signal,
  });
  if (!response.ok || (await response.json().catch(() => null))?.reviewVersion !== 1) {
    throw new Error("当前本地服务还不支持新版设计，请重启游戏服务后再试。本次未调用模型。");
  }
}

export async function planResident(params: {activeScenario:Scenario; settings: GameSettings; index:import('./residentPlan').DraftIndex;
  wish:string; at:string; revision?:{previous:string;instruction:string};signal:AbortSignal}) {
  const {activeScenario:s,settings,index,wish,at,revision,signal}=params;
  const response=await fetch(apiUrl('/plan-resident'),{method:'POST',headers:{'Content-Type':'application/json'},signal,
    body:JSON.stringify({settings,index,wish,at,revision,scenarioTitle:s.title,scenarioDescription:s.description,
      scenarioWorldSourceName:s.creativeBrief?.worldSourceName,scenarioWorldSourceMode:s.creativeBrief?.worldSourceMode,
      allowWebSearch:s.creativeBrief?.allowWebSearch===true})});
  if(!response.ok) throw Error(await readApiError(response));
  const data=await response.json();
  if(!Array.isArray(data.residents)||data.residents.length!==1) throw Error('没有收到完整的人物设计，请检查本地服务版本。');
  return data.residents as import('./residentPlan').Resident[];
}
