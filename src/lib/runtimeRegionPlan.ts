import { composeCreatorVisualBrief, connectorReferenceIntroduction } from "../../shared/creatorPanoramaPrompt";
import { ensureLocationIdentityInImagePrompt } from "./worldSourcePrompt";

export type RuntimeRegionSceneSlot = "hub" | "character" | "gathering" | "workshop" | "boundary";

export const RUNTIME_REGION_CONNECTION_SLOTS: ReadonlyArray<
  readonly [RuntimeRegionSceneSlot, RuntimeRegionSceneSlot]
> = [
  ["hub", "character"],
  ["hub", "gathering"],
  ["gathering", "workshop"],
  ["workshop", "boundary"],
];

export const RUNTIME_REGION_SOURCE = "runtime_region_contract_v1";

export type RuntimeRegionRarity = "common" | "uncommon" | "rare";

export type RuntimeRegionResourcePlan = {
  id: string;
  name: string;
  description: string;
  rarity: RuntimeRegionRarity;
};

export type RuntimeRegionFunctionSkin = {
  id: string;
  name: string;
  description: string;
  functionId: "rest" | "shared_storage" | "rule_action";
};

export type RuntimeRegionScenePlan = {
  id: string;
  slot: RuntimeRegionSceneSlot;
  name: string;
  description: string;
  imagePrompt: string;
  functionSkins: RuntimeRegionFunctionSkin[];
};

export type RuntimeRegionCharacterActionPlan = {
  id: string;
  sceneId: string;
  stateLabel: string;
  visualDescription: string;
  dialogueContext: string;
  initialInteractionText: string;
};

export type RuntimeRegionScheduleCandidatePlan = {
  actionId: string;
  weight: number;
};

export type RuntimeRegionScheduleBlockPlan = {
  id: string;
  startMinute: number;
  endMinute: number;
  candidates: RuntimeRegionScheduleCandidatePlan[];
};

export type RuntimeRegionCharacterPlan = {
  characterId: string;
  characterName: string;
  actionBudget: number;
  actions: RuntimeRegionCharacterActionPlan[];
  schedule: RuntimeRegionScheduleBlockPlan[];
};

export type LegacyRuntimeRegionPlan = {
  version: 5;
  id: string;
  name: string;
  description: string;
  visualGuide: string;
  selectedCharacterId?: string;
  characters: RuntimeRegionCharacterPlan[];
  scenes: [
    RuntimeRegionScenePlan,
    RuntimeRegionScenePlan,
    RuntimeRegionScenePlan,
    RuntimeRegionScenePlan,
    RuntimeRegionScenePlan,
  ];
  resources: RuntimeRegionResourcePlan[];
};

export type RuntimeRegionFixedObjectPlan = {
  id: string;
  name: string;
  description: string;
};

export type RuntimeRegionActivityLocationPlan = {
  sceneId: string;
  locationKey?: string;
  title?: string;
  weight: number;
  source: "new_region" | "existing_world";
};

export type RuntimeRegionCharacterPlanV6 = RuntimeRegionCharacterPlan & {
  source: "existing" | "new";
  profile?: {
    id: string;
    name: string;
    identity?: string;
    personality?: string;
    speakingStyle?: string;
    appearance?: string;
    visualPrompt?: string;
  };
  activityLocations: RuntimeRegionActivityLocationPlan[];
};

export type RuntimeRegionScenePlanV6 = RuntimeRegionScenePlan & {
  index: number;
  role: "main" | "bridge";
  /** 给外部画师识别地点用的普通可见描述，不使用项目私有名称。 */
  painterPlaceDescription: string;
  /** 只供绘卷底图使用的简短可见地貌或建筑，不含地点名和 UI 信息。 */
  mapLandmark: string;
  /** 场景地标在新区方形绘卷中的规划坐标；最终坐标还会由视觉定位校正。 */
  mapX: number;
  mapY: number;
  fixedObjects: RuntimeRegionFixedObjectPlan[];
  lighting?: string;
  lightMode?: "world" | "fixed";
  fixedLight?: string;
  /** 极速单轮模式直接产出的 X3 完整作画说明（含作品身份前缀、内容、眼高与光影），跳过二次 location-visual-briefs。 */
  visualBrief?: string;
  /** 首次新区生成是否为这个场景生成角色状态包；桥接场景固定延后。 */
  initialCharacterPackage: boolean;
};

export type RuntimeRegionPlanV6 = {
  residents?: import("./residentPlan").Resident[];
  suggestedLayerName?: string;
  version: 6;
  id: string;
  name: string;
  description: string;
  visualGuide: string;
  size: 3 | 5 | 7;
  fastProgressive?: boolean;
  lightMode?: "world" | "fixed";
  fixedLight?: string;
  selectedCharacterId?: string;
  characters: RuntimeRegionCharacterPlanV6[];
  scenes: RuntimeRegionScenePlanV6[];
  resources: [];
  estimatedCalls: {
    text: number;
    image: number;
    notes?: string;
  };
};

export type RuntimeRegionPlan = LegacyRuntimeRegionPlan | RuntimeRegionPlanV6;

export function buildRuntimeRegionSceneImagePrompt(
  scenePlan: RuntimeRegionScenePlanV6,
  allScenePlans: RuntimeRegionScenePlanV6[],
) {
  // The player-facing name may be a project-private label. Image prompts must
  // stay self-contained, so use the painter-facing prompt as the only scene
  // description and never synthesize a prompt from scenePlan.name.
  const painterPrompt = cleanText(scenePlan.imagePrompt, 240)
    // Older previews could wrap the model's natural drawing request again.
    // Preserve requests such as "画一条/一处/一间/一座", not just "画一张".
    .replace(
      /^请画一张\s*((?:请)?(?:画(?:一|出|成)|绘制))/u,
      "$1",
    )
    .replace(/([^的\s])360度(?=(?:室内|室外|全景))/gu, "$1的360度");
  const drawingRequest = /^(?:请)?(?:画(?:一|出|成)|绘制)/u.test(painterPrompt)
    ? painterPrompt
    : painterPrompt
      ? `请画一张${painterPrompt}的360度全景图。`
      : "请画一张当前连接空间的360度全景图。";
  const leftScene = allScenePlans[scenePlan.index - 1];
  const rightScene = allScenePlans[scenePlan.index + 1];
  if (scenePlan.role !== "bridge" || !leftScene || !rightScene) return drawingRequest;

  const leftDescription = cleanText(leftScene.painterPlaceDescription, 180)
    || "一处可以直接辨认的真实场景";
  const rightDescription = cleanText(rightScene.painterPlaceDescription, 180)
    || "一处可以直接辨认的真实场景";
  const connectorContent = painterPrompt
    .replace(/^(?:请)?(?:画(?:一[张处条间座]|出|成)|绘制)/u, "")
    .replace(/的?360度(?:室内|室外)?全景图/gu, "")
    .trim().replace(/[。；]+$/u, "");

  return [
    connectorReferenceIntroduction([leftDescription, rightDescription]),
    composeCreatorVisualBrief(
      `${connectorContent.startsWith("画面内容是") ? connectorContent : `画面内容是${connectorContent || scenePlan.painterPlaceDescription}`}。两端各有一处与空间结构相符的出口，出口外的样式、材质和颜色与对应参考图一致。`,
      `和两张参考图是同一时刻。${scenePlan.lighting || "光源、光色和明暗沿用对应参考图。"}`,
    ),
  ].join("\n\n");
}

export type RuntimeRegionMapContext = {
  layer?: number;
  layerName?: string;
  suggestLayerName?: boolean;
  mapSpaceId: string;
  sourceMapSpaceId: string;
  placementMode: "adjacent" | "child";
  targetGridX: number;
  targetGridY: number;
  targetCreatorLayout?: { offsetX: number; offsetY: number; elevation: number };
  entrySide: "left" | "right" | "top" | "bottom";
  neighbors: Array<{
    side: "left" | "right" | "top" | "bottom";
    tileId: string;
    regionId: string;
    name: string;
    imageUrl: string;
  }>;
  requireNeighborEdges?: boolean;
  parentSceneId?: string;
  childSpaceName?: string;
  portalDirection?: "up" | "down" | "inward" | "special";
  portalLabel?: string;
  portalVisibleFeature?: string;
};

export type RuntimeRegionPlanContext = {
  regionId: string;
  sourceSceneTitle: string;
  worldSourceMode?: string;
  worldSourceName?: string;
  knownCharacters: Array<{ id: string; name: string }>;
  options?: {
    size: 3 | 5 | 7;
    newCharacterCount: number;
    automaticCharacters?: boolean;
    newCharacterDescription?: string;
    locationDescriptions?: string[];
    reviewCharacterDesigns?: boolean;
    fastProgressive?: boolean;
  };
  existingLocations?: Array<{
    sceneId: string;
    locationKey?: string;
    title?: string;
  }>;
};

export function getRuntimeRegionFallbackWorldPosition(hotspot: {
  createdByAction?: string;
  x?: number;
  y?: number;
}) {
  if (hotspot.createdByAction !== RUNTIME_REGION_SOURCE) return null;
  const x = Number(hotspot.x);
  const y = Number(hotspot.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const normalizedX = Math.max(0.04, Math.min(0.96, x));
  const normalizedY = Math.max(0.04, Math.min(0.96, y));
  return {
    yaw: (normalizedX - 0.5) * Math.PI * 2,
    pitch: Math.PI / 2 - normalizedY * Math.PI,
  };
}

function cleanText(value: unknown, maxLength: number) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function cleanImagePromptSentence(value: unknown) {
  const text = cleanText(value, 240);
  const sentences = text.match(/[^。！？!?]+[。！？!?]/gu) || [text];
  const shortPrompt = sentences.slice(0, 2).join("") || text;
  return shortPrompt
    .replace(/^(?:画一张)?(?:无人)?360(?:度)?全景(?:图)?[，,：:\s]*/i, "")
    .trim()
    // Repair the common hard join between a place noun and "360度" without
    // changing the model's chosen place or visible feature.
    .replace(/([^的\s])360度(?=(?:室内|室外|全景))/gu, "$1的360度")
    .slice(0, 180);
}

function readRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function readSection(source: Record<string, unknown>, key: string) {
  return readRecord(source[key]);
}

function requiredName(section: Record<string, unknown>, fallback: string) {
  return cleanText(section.name || section.title, 60) || fallback;
}

function safeId(value: unknown, fallback: string, maxLength = 40) {
  const id = String(value || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, maxLength);
  return id || fallback;
}

function createRuntimeRegionActionId(regionId: string, characterId: string, sceneIndex: number) {
  const regionKey = safeId(regionId, "region", 120).slice(-12);
  const characterKey = safeId(characterId, "character", 120).slice(-16);
  return `${regionKey}_${characterKey}_s${sceneIndex + 1}`;
}

function visibleActionLabel(value: unknown, visualDescription: unknown, characterName: string) {
  const withoutCharacterName = (text: string) => {
    const trimmed = text.trim();
    return characterName && trimmed.startsWith(characterName)
      ? trimmed.slice(characterName.length).replace(/^[\s:：,，]+/, "")
      : trimmed;
  };
  const provided = withoutCharacterName(cleanText(value, 60));
  const looksLikeInternalId = /^[a-z0-9_-]+$/i.test(provided) &&
    (provided.includes("__") || /(?:^|_)s\d+$/i.test(provided));
  if (provided && !looksLikeInternalId) return provided;

  const visible = withoutCharacterName(cleanText(visualDescription, 180));
  const doing = visible.match(/(?:正在|正)([^，。；！？]{1,28})/)?.[1];
  return cleanText(doing || visible.split(/[，。；！？]/)[0], 28) || "在这里活动";
}

function parseClockMinute(value: unknown, allowEndOfDay = false) {
  if (typeof value === "string" && /^\d{1,2}:\d{2}$/.test(value.trim())) {
    const [hour, minute] = value.trim().split(":").map(Number);
    if (allowEndOfDay && hour === 24 && minute === 0) return 0;
    if (hour >= 0 && hour < 24 && minute >= 0 && minute < 60) return hour * 60 + minute;
  }
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  const rounded = Math.round(numeric);
  if (allowEndOfDay && rounded === 1440) return 0;
  return rounded >= 0 && rounded < 1440 ? rounded : null;
}

function scheduleBlockContainsMinute(
  block: Pick<RuntimeRegionScheduleBlockPlan, "startMinute" | "endMinute">,
  minute: number,
) {
  return block.startMinute < block.endMinute
    ? minute >= block.startMinute && minute < block.endMinute
    : minute >= block.startMinute || minute < block.endMinute;
}

function normalizeRuntimeRegionCharacters(params: {
  source: Record<string, unknown>;
  regionId: string;
  scenes: RuntimeRegionScenePlan[];
  knownCharacters: RuntimeRegionPlanContext["knownCharacters"];
}) {
  const rawCharacters = Array.isArray(params.source.characters) ? params.source.characters : [];
  if (rawCharacters.length < 1 || rawCharacters.length > 2) {
    throw new Error("区域规划必须登记 1～2 个既有人物及其动作素材和全天作息。");
  }
  const knownById = new Map(params.knownCharacters.map((character) => [character.id.toLocaleLowerCase(), character]));
  const knownByName = new Map(params.knownCharacters.map((character) => [character.name.toLocaleLowerCase(), character]));
  const sceneBySlot = new Map(params.scenes.map((scene) => [scene.slot, scene]));
  const sceneIds = new Set(params.scenes.map((scene) => scene.id));
  const usedCharacterIds = new Set<string>();
  const usedActionIds = new Set<string>();

  const characters = rawCharacters.map((rawCharacter, characterIndex) => {
    const character = readRecord(rawCharacter);
    const requestedId = cleanText(character.characterId || character.id || character.characterName, 120).toLocaleLowerCase();
    const known = knownById.get(requestedId) || knownByName.get(requestedId);
    if (!known || usedCharacterIds.has(known.id)) {
      throw new Error("区域人物必须使用 Known characters 中不重复的真实人物 id。");
    }
    usedCharacterIds.add(known.id);

    const rawActions = Array.isArray(character.actions) ? character.actions : [];
    if (rawActions.length < 8 || rawActions.length > 12) {
      throw new Error(`${known.name} 的动作素材预算必须是 8～12 个，且 actions 数量必须与预算一致。`);
    }
    const actions = rawActions.map((rawAction, actionIndex) => {
      const action = readRecord(rawAction);
      const rawSceneRef = cleanText(action.sceneId || action.sceneSlot || action.slot, 120);
      const resolvedScene = sceneIds.has(rawSceneRef)
        ? params.scenes.find((scene) => scene.id === rawSceneRef)
        : sceneBySlot.get(
            (rawSceneRef === "secondary" ? "workshop" : rawSceneRef) as RuntimeRegionSceneSlot,
          );
      if (!resolvedScene) {
        throw new Error(`${known.name} 的动作引用了不存在的区域场景：${rawSceneRef || "空"}。`);
      }
      let id = safeId(
        action.id,
        `${safeId(known.id, `character_${characterIndex + 1}`, 22)}_action_${actionIndex + 1}`,
      );
      while (usedActionIds.has(id)) id = safeId(`${id}_${actionIndex + 1}`, `action_${usedActionIds.size + 1}`);
      usedActionIds.add(id);
      const visualDescription = cleanText(action.visualDescription || action.description, 420);
      const stateLabel = visibleActionLabel(
        action.stateLabel || action.label || action.action,
        visualDescription,
        known.name,
      );
      if (!stateLabel || !visualDescription) {
        throw new Error(`${known.name} 的每个动作都必须填写动作名和可直接生图的视觉描述。`);
      }
      return {
        id,
        sceneId: resolvedScene.id,
        stateLabel,
        visualDescription,
        dialogueContext: cleanText(action.dialogueContext || action.interactionContext, 260) ||
          `${known.name}正在${stateLabel}，玩家可以根据这个正在发生的动作与其交谈。`,
        initialInteractionText: cleanText(action.initialInteractionText, 420) ||
          `${known.name}正在${stateLabel}。`,
      } satisfies RuntimeRegionCharacterActionPlan;
    });
    const actionIds = new Set(actions.map((action) => action.id));
    const actionSceneCount = new Set(actions.map((action) => action.sceneId)).size;
    if (actionSceneCount < 2 || actionSceneCount > 3) {
      throw new Error(`${known.name} 的动作必须集中分布在 2～3 个区域场景。`);
    }

    const rawSchedule = Array.isArray(character.schedule) ? character.schedule : [];
    if (rawSchedule.length < 2 || rawSchedule.length > 12) {
      throw new Error(`${known.name} 必须提供 2～12 个连续作息时间段。`);
    }
    const usedBlockIds = new Set<string>();
    const schedule = rawSchedule.map((rawBlock, blockIndex) => {
      const block = readRecord(rawBlock);
      const startMinute = parseClockMinute(block.startMinute ?? block.start, false);
      const endMinute = parseClockMinute(block.endMinute ?? block.end, true);
      if (startMinute === null || endMinute === null || startMinute === endMinute) {
        throw new Error(`${known.name} 的作息时间段 ${blockIndex + 1} 起止时间无效。`);
      }
      const rawCandidates = Array.isArray(block.candidates) ? block.candidates : [];
      if (rawCandidates.length < 1 || rawCandidates.length > 4) {
        throw new Error(`${known.name} 的每个作息段必须提供 1～4 个加权候选动作。`);
      }
      const seenCandidates = new Set<string>();
      const candidates = rawCandidates.map((rawCandidate) => {
        const candidate = readRecord(rawCandidate);
        const actionId = safeId(candidate.actionId || candidate.id, "", 40);
        const weight = Math.round(Number(candidate.weight));
        if (!actionIds.has(actionId) || seenCandidates.has(actionId)) {
          throw new Error(`${known.name} 的作息引用了不存在或重复的动作：${actionId || "空"}。`);
        }
        if (!Number.isFinite(weight) || weight < 1 || weight > 1000) {
          throw new Error(`${known.name} 的作息候选权重必须是 1～1000 的正整数。`);
        }
        seenCandidates.add(actionId);
        return { actionId, weight } satisfies RuntimeRegionScheduleCandidatePlan;
      });
      const blockId = safeId(block.id, `block_${blockIndex + 1}`);
      if (usedBlockIds.has(blockId)) {
        throw new Error(`${known.name} 的作息时间段 id 重复：${blockId}。`);
      }
      usedBlockIds.add(blockId);
      return {
        id: blockId,
        startMinute,
        endMinute,
        candidates,
      } satisfies RuntimeRegionScheduleBlockPlan;
    });

    for (let minute = 0; minute < 1440; minute += 1) {
      const covering = schedule.filter((block) => scheduleBlockContainsMinute(block, minute));
      if (covering.length !== 1) {
        throw new Error(`${known.name} 的全天作息在 ${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")} ${covering.length ? "发生重叠" : "存在空白"}。`);
      }
    }
    const referencedActions = new Set(schedule.flatMap((block) => block.candidates.map((candidate) => candidate.actionId)));
    const unusedActions = actions.filter((action) => !referencedActions.has(action.id));
    if (unusedActions.length) {
      throw new Error(`${known.name} 有未被作息引用的动作素材：${unusedActions.map((action) => action.id).join("、")}。`);
    }
    const declaredBudget = Math.round(Number(character.actionBudget ?? actions.length));
    if (declaredBudget !== actions.length) {
      throw new Error(`${known.name} 的 actionBudget 必须等于实际动作数 ${actions.length}。`);
    }
    return {
      characterId: known.id,
      characterName: known.name,
      actionBudget: actions.length,
      actions,
      schedule,
    } satisfies RuntimeRegionCharacterPlan;
  });

  for (const scene of params.scenes) {
    const count = characters.reduce(
      (total, character) => total + character.actions.filter((action) => action.sceneId === scene.id).length,
      0,
    );
    if (count > 0 && (count < 3 || count > 4)) {
      throw new Error(`${scene.name} 被安排了 ${count} 个动作贴片；启用人物状态包的场景必须集中安排 3～4 个动作，不能把 1～2 个动作摊薄到每个场景。`);
    }
  }
  const characterScene = sceneBySlot.get("character");
  if (!characterScene || !characters.some((character) => character.actions.some((action) => action.sceneId === characterScene.id))) {
    throw new Error("人物场景必须至少拥有一个真实人物动作贴片。 ");
  }
  return characters;
}

function makeScenePlan(params: {
  regionId: string;
  slot: RuntimeRegionSceneSlot;
  section: Record<string, unknown>;
  fallbackName: string;
  fallbackDescription: string;
  functionSkins: RuntimeRegionFunctionSkin[];
}) {
  const name = requiredName(params.section, params.fallbackName);
  const description = cleanText(params.section.description, 600) || params.fallbackDescription;
  const imagePrompt = cleanText(
    params.section.imagePrompt || params.section.visualPrompt,
    1200,
  ) || description;
  return {
    id: `${params.regionId}_${params.slot}`,
    slot: params.slot,
    name,
    description,
    imagePrompt,
    functionSkins: params.functionSkins,
  } satisfies RuntimeRegionScenePlan;
}

function makeFunctionSkin(
  regionId: string,
  functionId: RuntimeRegionFunctionSkin["functionId"],
  section: Record<string, unknown>,
  nameKeys: string[],
  descriptionKeys: string[],
  fallbackName: string,
  fallbackDescription: string,
) {
  const readFirst = (keys: string[], maxLength: number) =>
    keys.map((key) => cleanText(section[key], maxLength)).find(Boolean) || "";
  return {
    id: `${regionId}_${functionId}`,
    functionId,
    name: readFirst(nameKeys, 60) || fallbackName,
    description: readFirst(descriptionKeys, 360) || fallbackDescription,
  } satisfies RuntimeRegionFunctionSkin;
}

function readSceneIndex(value: unknown): number {
  return typeof value === "number" || (typeof value === "string" && value.trim() !== "")
    ? Number(value) : NaN;
}

function sanitizeFastVisualContent(raw: unknown, sceneName: string): string {
  const cleaned = cleanText(raw, 650)
    .replace(/(?:正前方|正后方|左前方|右前方|左后方|右后方|前方|后方|背后|身后|左侧|右侧|正面|左边|右边|一侧|另一侧)/gu, "")
    .replace(/，{2,}/gu, "，")
    .replace(/。{2,}/gu, "。")
    .replace(/^[，、；]+/u, "")
    .trim();
  if (!cleaned) return "";
  return cleaned.startsWith("画面内容是")
    ? cleaned
    : `画面内容是${sceneName}，${cleaned}`;
}

function normalizeRuntimeRegionPlanV6(
  raw: unknown,
  context: RuntimeRegionPlanContext & { options: NonNullable<RuntimeRegionPlanContext["options"]> },
): RuntimeRegionPlanV6 {
  const source = readRecord(readRecord(raw).plan || raw);
  const region = readRecord(source.region);
  const name = requiredName(region, "");
  if (!name) throw new Error("AI 没有填写有效的新区域名称。");
  const fastProgressive = context.options.fastProgressive === true;
  const regionFixedLight = cleanText(region.fixedLight, 360) || undefined;
  const regionLightMode: "world" | "fixed" | undefined =
    region.lightMode === "fixed" || Boolean(regionFixedLight)
      ? "fixed"
      : region.lightMode === "world"
        ? "world"
        : undefined;
  const size = context.options.size;
  const rawScenes = Array.isArray(source.scenes) ? source.scenes : [];
  if (rawScenes.length !== size) {
    throw new Error(`新区必须正好填写 ${size} 个线性地点，当前返回 ${rawScenes.length} 个。`);
  }
  const slotForIndex = (index: number): RuntimeRegionSceneSlot => {
    if (index === 0) return "hub";
    if (index === size - 1) return "boundary";
    return (["character", "gathering", "workshop"] as const)[(index - 1) % 3];
  };
  const repairIssues: string[] = [];
  const scenes: RuntimeRegionScenePlanV6[] = rawScenes.map((value, index) => {
    const item = readRecord(value);
    const sceneName = requiredName(item, `地点 ${index + 1}`);
    const description = cleanText(item.description, 700);
    const painterPlaceDescription = cleanText(
      item.painterPlaceDescription || item.painterDescription || item.visiblePlaceDescription || description,
      180,
    );
    const rawVisualContent = cleanText(item.visualContent || item.content, 650);
    const imagePrompt = cleanImagePromptSentence(item.imagePrompt || item.visualPrompt || rawVisualContent);
    const mapLandmark = cleanText(item.mapLandmark || item.mapFeature || description, 100)
      .split(/[。！？!?；;]/, 1)[0]
      .trim();
    if (!description || !painterPlaceDescription || !imagePrompt || !mapLandmark) {
      throw new Error(`${sceneName} 缺少具体地点描述、给画师看的普通地点说明、图片句或地图地标。`);
    }
    if (!fastProgressive && /(通往|前往|返回)[“”"「」]?[^，。；;\n]{1,40}|进入[^，。；;\n]{0,20}(区域|新区|地点)|路牌|指示牌|写着|标有/.test(imagePrompt)) {
      repairIssues.push(`${sceneName} 的 imagePrompt 混入了目的地、路牌文字或进入用途；只允许描述当前画面真实可见的形状与位置。`);
    }
    const mapPosition = readRecord(item.mapPosition || item.mapCoordinates);
    const rawMapX = Number(mapPosition.x ?? item.mapX);
    const rawMapY = Number(mapPosition.y ?? item.mapY);
    if (!Number.isFinite(rawMapX) || !Number.isFinite(rawMapY)) {
      throw new Error(`${sceneName} 缺少新区绘卷中的二维地理坐标。`);
    }
    const mapX = Math.max(0.1, Math.min(0.9, rawMapX));
    const mapY = Math.max(0.1, Math.min(0.9, rawMapY));
    const sceneFixedLight = cleanText(item.fixedLight, 360) || undefined;
    const lightMode: "world" | "fixed" | undefined =
      item.lightMode === "fixed" || Boolean(sceneFixedLight)
        ? "fixed"
        : item.lightMode === "world"
          ? "world"
          : regionLightMode;
    const effectiveFixedLight =
      sceneFixedLight || (lightMode === "fixed" ? regionFixedLight : undefined);
    const lighting = cleanText(item.lighting, 500) || effectiveFixedLight || undefined;
    let visualBrief: string | undefined;
    if (fastProgressive || rawVisualContent) {
      const contentBody = sanitizeFastVisualContent(rawVisualContent || imagePrompt, sceneName);
      const lightingBody =
        lighting ||
        (lightMode === "fixed"
          ? "室内没有外界日光，稳定的本地灯火照亮建筑结构与空间层次，明暗层次分明。"
          : "");
      if (contentBody) {
        visualBrief = ensureLocationIdentityInImagePrompt({
          prompt: composeCreatorVisualBrief(contentBody, lightingBody),
          mode: context.worldSourceMode,
          sourceName: context.worldSourceName,
          locationName: sceneName,
        });
      }
    }
    return {
      id: `${context.regionId}_scene_${index + 1}`,
      slot: slotForIndex(index),
      index,
      role: fastProgressive ? "main" : index % 2 === 0 ? "main" : "bridge",
      initialCharacterPackage: fastProgressive ? false : index % 2 === 0,
      mapLandmark,
      mapX,
      mapY,
      name: sceneName,
      description,
      painterPlaceDescription,
      imagePrompt,
      lighting,
      lightMode,
      fixedLight: effectiveFixedLight,
      visualBrief,
      functionSkins: [],
      fixedObjects: [],
    };
  });
  for (let index = 0; index < scenes.length; index += 1) {
    for (let otherIndex = index + 1; otherIndex < scenes.length; otherIndex += 1) {
      const distance = Math.hypot(
        scenes[index].mapX - scenes[otherIndex].mapX,
        scenes[index].mapY - scenes[otherIndex].mapY,
      );
      if (distance < 0.12) {
        throw new Error(`${scenes[index].name} 与 ${scenes[otherIndex].name} 的绘卷坐标过于拥挤。`);
      }
    }
  }
  const sceneByIndex = new Map(scenes.map((scene) => [scene.index, scene]));
  const sceneById = new Map(scenes.map((scene) => [scene.id, scene]));
  const existingLocationById = new Map(
    (context.existingLocations || []).map((location) => [location.sceneId, location]),
  );
  const knownById = new Map(context.knownCharacters.map((character) => [character.id.toLocaleLowerCase(), character]));
  const knownByName = new Map(context.knownCharacters.map((character) => [character.name.toLocaleLowerCase(), character]));
  const rawCharacters = Array.isArray(source.characters) ? source.characters : [];
  const usedIds = new Set<string>();
  const charactersBase = rawCharacters.map((rawCharacter, characterIndex) => {
    const item = readRecord(rawCharacter);
    const requestedId = cleanText(item.characterId || item.id, 120);
    const requestedName = cleanText(item.characterName || item.name, 80);
    const known = knownById.get(requestedId.toLocaleLowerCase()) || knownByName.get(requestedName.toLocaleLowerCase());
    const characterSource: "existing" | "new" = known ? "existing" : "new";
    if (item.source === "existing" && !known) {
      throw new Error(`已有角色 ${requestedName || requestedId || characterIndex + 1} 不在世界角色表里。`);
    }
    const characterId = characterSource === "existing"
      ? known!.id
      : safeId(requestedId, `${context.regionId}_character_${characterIndex + 1}`, 80);
    const characterName = characterSource === "existing" ? known!.name : requestedName;
    if (!characterName || usedIds.has(characterId)) {
      throw new Error("新区人物必须有不重复的 id 和名字。");
    }
    usedIds.add(characterId);
    const rawLocations = Array.isArray(item.activityLocations) ? item.activityLocations : [];
    const activityLocations: RuntimeRegionActivityLocationPlan[] = [];
    const seenLocations = new Set<string>();
    for (const rawLocation of rawLocations) {
      const location = readRecord(rawLocation);
      const rawIndex = readSceneIndex(location.sceneIndex);
      const plannedScene = Number.isInteger(rawIndex) ? sceneByIndex.get(rawIndex) : sceneById.get(String(location.sceneId || ""));
      const existingLocation = existingLocationById.get(String(location.sceneId || ""));
      if (characterSource === "existing" && !plannedScene) continue;
      const sceneId = plannedScene?.id || existingLocation?.sceneId || "";
      if (!sceneId || seenLocations.has(sceneId)) continue;
      seenLocations.add(sceneId);
      activityLocations.push({
        sceneId,
        locationKey: plannedScene?.id || existingLocation?.locationKey,
        title: plannedScene?.name || existingLocation?.title,
        weight: Math.max(1, Math.min(1000, Math.round(Number(location.weight) || 50))),
        source: plannedScene ? "new_region" : "existing_world",
      });
    }
    if (!activityLocations.length) {
      throw new Error(`${characterName} 至少需要一个真实可到达的活动地点。`);
    }
    const profile = characterSource === "new"
      ? {
          id: characterId,
          name: characterName,
          identity: cleanText(item.identity || item.role, 260),
          personality: cleanText(item.personality, 500),
          speakingStyle: cleanText(item.speakingStyle, 360),
          appearance: cleanText(item.appearance, 700),
          visualPrompt: cleanText(item.visualPrompt || item.appearance, 900),
        }
      : undefined;
    if (characterSource === "new" && (!profile?.personality || !profile.appearance)) {
      throw new Error(`新人物 ${characterName} 必须有具体性格和外观设计。`);
    }
    return {
      item,
      characterId,
      characterName,
      source: characterSource,
      profile,
      activityLocations,
    };
  });
  const newCharacterCount = charactersBase.filter((character) => character.source === "new").length;
  if (context.options.automaticCharacters && newCharacterCount > 4) {
    throw new Error("一片新区最多自动新增 4 人；已有角色应复用。");
  }
  if (!context.options.automaticCharacters && newCharacterCount !== context.options.newCharacterCount) {
    throw new Error(`玩家选择新增 ${context.options.newCharacterCount} 人，但方案填写了 ${newCharacterCount} 人。`);
  }

  const rawAssignments = Array.isArray(source.sceneCharacterAssignments)
    ? source.sceneCharacterAssignments
    : [];
  const assignmentsByCharacter = new Map<string, RuntimeRegionCharacterActionPlan[]>();
  const assignedPairs = new Set<string>();
  for (const rawAssignment of rawAssignments) {
    const assignment = readRecord(rawAssignment);
    const rawIndex = readSceneIndex(assignment.sceneIndex);
    const scene = Number.isInteger(rawIndex)
      ? sceneByIndex.get(rawIndex)
      : sceneById.get(String(assignment.sceneId || ""));
    const requestedCharacter = cleanText(assignment.characterId || assignment.characterName, 120).toLocaleLowerCase();
    const character = charactersBase.find((candidate) =>
      candidate.characterId.toLocaleLowerCase() === requestedCharacter ||
      candidate.characterName.toLocaleLowerCase() === requestedCharacter,
    );
    if (!scene || !character) throw new Error("场景人物名单引用了不存在的地点或人物。");
    if (scene.role === "bridge") {
      throw new Error(`${scene.name} is a bridge scene; the initial region build defers character packages for it.`);
    }
    const pairKey = `${scene.id}:${character.characterId}`;
    if (assignedPairs.has(pairKey)) throw new Error(`${character.characterName} 在 ${scene.name} 只能有一张人物贴片。`);
    assignedPairs.add(pairKey);
    const visualDescription = cleanText(assignment.visualDescription, 520);
    if (!visualDescription) throw new Error(`${character.characterName} 在 ${scene.name} 缺少可画的人物动作描述。`);
    const stateLabel = visibleActionLabel(
      assignment.stateLabel || assignment.action,
      visualDescription,
      character.characterName,
    );
    const actions = assignmentsByCharacter.get(character.characterId) || [];
    actions.push({
      id: createRuntimeRegionActionId(context.regionId, character.characterId, scene.index),
      sceneId: scene.id,
      stateLabel,
      visualDescription,
      dialogueContext: cleanText(assignment.dialogueContext, 260) || `${character.characterName}正在${stateLabel}。`,
      initialInteractionText: cleanText(assignment.initialInteractionText, 320) || `${character.characterName}正在${stateLabel}。`,
    });
    assignmentsByCharacter.set(character.characterId, actions);
  }
  for (const scene of scenes) {
    const count = [...assignmentsByCharacter.values()].reduce(
      (total, actions) => total + actions.filter((action) => action.sceneId === scene.id).length,
      0,
    );
    const maximum = scene.role === "main" ? 4 : 3;
    if (count > maximum) throw new Error(`${scene.name} 最多只能同时准备 ${maximum} 个人物贴片。`);
  }
  if (!fastProgressive) {
    for (const character of charactersBase) {
      const actionSceneIds = new Set((assignmentsByCharacter.get(character.characterId) || []).map((action) => action.sceneId));
      const missing = character.activityLocations.filter((location) =>
        location.source === "new_region" &&
        scenes.find((scene) => scene.id === location.sceneId)?.role === "main" &&
        !actionSceneIds.has(location.sceneId),
      );
      if (missing.length) {
        const targets = missing.map(location => {
          const scene = sceneById.get(location.sceneId)!;
          return `${scene.name}（sceneIndex=${scene.index}）`;
        }).join("、");
        repairIssues.push(`${character.characterName} 在新区登记了活动地点，但没有为这些地点准备人物贴片：${targets}。请在 sceneCharacterAssignments 中为 characterId=${character.characterId} 补齐这些地点的首次状态。`);
      }
    }
  }
  if (repairIssues.length) throw new Error(repairIssues.join("\n"));
  const characters: RuntimeRegionCharacterPlanV6[] = charactersBase.map((character) => {
    const actions = [...(assignmentsByCharacter.get(character.characterId) || [])];
    const actionBySceneId = new Map(actions.map((action) => [action.sceneId, action]));
    const rawFixedSchedule = character.source === "new" && Array.isArray(character.item.fixedSchedule)
      ? character.item.fixedSchedule
      : [];
    const schedule: RuntimeRegionScheduleBlockPlan[] = rawFixedSchedule.flatMap((rawBlock, blockIndex) => {
      const block = readRecord(rawBlock);
      const rawIndex = readSceneIndex(block.sceneIndex);
      const scene = Number.isInteger(rawIndex) ? sceneByIndex.get(rawIndex) : sceneById.get(String(block.sceneId || ""));
      let action = scene ? actionBySceneId.get(scene.id) : undefined;
      if (fastProgressive && scene && !action) {
        action = {
          id: createRuntimeRegionActionId(context.regionId, character.characterId, scene.index),
          sceneId: scene.id,
          stateLabel: `留在${scene.name}`,
          visualDescription: `${character.characterName}在${scene.name}照常活动`,
          dialogueContext: `${character.characterName}此刻正在${scene.name}。`,
          initialInteractionText: `${character.characterName}抬头看了你一眼。`,
        };
        actions.push(action);
        actionBySceneId.set(scene.id, action);
      }
      const startMinute = parseClockMinute(block.startMinute ?? block.start, false);
      const endMinute = parseClockMinute(block.endMinute ?? block.end, true);
      if (!scene || !action || startMinute === null || endMinute === null || startMinute === endMinute) return [];
      return [{
        id: safeId(block.id, `${safeId(character.characterId, "character", 24)}_fixed_${blockIndex + 1}`),
        startMinute,
        endMinute,
        candidates: [{ actionId: action.id, weight: 100 }],
      }];
    });
    return {
      characterId: character.characterId,
      characterName: character.characterName,
      actionBudget: actions.length,
      actions,
      schedule,
      source: character.source,
      profile: character.profile,
      activityLocations: character.activityLocations,
    };
  });
  const statePackageSceneCount = fastProgressive
    ? 0
    : scenes.filter((scene) =>
        characters.some((character) => character.actions.some((action) => action.sceneId === scene.id)),
      ).length;
  return {
    version: 6,
    suggestedLayerName: cleanText(region.layerName, 60) || undefined,
    id: context.regionId,
    name,
    description: cleanText(region.description, 800) || `${name}是从${context.sourceSceneTitle}继续拓展出的区域。`,
    visualGuide: cleanText(region.visualGuide, 1000) || scenes.map((scene) => scene.imagePrompt).join("；"),
    size,
    fastProgressive: fastProgressive || undefined,
    lightMode: regionLightMode,
    fixedLight: regionFixedLight,
    selectedCharacterId: characters[0]?.characterId,
    characters,
    scenes,
    resources: [],
    estimatedCalls: {
      text: 1,
      image: size + newCharacterCount + statePackageSceneCount + 1,
      notes: fastProgressive
        ? "极速实时模式：单轮产出作画说明、全场景与大地图并发出图，首景就绪立刻开门。"
        : "地点图、人物设计图、人物母图与大地图块的预计图片调用总数。",
    },
  };
}

export function normalizeRuntimeRegionPlan(
  raw: unknown,
  context: RuntimeRegionPlanContext,
): RuntimeRegionPlan {
  if (context.options) return normalizeRuntimeRegionPlanV6(raw, { ...context, options: context.options });
  const source = readRecord(readRecord(raw).plan || raw);
  const region = readSection(source, "region");
  const hub = readSection(source, "hub");
  const characterScene = readSection(source, "characterScene");
  const gathering = readSection(source, "gathering");
  const secondaryScene = readSection(source, "secondaryScene");
  const workshop = Object.keys(secondaryScene).length
    ? secondaryScene
    : readSection(source, "workshop");
  const boundary = readSection(source, "boundary");
  const name = requiredName(region, "");
  if (!name) throw new Error("AI 没有填写有效的区域名称。");

  const rawResources = Array.isArray(source.resources) ? source.resources : [];
  const seenResourceNames = new Set<string>();
  const resources = rawResources
    .map((value, index) => {
      const item = readRecord(value);
      const itemName = cleanText(item.name, 60);
      const key = itemName.toLocaleLowerCase();
      if (!itemName || seenResourceNames.has(key)) return null;
      seenResourceNames.add(key);
      const rarity: RuntimeRegionRarity = index < 5
        ? "common"
        : index < 7
          ? "uncommon"
          : "rare";
      return {
        id: `${context.regionId}_resource_${index + 1}`,
        name: itemName,
        description: cleanText(item.description, 320) || `${name}中可以采集的${itemName}。`,
        rarity,
      } satisfies RuntimeRegionResourcePlan;
    })
    .filter((item): item is RuntimeRegionResourcePlan => Boolean(item))
    .slice(0, 8);
  if (resources.length !== 8) {
    throw new Error("区域计划必须提供8种名称不重复的真实资源。");
  }

  const restSkin = makeFunctionSkin(
    context.regionId,
    "rest",
    hub,
    ["restObjectName", "restName"],
    ["restObjectDescription", "restDescription"],
    "休息物",
    "玩家可以在这里选择休息时长，恢复精力并推进时间。",
  );
  const storageSkin = makeFunctionSkin(
    context.regionId,
    "shared_storage",
    hub,
    ["storageObjectName", "storageName"],
    ["storageObjectDescription", "storageDescription"],
    "共享存储物",
    "玩家可以在这里访问全世界共用的存储空间。",
  );
  const firstRawCharacter = Array.isArray(source.characters) ? readRecord(source.characters[0]) : {};
  const rawCharacterId = cleanText(
    firstRawCharacter.characterId || firstRawCharacter.id || source.selectedCharacterId || source.characterId || source.characterName,
    120,
  ).toLocaleLowerCase();
  const selectedCharacter = context.knownCharacters.find((character) =>
    character.id.toLocaleLowerCase() === rawCharacterId ||
    character.name.toLocaleLowerCase() === rawCharacterId,
  );
  if (!selectedCharacter) {
    throw new Error("区域计划必须为重互动场景选择一个已经存在的人物。");
  }

  const scenes = [
    makeScenePlan({
      regionId: context.regionId,
      slot: "hub",
      section: hub,
      fallbackName: `${name}歇脚处`,
      fallbackDescription: `从${context.sourceSceneTitle}抵达的区域据点。`,
      functionSkins: [restSkin, storageSkin],
    }),
    makeScenePlan({
      regionId: context.regionId,
      slot: "character",
      section: characterScene,
      fallbackName: `${selectedCharacter.name}所在处`,
      fallbackDescription: `${selectedCharacter.name}在本区域中长期活动、可进行重互动的场景。`,
      functionSkins: [],
    }),
    makeScenePlan({
      regionId: context.regionId,
      slot: "gathering",
      section: gathering,
      fallbackName: `${name}采集地`,
      fallbackDescription: "本区域可再生资源集中出现的采集场景。",
      functionSkins: [],
    }),
    makeScenePlan({
      regionId: context.regionId,
      slot: "workshop",
      section: workshop,
      fallbackName: `${name}深处`,
      fallbackDescription: "连接采集地与区域边缘的另一处独立活动场景。",
      functionSkins: [],
    }),
    makeScenePlan({
      regionId: context.regionId,
      slot: "boundary",
      section: boundary,
      fallbackName: `${name}边缘`,
      fallbackDescription: "区域最外侧的可见通路，之后可以从这里继续扩展。",
      functionSkins: [],
    }),
  ] as LegacyRuntimeRegionPlan["scenes"];

  const characters = normalizeRuntimeRegionCharacters({
    source,
    regionId: context.regionId,
    scenes,
    knownCharacters: context.knownCharacters,
  });

  return {
    version: 5,
    id: context.regionId,
    name,
    description: cleanText(region.description, 700) || `${name}是从${context.sourceSceneTitle}继续抵达的新区域。`,
    visualGuide: cleanText(region.visualGuide, 900) || scenes.map((scene) => scene.imagePrompt).join("；"),
    selectedCharacterId: characters[0]?.characterId,
    characters,
    scenes,
    resources,
  };
}

export function isRuntimeRegionBoundaryScene(scene: {
  sceneTags?: string[];
  state?: { flags?: Record<string, unknown> };
  explorationPlan?: { role?: string };
} | null | undefined) {
  const tags = new Set((scene?.sceneTags || []).map((tag) => String(tag).trim().toLowerCase()));
  return (
    tags.has("region_edge") ||
    tags.has("boundary") ||
    scene?.state?.flags?.runtimeRegionBoundary === true ||
    String(scene?.explorationPlan?.role || "").trim().toLowerCase() === "map_edge"
  );
}
