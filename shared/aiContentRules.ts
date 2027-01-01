export const AI_RULEBOOK_PATCH_PREFIX = "ai_rulebook_";
export const AI_RULEBOOK_CUSTOM_PATCH_PREFIX = `${AI_RULEBOOK_PATCH_PREFIX}custom_`;
export const AI_RULEBOOK_CATEGORY_PATCH_PREFIX = `${AI_RULEBOOK_PATCH_PREFIX}category_`;

export type AiContentRuleTarget = "text" | "image";
export type AiRulebookCategoryId = "story" | "narrative" | "character" | "interaction" | "scene";
export type AiRulebookScopeId =
  | "journey-opening"
  | "day-plan"
  | "night-story"
  | "invitation"
  | "scene-story"
  | "character-interaction"
  | "item-interaction"
  | "stage-event"
  | "character-dossier"
  | "character-art"
  | "character-portrait-plan"
  | "character-portrait-action"
  | "character-portrait-expression"
  | "runtime-region-plan"
  | "region-action"
  | "region-hotspot"
  | "world-plan"
  | "world-structure"
  | "new-space"
  | "scene-continuity"
  | "scene-image";

export type AiRulebookCategory = {
  id: AiRulebookCategoryId;
  title: string;
  description: string;
  defaultScopeIds: AiRulebookScopeId[];
};

export type AiRulebookScope = {
  id: AiRulebookScopeId;
  title: string;
  description: string;
  availableIn: AiRulebookCategoryId[];
  matches: Array<{
    target: AiContentRuleTarget;
    promptIds?: string[];
    labels?: string[];
  }>;
};

export type AiContentRule = {
  id: string;
  category: AiRulebookCategoryId;
  title: string;
  description: string;
  scopeIds: AiRulebookScopeId[];
  defaultContent: string;
  liveDialogueContent?: string;
  customLengthContent?: string;
};

const ruleText = (lines: string[]) => lines.join("\n");

export const PLAY_SCOPES: AiRulebookScopeId[] = ["journey-opening", "character-interaction", "invitation", "day-plan", "night-story"];

export const AI_RULEBOOK_CATEGORIES: AiRulebookCategory[] = [
  {
    id: "story",
    title: "游玩规则",
    description: "想让人物按你的习惯说话？点「新增规则」，选择生效位置。",
    defaultScopeIds: PLAY_SCOPES,
  },
  {
    id: "narrative",
    title: "文风与叙事",
    description: "调整文字口吻、篇幅和叙事节奏。下方「世界卡写法」只在创作时使用。",
    defaultScopeIds: ["character-interaction"],
  },
  {
    id: "character",
    title: "人物表现",
    description: "控制人物性格、说话、知识边界、档案与立绘。",
    defaultScopeIds: ["character-interaction"],
  },
  {
    id: "interaction",
    title: "对话演出",
    description: "调整说话时的表情和动作。姓名、表情标记和存档格式由游戏处理。",
    defaultScopeIds: ["character-interaction"],
  },
  {
    id: "scene",
    title: "世界创作",
    description: "世界企划、地点与画面。只在制作或扩展世界时使用，不改变已生成的图片。",
    defaultScopeIds: ["new-space", "scene-image"],
  },
];

export const AI_RULEBOOK_SCOPES: AiRulebookScope[] = [
  {
    id: "journey-opening", title: "新旅程开场", description: "自定义或随机身份时新写的开场，不改原版开场或旧存档。",
    availableIn: ["story", "narrative", "character"],
    matches: [{ target: "text", promptIds: ["journey-opening"] }],
  },
  {
    id: "day-plan", title: "每日事件", description: "开局及次日新安排的地图事件和主动上门，包括事件开头。",
    availableIn: ["story", "narrative", "character"],
    matches: [{ target: "text", promptIds: ["daily-chronicle-plan"] }],
  },
  {
    id: "night-story", title: "过夜后续与印象", description: "过夜时在同一次生成中写后续、近况和印象，不改人物原设。",
    availableIn: ["story", "narrative", "character"],
    matches: [{ target: "text", promptIds: ["daily-chronicle-settle"] }],
  },
  {
    id: "invitation", title: "人物主动邀约", description: "由人物发起的出行邀请及途中对话；你主动邀请同行属于人物对话。",
    availableIn: ["story", "narrative", "character"],
    matches: [{ target: "text", promptIds: ["character-invitation"] }],
  },
  {
    id: "scene-story",
    title: "探索与行动反馈",
    description: "探索、行动反馈与普通剧情续写",
    availableIn: ["narrative", "character"],
    matches: [{
      target: "text",
      promptIds: ["generate-scene", "generate-scene-stream", "generate-round"],
    }],
  },
  {
    id: "character-interaction",
    title: "人物对话",
    description: "主动招呼、单聊、大家、事件中接话和你发起的同行邀请。",
    availableIn: ["story", "narrative", "character", "interaction"],
    matches: [{ target: "text", promptIds: ["generate-dialogue-line-character"] }],
  },
  {
    // Tombstone for old imports. Never widen an item-only patch to the whole category.
    id: "item-interaction", title: "旧范围已停用", description: "保留原文，不再发送。",
    availableIn: [], matches: [],
  },
  {
    id: "stage-event",
    title: "旧版舞台事件",
    description: "只供旧版舞台事件使用，不包括每日事件和普通对话",
    availableIn: ["narrative", "character", "interaction"],
    matches: [{
      target: "text",
      promptIds: ["world-live-events"],
      labels: ["world live events"],
    }],
  },
  {
    id: "character-dossier",
    title: "人物设定",
    description: "开局或游戏中整理人物档案",
    availableIn: ["character"],
    matches: [{ target: "text", promptIds: ["character-dossier"] }],
  },
  {
    id: "character-art",
    title: "立绘差分与入景",
    description: "差分规划、部分立绘差分和人物入景，不含原始人设图",
    availableIn: ["character"],
    matches: [
      {
        target: "text",
        promptIds: ["plan-character-portrait-variants", "character-state-package-plan"],
      },
      {
        target: "image",
        promptIds: [
          "generate-character-portrait-variants",
          "character-package-full-state-image",
        ],
      },
    ],
  },
  {
    id: "character-portrait-plan",
    title: "立绘动作与表情规划",
    description: "一键差分库的基础表情、双动作组和每组四个表情",
    availableIn: ["character"],
    matches: [{ target: "text", promptIds: ["plan-character-portrait-library"] }],
  },
  {
    id: "character-portrait-action",
    title: "立绘动作生成",
    description: "每组横向双动作母图拆出的两张全身立绘",
    availableIn: ["character"],
    matches: [{ target: "image", promptIds: ["generate-character-portrait-action"] }],
  },
  {
    id: "character-portrait-expression",
    title: "立绘表情差分",
    description: "每个动作的 2×2 四表情差分表",
    availableIn: ["character"],
    matches: [{ target: "image", promptIds: ["generate-character-portrait-expression-sheet"] }],
  },
  {
    id: "runtime-region-plan",
    title: "新区地点规划",
    description: "玩家框选入口后设计整片新区、地点与人物安排",
    availableIn: ["scene"],
    matches: [{ target: "text", promptIds: ["plan-runtime-region"] }],
  },
  {
    id: "region-action",
    title: "框选区域判断",
    description: "根据选区证据判断观察、进入或局部改变",
    availableIn: ["narrative", "interaction", "scene"],
    matches: [{ target: "text", promptIds: ["resolve-region-action"] }],
  },
  {
    id: "region-hotspot",
    title: "画面对象识别",
    description: "只识别框选区域中真正可见的互动对象",
    availableIn: ["interaction", "scene"],
    matches: [{ target: "text", promptIds: ["plan-region-interaction-hotspot"] }],
  },
  {
    id: "world-plan",
    title: "世界企划",
    description: "把创作者愿望整理成可读、可修改的世界构思",
    availableIn: ["narrative", "scene"],
    matches: [{ target: "text", promptIds: ["world-card-creator"] }],
  },
  {
    id: "world-structure",
    title: "世界卡资料整理",
    description: "把已经确认的企划案整理成程序资料",
    availableIn: ["scene"],
    matches: [{ target: "text", promptIds: ["apply-creative-plan"] }],
  },
  {
    id: "new-space",
    title: "新空间规划",
    description: "框选进入、专属地点和新场景结构设计",
    availableIn: ["scene"],
    matches: [{
      target: "text",
      promptIds: [
        "light-scene-blueprint",
        "entry-transition-lightweight-plan",
        "character-package-scene-composition",
      ],
    }],
  },
  {
    id: "scene-image",
    title: "场景图片",
    description: "新场景、刷新场景与重互动背景绘制",
    availableIn: ["scene"],
    matches: [{
      target: "image",
      promptIds: [
        "generate-scene-image",
        "character-package-full-state-image",
        "character-package-clean-background-image",
      ],
    }],
  },
  {
    id: "scene-continuity",
    title: "连接场景连续性",
    description: "只有读取真实相邻场景时才延续空间关系",
    availableIn: ["scene"],
    matches: [{
      target: "image",
      labels: ["scene-contextual-image-edit", "scene-transition-image-edit"],
    }],
  },
];

export const AI_CONTENT_RULES: AiContentRule[] = [
  {
    id: "journey-start", category: "story", title: "初到世界",
    description: "新写第一幕时，怎样让你进入眼前的生活。",
    scopeIds: ["journey-opening"],
    defaultContent: "从你眼前正在发生的一件事写起，让你能接话或采取行动，不必先介绍整个世界。",
  },
  {
    id: "day-motives", category: "story", title: "今天会发生什么",
    description: "选择事件的起因、人物动机与玩家介入的机会。",
    scopeIds: ["day-plan"],
    defaultContent: "从当地人的需要、习惯、关系、尚未解决的问题或环境变化出发。选择即使来访者不出现，当事人也会做的事。",
  },
  {
    id: "outing-reason", category: "story", title: "人物为什么邀你同行",
    description: "人物主动邀约时，怎样提出邀请、一起出发。",
    scopeIds: ["invitation"],
    defaultContent: "从对方今天本来就想做的事出发，让人听得出为什么想和你一起去。",
  },
  {
    id: "night-followup", category: "story", title: "你离开之后",
    description: "当天故事如何收尾，哪些变化值得在后续表现出来。",
    scopeIds: ["night-story"],
    defaultContent: "让每个人按自己的处境说话和行动。把变化落在具体选择和细节里，无需替读者总结。安静相处、认真合作、没有说出口的话也值得写。",
  },
  {
    id: "night-memory", category: "story", title: "人物记住了什么",
    description: "和故事后续一起生成，只指导近况和印象的取舍，不能直接指定好感或改写人设。",
    scopeIds: ["night-story"],
    defaultContent: "记录人物印象时，写清是哪一件具体的事改变了对你的看法。短暂情绪留在当天，不必把每次寒暄都变成长期印象。",
  },
  {
    id: "world-writing",
    category: "narrative",
    title: "文风与篇幅",
    liveDialogueContent: "使用贴合当前世界语境的现代中文口语，除非世界本身明确要求，不用文言、古风或武侠腔。只写此刻能看到、听到的事与在场人物自己的言行。",
    description: "控制用词和叙述视角。日常对话的描写多少与正文下限由回复方式和字数设置决定。",
    scopeIds: ["scene-story", "character-interaction", "stage-event"],
    defaultContent: ruleText([
      "使用贴合当前世界语境的现代中文口语，自然贴近轻小说或日常漫画的中文质感；除非当前世界明确设定为古典题材，不用文言、古风或武侠腔。",
      "- 正在经历的故事：只写此刻看到、听到的具体事物与在场人物自己的言行；绝不替来访者说话、提问、追问、回答、做动作或做决定，也不写来访者的感受、评价或心理。",
      "- 环境按需落笔：只写这次真正有变化或值得注意的地方；第一次到某处可以多写几句，常来的地方一两句即可。",
      "- 话少的人不必硬凑台词：篇幅可以由旁白、动作和周围发生的事来补足；动作朴素白描具体手势、器物或眼神变化，不必每次说话都配动作。",
    ]),
  },
  {
    id: "plot-pacing",
    category: "narrative",
    title: "叙事推进与收尾",
    description: "把在场人物当作正在过日子的真实活人来演，凭各自脾气与眼力当面交锋、干脆落定。",
    scopeIds: ["scene-story", "character-interaction", "stage-event"],
    defaultContent: ruleText([
      "把在场人物当作正在这个世界里过日子的真实活人，而不是等待答疑的 NPC。",
      "- 先有自己的念头与反应：每个人此刻都在忙自己的事、惦记着自己的在乎之处。听见来访者开口，先凭自己的脾气、眼力、私心或兴致起反应——可以认真合作、质疑、打趣、拒绝或沉默，让情绪自然流露在用词、语速和留白里，而不是嘴上解释自己是什么性格。",
      "- 说话像真人当面交流：有人惜字如金，有人一开口就收不住，别让所有人都用同样的短句和语气；话不必说满，把有意思的钩子或当下活局面留给来访者接招，说完干脆落定，不靠生硬反问催促表态。",
    ]),
  },
  {
    id: "player-agency",
    category: "narrative",
    title: "活人感与边界",
    description: "保持感官限知、防复读与主体人称边界。",
    scopeIds: ["scene-story", "character-interaction", "stage-event"],
    defaultContent: ruleText([
      "严守基本防抢边界：只写当下亲眼可见、亲耳可听的环境、旁白与在场人物自己的反应和台词；绝不替「你」说话、提问、追问、回答、点头表态、做动作或做决定，也不描写「你」的主观感受、评价或心理，不虚构「你」没说过的话，说完自然停下把空间留给「你」。",
      "- 对来访者始终称「你」，人物动作写第三人称（人物名或「她/他」），正文不出现「玩家」「用户」「NPC」「角色」「系统」「剧情」等出戏元词。",
    ]),
  },
  {
    id: "dialogue-craft-examples",
    category: "narrative",
    title: "格式参考",
    customLengthContent: "所有台词都用「……」包住并单独成行，不在「……」里的行是旁白或动作，不必机械交替。",
    description: "纯语法格式约定（零口吻范例，避免固定句式污染角色原声）。",
    scopeIds: ["character-interaction", "stage-event"],
    defaultContent: ruleText([
      "所有台词都用「……」包住并单独成行（台词内不夹旁白）；不在「……」里的行一律是旁白或动作。不必机械交替，实际口吻、用词与性格完全由当前世界基调与角色档案自由发挥。",
    ]),
  },
  {
    id: "character-personality",
    category: "character",
    title: "性格与自主性",
    description: "贴合人物设定展现鲜明个性、立场与自主节奏。",
    scopeIds: ["scene-story", "character-interaction", "stage-event"],
    defaultContent: ruleText([
      "人物有自己的喜好、底线、偏见与拒绝权，不会为了迁就来访者突然变软或失去个性。",
    ]),
  },
  {
    id: "character-dialogue",
    category: "character",
    title: "人物说话方式",
    description: "保持不同人物鲜明声线与同场多人活场子互动。",
    scopeIds: ["scene-story", "character-interaction", "stage-event"],
    defaultContent: ruleText([
      "不同人物保持截然不同的声线、用词与亲疏分寸；同场多人时谁最在意眼下的话头谁先接，其余人按彼此关系自然回应彼此，也可以只听不说，长短参差，不机械轮流发言。",
    ]),
  },
  {
    id: "character-knowledge",
    category: "character",
    title: "人物知识边界",
    description: "防止人物全知或读取不应知道的信息。",
    scopeIds: ["scene-story", "character-interaction", "stage-event"],
    defaultContent: ruleText([
      "人物只知道自己亲身经历、亲眼所见或亲耳听闻的事，不读取他人内心、幕后设定或未获取的线索。",
    ]),
  },
  {
    id: "character-dossier",
    category: "character",
    title: "人物设定生成",
    description: "控制身份、性格、经历和说话方式的整理。",
    scopeIds: ["character-dossier"],
    defaultContent: ruleText([
      "把玩家的想法整理成可长期使用的人物档案。",
      "- 给出彼此一致的身份、外貌、性格、说话方式、愿望、局限、关系和活动规律。",
      "- 根据年龄、体型、物种和设定判断可信身高；修改时只改玩家点名的部分。",
      "- 不预先写死剧情结果、玩家关系结论、地图坐标或图片链接。",
    ]),
  },
  {
    id: "character-art",
    category: "character",
    title: "立绘差分与入景",
    description: "用于差分和入景，不改变初次人设图。正式入景仅使用自定义内容。",
    scopeIds: ["character-art"],
    defaultContent: ruleText([
      "先看人物档案和参考图。参考图已经画出的脸、发型、体型、服装和配色，不要再写进图片提示词。",
      "- 只写这次需要决定的表情、动作、姿态和位置。没有参考图时，才用最少的文字补充外貌。",
      "- 单人参考图只画一个完整人物；立绘差分只写这次要改变的表情或动作。",
      "- 重互动新场景只沿用上一张图里的入口、光线和材质，人物按各自参考图来画。",
    ]),
  },
  {
    id: "character-portrait-plan",
    category: "character",
    title: "动作与表情规划",
    description: "控制一键差分库选择哪些动作和表情。",
    scopeIds: ["character-portrait-plan"],
    defaultContent: ruleText([
      "动作母图本身就是可直接调用的成品立绘。文字规划只选择动作组的宽泛情绪，不设计具体身体姿势。",
      "- 每个新增动作的 label、actionNote 和 baseMood 都只写同一个通用情绪词；具体手脚、重心和道具姿态交给图片模型设计。",
      "- 第一对新增动作选择两个不同且能容纳各自四张表情的宽泛情绪。",
      "- 首轮十二张表情必须覆盖平静、开心、生气、悲伤、惊讶、害羞、害怕、坚定；其余四张根据世界基调和人物性格选择通用情绪。",
      "- mood 只使用稳定通用的情绪标签；窃笑、玩味、凝视等人物化表现写进表情说明，不另造难以调用的标签。",
      "- 每个动作再规划四种更具体的面部表情。差分继承动作的宽泛情绪，四张差分身体动作完全一致，只改变眉毛、眼睛和嘴巴，并让缩略图中也能明显区分。",
      "- 动作像对话或日常生活中的一个瞬间，不要默认战斗、迎敌、阅兵或模特摆拍。",
    ]),
  },
  {
    id: "character-portrait-action",
    category: "character",
    title: "动作立绘生成",
    description: "控制两个新增动作的画面与可用性。",
    scopeIds: ["character-portrait-action"],
    defaultContent: ruleText([
      "按参考图画同一个角色，只改这次要求的动作和表情。",
      "- 文字只提供宽泛情绪；请结合参考图自行设计具体身体动作，并让同一双动作表里的两套轮廓明显不同。",
      "- 画成小到中等幅度的自然对话或生活动作。不要跳跃、抬腿、大步迈开、扑冲、指向镜头或挥舞武器和道具。",
      "- 保留参考图中可见的随身物，身体放松，不要画成战斗卡面、阅兵站姿或模特摆拍。",
      "- 人物从头到脚完整出现，动作较宽时等比缩小整个人，不要压扁或拉宽。",
    ]),
  },
  {
    id: "character-portrait-expression",
    category: "character",
    title: "情绪表演差分生成",
    description: "控制每个固定动作的四张面部表情差分。",
    scopeIds: ["character-portrait-expression"],
    defaultContent: ruleText([
      "在一张 2×2 的图里画同一个角色的四种表情差分。四格完整继承同一张动作母图，只改变眉毛、眼睛、嘴巴等面部表情。",
      "- 身体姿势、身体朝向、头部位置与角度、肩膀、躯干、重心、双手、手指、道具、头发轮廓、服装、人物大小和脚底位置必须完全一致。",
      "- 人物、头发、袖子、手脚和道具都留在各自格内，不跨越中线，四周保留纯色空白。",
    ]),
  },
  {
    id: "interaction-performance",
    category: "interaction",
    title: "互动与表情切换",
    description: "控制表情切换标记与在场边界。",
    scopeIds: ["character-interaction", "stage-event"],
    defaultContent: ruleText([
      "开头、切换发言人或同一人情绪明显转折时，另起一行轻标 [表情词]（同场多人标 [角色名|表情词]），从该角色的「可用表情」选，同一人连续说话且情绪没变才省略；只有真正脸红窘迫或心动才用「害羞」。",
      "- 未在场的人物不突然插话。",
    ]),
  },
  {
    id: "new-space-design",
    category: "scene",
    title: "新空间设计",
    description: "控制一个区域由哪些值得进入的地点组成，以及怎样把地点要求自然地交给图片模型。",
    scopeIds: ["runtime-region-plan"],
    defaultContent: ruleText([
      "【地点怎样成立】",
      "先确定整片地方是什么，再设计其中不同的地点。各地点共享同一世界和地理关系，但空间类型、用途、尺度或室内外关系要有清楚差别。名称要让人一眼明白这里是什么，不能只说明方向、距离、明暗或同一空间中的局部位置。",
      "正例：港口入口、货运仓库内部、修船平台、临海栈桥、灯塔底层。它们同属一片港区，但每个名称都会让人想到不同的空间和活动。",
      "反例：仓库左边、仓库中央、仓库右边、昏暗仓库、靠窗仓库。它们只是在切分同一个地方。",
      "例子只解释什么叫地点身份不同，不规定本次区域必须出现港口或这些地点。",
      "",
      "【名称怎样交给画师】",
      "判断一个名称能否直接使用，只问：一个知识丰富、但没有读过作者资料的画师，能否仅凭这个名称画出大致相近的地方。现实中的著名地点和大众作品中具有稳定视觉共识的地点可以直接使用。作者自己设定的区域名、组织名、职业名、设施名和临时组合词不能单独承担画面描述。项目名称可以保留在 name；imagePrompt 要换成普通人能直接想象的空间。",
      "公共共识正例：画一张故宫太和殿内部的360度室内全景图。即使画师没有读过作者资料，也知道这个地点是什么。",
      "作者私设反例：画一张‘第七码头回声室’的全景图。这个名称只在作者资料中有定义，画师无法判断它是房间、庭院、通道还是平台。",
      "转换正例：画一张大型废弃船坞内部的居民食堂360度室内全景图。室内有明显的日常使用痕迹。使用工业建筑风格。",
      "",
      "【怎样写给画师】",
      "imagePrompt 使用简短、自然、没有歧义的完整句子。第一句说清普通地点、室内或室外位置和全景类型。只有缺少某项内容会改变地点身份时，才补充一项可见特征。风格和感受可以写，但要短而明确，例如‘日常感’‘有生活痕迹’‘厚重感’，不要扩写成文艺说明。",
      "正例：画一张大型废弃船坞内部的居民食堂360度室内全景图。室内有明显的日常使用痕迹。使用工业建筑风格。",
      "反例：画一张潮汐居民生活节点的全景图。这里既有生活的温度，又有庞大空间中的神秘感。它没有说清要画什么普通空间，感受也无法直接变成画面决定。",
      "反例：逐项规定地面、墙壁、前景、中景、远景、路线目的和每件陈设的位置。这样会替画师拆完构图，反而削弱地点设计。",
      "给画师的句子不包含地图坐标、UI、热点、裁切、存档、生成顺序、后续用途或功能解释。画面中普通可见的门、台阶、道路和出口可以直接描述，但不解释它们在程序里通向哪里。",
      "",
      "【连接场景、地图与人物】",
      "连接场景会读取两端真实图片。程序按实际上传顺序说明第一张和第二张参考图。画面内容只写当前空间本身与世界里的原因，两端各有出口，出口外的样式、材质、颜色与对应参考图一致，不复述参考图内容。不安排前后左右，出口自然融入主体并分主次。光影单独写，与两张参考图同一时刻。参考图缺失或编辑失败要停止，不改用纯文字生成。",
      "连接图正例：第一张参考图是[普通地点类型一]，第二张参考图是[普通地点类型二]。画面内容是[当前连接空间类型]，[世界里的原因]。[两端出口及与对应参考图一致的可见关系]。视角是普通人站立的眼睛高度。和两张参考图是同一时刻。[当前空间光从哪里来、哪里亮暗]。例子只学结构，不抄内容；全景开头、画风、质量与接缝由程序拼接。",
      "地图正例：画一张[区域类型]的方形俯视绘卷地图。[几个主要地貌或建筑]自然分布在地图中。地点名称、点击位置和连接线由识别与 UI 处理，不写入地图图片提示。",
      "当前新区只设计场景和人物。普通桥、树、书架、桌椅和灯笼属于场景画面；不为它们安排功能，也不设计休息、存储、资源、物品热点或其他物品系统。",
      "以上正反例只解释判断方法，不是固定词汇表，也不能替代当前世界背景和玩家委托。",
    ]),
  },
  {
    id: "space-continuity",
    category: "scene",
    title: "空间往返与连续性",
    description: "让区域场景读取父场景入口，同时避免照抄旧图与累积脏污。",
    scopeIds: ["new-space", "scene-continuity"],
    defaultContent: ruleText([
      "有参考图时，先理解参考图分别是什么地点，以及当前地点与它们的关系。只延续真正属于同一空间的建筑、地形、光线和风格，不照抄旧图构图。",
    ]),
  },
  {
    id: "region-evidence",
    category: "scene",
    title: "框选证据边界",
    description: "防止区域判断和热点识别凭空补全看不见的内容",
    scopeIds: ["region-action", "region-hotspot"],
    defaultContent: ruleText([
      "先看玩家选中的图像证据，再用当前场景资料补充空间连续性；看不见的内容不能当成事实。",
      "正例：框选一段敞开的楼梯并说‘走上去’，可以判断为可接近的空间。",
      "反例：框选装饰墙面并说‘进去’，不能因为玩家用了‘进去’就创造隐藏房间。",
      "正例：框选纸张或屏幕时，只登记可见文字和合理的读取反馈，不创建拿着它的人。",
      "对象看不清时返回保守名称和较低可信度，不为了填满字段猜主人、型号或隐藏机关。",
    ]),
  },
  {
    id: "world-plan-writing",
    category: "narrative",
    title: "世界卡写法",
    description: "把创作者想法整理成静态世界资料，不替玩家预写故事",
    scopeIds: ["world-plan"],
    defaultContent: ruleText([
      "只整理舞台上现在已经成立的资料：世界背景、长期规则、玩家身份、人物、既有关系、地点、组织和认知边界。故事由玩家进入游戏后发生。",
      "玩家栏目只写玩家是谁，以及这个身份与世界的初始关系；不要替玩家安排调查、站队、任务、选择后果或结局。",
      "人物栏目写人物是谁、平时怎样生活、怎样说话、与别人是什么关系；不要写谁随后出现、谁负责解释、谁在第几幕推动剧情。",
      "正例：‘玩家是刚搬到山城的药材学徒，与城里的居民还不熟。’这只确定身份。把城里长期存在的宵禁另写在世界规则中。",
      "反例：‘玩家调查宵禁后的失踪案，并在两名证人之间选择相信谁。’这已经预写了故事。",
      "不要把创作过程写进世界卡正文。正文不讨论第一版范围、优先体验、后续再补什么或哪些内容尚待作者决定。",
      "规则只需遵守，不要在正文里解释故事将由后续调用产生，也不要说明这张卡以后会怎样被游戏使用。",
    ]),
  },
  {
    id: "world-structure-boundary",
    category: "scene",
    title: "世界卡整理边界",
    description: "只整理已确认企划，不在落表时擅自发明玩法",
    scopeIds: ["world-structure"],
    defaultContent: ruleText([
      "只把已确认企划案整理成字段；字段没有依据时保守留空或使用明确的基础值。",
      "正例：保留地点名称，同时把室内/室外、空间类型和最重要的可见主体分别写进地点描述与图片字段。",
      "反例：因为一个地点名称听起来像研究设施，就自行增加资源、装备或任务系统。",
      "图片字段只写地点、可见主体、材质、光线和画风，不写坐标、热点、奖励、用途或后续处理。",
    ]),
  },
  {
    id: "scene-image",
    category: "scene",
    title: "场景画面",
    description: "用于支持此条目的场景绘制。已拼好提示词的创作全景和人物入景，只追加你自定义的要求。",
    scopeIds: ["scene-image"],
    defaultContent: ruleText([
      "按照当前自然作画要求绘制场景。从零生成或创建新场景时，没有明确要求的构图和细节由你设计；如果任务要求以现有场景为唯一画布、只添加人物，则必须保持输入场景的构图和全部原有内容不变。输入参考图已经说明的外观，不要再根据文字重新解释。",
      "不要继承参考图里的噪点、污渍、重影和压缩痕迹。",
      "只画当前画面需要的内容，不根据用途、程序字段或后续步骤自行增加特殊道具与效果。画面保持干净，不要假细节、假纹理。",
    ]),
  },
];

export function getAiRulebookPatchId(ruleId: string) {
  return `${AI_RULEBOOK_PATCH_PREFIX}${ruleId.replace(/[^a-z0-9_-]/gi, "_")}`;
}

export function getAiRulebookCategoryPatchId(categoryId: AiRulebookCategoryId) {
  return `${AI_RULEBOOK_CATEGORY_PATCH_PREFIX}${categoryId}`;
}

export function isAiRulebookPatchId(value: unknown) {
  return String(value || "").startsWith(AI_RULEBOOK_PATCH_PREFIX);
}

export function isAiRulebookCustomPatch(value: any) {
  return value?.rulebookCustom === true || String(value?.id || "").startsWith(AI_RULEBOOK_CUSTOM_PATCH_PREFIX);
}

export function getAiRulebookScope(scopeId: AiRulebookScopeId) {
  return AI_RULEBOOK_SCOPES.find((scope) => scope.id === scopeId) || null;
}

// Only old settings use the retired item id. Retain the stored value for export, never
// treat a missing or retired custom scope as permission to send it everywhere.
export function validRulebookScopes(value: unknown): AiRulebookScopeId[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((id): id is AiRulebookScopeId => AI_RULEBOOK_SCOPES.some(scope => scope.id === id)))]
    : [];
}

export function activeRulebookScopes(value: unknown, fallback: AiRulebookScopeId[] = []): AiRulebookScopeId[] {
  const ids = Array.isArray(value) ? validRulebookScopes(value) : fallback;
  return ids.filter(id => getAiRulebookScope(id)?.matches.length);
}

export function doesAiRulebookScopeMatch(
  scopeId: AiRulebookScopeId,
  meta: { target: AiContentRuleTarget; label?: string; promptId?: string },
) {
  const scope = getAiRulebookScope(scopeId);
  if (!scope) return false;
  const promptId = String(meta.promptId || "").trim().toLowerCase();
  const label = String(meta.label || "").trim().toLowerCase();
  return scope.matches.some((match) => {
    if (match.target !== meta.target) return false;
    if (match.promptIds?.some((value) => value.toLowerCase() === promptId)) return true;
    return Boolean(match.labels?.some((value) => value.toLowerCase() === label));
  });
}

export function doesAiContentRuleMatch(
  rule: AiContentRule,
  meta: { target: AiContentRuleTarget; label?: string; promptId?: string },
) {
  return rule.scopeIds.some((scopeId) => doesAiRulebookScopeMatch(scopeId, meta));
}

export function getAiContentRulePrimaryMatch(rule: AiContentRule) {
  for (const scopeId of rule.scopeIds) {
    const scope = getAiRulebookScope(scopeId);
    for (const match of scope?.matches || []) {
      const value = match.promptIds?.[0] || match.labels?.[0];
      if (value) return { target: match.target, match: value };
    }
  }
  return { target: "all" as const, match: "" };
}
