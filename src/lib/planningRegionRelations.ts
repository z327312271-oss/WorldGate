import type { ScenarioMapRegion } from "../types/game";
import { regionParentIds } from "../../shared/regionEntrances";

export function buildPlanningRegionRelations(regions: readonly ScenarioMapRegion[]) {
  const byId = new Map(regions.map(region => [region.id, region]));
  const pairs = new Map<string, {
    id: string;
    kind: "region" | "hierarchy";
    from: ScenarioMapRegion;
    to: ScenarioMapRegion;
  }>();
  const add = (fromId: string, toId: string, kind: "region" | "hierarchy") => {
    const from = byId.get(fromId), to = byId.get(toId);
    if (!from || !to || fromId === toId) return;
    const id = JSON.stringify([fromId, toId].sort());
    if (!pairs.has(id) || kind === "hierarchy") pairs.set(id, { id, kind, from, to });
  };
  regions.forEach(region => {
    (region.connectedRegionIds || []).forEach(target => add(region.id, target, "region"));
    regionParentIds(region).forEach(parent => add(parent, region.id, "hierarchy"));
  });
  return [...pairs.values()];
}
