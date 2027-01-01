/**
 * Unified, world-agnostic Era-style AI consequence protocol:
 *   - Follow invitation / persuasion / parting   (`[[FOLLOW:...]]`)
 *   - Helping with active daily job to finish early (`[[WORK:...]]`)
 *   - Persistent mood shifts & reconciliation      (`[[MOOD:...]]`)
 *   - Genuine walk-off / storming out of scene     (`[[LEAVE_SCENE|...]]`)
 *
 * All 4 families run inside the existing single-call streaming dialogue turn
 * (0 extra AI calls, 0 extra latency, double-layer stream stripping for 0 leaks).
 */

import {
  deriveCharacterFamiliarityLabel,
  formatFollowDecisionNoticeText,
  parseFollowDecisionMarkers,
  stripFollowDecisionMarkersForStream,
  type DialogueFollowDecision,
  type DialogueFollowStageActorStatus,
} from "./followDecision";

export type CharacterMoodState = "cheerful" | "calm" | "annoyed" | "angry";

export type DialogueActionIntent = "invite" | "dismiss" | "help_work" | "apologize";

export interface DialogueWorkDecision {
  action: "help" | "refuse";
  characterId?: string;
  characterName: string;
  durationMinutes?: number;
  reason?: string;
  jobLabel?: string;
}

export interface DialogueMoodChange {
  mood: CharacterMoodState;
  characterId?: string;
  characterName: string;
  reason?: string;
  previousMood?: CharacterMoodState;
}

export interface DialogueSceneLeave {
  characterId?: string;
  characterName: string;
  reason?: string;
  destinationSceneId?: string;
  destinationName?: string;
}

export interface DialogueEraConsequences {
  workDecisions?: DialogueWorkDecision[];
  moodChanges?: DialogueMoodChange[];
  sceneLeaves?: DialogueSceneLeave[];
  worldFact?: string;
}

export interface DialogueEraStageActorStatus extends DialogueFollowStageActorStatus {
  jobCompletedToday?: boolean;
  moodState?: CharacterMoodState;
  moodReason?: string | null;
}

export interface DialogueEraActionContext {
  explicitIntent?: DialogueActionIntent;
  targetCharacterId?: string;
  targetCharacterName?: string;
  currentFollowingCount: number;
  maxFollowingCount: number;
  actors: DialogueEraStageActorStatus[];
}

const WORK_MARKER_INLINE_RE =
  /\[{1,2}\s*WORK\s*[:：]\s*(HELP|REFUSE)(?:\s*[|｜:：]\s*([^\]\n]*?))?\s*\]{1,2}/gi;

const MOOD_MARKER_INLINE_RE =
  /\[{1,2}\s*MOOD\s*[:：]\s*(CHEERFUL|CALM|ANNOYED|ANGRY)(?:\s*[|｜:：]\s*([^\]\n]*?))?\s*\]{1,2}/gi;

const LEAVE_SCENE_MARKER_INLINE_RE =
  /\[{1,2}\s*LEAVE(?:[_\s-]?SCENE)?\s*(?:[:：|｜]\s*([^\]\n]*?))?\s*\]{1,2}/gi;

const WORLD_FACT_MARKER_INLINE_RE =
  /\[{1,2}\s*(?:WORLD[_\s-]?)?FACT\s*(?:[:：|｜]\s*([^\]\n]*?))?\s*\]{1,2}/gi;

const PARTIAL_ERA_TAG_TRAILING_RE =
  /(?:^|\r?\n)\s*\[{1,2}\s*(?:(?:F(?:O(?:L(?:L(?:O(?:W(?:\s*[:：][^\]\n]*)?)?)?)?)?)?)|(?:W(?:O(?:R(?:K(?:\s*[:：][^\]\n]*)?)?)?)?)|(?:W(?:O(?:R(?:L(?:D(?:[_\s-]?(?:F(?:A(?:C(?:T)?)?)?)?)?)?)?)?)?(?:\s*[:：|｜][^\]\n]*)?)|(?:F(?:A(?:C(?:T(?:\s*[:：|｜][^\]\n]*)?)?)?)?)|(?:M(?:O(?:O(?:D(?:\s*[:：][^\]\n]*)?)?)?)?)|(?:L(?:E(?:A(?:V(?:E(?:[_\s-]?(?:S(?:C(?:E(?:N(?:E)?)?)?)?)?(?:\s*[:：|｜][^\]\n]*)?)?)?)?)?)?))\s*\]?$/i;

function normalizeMatchKey(raw: string | null | undefined): string {
  return String(raw || "")
    .trim()
    .replace(/[\s·・\-—_*'"“”‘’「」『』（）()\[\]【】]+/g, "")
    .toLowerCase();
}

export function describeCharacterMoodLabel(mood?: CharacterMoodState | null): string {
  switch (mood) {
    case "cheerful":
      return "心情愉快";
    case "annoyed":
      return "有些不悦";
    case "angry":
      return "正在生气";
    case "calm":
    default:
      return "平稳";
  }
}

/**
 * Natural mood cooldown across time (eraTW BASE自然変動 style):
 * - annoyed cools to calm after 3h (180 min) or on a new day
 * - angry softens to annoyed next day (dayDelta === 1), calm after 2+ days
 * - cheerful settles to calm after 4h (240 min) or on a new day
 */
export function resolveEffectiveCharacterMood(params: {
  moodState?: CharacterMoodState | null;
  moodReason?: string | null;
  moodUpdatedAtMinutes?: number | null;
  currentTotalMinutes?: number | null;
}): {
  mood: CharacterMoodState;
  reason: string | null;
} {
  const rawMood = params.moodState || "calm";
  const rawReason = String(params.moodReason || "").trim() || null;
  if (rawMood === "calm") return { mood: "calm", reason: null };

  const updatedAt =
    typeof params.moodUpdatedAtMinutes === "number" && Number.isFinite(params.moodUpdatedAtMinutes)
      ? params.moodUpdatedAtMinutes
      : null;
  const nowMin =
    typeof params.currentTotalMinutes === "number" && Number.isFinite(params.currentTotalMinutes)
      ? params.currentTotalMinutes
      : null;
  if (updatedAt === null || nowMin === null || nowMin <= updatedAt) {
    return { mood: rawMood, reason: rawReason };
  }

  const elapsed = nowMin - updatedAt;
  const updatedDay = Math.floor(Math.max(0, updatedAt) / 1440) + 1;
  const currentDay = Math.floor(Math.max(0, nowMin) / 1440) + 1;
  const dayDelta = currentDay - updatedDay;

  if (rawMood === "annoyed") {
    if (dayDelta >= 1 || elapsed >= 180) return { mood: "calm", reason: null };
    return { mood: "annoyed", reason: rawReason };
  }
  if (rawMood === "angry") {
    if (dayDelta >= 2) return { mood: "calm", reason: null };
    if (dayDelta === 1) return { mood: "annoyed", reason: rawReason };
    return { mood: "angry", reason: rawReason };
  }
  if (rawMood === "cheerful") {
    if (dayDelta >= 1 || elapsed >= 240) return { mood: "calm", reason: null };
    return { mood: "cheerful", reason: rawReason };
  }
  return { mood: "calm", reason: null };
}

export function stripEraConsequenceMarkersForStream(rawText: string): string {
  if (!rawText) return "";
  return stripFollowDecisionMarkersForStream(String(rawText))
    .replace(WORK_MARKER_INLINE_RE, "")
    .replace(MOOD_MARKER_INLINE_RE, "")
    .replace(LEAVE_SCENE_MARKER_INLINE_RE, "")
    .replace(WORLD_FACT_MARKER_INLINE_RE, "")
    .replace(PARTIAL_ERA_TAG_TRAILING_RE, "");
}

function resolveActorFromKnown(
  tokenRaw: string,
  knownActors: ReadonlyArray<{ characterId?: string; id?: string; name: string }>,
) {
  const token = String(tokenRaw || "").trim();
  if (!token) return null;
  const key = normalizeMatchKey(token);
  if (!key) return null;
  const exact = knownActors.find(
    (actor) =>
      normalizeMatchKey(actor.name) === key ||
      (actor.characterId && normalizeMatchKey(actor.characterId) === key) ||
      (actor.id && normalizeMatchKey(actor.id) === key),
  );
  if (exact) return exact;
  if (key.length >= 2) {
    const fuzzy = knownActors.filter((actor) => {
      const nameKey = normalizeMatchKey(actor.name);
      return Boolean(nameKey && (nameKey.endsWith(key) || nameKey.includes(key) || key.includes(nameKey)));
    });
    if (fuzzy.length === 1) return fuzzy[0];
  }
  return null;
}

export function parseAllEraConsequenceMarkers(
  rawText: string,
  knownActors: ReadonlyArray<{ characterId?: string; id?: string; name: string }>,
  fallbackTarget?: { characterId?: string; characterName?: string } | null,
): {
  cleanedText: string;
  followDecisions: DialogueFollowDecision[];
  eraConsequences: DialogueEraConsequences;
} {
  const text = String(rawText || "");
  if (!text) {
    return { cleanedText: "", followDecisions: [], eraConsequences: {} };
  }

  const pickFallbackActor = () =>
    (fallbackTarget?.characterName ? resolveActorFromKnown(fallbackTarget.characterName, knownActors) : null) ||
    (fallbackTarget?.characterId ? resolveActorFromKnown(fallbackTarget.characterId, knownActors) : null) ||
    (knownActors.length === 1 ? knownActors[0] : null);

  // 1) Parse [[FOLLOW:...]] first
  const followParsed = parseFollowDecisionMarkers(text, knownActors, fallbackTarget);

  const workDecisions: DialogueWorkDecision[] = [];
  const moodChanges: DialogueMoodChange[] = [];
  const sceneLeaves: DialogueSceneLeave[] = [];
  const seenWork = new Set<string>();
  const seenMood = new Set<string>();
  const seenLeave = new Set<string>();

  // 2) Parse [[WORK:HELP|角色名|30]] / [[WORK:REFUSE|角色名|原因]]
  let working = followParsed.cleanedText.replace(
    WORK_MARKER_INLINE_RE,
    (_full, actionRaw: string, tailRaw?: string) => {
      const actionLower = String(actionRaw || "").trim().toLowerCase();
      const action: "help" | "refuse" | null =
        actionLower === "help" || actionLower === "refuse" ? actionLower : null;
      if (!action) return "";

      const parts = String(tailRaw || "")
        .split(/[|｜]/)
        .map((p) => p.trim())
        .filter(Boolean);

      let matched = parts[0] ? resolveActorFromKnown(parts[0], knownActors) : null;
      let restParts = matched ? parts.slice(1) : parts;
      if (!matched) matched = pickFallbackActor();

      const characterName =
        matched?.name || fallbackTarget?.characterName || (parts[0] ? parts[0].slice(0, 24) : "");
      if (!characterName) return "";
      const characterId = matched?.characterId || matched?.id || fallbackTarget?.characterId;

      let durationMinutes: number | undefined;
      let reason: string | undefined;
      if (action === "help") {
        const numericPart = restParts.find((p) => /^\d{1,3}(?:分钟|分)?$/.test(p));
        const parsedMins = numericPart ? parseInt(numericPart, 10) : 30;
        durationMinutes = Math.max(15, Math.min(60, Number.isFinite(parsedMins) ? parsedMins : 30));
        const reasonParts = restParts.filter((p) => p !== numericPart);
        reason = reasonParts.join(" · ").trim().slice(0, 48) || undefined;
      } else {
        reason = restParts.join(" · ").trim().slice(0, 48) || undefined;
      }

      const key = `${action}:${normalizeMatchKey(characterName)}`;
      if (!seenWork.has(key)) {
        seenWork.add(key);
        workDecisions.push({
          action,
          characterId,
          characterName,
          durationMinutes,
          reason,
        });
      }
      return "";
    },
  );

  // 3) Parse [[MOOD:CHEERFUL|CALM|ANNOYED|ANGRY|角色名|原因]]
  working = working.replace(
    MOOD_MARKER_INLINE_RE,
    (_full, moodRaw: string, tailRaw?: string) => {
      const moodLower = String(moodRaw || "").trim().toLowerCase();
      const mood: CharacterMoodState | null =
        moodLower === "cheerful" ||
        moodLower === "calm" ||
        moodLower === "annoyed" ||
        moodLower === "angry"
          ? moodLower
          : null;
      if (!mood) return "";

      const parts = String(tailRaw || "")
        .split(/[|｜]/)
        .map((p) => p.trim())
        .filter(Boolean);

      let matched = parts[0] ? resolveActorFromKnown(parts[0], knownActors) : null;
      const restParts = matched ? parts.slice(1) : parts;
      if (!matched) matched = pickFallbackActor();

      const characterName =
        matched?.name || fallbackTarget?.characterName || (parts[0] ? parts[0].slice(0, 24) : "");
      if (!characterName) return "";
      const characterId = matched?.characterId || matched?.id || fallbackTarget?.characterId;
      const reason = restParts.join(" · ").trim().slice(0, 48) || undefined;

      const key = normalizeMatchKey(characterName);
      // Keep the latest mood emitted for a character in the same turn
      if (seenMood.has(key)) {
        const idx = moodChanges.findIndex((m) => normalizeMatchKey(m.characterName) === key);
        if (idx >= 0) moodChanges.splice(idx, 1);
      }
      seenMood.add(key);
      moodChanges.push({ mood, characterId, characterName, reason });
      return "";
    },
  );

  // 4) Parse [[LEAVE_SCENE|角色名|原因]]
  working = working.replace(
    LEAVE_SCENE_MARKER_INLINE_RE,
    (_full, tailRaw?: string) => {
      const parts = String(tailRaw || "")
        .split(/[|｜]/)
        .map((p) => p.trim())
        .filter(Boolean);

      let matched = parts[0] ? resolveActorFromKnown(parts[0], knownActors) : null;
      const restParts = matched ? parts.slice(1) : parts;
      if (!matched) matched = pickFallbackActor();

      const characterName =
        matched?.name || fallbackTarget?.characterName || (parts[0] ? parts[0].slice(0, 24) : "");
      if (!characterName) return "";
      const characterId = matched?.characterId || matched?.id || fallbackTarget?.characterId;
      const reason = restParts.join(" · ").trim().slice(0, 48) || undefined;

      const key = normalizeMatchKey(characterName);
      if (!seenLeave.has(key)) {
        seenLeave.add(key);
        sceneLeaves.push({ characterId, characterName, reason });
      }
      return "";
    },
  );

  // 5) Parse optional [[WORLD_FACT|公开世界共同事实]]
  let worldFact: string | undefined;
  working = working.replace(
    WORLD_FACT_MARKER_INLINE_RE,
    (_full, tailRaw?: string) => {
      const cleaned = String(tailRaw || "")
        .split(/[|｜]/)
        .map((p) => p.trim())
        .filter(Boolean)
        .join("：")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 48);
      if (cleaned && !/^(null|none|无|暂无|无事|没有)$/i.test(cleaned)) {
        worldFact = cleaned;
      }
      return "";
    },
  );

  const cleanedText = working
    .replace(PARTIAL_ERA_TAG_TRAILING_RE, "")
    .replace(/[ \t]+\r?\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const eraConsequences: DialogueEraConsequences = {
    ...(workDecisions.length ? { workDecisions } : {}),
    ...(moodChanges.length ? { moodChanges } : {}),
    ...(sceneLeaves.length ? { sceneLeaves } : {}),
    ...(worldFact ? { worldFact } : {}),
  };

  return {
    cleanedText,
    followDecisions: followParsed.decisions,
    eraConsequences,
  };
}

export function buildEraConsequencesPromptBlock(
  context: DialogueEraActionContext | null | undefined,
  defaultTargetName?: string,
): string {
  if (!context || !Array.isArray(context.actors) || context.actors.length === 0) {
    return "";
  }
  const targetName =
    String(context.targetCharacterName || defaultTargetName || context.actors[0]?.characterName || "").trim();
  const fullParty = context.currentFollowingCount >= context.maxFollowingCount;
  const hasAnyBusyActor = context.actors.some((a) => Boolean(a.busyJobLabel) && !a.jobCompletedToday);
  const hasAnyUpsetActor = context.actors.some(
    (a) => a.moodState === "annoyed" || a.moodState === "angry",
  );

  const actorStatusLines = context.actors.slice(0, 3).map((actor) => {
    const moodText = actor.moodState && actor.moodState !== "calm"
      ? `${describeCharacterMoodLabel(actor.moodState)}${actor.moodReason ? `（${actor.moodReason}）` : ""}`
      : "平稳";
    const bits: string[] = [
      actor.isFollowing ? "当前正与你同行" : "当前未同行",
      `关系：${actor.familiarityLabel || "初识（还不算熟）"}`,
      `情绪：${moodText}`,
    ];
    if (actor.busyJobLabel && !actor.jobCompletedToday) {
      bits.push(`正在岗位忙着「${actor.busyJobLabel}」`);
    } else if (actor.jobCompletedToday) {
      bits.push("今日岗位事务已提前忙完，此刻有空");
    } else if (actor.inTransitLabel) {
      bits.push(`正赶路前往「${actor.inTransitLabel}」`);
    } else if (!actor.isFollowing) {
      bits.push("此刻有空");
    }
    if (actor.nearSleep) {
      bits.push("接近休息时间");
    }
    return `  · ${actor.characterName}：${bits.join("｜")}`;
  });

  const focusHeader =
    context.explicitIntent === "invite"
      ? `【本轮焦点动作：来访者正在正式邀请「${targetName}」同行。玩家本轮原话是邀请的理由或具体提议；结合理由、关系、手头的事和作息自主决定答应还是拒绝，并在台词末尾仅为受邀者明确输出 FOLLOW 裁决标记。】`
      : context.explicitIntent === "dismiss"
        ? `【本轮焦点动作：来访者正在向同行中的「${targetName}」道别暂别（务必自然道别并在末尾输出 FOLLOW:LEAVE 标记）】`
        : context.explicitIntent === "help_work"
          ? `【本轮焦点动作：来访者正在主动帮「${targetName}」搭手干活（务必按性格决定接受帮忙并提前收工或婉拒，并在末尾输出 WORK 标记）】`
          : context.explicitIntent === "apologize"
            ? `【本轮焦点动作：来访者正在向「${targetName}」真诚道歉（结合当前生气程度与诚意决定消气或暂不原谅；若真的原谅消气，务必在末尾输出 MOOD:CALM 标记）】`
            : "【在场处境与真实后果裁决（普通闲聊严禁输出任何隐藏标记）】：";

  const lines = [
    focusHeader,
    ...actorStatusLines,
    fullParty
      ? `- 注意：来访者身边目前已有 ${context.currentFollowingCount}/${context.maxFollowingCount} 位同行同伴（已满），未同行角色本轮不能再新增同行。`
      : "",
    "- 仅当本轮对话确实触发下列真实状态改变时，才在全部台词写完后的最后另起一行单独输出对应隐藏标记（普通闲聊严禁输出任何标记，前后不加引号或解释；若本轮同时触发两项可分两行输出）：",
    "  · 同行裁决（仅在邀同行/一起出门/道别分开时）：[[FOLLOW:ACCEPT|角色名]] / [[FOLLOW:REFUSE|角色名|12字以内原因]] / [[FOLLOW:LEAVE|角色名|暂别]]",
    hasAnyBusyActor || context.explicitIntent === "help_work"
      ? "  · 帮忙干活（仅在对方提出帮正在值守的角色干活时）：[[WORK:HELP|角色名|30]]（接受帮忙，耗时30分钟把今日事务提前干完，之后就空出时间了）/ [[WORK:REFUSE|角色名|12字以内原因]]"
      : "",
    "  · 真实情绪变化（仅在确实被明显冒犯动气、从生气中被真诚道歉/好礼哄好，或被大帮忙/心仪好礼明显逗乐时才输出，平时斗嘴不要乱刷）：[[MOOD:ANNOYED|角色名|原因]] / [[MOOD:ANGRY|角色名|原因]] / [[MOOD:CALM|角色名|原因]] / [[MOOD:CHEERFUL|角色名|原因]]",
    "  · 拂袖离场（仅在被严重惹毛、受够骚扰、或当场彻底谈崩不想再待在这里时才输出，绝不用于普通日程离开）：[[LEAVE_SCENE|角色名|12字以内原因]]",
    "  · 世界共同事实（仅当本轮发生了明确、公开且会被街坊/熟人传开的事——如立下具体约定、帮完大忙、公开拌嘴、闹出趣事或达成重要交易——才在末尾附一行；普通闲聊绝不输出）：[[WORLD_FACT|30字以内公开事实]]",
    "- 真实性格底线（绝不做无条件顺从的老好人，严禁言行不一）：",
    "  1) 同行：正在岗位工作且关系尚浅又没足够打动你的具体理由时，应婉拒或开条件（例如先帮忙干完活再说）并输出 FOLLOW:REFUSE；正在生气/不悦或临近休息时应拒绝同行；若今日事务已提前忙完、关系熟络有空、或被理由/诚意打动，可答应并输出 FOLLOW:ACCEPT。",
    hasAnyBusyActor || context.explicitIntent === "help_work"
      ? "  2) 帮忙：正在岗位工作时，只要对方不是正在惹你生气或极度可疑，通常可以接受帮忙一起把活提前干完并输出 WORK:HELP（台词里明确表现一起忙活收尾、终于轻松下来）；若生气不信任则输出 WORK:REFUSE。"
      : "",
    hasAnyUpsetActor || context.explicitIntent === "apologize"
      ? "  3) 生气与和好：当前正处于不悦或生气状态时，未消气前说话应带明显冷淡/戒备且不答应同行；只有对方态度真诚道歉或拿出诚意礼物真的让你消气了，才缓和态度并输出 MOOD:CALM。"
      : "  3) 冒犯与离场：面对明显无礼、羞辱、挑衅或恶意骚扰时，角色会真的不悦（MOOD:ANNOYED）或动真气（MOOD:ANGRY），严重时甚至直接结束谈话转身离开当前地点（同时输出 MOOD:ANGRY 与 LEAVE_SCENE）。",
    "  4) 言行绝对一致：台词里答应同行就必输出 FOLLOW:ACCEPT，答应一起干活收工就必输出 WORK:HELP，真动气就必输出 MOOD:ANGRY，真转身离开现场就必输出 LEAVE_SCENE，真原谅消气就必输出 MOOD:CALM。",
  ];

  return lines.filter(Boolean).join("\n");
}

export function formatWorkDecisionNoticeText(decision: DialogueWorkDecision): string {
  const name = decision.characterName;
  if (decision.action === "help") {
    const mins = decision.durationMinutes || 30;
    const jobPart = decision.jobLabel ? `「${decision.jobLabel}」` : "今日事务";
    return `你帮${name}理完了${jobPart}（+${mins}分钟），她现在空出时间了`;
  }
  const cleanReason = String(decision.reason || "").trim();
  return cleanReason
    ? `${name}婉拒了你的帮忙（${cleanReason}）`
    : `${name}婉拒了你的帮忙`;
}

export function formatMoodChangeNoticeText(change: DialogueMoodChange): string {
  const name = change.characterName;
  const cleanReason = String(change.reason || "").trim();
  const suffix = cleanReason ? `（${cleanReason}）` : "";
  if (change.mood === "angry") {
    return `${name}动了真气，暂时不想理你${suffix}`;
  }
  if (change.mood === "annoyed") {
    return `${name}看起来有些不悦${suffix}`;
  }
  if (change.mood === "calm") {
    return `${name}的脸色缓和下来了${suffix}`;
  }
  return `${name}的心情明显好了起来`;
}

export function formatSceneLeaveNoticeText(leave: DialogueSceneLeave): string {
  const name = leave.characterName;
  const destPart = leave.destinationName ? `，往【${leave.destinationName}】去了` : "";
  const cleanReason = String(leave.reason || "").trim();
  const suffix = cleanReason ? `（${cleanReason}）` : "";
  return `${name}拂袖离开了此处${destPart}${suffix}`;
}

export {
  deriveCharacterFamiliarityLabel,
  formatFollowDecisionNoticeText,
};
