import type { GameSettings } from "../../config/defaultSettings";
import type { CharacterStateCandidatePlan, CharacterStatePackageResult, Scenario, ScenarioOpeningFirstMomentEvent, ScenarioOpeningScene, ScenarioPresetLocation, IllustratedRegionMapTile, SceneDirectorEntityRole, SceneImageVariant, SceneSnapshot, StatusPanelValues, WorldCharacterState } from "../../types/game";
import { type OpeningHotspotPlacement, type SceneTransitionReferenceImage } from ".././api";
import { type OpeningWorldPlanLocation } from ".././openingWorldPlan";
import { normalizeCreatorPendingVisuals } from "../../../shared/creatorPendingVisuals";



export const GENERATED_OPENING_ID_PREFIX = "generated_opening_world_";

export const MAX_ILLUSTRATED_MAP_LANDMARKS = 12;


export const STABLE_FIRST_PERSON_CAMERA_PROMPT =
  "First-person camera, ordinary standing eye level, natural walking posture. The view shows the scene ahead.";


export type OpeningWorldPackageProgressPhase =
  | "planning"
  | "scene_image"
  | "state_package"
  | "hotspots"
  | "saving"
  | "done";


export type OpeningWorldPackageProgress = {
  phase: OpeningWorldPackageProgressPhase;
  message: string;
  completed: number;
  total: number;
};


export type OpeningWorldPackageReport = {
  generatedSceneCount: number;
  naturalPanoramaCount: number;
  statePackageCount: number;
  hotspotCount: number;
  fallbackHotspotCount: number;
  visualPlacementCount: number;
  materializedConnectionCount: number;
  requiredCharacterStateCount: number;
  generatedCharacterStateCount: number;
  requiredScheduledCharacterCount: number;
  scheduledCharacterCount: number;
  illustratedMapCount: number;
  generatedSceneImageLocationIds: string[];
  generatedIllustratedMapRegionIds: string[];
  sceneSummaries: Array<{
    locationId: string;
    locationName: string;
    sceneId: string;
    title: string;
    imageUrl?: string;
    hotspotCount: number;
    navigationHotspotCount: number;
  }>;
  routePlacementSummaries: Array<{
    sourceLocationId: string;
    sourceLocationName: string;
    destinationLocationId: string;
    destinationLocationName: string;
    placement: "vision" | "fallback";
    label: string;
    confidence?: number;
    reason?: string;
  }>;
  sceneImageFailures: string[];
  statePackageFailures: string[];
  illustratedMapPromptSummaries: Array<{
    regionId: string;
    regionName: string;
    mapPrompt: string;
    finalImagePrompt?: string;
  }>;
  illustratedMapFailures: string[];
  hotspotPlacementFailures: string[];
};


export type GenerateOpeningWorldPackageResult = {
  scenario: Scenario;
  openingScene: ScenarioOpeningScene;
  report: OpeningWorldPackageReport;
};


export function applyCreatorVisualAssetResults(
  scenario: Scenario,
  report: Pick<OpeningWorldPackageReport, "generatedSceneImageLocationIds" | "generatedIllustratedMapRegionIds">,
  tiles: IllustratedRegionMapTile[] = [],
): Scenario {
  const completedLocations = new Set(report.generatedSceneImageLocationIds);
  const completedRegions = new Set(report.generatedIllustratedMapRegionIds);
  const pending = scenario.creativeBrief?.worldEditPendingVisuals;
  const locationIds = (pending?.locationIds || []).filter(id => !completedLocations.has(id));
  const regionIds = (pending?.regionIds || []).filter(id => !completedRegions.has(id));
  const replacements = tiles.filter(tile => completedRegions.has(tile.regionId) && tile.imageUrl);
  return normalizeCreatorPendingVisuals({
    ...scenario,
    ...(replacements.length ? {
      illustratedRegionMaps: [
        ...(scenario.illustratedRegionMaps || []).filter(tile =>
          !replacements.some(replacement => replacement.regionId === tile.regionId)),
        ...replacements,
      ],
    } : {}),
    ...(pending ? {
      creativeBrief: {
        ...scenario.creativeBrief,
        worldEditPendingVisuals: locationIds.length || regionIds.length
          ? { locationIds, regionIds } : undefined,
      },
    } : {}),
  });
}


export function mergeExistingOpeningCharacters(scenario: Scenario) {
  const merged: Record<string, WorldCharacterState> = {};
  for (const opening of [...(scenario.openingScenes || [])].reverse()) {
    Object.assign(merged, opening.worldCharacters || {});
  }
  return merged;
}


export type CreatorRegionReadiness = {
  regionId: string;
  sceneCount: number;
  targetSceneCount: number;
  sceneReady: boolean;
  requiredCharacterStateCount: number;
  generatedCharacterStateCount: number;
  requiredScheduledCharacterCount: number;
  scheduledCharacterCount: number;
  illustratedMapReady: boolean;
  complete: boolean;
  missing: string[];
};


export type GenerateOpeningWorldPackageParams = {
  scenario: Scenario;
  settings: GameSettings;
  creatorImageMode?: "panorama";
  scope?: "recommended" | "all";
  regionId?: string | null;
  regionIds?: string[];
  initialStatusValues?: StatusPanelValues;
  initialWorldCharacters?: Record<string, WorldCharacterState>;
  entryContext?: {
    sourceScene: SceneSnapshot;
    sourceHotspotId: string;
    transitionReferenceImage: SceneTransitionReferenceImage;
  };
  requireSingleConnectedComponent?: boolean;
  /**
   * Creator batches may keep already-generated panoramas when visual hotspot
   * placement is temporarily unavailable. Runtime world generation remains
   * strict and must leave no disconnected component.
   */
  allowPartialConnectedCommit?: boolean;
  generateIllustratedMap?: boolean;
  reuseExistingIllustratedMaps?: boolean;
  /**
   * Some callers prepare their own state packages as soon as the relevant
   * panorama is ready. In that flow, the opening-world builder must only
   * build clean panoramas and navigation; otherwise it creates a second,
   * duplicate package for the same character and scene.
   */
  skipAutomaticStatePackages?: boolean;
  requiredCharacterStatesByLocationId?: Record<string, CharacterStateCandidatePlan[]>;
  locationImagePromptOverrides?: Record<string, string>;
  initialSceneImagesByLocationId?: Record<string, SceneImageVariant>;
  prepareInitialSceneImages?: (params: {
    drafts: Array<{
      location: ScenarioPresetLocation;
      scene: SceneSnapshot;
    }>;
    activeScenario: Scenario;
    gameSeed: number;
  }) => Promise<
    | Record<string, SceneImageVariant>
    | {
        imagesByLocationId: Record<string, SceneImageVariant>;
        navigationPlacementsByLocationId?: Record<string, OpeningHotspotPlacement[]>;
        entryReturnPlacement?: CharacterStatePackageResult["returnHotspotPlacement"] | null;
        sceneImageFailures?: string[];
        hotspotPlacementFailures?: string[];
      }
  >;
  reuseCharacterStatePackageImagesByLocationId?: Record<string, {
    fullStateImageUrl: string;
    cleanBackgroundImageUrl: string;
  }>;
  createMarkedPanorama?: (
    imageUrl: string,
    placement: OpeningHotspotPlacement,
  ) => Promise<string>;
  onProgress?: (progress: OpeningWorldPackageProgress) => void;
};


export type GeneratedLocationScene = {
  location: ScenarioPresetLocation;
  planItem: OpeningWorldPlanLocation;
  scene: SceneSnapshot;
  mode: "natural_panorama" | "state_package";
};


export function buildCreatorConnectionSignature(destinations: ScenarioPresetLocation[]) {
  return destinations.map((destination) => destination.id).filter(Boolean).sort().join("|");
}


export function normalizeCreatorVisualPrompt(value: unknown) {
  return String(value || "")
    .replaceAll("不要假细节、假纹理。", "")
    .replace(/\s+/g, "")
    .trim();
}


export function buildCreatorVisualPromptSignature(
  imagePromptHint: unknown,
  destinations: ScenarioPresetLocation[],
) {
  const source = `v2|${buildCreatorConnectionSignature(destinations)}|${normalizeCreatorVisualPrompt(imagePromptHint)}`;
  let hash = 0x811c9dc5;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `v2-${(hash >>> 0).toString(36)}`;
}


export type OpeningPerformanceTarget = {
  event: ScenarioOpeningFirstMomentEvent;
  hotspotId: string;
  targetType: SceneDirectorEntityRole | "region";
  targetName: string;
  title: string;
  line: string;
  lines: string[];
  presentation: ScenarioOpeningFirstMomentEvent["presentation"];
  characterId?: string;
  profileId?: string;
  profileRole?: string;
  profileDescription?: string;
  profileAppearance?: string;
};


export function cleanText(value: unknown, maxLength = 2000) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}


export function makeSafeId(value: unknown, fallback = "location") {
  return (
    cleanText(value, 80)
      .toLowerCase()
      .replace(/[^a-z0-9_\-\u4e00-\u9fa5]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 54) || fallback
  );
}


export function createHotspotId(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}


export function clampUnit(value: number) {
  if (!Number.isFinite(value)) return 0.5;
  return Math.min(0.96, Math.max(0.04, value));
}


export function clampPitch(pitch: number) {
  return Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitch));
}


export function parseImageSize(size: string | undefined) {
  const match = cleanText(size, 40).match(/^(\d+)x(\d+)$/);
  if (!match) return { width: 2048, height: 1024 };
  return {
    width: Math.max(1, Number(match[1]) || 2048),
    height: Math.max(1, Number(match[2]) || 1024),
  };
}


export function getSceneImage(scene: SceneSnapshot) {
  return (
    scene.imageVariants.find((image) => image.id === scene.activeImageId) ||
    scene.imageVariants[scene.imageVariants.length - 1] ||
    null
  );
}
