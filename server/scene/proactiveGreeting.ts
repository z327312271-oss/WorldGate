import { INTRODUCTION } from "./firstMeeting";
import { dialogueCharTarget, dialogueLengthInstruction } from "../../shared/dialogueLength";
import type { Express } from "express";
import { AI_PROMPT_IDS } from "../../shared/aiPromptCatalog";
import { logPerf, perfNowMs } from "./imageUtils";
import { callCharacterChatText } from "./modelCalls";
import { cleanWorldText } from "./worldState";
import {
  cleanSpeechBeatText,
  normalizeChineseDialoguePunctuation,
  parseNativeChatTextToBeats,
} from "./director";

export type ProactiveEncounterKind =
  | "passerby"
  | "arrived"
  | "companion_meet"
  | "stationed";

export interface ProactiveGreetingCharacterInput {
  id: string;
  name: string;
  characterSetting?: string;
  hasMetPlayer?: boolean;
  relationship?: string;
  memorySnippet?: string;
  currentAction?: string;
  activeJobActivity?: string;
  activeJobTimeRange?: string;
  destinationName?: string;
  availableMoods?: string[];
  portraitOptions?: Array<{ id?: string; mood?: string; label?: string }>;
}

export interface ProactiveGreetingRequestBody {
  settings: any;
  encounterKind: ProactiveEncounterKind;
  scenarioTitle: string;
  worldBrief?: string;
  scenarioDialogueStyleGuide?: string;
  playerIdentity?: string;
  sceneId: string;
  locationName: string;
  sceneSummary?: string;
  timeLabel?: string;
  companionNames?: string[];
  otherPresentNames?: string[];
  allowSilence?: boolean;
  character: ProactiveGreetingCharacterInput;
}

export interface ProactiveGreetingBeat {
  kind: "action" | "speech" | "narration";
  speakerId?: string;
  speakerName?: string;
  text: string;
  portraitMood?: string;
  portraitVariantId?: string;
  motion: "none" | "stepIn" | "stepBack" | "leanIn" | "recoil";
}

export interface ProactiveGreetingResponse {
  id: string;
  sceneId: string;
  characterId: string;
  characterName: string;
  encounterKind: ProactiveEncounterKind;
  mood?: string;
  previewLine: string;
  beats: ProactiveGreetingBeat[];
  createdAt: number;
}

function buildEncounterTriggerLine(body: ProactiveGreetingRequestBody): string {
  const locationName = cleanWorldText(body.locationName, 80) || "这里";
  const dest = cleanWorldText(body.character?.destinationName, 60);
  const action = cleanWorldText(body.character?.currentAction, 100);
  const job = cleanWorldText(body.character?.activeJobActivity, 100);
  const jobRange = cleanWorldText(body.character?.activeJobTimeRange, 40);
  const companions = Array.isArray(body.companionNames)
    ? body.companionNames.map((n) => cleanWorldText(n, 40)).filter(Boolean).slice(0, 3)
    : [];

  switch (body.encounterKind) {
    case "passerby":
      return dest
        ? `你正从「${locationName}」经过、打算往「${dest}」去，迎面撞见了来访者。按你的性格自然决定如何主动先开口打招呼、顺口搭话，或有事叫住对方。`
        : `你正路过「${locationName}」，迎面撞见了来访者。按你的性格自然地主动先开口打一声招呼、搭一句话，或叫住对方。`;
    case "arrived":
      return dest && dest !== locationName
        ? `你刚走到「${locationName}」（正准备往「${dest}」去），看到来访者正好在这里。自然地先开口打一声招呼或顺口说一句。`
        : `你刚走进「${locationName}」，看到来访者正好在这里。按你的性格自然地先开口打一声招呼或搭一句话。`;
    case "companion_meet":
      return companions.length
        ? `来访者带着${companions.join("、")}一起来到「${locationName}」，正好撞见了在场的你${job ? `（你原本正忙着「${job}」）` : action ? `（你原本正在${action}）` : ""}。按你的性格自然地先开口向他们招呼、搭话或调侃一句。`
        : `来访者刚来到「${locationName}」，正好与在场的你打了个照面。按你的性格自然地先开口打一声招呼。`;
    case "stationed":
    default:
      if (job) {
        return `你此刻正在「${locationName}」执行日常事务：「${job}」${jobRange ? `（${jobRange}）` : ""}，手头正忙。注意到有人走了进来，请完全按你的性格自然反应——可能略微嫌被打扰或有点烦躁、可能顺口拉对方搭把手帮忙，也可能抬眼简短招呼一句。${body.allowSilence ? "若按你的性格此刻实在不想主动搭理，也可只回复 [静默]。" : ""}`;
      }
      return action
        ? `你正在「${locationName}」做自己的事（${action}），注意到有人走了进来。按你的性格自然地主动先搭一句话（可以是随口打招呼、问来意、嫌被打扰或随口叫对方帮个小忙）。${body.allowSilence ? "若按你的性格此刻不会主动先开口，也可只回复 [静默]。" : ""}`
        : `你正在「${locationName}」，注意到有人走了进来。按你的性格自然地先开口打一声招呼或搭一句话。${body.allowSilence ? "若按你的性格此刻不会主动先开口，也可只回复 [静默]。" : ""}`;
  }
}

export function buildProactiveGreetingPrompt(body: ProactiveGreetingRequestBody): {
  systemPrompt: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  stageParticipants: any[];
  primaryParticipant: any;
} {
  const targetChars = dialogueCharTarget(body.settings?.dialogueCharTarget);
  const character = body.character || ({} as ProactiveGreetingCharacterInput);
  const charId = cleanWorldText(character.id, 120) || "character_proactive";
  const charName = cleanWorldText(character.name, 60) || "眼前的人";
  const scenarioTitle = cleanWorldText(body.scenarioTitle, 100) || "未命名世界";
  const worldBrief = cleanWorldText(body.worldBrief, 600);
  const dialogueStyleGuide = cleanWorldText(body.scenarioDialogueStyleGuide, 900);
  const playerIdentity = cleanWorldText(body.playerIdentity, 320);
  const locationName = cleanWorldText(body.locationName, 80) || "当前场景";
  const timeLabel = cleanWorldText(body.timeLabel, 60);
  const settingText =
    cleanWorldText(character.characterSetting, 1400) ||
    "暂无完整档案，按当前现场自然、克制地开口，不编造不认识的过往。";
  const relationship = cleanWorldText(character.relationship, 160);
  const memorySnippet = cleanWorldText(character.memorySnippet, 320);
  const currentAction = cleanWorldText(character.currentAction, 120);
  const activeJobActivity = cleanWorldText(character.activeJobActivity, 100);
  const activeJobTimeRange = cleanWorldText(character.activeJobTimeRange, 40);
  const destinationName = cleanWorldText(character.destinationName, 80);

  const moodList = Array.isArray(character.availableMoods)
    ? character.availableMoods
        .map((m) => cleanWorldText(m, 30))
        .filter(Boolean)
        .filter((m, idx, arr) => arr.indexOf(m) === idx)
        .slice(0, 12)
    : [];

  const companions = Array.isArray(body.companionNames)
    ? body.companionNames.map((n) => cleanWorldText(n, 40)).filter(Boolean).slice(0, 3)
    : [];
  const others = Array.isArray(body.otherPresentNames)
    ? body.otherPresentNames
        .map((n) => cleanWorldText(n, 40))
        .filter((n) => n && n !== charName)
        .slice(0, 4)
    : [];

  const characterLines = [`【${charName}】`, settingText];
  if (relationship) characterLines.push(`与来访者的关系：${relationship}`);
  if (memorySnippet) characterLines.push(`过往记忆：${memorySnippet}`);
  if (currentAction) characterLines.push(`此刻状态：${currentAction}`);
  if (activeJobActivity) {
    characterLines.push(
      `当前手头固定事务：${activeJobActivity}${activeJobTimeRange ? `（${activeJobTimeRange}）` : ""}`,
    );
  }
  if (destinationName) characterLines.push(`行进方向：正往「${destinationName}」走去`);
  if (moodList.length) characterLines.push(`可用表情：${moodList.join("、")}`);

  const systemPrompt = [
    `你正在扮演「${charName}」。现在由你先主动开口向面前的来访者打招呼或叫住对方。`,
    "",
    "<world>",
    `世界名称：${scenarioTitle}`,
    worldBrief ? `世界背景（仅作公共常识）：\n${worldBrief}` : "",
    dialogueStyleGuide
      ? `本世界说话基调（请优先遵循本世界的语感、时代用词与表达风味）：\n${dialogueStyleGuide}`
      : "",
    playerIdentity ? `来访者身份：${playerIdentity}` : "",
    "</world>",
    "",
    "<character>",
    characterLines.join("\n"),
    "</character>",
    "",
    "<stage>",
    `当前地点：${locationName}`,
    timeLabel ? `当前时间：${timeLabel}` : "",
    companions.length ? `与来访者同行的人：${companions.join("、")}` : "",
    others.length ? `附近同在场的人：${others.join("、")}` : "",
    "",
    "本次是照面时的主动开场。用自然的现代中文口语，从人物此刻在意的事说起。不要输出 JSON、解释或思考过程。",
    character.hasMetPlayer ? "" : INTRODUCTION,
    dialogueLengthInstruction(targetChars, body.settings?.dialogueStyle),
    moodList.length
      ? `- 第一行开头用 [表情词] 标出此刻表情（从「可用表情」中选取，例如 [${moodList[0]}]）。`
      : "- 第一行开头可用 [表情词] 标出此刻表情（例如 [平静]）。",
    "</stage>",
  ]
    .filter(Boolean)
    .join("\n");

  const portraitOptions = Array.isArray(character.portraitOptions)
    ? character.portraitOptions
    : moodList.map((mood) => ({ mood, label: mood }));

  const primaryParticipant = {
    id: charId,
    characterId: charId,
    name: charName,
    kind: "character" as const,
    stageSlot: "right" as const,
    portraitOptions,
  };

  return {
    systemPrompt,
    messages: [{ role: "user", content: buildEncounterTriggerLine(body) }],
    stageParticipants: [primaryParticipant],
    primaryParticipant,
  };
}

export function parseProactiveGreetingText(
  rawText: string,
  body: ProactiveGreetingRequestBody,
  stageParticipants: any[],
  primaryParticipant: any,
): ProactiveGreetingResponse | null {
  const trimmedRaw = String(rawText || "").trim();
  if (!trimmedRaw || /^\[?\s*(静默|沉默|不搭话|无视)\s*\]?$/i.test(trimmedRaw)) {
    return null;
  }
  const parsed = parseNativeChatTextToBeats(
    rawText,
    {
      currentScene: {
        id: body.sceneId,
        title: body.locationName,
      },
      scenarioTitle: body.scenarioTitle,
    },
    stageParticipants,
    primaryParticipant,
  );

  const normalizedBeats: ProactiveGreetingBeat[] = [];
  for (const beat of parsed.beats || []) {
    const kind =
      beat.kind === "narration"
        ? "narration"
        : beat.kind === "action"
          ? "action"
          : "speech";
    const text =
      kind === "speech"
        ? cleanSpeechBeatText(beat.text)
        : normalizeChineseDialoguePunctuation(String(beat.text || "").trim());
    if (!text) continue;
    normalizedBeats.push({
      kind,
      speakerId: kind === "narration" ? undefined : primaryParticipant.characterId,
      speakerName: kind === "narration" ? undefined : primaryParticipant.name,
      text,
      portraitMood: kind === "narration" ? undefined : beat.portraitMood || parsed.portraitMood || undefined,
      portraitVariantId: kind === "narration" ? undefined : beat.portraitVariantId || undefined,
      motion:
        beat.motion === "stepIn" ||
        beat.motion === "stepBack" ||
        beat.motion === "leanIn" ||
        beat.motion === "recoil"
          ? beat.motion
          : "none",
    });
  }

  if (!normalizedBeats.length) return null;

  const firstSpeech = normalizedBeats.find((b) => b.kind === "speech");
  const previewSource = (firstSpeech || normalizedBeats[0]).text;
  const previewLine = previewSource.replace(/^[「『"']+|[」』"']+$/g, "").trim();
  const mood =
    firstSpeech?.portraitMood ||
    normalizedBeats.find((b) => b.portraitMood)?.portraitMood ||
    parsed.portraitMood ||
    undefined;

  return {
    id: `proactive_${body.sceneId}_${primaryParticipant.characterId}_${Date.now()}`,
    sceneId: cleanWorldText(body.sceneId, 120),
    characterId: primaryParticipant.characterId,
    characterName: primaryParticipant.name,
    encounterKind: body.encounterKind || "stationed",
    mood,
    previewLine,
    beats: normalizedBeats,
    createdAt: Date.now(),
  };
}

export function registerProactiveGreetingRoute(app: Express) {
  app.post("/api/proactive-greeting", async (req, res) => {
    const startedAt = perfNowMs();
    const abortController = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) abortController.abort();
    });
    try {
      const body = (req.body || {}) as ProactiveGreetingRequestBody;
      if (!body.character?.name || !body.sceneId) {
        res.status(400).json({ error: "缺少角色或场景信息。" });
        return;
      }

      const { systemPrompt, messages, stageParticipants, primaryParticipant } =
        buildProactiveGreetingPrompt(body);

      const rawText = await callCharacterChatText({
        settings: body.settings,
        systemPrompt,
        messages,
        promptId: AI_PROMPT_IDS.dialogueCharacter,
        liveDialogue: true,
        label: "proactive encounter greeting",
        rulebookInsertBefore: "<world>",
        temperature: 0.88,
        maxTokens: 3072,
        signal: abortController.signal,
      });

      const greeting = parseProactiveGreetingText(
        rawText,
        body,
        stageParticipants,
        primaryParticipant,
      );
      if (!greeting) {
        res.status(200).json({ greeting: null });
        return;
      }

      logPerf("proactive-greeting:done", startedAt, {
        encounterKind: body.encounterKind,
        character: greeting.characterName,
        beats: greeting.beats.length,
        chars: greeting.previewLine.length,
        mood: greeting.mood || "none",
      });

      res.json({ greeting });
    } catch (error: any) {
      if (abortController.signal.aborted || error?.name === "AbortError") {
        if (!res.writableEnded) res.status(499).end();
        return;
      }
      console.error("[proactive-greeting] failed:", error?.message || error);
      res.status(500).json({
        error: error?.message || "角色主动打招呼生成失败。",
      });
    }
  });
}
