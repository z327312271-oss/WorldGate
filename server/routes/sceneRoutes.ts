// Compatibility entry point. Implementation lives in the domain modules below.
import type { Express } from "express";
import { registerInteractionCgRoute } from "../scene/interactionCg";
import { registerLiveWorldEventsRoute } from "../scene/liveWorldEvents";
import { registerProactiveGreetingRoute } from "../scene/proactiveGreeting";
import { registerCharacterInvitation } from "../scene/characterInvitation";
import { registerWorldOpeningRoute } from "../scene/worldOpening";
import { registerDailyChronicleRoutes } from "../scene/dailyChronicle";
import { registerGenerateCreatorConceptImageRoute, registerGenerateDirectImageTestRoute, registerGenerateDirectImageEditTestRoute, registerGenerateBreachVisualOverrideRoute, registerGenerateRuntimeRegionMapImageRoute, registerGenerateRuntimeRegionMapImagesRoute, registerReconcileRuntimeRegionMapImagesRoute, registerGenerateRegionPatchRoute, registerPersistClientImageRoute, registerCompositeRuntimeRegionFixedObjectsRoute, registerGeneratedImageRoute, registerGenerateSceneImageGetRoute, registerGenerateSceneImageRoute, registerTestImageResolutionRoute, registerGenerateSceneImagesRoute } from "./scene/images";
import { registerGenerateCharacterDesignImageRoute, registerGenerateCharacterDesignImagesRoute, registerGenerateCharacterPortraitVariantsRoute, registerPlanCharacterPortraitVariantsRoute, registerGenerateCharacterPortraitVariantBatchesRoute, registerPlanCharacterPortraitLibraryRoute } from "./scene/portraits";
import { registerGenerateCharacterStatePackageRoute, registerGenerateCharacterStatePackagesRoute, registerPlanCreatorRegionCharacterActionsRoute } from "./scene/characterPackages";
import { registerGenerateSceneRoute } from "./scene/sceneText";
import { registerGenerateDialogueLineRoute, registerPlanRegionInteractionHotspotRoute, registerResolveRegionActionRoute, registerSuggestPreloadEntryRoute, registerPlanEntryTransitionRoute, registerPlanRuntimeRegionRoute, registerPlanLightSceneBlueprintRoute, registerPlanLightSceneRegistryRoute, registerPlanLightSceneDirectorEventRoute, registerPlaceReturnHotspotRoute, registerPlaceLightSceneHotspotsRoute, registerPlaceOpeningHotspotsRoute, registerPlaceOpeningHotspotsBatchRoute, registerSuggestLightInteractionHotspotsRoute, registerPlanRuntimeEventMinesRoute, registerPlanDirectorCardsRoute, registerResolveDirectedEventTurnRoute } from "./scene/exploration";

// Defined only by the isolated desktop bundler. Keep QA endpoints out of the player runtime.
declare const WG_PLAYER_BUILD: boolean;
export function registerSceneRoutes(app: Express) {
  registerInteractionCgRoute(app);
  registerLiveWorldEventsRoute(app);
  registerProactiveGreetingRoute(app);
  registerWorldOpeningRoute(app);
  registerDailyChronicleRoutes(app);
  registerCharacterInvitation(app);
  registerGenerateDialogueLineRoute(app);
  registerPlanRegionInteractionHotspotRoute(app);
  registerGenerateCharacterDesignImageRoute(app);
  registerGenerateCreatorConceptImageRoute(app);
  registerGenerateCharacterDesignImagesRoute(app);
  if (typeof WG_PLAYER_BUILD === "undefined" || !WG_PLAYER_BUILD) {
    registerGenerateDirectImageTestRoute(app);
    registerGenerateDirectImageEditTestRoute(app);
    registerTestImageResolutionRoute(app);
  }
  registerGenerateCharacterPortraitVariantsRoute(app);
  registerGenerateBreachVisualOverrideRoute(app);
  registerPlanCharacterPortraitVariantsRoute(app);
  registerGenerateCharacterPortraitVariantBatchesRoute(app);
  registerGenerateRuntimeRegionMapImageRoute(app);
  registerGenerateRuntimeRegionMapImagesRoute(app);
  registerReconcileRuntimeRegionMapImagesRoute(app);
  registerPlanCharacterPortraitLibraryRoute(app);
  registerResolveRegionActionRoute(app);
  registerSuggestPreloadEntryRoute(app);
  registerPlanEntryTransitionRoute(app);
  registerPlanRuntimeRegionRoute(app);
  registerPlanLightSceneBlueprintRoute(app);
  registerPlanLightSceneRegistryRoute(app);
  registerPlanLightSceneDirectorEventRoute(app);
  registerPlaceReturnHotspotRoute(app);
  registerPlaceLightSceneHotspotsRoute(app);
  registerPlaceOpeningHotspotsRoute(app);
  registerPlaceOpeningHotspotsBatchRoute(app);
  registerSuggestLightInteractionHotspotsRoute(app);
  registerPlanRuntimeEventMinesRoute(app);
  registerPlanDirectorCardsRoute(app);
  registerResolveDirectedEventTurnRoute(app);
  registerGenerateRegionPatchRoute(app);
  registerGenerateCharacterStatePackageRoute(app);
  registerPersistClientImageRoute(app);
  registerCompositeRuntimeRegionFixedObjectsRoute(app);
  registerGenerateCharacterStatePackagesRoute(app);
  registerPlanCreatorRegionCharacterActionsRoute(app);
  registerGeneratedImageRoute(app);
  registerGenerateSceneRoute(app);
  registerGenerateSceneImageGetRoute(app);
  registerGenerateSceneImageRoute(app);
  registerGenerateSceneImagesRoute(app);
}

export {
  collectCharacterReferenceImagesForPlan,
  buildCharacterReferencePromptSection,
  splitPortraitExpressionSheet,
  createPortraitExpressionSourceSheet,
  splitPortraitActionPairSheet,
  normalizeCharacterStatePlan,
  normalizeCharacterStateActionForImagePrompt,
  compactCharacterStateActionForImagePrompt,
} from "./scene/sceneUtils";
export {
  buildCreatorConceptImagePrompt,
  collectCreatorConceptReferenceCandidates,
  readCreatorSceneRedraw,
  collectSceneStyleReferencesForGeneration,
  compactSceneImagePrompt,
} from "./scene/images";
export {
  buildCharacterVisualPrompt,
  parsePortraitVariantRequest,
  collectCharacterArtStyleReferenceImages,
  buildCharacterDesignReferenceInstruction,
  type CharacterDesignResearchMode,
  buildCharacterDesignResearchPrompt,
  extractCharacterDesignResearchNotes,
  resolvePortraitStageSheet,
  resolvePortraitStageSheetVariation,
  generateCharacterPortraitVariants,
} from "./scene/portraits";
export {
  decodePngToRgba,
  strokeRectRgba,
  strokeDashedRectRgba,
  createCharacterStateSearchWindows,
  createCharacterStateSearchObservations,
  cropCharacterStatePatchFromMaterial,
  buildCharacterStatePlanPrompt,
  buildRequiredCharacterSceneActionPrompt,
  mergeRequiredCharacterStatePlan,
  buildImageModelCandidatePlan,
  buildCharacterStateSeparationPrompt,
  CHARACTER_STATE_BACKGROUND_EDIT_TASK_PROMPT,
  CHARACTER_STATE_BACKGROUND_LOCK_PROMPT,
  CHARACTER_STATE_FINAL_BACKGROUND_LOCK_PROMPT,
  CHARACTER_STATE_NO_NEW_SCENE_OBJECTS_PROMPT,
  CHARACTER_STATE_NATURAL_STAGING_PROMPT,
  CHARACTER_STATE_APPROPRIATE_DISTANCE_PROMPT,
  CHARACTER_STATE_PANORAMA_PERSPECTIVE_PROMPT,
  CHARACTER_STATE_LAYERED_DISTRIBUTION_PROMPT,
  buildConciseCharacterStateImagePrompt,
  buildCharacterStateImagePromptWriterPrompt,
  normalizeCharacterStateImagePrompt,
  buildReverseFullStatePrompt,
  planCharacterStateImagePrompt,
  buildReverseCharacterCropAuditPrompt,
  planCreatorRegionCharacterActions,
  normalizeReverseCharacterStateCandidates,
} from "./scene/characterPackages";
export { buildDialoguePrompt } from "../scene/dialogue";
export { normalizeScenarioCharacterProfiles } from "../scene/characterProfiles";
export { normalizeWorldUpdates, normalizeStatusUpdates } from "../scene/worldState";
export type { RuntimeMapSide, RuntimeMapEdgeAsset } from "../scene/runtimeMap";
export { getRuntimeMapEdgeGeometry, getRuntimeMapEdgeVerificationGeometry, isRuntimeMapReferencePixelPreserved, createRuntimeMapEditInputs, buildRuntimeMapImagePrompt, harmonizeRuntimeMapTileSeams, harmonizeRuntimeMapTilePair, finalizeRuntimeMapTile, finalizeStandaloneRuntimeMapTile, generateRuntimeRegionMapImage } from "../scene/runtimeMap";
export { generateCharacterPackageEditImage, callCharacterTextJsonWithImages } from "../scene/modelCalls";
export { decodeImageToRgba, encodeRgbaPng, selectBreachKeyColorForPortraitSource, extractCharacterDesignResearchKeyColor, selectCharacterDesignResearchKeyColor, buildConservativeBreachBackgroundClusters, measureBreachForegroundKeyCollision, applyBreachBalancedEdgeCleanup, createBreachVisualCutout, remattePortraitSourceToKeyColor } from "../scene/breachCutout";
