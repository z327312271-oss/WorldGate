import type {
  Scenario,
  ScenarioMapPortalBlueprint,
  ScenarioPresetLocation,
} from "../types/game";
import { regionParentIds, setRegionParentIds } from "../../shared/regionEntrances";

export type CreatorLocationEditDraft = {
  name: string;
  description: string;
  imagePromptHint: string;
  connectionCandidateRegionIds?: string[];
  lightMode?: "world" | "fixed";
  fixedLight?: string;
};

export function findCreatorConnectionChangeLocationIds(
  previousLocations: ScenarioPresetLocation[],
  nextLocations: ScenarioPresetLocation[],
  previousPortals: ScenarioMapPortalBlueprint[] = [],
  nextPortals: ScenarioMapPortalBlueprint[] = [],
) {
  const buildConnections = (
    locations: ScenarioPresetLocation[],
    portals: ScenarioMapPortalBlueprint[],
  ) => {
    const ids = new Set(locations.map((location) => location.id));
    const connections = new Map(locations.map((location) => [location.id, new Set<string>()]));
    const connect = (leftId: string, rightId: string) => {
      if (!ids.has(leftId) || !ids.has(rightId) || leftId === rightId) return;
      connections.get(leftId)?.add(rightId);
      connections.get(rightId)?.add(leftId);
    };
    locations.forEach((location) =>
      (location.connections || []).forEach((targetId) => connect(location.id, targetId)),
    );
    portals.forEach((portal) => connect(portal.sourceLocationId, portal.targetLocationId));
    return connections;
  };
  const previous = buildConnections(previousLocations, previousPortals);
  const next = buildConnections(nextLocations, nextPortals);
  const allIds = new Set([...previous.keys(), ...next.keys()]);
  return [...allIds].filter((locationId) => {
    const before = [...(previous.get(locationId) || [])].sort();
    const after = [...(next.get(locationId) || [])].sort();
    return before.length !== after.length || before.some((targetId, index) => targetId !== after[index]);
  });
}

function slug(value: string) {
  return value
    .trim()
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 42) || "location";
}

export function createCreatorLocationId(
  locations: ScenarioPresetLocation[],
  regionId: string,
  name: string,
) {
  const used = new Set(locations.map((location) => location.id));
  const base = `creator_${slug(regionId)}_${slug(name)}`;
  let id = base;
  let index = 2;
  while (used.has(id)) id = `${base}_${index++}`;
  return id;
}

export function createCreatorLocation(
  locations: ScenarioPresetLocation[],
  regionId: string,
  draft: CreatorLocationEditDraft,
): ScenarioPresetLocation {
  const name = draft.name.trim();
  const index = locations.filter((location) => location.regionId === regionId).length;
  return {
    id: createCreatorLocationId(locations, regionId, name),
    name,
    description: draft.description.trim(),
    regionId,
    role: index === 0 ? "start" : "other",
    connectionRole: "ordinary",
    x: index * 1.4,
    y: (index % 2) * 1.5,
    z: 0,
    markerX: 0.2 + (index % 3) * 0.3,
    markerY: 0.25 + (Math.floor(index / 3) % 3) * 0.28,
    connections: [],
    openingMode: "auto",
    openingPriority: "optional",
    generationMode: "text",
    imagePromptHint: draft.imagePromptHint.trim(),
    connectionCandidateRegionIds: Array.isArray(draft.connectionCandidateRegionIds)
      ? [...new Set(draft.connectionCandidateRegionIds.filter(Boolean))].slice(0, 4)
      : undefined,
  };
}

export function duplicateCreatorLocation(
  locations: ScenarioPresetLocation[],
  source: ScenarioPresetLocation,
): ScenarioPresetLocation {
  const name = `${source.name}副本`;
  return {
    ...source,
    id: createCreatorLocationId(locations, source.regionId || "region", name),
    name,
    role: source.role === "start" ? "other" : source.role,
    connections: [],
    generationMode: "text",
    imagePromptHint: "",
    previousImagePromptHint: undefined,
    visualFacts: undefined,
    characterProfileId: undefined,
  };
}

function invalidateOpeningSceneLocations(
  openingScenes: Scenario["openingScenes"],
  affectedIds: Set<string>,
  affectedRegionIds: Set<string>,
): NonNullable<Scenario["openingScenes"]> {
  return (openingScenes || []).flatMap((opening) => {
    const allScenes = [opening.scene, ...(opening.scenes || [])];
    const keptScenes = allScenes.filter(
      (scene) => !affectedIds.has(String(scene.state?.flags?.presetLocationId || "")),
    );
    if (!keptScenes.length) return [];
    const keptSceneIds = new Set(keptScenes.map((scene) => scene.id));
    const removedSceneIds = new Set(
      allScenes.filter((scene) => !keptSceneIds.has(scene.id)).map((scene) => scene.id),
    );
    const cleanScene = (scene: (typeof keptScenes)[number]) => ({
      ...scene,
      hotspots: (scene.hotspots || []).filter((hotspot) =>
        !hotspot.targetSceneId || keptSceneIds.has(hotspot.targetSceneId),
      ),
    });
    const scenes = keptScenes.map(cleanScene);
    const worldCharacters = Object.fromEntries(
      Object.entries(opening.worldCharacters || {}).map(([id, character]) => {
        const actions = (character.schedule?.actions || []).filter(
          (action) => !removedSceneIds.has(action.sceneId),
        );
        const actionIds = new Set(actions.map((action) => action.id));
        return [id, {
          ...character,
          currentSceneId: removedSceneIds.has(String(character.currentSceneId || ""))
            ? null
            : character.currentSceneId,
          homeSceneId: removedSceneIds.has(String(character.homeSceneId || ""))
            ? null
            : character.homeSceneId,
          schedule: character.schedule
            ? {
                ...character.schedule,
                actions,
                blocks: character.schedule.blocks.map((block) => ({
                  ...block,
                  candidates: block.candidates.filter((candidate) => actionIds.has(candidate.actionId)),
                })),
                lastActionId: actionIds.has(String(character.schedule.lastActionId || ""))
                  ? character.schedule.lastActionId
                  : undefined,
              }
            : character.schedule,
        }];
      }),
    );
    const worldExtensions = opening.worldExtensions
      ? {
          ...opening.worldExtensions,
          illustratedRegionMaps: (opening.worldExtensions.illustratedRegionMaps || []).filter(
            (tile) => !affectedRegionIds.has(tile.regionId),
          ),
          mapPortals: (opening.worldExtensions.mapPortals || []).filter(
            (portal) => keptSceneIds.has(portal.sourceSceneId) && keptSceneIds.has(portal.targetSceneId),
          ),
        }
      : opening.worldExtensions;
    return [{
      ...opening,
      scene: scenes[0],
      scenes: scenes.slice(1),
      mapNodes: (opening.mapNodes || []).filter((node) => keptSceneIds.has(node.sceneId)),
      mapEdges: (opening.mapEdges || []).filter(
        (edge) => keptSceneIds.has(edge.fromSceneId) && keptSceneIds.has(edge.toSceneId),
      ),
      worldCharacters,
      worldExtensions,
    }];
  }) as NonNullable<Scenario["openingScenes"]>;
}

function cleanRosterReferences(scenario: Scenario, removedIds: Set<string>) {
  const roster = scenario.creativeBrief?.characterRoster;
  if (!roster?.length) return scenario.creativeBrief;
  return {
    ...scenario.creativeBrief,
    characterRoster: roster.map((entry) => ({
      ...entry,
      ...(entry.visitActionsByLocationId && {
        visitActionsByLocationId: Object.fromEntries(
          Object.entries(entry.visitActionsByLocationId).filter(([id]) => !removedIds.has(id)),
        ),
      }),
      primaryLocationId: removedIds.has(String(entry.primaryLocationId || ""))
        ? undefined
        : entry.primaryLocationId,
      frequentLocationIds: (entry.frequentLocationIds || []).filter(
        (locationId) => !removedIds.has(String(locationId)),
      ),
      activityLocationWeights: Object.fromEntries(
        Object.entries(entry.activityLocationWeights || {}).filter(
          ([locationId]) => !removedIds.has(locationId),
        ),
      ),
    })),
  };
}

function cleanCharacterProfileReferences(scenario: Scenario, removedIds: Set<string>) {
  return (scenario.characterProfiles || []).map((profile) => ({
    ...profile,
    activityLocations: (profile.activityLocations || []).filter(
      (location) => !removedIds.has(String(location.locationKey || "")),
    ),
    coreSchedule: (profile.coreSchedule || []).filter(
      (entry) => !removedIds.has(entry.locationId),
    ),
  }));
}

function regionIdsForLocations(scenario: Scenario, locationIds: Set<string>) {
  return new Set(
    (scenario.presetLocations || [])
      .filter((location) => locationIds.has(location.id) && location.regionId)
      .map((location) => location.regionId as string),
  );
}

export function invalidateCreatorLocationAssets(
  scenario: Scenario,
  affectedLocationIds: string[],
): Scenario {
  // Kept as a compatibility shim for older callers. Editing or saving a
  // creator step must never delete already generated scenes or maps.
  void affectedLocationIds;
  return scenario;
}

export function updateCreatorLocation(
  scenario: Scenario,
  locationId: string,
  draft: CreatorLocationEditDraft,
) {
  const current = scenario.presetLocations || [];
  const target = current.find((location) => location.id === locationId);
  if (!target) return { scenario, affectedLocationIds: [] as string[] };
  const candidateRegionIds = Array.isArray(draft.connectionCandidateRegionIds)
    ? [...new Set(draft.connectionCandidateRegionIds.filter(Boolean))].slice(0, 4)
    : undefined;
  const previousCandidates = [...new Set(target.connectionCandidateRegionIds || [])].sort();
  const nextCandidates = [...(candidateRegionIds || [])].sort();
  const connectionContextChanged = draft.name.trim() !== target.name.trim()
    || draft.description.trim() !== (target.description || "").trim()
    || JSON.stringify(previousCandidates) !== JSON.stringify(nextCandidates);
  const neighbors = current
    .filter((location) =>
      location.id !== locationId &&
      ((target.connections || []).includes(location.id) || (location.connections || []).includes(locationId)),
    )
    .map((location) => location.id);
  const nextLocations = current.map((location) =>
    location.id === locationId
      ? {
          ...location,
          name: draft.name.trim(),
          description: draft.description.trim(),
          imagePromptHint: draft.imagePromptHint.trim(),
          previousImagePromptHint: draft.imagePromptHint.trim() !== (location.imagePromptHint || "").trim()
            ? undefined : location.previousImagePromptHint,
          // Keep previously generated visual facts and scene assets. A later
          // explicit regeneration can replace them after the author reviews
          // the edited location text.
          visualFacts: location.visualFacts,
          connectionCandidateRegionIds: candidateRegionIds,
          ...("lightMode" in draft
            ? {
                lightMode: draft.lightMode,
                fixedLight: draft.lightMode === "fixed" ? (draft.fixedLight || "").trim().slice(0, 300) || undefined : undefined,
              }
            : {}),
        }
      : location,
  );
  // Prompt-only edits invalidate the image signature, not the confirmed routes.
  const affected = new Set(connectionContextChanged ? [locationId, ...neighbors] : []);
  return {
    scenario: {
      ...scenario,
      presetLocations: nextLocations,
    },
    affectedLocationIds: [...affected],
  };
}

export function addCreatorLocation(
  scenario: Scenario,
  regionId: string,
  draft: CreatorLocationEditDraft,
) {
  const locations = scenario.presetLocations || [];
  const location = createCreatorLocation(locations, regionId, draft);
  return {
    scenario: {
      ...scenario,
      presetLocations: [...locations, location],
    },
    location,
    affectedLocationIds: [location.id],
  };
}

export function duplicateCreatorLocationInScenario(
  scenario: Scenario,
  locationId: string,
) {
  const locations = scenario.presetLocations || [];
  const source = locations.find((location) => location.id === locationId);
  if (!source) return { scenario, location: null, affectedLocationIds: [] as string[] };
  const location = duplicateCreatorLocation(locations, source);
  return {
    scenario: {
      ...scenario,
      presetLocations: [...locations, location],
    },
    location,
    affectedLocationIds: [location.id],
  };
}

export function removeCreatorLocation(scenario: Scenario, locationId: string) {
  const locations = scenario.presetLocations || [];
  const target = locations.find((location) => location.id === locationId);
  if (!target) return { scenario, affectedLocationIds: [] as string[] };
  const affected = new Set([
    locationId,
    ...locations
      .filter((location) =>
        (location.connections || []).includes(locationId) ||
        (target.connections || []).includes(location.id),
      )
      .map((location) => location.id),
  ]);
  const nextLocations = locations
    .filter((location) => location.id !== locationId)
    .map((location) => ({
      ...location,
      connections: (location.connections || []).filter((targetId) => targetId !== locationId),
    }));
  const nextPortals = (scenario.mapPortals || []).filter(
    (portal: ScenarioMapPortalBlueprint) =>
      portal.sourceLocationId !== locationId && portal.targetLocationId !== locationId,
  );
  const nextSpaces = (scenario.mapSpaces || []).map((space) =>
    space.parentLocationId === locationId ? { ...space, parentLocationId: undefined } : space,
  );
  const removed = new Set([locationId]);
  const affectedRegionIds = regionIdsForLocations(scenario, affected);
  return {
    scenario: {
      ...scenario,
      presetLocations: nextLocations,
      mapPortals: nextPortals,
      mapSpaces: nextSpaces,
      // Neighbors need their routes refreshed, but their existing scenes and
      // images must survive deletion of the target location.
      openingScenes: invalidateOpeningSceneLocations(scenario.openingScenes, removed, affectedRegionIds),
      creativeBrief: cleanRosterReferences(scenario, removed),
      characterProfiles: cleanCharacterProfileReferences(scenario, removed),
    },
    affectedLocationIds: [...affected],
  };
}

export function removeCreatorMapContent(
  scenario: Scenario,
  regionIds: Set<string>,
  locationIds: Set<string>,
  spaceIds: Set<string>,
) {
  let next = scenario;
  const affected = new Set<string>();
  for (const id of locationIds) {
    const result = removeCreatorLocation(next, id);
    next = result.scenario;
    result.affectedLocationIds.forEach((locationId) => affected.add(locationId));
  }
  const keepTile = (tile: { regionId: string }) => !regionIds.has(tile.regionId);
  return {
    scenario: {
      ...next,
      mapRegions: next.mapRegions?.filter((region) => !regionIds.has(region.id)).map((region) => setRegionParentIds({
        ...region,
        connectedRegionIds: region.connectedRegionIds?.filter((id) => !regionIds.has(id)),
      }, regionParentIds(region).filter(id => !regionIds.has(id)))),
      mapSpaces: next.mapSpaces?.filter((space) => !spaceIds.has(space.id)),
      illustratedRegionMaps: next.illustratedRegionMaps?.filter(keepTile),
      openingScenes: next.openingScenes?.map((opening) => ({
        ...opening,
        worldExtensions: opening.worldExtensions ? {
          ...opening.worldExtensions,
          illustratedRegionMaps: opening.worldExtensions.illustratedRegionMaps?.filter(keepTile),
          mapSpaces: opening.worldExtensions.mapSpaces?.filter((space) => !spaceIds.has(space.id)),
          mapPortals: opening.worldExtensions.mapPortals?.filter((portal) =>
            !spaceIds.has(portal.parentSpaceId) && !spaceIds.has(portal.childSpaceId)),
        } : undefined,
      })),
      creativeBrief: next.creativeBrief ? {
        ...next.creativeBrief,
        characterRoster: next.creativeBrief.characterRoster?.map((entry) => ({
          ...entry,
          primaryRegionId: regionIds.has(entry.primaryRegionId || "") ? undefined : entry.primaryRegionId,
          frequentRegionIds: entry.frequentRegionIds?.filter((id) => !regionIds.has(id)),
        })),
      } : undefined,
    } satisfies Scenario,
    affectedLocationIds: [...affected],
  };
}
