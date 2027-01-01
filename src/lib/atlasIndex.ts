import { spaceLabel } from "../../shared/worldLayers";
import type { LiveWorldEvent } from "../types/game";
import { illustratedMapPlaceId, type IllustratedMapPlace } from "./illustratedMapConnections";
import type { LayeredMapTile } from "./layeredMapTiles";

export type MapSearchCharacter = {
  id: string;
  name: string;
  aliases?: string;
  avatarUrl?: string;
  sceneId: string;
  locationKey?: string;
  locationLabel?: string;
  isFollowing?: boolean;
  stateLabel?: string;
};

type SearchHit = {
  key: string;
  kind: "character" | "place" | "region";
  title: string;
  subtitle: string;
  spaceId: string;
  layer: number;
  regionId: string;
  placeId?: string;
  studioSceneId?: string;
  avatarUrl?: string;
  isCurrent?: boolean;
  isFollowing?: boolean;
  score: number;
};

type Region = { spaceId: string; layer: number; layerTitle: string; regionId: string; regionName: string };
type Place = Region & { placeId: string; placeName: string; sceneId?: string };
type Layout = {
  space: Parameters<typeof spaceLabel>[0];
  tiles: Pick<LayeredMapTile, "name" | "regionId" | "markers">[];
};
const normalize = (label = "") => label.replace(/\s+/g, "").toLowerCase();

// Keep the original tie breaks: first connection and normalized name, last explicit ID.
export function buildAtlasIndex(layouts: Layout[], connections: Pick<IllustratedMapPlace, "id" | "locationId">[] = []) {
  const locations = new Map<string, string | undefined>();
  for (const { id, locationId } of connections) if (!locations.has(id)) locations.set(id, locationId);
  const byScene = new Map<string, Place>();
  const byLocation = new Map<string, Place>();
  const byName = new Map<string, Place>();
  const byRegion = new Map<string, Region>();
  const regions = new Map<string, Region>();
  const places = new Map<string, Place>();
  for (const { space, tiles } of layouts) {
    const layer = typeof space.layer === "number" ? space.layer : 0;
    const layerTitle = spaceLabel(space);
    for (const tile of tiles) {
      const regionId = tile.regionId;
      const regionName = (tile.name || "").trim();
      const region = { spaceId: space.id, layer, layerTitle, regionId, regionName };
      const key = `${space.id}:${regionId}`;
      if (regionName && !regions.has(key)) regions.set(key, region);
      if (regionId && regionName && !byRegion.has(regionId)) byRegion.set(regionId, region);
      tile.markers.forEach((marker, index) => {
        const placeId = illustratedMapPlaceId(tile, marker, index);
        const placeName = (marker.label || "").trim();
        const place = { ...region, placeId, placeName, sceneId: marker.sceneId };
        byScene.set(placeId, place);
        const locationId = locations.get(placeId);
        if (locationId) byLocation.set(locationId, place);
        const name = normalize(placeName);
        if (name && !byName.has(name)) byName.set(name, place);
        if (placeName && !places.has(placeId)) places.set(placeId, place);
      });
    }
  }
  return { byScene, byLocation, byName, byRegion, regions, places };
}

type Atlas = ReturnType<typeof buildAtlasIndex>;
type MappedCharacter = { ch: MapSearchCharacter; loc: Place };
function increment<K>(counts: Map<K, number>, key: K) {
  counts.set(key, (counts.get(key) || 0) + 1);
}

export function locateAtlasCharacters(atlas: Atlas | null, characters: MapSearchCharacter[]) {
  const characterCountByRegion = new Map<string, number>();
  const characterCountBySpace = new Map<string, number>();
  const mapped: MappedCharacter[] = [];
  const seen = new Set<string>();
  if (atlas) for (const ch of characters) {
    if (seen.has(ch.id)) continue;
    const loc = atlas.byScene.get(ch.sceneId) || (ch.locationKey &&
      (atlas.byLocation.get(ch.locationKey) || atlas.byName.get(normalize(ch.locationKey))));
    if (!loc) continue;
    seen.add(ch.id);
    mapped.push({ ch, loc });
    increment(characterCountByRegion, `${loc.spaceId}:${loc.regionId}`);
    increment(characterCountBySpace, loc.spaceId);
  }
  return { mapped, characterCountByRegion, characterCountBySpace };
}

export function locateAtlasEvent(atlas: Atlas, event: Pick<LiveWorldEvent, "sceneId" | "locationName">) {
  return atlas.byScene.get(event.sceneId) || atlas.byLocation.get(event.sceneId)
    || atlas.byName.get(normalize(event.locationName));
}

export function countAtlasEvents(atlas: Atlas | null, events: Pick<LiveWorldEvent, "id" | "sceneId" | "status" | "locationName">[]) {
  const eventCountByRegion = new Map<string, number>();
  const eventCountBySpace = new Map<string, number>();
  const eventCountByLayer = new Map<number, number>();
  const seen = new Set<string>();
  if (atlas) for (const event of events) {
    if (event.status === "completed" || seen.has(event.id)) continue;
    const loc = locateAtlasEvent(atlas, event);
    if (!loc) continue;
    seen.add(event.id);
    increment(eventCountByRegion, `${loc.spaceId}:${loc.regionId}`);
    increment(eventCountBySpace, loc.spaceId);
    increment(eventCountByLayer, loc.layer);
  }
  return { eventCountByRegion, eventCountBySpace, eventCountByLayer };
}

type SearchOptions = {
  searchTab: "all" | "character" | "place";
  searchQuery: string;
  currentSceneId?: string;
  studioMode: boolean;
  studioScenes?: { id: string; name: string; regionId: string }[];
};

function placeScore(name: string, query: string) {
  const lower = name.toLowerCase();
  return lower === query ? 120 : lower.startsWith(query) ? 95 : 65;
}

export function searchAtlas(atlas: Atlas, mapped: MappedCharacter[], options: SearchOptions) {
  const { searchTab, searchQuery, currentSceneId, studioMode, studioScenes } = options;
  const q = searchQuery.trim().toLowerCase();
  const hits: SearchHit[] = [];
  if (searchTab !== "character") {
    for (const [key, region] of atlas.regions) {
      const { regionName: title, layerTitle: subtitle, spaceId, layer, regionId } = region;
      if (q ? !`${title} ${subtitle}`.toLowerCase().includes(q) : !studioMode) continue;
      hits.push({ key: `region:${key}`, kind: "region", title, subtitle, spaceId, layer, regionId,
        score: !q ? 70 : title.toLowerCase().startsWith(q) ? 85 : 55 });
    }
    for (const [placeId, place] of atlas.places) {
      const { placeName: title, regionName, layerTitle, spaceId, layer, regionId } = place;
      const isCurrent = Boolean(currentSceneId && place.sceneId === currentSceneId);
      if (q ? !`${title} ${regionName} ${layerTitle}`.toLowerCase().includes(q) : !isCurrent && searchTab !== "place") continue;
      hits.push({ key: `place:${placeId}`, kind: "place", title, subtitle: `${regionName} · ${layerTitle}`,
        spaceId, layer, regionId, placeId, isCurrent, score: q ? placeScore(title, q) : isCurrent ? 200 : 40 });
    }
  }
  if (searchTab !== "place") {
    for (const { ch, loc } of mapped) {
      const isCurrent = Boolean(currentSceneId && (ch.isFollowing || ch.sceneId === currentSceneId));
      let score = ch.isFollowing ? 220 : isCurrent ? 185 : 100;
      if (q) {
        const name = ch.name.toLowerCase();
        const aliases = (ch.aliases || "").toLowerCase();
        if (!`${name} ${aliases} ${ch.stateLabel || ""} ${loc.placeName} ${loc.regionName} ${loc.layerTitle}`.toLowerCase().includes(q)) continue;
        score = name === q ? 280 : name.startsWith(q) ? 230 : name.includes(q) || aliases.includes(q) ? 190 : 90;
      }
      const subtitle = [loc.placeName, ch.isFollowing ? "" : ch.stateLabel, loc.regionName, loc.layerTitle].filter(Boolean).join(" · ");
      hits.push({ key: `char:${ch.id}`, kind: "character", title: ch.name, subtitle,
        spaceId: loc.spaceId, layer: loc.layer, regionId: loc.regionId, placeId: loc.placeId,
        avatarUrl: ch.avatarUrl, isCurrent, isFollowing: ch.isFollowing, score });
    }
  }
  if (studioMode && studioScenes && searchTab !== "character" && (q || searchTab === "place")) {
    for (const scene of studioScenes) {
      const meta = atlas.byRegion.get(scene.regionId);
      const title = (scene.name || "").trim();
      if (!meta || !title || atlas.byName.has(normalize(title))) continue;
      if (q && !`${title} ${meta.regionName} ${meta.layerTitle}`.toLowerCase().includes(q)) continue;
      hits.push({ key: `studio-scene:${scene.id}`, kind: "place", title, subtitle: `${meta.regionName} · ${meta.layerTitle}`,
        spaceId: meta.spaceId, layer: meta.layer, regionId: scene.regionId, studioSceneId: scene.id,
        score: q ? placeScore(title, q) : 45 });
    }
  }
  hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, "zh-CN"));
  const limit = searchTab === "character" ? 120 : q ? 30 : searchTab === "place" ? 40 : studioMode ? 24 : 12;
  return hits.slice(0, limit);
}
