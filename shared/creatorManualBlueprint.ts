import type { Scenario, ScenarioMapRegion } from "../src/types/game";
import { buildPlanningRegionRelations } from "../src/lib/planningRegionRelations";
import { findCreatorConnectionChangeLocationIds } from "../src/lib/creatorLocationEditing";
import { normalizeCreatorPendingVisuals } from "./creatorPendingVisuals";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function nextCreatorRegionCell(regions: ScenarioMapRegion[]) {
  if (!regions.length) return { gridX: 0, gridY: 0 };
  const points = regions.map(r => [r.gridX || 0, r.gridY || 0]);
  const occupied = new Set(points.map(p => p.join(",")));
  const candidates = new Map<string, number[]>();
  for (const [x, y] of points) for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const p = [x + dx, y + dy];
    if (!occupied.has(p.join(","))) candidates.set(p.join(","), p);
  }
  const score = ([x, y]: number[]) => {
    const xs = [...points.map(p => p[0]), x], ys = [...points.map(p => p[1]), y];
    const w = Math.max(...xs) - Math.min(...xs) + 1, h = Math.max(...ys) - Math.min(...ys) + 1;
    return w * h + Math.abs(w - h);
  };
  const [gridX, gridY] = [...candidates.values()].sort((a, b) => score(a) - score(b))[0];
  return { gridX, gridY };
}

/** Hand editing updates the same planning contract consumed by scene generation. */
export function syncCreatorManualBlueprint(before: Scenario, after: Scenario): Scenario {
  if (!after.creativeBrief) return after;
  const regions = after.mapRegions || [], spaces = after.mapSpaces || [];
  const regionChanged = !same(before.mapRegions, after.mapRegions) || !same(before.mapSpaces, after.mapSpaces);
  const locationsChanged = !same(before.presetLocations, after.presetLocations) || !same(before.mapPortals, after.mapPortals);
  const overviewChanged = !same(
    [before.title, before.systemPrompt, before.creativeBrief?.wish, before.creativeBrief?.planText,
      before.creativeBrief?.worldSpaceStructure, before.creativeBrief?.worldCharacterStructure],
    [after.title, after.systemPrompt, after.creativeBrief.wish, after.creativeBrief.planText,
      after.creativeBrief.worldSpaceStructure, after.creativeBrief.worldCharacterStructure],
  );
  if (!regionChanged && !locationsChanged && !overviewChanged) return after;
  const oldRegions = new Map((before.mapRegions || []).map(r => [r.id, r]));
  const changedRegions = regions.filter(r => overviewChanged || !same(oldRegions.get(r.id), r)
    || !same(before.mapSpaces?.find(s => s.id === r.mapSpaceId), spaces.find(s => s.id === r.mapSpaceId))).map(r => r.id);
  const oldLocations = new Map((before.presetLocations || []).map(l => [l.id, l]));
  const changedLocations = (after.presetLocations || []).filter(l =>
    changedRegions.includes(l.regionId || "") || !same(oldLocations.get(l.id), l)).map(l => l.id);
  changedLocations.push(...findCreatorConnectionChangeLocationIds(
    before.presetLocations || [], after.presetLocations || [], before.mapPortals, after.mapPortals));
  const brief = { ...after.creativeBrief };
  if (regionChanged && !after.presetLocations?.length && brief.worldDesign?.planningMode === "connected") {
    const pairKey = (a: string, b: string) => JSON.stringify([a, b].sort());
    const previous = new Map((brief.worldDesignPassages || []).map(p => [pairKey(p.sourceRegionId, p.targetRegionId), p]));
    const used = new Set((brief.worldDesignPassages || []).map(p => p.id));
    brief.worldDesignPassages = buildPlanningRegionRelations(regions).map(({ from, to }) => {
      const old = previous.get(pairKey(from.id, to.id));
      if (old) return old;
      let index = 1;
      while (used.has(`manual_passage_${index}`)) index++;
      const id = `manual_passage_${index}`;
      used.add(id);
      return { id, sourceRegionId: from.id, targetRegionId: to.id };
    });
    if (brief.regionCatalog) brief.regionCatalog = {
      ...brief.regionCatalog, inputHash: "", mapDraft: undefined, mapSpaces: spaces,
      regions: regions.map(r => ({
        id: r.id, name: r.name, scope: r.description || "", mapSpaceId: r.mapSpaceId!,
        plannedLocationCount: r.plannedLocationCount, plannedSceneNames: r.plannedSceneNames, sceneFunctions: r.sceneFunctions,
      })),
    };
  }
  // Interrupted generation drafts are invalid after changing their inputs; completed assets remain.
  brief.worldDesignConnectedDraft = undefined;
  brief.worldDesignConnectionDraft = undefined;
  brief.worldEditPendingVisuals = {
    regionIds: [...new Set([...(brief.worldEditPendingVisuals?.regionIds || []), ...changedRegions])],
    locationIds: [...new Set([...(brief.worldEditPendingVisuals?.locationIds || []), ...changedLocations])],
  };
  return normalizeCreatorPendingVisuals({ ...after, creativeBrief: brief });
}
