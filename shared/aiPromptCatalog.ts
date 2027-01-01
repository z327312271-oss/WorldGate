export const AI_PROMPT_IDS = {
  sceneStory: "generate-scene",
  sceneImage: "generate-scene-image",
  runtimeRegionSceneImage: "generate-runtime-region-scene-image",
  dialogueCharacter: "generate-dialogue-line-character",
  dialogueItem: "generate-dialogue-line-item",
  regionAction: "resolve-region-action",
  runtimeRegionPlan: "plan-runtime-region",
  regionInteraction: "plan-region-interaction-hotspot",
  characterStatePackage: "character-state-package-plan",
  characterPortraitLibraryPlan: "plan-character-portrait-library",
  characterPortraitAction: "generate-character-portrait-action",
  characterPortraitExpressionSheet: "generate-character-portrait-expression-sheet",
} as const;

export type AiPromptId = (typeof AI_PROMPT_IDS)[keyof typeof AI_PROMPT_IDS];

export type AuthorPromptCatalogEntry = {
  promptId: AiPromptId;
  target: "text" | "image";
  title: string;
  playerAction: string;
  authorScope: string;
  protectedContract: string;
};

export const AUTHOR_PROMPT_CATALOG: AuthorPromptCatalogEntry[] = [
  {
    promptId: AI_PROMPT_IDS.sceneStory,
    target: "text",
    title: "场景叙事与普通行动",
    playerAction: "玩家输入行动，或系统生成开局和下一段剧情。",
    authorScope: "控制叙事口吻、推进节奏、人物表现与画面提示的写法。",
    protectedContract: "保留 JSON 字段、场景状态、热点、地图与存档更新结构。",
  },
  {
    promptId: AI_PROMPT_IDS.sceneImage,
    target: "image",
    title: "场景图片生成",
    playerAction: "玩家进入开局、刷新场景，或前往一个新地点。",
    authorScope: "控制世界画风、构图、光线、材质、空间气氛与可见内容。",
    protectedContract: "保留 360 全景比例、第一人称投影、图片尺寸和图片返回格式。",
  },
  {
    promptId: AI_PROMPT_IDS.runtimeRegionSceneImage,
    target: "image",
    title: "新区场景图片生成",
    playerAction: "玩家提交新区后，系统生成主场景和连接场景的空场景全景图。",
    authorScope: "实际图片请求只使用新区规划得出的自然作画句和必要参考图。",
    protectedContract: "保留无人空场景、360 全景比例、连接场景双参考图、图片尺寸和返回格式。",
  },
  {
    promptId: AI_PROMPT_IDS.dialogueCharacter,
    target: "text",
    title: "人物互动回应",
    playerAction: "玩家点击人物并输入对话或行动。",
    authorScope: "控制人物说话、动作、关系反应与事件推进程度。",
    protectedContract: "保留人物身份、对话历史、状态更新和结构化输出。",
  },
  {
    promptId: AI_PROMPT_IDS.dialogueItem,
    target: "text",
    title: "物品互动反馈",
    playerAction: "玩家点击物品并进行检查、读取、触摸或使用。",
    authorScope: "控制操作过程、实际结果、线索揭示和现场人物反应。",
    protectedContract: "保留物品事实、现场条件、状态更新和结构化输出。",
  },
  {
    promptId: AI_PROMPT_IDS.regionInteraction,
    target: "text",
    title: "互动热点定位",
    playerAction: "新场景图片生成后，系统识别画面中的可互动对象。",
    authorScope: "控制哪些可见人物或物品值得成为热点，以及标签怎样表达。",
    protectedContract: "保留 yaw/pitch 坐标、对象类型、身份绑定和返回格式。",
  },
  {
    promptId: AI_PROMPT_IDS.regionAction,
    target: "text",
    title: "框选区域行动",
    playerAction: "玩家框选全景中的区域并输入想做的事。",
    authorScope: "控制对选区意图的理解、新空间规划或局部变化描述。",
    protectedContract: "保留选区坐标、场景更新、热点和图片任务字段。",
  },
  {
    promptId: AI_PROMPT_IDS.runtimeRegionPlan,
    target: "text",
    title: "新区地点设计",
    playerAction: "玩家在世界卡中框选入口，填写地点数量、地点想法和人物想法。",
    authorScope: "控制区域整体构思、地点身份、连接地点和自然图片提示的写法。",
    protectedContract: "保留奇数地点、主场景与连接场景、人物安排、二维地图字段和原子生成结构。",
  },
  {
    promptId: AI_PROMPT_IDS.characterStatePackage,
    target: "text",
    title: "人物状态包规划",
    playerAction: "系统为人物专属地点或重互动场景准备人物状态。",
    authorScope: "控制人物动作、状态差异、画面位置与可裁切素材要求。",
    protectedContract: "保留人物身份、裁切区域、状态包字段和图片生成顺序。",
  },
  {
    promptId: AI_PROMPT_IDS.characterPortraitLibraryPlan,
    target: "text",
    title: "人物动作与表情规划",
    playerAction: "玩家确认人设图后，一键生成人物差分库。",
    authorScope: "控制基础动作组与新增双动作组的方向、动作幅度、基础情绪与每组四个表情如何安排。",
    protectedContract: "保留一个 default 基础组、按目标数量扩展的动作组，以及每组四个表情的 JSON 返回格式。",
  },
  {
    promptId: AI_PROMPT_IDS.characterPortraitAction,
    target: "image",
    title: "人物动作立绘生成",
    playerAction: "系统根据差分库规划并发生成横向双动作母图，再拆成动作立绘。",
    authorScope: "控制动作的可读性、幅度、姿态与人物设计一致性。",
    protectedContract: "保留横向2列×1行、两格完整全身、纯色背景、固定尺寸和可抠图素材要求。",
  },
  {
    promptId: AI_PROMPT_IDS.characterPortraitExpressionSheet,
    target: "image",
    title: "人物表情差分表生成",
    playerAction: "每个动作完成后，系统生成并拆分四种表情差分。",
    authorScope: "控制四个表情的表现方式与同动作一致性。",
    protectedContract: "保留 2×2 排版、四格顺序、完整全身、纯色背景和后续自动拆分要求。",
  },
];
