import { createHash } from "node:crypto";
import {
  jointPlanningInputKey,
  type JointCharacterOutline,
  type JointPlaceOutline,
  type JointPlanningDraft,
  type JointPlanningEvent,
  type JointWorldPlan,
} from "../shared/creatorJointPlanning";
import { creatorRegionPlanInputHash, type CreatorRegionCatalog } from "../shared/creatorRegionPlan";
import { buildCreatorRegionResearchPrompt, buildCreatorRegionSourcePrompt, validateCreatorRegionCatalog } from "./creatorRegionPlan";
import { CREATOR_MAX_SCENE_EXITS } from "../shared/creatorConnectionPolicy";

type Research = NonNullable<JointPlanningDraft["research"]>;
type Generate = (prompt: string, label: string) => Promise<any>;
const string = (value: unknown, max: number) => typeof value === "string" && !!value.trim() && value.length <= max;
const basis = (value: unknown) => ["source", "design", "uncertain"].includes(String(value));
const list = (value: unknown, max = 20) => Array.isArray(value) && value.length <= max
  && value.every(item => string(item, 500));

function context(input: any, research?: Research) {
  return JSON.stringify({
    playerWish: input.creatorWish, supplement: input.creatorBrief,
    characterInstruction: input.characterInstruction,
    title: input.title, sourceMode: input.worldSourceMode, sourceName: input.worldSourceName,
    worldOverview: input.worldOverview, worldSetting: input.scenarioPrompt,
    worldSpaceStructure: input.worldSpaceStructure, worldCharacterStructure: input.worldCharacterStructure,
    locationDesignGuide: input.scenarioLocationDesignGuide, regionCountTarget: input.regionCountTarget,
    research,
  });
}

const PLACE_FORMAT = `regions每项{id,name,mapSpaceId,scope,reason,scenes}；scenes每项{id,name,description,reason,access,basis}。
reason一句具体的存在理由，不用“丰富世界/增加沉浸感”这种万能理由；description只需一句场所身份。
access=public（公共分流空间）、functional（普通功能房间/室外地点）、private（私人居室）、vertical（垂直通行空间），必须符合真实用途，不能为了出口数伪装成公共空间。
basis=source（资料支持）、design（合理创作补充）、uncertain（仍待核实）。不知道的原作事实保持未知。
mapSpaces沿用原区域清单的空间类型与父级合同。notes保留关键入口依据、不确定项。
id短小且唯一；场景id用区域id加下划线，例如r1_s1。紧凑JSON，不输出图片说明、家具清单、坐标、具体连接或人物档案。`;

const CHARACTER_FORMAT = `characters每项{id,name,role,reason,relationships,placeNeeds,basis}。
id短小且唯一，例如c1。role一句身份；reason一句具体纳入理由；relationships列关键人际关系，每条一句，可为空；
placeNeeds列生活/工作/往来需要的地方，每条一句，可明确居所未知，不强求每人独立住宅；
basis=source/design/uncertain。身份和生活需求不是作息、最终场景人数或图片站位。紧凑JSON。`;

export function buildJointResearchPrompt(input: any) {
  return `${buildCreatorRegionSourcePrompt(input)}

本次资料也要供独立的人物清单使用：在地点总览之外，按主要生活圈与群体记录重要人物、身份、关键关系和已知据点。人物范围不受当前地点目录限制。
这是人物与地点共同规划的资料，不是逐人物档案；用简短条目保留覆盖，不编造未知住址。不要只因地理检索没有返回某人就认为不需要此人。`;
}

export function buildJointPlacesPrompt(input: any, research?: Research) {
  return `${buildCreatorRegionResearchPrompt({ ...input, jointScenePlanning: true, regionResearch: research })}

这是前置的地点候选，不是正式场景展开。资料已经由同一任务取得，不再联网；上文检索要求由以下资料满足。
候选尚未锁定，需补核对或调整的内容列入openQuestions，交给后续共同整理；不因资料未给出精确边界就删除整个生活圈。conflict也会作为待解决问题传递，不代表已经通过正式连接验收。
本轮在原区域/场景层级合同上增加简短reason、access和basis，字段以本段为准：
${PLACE_FORMAT}
人物候选由另一路独立设计，不猜它会返回什么。根据玩家原话自主考虑重要生活圈和自然去处，不把所有地点都做成人物设施。
本次共同输入与真实资料：
${context(input, research)}`;
}

export function buildJointCharactersPrompt(input: any, research?: Research) {
  return `独立设计这个世界应该包含的人物候选清单，不读取地点候选，不从地图里挑能塞进去的人。
玩家原话决定范围；世界概览是辅助，不得把详细还原擅自缩成热门精选或首批。原创则从世界里的生活、关系与玩家想体验的事情选择人物。
同人使用常用中文名，区分资料支持、同人补充和未知。不硬性设人数，不用匿名职业凑数量，也不因为资料摘要没提到就放弃重要人物；缺乏依据时明确未知。
${CHARACTER_FORMAT}
只返回{"characters":[...]}，不生成场景、不安排钟点作息、不写未来剧情或详细人物模板，不联网。
共同输入：
${context(input, research)}`;
}

export function buildJointReviewPrompt(input: any, draft: JointPlanningDraft) {
  return `把两份独立候选整理成一份可以继续制作的共同定稿，不是评分报告。
从玩家原话出发判断：输入这句话的人希望进入怎样的世界、见到哪些人和地方？不能把你的偏好冒充玩家明确要求。
你可以增加、删除、合并、修改区域、场景和人物；修好重要遗漏、生活关系错配和重复空间。不要为了显得有工作而改动已经合理的内容。
玩家明确点名/保留/排除的要求优先，不能默默删除或反向加入。详细还原不能缩为核心体验，也不意味着把所有百科名词逐条做成区域。
没有人物的风景、自然空间也可成立；不要求每个地点都有任务。不预写玩家结局。原作未知的住址、跨界权限等不能变成确定事实。
每位人物要有符合其生活关系的场所或接触地点；不能因为缺少居室，就把走廊当卧室。允许多人共同使用空间，人物地点关联不等于同屏人数，不按每场4人删人物。
连接可行性在这一步预留，但不要输出具体边表：私人居室单口，普通功能场景最多3口，少数真实公共或垂直节点最多${CREATOR_MAX_SCENE_EXITS}口；出入口包含区域之间的通路。保留必要公共分流空间；不为凑数字大量造走廊。相关功能房间可合理互通。
初始纳入的独立空间要有依据成立的到达方式，在notes中说明入口场所及不确定边界；不能为了全连通编造传送能力或把已明确封闭的门说成可通行。
逐项处理候选openQuestions，并在changes中简记处理结果。原作未给精确边界、街道走向或室内布局，不等于这个生活圈无法成立；可依据明确的包含关系安排普通通行，游戏化细节注明design，资料未知项保留notes。不同空间确实没有成立的到达方式、或玩家硬性要求互相矛盾而无法消解时，返回明确conflict；不要仅把这个冲突挪到notes冒充解决，也不能为消除疑问编造原作事实。
${PLACE_FORMAT}
${CHARACTER_FORMAT}
定稿中characters还须有locationIds，引用定稿场景id，至少一个合理活动/接触地点；relationships与placeNeeds保留。
未改动的区域、空间、场景、人物保留候选id；新增的id不得复用已删除对象的id。删除、合并或改名在changes中一句说明对象和原因。
只返回完整紧凑JSON：{"conflict":null或具体未解决冲突,"regions":[...],"mapSpaces":[...],"characters":[...],"changes":[...],"notes":[...]}。
不能只返回评价或补丁；不输出坐标、连接、完整人物档案或作画说明。候选理由不是事实证据，不因为候选自称必要就全部照收。
最重要的共同输入：
${context(input, draft.research)}
地点候选：
${JSON.stringify(draft.places)}
人物候选：
${JSON.stringify(draft.characters)}`;
}

export function validateJointPlaces(raw: any, input: any, candidateOnly = false): JointPlaceOutline {
  if (!list(raw?.openQuestions || [], 80)) throw new Error("候选待解决问题格式无效。");
  const openQuestions = [...(raw?.openQuestions || [])];
  if (candidateOnly && raw?.conflict) openQuestions.push(String(raw.conflict).slice(0, 500));
  if (!candidateOnly && openQuestions.length) throw new Error(`共同定稿仍有未解决的问题：${openQuestions.join("；")}`);
  const catalog = validateCreatorRegionCatalog({
    ...raw, locations: undefined, ...(candidateOnly ? { conflict: null } : {}),
  }, { ...input, jointScenePlanning: true }, {}, false);
  for (const region of raw.regions) {
    if (!string(region.reason, 400) || !Array.isArray(region.scenes) || !region.scenes.length || region.scenes.length > 120) {
      throw new Error(`区域${region.name}缺少存在理由或场景。`);
    }
    for (const scene of region.scenes) {
      if (!string(scene.reason, 400) || !basis(scene.basis)
        || !["public", "functional", "private", "vertical"].includes(scene.access)
        || !scene.id.startsWith(`${region.id}_`)) {
        throw new Error(`场景${scene.name}的理由、用途、依据或区域前缀无效。`);
      }
    }
  }
  if (!list(raw.notes || [], 80)) throw new Error("地点备注格式无效。");
  return { regions: raw.regions.map((region: any) => ({
    id: region.id, name: region.name, mapSpaceId: region.mapSpaceId, scope: region.scope, reason: region.reason,
    scenes: region.scenes.map(({ id, name, description, reason, access, basis }: any) =>
      ({ id, name, description, reason, access, basis })),
  })), mapSpaces: catalog.mapSpaces, notes: raw.notes || [],
  ...(openQuestions.length ? { openQuestions: [...new Set(openQuestions)] } : {}) };
}

export function validateJointCharacters(raw: any): JointCharacterOutline[] {
  const characters = raw?.characters;
  if (!Array.isArray(characters) || characters.length > 500
    || characters.some(character => !string(character.id, 80) || !string(character.name, 80)
      || !string(character.role, 400) || !string(character.reason, 400) || !basis(character.basis)
      || !list(character.relationships) || !list(character.placeNeeds))
    || new Set(characters.map(character => character.id)).size !== characters.length
    || new Set(characters.map(character => character.name.trim())).size !== characters.length) {
    throw new Error("人物候选缺少身份、理由、关系/场所需求，或姓名/编号重复。");
  }
  return characters.map(({ id, name, role, reason, relationships, placeNeeds, basis, locationIds }) =>
    ({ id, name, role, reason, relationships, placeNeeds, basis, ...(locationIds ? { locationIds } : {}) }));
}

export function validateJointPlan(raw: any, input: any): JointWorldPlan {
  const places = validateJointPlaces(raw, input);
  const characters = validateJointCharacters(raw);
  const ids = new Set(places.regions.flatMap(region => region.scenes.map(scene => scene.id)));
  for (const person of characters) {
    if (!Array.isArray(person.locationIds) || !person.locationIds.length
      || new Set(person.locationIds).size !== person.locationIds.length
      || person.locationIds.some(id => !ids.has(id))) throw new Error(`${person.name}缺少合法的定稿地点关联。`);
  }
  for (const region of places.regions) {
    const capacity = region.scenes.reduce((sum, scene) => sum
      + (scene.access === "private" ? 1 : scene.access === "functional" ? 3 : CREATOR_MAX_SCENE_EXITS), 0);
    const required = 2 * (region.scenes.length - 1) + (places.regions.length > 1 ? 1 : 0);
    if (capacity < required) throw new Error(`${region.name}缺少合理分流空间：可用出口总数${capacity}，连通本区并保留对外入口至少需要${required}。请调整实际场所，不删重要内容或伪改用途标签。`);
  }
  if (!list(raw.changes, 250)) throw new Error("定稿缺少简短改动说明列表。");
  return { ...places, characters, changes: raw.changes };
}

export async function runJointPlanning(params: {
  input: any;
  providerIdentity: string[];
  checkpoint?: JointPlanningDraft;
  generate: Generate;
  research: (prompt: string) => Promise<Research>;
  requireSearch: boolean;
  signal: AbortSignal;
  emit: (event: JointPlanningEvent) => void;
}) {
  const { input, generate, signal, emit } = params;
  if (input.currentRegions?.length || input.currentLocations?.length
    || input.currentMapSpaces?.some((space: any) => space.id !== "map_space_surface" || space.kind !== "surface" || space.parentSpaceId)) {
    throw new Error("共同规划实验只用于尚无地图的新工程；已有世界不会被自动删改。");
  }
  const inputHash = createHash("sha256").update(JSON.stringify([
    jointPlanningInputKey(input), params.providerIdentity, params.requireSearch,
  ])).digest("hex");
  let draft: JointPlanningDraft = params.checkpoint?.version === 1 && params.checkpoint.inputHash === inputHash
    ? structuredClone(params.checkpoint) : { version: 1, inputHash };
  const checkpoint = () => {
    signal.throwIfAborted();
    emit({ type: "checkpoint", draft: structuredClone(draft) });
  };
  const checked = async <T>(prompt: string, label: string, validate: (raw: any) => T): Promise<T> => {
    const raw = await generate(prompt, label);
    signal.throwIfAborted();
    try { return validate(raw); } catch (error) {
      emit({ type: "progress", message: `${label}正在修正：${error instanceof Error ? error.message : error} 已完成阶段保留。` });
      const fixed = await generate(`${prompt}\n\n上次输出：${JSON.stringify(raw)}\n验收错误：${error instanceof Error ? error.message : error}\n只修复这项具体错误，保留其他合理内容；重新返回完整JSON。`, `${label} repair`);
      signal.throwIfAborted();
      return validate(fixed);
    }
  };
  if (!draft.research) {
    emit({ type: "progress", message: "正在核对世界人物、地点与生活关系资料..." });
    draft.research = params.requireSearch
      ? await params.research(buildJointResearchPrompt(input))
      : { text: "", sources: [], usedWebSearch: false, searchStatus: "not_used" };
    if (params.requireSearch && (!draft.research.usedWebSearch || draft.research.searchStatus !== "completed"
      || !draft.research.sources.length)) throw new Error("共同规划未取得可确认的联网资料，尚未开始候选设计。");
    checkpoint();
  }
  emit({ type: "progress", message: "正在并行设计地点候选和人物候选；人物不受已有地图限制..." });
  const stages = await Promise.allSettled([
    (async () => {
      if (draft.places) { draft.places = validateJointPlaces(draft.places, input, true); return; }
      draft.places = await checked(buildJointPlacesPrompt(input, draft.research), "地点候选",
        raw => validateJointPlaces(raw, input, true));
      checkpoint();
    })(),
    (async () => {
      if (draft.characters) { draft.characters = validateJointCharacters({ characters: draft.characters }); return; }
      draft.characters = await checked(buildJointCharactersPrompt(input, draft.research), "人物候选", validateJointCharacters);
      checkpoint();
    })(),
  ]);
  const failure = stages.find(result => result.status === "rejected");
  if (failure?.status === "rejected") throw failure.reason;
  signal.throwIfAborted();
  if (draft.result) draft.result = validateJointPlan(draft.result, input);
  else {
    emit({ type: "progress", message: "人物与地点候选已保存，正在结合玩家原话共同整理..." });
    draft.result = await checked(buildJointReviewPrompt(input, draft), "人物与地点共同整理", raw => validateJointPlan(raw, input));
    checkpoint();
  }
  const catalog: CreatorRegionCatalog = {
    version: 1, inputHash: await creatorRegionPlanInputHash(input), createdAt: Date.now(),
    regions: draft.result.regions.map(region => ({
      id: region.id, name: region.name, mapSpaceId: region.mapSpaceId, scope: region.scope,
      plannedSceneNames: region.scenes.map(scene => scene.name), plannedLocationCount: region.scenes.length,
    })),
    mapSpaces: draft.result.mapSpaces,
    review: { createdAt: Date.now(), status: "needs_review", sources: draft.research.sources,
      evidence: [], notes: draft.result.notes },
    usedWebSearch: draft.research.usedWebSearch, searchStatus: draft.research.searchStatus,
  };
  emit({ type: "result", draft, regionCatalog: catalog });
  return { draft, regionCatalog: catalog };
}
