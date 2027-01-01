import type { ScenarioCharacterLocationDraft } from "../src/types/game";
import { COORDINATED_CHARACTER_PLANNING, creatorSceneCharacterLimit } from "../shared/creatorCharacterPlanning";

type CandidatePlan = ScenarioCharacterLocationDraft["characters"][number]["plan"];
type Person = { id: string; name: string; role?: string };
type Place = { id: string; name: string; regionId?: string; description?: string };
type AllocationInput = {
  roster: Person[];
  locations: Place[];
  characterPlans: CandidatePlan[];
};

const personKey = (person: Person, index: number) => `p${index + 1}:${person.name}`;
const sceneKey = (place: Place, index: number) => `s${index + 1}:${place.name}`;

function reject(message: string): never {
  throw Object.assign(new Error(message), { code: "CHARACTER_ALLOCATION_CONFLICT" });
}

export function assertCandidatePlan(raw: any, plan: CandidatePlan, locations: Place[]) {
  const rows = Array.isArray(raw?.p) ? raw.p : raw?.assignments;
  if (!Array.isArray(rows) || rows.length !== plan.assignments.length) reject("人物候选地点格式不完整。");
  plan.assignments.forEach((entry, index) => {
    const row = rows[index];
    if (Array.isArray(row)) {
      const name = locations.find(place => place.id === entry.locationId)?.name;
      if (row[4] !== name) {
        reject(`候选第 ${index + 1} 项：场景序号 ${row[0]} 在原表的名称是“${name}”，收到“${String(row[4] ?? "")}”。p第五格必须为表内原名；序号沿用原表，不是候选列表重新编号。核对该项实际意指的场景，不得把活动理由移到错误地点。`);
      }
    }
    const weight = Array.isArray(row) ? row[1] : row.weight;
    const kind = Array.isArray(row) ? row[2] : row.anchor;
    const reason = Array.isArray(row) ? row[3] : row.reason;
    if (!Number.isInteger(weight) || weight < 1 || weight > 100) reject("候选权重必须为 1–100 的整数。");
    if (!["a", "f", true, false].includes(kind)) reject("候选关系必须为 a 或 f。");
    if (typeof reason !== "string" || !reason.trim()) reject("每个候选地点都需要简短的实际活动依据。");
    entry.reason = reason.trim().slice(0, 240);
  });
  // The legacy normalizer drops invalid schedules; new candidates must not hide them.
  const schedules = Array.isArray(raw?.s) ? raw.s : (raw?.coreSchedule || []);
  const anchorReferences = new Set(rows.filter((row: any) => {
    const kind = Array.isArray(row) ? row[2] : row.anchor;
    return kind === "a" || kind === true;
  }).map((row: any) => String(Array.isArray(row) ? row[0] : row.locationId)));
  if (Array.isArray(schedules)) {
    schedules.forEach((row: any, index: number) => {
      const kind = Array.isArray(row) ? row[5] : row?.kind;
      if ((kind !== undefined && kind !== "job" && kind !== "gravity") ||
          (Array.isArray(row) && (![5, 6].includes(row.length) || typeof row[0] !== "string"))) {
        reject(`核心作息第 ${index + 1} 段格式错误，必须为5格或追加第6格 job/gravity：["唯一作息id",开始分钟,结束分钟,场景序号,"活动"]。没有明确固定安排时返回s:[]。`);
      }
      const reference = Array.isArray(row) ? row[3] : row.locationId;
      if (!anchorReferences.has(String(reference))) {
        reject(`核心作息第 ${index + 1} 段引用 ${reference}，但它不是候选表中的 a。可选活动不填写固定作息；不得为了通过作息校验将 f 升为 a。`);
      }
    });
  }
  if (!Array.isArray(schedules) || schedules.length > 3 || schedules.length !== plan.coreSchedule.length) {
    reject("核心作息引用无效、重复或超过 3 段，不能静默丢弃。");
  }
  schedules.forEach((row: any) => {
    const start = Array.isArray(row) ? row[1] : row.startMinute;
    const end = Array.isArray(row) ? row[2] : row.endMinute;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start >= 1440 || end < 0 || end > 1440 || start === end % 1440) {
      reject("核心作息时间必须为有效分钟整数且起止时间不同。");
    }
  });
  return plan;
}

export function characterAllocationInput(params: AllocationInput) {
  const limit = creatorSceneCharacterLimit(COORDINATED_CHARACTER_PLANNING);
  const locationIndex = new Map(params.locations.map((place, i) => [place.id, i + 1]));
  const plans = new Map(params.characterPlans.map(plan => [plan.characterId, plan]));
  if (plans.size !== params.roster.length || params.characterPlans.length !== plans.size
    || new Set(params.roster.map(person => person.id)).size !== params.roster.length) {
    reject("人物候选与当前名单不一致，不能安排。");
  }
  if (locationIndex.size !== params.locations.length || locationIndex.has("")) reject("场景编号为空或重复。");
  if (params.roster.length * 3 > params.locations.length * limit) {
    reject("场景总容量不足，无法同时满足每人至少 3 个地点和每场最多 3 人。");
  }
  const scenes = params.locations.map((place, i) => ({
    index: i + 1, id: place.id, name: place.name,
    regionId: place.regionId, description: (place.description || "").slice(0, 140),
    required: [] as number[], optional: [] as number[], remaining: limit,
  }));
  const people = params.roster.map((person, i) => {
    const plan = plans.get(person.id);
    if (!plan || plan.assignments.length < 3 || plan.assignments.length > 12) {
      reject(`${person.name}缺少 3–12 个有效候选地点。`);
    }
    const seen = new Set<string>();
    const choices = plan.assignments.map(choice => {
      const si = locationIndex.get(choice.locationId);
      if (!si || seen.has(choice.locationId)) reject(`${person.name}的候选引用失效或重复。`);
      seen.add(choice.locationId);
      const scene = scenes[si - 1];
      (choice.anchor ? scene.required : scene.optional).push(i + 1);
      if (choice.anchor) scene.remaining -= 1;
      return [si, choice.weight, choice.anchor ? "a" : "f", choice.reason || ""] as const;
    });
    const coreCount = plan.assignments.filter(choice => choice.anchor).length;
    return { index: i + 1, name: person.name, role: person.role, minimumOptional: Math.max(0, 3 - coreCount), choices };
  });
  const crowded = scenes.filter(scene => scene.remaining < 0);
  if (crowded.length) reject(crowded.map(scene =>
    `${scene.name}有 ${scene.required.length} 位不可替代的核心人物：${scene.required.map(i => people[i - 1].name).join("、")}`,
  ).join("；") + "。这与每场最多 3 人冲突，未自动降级核心或修改世界。");
  for (const person of people) {
    const available = scenes.filter(scene => scene.remaining > 0 && scene.optional.includes(person.index)).length;
    if (available < person.minimumOptional) reject(`${person.name}可用候选不足，无法保留 3 个有依据的地点。`);
  }
  return { scenes, people };
}

export function buildCharacterAllocationPrompt(params: AllocationInput & {
  creatorWish?: unknown; planText?: unknown; revisionInstruction?: unknown;
}) {
  const input = characterAllocationInput(params);
  const availableIndexes = new Set(input.scenes.filter(scene => scene.remaining > 0).map(scene => scene.index));
  const people = input.people.map(person => ({
    person: personKey(params.roster[person.index - 1], person.index - 1),
    role: person.role,
    minimum: 3, maximum: 12,
    choices: person.choices.filter(choice => choice[2] === "a" || availableIndexes.has(choice[0]))
      .map(choice => [sceneKey(params.locations[choice[0] - 1], choice[0] - 1), choice[1], choice[2], choice[3]]),
  }));
  const sharedScenes = input.scenes.filter(scene => scene.required.length + scene.optional.length > 3)
    .map(scene => ({
      scene: sceneKey(params.locations[scene.index - 1], scene.index - 1),
      required: scene.required.map(i => people[i - 1].person),
      optionalSlots: scene.remaining,
      optional: scene.remaining > 0 ? scene.optional.map(i => people[i - 1].person) : [],
    }));
  return [
    "为这份世界进行第一次正式人物地点安排。此前只有各人的候选偏好，没有已提交的活动表。",
    "玩家愿望：" + String(params.creatorWish || ""),
    "世界概览：" + String(params.planText || "").slice(0, 3600),
    "人物补充要求：" + String(params.revisionInstruction || ""),
    "每场最多 3 位候选人物，这是所有时段的候选总人数，不是同一时刻人数；错开作息不能绕过。允许 0、1、2 人，不能为了凑满而塞人。",
    "a 是已经有明确依据的不可替代居所或职责地点，必须保留在该人物的最终地点清单中。f 是可以取舍的访问。只可从本人的choices选择，不得新增关系、场景或人物。",
    "为每个人输出完整的最终地点清单，包含全部a以及所选f，总数3–12处且不能重复。一般保留3–6个有区别的日常地点，活动广泛者可更多；不能漏掉整个人，也不必铺满场景。",
    "先为选择少的人保留至少3处，再兼顾权重、职业、关系和跨区域往来。下列共享场景存在竞争，required人物占用不可改变，optionalSlots是还可接受多少位其他人物；竞争者须使用各自其余有依据的choices。",
    "最终逐人清点3–12处、所有a保留，再逐场清点最多3位不同人物。不要写档案、长解释或重新输出作息。若确实无解，返回conflict具体说明，不伪造成功。",
    "完整人物表：choices每项为[场景完整标识,权重,a或f,活动依据]。被核心占满的地点已从其他人的f中排除，但不从世界删除：\n" + JSON.stringify(people),
    "需要协调的共享场景（未列出的场景候选总数不超过3，不会产生名额竞争）：\n" + JSON.stringify(sharedScenes),
    '只返回 JSON：{"p":[["p序号:原人物名",["s序号:原场景名",...]],...],"n":["至多3条取舍说明"]}。严格按完整人物表逐人输出一行，每行地点3–12个，包含该人物所有a。标识必须从本人的choices原样复制，数字和名称不可拆分，不因过滤而重新编号。',
  ].join("\n\n");
}

export function normalizeCharacterAllocation(raw: any, params: AllocationInput) {
  const { scenes, people } = characterAllocationInput(params);
  const sceneIndexes = new Map(params.locations.map((place, index) => [sceneKey(place, index), index + 1]));
  const personIndexes = new Map(params.roster.map((person, index) => [personKey(person, index), index + 1]));
  if (raw?.conflict) reject(String(raw.conflict));
  if (!Array.isArray(raw?.p)) reject("统一安排没有返回逐人完整清单 p。");
  const selected = new Map(scenes.map(scene => [scene.index, [] as number[]]));
  const seen = new Set<number>();
  for (const row of raw.p) {
    const ci = Array.isArray(row) ? personIndexes.get(row[0]) : undefined;
    if (!Array.isArray(row) || row.length !== 2 || !ci
      || seen.has(ci) || !Array.isArray(row[1])) reject(`统一安排存在无效或重复人物：${JSON.stringify(row?.[0])}。`);
    seen.add(ci);
    const person = people[ci - 1];
    const indexes = row[1].map((key: unknown) => typeof key === "string" ? sceneIndexes.get(key) : undefined);
    if (indexes.length < 3 || indexes.length > 12 || new Set(indexes).size !== indexes.length) {
      reject(`${person.name}必须有3–12个不同地点，收到${JSON.stringify(row[1])}。`);
    }
    for (const si of indexes) {
      if (!si || !person.choices.some(choice => choice[0] === si)) {
        reject(`${person.name}引用了非候选或标识错误的场景：${JSON.stringify(row[1])}。`);
      }
      selected.get(si)!.push(ci);
    }
    if (person.choices.some(choice => choice[2] === "a" && !indexes.includes(choice[0]))) {
      reject(`${person.name}的核心地点被遗漏，不能自动删除或降级。`);
    }
  }
  if (seen.size !== people.length) reject("统一安排遗漏人物：" + people.filter(person => !seen.has(person.index)).map(person => person.name).join("、"));
  const crowded = scenes.filter(scene => selected.get(scene.index)!.length > 3);
  if (crowded.length) reject("场景超出3人容量：" + crowded.map(scene =>
    `${scene.name}（${selected.get(scene.index)!.map(i => people[i - 1].name).join("、")}）`).join("；"));
  const counts = new Map(people.map(person => [person.index, 0]));
  const sceneGroups = scenes.flatMap(scene => {
    const indexes = selected.get(scene.index)!;
    if (!indexes.length) return [];
    return [{
      locationId: scene.id,
      characters: indexes.map(ci => {
        counts.set(ci, counts.get(ci)! + 1);
        const person = params.roster[ci - 1];
        const choice = params.characterPlans.find(plan => plan.characterId === person.id)!
          .assignments.find(entry => entry.locationId === scene.id)!;
        return { characterId: person.id, weight: choice.weight };
      }),
    }];
  });
  const invalid = people.filter(person => counts.get(person.index)! < 3 || counts.get(person.index)! > 12);
  if (invalid.length) reject("每人必须有 3–12 个不同地点：" + invalid.map(person => `${person.name} ${counts.get(person.index)}处`).join("、"));
  return {
    sceneGroups,
    characterPlans: params.characterPlans.map(plan => ({ characterId: plan.characterId, coreSchedule: plan.coreSchedule })),
    notes: Array.isArray(raw.n) ? raw.n.filter((note: unknown) => typeof note === "string").slice(0, 3) : [],
  };
}
