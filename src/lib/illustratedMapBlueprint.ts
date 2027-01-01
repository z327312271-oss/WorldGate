import type {
  ScenarioMapPortalBlueprint,
  ScenarioMapRegion,
  ScenarioMapSpaceBlueprint,
  ScenarioPresetLocation,
} from "../types/game";
import { normalizeNavigationGateRule } from "./navigationGate";

export const ROOT_SCENARIO_MAP_SPACE_ID = "map_space_surface";

export function normalizeScenarioMapSpaceId(
  value: unknown,
  kind?: unknown,
  name?: unknown,
) {
  const id = String(value || "").trim();
  const normalizedKind = String(kind || "").trim();
  const normalizedName = String(name || "").trim();
  if (
    !id ||
    ["surface", "root", "map_surface", ROOT_SCENARIO_MAP_SPACE_ID].includes(id.toLowerCase()) ||
    normalizedKind === "surface" ||
    normalizedName === "地表"
  ) {
    return ROOT_SCENARIO_MAP_SPACE_ID;
  }
  return id;
}

export function normalizeScenarioMapSpaces(
  value: unknown,
): ScenarioMapSpaceBlueprint[] {
  const source = Array.isArray(value) ? value : [];
  const used = new Set<string>();
  const spaces = source
    .map((item, index) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const record = item as Record<string, unknown>;
      const rawKind = String(record.kind || "");
      const rawName = String(record.name || "").trim();
      const id = normalizeScenarioMapSpaceId(
        record.id || (index === 0 ? ROOT_SCENARIO_MAP_SPACE_ID : `map_space_${index + 1}`),
        rawKind,
        rawName,
      );
      if (!id || used.has(id)) return null;
      used.add(id);
      const kind = ["surface", "underground", "upper", "interior", "special"].includes(rawKind)
        ? rawKind as ScenarioMapSpaceBlueprint["kind"]
        : index === 0 ? "surface" : "special";
      return {
        id,
        layer: Number.isSafeInteger(record.layer) ? Number(record.layer) : undefined,
        layerName: typeof record.layerName === "string" ? record.layerName.trim() : undefined,
        name: rawName || (id === ROOT_SCENARIO_MAP_SPACE_ID ? "地表" : `地图空间 ${index + 1}`),
        kind: id === ROOT_SCENARIO_MAP_SPACE_ID ? "surface" : kind,
        parentSpaceId: record.parentSpaceId
          ? normalizeScenarioMapSpaceId(record.parentSpaceId)
          : undefined,
        parentLocationId: String(record.parentLocationId || "").trim() || undefined,
        parentRelation: ["above", "below", "inside", "outside", "special"].includes(String(record.parentRelation || ""))
          ? String(record.parentRelation) as ScenarioMapSpaceBlueprint["parentRelation"]
          : undefined,
      };
    })
    .filter(Boolean) as ScenarioMapSpaceBlueprint[];
  if (!spaces.some((space) => space.id === ROOT_SCENARIO_MAP_SPACE_ID)) {
    spaces.unshift({ id: ROOT_SCENARIO_MAP_SPACE_ID, name: "地表", kind: "surface" });
  }
  return spaces;
}

export function normalizeScenarioMapPortals(
  value: unknown,
  spaces: ScenarioMapSpaceBlueprint[],
  locations: ScenarioPresetLocation[],
): ScenarioMapPortalBlueprint[] {
  const spaceIds = new Set(spaces.map((space) => space.id));
  const locationIds = new Set(locations.map((location) => location.id));
  return (Array.isArray(value) ? value : [])
    .map((item, index) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const record = item as Record<string, unknown>;
      const parentSpaceId = normalizeScenarioMapSpaceId(record.parentSpaceId);
      const childSpaceId = normalizeScenarioMapSpaceId(record.childSpaceId);
      const sourceLocationId = String(record.sourceLocationId || "").trim();
      const targetLocationId = String(record.targetLocationId || "").trim();
      if (!spaceIds.has(parentSpaceId) || !spaceIds.has(childSpaceId)) return null;
      if (!locationIds.has(sourceLocationId) || !locationIds.has(targetLocationId)) return null;
      const rawDirection = String(record.direction || "");
      return {
        id: String(record.id || `map_portal_${index + 1}`).trim(),
        parentSpaceId,
        childSpaceId,
        sourceLocationId,
        targetLocationId,
        direction: ["up", "down", "inward", "special"].includes(rawDirection)
          ? rawDirection as ScenarioMapPortalBlueprint["direction"]
          : "inward",
        label: String(record.label || "入口").trim(),
        visibleFeature: String(record.visibleFeature || "可见入口").trim(),
        gameplayRule: normalizeNavigationGateRule(
          record.gameplayRule,
          `${String(record.id || `map_portal_${index + 1}`).trim()}_gate`,
        ) || undefined,
      };
    })
    .filter(Boolean) as ScenarioMapPortalBlueprint[];
}

export function ensureIllustratedBlueprintPlacement(
  regions: ScenarioMapRegion[],
  locations: ScenarioPresetLocation[],
  spaces: ScenarioMapSpaceBlueprint[],
) {
  const validSpaces = new Set(spaces.map((space) => space.id));
  const occupied = new Set<string>();
  const fallbackIndexBySpace = new Map<string, number>();
  const nextRegions = regions.map((region) => {
    const authoredMapSpaceId = normalizeScenarioMapSpaceId(region.mapSpaceId);
    const mapSpaceId = validSpaces.has(authoredMapSpaceId)
      ? authoredMapSpaceId
      : ROOT_SCENARIO_MAP_SPACE_ID;
    const hasAuthoredPlacement = Number.isFinite(region.gridX) && Number.isFinite(region.gridY);
    let gridX = hasAuthoredPlacement ? Math.round(region.gridX!) : 0;
    let gridY = hasAuthoredPlacement ? Math.round(region.gridY!) : 0;
    if (!hasAuthoredPlacement) {
      let fallbackIndex = fallbackIndexBySpace.get(mapSpaceId) || 0;
      do {
        const width = Math.max(2, Math.ceil(Math.sqrt(
          regions.filter((candidate) =>
            (validSpaces.has(normalizeScenarioMapSpaceId(candidate.mapSpaceId))
              ? normalizeScenarioMapSpaceId(candidate.mapSpaceId)
              : ROOT_SCENARIO_MAP_SPACE_ID) === mapSpaceId,
          ).length,
        )));
        gridX = fallbackIndex % width;
        gridY = Math.floor(fallbackIndex / width);
        fallbackIndex += 1;
        fallbackIndexBySpace.set(mapSpaceId, fallbackIndex);
      } while (occupied.has(`${mapSpaceId}:${gridX}:${gridY}`));
    }
    while (occupied.has(`${mapSpaceId}:${gridX}:${gridY}`)) gridX += 1;
    occupied.add(`${mapSpaceId}:${gridX}:${gridY}`);
    return { ...region, mapSpaceId, gridX, gridY };
  });
  const nextLocations = locations.map((location, index) => ({
    ...location,
    markerX: Number.isFinite(location.markerX)
      ? Math.max(0.08, Math.min(0.92, location.markerX!))
      : 0.2 + (index % 3) * 0.3,
    markerY: Number.isFinite(location.markerY)
      ? Math.max(0.12, Math.min(0.88, location.markerY!))
      : 0.24 + (Math.floor(index / 3) % 3) * 0.28,
  }));
  return { regions: nextRegions, locations: nextLocations };
}
