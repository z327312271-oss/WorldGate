import type { Scenario, ScenarioMapPortalBlueprint, ScenarioPresetLocation, SceneImageVariant } from "../../types/game";
import { buildCreatorConnectionSignature, buildCreatorVisualPromptSignature, normalizeCreatorVisualPrompt } from "./openingUtils";

export function getLocationConnections(
  location: ScenarioPresetLocation,
  locations: ScenarioPresetLocation[],
  mapPortals: ScenarioMapPortalBlueprint[] = [],
) {
  const ids = new Set(location.connections || []);
  for (const candidate of locations) {
    if (candidate.connections?.includes(location.id)) ids.add(candidate.id);
  }
  for (const portal of mapPortals) {
    if (portal.sourceLocationId === location.id) ids.add(portal.targetLocationId);
    if (portal.targetLocationId === location.id) ids.add(portal.sourceLocationId);
  }
  ids.delete(location.id);
  return Array.from(ids);
}


export function indexCreatorDestinations(scenario: Scenario) {
  const locations = scenario.presetLocations || [];
  const locationById = new Map(locations.map(location => [location.id, location]));
  const incoming = new Map<string, string[]>();
  const add = (from: string, to: string) => {
    const list = incoming.get(from);
    if (list) list.push(to);
    else incoming.set(from, [to]);
  };
  // Match getLocationConnections: explicit exits, reverse exits, then portal order.
  for (const location of locations) {
    for (const target of location.connections || []) add(target, location.id);
  }
  for (const portal of scenario.mapPortals || []) {
    add(portal.sourceLocationId, portal.targetLocationId);
    add(portal.targetLocationId, portal.sourceLocationId);
  }
  return (location: ScenarioPresetLocation) => {
    const ids = new Set([...(location.connections || []), ...(incoming.get(location.id) || [])]);
    ids.delete(location.id);
    return Array.from(ids, id => locationById.get(id)).filter((item): item is ScenarioPresetLocation => Boolean(item));
  };
}

export function creatorLocationDestinations(
  scenario: Scenario,
  location: ScenarioPresetLocation,
) {
  const locations = scenario.presetLocations || [];
  const locationById = new Map(locations.map((item) => [item.id, item]));
  return getLocationConnections(location, locations, scenario.mapPortals || [])
    .map((locationId) => locationById.get(locationId))
    .filter(Boolean) as ScenarioPresetLocation[];
}


export function readCreatorNeighborNamesFromPrompt(prompt: unknown) {
  const text = String(prompt || "");
  const start = text.indexOf("这个场景可以到达：");
  if (start < 0) return null;
  const section = text.slice(start).split("请为到达这些相邻地点自然地设计入口。")[0];
  return section
    .split("\n")
    .map((line) => line.trim().match(/^-\s*([^：:\n]+)(?:[：:]|$)/u)?.[1]?.trim() || "")
    .filter(Boolean)
    .sort();
}


export function creatorSceneImageMatchesConnections(
  image: SceneImageVariant,
  destinations: ScenarioPresetLocation[],
  expectedImagePromptHint?: unknown,
  imageVariants: SceneImageVariant[] = [],
) {
  // Legacy character cleanups retain the panorama through sourceImageId, not prompt text.
  let source = image;
  const visited = new Set<string>();
  while (
    source.id.startsWith("character_clean_background_")
    && source.sourceImageId
    && (typeof image.creatorConnectionSignature !== "string"
      || typeof image.creatorVisualPromptSignature !== "string")
  ) {
    if (visited.has(source.id)) return false;
    visited.add(source.id);
    const parent = imageVariants.find((variant) => variant.id === source.sourceImageId);
    if (!parent?.url || parent.error || parent.transient
      || (source.ownerSceneId && parent.ownerSceneId && source.ownerSceneId !== parent.ownerSceneId)) {
      return false;
    }
    image = {
      ...image,
      prompt: parent.prompt,
      creatorConnectionSignature: image.creatorConnectionSignature ?? parent.creatorConnectionSignature,
      creatorVisualPromptSignature: image.creatorVisualPromptSignature ?? parent.creatorVisualPromptSignature,
    };
    source = parent;
  }
  const expectedSignature = buildCreatorConnectionSignature(destinations);
  if (typeof image.creatorConnectionSignature === "string") {
    if (image.creatorConnectionSignature !== expectedSignature) return false;
  } else {
    const recordedNames = readCreatorNeighborNamesFromPrompt(image.prompt);
    if (recordedNames !== null) {
      const expectedNames = destinations.map((destination) => destination.name.trim()).filter(Boolean).sort();
      if (
        recordedNames.length !== expectedNames.length
        || !recordedNames.every((name, index) => name === expectedNames[index])
      ) return false;
    }
  }

  const expectedPrompt = normalizeCreatorVisualPrompt(expectedImagePromptHint);
  if (!expectedPrompt) return true;
  const expectedVisualSignature = buildCreatorVisualPromptSignature(
    expectedImagePromptHint,
    destinations,
  );
  if (typeof image.creatorVisualPromptSignature === "string") {
    return image.creatorVisualPromptSignature === expectedVisualSignature;
  }
  return normalizeCreatorVisualPrompt(image.prompt).includes(expectedPrompt);
}
