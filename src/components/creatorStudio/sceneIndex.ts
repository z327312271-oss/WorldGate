import type { Scenario, ScenarioPresetLocation } from "../../types/game";

// Preserve explicit exits first, then both ends of portals in display order.
export function indexSceneNeighbors(portals: NonNullable<Scenario["mapPortals"]>) {
  const exits = new Map<string, string[]>();
  const add = (from: string, to: string) => {
    const list = exits.get(from);
    if (list) list.push(to);
    else exits.set(from, [to]);
  };
  for (const portal of portals) {
    add(portal.sourceLocationId, portal.targetLocationId);
    add(portal.targetLocationId, portal.sourceLocationId);
  }
  return (location: ScenarioPresetLocation) => Array.from(new Set([
    ...(location.connections || []), ...(exits.get(location.id) || []),
  ]));
}

export function indexRegionScenes<T extends { regionId: string }>(scenes: T[]) {
  const groups = new Map<string, T[]>();
  for (const scene of scenes) {
    const list = groups.get(scene.regionId);
    if (list) list.push(scene);
    else groups.set(scene.regionId, [scene]);
  }
  return groups;
}
