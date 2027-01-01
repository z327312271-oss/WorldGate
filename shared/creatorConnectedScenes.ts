import type { ScenarioMapRegion, ScenarioMapSpaceBlueprint, ScenarioMapPortalBlueprint, ScenarioPresetLocation } from "../src/types/game";
import { validateCreatorLocationGraph } from "../src/lib/creatorWorldPlan";
import { MAX_PRESET_LOCATIONS } from "../src/lib/presetLocationBlueprint";
import { readPlannedSceneNames } from "./creatorRegionPlan";
import {
  CREATOR_CONNECTED_SCENE_STRATEGIES,
  CREATOR_MAX_SCENE_EXITS,
  CREATOR_CONNECTION_POLICY_VERSION,
  type CreatorConnectedSceneStrategy,
} from "./creatorConnectionPolicy";

export type CreatorPassage = {
  id: string;
  sourceRegionId: string;
  targetRegionId: string;
  travelMode?: string;
  description?: string;
};
export type ConnectedRegionScenes = {
  regionId: string;
  locations: ScenarioPresetLocation[];
  endpoints: Array<{ passageId: string; locationId: string; visibleBoundary?: string }>;
  circulationPlan?: CreatorCirculationPlan;
  notes: string[];
};
export type CreatorCirculationEdgeKind = "public_backbone" | "destination_branch" | "service" | "vertical";
export type CreatorCirculationPlan = {
  entryLocationIds: string[];
  backboneLocationIds: string[];
  edges: Array<{ from: string; to: string; kind: CreatorCirculationEdgeKind }>;
};
export type ConnectedSceneEvent =
  | { type: "heartbeat" }
  | { type: "progress"; regionId: string; phase: "generating" | "repairing" | "retrying"; attempt: number; error?: string }
  | { type: "region"; plan: ConnectedRegionScenes; elapsedMs: number; attempts: number; reused?: boolean }
  | { type: "failed"; regionId: string; error: string }
  | { type: "diagnosticComplete"; plans: ConnectedRegionScenes[]; selectedRegionIds: string[]; elapsedMs: number }
  | { type: "complete"; locations: ScenarioPresetLocation[]; mapPortals: ScenarioMapPortalBlueprint[]; elapsedMs: number }
  | { type: "error"; error: string; elapsedMs: number };

export function readConnectedSceneStrategy(value: unknown): CreatorConnectedSceneStrategy {
  if (value == null || value === "") return "legacy-v1";
  if (typeof value === "string" && (CREATOR_CONNECTED_SCENE_STRATEGIES as readonly string[]).includes(value)) {
    return value as CreatorConnectedSceneStrategy;
  }
  throw new Error(`未知的连接设计策略：${String(value)}。`);
}

const roles = new Set(["start", "home", "market", "transit", "safe", "danger", "goal", "service", "landmark", "other"]);
function text(value: unknown, label: string, limit: number) {
  if (typeof value !== "string" || !value.trim() || value.length > limit) throw new Error(`${label}缺失或过长。`);
  return value.trim();
}

export function connectedSceneInputKey(input: any) {
  return JSON.stringify([
    CREATOR_CONNECTION_POLICY_VERSION, readConnectedSceneStrategy(input.connectedSceneStrategy),
    input.creatorWish, input.scenarioPrompt, input.worldOverview, input.worldSpaceStructure,
    input.scenarioLocationDesignGuide, input.creatorBrief, input.currentRegions,
    input.currentMapSpaces, input.passages, input.planningNotes,
  ]);
}

function circulationEdgeKey(from: string, to: string) {
  return [from, to].sort().join("|");
}

function circulationTextArray(value: unknown, label: string, max: number, maxLength = 80) {
  if (!Array.isArray(value) || value.length > max || value.some(item => typeof item !== "string" || !item.trim() || item.length > maxLength)) {
    throw new Error(`${label}必须是最多${max}个非空场景ID字符串。`);
  }
  return [...new Set(value.map(item => (item as string).trim()))];
}

export function validateCirculationPlan(
  raw: any,
  locations: ScenarioPresetLocation[],
  endpoints: Array<{ passageId: string; locationId: string }>,
  requirePlan = false,
): CreatorCirculationPlan | undefined {
  if (raw == null) {
    if (requirePlan) throw new Error("缺少circulationPlan：B组必须先提交区域入口和公共动线骨架。");
    return undefined;
  }
  if (typeof raw !== "object" || Array.isArray(raw)) throw new Error("circulationPlan必须是对象。");
  const ids = new Set(locations.map(location => location.id));
  const byId = new Map(locations.map(location => [location.id, location]));
  const entryLocationIds = circulationTextArray(raw.entryLocationIds, "circulationPlan.entryLocationIds", Math.max(1, locations.length));
  const backboneLocationIds = circulationTextArray(raw.backboneLocationIds, "circulationPlan.backboneLocationIds", locations.length);
  const problems: string[] = [];
  for (const id of [...entryLocationIds, ...backboneLocationIds]) {
    if (!ids.has(id)) problems.push(`circulationPlan引用了不存在的场景ID“${id}”。`);
  }
  if (!entryLocationIds.length) problems.push("circulationPlan至少需要一个区域入口场景。");
  if (locations.length > 1 && !backboneLocationIds.length) problems.push("circulationPlan至少需要一个公共动线骨架场景。");
  const entries = new Set(entryLocationIds);
  const endpointLocations = new Set(endpoints.map(endpoint => endpoint.locationId));
  for (const id of endpointLocations) if (!entries.has(id)) {
    problems.push(`对外入口场景“${id}”没有列入circulationPlan.entryLocationIds。`);
  }
  for (const id of backboneLocationIds) {
    const location = byId.get(id);
    if (location && location.connectionRole === "leaf") problems.push(`私人或目的地场景“${location.name}”不能列入公共动线骨架。`);
  }
  if (!Array.isArray(raw.edges) || raw.edges.length > locations.length * 3) {
    problems.push("circulationPlan.edges数量无效。");
  }
  const planEdges = new Map<string, CreatorCirculationPlan["edges"][number]>();
  for (const edge of Array.isArray(raw.edges) ? raw.edges : []) {
    if (!edge || typeof edge !== "object" || typeof edge.from !== "string" || typeof edge.to !== "string"
      || !["public_backbone", "destination_branch", "service", "vertical"].includes(edge.kind)) {
      problems.push("circulationPlan包含格式无效的边；每条边需要from、to和合法kind。");
      continue;
    }
    const from = edge.from.trim(), to = edge.to.trim();
    if (!ids.has(from) || !ids.has(to)) {
      problems.push(`circulationPlan边引用了不存在的场景：${from} -> ${to}。`);
      continue;
    }
    if (from === to) {
      problems.push(`circulationPlan不能连接场景自身：${from}。`);
      continue;
    }
    const key = circulationEdgeKey(from, to);
    if (planEdges.has(key)) {
      problems.push(`circulationPlan重复定义了边：${from} ↔ ${to}。`);
      continue;
    }
    const kind = edge.kind as CreatorCirculationEdgeKind;
    const fromLocation = byId.get(from)!;
    const toLocation = byId.get(to)!;
    if (kind === "public_backbone" && (fromLocation.connectionRole === "leaf" || toLocation.connectionRole === "leaf")) {
      problems.push(`公共骨架边${from} ↔ ${to}不能连接leaf目的地；目的地应使用destination_branch。`);
    }
    if (kind === "public_backbone"
      && (!backboneLocationIds.includes(from) || !backboneLocationIds.includes(to))) {
      problems.push(`公共骨架边${from} ↔ ${to}两端都必须列入backboneLocationIds。`);
    }
    if (kind === "vertical"
      && (!backboneLocationIds.includes(from) && !backboneLocationIds.includes(to))) {
      problems.push(`非目的地动线边${from} ↔ ${to}至少要接入一个backbone场景。`);
    }
    planEdges.set(key, { from, to, kind });
  }
  const actualEdges = new Map<string, { from: string; to: string }>();
  for (const location of locations) {
    for (const target of location.connections || []) {
      const key = circulationEdgeKey(location.id, target);
      if (!actualEdges.has(key)) actualEdges.set(key, { from: location.id, to: target });
    }
  }
  for (const key of actualEdges.keys()) if (!planEdges.has(key)) {
    const edge = actualEdges.get(key)!;
    problems.push(`最终connections包含未提交到circulationPlan的边：${edge.from} ↔ ${edge.to}。`);
  }
  for (const key of planEdges.keys()) if (!actualEdges.has(key)) {
    const edge = planEdges.get(key)!;
    problems.push(`circulationPlan包含最终connections没有的边：${edge.from} ↔ ${edge.to}。`);
  }
  const graph = new Map(locations.map(location => [location.id, new Set<string>()]));
  for (const edge of planEdges.values()) {
    graph.get(edge.from)!.add(edge.to);
    graph.get(edge.to)!.add(edge.from);
  }
  const visited = new Set<string>();
  const queue = [...entryLocationIds.filter(id => ids.has(id))];
  while (queue.length) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    queue.push(...(graph.get(id) || []));
  }
  const unreachable = locations.filter(location => !visited.has(location.id)).map(location => location.name);
  if (unreachable.length) problems.push(`从区域入口沿circulationPlan无法到达：${unreachable.join("、")}。`);
  if (problems.length) {
    throw new Error(`circulationPlan未通过动线验收：\n${problems.join("\n")}`);
  }
  return {
    entryLocationIds,
    backboneLocationIds,
    edges: [...planEdges.values()],
  };
}

export function validateConnectedPassages(regions: ScenarioMapRegion[], passages: CreatorPassage[], checkRoadGeometry = true) {
  const byId = new Map(regions.map(r => [r.id, r]));
  const expected = new Set(regions.flatMap(r => [
    ...(r.connectedRegionIds || []).map(id => [r.id, id].sort().join("|")),
    ...regionParentIds(r).map(id => [r.id, id].sort().join("|")),
  ]));
  const ids = new Set<string>();
  const pairs = new Set<string>();
  for (const p of passages) {
    text(p?.id, "通路编号", 80);
    if (p?.travelMode != null) text(p.travelMode, "旧通路备注", 120);
    if (p?.description != null) text(p.description, "旧通路备注", 600);
    const a = byId.get(p.sourceRegionId), b = byId.get(p.targetRegionId);
    const pair = [p.sourceRegionId, p.targetRegionId].sort().join("|");
    if (!a || !b || a === b || ids.has(p.id) || !expected.has(pair)) throw new Error("共同通路有重复编号、无效区域或不属于已确认区域关系。");
    if (checkRoadGeometry && a.mapSpaceId === b.mapSpaceId
      && (![a.gridX, a.gridY, b.gridX, b.gridY].every(Number.isSafeInteger)
        || Math.abs(a.gridX! - b.gridX!) + Math.abs(a.gridY! - b.gridY!) !== 1)) {
      throw new Error(`“${a.name}”与“${b.name}”的同层道路两端不是四向相邻，请先调整区域位置或通路；尚未生成场景。`);
    }
    if (a.mapSpaceId !== b.mapSpaceId && !regionParentIds(a).includes(b.id) && !regionParentIds(b).includes(a.id)) throw new Error("跨层通路缺少实际父子入口关系。");
    ids.add(p.id);
    pairs.add(pair);
  }
  if (pairs.size !== expected.size) throw new Error("已确认区域关系缺少共同通路约定。");
}

export function validateConnectedRegion(
  raw: any,
  region: ScenarioMapRegion,
  passages: CreatorPassage[],
  options: { requireCirculationPlan?: boolean; validateCirculationPlan?: boolean; connectionsFromPlan?: boolean; deriveConnectionRoles?: boolean; assignedSceneIds?: boolean; relatedRoomTransit?: boolean; derivePurposeRoles?: boolean; deriveRouteMetadata?: boolean; allowFourExitHubs?: boolean } = {},
): ConnectedRegionScenes {
  if (raw?.conflict != null && raw.conflict !== "") {
    throw new Error(typeof raw.conflict === "string" ? raw.conflict : "conflict 必须为文字或 null。");
  }
  if (!Array.isArray(raw?.locations) || !raw.locations.length || raw.locations.length > MAX_PRESET_LOCATIONS) {
    throw new Error("没有返回完整的本区场景。");
  }
  const ownPassages = passages.filter(p => [p.sourceRegionId, p.targetRegionId].includes(region.id));
  if (options.connectionsFromPlan && !Array.isArray(raw.circulationPlan?.edges)) {
    throw new Error("single-graph-v1必须返回circulationPlan.edges，程序不猜测或补造连接。");
  }
  const ids = new Set<string>();
  const names = new Set<string>();
  const locations: ScenarioPresetLocation[] = raw.locations.map((item: any) => {
    const id = text(item?.id, "场景编号", 80);
    const name = text(item?.name, "场景名称", 80);
    const plannedIndex = options.assignedSceneIds ? (region.plannedSceneNames || []).indexOf(name) : -1;
    if (plannedIndex >= 0 && id !== `${region.id}__s${plannedIndex + 1}`) {
      throw new Error(`“${name}”须沿用短ID表中的${region.id}__s${plannedIndex + 1}，不要重新编写ID。`);
    }
    if (!id.startsWith(`${region.id}__`) || ids.has(id) || names.has(name)) throw new Error(`场景“${name}”编号或名称重复，或未使用本区编号前缀。`);
    ids.add(id);
    names.add(name);
    if (options.derivePurposeRoles && item.role !== undefined) throw new Error(`“${name}”只填写accessKind，不重复填写role。`);
    const role = options.derivePurposeRoles
      ? ({ private: "home", destination: "other", service: "service", circulation: "transit", vertical: "transit" } as Record<string, string>)[item.accessKind]
      : item.role;
    let connectionRole = item.connectionRole;
    if (options.deriveConnectionRoles) {
      if (!["private", "destination", "service", "circulation", "vertical"].includes(item.accessKind)
        || connectionRole !== undefined || !Number.isInteger(item.z)) {
        throw new Error(`“${name}”须填写合法accessKind与整数楼层z，不重复填写connectionRole。`);
      }
      if (role === "home" && !["private", "destination"].includes(item.accessKind)) throw new Error(`“${name}”是私人居住空间，不能改为通行空间。`);
      connectionRole = options.relatedRoomTransit
        ? item.accessKind === "private" || role === "home" ? "leaf" : "hub"
        : ["circulation", "vertical"].includes(item.accessKind) ? "hub" : item.accessKind === "service" ? "ordinary" : "leaf";
    }
    if (!roles.has(role) || !["leaf", "ordinary", "hub"].includes(connectionRole)) throw new Error(`“${name}”缺少合法空间用途和连接角色。`);
    if (!["x", "y", "z"].every(key => typeof item[key] === "number" && Number.isFinite(item[key]))) throw new Error(`“${name}”缺少示意位置。`);
    const facts = item.visualFacts;
    const spaceType = text(facts?.spaceType, `“${name}”空间类型`, 160);
    for (const key of ["viewpoint", "viewFocus", "visibleContinuation"]) {
      if (facts[key] != null && (typeof facts[key] !== "string" || facts[key].length > 500)) throw new Error(`“${name}”可见事实无效。`);
    }
    for (const key of ["visibleStructure", "visibleObjects"]) {
      if (facts[key] != null && (!Array.isArray(facts[key])
        || facts[key].some((s: unknown) => typeof s !== "string" || !s.trim() || s.length > 240))) throw new Error(`“${name}”可见结构无效。`);
    }
    if (options.connectionsFromPlan && item.connections !== undefined) {
      throw new Error(`“${name}”重复提交了connections；single-graph-v1只在circulationPlan.edges写一份路线。`);
    }
    const connections = options.connectionsFromPlan
      ? raw.circulationPlan.edges.filter((edge: any) => edge?.from === id).map((edge: any) => edge.to)
      : item.connections;
    if (!Array.isArray(connections) || new Set(connections).size !== connections.length) throw new Error(`“${name}”内部连接缺失或重复。`);
    if (connections.some((target: unknown) => typeof target !== "string" || !target.trim())) {
      throw new Error(`“${name}”的connections格式错误：必须是场景ID字符串数组，例如["${region.id}__b"]，不能是对象数组。请把全部场景的connections改为已有本区ID字符串，连接说明不属于此字段；保留场景及真实连接。`);
    }
    return {
      id, name, description: text(item.description, `“${name}”场所说明`, 1200),
      regionId: region.id, role, connectionRole,
      x: item.x, y: item.y, z: item.z,
      floorLabel: typeof item.floorLabel === "string" ? item.floorLabel.slice(0, 80) : undefined,
      visualFacts: {
        spaceType, viewpoint: facts.viewpoint, viewFocus: facts.viewFocus,
        visibleStructure: facts.visibleStructure, visibleObjects: facts.visibleObjects,
        visibleContinuation: facts.visibleContinuation,
      },
      connections: [...connections], generationMode: "text",
      openingMode: "auto", openingPriority: "nearby", connectionCandidateRegionIds: [],
    };
  });
  const missingNames = region.plannedSceneNames === undefined ? []
    : readPlannedSceneNames(region.plannedSceneNames).filter(name => !names.has(name));
  if (missingNames.length) throw new Error(`遗漏了已确认的拟定场景：${missingNames.join("、")}。保留名单名称并补齐，不重做其他场景。`);
  const adjacency = new Map(locations.map(l => [l.id, new Set<string>()]));
  for (const location of locations) {
    for (const target of location.connections || []) {
      if (!ids.has(target) || target === location.id) throw new Error(
        `“${location.name}”(${location.id})的connections含无效目标${JSON.stringify(target)}：${target === location.id ? "不能连接自身" : "该ID不在本区"}。`
        + `本区真实ID：${[...ids].join("、")}。对外通路只能填写endpoints，不得填入connections。`,
      );
      adjacency.get(location.id)!.add(target);
      adjacency.get(target)!.add(location.id);
    }
  }
  const visited = new Set([locations[0].id]);
  for (const id of visited) for (const next of adjacency.get(id)!) visited.add(next);
  if (visited.size !== locations.length) throw new Error(`本区有未接入的场景：${locations.filter(l => !visited.has(l.id)).map(l => l.name).join("、")}。`);
  if (!Array.isArray(raw.endpoints)) throw new Error("对外入口endpoints必须为数组。");
  const problems: string[] = [];
  if (raw.endpoints.length !== ownPassages.length) problems.push(`对外入口需${ownPassages.length}项，实际${raw.endpoints.length}项。`);
  const covered = new Set<string>();
  const endpoints = raw.endpoints.flatMap((endpoint: any) => {
    if (!ownPassages.some(p => p.id === endpoint?.passageId)) {
      problems.push(`未知通路编号${JSON.stringify(endpoint?.passageId)}，不得按邻区编号改写通路编号。`);
      return [];
    }
    if (covered.has(endpoint.passageId)) problems.push(`通路${endpoint.passageId}重复，需恰好填写一次。`);
    covered.add(endpoint.passageId);
    if (!ids.has(endpoint.locationId)) problems.push(`通路${endpoint.passageId}的locationId=${JSON.stringify(endpoint.locationId)}不是本区真实场景。`);
    return [{ passageId: endpoint.passageId as string, locationId: endpoint.locationId as string,
      ...(endpoint.visibleBoundary ? { visibleBoundary: text(endpoint.visibleBoundary, "当前可见入口", 260) } : {}) }];
  });
  const missing = ownPassages.filter(p => !covered.has(p.id));
  if (missing.length) problems.push(`缺少通路：${missing.map(p => `${p.id}（${p.sourceRegionId}↔${p.targetRegionId}）`).join("、")}。`);
  const rawById = new Map<string, any>(raw.locations.map((item: any) => [item.id.trim(), item]));
  for (const location of locations) {
    location.connections = [...adjacency.get(location.id)!];
    const exits = endpoints.filter(e => e.locationId === location.id);
    const rawExitCount = raw.endpoints.filter((e: any) => e?.locationId === location.id).length;
    const totalExitCount = location.connections.length + rawExitCount;
    const rawLocation = rawById.get(location.id);
    const publicHub = ["circulation", "vertical"].includes(rawLocation.accessKind)
      || (rawLocation.accessKind === undefined && ["transit", "start"].includes(location.role || "") && raw.circulationPlan?.backboneLocationIds?.includes(location.id));
    const cap = options.allowFourExitHubs && publicHub ? CREATOR_MAX_SCENE_EXITS : 3;
    if (totalExitCount > cap) problems.push(
      `“${location.name}”内部${location.connections.length}个与对外${rawExitCount}个出口合计超过${cap}个；请用合理公共场景分流，不能删除场景。`,
    );
    else {
      const roleCap = location.connectionRole === "leaf" ? 1 : location.connectionRole === "ordinary" ? 2 : cap;
      if (totalExitCount > roleCap) problems.push(
        `“${location.name}”标记为${location.connectionRole}，但内部${location.connections.length}个与对外${rawExitCount}个出口合计${totalExitCount}个；`
        + `leaf最多1个，ordinary最多2个，hub最多${cap}个。请按真实空间修正连接，私人目的地不得仅改成ordinary或hub来保留多余通路。`,
      );
    }
    location.connectionCandidateRegionIds = exits.map(e => {
      const passage = ownPassages.find(p => p.id === e.passageId)!;
      return passage.sourceRegionId === region.id ? passage.targetRegionId : passage.sourceRegionId;
    });
  }
  if (problems.length) throw new Error(problems.join("\n") + `\n固定通路编号：${ownPassages.map(p => p.id).join("、")}；本区场景编号：${[...ids].join("、")}。同一公共场景可承接多个通路，不必仅为不同通路另造场景。`);
  // Derive compatibility labels only; the model's endpoints and edge set stay unchanged.
  const publicIds = locations.filter(l => ["circulation", "vertical"].includes(rawById.get(l.id)?.accessKind)).map(l => l.id);
  const submittedPlan = options.deriveRouteMetadata ? {
    entryLocationIds: endpoints.length ? [...new Set(endpoints.map(e => e.locationId))] : [locations[0].id],
    backboneLocationIds: publicIds,
    edges: raw.circulationPlan.edges.map((edge: any) => {
      const from = rawById.get(edge?.from), to = rawById.get(edge?.to);
      const vertical = from && to && (from.z !== to.z || from.accessKind === "vertical" || to.accessKind === "vertical");
      const kind = vertical ? "vertical" : publicIds.includes(edge?.from) && publicIds.includes(edge?.to)
        ? "public_backbone" : publicIds.includes(edge?.from) || publicIds.includes(edge?.to) ? "destination_branch" : "service";
      return { ...edge, kind };
    }),
  } : raw.circulationPlan;
  const circulationPlan = options.requireCirculationPlan || options.validateCirculationPlan || options.connectionsFromPlan
    ? validateCirculationPlan(submittedPlan, locations, endpoints, Boolean(options.requireCirculationPlan || options.connectionsFromPlan))
    : undefined;
  if (options.deriveConnectionRoles) {
    for (const location of locations) {
      const source = rawById.get(location.id)!;
      const publicSpace = ["circulation", "vertical"].includes(source.accessKind);
      if (circulationPlan!.backboneLocationIds.includes(location.id) !== publicSpace) {
        throw new Error(`“${location.name}”的公共骨架归属与已声明用途${source.accessKind}不一致。`);
      }
      if (!options.relatedRoomTransit && source.accessKind === "service" && location.connections!.length > 1
        && !circulationPlan!.edges.some(edge => edge.kind === "service" && [edge.from, edge.to].includes(location.id))) {
        throw new Error(`“${location.name}”的第二个出口没有实际service服务边。`);
      }
      if (publicSpace || (options.relatedRoomTransit && source.accessKind !== "private" && source.role !== "home")) {
        const count = location.connections!.length + endpoints.filter(endpoint => endpoint.locationId === location.id).length;
        location.connectionRole = count >= 3 ? "hub" : options.relatedRoomTransit && !publicSpace && count <= 1 ? "leaf" : "ordinary";
      }
    }
    for (const edge of circulationPlan!.edges) {
      const from = rawById.get(edge.from)!, to = rawById.get(edge.to)!;
      if ((from.z !== to.z || edge.kind === "vertical")
        && (edge.kind !== "vertical" || (from.accessKind !== "vertical" && to.accessKind !== "vertical"))) {
        throw new Error(`“${from.name}”与“${to.name}”跨层连接须为vertical并接入实际楼梯等vertical场景，不能以目的地代替楼梯。`);
      }
    }
  }
  return { regionId: region.id, locations, endpoints,
    ...(circulationPlan ? { circulationPlan } : {}),
    notes: Array.isArray(raw.notes) ? raw.notes.filter((s: unknown) => typeof s === "string").slice(0, 3).map((s: string) => s.slice(0, 600)) : [] };
}

export function assembleConnectedWorld(
  regions: ScenarioMapRegion[], spaces: ScenarioMapSpaceBlueprint[], passages: CreatorPassage[], plans: ConnectedRegionScenes[],
  options: { allowFourExitHubs?: boolean } = {},
) {
  validateConnectedPassages(regions, passages);
  if (plans.length !== regions.length || new Set(plans.map(p => p.regionId)).size !== regions.length) throw new Error("尚有区域没有完成场景与连接。");
  const locations = regions.flatMap(r => {
    const plan = plans.find(p => p.regionId === r.id);
    if (!plan) throw new Error(`缺少“${r.name}”的场景。`);
    return validateConnectedRegion(plan, r, passages, { validateCirculationPlan: true, ...options }).locations;
  });
  if (locations.length > MAX_PRESET_LOCATIONS) throw new Error("场景总数超出安全上限，未截断结果。");
  const byId = new Map(locations.map(l => [l.id, l]));
  const byRegion = new Map(regions.map(r => [r.id, r]));
  const portals: ScenarioMapPortalBlueprint[] = [];
  const scenePairs = new Set<string>();
  for (const passage of passages) {
    const source = plans.find(p => p.regionId === passage.sourceRegionId)?.endpoints.find(e => e.passageId === passage.id);
    const target = plans.find(p => p.regionId === passage.targetRegionId)?.endpoints.find(e => e.passageId === passage.id);
    if (!source || !target) throw new Error(`区域通路“${passage.id}”缺少成对入口。`);
    const a = byId.get(source.locationId)!;
    const b = byId.get(target.locationId)!;
    const pairKey = JSON.stringify([a.id, b.id].sort());
    if (scenePairs.has(pairKey)) throw new Error("不同通路编号重复连接了同一对场景。");
    scenePairs.add(pairKey);
    const ra = byRegion.get(a.regionId!)!;
    const rb = byRegion.get(b.regionId!)!;
    if (ra.mapSpaceId === rb.mapSpaceId) {
      a.connections = [...new Set([...(a.connections || []), b.id])];
      b.connections = [...new Set([...(b.connections || []), a.id])];
    } else {
      const parent = regionParentIds(rb).includes(ra.id) ? a : regionParentIds(ra).includes(rb.id) ? b : undefined;
      if (!parent) throw new Error("跨空间通路与区域父子关系不符。");
      const child = parent === a ? b : a;
      const parentSpaceId = byRegion.get(parent.regionId!)!.mapSpaceId!;
      const childSpaceId = byRegion.get(child.regionId!)!.mapSpaceId!;
      const relation = spaces.find(s => s.id === childSpaceId)?.parentRelation;
      portals.push({
        id: `portal_${passage.id}`, parentSpaceId, childSpaceId,
        sourceLocationId: parent.id, targetLocationId: child.id,
        direction: relation === "below" ? "down" : relation === "above" ? "up" : relation === "inside" ? "inward" : "special",
        label: `前往${child.name}`,
        visibleFeature: (parent === a ? source.visibleBoundary : target.visibleBoundary)
          || (parent === a ? target.visibleBoundary : source.visibleBoundary),
      });
    }
  }
  const issues = validateCreatorLocationGraph(regions, locations, portals);
  if (issues.length) throw new Error(issues.join("；"));
  return { locations, mapPortals: portals };
}
import { regionParentIds } from "./regionEntrances";
