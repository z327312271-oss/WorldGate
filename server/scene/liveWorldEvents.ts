import { AUTO_OPTIONS_GUIDE, autoOptionsEnabled, normalizeAutoOptions } from "../../shared/autoOptions";
import type { Express } from "express";
import { logPerf, perfNowMs } from "./imageUtils";
import { callCharacterTextJsonWithImages } from "./modelCalls";
import { cleanWorldText } from "./worldState";
import {
  cleanSpeechBeatText,
  extractRecentWorldRumorsForPrompt,
  normalizeChineseDialoguePunctuation,
  sanitizeSecondPersonMetaNarration,
} from "./director";

export const LIVE_WORLD_EVENT_PROMPT_VERSION = 2;

export type LiveWorldEventMode = "batch_plan" | "companion_collision";

export interface LiveWorldCandidateCharacter {
  id: string;
  name: string;
  role?: string;
  personality?: string;
  speakingStyle?: string;
  speechExamples?: string[];
  currentAction?: string;
  relationship?: string;
  memorySnippet?: string;
  isFollowingPlayer?: boolean;
  availableMoods?: string[];
}

export interface LiveWorldCandidateScene {
  sceneId: string;
  locationName: string;
  regionName?: string;
  summary?: string;
  visibleObjects?: string[];
  isCurrentScene?: boolean;
  characters: LiveWorldCandidateCharacter[];
}

export interface LiveWorldEventBeatNormalized {
  kind: "action" | "speech";
  speakerId?: string;
  speakerName?: string;
  text: string;
  portraitMood?: string;
  motion: "none" | "stepIn" | "stepBack" | "leanIn" | "recoil";
}

export interface LiveWorldEventNormalized {
  id: string;
  sceneId: string;
  locationName: string;
  eventTitle: string;
  hookSummary: string;
  primaryCharacterId?: string;
  primaryCharacterName: string;
  companionCharacterId?: string;
  companionCharacterName?: string;
  goalHint: string;
  openingBeats: LiveWorldEventBeatNormalized[];
  suggestedActions: string[];
  status: "active";
  mode: LiveWorldEventMode;
  promptVersion: number;
  createdAt: number;
}

const allowedMotions = new Set(["none", "stepIn", "stepBack", "leanIn", "recoil"]);

function normalizeCandidateCharacters(raw: unknown): LiveWorldCandidateCharacter[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: LiveWorldCandidateCharacter[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const id = cleanWorldText(rec.id, 100);
    const name = cleanWorldText(rec.name, 60);
    if (!name) continue;
    const key = id || name;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: id || name,
      name,
      role: cleanWorldText(rec.role, 80) || undefined,
      personality: cleanWorldText(rec.personality, 200) || undefined,
      speakingStyle: cleanWorldText(rec.speakingStyle, 140) || undefined,
      speechExamples: Array.isArray(rec.speechExamples)
        ? rec.speechExamples.map((s) => cleanWorldText(s, 80)).filter(Boolean).slice(0, 2)
        : undefined,
      currentAction: cleanWorldText(rec.currentAction, 80) || undefined,
      relationship: cleanWorldText(rec.relationship, 100) || undefined,
      memorySnippet: cleanWorldText(rec.memorySnippet, 180) || undefined,
      isFollowingPlayer: Boolean(rec.isFollowingPlayer),
      availableMoods: Array.isArray(rec.availableMoods)
        ? rec.availableMoods.map((m) => cleanWorldText(m, 30)).filter(Boolean).slice(0, 8)
        : undefined,
    });
    if (out.length >= 4) break;
  }
  return out;
}

function normalizeCandidateScenes(reqBody: any): LiveWorldCandidateScene[] {
  const rawScenes = Array.isArray(reqBody?.candidateScenes)
    ? reqBody.candidateScenes
    : reqBody?.scene
      ? [reqBody.scene]
      : [];
  const seen = new Set<string>();
  const out: LiveWorldCandidateScene[] = [];
  for (const raw of rawScenes) {
    if (!raw || typeof raw !== "object") continue;
    const sceneId = cleanWorldText(raw.sceneId || raw.id, 120);
    const locationName = cleanWorldText(raw.locationName || raw.title, 80);
    const characters = normalizeCandidateCharacters(raw.characters || raw.presentCharacters);
    if (!sceneId || !locationName || characters.length === 0 || seen.has(sceneId)) continue;
    seen.add(sceneId);
    out.push({
      sceneId,
      locationName,
      regionName: cleanWorldText(raw.regionName, 60) || undefined,
      summary: cleanWorldText(raw.summary, 240) || undefined,
      visibleObjects: Array.isArray(raw.visibleObjects)
        ? raw.visibleObjects.map((o: unknown) => cleanWorldText(o, 28)).filter(Boolean).slice(0, 6)
        : undefined,
      isCurrentScene: Boolean(raw.isCurrentScene),
      characters,
    });
    if (out.length >= 5) break;
  }
  return out;
}

function resolveDirectorSettings(reqBody: any) {
  const base = reqBody?.settings && typeof reqBody.settings === "object" ? { ...reqBody.settings } : {};
  const textBaseUrl = cleanWorldText(base.textBaseUrl || reqBody?.apiBaseUrl || reqBody?.textBaseUrl, 300);
  const textApiKey = String(base.textApiKey || reqBody?.apiKey || reqBody?.textApiKey || "").trim();
  const textModel = cleanWorldText(base.textModel || reqBody?.textModel, 120);
  if (textBaseUrl && textApiKey) {
    return {
      ...base,
      textApiType: "custom",
      textBaseUrl,
      textApiKey,
      textModel: textModel || base.textModel,
    };
  }
  return base;
}

export function buildLiveWorldEventsPromptPair(reqBody: any): {
  systemPrompt: string;
  userPrompt: string;
} {
  const mode: LiveWorldEventMode =
    reqBody?.mode === "companion_collision" ? "companion_collision" : "batch_plan";
  const scenes = normalizeCandidateScenes(reqBody);
  const worldTitle = cleanWorldText(reqBody?.scenarioTitle, 80) || "当前世界";
  const worldBrief = cleanWorldText(reqBody?.worldBrief || reqBody?.scenarioDescription, 420);
  const dialogueStyleGuide = cleanWorldText(reqBody?.scenarioDialogueStyleGuide, 900);
  const playerIdentity = cleanWorldText(reqBody?.playerIdentity, 180);
  const timeLabel = cleanWorldText(reqBody?.timeLabel, 60);
  const recentWorldRumors = extractRecentWorldRumorsForPrompt(reqBody);
  const completedEventTitles = Array.isArray(reqBody?.completedEventTitles)
    ? reqBody.completedEventTitles.map((t: unknown) => cleanWorldText(t, 40)).filter(Boolean).slice(-10)
    : [];

  if (mode === "companion_collision") {
    const scene = scenes[0];
    const locals = scene.characters.filter((c) => !c.isFollowingPlayer);
    const companions = scene.characters.filter((c) => c.isFollowingPlayer);
    const systemPrompt = [
      `你正在编排一段同场照面开场：来访者（「你」）带着同行同伴（${companions.map((c) => c.name).join("、")}）走进「${scene.locationName}」，正巧碰见在这里的${locals.map((c) => c.name).join("、")}。`,
      "",
      "<world>",
      `世界名称：${worldTitle}`,
      worldBrief ? `世界背景：\n${worldBrief}` : "",
      dialogueStyleGuide ? `【本世界说话基调】\n${dialogueStyleGuide}` : "",
      playerIdentity ? `来访者身份：${playerIdentity}` : "",
      "</world>",
      "",
      "<task>",
      "- 自然写出本地角色与同行同伴碰面后的鲜活对话与小拌嘴，再顺势把话头带到「你」身上，让玩家一进门就能立刻接上梗。",
      "- openingBeats 写 6～10 个短句 beat（约 90%+ 纯 speech 台词，0～1 条极简 action，完全可以直接以 speech 开口），第一拍直接开口即可。",
      "- 只返回严格合法 JSON（简体中文；字符串内部引号请用「」或『』，勿写未转义英文双引号）。",
      autoOptionsEnabled(reqBody) ? `- 每个地点的 suggestedActions：${AUTO_OPTIONS_GUIDE}` : "",
      `JSON 结构：
{
  "events": [
    {
      "id": "evt_collision_1",
      "sceneId": "${scene.sceneId}",
      "locationName": "${scene.locationName}",
      "eventTitle": "4～12字自然轻松的小标题（如“茶歇偶遇”“半路拌嘴”）",
      "hookSummary": "14～30字概括此刻这里正在聊什么",
      "primaryCharacterId": "${locals[0]?.id || scene.characters[0]?.id || ""}",
      "primaryCharacterName": "${locals[0]?.name || scene.characters[0]?.name || ""}",
      "companionCharacterId": "${companions[0]?.id || ""}",
      "companionCharacterName": "${companions[0]?.name || ""}",
      "goalHint": "可选：一句轻松备忘，记下此刻聊着什么话题",
      "openingBeats": [
        {
          "kind": "speech",
          "speakerId": "${locals[0]?.id || ""}",
          "speakerName": "${locals[0]?.name || ""}",
          "text": "角色直接说出口的短句",
          "portraitMood": "平静",
          "motion": "none"
        }
      ]${autoOptionsEnabled(reqBody) ? ',\n      "suggestedActions": ["回复一", "回复二", "回复三", "回复四"]' : ""}
    }
  ]
}`,
      "</task>",
    ]
      .filter(Boolean)
      .join("\n");

    const userPrompt = [
      "<scene>",
      timeLabel ? `当前时间：${timeLabel}` : "",
      recentWorldRumors.length
        ? `近期公开传闻（仅作参考）：\n${recentWorldRumors.map((r) => `- ${r}`).join("\n")}`
        : "",
      completedEventTitles.length
        ? `近期已聊过的话题（请换个新话题）：${completedEventTitles.join("、")}`
        : "",
      "</scene>",
      "",
      "<character>",
      `当前场景与在场人物档案：\n${JSON.stringify(scene)}`,
      "</character>",
    ]
      .filter(Boolean)
      .join("\n");

    return { systemPrompt, userPrompt };
  }

  const targetCount = Math.min(3, Math.max(1, scenes.length));
  const hasCurrent = scenes.some((s) => s.isCurrentScene);

  const systemPrompt = [
    `你正在为「${worldTitle}」此刻的 ${targetCount} 处不同地点，分别编写一段角色与来访者（「你」）的自然照面开场。`,
    "",
    "<world>",
    `世界名称：${worldTitle}`,
    worldBrief ? `世界背景：\n${worldBrief}` : "",
    dialogueStyleGuide ? `【本世界说话基调】\n${dialogueStyleGuide}` : "",
    playerIdentity ? `来访者身份：${playerIdentity}` : "",
    "</world>",
    "",
    "<task>",
    `- 请从下方 candidateScenes 中挑选 ${targetCount} 个互不重复的 sceneId，原样使用其中的 sceneId、locationName 与在场人物的 id/name。${hasCurrent ? "标记 isCurrentScene=true 的当前所在场景必须排在 events 数组第 1 位。" : ""}`,
    "- 直接代入每个地点的角色本人，写一段对方走进来遇见你时的自然照面与日常开场——聊聊你此刻手头正在忙的小事、你自己的性格癖好、身边的熟人趣事，或者直接打趣眼前这个来访者。不要凭空捏造玩家没有上下文的悬疑案件、神秘脚印或陌生纸条，让玩家一进门就能立刻听懂、立刻接上梗。",
    "- eventTitle 写一个简短贴切的小标题（4～12字，如「茶歇闲谈」「藏书室偶遇」「午后算账」）；hookSummary 用一句轻松的话（14～30字）告诉大地图此刻这里正在聊什么或忙什么；goalHint 用一句轻松备忘记下此刻聊着什么话题即可。",
    "- openingBeats 每个地点写 6～10 个短句 beat（约 90%+ 纯 speech 台词，0～1 条极简 action，完全可以直接 0 动作以 speech 开口）；portraitMood 优先从角色 availableMoods 选贴合语气的表情，motion 默认 none。",
    autoOptionsEnabled(reqBody) ? `- 每个地点的 suggestedActions：${AUTO_OPTIONS_GUIDE}` : "",
    "- 只返回严格合法 JSON（简体中文；字符串内部引号请用「」或『』，勿写未转义英文双引号）。",
    `JSON 结构：
{
  "events": [
    {
      "id": "evt_1",
      "sceneId": "原样匹配 candidateScenes 中的 sceneId",
      "locationName": "场景名",
      "eventTitle": "4～12字自然轻松的小标题",
      "hookSummary": "14～30字大地图一句话预告",
      "primaryCharacterId": "主登场角色 id",
      "primaryCharacterName": "主登场角色名",
      "goalHint": "可选：一句轻松备忘，此刻聊着什么话题",
      "openingBeats": [
        {
          "kind": "speech",
          "speakerId": "角色 id",
          "speakerName": "角色名",
          "text": "角色直接说出口的短句",
          "portraitMood": "平静",
          "motion": "none"
        }
      ]${autoOptionsEnabled(reqBody) ? ',\n      "suggestedActions": ["回复一", "回复二", "回复三", "回复四"]' : ""}
    }
  ]
}`,
    "</task>",
  ]
    .filter(Boolean)
    .join("\n");

  const userPrompt = [
    "<scene>",
    timeLabel ? `当前时间：${timeLabel}` : "",
    recentWorldRumors.length
      ? `近期公开传闻（仅作参考）：\n${recentWorldRumors.map((r) => `- ${r}`).join("\n")}`
      : "",
    completedEventTitles.length
      ? `近期已聊过的话题（请换个新话题）：${completedEventTitles.join("、")}`
      : "",
    "</scene>",
    "",
    "<character>",
    `候选场景与在场人物档案（candidateScenes）：\n${JSON.stringify(scenes.slice(0, Math.max(targetCount, 4)))}`,
    "</character>",
  ]
    .filter(Boolean)
    .join("\n");

  return { systemPrompt, userPrompt };
}

export function buildLiveWorldEventsPrompt(reqBody: any) {
  const { systemPrompt, userPrompt } = buildLiveWorldEventsPromptPair(reqBody);
  return `${systemPrompt}\n\n${userPrompt}`;
}

function cleanSuggestedAction(raw: unknown): string {
  const text = normalizeChineseDialoguePunctuation(
    sanitizeSecondPersonMetaNarration(cleanWorldText(raw, 34)),
  )
    .replace(/^[「“"']+|[」”"']+$/g, "")
    .trim();
  if (!text || text.length < 2) return "";
  return text.slice(0, 22);
}

export function normalizeLiveWorldEventsResult(
  raw: any,
  reqBody: any,
): LiveWorldEventNormalized[] {
  const mode: LiveWorldEventMode =
    reqBody?.mode === "companion_collision" ? "companion_collision" : "batch_plan";
  const scenes = normalizeCandidateScenes(reqBody);
  const sceneById = new Map(scenes.map((s) => [s.sceneId, s]));
  const rawList = Array.isArray(raw?.events)
    ? raw.events
    : Array.isArray(raw?.result?.events)
      ? raw.result.events
      : raw?.event
        ? [raw.event]
        : raw?.eventTitle && Array.isArray(raw?.openingBeats)
          ? [raw]
          : [];

  const now = Date.now();
  const usedSceneIds = new Set<string>();
  const out: LiveWorldEventNormalized[] = [];

  for (let idx = 0; idx < rawList.length; idx += 1) {
    const item = rawList[idx];
    if (!item || typeof item !== "object") continue;
    const requestedSceneId = cleanWorldText(item.sceneId, 120);
    const matchedScene =
      (requestedSceneId && sceneById.get(requestedSceneId)) ||
      scenes.find((s) => cleanWorldText(item.locationName, 80) === s.locationName) ||
      (mode === "companion_collision" ? scenes[0] : undefined);
    if (!matchedScene) continue;
    if (mode === "batch_plan" && usedSceneIds.has(matchedScene.sceneId)) continue;
    usedSceneIds.add(matchedScene.sceneId);

    const locals = matchedScene.characters.filter((c) => !c.isFollowingPlayer);
    const companions = matchedScene.characters.filter((c) => c.isFollowingPlayer);
    const fallbackPrimary = locals[0] || matchedScene.characters[0];
    const fallbackCompanion = companions[0];

    const rawPrimaryId = cleanWorldText(item.primaryCharacterId, 100);
    const rawPrimaryName = cleanWorldText(item.primaryCharacterName, 60);
    const matchedPrimary =
      matchedScene.characters.find((c) => rawPrimaryId && c.id === rawPrimaryId) ||
      matchedScene.characters.find((c) => rawPrimaryName && c.name === rawPrimaryName) ||
      fallbackPrimary;

    const rawCompId = cleanWorldText(item.companionCharacterId, 100);
    const rawCompName = cleanWorldText(item.companionCharacterName, 60);
    const matchedCompanion =
      mode === "companion_collision"
        ? companions.find((c) => rawCompId && c.id === rawCompId) ||
          companions.find((c) => rawCompName && c.name === rawCompName) ||
          fallbackCompanion
        : undefined;

    const rawBeats = Array.isArray(item.openingBeats) ? item.openingBeats : [];
    const openingBeats: LiveWorldEventBeatNormalized[] = [];
    for (const beat of rawBeats) {
      if (!beat || typeof beat !== "object") continue;
      const kind = beat.kind === "action" ? "action" : "speech";
      const bId = cleanWorldText(beat.speakerId || beat.actorId, 100);
      const bName = cleanWorldText(beat.speakerName, 60);
      const matchedSpeaker =
        matchedScene.characters.find((c) => bId && c.id === bId) ||
        matchedScene.characters.find((c) => bName && c.name === bName) ||
        matchedPrimary;
      const speakerName = matchedSpeaker?.name || bName || matchedPrimary.name;
      const rawBeatText = sanitizeSecondPersonMetaNarration(
        cleanWorldText(beat.text || beat.line, 360),
        { isActionOrNarration: kind === "action" },
      );
      const text =
        kind === "speech"
          ? cleanSpeechBeatText(rawBeatText, speakerName)
          : normalizeChineseDialoguePunctuation(rawBeatText);
      if (!text) continue;
      const rawMotion = cleanWorldText(beat.motion, 20);
      openingBeats.push({
        kind,
        speakerId: matchedSpeaker?.id,
        speakerName,
        text,
        portraitMood: cleanWorldText(beat.portraitMood, 36) || undefined,
        motion: allowedMotions.has(rawMotion)
          ? (rawMotion as LiveWorldEventBeatNormalized["motion"])
          : "none",
      });
      if (openingBeats.length >= 14) break;
    }

    if (openingBeats.length < 2) continue;

    const suggestedActions = autoOptionsEnabled(reqBody) ? normalizeAutoOptions(item.suggestedActions) : [];

    const eventTitle =
      normalizeChineseDialoguePunctuation(
        sanitizeSecondPersonMetaNarration(cleanWorldText(item.eventTitle, 28)),
      ) || `${matchedScene.locationName}的小插曲`;
    const hookSummary =
      normalizeChineseDialoguePunctuation(
        sanitizeSecondPersonMetaNarration(cleanWorldText(item.hookSummary, 72)),
      ) || eventTitle;
    const goalHint = normalizeChineseDialoguePunctuation(
      sanitizeSecondPersonMetaNarration(cleanWorldText(item.goalHint, 320)),
    );

    out.push({
      id: `live_evt_${now}_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`,
      sceneId: matchedScene.sceneId,
      locationName: matchedScene.locationName,
      eventTitle,
      hookSummary,
      primaryCharacterId: matchedPrimary.id,
      primaryCharacterName: matchedPrimary.name,
      companionCharacterId: matchedCompanion?.id,
      companionCharacterName: matchedCompanion?.name,
      goalHint,
      openingBeats,
      suggestedActions,
      status: "active",
      mode,
      promptVersion: LIVE_WORLD_EVENT_PROMPT_VERSION,
      createdAt: now + idx,
    });
  }

  if (out.length === 0) {
    throw new Error("活世界事件生成结果为空。");
  }
  return out;
}

export async function generateLiveWorldEvents(
  reqBody: any,
  signal?: AbortSignal,
): Promise<LiveWorldEventNormalized[]> {
  const scenes = normalizeCandidateScenes(reqBody);
  if (scenes.length === 0) {
    throw new Error("没有可生成事件的在场角色场景。");
  }
  const startedAt = perfNowMs();
  const mode: LiveWorldEventMode =
    reqBody?.mode === "companion_collision" ? "companion_collision" : "batch_plan";
  const settings = resolveDirectorSettings(reqBody);
  const { systemPrompt, userPrompt } = buildLiveWorldEventsPromptPair(reqBody);
  const raw = await callCharacterTextJsonWithImages({
    settings,
    systemPrompt,
    prompt: userPrompt,
    images: [],
    label: "world live events",
    promptId: "world-live-events",
    rulebookInsertBefore: "<world>",
    maxTokens: 6144,
    timeoutMs: 85000,
    temperature: 0.8,
    stream: true,
    webSearch: false,
    attemptLimit: 2,
    providerRetries: 2,
    signal,
  });
  const events = normalizeLiveWorldEventsResult(raw, reqBody);
  logPerf("world-live-events", startedAt, {
    mode,
    count: events.length,
    titles: events.map((e) => e.eventTitle),
  });
  return events;
}

export function registerLiveWorldEventsRoute(app: Express) {
  app.post("/api/world-live-events", async (req, res) => {
    const controller = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) controller.abort();
    };
    res.on("close", onClose);
    try {
      const events = await generateLiveWorldEvents(req.body, controller.signal);
      if (!res.writableEnded) {
        res.json({ events });
      }
    } catch (error: any) {
      if (controller.signal.aborted || res.writableEnded) return;
      console.warn("[world-live-events] failed:", error?.message || error);
      res.status(500).json({
        error: error?.message || "现场事件生成失败",
      });
    } finally {
      res.off("close", onClose);
    }
  });
}
