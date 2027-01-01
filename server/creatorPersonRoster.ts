import { isCompleteCharacterDossier } from "../src/lib/characterDossiers";
import type { ProfileAllocationInput } from "./creatorProfileAllocation";

function prepare(input: ProfileAllocationInput) {
  for (const [label, rows] of [["人物", input.roster], ["场景", input.locations], ["档案", input.characterProfiles]] as const) {
    if (!Array.isArray(rows) || rows.some(row => !row.id?.trim()) || new Set(rows.map(row => row.id)).size !== rows.length)
      throw new Error(`${label}编号为空或重复。`);
  }
  if (!input.roster.length || input.locations.length < 3) throw new Error("需要人物名单及至少三个真实地点。");
  const profiles = new Map(input.characterProfiles.map(profile => [profile.id, profile]));
  const people = input.roster.map((person, index) => {
    const profile = profiles.get(person.id);
    const hasFreeformDossier = Boolean(
      profile?.name?.trim() &&
        (String(profile.characterSetting || "").trim() ||
          String(profile.description || "").trim() ||
          String(profile.identity || profile.role || "").trim()),
    );
    if (!profile || (!isCompleteCharacterDossier(profile) && !hasFreeformDossier)) {
      throw new Error(`${person.name}缺少完整人物档案。`);
    }
    return {
      key: `p${index + 1}`, id: person.id, name: person.name,
      identity: profile.identity, role: profile.role || person.role,
      characterSetting: profile.characterSetting,
      description: profile.description, personality: profile.personality,
      dossierNotes: profile.dossierNotes, presenceRules: profile.presenceRules,
      supportingLocationIds: person.supportingLocationIds || [],
    };
  });
  const scenes = input.locations.map((place, index) => ({
    key: `s${index + 1}`, id: place.id, name: place.name, regionId: place.regionId,
    description: place.description, role: place.role, connections: place.connections || [],
  }));
  return { people, scenes };
}

export function buildUnlimitedPersonRosterPrompt(input: ProfileAllocationInput) {
  const { people, scenes } = prepare(input);
  return [
    "已有场景和人物档案已经设计完成。一次阅读全局资料，从每个人物的视角出发，为每个人填写最终会去、适合出现的地点名单。只安排去处，不重新设计人物或场景。",
    "唯一的数量要求：每个人至少3个、最多12个不同的已有地点，全部人物都要覆盖。场景可以没有人物，也可以被任意多个人物选择，没有场景人数上限，不必填满场景或均摊人物。",
    "依据人物身份、生活经历、性格、职责和关系，结合场景说明及实际通路安排。优先保留明确的居所和职责，来访也要合理；不能只因理论上能到达，就安排无关地点、受限区域或陌生异界。",
    "这是最终名单，不是候选。每人的第一个地点填写主要归处或主要活动地点，其余按自然活动填写，不要求人人恰好3处。不要输出评分、权重、理由、核心标记或作息。不能新增地点、遗漏人物或改写设定。",
    `玩家原话：${String(input.creatorWish || "")}`,
    `世界概览：${String(input.planText || "")}`,
    `本次要求：${String(input.revisionInstruction || "")}`,
    `区域：${JSON.stringify(input.regions.map(region => ({ id: region.id, name: region.name, description: region.description, mapSpaceId: region.mapSpaceId })))}`,
    `空间及入口：${JSON.stringify({ spaces: input.mapSpaces || [], portals: input.mapPortals || [] })}`,
    `全部人物设定：${JSON.stringify(people.map(({ key: _key, ...person }) => person))}`,
    `全部场景说明：${JSON.stringify(scenes.map(({ key: _key, ...scene }) => scene))}`,
    '只返回JSON对象，people是以每个人物id为键、3至12个不同场景id字符串数组为值的对象（每个人物的值必须是包含至少3个id的数组，不能填单个字符串或空数组）。直接复制资料的id，不使用姓名或重新编号。如果设定确实无法提供3处合理地点，返回people:null，并用conflict明确报告原因，不虚构去处。正常结果conflict必须为null。',
    JSON.stringify({
      people: Object.fromEntries(
        people.map((person) => [person.id, scenes.slice(0, 3).map((scene) => scene.id)]),
      ),
      conflict: null,
    }),
  ].join("\n\n");
}

export function buildUnlimitedPersonRosterSchema(input: ProfileAllocationInput) {
  const { people, scenes } = prepare(input);
  const locationArraySchema = {
    type: "array",
    minItems: 3,
    maxItems: 12,
    items: { type: "string", enum: scenes.map(scene => scene.id) },
  };
  return {
    type: "object", additionalProperties: false, required: ["people", "conflict"],
    properties: {
      people: {
        anyOf: [
          { type: "object", additionalProperties: false, required: people.map(person => person.id),
            properties: Object.fromEntries(people.map(person => [person.id, locationArraySchema])) },
          { type: "null" },
        ],
      },
      conflict: { type: ["string", "null"] },
    },
    $defs: { locations: locationArraySchema },
  };
}

export function normalizeUnlimitedPersonRoster(raw: any, input: ProfileAllocationInput) {
  const { people, scenes } = prepare(input);
  const fail = (message: string): never => { throw Object.assign(new Error(message), { code: "CHARACTER_ALLOCATION_CONFLICT" }); };
  if (!raw || !raw.people || typeof raw.people !== "object" || raw.conflict !== null)
    fail(raw?.conflict ? `人物安排存在冲突：${String(raw.conflict)}` : "缺少完整人物地点表。");
  const rows = Array.isArray(raw.people) ? raw.people : Object.entries(raw.people);
  const byPerson = new Map(people.map(person => [person.id, person]));
  const byScene = new Map(scenes.map(scene => [scene.id, scene]));
  // Exact legacy aliases only; real IDs always win. Never match names or guess a location.
  for (const person of people) if (!byPerson.has(person.key)) byPerson.set(person.key, person);
  for (const scene of scenes) if (!byScene.has(scene.key)) byScene.set(scene.key, scene);
  const seen = new Set<string>();
  const notes: string[] = [];
  const groups = new Map<string, Array<{ characterId: string; weight: number }>>();
  const coverage: Array<{ characterId: string; name: string; locationIds: string[] }> = [];
  for (const row of rows) {
    const person = Array.isArray(row) ? byPerson.get(row[0]) : undefined;
    if (!person || row.length !== 2 || seen.has(person.id)) fail("人物行无效、重复或引用了未知人物。");
    const ids = row[1];
    if (!Array.isArray(ids) || ids.length < 3 || ids.length > 12)
      fail(`${person.name}必须有3至12个不同地点。`);
    seen.add(person.id);
    const resolvedIds: string[] = ids.map((key: unknown) => {
      const scene = typeof key === "string" ? byScene.get(key) : undefined;
      if (!scene) return fail(`${person.name}引用未知地点：${String(key)}`);
      return scene.id;
    });
    const locationIds = [...new Set(resolvedIds)];
    if (locationIds.length < 3) fail(`${person.name}重复引用后不足3个不同地点。`);
    if (locationIds.length !== resolvedIds.length) notes.push(`${person.name}的相同地点重复引用已合并，保留${locationIds.length}处不同地点。`);
    locationIds.forEach((id, index) => {
      groups.set(id, [...(groups.get(id) || []), { characterId: person.id, weight: index === 0 ? 100 : 70 }]);
    });
    coverage.push({ characterId: person.id, name: person.name, locationIds });
  }
  const missing = people.filter(person => !seen.has(person.id));
  if (missing.length) fail(`遗漏人物：${missing.map(person => person.name).join("、")}`);
  return { sceneGroups: [...groups].map(([locationId, characters]) => ({ locationId, characters })),
    characterPlans: people.map(person => ({ characterId: person.id, coreSchedule: [] })),
    coverage, notes };
}
