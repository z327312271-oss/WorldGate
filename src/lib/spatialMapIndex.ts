import type { IllustratedMapConnections, IllustratedMapPlace } from "./illustratedMapConnections";

// One index per graph / space, shared by every camera position.
export function indexSpatialConnections(graph: IllustratedMapConnections | undefined, spaceId: string) {
  const places = new Map<string, IllustratedMapPlace>();
  const byScene = new Map<string, string>();
  for (const place of graph?.places || []) {
    places.set(place.id, place);
    if (place.sceneId && !byScene.has(place.sceneId)) byScene.set(place.sceneId, place.id);
  }
  const neighbors = new Map<string, Set<string>>();
  const crossSpaceTargets = new Map<string, string>();
  const connect = (from: string, to: string) => {
    let adjacent = neighbors.get(from);
    if (!adjacent) neighbors.set(from, adjacent = new Set());
    adjacent.add(to);
    const a = places.get(from), b = places.get(to);
    if (a?.spaceId === spaceId && b && b.spaceId !== spaceId && !crossSpaceTargets.has(from)) {
      crossSpaceTargets.set(from, b.regionName || b.name);
    }
  };
  const routes = [];
  for (const link of graph?.links || []) {
    connect(link.from, link.to);
    connect(link.to, link.from);
    if (places.get(link.from)?.spaceId === spaceId && places.get(link.to)?.spaceId === spaceId) routes.push(link);
  }
  routes.sort((a, b) => Number(a.planned) - Number(b.planned));
  return { places, byScene, neighbors, crossSpaceTargets, routes };
}
