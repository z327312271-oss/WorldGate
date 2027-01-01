import {
  buildPanoramaCharacterActionGuidelines,
  normalizePanoramaFootPoint,
} from "./scene/panoramaCharacterStaging";

export type CreatorRegionCharacterActionState = {
  id: string;
  characterId?: string;
  characterName: string;
  stateLabel?: string;
  visualDescription?: string;
  preferredZone?: string;
  placementPoint2d?: [number, number];
  routineActivities?: string[];
  fixedActivity?: string;
};

export type CreatorRegionCharacterActionScene = {
  locationId: string;
  sceneId?: string;
  locationKey?: string;
  name: string;
  imageIndex: number;
  requiredCharacterStates: CreatorRegionCharacterActionState[];
  currentMaterialImageIndex?: number;
};

export type CreatorRegionCharacterActionProfile = {
  id: string;
  name: string;
  identity?: string;
  role?: string;
  description?: string;
  characterSetting?: string;
  personality?: string;
  presenceRules?: string;
};

export type CreatorRegionCharacterActionPlan = Record<
  string,
  Array<CreatorRegionCharacterActionState & {
    stateLabel: string;
    visualDescription: string;
    preferredZone: string;
    placementPoint2d: [number, number];
  }>
>;

export type CreatorRegionSceneBehaviorMode =
  | "direct_interaction"
  | "local_presence"
  | "ambient_only";

export type CreatorRegionSceneBehavior = {
  mode: CreatorRegionSceneBehaviorMode;
  reason: string;
};

function cleanText(value: unknown, maximum: number) {
  return String(value || "").trim().slice(0, maximum);
}

function normalizePlacementPoint2d(value: unknown): [number, number] | null {
  return normalizePanoramaFootPoint(value);
}

const NON_VISUAL_ACTION_PATTERN =
  /宣布|决定|安排|计划|管理|接待流程|接待顺序|工作流程|人物意图|事件结果/;

function normalizeAction(value: unknown) {
  const action = cleanText(value, 96)
    .replace(/\s+/g, " ")
    .replace(/[。！？!?]+$/g, "")
    .trim();
  if (NON_VISUAL_ACTION_PATTERN.test(action)) {
    throw new Error(`动作包含画面无法直接表现的叙事内容：${action}。`);
  }
  return action;
}

export function buildCreatorRegionCharacterActionPrompt(options: {
  regionId: string;
  regionName: string;
  scenes: CreatorRegionCharacterActionScene[];
  profiles: CreatorRegionCharacterActionProfile[];
  classifySceneBehavior?: boolean;
  edit?: {
    message: string;
    instruction: string;
    targetCharacterId?: string;
    conversation?: unknown;
  };
}) {
  const sceneContract = options.scenes.map((scene) => ({
    locationId: scene.locationId,
    name: scene.name,
    imageIndex: scene.imageIndex,
    currentMaterialImageIndex: scene.currentMaterialImageIndex,
    characters: scene.requiredCharacterStates.map((state) => ({
      id: state.id,
      characterId: state.characterId,
      characterName: state.characterName,
      ...(state.fixedActivity ? { fixedActivity: state.fixedActivity } : {}),
      ...(state.routineActivities?.length ? { routineActivities: state.routineActivities } : {}),
      ...(options.edit ? { oldAction: state.stateLabel, oldPlacementPoint2d: state.placementPoint2d,
        locked: Boolean(options.edit.targetCharacterId && options.edit.targetCharacterId !== state.characterId) } : {}),
    })),
  }));
  const stagingGuidelines = buildPanoramaCharacterActionGuidelines({
    mode: "region_batch",
  });
  const taskPrompt = `
动作设计要同时体现「人物本身、该人物在此处的作息（routineActivities）」和「当前真实环境」：先看清当前空景图里中近处有哪些真实可依托的停靠点与生活环境，再结合每个人物在该场景的日常作息、身份、职业、性格、习惯与 presenceRules，设计一个像被人无意撞见在过日子的自然定格动作。
${options.classifySceneBehavior
    ? "同时为每张空场景选择行为类型，作为动作设计的限制条件。"
    : "为每个固定人物选择中近景脚底落点，并返回一个简短、自然、依托当前可见环境的动作。"}`.trim();
  const behaviorClassificationPrompt = options.classifySceneBehavior
    ? `
先为每张空场景判断一种行为类型，只用于决定动作：
- direct_interaction：中近处有清楚、伸手够得到且高度匹配的场景物件（如桌椅、书架、柜台、摊位、告示牌），人物可以自然地与该物件发生一帧简单互动。
- local_presence：中近处有可站立的地面、台阶、廊边、路边或树荫，但没有足够近的可接触物件；人物留在中近景地面做自然松弛的日常身体动作或手持随身小日常物，不强行去靠远处物件。
- ambient_only：主要可见建筑或主体在中远处，中近处以开阔地面或通道为主；人物仍落在中近景真实身高位置（y=610-760），表现松弛日常的停留、张望或缓步走过，不为了制造动作而安排刻意表演或战斗特效。
只有 direct_interaction 才可以把具体场景物件接触动作写进 action。其他两类不要强行伸手去扶或倚靠远处够不着的物件，不要编造任务；动作应简短、当前可见、自然，不要把说明、意图或剧情写成动作。
`
    : "";
  return `
${taskPrompt}

这是“${options.regionName}”区域。每张图对应一个固定场景，人物名单已经由之前的步骤确定，不得增加、删除、替换或移动人物到其他场景。
为每个固定人物返回一个图上脚底落点（placementPoint2d，对应空场景图的 0-1000 坐标 [x, y]）和一个简短自然的可见动作。不要描述人物外貌或衣着。

${stagingGuidelines}

有 fixedActivity 时，该动作已由此地作息确定，原样返回为 action，不受建议字数限制，只选择适合的落点，不得换成别的事务。

不要写人物说了什么、为什么这样做或接下来会发生什么；不要把宣布、决定、安排、计划、管理、接待流程、人物意图或事件结果写成动作。不要引入本场固定名单之外的人物或画外事件。

${behaviorClassificationPrompt}

${options.edit ? `本轮是修改已有动作，不是从零设计。只修改下列场景，保留固定名单、未要求改变的动作和落点；若指定targetCharacterId，其他人物的旧动作与落点完全不变。整场母图会重新生成，不能承诺其他人物像素不变。
当前有人母图仅用于对照旧结果，不是空场景，也不能把旧图的错误动作当成修改要求。空场景仍是场所与可见物件依据。
玩家原话：${options.edit.message}
本轮意图及保留边界：${options.edit.instruction}
指定人物：${options.edit.targetCharacterId || "按原话判断本场需要调整的人物，保留未提及者"}
近期上下文（旧提案不等于已执行，当前原话优先）：${JSON.stringify(options.edit.conversation || {})}` : ""}

场景与固定人物：
${JSON.stringify(sceneContract)}

人物设定：
${JSON.stringify(options.profiles)}

只返回合法 JSON，不要使用 Markdown：
{
  "regionId": "${options.regionId}",
  "scenes": [
    {
      "locationId": "场景 locationId",
      ${options.classifySceneBehavior ? '"behaviorMode": "direct_interaction | local_presence | ambient_only",\n      "behaviorReason": "只说明图中中近处是否有适合互动的可见依据，不要写剧情",\n      ' : ""} 
      "characters": [
        {
          "id": "固定状态 id",
          "characterId": "固定人物 characterId",
          "placementPoint2d": [500, 680],
          "action": "一句简短自然的可见环境依托与定格身体动作，不写意图、台词或先后分镜，不要带句号"
        }
      ]
    }
  ]
}
`.trim();
}

export function normalizeCreatorRegionCharacterActionPlan(options: {
  parsed: any;
  scenes: CreatorRegionCharacterActionScene[];
  targetCharacterId?: string;
}): CreatorRegionCharacterActionPlan {
  const rawScenes = Array.isArray(options.parsed?.scenes)
    ? options.parsed.scenes
    : [];
  const result: CreatorRegionCharacterActionPlan = {};
  const sceneIds = new Set(options.scenes.map(scene => scene.locationId));
  if (new Set(rawScenes.map((scene: any) => scene?.locationId)).size !== rawScenes.length
    || rawScenes.some((scene: any) => !sceneIds.has(scene?.locationId))) {
    throw new Error("区域人物规划包含重复或名单外场景，原计划未改变。");
  }

  for (const scene of options.scenes) {
    const rawScene = rawScenes.find(
      (item: any) => cleanText(item?.locationId, 120) === scene.locationId,
    );
    if (!rawScene) throw new Error(`${scene.name}没有返回区域人物规划。`);
    const rawCharacters = Array.isArray(rawScene?.characters)
      ? rawScene.characters
      : [];
    if (rawCharacters.length !== scene.requiredCharacterStates.length) {
      throw new Error(`${scene.name}返回的人物数量与第四步固定名单不一致。`);
    }
    const usedRawIndexes = new Set<number>();
    result[scene.locationId] = scene.requiredCharacterStates.map((required, requiredIndex) => {
      const rawIndex = rawCharacters.findIndex((item: any, index: number) => {
        if (usedRawIndexes.has(index)) return false;
        const id = cleanText(item?.id, 160);
        const characterId = cleanText(item?.characterId, 160);
        const characterName = cleanText(item?.characterName, 120);
        return id === required.id ||
          Boolean(required.characterId && characterId === required.characterId) ||
          characterName === required.characterName;
      });
      if (rawIndex < 0) {
        throw new Error(`${scene.name}缺少固定人物：${required.characterName}。`);
      }
      usedRawIndexes.add(rawIndex);
      const raw = rawCharacters[rawIndex];
      if (raw.characterId && required.characterId && raw.characterId !== required.characterId) {
        throw new Error(`${scene.name}返回了与固定状态不一致的人物编号。`);
      }
      const { routineActivities: _ignoredRoutineActivities, fixedActivity, ...cleanRequired } = required;
      if (options.targetCharacterId && required.characterId !== options.targetCharacterId) {
        if (!required.stateLabel || !required.visualDescription || !required.placementPoint2d) {
          throw new Error(`${scene.name}的${required.characterName}没有可保留的旧动作，请先完成该场景规划。`);
        }
        return { ...cleanRequired, stateLabel: required.stateLabel, visualDescription: required.visualDescription,
          preferredZone: required.preferredZone || `位置标记${requiredIndex + 1}`,
          placementPoint2d: required.placementPoint2d };
      }
      const placementPoint2d = normalizePlacementPoint2d(raw?.placementPoint2d);
      const action = fixedActivity || normalizeAction(raw?.action);
      if (!placementPoint2d || !action) {
        throw new Error(
          `${scene.name}的${required.characterName}缺少图上落点或动作。`,
        );
      }
      return {
        ...cleanRequired,
        stateLabel: action,
        visualDescription: `${action}。`,
        preferredZone: `位置标记${requiredIndex + 1}`,
        placementPoint2d,
      };
    });
  }

  if (rawScenes.length !== options.scenes.length) {
    throw new Error("区域人物规划返回了额外或缺失的场景。");
  }
  return result;
}

export function normalizeCreatorRegionSceneBehavior(options: {
  parsed: any;
  scenes: CreatorRegionCharacterActionScene[];
}): Record<string, CreatorRegionSceneBehavior> {
  const allowed = new Set<CreatorRegionSceneBehaviorMode>([
    "direct_interaction",
    "local_presence",
    "ambient_only",
  ]);
  const rawScenes = Array.isArray(options.parsed?.scenes)
    ? options.parsed.scenes
    : [];
  const result: Record<string, CreatorRegionSceneBehavior> = {};
  for (const scene of options.scenes) {
    const rawScene = rawScenes.find(
      (item: any) => cleanText(item?.locationId, 120) === scene.locationId,
    );
    const mode = cleanText(rawScene?.behaviorMode, 40) as CreatorRegionSceneBehaviorMode;
    if (!rawScene || !allowed.has(mode)) {
      throw new Error(`${scene.name}缺少有效的场景行为分类。`);
    }
    result[scene.locationId] = {
      mode,
      reason: cleanText(rawScene?.behaviorReason, 180),
    };
  }
  return result;
}
