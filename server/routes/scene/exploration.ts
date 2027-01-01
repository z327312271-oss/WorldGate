import { planOneResident } from "../../scene/residentPlan";
import type { Express } from "express";
import { getAi } from "../../ai";
import { extractChatCompletionText, fetchWithRetry, jsonHeaders, normalizeTokenStationModelAlias, resolveChatCompletionsUrl, safeFetchJson } from "../../providerUtils";
import { applyRuntimePromptPatches, compileGlobalPresets } from "../../runtimePromptPatches";
import { AI_PROMPT_IDS } from "../../../shared/aiPromptCatalog";
import { stripStageHarnessMarkersForStream } from "../../../shared/stageDirectorHarness";
import { perfNowMs, prepareModelEvidenceImages, logPerf, parseModelJson } from "../../scene/imageUtils";
import { buildTextContextPackPrompt, buildEventBoardMemoryPrompt, buildStatusPanelPrompt, cleanWorldText, cleanWorldLongText, buildWorldStatePrompt, worldItemTypes, normalizeWorldUpdates, getFocusedInteractionEntityKind, normalizeStatusUpdates, normalizeRegionInteractionPickupMode } from "../../scene/worldState";
import { buildScenarioStructurePrompt, buildCharacterProfilesPrompt } from "../../scene/characterProfiles";
import { getDialoguePromptIdForEntityKind, planRuntimeEventMines, planDirectorCards, resolveDirectedEventTurnText } from "../../scene/director";
import { normalizeInteractionMode, normalizeSpaceTopology, suggestLightInteractionHotspots, planLightSceneBlueprint, planLightSceneRegistry, planLightSceneDirectorEvent, placeLightSceneHotspots } from "../../scene/lightScene";
import { buildDialoguePrompt, generateDialogueLineText } from "../../scene/dialogue";
import { planEntryTransition, suggestPreloadEntry, placeReturnHotspot, placeOpeningHotspots } from "../../scene/entryHotspots";
import { planRuntimeRegion } from "../../scene/runtimeRegion";
import { STABLE_FIRST_PERSON_CAMERA_PROMPT, parseCountPreference, normalizeScene, streamConcurrentBatch } from "./sceneUtils";



export function buildRegionActionPrompt(reqBody: any) {
  const {
    currentScene,
    sceneHistory = [],
    regionAction = {},
    scenarioTitle,
    scenarioDescription,
    scenarioPrompt,
    scenarioImagePrompt,
    settings,
    paragraphCount,
  } = reqBody;
  const globalTextPrompt = compileGlobalPresets(settings, "text");
  const globalImagePrompt = compileGlobalPresets(settings, "image");
  const globalInteractionPrompt = compileGlobalPresets(settings, "interaction");
  const statusPanelPrompt = buildStatusPanelPrompt(reqBody, {
    allowWrites: true,
  });
  const worldStatePrompt = buildWorldStatePrompt(reqBody);
  const scenarioStructurePrompt = buildScenarioStructurePrompt(reqBody);
  const characterProfilesPrompt = buildCharacterProfilesPrompt(
    reqBody,
    "region",
  );
  const textContextPackPrompt = buildTextContextPackPrompt(
    reqBody,
    "region_action",
    [
      "author_bible",
      "visual_bible",
      "runtime_ledger",
      "director_board",
      "current_interaction",
      "recent_history",
      "image_evidence",
    ],
  );
  const eventBoardMemoryPrompt = buildEventBoardMemoryPrompt(reqBody, {
    recentLimit: 6,
    longTermLimit: 5,
    summaryMaxLength: 800,
    includeActorWarning: false,
  });
  const targetParagraphCount = parseCountPreference(paragraphCount, 3, 1, 5);
  const compactHistory = Array.isArray(sceneHistory)
    ? sceneHistory.slice(-5).map((scene: any, index: number) => ({
        index: index + 1,
        id: scene.id,
        title: scene.title,
        locationKey: scene.locationKey,
        summary: scene.narrativeText?.slice(0, 260),
      }))
    : [];
  const currentSceneBrief = currentScene
    ? {
        id: currentScene.id,
        title: currentScene.title,
        subtitle: currentScene.subtitle,
        locationKey: currentScene.locationKey,
        narrativeSummary: String(currentScene.narrativeText || "").slice(
          0,
          900,
        ),
        imagePrompt: currentScene.imagePrompt,
        state: currentScene.state,
        objects: Array.isArray(currentScene.objects)
          ? currentScene.objects.slice(0, 8).map((object: any) => ({
              id: object.id,
              name: object.name,
              description: String(object.description || "").slice(0, 180),
              state: object.state,
            }))
          : [],
        existingHotspots: Array.isArray(currentScene.hotspots)
          ? currentScene.hotspots.slice(0, 16).map((hotspot: any) => ({
              id: hotspot.id,
              type: hotspot.type,
              label: hotspot.label,
              x: hotspot.x,
              y: hotspot.y,
              yaw: hotspot.yaw,
              pitch: hotspot.pitch,
              targetSceneId: hotspot.targetSceneId,
              content: String(hotspot.content || "").slice(0, 180),
            }))
          : [],
      }
    : null;
  const worldSelection = {
    selection: regionAction.selection || {},
    worldPosition: regionAction.worldPosition || null,
    worldBounds: regionAction.worldBounds || null,
  };
  const declaredMode = String(
    regionAction.actionType || "inspect",
  ).toLowerCase();
  const modeInstruction =
    declaredMode === "alter"
      ? [
          "The player explicitly chose CHANGE THIS AREA.",
          "You MUST treat this as a local visual change request.",
          'Set interactionType="visual_patch", canEnter=false, shouldCreateLocation=false, needsNewImage=false.',
          "Generate a concise Chinese resultText and a strong English patchPrompt describing the visible result state inside the selected area after the player's action has already happened.",
          "For patchPrompt, isolate the player's intended semantic delta: what specific subject, property, state, or local effect should change. Preserve every other visible attribute of the target and surroundings unless it is a direct consequence of that delta.",
        ].join("\n")
      : declaredMode === "enter"
        ? [
            "The player explicitly chose GO HERE.",
            "Judge whether the selected region visually affords movement into, through, toward, closer to, behind, inside, or beyond it.",
            'If plausible, set interactionType="enter_scene", shouldCreateLocation=true, needsNewImage=true, and create a connected new scene.',
            "Only refuse with text_only when the crop is clearly decorative, blocked, sealed, or physically impossible as a destination.",
          ].join("\n")
        : [
            "The player explicitly chose INSPECT DETAILS.",
            "You MUST keep this as text-only local interaction.",
            'Set interactionType="text_only", canEnter=false, shouldCreateLocation=false, needsNewImage=false.',
            "Do not create a new location and do not create a patchPrompt.",
            "If the crop is a message board, notice board, task board, sign, label, paper, note, poster, book, screen, or other readable surface, and the player asks what it says, generate plausible in-world written content as Chinese observation text. Do not introduce a person holding, reading, or writing the content.",
          ].join("\n");

  return `
你是一名“框选区域判断员”。玩家从当前全景图里选了一块地方，并用一句话说明想做什么。你要先看清这块区域，再判断玩家的动作在现实空间里是否成立，最后给出这次动作的直接结果。

这次只处理玩家选中的区域，不替玩家写完整新章节，也不凭空设计看不见的地点。只有当玩家明确想前往、而画面确实支持进入或靠近时，才交付一个与当前地点相连的新场景；观察就留在原地，改变画面就只写局部变化。

通用判断例子（只解释边界，不规定固定对象）：
- 正例：框选一段敞开的楼梯并说“走上去”，可以判断为可接近的空间，并把它接成上层地点。
- 反例：框选一块装饰壁画并说“进去”，不能因为“墙”这个词就创造隐藏房间。
- 正例：框选一张纸并说“看看写了什么”，只反馈纸面上能读到或合理推断的内容，不创建拿纸的人。

${textContextPackPrompt}

Do not solve this by matching a fixed object category list. Do not ask whether the crop is a specific named object. Judge by visual affordance: what the selected region appears to allow the player to do inside the scene.

Attention priority:
P0 - Player intent and selected-region crop image. Use the crop to identify the exact target.
P1 - Current scene brief, image prompt, coordinates, selection bounds, and existing hotspots. Use them for spatial context, continuity, reachability, direction, and duplicate avoidance.
P2 - Scenario/world rules and visual style. Use them to stay in character and keep the image prompt stylistically stable.
P3 - Recent history. Use it only for continuity. It must not override the current visual evidence.

Image evidence supplied after this text:
Image 1: selected-region crop, highest detail and highest priority for recognizing what was selected.
Image 2: full previous/current panorama with the player's selection marker when available, secondary evidence for spatial context, framing, surrounding affordance, transition continuity, and visual style. Do not let Image 2 override the target recognized in Image 1.

P0 player intent:
- actionType: ${regionAction.actionType || "inspect"}
- actionText: ${regionAction.actionText || "互动框选区域"}

Mode lock:
${modeInstruction}

P1 selected coordinates:
${JSON.stringify(worldSelection)}

P1 current scene brief:
${JSON.stringify(currentSceneBrief)}

P2 scenario and style:
Title: ${scenarioTitle || "Untitled scenario"}
Description: ${scenarioDescription || "No description."}
${scenarioStructurePrompt}
Core rules:
${scenarioPrompt || "Create an atmospheric Chinese interactive story and exploration scene."}
Global text presets:
${globalTextPrompt || "None."}
Global visual style:
${[globalImagePrompt, scenarioImagePrompt].filter(Boolean).join("\n") || "None."}
Global interaction rules:
${globalInteractionPrompt || "None."}

ImagePrompt camera rule:
${STABLE_FIRST_PERSON_CAMERA_PROMPT}

${statusPanelPrompt}

${worldStatePrompt}

${eventBoardMemoryPrompt}

${characterProfilesPrompt}

P3 recent history and known reusable scene locations:
${JSON.stringify(compactHistory)}

Important rules:
- The selected image crop is the highest-priority evidence for target recognition. Current coordinates and scene text provide spatial context. Current and historical text are for continuity, but must not override visible evidence.
- Treat this request as a fresh judgment about this exact crop. Previous failed attempts, previous selected regions, or prior text saying that another area was blocked/false/unclear are not evidence about this new crop unless the same visual condition is clearly visible in the crop.
- Do not repeat a previous "cannot enter" conclusion just because recent story text mentioned darkness, bait, false entrances, or blocked areas. Re-evaluate the current crop from its visible affordance first.
- The player's written text is the concrete action inside the explicitly chosen mode. Do not reclassify the mode unless the mode is "enter" and the selected crop is clearly impossible as a destination.
- If an existing hotspot already covers the same target and points to a known targetSceneId, prefer reusing that target in your reasoning instead of inventing a duplicate destination.
- For actionType="enter", if the crop appears to be a reachable spatial target that the player could plausibly move into, through, onto, behind, inside, closer toward, or beyond, create a connected new location or a closer connected visual scene.
- "Enter" in this platform means spatial transition, not only crossing a literal boundary. It may mean moving across elevation, approaching a distant reachable area, moving toward a visible continuation, following a spatial affordance, or changing to a closer viewpoint when the crop affords movement.
- When actionType is "enter" and the crop visually affords entering or approaching a spatial area, set affordance to "enterable" or "approachable", canEnter=true, shouldCreateLocation=true, needsNewImage=true, and give nextScene a new locationKey even if the result is only a closer viewpoint in the same larger place.
- If the crop is uncertain but has strong visual depth, continuity, or a reachable path-like affordance, prefer cautious partial success: move closer or create a nearer connected scene instead of rejecting it outright.
- For actionType="inspect", keep the current location and generate text feedback only, even if the player text describes looking closer or checking something.
- For actionType="inspect" on readable surfaces such as boards, signs, notes, papers, labels, posters, books, screens, menus, notice boards, message boards, or task boards: answer what the surface contains. Invent/reveal concise world-appropriate written content, tasks, notes, clues, warnings, names, prices, or fragments when the image is not actually legible. Do not turn the result into a new person, a hand-held note, a narrator outside the scene, or a visual change.
- For actionType="alter", choose interactionType="visual_patch" even if the selected object could also be inspected or entered. Examples include opening/closing a window, breaking a sign, moving an object, changing clothing, damaging a visible character, turning on a lamp, cleaning/removing/adding a small visible detail, or any action whose main feedback should be a changed selected region in the current panorama.
- The player's text is a behavior/intention, not an image prompt. For visual_patch, translate the behavior into the visible result state after the action. Keep the patch focused on the selected target and the visible scene actor only when the current scene already has one.
  - For visual_patch, do not create a new location. Keep locationKey/title unchanged, set needsNewImage=false, and provide patchPrompt in English that describes only the desired changed state inside the selected area. Do not include output-format instructions in patchPrompt.
  - For visual_patch, separate the intended change from incidental attributes. If the player asks to change one semantic variable, do not silently alter other variables of the same target or its surroundings. Preserve target identity, location, scale, orientation, lighting relation, and any attributes not implied by the player's words.
  - For visual_patch on boards, signs, papers, labels, posters, books, or screens, if the intended change is written content, change only the writing on that surface. Do not add a person holding a note or standing in front of the target unless the player explicitly asked to add a visible person.
- If the crop is visibly blocked, sealed, collapsed, unreachable, purely decorative, or dangerous in a way that prevents movement, keep the current location and explain the failed/partial result.
- If actionType is "inspect", always keep the current location.
- If shouldCreateLocation=false, keep the exact same locationKey/title and set needsNewImage=false.
- If shouldCreateLocation=true, create a new stable locationKey/title, set needsNewImage=true, and set parentSceneId to the current scene id.
- For actionType="enter" and shouldCreateLocation=true, also return explorationPlan. This is the map/exploration director branch decision for the selected destination.
- explorationPlan.role:
  - "connector": transition-like places mainly used to move through the world, reveal reachability, or shift to a closer viewpoint.
  - "hub": map-node places that mainly reveal several possible next destinations.
  - "content_room": bounded destination places where the player should interact with in-scene subjects.
  - "encounter": a scene whose main purpose is meeting, danger, conflict, monster, chase, negotiation, or social confrontation.
  - "puzzle": a scene whose main purpose is mechanisms, clues, locks, riddles, investigation, or object logic.
- explorationPlan.visualGenerationMode:
  - Use "natural_panorama" for connector/hub scenes where the main fun is atmosphere, navigation, and discovering physically plausible next destinations. It should feel like a coherent map node adapted to the selected target's actual spatial type: enclosed rooms stay enclosed, while corridors, plazas, bridges, streets, transit spaces, or explicit hubs may show multiple visually distinct reachable affordances. Do not turn every destination into a hub, and do not force concrete in-scene interactable subjects.
  - Use "state_package" when this new scene needs concrete visible in-scene interactable objects/entities now: characters, NPCs, items, mechanisms, clues, threats, monsters, shopkeepers, puzzle devices, or other designed hotspots.
- explorationPlan.spaceTopology must classify the selected target before image generation:
  - "enclosed" for bounded rooms, shops, cabins, cells, offices, chambers, closets, or other interiors that should not grow unrelated extra exits.
  - "passage" for corridors, tunnels, stairs, elevator shafts, bridges, ducts, or route segments.
  - "hub" for plazas, junctions, transit nodes, lobbies, atriums, or places whose visible purpose is multiple connections.
  - "open_area" for outdoor streets, yards, platforms, terraces, rooftops, or broad exterior areas.
  - "unknown" when the crop and text do not justify a stronger claim; unknown should be conservative.
- explorationPlan.interactionDensity: "none" or "light" for mostly navigational scenes; "full" for scenes that should run the interaction-object state package.
- For a new or closer visual scene, write nextScene.imagePrompt as one short Chinese location sentence: what kind of place it is, its mood, a few defining visible features, and any essential subject/object state.
- Keep nextScene.imagePrompt focused on the local visible place. The image route adds world style, camera rules, panorama wording, and continuity later.
- If explorationPlan.visualGenerationMode is "natural_panorama", imagePrompt should describe a playable place, not an interactable lineup or material sheet.
- If explorationPlan.visualGenerationMode is "state_package", imagePrompt may mention the kind of important characters/items/mechanisms that belong there, but do not imply every background person or prop must become interactable.
- Avoid random scene jumps. The new place must be spatially connected to what is visible in the selected crop.
- Use simplified Chinese for all player-facing text.
- Generate ${targetParagraphCount} readable paragraphs as one current book page. Give conflict, consequence, or a useful discovery.

Return only valid JSON:
{
  "recognizedTarget": "neutral visual description of what the selected crop appears to be",
  "interactionType": "enter_scene | visual_patch | text_only",
  "affordance": "enterable | approachable | inspectable | blocked | unclear",
  "canEnter": false,
  "shouldCreateLocation": false,
  "reason": "short reason based on visual affordance, not keyword matching",
  "actionType": "observe | move | inspect | custom",
  "targetObjectId": "selected_region",
  "outcome": "success | failure | partial",
  "resultText": "short summary in Chinese",
  "patchPrompt": "English result-state prompt only when interactionType is visual_patch. Describe the smallest visible result-state delta that satisfies the player's intention, preserving all unrelated attributes of the target and surroundings. Do not mention output size, crop-only output, full panorama output, UI, masks, or borders.",
  "evidenceUsed": {
    "crop": "what Image 1 showed",
    "coordinates": "what the selection/world coordinates imply about position or reachability, if useful",
    "textContext": "which current-scene facts mattered, if any",
    "decision": "why this becomes a new location or remains local"
  },
  "statePatch": {},
  "explorationPlan": {
    "role": "connector | hub | content_room | encounter | puzzle",
    "interactionDensity": "none | light | full",
    "visualGenerationMode": "natural_panorama | state_package",
    "spaceTopology": "enclosed | passage | hub | open_area | unknown",
    "reason": "Chinese reason for this branch choice",
    "navigationFocus": ["places/routes the player may want to enter next"],
    "inSceneInteractionFocus": ["characters, items, mechanisms, clues, threats, background events, etc. that should be interactable now if any"],
    "ambientLifeGuidance": "一句短中文背景生活感提示"
  },
  "statusUpdates": [
    { "itemId": "existing_status_item_id", "stepDelta": "v2 only: integer -3..3", "operation": "legacy cards only", "value": "legacy cards only", "reason": "why this changed" }
  ],
  "worldUpdates": [
    { "kind": "money | inventory | quest | clue | character", "operation": "add | update | set | remove | complete | fail | move | relationship | memory", "id": "known id when updating", "name": "item or character name", "title": "quest or clue title", "heightCm": "100-240 numeric centimeters when creating a character", "amount": 1, "currencyName": "currency when kind=money", "description": "short description", "content": "clue or memory text", "progress": "quest progress", "questKind": "main | side", "requirements": ["visible numeric/item/flag condition"], "rewards": ["explicit reward"], "timeLimitMinutes": "side quest duration only", "failureReason": "side quest timeout result", "reason": "why this changed" }
  ],
  "needsNewImage": false,
  "nextScene": {
    "title": "location name",
    "subtitle": "current objective or moment",
    "locationKey": "stable_location_key",
    "narrativeText": "full Chinese prose",
    "segments": [
      { "text": "paragraph 1", "imageIndex": 0 }
    ],
    "state": {
      "location": "where the player is",
      "mood": "scene mood",
      "flags": {},
      "inventory": [],
      "characters": {},
      "world": {}
    },
    "objects": [
      { "id": "selected_region", "name": "框选区域", "description": "what the vision model recognized and why it supports or blocks the action", "state": {} }
    ],
    "options": [
      { "id": "inspect_region", "iconName": "Search", "label": "继续检查" },
      { "id": "custom", "iconName": "PenLine", "label": "自由行动" }
    ],
    "needsNewImage": false,
    "imagePrompt": "一句短中文地点画面描述。",
    "imagePrompts": [
      "短中文画面描述"
    ]
  }
}

Status rule:
- Include statusUpdates only for author-defined status fields listed above. If no status changed, return [].
- Include worldUpdates only for persistent facts that should appear in money, inventory, quests, clues, or characters. For inspect, add a clue only when the selected target reveals useful information, not generic mood.
`.trim();
}


export function normalizeRegionAffordance(value: any) {
  const affordance = String(value || "").toLowerCase();
  if (
    ["enterable", "approachable", "inspectable", "blocked", "unclear"].includes(
      affordance,
    )
  ) {
    return affordance;
  }
  return "unclear";
}


export function createRegionLocationKey(currentScene: any, recognizedTarget: string) {
  const base =
    String(currentScene?.locationKey || currentScene?.id || "region")
      .toLowerCase()
      .replace(/[^a-z0-9_\-\u4e00-\u9fa5]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 56) || "region";
  const target =
    String(recognizedTarget || "selected_area")
      .toLowerCase()
      .replace(/[^a-z0-9_\-\u4e00-\u9fa5]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 32) || "selected_area";
  return `${base}_${target}_${Date.now().toString(36)}`;
}


export const explorationRoles = new Set([
  "connector",
  "hub",
  "content_room",
  "encounter",
  "puzzle",
]);

export const interactionDensities = new Set(["none", "light", "full"]);

export const visualGenerationModes = new Set(["natural_panorama", "state_package"]);


export function normalizeStringArray(value: any, maxItems = 6) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .slice(0, maxItems)
    .map((item) => item.slice(0, 120));
}


export function inferExplorationIsConnector(
  reqBody: any,
  rawScene: any,
  recognizedTarget: string,
) {
  const text = [
    rawScene?.title,
    rawScene?.subtitle,
    rawScene?.locationKey,
    rawScene?.narrativeText,
    rawScene?.imagePrompt,
    recognizedTarget,
    reqBody.regionAction?.actionText,
  ]
    .filter(Boolean)
    .join("\n")
    .toLowerCase();
  return /街|路|道路|街道|街区|小巷|巷子|巷道|走廊|过道|通道|甬道|长廊|桥|楼梯|台阶|坡道|电梯|站台|月台|广场|交叉口|岔路|入口大厅|门厅|中庭|street|road|alley|lane|corridor|hallway|passage|path|bridge|stairs|stairwell|plaza|square|intersection|lobby|hub/.test(
    text,
  );
}


export function inferSpaceTopology(
  reqBody: any,
  rawScene: any,
  recognizedTarget: string,
  role?: string,
) {
  const action = String(
    reqBody?.regionAction?.actionText || rawScene?.createdByAction || "",
  ).toLowerCase();
  const text = [
    action,
    rawScene?.title,
    rawScene?.subtitle,
    rawScene?.locationKey,
    rawScene?.narrativeText,
    rawScene?.imagePrompt,
    recognizedTarget,
  ]
    .filter(Boolean)
    .join("\n")
    .toLowerCase();
  const enclosedPattern =
    /房间|房门|门内|室内|屋内|屋子|卧室|客厅|办公室|商店|店铺|小店|舱室|船舱|车厢|牢房|密室|储藏|仓库|库房|柜|room|chamber|shop|store|cabin|cell|office|interior|closet|warehouse/;
  const passagePattern =
    /走廊|过道|通道|甬道|长廊|楼梯|台阶|阶梯|坡道|电梯|梯井|桥|隧道|管道|门廊|corridor|hallway|passage|tunnel|stairs|stairwell|elevator|bridge|duct|shaft/;
  const hubPattern =
    /广场|枢纽|交叉|岔路|大厅|门厅|中庭|站台|车站|码头|集散|plaza|square|intersection|crossroad|junction|hub|station|terminal|lobby|atrium/;
  const openPattern =
    /室外|户外|街|道路|街区|庭院|院子|平台|露台|屋顶|荒野|森林|河岸|外环|open|outdoor|street|road|courtyard|platform|terrace|rooftop|field|exterior/;
  if (enclosedPattern.test(action)) return "enclosed";
  if (passagePattern.test(action)) return "passage";
  if (hubPattern.test(action)) return "hub";
  if (openPattern.test(action)) return "open_area";
  if (passagePattern.test(text)) return "passage";
  if (hubPattern.test(text) || role === "hub") return "hub";
  if (openPattern.test(text)) return "open_area";
  if (enclosedPattern.test(text)) return "enclosed";
  return "unknown";
}


export function normalizeExplorationPlan(
  raw: any,
  reqBody: any,
  rawScene: any,
  recognizedTarget: string,
  needsNewImage: boolean,
) {
  if (!needsNewImage) return null;
  const source = raw && typeof raw === "object" ? raw : {};
  const inferredConnector = inferExplorationIsConnector(
    reqBody,
    rawScene,
    recognizedTarget,
  );
  const rawRole = String(source.role || "").trim();
  const role = explorationRoles.has(rawRole)
    ? rawRole
    : inferredConnector
      ? "connector"
      : "content_room";
  const rawDensity = String(
    source.interactionDensity || source.density || "",
  ).trim();
  const interactionDensity = interactionDensities.has(rawDensity)
    ? rawDensity
    : role === "connector" || role === "hub"
      ? "light"
      : "full";
  const rawMode = String(
    source.visualGenerationMode || source.generationMode || "",
  ).trim();
  const visualGenerationMode = visualGenerationModes.has(rawMode)
    ? rawMode
    : interactionDensity === "full"
      ? "state_package"
      : "natural_panorama";
  const spaceTopology = normalizeSpaceTopology(
    source.spaceTopology ||
      source.spatialTopology ||
      source.topology ||
      source.containment,
    inferSpaceTopology(reqBody, rawScene, recognizedTarget, role),
  );

  return {
    role,
    interactionDensity,
    visualGenerationMode,
    spaceTopology,
    reason:
      String(source.reason || source.branchReason || "")
        .trim()
        .slice(0, 220) ||
      (visualGenerationMode === "natural_panorama"
        ? "该地点更像连接、街道或探索枢纽，先生成轻互动全景，不强制准备重互动状态包。"
        : "该地点需要当前场景内的具体重互动对象，继续生成互动对象状态包。"),
    navigationFocus: normalizeStringArray(
      source.navigationFocus || source.routes || source.nextDestinations,
    ),
    inSceneInteractionFocus: normalizeStringArray(
      source.inSceneInteractionFocus ||
        source.interactionFocus ||
        source.interactableFocus,
    ),
    ambientLifeGuidance: String(
      source.ambientLifeGuidance || source.ambientGuidance || "",
    )
      .trim()
      .slice(0, 320),
  };
}


export function normalizeRegionActionResolution(parsed: any, reqBody: any) {
  const currentScene = reqBody.currentScene;
  const rawScene = parsed.nextScene || parsed.scene || parsed;
  if (!rawScene.locationKey && currentScene?.locationKey) {
    rawScene.locationKey = currentScene.locationKey;
  }
  if (!rawScene.title && currentScene?.title) {
    rawScene.title = currentScene.title;
  }

  const intent = String(reqBody.regionAction?.actionText || "").toLowerCase();
  const declaredActionType = String(
    reqBody.regionAction?.actionType || "inspect",
  ).toLowerCase();
  const forcedInspect =
    declaredActionType === "inspect" || declaredActionType === "observe";
  const forcedAlter = declaredActionType === "alter";
  const forcedEnter = declaredActionType === "enter";
  const affordance = normalizeRegionAffordance(
    parsed.affordance ?? rawScene.affordance,
  );
  const modelCanEnter = Boolean(parsed.canEnter ?? parsed.shouldCreateLocation);
  const modelWantsLocation = Boolean(
    parsed.shouldCreateLocation ??
    parsed.needsNewImage ??
    rawScene.shouldCreateLocation ??
    rawScene.needsNewImage,
  );
  const locationChanged =
    Boolean(currentScene?.locationKey && rawScene.locationKey) &&
    currentScene.locationKey !== rawScene.locationKey;
  const recognizedTarget =
    typeof parsed.recognizedTarget === "string" &&
    parsed.recognizedTarget.trim()
      ? parsed.recognizedTarget.trim().slice(0, 120)
      : "框选区域";
  const rawInteractionType = String(
    parsed.interactionType || parsed.interaction || "",
  ).toLowerCase();
  const patchPrompt =
    typeof parsed.patchPrompt === "string" && parsed.patchPrompt.trim()
      ? parsed.patchPrompt.trim().slice(0, 1600)
      : "";
  const movementIntent = forcedEnter && /./.test(intent || "前往");
  const visualChangeIntent =
    forcedAlter ||
    (rawInteractionType === "visual_patch" && !forcedInspect && !forcedEnter);
  const visualSupportsMovement =
    affordance === "enterable" ||
    affordance === "approachable" ||
    modelCanEnter;
  const shouldForceSpatialLocation = Boolean(
    forcedEnter &&
    movementIntent &&
    visualSupportsMovement &&
    parsed.outcome !== "failure" &&
    (affordance === "enterable" ||
      affordance === "approachable" ||
      modelCanEnter),
  );

  if (forcedAlter && currentScene) {
    rawScene.locationKey = currentScene.locationKey;
    rawScene.title = currentScene.title;
    rawScene.needsNewImage = false;
  } else if (forcedInspect && currentScene) {
    rawScene.locationKey = currentScene.locationKey;
    rawScene.title = currentScene.title;
    rawScene.needsNewImage = false;
  } else if (shouldForceSpatialLocation && currentScene && !locationChanged) {
    rawScene.locationKey = createRegionLocationKey(
      currentScene,
      recognizedTarget,
    );
    rawScene.title =
      rawScene.title && rawScene.title !== currentScene.title
        ? rawScene.title
        : recognizedTarget === "框选区域"
          ? `${currentScene.title || "当前位置"}的近处`
          : recognizedTarget.slice(0, 18);
    rawScene.needsNewImage = true;
  }

  const finalLocationChanged =
    Boolean(currentScene?.locationKey && rawScene.locationKey) &&
    currentScene.locationKey !== rawScene.locationKey;
  const needsNewImage = Boolean(
    forcedEnter &&
    movementIntent &&
    visualSupportsMovement &&
    finalLocationChanged &&
    (modelWantsLocation || shouldForceSpatialLocation),
  );
  const effectivePatchPrompt =
    patchPrompt ||
    (forcedAlter
      ? [
          "The selected crop after the player's action has already happened.",
          `Player action: ${reqBody.regionAction?.actionText || "change this area"}.`,
          "Preserve the original scene style, perspective, lighting, material, scale, and local composition.",
          "Describe the desired changed state only, with no mask or output-format instructions. In-world text is encouraged when it belongs to the physical scene change.",
        ].join(" ")
      : "");
  const interactionType: "enter_scene" | "visual_patch" | "text_only" =
    forcedInspect
      ? "text_only"
      : forcedAlter
        ? "visual_patch"
        : needsNewImage
          ? "enter_scene"
          : effectivePatchPrompt && visualChangeIntent
            ? "visual_patch"
            : "text_only";

  if (!needsNewImage && currentScene) {
    rawScene.locationKey = currentScene.locationKey;
    rawScene.title = rawScene.title || currentScene.title;
  }

  rawScene.needsNewImage = needsNewImage;
  const scene = normalizeScene(rawScene, {
    ...reqBody,
    action: reqBody.regionAction?.actionText || "互动框选区域",
    currentScene,
    puzzleModeEnabled: false,
  });
  scene.needsNewImage = needsNewImage;
  scene.parentSceneId = needsNewImage
    ? currentScene?.id
    : currentScene?.parentSceneId;
  const explorationPlan = normalizeExplorationPlan(
    parsed.explorationPlan || rawScene.explorationPlan,
    reqBody,
    rawScene,
    recognizedTarget,
    needsNewImage,
  );
  scene.explorationPlan = explorationPlan;
  if (!needsNewImage && currentScene) {
    scene.locationKey = currentScene.locationKey;
  }
  const reason =
    typeof parsed.reason === "string" && parsed.reason.trim()
      ? parsed.reason.trim().slice(0, 180)
      : "";
  const selectedRegionObject = {
    id: "selected_region",
    name: "框选区域",
    description: [
      recognizedTarget,
      affordance !== "unclear" ? `affordance: ${affordance}` : "",
      reason,
    ]
      .filter(Boolean)
      .join(" | "),
    state: {
      recognizedTarget,
      affordance,
      canEnter: modelCanEnter,
      shouldCreateLocation: needsNewImage,
      reason,
      evidenceUsed: parsed.evidenceUsed,
      explorationPlan,
    },
  };
  scene.objects = [
    selectedRegionObject,
    ...(scene.objects || []).filter(
      (object: any) => object?.id !== "selected_region",
    ),
  ].slice(0, 8);

  return {
    actionType: parsed.actionType || (needsNewImage ? "move" : "inspect"),
    targetObjectId: parsed.targetObjectId || "selected_region",
    outcome: ["success", "failure", "partial"].includes(parsed.outcome)
      ? parsed.outcome
      : needsNewImage
        ? "success"
        : "partial",
    resultText: parsed.resultText || scene.narrativeText.slice(0, 240),
    statePatch: parsed.statePatch || {},
    statusUpdates: normalizeStatusUpdates(parsed.statusUpdates, reqBody, {
      allowWrites: true,
    }),
    worldUpdates: normalizeWorldUpdates(parsed.worldUpdates, reqBody),
    nextScene: scene,
    needsNewImage,
    imagePrompt: parsed.imagePrompt || scene.imagePrompt,
    interactionType,
    recognizedTarget,
    patchPrompt:
      interactionType === "visual_patch" ? effectivePatchPrompt : undefined,
    patchSize:
      reqBody.regionAction?.regionImageSize?.width &&
      reqBody.regionAction?.regionImageSize?.height
        ? `${Math.round(reqBody.regionAction.regionImageSize.width)}x${Math.round(reqBody.regionAction.regionImageSize.height)}`
        : undefined,
    explorationPlan,
  };
}


export const regionInteractionFocusVisualKinds = new Set([
  "character",
  "object",
  "paper",
  "screen",
  "device",
]);

export const regionInteractionFocusDisplayModes = new Set([
  "dialogue-portrait",
  "dialogue-bust",
  "inspect-object",
  "readable-panel",
]);


export function normalizeRegionInteractionEntityKind(value: unknown) {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  return normalized === "character" ? "character" : "item";
}


export function normalizeRegionInteractionFocusKind(
  value: unknown,
  entityKind: string,
  interactionMode: string,
) {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  if (regionInteractionFocusVisualKinds.has(normalized)) return normalized;
  if (entityKind === "character") return "character";
  if (entityKind === "mechanism" || interactionMode === "use") return "device";
  if (entityKind === "clue") return "paper";
  return "object";
}


export function normalizeRegionInteractionDisplayMode(
  value: unknown,
  focusVisualKind: string,
) {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  if (normalized === "dialogue-bust") return "dialogue-portrait";
  if (regionInteractionFocusDisplayModes.has(normalized)) return normalized;
  if (focusVisualKind === "character") return "dialogue-portrait";
  if (focusVisualKind === "paper" || focusVisualKind === "screen")
    return "readable-panel";
  return "inspect-object";
}


export function buildRegionInteractionHotspotPrompt(reqBody: any) {
  const {
    currentScene,
    sceneHistory = [],
    settings,
    scenarioTitle,
    scenarioDescription,
    scenarioPrompt,
    scenarioImagePrompt,
    regionAction = {},
  } = reqBody;
  const globalTextPrompt = compileGlobalPresets(settings, "text");
  const globalImagePrompt = compileGlobalPresets(settings, "image");
  const globalInteractionPrompt = compileGlobalPresets(settings, "interaction");
  const statusPanelPrompt = buildStatusPanelPrompt(reqBody);
  const worldStatePrompt = buildWorldStatePrompt(reqBody);
  const scenarioStructurePrompt = buildScenarioStructurePrompt(reqBody);
  const characterProfilesPrompt = buildCharacterProfilesPrompt(
    reqBody,
    "region",
  );
  const textContextPackPrompt = buildTextContextPackPrompt(
    reqBody,
    "region_interaction_hotspot",
    [
      "author_bible",
      "visual_bible",
      "runtime_ledger",
      "director_board",
      "current_interaction",
      "recent_history",
      "image_evidence",
    ],
  );
  const eventBoardMemoryPrompt = buildEventBoardMemoryPrompt(reqBody, {
    recentLimit: 6,
    longTermLimit: 5,
    summaryMaxLength: 800,
  });
  const compactHistory = Array.isArray(sceneHistory)
    ? sceneHistory.slice(-5).map((scene: any, index: number) => ({
        index: index + 1,
        title: scene.title,
        locationKey: scene.locationKey,
        summary: String(scene.narrativeText || "").slice(0, 320),
      }))
    : [];
  const currentSceneBrief = currentScene
    ? {
        id: currentScene.id,
        title: currentScene.title,
        subtitle: currentScene.subtitle,
        locationKey: currentScene.locationKey,
        narrativeSummary: String(currentScene.narrativeText || "").slice(
          0,
          900,
        ),
        imagePrompt: currentScene.imagePrompt,
        state: currentScene.state,
        objects: Array.isArray(currentScene.objects)
          ? currentScene.objects.slice(0, 10).map((object: any) => ({
              id: object.id,
              name: object.name,
              description: String(object.description || "").slice(0, 180),
              state: object.state,
            }))
          : [],
        existingHotspots: Array.isArray(currentScene.hotspots)
          ? currentScene.hotspots.slice(0, 18).map((hotspot: any) => ({
              id: hotspot.id,
              type: hotspot.type,
              label: hotspot.label,
              entityKind: hotspot.entityKind,
              entityName: hotspot.entityName,
              interactionMode: hotspot.interactionMode,
              pickupMode: hotspot.pickupMode,
              content: String(hotspot.content || "").slice(0, 180),
            }))
          : [],
      }
    : null;
  const knownWorldCharacters =
    reqBody.worldCharacters && typeof reqBody.worldCharacters === "object"
      ? Object.values(reqBody.worldCharacters)
          .slice(0, 20)
          .map((character: any) => ({
            id: character.id,
            name: character.name,
            currentSceneId: character.currentSceneId,
            currentLocationKey: character.currentLocationKey,
            role: character.role,
            stateLabel: character.currentStateLabel,
          }))
      : [];
  const worldSelection = {
    selection: regionAction.selection || {},
    worldPosition: regionAction.worldPosition || null,
    worldBounds: regionAction.worldBounds || null,
  };

  return `
你是一名画面对象识别员。玩家在当前全景图里框选了一个对象并选择“互动”。请只根据框选图和当前场景，判断这里实际看到了什么、玩家现在能对它做什么，以及第一次反馈应该说什么。

你不负责续写整段剧情，不负责设计新地点，也不负责替普通物品发明功能。你的结果会被程序登记成一个可点击对象，所以名称要具体、反馈要来自当前画面，不能把猜测写成事实。

通用判断例子（只解释判断方法）：
- 正例：框选到一个清楚可见的人，登记为人物，并写他此刻能看到的第一反应。
- 正例：框选到纸张、屏幕或牌子，登记为非人物对象，反馈它显示或写着什么。
- 反例：框选到一张普通桌子，却因为“互动”就编造隐藏商店、任务或可拾取奖励。
- 反例：框选区域看不清时，不能为了填满字段而断言精确型号、主人或隐藏机关。

${textContextPackPrompt}

Your job is not to continue the whole story and not to create a new location. Your job is to decide what the selected thing is, how the player can interact with it, and whether it can be picked up.

Image evidence supplied after this text:
Image 1: selected-region crop, highest priority.
Image 2: full panorama with selection marker when available, secondary context.

Player interaction:
- actionText: ${regionAction.actionText || "互动"}
- selected coordinates: ${JSON.stringify(worldSelection)}

Current scene:
${JSON.stringify(currentSceneBrief)}

Recent scene pages:
${JSON.stringify(compactHistory)}

Scenario and style:
Title: ${scenarioTitle || "Untitled scenario"}
Description: ${scenarioDescription || "No description."}
${scenarioStructurePrompt}
Core rules:
${scenarioPrompt || "Create an atmospheric Chinese interactive story and exploration scene."}
Global text presets:
${globalTextPrompt || "None."}
Global visual style:
${[globalImagePrompt, scenarioImagePrompt].filter(Boolean).join("\n") || "None."}
Global interaction rules:
${globalInteractionPrompt || "None."}

${statusPanelPrompt}

${worldStatePrompt}

${eventBoardMemoryPrompt}

${characterProfilesPrompt}

Known runtime characters:
${JSON.stringify(knownWorldCharacters)}

Classification rules:
- Do not default to character.
- entityKind="character" only when the crop clearly contains a person/creature/role actor, or the player explicitly asks to talk to a person in the selected region.
- entityKind="item" for every non-character target, including portable objects, readable clues, devices, mechanisms, threats, fixed scenery, signs, doors, screens, counters, murals, marks, machines, or background features.
- Preserve the specific non-character meaning with interactionMode, focusVisualKind, focusDisplayMode, pickupMode, and initialText instead of inventing extra entityKind values.
- If the crop is a board, notice board, task board, sign, label, paper, note, poster, book, menu, screen, terminal text, or readable surface, use entityKind="item", interactionMode="inspect", and focusVisualKind="paper" or "screen". Do not create a person holding a note or standing in front of it.
- If the target is a switch, control panel, terminal, lock, door mechanism, machine, shrine box, fuse box, password device, or other operated thing, use entityKind="item", interactionMode="use", and focusVisualKind="device".
- If the target is portable, concrete, and object-like, use entityKind="item"; pickupMode decides whether it can enter inventory.
- If the target is fixed scenery, signboard, wall mark, shop sign, door, window, counter, large machine, shrine, mural, or background feature, still use entityKind="item" with pickupMode="none".
- initialText is the first feedback shown immediately in the focus layer. It should answer the player's current intent. For readable surfaces, write plausible world-appropriate visible content directly.

Pickup rules:
- pickupMode="allowed": small loose portable item, clearly unowned/public/abandoned, can be directly taken now.
- pickupMode="requires_condition": potentially obtainable but blocked by ownership, payment, permission, lock, puzzle, danger, tool requirement, being fixed lightly, or social consequence.
- pickupMode="none": fixed environment, large/installed objects, signs/boards/walls/doors/machines, body parts, living characters, threats, purely informational surfaces, or anything that should not enter inventory.
- If pickupMode="requires_condition", pickupDisabledReason must say the exact current blocker in Chinese.
- Prefer not to create "owned by a specific character" scene items from a player-drawn region. If the crop could be a loose public/abandoned item, use allowed; if it is fixed, installed, readable, or private scene property, use none.
- Use pickupMode="requires_condition" mainly for tool/lock/puzzle/payment/permission blockers that can become true without contradicting the static panorama.
- If an object is obviously someone's private scene property and taking it would make the panorama lie (for example a wallet on Xiao Ming's desk that will remain visible), use pickupMode="none" rather than requires_condition.
- If an owner is truly needed, only name an owner that already exists in Known runtime characters/current scene. Otherwise use a generic owner such as 店家, 神社, 管理处, public staff, or organization. Do not invent a new owner character.
- pickupItemName should be the thing that would enter inventory if it becomes obtainable. Use existing worldState inventory facts to avoid duplicates.

Visual focus rules:
- focusVisualKind="character" for characters.
- focusVisualKind="paper" for notes, boards, signs, readable panels, task boards, books, posters, labels.
- focusVisualKind="screen" for digital screens/terminals.
- focusVisualKind="device" for mechanisms, switches, machines, locks, panels.
- focusVisualKind="object" for ordinary items/props.
- focusDisplayMode="readable-panel" for paper/screen, "dialogue-portrait" for character, otherwise "inspect-object".

Return only valid JSON:
{
  "recognizedTarget": "what the selected crop appears to be",
  "entityKind": "character | item",
  "entityName": "short in-world target name",
  "interactionMode": "dialogue | inspect | use",
  "label": "short hotspot label shown on scene",
  "initialText": "Chinese first feedback shown immediately in focus layer",
  "focusVisualKind": "character | object | paper | screen | device",
  "focusDisplayMode": "dialogue-portrait | inspect-object | readable-panel",
  "objectClass": "background | scene | independent | fixed",
  "pickupMode": "none | allowed | requires_condition",
  "pickupDisabledReason": "Chinese reason when requires_condition or useful fixed-object explanation",
  "pickupItemId": "optional stable id if obvious",
  "pickupItemName": "optional item name that would enter inventory",
  "pickupItemType": "common | consumable | key | quest | clue",
  "pickupQuantity": 1,
  "pickupDescription": "inventory description if pickup is possible or potentially possible",
  "pickupUsable": true,
  "pickupRemoveHotspot": true,
  "reason": "short Chinese reason for this plan",
  "confidence": 0.0
}
`.trim();
}


export function normalizeRegionInteractionHotspotPlan(parsed: any, reqBody: any) {
  const regionAction = reqBody.regionAction || {};
  const entityKind = normalizeRegionInteractionEntityKind(
    parsed?.entityKind || parsed?.kind || parsed?.role,
  );
  const rawName =
    parsed?.entityName ||
    parsed?.objectName ||
    parsed?.itemName ||
    parsed?.recognizedTarget ||
    regionAction.actionText ||
    "互动对象";
  const entityName = cleanWorldText(rawName, 40) || "互动对象";
  const interactionMode = normalizeInteractionMode(
    parsed?.interactionMode,
    entityKind,
  );
  const focusVisualKind = normalizeRegionInteractionFocusKind(
    parsed?.focusVisualKind || parsed?.visualKind,
    entityKind,
    interactionMode,
  );
  const focusDisplayMode = normalizeRegionInteractionDisplayMode(
    parsed?.focusDisplayMode || parsed?.displayMode,
    focusVisualKind,
  );
  const pickupMode = normalizeRegionInteractionPickupMode(
    parsed?.pickupMode || parsed?.takeMode || parsed?.collectMode,
    entityKind,
  );
  const rawObjectClass = cleanWorldText(
    parsed?.objectClass || parsed?.itemClass || parsed?.class,
    40,
  );
  const objectClass = ["background", "scene", "independent", "fixed"].includes(
    rawObjectClass,
  )
    ? rawObjectClass
    : pickupMode === "allowed"
      ? "independent"
      : pickupMode === "requires_condition"
        ? "scene"
        : entityKind === "item"
          ? "fixed"
          : undefined;
  const itemType = cleanWorldText(
    parsed?.pickupItemType || parsed?.itemType || parsed?.type,
    30,
  );
  const rawQuantity = Number(parsed?.pickupQuantity ?? parsed?.quantity ?? 1);
  const confidence = Number(parsed?.confidence);
  const pickupItemName =
    pickupMode === "none"
      ? cleanWorldText(parsed?.pickupItemName || "", 80)
      : cleanWorldText(
          parsed?.pickupItemName || parsed?.itemName || entityName,
          80,
        );

  return {
    recognizedTarget:
      cleanWorldText(parsed?.recognizedTarget, 120) || entityName,
    entityKind,
    entityName,
    interactionMode,
    label: cleanWorldText(parsed?.label, 60),
    initialText:
      cleanWorldLongText(
        parsed?.initialText || parsed?.content || parsed?.text,
        900,
      ) ||
      (entityKind === "character"
        ? `你把注意力放在${entityName}身上。`
        : `你把注意力放在${entityName}上。`),
    focusVisualKind,
    focusDisplayMode,
    objectClass,
    pickupMode,
    pickupDisabledReason: cleanWorldText(
      parsed?.pickupDisabledReason || parsed?.blockedReason,
      180,
    ),
    pickupItemId: cleanWorldText(parsed?.pickupItemId || parsed?.itemId, 80),
    pickupItemName,
    pickupItemType: worldItemTypes.has(itemType)
      ? itemType
      : focusVisualKind === "paper"
        ? "clue"
        : "common",
    pickupQuantity: Number.isFinite(rawQuantity)
      ? Math.max(1, Math.min(99, Math.floor(rawQuantity)))
      : 1,
    pickupDescription: cleanWorldLongText(
      parsed?.pickupDescription || parsed?.description,
      700,
    ),
    pickupUsable:
      typeof parsed?.pickupUsable === "boolean"
        ? parsed.pickupUsable
        : undefined,
    pickupRemoveHotspot:
      typeof parsed?.pickupRemoveHotspot === "boolean"
        ? parsed.pickupRemoveHotspot
        : true,
    reason: cleanWorldText(parsed?.reason, 220),
    confidence: Number.isFinite(confidence)
      ? Math.max(0, Math.min(1, confidence))
      : undefined,
  };
}


export function createRegionInteractionFallback(reqBody: any, error: unknown) {
  const actionText =
    cleanWorldText(reqBody?.regionAction?.actionText, 80) || "互动";
  const errorText =
    error instanceof Error ? error.message : String(error || "");
  if (errorText) {
    console.warn(
      "[region-interaction-hotspot:fallback]",
      errorText.slice(0, 600),
    );
  }
  return normalizeRegionInteractionHotspotPlan(
    {
      recognizedTarget: "框选对象",
      entityKind: "item",
      entityName:
        actionText
          .replace(/^(看看|查看|观察|检查|调查|互动|操作|触碰)/, "")
          .trim() || "框选对象",
      interactionMode: "inspect",
      focusVisualKind: "object",
      focusDisplayMode: "inspect-object",
      pickupMode: "none",
      initialText: `你把注意力放在这处框选对象上，准备进一步确认它和“${actionText}”有关的细节。`,
      reason: "互动对象识别接口失败，先按非人物对象保守创建。",
      confidence: 0,
    },
    reqBody,
  );
}


export async function planRegionInteractionHotspotText(reqBody: any) {
  const startedAt = perfNowMs();
  const { settings, regionAction = {} } = reqBody;
  const prompt = applyRuntimePromptPatches(
    settings,
    buildRegionInteractionHotspotPrompt(reqBody),
    {
      target: "text",
      promptId: AI_PROMPT_IDS.regionInteraction,
      label: "region interaction hotspot planner",
    },
  );
  const images = await prepareModelEvidenceImages(
    [
      {
        label: "selected crop, primary evidence",
        url: regionAction.regionImage,
      },
      {
        label:
          "full previous/current panorama with selection marker, secondary evidence",
        url: regionAction.markedImage || regionAction.fullImage,
      },
    ].filter(
      (image) =>
        typeof image.url === "string" && image.url.startsWith("data:image"),
    ),
  );

  let rawText = "{}";
  const buildOpenAiVisionContent = () => {
    const content: any[] = [{ type: "text", text: prompt }];
    for (const image of images) {
      content.push({ type: "text", text: `Image evidence: ${image.label}` });
      content.push({ type: "image_url", image_url: { url: image.url } });
    }
    return content;
  };

  const callOpenAiVisionJson = async (
    baseUrl: string,
    apiKey: string,
    model: string,
    label: string,
  ) => {
    const resp = await fetchWithRetry(
      resolveChatCompletionsUrl(baseUrl),
      {
        method: "POST",
        headers: jsonHeaders(apiKey),
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: buildOpenAiVisionContent() }],
          temperature: 0.35,
        }),
      },
      {
        label,
        retries: 2,
        retryDelayMs: 2500,
        timeoutMs: 120000,
        retryStatuses: [429, 500, 502, 503, 504],
      },
    );
    const data = await safeFetchJson(resp, `${label} API`);
    if (!resp.ok) {
      throw new Error(
        `${label} API error ${resp.status}: ${JSON.stringify(data).slice(0, 500)}`,
      );
    }
    return extractChatCompletionText(data);
  };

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
    rawText = await callOpenAiVisionJson(
      settings.textBaseUrl,
      settings.textApiKey,
      textModel,
      "region interaction hotspot planner",
    );
  } else {
    const parts: any[] = [{ text: prompt }];
    for (const image of images) {
      parts.push({ text: `Image evidence: ${image.label}` });
      const [meta, base64] = image.url.split(",");
      const mimeType = meta.split(":")[1].split(";")[0];
      parts.push({ inlineData: { data: base64, mimeType } });
    }
    const response = await getAi().models.generateContent({
      model: "gemini-3.5-flash",
      contents: parts,
      config: { responseMimeType: "application/json" },
    });
    rawText = response.text || "{}";
  }

  const parsed = parseModelJson(rawText);
  const plan = normalizeRegionInteractionHotspotPlan(parsed, reqBody);
  logPerf("region-interaction-hotspot-api", startedAt, {
    entityKind: plan.entityKind,
    entityName: plan.entityName,
    interactionMode: plan.interactionMode,
    pickupMode: plan.pickupMode,
    focusVisualKind: plan.focusVisualKind,
    imageCount: images.length,
  });
  return plan;
}


export function createRegionFallback(reqBody: any, error: unknown) {
  const currentScene = reqBody.currentScene;
  const actionText = reqBody.regionAction?.actionText || "互动框选区域";
  const actionType = String(
    reqBody.regionAction?.actionType || "",
  ).toLowerCase();
  const errorText =
    error instanceof Error ? error.message : String(error || "");
  if (errorText) {
    console.warn("[region-action:fallback]", errorText.slice(0, 600));
  }
  if (actionType === "enter") {
    const recognizedTarget = "玩家框选的可前往区域";
    const narrativeText = [
      `你把注意力集中在刚刚框选的区域，并执行“${actionText}”。`,
      "视觉判定接口刚才没有稳定返回。为了不丢掉这次明确的前往动作，系统先把它作为一个可恢复的新地点继续生成。",
      "旧场景的带框全景图会作为空间参考，后续的新场景会根据这个方向补齐背景、互动对象状态和互动点。",
    ].join("\n\n");
    const rawScene = {
      title:
        String(actionText)
          .replace(/[。！？\n\r].*$/g, "")
          .replace(/^(穿过|走进|进入|靠近|前往|来到|推开|钻过)/, "")
          .trim()
          .slice(0, 18) || "框选区域深处",
      subtitle: "视觉判定兜底进入",
      locationKey: createRegionLocationKey(currentScene, recognizedTarget),
      narrativeText,
      segments: [{ text: narrativeText, imageIndex: 0 }],
      state: {
        ...(currentScene?.state || {}),
        fallbackRegionEnter: true,
      },
      objects: [
        {
          id: "selected_region",
          name: "框选区域",
          description:
            "视觉判定接口失败后的前往兜底；使用玩家行动和带框旧图继续生成新地点。",
          state: { actionText, fallbackReason: errorText.slice(0, 240) },
        },
      ],
      options: [
        { id: "inspect_region", iconName: "Search", label: "继续检查" },
        { id: "custom", iconName: "PenLine", label: "自由行动" },
      ],
      imagePrompt: [
        `Player action: ${actionText}`,
        `Previous scene: ${currentScene?.title || "current location"}`,
        currentScene?.imagePrompt
          ? `Local continuity: ${currentScene.imagePrompt}`
          : "",
      ]
        .filter(Boolean)
        .join("\n"),
      needsNewImage: true,
      explorationPlan: {
        role: "content_room",
        interactionDensity: "full",
        visualGenerationMode: "state_package",
        spaceTopology: inferSpaceTopology(
          reqBody,
          currentScene,
          recognizedTarget,
          "content_room",
        ),
        reason:
          "视觉判定失败时保守沿用完整互动对象状态包流程，避免丢失旧功能。",
        navigationFocus: [],
        inSceneInteractionFocus: ["兜底生成可交互对象"],
        ambientLifeGuidance: "",
      },
    };

    return normalizeRegionActionResolution(
      {
        recognizedTarget,
        interactionType: "enter_scene",
        affordance: "approachable",
        canEnter: true,
        shouldCreateLocation: true,
        actionType: "move",
        outcome: "partial",
        reason:
          "Region judgment failed, but the player explicitly chose GO HERE.",
        resultText: narrativeText.slice(0, 240),
        needsNewImage: true,
        explorationPlan: rawScene.explorationPlan,
        nextScene: rawScene,
      },
      reqBody,
    );
  }

  const narrativeText = [
    `你把注意力集中在刚刚框选的区域，并尝试执行“${actionText}”。`,
    "视觉判定暂时没有稳定返回。系统先保留当前位置，只记录这次观察：那片区域像是藏着可疑细节，但还不足以确认它通向新的地点。",
  ]
    .filter(Boolean)
    .join("\n\n");

  const rawScene = {
    title: currentScene?.title || "当前场景",
    subtitle: "框选互动",
    locationKey: currentScene?.locationKey || "region_fallback_location",
    narrativeText,
    segments: [{ text: narrativeText, imageIndex: 0 }],
    state: currentScene?.state || {},
    objects: currentScene?.objects || [],
    options: [
      { id: "inspect_region", iconName: "Search", label: "继续检查" },
      { id: "custom", iconName: "PenLine", label: "自由行动" },
    ],
    imagePrompt: currentScene?.imagePrompt || "画面清晰干净。",
    imagePrompts: currentScene?.imagePrompts || [
      currentScene?.imagePrompt || "画面清晰干净。",
    ],
    needsNewImage: false,
  };

  return normalizeRegionActionResolution(
    {
      actionType: "inspect",
      outcome: "partial",
      resultText: narrativeText.slice(0, 240),
      needsNewImage: false,
      nextScene: rawScene,
    },
    reqBody,
  );
}


export async function resolveRegionActionText(reqBody: any) {
  const startedAt = perfNowMs();
  const { settings, regionAction = {} } = reqBody;
  const setupStartedAt = perfNowMs();
  const prompt = applyRuntimePromptPatches(
    settings,
    buildRegionActionPrompt(reqBody),
    {
      target: "text",
      promptId: AI_PROMPT_IDS.regionAction,
      label: "region action vision judgment",
    },
  );
  const images = await prepareModelEvidenceImages(
    [
      {
        label: "selected crop, primary evidence",
        url: regionAction.regionImage,
      },
      {
        label:
          "full previous/current panorama with selection marker, secondary evidence",
        url: regionAction.markedImage || regionAction.fullImage,
      },
    ].filter(
      (image) =>
        typeof image.url === "string" && image.url.startsWith("data:image"),
    ),
  );
  logPerf("region-vision:setup", setupStartedAt, {
    promptChars: prompt.length,
    imageCount: images.length,
    imageChars: images.map((image) => ({
      label: image.label,
      chars: String(image.url || "").length,
    })),
  });

  let rawText = "{}";
  const buildOpenAiVisionContent = () => {
    const content: any[] = [{ type: "text", text: prompt }];
    for (const image of images) {
      content.push({
        type: "text",
        text: `Image evidence: ${image.label}`,
      });
      content.push({ type: "image_url", image_url: { url: image.url } });
    }
    return content;
  };

  const callOpenAiVisionJson = async (
    baseUrl: string,
    apiKey: string,
    model: string,
    label: string,
  ) => {
    const contentStartedAt = perfNowMs();
    const content = buildOpenAiVisionContent();
    const bodyStartedAt = perfNowMs();
    const body = JSON.stringify({
      model,
      messages: [{ role: "user", content }],
    });
    logPerf("region-vision:body", bodyStartedAt, {
      model,
      bodyChars: body.length,
      promptChars: prompt.length,
      imageCount: images.length,
    });
    logPerf("region-vision:content", contentStartedAt, {
      contentItems: content.length,
    });
    const fetchStartedAt = perfNowMs();
    const resp = await fetchWithRetry(
      resolveChatCompletionsUrl(baseUrl),
      {
        method: "POST",
        headers: jsonHeaders(apiKey),
        body,
      },
      {
        label,
        retries: 2,
        retryDelayMs: 2500,
        timeoutMs: 180000,
        retryStatuses: [429, 500, 502, 503, 504],
      },
    );
    logPerf("region-vision:fetch", fetchStartedAt, {
      status: resp.status,
      ok: resp.ok,
      model,
    });
    const jsonStartedAt = perfNowMs();
    const data = await safeFetchJson(resp, `${label} API`);
    logPerf("region-vision:json", jsonStartedAt, {
      responseKeys:
        data && typeof data === "object" ? Object.keys(data).slice(0, 12) : [],
    });
    const extractStartedAt = perfNowMs();
    const text = extractChatCompletionText(data);
    logPerf("region-vision:extract", extractStartedAt, {
      rawTextChars: text.length,
    });
    return text;
  };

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
    rawText = await callOpenAiVisionJson(
      settings.textBaseUrl,
      settings.textApiKey,
      textModel,
      "region action vision judgment",
    );
  } else {
    const parts: any[] = [{ text: prompt }];
    for (const image of images) {
      parts.push({ text: `Image evidence: ${image.label}` });
      const [meta, base64] = image.url.split(",");
      const mimeType = meta.split(":")[1].split(";")[0];
      parts.push({ inlineData: { data: base64, mimeType } });
    }
    const response = await getAi().models.generateContent({
      model: "gemini-3.5-flash",
      contents: parts,
      config: { responseMimeType: "application/json" },
    });
    rawText = response.text || "{}";
  }

  const parseStartedAt = perfNowMs();
  const parsed = parseModelJson(rawText);
  logPerf("region-vision:parse", parseStartedAt, {
    rawTextChars: rawText.length,
    topLevelKeys:
      parsed && typeof parsed === "object"
        ? Object.keys(parsed).slice(0, 16)
        : [],
  });
  const normalizeStartedAt = perfNowMs();
  const resolution = normalizeRegionActionResolution(parsed, reqBody);
  logPerf("region-vision:normalize", normalizeStartedAt, {
    interactionType: resolution.interactionType,
    narrativeChars: String(resolution.nextScene?.narrativeText || "").length,
    imagePromptChars: String(resolution.nextScene?.imagePrompt || "").length,
  });
  logPerf("region-vision-api", startedAt, {
    interactionType: resolution.interactionType,
    needsNewImage: resolution.needsNewImage,
    recognizedTarget: resolution.recognizedTarget,
  });
  return resolution;
}

export function registerGenerateDialogueLineRoute(app: Express) {
  app.post("/api/generate-dialogue-line", async (req, res) => {
    try {
      if (
        req.body?.promptOnly === true &&
        process.env.NODE_ENV !== "production"
      ) {
        const focusedEntityKind = getFocusedInteractionEntityKind(req.body);
        const prompt = applyRuntimePromptPatches(
          req.body?.settings,
          buildDialoguePrompt(req.body),
          {
            target: "text",
            promptId: getDialoguePromptIdForEntityKind(focusedEntityKind),
            label: "dialogue hotspot text " + focusedEntityKind,
            rulebookInsertBefore: "只返回 JSON：",
          },
        );
        const normalized = {
          text: "（仅预览提示词，未调用模型。）",
          statusUpdates: [],
          worldUpdates: [],
          hotspotUpdates: {},
          portraitVariantId: "",
          portraitMood: "",
        };
        return res.json({
          ...normalized,
          audit: {
            prompt,
            rawText: "",
            normalized,
            model: req.body?.settings?.textModel || "not-called",
            provider: "not-called",
            status: "prompt-only",
          },
        });
      }
      const result = await generateDialogueLineText(req.body);
      res.json(result);
    } catch (error: any) {
      console.error("Dialogue hotspot API Error:", error);
      res.status(500).json({
        error: error?.message || "Dialogue hotspot generation failed",
      });
    }
  });
}

export function registerPlanRegionInteractionHotspotRoute(app: Express) {

  app.post("/api/plan-region-interaction-hotspot", async (req, res) => {
    try {
      const plan = await planRegionInteractionHotspotText(req.body);
      res.json({ plan });
    } catch (error: any) {
      console.error("Region interaction hotspot planner API Error:", error);
      res.status(200).json({
        plan: createRegionInteractionFallback(req.body, error),
        warning: error?.message || "Region interaction hotspot planning failed",
      });
    }
  });
}

export function registerResolveRegionActionRoute(app: Express) {

  app.post("/api/resolve-region-action", async (req, res) => {
    try {
      const resolution = await resolveRegionActionText(req.body);
      res.json({ resolution });
    } catch (error: any) {
      console.error("Region action API Error:", error);
      const resolution = createRegionFallback(req.body, error);
      res.status(200).json({
        resolution,
        warning: error?.message || "Region action vision judgment failed",
      });
    }
  });
}

export function registerSuggestPreloadEntryRoute(app: Express) {

  app.post("/api/suggest-preload-entry", async (req, res) => {
    try {
      const suggestion = await suggestPreloadEntry(req.body);
      res.json({ suggestion });
    } catch (error: any) {
      console.warn("Auto preload entry suggestion failed:", error);
      res.status(200).json({
        suggestion: null,
        warning: error?.message || "Auto preload entry suggestion failed",
      });
    }
  });
}

export function registerPlanEntryTransitionRoute(app: Express) {

  app.post("/api/plan-entry-transition", async (req, res) => {
    try {
      const plan = await planEntryTransition(req.body);
      res.json({ plan });
    } catch (error: any) {
      console.warn("Entry transition plan failed:", error);
      res.status(200).json({
        plan: null,
        warning: error?.message || "Entry transition plan failed",
      });
    }
  });
}

export function registerPlanRuntimeRegionRoute(app: Express) {

  app.post("/api/plan-resident", async (req,res) => {
    if (req.body?.probeOnly === true) { res.json({reviewVersion:1}); return; }
    try { res.json({residents:await planOneResident(req.body)}); }
    catch(error) { res.status(400).json({error:error instanceof Error ? error.message : '人物规划失败。'}); }
  });
  app.post("/api/plan-runtime-region", async (req, res) => {
    try {
      const result = await planRuntimeRegion(req.body);
      if (
        req.body?.previewOnly === true &&
        process.env.NODE_ENV !== "production"
      ) {
        res.json(result);
      } else {
        res.json({ plan: result });
      }
    } catch (error: any) {
      console.warn("Runtime region planning failed:", error);
      res.status(400).json({
        error: error?.message || "区域填表失败。",
      });
    }
  });
}

export function registerPlanLightSceneBlueprintRoute(app: Express) {

  app.post("/api/plan-light-scene-blueprint", async (req, res) => {
    try {
      const blueprint = await planLightSceneBlueprint(req.body);
      res.json({ blueprint });
    } catch (error: any) {
      console.warn("Light scene blueprint planning failed:", error);
      res.status(200).json({
        blueprint: null,
        warning: error?.message || "Light scene blueprint planning failed",
      });
    }
  });
}

export function registerPlanLightSceneRegistryRoute(app: Express) {

  app.post("/api/plan-light-scene-registry", async (req, res) => {
    try {
      const registry = await planLightSceneRegistry(req.body);
      res.json({ registry });
    } catch (error: any) {
      console.warn("Light scene registry planning failed:", error);
      res.status(200).json({
        registry: {
          characters: [],
          pickupItems: [],
          activityUpdates: [],
          presentCharacterIds: [],
          nearbyCharacterIds: [],
          notes: [],
        },
        warning: error?.message || "Light scene registry planning failed",
      });
    }
  });
}

export function registerPlanLightSceneDirectorEventRoute(app: Express) {

  app.post("/api/plan-light-scene-director-event", async (req, res) => {
    try {
      const directorEvent = await planLightSceneDirectorEvent(req.body);
      res.json({ directorEvent });
    } catch (error: any) {
      console.warn("Light scene director event planning failed:", error);
      res.status(200).json({
        directorEvent: null,
        warning: error?.message || "Light scene director event planning failed",
      });
    }
  });
}

export function registerPlaceReturnHotspotRoute(app: Express) {

  app.post("/api/place-return-hotspot", async (req, res) => {
    try {
      const placement = await placeReturnHotspot(req.body);
      res.json({ placement });
    } catch (error: any) {
      console.warn("Return hotspot placement failed:", error);
      res.status(500).json({
        error: error?.message || "Return hotspot placement failed",
      });
    }
  });
}

export function registerPlaceLightSceneHotspotsRoute(app: Express) {

  app.post("/api/place-light-scene-hotspots", async (req, res) => {
    try {
      const placements = await placeLightSceneHotspots(req.body);
      res.json({ placements });
    } catch (error: any) {
      console.warn("Light scene hotspot placement failed:", error);
      res.status(200).json({
        placements: [],
        warning: error?.message || "Light scene hotspot placement failed",
      });
    }
  });
}

export function registerPlaceOpeningHotspotsRoute(app: Express) {

  app.post("/api/place-opening-hotspots", async (req, res) => {
    try {
      const placements = await placeOpeningHotspots(req.body);
      res.json({ placements });
    } catch (error: any) {
      console.warn("Opening hotspot placement failed:", error);
      if (req.body?.placementMode !== undefined) {
        res.status(502).json({ error: error?.message || "入口校准失败，原定位保留。" });
        return;
      }
      res.status(200).json({
        placements: [],
        warning: error?.message || "Opening hotspot placement failed",
      });
    }
  });
}

export function registerPlaceOpeningHotspotsBatchRoute(app: Express) {

  app.post("/api/place-opening-hotspots-batch", async (req, res) => {
    const requests = Array.isArray(req.body?.requests) ? req.body.requests : [];
    if (!requests.length) {
      res.status(400).json({ error: "没有可识别入口的场景。" });
      return;
    }
    const sharedBody = req.body?.sharedBody || {};
    await streamConcurrentBatch(res, requests, async (request) => ({
      requestId: String(
        request?.requestId || request?.sourceLocation?.id || "",
      ),
      placements: await placeOpeningHotspots({ ...sharedBody, ...request }),
    }));
  });
}

export function registerSuggestLightInteractionHotspotsRoute(app: Express) {

  app.post("/api/suggest-light-interaction-hotspots", async (req, res) => {
    try {
      const hotspots = await suggestLightInteractionHotspots(req.body);
      res.json({ hotspots });
    } catch (error: any) {
      console.warn("Light interaction hotspot suggestion failed:", error);
      res.status(200).json({
        hotspots: [],
        warning:
          error?.message || "Light interaction hotspot suggestion failed",
      });
    }
  });
}

export function registerPlanRuntimeEventMinesRoute(app: Express) {

  app.post("/api/plan-runtime-event-mines", async (req, res) => {
    try {
      const result = await planRuntimeEventMines(req.body);
      res.json(result);
    } catch (error: any) {
      console.warn("Runtime event mine director failed:", error);
      res.status(200).json({
        mines: [],
        skipped: true,
        reason: error?.message || "Runtime event mine director failed",
      });
    }
  });
}

export function registerPlanDirectorCardsRoute(app: Express) {

  app.post("/api/plan-director-cards", async (req, res) => {
    try {
      const result = await planDirectorCards(req.body);
      res.json(result);
    } catch (error: any) {
      console.warn("Director card planner failed:", error);
      res.status(200).json({
        cards: [],
        skipped: true,
        reason: error?.message || "Director card planner failed",
      });
    }
  });
}

export function registerResolveDirectedEventTurnRoute(app: Express) {

  app.post("/api/resolve-directed-event-turn", async (req, res) => {
    try {
      const result = await resolveDirectedEventTurnText(req.body);
      res.json(result);
    } catch (error: any) {
      console.warn("Directed event turn resolver failed:", error);
      res.status(500).json({
        error: error?.message || "Directed event turn resolver failed",
      });
    }
  });

  app.post("/api/resolve-directed-event-turn-stream", async (req, res) => {
    const abortController = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) abortController.abort();
    });
    res.status(200);
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();
    const writeLine = (payload: Record<string, unknown>) => {
      if (res.writableEnded || res.destroyed) return;
      try {
        res.write(`${JSON.stringify(payload)}\n`);
      } catch {
        abortController.abort();
      }
    };
    try {
      const result = await resolveDirectedEventTurnText(req.body, {
        signal: abortController.signal,
        onStreamDelta: (_delta, accumulatedVisible) => {
          writeLine({
            type: "delta",
            text: stripStageHarnessMarkersForStream(accumulatedVisible),
          });
        },
      });
      writeLine({ type: "final", result });
      if (!res.writableEnded) res.end();
    } catch (error: any) {
      if (abortController.signal.aborted || error?.name === "AbortError") {
        if (!res.writableEnded) res.end();
        return;
      }
      console.warn("Directed event turn stream resolver failed:", error);
      writeLine({
        type: "error",
        error: error?.message || "Directed event turn stream failed",
      });
      if (!res.writableEnded) res.end();
    }
  });
}
