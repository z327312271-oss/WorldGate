import type { PresetEntry } from "../types/game";
import type { AiRulebookCategoryId, AiRulebookScopeId } from "../../shared/aiContentRules";
import {
  DEFAULT_PROACTIVE_GREETING_FREQUENCY,
  DEFAULT_PROACTIVE_GREETING_INTERVAL,
  type ProactiveGreetingFrequency,
  type ProactiveGreetingInterval,
} from "../../shared/worldStoryteller";
import { DEFAULT_DAILY_MAP_EVENT_COUNT } from "../../shared/dailyChronicle";
import {
  DEFAULT_DIALOGUE_STYLE,
  DEFAULT_DIALOGUE_REASONING_EFFORT,
  type DialogueReasoningEffort,
} from "../../shared/dialogueLength";
import {
  DEFAULT_TEXT_CONTEXT_TOKEN_LIMIT,
  DEFAULT_TEXT_SUMMARY_TRIGGER_TOKENS,
} from "../lib/contextBudget";
import { DEFAULT_PANORAMA_IMAGE_SIZE } from "../lib/settingsLogic";

export type SceneTransitionMode = "none" | "push";
export type CameraMotionMode = "off" | "subtle" | "standard";
export type PanoramaLookMode = "drag" | "first_person";
export type RuntimePromptPatchTarget = "all" | "text" | "image";
export type RuntimePromptPatchMode = "append" | "replace";
export type RuntimePromptPatch = {
  id: string;
  name: string;
  target: RuntimePromptPatchTarget;
  mode: RuntimePromptPatchMode;
  match: string;
  content: string;
  enabled: boolean;
  rulebookCategory?: AiRulebookCategoryId;
  rulebookScopeIds?: AiRulebookScopeId[];
  rulebookCustom?: boolean;
  rulebookOrder?: number;
  rulebookUsesDefault?: boolean;
};

export type WorkflowPromptChain = {
  id: string;
  name: string;
  target: RuntimePromptPatchTarget;
  match: string;
  description: string;
  basePromptPreview: string;
};

const promptPreview = (lines: string[]) => lines.join("\n");

export const workflowPromptChains = [
  {
    id: "chain-generate-scene",
    name: "场景生成 / 普通行动",
    target: "text",
    match: "generate-scene",
    description: "玩家输入行动、开局生成、普通剧情推进时，文字模型如何写下一段场景。",
    basePromptPreview: promptPreview([
      "【运行时输入】世界卡设定、玩家身份、当前场景、历史记录、状态栏、地图地点、玩家本次行动。",
      "【原版核心】扮演互动叙事主持人，写出当前行动后的下一段场景；中文、有实体反应、有可继续操作的推进点。",
      "【固定输出】必须返回合法 JSON，通常包含叙事文本、segments、options、statusUpdates、needsNewImage、imagePrompt 等字段。",
      "【安全边界】不要把剧情写死成单一类型；imagePrompt 保持短中文；不要破坏 JSON 字段名和结构。",
    ]),
  },
  {
    id: "chain-region-action",
    name: "框选探索 / 进入新场景",
    target: "text",
    match: "resolve-region-action",
    description: "玩家框选画面区域后，模型如何判断目标、文本结果和是否进入新地点。",
    basePromptPreview: promptPreview([
      "【运行时输入】当前全景图、玩家框选区域截图、框选说明、当前场景、世界卡、历史和地图上下文。",
      "【原版核心】判断玩家框选的是什么、适合观察/互动/改变/进入新地点中的哪一种，并给出中文反馈。",
      "【固定输出】必须返回合法 JSON，包含 interactionType、resultText、targetDescription、patchPrompt 或 nextScene 等结构化结果。",
      "【安全边界】只有确实像入口/通道/可进入空间时才进入新场景；普通物件不要硬编成新地点。",
    ]),
  },
  {
    id: "chain-region-hotspot",
    name: "框选互动热点",
    target: "text",
    match: "plan-region-interaction-hotspot",
    description: "框选对象变成可点击互动热点前，模型如何识别人物或物品。",
    basePromptPreview: promptPreview([
      "【运行时输入】框选区域截图、整张全景参考、玩家说明、当前场景、世界卡和已有热点。",
      "【原版核心】判断框选对象是否值得变成统一“互动”热点，并只分类为人物或物品；纸张、屏幕、机关、线索、危险物和背景固定物都属于物品/非人物。",
      "【固定输出】必须返回合法 JSON，包含 entityKind、interactionMode、targetName、label、description、pickupMode 等字段。",
      "【安全边界】不要把普通背景装饰都变热点；人物才走人物回复，所有非人物都走物品回复，不能被写成 NPC 口吻。",
    ]),
  },
  {
    id: "chain-dialogue",
    name: "互动回复：通用兜底（影响全部互动）",
    target: "text",
    match: "generate-dialogue-line",
    description: "点击人物或非人物对象后，所有互动回应共同追加的规则。",
    basePromptPreview: promptPreview([
      "【运行时输入】被点击热点、对象类型、角色档案或物品状态、当前场景、近期历史、玩家输入和可选视觉证据。",
      "【原版核心】人物互动写成角色回应；物品互动写成观察、阅读、使用或反馈，不假装它在说话。",
      "【固定输出】必须返回合法 JSON，包含 speaker/type/text、statusUpdates、worldUpdates、eventHooks 等结构化内容。",
      "【安全边界】非人物对象禁止第一人称或 NPC 式说话；回复长度受设置里的互动回复长度控制。",
    ]),
  },
  {
    id: "chain-dialogue-character",
    name: "互动回复：人物对话",
    target: "text",
    match: "generate-dialogue-line-character",
    description: "只影响 entityKind=character 的互动回应。",
    basePromptPreview: promptPreview([
      "【运行时输入】人物热点、角色档案、人物状态、当前场景、玩家输入、互动历史、状态栏和世界账本。",
      "【原版核心】写角色当前的说话、动作、态度和关系细节，不把角色写成旁白工具。",
      "【固定输出】返回 JSON，重点是 text，可选 portraitVariantId、portraitMood、statusUpdates、worldUpdates。",
      "【安全边界】不要替玩家说话；不要让信任、爱恨、合作或投降一步跳太远。",
    ]),
  },
  {
    id: "chain-dialogue-item",
    name: "互动回复：物品",
    target: "text",
    match: "generate-dialogue-line-item",
    description: "影响所有非人物互动：物品、纸张、屏幕、机关、线索、威胁和背景固定物。",
    basePromptPreview: promptPreview([
      "【运行时输入】非人物热点、可选视觉证据、当前场景、玩家输入、互动历史、状态栏和世界账本。",
      "【原版核心】写查看、触摸、尝试拿取、使用、调查或应对后的具体反馈。",
      "【固定输出】返回 JSON，必要时可返回 hotspotUpdates 或 worldUpdates。",
      "【安全边界】非人物对象不能像 NPC 一样说话；固定物和画面里不能消失的东西不要轻易进背包。",
    ]),
  },
  {
    id: "chain-directed-event",
    name: "强事件演出回合",
    target: "text",
    match: "directed event turn resolver",
    description: "AVG 演出、事件回合、玩家回复后，模型如何续写舞台动作和结算。",
    basePromptPreview: promptPreview([
      "【运行时输入】当前演出事件、参与者、焦点对象、玩家回复、场景状态、近期事件和可选物品视觉证据。",
      "【原版核心】续写 AVG/舞台式事件回合，推进角色动作、旁白、风险和结算，而不是普通闲聊。",
      "【固定输出】必须返回合法 JSON，包含 beats、outcome、statusUpdates、worldUpdates、hotspotUpdates、settled 等字段。",
      "【安全边界】保持人物/物品口吻分离；不要泄露后台导演安排；未结算时继续留出玩家选择空间。",
    ]),
  },
  {
    id: "chain-director",
    name: "导演牌 / 事件雷",
    target: "text",
    match: "director",
    description: "后台导演系统如何准备未来事件、回访事件和进场触发点。",
    basePromptPreview: promptPreview([
      "【运行时输入】世界状态、地点历史、角色/物品线索、近期事件、玩家行动趋势和当前场景。",
      "【原版核心】为后续探索准备可触发的导演牌、回访事件或事件雷，强调具体问题、线索、风险和选择。",
      "【固定输出】必须返回合法 JSON，包含事件目标、触发条件、玩家提示、风险/奖励、简短演出线索等。",
      "【安全边界】导演内容是后台安排，普通对话和场景文本不能直接读出这些未来安排。",
    ]),
  },
  {
    id: "chain-scene-image",
    name: "场景图 / 360 全景",
    target: "image",
    match: "generate-scene-image",
    description: "生成或重绘当前场景全景图时，附加给生图模型的画面规则。",
    basePromptPreview: promptPreview([
      "【运行时输入】当前场景 imagePrompt、世界视觉风格、人物美术约束、历史图片和图片模型设置。",
      "【原版核心】生成第一人称、普通站立眼高、可探索的 360/宽幅场景图，保持地点与画风连续。",
      "【固定输出】这是发给图片模型的画面提示词，不是 JSON；会叠加尺寸、模型和供应商兼容规则。",
      "【安全边界】不要画出玩家自己的身体；不要用低机位/无人机/夸张近景破坏可探索视角。",
    ]),
  },
  {
    id: "chain-character-state-package",
    name: "同地点状态包 / 抠图",
    target: "all",
    match: "character-package",
    description: "生成同地点人物/物品状态包、干净背景、抠图与回程热点时的规则。",
    basePromptPreview: promptPreview([
      "【运行时输入】新旧场景、同地点人物/物品列表、角色参考图、当前全景、入口/返回关系和状态标签。",
      "【原版核心】为同一地点的人物/物品生成状态包、完整素材、干净背景、反向抠图和必要返回热点。",
      "【固定输出】文本步骤返回 JSON 计划；图片步骤返回素材图、干净背景或局部修补图。",
      "【安全边界】保持人物身份和参考图一致；不要把状态包做成新的剧情正文。",
    ]),
  },
  {
    id: "chain-character-visual",
    name: "人物参考图 / 立绘差分",
    target: "all",
    match: "character",
    description: "人物参考图、立绘差分、人物视觉规划相关链路的补充规则。",
    basePromptPreview: promptPreview([
      "【运行时输入】人物档案、世界美术风格、当前参考图、差分要求、已有立绘和可选额外参考图。",
      "【原版核心】生成人物参考图、规划表情/动作差分，并让差分绑定到当前选中的参考图。",
      "【固定输出】规划步骤返回 JSON；图片步骤返回原图、抠图、cutoutMeta、prompt 和绑定信息。",
      "【安全边界】参考图不等于立绘差分；差分只应表现表情、动作或姿态变化，不重塑角色身份。",
    ]),
  },
  {
    id: "chain-focus-visual",
    name: "聚焦素材 / 互动对象抠图",
    target: "all",
    match: "focus visual",
    description: "互动对象聚焦图、局部抠图、物品/人物展示素材的补充规则。",
    basePromptPreview: promptPreview([
      "【运行时输入】互动热点、框选区域、当前全景、对象类型、角色/物品档案和玩家互动语境。",
      "【原版核心】为点击后的聚焦层准备可展示的完整人物或物品素材，必要时生成纯色底源图和抠图。",
      "【固定输出】文本设计返回素材规格 JSON；图片步骤返回 focusImageUrl、focusCutoutImageUrl 或局部图。",
      "【安全边界】人物和物品使用不同口吻与素材规则；不要让抠图词诱导图片模型直接输出透明 PNG。",
    ]),
  },
  {
    id: "chain-light-scene",
    name: "轻量新场景 / 注册 / 放热点",
    target: "text",
    match: "light scene",
    description: "轻量场景蓝图、场景注册、热点放置和轻互动建议链路。",
    basePromptPreview: promptPreview([
      "【运行时输入】框选目标、新地点全景、来源场景、地图上下文、世界卡和已知角色/物品。",
      "【原版核心】快速生成新地点蓝图、注册场景信息、放置返回/互动热点，并给轻互动对象建议。",
      "【固定输出】必须返回合法 JSON，例如 LightSceneBlueprint、场景注册字段、热点坐标或互动建议。",
      "【安全边界】轻量场景通常只放 0-1 个具体可见固定互动锚点，不堆无意义观察标签。",
    ]),
  },
  {
    id: "chain-entry-preload",
    name: "预加载入口 / 返回热点 / 开局热点",
    target: "text",
    match: "entry",
    description: "入口预加载、自然返回热点、开局热点放置等链路。",
    basePromptPreview: promptPreview([
      "【运行时输入】当前/目标场景、入口框选区域、已生成全景、地图连接、开局地点蓝图。",
      "【原版核心】判断入口是否适合预加载，给新旧场景之间放自然返回热点，并为开局全景放置初始热点。",
      "【固定输出】必须返回合法 JSON，包含 transition/entry 判断、热点坐标、label、targetSceneId 或 placement。",
      "【安全边界】返回热点应贴合真实画面方向；不要凭空制造看不见的入口。",
    ]),
  },
  {
    id: "chain-world-card-creator",
    name: "世界卡创作助手",
    target: "text",
    match: "world-card-creator",
    description: "AI 企划、补全世界卡、从图片生成世界卡时的创作规则。",
    basePromptPreview: promptPreview([
      "【运行时输入】用户写的世界设定、标题/描述、参考图标记、已有世界卡字段。",
      "【原版核心】把创意整理成可玩的世界卡：玩家身份、开局地点、地点种子、主目标、系统设定和整体视觉风格。",
      "【固定输出】必须返回合法 JSON，包含 title、description、playerIdentity、startingLocation、seedLocations、mainObjective、systemPrompt、imagePrompt。",
      "【安全边界】systemPrompt 写世界和玩法；imagePrompt 只写整体视觉风格，不塞剧情物件清单。",
    ]),
  },
  {
    id: "chain-map-creator",
    name: "地图蓝图 / 区域展开",
    target: "text",
    match: "map-creator",
    description: "地图区域规划、地图蓝图草稿、把区域展开成地点时的规则。",
    basePromptPreview: promptPreview([
      "【运行时输入】世界卡设定、开局地点、区域名/区域描述、已有地图节点和连接。",
      "【原版核心】把世界拆成区域、地点和连接，或把某个区域展开成可探索地点蓝图。",
      "【固定输出】必须返回合法 JSON，包含 regions、locations、connections、role、navigationHint、interactionFocus 等地图字段。",
      "【安全边界】地点要可玩、可区分、能连接，不要只给抽象氛围词。",
    ]),
  },
  {
    id: "chain-loader-text",
    name: "加载文案",
    target: "text",
    match: "loader-text",
    description: "进入世界前加载标题和说明文案的风格规则。",
    basePromptPreview: promptPreview([
      "【运行时输入】世界标题、简介和系统设定摘要。",
      "【原版核心】写克制、清楚的进入世界加载文案，让玩家知道系统正在准备场景和可探索内容。",
      "【固定输出】必须返回合法 JSON：title 12 字以内，desc 40 字以内。",
      "【安全边界】不要剧透关键谜底；失败时回退到默认加载文案。",
    ]),
  },
  {
    id: "chain-legacy-round",
    name: "旧回合流程",
    target: "all",
    match: "generate-round",
    description: "旧版回合生成和旧版回合生图链路，兼容老流程。",
    basePromptPreview: promptPreview([
      "【运行时输入】旧版角色卡/剧本、往期剧情、图片历史、行动选项、全局预设和玩家输入。",
      "【原版核心】兼容旧回合制流程，生成一回合剧情、选项和旧版 imagePrompts，必要时生成配图。",
      "【固定输出】文字步骤必须返回旧版 Round JSON；图片步骤把 imagePrompts 送入图片模型。",
      "【安全边界】这是兼容老流程的入口，新版场景探索优先走上面的场景/框选/互动链路。",
    ]),
  },
] as const satisfies WorkflowPromptChain[];

export const TOKENSTATION_TEXT_API_KEY = "";
export const TOKENSTATION_IMAGE_API_KEY = "";
export const TOKENSTATION_BASE_URL = "https://tokenstation.top";
export const VECTORENGINE_IMAGE_API_KEY = "";
export const VECTORENGINE_BASE_URL = "https://api.vectorengine.ai";
export const DEFAULT_TEXT_BASE_URL = "https://cn.ahriapi.com";
// cn.ahriapi.com downloads image bodies ~100x faster from this machine than
// ahriapi.com (measured 2026-10-16: 555-784 KB/s vs 5 KB/s); same key works.
export const DEFAULT_IMAGE_BASE_URL = "https://cn.ahriapi.com";
// RULES G32 (owner 2026-11-23): GPT native group, 2.6 sunburst max.
export const DEFAULT_IMAGE_MODEL = "gpt-image-2.6-sunburst-max";

export const defaultSettings = {
  configVersion: 50,
  globalPresets: [
    {
      id: "preset-system-role",
      type: "text",
      name: "游戏主持人设定",
      content:
        "你是一个通用互动叙事游戏的主持人与场景调度者。请根据当前剧本卡的题材、玩法和创作者规则自适应风格，不要默认成恋爱、视觉小说、战斗、解谜或任何固定模式。所有剧情文本必须使用规范简体中文，描写要有场景感、实体反应和可操作的推进点。",
      enabled: true,
    },
    {
      id: "preset-plot-rules",
      type: "text",
      name: "剧情推进规则",
      content:
        "请详细描写环境、心理活动、角色动作和行动后果。每一回合都要推进剧情，不要停在原地重复描述。结尾要留下明确但不过度解释的行动空间。",
      enabled: true,
    },
    {
      id: "preset-image-style",
      type: "text",
      name: "图片提示词写作规则",
      content:
        "imagePrompt 只写当前要画什么，以及这张图真正必须控制的主体、结构或整体感觉。能交给图片模型设计的细节不要逐项安排，也不要把概括要求扩写成新的物品和动作。使用简短自然的中文，不写用途、原因、后续安排或画面外信息；参考图已经画出的内容不要重复。",
      enabled: true,
    },
    {
      id: "preset-image-global",
      type: "image",
      name: "默认图片生成预设",
      content: "",
      enabled: true,
    },
    {
      id: "preset-interaction-global",
      type: "interaction",
      name: "轻互动热点识别规则",
      content:
        "只为画面里已经清楚可见、值得玩家点一下的对象添加统一互动热点。人物可以是普通路人或固定 NPC；物品可以是装置、线索、招牌、终端、门禁、可拾取小物、异常痕迹或其他有信息量的东西。不要把普通背景装饰、泛用家具、纯气氛细节都变成热点；没有明显有趣目标时返回空结果。热点前台只表现为“互动”，不要拆成观察、查看、检查、拿起、操作、询问或事件等类别；拾取、查看、操作、对话和事件都在点击后的互动/演出层里处理。",
      enabled: true,
    },
  ] as PresetEntry[],
  runtimePromptPatches: [] as RuntimePromptPatch[],
  textApiType: "custom", // 'default' | 'custom'
  textApiKey: "",
  textBaseUrl: DEFAULT_TEXT_BASE_URL,
  textModel: "gpt-5.6-sol",
  textContextTokenLimit: DEFAULT_TEXT_CONTEXT_TOKEN_LIMIT,
  textSummaryTriggerTokens: DEFAULT_TEXT_SUMMARY_TRIGGER_TOKENS,
  dialogueCharTarget: 0,
  autoOptions: true,
  dialogueStyle: DEFAULT_DIALOGUE_STYLE,
  dialogueReasoningEffort: DEFAULT_DIALOGUE_REASONING_EFFORT as DialogueReasoningEffort,
  interactionReplySentenceTarget: 10,

  imageApiType: "custom", // 'default' | 'custom' | 'novelai'
  imageGenerationMode: "prompt" as "prompt" | "contextual",
  imageApiKey: "",
  imageBaseUrl: DEFAULT_IMAGE_BASE_URL,
  imageModel: DEFAULT_IMAGE_MODEL,
  // RULES G32 (2026-12-08): "" = 跟随 imageModel；2:1 全景编辑若 2.6 返回 16:9 会自动回退同名 2.5，也可在此直接指定编辑模型。
  imageEditModel: "",
  imageSize: DEFAULT_PANORAMA_IMAGE_SIZE,
  // "" = each image task keeps the program default; "none" = never send quality; else sent as-is.
  imageQuality: "",
  interactionCgModel: "",
  interactionCgMode: "auto" as "auto" | "manual" | "off",
  naiApiKey: "",
  naiBaseUrl: "",
  naiModel: "nai-diffusion-4-5-full",
  imageSampler: "k_euler",
  imageSteps: 28,
  imageCfg: 5,
  imageWidth: 2048,
  imageHeight: 1024,
  imagePositivePrompt: "画面清晰干净。",
  imageNegativePrompt:
    "nsfw, lowres, {bad}, error, fewer, extra, missing, worst quality, jpeg artifacts, bad quality, watermark, unfinished, displeasing, chromatic aberration, signature, extra digits, artistic error, username, scan, [abstract], bad anatomy, bad hands, @_@, mismatched pupils, heart-shaped pupils, glowing eyes, error, missing fingers, extra digit, fewer digits, cropped, worst quality, low quality, jpeg artifacts, signature, watermark, username, blurry",
  uiOpacity: 0.85,
  enablePanorama: true,
  // RULES G69 (2026-12-10 rev): default OFF (Route 2 preserves 100% original artwork palette);
  // player can toggle real-time 3D normal day/night lighting ON anytime from the clock bar or Settings.
  enablePanoramaDayNightLighting: false,
  enableAutoScenePreload: false,
  sceneTransitionMode: "push" as SceneTransitionMode,
  cameraMotionMode: "standard" as CameraMotionMode,
  panoramaLookMode: "drag" as PanoramaLookMode,
  creatorEditableHotspotLabels: false,
  gensokyoHeadpatReply: true,
  proactiveCharacterGreetings: true,
  proactiveGreetingFrequency: DEFAULT_PROACTIVE_GREETING_FREQUENCY as ProactiveGreetingFrequency,
  proactiveGreetingInterval: { ...DEFAULT_PROACTIVE_GREETING_INTERVAL } as ProactiveGreetingInterval,
  dailyMapEventCount: DEFAULT_DAILY_MAP_EVENT_COUNT,
};

export type GameSettings = typeof defaultSettings;
