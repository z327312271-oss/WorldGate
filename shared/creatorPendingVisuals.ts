import type { Scenario } from "../src/types/game";

export function normalizeCreatorPendingVisuals(scenario: Scenario): Scenario {
  const pending = scenario.creativeBrief?.worldEditPendingVisuals;
  if (!pending) return scenario;
  const regionIds = new Set((scenario.mapRegions || []).map(region => region.id));
  const locationIds = new Set((scenario.presetLocations || []).map(location => location.id));
  const keep = (ids: string[], existing: Set<string>) =>
    [...new Set(Array.isArray(ids) ? ids : [])].filter(id => existing.has(id));
  const nextRegions = keep(pending.regionIds, regionIds);
  const nextLocations = keep(pending.locationIds, locationIds);
  if ((nextRegions.length || nextLocations.length)
    && nextRegions.length === pending.regionIds?.length
    && nextLocations.length === pending.locationIds?.length
    && nextRegions.every((id, index) => id === pending.regionIds[index])
    && nextLocations.every((id, index) => id === pending.locationIds[index])) return scenario;

  const creativeBrief = { ...scenario.creativeBrief };
  if (nextRegions.length || nextLocations.length) {
    creativeBrief.worldEditPendingVisuals = { regionIds: nextRegions, locationIds: nextLocations };
  } else {
    delete creativeBrief.worldEditPendingVisuals;
  }
  return { ...scenario, creativeBrief };
}
