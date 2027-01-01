import type { Express } from "express";
import { getAi } from "../../ai";
import { extractChatCompletionText, fetchWithRetry, jsonHeaders, normalizeTokenStationModelAlias, resolveChatCompletionsUrl, safeFetchJson } from "../../providerUtils";
import { applyRuntimePromptPatches, compileGlobalPresets } from "../../runtimePromptPatches";
import { AI_PROMPT_IDS } from "../../../shared/aiPromptCatalog";
import { prepareModelReferenceImage } from "../../modelReferenceImage";
import { parseModelJson } from "../../scene/imageUtils";
import { buildTextContextPackPrompt, buildEventBoardMemoryPrompt, buildStatusPanelPrompt, buildWorldStatePrompt, normalizeWorldUpdates, normalizeStatusUpdates } from "../../scene/worldState";
import { buildScenarioStructurePrompt, buildCharacterProfilesPrompt } from "../../scene/characterProfiles";
import { fallbackOptions, STABLE_FIRST_PERSON_CAMERA_PROMPT, parseCountPreference, getOpeningAnchorParts, normalizeScene, collectScenarioReferenceImages } from "./sceneUtils";



export function buildImagePositionInstruction(imagePosition: string | undefined) {
  if (imagePosition === "top") {
    return "Set the first segment to imageIndex 0. Only change imageIndex later if a later generated image is truly needed.";
  }
  if (imagePosition === "bottom") {
    return "Keep most segments on imageIndex 0, and use later image indexes near the final reveal or bottom part of the scene.";
  }
  if (imagePosition === "random") {
    return "Distribute imageIndex values naturally across the generated segments, while keeping the same imageIndex for nearby paragraphs that share one visual moment.";
  }
  return "Use imageIndex to switch visuals at natural story beats. Adjacent paragraphs in the same visual moment should share the same imageIndex.";
}


export function buildInitialOpeningAnchorPrompt(reqBody: any) {
  if (!reqBody?.forceInitial) return "";
  const { name, details } = getOpeningAnchorParts(reqBody);
  if (!name && !details) return "";
  return [
    "Opening scene hard anchor:",
    name
      ? `- This is the first playable scene. It must happen at this exact opening location: ${name}`
      : "",
    details ? `- Opening location details:\n${details}` : "",
    "- Do not replace the opening with a random famous city, generic shrine, generic white room, door-only liminal space, tourist landscape, or unrelated IP landmark unless the world card explicitly says so.",
    "- nextScene.title, nextScene.state.location, and nextScene.imagePrompt must describe this opening location itself, not a substitute place.",
    "- If the opening anchor is underspecified, invent a small concrete threshold that belongs to this scenario card's title, rules, and art style. Do not borrow a recognizable place from another game/anime.",
  ]
    .filter(Boolean)
    .join("\n");
}


export function buildScenePrompt(reqBody: any) {
  const {
    action,
    currentScene,
    sceneHistory = [],
    settings,
    scenarioTitle,
    scenarioDescription,
    scenarioPrompt,
    scenarioOpeningPrompt,
    scenarioImagePrompt,
    paragraphCount,
    imagePosition,
    forceInitial,
  } = reqBody;
  const targetParagraphCount = parseCountPreference(paragraphCount, 4, 1, 6);
  const targetImageCount = 1;
  const imagePositionInstruction = buildImagePositionInstruction(imagePosition);
  const globalTextPrompt = compileGlobalPresets(settings, "text");
  const globalImagePrompt = compileGlobalPresets(settings, "image");
  const statusPanelPrompt = buildStatusPanelPrompt(reqBody);
  const worldStatePrompt = buildWorldStatePrompt(reqBody);
  const scenarioStructurePrompt = buildScenarioStructurePrompt(reqBody);
  const characterProfilesPrompt = buildCharacterProfilesPrompt(
    reqBody,
    "story",
  );
  const textContextPackPrompt = buildTextContextPackPrompt(
    reqBody,
    "scene_generation",
    [
      "author_bible",
      "visual_bible",
      "runtime_ledger",
      "director_board",
      "current_interaction",
      "recent_history",
    ],
  );
  const eventBoardMemoryPrompt = buildEventBoardMemoryPrompt(reqBody, {
    recentLimit: 8,
    longTermLimit: 6,
    summaryMaxLength: 1000,
    includeActorWarning: false,
  });
  const initialOpeningAnchorPrompt = buildInitialOpeningAnchorPrompt(reqBody);

  const compactHistory = Array.isArray(sceneHistory)
    ? sceneHistory.slice(-8).map((scene: any, index: number) => ({
        index: index + 1,
        id: scene.id,
        title: scene.title,
        locationKey: scene.locationKey,
        state: scene.state,
        objects: scene.objects,
        summary: scene.narrativeText?.slice(0, 500),
      }))
    : [];

  return `
你是一名互动场景导演，正在接着玩家眼前发生的这一刻往下写。
玩家刚刚做了一个动作。先判断这个动作在当前地点真正造成了什么结果，再写出玩家此刻能看到、听到或得到的直接反馈；最后停在一个自然的下一步，让玩家自己决定怎么做。你不是在写世界百科，也不是替玩家决定下一段行动。

你会看到世界资料、人物资料和一个固定的结果格式。先把这一刻真正发生的内容想清楚，再把它填入格式；不要在给玩家看的文字或 imagePrompt 里解释坐标、热点、存档、生成流程或字段用途。

通用判断例子（只用于说明方法，不是固定题材）：
- 正例：玩家推开眼前的门，就写门内立刻能看到的空间变化，以及门边在场人物的反应；没有必要顺便发明一项远处的任务。
- 反例：玩家只是检查桌面，却替玩家决定拿走物品、答应交易，并把幕后组织和下一章剧情一次写完。
- 正例：玩家在原地观察同一扇窗，仍然保留原 locationKey，只更新观察结果；只有真正走进另一个空间时才换地点。

图片只负责表现当前画面。不要让图片里可能存在的线索替故事做决定，也不要把地图、UI 或后续互动安排写进 imagePrompt。

${textContextPackPrompt}

Scenario rules:
Title: ${scenarioTitle || "Untitled scenario"}
Description: ${scenarioDescription || "No short description was provided."}
${scenarioStructurePrompt}
Global text presets:
${globalTextPrompt || "None."}

Core scenario prompt:
${scenarioPrompt || "Create an atmospheric Chinese interactive story and exploration scene."}

Optional opening seed from the scenario card:
${scenarioOpeningPrompt?.trim() || "None."}

${initialOpeningAnchorPrompt}

Opening seed rule:
- The optional opening seed is only source material and constraints for the model.
- Even if an opening seed exists, still generate a fresh opening scene through this API.
- Do not copy the seed verbatim as the whole first scene unless the story logic genuinely needs a short quoted phrase from it.

Global visual style for imagePrompt:
${[globalImagePrompt, scenarioImagePrompt].filter(Boolean).join("\n") || "None."}

ImagePrompt camera rule:
${STABLE_FIRST_PERSON_CAMERA_PROMPT}

Scenario card generation settings:
- Target narrative segment count: ${targetParagraphCount}. Generate exactly ${targetParagraphCount} segment objects unless the action is a tiny failed attempt.
- Target image prompt count: 1. Generate one short Chinese imagePrompt for the whole current visual scene.
- Image position mode: single scene image. Keep every segment on imageIndex 0 unless this schema must clamp a returned value.
- Clue interaction mode: disabled. The legacy four-choice clue gate is archived and must not be generated.

${statusPanelPrompt}

${worldStatePrompt}

${eventBoardMemoryPrompt}

${characterProfilesPrompt}

交付前请在心里先理清当前小场景，再填写 JSON：
- 先确认玩家行动的直接结果，再决定当前确实需要出现的在场人物、物品和压力；不要为了填字段把无关对象塞进来。
- 只写这一刻能成立的场景和互动，不替玩家完成尚未做出的选择，也不把一次小行动扩写成完整章节。
- nextScene.sceneTags should list 2-6 stable lowercase tags such as "shrine", "shop", "home", "street", "forest", "danger", "night", "indoor", "outdoor", "private", "mechanism". These tags are later used by mechanical character movement, so keep them concrete.
- Treat the current scene as a small stage, not the whole world. A new scene should usually have 0-2 present characters; use 3 only when the story strongly needs a group.
- Do not force every preset/dossier character into a new scene. Dossier characters may appear only when their presenceRules, home, current story pressure, or the player's action makes it natural.
- Choose existing characters from a small suitable subset, not from the whole roster. Prefer home/current story pressure/activity-tag match/recent relationship. If nobody fits, create at most one temporary character, and only promote/key them when the story and player interest justify it.
- If a character is physically present now, return a kind="character" worldUpdate with presence="present", currentSceneId set to this scene id if known or omitted for the newly created scene, and currentLocationKey set to nextScene.locationKey.
- If a known character is plausible nearby but not visible, return presence="nearby" only when useful. Nearby characters are story material, not automatic stage participants.
- Only "home", shop, workplace, personal base, or special stronghold scenes should create fixed/high-probability NPC logic. Ordinary discovery scenes should usually avoid fixed NPCs.
- Known characters who are not in the current scene should stay away/nearby and must not join current interactions or events.
- If you create or update a recurring/promoted/key character, include stable movement hints on the character worldUpdate when known: homeSceneId/homeLocationKey, activityTags, appearanceFrequency="common | occasional | rare", importance="temporary | promoted | key", and promoted=true when applicable.
- nextScene.objects are the local scene ledger for interactable things and visible anchors. Each useful object should include state.entityKind and state.pickupMode.
- Object classes: objectClass="background" for things painted into the panorama and not detachable; objectClass="scene" for real interactive objects whose state can change; objectClass="independent" only for separate loose item entities with their own icon/cutout/id; objectClass="fixed" for installed/large/owned/private/static things.
- Object pickup modes: pickupMode="allowed" only for objectClass="independent" small loose unowned items that can become an inventory item without contradicting the static panorama; pickupMode="requires_condition" only when a tool/payment/permission/puzzle can plausibly unlock a scene object or yield a smaller independent item; pickupMode="none" for fixed, owned, private, large, installed, background, signage, walls, mechanisms, and anything that should not enter inventory.
- If a visible object belongs to a character or would still be painted in the panorama after pickup, prefer pickupMode="none" and make it inspection/use/story material rather than a directly obtainable item.
- For scene objects, state may include: entityKind, entityName, objectClass, interactionMode, pickupMode, pickupDisabledReason, pickupItemId, pickupItemName, pickupItemType, pickupQuantity, pickupDescription.
- If the player tries to take something that is only painted into the background, do not invent that the whole background object disappeared. Either block it, require permission/tool/payment, or reward a smaller independent result such as a key, note, coin, sample, or clue.

Narrative quality rules:
- Each segment must give the player something worth reading: concrete sensory detail, a changing threat, a useful clue, character reaction, or a tactical consequence.
- Avoid thin filler and static description. Every round should introduce pressure, conflict, risk, or a meaningful discovery.
- The final segment is the designed stopping point. It must be short, tense, and lead naturally into the action options or free input.
- The player should feel a clear question at the end: what to inspect, where to move, who to confront, or what risk to take.

Action option rule:
- Return 2-4 useful, scene-specific options. Fewer good options are better than filler.
- Options can inspect, talk, use, wait, move, or invite free action when appropriate.
- Do not generate generic system-category buttons such as “查看异常细节”, “询问或倾听”, “靠近可达位置”, or “检查可互动物”.
- The UI already supports free input and region selection, so do not use action options to pretend to be those tools.
- Do not include interaction.type="choice_gate", correctOptionId, wrongFeedback, or hidden-answer gating.

Current scene:
${currentScene ? JSON.stringify(currentScene).slice(0, 5000) : "None. This is the opening scene."}

Known reusable scene locations:
${JSON.stringify(compactHistory)}

Player action:
${forceInitial ? "START_INITIAL_SCENE" : action || "检查四周"}

Return only valid JSON. Use simplified Chinese for player-facing text.
JSON schema:
{
  "actionType": "observe | move | inspect | talk | use | wait | custom",
  "targetObjectId": "optional object id",
  "outcome": "success | failure | partial",
  "resultText": "short result summary",
  "statePatch": { "flags": {}, "inventory": [] },
  "statusUpdates": [
    { "itemId": "existing_status_item_id", "stepDelta": "v2 only: integer -3..3", "operation": "legacy cards only", "value": "legacy cards only", "reason": "why this changed" }
  ],
  "worldUpdates": [
    { "kind": "money | inventory | quest | clue | character", "operation": "add | update | set | remove | complete | fail | move | relationship | memory", "id": "known id when updating", "name": "item or character name", "title": "quest or clue title", "heightCm": "100-240 numeric centimeters when creating a character", "amount": 1, "currencyName": "currency when kind=money", "quantity": 1, "description": "short description", "content": "clue or memory text", "progress": "quest progress", "questKind": "main | side", "requirements": ["visible numeric/item/flag condition"], "rewards": ["explicit reward"], "timeLimitMinutes": "side quest duration only", "failureReason": "side quest timeout result", "presence": "present | nearby | away | unknown when kind=character", "homeSceneId": "optional stable home scene id", "homeLocationKey": "optional stable home locationKey", "activityTags": ["optional character activity tags"], "appearanceFrequency": "common | occasional | rare", "importance": "for character: preset | temporary | promoted | key; for clue: minor | normal | major", "promoted": false, "reason": "why this changed" }
  ],
  "needsNewImage": false,
  "nextScene": {
    "title": "location name",
    "subtitle": "current objective or moment",
    "locationKey": "stable_location_key",
    "narrativeText": "full readable prose matching the requested segments",
    "segments": [
      { "text": "paragraph 1", "imageIndex": 0 },
      { "text": "paragraph 2", "imageIndex": 0 }
    ],
    "state": {
      "location": "where the player is",
      "mood": "scene mood",
      "flags": {},
      "inventory": [],
      "characters": {},
      "world": {}
    },
    "sceneTags": ["shrine", "outdoor"],
    "objects": [
      { "id": "door", "name": "铁门", "description": "what can be interacted with", "state": { "entityKind": "item | clue | mechanism | background", "entityName": "铁门", "objectClass": "background | scene | independent | fixed", "interactionMode": "inspect | use", "pickupMode": "none | allowed | requires_condition", "pickupDisabledReason": "Chinese blocker when requires_condition", "pickupItemId": "optional inventory id", "pickupItemName": "optional inventory name", "pickupItemType": "common | consumable | key | quest | clue", "pickupQuantity": 1, "pickupDescription": "optional inventory description" } }
    ],
    "options": [
      { "id": "inspect_detail", "iconName": "Search", "label": "检查线索" },
      { "id": "act_on_current", "iconName": "Search", "label": "处理眼前目标" },
      { "id": "custom", "iconName": "PenLine", "label": "自由行动" }
    ],
    "imagePrompt": "一句短中文画面描述，只写这个地点、气氛、重要可见主体和必要状态变化。",
    "imagePrompts": [
      "第0张图的短中文画面描述",
      "需要多图时的第1张短中文画面描述"
    ]
  }
}

Rules:
- For the opening scene, create original playable prose and an original short location imagePrompt from the scenario card metadata.
- The segments array must use imageIndex values from 0 to ${Math.max(0, targetImageCount - 1)} only.
- imagePrompts must contain ${targetImageCount} short Chinese prompts. imagePrompt should equal imagePrompts[0].
- Keep imagePrompt short and visual. The image-generation route will add the world card art style, 360 panorama rule, first-person camera rule, and continuity constraints later.
- Omit interaction. The legacy choice_gate puzzle mode is archived.
- For ordinary inspection, dialogue, failed attempts, and small discoveries, set needsNewImage=false.
- Set needsNewImage=true only when location, character pose/composition, major object state, danger, or atmosphere changes visually.
- Do not create a new locationKey unless the player truly moves into or discovers a different physical place.
- If the action happens in the same place, keep the same locationKey/title and update only narrative state/options.
- Include actionable objects when they matter. Include only useful, scene-specific options; do not pad to a fixed count.
- If the player returns to an old scene, reuse its locationKey/title but produce fresh narrative text for what happens now.
- Include statusUpdates only for author-defined status fields listed above. If no status changed, return [].
- Include worldUpdates only for persistent facts that should appear in money, inventory, quests, clues, or characters. If no persistent fact changed, return [].
- Main quests never have a time limit. A side quest may use timeLimitMinutes, but it must also provide visible requirements and explicit rewards that the runtime can display and verify.
`.trim();
}


export async function generateSceneText(reqBody: any) {
  const { settings } = reqBody;
  const prompt = applyRuntimePromptPatches(
    settings,
    buildScenePrompt(reqBody),
    {
      target: "text",
      promptId: AI_PROMPT_IDS.sceneStory,
      label: "scene text generation",
    },
  );

  let rawText = "{}";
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
    let content: any = prompt;
    const imageRefs: any[] = [];
    for (const rawRef of collectScenarioReferenceImages(reqBody)) {
      const ref =
        typeof rawRef === "string" && rawRef.startsWith("data:image")
          ? await prepareModelReferenceImage(
              rawRef,
              "scene text scenario reference",
            )
          : rawRef;
      if (typeof ref === "string" && ref.startsWith("data:image")) {
        imageRefs.push({ type: "image_url", image_url: { url: ref } });
      }
    }
    if (imageRefs.length > 0) {
      content = [{ type: "text", text: prompt }, ...imageRefs];
    }

    try {
      const resp = await fetchWithRetry(
        resolveChatCompletionsUrl(settings.textBaseUrl),
        {
          method: "POST",
          headers: jsonHeaders(settings.textApiKey),
          body: JSON.stringify({
            model: textModel,
            messages: [{ role: "user", content }],
          }),
        },
        {
          label: "scene text generation",
          retries: 3,
          retryDelayMs: 3000,
          timeoutMs: 120000,
          retryStatuses: [429, 503],
          logAttempts: true,
        },
      );
      const data = await safeFetchJson(resp, "scene text API");
      if (!resp.ok) {
        throw new Error(
          `Scene text API error ${resp.status}: ${JSON.stringify(data).slice(0, 500)}`,
        );
      }
      rawText = extractChatCompletionText(data);
    } catch (error) {
      if (settings.textBaseUrl.includes("tokenstation.top")) {
        console.warn("TokenStation scene text unavailable:", error);
      }
      throw error;
    }
  } else {
    const parts: any[] = [{ text: prompt }];
    const addInlineData = (dataUrl: string) => {
      if (!dataUrl?.startsWith("data:image")) return;
      const [meta, base64] = dataUrl.split(",");
      const mimeType = meta.split(":")[1].split(";")[0];
      parts.push({ inlineData: { data: base64, mimeType } });
    };
    for (const rawRef of collectScenarioReferenceImages(reqBody)) {
      const ref =
        typeof rawRef === "string" && rawRef.startsWith("data:image")
          ? await prepareModelReferenceImage(
              rawRef,
              "scene text scenario reference",
            )
          : rawRef;
      addInlineData(ref);
    }

    const response = await getAi().models.generateContent({
      model: "gemini-3.5-flash",
      contents: parts,
      config: { responseMimeType: "application/json" },
    });
    rawText = response.text || "{}";
  }

  let parsed: any;
  try {
    parsed = parseModelJson(rawText);
  } catch (error) {
    const fallbackScene = extractReadablePreviewSegments(rawText, reqBody);
    if (!fallbackScene) throw error;
    const scene = normalizeScene(
      {
        ...fallbackScene,
        subtitle: "场景继续",
        options: fallbackOptions,
        imagePrompt:
          [reqBody.scenarioImagePrompt, fallbackScene.imagePrompt]
            .filter(Boolean)
            .join("\n") || "画面清晰干净。",
        imagePrompts: [
          [reqBody.scenarioImagePrompt, fallbackScene.imagePrompt]
            .filter(Boolean)
            .join("\n") || "画面清晰干净。",
        ],
      },
      reqBody,
    );
    scene.needsNewImage = true;
    return {
      actionType: reqBody.forceInitial ? "observe" : "custom",
      outcome: "partial",
      resultText: scene.narrativeText.slice(0, 240),
      statePatch: {},
      statusUpdates: [],
      worldUpdates: [],
      nextScene: scene,
      needsNewImage: true,
      imagePrompt: scene.imagePrompt,
    };
  }
  const rawScene = parsed.nextScene || parsed.scene || parsed;
  const scene = normalizeScene(rawScene, reqBody);
  scene.needsNewImage = Boolean(parsed.needsNewImage ?? rawScene.needsNewImage);

  return {
    actionType: parsed.actionType || "custom",
    targetObjectId: parsed.targetObjectId,
    outcome: ["success", "failure", "partial"].includes(parsed.outcome)
      ? parsed.outcome
      : "success",
    resultText: parsed.resultText || scene.narrativeText.slice(0, 240),
    statePatch: parsed.statePatch || {},
    statusUpdates: normalizeStatusUpdates(parsed.statusUpdates, reqBody),
    worldUpdates: normalizeWorldUpdates(parsed.worldUpdates, reqBody),
    nextScene: scene,
    needsNewImage: scene.needsNewImage,
    imagePrompt: parsed.imagePrompt || scene.imagePrompt,
  };
}


export function extractStreamingText(data: any): string {
  const choice = data?.choices?.[0];
  const delta = choice?.delta;
  const content = delta?.content ?? choice?.message?.content ?? choice?.text;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part: any) => {
        if (typeof part === "string") return part;
        if (typeof part?.text === "string") return part.text;
        if (typeof part?.content === "string") return part.content;
        return "";
      })
      .join("");
  }
  return "";
}


export function decodePreviewString(value: string) {
  try {
    return JSON.parse(`"${value}"`);
  } catch {
    return value
      .replace(/\\"/g, '"')
      .replace(/\\n/g, "\n")
      .replace(/\\r/g, "\r")
      .replace(/\\t/g, "\t");
  }
}


export function cleanPreviewSegment(text: string) {
  return text
    .replace(/^\s*(?:narrativeText|segments|text)\s*:\s*/i, "")
    .replace(/^[\s:：,，"'“”‘’{\[]+/, "")
    .replace(/[\s"',，。！？；：“”‘’}\]]+$/, "")
    .trim();
}


export function splitPreviewText(text: string) {
  return text
    .split(/\n{2,}/)
    .map(cleanPreviewSegment)
    .filter((segment) => /[\u4e00-\u9fff]/.test(segment) && segment.length > 8)
    .slice(0, 6);
}


export function extractReadablePreviewSegments(raw: string, reqBody: any) {
  const readableStart = raw.search(/"(segments|narrativeText)"\s*:/);
  if (readableStart < 0) return null;
  const readableRaw = raw.slice(readableStart);
  const matches = [
    ...readableRaw.matchAll(/"text"\s*:\s*"((?:\\.|[^"\\])*)"/g),
  ];
  const decoded = matches
    .map((match) => decodePreviewString(match[1]))
    .map(cleanPreviewSegment)
    .filter((text) => typeof text === "string" && text.trim().length > 0);

  let segments = decoded;
  if (segments.length === 0) {
    const narrativeMatch = readableRaw.match(
      /"narrativeText"\s*:\s*"((?:\\.|[^"\\])*)/,
    );
    if (narrativeMatch) {
      segments = splitPreviewText(decodePreviewString(narrativeMatch[1]));
    }
  }
  if (segments.length === 0) {
    const partialTextMatches = [
      ...readableRaw.matchAll(/"text"\s*:\s*"((?:\\.|[^"\\])*)/g),
    ];
    const lastPartialText = partialTextMatches.at(-1)?.[1];
    if (lastPartialText) {
      segments = splitPreviewText(decodePreviewString(lastPartialText));
    }
  }

  if (segments.length === 0) return null;

  const fallbackImagePrompt =
    reqBody.currentScene?.imagePrompt || "画面清晰干净。";

  return {
    id: reqBody.__streamPreviewId || "streaming_preview_scene",
    title:
      reqBody.currentScene?.title ||
      reqBody.scenarioTitle ||
      reqBody.activeScenario?.title ||
      "新场景",
    subtitle: "正在生成剧情",
    locationKey: reqBody.currentScene?.locationKey || "streaming_scene",
    narrativeText: segments.join("\n\n"),
    segments: segments.map((text) => ({ text, imageIndex: 0 })),
    state: reqBody.currentScene?.state || {},
    objects: [],
    options: [],
    imagePrompt: fallbackImagePrompt,
    imagePrompts: [fallbackImagePrompt],
    imageVariants: [],
    activeImageId: undefined,
    createdAt: Date.now(),
  };
}


export async function generateSceneTextStream(
  reqBody: any,
  onPartialScene: (scene: any) => void,
) {
  const { settings } = reqBody;
  if (!(
    settings?.textApiType === "custom" &&
    settings.textBaseUrl &&
    settings.textApiKey
  )) {
    return generateSceneText(reqBody);
  }

  const prompt = applyRuntimePromptPatches(
    settings,
    buildScenePrompt(reqBody),
    {
      target: "text",
      promptId: "generate-scene-stream",
      label: "scene text stream generation",
    },
  );
  const textModel =
    normalizeTokenStationModelAlias(settings.textBaseUrl, settings.textModel) ||
    "gpt-5.6-sol";
  let content: any = prompt;
  const imageRefs: any[] = [];
  for (const rawRef of collectScenarioReferenceImages(reqBody)) {
    const ref =
      typeof rawRef === "string" && rawRef.startsWith("data:image")
        ? await prepareModelReferenceImage(
            rawRef,
            "scene text stream scenario reference",
          )
        : rawRef;
    if (typeof ref === "string" && ref.startsWith("data:image")) {
      imageRefs.push({ type: "image_url", image_url: { url: ref } });
    }
  }
  if (imageRefs.length > 0) {
    content = [{ type: "text", text: prompt }, ...imageRefs];
  }

  const resp = await fetchWithRetry(
    resolveChatCompletionsUrl(settings.textBaseUrl),
    {
      method: "POST",
      headers: jsonHeaders(settings.textApiKey),
      body: JSON.stringify({
        model: textModel,
        messages: [{ role: "user", content }],
        stream: true,
      }),
    },
    {
      label: "scene text stream generation",
      retries: 2,
      retryDelayMs: 3000,
      timeoutMs: 180000,
      retryStatuses: [429, 503],
      logAttempts: true,
    },
  );

  if (!resp.ok || !resp.body) {
    const data = await safeFetchJson(resp, "scene text stream API");
    throw new Error(
      `Scene text stream API error ${resp.status}: ${JSON.stringify(data).slice(0, 500)}`,
    );
  }

  const decoder = new TextDecoder();
  let buffer = "";
  let rawText = "";
  let lastPreviewText = "";

  const pushPreview = () => {
    const preview = extractReadablePreviewSegments(rawText, reqBody);
    if (!preview || preview.narrativeText === lastPreviewText) return;
    lastPreviewText = preview.narrativeText;
    onPartialScene(preview);
  };

  for await (const chunk of resp.body as any) {
    buffer += decoder.decode(chunk, { stream: true });
    while (buffer.includes("\n")) {
      const lineBreak = buffer.indexOf("\n");
      const line = buffer.slice(0, lineBreak).trim();
      buffer = buffer.slice(lineBreak + 1);
      if (!line || !line.startsWith("data:")) continue;
      const payload = line.replace(/^data:\s*/, "");
      if (payload === "[DONE]") continue;
      try {
        const data = JSON.parse(payload);
        const delta = extractStreamingText(data);
        if (delta) {
          rawText += delta;
          pushPreview();
        }
      } catch {
        // Ignore malformed SSE fragments and keep reading; final JSON parse decides success.
      }
    }
  }

  const parsed = parseModelJson(rawText);
  const rawScene = parsed.nextScene || parsed.scene || parsed;
  const scene = normalizeScene(rawScene, reqBody);
  scene.needsNewImage = Boolean(parsed.needsNewImage ?? rawScene.needsNewImage);

  return {
    actionType: parsed.actionType || "custom",
    targetObjectId: parsed.targetObjectId,
    outcome: ["success", "failure", "partial"].includes(parsed.outcome)
      ? parsed.outcome
      : "success",
    resultText: parsed.resultText || scene.narrativeText.slice(0, 240),
    statePatch: parsed.statePatch || {},
    statusUpdates: normalizeStatusUpdates(parsed.statusUpdates, reqBody),
    worldUpdates: normalizeWorldUpdates(parsed.worldUpdates, reqBody),
    nextScene: scene,
    needsNewImage: scene.needsNewImage,
    imagePrompt: parsed.imagePrompt || scene.imagePrompt,
  };
}

export function registerGenerateSceneRoute(app: Express) {

  app.post("/api/generate-scene", async (req, res) => {
    try {
      if (req.body.stream) {
        res.setHeader("Content-Type", "application/x-ndjson");
        res.setHeader("Cache-Control", "no-cache");
        let streamedPreview = false;
        const writePreview = (partialScene: any) => {
          streamedPreview = true;
          const totalSegments = Math.max(1, partialScene.segments?.length || 1);
          const index = Math.max(0, totalSegments - 1);
          res.write(
            JSON.stringify({
              type: "segment-delta",
              sceneId: partialScene.id,
              index,
              text: partialScene.segments?.[index]?.text || "",
              totalSegments,
              partialScene,
            }) + "\n",
          );
        };

        let resolution;
        try {
          resolution = await generateSceneTextStream(req.body, writePreview);
        } catch (streamError) {
          if (streamedPreview) throw streamError;
          resolution = await generateSceneText(req.body);
        }

        const scene = resolution.nextScene;
        if (!streamedPreview) {
          const fullText =
            String(scene.narrativeText || "") ||
            (scene.segments || [])
              .map((segment: any) => segment?.text)
              .filter(Boolean)
              .join("\n\n");
          const chunkSize = Math.max(
            24,
            Math.min(56, Math.ceil(fullText.length / 18)),
          );
          for (
            let offset = chunkSize;
            offset < fullText.length;
            offset += chunkSize
          ) {
            const text = fullText.slice(0, offset);
            const partialScene = {
              ...scene,
              segments: [{ text, imageIndex: 0 }],
              narrativeText: text,
              options: [],
              objects: [],
              interaction: undefined,
              imageVariants: [],
              activeImageId: undefined,
            };
            res.write(
              JSON.stringify({
                type: "segment-delta",
                sceneId: scene.id,
                index: 0,
                text,
                totalSegments: 1,
                partialScene,
              }) + "\n",
            );
            await new Promise((resolve) => setTimeout(resolve, 45));
          }
        }
        res.write(
          JSON.stringify({
            type: "scene",
            scene: resolution.nextScene,
            resolution,
          }) + "\n",
        );
        res.end();
        return;
      }
      const resolution = await generateSceneText(req.body);
      res.json({ scene: resolution.nextScene, resolution });
    } catch (error: any) {
      console.error("Scene API Error:", error);
      if (req.body.stream && !res.headersSent) {
        res.setHeader("Content-Type", "application/x-ndjson");
      }
      if (res.headersSent) {
        res.write(
          JSON.stringify({
            type: "error",
            phase: "text",
            message: error?.message || "Scene generation failed",
          }) + "\n",
        );
        res.end();
      } else {
        res
          .status(500)
          .json({ error: error?.message || "Scene generation failed" });
      }
    }
  });
}
