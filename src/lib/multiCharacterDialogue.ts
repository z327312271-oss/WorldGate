import {
  hasExplicitSpeechQuotesInLines,
  hasNarrationCue,
  hasQuotedSpeechCue,
  isQuotedSpeechLine,
  looksLikePureSceneNarration,
  splitMixedActionAndSpeechLine,
} from "../../shared/dialogueSpeechCue";
import type {
  SceneEventBeat,
  SceneEventParticipant,
  SceneMapEdge,
  SceneSnapshot,
  WorldCharacterState,
} from "../types/game";
import {
  getCharacterActiveRoutineStatus,
  getCharacterScheduleDialogueGuidance,
} from "./characterMovement";
import { isFollowingPlayer } from "./worldCharacters";
import { stripStageHarnessMarkersForStream } from "../../shared/stageDirectorHarness";
import { normalizeCharacterPortraitMood } from "../../shared/characterPortraitLibrary";

export interface LiveMultiSpeakerGroup {
  kind?: "speaker" | "time_pass" | "narration";
  speakerName: string;
  mood?: string;
  lines: string[];
  timeLabel?: string;
}

const LIVE_TIME_PASS_INLINE_RE =
  /\[{1,2}\s*TIME[_\s-]?PASS(?:\s*[:：]\s*[^\]\n]{0,24})?\s*\]{1,2}/gi;
const LIVE_TIME_PASS_LINE_RE =
  /^(?:[-—─=*·\s]*)?\[{1,2}\s*TIME[_\s-]?PASS(?:\s*[:：]\s*[^\]\n]{0,24})?\s*\]{1,2}(?:[-—─=*·\s]*)$/i;
const PARTIAL_TIME_PASS_PREFIX_RE =
  /^(?:[-—─=*·\s]*)?\[{1,2}\s*(?:T(?:I(?:M(?:E(?:[_\s-]?(?:P(?:A(?:S(?:S(?:\s*[:：][^\]\n]*)?)?)?)?)?)?)?)?)?)?\s*\]?$/i;

export function hasStreamedTimePassMarker(rawText: string): boolean {
  const normalized = String(rawText || "").replace(LIVE_TIME_PASS_INLINE_RE, "\n[[TIME_PASS]]\n");
  return normalized.split(/\r?\n/).some((line) => LIVE_TIME_PASS_LINE_RE.test(line.trim()));
}

function normalizeNameKey(raw: string | null | undefined): string {
  return String(raw || "")
    .trim()
    .replace(/[\s·・\-—_*'"“”‘’「」『』（）()\[\]【】]+/g, "")
    .toLowerCase();
}

export function resolveKnownSpeakerName(
  tokenRaw: string,
  knownSpeakerNames: readonly string[],
): string | null {
  const token = String(tokenRaw || "").trim();
  if (!token) return null;
  const key = normalizeNameKey(token);
  if (!key) return null;
  const exact = knownSpeakerNames.find((name) => normalizeNameKey(name) === key);
  if (exact) return exact;
  if (key.length >= 2) {
    const fuzzy = knownSpeakerNames.filter((name) => {
      const nameKey = normalizeNameKey(name);
      return Boolean(nameKey && (nameKey.endsWith(key) || nameKey.includes(key) || key.includes(nameKey)));
    });
    if (fuzzy.length === 1) return fuzzy[0];
  }
  return null;
}

/**
 * Parses in-flight SSE native chat text into live speaker-switched groups so
 * multi-character banter displays real speaker names & mood tags while streaming.
 */
export function parseLiveMultiSpeakerStream(
  rawText: string,
  defaultSpeakerName: string,
  knownSpeakerNames: readonly string[] = [],
  timePassLabel?: string,
): LiveMultiSpeakerGroup[] {
  const cleaned = stripStageHarnessMarkersForStream(
    String(rawText || "")
      .replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "")
      .replace(/^```[a-zA-Z0-9_-]*\s*\r?\n?/gm, "")
      .replace(/\r?\n?```\s*$/gm, "")
      .replace(LIVE_TIME_PASS_INLINE_RE, "\n[[TIME_PASS]]\n"),
  );
  if (!cleaned.trim()) return [];

  const speakerPool = Array.from(
    new Set([defaultSpeakerName, ...knownSpeakerNames].map((n) => String(n || "").trim()).filter(Boolean)),
  );
  const lines = cleaned.split(/\r?\n/);
  const turnUsesExplicitSpeechQuotes = hasExplicitSpeechQuotesInLines(lines);
  const groups: LiveMultiSpeakerGroup[] = [];
  let currentSpeaker = defaultSpeakerName || speakerPool[0] || "对方";
  let currentMood: string | undefined;

  const pushNarrationLine = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const prev = groups[groups.length - 1];
    if (prev && prev.kind === "narration") {
      prev.lines.push(trimmed);
    } else {
      groups.push({
        kind: "narration",
        speakerName: "",
        lines: [trimmed],
      });
    }
  };

  const pushLine = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const prev = groups[groups.length - 1];
    if (prev && prev.kind !== "time_pass" && prev.kind !== "narration" && prev.speakerName === currentSpeaker) {
      prev.lines.push(trimmed);
      if (currentMood) prev.mood = currentMood;
    } else {
      groups.push({
        kind: "speaker",
        speakerName: currentSpeaker,
        mood: currentMood,
        lines: [trimmed],
      });
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    let line = lines[i].trim();
    if (!line || /^[-*_—=]{3,}$/.test(line)) continue;

    // Detect single-call [[TIME_PASS]] divider line without leaking raw token
    if (LIVE_TIME_PASS_LINE_RE.test(line)) {
      if (!groups.some((item) => item.kind === "time_pass")) {
        groups.push({
          kind: "time_pass",
          speakerName: "",
          lines: [],
          timeLabel: timePassLabel || "片刻之后",
        });
      }
      continue;
    }

    // Hide trailing incomplete [[TIME_PASS or [角色名... bracket tag while mid-stream
    if (
      i === lines.length - 1 &&
      (/^[\[【][^\]】]*$/.test(line) || PARTIAL_TIME_PASS_PREFIX_RE.test(line))
    ) {
      continue;
    }

    const consumeLeadingBrackets = (rawLine: string) => {
      let restLine = rawLine;
      let guard = 0;
      while (guard < 3) {
        guard += 1;
        const bracketMatch = restLine.match(/^[\[【]([^\[\]【】\n]{1,40})[\]】]\s*(.*)$/);
        if (!bracketMatch) break;
        const inner = bracketMatch[1].trim();
        const rest = bracketMatch[2].trim();
        const split = inner.match(/^([^|｜/·:：]+?)\s*[|｜/·:：]\s*(.+)$/);
        if (split) {
          const matched = resolveKnownSpeakerName(split[1], speakerPool);
          if (matched) {
            currentSpeaker = matched;
          }
          const moodText = split[2].trim().slice(0, 12);
          currentMood = moodText || undefined;
        } else {
          const matched = resolveKnownSpeakerName(inner, speakerPool);
          if (matched) {
            currentSpeaker = matched;
            currentMood = undefined;
          } else if (inner.length <= 12) {
            currentMood = inner;
          }
        }
        restLine = rest;
        if (!restLine) break;
      }
      return restLine;
    };

    // Consume leading [角色名|表情词] / [角色名] / [表情词] tags
    line = consumeLeadingBrackets(line);
    if (!line) continue;

    // Check explicit "角色名：..." or "**角色名**：..." speaker prefix
    let hadExplicitSpeakerPrefix = false;
    const prefixMatch = line.match(/^(?:\*{1,2})?([^：「『“"\[\]（）()\s*]{1,16})(?:\*{1,2})?\s*[:：]\s*(.*)$/);
    if (prefixMatch) {
      const matched = resolveKnownSpeakerName(prefixMatch[1], speakerPool);
      if (matched) {
        currentSpeaker = matched;
        hadExplicitSpeakerPrefix = true;
        line = consumeLeadingBrackets(prefixMatch[2].trim());
      }
    }
    if (!line) continue;

    if (
      turnUsesExplicitSpeechQuotes &&
      !hadExplicitSpeakerPrefix &&
      !isQuotedSpeechLine(line) &&
      !splitMixedActionAndSpeechLine(line, () => false)
    ) {
      const pseudoParticipants: SceneEventParticipant[] = speakerPool.map((name, idx) => ({
        id: `p_${idx}`,
        kind: "character",
        name,
        stageSlot: "center",
      }));
      const actionCheck = detectLiveActionLine(line, pseudoParticipants, currentSpeaker, {
        allowSubjectlessAction: true,
        turnUsesExplicitSpeechQuotes: true,
      });
      if (!actionCheck.isAction) {
        pushNarrationLine(line);
        continue;
      }
    }

    pushLine(line);
  }

  return groups;
}

/**
 * Builds rich multi-character schedule, companion, and mid-chat arrival guidance
 * injected into <stage> so co-present characters naturally chime in and react.
 */
export function buildMultiCharacterScheduleGuidance(params: {
  participants: readonly SceneEventParticipant[];
  primaryCharacterId?: string | null;
  worldCharacters: Record<string, WorldCharacterState>;
  totalMinutes: number;
  sceneMapEdges: SceneMapEdge[];
  scenesById: Record<string, SceneSnapshot>;
  justArrivedCharacterIds?: readonly string[];
}): string {
  const charParticipants = (params.participants || []).filter(
    (p) => p && p.kind === "character",
  );
  if (!charParticipants.length) return "";

  const arrivedSet = new Set((params.justArrivedCharacterIds || []).filter(Boolean));
  const resolveChar = (participant: SceneEventParticipant): WorldCharacterState | null => {
    if (participant.characterId && params.worldCharacters[participant.characterId]) {
      return params.worldCharacters[participant.characterId];
    }
    return (
      Object.values(params.worldCharacters).find((c) => c.name === participant.name) || null
    );
  };

  const primaryParticipant =
    (params.primaryCharacterId
      ? charParticipants.find(
          (p) => p.characterId === params.primaryCharacterId || p.id === params.primaryCharacterId,
        )
      : null) || charParticipants[0];
  const primaryChar = primaryParticipant ? resolveChar(primaryParticipant) : null;

  const lines: string[] = [];
  if (primaryChar) {
    const primaryGuidance = getCharacterScheduleDialogueGuidance({
      character: primaryChar,
      totalMinutes: params.totalMinutes,
      sceneMapEdges: params.sceneMapEdges,
      scenesById: params.scenesById,
    });
    if (primaryGuidance) {
      lines.push(primaryGuidance);
    }
  }

  const coCharacters: WorldCharacterState[] = [];
  const broughtByPlayerNames: string[] = [];
  if (primaryChar && isFollowingPlayer(primaryChar)) {
    broughtByPlayerNames.push(primaryChar.name);
  }
  for (const participant of charParticipants) {
    if (participant.id === primaryParticipant?.id) continue;
    const ch = resolveChar(participant);
    if (!ch) continue;
    coCharacters.push(ch);

    const isJustArrived = arrivedSet.has(ch.id) || (participant.characterId ? arrivedSet.has(participant.characterId) : false);
    if (isJustArrived) {
      lines.push(
        `刚刚来到此地：${ch.name}刚顺路来到这里、听见了你们的谈话，适合自然打个招呼或顺口插一两句。`,
      );
      continue;
    }
    if (isFollowingPlayer(ch)) {
      broughtByPlayerNames.push(ch.name);
      lines.push(
        `同行带来的人：来访者刚刚带着「${ch.name}」一同来到此处，「${ch.name}」正站在来访者身旁，${primaryChar ? `「${primaryChar.name}」` : "在场的人"}一眼就能看见她是被带来同行的；来访者若提起「带人来了 / 身旁这位」，指的就是「${ch.name}」。`,
      );
      continue;
    }
    const status = getCharacterActiveRoutineStatus(ch, params.totalMinutes, params.scenesById);
    if (status.activeJob?.atWorkplace) {
      lines.push(
        `同场在场：${ch.name}也在现场（正忙着「${status.activeJob.activity}」），听得见你们聊的内容。`,
      );
    } else if (status.isInTransit && status.destinationName) {
      lines.push(
        `同场路过：${ch.name}正路过这里（准备去「${status.destinationName}」），顺耳听见了你们的谈话。`,
      );
    } else {
      lines.push(`同场在场：${ch.name}也在旁边听着你们的谈话。`);
    }
  }
  if (primaryChar && isFollowingPlayer(primaryChar)) {
    if (coCharacters.length > 0) {
      lines.unshift(
        `同行带来的人：来访者正带着「${primaryChar.name}」一同来到此处，此刻面对在场的${coCharacters.map((c) => `「${c.name}」`).join("、")}。`,
      );
    } else {
      lines.unshift(
        `随行同行：${primaryChar.name}此刻正陪着来访者一同来到当前场景，并非正在自己日常岗位上干活。`,
      );
    }
  }

  // Check if primary and any co-speaker are known companions / mutual acquaintances
  if (primaryChar && coCharacters.length > 0) {
    const primaryCompanionIds = new Set(primaryChar.routineProfile?.companionCharacterIds || []);
    const primaryBlob = `${primaryChar.characterSetting || ""} ${primaryChar.dossierNotes || ""}`;
    const familiarCoNames = coCharacters
      .filter((co) => {
        const coCompanionIds = new Set(co.routineProfile?.companionCharacterIds || []);
        const coBlob = `${co.characterSetting || ""} ${co.dossierNotes || ""}`;
        const mentionsEachOther =
          (co.name.length >= 2 && primaryBlob.includes(co.name)) ||
          (primaryChar.name.length >= 2 && coBlob.includes(primaryChar.name));
        return (
          primaryCompanionIds.has(co.id) ||
          coCompanionIds.has(primaryChar.id) ||
          mentionsEachOther ||
          Boolean(primaryChar.homeSceneId && primaryChar.homeSceneId === co.homeSceneId)
        );
      })
      .map((co) => co.name);
    if (familiarCoNames.length > 0) {
      lines.push(
        `角色熟识：${primaryChar.name}与${familiarCoNames.join("、")}彼此熟识，聊天时可以自然互相接茬、打趣或附和，不要各说各的。`,
      );
    }
  }

  return lines.join(" ").slice(0, 680);
}

/**
 * Pure diff computing which characters newly entered or departed the current scene
 * while a dialogue conversation is already open (max 3 character speakers).
 */
export function computeMidChatParticipantSync(params: {
  currentParticipants: readonly SceneEventParticipant[];
  presentCharacterIds: readonly string[];
  followingCharacterIds: readonly string[];
  maxCharacters?: number;
}): {
  addedCharacterIds: string[];
  removedParticipantIds: string[];
} {
  const maxChars = Math.max(1, params.maxCharacters ?? 3);
  const currentChars = params.currentParticipants.filter((p) => p.kind === "character");
  if (!currentChars.length) {
    return { addedCharacterIds: [], removedParticipantIds: [] };
  }

  const anchorParticipantId = currentChars[0].id;
  const presentSet = new Set(params.presentCharacterIds.filter(Boolean));
  const followingSet = new Set(params.followingCharacterIds.filter(Boolean));
  const activeCharIds = new Set<string>([...presentSet, ...followingSet]);

  // 1) Identify non-anchor extra speakers who left the scene and are not following the player
  const removedParticipantIds: string[] = [];
  const remainingCharIds = new Set<string>();
  for (const participant of currentChars) {
    const cid = participant.characterId || "";
    if (
      participant.id !== anchorParticipantId &&
      cid &&
      !activeCharIds.has(cid)
    ) {
      removedParticipantIds.push(participant.id);
    } else if (cid) {
      remainingCharIds.add(cid);
    }
  }

  // 2) Identify newly arrived / newly following characters up to remaining capacity
  const remainingCount = currentChars.length - removedParticipantIds.length;
  const openSlots = Math.max(0, maxChars - remainingCount);
  if (openSlots <= 0) {
    return { addedCharacterIds: [], removedParticipantIds };
  }

  // Prioritize following companions first, then other newly present characters
  const orderedCandidates = Array.from(
    new Set([...params.followingCharacterIds, ...params.presentCharacterIds].filter(Boolean)),
  );
  const addedCharacterIds: string[] = [];
  for (const cid of orderedCandidates) {
    if (remainingCharIds.has(cid)) continue;
    addedCharacterIds.push(cid);
    remainingCharIds.add(cid);
    if (addedCharacterIds.length >= openSlots) break;
  }

  return { addedCharacterIds, removedParticipantIds };
}

export interface LiveStreamBeatsParams {
  rawText: string;
  participants: readonly SceneEventParticipant[];
  defaultParticipantId?: string | null;
  turnIdPrefix: string;
  timePassLabel?: string;
  previouslyExitedParticipantIds?: ReadonlySet<string>;
}

export interface LiveStreamPendingTail {
  kind: "speech" | "action" | "narration";
  speakerId?: string;
  speakerName?: string;
  text: string;
}

export interface LiveStreamBeatsResult {
  beats: SceneEventBeat[];
  hasPendingTailText: boolean;
  pendingTail?: LiveStreamPendingTail | null;
}

function findBaseParticipantPortraitOption(
  options: NonNullable<SceneEventParticipant["portraitOptions"]>,
) {
  return (
    options.find((opt) => String(opt?.id || "").startsWith("portrait_reference_")) ||
    options.find((opt) => normalizeCharacterPortraitMood(opt?.mood || opt?.label) === "平静") ||
    options.find((opt) => String(opt?.mood || opt?.label || "").trim() === "平静") ||
    null
  );
}

function matchParticipantPortraitOption(
  options: NonNullable<SceneEventParticipant["portraitOptions"]>,
  tokenRaw: string,
) {
  const token = String(tokenRaw || "").trim();
  if (!token) return null;
  const lower = token.toLowerCase();
  const canonical = normalizeCharacterPortraitMood(token);
  return (
    options.find((opt) => String(opt?.id || "").trim() === token) ||
    options.find((opt) =>
      [opt?.mood, opt?.label].some(
        (v) => String(v || "").trim().toLowerCase() === lower,
      ),
    ) ||
    (canonical
      ? options.find((opt) =>
          [opt?.mood, opt?.label].some(
            (v) => normalizeCharacterPortraitMood(v) === canonical,
          ),
        )
      : null) ||
    options.find((opt) =>
      [opt?.mood, opt?.label, opt?.note].some((v) =>
        String(v || "").trim().toLowerCase().includes(lower),
      ),
    ) ||
    null
  );
}

function resolveParticipantPortraitForLiveMood(
  participant: SceneEventParticipant | null,
  rawMood: string,
): { portraitVariantId?: string; portraitMood?: string } | null {
  const raw = String(rawMood || "").trim().slice(0, 48);
  if (!raw) return null;
  const options = Array.isArray(participant?.portraitOptions)
    ? participant.portraitOptions
    : [];
  const baseOption = findBaseParticipantPortraitOption(options);

  // Support explicit `[情绪|姿态]` dual-portrait cues (e.g. `嫌弃|叉腰`, `开心|雀跃`, `平静|常规`)
  const cueParts = raw
    .split(/[|｜/·:：]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (cueParts.length >= 2) {
    const moodToken = cueParts[0];
    const poseToken = cueParts[1];
    const wantsBase = /(常规|站姿|普通|默认|收回|放松|base|normal)/i.test(poseToken);
    const poseMatched = wantsBase
      ? baseOption
      : matchParticipantPortraitOption(options, poseToken) ||
        matchParticipantPortraitOption(options, moodToken) ||
        baseOption;
    return {
      portraitVariantId: String(poseMatched?.id || "").trim() || undefined,
      portraitMood: moodToken || undefined,
    };
  }

  const token = raw.slice(0, 32);
  const matched = matchParticipantPortraitOption(options, token);
  if (matched) {
    return {
      portraitVariantId: String(matched.id || "").trim() || undefined,
      portraitMood: token || String(matched.mood || matched.label || "").trim() || undefined,
    };
  }
  const canonical = normalizeCharacterPortraitMood(token);
  return {
    portraitVariantId: String(baseOption?.id || "").trim() || undefined,
    portraitMood: token || canonical || undefined,
  };
}

function buildLiveParticipantNameTokens(nameRaw?: string): string[] {
  const cleanName = String(nameRaw || "").trim();
  if (!cleanName) return [];
  const tokens = new Set<string>([cleanName]);
  for (const seg of cleanName
    .split(/[·・\s\-—_]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2)) {
    tokens.add(seg);
  }
  if (/^[\u4e00-\u9fff]{4,}$/.test(cleanName)) {
    tokens.add(cleanName.slice(-2));
    if (cleanName.length >= 5) tokens.add(cleanName.slice(-3));
  }
  return Array.from(tokens);
}

function detectLiveActionLine(
  text: string,
  participants: readonly SceneEventParticipant[],
  speakerName?: string,
  options?: { allowSubjectlessAction?: boolean; turnUsesExplicitSpeechQuotes?: boolean },
): { isAction: boolean; matchedActor?: SceneEventParticipant } {
  const trimmed = text.trim();
  if (!trimmed) return { isAction: false };
  if (/^[（(].+[）)]$/.test(trimmed) || /^\*[^*]+\*$/.test(trimmed)) {
    return { isAction: true };
  }
  if (options?.allowSubjectlessAction && looksLikePureSceneNarration(trimmed)) {
    return { isAction: false };
  }
  if (options?.allowSubjectlessAction && hasNarrationCue(trimmed)) return { isAction: true };
  if (/^(?:我|咱|人家|嗯|啊|哎|唉|哦|唔|哈|嘿|喂|诶|那个|话说|对了|行吧|好啊|算了|别|快|等|你)/.test(trimmed)) {
    return { isAction: false };
  }
  if (/[？?！!]$/.test(trimmed)) {
    return { isAction: false };
  }
  if (/^(?:她|他|它|对方|两人|两个人|二人|三人|几人|大家|众人)(?![，、！？：,.!?:])/.test(trimmed)) {
    return { isAction: true };
  }
  if (/^(?:片刻后|过了(?:一?会儿|片刻)|话音(?:刚落|未落)|空气里|四周|屋里|厅里)/.test(trimmed)) {
    return { isAction: true };
  }
  const strippedPositionPrefix = trimmed.replace(
    /^(?:一旁|旁边|身旁|面前|身后|脚边|门口|台阶旁|对面)的?/,
    "",
  );
  const hasPositionPrefix =
    strippedPositionPrefix !== trimmed && strippedPositionPrefix.length >= 2;
  const charActors = participants.filter((p) => p.kind === "character");
  for (const actor of charActors) {
    const tokens = buildLiveParticipantNameTokens(actor.name);
    const hit = tokens.some((token) => {
      const probe = hasPositionPrefix ? strippedPositionPrefix : trimmed;
      if (!probe.startsWith(token) || probe.length <= token.length + 1) return false;
      const nextChar = probe[token.length];
      return !/[，、！？：,.!?:「『“"]/.test(nextChar);
    });
    if (hit) return { isAction: true, matchedActor: actor };
  }
  if (hasPositionPrefix && /^(?:她|他|它|那人|那位|有人)/.test(strippedPositionPrefix)) {
    return { isAction: true };
  }
  const fallbackTokens = buildLiveParticipantNameTokens(speakerName);
  const fallbackProbe = hasPositionPrefix ? strippedPositionPrefix : trimmed;
  const fallbackHit = fallbackTokens.some((token) => {
    if (!fallbackProbe.startsWith(token) || fallbackProbe.length <= token.length + 1) return false;
    const nextChar = fallbackProbe[token.length];
    return !/[，、！？：,.!?:「『“"]/.test(nextChar);
  });
  if (fallbackHit) return { isAction: true };

  if (options?.allowSubjectlessAction) {
    const looksLikeSpokenLine =
      /(?:^|[，、；：\s])(?:我|咱|咱们|人家|本小姐|本大爷|在下|老夫)(?![们]?的)/.test(trimmed) ||
      /^(?:请|谢|对不起|抱歉|才不是|哪有|什么|怎么|为什么|不会吧|真的吗|没关系|不要|不行|当然|其实|不过|但是|只是|如果|要是)/.test(
        trimmed,
      ) ||
      /(?:吗|吧|呢|啊|呀|哦|嘛|哈|呐|咧|嘞)[。…]*$/.test(trimmed);
    if (!looksLikeSpokenLine) {
      const startsWithStagePropOrBody =
        /^(?:[\u4e00-\u9fff](?:手里|手中|指间)的|身侧|身边|手里|手中|指间|脚边|桌边|桌上|台面上|柜台上|胸前|背后|头顶|肩上|腰间|袖中|耳畔|怀里|两条尾巴|尾巴|目光|视线|眼神|眉头|眉梢|嘴角|指尖|手指|手腕|双手|眼睛|眼皮|神色|表情|面具|纸页|笔尖|茶杯|扇子)/.test(
          trimmed,
        );
      const startsWithSubjectlessActionVerb =
        /^(?:偏了偏|歪了歪|点了点|摇了摇|顿了顿|愣了愣|沉默了|停顿|沉吟|轻叹|叹了口气|抬起|抬头|抬眼|低头|垂眼|转头|回头|转身|侧身|凑近|退开|伸手|抬手|摆手|挥手|耸了耸|眯起|眨了眨|笑眯眯地|面无表情地|慢吞吞地|不动声色地|轻轻|缓缓|微微|顺手|随手|伸出|收回|放下|搁下|合上|翻开|抱起|端起|抿了一口)/.test(
          trimmed,
        );
      if (startsWithStagePropOrBody || startsWithSubjectlessActionVerb) {
        return { isAction: true };
      }
      if (
        options.turnUsesExplicitSpeechQuotes &&
        trimmed.length >= 8 &&
        (/[她他它]/.test(trimmed) ||
          /(?:晃了|晃动|转了|偏了|歪了|顿了|眨了|眯起|敲了|叩了|拍了|搁下|放下|推过|推了|拉了|拽了|合上|翻开|握紧|捏着|勾了|拨正|扶正|挪了|蹭了|缩回|探头|凑近|退开|让了|扫了|盯着|望着|瞥了|斜睨|瞄了|摆手|挥手|点头|摇头|叹气|视线|目光|眼神|眉头|嘴角|指尖|尾巴|面具|脚步|身影|神色|语气|磕碰声)/.test(
            trimmed,
          ))
      ) {
        return { isAction: true };
      }
    }
  }

  return { isAction: false };
}

/**
 * Converts in-flight SSE text into completed SceneEventBeats (only lines terminated
 * by a newline) with resolved speakerId, portraitVariantId/portraitMood, and
 * stageDirections so Beat 1 starts playing immediately with full portrait diffs
 * while subsequent lines quietly queue behind it.
 */
export function parseLiveStreamCompletedBeats(
  params: LiveStreamBeatsParams,
): LiveStreamBeatsResult {
  const {
    rawText,
    participants,
    defaultParticipantId,
    turnIdPrefix,
    timePassLabel,
    previouslyExitedParticipantIds,
  } = params;
  const normalizedRaw = String(rawText || "")
    .replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "")
    .replace(/^```[a-zA-Z0-9_-]*\s*\r?\n?/gm, "")
    .replace(/\r?\n?```\s*$/gm, "")
    .replace(LIVE_TIME_PASS_INLINE_RE, "\n[[TIME_PASS]]\n");
  if (!normalizedRaw.trim()) {
    return { beats: [], hasPendingTailText: false, pendingTail: null };
  }

  const endsWithNewline = /\r?\n\s*$/.test(normalizedRaw);
  const rawPreSplit = normalizedRaw.split(/\r?\n/);
  const pendingTailLine = endsWithNewline ? "" : (rawPreSplit.pop() || "");
  const cleanedCompleted = stripStageHarnessMarkersForStream(rawPreSplit.join("\n"));
  const cleanedTail = stripStageHarnessMarkersForStream(pendingTailLine).trim();
  const hasPendingTailText = Boolean(
    cleanedTail &&
      !/^[\[【<]/.test(cleanedTail) &&
      !PARTIAL_TIME_PASS_PREFIX_RE.test(cleanedTail),
  );
  const rawSplitLines = cleanedCompleted.trim() ? cleanedCompleted.split(/\r?\n/) : [];
  const turnUsesExplicitSpeechQuotes =
    hasExplicitSpeechQuotesInLines(rawSplitLines) || /[「『“"]/.test(cleanedTail);

  const charParticipants = participants.filter((p) => p.kind === "character");
  const defaultSpeaker =
    (defaultParticipantId
      ? charParticipants.find((p) => p.id === defaultParticipantId) || null
      : null) ||
    charParticipants.find((p) => !previouslyExitedParticipantIds?.has(p.id)) ||
    charParticipants[0] ||
    participants[0] ||
    null;

  const speakerNames = charParticipants.map((p) => p.name).filter(Boolean);
  const resolveActor = (tokenRaw: string): SceneEventParticipant | null => {
    const matchedName = resolveKnownSpeakerName(tokenRaw, speakerNames);
    if (matchedName) {
      return charParticipants.find((p) => p.name === matchedName) || null;
    }
    const token = String(tokenRaw || "").trim();
    if (!token) return null;
    return (
      charParticipants.find(
        (p) => p.id === token || p.characterId === token,
      ) || null
    );
  };

  let currentSpeaker: SceneEventParticipant | null = defaultSpeaker;
  const moodByParticipantId = new Map<
    string,
    { portraitVariantId?: string; portraitMood?: string }
  >();
  const pendingMoodByParticipantId = new Map<
    string,
    { portraitVariantId?: string; portraitMood?: string }
  >();

  for (const participant of charParticipants) {
    if (participant.portraitVariantId || participant.portraitMood) {
      moodByParticipantId.set(participant.id, {
        portraitVariantId: participant.portraitVariantId,
        portraitMood: participant.portraitMood,
      });
    }
  }

  const applyTag = (rawTag: string) => {
    const inner = String(rawTag || "").trim();
    if (!inner) return;
    const parts = inner
      .split(/[|｜/·:：]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      const matchedActor = resolveActor(parts[0]);
      if (matchedActor) {
        currentSpeaker = matchedActor;
        const cue = parts.slice(1).join("|");
        if (cue) {
          const resolved = resolveParticipantPortraitForLiveMood(currentSpeaker, cue);
          if (resolved) {
            moodByParticipantId.set(currentSpeaker.id, resolved);
            pendingMoodByParticipantId.set(currentSpeaker.id, resolved);
          }
        }
        return;
      }
      if (currentSpeaker) {
        const resolved = resolveParticipantPortraitForLiveMood(currentSpeaker, parts.join("|"));
        if (resolved) {
          moodByParticipantId.set(currentSpeaker.id, resolved);
          pendingMoodByParticipantId.set(currentSpeaker.id, resolved);
        }
      }
      return;
    }
    const matchedActor = resolveActor(inner);
    if (matchedActor) {
      currentSpeaker = matchedActor;
      return;
    }
    if (currentSpeaker) {
      const resolved = resolveParticipantPortraitForLiveMood(currentSpeaker, inner);
      if (resolved) {
        moodByParticipantId.set(currentSpeaker.id, resolved);
        pendingMoodByParticipantId.set(currentSpeaker.id, resolved);
      }
    }
  };

  const beats: SceneEventBeat[] = [];
  let emittedTimePass = false;

  const pushBeat = (kind: "speech" | "action" | "narration", textRaw: string) => {
    if (kind === "narration") {
      const text = String(textRaw || "")
        .trim()
        .replace(/^[（(*]+\s*/, "")
        .replace(/\s*[）)*]+$/, "")
        .trim();
      if (!text) return;
      const stageDirections = participants.map((participant) => {
        if (previouslyExitedParticipantIds?.has(participant.id)) {
          return {
            participantId: participant.id,
            state: "exited" as const,
            slot: participant.stageSlot,
            distance: "medium" as const,
            motion: "none" as const,
            focus: false,
          };
        }
        const cached = moodByParticipantId.get(participant.id);
        return {
          participantId: participant.id,
          state: participant.kind === "character" ? ("normal" as const) : ("hidden" as const),
          slot: participant.stageSlot,
          distance: "medium" as const,
          motion: "none" as const,
          focus: false,
          portraitVariantId: cached?.portraitVariantId,
          portraitMood: cached?.portraitMood,
        };
      });
      beats.push({
        id: `${turnIdPrefix}_b_${beats.length}`,
        kind: "narration",
        speakerId: undefined,
        actorId: undefined,
        text,
        stageDirections,
        preRevealed: false,
      });
      return;
    }

    const speaker = currentSpeaker || defaultSpeaker;
    let text = String(textRaw || "").trim();
    if (kind === "speech") {
      text = text.replace(/^[「『“"]\s*/, "").replace(/\s*[」』”"]$/, "").trim();
    } else {
      text = text.replace(/^[（(*]+\s*/, "").replace(/\s*[）)*]+$/, "").trim();
    }
    if (!text) return;

    const portrait = speaker
      ? pendingMoodByParticipantId.get(speaker.id) ||
        moodByParticipantId.get(speaker.id)
      : undefined;
    if (speaker) pendingMoodByParticipantId.delete(speaker.id);

    const activeParticipantId = speaker?.id;
    const stageDirections = participants.map((participant) => {
      if (previouslyExitedParticipantIds?.has(participant.id)) {
        return {
          participantId: participant.id,
          state: "exited" as const,
          slot: participant.stageSlot,
          distance: "medium" as const,
          motion: "none" as const,
          focus: false,
        };
      }
      const isActive = Boolean(activeParticipantId && participant.id === activeParticipantId);
      const cached = moodByParticipantId.get(participant.id);
      return {
        participantId: participant.id,
        state: isActive
          ? ("active" as const)
          : participant.kind === "character"
            ? ("dimmed" as const)
            : ("hidden" as const),
        slot: participant.stageSlot,
        distance: "medium" as const,
        motion: "none" as const,
        focus: isActive,
        portraitVariantId: isActive
          ? portrait?.portraitVariantId || cached?.portraitVariantId
          : cached?.portraitVariantId,
        portraitMood: isActive
          ? portrait?.portraitMood || cached?.portraitMood
          : cached?.portraitMood,
      };
    });

    beats.push({
      id: `${turnIdPrefix}_b_${beats.length}`,
      kind,
      speakerId:
        kind === "speech" && speaker?.kind === "character" ? speaker.id : undefined,
      actorId: kind === "action" ? speaker?.id : undefined,
      text,
      portraitVariantId: portrait?.portraitVariantId,
      portraitMood: portrait?.portraitMood,
      stageDirections,
      preRevealed: false,
    });
  };

  for (const rawLine of rawSplitLines) {
    let line = rawLine.trim();
    if (!line || /^[-*_—=]{3,}$/.test(line)) continue;

    if (LIVE_TIME_PASS_LINE_RE.test(line)) {
      if (!emittedTimePass) {
        emittedTimePass = true;
        const label = timePassLabel || "片刻之后";
        beats.push({
          id: `${turnIdPrefix}_b_${beats.length}`,
          kind: "narration",
          text: label,
          timeDividerLabel: label,
          preRevealed: true,
          stageDirections: participants.map((participant) => ({
            participantId: participant.id,
            state: previouslyExitedParticipantIds?.has(participant.id)
              ? ("exited" as const)
              : participant.kind === "character"
                ? ("normal" as const)
                : ("hidden" as const),
            slot: participant.stageSlot,
            distance: "medium" as const,
            motion: "none" as const,
            focus: false,
          })),
        });
      }
      continue;
    }

    const consumeLeadingBrackets = (input: string) => {
      let rest = input;
      for (let guard = 0; guard < 3; guard += 1) {
        const m = rest.match(/^[\[【]([^\[\]【】\n]{1,40})[\]】]\s*(.*)$/);
        if (!m) break;
        applyTag(m[1]);
        rest = m[2].trim();
        if (!rest) break;
      }
      return rest;
    };

    line = consumeLeadingBrackets(line);
    if (!line) continue;

    // 兼容 角色名：...（必须先切发言人，再处理行尾表情标，避免行尾表情误挂到上一位发言人身上）
    const speakerPrefix = line.match(
      /^(?:\*{1,2})?([^：「『“"\[\]（）()\s*]{1,16})(?:\*{1,2})?\s*[:：]\s*(.*)$/,
    );
    if (speakerPrefix) {
      const matched = resolveActor(speakerPrefix[1]);
      if (matched) {
        currentSpeaker = matched;
        line = consumeLeadingBrackets(speakerPrefix[2].trim());
      }
    }
    if (!line) continue;

    // 兼容行尾 [表情词] 或短括号 (开心)/(愤怒)
    const trailingBracket = line.match(/^(.*?)\s*[\[【]([^\[\]【】\n]{1,16})[\]】]\s*$/);
    if (trailingBracket && trailingBracket[1].trim()) {
      const tag = trailingBracket[2].trim();
      const isMoodOrActor =
        Boolean(normalizeCharacterPortraitMood(tag)) ||
        Boolean(resolveActor(tag)) ||
        /[|｜/·:：]/.test(tag) ||
        Boolean(
          currentSpeaker?.portraitOptions?.some((opt) =>
            [opt?.mood, opt?.label].some(
              (v) => String(v || "").trim().toLowerCase() === tag.toLowerCase(),
            ),
          ),
        );
      if (isMoodOrActor) {
        applyTag(tag);
        line = trailingBracket[1].trim();
      }
    }
    const trailingParen = line.match(/^(.*?)\s*[（(]([^（）()\n]{1,6})[）)]\s*$/);
    if (trailingParen && trailingParen[1].trim()) {
      const tag = trailingParen[2].trim();
      const isShortMood =
        Boolean(normalizeCharacterPortraitMood(tag)) ||
        Boolean(
          currentSpeaker?.portraitOptions?.some((opt) =>
            [opt?.mood, opt?.label].some(
              (v) => String(v || "").trim().toLowerCase() === tag.toLowerCase(),
            ),
          ),
        );
      if (isShortMood) {
        applyTag(tag);
        line = trailingParen[1].trim();
      }
    }
    if (!line) continue;

    // 混合 动作「台词」 拆分（不含「木牌上写着『今日公演』」类纯旁白）
    const mixed = splitMixedActionAndSpeechLine(
      line,
      (prefix) =>
        detectLiveActionLine(prefix, participants, currentSpeaker?.name, {
          allowSubjectlessAction: true,
          turnUsesExplicitSpeechQuotes,
        }).isAction,
    );
    if (mixed) {
      const { leftPart: actionPart, rightQuote: speechPart } = mixed;
      if (actionPart) {
        const actionCheck = detectLiveActionLine(
          actionPart,
          participants,
          currentSpeaker?.name,
          { allowSubjectlessAction: true, turnUsesExplicitSpeechQuotes },
        );
        if (actionCheck.matchedActor) currentSpeaker = actionCheck.matchedActor;
        pushBeat(actionCheck.isAction ? "action" : "narration", actionPart);
      }
      pushBeat("speech", speechPart);
      continue;
    }

    const isQuoted = isQuotedSpeechLine(line);
    if (isQuoted) {
      const unwrapped = line
        .replace(/^[「『“"]\s*/, "")
        .replace(/\s*[」』”"]$/, "")
        .trim();
      if (hasQuotedSpeechCue(unwrapped)) {
        pushBeat("speech", line);
        continue;
      }
      const quotedAction = detectLiveActionLine(
        unwrapped,
        participants,
        currentSpeaker?.name,
      );
      if (quotedAction.isAction && !/[「『“"]/.test(unwrapped)) {
        if (quotedAction.matchedActor) currentSpeaker = quotedAction.matchedActor;
        pushBeat("action", unwrapped);
        continue;
      }
      pushBeat("speech", line);
      continue;
    }

    if (turnUsesExplicitSpeechQuotes) {
      const actionCheck = detectLiveActionLine(
        line,
        participants,
        currentSpeaker?.name,
        { allowSubjectlessAction: true, turnUsesExplicitSpeechQuotes: true },
      );
      if (actionCheck.isAction) {
        if (actionCheck.matchedActor) currentSpeaker = actionCheck.matchedActor;
        pushBeat("action", line);
      } else {
        pushBeat("narration", line);
      }
    } else {
      const actionCheck = detectLiveActionLine(
        line,
        participants,
        currentSpeaker?.name,
        { allowSubjectlessAction: true, turnUsesExplicitSpeechQuotes: false },
      );
      if (actionCheck.isAction) {
        if (actionCheck.matchedActor) currentSpeaker = actionCheck.matchedActor;
        pushBeat("action", line);
      } else {
        pushBeat("speech", line);
      }
    }
  }

  const buildPendingTail = (): LiveStreamPendingTail | null => {
    if (!cleanedTail || PARTIAL_TIME_PASS_PREFIX_RE.test(cleanedTail)) return null;
    if (/^[-*_—=]{2,}$/.test(cleanedTail)) return null;

    let tailSpeaker: SceneEventParticipant | null = currentSpeaker || defaultSpeaker;
    let tailLine = cleanedTail;

    // Strip any completed leading [标签] tags without mutating completed-beat state.
    for (let guard = 0; guard < 3; guard += 1) {
      const m = tailLine.match(/^[\[【]([^\[\]【】\n]{1,40})[\]】]\s*(.*)$/);
      if (!m) break;
      const inner = String(m[1] || "").trim();
      const parts = inner
        .split(/[|｜/·:：]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const matched = parts.length ? resolveActor(parts[0]) : null;
      if (matched) tailSpeaker = matched;
      tailLine = m[2].trim();
      if (!tailLine) return null;
    }

    // Wait while an unclosed leading tag or marker is still streaming.
    if (/^[\[【<]/.test(tailLine) || PARTIAL_TIME_PASS_PREFIX_RE.test(tailLine)) {
      return null;
    }

    // Strip a completed `角色名：` prefix and update speaker attribution.
    const tailSpeakerPrefix = tailLine.match(
      /^(?:\*{1,2})?([^：「『“"\[\]（）()\s*]{1,16})(?:\*{1,2})?\s*[:：]\s*(.*)$/,
    );
    if (tailSpeakerPrefix) {
      const matched = resolveActor(tailSpeakerPrefix[1]);
      if (matched) {
        tailSpeaker = matched;
        tailLine = tailSpeakerPrefix[2].trim();
        for (let guard = 0; guard < 2; guard += 1) {
          const m = tailLine.match(/^[\[【]([^\[\]【】\n]{1,40})[\]】]\s*(.*)$/);
          if (!m) break;
          tailLine = m[2].trim();
        }
      }
    }

    // Strip any unclosed trailing marker/bracket (e.g. `[[MOVE...` or `[开心`) mid-stream.
    tailLine = tailLine
      .replace(/\s*(?:\[\[[^\]]*|[\[【][^\[\]【】]{0,28})$/, "")
      .trim();
    if (!tailLine || /^[\[【<]/.test(tailLine)) return null;

    // Avoid flashing a partial speaker prefix (e.g. `博丽灵梦` before `：` arrives).
    if (
      tailLine.length <= 12 &&
      !/[「『“"：:，。！？…\s]/.test(tailLine) &&
      speakerNames.some((name) => name.startsWith(tailLine))
    ) {
      return null;
    }

    const startsQuoted = /^[「『“"]/.test(tailLine);
    if (startsQuoted) {
      const speechText = tailLine
        .replace(/^[「『“"]\s*/, "")
        .replace(/\s*[」』”"]$/, "")
        .trim();
      if (speechText.length < 2) return null;
      return {
        kind: "speech",
        speakerId: tailSpeaker?.kind === "character" ? tailSpeaker.id : undefined,
        speakerName: tailSpeaker?.kind === "character" ? tailSpeaker.name : undefined,
        text: speechText,
      };
    }

    const cleanProse = tailLine
      .replace(/^[（(*]+\s*/, "")
      .replace(/\s*[）)*]+$/, "")
      .trim();
    if (cleanProse.length < 2) return null;

    const actionCheck = detectLiveActionLine(
      cleanProse,
      participants,
      tailSpeaker?.name,
      { allowSubjectlessAction: true, turnUsesExplicitSpeechQuotes },
    );
    if (actionCheck.isAction) {
      const actor = actionCheck.matchedActor || tailSpeaker;
      return {
        kind: "action",
        speakerId: actor?.kind === "character" ? actor.id : undefined,
        speakerName: actor?.kind === "character" ? actor.name : undefined,
        text: cleanProse,
      };
    }
    return {
      kind: "narration",
      text: cleanProse,
    };
  };

  return { beats, hasPendingTailText, pendingTail: buildPendingTail() };
}

export interface ReconcileLiveBeatsParams {
  baseBeatOffset: number;
  liveBeatIds: readonly string[];
  finalAiBeats: readonly SceneEventBeat[];
  currentBeatIndex: number;
  revealedTextLength: number;
  revealAllRequested?: boolean;
}

export interface ReconcileLiveBeatsResult {
  committedBeats: SceneEventBeat[];
  nextBeatIndex: number;
  /** null means preserve the active beat's live typewriter cursor (zero flicker). */
  nextRevealedLength: number | null;
}

/**
 * Seamlessly reconciles incrementally queued live-stream beats with the server's
 * authoritative final beat list without resetting the player's current beat,
 * replaying earlier beats, or dumping all beats at once.
 */
export function reconcileLiveStreamBeatsWithFinal(
  params: ReconcileLiveBeatsParams,
): ReconcileLiveBeatsResult {
  const {
    baseBeatOffset,
    liveBeatIds,
    finalAiBeats,
    currentBeatIndex,
    revealedTextLength,
    revealAllRequested,
  } = params;

  if (!finalAiBeats.length) {
    return {
      committedBeats: [],
      nextBeatIndex: Math.max(0, baseBeatOffset - 1),
      nextRevealedLength: 0,
    };
  }

  if (revealAllRequested) {
    const committedBeats = finalAiBeats.map((beat, idx) => ({
      ...beat,
      id: liveBeatIds[idx] || beat.id,
      preRevealed: true,
    }));
    const lastBeat = committedBeats[committedBeats.length - 1];
    return {
      committedBeats,
      nextBeatIndex: baseBeatOffset + committedBeats.length - 1,
      nextRevealedLength: lastBeat.text.length,
    };
  }

  if (liveBeatIds.length === 0) {
    return {
      committedBeats: finalAiBeats.map((beat) => ({ ...beat })),
      nextBeatIndex: baseBeatOffset,
      nextRevealedLength: 0,
    };
  }

  const playedOffset = Math.max(
    0,
    Math.min(currentBeatIndex - baseBeatOffset, finalAiBeats.length - 1),
  );
  const committedBeats = finalAiBeats.map((beat, idx) => {
    const stableId = idx <= playedOffset && liveBeatIds[idx] ? liveBeatIds[idx] : beat.id;
    if (idx < playedOffset) {
      return {
        ...beat,
        id: stableId,
        preRevealed: true,
      };
    }
    if (idx === playedOffset) {
      const alreadyComplete = revealedTextLength >= beat.text.length;
      return {
        ...beat,
        id: stableId,
        preRevealed: alreadyComplete ? true : beat.preRevealed,
      };
    }
    return { ...beat };
  });

  return {
    committedBeats,
    nextBeatIndex: baseBeatOffset + playedOffset,
    nextRevealedLength: null,
  };
}
