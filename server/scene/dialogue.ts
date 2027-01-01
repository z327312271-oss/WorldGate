// Extracted from ../routes/sceneRoutes.ts without behavior changes.
import { getAi } from "../ai";
import { extractChatCompletionText, fetchWithRetry, jsonHeaders, normalizeTokenStationModelAlias, resolveChatCompletionsUrl, safeFetchJson } from "../providerUtils";
import { applyRuntimePromptPatches, compileGlobalPresets } from "../runtimePromptPatches";
import { buildGameplayDialoguePrompt, dialogueGameplayContext, validateGameplayDialogueResult } from "../dialogueGameplay";
import { normalizeCharacterPortraitMood } from "../../shared/characterPortraitLibrary";
import { perfNowMs, logPerf, parseModelJson } from "./imageUtils";
import { callCharacterTextJsonWithImages } from "./modelCalls";
import { buildTextContextPackPrompt, buildEventBoardMemoryPrompt, buildStatusPanelPrompt, cleanWorldText, normalizeWorldStateForAi, buildWorldStatePrompt, normalizeSelectedInventoryItemsForAi, buildSelectedInventoryPrompt, normalizeDialogueHotspotUpdates, normalizeWorldUpdates, guardSceneAnchoredPickupLedger, getDialogueActorKeys, characterProfileMatchKey, normalizeInteractiveEntityKind, getFocusedInteractionEntityKind, normalizeStatusUpdates } from "./worldState";
import { buildScenarioStructurePrompt, normalizeScenarioCharacterProfiles, profileMatchesAnyActorKey, buildCharacterProfilesPrompt, buildActorPerspectivePrompt } from "./characterProfiles";
import { resolveConfirmedMoneyHandoverTurn, getDialoguePromptIdForEntityKind, buildInteractionObjectVisionImages, DEFAULT_INTERACTION_REPLY_SENTENCE_TARGET, normalizeInteractionReplySentenceTarget, normalizeDialoguePortraitOptions, buildDialoguePortraitPrompt, createPickupMoneyTradeE2EResponse, createInventoryEdgeE2EResponse, createDirectMoneyHandoverResponse } from "./director";
import { normalizeInteractionMode } from "./lightScene";
import { buildObjectInteractionPrompt, generateObjectInteractionText } from "./interactionCg";

export function buildFocusedHotspotPrompt(reqBody: any) {
  const hotspot =
    reqBody?.hotspot && typeof reqBody.hotspot === "object"
      ? reqBody.hotspot
      : {};
  return [
    "Focused entity runtime state:",
    JSON.stringify({
      id: cleanWorldText(hotspot?.id, 80),
      label: cleanWorldText(hotspot?.label, 100),
      type: cleanWorldText(hotspot?.type, 40),
      entityKind: cleanWorldText(
        hotspot?.entityKind || reqBody?.entityKind,
        40,
      ),
      entityName: cleanWorldText(
        hotspot?.entityName || reqBody?.entityName,
        100,
      ),
      interactionMode: cleanWorldText(
        hotspot?.interactionMode || reqBody?.interactionMode,
        40,
      ),
      pickupMode: cleanWorldText(hotspot?.pickupMode, 30),
      pickupDisabledReason: cleanWorldText(hotspot?.pickupDisabledReason, 160),
      pickupItemName: cleanWorldText(hotspot?.pickupItemName, 100),
      pickupItemType: cleanWorldText(hotspot?.pickupItemType, 30),
      pickupQuantity: Number.isFinite(Number(hotspot?.pickupQuantity))
        ? Number(hotspot.pickupQuantity)
        : undefined,
      pickupDescription: cleanWorldText(hotspot?.pickupDescription, 220),
      content: cleanWorldText(hotspot?.content, 260),
    }),
  ].join("\n");
}

export function buildFocusedCharacterPerformanceDossier(reqBody: any) {
  const actorKeys = getDialogueActorKeys(reqBody);
  const profiles = normalizeScenarioCharacterProfiles(reqBody);
  const profile = profiles.find((item) =>
    profileMatchesAnyActorKey(item, actorKeys),
  );
  if (!profile) {
    return {
      note: "没有找到眼前这个人物的长期档案。只根据当前现场写保守、有限的回应，不要借用其他人物的性格或记忆。",
    };
  }
  return {
    name: profile.name,
    role: profile.role || undefined,
    description: profile.description || undefined,
    personality: profile.personality || undefined,
    speakingStyle: profile.speakingStyle || undefined,
    speechExamples: profile.speechExamples.length
      ? profile.speechExamples
      : undefined,
    dossierNotes: profile.dossierNotes || undefined,
    activityLocations: profile.activityLocations.length
      ? profile.activityLocations.map((location) => ({
          name: location.title,
          tendency:
            location.source === "home"
              ? "主要活动地点"
              : location.weight >= 80
                ? "经常前往"
                : location.weight >= 50
                  ? "有时前往"
                  : "偶尔前往",
        }))
      : undefined,
  };
}

export function buildFocusedCharacterRuntimeState(reqBody: any) {
  const state = normalizeWorldStateForAi(reqBody, { actorPerspective: true });
  const actor = state.characters.find((character: any) => character?.actorSelf);
  const visiblePeople = state.characters
    .filter(
      (character: any) =>
        !character?.actorSelf && character?.visibleInCurrentScene,
    )
    .map((character: any) => ({
      name: character.name,
      currentState: character.currentStateLabel || undefined,
    }));
  if (!actor && visiblePeople.length === 0) return null;
  return {
    thisCharacter: actor
      ? {
          relationshipWithPlayer: actor.relationship || undefined,
          longTermMemory: actor.memory || undefined,
          currentState: actor.currentStateLabel || undefined,
          status: actor.statusValues || undefined,
        }
      : undefined,
    otherPeopleHere: visiblePeople.length ? visiblePeople : undefined,
  };
}

export function getInteractionReplyMaxChars(sentenceTarget: number) {
  return Math.min(5000, Math.max(520, sentenceTarget * 220));
}

export function buildInteractionReplyLengthPrompt(
  sentenceTarget: number,
  entityKind = "character",
) {
  if (entityKind === "character") {
    const target = Math.max(1, sentenceTarget);
    return `- 人物回复长度：这是可调长度的一轮现场表演，按设置值写约 ${target} 句中文。把对白、停顿、视线、姿势、手势、距离变化和当下反应写成连续但自然的表演；每一句都要推进回应、关系或可见动作，不要用重复的“他看着你/他很惊讶”凑数。可以分成多段，最后停在玩家仍能继续回应的位置。`;
  }
  if (sentenceTarget <= 2) {
    return `- Reply length setting: aim for about ${sentenceTarget} sentence${sentenceTarget === 1 ? "" : "s"}. Keep it quick and playable; do not expand into a full scene.`;
  }
  if (sentenceTarget <= 5) {
    return `- Reply length setting: aim for about ${sentenceTarget} sentences. One compact paragraph is ideal; use two short paragraphs only if the beat naturally needs action plus dialogue.`;
  }
  if (sentenceTarget <= 12) {
    return `- Reply length setting: aim for about ${sentenceTarget} sentences. You may write a richer scene beat with action, speech, and immediate consequence; multiple short paragraphs are okay, but stop before taking over the player's next choice.`;
  }
  const roughChineseChars = Math.round(sentenceTarget * 90);
  return `- Reply length setting: long-form reading mode. Aim for about ${sentenceTarget} sentences, roughly ${roughChineseChars}-${Math.round(roughChineseChars * 1.4)} Chinese characters if the moment has enough material. Use multiple readable paragraphs with visible action, speech, and immediate consequence, but still stop before taking over the player's next choice.`;
}

export function normalizeDialogueLine(
  text: string,
  characterName: string,
  maxChars = 800,
) {
  const speaker = String(characterName || "").trim();
  const speakerPrefix = speaker
    ? new RegExp(
        `^["“”'\\s]*(?:${speaker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[:：])\\s*`,
      )
    : null;
  let normalized = String(text || "")
    .replace(/^```[a-z]*\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  if (speakerPrefix) normalized = normalized.replace(speakerPrefix, "");
  normalized = normalized
    .replace(/^[“"']+|[”"']+$/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return normalized.slice(
    0,
    Math.min(5000, Math.max(240, Math.floor(maxChars))),
  );
}

export function buildCharacterDialogueWorldBrief(reqBody: any) {
  const source = String(reqBody?.scenarioPrompt || "");
  const sections = Array.from(
    source.matchAll(/【([^】]+)】([\s\S]*?)(?=【[^】]+】|$)/g),
  )
    .filter((match) => /世界观|时代|社会|文化|生活常识|公共常识/.test(match[1]))
    .filter(
      (match) =>
        !/生成|图片|视觉|地点|地图|玩法|任务|事件|写作|文字/.test(match[1]),
    )
    .map((match) => {
      const publicBackground = match[2]
        .trim()
        .split(/\n{2,}/)
        .map((paragraph) => paragraph.trim())
        .filter(Boolean)
        .filter(
          (paragraph) =>
            !/这张卡|本卡|玩家|玩法|生成|图片|写作|创作|设计重点|世界的反差来自/.test(
              paragraph,
            ),
        )
        .join("\n\n");
      return publicBackground ? "【" + match[1] + "】" + publicBackground : "";
    })
    .filter(Boolean)
    .join("\n")
    .slice(0, 2200);
  return (
    sections ||
    String(reqBody?.scenarioDescription || "")
      .trim()
      .slice(0, 900)
  );
}

export function buildInteractionResponsePerformancePrompt(
  entityKind: string,
  sentenceTarget = DEFAULT_INTERACTION_REPLY_SENTENCE_TARGET,
) {
  const characterPerformanceRules =
    entityKind === "character"
      ? [
          "How to play this person:",
          "- Read the focused character dossier as an actor would. First understand what this person wants from the moment, what they will not say directly, how they treat the player at the current relationship, and what they cannot know.",
          "- Do not repeat dossier adjectives in the visible response. Turn them into choices: answering or dodging, approaching or keeping distance, finishing an action before speaking, changing the subject, asking back, offering partial help, or protecting face.",
          "- Speech examples show the character's reaction pattern, not lines that must be copied. Never paste an example simply because a keyword matches.",
          "- Keep inner thoughts private unless the character says them. Let the player infer attitude from words, pauses, gaze, posture, distance, and what the character chooses to do.",
          "Character performance length:",
          `- This is one complete response from a living character, not a short chat-app line. Aim for about ${Math.max(1, sentenceTarget)} Chinese sentences in total across the beats; the player's interaction-length setting is the target for this turn.`,
          `- Use ${Math.min(8, Math.max(1, Math.ceil(Math.max(1, sentenceTarget) / 2)))}-${Math.min(8, Math.max(1, Math.ceil(Math.max(1, sentenceTarget) / 1.5)))} beats when needed. A beat may contain a short action, a pause, a line of dialogue, a change of gaze or posture, and the immediate reaction that follows.`,
          "- Each beat must add a new observable action, line, hesitation, interruption, relationship step, or piece of information. Do not stretch the answer with repeated emotion labels or scenery.",
          "- Keep the performance open at the end: stop after the character has responded and left a clear space for the player's next reply.",
          "- Portrait choices belong to the acting: choose a valid portrait variant or mood for the current beat when one fits; never mention this instruction in the visible text.",
          "- Good structure example (the subject is illustrative, not a fixed script): the character pauses what they are doing; answers part of the question; looks aside before withholding something; changes stance when the player presses; gives one concrete detail; then asks what the player intends to do.",
          "- Bad structure example: ten sentences that only repeat that the character is surprised, looks at the player, and feels mysterious, without a new action, answer, or relationship change.",
        ]
      : [];
  return [
    "玩家正在场景里和眼前的人或物互动。直接写这一次交谈、查看或使用接下来发生了什么，然后停在玩家可以继续回应的位置。",
    `当前对象类型：${entityKind || "未知"}。只写这个对象在此刻的直接回应。`,
    "不要替玩家补写新的决定、长篇心理或下一步行动；不要把一个小互动扩成任务介绍或章节总结。",
    "通用判断例子：",
    "- 人物正例：玩家问‘你为什么在这里？’，人物可以回避、反问或只说自己愿意透露的一部分，并配一个能看见的小动作。",
    "- 人物反例：玩家只问一句话，人物立刻宣告信任、交出全部秘密并加入队伍。",
    "- 非人物正例：玩家检查一扇锁着的门，就写门锁、阻碍和当前能做的事；普通门不会自己解释背景。",
    "- 非人物反例：玩家摸一块石头，却写成石头有意识、发布任务或自动给予奖励。",
    "- 只有当前条件真的改变了对象状态时，才填写对应的状态、物品、任务或热点更新。",
    "- Do not write the player's inner thoughts, feelings, plans, or long dialogue. You may only mention minimal observable player-side effects when the current input or verified item/payment makes them unavoidable.",
    "- Always anchor the response in the focused entity, current scene, verified selected inventory/payment, current world state, and recent interaction history. Do not reset the relationship or ignore what just happened.",
    "- Every useful response should create at least one small interaction gain: a concrete answer, refusal, follow-up question, warning, condition, bargain, revealed attitude, clue, blocker, consequence, changed affordance, or next handle.",
    "- 避免客服口吻、百科解释和抽象总结。使用具体的在场动作、说话、阻碍和结果。",
    "",
    "Character-focused rules:",
    "- Apply these only when the entity type is character.",
    "- A character is a living actor, not a personality-label repeater or a plot-delivery tool. Before writing, silently check what this actor knows, does not know, wants, fears, protects, misunderstands, or tries to get from this moment.",
    "- The response may mix spoken words with visible action, posture, distance, silence, interruption, hesitation, handling an item, refusing a handover, or changing tone. Actions must do something, not decorate the line.",
    "- Dialogue should sound like this character speaking in this relationship and pressure, not like a narrator, system message, translation script, or formal essay.",
    "- Characters may refuse, dodge, bargain, lie, misunderstand, ask back, keep face, protect themselves, or give only partial information when that fits their knowledge, motive, relationship, and mood.",
    "- Do not make trust, love, hostility, confession, forgiveness, surrender, or cooperation jump too far in one response. Let relationship changes move by a small believable step unless the current verified action truly warrants more.",
    ...characterPerformanceRules,
    "",
    "Object / mechanism / clue / threat / background rules:",
    "- Apply these when the entity type is item, mechanism, clue, threat, or background.",
    "- Do not make ordinary objects speak, think, explain themselves, or act like NPCs unless the scenario explicitly says they are sentient, haunted, AI-driven, or magical.",
    "- The response should be inspection/use feedback: what the player can read, notice, touch, trigger, fail to move, unlock, damage, risk, spend, receive, or learn from this focused entity.",
    "- For usable or conditionally obtainable things, state the current blocker or affordance in-world: ownership, lock, fixed mounting, missing tool, danger, social risk, password, payment, heat, weight, noise, or required permission.",
    "- If selected inventory/payment is relevant, resolve whether it helps. If it succeeds, return the proper worldUpdates or hotspotUpdates; if it fails, explain the concrete reason without consuming items or money unless the response says they were truly spent.",
    "- If an object is private/owned or cannot visually disappear from the panorama, prefer inspection, permission, clue, trade, or story consequence over simply adding it to inventory.",
    "",
    "Output discipline:",
    "- Return only the JSON requested below. Do not output analysis, checklist text, rule names, or hidden planning.",
  ].join("\n");
}

export function buildDialoguePrompt(reqBody: any) {
  if (reqBody.interactionCg === true) return buildObjectInteractionPrompt(reqBody);
  const gameplayPrompt = buildGameplayDialoguePrompt(reqBody);
  if (gameplayPrompt) return gameplayPrompt;
  const scheduleGuidance = String(reqBody?.scheduleGuidance || "")
    .trim()
    .slice(0, 360);
  const {
    currentScene,
    sceneHistory = [],
    settings,
    scenarioTitle,
    scenarioDescription,
    scenarioPrompt,
    scenarioOpeningPrompt,
    characterName,
    entityKind,
    entityName,
    interactionMode,
    playerText,
    dialogueHistory = [],
  } = reqBody;
  const resolvedEntityKind = normalizeInteractiveEntityKind(entityKind);
  const resolvedEntityName =
    String(entityName || characterName || "互动对象").trim() || "互动对象";
  const resolvedInteractionMode = normalizeInteractionMode(
    interactionMode,
    resolvedEntityKind,
  );
  const replySentenceTarget = normalizeInteractionReplySentenceTarget(
    settings?.interactionReplySentenceTarget,
  );
  const interactionReplyLengthPrompt = buildInteractionReplyLengthPrompt(
    replySentenceTarget,
    resolvedEntityKind,
  );
  const verifiedSelectedItems = normalizeSelectedInventoryItemsForAi(reqBody);
  const globalTextPrompt = compileGlobalPresets(settings, "text");
  const statusPanelPrompt = buildStatusPanelPrompt(reqBody, {
    allowWrites: true,
  });
  const worldStatePrompt = buildWorldStatePrompt(reqBody, {
    actorPerspective: true,
  });
  const selectedInventoryPrompt = buildSelectedInventoryPrompt(reqBody);
  const focusedHotspotPrompt = buildFocusedHotspotPrompt(reqBody);
  const scenarioStructurePrompt = buildScenarioStructurePrompt(reqBody);
  const characterProfilesPrompt = buildCharacterProfilesPrompt(
    reqBody,
    "dialogue",
  );
  const actorPerspectivePrompt = buildActorPerspectivePrompt(
    reqBody,
    "dialogue",
  );
  const interactionPerformancePrompt =
    buildInteractionResponsePerformancePrompt(
      resolvedEntityKind,
      replySentenceTarget,
    );
  const dialoguePortraitPrompt = buildDialoguePortraitPrompt(reqBody);
  const textContextPackPrompt = buildTextContextPackPrompt(
    reqBody,
    "dialogue",
    [
      "author_bible",
      "runtime_ledger",
      "actor_perspective",
      "director_board",
      "current_interaction",
      "recent_history",
    ],
  );
  const eventBoardMemoryPrompt = buildEventBoardMemoryPrompt(reqBody, {
    recentLimit: 6,
    longTermLimit: 5,
    summaryMaxLength: 700,
  });
  const compactHistory = Array.isArray(sceneHistory)
    ? sceneHistory.slice(-5).map((scene: any, index: number) => ({
        index: index + 1,
        title: scene.title,
        locationKey: scene.locationKey,
        summary: String(scene.narrativeText || "").slice(0, 360),
      }))
    : [];
  const compactDialogue = Array.isArray(dialogueHistory)
    ? dialogueHistory.slice(-8).map((turn: any) => ({
        role:
          turn.role === "player"
            ? "player"
            : turn.role === "narration"
              ? "narration"
              : "character",
        text: String(turn.text || "").slice(0, 420),
      }))
    : [];

  if (resolvedEntityKind === "character") {
    const performanceDossier = buildFocusedCharacterPerformanceDossier(reqBody);
    const characterRuntimeState = buildFocusedCharacterRuntimeState(reqBody);
    const worldBrief = buildCharacterDialogueWorldBrief(reqBody);
    const beatMin = Math.min(
      8,
      Math.max(1, Math.ceil(replySentenceTarget / 2)),
    );
    const beatMax = Math.min(
      8,
      Math.max(beatMin, Math.ceil(replySentenceTarget / 1.5)),
    );
    const immediateChangeLikely =
      verifiedSelectedItems.length > 0 ||
      /接受.{0,6}(任务|委托)|接下.{0,6}(任务|委托)|答应.{0,6}(任务|委托)|买下|卖给你|成交|现在付款|现在付钱|请治疗|请使用/.test(
        String(playerText || ""),
      );
    const immediateUpdateRules = immediateChangeLikely
      ? "这句话还涉及玩家真正拿出的物品、金钱、任务或其他会立刻改变的事实。只有事情在这轮确实发生时才填写 statusUpdates 或 worldUpdates；拒绝、只是展示、尚未成交时保持空数组。新任务必须写清可见要求和奖励，程序规则只能使用资料里已有的金钱、物品、状态和人物 id。"
      : "这轮只写人物此刻的回应，不在一轮普通交谈里突然改变长期关系、长期记忆或人物去向。";
    const ordinaryDialogueOutputRule = immediateChangeLikely
      ? ""
      : "普通交谈时，statusUpdates 和 worldUpdates 返回空数组。";
    return [
      "你正在扮演" +
        resolvedEntityName +
        "。玩家刚刚当面对他说了一句话，请写这个人此刻怎样回应，然后停下来等玩家继续。",
      "先把他当成一个具体的人，而不是负责介绍设定或发布任务的工具。看清他现在想得到什么、顾虑什么、愿意说到哪里，以及他和玩家目前是什么关系。让这些东西出现在他的回答、回避、停顿、视线、手上动作和距离变化里，不要直接复述性格标签，也不要替他公开没有说出口的内心。",
      "人物表演的正例：玩家问到一件他不愿谈的事，他可以停下手里的动作，只回答能确认的一部分，再反问玩家为什么忽然提起这件事。这样既回应了玩家，也保留了人物自己的顾虑。",
      "人物表演的反例：玩家只问一句话，他便解释全部身世、宣布完全信任玩家、主动发布任务，并用几句抽象旁白总结自己的复杂心情。",
      "这个世界叫“" +
        (scenarioTitle || "未命名世界") +
        "”。" +
        (worldBrief
          ? "\n人物可以把下面这些当作公共世界背景，但不能因此知道自己没有亲历或被告知的具体事件：\n" +
            worldBrief
          : ""),
      "眼前人物的档案：\n" + JSON.stringify(performanceDossier),
      "人物知道什么：\n" + actorPerspectivePrompt,
      characterRuntimeState
        ? "人物目前的关系、记忆和状态：\n" +
          JSON.stringify(characterRuntimeState)
        : "",
      "当前现场：\n" +
        JSON.stringify({
          title: currentScene?.title,
          narrativeText: String(currentScene?.narrativeText || "").slice(
            0,
            900,
          ),
          state: currentScene?.state,
        }),
      compactHistory.length
        ? "最近去过的地方：" + JSON.stringify(compactHistory)
        : "",
      compactDialogue.length
        ? "此前和这个人物的交谈：" + JSON.stringify(compactDialogue)
        : "",
      "玩家现在说：" +
        (String(playerText || "").trim() ||
          "（玩家刚刚打开互动，还没有说话。）"),
      verifiedSelectedItems.length
        ? "玩家这轮确实拿在手里的东西或金钱：" +
          JSON.stringify(verifiedSelectedItems)
        : "",
      scheduleGuidance
        ? "人物接下来已有的日程：" +
          scheduleGuidance +
          "。如果这会影响回答，让他用自己的说法自然提到；不要说出计时器、权重或系统规则。"
        : "",
      "这是一段完整的人物回应，不是聊天软件里的一小句。目标约 " +
        replySentenceTarget +
        " 个中文句子，可以按需要分成 " +
        beatMin +
        "-" +
        beatMax +
        " 个连续的小段。每一段都要增加新的回答、动作、犹豫、态度变化或具体信息；不要用不同说法重复同一种情绪。结尾给玩家留下继续回答的空间。",
      "不要替玩家补写新的台词、心理、决定或动作。人物只能使用自己亲历、亲眼看见、别人告诉他、玩家在交谈中说过或属于公共常识的信息；不知道的事可以承认不知道、猜测、误解或追问。",
      immediateUpdateRules,
      dialoguePortraitPrompt ||
        "这个人物目前没有可选立绘差分。portraitVariantId 和 portraitMood 返回空字符串。",
      [
        "只返回 JSON：",
        ordinaryDialogueOutputRule,
        JSON.stringify({
          text:
            "约 " +
            replySentenceTarget +
            " 句的自然人物表演，包含必要的台词与可见反应",
          portraitVariantId: "有可选立绘时填写已有 id，否则为空字符串",
          portraitMood: "与当前表演相符的简短情绪，否则为空字符串",
          statusUpdates: [],
          worldUpdates: [],
          hotspotUpdates: {},
        }),
      ]
        .filter(Boolean)
        .join("\n"),
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  return `
玩家刚刚在场景里对眼前的人或物说了话、做了动作，或者仔细查看了它。请直接写这件事接下来发生了什么，并停在一个玩家可以继续回应的位置。

只处理眼前这个对象，不续写整个故事，也不替玩家决定下一步。面对人物时，按照这个人的档案、亲身知识、当前关系和当下状态来演；面对物品时，只写玩家实际看见、碰到、触发或受到阻碍的结果。

通用判断例子（只解释边界）：
- 人物正例：玩家提出一个问题，人物可以回答一部分、反问或拒绝，并让语气和动作显示他为什么这样做。
- 人物反例：把人物写成无条件服从的任务发布器，或让他知道自己不可能知道的幕后信息。
- 物品正例：玩家检查一个锁，写清锁的可见状态、当前阻碍和能尝试的方向。
- 物品反例：把普通物品写成会思考、会说话的角色，或只用“似乎隐藏着秘密”代替实际可见结果。

${textContextPackPrompt}

Scenario:
Title: ${scenarioTitle || "Untitled scenario"}
Description: ${scenarioDescription || "No description."}
${scenarioStructurePrompt}
Core rules:
${scenarioPrompt || "Create an atmospheric Chinese interactive story and exploration scene."}
Opening seed:
${scenarioOpeningPrompt || "None."}
Global text presets:
${globalTextPrompt || "None."}

${statusPanelPrompt}

${worldStatePrompt}

${eventBoardMemoryPrompt}

${selectedInventoryPrompt}

${focusedHotspotPrompt}

${characterProfilesPrompt}

${actorPerspectivePrompt}

${interactionPerformancePrompt}

${dialoguePortraitPrompt}

Current scene:
${JSON.stringify({
  title: currentScene?.title,
  locationKey: currentScene?.locationKey,
  narrativeText: String(currentScene?.narrativeText || "").slice(0, 900),
  state: currentScene?.state,
  objects: Array.isArray(currentScene?.objects)
    ? currentScene.objects.slice(0, 8).map((object: any) => ({
        name: object.name,
        description: String(object.description || "").slice(0, 160),
        state: object.state,
      }))
    : [],
})}

Recent scene pages:
${JSON.stringify(compactHistory)}

Interaction page:
- Entity type: ${resolvedEntityKind}
- Entity name: ${resolvedEntityName}
- Interaction mode: ${resolvedInteractionMode}
- Legacy character name: ${String(characterName || resolvedEntityName || "对方").trim() || "对方"}
- Player input: ${String(playerText || "").trim() || "(玩家没有输入；根据实体类型生成自然的首次互动反馈)"}
- Server-verified selected inventory/payment this turn: ${JSON.stringify(verifiedSelectedItems)}
- If this verified selected list conflicts with prior dialogue history, the current verified list wins for this turn.
- Prior interaction page history: ${JSON.stringify(compactDialogue)}. History role "narration" means prior object/scene feedback, not a character speaking.
- Current fixed-schedule guidance: ${scheduleGuidance || "None."}

Rules:
- Return valid JSON only.
- Put the interaction response in "text", in simplified Chinese.
- If entity type is "character", "text" may include the character's spoken words, current action, and immediate reaction to the player.
- If entity type is "item", "mechanism", "clue", "threat", or "background", "text" must be inspection/use feedback from the player's in-scene interaction. Do not pretend the object speaks unless the scenario explicitly makes it sentient, an AI, haunted, or otherwise able to communicate.
- For character interactions, no character portrait or standee image is attached as model evidence. Use the character profile, status, history, and scene text instead.
- For non-character interactions, an image evidence attachment may be provided. Treat it as the focused object's visual evidence: use visible shape, material, readable marks, state, damage, affordances, and constraints, but do not invent hidden mechanisms beyond what the scene/status/player action supports.
- For non-character entities, do not write the target name as a speaker label, do not use first-person voice for the target, and do not use phrases like "它回答/它说/它问你". If the target is a screen, sign, paper, terminal, or recording, write what is displayed, printed, triggered, or played as observed evidence.
- Do not write speaker names, camera directions, scenery description, architecture, background objects, or unrelated narration.
- Keep action/reaction focused on this entity only.
- Keep it natural for the entity and current scene.
- Write like an in-scene interaction, not like a chat app bubble.
- Obey Actor perspective gate v1. If the entity is a character, do not reveal knowledge that only the player, another character, or the director system would know.
${interactionReplyLengthPrompt}
- If the player input is empty, write a context-aware first response: a character may speak/react; a non-character should reveal a concrete observation, affordance, risk, or result of careful inspection.
- The interaction must reflect relevant current status values. For example, relationship, mood, wounds, magic, danger, and quest status can affect tone, actions, and information access when those fields exist.
- For an ordinary character conversation, lasting relationship, character status and memory changes are reviewed in the nightly chronicle, not on close. Do not return those delayed changes in statusUpdates or character worldUpdates on every line.
- Immediate verified facts still happen now: money or inventory transfers, accepted gifts, quest offers/progress, durable clues, and hotspot pickup/use changes may use statusUpdates/worldUpdates when required.
- If no immediate persistent fact changed, return empty statusUpdates and worldUpdates arrays.
- Follow Current fixed-schedule guidance when present. Mention the upcoming obligation naturally in the character's own words or action; never expose timers, weights, prompts, or system rules.
- Main quests never have a time limit. A side quest may use timeLimitMinutes, but it must also provide visible requirements and explicit rewards that the runtime can display and verify.
- When a character offers a new quest, include that character's exact id in relatedCharacterIds and include settlementRule. The visible requirements/rewards must describe the same concrete values and items used by settlementRule. The program will show Accept/Reject and will not add the quest to the active list until the player accepts.
- A quest settlementRule is program-owned: use only real money, inventory items, existing status ids, time, and the quest itself. Its effects must contain the concrete reward plus completion of that same quest. Never use prose interpretation, dialogue quality, combat narration, or an invented flag as a condition.
- For NPC gifts or trades, only add an inventory item when the character plausibly gives/sells a carried item or a service result. Do not add a scene-anchored private object that would visibly remain in the panorama after being "taken".
- For purchases, require selected money in the verified inventory/payment list and enough worldState.money.amount. If the purchase succeeds, return a money remove update for the price and an inventory add update for the gained item.
- For direct cash gifts, tips, bribes, donations, handovers, or payments, selected money in the verified list means the player really has taken that amount out this turn. If the focused character/entity accepts or takes it, return a money remove update for that amount. If refused, failed, or merely shown, do not remove it.
- Include hotspotUpdates only when the focused entity's pickup/use state actually changes, for example a blocked object becomes obtainable after the player uses a selected inventory item or solves the condition.
- Do not mark a thing as pickupMode="allowed" unless the current response clearly removes the blocker. If it is still owned, locked, fixed, dangerous, or socially blocked, keep or return pickupMode="requires_condition" with a concrete pickupDisabledReason.
- If the focused thing is obviously a private/owned scene object that cannot disappear from the current panorama (for example someone's wallet on a desk), prefer pickupMode="none" and explain that it should be handled as inspection/permission/story consequence rather than direct pickup.

JSON schema:
{
  "text": "entity-focused response only; character speech/action or object inspection/use feedback; no unrelated scenery description",
  "portraitVariantId": "optional id from Dialogue portrait options when available",
  "portraitMood": "optional short mood label such as neutral, alert, angry, soft, tired",
  "statusUpdates": [
    { "itemId": "existing_status_item_id", "stepDelta": "v2 only: integer -3..3", "operation": "legacy cards only", "value": "legacy cards only", "reason": "why this changed" }
  ],
  "worldUpdates": [
    { "kind": "money | inventory | quest | clue | character", "operation": "add | update | set | remove | complete | fail | move | relationship | memory", "id": "known id when updating", "name": "item or character name", "title": "quest or clue title", "heightCm": "100-240 numeric centimeters when creating a character", "amount": 1, "currencyName": "currency when kind=money", "description": "short description", "content": "clue or memory text", "progress": "quest progress", "questKind": "main | side", "requirements": ["visible concrete condition"], "rewards": ["explicit concrete reward"], "relatedCharacterIds": ["offering character id"], "timeLimitMinutes": "side quest duration only", "failureReason": "side quest timeout result", "settlementRule": { "id": "quest:exact_quest_id", "actionLabel": "交付任务", "requirements": [{ "kind": "money | inventory | player_status | character_status | quest | time", "amount": 1, "itemId": "exact id", "itemName": "exact name", "quantity": 1, "statusId": "exact id", "operator": "gte | lte | eq | neq", "value": 0, "characterId": "exact id", "questId": "exact id", "questStatus": "active | completed | failed | hidden" }], "costs": [{ "kind": "time | energy | money | inventory", "amount": 1, "itemId": "exact id", "itemName": "exact name" }], "effects": [{ "kind": "money | inventory | player_status | character_status | quest", "operation": "add | remove | set | complete | fail", "amount": 1, "itemId": "stable id", "itemName": "item name", "quantity": 1, "statusId": "exact id", "steps": 1, "characterId": "exact id", "questId": "same quest id" }], "repeat": { "mode": "once" } }, "reason": "why this changed" }
  ],
  "hotspotUpdates": {
    "objectClass": "optional: background | scene | independent | fixed",
    "pickupMode": "optional: none | allowed | requires_condition",
    "pickupDisabledReason": "optional Chinese current blocker; empty string only when pickupMode becomes allowed",
    "pickupItemId": "optional stable item id",
    "pickupItemName": "optional item name to put into inventory if picked up",
    "pickupItemType": "optional: common | consumable | key | quest | clue",
    "pickupQuantity": "optional integer 1-99",
    "pickupDescription": "optional short description",
    "pickupUsable": "optional boolean",
    "pickupRemoveHotspot": "optional boolean"
  }
}
`.trim();
}

export async function generateDialogueLineText(reqBody: any) {
  if (reqBody.interactionCg === true) return generateObjectInteractionText(reqBody);
  const startedAt = perfNowMs();
  const { settings, characterName, entityKind, entityName } = reqBody;
  const captureAudit =
    reqBody?.previewOnly === true && process.env.NODE_ENV !== "production";
  const focusedEntityKind = getFocusedInteractionEntityKind(reqBody);
  const dialoguePromptId = getDialoguePromptIdForEntityKind(focusedEntityKind);
  const gameplayContext = dialogueGameplayContext(reqBody);
  const testResponse = !gameplayContext && (
    createPickupMoneyTradeE2EResponse(reqBody) ||
    createInventoryEdgeE2EResponse(reqBody));
  const moneyHandover = !gameplayContext && !testResponse
    ? createDirectMoneyHandoverResponse(reqBody)
    : null;
  if (moneyHandover && !captureAudit) {
    try {
      const performed: any = await resolveConfirmedMoneyHandoverTurn(reqBody, moneyHandover, startedAt);
      const beatText = Array.isArray(performed.beats)
        ? performed.beats.map((beat: any) => String(beat?.text || "").trim()).filter(Boolean).join("\n")
        : "";
      const performedText = beatText || String(performed.text || "").trim();
      if (performedText) {
        return guardSceneAnchoredPickupLedger(
          {
            text: performedText,
            statusUpdates: performed.statusUpdates,
            worldUpdates: performed.worldUpdates,
            hotspotUpdates: performed.hotspotUpdates || {},
            portraitVariantId: performed.portraitVariantId || "",
            portraitMood: performed.portraitMood || "",
          },
          reqBody,
        );
      }
    } catch (error) {
      console.warn("[dialogue-hotspot:money-handover] performed reply failed, using fixed line", error);
    }
  }
  const e2eResponse = testResponse || moneyHandover;
  if (e2eResponse) {
    const guardedResponse = guardSceneAnchoredPickupLedger(
      e2eResponse,
      reqBody,
    );
    logPerf("dialogue-hotspot-api:e2e", startedAt, {
      entityKind: normalizeInteractiveEntityKind(entityKind),
      entityName: String(entityName || characterName || "").slice(0, 40),
      hotspotId: String(reqBody?.hotspot?.id || "").slice(0, 80),
      worldUpdates: guardedResponse.worldUpdates.length,
      hotspotUpdates: Object.keys(guardedResponse.hotspotUpdates).length,
    });
    return guardedResponse;
  }
  const prompt = applyRuntimePromptPatches(
    settings,
    buildDialoguePrompt(reqBody),
    {
      target: "text",
      promptId: dialoguePromptId,
      label: `dialogue hotspot text ${focusedEntityKind}`,
      rulebookInsertBefore: "只返回 JSON：",
    },
  );
  const objectVisionImages = await buildInteractionObjectVisionImages(reqBody);
  logPerf("dialogue-hotspot-vision:setup", startedAt, {
    entityKind: focusedEntityKind,
    imageCount: objectVisionImages.length,
    imageChars: objectVisionImages.map((image) => ({
      label: image.label,
      chars: String(image.url || "").length,
    })),
  });
  let rawText = "";
  let auditModel = "gemini-3.5-flash";
  let auditProvider = "gemini";

  if (
    settings?.textApiType === "custom" &&
    settings.textBaseUrl &&
    settings.textApiKey
  ) {
    const textModel =
      normalizeTokenStationModelAlias(
        settings.textBaseUrl,
        settings.textModel,
      ) || "gpt-5.6-sol";
    auditModel = textModel;
    auditProvider = "custom";
    const content: any[] = [{ type: "text", text: prompt }];
    for (const image of objectVisionImages) {
      content.push({ type: "text", text: `Image evidence: ${image.label}` });
      content.push({ type: "image_url", image_url: { url: image.url } });
    }
    const resp = await fetchWithRetry(
      resolveChatCompletionsUrl(settings.textBaseUrl),
      {
        method: "POST",
        headers: jsonHeaders(settings.textApiKey),
        body: JSON.stringify({
          model: textModel,
          messages: [
            {
              role: "user",
              content: objectVisionImages.length ? content : prompt,
            },
          ],
          temperature: 0.8,
        }),
      },
      {
        label: "dialogue hotspot text",
        retries: captureAudit ? 0 : 2,
        retryDelayMs: 2500,
        timeoutMs: 90000,
        retryStatuses: [429, 500, 502, 503, 504],
      },
    );
    const data = await safeFetchJson(resp, "dialogue hotspot text API");
    if (!resp.ok) {
      throw new Error(
        `Dialogue text API error ${resp.status}: ${JSON.stringify(data).slice(0, 500)}`,
      );
    }
    rawText = extractChatCompletionText(data);
  } else {
    const parts: any[] = [{ text: prompt }];
    for (const image of objectVisionImages) {
      parts.push({ text: `Image evidence: ${image.label}` });
      const [meta, base64] = image.url.split(",");
      const mimeType = meta.split(":")[1].split(";")[0];
      parts.push({ inlineData: { data: base64, mimeType } });
    }
    const response = await getAi().models.generateContent({
      model: "gemini-3.5-flash",
      contents: parts,
    });
    rawText = response.text || "";
  }

  let parsedText = rawText;
  let statusUpdates: any[] = [];
  let worldUpdates: any[] = [];
  let hotspotUpdates: any = {};
  let portraitVariantId = "";
  let portraitMood = "";
  let gameplayResult: ReturnType<typeof validateGameplayDialogueResult> = null;
  const portraitOptions = normalizeDialoguePortraitOptions(
    reqBody?.dialogueCharacterProfile,
  );
  const allowedPortraitIds = new Set(
    portraitOptions.map((option: any) => option.id),
  );
  try {
    const parsed = parseModelJson(rawText);
    if (parsed && typeof parsed === "object") {
      gameplayResult = validateGameplayDialogueResult(reqBody, parsed);
      parsedText = String(parsed.text || parsed.dialogue || "");
      statusUpdates = normalizeStatusUpdates(parsed.statusUpdates, reqBody, {
        allowWrites: true,
      });
      worldUpdates = normalizeWorldUpdates(parsed.worldUpdates, reqBody);
      hotspotUpdates = normalizeDialogueHotspotUpdates(
        parsed.hotspotUpdates || parsed.hotspotUpdate,
        reqBody,
      );
      const rawPortraitId = String(
        parsed.portraitVariantId || parsed.portraitId || "",
      ).trim();
      portraitVariantId = allowedPortraitIds.has(rawPortraitId)
        ? rawPortraitId
        : "";
      portraitMood = String(parsed.portraitMood || parsed.mood || "")
        .trim()
        .slice(0, 40);
    }
  } catch {
    if (gameplayContext) throw new Error("对方的行动回复格式不完整，请重试；本轮未改变物品或进度。");
    parsedText = rawText;
  }
  if (gameplayContext) {
    if (!gameplayResult) throw new Error("对方没有返回有效的行动回复；本轮未改变物品或进度。");
    parsedText = gameplayResult.text;
    statusUpdates = [];
    worldUpdates = [];
    hotspotUpdates = {};
  }
  if (!portraitVariantId && portraitOptions.length > 0) {
    const moodKey = characterProfileMatchKey(portraitMood);
    const canonicalMood = normalizeCharacterPortraitMood(portraitMood);
    const matchedByCanonicalMood = canonicalMood
      ? portraitOptions.find((option: any) =>
          [option.mood, option.label].some(
            (value) => normalizeCharacterPortraitMood(value) === canonicalMood,
          ),
        )
      : null;
    const matchedByMood =
      !matchedByCanonicalMood && moodKey
        ? portraitOptions.find((option: any) =>
            [option.mood, option.label].some(
              (value) => characterProfileMatchKey(value) === moodKey,
            ),
          )
        : null;
    const neutral = portraitOptions.find((option: any) =>
      [option.mood, option.label].some(
        (value) => normalizeCharacterPortraitMood(value) === "平静",
      ),
    );
    portraitVariantId =
      (matchedByCanonicalMood as any)?.id ||
      (matchedByMood as any)?.id ||
      (neutral as any)?.id ||
      (portraitOptions[0] as any)?.id ||
      "";
  }
  const replySentenceTarget = normalizeInteractionReplySentenceTarget(
    settings?.interactionReplySentenceTarget,
  );
  const text = normalizeDialogueLine(
    parsedText,
    entityName || characterName,
    getInteractionReplyMaxChars(replySentenceTarget),
  );
  if (!text) throw new Error("Dialogue model returned empty text.");
  logPerf("dialogue-hotspot-api", startedAt, {
    entityKind: normalizeInteractiveEntityKind(entityKind),
    entityName: String(entityName || characterName || "").slice(0, 40),
    characterName: String(characterName || "").slice(0, 40),
    textChars: text.length,
    statusUpdates: statusUpdates.length,
    worldUpdates: worldUpdates.length,
    hotspotUpdates: Object.keys(hotspotUpdates).length,
    portraitVariantId: portraitVariantId || undefined,
    portraitMood: portraitMood || undefined,
    visionImages: objectVisionImages.length,
  });
  const normalizedResult = { ...guardSceneAnchoredPickupLedger(
    {
      text,
      statusUpdates,
      worldUpdates,
      hotspotUpdates,
      portraitVariantId,
      portraitMood,
    },
    reqBody,
  ), ...(gameplayResult ? { gameplayActionId: gameplayResult.gameplayActionId } : {}) };
  return captureAudit
    ? {
        ...normalizedResult,
        audit: {
          prompt,
          rawText,
          normalized: normalizedResult,
          model: auditModel,
          provider: auditProvider,
          status: "success",
        },
      }
    : normalizedResult;
}
