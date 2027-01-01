import { CREATOR_MAX_SCENE_EXITS } from "../shared/creatorConnectionPolicy";

// This is feedback for the model, never a program that invents or rewires doors.
export function connectedGraphFeedback(draft: any, fourExitHubs: boolean) {
  const locations: any[] = draft.locations;
  const byId = new Map(locations.map(location => [location.id, location]));
  const neighbors = new Map(locations.map(location => [location.id, new Set<string>()]));
  const crossFloor: string[] = [];
  for (const edge of draft.circulationPlan.edges) {
    const from = byId.get(edge.from), to = byId.get(edge.to);
    neighbors.get(edge.from)?.add(edge.to);
    neighbors.get(edge.to)?.add(edge.from);
    if (from && to && from.z !== to.z && from.accessKind !== "vertical" && to.accessKind !== "vertical") {
      crossFloor.push(`${from.id}(${from.name},z=${from.z}) ↔ ${to.id}(${to.name},z=${to.z}) 缺少实际垂直交通场景`);
    }
  }
  return {
    nodes: locations.map(location => {
      const internal = [...neighbors.get(location.id)!];
      const external = (draft.endpoints || []).filter((endpoint: any) => endpoint.locationId === location.id).length;
      const maximum = location.accessKind === "private" ? 1
        : fourExitHubs && ["circulation", "vertical"].includes(location.accessKind) ? CREATOR_MAX_SCENE_EXITS : 3;
      return { id: location.id, name: location.name, accessKind: location.accessKind, z: location.z,
        internal, external, total: internal.length + external, maximum, free: maximum - internal.length - external };
    }),
    crossFloor,
  };
}

export function canRepairConnectedGraph(draft: any, strategy: string, reason: string) {
  return ["typed-single-graph-v5", "typed-single-graph-v6"].includes(strategy)
    && /出口|跨层连接|连通|可达|骨架/.test(reason)
    && Array.isArray(draft?.locations) && draft.locations.length > 0
    && draft.locations.every((location: any) => typeof location.id === "string" && typeof location.name === "string"
      && ["private", "destination", "service", "circulation", "vertical"].includes(location.accessKind)
      && Number.isInteger(location.z))
    && new Set(draft.locations.map((location: any) => location.id)).size === draft.locations.length
    && Array.isArray(draft.circulationPlan?.edges) && Array.isArray(draft.endpoints);
}

export function buildConnectedGraphRepairPrompt(base: string, draft: any, reason: string, fourExitHubs: boolean) {
  return `${base}

【本次仅修正连接，不重新输出整区正文】
上面的世界、作者要求和空间规则继续有效；本次输出格式改为下面的增量格式。
实际校验错误：${reason}
程序计算的全部出口与跨层问题：${JSON.stringify(connectedGraphFeedback(draft, fourExitHubs))}
原稿：${JSON.stringify(draft)}

逐项处理程序表中的超限和跨层问题。free为负说明必须改接；把分支移到free=0的地点只会转移超限。不是修改notes里的数字。
优先让已有且有空余的公共门厅、庭院、楼梯等承担合理分流；不能让私人卧室、无关厨房或研究空间成为公共通道。地下室等跨层目的地必须接入真实vertical楼梯场景，不能只在说明中写“有楼梯”。新增楼梯等必须有实际用途，不为每个门造空走廊。
只返回一个JSON：
{"circulationPlan":{"edges":[{"from":"原或新增ID","to":"原或新增ID"}]},"locationUpdates":[{"id":"原ID","description":"与修正后的路线一致的说明"}],"addedLocations":[],"endpoints":[],"notes":[]}
circulationPlan.edges返回完整修正后的唯一边表，每条无向边一次。locationUpdates只写路线变化后需要同步描述的旧场景，不改id/name/accessKind/z，不删除场景。addedLocations仅放确有必要新增的公共交通场景，字段沿用原locations合同，ID沿用本区__add前缀；无新增为空数组。不要输出locations。
endpoints完整保留全部固定通路及其可见入口；如需换本区接入点，说明同步更新，不能改变passageId。全部原场景必须由真实入口可达。不要把已知违规或待调整的边留在结果里。`;
}

export function applyConnectedGraphRepair(draft: any, patch: any) {
  if (typeof patch?.conflict === "string" && patch.conflict.trim()) throw new Error(patch.conflict);
  if (!patch || patch.locations !== undefined || !Array.isArray(patch.circulationPlan?.edges)
    || !Array.isArray(patch.locationUpdates) || !Array.isArray(patch.addedLocations) || !Array.isArray(patch.endpoints)) {
    throw new Error("连接局部修正缺少完整边表或增量字段，未替换原稿。");
  }
  const updates = new Map<string, string>();
  const ids = new Set(draft.locations.map((location: any) => location.id));
  for (const update of patch.locationUpdates) {
    if (!ids.has(update?.id) || updates.has(update.id) || typeof update.description !== "string" || !update.description.trim()
      || Object.keys(update).some(key => !["id", "description"].includes(key))) {
      throw new Error("连接局部修正只能更新已存在场景的说明，不能改名、改变用途或楼层。");
    }
    updates.set(update.id, update.description);
  }
  for (const location of patch.addedLocations) {
    if (ids.has(location?.id) || !["circulation", "vertical"].includes(location?.accessKind)) {
      throw new Error("连接修正新增项必须是具有新ID的公共交通场景。");
    }
    ids.add(location.id);
  }
  return { ...draft, circulationPlan: patch.circulationPlan, endpoints: patch.endpoints,
    notes: patch.notes || draft.notes,
    locations: [...draft.locations.map((location: any) => updates.has(location.id)
      ? { ...location, description: updates.get(location.id) } : location), ...patch.addedLocations] };
}
