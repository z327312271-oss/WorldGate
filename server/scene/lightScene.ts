// Extracted from ../routes/sceneRoutes.ts without behavior changes.
import { hotspotDistanceHintPrompt, normalizeHotspotDistanceHint } from "../hotspotSpatialHints";
import { compileGlobalPresets } from "../runtimePromptPatches";
import { normalizeGameplayRule } from "../../src/lib/gameplayRules";
import { GENERATED_IMAGE_ROUTE } from "./breachCutout";
import { perfNowMs, localImageUrlToDataUrl, prepareModelEvidenceImages, logPerf, readDataUrlImageSize } from "./imageUtils";
import { callCharacterTextJsonWithImages, cleanLightSceneText } from "./modelCalls";
import { buildEventBoardMemoryPrompt, normalizeStatusPanelForAi, buildWorldStatePrompt, characterProfileMatchKey, normalizeInteractiveEntityKind, normalizeRegionInteractionPickupMode, clampNumber, cleanRuntimeDirectorText } from "./worldState";
import { buildScenarioStructurePrompt, buildCharacterProfilesPrompt } from "./characterProfiles";

export function buildCharacterArtGuidePrompt(reqBody: any) {
  const guide = String(reqBody?.scenarioCharacterArtGuide || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1200);
  if (!guide) return "";
  return [
    "World-level character art direction:",
    guide,
    "Use this only when people, NPCs, crowds, creatures with character-like design, or character-owned gear appear in the image or visual plan.",
    "It defines the overall visual language for inhabitants and background people. It does not force a person into a purely environmental scene, and it does not replace concrete character dossiers.",
  ].join("\n");
}

export function normalizeSceneDirectorEntityRole(value: unknown) {
  return normalizeInteractiveEntityKind(value);
}

export function normalizeInteractionMode(value: unknown, entityKind: string) {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  if (
    normalized === "dialogue" ||
    normalized === "inspect" ||
    normalized === "use"
  )
    return normalized;
  if (entityKind === "character" || entityKind === "threat") return "dialogue";
  if (entityKind === "mechanism") return "use";
  return "inspect";
}

export const spaceTopologies = new Set([
  "enclosed",
  "passage",
  "hub",
  "open_area",
  "unknown",
]);

export function normalizeSpaceTopology(value: any, fallback: string = "unknown") {
  const raw = String(value || "")
    .trim()
    .toLowerCase();
  const mapped =
    raw === "closed" ||
    raw === "room" ||
    raw === "interior" ||
    raw === "bounded"
      ? "enclosed"
      : raw === "corridor" || raw === "route" || raw === "path"
        ? "passage"
        : raw === "junction" || raw === "node"
          ? "hub"
          : raw === "open" || raw === "outdoor" || raw === "exterior"
            ? "open_area"
            : raw;
  if (spaceTopologies.has(mapped)) return mapped;
  return spaceTopologies.has(fallback) ? fallback : "unknown";
}

export function getTransitionReferenceImage(reqBody: any) {
  const reference = reqBody?.transitionReferenceImage;
  const dataUrl =
    typeof reference?.dataUrl === "string" ? reference.dataUrl : "";
  if (!dataUrl.startsWith("data:image")) return null;
  return {
    dataUrl,
    kind: String(reference?.kind || "marked_panorama").slice(0, 40),
    purpose: reference?.purpose === "refresh" ? "refresh" : "transition",
    actionText: String(reference?.actionText || "")
      .trim()
      .slice(0, 300),
    sourceSceneId: String(reference?.sourceSceneId || "")
      .trim()
      .slice(0, 80),
    sourceSceneTitle: String(reference?.sourceSceneTitle || "")
      .trim()
      .slice(0, 80),
    sourceSceneDescription: String(reference?.sourceSceneDescription || "")
      .trim()
      .slice(0, 700),
    sourceImageId: String(reference?.sourceImageId || "")
      .trim()
      .slice(0, 100),
    sourceImageDepth: Math.max(
      0,
      Math.floor(Number(reference?.sourceImageDepth) || 0),
    ),
    recognizedTarget: String(reference?.recognizedTarget || "")
      .trim()
      .slice(0, 120),
    referenceMode:
      reference?.referenceMode === "text_reset" ||
      reqBody?.panoramaReferenceMode === "text_reset"
        ? "text_reset"
        : "image",
  };
}

export function getTransitionReferenceImageLabel(
  _reference: ReturnType<typeof getTransitionReferenceImage>,
) {
  return "previous scene marked transition panorama";
}

export function normalizePanoramaRect(
  rawRect: any,
  baseSize: { width: number; height: number },
  fallbackIndex = 0,
  strictPixels = false,
) {
  const rawPoint =
    rawRect?.point ||
    rawRect?.position ||
    rawRect?.anchor ||
    rawRect?.center ||
    rawRect;
  let width = Number(rawRect?.width ?? rawRect?.w);
  let height = Number(rawRect?.height ?? rawRect?.h);
  let x = Number(rawRect?.x ?? rawRect?.left);
  let y = Number(rawRect?.y ?? rawRect?.top);

  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    const pointX = Number(rawPoint?.x ?? rawPoint?.centerX);
    const pointY = Number(rawPoint?.y ?? rawPoint?.centerY);
    if (!Number.isFinite(pointX) || !Number.isFinite(pointY)) return null;
    x = pointX;
    y = pointY;
    width = Number.isFinite(width) ? width : 0.1;
    height = Number.isFinite(height) ? height : 0.12;
    if (x > 1.5) x /= Math.max(1, baseSize.width);
    if (y > 1.5) y /= Math.max(1, baseSize.height);
    x -= width / 2;
    y -= height / 2;
  }

  width = Number.isFinite(width) ? width : 0.1;
  height = Number.isFinite(height) ? height : 0.12;
  const valuesLookNormalized = !strictPixels && [x, y, width, height].every(
    (value) => value >= -0.05 && value <= 1.5,
  );
  if (!valuesLookNormalized) {
    x /= Math.max(1, baseSize.width);
    y /= Math.max(1, baseSize.height);
    width /= Math.max(1, baseSize.width);
    height /= Math.max(1, baseSize.height);
  }

  if (!strictPixels) {
    width = clampNumber(width, 0.035, 0.24);
    height = clampNumber(height, 0.045, 0.26);
    if (!Number.isFinite(x)) x = 0.12 + fallbackIndex * 0.08;
    if (!Number.isFinite(y)) y = 0.32;
    x = clampNumber(x, 0, 1 - width);
    y = clampNumber(y, 0.01, 1 - height);
  }
  const minX = clampNumber(x, 0, 1);
  const maxX = clampNumber(x + width, 0, 1);
  const minY = clampNumber(y, 0, 1);
  const maxY = clampNumber(y + height, 0, 1);
  const centerX = clampNumber(x + width / 2, 0, 1);
  const centerY = clampNumber(y + height / 2, 0, 1);

  return {
    x: centerX,
    y: centerY,
    width,
    height,
    yaw: (centerX - 0.5) * Math.PI * 2,
    pitch: Math.PI / 2 - centerY * Math.PI,
    bounds: {
      minX,
      maxX,
      minY,
      maxY,
      minYaw: (minX - 0.5) * Math.PI * 2,
      maxYaw: (maxX - 0.5) * Math.PI * 2,
      minPitch: Math.PI / 2 - maxY * Math.PI,
      maxPitch: Math.PI / 2 - minY * Math.PI,
    },
  };
}

export function normalizeLightInteractionHotspots(
  raw: any,
  baseSize: { width: number; height: number },
) {
  const source = Array.isArray(raw?.hotspots)
    ? raw.hotspots
    : Array.isArray(raw?.suggestions)
      ? raw.suggestions
      : Array.isArray(raw?.items)
        ? raw.items
        : Array.isArray(raw)
          ? raw
          : [];
  const results: any[] = [];
  const seen = new Set<string>();
  for (const item of source.slice(0, 8)) {
    if (!item || item?.usable === false || item?.shouldAdd === false) continue;
    const confidence = Number(item.confidence);
    if (Number.isFinite(confidence) && confidence < 0.28) continue;
    const entityKind = normalizeSceneDirectorEntityRole(
      item.entityKind || item.kind || item.role,
    );
    const rawType = String(
      item.type || item.hotspotType || item.interactionMode || "",
    ).toLowerCase();
    const type =
      rawType === "dialogue" || entityKind === "character"
        ? "dialogue"
        : "note";
    const interactionMode =
      type === "dialogue"
        ? "dialogue"
        : normalizeInteractionMode(item.interactionMode, entityKind);
    const pickupMode =
      type === "dialogue" || entityKind === "character"
        ? "none"
        : normalizeRegionInteractionPickupMode(
            item.pickupMode || item.takeMode || item.collectMode,
            entityKind,
          );
    const label =
      cleanLightSceneHotspotTargetName(
        item.label || item.name || item.entityName || item.characterName,
        24,
      ) || (type === "dialogue" ? "可交谈者" : "可互动对象");
    const entityName =
      cleanLightSceneHotspotTargetName(
        item.entityName || item.characterName || item.name || label,
        40,
      ) || label;
    const rect = normalizePanoramaRect(
      item.bounds ||
        item.selection ||
        item.rect ||
        item.hotspotRect ||
        item.position ||
        item,
      baseSize,
      results.length,
    );
    if (!rect) continue;
    const key = `${type}:${label}:${Math.round(rect.x * 100)}:${Math.round(rect.y * 100)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({
      type,
      label,
      content: String(
        item.content ||
          item.initialText ||
          item.description ||
          (type === "dialogue"
            ? `${entityName}注意到你靠近。`
            : `你可以进一步查看${entityName}。`),
      )
        .trim()
        .slice(0, 360),
      entityKind,
      entityName,
      interactionMode,
      pickupMode,
      pickupDisabledReason: String(
        item.pickupDisabledReason ||
          item.blockedReason ||
          (pickupMode === "requires_condition"
            ? "需要进一步互动确认条件。"
            : ""),
      )
        .trim()
        .slice(0, 180),
      pickupItemId: String(item.pickupItemId || item.itemId || "")
        .trim()
        .slice(0, 80),
      pickupItemName: String(item.pickupItemName || item.itemName || "")
        .trim()
        .slice(0, 80),
      pickupItemType: String(
        item.pickupItemType || item.itemType || item.type || "",
      )
        .trim()
        .slice(0, 30),
      pickupQuantity: Number(item.pickupQuantity ?? item.quantity),
      pickupDescription: String(
        item.pickupDescription || item.itemDescription || "",
      )
        .trim()
        .slice(0, 500),
      pickupUsable:
        typeof item.pickupUsable === "boolean" ? item.pickupUsable : undefined,
      pickupRemoveHotspot:
        typeof item.pickupRemoveHotspot === "boolean"
          ? item.pickupRemoveHotspot
          : undefined,
      confidence: Number.isFinite(confidence)
        ? clampNumber(confidence, 0, 1)
        : undefined,
      reason: String(item.reason || item.selectionReason || item.why || "")
        .trim()
        .slice(0, 220),
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      yaw: rect.yaw,
      pitch: rect.pitch,
      bounds: rect.bounds,
    });
    if (results.length >= 4) break;
  }
  return results;
}

export function buildLightInteractionHotspotPrompt(
  reqBody: any,
  baseSize: { width: number; height: number },
) {
  const currentScene = reqBody?.currentScene || {};
  const settings = reqBody?.settings || {};
  const globalInteractionPrompt = compileGlobalPresets(settings, "interaction");
  const globalImagePrompt = compileGlobalPresets(settings, "image");
  const scenarioStructurePrompt = buildScenarioStructurePrompt(reqBody);
  const characterProfilesPrompt = buildCharacterProfilesPrompt(
    reqBody,
    "region",
  );
  const characterArtGuidePrompt = buildCharacterArtGuidePrompt(reqBody);
  const sceneDesignBrief = buildLocationDesignBriefPrompt(currentScene);
  const existingHotspots = Array.isArray(currentScene?.hotspots)
    ? currentScene.hotspots.slice(0, 16).map((hotspot: any) => ({
        type: hotspot.type,
        label: hotspot.label,
        entityKind: hotspot.entityKind,
        entityName: hotspot.entityName || hotspot.characterName,
        x: hotspot.x,
        y: hotspot.y,
        bounds: hotspot.bounds,
      }))
    : [];
  const directorDiscoveryObject = Array.isArray(currentScene?.objects)
    ? currentScene.objects.find(
        (object: any) => object?.id === "director_discovery_card",
      )
    : null;
  const directorDiscoveryState =
    directorDiscoveryObject?.state &&
    typeof directorDiscoveryObject.state === "object"
      ? directorDiscoveryObject.state
      : {};
  const directorDiscoveryTarget = directorDiscoveryObject
    ? {
        title: cleanRuntimeDirectorText(directorDiscoveryObject?.name, 100),
        summary: cleanRuntimeDirectorText(
          directorDiscoveryObject?.description,
          260,
        ),
        targetKind: cleanRuntimeDirectorText(
          directorDiscoveryState?.targetKind,
          40,
        ),
        targetName: cleanRuntimeDirectorText(
          directorDiscoveryState?.targetName,
          100,
        ),
        openingLine: cleanRuntimeDirectorText(
          directorDiscoveryState?.openingLine,
          180,
        ),
        playerPrompt: cleanRuntimeDirectorText(
          directorDiscoveryState?.playerPrompt,
          180,
        ),
      }
    : null;
  const recentScenes = Array.isArray(reqBody?.sceneHistory)
    ? reqBody.sceneHistory.slice(-4).map((scene: any) => ({
        title: scene?.title,
        locationKey: scene?.locationKey,
      }))
    : [];

  return `
You are a lightweight vision hotspot planner for a first-person 360 panorama story game.

Task:
- Look at the current panorama and suggest optional lightweight interaction hotspots.
- The player must be able to see the panorama immediately; this is a non-blocking enhancement.
- Return 0 to 4 hotspots only. If there is no clearly interesting fixed target, return an empty array.
- Do not force hotspots for generic decoration, ordinary furniture, pure atmosphere, vague background texture, or unreadable tiny details.
- Prefer targets that create a concrete player question: "what happened here?", "should I risk using this?", "who changed this?", "what clue does this prove?", or "what choice does this open?".
- A good hotspot should feel specific to this world and this exact scene, not interchangeable with another room. Avoid bland labels like "奇怪装置", "可疑痕迹", "路人", or "旧箱子" unless the visual evidence makes the hook precise.
- If an Optional director discovery target is present and visibly exists in the panorama, prefer returning exactly one hotspot for it with a specific label and content hook. If it is not visible, do not invent it.
- Director discovery hotspots are optional and closeable. Do not write labels or content as mandatory cutscenes.
- Do not plan moving/changing state packages, combat, trading systems, inventory logic, or complex scripted scenes.
- Use "dialogue" only for a fixed visible person/NPC/creature that can plausibly answer briefly.
- Use "note" for visible fixed objects, mechanisms, clues, terminals, signs, traces, or unusual props worth inspecting.
- Lightweight hotspots are mostly inspection/use anchors. Prefer pickupMode="none" for fixed visible things, readable surfaces, mechanisms, background props, and private/owned-looking scene objects.
- Use pickupMode="requires_condition" only when the visible target could later become obtainable through a clear tool, payment, permission, puzzle, or mechanism condition without contradicting the static panorama.
- Use pickupMode="allowed" very rarely: only for a small loose unowned item that can disappear as a hotspot without making the panorama lie.
- Avoid duplicating existing hotspots.

Scenario:
Title: ${reqBody?.scenarioTitle || "Untitled scenario"}
Description: ${reqBody?.scenarioDescription || "No description."}
${scenarioStructurePrompt}
Core rules:
${reqBody?.scenarioPrompt || "Create an atmospheric Chinese interactive story and exploration scene."}
Scenario art style:
${reqBody?.scenarioImagePrompt || "None."}
Global image style:
${globalImagePrompt || "None."}
Global interaction rules:
${globalInteractionPrompt || "None."}

${characterProfilesPrompt}

${characterArtGuidePrompt}

Current scene:
${JSON.stringify({
  title: currentScene?.title,
  subtitle: currentScene?.subtitle,
  locationKey: currentScene?.locationKey,
  narrativeText: String(currentScene?.narrativeText || "").slice(0, 600),
  imagePrompt: String(currentScene?.imagePrompt || "").slice(0, 700),
  explorationPlan: currentScene?.explorationPlan || null,
})}

Location design brief:
${sceneDesignBrief || "None."}

Optional director discovery target:
${directorDiscoveryTarget ? JSON.stringify(directorDiscoveryTarget) : "None."}

Recent scenes:
${JSON.stringify(recentScenes)}

Existing hotspots:
${JSON.stringify(existingHotspots)}

Coordinate rules:
- Image size is width=${baseSize.width}, height=${baseSize.height}.
- rect/selection is a loose rectangle around the visible target.
- x/y/width/height may be normalized 0..1 or full image pixels.
- Keep hotspots comfortably clickable but not huge.

Return valid JSON only:
{
  "hotspots": [
    {
      "type": "note | dialogue",
      "label": "short Chinese UI label",
      "content": "one short Chinese sentence shown when clicked; include the specific hook or question, not a generic description",
      "entityKind": "character | item | mechanism | clue | threat | background",
      "entityName": "visible target name",
      "interactionMode": "dialogue | inspect | use",
      "objectClass": "background | scene | independent | fixed",
      "pickupMode": "none | allowed | requires_condition",
      "pickupDisabledReason": "Chinese blocker when requires_condition, otherwise empty or fixed-object reason",
      "pickupItemName": "optional inventory item name only if allowed/requires_condition",
      "confidence": 0.0,
      "reason": "short Chinese reason",
      "rect": { "x": 0, "y": 0, "width": 100, "height": 120 }
    }
  ]
}
`.trim();
}

export async function suggestLightInteractionHotspots(reqBody: any) {
  const imageDataUrl = String(reqBody?.imageDataUrl || "");
  if (!imageDataUrl.startsWith("data:image")) return [];
  const baseSize = readDataUrlImageSize(imageDataUrl);
  if (!baseSize) return [];
  const raw = await callCharacterTextJsonWithImages({
    settings: reqBody.settings,
    prompt: buildLightInteractionHotspotPrompt(reqBody, baseSize),
    images: [{ label: "current generated panorama", url: imageDataUrl }],
    label: "light interaction hotspot suggestion",
    timeoutMs: 90000,
  });
  return normalizeLightInteractionHotspots(raw, baseSize);
}

export function cleanLightSceneHotspotTargetName(value: unknown, maxLength = 80) {
  return cleanLightSceneText(value, maxLength)
    .replace(
      /^(事件[:：]?|观察点|查看细节|观察|查看|细看|端详|看一看|看看|拿起|拾取|捡起|收起|取得|尝试取得|打开|操作|启动|拉动|按下|使用|询问|交谈|对话|检查|调查|触碰|应对|互动)\s*[:：-]?\s*/u,
      "",
    )
    .trim();
}

export function normalizeLightSceneEntityKind(value: unknown, fallback = "item") {
  const role = normalizeSceneDirectorEntityRole(value);
  if (
    role === "character" ||
    role === "item" ||
    role === "mechanism" ||
    role === "clue" ||
    role === "threat" ||
    role === "background"
  ) {
    return role;
  }
  return fallback;
}

export function normalizeLightSceneObjectClass(
  value: unknown,
  fallback: "background" | "scene" | "fixed" | "independent" = "scene",
) {
  const raw = cleanLightSceneText(value, 30).toLowerCase();
  if (
    raw === "background" ||
    raw === "scene" ||
    raw === "fixed" ||
    raw === "independent"
  )
    return raw;
  return fallback;
}

export function normalizeLightScenePickupMode(value: unknown, entityKind = "item") {
  const normalized = normalizeRegionInteractionPickupMode(value, entityKind);
  return normalized === "allowed" || normalized === "requires_condition"
    ? normalized
    : "none";
}

export function normalizeLightSceneTags(value: unknown, fallback: string[] = []) {
  const tags = [...(Array.isArray(value) ? value : []), ...fallback]
    .flatMap((item) => String(item || "").split(/[,\s，、|/]+/))
    .map((tag) => tag.trim().toLowerCase().slice(0, 40))
    .filter(Boolean);
  return Array.from(new Set(tags)).slice(0, 8);
}

export function getLightSceneObjectPlayabilityText(item: any) {
  return [
    item?.name,
    item?.objectName,
    item?.entityName,
    item?.description,
    item?.content,
    item?.placementHint,
    item?.positionHint,
    item?.reason,
  ]
    .map((value) => String(value || ""))
    .join(" ");
}

export function isWeakLightSceneFixedObject(item: any) {
  const text = getLightSceneObjectPlayabilityText(item).toLowerCase();
  if (!text.trim()) return true;
  const weakPattern =
    /回声|水口|排水|桥下|桥洞|桥影|桥面|桥栏|栏杆|树根|树枝|竹叶|雾|空气|光斑|光痕|痕迹|阴影|水声|风声|脚印|地面|墙面|石缝|裂缝|草丛|苔藓|普通栅栏|plain fence|echo|drain|outlet|bridge underside|bridge shadow|root|fog|air|light trace|scenery|ambient/i;
  if (weakPattern.test(text)) return true;
  const usablePattern =
    /箱|盒|柜|橱|抽屉|门|锁|钥匙|牌|告示|留言|纸|书|册|灯|炉|铃|绳|杠杆|开关|机关|按钮|工具|器具|容器|瓶|罐|袋|包|桌|床|椅|台|供台|赛钱|邮箱|信箱|终端|屏幕|钟|镜|祭具|护符|coin|key|box|cabinet|drawer|notice|sign|board|lamp|switch|lever|lock|tool|container|altar|terminal|screen|mailbox|offering/i;
  return !usablePattern.test(text);
}

export function normalizeSceneGameplayFunction(value: unknown) {
  const normalized = cleanLightSceneText(value, 40).toLowerCase();
  return normalized === "rest" ||
    normalized === "shared_storage" ||
    normalized === "rule_action"
    ? normalized
    : undefined;
}

export function normalizeLightSceneBlueprint(raw: any, reqBody: any) {
  const source =
    raw?.blueprint || raw?.plan || raw?.sceneBlueprint || raw || {};
  const existingCharacterKeys = new Set<string>();
  for (const character of Object.values(
    reqBody?.worldCharacters || {},
  ) as any[]) {
    const idKey = characterProfileMatchKey(character?.id);
    const nameKey = characterProfileMatchKey(character?.name);
    if (idKey) existingCharacterKeys.add(idKey);
    if (nameKey) existingCharacterKeys.add(nameKey);
  }
  const profileSources = [
    ...(Array.isArray(reqBody?.characterProfiles)
      ? reqBody.characterProfiles
      : []),
    ...(Array.isArray(reqBody?.scenarioCharacterProfiles)
      ? reqBody.scenarioCharacterProfiles
      : []),
  ];
  for (const profile of profileSources as any[]) {
    const idKey = characterProfileMatchKey(profile?.id);
    const nameKey = characterProfileMatchKey(profile?.name);
    if (idKey) existingCharacterKeys.add(idKey);
    if (nameKey) existingCharacterKeys.add(nameKey);
    const aliases = Array.isArray(profile?.aliases)
      ? profile.aliases
      : String(profile?.aliases || "").split(/[，,、/|；;\n]/);
    for (const alias of aliases) {
      const aliasKey = characterProfileMatchKey(alias);
      if (aliasKey) existingCharacterKeys.add(aliasKey);
    }
  }
  const sourceSceneObjectKeys = new Set<string>();
  for (const object of Array.isArray(reqBody?.sourceScene?.objects)
    ? reqBody.sourceScene.objects
    : []) {
    const key = characterProfileMatchKey(
      object?.state?.entityName || object?.name,
    );
    if (key) sourceSceneObjectKeys.add(key);
  }
  for (const hotspot of Array.isArray(reqBody?.sourceScene?.hotspots)
    ? reqBody.sourceScene.hotspots
    : []) {
    const key = characterProfileMatchKey(
      hotspot?.entityName ||
        hotspot?.characterName ||
        hotspot?.pickupItemName ||
        hotspot?.label,
    );
    if (key) sourceSceneObjectKeys.add(key);
  }
  const existingFixedObjectKeys = new Set<string>();
  const actionTextKey = characterProfileMatchKey(
    reqBody?.regionAction?.actionText,
  );
  const currentSceneId = cleanLightSceneText(reqBody?.sourceScene?.id, 120);
  for (const scene of Array.isArray(reqBody?.sceneHistory)
    ? reqBody.sceneHistory
    : []) {
    if (!scene || scene.id === currentSceneId) continue;
    for (const object of Array.isArray(scene.objects) ? scene.objects : []) {
      const sourceKind = cleanLightSceneText(object?.state?.source, 80);
      if (
        sourceKind !== "light_scene_blueprint" &&
        sourceKind !== "light_scene_hotspot"
      )
        continue;
      const key = characterProfileMatchKey(
        object?.state?.entityName || object?.name,
      );
      if (
        key &&
        !sourceSceneObjectKeys.has(key) &&
        !actionTextKey.includes(key)
      ) {
        existingFixedObjectKeys.add(key);
      }
    }
  }
  const title =
    cleanLightSceneText(
      source.title || source.locationTitle || source.name || source.label,
      40,
    ) ||
    cleanLightSceneText(reqBody?.regionAction?.actionText, 24).replace(
      /^前往/,
      "",
    ) ||
    "新地点";
  const label = cleanLightSceneText(source.label || title, 20) || title;
  const sceneTags = normalizeLightSceneTags(source.sceneTags || source.tags, [
    normalizeSpaceTopology(source.spaceTopology, "unknown"),
  ]);
  const fixedCharacters = (
    Array.isArray(source.fixedCharacters)
      ? source.fixedCharacters
      : Array.isArray(source.characters)
        ? source.characters
        : []
  )
    .map((item: any, index: number) => {
      const name = cleanLightSceneText(
        item?.name || item?.characterName || item?.entityName,
        40,
      );
      if (!name) return null;
      const nameKey = characterProfileMatchKey(name);
      const rawIdKey = characterProfileMatchKey(item?.id || item?.characterId);
      if (
        existingCharacterKeys.has(nameKey) ||
        existingCharacterKeys.has(rawIdKey)
      )
        return null;
      const examples = Array.isArray(item?.speechExamples)
        ? item.speechExamples
            .map((line: unknown) => cleanLightSceneText(line, 140))
            .filter(Boolean)
            .slice(0, 4)
        : [];
      return {
        id:
          cleanLightSceneText(item?.id || item?.characterId, 100) ||
          `fixed_character_${index + 1}`,
        name,
        role:
          cleanLightSceneText(item?.role || item?.identity, 120) || undefined,
        age: cleanLightSceneText(item?.age, 40) || undefined,
        gender: cleanLightSceneText(item?.gender, 40) || undefined,
        heightCm: Math.round(
          clampNumber(Number(item?.heightCm) || 170, 100, 240),
        ),
        identity:
          cleanLightSceneText(item?.identity || item?.role, 160) || undefined,
        personality: cleanLightSceneText(item?.personality, 500) || undefined,
        speakingStyle:
          cleanLightSceneText(item?.speakingStyle, 500) || undefined,
        speechExamples: examples,
        appearance:
          cleanLightSceneText(
            item?.appearance || item?.visualDescription,
            700,
          ) || undefined,
        visualPrompt:
          cleanLightSceneText(
            item?.visualPrompt || item?.appearancePrompt,
            1000,
          ) || undefined,
        currentStateLabel:
          cleanLightSceneText(
            item?.currentStateLabel || item?.stateLabel,
            120,
          ) || "在场",
        placementHint:
          cleanLightSceneText(item?.placementHint || item?.positionHint, 180) ||
          undefined,
        reason: cleanLightSceneText(item?.reason, 220) || undefined,
      };
    })
    .filter(Boolean)
    .slice(0, 1);
  const fixedObjects = (
    Array.isArray(source.fixedObjects)
      ? source.fixedObjects
      : Array.isArray(source.objects)
        ? source.objects
        : []
  )
    .map((item: any, index: number) => {
      const name = cleanLightSceneText(
        item?.name || item?.objectName || item?.entityName,
        50,
      );
      if (!name) return null;
      const nameKey = characterProfileMatchKey(name);
      if (existingFixedObjectKeys.has(nameKey)) return null;
      const entityKind = normalizeLightSceneEntityKind(
        item?.entityKind || item?.kind,
        "item",
      );
      let objectClass = normalizeLightSceneObjectClass(
        item?.objectClass || item?.class,
        "scene",
      );
      if (objectClass === "independent") objectClass = "scene";
      const pickupMode = normalizeLightScenePickupMode(
        item?.pickupMode || item?.takeMode,
        entityKind,
      );
      const gameplayFunction = normalizeSceneGameplayFunction(
        item?.gameplayFunction || item?.functionId,
      );
      const gameplayRule =
        gameplayFunction === "rule_action"
          ? normalizeGameplayRule(
              item?.gameplayRule || item?.rule,
              cleanLightSceneText(item?.id || item?.objectId, 100) ||
                `fixed_object_${index + 1}`,
            )
          : null;
      return {
        id:
          cleanLightSceneText(item?.id || item?.objectId, 100) ||
          `fixed_object_${index + 1}`,
        name,
        description:
          cleanLightSceneText(item?.description || item?.content, 500) ||
          undefined,
        entityKind,
        objectClass,
        interactionMode:
          item?.interactionMode === "use" || item?.mode === "use"
            ? "use"
            : "inspect",
        pickupMode:
          pickupMode === "allowed" ? "requires_condition" : pickupMode,
        pickupDisabledReason:
          pickupMode !== "none"
            ? cleanLightSceneText(
                item?.pickupDisabledReason || item?.blockedReason,
                180,
              ) || "需要进一步互动确认条件。"
            : cleanLightSceneText(item?.pickupDisabledReason, 180) || undefined,
        placementHint:
          cleanLightSceneText(item?.placementHint || item?.positionHint, 180) ||
          undefined,
        reason: cleanLightSceneText(item?.reason, 220) || undefined,
        gameplayFunction:
          gameplayFunction === "rule_action" && !gameplayRule
            ? undefined
            : gameplayFunction,
        gameplayRule: gameplayRule || undefined,
      };
    })
    .filter(Boolean)
    .filter((item: any) => !isWeakLightSceneFixedObject(item))
    .slice(0, 2);
  const rawPlacement = source.mapPlacement || source.map || {};
  const mapPlacement =
    rawPlacement && typeof rawPlacement === "object"
      ? {
          relation:
            cleanLightSceneText(rawPlacement.relation, 30) || "adjacent",
          verticalDelta: Number.isFinite(Number(rawPlacement.verticalDelta))
            ? clampNumber(Number(rawPlacement.verticalDelta), -999, 999)
            : 0,
          distance: cleanLightSceneText(rawPlacement.distance, 20) || "medium",
          connectionType:
            cleanLightSceneText(
              rawPlacement.connectionType || rawPlacement.connection,
              30,
            ) || "path",
          floorLabel:
            cleanLightSceneText(rawPlacement.floorLabel, 30) || undefined,
          reason: cleanLightSceneText(rawPlacement.reason, 160) || undefined,
          confidence: Number.isFinite(Number(rawPlacement.confidence))
            ? clampNumber(Number(rawPlacement.confidence), 0, 1)
            : undefined,
        }
      : undefined;
  const eventSeedSource =
    source.eventSeed || source.openingEvent || source.directorSeed || {};
  const eventSeed =
    eventSeedSource && typeof eventSeedSource === "object"
      ? {
          title: cleanLightSceneText(eventSeedSource.title, 80) || undefined,
          summary:
            cleanLightSceneText(
              eventSeedSource.summary || eventSeedSource.description,
              420,
            ) || undefined,
          targetKind: normalizeLightSceneEntityKind(
            eventSeedSource.targetKind || eventSeedSource.entityKind,
            "background",
          ),
          targetName:
            cleanLightSceneText(
              eventSeedSource.targetName || eventSeedSource.entityName,
              80,
            ) || undefined,
          openingLine:
            cleanLightSceneText(
              eventSeedSource.openingLine || eventSeedSource.line,
              220,
            ) || undefined,
          playerPrompt:
            cleanLightSceneText(
              eventSeedSource.playerPrompt || eventSeedSource.prompt,
              180,
            ) || undefined,
        }
      : undefined;
  return {
    title,
    label,
    actionText:
      cleanLightSceneText(
        source.actionText || reqBody?.regionAction?.actionText,
        80,
      ) || `前往${label}`,
    recognizedTarget:
      cleanLightSceneText(
        source.recognizedTarget ||
          source.target ||
          reqBody?.transitionReferenceImage?.recognizedTarget,
        160,
      ) || label,
    targetDescription:
      cleanLightSceneText(
        source.targetDescription || source.description,
        500,
      ) || undefined,
    narrativeText:
      cleanLightSceneText(source.narrativeText || source.sceneText, 1200) ||
      undefined,
    imagePrompt:
      cleanLightSceneText(
        source.imagePrompt || source.visualPrompt || source.imagePromptHint,
        1800,
      ) || `画出${title}的全景。`,
    sceneTags,
    spaceTopology: normalizeSpaceTopology(
      source.spaceTopology || source.topology,
      "unknown",
    ),
    mapPlacement,
    fixedCharacters,
    fixedObjects,
    eventSeed,
    reason: cleanLightSceneText(source.reason, 240) || undefined,
    confidence: Number.isFinite(Number(source.confidence))
      ? clampNumber(Number(source.confidence), 0, 1)
      : undefined,
  };
}

export function buildLightSceneBlueprintPrompt(
  reqBody: any,
  baseSize: { width: number; height: number } | null,
) {
  const sourceScene = reqBody?.sourceScene || {};
  const regionAction = reqBody?.regionAction || {};
  const transitionReference = getTransitionReferenceImage(reqBody);
  const scenarioStructurePrompt = buildScenarioStructurePrompt(reqBody);
  const worldStatePrompt = buildWorldStatePrompt(reqBody);
  const eventBoardMemoryPrompt = buildEventBoardMemoryPrompt(reqBody, {
    recentLimit: 6,
    longTermLimit: 4,
    summaryMaxLength: 800,
    includeActorWarning: false,
  });
  const characterProfilesPrompt = buildCharacterProfilesPrompt(
    reqBody,
    "region",
  );
  const existingCharacters = Object.values(reqBody?.worldCharacters || {})
    .slice(0, 20)
    .map((character: any) => ({
      id: character.id,
      name: character.name,
      identity: character.identity || character.role,
      mobilityMode: character.mobilityMode,
      activityTags: character.activityTags,
      activityLocations: character.activityLocations,
      presence: character.presence,
    }));
  const recentScenes = Array.isArray(reqBody?.sceneHistory)
    ? reqBody.sceneHistory.slice(-6).map((scene: any) => ({
        title: scene?.title,
        locationKey: scene?.locationKey,
        sceneTags: scene?.sceneTags,
      }))
    : [];

  return `
You are the first planning stage for a production first-person 360 story game.

The player frame-selected a visible region in the current panorama and wants to explore through it. The default result is a LIGHT interaction scene, not a heavy state-package scene.

Your job is the SCENE BLUEPRINT before image generation:
- Decide what the new panorama should permanently contain.
- If there is a painted-in fixed character, it must be a new local character, at most one, and it will be registered later.
- If there are painted-in fixed objects, they are part of the panorama and should not be directly pickupable.
- Independent pickup items are NOT part of this blueprint; another registry stage may add loose overlay items later.
- Plan a small opening event seed, but do not write a long cutscene here.
- Keep the scene connected to the selected region and current world card style.
- A playable light scene should normally contain 0-2 concrete visible fixed interaction anchors, not a list of observation labels.
- First classify the new place by scene function before choosing permanent contents: connection/pass-through outdoor, ordinary outdoor interactive place, indoor usable place, character-focused place, or event-focused place.
- Use these target incidence ranges as design guidance, not dice rolls:
  * Connection/pass-through outdoor scenes: fixedCharacters 0-10%; fixedObjects 0-25%. Do not force people or furniture into roads, bridges, woods, riverbanks, open paths, or scenic transitions.
  * Ordinary outdoor interactive scenes, yards, shrine grounds, streets, market edges: fixedCharacters 10-25%; fixedObjects 30-50%. Use one practical human-made anchor only when it feels reachable and meaningful.
  * Indoor usable scenes, rooms, shops, workrooms, offices, shrine interiors, bases, bedrooms: fixedCharacters 40-70%; fixedObjects 70-90%. These places should often contain one or two obvious usable objects such as a bed, desk, computer, cabinet, terminal, offering box, tool box, or device.
  * Character-focused scenes, homes, staffed shops, guard posts, clinics, workshops: fixedCharacters 60-90%; fixedObjects 40-70%. The person is the main interaction anchor; objects should support their role.
  * Event-focused scenes: choose fixedCharacters/fixedObjects only if they support the event seed. Prefer one strong event anchor over several weak scenery anchors.
- Prefer zero fixedObjects when the selected region does not clearly need a permanent usable anchor. Let loose pickup items and the event carry most of the player's desire to interact.
- Prefer fixedObjects that feel usable by a person: offering boxes, cabinets, beds, desks, drawers, lamps, locks, tools, switches, small altars, mailboxes, instruments, containers, or mechanisms.
- Avoid environmental nouns that are hard to act on, such as echoes, water outlets, generic bridge parts, light traces, tree roots, plain fences, air, fog, or vague marks. If a passage is empty, add one small human-made usable anchor instead of many scenic details.
- Fixed objects should be small or medium practical objects embedded in the panorama, with information or function. They are not decorative landmarks.
- The program exposes exactly three deterministic gameplay functions for fixed objects: gameplayFunction="rest", gameplayFunction="shared_storage", and gameplayFunction="rule_action".
- rest is the world's visual skin for a six-hour rest action that fully restores energy. shared_storage opens one persistent item storage shared by every region.
- rule_action is allowed only for a concrete resource point, condition/reward object, delivery point, or other action whose requirements, costs, effects, and repeat rule can all be stated as structured data. It is settled locally without another AI call.
- A rule_action must include gameplayRule with at least one deterministic effect. Requirements may check money, inventory, player_status, character_status, quest, or time. Costs may consume time, energy, money, or an inventory item. Effects may add/remove/set money, add/remove a real inventory item, change an existing status field, or complete/fail a real quest.
- For status rules, use only exact ids already present in scenarioStatusPanel. For inventory costs and requirements, use an exact existing item id/name from World state. Inventory add effects may define a new real item. Never encode a narrative claim, dialogue interpretation, combat result, or vague plot state as a rule.
- Numeric status effects use steps from -3 to 3, following the status field's configured step size. Repeat mode must be unlimited, once, or cooldown; cooldownMinutes is required for cooldown.
- Use only these exact function ids. Do not invent other function ids or settlement fields.
- Only assign these functions where they fit the scene. A bedroom, base, camp, inn room, or regional rest room may contain both a rest object and a shared-storage object; ordinary passages should usually contain neither.
- Do not assign the same gameplayFunction to two objects in one scene.
- Do not create several fixed objects from the same structure, for example bridge / bridge echo / bridge drain. One useful object is enough.
- Never design a player-facing "observation hotspot" as the result. The final scene should offer interaction, pickup, operation, conversation, or event intervention.

Important rules:
- Do not copy characters or style from other saves/cards. Use only this scenario, current save, and visible selected region.
- Ordinary discovered pass-through scenes usually have 0 fixed characters. Indoor, staffed, home/workplace, or character-focused scenes should more readily use 1 new local fixed character when that makes the location feel inhabited.
- Fixed characters are painted into the panorama and should default to fixed/local unless later promoted by the player.
- Existing mobile/long-term characters should NOT be painted into the panorama here; the registry stage may decide whether they can be present or nearby.
- Fixed objects may be background/scene/fixed, but never objectClass="independent" and never pickupMode="allowed".
- Return at most two fixedObjects. Two are justified when they have distinct functions, especially a rest/shared-storage pair; zero remains valid when loose pickup items and the event carry interaction.
- Do not copy fixed objects from other generated scenes into this new panorama. Reuse an existing object only if it is visibly in the selected/source scene or the player's action explicitly names it.
- Event board memories are context, not a shopping list: do not turn an old event's anchor object into a permanent object in the new scene unless it logically exists here.
- Keep gameplay functions, rules, reasons, and interaction explanations in their own structured fields.
- Write imagePrompt, appearance, visualPrompt, and placementHint in short spoken Chinese. These fields describe only what is visible in the current image: appearance, action, position, light, color, material, and composition.
- Include fixed characters and fixed objects in imagePrompt only when they are visible in the panorama. Describe only what they look like and where they are. Do not put their purpose, ability, numerical effect, interaction rule, or later processing into any image field.
- The eventSeed should anchor to a concrete fixed character/object when available; use targetKind="region" only when the place itself is the dramatic target.

Scenario:
Title: ${cleanLightSceneText(reqBody?.scenarioTitle, 120)}
Description: ${cleanLightSceneText(reqBody?.scenarioDescription, 800)}
${scenarioStructurePrompt}
World rules:
${String(reqBody?.scenarioPrompt || "").slice(0, 1800)}
Visual style:
${String(reqBody?.scenarioImagePrompt || "").slice(0, 1200)}

${worldStatePrompt}

${eventBoardMemoryPrompt}

${characterProfilesPrompt}

Existing world characters, for awareness only:
${JSON.stringify(existingCharacters)}

Source scene:
${JSON.stringify({
  title: sourceScene.title,
  subtitle: sourceScene.subtitle,
  locationKey: sourceScene.locationKey,
  narrativeText: String(sourceScene.narrativeText || "").slice(0, 1000),
  sceneTags: sourceScene.sceneTags,
  explorationPlan: sourceScene.explorationPlan,
})}

Player selected action:
${cleanLightSceneText(regionAction.actionText, 300)}

Recent locations:
${JSON.stringify(recentScenes)}

Image evidence:
${
  baseSize
    ? `- Image size: width=${baseSize.width}, height=${baseSize.height}
- The marked rectangle is the selected region to explore through.
- Use the marked entrance's visible structure and materials as connection evidence for the new location.`
    : `- No marked image is available for this request.
- Use the source scene, player selected action, region yaw/pitch/bounds if present, and world context to make the blueprint anyway.
- Do not return a generic fallback. Produce a concrete adjacent place that follows the player's action text.`
}

Return valid JSON only:
{
  "blueprint": {
    "title": "concrete Chinese location name",
    "label": "short map/hotspot label",
    "actionText": "前往...",
    "recognizedTarget": "what the selected visible region is",
    "targetDescription": "one or two Chinese sentences",
    "narrativeText": "2-4 short Chinese paragraphs for arrival context",
    "sceneTags": ["shrine", "outdoor"],
    "spaceTopology": "enclosed | passage | hub | open_area | unknown",
    "mapPlacement": {
      "relation": "forward | back | left | right | up | down | inward | outward | adjacent | remote",
      "verticalDelta": 0,
      "distance": "near | medium | far",
      "connectionType": "path | threshold | passage | vertical | transit | bridge | portal | boundary | unknown",
      "floorLabel": "optional",
      "reason": "Chinese reason",
      "confidence": 0.0
    },
    "fixedCharacters": [
      {
        "id": "optional local id",
        "name": "new fixed local character name",
        "role": "role in this scene",
        "age": "optional",
        "gender": "optional",
        "heightCm": 170,
        "identity": "stable identity",
        "personality": "short personality",
        "speakingStyle": "short speaking style",
        "speechExamples": ["short example"],
        "appearance": "Chinese appearance and outfit",
        "visualPrompt": "短中文外貌提示",
        "currentStateLabel": "what they are doing now",
        "placementHint": "where they are in the panorama",
        "reason": "why they belong here"
      }
    ],
    "fixedObjects": [
      {
        "id": "optional local id",
        "name": "usable object name",
        "description": "what the player can do with it and why it matters",
        "entityKind": "item | mechanism | clue | background | threat",
        "objectClass": "background | scene | fixed",
        "interactionMode": "inspect | use",
        "pickupMode": "none | requires_condition",
        "pickupDisabledReason": "if requires_condition",
        "gameplayFunction": "rest | shared_storage | rule_action | omit",
        "gameplayRule": {
          "id": "stable rule id; required for rule_action",
          "actionLabel": "short visible command",
          "description": "optional concrete description",
          "requirements": [{ "kind": "money | inventory | player_status | character_status | quest | time", "amount": 1, "itemId": "optional exact id", "itemName": "optional exact name", "quantity": 1, "statusId": "optional exact id", "operator": "gte | lte | eq | neq", "value": 0, "characterId": "optional exact id", "questId": "optional exact id", "questStatus": "active | completed | failed | hidden", "startMinuteOfDay": 0, "endMinuteOfDay": 1439 }],
          "costs": [{ "kind": "time | energy | money | inventory", "amount": 1, "itemId": "optional exact id", "itemName": "optional exact name" }],
          "effects": [{ "kind": "money | inventory | player_status | character_status | quest", "operation": "add | remove | set | complete | fail", "amount": 1, "itemId": "optional stable id", "itemName": "optional item name", "itemType": "common | consumable | equipment | skill | key | quest | clue", "quantity": 1, "statusId": "optional exact id", "steps": 1, "characterId": "optional exact id", "questId": "optional exact id" }],
          "repeat": { "mode": "unlimited | once | cooldown", "cooldownMinutes": 1440 },
          "successMessage": "short factual settlement message"
        },
        "placementHint": "where in panorama",
        "reason": "why it is a useful permanent interaction object"
      }
    ],
    "eventSeed": {
      "title": "small opening event title",
      "summary": "what interesting thing is happening",
      "targetKind": "character | item | mechanism | clue | background | threat | region",
      "targetName": "which fixed/pickup/region target anchors it",
      "openingLine": "short Chinese opening beat",
      "playerPrompt": "what the player can respond to"
    },
    "imagePrompt": "短中文全景画面描述，包含会画进全景里的固定人物和固定物品",
    "reason": "short Chinese reasoning",
    "confidence": 0.0
  }
}
`.trim();
}

export async function planLightSceneBlueprint(reqBody: any) {
  const startedAt = perfNowMs();
  const transitionReference = getTransitionReferenceImage(reqBody);
  const rawImage = String(
    reqBody?.imageDataUrl || transitionReference?.dataUrl || "",
  );
  const imageDataUrl = rawImage.startsWith(`${GENERATED_IMAGE_ROUTE}/`)
    ? await localImageUrlToDataUrl(rawImage)
    : rawImage;
  const hasImage = imageDataUrl.startsWith("data:image");
  const baseSize = hasImage ? readDataUrlImageSize(imageDataUrl) : null;
  const images =
    hasImage && baseSize
      ? [
          {
            label: getTransitionReferenceImageLabel(transitionReference),
            url: imageDataUrl,
          },
        ]
      : [];
  const raw = await callCharacterTextJsonWithImages({
    settings: reqBody?.settings,
    prompt: buildLightSceneBlueprintPrompt(reqBody, baseSize),
    images,
    promptId: "light-scene-blueprint",
    label: "light scene blueprint",
    timeoutMs: 120000,
  });
  const blueprint = normalizeLightSceneBlueprint(raw, reqBody);
  logPerf("light-scene:blueprint", startedAt, {
    title: blueprint.title,
    fixedCharacters: blueprint.fixedCharacters?.length || 0,
    fixedObjects: blueprint.fixedObjects?.length || 0,
    imageEvidence: images.length,
  });
  return blueprint;
}

export function normalizeLightSceneItemType(value: unknown) {
  const raw = cleanLightSceneText(value, 30).toLowerCase();
  if (
    raw === "common" ||
    raw === "consumable" ||
    raw === "key" ||
    raw === "quest" ||
    raw === "clue"
  ) {
    return raw;
  }
  return "common";
}

export function normalizeLightSceneResourceRarity(value: unknown) {
  const raw = cleanLightSceneText(value, 30).toLowerCase();
  return raw === "uncommon" || raw === "rare" ? raw : "common";
}

export function normalizeLightSceneActivityWeight(value: unknown) {
  const raw = cleanLightSceneText(value, 30).toLowerCase();
  if (raw === "low" || raw === "medium" || raw === "high") return raw;
  return "medium";
}

export function createFallbackLightScenePickupItemForRegistry(
  targetScene: any,
  blueprint: any,
  existingItems: any[],
) {
  const existingNames = new Set(
    existingItems
      .map((item) =>
        characterProfileMatchKey(
          item?.name || item?.itemName || item?.entityName,
        ),
      )
      .filter(Boolean),
  );
  const sceneText = `${targetScene?.title || ""} ${targetScene?.subtitle || ""} ${targetScene?.narrativeText || ""} ${(
    targetScene?.sceneTags || []
  ).join(" ")} ${blueprint?.title || ""} ${blueprint?.targetDescription || ""}`;
  const candidates = /神社|shrine|祈|赛钱|御守|鳥居|torii/i.test(sceneText)
    ? [
        {
          id: "pickup_old_wood_tag",
          name: "旧木牌",
          description: "一枚被放在角落的旧木牌，背面似乎刻着简短记号。",
          itemType: "clue",
          pickupMode: "allowed",
          quantity: 1,
          usable: false,
          placementHint: "放在前景低处，和固定物保持距离。",
          reason: "给玩家一个可拿起的信息线索。",
        },
        {
          id: "pickup_worn_coin",
          name: "磨旧硬币",
          description:
            "一枚边缘磨旧的硬币，可以拿起，也可能用于投进某个箱子或机关。",
          itemType: "common",
          pickupMode: "allowed",
          quantity: 1,
          usable: true,
          placementHint: "放在靠近地面的亮处。",
          reason: "给玩家一个可使用的小道具。",
        },
      ]
    : /室|房|屋|间|bed|room|desk|柜|店|shop/i.test(sceneText)
      ? [
          {
            id: "pickup_folded_note",
            name: "折起的纸条",
            description: "一张折得很小的纸条，像是被人临时塞在这里。",
            itemType: "clue",
            pickupMode: "allowed",
            quantity: 1,
            usable: false,
            placementHint: "放在桌面、床边或柜角附近。",
            reason: "室内场景适合出现可拿起的信息载体。",
          },
        ]
      : [
          {
            id: "pickup_knotted_thread",
            name: "系着结的细绳",
            description: "一小段打了结的细绳，像是从某个工具或包裹上脱落的。",
            itemType: "clue",
            pickupMode: "allowed",
            quantity: 1,
            usable: false,
            placementHint: "放在前景一侧，和固定物错开。",
            reason: "户外或通道里也应该有小型独立线索。",
          },
        ];
  return (
    candidates.find(
      (item) => !existingNames.has(characterProfileMatchKey(item.name)),
    ) || null
  );
}

export function normalizeLightSceneConsumableEffects(
  value: unknown,
  allowedStatusIds: Set<string>,
) {
  const used = new Set<string>();
  return (Array.isArray(value) ? value : [])
    .map((raw) => {
      if (!raw || typeof raw !== "object") return null;
      const effect = raw as { statusId?: unknown; steps?: unknown };
      const statusId = cleanLightSceneText(effect.statusId, 80);
      const steps = Number(effect.steps);
      if (
        !allowedStatusIds.has(statusId) ||
        used.has(statusId) ||
        !Number.isInteger(steps) ||
        steps === 0
      )
        return null;
      used.add(statusId);
      return { statusId, steps: clampNumber(steps, -3, 3) };
    })
    .filter(Boolean)
    .slice(0, 2);
}

export function normalizeLightSceneRegistryPlan(raw: any, reqBody: any) {
  const source = raw?.registry || raw?.plan || raw || {};
  const now = Date.now();
  const targetScene = reqBody?.targetScene || {};
  const blueprint = reqBody?.blueprint || {};
  const playerStatusIds = new Set<string>(
    normalizeStatusPanelForAi(reqBody)
      .items.filter(
        (item: any) => item.type === "number" && item.group === "player",
      )
      .map((item: any) => item.id),
  );
  const targetLocation = {
    sceneId: cleanLightSceneText(targetScene?.id, 120) || null,
    locationKey: cleanLightSceneText(targetScene?.locationKey, 160) || null,
    title: cleanLightSceneText(targetScene?.title, 120) || "当前地点",
    weight: 100,
    source: "ai",
    updatedAt: now,
  };
  const characters = [
    ...(Array.isArray(source.characters) ? source.characters : []),
    ...(Array.isArray(blueprint.fixedCharacters)
      ? blueprint.fixedCharacters
      : []
    ).map((character: any, index: number) => ({
      ...character,
      id: character?.id || `fixed_character_${index + 1}`,
      mobilityMode: "fixed",
      importance: "temporary",
      appearanceFrequency: "common",
      currentSceneId: targetScene?.id || null,
      currentLocationKey: targetScene?.locationKey || null,
      homeSceneId: targetScene?.id || null,
      homeLocationKey: targetScene?.locationKey || null,
      presence: "present",
      source: "manual",
    })),
  ]
    .map((item: any, index: number) => {
      const name = cleanLightSceneText(item?.name || item?.characterName, 60);
      if (!name) return null;
      const id =
        cleanLightSceneText(item?.id || item?.characterId, 120) ||
        `light_scene_character_${index + 1}`;
      const speechExamples = Array.isArray(item?.speechExamples)
        ? item.speechExamples
            .map((line: unknown) => cleanLightSceneText(line, 140))
            .filter(Boolean)
            .slice(0, 5)
        : [];
      return {
        id,
        name,
        profileId: cleanLightSceneText(item?.profileId, 120) || null,
        age: cleanLightSceneText(item?.age, 40) || undefined,
        gender: cleanLightSceneText(item?.gender, 40) || undefined,
        heightCm: Math.round(
          clampNumber(Number(item?.heightCm) || 170, 100, 240),
        ),
        identity:
          cleanLightSceneText(item?.identity || item?.role, 200) || undefined,
        role:
          cleanLightSceneText(item?.role || item?.identity, 160) || undefined,
        personality: cleanLightSceneText(item?.personality, 800) || undefined,
        speakingStyle:
          cleanLightSceneText(item?.speakingStyle, 800) || undefined,
        speechExamples,
        appearance: cleanLightSceneText(item?.appearance, 900) || undefined,
        visualPrompt:
          cleanLightSceneText(
            item?.visualPrompt || item?.appearancePrompt,
            1200,
          ) || undefined,
        currentSceneId:
          item?.currentSceneId === null
            ? null
            : cleanLightSceneText(item?.currentSceneId, 120) ||
              targetScene?.id ||
              null,
        currentLocationKey:
          item?.currentLocationKey === null
            ? null
            : cleanLightSceneText(item?.currentLocationKey, 160) ||
              targetScene?.locationKey ||
              null,
        homeSceneId:
          item?.homeSceneId === null
            ? null
            : cleanLightSceneText(item?.homeSceneId, 120) ||
              targetScene?.id ||
              null,
        homeLocationKey:
          item?.homeLocationKey === null
            ? null
            : cleanLightSceneText(item?.homeLocationKey, 160) ||
              targetScene?.locationKey ||
              null,
        presence:
          item?.presence === "nearby" ||
          item?.presence === "away" ||
          item?.presence === "unknown"
            ? item.presence
            : "present",
        mobilityMode:
          item?.mobilityMode === "mobile" || item?.mobilityMode === "fixed"
            ? item.mobilityMode
            : "fixed",
        autoMove: item?.mobilityMode === "mobile" ? true : false,
        importance:
          item?.importance === "preset" ||
          item?.importance === "promoted" ||
          item?.importance === "key"
            ? item.importance
            : "temporary",
        appearanceFrequency:
          item?.appearanceFrequency === "common" ||
          item?.appearanceFrequency === "rare" ||
          item?.appearanceFrequency === "occasional"
            ? item.appearanceFrequency
            : "common",
        currentStateLabel:
          cleanLightSceneText(
            item?.currentStateLabel || item?.stateLabel,
            140,
          ) ||
          cleanLightSceneText(item?.placementHint, 140) ||
          "在场",
        activityTags: normalizeLightSceneTags(
          item?.activityTags || targetScene?.sceneTags,
          [],
        ),
        activityLocations: [targetLocation],
        source: "manual",
        updatedAt: now,
        lastSeenAt: now,
        artProfile:
          item?.visualPrompt || item?.appearance
            ? {
                visualPrompt:
                  cleanLightSceneText(
                    item?.visualPrompt ||
                      item?.appearancePrompt ||
                      item?.appearance,
                    1600,
                  ) || undefined,
                references: [],
                updatedAt: now,
              }
            : undefined,
      };
    })
    .filter(Boolean)
    .slice(0, 2);
  const pickupItems = (
    Array.isArray(source.pickupItems)
      ? source.pickupItems
      : Array.isArray(source.items)
        ? source.items
        : []
  )
    .map((item: any, index: number) => {
      const name = cleanLightSceneText(
        item?.name || item?.itemName || item?.entityName,
        60,
      );
      if (!name) return null;
      const pickupMode = normalizeLightScenePickupMode(
        item?.pickupMode || item?.takeMode,
        "item",
      );
      const requestedType = normalizeLightSceneItemType(
        item?.itemType || item?.type,
      );
      const useEffects =
        requestedType === "consumable"
          ? normalizeLightSceneConsumableEffects(
              item?.useEffects,
              playerStatusIds,
            )
          : [];
      const itemType = useEffects.length ? "consumable" : "common";
      return {
        id:
          cleanLightSceneText(item?.id || item?.itemId, 100) ||
          `pickup_item_${index + 1}`,
        name,
        description:
          cleanLightSceneText(item?.description || item?.content, 520) ||
          undefined,
        itemType,
        rarity: normalizeLightSceneResourceRarity(item?.rarity),
        pickupMode:
          pickupMode === "requires_condition"
            ? "requires_condition"
            : "allowed",
        quantity: Number.isFinite(Number(item?.quantity))
          ? clampNumber(Math.floor(Number(item.quantity)), 1, 99)
          : 1,
        usable: useEffects.length > 0,
        consumeOnUse: useEffects.length > 0,
        useEffects: useEffects.length ? useEffects : undefined,
        placementHint:
          cleanLightSceneText(item?.placementHint || item?.positionHint, 180) ||
          undefined,
        reason: cleanLightSceneText(item?.reason, 220) || undefined,
      };
    })
    .filter(Boolean)
    .slice(0, 12);
  if (!pickupItems.length) {
    const fallbackPickup = createFallbackLightScenePickupItemForRegistry(
      targetScene,
      blueprint,
      pickupItems,
    );
    if (fallbackPickup) pickupItems.push(fallbackPickup);
  }
  const activityUpdates = (
    Array.isArray(source.activityUpdates) ? source.activityUpdates : []
  )
    .map((item: any) => {
      const characterId = cleanLightSceneText(item?.characterId, 120);
      const characterName = cleanLightSceneText(
        item?.characterName || item?.name,
        80,
      );
      if (!characterId && !characterName) return null;
      return {
        characterId: characterId || undefined,
        characterName: characterName || undefined,
        locationWeightHint: normalizeLightSceneActivityWeight(
          item?.locationWeightHint || item?.weightHint,
        ),
        reason: cleanLightSceneText(item?.reason, 260) || undefined,
      };
    })
    .filter(Boolean)
    .slice(0, 8);
  const presentCharacterIds = Array.isArray(source.presentCharacterIds)
    ? source.presentCharacterIds
        .map((item: unknown) => cleanLightSceneText(item, 120))
        .filter(Boolean)
        .slice(0, 3)
    : characters.map((character: any) => character.id).slice(0, 2);
  const nearbyCharacterIds = Array.isArray(source.nearbyCharacterIds)
    ? source.nearbyCharacterIds
        .map((item: unknown) => cleanLightSceneText(item, 120))
        .filter(Boolean)
        .slice(0, 8)
    : [];
  const notes = Array.isArray(source.notes)
    ? source.notes
        .map((item: unknown) => cleanLightSceneText(item, 220))
        .filter(Boolean)
        .slice(0, 6)
    : [];
  return {
    characters,
    pickupItems,
    activityUpdates,
    presentCharacterIds,
    nearbyCharacterIds,
    notes,
  };
}

export function buildLightSceneRegistryPrompt(reqBody: any) {
  const targetScene = reqBody?.targetScene || {};
  const blueprint = reqBody?.blueprint || {};
  const consumableStatuses = normalizeStatusPanelForAi(reqBody)
    .items.filter(
      (item: any) => item.type === "number" && item.group === "player",
    )
    .map((item: any) => ({
      id: item.id,
      label: item.label,
      step: item.step || 1,
    }));
  const scenarioStructurePrompt = buildScenarioStructurePrompt(reqBody);
  const worldStatePrompt = buildWorldStatePrompt(reqBody);
  const characterProfilesPrompt = buildCharacterProfilesPrompt(
    reqBody,
    "region",
  );
  const existingCharacters = Object.values(reqBody?.worldCharacters || {})
    .slice(0, 30)
    .map((character: any) => ({
      id: character.id,
      name: character.name,
      identity: character.identity || character.role,
      mobilityMode: character.mobilityMode,
      importance: character.importance,
      activityTags: character.activityTags,
      activityLocations: character.activityLocations,
      presence: character.presence,
    }));

  return `
You are the registry stage for a generated light-interaction 360 scene.

The SCENE BLUEPRINT has already decided what is permanently painted into the panorama.
Your job is to convert that plan into persistent world records and add only loose overlay items / movement rules that do not contradict the panorama.

Rules:
- If blueprint.fixedCharacters exists, register those as real worldCharacters with mobilityMode="fixed", autoMove=false, home/current scene = target scene, presence="present".
- Do not duplicate existing characters with the same name/id.
- Do not create extra fixed characters beyond the blueprint.
- pickupItems is the renewable resource candidate pool for this location. Return 8 distinct candidates by default, never more than 12.
- These candidates are loose overlay items, not painted into the panorama. The program will select only 3-4 of them for the current day and refresh that visible batch locally without another AI call.
- Give every candidate a stable id, a rarity (common, uncommon, or rare), and pickupMode="allowed". Do not write timers or "available tomorrow" descriptions.
- Prefer roughly 5 common, 2 uncommon, and 1 rare candidate. Each must be a concrete world-fitting object that can really enter inventory.
- Keep candidates small and physically placeable: plants, food, paper slips, coins, thread, tools, medicine packets, materials, samples, broken parts, or other hand-sized objects appropriate to this world and location.
- Renewable candidates may only be common items or consumables. Never generate equipment here.
- A consumable must include 1-2 useEffects. Each statusId must come from the allowed player status list below, and steps must be a non-zero integer from -3 to 3. It is always consumed after one use.
- If no allowed player status exists, return only common items. Common items must omit useEffects and have usable=false.
- For old/mobile characters, decide which ones can add this new scene to their possible activity locations. Use activityUpdates only for mobile/promoted/preset/key characters that actually fit the place and story.
- Fixed characters should not be added to other activity locations unless explicitly promoted later.
- Hidden probabilities are handled by frontend. You only say low/medium/high.
- Keep everything inside the current world card and save. Do not borrow from other cards.
- presentCharacterIds means this scene starts with those characters actually visible/in conversation range. nearbyCharacterIds means they are plausible to interrupt later but are not currently on stage.
- Do not put every plausible character in presentCharacterIds; choose 0-2 at most, and only when the scene/story naturally invites them.

Scenario:
Title: ${cleanLightSceneText(reqBody?.scenarioTitle, 120)}
Description: ${cleanLightSceneText(reqBody?.scenarioDescription, 800)}
${scenarioStructurePrompt}
World rules:
${String(reqBody?.scenarioPrompt || "").slice(0, 1800)}
Visual style:
${String(reqBody?.scenarioImagePrompt || "").slice(0, 1200)}

${worldStatePrompt}

${characterProfilesPrompt}

Target scene:
${JSON.stringify({
  id: targetScene.id,
  title: targetScene.title,
  locationKey: targetScene.locationKey,
  narrativeText: String(targetScene.narrativeText || "").slice(0, 900),
  sceneTags: targetScene.sceneTags,
  explorationPlan: targetScene.explorationPlan,
})}

Scene blueprint:
${JSON.stringify(blueprint)}

Existing world characters:
${JSON.stringify(existingCharacters)}

Allowed player numeric statuses for consumables:
${JSON.stringify(consumableStatuses)}

Return valid JSON only:
{
  "registry": {
    "characters": [
      {
        "id": "stable id",
        "name": "Chinese name",
        "age": "optional",
        "gender": "optional",
        "heightCm": 170,
        "identity": "stable identity",
        "role": "role in this scene",
        "personality": "short personality",
        "speakingStyle": "short speaking style",
        "speechExamples": ["short speech sample"],
        "appearance": "Chinese appearance and outfit",
        "visualPrompt": "English identity visual prompt",
        "currentStateLabel": "what they are doing",
        "mobilityMode": "fixed",
        "importance": "temporary",
        "appearanceFrequency": "common"
      }
    ],
    "pickupItems": [
      {
        "id": "loose item id",
        "name": "loose item name",
        "description": "what player may pick up",
        "itemType": "common | consumable",
        "rarity": "common | uncommon | rare",
        "pickupMode": "allowed",
        "quantity": 1,
        "usable": false,
        "consumeOnUse": false,
        "useEffects": [{ "statusId": "allowed player status id", "steps": 1 }],
        "placementHint": "where to overlay it without contradicting panorama",
        "reason": "why this loose item fits"
      }
    ],
    "activityUpdates": [
      {
        "characterId": "existing mobile character id if known",
        "characterName": "existing character name",
        "locationWeightHint": "low | medium | high",
        "reason": "why this character may appear here"
      }
    ],
    "presentCharacterIds": ["registered fixed/new character ids that are actually present"],
    "nearbyCharacterIds": ["existing mobile character ids that are plausible nearby"],
    "notes": ["short implementation note"]
  }
}
`.trim();
}

export async function planLightSceneRegistry(reqBody: any) {
  const startedAt = perfNowMs();
  const raw = await callCharacterTextJsonWithImages({
    settings: reqBody?.settings,
    prompt: buildLightSceneRegistryPrompt(reqBody),
    images: [],
    promptId: "light-scene-registry",
    label: "light scene registry",
    timeoutMs: 100000,
  });
  const registry = normalizeLightSceneRegistryPlan(raw, reqBody);
  logPerf("light-scene:registry", startedAt, {
    characters: registry.characters?.length || 0,
    pickupItems: registry.pickupItems?.length || 0,
    activityUpdates: registry.activityUpdates?.length || 0,
  });
  return registry;
}

export function normalizeLightSceneDirectorEvent(raw: any, reqBody: any) {
  const source = raw?.directorEvent || raw?.event || raw?.plan || raw || {};
  const blueprint = reqBody?.blueprint || {};
  const seed = blueprint.eventSeed || {};
  const title =
    cleanLightSceneText(source.title || seed.title, 100) ||
    `${cleanLightSceneText(reqBody?.targetScene?.title, 60) || "新地点"}的开场`;
  const summary =
    cleanLightSceneText(
      source.summary || source.description || seed.summary,
      700,
    ) ||
    cleanLightSceneText(reqBody?.targetScene?.narrativeText, 360) ||
    "玩家刚进入新地点时发生的开场事件。";
  const rawTargetKind =
    source.targetKind || source.entityKind || seed.targetKind || "region";
  const targetKind =
    cleanLightSceneText(rawTargetKind, 40) === "region"
      ? "region"
      : normalizeLightSceneEntityKind(rawTargetKind, "background");
  const scriptLines = (
    Array.isArray(source.scriptLines)
      ? source.scriptLines
      : Array.isArray(source.lines)
        ? source.lines
        : []
  )
    .map((line: unknown) => cleanLightSceneText(line, 420))
    .filter(Boolean)
    .slice(0, 28);
  return {
    title,
    summary,
    targetKind,
    targetName:
      cleanLightSceneText(
        source.targetName || source.entityName || seed.targetName,
        100,
      ) || undefined,
    openingLine:
      cleanLightSceneText(
        source.openingLine || source.line || seed.openingLine,
        260,
      ) ||
      scriptLines[0] ||
      summary.slice(0, 180),
    playerPrompt:
      cleanLightSceneText(source.playerPrompt || seed.playerPrompt, 200) ||
      "你可以回应、检查、询问，或选择是否继续深入。",
    rewardHint: cleanLightSceneText(source.rewardHint, 220) || undefined,
    penaltyHint: cleanLightSceneText(source.penaltyHint, 220) || undefined,
    scriptLines: scriptLines.length
      ? scriptLines
      : [
          cleanLightSceneText(source.openingLine || seed.openingLine, 300) ||
            summary.slice(0, 220),
          cleanLightSceneText(source.playerPrompt || seed.playerPrompt, 220) ||
            "玩家可以决定怎样介入这一幕。",
        ],
  };
}

export function buildLightSceneDirectorEventPrompt(reqBody: any) {
  const targetScene = reqBody?.targetScene || {};
  const blueprint = reqBody?.blueprint || {};
  const registry = reqBody?.registry || {};
  const scenarioStructurePrompt = buildScenarioStructurePrompt(reqBody);
  const worldStatePrompt = buildWorldStatePrompt(reqBody);
  const eventBoardMemoryPrompt = buildEventBoardMemoryPrompt(reqBody, {
    recentLimit: 8,
    longTermLimit: 4,
    summaryMaxLength: 900,
    includeActorWarning: false,
  });
  const characterProfilesPrompt = buildCharacterProfilesPrompt(
    reqBody,
    "region",
  );

  return `
You are the director for a production 360 story game.

The player has just created a new light-interaction scene by frame-select exploration.
The image may still be generating, but the text blueprint and registry are known.

Your job:
- Write one interesting opening event for this new scene.
- It should feel like the start of a playable scene, not a long fixed novel.
- It can involve the fixed character if one exists, a fixed object, a loose pickup item, or the selected region itself.
- Do not force all nearby characters to appear. Use 1 primary anchor; other people may stay as context.
- Use show-don't-tell style: actions and dialogue are better than explaining emotion.
- The event will be attached to one visible hotspot after image placement. Pick targetKind/targetName accordingly.
- Keep scriptLines suitable for comic/AVG staged performance: each line should be either "角色名：台词", "动作：...", or plain narration. No label "旁白：".

Scenario:
Title: ${cleanLightSceneText(reqBody?.scenarioTitle, 120)}
Description: ${cleanLightSceneText(reqBody?.scenarioDescription, 800)}
${scenarioStructurePrompt}
World rules:
${String(reqBody?.scenarioPrompt || "").slice(0, 1800)}

${worldStatePrompt}

${eventBoardMemoryPrompt}

${characterProfilesPrompt}

Target scene:
${JSON.stringify({
  title: targetScene.title,
  locationKey: targetScene.locationKey,
  narrativeText: String(targetScene.narrativeText || "").slice(0, 1000),
  sceneTags: targetScene.sceneTags,
  objects: targetScene.objects,
})}

Blueprint:
${JSON.stringify(blueprint)}

Registry:
${JSON.stringify(registry)}

Return valid JSON only:
{
  "directorEvent": {
    "title": "short Chinese event title",
    "summary": "what happens, which characters are involved, why the player should care, and what may happen next",
    "targetKind": "character | item | mechanism | clue | threat | background | region",
    "targetName": "visible anchor name",
    "openingLine": "first short dialogue/action beat",
    "playerPrompt": "specific question or choice for the player to answer",
    "rewardHint": "optional",
    "penaltyHint": "optional",
    "scriptLines": [
      "line 1",
      "line 2",
      "line 3"
    ]
  }
}
`.trim();
}

export async function planLightSceneDirectorEvent(reqBody: any) {
  const startedAt = perfNowMs();
  const raw = await callCharacterTextJsonWithImages({
    settings: reqBody?.settings,
    prompt: buildLightSceneDirectorEventPrompt(reqBody),
    images: [],
    promptId: "light-scene-director-event",
    label: "light scene director event",
    timeoutMs: 100000,
  });
  const directorEvent = normalizeLightSceneDirectorEvent(raw, reqBody);
  logPerf("light-scene:director-event", startedAt, {
    title: directorEvent.title,
    targetName: directorEvent.targetName,
    lines: directorEvent.scriptLines?.length || 0,
  });
  return directorEvent;
}

export function normalizeLightSceneHotspotPlacements(
  raw: any,
  reqBody: any,
  baseSize: { width: number; height: number },
) {
  const source = Array.isArray(raw?.placements)
    ? raw.placements
    : Array.isArray(raw?.hotspots)
      ? raw.hotspots
      : Array.isArray(raw?.items)
        ? raw.items
        : Array.isArray(raw)
          ? raw
          : [];
  const results: any[] = [];
  const seen = new Set<string>();
  const blueprintFixedObjects = Array.isArray(reqBody?.blueprint?.fixedObjects)
    ? reqBody.blueprint.fixedObjects
    : [];
  for (const item of source.slice(0, 12)) {
    if (!item) continue;
    const rawKind = cleanLightSceneText(
      item.targetKind || item.kind || item.role,
      40,
    );
    if (rawKind === "event_anchor") continue;
    const targetKind =
      rawKind === "return" ||
      rawKind === "fixed_character" ||
      rawKind === "mobile_character" ||
      rawKind === "fixed_object" ||
      rawKind === "pickup_item" ||
      rawKind === "region"
        ? rawKind
        : "region";
    const anchorOnly = item?.anchorOnly === true && targetKind === "region";
    if (
      targetKind !== "return" &&
      (item?.usable === false || item?.shouldAdd === false)
    )
      continue;
    const confidence = Number(item.confidence);
    const visibleEvidence = cleanLightSceneText(
      item.visibleEvidence || item.evidence,
      220,
    );
    if (
      targetKind === "return" &&
      (item?.usable !== true ||
        !visibleEvidence ||
        !Number.isFinite(confidence) ||
        confidence < 0.45)
    )
      continue;
    const targetName =
      cleanLightSceneHotspotTargetName(
        item.targetName || item.entityName || item.name || item.label,
        80,
      ) ||
      (targetKind === "return"
        ? cleanLightSceneHotspotTargetName(reqBody?.sourceScene?.title, 80) ||
          "返回上一地点"
        : "");
    if (!targetName) continue;
    const targetId =
      cleanLightSceneText(item.targetId || item.id, 120) || undefined;
    const blueprintFixedObject =
      targetKind === "fixed_object"
        ? blueprintFixedObjects.find(
            (object: any) =>
              (targetId && cleanLightSceneText(object?.id, 120) === targetId) ||
              characterProfileMatchKey(object?.name) ===
                characterProfileMatchKey(targetName),
          )
        : undefined;
    const rawRect =
      targetKind === "return"
        ? item.routeRect || item.bounds || item.selection || item.rect
        : item.bounds ||
          item.selection ||
          item.rect ||
          item.hotspotRect ||
          item.position ||
          item;
    const rect = targetKind === "return"
      ? normalizePanoramaRouteRect(rawRect, baseSize)
      : normalizePanoramaRect(rawRect, baseSize, results.length);
    if (!rect) continue;
    if (
      targetKind !== "return" &&
      Number.isFinite(confidence) &&
      confidence < 0.18
    )
      continue;
    const entityKind = normalizeLightSceneEntityKind(
      item.entityKind || item.kind,
      targetKind === "fixed_character" || targetKind === "mobile_character"
        ? "character"
        : "item",
    );
    const rawObjectClass = normalizeLightSceneObjectClass(
      item.objectClass || item.class,
      targetKind === "pickup_item"
        ? "independent"
        : targetKind === "fixed_object"
          ? "scene"
          : "background",
    );
    const objectClass =
      targetKind === "pickup_item"
        ? "independent"
        : rawObjectClass === "independent"
          ? "scene"
          : rawObjectClass;
    const pickupMode =
      targetKind === "pickup_item"
        ? normalizeLightScenePickupMode(
            item.pickupMode || "allowed",
            entityKind,
          )
        : targetKind === "fixed_character" || targetKind === "mobile_character"
          ? "none"
          : normalizeLightScenePickupMode(item.pickupMode, entityKind);
    const key = `${targetKind}:${targetName}:${Math.round(rect.x * 100)}:${Math.round(rect.y * 100)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({
      targetKind,
      anchorOnly,
      targetId,
      targetName,
      label:
        cleanLightSceneHotspotTargetName(item.label || targetName, 40) ||
        targetName,
      content:
        cleanLightSceneText(item.content || item.description, 420) || undefined,
      entityKind,
      interactionMode:
        item.interactionMode === "dialogue" || entityKind === "character"
          ? "dialogue"
          : item.interactionMode === "use"
            ? "use"
            : "inspect",
      objectClass,
      pickupMode,
      pickupDisabledReason:
        pickupMode === "requires_condition"
          ? cleanLightSceneText(
              item.pickupDisabledReason || item.blockedReason,
              180,
            ) || "需要进一步互动确认条件。"
          : cleanLightSceneText(item.pickupDisabledReason, 180) || undefined,
      pickupItemId:
        cleanLightSceneText(item.pickupItemId || item.itemId, 100) || undefined,
      pickupItemName:
        cleanLightSceneHotspotTargetName(
          item.pickupItemName || item.itemName,
          80,
        ) || undefined,
      pickupItemType: normalizeLightSceneItemType(
        item.pickupItemType || item.itemType,
      ),
      pickupQuantity: Number.isFinite(
        Number(item.pickupQuantity ?? item.quantity),
      )
        ? clampNumber(
            Math.floor(Number(item.pickupQuantity ?? item.quantity)),
            1,
            99,
          )
        : undefined,
      pickupDescription:
        cleanLightSceneText(
          item.pickupDescription || item.itemDescription,
          500,
        ) || undefined,
      pickupUsable: item.pickupUsable === true || item.usable === true,
      pickupRemoveHotspot: item.pickupRemoveHotspot !== false,
      gameplayFunction: normalizeSceneGameplayFunction(
        blueprintFixedObject?.gameplayFunction,
      ),
      gameplayRule:
        blueprintFixedObject?.gameplayFunction === "rule_action"
          ? normalizeGameplayRule(
              blueprintFixedObject?.gameplayRule,
              targetId ||
                cleanLightSceneText(blueprintFixedObject?.id, 100) ||
                `rule_${results.length + 1}`,
            ) || undefined
          : undefined,
      confidence: Number.isFinite(confidence)
        ? clampNumber(confidence, 0, 1)
        : undefined,
      reason: cleanLightSceneText(item.reason, 220) || undefined,
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      yaw: rect.yaw,
      pitch: rect.pitch,
      bounds: rect.bounds,
      ...(reqBody?.hotspotSpatialHints === true ? normalizeHotspotDistanceHint(item) : {}),
    });
  }
  return results.slice(0, 12);
}

export function buildLightSceneHotspotPlacementPrompt(
  reqBody: any,
  baseSize: { width: number; height: number },
) {
  const targetScene = reqBody?.targetScene || {};
  const blueprint = reqBody?.blueprint || {};
  const registry = reqBody?.registry || {};
  const directorEvent = reqBody?.directorEvent || {};
  const transitionReference = getTransitionReferenceImage(reqBody);
  const fixedCharacterKeys = new Set(
    (blueprint.fixedCharacters || [])
      .flatMap((character: any) => [character?.id, character?.name])
      .map((value: unknown) => characterProfileMatchKey(value))
      .filter(Boolean),
  );
  const presentCharacterKeys = new Set(
    (registry.presentCharacterIds || [])
      .map((value: unknown) => characterProfileMatchKey(value))
      .filter(Boolean),
  );
  const characterCandidates = [
    ...(Array.isArray(registry.characters) ? registry.characters : []),
    ...Object.values(reqBody?.worldCharacters || {}),
  ];
  const mobileOverlayCharacters = characterCandidates
    .filter((character: any, index: number, items: any[]) => {
      const idKey = characterProfileMatchKey(character?.id);
      const nameKey = characterProfileMatchKey(character?.name);
      const isPresent =
        presentCharacterKeys.has(idKey) || presentCharacterKeys.has(nameKey);
      const isFixed =
        character?.mobilityMode === "fixed" ||
        fixedCharacterKeys.has(idKey) ||
        fixedCharacterKeys.has(nameKey);
      if (!isPresent || isFixed) return false;
      return (
        items.findIndex((candidate: any) => {
          const candidateId = characterProfileMatchKey(candidate?.id);
          const candidateName = characterProfileMatchKey(candidate?.name);
          return (
            (idKey && candidateId === idKey) ||
            (nameKey && candidateName === nameKey)
          );
        }) === index
      );
    })
    .slice(0, 2)
    .map((character: any) => ({
      id: character.id,
      name: character.name,
      identity: character.identity || character.role,
      currentStateLabel: character.currentStateLabel,
      mobilityMode: character.mobilityMode,
      appearance: character.appearance,
    }));
  const existingHotspots = Array.isArray(targetScene?.hotspots)
    ? targetScene.hotspots.slice(0, 12).map((hotspot: any) => ({
        id: hotspot.id,
        type: hotspot.type,
        label: hotspot.label,
        targetSceneId: hotspot.targetSceneId,
        entityName: hotspot.entityName || hotspot.characterName,
        x: hotspot.x,
        y: hotspot.y,
      }))
    : [];

  return `
You are placing hotspots on a generated 360 equirectangular panorama.

Image 1 is the previous scene with the selected transition marked.
Image 2 is the generated new panorama.

Task:
- Read the adjacent location name and description from the transition context. Place a return hotspot only when Image 2 visibly shows the part of the space that most naturally serves as the way back there through the marked entrance in Image 1. Otherwise omit it.
- For the return hotspot, routeRect is its clickable visible passage area and its center is the hotspot position.
- Do not assume what form an entrance must take. Use only visible evidence in Image 2 and the supplied adjacent-location information.
- Cover the most recognizable visible entrance area itself, not merely the lowest point where movement begins or where a player's feet would touch the ground.
- Place hotspots for fixed characters/objects only if the target is visible in Image 2.
- Place every listed mobile overlay character and loose pickup item even though they are not painted into Image 2.
- Also return exactly 3 reusable empty character anchors with targetKind "region" and anchorOnly true. These are hidden reserve positions, not interactive regions and not extra characters.
- Choose each overlay's physical footprint after inspecting Image 2: standing characters rest on visible ground; flying or hovering characters occupy clear open air; pickup items rest on a plausible table, shelf, counter, seat, or floor instead of floating.
- Use the character identity/currentStateLabel and pickup placementHint when deciding whether it stands, flies, sits, hangs, or rests on a surface.
- The returned rect is the overlay's intended visible footprint in Image 2. Keep its bottom aligned with its support surface when grounded, and size it for the apparent foreground/background distance.
- For mobile characters, size rect height as a 170 cm reference person at that chosen distance. Runtime applies the character's actual height later; rect width must not represent character height.
- Reusable character anchors are standing positions on walkable floor only, never tables, counters, shelves, seats, or other object surfaces. Their rect height is a 170 cm person at that location; keep the 3 anchors separate and clear.
- Keep overlay footprints clear of doors, return passages, important fixed targets, and each other. Do not place several overlays at nearly the same yaw/pitch.
- Do not create a separate event hotspot. The director event should attach to one existing interactive target by matching targetName/entityKind later.
- Do not invent extra characters.
- Do not put pickup hotspots on painted background/fixed objects unless pickupMode is requires_condition.
- If a target is not visible and not a loose pickup overlay, skip it.
- Keep rectangles clickable but not huge.
- Do not stack hotspots in one clump. Spread overlays across different physically plausible visible areas when possible.
- Player-facing hotspot labels must be unified interaction entry labels. Do not output labels like "观察", "查看", "观察点", "查看细节", "事件：...", "拿起...", "拾取...", "打开...", "操作...", "询问...", or "检查...".
- Use label "互动 目标名" or just the target name. Pickup ability must be stored only in pickupMode/pickupItemName metadata; it must not appear as a separate "拿起" hotspot label.
- Fixed object labels should identify the usable target, not scenery. Pickup item labels should still look like an interaction entry, while pickupMode marks whether it can be taken inside the interaction layer.

Target scene:
${JSON.stringify({
  title: targetScene.title,
  locationKey: targetScene.locationKey,
  narrativeText: String(targetScene.narrativeText || "").slice(0, 700),
  existingHotspots,
})}

Blueprint permanent panorama contents:
${JSON.stringify({
  fixedCharacters: blueprint.fixedCharacters || [],
  fixedObjects: blueprint.fixedObjects || [],
})}

Registry loose/generated contents:
${JSON.stringify({
  mobileOverlayCharacters,
  pickupItems: registry.pickupItems || [],
})}

Adjacent location reached through the marked transition:
${JSON.stringify({
  name: transitionReference?.sourceSceneTitle || "未知地点",
  description: transitionReference?.sourceSceneDescription || "",
})}

Director event:
${JSON.stringify(directorEvent)}

Coordinate rules:
- Image 2 size is width=${baseSize.width}, height=${baseSize.height}.
- rect x/y is its top-left corner; width/height is its visible footprint. Values may be normalized 0..1 or full image pixels.
- The return hotspot uses routeRect instead of rect.
- The return routeRect should cover the most recognizable visible entrance area itself; its center is the hotspot position. Do not reduce it to the lowest movement point or ground contact point.
- targetKind must be one of: return, fixed_character, mobile_character, fixed_object, pickup_item, region.

Return valid JSON only:
{
  "placements": [
    {
      "targetKind": "return | fixed_character | mobile_character | fixed_object | pickup_item | region",
      "anchorOnly": false,
      "usable": true,
      "visibleEvidence": "required for return: visible matching structure",
      "targetId": "id from blueprint/registry when available",
      "targetName": "visible or overlay target name",
      "label": "short Chinese UI label, preferably 互动 + target name",
      "content": "short Chinese click content",
      "entityKind": "character | item | mechanism | clue | threat | background",
      "interactionMode": "dialogue | inspect | use",
      "objectClass": "background | scene | fixed | independent",
      "pickupMode": "none | allowed | requires_condition",
      "pickupItemName": "if pickup item",
      "confidence": 0.0,
      "reason": "short Chinese reason",
      "rect": { "x": 0, "y": 0, "width": 100, "height": 120 },
      "routeRect": { "x": 0, "y": 0, "width": 100, "height": 120 }
    }
  ]
}
`.trim();
}

export async function placeLightSceneHotspots(reqBody: any) {
  const startedAt = perfNowMs();
  const imageDataUrl = String(reqBody?.imageDataUrl || "");
  if (!imageDataUrl.startsWith("data:image")) return [];
  const baseSize = readDataUrlImageSize(imageDataUrl);
  if (!baseSize) return [];
  const transitionReference = getTransitionReferenceImage(reqBody);
  const images = await prepareModelEvidenceImages(
    [
      transitionReference?.dataUrl
        ? {
            label: getTransitionReferenceImageLabel(transitionReference),
            url: transitionReference.dataUrl,
          }
        : null,
      { label: "generated new panorama", url: imageDataUrl },
    ].filter(Boolean) as Array<{ label: string; url: string }>,
  );
  const raw = await callCharacterTextJsonWithImages({
    settings: reqBody?.settings,
    prompt: [buildLightSceneHotspotPlacementPrompt(reqBody, baseSize), hotspotDistanceHintPrompt(reqBody?.hotspotSpatialHints)].filter(Boolean).join("\n\n"),
    images,
    promptId: "light-scene-hotspot-placement",
    label: "light scene hotspot placement",
    timeoutMs: 120000,
  });
  const placements = normalizeLightSceneHotspotPlacements(
    raw,
    reqBody,
    baseSize,
  );
  logPerf("light-scene:hotspot-placement", startedAt, {
    placements: placements.length,
  });
  return placements;
}

export function normalizePanoramaRouteRect(
  rawRect: any,
  baseSize: { width: number; height: number },
  strictPixels = false,
) {
  if (strictPixels) {
    const { x, y, width, height } = rawRect || {};
    if (![x, y, width, height].every(value => typeof value === "number" && Number.isFinite(value))
      || x < 0 || y < 0 || width <= 0 || height <= 0
      || x + width > baseSize.width || y + height > baseSize.height) return null;
    return normalizePanoramaRect(rawRect, baseSize, 0, true);
  }
  const values = [
    rawRect?.x ?? rawRect?.left,
    rawRect?.y ?? rawRect?.top,
    rawRect?.width ?? rawRect?.w,
    rawRect?.height ?? rawRect?.h,
  ];
  if (
    values.some(
      (value) =>
        value === null ||
        value === undefined ||
        value === "" ||
        !Number.isFinite(Number(value)),
    )
  ) {
    return null;
  }
  return normalizePanoramaRect(rawRect, baseSize);
}

export function buildLocationDesignBriefPrompt(scene: any) {
  const plan = scene?.explorationPlan || {};
  const brief = String(plan.locationDesignBrief || "").trim();
  return brief ? brief.slice(0, 220) : "";
}
