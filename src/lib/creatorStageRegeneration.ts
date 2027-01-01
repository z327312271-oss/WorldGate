import type { Scenario, ScenarioMapPortalBlueprint, ScenarioPresetLocation } from "../types/game";
import { validateCreatorLocationGraph } from "./creatorWorldPlan";
import { collectCreatorRegionalSceneLinks } from "./creatorRegionalScenePlanning";
import { CREATOR_DEFAULT_CONNECTED_SCENE_STRATEGY } from "../../shared/creatorConnectionPolicy";

// Keep names as input, not the old prose/edges that this operation replaces.
export function sceneRedesignInput(source: Scenario): Scenario {
  return {
    ...source, presetLocations: [], mapPortals: [],
    mapRegions: (source.mapRegions || []).map(region => ({
      ...region,
      plannedSceneNames: [...new Set([...(region.plannedSceneNames || []),
        ...(source.presetLocations || []).filter(l => l.regionId === region.id).map(l => l.name)])],
    })),
    creativeBrief: { ...source.creativeBrief, worldDesignConnectedStrategy: CREATOR_DEFAULT_CONNECTED_SCENE_STRATEGY, worldDesignConnectedDraft: undefined,
      worldDesignConnectionDraft: undefined, worldDesignSceneLinks: undefined },
  };
}

export function prepareSceneRedesign(source: Scenario, generated: {
  locations: ScenarioPresetLocation[]; mapPortals: ScenarioMapPortalBlueprint[];
}): Scenario {
  const originals = source.presetLocations || [];
  const key = (l: ScenarioPresetLocation) => JSON.stringify([l.regionId, l.name.trim()]);
  const old = new Map(originals.map(l => [key(l), l]));
  const fresh = new Map(generated.locations.map(l => [key(l), l]));
  if (old.size !== originals.length || fresh.size !== generated.locations.length
    || originals.some(l => !fresh.has(key(l)))) {
    throw new Error("候选删除、改名或重复了已有场景，未替换原工程。");
  }
  const ids = new Map(generated.locations.map(l => [l.id, old.get(key(l))?.id || l.id]));
  if (ids.size !== generated.locations.length || new Set(ids.values()).size !== ids.size) {
    throw new Error("候选场景编号冲突，未替换原工程。");
  }
  const mapId = (id: string) => {
    const mapped = ids.get(id);
    if (!mapped) throw new Error("候选包含不存在的场景引用。");
    return mapped;
  };
  const locations = generated.locations.map(l => {
    const previous = old.get(key(l));
    return {
      ...previous, ...l, id: mapId(l.id), connections: (l.connections || []).map(mapId),
      openingMode: previous?.openingMode || l.openingMode,
      openingPriority: previous?.openingPriority || l.openingPriority,
      role: previous?.role === "start" ? previous.role : l.role,
      // A full redesign replaces the old visual plan, including archived prompt context.
      previousImagePromptHint: undefined,
      imagePromptHint: "",
    };
  });
  const mapPortals = generated.mapPortals.map(p => ({
    ...p, sourceLocationId: mapId(p.sourceLocationId), targetLocationId: mapId(p.targetLocationId),
  }));
  const issues = validateCreatorLocationGraph(source.mapRegions || [], locations, mapPortals);
  if (issues.length) throw new Error(issues.join("；"));
  return {
    ...source, presetLocations: locations, mapPortals,
    creativeBrief: {
      ...source.creativeBrief, creatorDraft: true,
      worldDesignConnectedStrategy: CREATOR_DEFAULT_CONNECTED_SCENE_STRATEGY,
      worldDesignConnectedDraft: undefined, worldDesignConnectionDraft: undefined,
      worldDesignSceneLinks: collectCreatorRegionalSceneLinks(locations, mapPortals),
      worldEditPendingVisuals: {
        regionIds: source.creativeBrief?.worldEditPendingVisuals?.regionIds || [],
        locationIds: locations.map(l => l.id),
      },
      worldDesign: { wish: source.creativeBrief?.wish || "", phase: "complete", planningMode: "connected" },
    },
  };
}
