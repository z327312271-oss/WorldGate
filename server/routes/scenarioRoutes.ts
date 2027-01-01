import { registerNewLayerRegionRoute } from "./scenario/newLayerRegion";
// Compatibility entry point. Implementation lives in the domain modules below.
import type { Express } from "express";
import { registerWorldReportRoute, registerGenerateCreativeWorldPlanRoute, registerReviseCreativeWorldPlanRoute, registerApplyCreativeWorldPlanRoute, registerAiCompleteScenarioRoute, registerGenerateLoaderTextsRoute } from "./scenario/worldPlanning";
import { registerGenerateCreatorJointPlanRoute, registerGenerateConnectedRegionPlanRoute, registerGenerateConnectedWorldScenesRoute, registerGenerateMapRegionPlanRoute, registerPrepareCreatorTopologyRoute, registerExpandMapRegionLocationsRoute, registerExpandMapWorldLocationsRoute, registerGenerateMapBlueprintDraftRoute } from "./scenario/scenePlanning";
import { registerGenerateCharacterDossierRoute, registerGenerateCharacterDossiersRoute, registerGenerateCharacterRosterRoute, registerGenerateCharacterLocationPlanRoute } from "./scenario/characters";
import { registerCreatorPromptPreviewRoute, registerGenerateIllustratedMapVisualBriefsRoute, registerGenerateLocationVisualBriefsRoute } from "./scenario/visuals";
import { registerCompactSharedContextRoute, registerCreatorWorldEditRoute, registerCreatorAssistantChatRoute } from "./scenario/assistant";
import { registerStudioRegionRoute } from "./scenario/studioRegion";
import { registerRegionLightingRoute } from "./scenario/regionLighting";

export function registerScenarioRoutes(app: Express) {
  registerGenerateCreatorJointPlanRoute(app);
  registerWorldReportRoute(app);
  registerGenerateConnectedRegionPlanRoute(app);
  registerGenerateConnectedWorldScenesRoute(app);
  registerCreatorPromptPreviewRoute(app);
  registerCompactSharedContextRoute(app);
  registerCreatorWorldEditRoute(app);
  registerStudioRegionRoute(app);
  registerRegionLightingRoute(app);
  registerNewLayerRegionRoute(app);
  registerCreatorAssistantChatRoute(app);
  registerGenerateIllustratedMapVisualBriefsRoute(app);
  registerGenerateLocationVisualBriefsRoute(app);
  registerGenerateCharacterDossierRoute(app);
  registerGenerateCharacterDossiersRoute(app);
  registerGenerateCharacterRosterRoute(app);
  registerGenerateCharacterLocationPlanRoute(app);
  registerGenerateCreativeWorldPlanRoute(app);
  registerReviseCreativeWorldPlanRoute(app);
  registerApplyCreativeWorldPlanRoute(app);
  registerAiCompleteScenarioRoute(app);
  registerGenerateMapRegionPlanRoute(app);
  registerPrepareCreatorTopologyRoute(app);
  registerExpandMapRegionLocationsRoute(app);
  registerExpandMapWorldLocationsRoute(app);
  registerGenerateMapBlueprintDraftRoute(app);
  registerGenerateLoaderTextsRoute(app);
}

export {
  parseJsonObject,
  generateScenarioJsonObject,
  buildWebSearchJsonRepairPrompt,
  readStreamingChatCompletionText,
  normalizeCharacterRosterNotes,
  buildCharacterDossierPrompt,
  buildCharacterRosterRegionalBatchPrompt,
  buildCharacterRosterGlobalSynthesisPrompt,
  type CharacterWorldLocationPlan,
  buildCharacterWorldLocationPlanPrompt,
  buildRegionCharacterConsolidationPrompt,
} from "./scenario/scenarioUtils";
export {
  normalizeCreativePlanResult,
  splitWorldCardSections,
  buildWorldCardSectionRevisionPrompt,
  applyWorldCardSectionEdits,
  normalizeCreativeWorldState,
  normalizeCreativeApplyResult,
  buildCreativePlanPrompt,
  buildCreativeOverviewRewritePrompt,
  shouldRewriteCreativeOverview,
  buildApplyCreativePlanPrompt,
} from "./scenario/worldPlanning";
export {
  mergeConnectionOnlyMapBlueprint,
  assertCompleteWorldMapBlueprint,
  connectWorldMapBlueprintComponents,
  normalizeMapRegionPlan,
  getRegionLocationExpansionInstruction,
} from "./scenario/scenePlanning";
export {
  normalizeCharacterDossierDraft,
  normalizeCharacterRosterResult,
  validateRegionalCharacterCoverage,
  validateRegionalRosterCoverage,
  getCharacterRosterCompositionLimits,
  validateCharacterRosterComposition,
  mergeCharacterRosterRegionalBatchPlans,
  normalizeCharacterLocationPlanResult,
  buildCharacterRosterPrompt,
  buildCharacterRosterWorldNeedsPrompt,
  buildCharacterRosterRequirementCoveragePrompt,
  expandCharacterRosterSynthesisResult,
  buildCharacterRosterCoverageRepairPrompt,
  generateCharacterRosterInBatches,
  getCharacterPresenceSceneCountRange,
  buildRegionalCharacterBasePlanPrompt,
  buildRegionalCharacterBasePlanRepairPrompt,
  normalizeRegionalCharacterBasePlan,
  buildCharacterLocationPlanPrompt,
  buildCharacterPresenceLocationSelectionPrompt,
  normalizeCharacterPresenceLocationSelection,
  buildCharacterGlobalReconciliationPrompt,
  mergeRegionalBasePlansWithGlobalAdditions,
  buildCharacterGlobalReconciliationValidationHint,
  extractRegionalCharacterBasePlanCandidates,
  buildCharacterWorldLocationPlanBatchPrompt,
  normalizeCharacterWorldLocationPlan,
  normalizeCharacterWorldLocationPlanBatch,
  normalizeCharacterWorldLocationPlanRegionCapacities,
  normalizeRegionCharacterConsolidation,
} from "./scenario/characters";
export {
  normalizeIllustratedMapVisualBrief,
  buildIllustratedMapFallbackPrompt,
  buildIllustratedMapVisualBriefPrompt,
  buildDeterministicLocationVisualBrief,
} from "./scenario/visuals";
export {
  type CreatorVisualAsset,
  collectCreatorVisualAssets,
  buildCreatorAssistantChatPrompt,
  normalizeCreatorAssistantAction,
} from "./scenario/assistant";
export { buildLocationVisualBriefPrompt } from "../locationVisualBriefPrompt";
