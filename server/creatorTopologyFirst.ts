import assert from "node:assert/strict";
import { regionParentIds } from "../shared/regionEntrances";
import { createHash } from "node:crypto";
import { validateCreatorLocationGraph } from "../src/lib/creatorWorldPlan";
import { MAX_PRESET_LOCATIONS, normalizeRole } from "../src/lib/presetLocationBlueprint";
import type { ScenarioMapSpaceBlueprint } from "../src/types/game";
import {
  CREATOR_REGION_SCENE_COUNT_MAX,
  CREATOR_REGION_SCENE_COUNT_MIN,
  CREATOR_SCENE_COUNT_CONTRACT,
  creatorTopologyRegionKey,
  type CreatorTopologyDraft,
} from "../shared/creatorTopologyFirst";
import { assertCreatorRegionRequest } from "../shared/creatorRegionRequests";

export const digest = (value: unknown) => createHash("sha256")
  .update(typeof value === "string" || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest("hex");
const randomIndex = (seed: string, length: number) => parseInt(digest(seed).slice(0, 8), 16) % length;
const pairKey = (left: string, right: string) => JSON.stringify([left, right].sort());

export function makeSkeleton(regions: any[], seed: string, strategy: "tree-v1" | "backbone-v2" | "balanced-v3" = "backbone-v2", spaces: ScenarioMapSpaceBlueprint[] = []) {
  assert(regions.length && new Set(regions.map(r => r.id)).size === regions.length, "Unique regions required");
  assert(typeof seed === "string" && seed.length > 0 && seed.length <= 160, "Invalid topology seed");
  assert(regions.length <= 100 && regions.every(r => typeof r.id === "string" && r.id.trim() === r.id && r.id.length <= 60), "Invalid region IDs or count");
  const regionById = new Map(regions.map(r => [r.id, r]));
  const links = new Map<string, { left: string; right: string; kind: "route" | "portal" }>();
  for (const region of regions) {
    for (const id of [...(region.connectedRegionIds || []), ...regionParentIds(region)]) {
      const other = regionById.get(id);
      assert(other && id !== region.id, `Invalid region relation: ${region.id}/${id}`);
      const kind = region.mapSpaceId === other.mapSpaceId ? "route" : "portal";
      // Existing cross-space relations use the parent -> child orientation.
      const parentFirst = regionParentIds(region).includes(id);
      assert(kind !== "portal" || parentFirst || regionParentIds(other).includes(region.id), "Cross-space relation needs an existing parent/child relation");
      links.set(pairKey(region.id, id), {
        left: parentFirst ? id : region.id, right: parentFirst ? region.id : id, kind,
      });
    }
  }
  const slots: any[] = [];
  const endpoints = new Map<string, string>();
  const hasPlannedCounts = strategy === "balanced-v3"
    && regions.some(region => region.plannedLocationCount !== undefined);
  const hasPlannedNames = strategy === "balanced-v3"
    && regions.some(region => region.plannedSceneNames !== undefined);
  const legacyWideCountInput = !hasPlannedNames && regions.length > 1
    && regions.some(region => Number.isInteger(region.plannedLocationCount)
      && region.plannedLocationCount > CREATOR_REGION_SCENE_COUNT_MAX);
  const strictPlannedCounts = hasPlannedNames || hasPlannedCounts && !legacyWideCountInput;
  if (hasPlannedCounts) {
    assert(regions.every(region => Number.isInteger(region.plannedLocationCount)
      && region.plannedLocationCount >= (strictPlannedCounts ? CREATOR_REGION_SCENE_COUNT_MIN : 1)
      && region.plannedLocationCount <= (strictPlannedCounts ? CREATOR_REGION_SCENE_COUNT_MAX : 120)),
      strictPlannedCounts
        ? `program-topology-v2要求每个区域的plannedLocationCount为${CREATOR_REGION_SCENE_COUNT_MIN}至${CREATOR_REGION_SCENE_COUNT_MAX}的整数`
        : "旧版program-topology-v2的plannedLocationCount必须为1至120的整数");
  }
  if (hasPlannedNames) {
    assert(regions.every(region => Array.isArray(region.plannedSceneNames)),
      "program-topology-v2的plannedSceneNames必须为每个区域完整提供");
    assert(regions.every(region => {
      const names = region.plannedSceneNames!;
      return names.length === region.plannedLocationCount
        && names.length >= CREATOR_REGION_SCENE_COUNT_MIN
        && names.length <= CREATOR_REGION_SCENE_COUNT_MAX
        && names.every((name: unknown) => typeof name === "string"
          && name.trim().length > 0 && name.length <= 80)
        && new Set(names.map((name: string) => name.trim())).size === names.length;
    }), "program-topology-v2的plannedSceneNames必须与数量一致且不可重复");
  }
  for (const region of regions) {
    const balanced = strategy === "balanced-v3";
    // v2 with planned counts uses the LLM's 5-9 planning result as a fixed
    // slot count. Missing counts are retained only for legacy v2 drafts.
    const count = hasPlannedCounts
      ? region.plannedLocationCount
      : 5 + randomIndex(`${seed}:${region.id}:count`, 4);
    assert(Number.isInteger(count)
      && count >= (hasPlannedCounts ? (strictPlannedCounts ? CREATOR_REGION_SCENE_COUNT_MIN : 1) : 5)
      && count <= (hasPlannedCounts ? (strictPlannedCounts ? CREATOR_REGION_SCENE_COUNT_MAX : 120) : 8),
      `区域${region.name || region.id}缺少有效的场景数量`);
    assert(slots.length + count <= MAX_PRESET_LOCATIONS, "场景总数超过存储上限，未裁掉区域内容");
    const local = Array.from({ length: count }, (_, i) => ({
      id: `${region.id}_slot_${i + 1}`, regionId: region.id,
      name: hasPlannedNames ? region.plannedSceneNames[i].trim() : "",
      description: "", connections: [] as string[],
      x: i % 3, y: Math.floor(i / 3), z: 0,
      role: "other", generationMode: "text", openingMode: "natural_panorama", openingPriority: "optional",
      floorLabel: "", external: [] as any[],
    }));
    const externalCount = [...links.values()].filter(link => link.left === region.id || link.right === region.id).length;
    assert(externalCount <= 2 * count + 2, `区域${region.name || region.id}的${count}个场景不足以承担${externalCount}条对外关系`);
    // 2(n-1)+external exits, with n-h leaves, need at least ceil((n+external-2)/3) four-exit hubs.
    const hubs = Math.max(1, Math.ceil((count + externalCount - 2) / 3));
    assert(strategy !== "backbone-v2" || hubs <= count - 2, `Region ${region.id} lacks room for two destinations`);
    if (balanced) {
      // Start connected. Short side branches keep destinations without filling every junction.
      const branches = count >= 5 ? Math.min(Math.floor((count - 2) / 3), Math.floor(count / 6) + randomIndex(`${seed}:${region.id}:branches`, 2)) : 0;
      const spine = count - branches;
      const connect = (a: any, b: any) => { a.connections.push(b.id); b.connections.push(a.id); };
      for (let i = 1; i < spine; i++) connect(local[i - 1], local[i]);
      const junctions = local.slice(1, spine - 1).sort((a, b) =>
        digest(`${seed}:branch:${a.id}`).localeCompare(digest(`${seed}:branch:${b.id}`)));
      for (let i = spine; i < count; i++) connect(junctions[i - spine], local[i]);
    } else for (let i = 1; i < count; i++) {
      const parents = strategy === "tree-v1"
        ? local.slice(0, i).filter(node => node.connections.length < 3)
        : i < hubs ? [local[i - 1]] : local.slice(0, hubs).filter(node => node.connections.length < 4)
          .sort((a, b) => a.connections.length - b.connections.length
            || digest(`${seed}:${i}:${a.id}`).localeCompare(digest(`${seed}:${i}:${b.id}`)));
      const parent = strategy === "tree-v1"
        ? parents[randomIndex(`${seed}:${region.id}:edge:${i}`, parents.length)] : parents[0];
      assert(parent, "No attachment capacity");
      parent.connections.push(local[i].id);
      local[i].connections.push(parent.id);
    }
    const reservedLeaves = new Set(strategy === "backbone-v2" ? local.slice(hubs).map(node => node.id)
      : local.filter(node => node.connections.length === 1)
      .sort((a, b) => digest(`${seed}:${a.id}`).localeCompare(digest(`${seed}:${b.id}`)))
      .slice(0, balanced ? Math.min(Math.max(1, Math.floor(count / 5)), Math.floor((2 * count + 2 - externalCount) / 3)) : 2)
      .map(node => node.id));
    for (const link of links.values()) {
      const otherId = link.left === region.id ? link.right : link.right === region.id ? link.left : null;
      if (!otherId) continue;
      const choices = local.filter(node => !reservedLeaves.has(node.id) && node.connections.length + node.external.length < 4)
        .sort((a, b) => (a.connections.length + a.external.length) - (b.connections.length + b.external.length)
          || digest(`${seed}:${otherId}:${a.id}`).localeCompare(digest(`${seed}:${otherId}:${b.id}`)));
      assert(choices.length, `Region ${region.id} lacks endpoint capacity; no content request may start`);
      choices[0].external.push({ regionId: otherId, kind: link.kind });
      endpoints.set(`${region.id}:${otherId}`, choices[0].id);
    }
    if (balanced && count >= 6 && randomIndex(`${seed}:${region.id}:loop`, 4) === 0) {
      const candidates = local.filter(node => !reservedLeaves.has(node.id) && node.connections.length + node.external.length < 3)
        .sort((a, b) => a.connections.length + a.external.length - b.connections.length - b.external.length
          || digest(`${seed}:loop:${a.id}`).localeCompare(digest(`${seed}:loop:${b.id}`)));
      const left = candidates[0];
      const right = left && candidates.find(node => node !== left && !left.connections.includes(node.id));
      if (right) { left.connections.push(right.id); right.connections.push(left.id); }
    }
    slots.push(...local.map(node => {
      const total = node.connections.length + node.external.length;
      return { ...node, internalNeighbors: [...node.connections], totalExits: total,
        connectionRole: total === 1 ? "leaf" : total >= 3 ? "hub" : "ordinary",
        structuralUse: total === 1 ? "terminal" : total >= 3 ? "public-junction" : "shared-access",
      };
    }));
  }
  const byId = new Map(slots.map(node => [node.id, node]));
  const portals: any[] = [];
  for (const link of links.values()) {
    const left = endpoints.get(`${link.left}:${link.right}`)!;
    const right = endpoints.get(`${link.right}:${link.left}`)!;
    if (link.kind === "route") {
      byId.get(left).connections.push(right);
      byId.get(right).connections.push(left);
    } else {
      const childSpace = spaces.find(space => space.id === regionById.get(link.right).mapSpaceId);
      portals.push({
        id: `skeleton_portal_${link.left}_${link.right}`, sourceLocationId: left, targetLocationId: right,
        parentSpaceId: regionById.get(link.left).mapSpaceId, childSpaceId: regionById.get(link.right).mapSpaceId,
        direction: childSpace?.parentRelation === "above" ? "up" : childSpace?.parentRelation === "below" ? "down"
          : childSpace?.parentRelation === "special" ? "special" : "inward",
        label: `前往${regionById.get(link.right).name}`, visibleFeature: "",
      });
    }
  }
  const skeleton = {
    seed, strategy, regions: structuredClone(regions), slots, mapPortals: portals,
    ...(strictPlannedCounts ? { sceneCountContract: CREATOR_SCENE_COUNT_CONTRACT } : {}),
  };
  inspectSkeleton(skeleton);
  return skeleton;
}

export function prepareTopology(regions: any[], seed: string, spaces: ScenarioMapSpaceBlueprint[] = [], version: 1 | 2 = 1): CreatorTopologyDraft {
  const skeleton = makeSkeleton(regions, seed, version === 2 ? "balanced-v3" : "backbone-v2", spaces);
  return { version, seed, regionKey: creatorTopologyRegionKey(regions, version),
    locations: skeleton.slots, mapPortals: skeleton.mapPortals,
    ...(skeleton.sceneCountContract
      ? { sceneCountContract: CREATOR_SCENE_COUNT_CONTRACT as typeof CREATOR_SCENE_COUNT_CONTRACT }
      : {}) };
}

export function inspectSkeleton(skeleton: ReturnType<typeof makeSkeleton>) {
  const ids = new Set(skeleton.slots.map(node => node.id));
  assert.equal(ids.size, skeleton.slots.length);
  const adjacency = new Map<string, Set<string>>(skeleton.slots.map(node => [node.id, new Set(node.connections)]));
  for (const node of skeleton.slots) for (const id of node.connections) {
    assert(ids.has(id) && id !== node.id && adjacency.get(id)!.has(node.id), "Invalid or one-sided connection");
  }
  for (const portal of skeleton.mapPortals) {
    assert(ids.has(portal.sourceLocationId) && ids.has(portal.targetLocationId));
    adjacency.get(portal.sourceLocationId)!.add(portal.targetLocationId);
    adjacency.get(portal.targetLocationId)!.add(portal.sourceLocationId);
  }
  const seen = new Set<string>([skeleton.slots[0].id]);
  for (const id of seen) for (const next of adjacency.get(id)!) seen.add(next);
  assert.equal(seen.size, ids.size, "Global graph is disconnected");
  for (const node of skeleton.slots) {
    assert.equal(adjacency.get(node.id)!.size, node.totalExits);
    assert(node.totalExits >= (ids.size === 1 ? 0 : 1) && node.totalExits <= 4);
  }
  for (const region of skeleton.regions) {
    const local = skeleton.slots.filter(node => node.regionId === region.id);
    const legacyWideCountInput = skeleton.strategy === "balanced-v3"
      && !skeleton.sceneCountContract
      && skeleton.regions.some(region => region.plannedLocationCount !== undefined);
    const min = skeleton.sceneCountContract
      ? CREATOR_REGION_SCENE_COUNT_MIN
      : legacyWideCountInput ? 1 : 5;
    const max = skeleton.sceneCountContract
      ? CREATOR_REGION_SCENE_COUNT_MAX
      : legacyWideCountInput ? 120 : 8;
    assert(local.length >= min && local.length <= max);
    const visited = new Set<string>([local[0].id]);
    const localById = new Map(local.map(node => [node.id, node]));
    for (const id of visited) for (const next of localById.get(id)!.internalNeighbors) visited.add(next);
    assert.equal(visited.size, local.length, "Region must be internally connected");
  }
  const issues = validateCreatorLocationGraph(skeleton.regions, skeleton.slots, skeleton.mapPortals);
  assert.deepEqual(issues, [], "Production graph validation");
  return { scenes: ids.size, reachable: seen.size, maxExits: Math.max(...[...adjacency.values()].map(set => set.size)) };
}

export function fillPrompt(originalPrompt: string, skeleton: ReturnType<typeof makeSkeleton>, regionId: string | string[],
  _savedLocations: any[] = []) {
  const batched = Array.isArray(regionId);
  const regionIds = batched ? regionId : [regionId];
  if (batched) assertCreatorRegionRequest(regionIds.map(id => ({ id })), skeleton.regions);
  const schemaStart = originalPrompt.indexOf("完整输出格式：");
  assert(schemaStart >= 0);
  const removed: string[] = [];
  const omit = [
    "本次任务同时负责", "connections 只连接", "每个 connections 数组", "connectionCandidateRegionIds 登记",
    "visualFacts 只记录当前地点自身", "请把这项要求落实到",
    "- description 不叙述", "- visualFacts 与路线严格分开",
    "- 本次自动决定场景数量", "- 完整返回下方合同字段", "- 本区域需要承担",
    "- 请为每个需要互通的邻区", "- 普通地点不要标记为入口候选", "- connectionCandidateRegionIds",
    "- 请为每个地点标记 connectionRole", "- 当前区域内所有地点必须通过 connections",
    "- generationMode 在本阶段", "- 只在目标区域看起来适合作为世界起点",
    "- 只生成目标区域内的 locations", "- 内部、跨区域、跨层与返回路线",
    "- openingMode 使用",
    "全卡美术提示词：", "人物美术规则：",
  ];
  const lines = originalPrompt.slice(0, schemaStart).split("\n").filter(line => {
    if (omit.some(prefix => line.trim().startsWith(prefix))) { removed.push(line); return false; }
    return true;
  });
  const sparseIndex = lines.findIndex(line => line.includes("低密度区域允许只返回一个完整地点"));
  assert(sparseIndex >= 0);
  removed.push(lines[sparseIndex]);
  lines[sparseIndex] = lines[sparseIndex].replace("，低密度区域允许只返回一个完整地点", "");
  const batchSlots = skeleton.slots.filter(node => regionIds.includes(node.regionId));
  const fixedNames = batchSlots.length > 0
    && batchSlots.every(node => typeof node.name === "string" && node.name.trim());
  const slots = batchSlots.map(node => ({
    id: node.id,
    ...(batched ? { regionId: node.regionId } : {}),
    ...(fixedNames ? { fixedName: node.name } : {}),
    useConstraint: node.structuralUse === "terminal" ? "独立末端，可放置房间或室外目的地"
      : node.structuralUse === "public-junction" ? "公共分流空间" : "允许相关功能自然互通",
    internalNeighbors: node.internalNeighbors,
    external: node.external.map((entry: any) => ({
      ...entry, regionName: skeleton.regions.find(region => region.id === entry.regionId).name,
    })),
  }));
  const contract = [
    "本次实验：连接已经由程序完成。你只为这些固定位置设计地点身份和原模板内容，不负责设计或输出路线。",
    `必须恰好返回以下${slots.length}个id，各一次；不新建、删除、合并、改号或改区域。`,
    fixedNames
      ? "这些位置的名称已经由区域规划和程序固定。name字段可以省略；如果填写，必须逐字使用固定结构中的fixedName，程序会保留固定名称，不接受重新命名。"
      : "",
    fixedNames
      ? "先通读本区整个结构，再为固定名称对应的地点补全内容。独立末端可为房间或室外目的地；非末端必须容许所连空间之间的合理通行，可以有实际功能，不要全部写成走廊。"
      : "先通读本区整个结构再一起命名。独立末端可为房间或室外目的地；非末端必须容许所连空间之间的合理通行，可以有实际功能，不要全部写成走廊。",
    "地点身份还未决定，可把必须保留的原有地点安排到适合的位置。不能把卧室变成无关空间的必经路，不把同一房间拆成多个视角凑数。保留区域资料中的重点，少量普通空间补充须在notes中标明推断。",
    "先把必须实际进入的重要店铺、教室、书房、居室等安排在独立末端，再为公共空间命名。只在街道外景里提到一个店名，不等于生成了该店的室内场景；不能以此替代明确要求的内部场所。不能把整座宅邸作为一个室内房间。",
    "相关功能房间可以合理互通，但安静研究或作业空间不作整个无关生活区的必经路。不为表示分流就把有意义的房间全部改成无内容的走廊。",
    "external是已经安排的跨区通路。portal只表示跨地图空间的出入口，不自动代表魔法传送。设计必须有世界设定允许的实际通行方式，不能把远眺当通路，不能发明特殊能力。",
    "visualFacts仍只描述自身可见空间，不列id、相邻地名或出口数字；可见的开放或封闭边界不能与固定结构相矛盾。不要为了标识多条抽象邻接关系而画出无依据的多扇门。",
    "description同样只写当前场所是什么、用途及特点，不写从哪里来、通向哪里。真实连接由程序另行展示，description与visualFacts不要重复叙述一份路线或提到其他槽位的地点名。",
    "如果固定结构或数量确实无法容纳区域必须保留的内容，返回conflict说明；不得默默丢掉重点或写出假通路。没有冲突时conflict为null。",
    `固定结构：${JSON.stringify(slots)}`,
    `${batched ? "每区单独交付，每个regionId恰好一项；某一区确实冲突时仅在该区写conflict，其他区域仍完整返回。只返回JSON：" : "只返回JSON："}${JSON.stringify(batched
      ? { regions: [{ regionId: "本批区域id", locations: [{ id: "原样固定id", ...(fixedNames ? {} : { name: "地点名" }), description: "原模板的一两句场所身份、生活用途与特点", visualFacts: { spaceType: "明确室内或室外的普通空间类型" }, role: "other" }], notes: [], conflict: null }] }
      : { locations: [{ id: "原样固定id", name: "地点名", description: "原模板的一两句场所身份、生活用途与特点", visualFacts: { spaceType: "明确室内或室外的普通空间类型" }, role: "home | market | transit | safe | danger | service | landmark | other" }], notes: ["具体取舍或推断，最多3条"], conflict: null })}。`,
    `视觉事实的可选字段沿用上文原模板，按必要性填写。只返回示例所列内容字段；locations条目里的regionId、connectionRole、坐标、connections、入口、空间归属和其他程序结构元数据由程序写入，不要输出。${fixedNames ? "如果返回name，只能与固定结构中的fixedName相同。" : ""}${batched ? "外层regions的每一项必须保留regionId，用来对应本批区域。" : ""}`,
    "role只从home、market、transit、safe、danger、service、landmark、other中选一个词；useConstraint是位置限制，不是role的可选值。home既可表示居室也可表示室外居住区，是否适合通行必须按真实空间用途判断。",
  ].join("\n\n");
  const prompt = `${lines.join("\n")}\n\n${contract}`;
  assert(!prompt.includes("下一阶段") && !prompt.includes("最终连接阶段"));
  return { prompt, removed, schemaReplaced: originalPrompt.slice(schemaStart), slots };
}

export function normalizeBatchFillResponse(
  skeleton: ReturnType<typeof makeSkeleton>,
  regionIds: string[],
  raw: any,
) {
  assert(raw && typeof raw === "object" && !Array.isArray(raw), "Batch response must be an object");
  if (Array.isArray(raw.regions)) return raw;
  assert(Array.isArray(raw.locations), "Batch response requires regions or locations");

  const requested = new Set(regionIds);
  const slotsById = new Map(
    skeleton.slots
      .filter(slot => requested.has(slot.regionId))
      .map(slot => [slot.id, slot]),
  );
  const grouped = new Map<string, any[]>(regionIds.map(id => [id, []]));
  const seen = new Set<string>();
  for (const location of raw.locations) {
    assert(location && typeof location === "object" && !Array.isArray(location),
      "Legacy batch location must be an object");
    const id = typeof location.id === "string" ? location.id : "";
    const slot = slotsById.get(id);
    assert(slot, "Legacy batch location id must match one fixed slot in the requested regions");
    assert(!seen.has(id), "Duplicate legacy batch location");
    seen.add(id);
    if (location.regionId !== undefined) {
      assert(location.regionId === slot.regionId,
        "Legacy batch location regionId conflicts with its fixed slot");
    }
    grouped.get(slot.regionId)!.push(location);
  }
  assert(seen.size === slotsById.size, "Legacy batch locations must fill every fixed slot exactly once");

  return {
    ...raw,
    regions: regionIds.map(regionId => ({
      regionId,
      locations: grouped.get(regionId)!,
      ...(raw.conflict != null ? { conflict: raw.conflict } : {}),
      ...(Array.isArray(raw.notes) ? { notes: raw.notes } : {}),
    })),
  };
}

export function mergeFillBatch(skeleton: ReturnType<typeof makeSkeleton>, regionIds: string[], raw: any,
  _briefIds?: string[], _worldStyle?: unknown) {
  assertCreatorRegionRequest(regionIds.map(id => ({ id })), skeleton.regions);
  const normalized = normalizeBatchFillResponse(skeleton, regionIds, raw);
  assert(normalized.regions.every((row: any) => row && regionIds.includes(row.regionId)), "Unknown batch region");
  assert(new Set(normalized.regions.map((row: any) => row.regionId)).size === normalized.regions.length,
    "Duplicate batch region");
  const filled = regionIds.map(regionId => {
    try {
      const row = normalized.regions.find((row: any) => row.regionId === regionId);
      assert(row, "Missing batch region");
      return { regionId, ...mergeFill(skeleton, regionId, row) };
    } catch (error) {
      return { regionId, error: error instanceof Error ? error.message : String(error), locations: [], notes: [] };
    }
  });
  return filled;
}

export function mergeFill(skeleton: ReturnType<typeof makeSkeleton>, regionId: string, raw: any) {
  if (raw?.conflict) throw new Error(`Content conflict: ${String(raw.conflict)}`);
  assert(raw && typeof raw === "object" && !Array.isArray(raw), "Scene fill must be an object");
  const local = skeleton.slots.filter(node => node.regionId === regionId);
  assert(Array.isArray(raw.locations) && raw.locations.length === local.length, "Must fill each fixed slot");
  // The program owns topology and entry metadata. LLM output is content-only;
  // legacy responses may still contain structural keys, but they are ignored.
  const contentKeys = ["id", "name", "description", "visualFacts", "role"];
  const names = new Set<string>(), used = new Set<string>();
  const normalizationNotes: string[] = [];
  const locations = raw.locations.map((row: any) => {
    assert(row && typeof row === "object" && !Array.isArray(row), "Scene content must be an object");
    const slot = local.find(node => node.id === row.id);
    assert(slot && !used.has(row.id), "Unknown or duplicate slot");
    used.add(row.id);
    const fixedName = typeof slot.name === "string" && slot.name.trim() ? slot.name.trim() : undefined;
    const suppliedName = typeof row.name === "string" ? row.name.trim() : "";
    const name = fixedName || suppliedName;
    assert(name && name.length <= 80 && !names.has(name), "Unique name required");
    if (fixedName && suppliedName && suppliedName !== fixedName) {
      normalizationNotes.push(`${row.id}的场景名称按区域规划固定为“${fixedName}”，未采用模型返回的改名。`);
    }
    names.add(name);
    assert(typeof row.description === "string" && row.description.trim(), "Description required");
    const facts = row.visualFacts;
    assert(facts && typeof facts === "object" && !Array.isArray(facts) && typeof facts.spaceType === "string" && facts.spaceType.trim(), "Space type required");
    const factKeys = ["spaceType", "viewpoint", "viewFocus", "visibleContinuation", "visibleStructure", "visibleObjects"];
    for (const key of ["viewpoint", "viewFocus", "visibleContinuation"]) assert(facts[key] == null || typeof facts[key] === "string");
    for (const key of ["visibleStructure", "visibleObjects"]) {
      assert(facts[key] == null || Array.isArray(facts[key])
        && facts[key].every((text: unknown) => typeof text === "string" && text.trim()));
    }
    assert(typeof row.role === "string" && row.role.trim(), `${row.id}缺少地点分类文字`);
    const role = normalizeRole(row.role);
    assert(!["start", "goal"].includes(role), `${row.id}不能由场景填空指定开局或目标`);
    if (role !== row.role) normalizationNotes.push(`${row.id}（${name}）的分类“${row.role.slice(0, 80)}”按既有分类规则保存为“${role}”；正文和固定连接未改变，内容仍需核对。`);
    return { ...structuredClone(slot),
      ...Object.fromEntries(contentKeys.filter(key => key !== "visualFacts" && key !== "name").map(key => [key, row[key]])),
      name,
      role,
      visualFacts: Object.fromEntries(factKeys.filter(key => facts[key] != null).map(key => [key, facts[key]])),
    };
  });
  assert(raw.notes == null || Array.isArray(raw.notes)
    && raw.notes.every((note: unknown) => typeof note === "string"), "Invalid planning notes");
  const merged = { ...skeleton, slots: skeleton.slots.map(slot => locations.find((row: any) => row.id === slot.id) || slot) };
  inspectSkeleton(merged);
  return { locations, notes: [...(raw.notes || []), ...normalizationNotes] };
}
