import type {
  IllustratedRegionMapMarker, IllustratedRegionMapTile, MapPortal, Scenario,
  SceneMapEdge, SceneMapNode, SceneSnapshot,
} from "../types/game";
import { ROOT_MAP_SPACE_ID } from "./worldExtensions";

export type MapPlaceStatus = "current" | "visited" | "unvisited" | "preset" | "generating" | "failed";
export type IllustratedMapPlace = {
  id: string;
  sceneId?: string;
  locationId?: string;
  name: string;
  regionId: string;
  regionName: string;
  spaceId: string;
  status: MapPlaceStatus;
};
export type IllustratedMapConnection = {
  id: string;
  from: string;
  to: string;
  planned: boolean;
};
export type IllustratedMapConnections = {
  places: IllustratedMapPlace[];
  links: IllustratedMapConnection[];
};

export function illustratedMapPlaceId(tile: Pick<IllustratedRegionMapTile, "regionId">, marker: IllustratedRegionMapMarker, index: number) {
  return marker.sceneId || `${tile.regionId}:${marker.id || index}`;
}

export function canVisitMapPlace(place?: IllustratedMapPlace) {
  return Boolean(place?.sceneId && (place.status === "visited" || place.status === "unvisited"));
}

export const mapPlaceStatusLabels: Record<MapPlaceStatus, string> = {
  current: "当前位置", visited: "已到访", unvisited: "未到访", preset: "尚未生成", generating: "准备中", failed: "准备失败",
};

export function buildIllustratedMapConnections(input: {
  tiles: IllustratedRegionMapTile[];
  scenes: SceneSnapshot[];
  nodes: SceneMapNode[];
  locations: NonNullable<Scenario["presetLocations"]>;
  edges: SceneMapEdge[];
  portals: MapPortal[];
  currentSceneId: string;
  firstSceneId?: string;
  pending: ReadonlyMap<string, "generating" | "failed">;
}): IllustratedMapConnections {
  const scenes = new Map(input.scenes.map((scene) => [scene.id, scene]));
  const nodes = new Map(input.nodes.map((node) => [node.sceneId, node]));
  const places: IllustratedMapPlace[] = [];
  const byScene = new Map<string, IllustratedMapPlace>();
  const byLocation = new Map<string, IllustratedMapPlace>();
  const normalize = (value: string) => value.trim().replace(/\s+/g, "").toLowerCase();
  // Ambiguous labels must not resolve unless the marker has an explicit ID.
  type Location = typeof input.locations[number];
  const regions = new Map<string, { ids: Map<string, Location>; names: Map<string, Location | null> }>();
  const worldNames = new Map<string, Location | null>();
  for (const location of input.locations) {
    let region = regions.get(location.regionId);
    if (!region) {
      region = { ids: new Map(), names: new Map() };
      regions.set(location.regionId, region);
    }
    if (!region.ids.has(location.id)) region.ids.set(location.id, location);
    const key = normalize(location.name);
    region.names.set(key, region.names.has(key) ? null : location);
    worldNames.set(key, worldNames.has(key) ? null : location);
  }
  for (const tile of input.tiles.filter((tile) => !tile.hidden)) {
    tile.markers.forEach((marker, index) => {
      const scene = marker.sceneId ? scenes.get(marker.sceneId) : undefined;
      const locationId = String(scene?.state?.flags?.presetLocationId || "");
      const region = regions.get(tile.regionId);
      const location = region?.ids.get(locationId) || region?.ids.get(marker.id)
        || region?.names.get(normalize(marker.label));
      const node = scene ? nodes.get(scene.id) : undefined;
      const status: MapPlaceStatus = scene?.id === input.currentSceneId ? "current"
        : (marker.sceneId && input.pending.get(marker.sceneId)) || (!scene ? "preset"
          : node?.visitState === "visited" || (!node?.visitState && ((node?.visits || 0) > 1 || scene.id === input.firstSceneId)) ? "visited" : "unvisited");
      const place: IllustratedMapPlace = {
        id: illustratedMapPlaceId(tile, marker, index), sceneId: scene?.id, locationId: location?.id,
        name: marker.label, regionId: tile.regionId, regionName: tile.name,
        spaceId: tile.mapSpaceId || ROOT_MAP_SPACE_ID, status,
      };
      places.push(place);
      if (place.sceneId) byScene.set(place.sceneId, place);
      if (place.locationId) byLocation.set(place.locationId, place);
    });
  }
  const links = new Map<string, IllustratedMapConnection>();
  const add = (from: IllustratedMapPlace | undefined, to: IllustratedMapPlace | undefined, planned: boolean) => {
    if (!from || !to || from.id === to.id) return;
    const pair = [from.id, to.id].sort(), id = JSON.stringify(pair);
    const existing = links.get(id);
    if (!existing || (existing.planned && !planned)) links.set(id, { id, from: pair[0], to: pair[1], planned });
  };
  for (const location of input.locations) {
    for (const destination of location.connections || []) {
      const byId = byLocation.get(destination);
      const named = byId ? undefined : worldNames.get(normalize(destination));
      add(byLocation.get(location.id), byId || (named ? byLocation.get(named.id) : undefined), true);
    }
  }
  for (const edge of input.edges) add(byScene.get(edge.fromSceneId), byScene.get(edge.toSceneId), false);
  for (const portal of input.portals) add(byScene.get(portal.sourceSceneId), byScene.get(portal.targetSceneId), false);
  return { places, links: [...links.values()] };
}

export function illustratedMapExits(graph: IllustratedMapConnections | undefined, spaceId: string, regionId: string, selectedId = "") {
  if (!graph) return [];
  const places = new Map(graph.places.map((place) => [place.id, place]));
  return graph.links.flatMap((link) => {
    const a = places.get(link.from), b = places.get(link.to);
    if (!a || !b) return [];
    const inside = (place: IllustratedMapPlace) => place.spaceId === spaceId && (!regionId || place.regionId === regionId);
    if (inside(a) === inside(b)) return [];
    const [from, to] = inside(a) ? [a, b] : [b, a];
    if (selectedId && from.id !== selectedId) return [];
    return [{ link, from, to }];
  }).sort((a, b) => a.to.regionName.localeCompare(b.to.regionName, "zh-CN"));
}

export function mapConnectionExitUV(from: [number, number], to: [number, number], rect: [number, number, number, number]) {
  const [x, y, width, height] = rect, dx = to[0] - from[0], dy = to[1] - from[1];
  let t = 1;
  if (dx > 0) t = Math.min(t, (x + width - from[0]) / dx);
  else if (dx < 0) t = Math.min(t, (x - from[0]) / dx);
  if (dy > 0) t = Math.min(t, (y + height - from[1]) / dy);
  else if (dy < 0) t = Math.min(t, (y - from[1]) / dy);
  t = Math.max(0, t);
  return [from[0] + dx * t, from[1] + dy * t] as [number, number];
}
