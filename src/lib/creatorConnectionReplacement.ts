import type { Scenario, ScenarioMapPortalBlueprint, ScenarioPresetLocation } from "../types/game";
import { assignCreatorSceneGenerationModes, creatorSceneModeOptions, validateCreatorLocationGraph } from "./creatorWorldPlan";
import { findCreatorConnectionChangeLocationIds } from "./creatorLocationEditing";
import { collectCreatorRegionalSceneLinks } from "./creatorRegionalScenePlanning";

function connectionEdges(scenario: Scenario) {
  const names = new Map((scenario.presetLocations || []).map(location => [location.id, location.name]));
  const edges = new Map<string, string>();
  const add = (a: string, b: string) => {
    const [left, right] = [a, b].sort();
    edges.set(JSON.stringify([left, right]), `${names.get(left) || left} ↔ ${names.get(right) || right}`);
  };
  for (const location of scenario.presetLocations || []) {
    for (const target of location.connections || []) add(location.id, target);
  }
  for (const portal of scenario.mapPortals || []) add(portal.sourceLocationId, portal.targetLocationId);
  return edges;
}

export function prepareCreatorConnectionReplacement(source: Scenario, result: {
  locations: ScenarioPresetLocation[];
  mapPortals?: ScenarioMapPortalBlueprint[];
}) {
  const originals = source.presetLocations || [];
  const byId = new Map(result.locations.map(location => [location.id, location]));
  if (result.locations.length !== originals.length || byId.size !== originals.length
    || originals.some(location => !byId.has(location.id)
      || byId.get(location.id)!.regionId !== location.regionId)) {
    throw new Error("重连结果改变了场景名单或所属区域，原工程未改变。");
  }
  const locations = originals.map(location => {
    const connections = byId.get(location.id)!.connections;
    if (!Array.isArray(connections) || connections.some(id => id === location.id || !byId.has(id))) {
      throw new Error("重连结果包含无效场景引用，原工程未改变。");
    }
    return { ...location, connections: [...new Set(connections)] };
  });
  const portals = result.mapPortals || [];
  if (portals.some(portal => !byId.has(portal.sourceLocationId) || !byId.has(portal.targetLocationId)
    || portal.sourceLocationId === portal.targetLocationId)) {
    throw new Error("重连结果包含无效跨层入口，原工程未改变。");
  }
  const issues = validateCreatorLocationGraph(source.mapRegions || [], locations, portals);
  if (issues.length) throw new Error(`连接未通过验收：${issues.join("；")}`);
  const changed = new Set(findCreatorConnectionChangeLocationIds(originals, locations, source.mapPortals || [], portals));
  const modeOptions = creatorSceneModeOptions(source);
  const previousModes = new Map(assignCreatorSceneGenerationModes(originals, source.mapPortals || [], modeOptions)
    .map(location => [location.id, location.generationMode]));
  const planned = assignCreatorSceneGenerationModes(locations, portals, modeOptions);
  for (const location of planned) {
    if (previousModes.get(location.id) !== location.generationMode) changed.add(location.id);
  }
  for (const location of planned) {
    if (location.generationMode === "connector" && (location.connections || []).some(id => changed.has(id))) {
      changed.add(location.id);
    }
  }
  const pending = source.creativeBrief?.worldEditPendingVisuals;
  const scenario: Scenario = {
    ...source,
    presetLocations: planned.map(location => changed.has(location.id) ? {
      ...location,
      previousImagePromptHint: location.imagePromptHint || location.previousImagePromptHint,
      imagePromptHint: "",
    } : { ...originals.find(original => original.id === location.id)!, connections: location.connections }),
    mapPortals: portals,
    creativeBrief: {
      ...source.creativeBrief,
      worldDesignSceneLinks: collectCreatorRegionalSceneLinks(locations, portals),
      worldDesignConnectionDraft: undefined,
      ...(changed.size ? {
        creatorDraft: true,
        worldEditPendingVisuals: {
          regionIds: pending?.regionIds || [],
          locationIds: [...new Set([...(pending?.locationIds || []), ...changed])],
        },
      } : {}),
    },
  };
  const before = connectionEdges(source);
  const after = connectionEdges(scenario);
  return {
    scenario,
    beforeCount: before.size,
    afterCount: after.size,
    added: [...after].filter(([key]) => !before.has(key)).map(([, label]) => label),
    removed: [...before].filter(([key]) => !after.has(key)).map(([, label]) => label),
    affectedCount: changed.size,
  };
}
