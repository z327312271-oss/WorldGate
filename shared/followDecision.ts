/**
 * Pure, world-agnostic AI follow-invitation decision protocol.
 *
 * Mirroring eraTW's COMF351 (bring along) / ATTITUDE loop, characters evaluate
 * whether they are willing to accompany the player based on their live objective
 * state (familiarity, active job/duty, transit, sleep proximity, current party
 * cap) plus the player's natural-language reason or gift — emitting a hidden
 * end-of-reply marker parsed into real world-state transitions with zero extra
 * model calls and zero token leakage.
 */

export type DialogueFollowIntent = "invite" | "dismiss";

export type DialogueFollowDecisionAction = "accept" | "refuse" | "leave";

export interface DialogueFollowDecision {
  action: DialogueFollowDecisionAction;
  characterId?: string;
  characterName: string;
  reason?: string;
  /** True when the character agreed, but player already has max (3) companions. */
  blockedByFullParty?: boolean;
}

export interface DialogueFollowStageActorStatus {
  characterId: string;
  characterName: string;
  isFollowing: boolean;
  familiarityLabel: string;
  busyJobLabel?: string | null;
  inTransitLabel?: string | null;
  nearSleep?: boolean;
}

export interface DialogueFollowContext {
  explicitIntent?: DialogueFollowIntent;
  targetCharacterId?: string;
  targetCharacterName?: string;
  currentFollowingCount: number;
  maxFollowingCount: number;
  actors: DialogueFollowStageActorStatus[];
}

const FOLLOW_MARKER_INLINE_RE =
  /\[{1,2}\s*FOLLOW\s*[:：]\s*(ACCEPT|REFUSE|LEAVE)(?:\s*[|｜:：]\s*([^\]\n]*?))?\s*\]{1,2}/gi;

const PARTIAL_FOLLOW_TRAILING_RE =
  /(?:^|\r?\n)\s*\[{1,2}\s*(?:F(?:O(?:L(?:L(?:O(?:W(?:\s*[:：][^\]\n]*)?)?)?)?)?)?)?\s*\]?$/i;

function normalizeMatchKey(raw: string | null | undefined): string {
  return String(raw || "")
    .trim()
    .replace(/[\s·・\-—_*'"“”‘’「」『』（）()\[\]【】]+/g, "")
    .toLowerCase();
}

export function deriveCharacterFamiliarityLabel(params: {
  relationship?: string | null;
  relationshipValue?: number | null;
  memory?: string | null;
}): string {
  const relText = String(params.relationship || "").trim();
  const relVal = typeof params.relationshipValue === "number" && Number.isFinite(params.relationshipValue)
    ? params.relationshipValue
    : null;
  const memLen = String(params.memory || "").trim().length;

  if (
    (relVal !== null && relVal <= -20) ||
    /(?:敌对|讨厌|反感|厌恶|生气|恼火|愤怒|警惕|戒备|敌意|冲突)/.test(relText)
  ) {
    return "戒备/不悦";
  }
  if (
    (relVal !== null && relVal >= 70) ||
    /(?:恋人|爱人|挚友|亲近|亲密|信赖|信任|知己|死党|深厚|非常要好|倾心)/.test(relText)
  ) {
    return "亲近/信任";
  }
  if (
    (relVal !== null && relVal >= 35) ||
    /(?:熟络|熟人|熟悉|朋友|常客|聊得来|友善|好感|搭档|伙伴|关系不错|融洽|同行过)/.test(relText)
  ) {
    return "熟络";
  }
  if (/(?:陌生|初识|初次|刚认识|不熟|路人|刚见面)/.test(relText)) {
    return "初识（还不算熟）";
  }
  if (memLen >= 90) {
    return "有些交情";
  }
  return "初识（还不算熟）";
}

export function stripFollowDecisionMarkersForStream(rawText: string): string {
  if (!rawText) return "";
  return String(rawText)
    .replace(FOLLOW_MARKER_INLINE_RE, "")
    .replace(PARTIAL_FOLLOW_TRAILING_RE, "");
}

export function parseFollowDecisionMarkers(
  rawText: string,
  knownActors: ReadonlyArray<{ characterId?: string; id?: string; name: string }>,
  fallbackTarget?: { characterId?: string; characterName?: string } | null,
): {
  cleanedText: string;
  decisions: DialogueFollowDecision[];
} {
  const text = String(rawText || "");
  if (!text) return { cleanedText: "", decisions: [] };

  const resolveActor = (tokenRaw: string) => {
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
  };

  const decisions: DialogueFollowDecision[] = [];
  const seenKeys = new Set<string>();

  const cleanedText = text
    .replace(FOLLOW_MARKER_INLINE_RE, (_full, actionRaw: string, tailRaw?: string) => {
      const actionLower = String(actionRaw || "").trim().toLowerCase();
      const action: DialogueFollowDecisionAction | null =
        actionLower === "accept" || actionLower === "refuse" || actionLower === "leave"
          ? actionLower
          : null;
      if (!action) return "";

      const parts = String(tailRaw || "")
        .split(/[|｜]/)
        .map((part) => part.trim())
        .filter(Boolean);

      let matchedActor = parts[0] ? resolveActor(parts[0]) : null;
      let reason = "";
      if (matchedActor) {
        reason = parts.slice(1).join(" · ").trim().slice(0, 48);
      } else {
        // Fallback: if model omitted name and put reason directly (e.g. [[FOLLOW:REFUSE|正忙着]]),
        // resolve against fallback target or sole actor on stage.
        matchedActor =
          (fallbackTarget?.characterName ? resolveActor(fallbackTarget.characterName) : null) ||
          (fallbackTarget?.characterId ? resolveActor(fallbackTarget.characterId) : null) ||
          (knownActors.length === 1 ? knownActors[0] : null);
        reason = parts.join(" · ").trim().slice(0, 48);
      }

      const characterName =
        matchedActor?.name || fallbackTarget?.characterName || (parts[0] ? parts[0].slice(0, 24) : "");
      if (!characterName) return "";
      const characterId = matchedActor?.characterId || matchedActor?.id || fallbackTarget?.characterId;
      const dedupeKey = `${action}:${normalizeMatchKey(characterName)}`;
      if (!seenKeys.has(dedupeKey)) {
        seenKeys.add(dedupeKey);
        decisions.push({
          action,
          characterId,
          characterName,
          reason: reason || undefined,
        });
      }
      return "";
    })
    .replace(PARTIAL_FOLLOW_TRAILING_RE, "")
    .replace(/[ \t]+\r?\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { cleanedText, decisions };
}

export function buildFollowDecisionPromptBlock(
  context: DialogueFollowContext | null | undefined,
  defaultTargetName?: string,
): string {
  if (!context || !Array.isArray(context.actors) || context.actors.length === 0) {
    return "";
  }
  const targetName =
    String(context.targetCharacterName || defaultTargetName || context.actors[0]?.characterName || "").trim();
  const fullParty = context.currentFollowingCount >= context.maxFollowingCount;

  const actorStatusLines = context.actors.slice(0, 3).map((actor) => {
    const bits: string[] = [
      actor.isFollowing ? "当前正与你同行" : "当前未同行",
      `关系：${actor.familiarityLabel || "初识（还不算熟）"}`,
    ];
    if (actor.busyJobLabel) {
      bits.push(`正在岗位忙着「${actor.busyJobLabel}」`);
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
      ? `【本轮焦点动作：来访者正在正式邀请「${targetName}」同行（务必在台词后做出明确答应或婉拒裁决）】`
      : context.explicitIntent === "dismiss"
        ? `【本轮焦点动作：来访者正在向同行中的「${targetName}」道别暂别（务必自然道别并在末尾输出 LEAVE 标记）】`
        : "【同行意愿与自然裁决（仅在明确涉及“邀同行/一起走/分开不跟了”时使用）】：";

  const lines = [
    focusHeader,
    ...actorStatusLines,
    fullParty
      ? `- 注意：来访者身边目前已有 ${context.currentFollowingCount}/${context.maxFollowingCount} 位同行同伴（已满），未同行角色本轮不能再新增同行，若被邀请应自然婉拒（人太多了走不开）。`
      : "",
    context.explicitIntent
      ? "- 请先按角色性格自然写出本轮完整口上回复，然后在全部内容写完后的最后另起一行，单独输出一条隐藏结果标记（前后不要加引号或解释）："
      : "- 普通闲聊严禁输出任何 [[FOLLOW:...]] 标记！只有当来访者这一轮明确邀请在场角色同行/一起出门/跟你去某处，或明确提出让已同行同伴分开/不用跟着了，才在全部内容写完后的最后另起一行，单独输出以下隐藏结果标记之一（前后不要加引号或解释）：",
    "  · 答应同行：[[FOLLOW:ACCEPT|角色名]]",
    "  · 婉拒或暂不答应：[[FOLLOW:REFUSE|角色名|12字以内简短原因]]",
    "  · 已同行者道别分开：[[FOLLOW:LEAVE|角色名|暂别]]",
    "- 真实性格底线（不要做无条件顺从的老好人）：",
    "  1) 若未同行角色此刻正在岗位忙着正事且关系尚属初识，而对方没给出足够打动你的具体理由、相关要事或诚意礼物，通常应按性格自然婉拒或顺口开个条件（例如等忙完、帮忙理顺、或说清去做什么），输出 REFUSE；",
    "  2) 若关系已经熟络/亲近且有空，或对方给出了真正打动角色的具体理由/关联正事/诚意，可欣然或斟酌后答应，输出 ACCEPT；",
    "  3) 若对方已接近休息时间或同行人数已满，应婉拒并输出 REFUSE；",
    "  4) 严禁言行不一：台词里答应一起走就输出 ACCEPT，台词里推辞/开条件/说现在走不开就输出 REFUSE，绝不能嘴上拒绝却给 ACCEPT，或嘴上答应却忘写标记。",
  ];

  return lines.filter(Boolean).join("\n");
}

export function formatFollowDecisionNoticeText(decision: DialogueFollowDecision): string {
  const name = decision.characterName;
  if (decision.action === "accept") {
    if (decision.blockedByFullParty) {
      return `${name}愿意同行，但目前同行同伴已满 3 人，请先让一位暂别`;
    }
    return `${name}答应了你的邀请，开始与你同行`;
  }
  if (decision.action === "leave") {
    return `${name}向你道别，结束了同行`;
  }
  const cleanReason = String(decision.reason || "").trim();
  return cleanReason
    ? `${name}婉拒了同行邀请（${cleanReason}）`
    : `${name}婉拒了同行邀请`;
}
