import type { ScenarioCharacterProfile, ScenarioPresetLocation } from "../types/game";

const characterLocationAffinityGroups = [
  ["指挥", "管理", "负责人", "站长", "领队", "主管", "办公室", "控制室", "中控", "会议"],
  ["研究", "科研", "学者", "观测", "实验", "档案", "资料", "实验室", "观测站"],
  ["维修", "工程", "技术", "机械", "设备", "电力", "工坊", "机房", "配电", "工具"],
  ["医疗", "医务", "医生", "护士", "伤员", "救护", "病床", "诊疗", "医务室"],
  ["安保", "警卫", "守卫", "战斗", "巡逻", "门卫", "岗哨", "武器", "入口"],
  ["商人", "店主", "交易", "补给", "仓储", "商店", "市场", "仓库", "物资"],
  ["居住", "生活", "家", "住所", "宿舍", "卧室", "休息室", "营地"],
] as const;

function textBigrams(value: string) {
  const normalized = value.replace(/\s+/g, " ").trim().slice(0, 2400)
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "");
  const grams = new Set<number>();
  for (let index = 0; index < normalized.length - 1; index += 1) {
    // The filter above leaves only single UTF-16 code units. This packs both exactly.
    grams.add((normalized.charCodeAt(index) << 16) | normalized.charCodeAt(index + 1));
  }
  return grams;
}

// This is the legacy home-selection rule, not a new character schedule. Compile
// each available place once instead of tokenising it again for every resident.
function buildIndex(texts: string[], roles: string[]) {
  const byBigram = new Map<number, number[]>();
  const byGroup = characterLocationAffinityGroups.map(() => [] as number[]);
  const baseScores = new Int32Array(texts.length);
  texts.forEach((text, index) => {
    for (const gram of textBigrams(text)) {
      const matches = byBigram.get(gram);
      if (matches) matches.push(index);
      else byBigram.set(gram, [index]);
    }
    characterLocationAffinityGroups.forEach((group, i) => {
      if (group.some(keyword => text.includes(keyword))) byGroup[i].push(index);
    });
    if (roles[index] === "home") baseScores[index] = 8;
    if (roles[index] === "service" || roles[index] === "safe") baseScores[index] = 4;
    if (roles[index] === "start") baseScores[index] = 2;
  });

  return { byBigram, byGroup, baseScores };
}

// Keep one ordered set of place descriptions. Ids, occupied slots and the
// returned object always come from the current save, even across card edits.
let recent: { texts: string[]; roles: string[]; index: ReturnType<typeof buildIndex> } | undefined;

export function indexCharacterLocationAffinity(locations: ScenarioPresetLocation[]) {
  const texts = locations.map(location => [location.name, location.description,
    location.interactionFocus, location.navigationHint].filter(Boolean).join(" "));
  const roles = locations.map(location => location.role);
  const previous = recent;
  if (!previous || previous.texts.length !== texts.length ||
    texts.some((text, i) => text !== previous.texts[i] || roles[i] !== previous.roles[i])) {
    recent = { texts, roles, index: buildIndex(texts, roles) };
  }
  const { byBigram, byGroup, baseScores } = recent.index;
  return (profile: ScenarioCharacterProfile, occupied: ReadonlySet<string>) => {
    const text = [profile.name, profile.role, profile.identity, profile.description,
      profile.personality, profile.presenceRules].filter(Boolean).join(" ");
    const scores = baseScores.slice();
    for (const gram of textBigrams(text)) {
      const matches = byBigram.get(gram);
      if (matches) for (const index of matches) scores[index] += 2;
    }
    characterLocationAffinityGroups.forEach((group, i) => {
      if (group.some(keyword => text.includes(keyword))) {
        for (const index of byGroup[i]) scores[index] += 18;
      }
    });
    // Strict improvement preserves the first location on equal scores.
    let best = -1;
    for (let i = 0; i < locations.length; i++) {
      if (occupied.has(locations[i].id)) continue;
      if (best < 0 || scores[i] > scores[best]) best = i;
    }
    return best < 0 ? undefined : locations[best];
  };
}
