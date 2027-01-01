import { ROUTINE_ACTIVITY_BRIEF } from "./scene/stagingBriefs";
import { isCompleteCharacterDossier } from "../src/lib/characterDossiers";
import type { CharacterWorldLocationPlan } from "./routes/scenarioRoutes";

export interface ProfileAllocationInput {
  roster: any[];
  characterProfiles: any[];
  locations: any[];
  regions: any[];
  mapSpaces?: any[];
  mapPortals?: any[];
  creatorWish?: unknown;
  planText?: unknown;
  revisionInstruction?: unknown;
}

const personKey = (person: any, index: number) => `p${index + 1}:${person.name}`;
const placeKey = (place: any, index: number) => `s${index + 1}:${place.name}`;
const fail = (message: string): never => {
  throw Object.assign(new Error(message), { code: "CHARACTER_ALLOCATION_CONFLICT" });
};

export function buildProfileAllocationPrompt(input: ProfileAllocationInput) {
  const profiles = new Map(input.characterProfiles.map(profile => [profile.id, profile]));
  if (!input.roster.length || new Set(input.roster.map(person => person.id)).size !== input.roster.length) fail("人物名单为空或编号重复。");
  if (input.locations.length < 3 || input.roster.length > input.locations.length) fail("场景总容量无法满足每人至少3处、每场最多3人。");
  if (new Set(input.locations.map(place => place.id)).size !== input.locations.length) fail("场景编号重复。");
  const people = input.roster.map((person, index) => {
    const profile = profiles.get(person.id);
    if (!isCompleteCharacterDossier(profile)) fail(`${person.name}的完整档案尚未生成，不能先安排地点。`);
    return {
      person: personKey(person, index),
      identity: profile.identity, role: profile.role || person.role,
      description: profile.description, personality: profile.personality,
      dossierNotes: profile.dossierNotes, presenceRules: profile.presenceRules,
      supportingLocationIds: person.supportingLocationIds || [],
    };
  });
  const prompt = [
    "读取已经完成的人物档案与全部场景，为整个世界进行第一次统一活动安排。你负责人物特色与地点依据；程序负责人数、引用和作息检查。不再逐区域分别安排人物。",
    "每个人至少3处、最多12处不同的真实场景，每个场景在所有时段合计最多3位不同人物。可以空场，不为了填满地图或凑数量安排牵强活动。所有人物必须覆盖，不新增或删除人物、场景。",
    "先理解每个人的经历、性格、关系、职责和生活方式，再选择地点。人物可以合理跨区活动，但不是因为某处还有名额就去那里。说明应指出这个人为什么会在那里，而不是泛称休息、散步或探索。",
    "先在心中为居所、经营者、明确职责和选择很少的人预留名额，再安排日常来往。a仅表示不可替代的具体场景关系，f表示合理可选访问。常住某个区域不等于必须住在其中某个公共房间；不把推测当作原设。明确的共同居所也不能为了容量改成f。",
    "只登记现有世界中有合理机会遇到人物的地点；不要把能力上的理论可达、极端事件或未来剧情当作日常活动。按实际通路和人物权限判断跨空间活动，不让普通人无依据瞬移或穿越禁区。",
    "每处权重为1到100整数。尽量保留有区别的日常活动，最低3处不是所有人物的固定配额。primary归处由最高权重决定，居所或主要职责通常高于偶尔做客。",
    ROUTINE_ACTIVITY_BRIEF,
    "每人最多3段核心作息，只引用该人本次标a的地点。必须守时的职责用job，可以放弃的习惯用gravity；喝茶、串门、散步不是工作。按性格留出完全不排班的时间和通勤时间，无依据就返回空数组。每段为[唯一id,开始分钟,结束分钟,场景完整标识,活动,job或gravity]，分钟为整数，开始0至1439，结束0至1440，不能零时长或重叠。",
    "人物档案保持不变，不重写身份、性格或说话方式。presenceRules只写与本次地点及理由一致的日常出场说明，不虚构新的关系。",
    "若固定设定和容量确实冲突，返回conflict说明哪些人和哪些地点冲突，不删人、不降低3处要求、不把核心改成可选。程序反馈不是新世界设定，调整时仍须依据原人物档案。",
    "首稿中的a是你对档案的判断，不是玩家已确认的硬性事实。不要把共享公共场所的一般活动误标为不可替代关系。修订时若发现首稿确实误判，可在anchorCorrections逐项说明人物、原地点、原档案依据和此前误判之处；不能只用容量不足作理由，也不能改写档案中的明确居所或固定职责。",
    `玩家原话：${String(input.creatorWish || "")}`,
    `世界概览：${String(input.planText || "")}`,
    `本次要求：${String(input.revisionInstruction || "")}`,
    `区域：${JSON.stringify(input.regions.map(region => ({ id: region.id, name: region.name, description: region.description, mapSpaceId: region.mapSpaceId })))}`,
    `空间及入口：${JSON.stringify({ spaces: input.mapSpaces || [], portals: input.mapPortals || [] })}`,
    `完整人物设定：${JSON.stringify(people)}`,
    `全部场景：${JSON.stringify(input.locations.map((place, index) => ({
      scene: placeKey(place, index), id: place.id, regionId: place.regionId,
      description: place.description, role: place.role, connections: place.connections || [],
    })))}`,
    '只返回JSON：{"p":[["p序号:人物原名",[["s序号:场景原名",90,"a或f","活动依据"]],[],"presenceRules"]],"anchorCorrections":[["p序号:人物原名","s序号:原场景原名","依据原档案纠正首稿误判的具体说明"]],"conflict":null}。首稿anchorCorrections为空数组；修订时没有纠正也为空。',
    "p每行恰好4格：人物完整标识、3至12条地点记录、核心作息数组、出场说明。地点记录恰好4格。标识必须从输入原样复制，不重新编号、不混用场景id和完整标识。不要输出全部人物档案或推理过程。",
  ].join("\n\n");
  if (prompt.length > 500000) fail("本次全局安排资料超过50万字符，未截断人物或场景。");
  return prompt;
}

export function inspectProfileAllocation(raw: any, input: ProfileAllocationInput, candidates = false) {
  const issues: string[] = [];
  if (raw?.conflict) fail(`人物安排存在设定冲突：${String(raw.conflict)}`);
  if (!Array.isArray(raw?.p)) fail("统一安排缺少逐人清单p。");
  const people = new Map(input.roster.map((person, index) => [personKey(person, index), person]));
  const places = new Map(input.locations.map((place, index) => [placeKey(place, index), place]));
  const seen = new Set<string>();
  const occupants = new Map(input.locations.map(place => [place.id, [] as string[]]));
  const plans: CharacterWorldLocationPlan[] = [];
  const presenceRules: Record<string, string> = {};
  for (const row of raw.p) {
    const person = Array.isArray(row) ? people.get(row[0]) : undefined;
    if (!person || row.length !== 4 || seen.has(person.id)) {
      issues.push(`无效、重复人物或行格式错误：${JSON.stringify(row?.[0])}`); continue;
    }
    seen.add(person.id);
    if (!Array.isArray(row[1]) || row[1].length < 3 || row[1].length > (candidates ? 20 : 12)) {
      issues.push(`${person.name}必须提供3至${candidates ? 20 : 12}处不同地点。`); continue;
    }
    const locationIds = new Set<string>();
    const assignments: CharacterWorldLocationPlan["assignments"] = [];
    for (const choice of row[1]) {
      const place = Array.isArray(choice) ? places.get(choice[0]) : undefined;
      if (!place || choice.length !== 4 || locationIds.has(place.id)
        || !Number.isInteger(choice[1]) || choice[1] < 1 || choice[1] > 100
        || !["a", "f"].includes(choice[2]) || typeof choice[3] !== "string" || !choice[3].trim()) {
        issues.push(`${person.name}有无效、重复或缺少依据的地点：${JSON.stringify(choice)}`); continue;
      }
      locationIds.add(place.id);
      occupants.get(place.id)!.push(person.name);
      assignments.push({ locationId: place.id, weight: choice[1], anchor: choice[2] === "a", reason: choice[3].trim() });
    }
    const coreSchedule: CharacterWorldLocationPlan["coreSchedule"] = [];
    const scheduleIds = new Set<string>();
    const intervals: Array<[number, number]> = [];
    if (!Array.isArray(row[2]) || row[2].length > 3) issues.push(`${person.name}核心作息必须为最多3段的数组。`);
    else for (const schedule of row[2]) {
      const place = Array.isArray(schedule) ? places.get(schedule[3]) : undefined;
      if (!place || !(schedule.length === 5 || (schedule.length === 6 && ["job", "gravity"].includes(schedule[5]))) || typeof schedule[0] !== "string" || !schedule[0].trim() || scheduleIds.has(schedule[0])
        || !assignments.some(choice => choice.anchor && choice.locationId === place.id)
        || !Number.isInteger(schedule[1]) || !Number.isInteger(schedule[2])
        || schedule[1] < 0 || schedule[1] >= 1440 || schedule[2] < 0 || schedule[2] > 1440
        || schedule[1] === schedule[2] % 1440 || typeof schedule[4] !== "string" || !schedule[4].trim()) {
        issues.push(`${person.name}有无效或未引用核心地点的作息：${JSON.stringify(schedule)}`); continue;
      }
      scheduleIds.add(schedule[0]);
      const parts: Array<[number, number]> = schedule[2] > schedule[1]
        ? [[schedule[1], schedule[2]]] : [[schedule[1], 1440], [0, schedule[2]]];
      if (parts.some(([start, end]) => intervals.some(([a, b]) => start < b && end > a))) issues.push(`${person.name}核心作息时间重叠。`);
      intervals.push(...parts);
      coreSchedule.push({ ...(schedule[5] ? {kind: schedule[5]} : {}), id: schedule[0], startMinute: schedule[1], endMinute: schedule[2], locationId: place.id, activity: schedule[4] });
    }
    if (typeof row[3] !== "string" || !row[3].trim()) issues.push(`${person.name}缺少与安排一致的出场说明。`);
    else presenceRules[person.id] = row[3].trim();
    plans.push({ characterId: person.id, assignments, coreSchedule, notes: [] });
  }
  for (const person of input.roster) if (!seen.has(person.id)) issues.push(`遗漏人物：${person.name}`);
  const usage = input.locations.map((place, index) => ({ scene: placeKey(place, index), people: occupants.get(place.id)!, remaining: 3 - occupants.get(place.id)!.length }));
  if (!candidates) for (const place of usage) if (place.remaining < 0) issues.push(`${place.scene}超出3人容量：${place.people.join("、")}`);
  return { issues, usage, plans, presenceRules };
}

export async function runProfileAllocation(
  input: ProfileAllocationInput,
  request: (prompt: string, attempt: number) => Promise<any>,
  onAttempt?: (entry: { raw: any; issues: string[] }, attempt: number) => Promise<void>,
) {
  const prompt = buildProfileAllocationPrompt(input);
  let currentPrompt = prompt;
  const attempts: any[] = [];
  let initialAnchors: Array<{ characterId: string; locationId: string; person: string; scene: string }> | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    const raw = await request(currentPrompt, attempt);
    let checked: ReturnType<typeof inspectProfileAllocation>;
    try {
      checked = inspectProfileAllocation(raw, input);
    } catch (error) {
      await onAttempt?.({ raw, issues: [error instanceof Error ? error.message : String(error)] }, attempt);
      throw error;
    }
    if (!initialAnchors) {
      initialAnchors = checked.plans.flatMap(plan => plan.assignments.filter(choice => choice.anchor)
        .map(choice => ({
          characterId: plan.characterId, locationId: choice.locationId,
          person: personKey(input.roster.find(person => person.id === plan.characterId),
            input.roster.findIndex(person => person.id === plan.characterId)),
          scene: placeKey(input.locations.find(place => place.id === choice.locationId),
            input.locations.findIndex(place => place.id === choice.locationId)),
        })));
    } else {
      const corrections = new Map<string, string>();
      for (const correction of Array.isArray(raw.anchorCorrections) ? raw.anchorCorrections : []) {
        const anchor = Array.isArray(correction) && initialAnchors.find(anchor =>
          anchor.person === correction[0] && anchor.scene === correction[1]);
        const key = anchor ? JSON.stringify([anchor.characterId, anchor.locationId]) : "";
        if (!anchor || correction.length !== 3 || typeof correction[2] !== "string"
          || !correction[2].trim() || corrections.has(key)) {
          checked.issues.push("anchorCorrections含无效、重复或缺少原档案依据的纠正。");
          continue;
        }
        corrections.set(key, correction[2].trim());
      }
      for (const anchor of initialAnchors) {
        if (!checked.plans.some(plan => plan.characterId === anchor.characterId
          && plan.assignments.some(choice => choice.anchor && choice.locationId === anchor.locationId))
          && !corrections.has(JSON.stringify([anchor.characterId, anchor.locationId]))) {
          checked.issues.push(`首稿核心关系被改变但缺少纠错依据：${anchor.person} -> ${anchor.scene}。若首稿误判，请在anchorCorrections说明原档案依据；若原设确实冲突，请返回conflict。`);
        }
      }
    }
    attempts.push({ raw, issues: checked.issues });
    await onAttempt?.(attempts.at(-1), attempt);
    if (!checked.issues.length) return { ...checked, attempts };
    currentPrompt = `${prompt}\n\n程序计算反馈（同一全局安排阶段，第${attempt + 1}轮）：\n${JSON.stringify(checked.issues)}\n实际已用名额：\n${JSON.stringify(checked.usage.filter(place => place.people.length))}\n首稿待核对的核心判断（并非已确认事实）：\n${JSON.stringify(initialAnchors)}\n上一版完整安排：\n${JSON.stringify(raw)}\n只调整解决冲突所需的活动关系，保留其余有效安排和全部人物；不改变人物设定。若纠正首稿误判，完整保留本轮仍需的anchorCorrections依据。必须返回全员完整结果，不能只返回补丁。`;
  }
  fail(`全局人物安排经两次程序反馈仍未通过：${attempts.at(-1).issues.join("；")}`);
}
