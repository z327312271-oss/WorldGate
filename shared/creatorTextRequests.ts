import type { Scenario, ScenarioMapRegion, ScenarioPresetLocation } from "../src/types/game";
import { projectMediaSlots } from "../src/lib/creatorProjectMedia";
import { IMAGE_STYLE_REFERENCE_INPUTS_ENABLED } from "../src/lib/imagePromptRules";
import { jointRegionOutline } from "./creatorJointPlanning";
import { buildLocationVisualBriefRequestLocations } from "./locationVisualBriefContext";
import { assignCreatorSceneGenerationModes, creatorSceneModeOptions } from "../src/lib/creatorWorldPlan";

export function stringifyCreatorTextRequest(body: unknown) {
  const mediaKeys = new WeakMap<object, Set<string>>();
  for (const { object, key } of projectMediaSlots(body)) {
    const keys = mediaKeys.get(object) || new Set<string>();
    keys.add(String(key));
    mediaKeys.set(object, keys);
  }
  return JSON.stringify(body, function (key, value) {
    if (mediaKeys.get(this)?.has(key) ||
      ["characterAnimations", "providerTrace", "promptDebug", "researchReferenceDiagnostics", "regionResearchCheckpoint"].includes(key)) return undefined;
    return value;
  });
}

export function buildCreatorRegionFillRequest(params: {
  scenario: Scenario; creatorBrief: string; targetRegion: ScenarioMapRegion;
  targetRegions?: ScenarioMapRegion[]; currentLocations?: ScenarioPresetLocation[];
  currentRegions?: ScenarioMapRegion[]; replaceExisting?: boolean;
  automaticSceneCount?: boolean; allowWebSearch?: boolean;
}) {
  const s = params.scenario;
  return {
    title: s.title,
    description: s.description,
    creatorBrief: params.creatorBrief,
    targetRegion: params.targetRegion,
    targetRegions: params.targetRegions,
    jointOutline: jointRegionOutline(s, params.targetRegion.id),
    currentLocations: params.currentLocations || s.presetLocations || [],
    currentRegions: params.currentRegions || s.mapRegions || [],
    replaceExisting: params.replaceExisting === true,
    automaticSceneCount: params.automaticSceneCount === true,
    connectionPlanningVersion: s.creativeBrief?.connectionPlanningVersion,
    topologySeed: s.creativeBrief?.worldDesignTopology?.seed,
    mapSpaces: s.mapSpaces,
    creatorWish: s.creativeBrief?.wish,
    worldOverview: s.creativeBrief?.planText,
    worldSpaceStructure: s.creativeBrief?.worldSpaceStructure,
    regionPlanningNotes: [
      ...(s.creativeBrief?.regionPlanReview?.notes || []),
      ...(s.creativeBrief?.regionPlanReview?.evidence || [])
        .filter(e => (params.targetRegions || [params.targetRegion]).some(r => r.id === e.regionId))
        .flatMap(e => e.uncertainties),
    ],
    allowWebSearch: params.allowWebSearch === true,
    scenarioPlayerIdentity: s.playerIdentity,
    scenarioMainObjective: s.mainObjective,
    scenarioPrompt: s.systemPrompt,
    scenarioImagePrompt: s.imagePrompt,
    scenarioLocationDesignGuide: s.locationDesignGuide,
    scenarioCharacterArtGuide: s.characterArtStyle?.prompt || s.characterArtGuide,
    scenarioCharacterArtStyle: !s.characterArtStyle || IMAGE_STYLE_REFERENCE_INPUTS_ENABLED
      ? s.characterArtStyle : { ...s.characterArtStyle, referenceImages: [] },
    scenarioCharacterProfiles: s.characterProfiles,
    creatorSession: s.creativeBrief?.creatorSession,
    worldSourceMode: s.creativeBrief?.worldSourceMode,
    worldSourceName: s.creativeBrief?.worldSourceName,
    regionCount: s.creativeBrief?.regionCount,
    regionLocationCountMin: s.creativeBrief?.regionLocationCountMin,
    regionLocationCountMax: s.creativeBrief?.regionLocationCountMax,
    worldSize: s.creativeBrief?.worldSize,
  };
}

function withStudioLight(scenario: Scenario, region: ScenarioMapRegion) {
  const meta = scenario.creativeBrief?.creatorStudio?.regionMeta?.[region.id];
  return meta?.lightMode === "fixed" && meta.fixedLight?.trim() ? { ...region, fixedLight: meta.fixedLight.trim() } : region;
}

export function buildCreatorVisualBriefRequest(params: {
  scenario: Scenario; targetRegion: ScenarioMapRegion; targetRegions?: ScenarioMapRegion[];
  locations: ScenarioPresetLocation[]; generationInstruction?: string;
}) {
  const s = params.scenario;
  // Older saves can still say "text" for scenes the image planner now treats as connectors.
  const plannedModes = new Map(assignCreatorSceneGenerationModes(
    s.presetLocations || params.locations, s.mapPortals || [], creatorSceneModeOptions(s),
  ).map(location => [location.id, location.generationMode]));
  return {
    title: s.title,
    description: s.description,
    worldSetting: s.systemPrompt,
    worldImageStyle: s.imagePrompt,
    worldTimeOfDay: s.worldTimeOfDay,
    worldSourceMode: s.creativeBrief?.worldSourceMode,
    worldSourceName: s.creativeBrief?.worldSourceName,
    locationDesignGuide: s.locationDesignGuide,
    // RULES T22: a region that does not follow the world time keeps its own light.
    targetRegion: withStudioLight(s, params.targetRegion),
    targetRegions: params.targetRegions?.map(region => withStudioLight(s, region)),
    locations: buildLocationVisualBriefRequestLocations(s, params.locations.map(location => ({
      ...location, generationMode: plannedModes.get(location.id) || location.generationMode,
    }))),
    generationInstruction: params.generationInstruction,
    creatorSession: s.creativeBrief?.creatorSession,
  };
}
