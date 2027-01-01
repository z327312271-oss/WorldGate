import type { CharacterAnimationBinding } from "../characterAnimationAssets";

export type DualPortraitSlot = "base" | "variant";

export type DualPortraitAssetSpec = {
  assetId: string;
  label: string;
  summary: string;
  /** Optional keywords LLM can explicitly name in `[情绪|姿态]` to force this base portrait. */
  aliases?: string[];
  /** Moods that automatically route to this portrait when LLM only emits `[情绪]`. */
  autoMoods?: string[];
};

export type DualPortraitProfile = {
  id: string;
  name: string;
  sceneTitle: string;
  personaBrief: string;
  base: DualPortraitAssetSpec;
  variant: DualPortraitAssetSpec;
};

export type DualPortraitBeat = {
  index: number;
  rawLine: string;
  displayText: string;
  speaker: string;
  rawTag: string;
  slot: DualPortraitSlot;
  mood: string;
  poseLabel: string;
  routeReason: string;
};

export const V6_MOOD_LABELS = [
  "平静",
  "开心",
  "大笑",
  "惊讶",
  "害羞",
  "委屈",
  "嫌弃",
  "生气",
] as const;

export type V6MoodLabel = (typeof V6_MOOD_LABELS)[number];

const MOOD_MATCHERS: Array<{ canonical: V6MoodLabel; pattern: RegExp }> = [
  { canonical: "大笑", pattern: /(大笑|眯眼笑|哈哈|欢笑|捧腹|乐不可支|雀跃|兴奋|开心大笑|laugh)/i },
  { canonical: "害羞", pattern: /(害羞|脸红|羞涩|羞赧|不好意思|腼腆|别扭|傲娇|shy|blush)/i },
  { canonical: "委屈", pattern: /(委屈|悲伤|难过|低落|忧郁|担忧|失落|心虚|沮丧|sad|worried|troubled)/i },
  { canonical: "惊讶", pattern: /(惊讶|吃惊|惊愕|震惊|意外|慌张|怔住|惊|surprised|shocked)/i },
  { canonical: "嫌弃", pattern: /(嫌弃|无语|无奈|白眼|冷淡|敷衍|轻蔑|吐槽|半月眼|斜眼|annoyed|unimpressed)/i },
  { canonical: "生气", pattern: /(生气|愤怒|发火|恼怒|气呼呼|不悦|警惕|严肃|训斥|怒|angry|furious)/i },
  { canonical: "开心", pattern: /(开心|高兴|微笑|愉快|欣喜|得意|温柔|软化|笑|happy|cheerful|smile)/i },
  { canonical: "平静", pattern: /(平静|淡定|自然|常态|日常|普通|中性|neutral|calm)/i },
];

export function normalizeV6Mood(raw: string | null | undefined): V6MoodLabel | null {
  const text = String(raw || "").trim();
  if (!text) return null;
  for (const item of MOOD_MATCHERS) {
    if (item.pattern.test(text)) return item.canonical;
  }
  return null;
}

function matchesAliases(token: string, spec: DualPortraitAssetSpec): boolean {
  const clean = token.trim().toLowerCase();
  if (!clean) return false;
  if (spec.label && clean.includes(spec.label.toLowerCase())) return true;
  return (spec.aliases || []).some((alias) => {
    const a = alias.trim().toLowerCase();
    return Boolean(a && (clean === a || clean.includes(a) || a.includes(clean)));
  });
}

function matchesSpeakerName(token: string, characterName: string): boolean {
  const a = token.trim().replace(/[\s·・]/g, "");
  const b = characterName.trim().replace(/[\s·・]/g, "");
  if (!a || !b) return false;
  return a === b || (a.length >= 2 && (b.endsWith(a) || b.includes(a)));
}

/**
 * Resolves a parsed `(mood, pose)` cue against a character's 1+1 dual-portrait profile.
 * - Explicit pose tag (`[开心|叉腰]` or `[平静|常规]`) always takes priority.
 * - Otherwise, if the mood hits the character's personality variant `autoMoods`, routes to `variant`.
 * - Otherwise stays on `base` (常规人设) with crisp V6 facial expression.
 */
export function resolveDualPortraitCue(params: {
  rawMood?: string | null;
  rawPose?: string | null;
  profile: DualPortraitProfile;
  fallbackSlot?: DualPortraitSlot;
  fallbackMood?: string;
}): {
  slot: DualPortraitSlot;
  mood: V6MoodLabel;
  poseLabel: string;
  routeReason: string;
} {
  const { profile } = params;
  const moodToken = String(params.rawMood || "").trim();
  const poseToken = String(params.rawPose || "").trim();
  const normalizedMood =
    normalizeV6Mood(moodToken) ||
    normalizeV6Mood(params.fallbackMood) ||
    "平静";

  // 1. Explicit pose selection by LLM (`[开心|叉腰]` / `[平静|常规]`)
  if (poseToken) {
    if (matchesAliases(poseToken, profile.variant)) {
      return {
        slot: "variant",
        mood: normalizedMood,
        poseLabel: profile.variant.label,
        routeReason: `LLM 指定「${profile.variant.label}」差分底图 + THA3「${normalizedMood}」`,
      };
    }
    if (
      matchesAliases(poseToken, profile.base) ||
      /(常规|站姿|普通|默认|收回|放松|base|normal)/i.test(poseToken)
    ) {
      return {
        slot: "base",
        mood: normalizedMood,
        poseLabel: profile.base.label,
        routeReason: `LLM 指定「${profile.base.label}」常规底图 + THA3「${normalizedMood}」`,
      };
    }
  }

  // 2. If mood token itself directly names the variant pose (e.g. `[叉腰]` / `[抱臂]` / `[雀跃]`)
  if (moodToken && matchesAliases(moodToken, profile.variant)) {
    const inferredMood = normalizeV6Mood(moodToken) || (normalizeV6Mood(profile.variant.autoMoods?.[0]) ?? "平静");
    return {
      slot: "variant",
      mood: inferredMood,
      poseLabel: profile.variant.label,
      routeReason: `标签命中「${profile.variant.label}」性格差分 + THA3「${inferredMood}」`,
    };
  }

  // 3. Auto-routing by emotion semantics against character's personality variant
  const autoMoods = profile.variant.autoMoods || [];
  const autoHit = autoMoods.some((m) => {
    const canon = normalizeV6Mood(m);
    return (canon && canon === normalizedMood) || (moodToken && moodToken.includes(m));
  });
  if (autoHit) {
    return {
      slot: "variant",
      mood: normalizedMood,
      poseLabel: profile.variant.label,
      routeReason: `情绪「${normalizedMood}」自动切入「${profile.variant.label}」差分 + THA3「${normalizedMood}」`,
    };
  }

  // 4. Default to crisp base portrait with V6 facial expression
  if (!moodToken && !poseToken && params.fallbackSlot) {
    const keptSpec = params.fallbackSlot === "variant" ? profile.variant : profile.base;
    return {
      slot: params.fallbackSlot,
      mood: normalizedMood,
      poseLabel: keptSpec.label,
      routeReason: `承接上拍「${keptSpec.label}」+ THA3「${normalizedMood}」`,
    };
  }

  return {
    slot: "base",
    mood: normalizedMood,
    poseLabel: profile.base.label,
    routeReason: `保持「${profile.base.label}」底图 + THA3「${normalizedMood}」`,
  };
}

function classifyTagParts(
  parts: string[],
  profile: DualPortraitProfile,
): { rawMood?: string; rawPose?: string; matchedAny: boolean } {
  let rawMood: string | undefined;
  let rawPose: string | undefined;
  let matchedAny = false;
  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (!part) continue;
    if (matchesSpeakerName(part, profile.name)) continue;
    if (
      matchesAliases(part, profile.variant) ||
      matchesAliases(part, profile.base) ||
      /(常规|站姿|默认|base|normal)/i.test(part)
    ) {
      // A token like "雀跃" can mean BOTH pose and mood if no separate mood was supplied.
      rawPose = part;
      if (!rawMood && normalizeV6Mood(part)) {
        rawMood = part;
      }
      matchedAny = true;
      continue;
    }
    if (normalizeV6Mood(part)) {
      rawMood = part;
      matchedAny = true;
      continue;
    }
    // Keep short unrecognized mood words as fallback hints if inside square brackets
    if (!rawMood && part.length <= 8) {
      rawMood = part;
    }
  }
  return { rawMood, rawPose, matchedAny };
}

/**
 * Parses one LLM output line carrying hidden `[情绪]` / `[情绪|姿态]` / `[角色|情绪|姿态]`
 * or trailing `(情绪)` / `（情绪｜姿态）` markers, strips all hidden markers from player-visible
 * prose, and resolves the exact 1+1 base/variant slot and THA3 expression.
 */
export function parseDualPortraitBeatLine(
  rawLine: string,
  profile: DualPortraitProfile,
  index: number,
  prev?: { slot: DualPortraitSlot; mood: string },
): DualPortraitBeat | null {
  let text = String(rawLine || "").trim();
  if (!text || /^[-—─=*]{3,}$/.test(text)) return null;
  if (/^\[\[.*\]\]$/.test(text)) return null;

  let rawMood: string | undefined;
  let rawPose: string | undefined;
  const collectedTags: string[] = [];

  // Optional leading speaker prefix: `灵梦：` / `博丽灵梦：`
  const speakerPrefix = text.match(/^([^：「『“"\[\]【】()（）\s]{1,14})\s*[:：]\s*(.*)$/);
  if (speakerPrefix && matchesSpeakerName(speakerPrefix[1], profile.name)) {
    text = speakerPrefix[2].trim();
  }

  // Leading hidden bracket tags: `[情绪]`, `[情绪|姿态]`, `[灵梦|生气|叉腰]`
  let guard = 0;
  while (guard < 3) {
    guard += 1;
    const leadBracket = text.match(/^[\[【]([^\[\]【】\n]{1,36})[\]】]\s*(.*)$/);
    if (!leadBracket) break;
    const inner = leadBracket[1].trim();
    const parts = inner.split(/[|｜/·:：,，]+/).map((s) => s.trim()).filter(Boolean);
    const classified = classifyTagParts(parts, profile);
    if (classified.rawMood) rawMood = classified.rawMood;
    if (classified.rawPose) rawPose = classified.rawPose;
    collectedTags.push(`[${inner}]`);
    text = leadBracket[2].trim();
  }

  // Trailing hidden bracket or parenthesis tags: `……[生气]` or `……(开心)` or `……（生气｜叉腰）`
  let tailGuard = 0;
  while (tailGuard < 2) {
    tailGuard += 1;
    const tailMatch = text.match(/^(.*?)\s*([\[【(（])([^\[\]【】()（）\n]{1,20})([\]】)）])\s*$/);
    if (!tailMatch) break;
    const open = tailMatch[2];
    const inner = tailMatch[3].trim();
    const parts = inner.split(/[|｜/·:：,，]+/).map((s) => s.trim()).filter(Boolean);
    const classified = classifyTagParts(parts, profile);
    // For round parentheses `(...)` / `（...）`, ONLY strip if it actually matches a mood/pose cue,
    // preserving normal parenthetical narration like `（她低头掸了掸袖子）`.
    if ((open === "(" || open === "（") && !classified.matchedAny) {
      break;
    }
    if (classified.rawMood) rawMood = classified.rawMood;
    if (classified.rawPose) rawPose = classified.rawPose;
    collectedTags.push(`${open}${inner}${tailMatch[4]}`);
    text = tailMatch[1].trim();
  }

  if (!text) return null;

  const resolved = resolveDualPortraitCue({
    rawMood,
    rawPose,
    profile,
    fallbackSlot: prev?.slot,
    fallbackMood: prev?.mood,
  });

  return {
    index,
    rawLine: rawLine.trim(),
    displayText: text,
    speaker: profile.name,
    rawTag: collectedTags.join(" ") || "（沿用上一拍）",
    slot: resolved.slot,
    mood: resolved.mood,
    poseLabel: resolved.poseLabel,
    routeReason: resolved.routeReason,
  };
}

export function parseDualPortraitScript(
  rawText: string,
  profile: DualPortraitProfile,
): DualPortraitBeat[] {
  const cleaned = String(rawText || "")
    .replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "")
    .replace(/<summary>[\s\S]*?(?:<\/summary>|$)/gi, "")
    .replace(/\[\[[^\]]*\]\]/g, "");
  const lines = cleaned.split(/\r?\n/);
  const beats: DualPortraitBeat[] = [];
  let prev: { slot: DualPortraitSlot; mood: string } | undefined;
  for (const line of lines) {
    const beat = parseDualPortraitBeatLine(line, profile, beats.length, prev);
    if (!beat) continue;
    beats.push(beat);
    prev = { slot: beat.slot, mood: beat.mood };
  }
  return beats;
}

export function buildDualPortraitPromptPreview(profile: DualPortraitProfile): string {
  const autoList = (profile.variant.autoMoods || []).join(" / ");
  return [
    `每句台词前用隐形方括号标出当下情绪，玩家正文不会看到括号：`,
    `可用表情：[平静] [开心] [大笑] [惊讶] [害羞] [委屈] [嫌弃] [生气]`,
    `可用姿态差分：默认「${profile.base.label}」；情绪为（${autoList}）时自动切「${profile.variant.label}」，也可显式写 [开心|${profile.variant.label}] 主动切姿态。`,
  ].join("\n");
}

export function buildV6Binding(
  characterId: string,
  assetId: string,
  portraitKind: "reference" | "variant",
  runtimeVersion: string,
  defaultSettings: CharacterAnimationBinding["settings"],
): CharacterAnimationBinding {
  const base = `/generated-images/character-animations-v6/${assetId}/`;
  return {
    characterId,
    portraitKind,
    portraitId: `${assetId}_v6`,
    source: `${base}source.webp`,
    runtimeVersion,
    report: `${base}report.json`,
    files: {
      "source.webp": `${base}source.webp`,
      "brows.webp": `${base}brows.webp`,
      "face.bin.gz": `${base}face.bin.gz`,
      "body.bin.gz": `${base}body.bin.gz`,
    },
    settings: { ...defaultSettings, mouthStrength: 0 },
  };
}

export const DEMO_DUAL_PROFILES: DualPortraitProfile[] = [
  {
    id: "reimu",
    name: "博丽灵梦",
    sceneTitle: "博丽神社前庭",
    personaBrief: "博丽神社的巫女。平日懒散直率、嘴硬心软，讨厌麻烦与白蹭茶的闲人，收了诚意点心又很快软下来。",
    base: {
      assetId: "2ac4b6c1ec9fb20f654b5ed23425ef25",
      label: "常规站姿",
      summary: "自然垂手持御币，日常微表情最柔和锐利",
      aliases: ["常规", "站姿", "垂手", "放松"],
    },
    variant: {
      assetId: "2a7326ef83f1cf587353b41f40aca335",
      label: "叉腰",
      summary: "单手叉腰强势站姿，气鼓鼓训人或较真时切入",
      aliases: ["叉腰", "插腰", "强势", "发火"],
      autoMoods: ["生气", "警惕", "严肃"],
    },
  },
  {
    id: "marisa",
    name: "雾雨魔理沙",
    sceneTitle: "魔法森林雾雨家门前",
    personaBrief: "住在魔法森林的普通魔法使。爽朗爱逞强、爱顺手「借」书，被戳穿后会抱臂嘴硬傲娇。",
    base: {
      assetId: "7b8f5f3918ac21b583985f8ecbb26d61",
      label: "叉腰爽朗",
      summary: "拄扫帚单手叉腰，自带爽朗笑意，适合日常与得意大笑",
      aliases: ["常规", "叉腰", "爽朗", "拄扫帚"],
    },
    variant: {
      assetId: "d6e4e8afb5c5fb562c83acfb09255218",
      label: "抱臂",
      summary: "双臂抱胸靠扫帚，闭嘴底子最适合嫌弃、傲娇害羞与认真生气",
      aliases: ["抱臂", "抱胸", "傲娇", "认真"],
      autoMoods: ["嫌弃", "生气", "委屈", "害羞"],
    },
  },
  {
    id: "kosuzu",
    name: "本居小铃",
    sceneTitle: "人间之里 · 铃奈庵书铺",
    personaBrief: "铃奈庵的招牌姑娘。对稀奇古书与妖魔书充满好奇心，平时乖巧文静，一聊到罕见藏书就瞬间元气雀跃。",
    base: {
      assetId: "5f166b43f417ccf6de7c535f637c291e",
      label: "文静站姿",
      summary: "自然垂手文静站姿，适合日常搭话、害羞、委屈与认真",
      aliases: ["常规", "文静", "站姿", "安静"],
    },
    variant: {
      assetId: "b62dd94d9cb35134d4a0e8181c41c40a",
      label: "雀跃",
      summary: "踮脚轻握双拳的雀跃姿态，原画灿烂张嘴笑，开心大笑时切入",
      aliases: ["雀跃", "举手", "元气", "兴奋"],
      autoMoods: ["开心", "大笑"],
    },
  },
];

export const DEMO_DUAL_SCRIPTS: Record<
  string,
  Array<{ id: string; title: string; rawScript: string }>
> = {
  reimu: [
    {
      id: "reimu-tea",
      title: "试演一：白蹭茶被拆穿 → 收到点心软化",
      rawScript: [
        "[平静] 嗯？太阳都还没偏西，你怎么晃到神社来了。",
        "[嫌弃] 先说好，今天赛钱箱里连半枚铜钱都没听见响，茶叶可经不起你天天白蹭。",
        "[生气] 喂！别装作没听见往廊下坐啊，刚才是不是还顺手把门槛上的落叶踩散了？！",
        "[惊讶] ……诶？你手里提着的是里边新出的红豆羊羹？真给我的？",
        "[害羞] 咳、就算拿点心贿赂巫女，该添香油钱的时候我也不会放水的哦。",
        "[开心] ……行吧，看在你还算懂事的份上，坐下等两分钟，我给你泡壶新的。",
      ].join("\n"),
    },
    {
      id: "reimu-pat",
      title: "试演二：嘴硬认真 → 被夸笑场",
      rawScript: [
        "[生气] 听好了，山脚下最近冒出来的那些小妖精，可别一个人傻乎乎往前凑。",
        "[嫌弃|叉腰] 真出了事还得我大老远飞过去善后，我可懒得白跑一趟。",
        "[委屈] 每次都说没事没事，最后弄得一身灰回来还不是得我帮你掸……",
        "[大笑] 噗——好啦，看你这副乖乖听训的样子，倒也不算太让人头疼。",
      ].join("\n"),
    },
  ],
  marisa: [
    {
      id: "marisa-book",
      title: "试演一：借书被拆穿 → 抱臂傲娇嘴硬",
      rawScript: [
        "[开心] 哟！来得正好，我刚调好一炉新星尘魔药，要不要帮我试个色？",
        "[大笑] 哈哈，放心啦，这次绝对不会把屋顶掀翻的，顶多冒点彩烟！",
        "[嫌弃] 嗯？你盯我身后那摞精装书干嘛？那叫「暂时借阅」，等我死之前肯定还嘛。",
        "[害羞] 什、什么叫顺手牵羊啊！我明明在红魔馆桌上留了借条的……大概留了吧！",
        "[生气] 喂！不许笑！再笑我真把你塞进扫帚后座绕森林飞三圈了啊！",
        "[开心] ……行了行了，书先放一边，帮我把窗台那罐干蘑菇递过来吧。",
      ].join("\n"),
    },
    {
      id: "marisa-rival",
      title: "试演二：被质疑实力 → 抱臂认真 → 得意",
      rawScript: [
        "[嫌弃] 哈？你说上次那发魔炮歪了半尺？你眼睛没被烟熏花吧。",
        "[委屈] 那明明是为了避开灵梦晾在廊下的洗濯物才硬拐的弯好不好……",
        "[惊讶] 诶、原来你当时站在树后面全都看见了？！",
        "[大笑] 哈哈哈，那就更说明我控制得精准嘛！走，请你喝我珍藏的蘑菇汤！",
      ].join("\n"),
    },
  ],
  kosuzu: [
    {
      id: "kosuzu-book",
      title: "试演一：收到绝版古书 → 雀跃大笑 → 听劝委屈",
      rawScript: [
        "[平静] 欢迎光临铃奈庵！今天想借点游记，还是来找新的稗官野史呀？",
        "[惊讶] 哎呀——这、这本封皮上带暗纹的手抄本，你是从旧货摊淘来的吗？！",
        "[开心] 让我看看让我看看！这种装帧我只在祖父的账本里见过记载呢！",
        "[大笑] 太好了！要是能把夹页里的古字译出来，说不定能发现里边失传百年的趣闻呢！",
        "[委屈] 唔……我知道灵梦小姐总说来路不明的书别乱翻，可我只看一眼目录嘛……",
        "[害羞] 嘿嘿，既然你愿意留在店里陪我一起看，那有不对劲的地方我们马上合上，好不好？",
      ].join("\n"),
    },
    {
      id: "kosuzu-busy",
      title: "试演二：理书小怨念 → 瞬间元气满血",
      rawScript: [
        "[嫌弃] 真是的，魔理沙小姐前天借走的三卷图鉴，到现在还没影儿呢。",
        "[生气] 下次她再来，我一定要先把账本拍在柜台上再递新书！",
        "[开心] 啊，不过你每次还书都包得整整齐齐的，店里最省心的客人就是你啦！",
        "[大笑] 来，刚沏好的麦茶，我给你拿两块脆米饼配着看书吧！",
      ].join("\n"),
    },
  ],
};
