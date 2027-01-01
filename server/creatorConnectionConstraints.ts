import { solve, type Constraint } from "yalps";

export const CONSTRAINED_CONNECTIONS = "candidate-constraints-v1" as const;

const invalid = (message: string): never => { throw new Error(`连接候选：${message}`); };
const requiredText = (value: unknown) => typeof value === "string" && value.trim().length > 0;
const validPreference = (value: unknown) => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 100;

export function solveConnectionCandidates(raw: any, locations: any[], tasks: any[]) {
  if (raw?.conflict) throw Object.assign(new Error(`连接语义冲突：${String(raw.conflict)}`), { creatorSemanticConflict: true });
  if (!locations.length || locations.length > 120) invalid("场景数须为1至120。");
  const ids = new Map(locations.map((location, index) => [location.id, index]));
  if (ids.size !== locations.length) invalid("场景编号重复。");
  if (!Array.isArray(raw?.sceneLimits) || raw.sceneLimits.length !== locations.length
    || !Array.isArray(raw?.routeOptions) || !Array.isArray(raw?.neighborOptions)) invalid("缺少完整的场景容量、候选通路或邻区入口数组。");
  if (raw.routeOptions.length > locations.length * 4) invalid("内部候选超过每景平均4条，请仅提供有依据的通路。");
  const constraints: Record<string, Constraint> = { edges: { max: locations.length + 1 } };
  const variables: Record<string, Record<string, number>> = {};
  const binaries: string[] = [];
  const limits = new Map<string, number>();
  for (const row of raw.sceneLimits) {
    if (!ids.has(row.locationId) || limits.has(row.locationId) || !requiredText(row.reason)
      || !["public", "functional", "private"].includes(row.accessKind)
      || !Number.isInteger(row.maxExits) || row.maxExits < 1
      || row.maxExits > (row.accessKind === "public" ? 4 : row.accessKind === "functional" ? 3 : 1)) invalid(`场景用途或出口上限无效：${JSON.stringify(row)}`);
    limits.set(row.locationId, row.maxExits);
  }
  locations.forEach((location, index) => {
    constraints[`degree${index}`] = { max: limits.get(location.id)! };
    constraints[`flow${index}`] = { equal: index === 0 ? locations.length - 1 : -1 };
  });
  const pairs = new Set<string>();
  raw.routeOptions.forEach((edge: any, index: number) => {
    const left = ids.get(edge.sourceLocationId), right = ids.get(edge.targetLocationId);
    const key = [edge.sourceLocationId, edge.targetLocationId].sort().join("|");
    if (left === undefined || right === undefined || left === right || pairs.has(key)
      || !requiredText(edge.reason) || typeof edge.required !== "boolean" || !validPreference(edge.preference)) invalid(`内部候选无效或重复：${JSON.stringify(edge)}`);
    pairs.add(key);
    const selected = `edge${index}`, forward = `forward${index}`, backward = `backward${index}`;
    binaries.push(selected);
    variables[selected] = {
      cost: 1000 + 100 - edge.preference, edges: 1,
      [`degree${left}`]: 1, [`degree${right}`]: 1,
      [forward]: -(locations.length - 1), [backward]: -(locations.length - 1),
    };
    if (edge.required) {
      constraints[`required${index}`] = { equal: 1 };
      variables[selected][`required${index}`] = 1;
    }
    constraints[forward] = { max: 0 };
    constraints[backward] = { max: 0 };
    // Flow can traverse only a selected physical route; all scenes consume one unit.
    variables[forward] = { [forward]: 1, [`flow${left}`]: 1, [`flow${right}`]: -1 };
    variables[backward] = { [backward]: 1, [`flow${right}`]: 1, [`flow${left}`]: -1 };
  });
  const tasksByKey = new Map(tasks.map(task => [`${task.connectionKind}:${task.regionId}`, task]));
  if (raw.neighborOptions.length !== tasks.length) invalid("邻区入口任务数量不匹配。");
  const seenTasks = new Set<string>();
  raw.neighborOptions.forEach((entry: any, index: number) => {
    const taskKey = `${entry.connectionKind}:${entry.regionId}`;
    if (!tasksByKey.has(taskKey) || seenTasks.has(taskKey) || !Array.isArray(entry.choices)
      || !entry.choices.length || entry.choices.length > 4) invalid(`缺失或重复的邻区入口任务：${taskKey}`);
    seenTasks.add(taskKey);
    constraints[`task${index}`] = { equal: 1 };
    const seenChoices = new Set<string>();
    entry.choices.forEach((choice: any, candidate: number) => {
      const scene = ids.get(choice.locationId);
      if (scene === undefined || seenChoices.has(choice.locationId) || !requiredText(choice.visibleBoundary)
        || !requiredText(choice.reason) || !validPreference(choice.preference)) invalid(`入口候选缺少场景、通行依据或实体边界：${JSON.stringify(choice)}`);
      seenChoices.add(choice.locationId);
      const key = `endpoint${index}_${candidate}`;
      binaries.push(key);
      variables[key] = { cost: 100 - choice.preference, [`task${index}`]: 1, [`degree${scene}`]: 1 };
    });
  });
  const startedAt = Date.now();
  const solution = solve({ direction: "minimize", objective: "cost", constraints, variables, binaries },
    { timeout: 2000, maxIterations: 10000, maxPivots: 10000, tolerance: 0.01 });
  if (!["optimal", "timedout"].includes(solution.status) || !Number.isFinite(solution.result)) {
    invalid(solution.status === "infeasible"
      ? "在当前候选与出口预算内不存在连通方案。只补充有原文依据的候选或纠正错误用途判断；不得编造门或把独立空间硬连。"
      : `求解暂未得到可验证方案（${solution.status}），不等于证明无解。`);
  }
  const values = new Map(solution.variables);
  const selected = (key: string) => {
    const value = values.get(key) || 0;
    if (Math.abs(value - Math.round(value)) > 1e-6 || value < -1e-6 || value > 1 + 1e-6) invalid("求解结果不是合法整数方案。");
    return value > 0.5;
  };
  const routePairs = raw.routeOptions.filter((_: any, index: number) => selected(`edge${index}`))
    .map((edge: any) => ({ sourceLocationId: edge.sourceLocationId, targetLocationId: edge.targetLocationId }));
  const neighborEndpoints = raw.neighborOptions.map((entry: any, index: number) => {
    const chosen = entry.choices.filter((_: any, candidate: number) => selected(`endpoint${index}_${candidate}`));
    if (chosen.length !== 1) invalid("求解结果遗漏或重复分配邻区入口。");
    return { regionId: entry.regionId, connectionKind: entry.connectionKind,
      locationId: chosen[0].locationId, visibleBoundary: chosen[0].visibleBoundary };
  });
  const adjacency = new Map(locations.map(location => [location.id, new Set<string>()]));
  for (const edge of routePairs) {
    adjacency.get(edge.sourceLocationId)!.add(edge.targetLocationId);
    adjacency.get(edge.targetLocationId)!.add(edge.sourceLocationId);
  }
  const visited = new Set([locations[0].id]);
  for (const id of visited) for (const neighbor of adjacency.get(id)!) visited.add(neighbor);
  if (visited.size !== locations.length || routePairs.length > locations.length + 1) invalid("求解结果未通过独立连通验算。");
  for (const [id, neighbors] of adjacency) {
    if (neighbors.size + neighborEndpoints.filter((entry: any) => entry.locationId === id).length > limits.get(id)!) invalid("求解结果未通过独立出口验算。");
  }
  raw.routeOptions.forEach((edge: any, index: number) => { if (edge.required && !selected(`edge${index}`)) invalid("求解结果遗漏必须通路。"); });
  return {
    routePairs, neighborEndpoints, notes: Array.isArray(raw.notes) ? raw.notes : [],
    candidatePlan: raw, constraintAudit: { status: solution.status, elapsedMs: Date.now() - startedAt, selectedEdges: routePairs.length },
  };
}

export function buildConnectionCandidatePrompt(context: {
  region: any; locations: any[]; tasks: any[]; world: string; wish: string; notes: string; rules: string; authorContext?: string;
}) {
  return [
    "根据已有场景事实设计本区域可采用的真实通路。你负责空间语义；程序从你明确允许的候选中计算稀疏、连通且不超出口的最终方案。本轮不改场景正文、不增删地点、不编造特殊通路。",
    "原有connections只是路线初稿，不是必须保留的事实。请区分必须通路与可取舍通路；required=true只用于已有设定确实要求直接连接的路线。某处有5条合理候选不等于5条都必须选中。",
    "为每个场景返回sceneLimits：public是真正的公共分流空间，maxExits最多4；functional为有独立用途的功能场景，最多3；private为私人居室，本轮最多1。大部分场景应为1至2口；maxExits是合理上限，不是配额。reason解释用途及已有通行面，不能靠改标签绕过私密或封闭事实。",
    "routeOptions只列原文有依据的内部通路，每条含required、preference(1至100)及reason。允许给出少量同样自然的替代路线，不把所有场景两两配对。程序不会发明缺失的边。跨区域入口与内部路线共同占用同一个出口预算。",
    "内部通路是无向边；同一对场景只写一次，不再反向重复，也不连接场景自身。",
    "每个neighbor任务给1至4个合理本区入口候选，choices内只引用本区场景；每个候选含locationId、visibleBoundary、reason、preference。程序恰好选一个，不改变邻区关系。不要猜邻区场景编号。",
    "只有可见而不可进入的远眺、封闭边界或未知开启方法不能作为入口。不能让无关公共通路穿过卧室或独立建筑。独立异界不能为了区内连通而虚构公共中转场。",
    "固定场景确实与必要通路冲突时返回conflict明确原因。不得仅因为初稿超出4口就宣布无解，应先考虑已有事实允许的替代路线。没有可证明的替代时也不强行制造成功。",
    context.rules,
    `玩家原句：${context.wish}\n世界背景：${context.world}\n本区已有备注：${context.notes}`,
    `作者的地点设计要求与本次补充：${context.authorContext || "无"}`,
    `当前区域：${JSON.stringify(context.region)}`,
    `本区域固定场景：${JSON.stringify(context.locations)}`,
    `必要邻区任务：${JSON.stringify(context.tasks)}`,
    '只返回JSON：{"sceneLimits":[{"locationId":"本区id","accessKind":"public或functional或private","maxExits":3,"reason":"已有用途与通行面"}],"routeOptions":[{"sourceLocationId":"本区id","targetLocationId":"本区id","required":false,"preference":80,"reason":"实体通行依据"}],"neighborOptions":[{"regionId":"邻区id","connectionKind":"route或portal","choices":[{"locationId":"本区id","visibleBoundary":"实体通行边界","preference":80,"reason":"为何可经此进入邻区"}]}],"notes":[],"conflict":null}',
    "全部字段名、数组和布尔类型严格遵守示例。sceneLimits覆盖全部场景，neighborOptions覆盖全部邻区任务。notes不代替结构字段，也不能在notes中撤回已列通路。",
  ].join("\n\n");
}
