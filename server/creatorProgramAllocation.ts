import { ROUTINE_ACTIVITY_BRIEF } from "./scene/stagingBriefs";
import { solve, type Constraint } from "yalps";
import { buildProfileAllocationPrompt, inspectProfileAllocation, type ProfileAllocationInput } from "./creatorProfileAllocation";

const fail = (message: string): never => {
  throw Object.assign(new Error(message), { code: "CHARACTER_ALLOCATION_CONFLICT" });
};

export function buildProgramCandidatePrompt(input: ProfileAllocationInput) {
  const original = buildProfileAllocationPrompt(input);
  const context = original.slice(original.indexOf("玩家原话："), original.indexOf("只返回JSON："));
  return [
    "读取完整人物设定与全部场景，为所有人物一次性提供有依据的活动候选，不输出最终人数分配。程序只从这些候选中选择，不会自行增加人物与地点关系。",
    "每人给3至20个不同的真实场景候选，通常提供6至10个以留下取舍空间；没有依据就不凑数。targets给该人希望实际采用的地点数，3至12，通常4至6，不是全部人的固定配额。候选数至少为target，且应包含所有必须保留的场所。",
    "每个候选为[场景完整标识,优先级1至100整数,a或f,具体活动依据]。a仅用于档案明确的居所、经营地或不可替代职责；f为可以取舍的合理访问。常住某区域不等于必须在其中某个公共房间，熟人关系和偶尔参拜不是固定职责。不得把真实共同居所降为f。",
    "程序最终保证每人至少3处、最多target处，每场所有时段合计最多3位不同人物。候选暂时重合可以，不需要你心算全部名额；但四人的明确居所同落一景是真实冲突，不能靠错开时间化解。",
    "先依据人物经历、生活、关系和实际通路判断合理性，再给优先级。不能为了容量安排陌生人去无关地区，不能只因理论上会飞就跨入未知或受限异界。优先级是取舍偏好，不是最后的活动频率。",
    ROUTINE_ACTIVITY_BRIEF,
    "每人核心作息最多3段，只引用a地点，字段沿用原格式；没有明确职责就为空。presenceRules只概括不依赖可选地点是否入选的生活规律，不声称全部候选都已安排。不能改写身份、性格或说话方式。",
    "同一人不得重复引用同一地点；人物和场景完整标识必须原样复制。所有人物都要覆盖，不新增、删除、改名或发明地点。所有必需关系有原档案依据；真正无法满足时conflict明确说明。",
    context,
    '只返回JSON：{"p":[["p1:人物原名",[["s1:场景原名",90,"a","具体依据"],["s2:场景原名",70,"f","具体依据"],["s3:场景原名",60,"f","具体依据"]],[],"日常规律"]],"targets":[["p1:人物原名",3]],"conflict":null}。',
    "p每行恰好4格。作息每段为[唯一id,开始分钟0至1439,结束分钟0至1440,该人a场景完整标识,活动]，不能零时长或重叠。targets必须恰好覆盖全部人物。输出紧凑JSON，不复述档案或输出推理过程。",
  ].join("\n\n");
}

export function solveProgramCandidates(raw: any, input: ProfileAllocationInput) {
  const candidates = inspectProfileAllocation(raw, input, true);
  if (candidates.issues.length) fail(candidates.issues.join("；"));
  const keys = new Map(input.roster.map((person, index) => [`p${index + 1}:${person.name}`, person.id]));
  const targets = new Map<string, number>();
  if (!Array.isArray(raw.targets) || raw.targets.length !== input.roster.length) fail("targets须覆盖全部人物。");
  for (const row of raw.targets) {
    const id = Array.isArray(row) ? keys.get(row[0]) : undefined;
    if (!id || row.length !== 2 || targets.has(id) || !Number.isInteger(row[1]) || row[1] < 3 || row[1] > 12) {
      fail("targets有未知、重复人物或无效数量。");
    }
    targets.set(id, row[1]);
  }
  const constraints: Record<string, Constraint> = {};
  const variables: Record<string, Record<string, number>> = {};
  const sceneIndex = new Map(input.locations.map((place, i) => [place.id, i]));
  const anchors = new Map<string, string[]>();
  input.locations.forEach((_, i) => { constraints[`scene${i}`] = { max: 3 }; });
  candidates.plans.forEach((plan, p) => {
    const target = targets.get(plan.characterId)!;
    if (plan.assignments.length < target) fail(`${input.roster.find(person => person.id === plan.characterId)!.name}的候选数小于target。`);
    if (plan.assignments.filter(choice => choice.anchor).length > target) fail("必需地点超过该人的target，不能删掉居所或职责。");
    constraints[`person${p}`] = { min: 3, max: target };
    plan.assignments.forEach((choice, c) => {
      const key = `choice${p}_${c}`;
      constraints[key] = { min: choice.anchor ? 1 : 0, max: 1 };
      variables[key] = { preference: choice.weight, [`person${p}`]: 1, [`scene${sceneIndex.get(choice.locationId)}`]: 1, [key]: 1 };
      if (choice.anchor) anchors.set(choice.locationId, [...(anchors.get(choice.locationId) || []),
        input.roster.find(person => person.id === plan.characterId)!.name]);
    });
  });
  const overfull = [...anchors].filter(([, people]) => people.length > 3);
  if (overfull.length) fail("必需关系超出3人，不能程序挪人：" + overfull.map(([id, names]) =>
    `${input.locations.find(place => place.id === id)!.name}：${names.join("、")}`).join("；"));
  const started = Date.now();
  // Bipartite capacities and per-edge bounds have integral optima; independently verify, never round a fractional plan.
  const solution = solve({ direction: "maximize", objective: "preference", constraints, variables },
    { maxPivots: 100000, timeout: 2000, tolerance: 1e-8 });
  if (solution.status !== "optimal") fail(solution.status === "infeasible"
    ? "现有候选不能同时满足每人至少3处和每场最多3人。请给选择集中或不足的人补充确有依据的可选地点，不改变必需关系或虚构访问。"
    : `名额求解未完成（${solution.status}），不代表已证明无解。`);
  const values = new Map(solution.variables);
  const selected = (key: string) => {
    const value = values.get(key) || 0;
    if (!Number.isFinite(value) || Math.abs(value - Math.round(value)) > 1e-6 || value < -1e-6 || value > 1 + 1e-6) fail("求解结果不是合法整数安排，未保存。");
    return value > 0.5;
  };
  const plans = candidates.plans.map((plan, p) => ({
    ...plan,
    assignments: plan.assignments.filter((_, c) => selected(`choice${p}_${c}`)),
  }));
  const selectedRaw = { p: raw.p.map((row: any, p: number) => [
    row[0], row[1].filter((_: any, c: number) => selected(`choice${p}_${c}`)), row[2], row[3],
  ]), conflict: null };
  const checked = inspectProfileAllocation(selectedRaw, input);
  if (checked.issues.length) fail(`独立验算未通过：${checked.issues.join("；")}`);
  candidates.plans.forEach((plan, p) => {
    if (plans[p].assignments.length > targets.get(plan.characterId)!
      || plan.assignments.some(choice => choice.anchor && !plans[p].assignments.includes(choice))) fail("求解遗漏必需关系或超过人物目标。");
  });
  return { ...checked, candidatePlans: candidates.plans, targets: Object.fromEntries(targets),
    allocationAudit: { status: solution.status, elapsedMs: Date.now() - started, objective: solution.result }, selectedRaw };
}

export async function runProgramAllocation(
  input: ProfileAllocationInput, request: (prompt: string, attempt: number) => Promise<any>,
  onAttempt?: (entry: any, attempt: number) => Promise<void>,
) {
  const prompt = buildProgramCandidatePrompt(input);
  const attempts: any[] = [];
  // One global semantic request. Failure is retained, not silently retried as a new arrangement.
  const raw = await request(prompt, 0);
  try {
    const result = solveProgramCandidates(raw, input);
    const entry = { raw, issues: [], allocationAudit: result.allocationAudit, selectedRaw: result.selectedRaw };
    attempts.push(entry);
    await onAttempt?.(entry, 0);
    return { ...result, attempts };
  } catch (error) {
    await onAttempt?.({ raw, issues: [(error as Error).message] }, 0);
    throw error;
  }
}
