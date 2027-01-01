import type { Scenario, ScenarioPresetLocation } from "../src/types/game";
import { previousLocationImagePrompt } from "./locationImagePrompt";

export function summarizeConnectedLocationForVisualBrief(location: ScenarioPresetLocation) {
  return String(location.visualFacts?.spaceType || "").trim().slice(0, 160) ||
    String(location.description || "").split(/[，,。；;！？!?]/u)[0]?.trim().slice(0, 160) || "";
}

export function buildLocationVisualBriefRequestLocations(
  scenario: Scenario,
  targets: ScenarioPresetLocation[],
) {
  const all = scenario.presetLocations || targets;
  const byId = new Map(all.map(location => [location.id, location]));
  const neighbors = new Map(all.map(location => [location.id, new Set(location.connections || [])]));
  all.forEach(location => {
    (location.connections || []).forEach(id => {
      if (id !== location.id && byId.has(id)) neighbors.get(id)?.add(location.id);
    });
  });
  const features = new Map<string, string>();
  (scenario.mapPortals || []).forEach(portal => {
    if (!byId.has(portal.sourceLocationId) || !byId.has(portal.targetLocationId)) return;
    neighbors.get(portal.sourceLocationId)?.add(portal.targetLocationId);
    neighbors.get(portal.targetLocationId)?.add(portal.sourceLocationId);
    const feature = String(portal.visibleFeature || "").trim();
    if (!feature) return;
    for (const [a, b] of [
      [portal.sourceLocationId, portal.targetLocationId],
      [portal.targetLocationId, portal.sourceLocationId],
    ]) features.set(`${a}::${b}`, feature);
  });
  return targets.map(location => ({
    ...location,
    previousImagePromptHint: previousLocationImagePrompt(location),
    directConnections: [...(neighbors.get(location.id) || [])].flatMap(id => {
      const target = byId.get(id);
      return target ? [{
        id: target.id,
        name: target.name,
        description: target.description,
        regionName: scenario.mapRegions?.find(region => region.id === target.regionId)?.name,
        spaceType: summarizeConnectedLocationForVisualBrief(target),
        visibleFeature: features.get(`${location.id}::${id}`) || "",
      }] : [];
    }),
  }));
}
