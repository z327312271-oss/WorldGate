import type { Scenario } from "../src/types/game";
import { CREATOR_MAX_SCENE_EXITS } from "./creatorConnectionPolicy";

type Issue = { severity: number; message: string };
type Owner = [kind: string, id: string];
const ROOT_SPACE = "map_space_surface";

function collectStructure(scenario: Scenario, checkRoadGeometry = true) {
  const issues = new Map<string, Issue>();
  const add = (rule: string, owner: Owner, detail: string, severity = 1, target?: string) => {
    const key = JSON.stringify([rule, ...owner, target]);
    const previous = issues.get(key);
    if (severity > 0 && (!previous || severity > previous.severity)) {
      issues.set(key, { severity, message: `[${rule}] ${owner[0]}(${owner[1]})：${detail}` });
    }
  };
  const index = <T extends { id: string }>(items: T[], kind: string) => {
    const byId = new Map<string, T>();
    const counts = new Map<string, number>();
    for (const item of items) {
      const rawId = item.id;
      const key = typeof rawId === "string" ? rawId : String(rawId);
      const owner: Owner = [kind, key];
      if (typeof rawId !== "string" || !rawId.trim() || rawId !== rawId.trim()) {
        add("id-format", owner, "编号必须是非空且无首尾空白的文字");
      }
      // Match the existing save normalizers' UTF-16 length and case-insensitive IDs.
      if (key.length > 80) add("id-length", owner, "编号超过80字符", key.length - 80);
      const canonical = key.trim().toLowerCase();
      counts.set(canonical, (counts.get(canonical) || 0) + 1);
      if (!byId.has(key)) byId.set(key, item);
    }
    for (const [key, count] of counts) {
      if (count > 1) add("id-duplicate", [kind, key], `编号重复${count}次`, count - 1);
    }
    return byId;
  };
  const regions = scenario.mapRegions || [];
  const locations = scenario.presetLocations || [];
  const spaces = scenario.mapSpaces || [];
  const portals = scenario.mapPortals || [];
  const regionById = index(regions, "区域");
  const locationById = index(locations, "地点");
  const spaceById = index(spaces, "空间");
  index(portals, "跨层入口");
  const ref = (
    owner: Owner, field: string, value: string | undefined,
    targets: ReadonlyMap<string, unknown>, required = false,
  ) => {
    if (!required && (value === undefined || value === "")) return true;
    if (typeof value === "string" && targets.has(value)) return true;
    add("reference", owner, `${field}引用不存在的对象：${String(value ?? "")}`, 1,
      JSON.stringify([field, value ?? null]));
    return false;
  };
  const regionRef = (owner: Owner, field: string, value: string | undefined) =>
    ref(owner, field, value, regionById);
  const locationSpace = (locationId: string) =>
    regionById.get(locationById.get(locationId)?.regionId || "")?.mapSpaceId;

  add("region-limit", ["世界", scenario.id], "区域数量超过99", regions.length - 99);
  add("location-limit", ["世界", scenario.id], "地点数量超过1500", locations.length - 1500);
  if (!spaceById.has(ROOT_SPACE)) {
    add("space-root", ["空间", ROOT_SPACE], "缺少唯一主空间", 1, "missing");
  }
  for (const space of spaces) {
    const owner: Owner = ["空间", space.id];
    if (space.id === ROOT_SPACE) {
      if (space.parentSpaceId) add("space-root", owner, "主空间不能有父空间", 1, "parent");
      if (space.kind !== "surface") add("space-root", owner, "主空间必须为surface", 1, "kind");
    } else {
      if (!space.parentSpaceId) add("space-root", owner, "非主空间必须有父空间", 1, "parent");
      if (space.kind === "surface") add("space-root", owner, "非主空间不能是surface", 1, "kind");
      ref(owner, "parentSpaceId", space.parentSpaceId, spaceById, true);
    }
    if (!["surface", "underground", "upper", "interior", "special"].includes(space.kind)) {
      add("space-kind", owner, "空间类型无效");
    }
    if (space.parentSpaceId === space.id) add("self-link", owner, "空间不能隶属于自己", 1, "parentSpaceId");
    if (ref(owner, "parentLocationId", space.parentLocationId, locationById) && space.parentLocationId
      && locationSpace(space.parentLocationId) !== space.parentSpaceId) {
      add("space-entry", owner, "入口地点必须位于直接父空间", 1, space.parentLocationId);
    }
  }
  const checkedSpaces = new Set<string>();
  for (const space of spaces) {
    const path: string[] = [];
    const position = new Map<string, number>();
    let cursor: string | undefined = space.id;
    while (cursor && spaceById.has(cursor) && !checkedSpaces.has(cursor)) {
      const repeatedAt = position.get(cursor);
      if (repeatedAt !== undefined) {
        const cycle = path.slice(repeatedAt);
        for (const member of cycle) {
          add("space-cycle", ["空间", member], "空间父链成环", cycle.length);
        }
        break;
      }
      position.set(cursor, path.length);
      path.push(cursor);
      cursor = spaceById.get(cursor)?.parentSpaceId;
    }
    path.forEach(key => checkedSpaces.add(key));
  }

  const cells = new Map<string, string[]>();
  for (const region of regions) {
    const owner: Owner = ["区域", region.id];
    ref(owner, "mapSpaceId", region.mapSpaceId, spaceById, true);
    if (!Number.isSafeInteger(region.gridX) || !Number.isSafeInteger(region.gridY)) {
      add("region-coordinate", owner, "网格坐标必须是安全整数");
    } else {
      const cell = JSON.stringify([region.mapSpaceId, region.gridX, region.gridY]);
      for (const other of cells.get(cell) || []) {
        const pair = [other, region.id].sort();
        add("region-overlap", ["区域", pair[0]], `与区域(${pair[1]})占据同一空间网格`, 1, pair[1]);
      }
      cells.set(cell, [...(cells.get(cell) || []), region.id]);
    }
    for (const targetId of region.connectedRegionIds || []) {
      if (!ref(owner, "connectedRegionIds", targetId, regionById, true)) continue;
      const target = regionById.get(targetId)!;
      if (targetId === region.id) add("self-link", owner, "区域不能连接自己", 1, "connectedRegionIds");
      if (target.mapSpaceId !== region.mapSpaceId) {
        add("region-edge-space", owner, "普通区域连接不能跨空间", 1, targetId);
      } else if (checkRoadGeometry && [region.gridX, region.gridY, target.gridX, target.gridY].every(Number.isSafeInteger)) {
        const distance = Math.abs(region.gridX! - target.gridX!) + Math.abs(region.gridY! - target.gridY!);
        add("region-edge-adjacency", owner, `与“${target.name}”的同层道路两端不是四向相邻`,
          distance > 1 ? distance - 1 : 0, targetId);
      }
      if (!target.connectedRegionIds?.includes(region.id)) {
        add("region-edge-reverse", owner, "区域连接缺少反向边", 1, targetId);
      }
    }
    for (const parentId of regionParentIds(region)) {
      if (!ref(owner, "parentRegionId", parentId, regionById)) continue;
      const parent = regionById.get(parentId)!;
      if (parent.id === region.id) add("self-link", owner, "区域不能隶属于自己", 1, "parentRegionId");
      if (!spaceById.get(region.mapSpaceId || "")?.parentSpaceId
        || parent.mapSpaceId !== spaceById.get(region.mapSpaceId || "")?.parentSpaceId) {
        add("region-parent-space", owner, "父区域必须属于直接父空间", 1, parent.id);
      }
    }
  }

  const internal = new Map([...locationById.keys()].map(key => [key, new Set<string>()]));
  const neighbors = new Map([...locationById.keys()].map(key => [key, new Set<string>()]));
  const connect = (graph: Map<string, Set<string>>, left: string, right: string) => {
    if (left === right || !graph.has(left) || !graph.has(right)) return;
    graph.get(left)!.add(right);
    graph.get(right)!.add(left);
  };
  for (const location of locations) {
    const owner: Owner = ["地点", location.id];
    ref(owner, "regionId", location.regionId, regionById, true);
    for (const candidate of location.connectionCandidateRegionIds || []) {
      ref(owner, "connectionCandidateRegionIds", candidate, regionById, true);
    }
    for (const targetId of location.connections || []) {
      if (!ref(owner, "connections", targetId, locationById, true)) continue;
      const target = locationById.get(targetId)!;
      if (targetId === location.id) add("self-link", owner, "地点不能连接自己", 1, "connections");
      const sameSpace = locationSpace(location.id) === locationSpace(targetId);
      const reverse = target.connections?.includes(location.id);
      if (!sameSpace) add("location-edge-space", owner, "跨空间连接必须使用入口", 1, targetId);
      if (!reverse) add("location-edge-reverse", owner, "地点连接缺少反向边", 1, targetId);
      connect(neighbors, location.id, targetId);
      if (sameSpace && reverse && location.regionId === target.regionId) {
        connect(internal, location.id, targetId);
      }
    }
  }
  for (const portal of portals) {
    const owner: Owner = ["跨层入口", portal.id];
    ref(owner, "parentSpaceId", portal.parentSpaceId, spaceById, true);
    ref(owner, "childSpaceId", portal.childSpaceId, spaceById, true);
    ref(owner, "sourceLocationId", portal.sourceLocationId, locationById, true);
    ref(owner, "targetLocationId", portal.targetLocationId, locationById, true);
    if (portal.sourceLocationId === portal.targetLocationId) add("self-link", owner, "入口不能连接同一地点", 1, "location");
    if (portal.parentSpaceId === portal.childSpaceId) add("self-link", owner, "入口不能连接同一空间", 1, "space");
    if (spaceById.get(portal.childSpaceId)?.parentSpaceId !== portal.parentSpaceId) {
      add("portal-parent", owner, "入口必须连接直接父子空间", 1,
        JSON.stringify([portal.parentSpaceId, portal.childSpaceId]));
    }
    for (const [field, locationId, spaceId] of [
      ["sourceLocationId", portal.sourceLocationId, portal.parentSpaceId],
      ["targetLocationId", portal.targetLocationId, portal.childSpaceId],
    ]) {
      if (locationSpace(locationId) !== spaceId) {
        add("portal-endpoint-space", owner, `${field}不属于声明的空间`, 1,
          JSON.stringify([field, locationId, spaceId]));
      }
    }
    connect(neighbors, portal.sourceLocationId, portal.targetLocationId);
  }
  for (const [key, adjacent] of neighbors) {
    add("location-exits", ["地点", key], `总出口${adjacent.size}个，超过${CREATOR_MAX_SCENE_EXITS}个`, adjacent.size - CREATOR_MAX_SCENE_EXITS);
  }

  const components = new Map<string, string[][]>();
  for (const region of regions) {
    const localIds = new Set(locations.filter(location => location.regionId === region.id).map(location => location.id));
    const remaining = new Set(localIds);
    const groups: string[][] = [];
    while (remaining.size) {
      const pending = [remaining.values().next().value!];
      const group: string[] = [];
      while (pending.length) {
        const key = pending.pop()!;
        if (!remaining.delete(key)) continue;
        group.push(key);
        for (const next of internal.get(key) || []) if (remaining.has(next)) pending.push(next);
      }
      groups.push(group);
    }
    components.set(region.id, groups);
    const edges = [...localIds].reduce((sum, key) => sum + (internal.get(key)?.size || 0), 0) / 2;
    add("region-components", ["区域", region.id], `内部有${groups.length}个连通分量`, groups.length - 1);
    add("region-edge-budget", ["区域", region.id], `内部${edges}条边超过地点数加1`, edges - localIds.size - 1);
  }

  // Only live references are checked. Research, draft catalogs and pending asset IDs may name retired objects.
  regionRef(["世界", scenario.id], "illustratedMapAnchorRegionId", scenario.illustratedMapAnchorRegionId);
  for (const entry of scenario.creativeBrief?.characterRoster || []) {
    const owner: Owner = ["人物名单", entry.id];
    for (const field of ["homeRegionId", "primaryRegionId"] as const) regionRef(owner, field, entry[field]);
    for (const field of ["sourceRegionIds", "frequentRegionIds"] as const) {
      for (const key of entry[field] || []) ref(owner, field, key, regionById, true);
    }
    ref(owner, "primaryLocationId", entry.primaryLocationId, locationById);
    for (const field of ["supportingLocationIds", "frequentLocationIds"] as const) {
      for (const key of entry[field] || []) ref(owner, field, key, locationById, true);
    }
    for (const key of Object.keys(entry.activityLocationWeights || {})) {
      ref(owner, "activityLocationWeights", key, locationById, true);
    }
    for (const block of entry.coreSchedule || []) {
      ref(["名单作息", JSON.stringify([entry.id, block.id])], "locationId", block.locationId, locationById, true);
    }
  }
  for (const profile of scenario.characterProfiles || []) {
    for (const block of profile.coreSchedule || []) {
      ref(["人物作息", JSON.stringify([profile.id, block.id])], "locationId", block.locationId, locationById, true);
    }
  }
  for (const [locationId, plans] of Object.entries(scenario.creativeBrief?.creatorCharacterActionsByLocationId || {})) {
    ref(["人物动作缓存", locationId], "locationId", locationId, locationById, true);
    for (const plan of plans) {
      regionRef(["人物动作缓存", JSON.stringify([locationId, plan.id])], "regionId", plan.regionId);
    }
  }
  const tiles = (items: NonNullable<Scenario["illustratedRegionMaps"]>, ownerId: string) => {
    for (const tile of items) {
      ref(["地图图块", JSON.stringify([ownerId, tile.id])], "regionId", tile.regionId, regionById, true);
    }
  };
  tiles(scenario.illustratedRegionMaps || [], scenario.id);
  for (const opening of scenario.openingScenes || []) {
    tiles(opening.worldExtensions?.illustratedRegionMaps || [], opening.id);
    for (const scene of [opening.scene, ...(opening.scenes || [])]) {
      const owner: Owner = ["场景", JSON.stringify([opening.id, scene.id])];
      const flags = scene.state?.flags || {};
      regionRef(owner, "presetRegionId", flags.presetRegionId as string | undefined);
      ref(owner, "presetLocationId", flags.presetLocationId as string | undefined, locationById);
    }
    for (const node of opening.mapNodes || []) {
      regionRef(["地图节点", JSON.stringify([opening.id, node.sceneId])], "regionId", node.regionId);
    }
    for (const [key, character] of Object.entries(opening.worldCharacters || {})) {
      if (character.schedule) {
        ref(["人物日程", JSON.stringify([opening.id, key])], "regionId", character.schedule.regionId, regionById, true);
      }
      for (const action of character.schedule?.actions || []) {
        ref(["人物动作", JSON.stringify([opening.id, key, action.id])], "regionId", action.regionId, regionById, true);
      }
    }
  }
  return { issues, components, locations: locationById };
}

/** Reports only newly introduced or worsened constraints; never mutates or repairs either snapshot. */
export function validateCreatorWorldEditStructure(before: Scenario, after: Scenario, checkRoadGeometry = true): string[] {
  const previous = collectStructure(before, checkRoadGeometry);
  const next = collectStructure(after, checkRoadGeometry);
  const errors = [...next.issues].filter(([key, issue]) =>
    issue.severity > (previous.issues.get(key)?.severity || 0),
  ).map(([, issue]) => issue.message);

  // Reconnecting one old island cannot excuse splitting a formerly connected group elsewhere.
  const nextComponent = new Map<string, number>();
  for (const [regionId, groups] of next.components) {
    groups.forEach((group, index) => group.forEach(key => nextComponent.set(key, index)));
    if (groups.length > 1) {
      for (const group of groups) {
        if (!group.some(key => previous.locations.get(key)?.regionId === regionId)) {
          errors.push(`[region-new-component] 区域(${regionId})：新增未接入区内路线的分量(${[...group].sort().join("、")})`);
        }
      }
    }
  }
  const splitRegions = new Set<string>();
  for (const groups of previous.components.values()) {
    for (const group of groups) {
      const destinations = new Map<string, Set<number>>();
      for (const key of group) {
        const regionId = next.locations.get(key)?.regionId;
        const component = nextComponent.get(key);
        if (!regionId || component === undefined) continue;
        const set = destinations.get(regionId) || new Set<number>();
        set.add(component);
        destinations.set(regionId, set);
      }
      for (const [regionId, connectedGroups] of destinations) {
        if (connectedGroups.size > 1) splitRegions.add(regionId);
      }
    }
  }
  for (const regionId of [...splitRegions].sort()) {
    errors.push(`[region-connectivity-regression] 区域(${regionId})：原本相通的地点在区内被拆开`);
  }
  return errors;
}
import { regionParentIds } from "./regionEntrances";
