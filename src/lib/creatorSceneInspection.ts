import type { Scenario, ScenarioMapRegion, ScenarioPresetLocation } from "../types/game";
import { describeStaleReasons, findStaleCharacterPatches } from "../../shared/characterPatchFreshness";
import { buildIllustratedMapConnections } from "./illustratedMapConnections";
import { isAutoOpeningScene } from "./scenarioDefaults";
import type { inspectCreatorWorld } from "./openingWorld/creatorReadiness";
import { buildCreatorCharacterStatesByLocationId, getCreatorCharacterStateCoverage } from "./openingWorld/characters";
import { collectCreatorOpeningSceneImagesByLocationId } from "./openingWorld/worldPackage";

// One read-only snapshot for map rendering, the character checklist and scene inspection.
export function inspectCreatorScenes(
  effectiveScenario: Scenario | null,
  editPresetLocations: ScenarioPresetLocation[],
  editMapRegions: ScenarioMapRegion[],
  creatorReview: ReturnType<typeof inspectCreatorWorld> | null,
) {
  const openingScenes = (effectiveScenario?.openingScenes || []).filter(
    (openingScene) => !isAutoOpeningScene(openingScene),
  );
  const creatorWizardGeneratedScenes = openingScenes.flatMap((openingScene) => [
    openingScene.scene,
    ...(openingScene.scenes || []),
  ]);
  const creatorWizardGeneratedSceneCount = creatorWizardGeneratedScenes.length;
  const creatorWizardGeneratedHotspotCount = creatorWizardGeneratedScenes.reduce(
    (sum, scene) => sum + (scene.hotspots?.length || 0), 0,
  );
  const creatorWizardPlayableCharacters = [
    ...new Map(
      openingScenes.flatMap((openingScene) =>
        Object.values(openingScene.worldCharacters || {}).map((character) => [
          character.id,
          character,
        ] as const),
      ),
    ).values(),
  ];
  const creatorWizardCharacterPatchCount = creatorWizardGeneratedScenes.reduce(
    (sum, scene) =>
      sum + (scene.hotspots || []).filter((hotspot) => hotspot.type === "visual_patch").length,
    0,
  );
  const creatorWizardScheduledCharacterCount = creatorWizardPlayableCharacters.filter(
    (character) => Boolean(character.schedule?.actions.length),
  ).length;
  const creatorWorldExtensions = creatorReview?.extensions;
  const creatorIllustratedMaps = (creatorWorldExtensions?.illustratedRegionMaps || []).filter(tile =>
    !effectiveScenario?.creativeBrief?.worldEditPendingVisuals?.regionIds.includes(tile.regionId));
  const creatorIllustratedRegionIds = new Set(
    creatorIllustratedMaps.filter((map) => Boolean(map.imageUrl)).map((map) => map.regionId),
  );
  const creatorWizardIllustratedMapCount = creatorIllustratedRegionIds.size;
  const creatorGeneratedSceneImagesByLocationId = effectiveScenario
    ? collectCreatorOpeningSceneImagesByLocationId(effectiveScenario)
    : {};
  const creatorCharacterStatesByLocationId = effectiveScenario
    ? buildCreatorCharacterStatesByLocationId(effectiveScenario, editPresetLocations)
    : {};
  // The inspection panel uses the first non-auto scene with an image for
  // each location. Keep reverse key order for imported repeated batches.
  const creatorGeneratedSceneByLocationId = new Map<string, (typeof creatorWizardGeneratedScenes)[number]>();
  for (let i = creatorWizardGeneratedScenes.length - 1; i >= 0; i--) {
    const scene = creatorWizardGeneratedScenes[i];
    const locationId = String(scene.state?.flags?.presetLocationId || "").trim();
    const image = scene.imageVariants?.find((item) => item.id === scene.activeImageId)
      || scene.imageVariants?.find((item) => Boolean(item.url) && !item.error);
    if (locationId && image?.url) creatorGeneratedSceneByLocationId.set(locationId, scene);
  }
  // People painted into each generated scene whose design or scene image has
  // changed since they were drawn (RULES.md P13). Not regenerated automatically.
  const creatorStaleCharactersByLocationId = new Map<string, Array<{ id?: string; name: string; reason: string }>>();
  for (const [locationId, scene] of creatorGeneratedSceneByLocationId) {
    const stale = findStaleCharacterPatches({
      scenes: [scene],
      profiles: effectiveScenario?.characterProfiles,
      worldCharacters: effectiveScenario?.openingScenes?.[0]?.worldCharacters,
    });
    if (stale.length) {
      creatorStaleCharactersByLocationId.set(
        locationId,
        stale.map((item) => ({ id: item.characterId, name: item.characterName, reason: describeStaleReasons(item.reasons) })),
      );
    }
  }
  const creatorStatePackageLocations = editPresetLocations.filter((location) =>
    Boolean(
      creatorCharacterStatesByLocationId[location.id]?.length &&
      creatorGeneratedSceneByLocationId.has(location.id),
    ),
  );
  const creatorStatePackageLocationIds = creatorStatePackageLocations.map((location) => location.id);
  const creatorStateCoverageByLocationId = new Map(
    creatorStatePackageLocations.map((location) => {
      const requiredStates = creatorCharacterStatesByLocationId[location.id] || [];
      return [
        location.id,
        getCreatorCharacterStateCoverage(
          creatorGeneratedSceneByLocationId.get(location.id),
          requiredStates,
        ),
      ] as const;
    }),
  );
  const creatorCompletedStateLocationIds = new Set(
    creatorStatePackageLocations
      .filter((location) => creatorStateCoverageByLocationId.get(location.id)?.complete)
      .map((location) => location.id),
  );
  const creatorPendingStatePackageLocationIds = creatorStatePackageLocationIds.filter(
    (locationId) => !creatorCompletedStateLocationIds.has(locationId),
  );
  const creatorStatePackageRegions = editMapRegions.flatMap((region) => {
    const locations = creatorStatePackageLocations.filter(
      (location) => location.regionId === region.id,
    );
    return locations.length > 0 ? [{ region, locations }] : [];
  });
  const creatorStateInspectionRows = creatorStatePackageLocations.flatMap((location) => {
    const scene = creatorGeneratedSceneByLocationId.get(location.id);
    const coverage = creatorStateCoverageByLocationId.get(location.id);
    if (!scene || !coverage?.patches.length) return [];
    const sceneImage = scene.imageVariants?.find((image) => image.id === scene.activeImageId)
      || scene.imageVariants?.find((image) => Boolean(image.url) && !image.error);
    return [{
      location,
      region: editMapRegions.find((region) => region.id === location.regionId),
      scene,
      sceneImage,
      coverage,
    }];
  });
  const creatorResultMapConnections = buildIllustratedMapConnections({
    tiles: creatorIllustratedMaps, scenes: creatorWizardGeneratedScenes,
    nodes: [], edges: [], locations: editPresetLocations,
    portals: creatorWorldExtensions?.mapPortals || [], currentSceneId: "", pending: new Map(),
  });
  return {
    openingScenes, creatorWizardGeneratedSceneCount, creatorWizardGeneratedHotspotCount,
    creatorWizardPlayableCharacters, creatorWizardCharacterPatchCount, creatorWizardScheduledCharacterCount,
    creatorWorldExtensions, creatorIllustratedMaps, creatorIllustratedRegionIds, creatorWizardIllustratedMapCount,
    creatorGeneratedSceneImagesByLocationId, creatorCharacterStatesByLocationId, creatorGeneratedSceneByLocationId,
    creatorStaleCharactersByLocationId, creatorStatePackageLocationIds, creatorStateCoverageByLocationId,
    creatorCompletedStateLocationIds, creatorPendingStatePackageLocationIds, creatorStatePackageRegions,
    creatorStateInspectionRows, creatorResultMapConnections,
  };
}
