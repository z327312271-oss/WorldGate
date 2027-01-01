import type { Scenario } from "../types/game";
import { normalizePresetLocationBlueprint } from "./presetLocationBlueprint";
import { sameJsonContent } from "./jsonContent";

// Parallel research and studio UI progress do not change drawing inputs. A map
// worker owns only tiles and pending region IDs, never pending panoramas.
function drawingContent(source: Scenario, parallelMaps: boolean) {
  const brief = source.creativeBrief;
  const pending = brief?.worldEditPendingVisuals;
  return {
    ...source,
    illustratedRegionMaps: parallelMaps ? undefined : source.illustratedRegionMaps,
    creativeBrief: brief && {
      ...brief,
      creatorSession: undefined, researchRecords: undefined, creatorKnowledge: undefined, allowWebSearch: undefined,
      worldEditPendingVisuals: parallelMaps ? pending?.locationIds.length ? pending.locationIds : undefined : pending,
    },
  };
}

export function sameDrawingSnapshot(expected: Scenario, current: Scenario, parallelMaps = false) {
  return expected === current || (expected.id === current.id &&
    sameJsonContent(drawingContent(expected, parallelMaps), drawingContent(current, parallelMaps), true));
}

export function mergeDrawingProgress(result: Scenario, latest: Scenario, parallelMaps = false): Scenario {
  const brief = result.creativeBrief;
  const current = latest.creativeBrief;
  const regionIds = current?.worldEditPendingVisuals?.regionIds || [];
  const locationIds = brief?.worldEditPendingVisuals?.locationIds || [];
  return {
    ...result,
    illustratedRegionMaps: parallelMaps ? latest.illustratedRegionMaps : result.illustratedRegionMaps,
    creativeBrief: brief && current ? {
      ...brief,
      creatorSession: current.creatorSession,
      researchRecords: current.researchRecords,
      creatorKnowledge: current.creatorKnowledge,
      allowWebSearch: current.allowWebSearch,
      worldEditPendingVisuals: parallelMaps
        ? regionIds.length || locationIds.length ? { regionIds, locationIds } : undefined
        : brief.worldEditPendingVisuals,
    } : brief,
  };
}

// Background maps can finish after the editor has closed or after a panorama
// checkpoint. Only compare the map inputs, not the generated scenes.
export function sameStudioMapInputs(base: Scenario, current: Scenario) {
  const keys = [
    "mapRegions", "mapSpaces", "mapPortals", "illustratedMapArtGuide",
    "illustratedMapArtReferenceImage", "illustratedMapStyleReferenceImage",
  ] as const;
  if (base.id !== current.id || !keys.every(key => sameJsonContent(base[key], current[key], true))) return false;
  return sameJsonContent(base.presetLocations, current.presetLocations, true) || sameJsonContent(
    normalizePresetLocationBlueprint(base.presetLocations), normalizePresetLocationBlueprint(current.presetLocations), true,
  );
}
