// Extracted from ../routes/sceneRoutes.ts without behavior changes.
import { GENERATED_IMAGE_ROUTE } from "./breachCutout";
import { perfNowMs, localImageUrlToDataUrl, logPerf, readDataUrlImageSize } from "./imageUtils";
import { callCharacterTextJsonWithImages } from "./modelCalls";
import sharp from "sharp";
import { clampNumber } from "./worldState";
import { buildScenarioStructurePrompt } from "./characterProfiles";
import { normalizeSpaceTopology, getTransitionReferenceImage, getTransitionReferenceImageLabel, normalizePanoramaRouteRect, buildLocationDesignBriefPrompt } from "./lightScene";

export function buildReturnHotspotPlacementPrompt(
  reqBody: any,
  baseSize: { width: number; height: number },
  transitionReference: ReturnType<typeof getTransitionReferenceImage>,
) {
  const currentScene = reqBody?.currentScene || {};
  const newSceneTitle = String(currentScene?.title || "")
    .trim()
    .slice(0, 80);
  const newSceneText = String(currentScene?.narrativeText || "")
    .trim()
    .slice(0, 1000);
  const previousSceneTitle = String(
    transitionReference?.sourceSceneTitle || "上一地点",
  )
    .trim()
    .slice(0, 80);
  return `
You are placing one navigation hotspot in a first-person 360 equirectangular panorama.

Image 1 is the previous scene panorama with the player's selected entrance/transition area marked.
Image 2 is the generated NEW scene panorama after the player arrived.

Task:
- Read the adjacent location name and description from the transition context, then find the part of Image 2 that most naturally and visibly serves as the way back to "${previousSceneTitle}" through the marked entrance in Image 1.
- Use routeRect for the clickable visible passage area. The hotspot is placed at the center of this rectangle.
- Do not assume what form an entrance must take. It may be any visible spatial boundary or transition that makes sense for the adjacent location.
- Cover the most recognizable visible entrance area itself, not merely the lowest point where movement begins or where a player's feet would touch the ground.
- If Image 2 does not visibly support a matching return passage, set usable=false and do not invent coordinates.

New scene:
Title: ${newSceneTitle || "Untitled"}
Narrative:
${newSceneText || "No narrative text."}

Transition context:
Player action: ${transitionReference?.actionText || "unknown"}
Recognized target in previous scene: ${transitionReference?.recognizedTarget || "unknown"}
Previous scene title: ${previousSceneTitle}
Previous scene description: ${String(transitionReference?.sourceSceneDescription || "").trim() || "unknown"}

Coordinate rules:
- Use Image 2 pixel coordinates.
- Image 2 size is width=${baseSize.width}, height=${baseSize.height}.
- routeRect should loosely cover the visible passage.

Return valid JSON only:
{
  "usable": true,
  "visibleEvidence": "what passage was selected in Image 2",
  "reason": "short Chinese explanation",
  "confidence": 0.0,
  "routeRect": { "x": 0, "y": 0, "width": 100, "height": 120 }
}
`.trim();
}

export function normalizeReturnHotspotPlacement(
  raw: any,
  baseSize: { width: number; height: number },
  transitionReference: ReturnType<typeof getTransitionReferenceImage>,
) {
  const source =
    raw?.returnHotspotPlacement ||
    raw?.hotspotPlacement ||
    raw?.placement ||
    raw?.hotspot ||
    raw;
  if (!source) return null;
  const confidence = Number(source.confidence);
  const visibleEvidence = String(
    source.visibleEvidence || source.evidence || "",
  ).trim();
  if (
    source.usable !== true ||
    !visibleEvidence ||
    !Number.isFinite(confidence) ||
    confidence < 0.45
  )
    return null;
  const routeRect = normalizePanoramaRouteRect(
    source.routeRect || source.rect || source.entryRect || source.entranceRect,
    baseSize,
  );
  if (!routeRect) return null;

  return {
    ...routeRect,
    targetSceneId: transitionReference?.sourceSceneId,
    confidence: clampNumber(confidence, 0, 1),
    reason: String(source.reason || source.notes || visibleEvidence)
      .trim()
      .slice(0, 220),
  };
}

export function buildPreloadEntrySuggestionPrompt(
  reqBody: any,
  baseSize: { width: number; height: number },
) {
  const currentScene = reqBody?.currentScene || {};
  const recentScenes = Array.isArray(reqBody?.sceneHistory)
    ? reqBody.sceneHistory.slice(-4).map((scene: any) => ({
        title: scene?.title,
        locationKey: scene?.locationKey,
        createdByAction: scene?.createdByAction,
      }))
    : [];
  const existingHotspots = Array.isArray(currentScene?.hotspots)
    ? currentScene.hotspots.slice(-12).map((hotspot: any) => ({
        label: hotspot?.label,
        type: hotspot?.type,
        x: hotspot?.x,
        y: hotspot?.y,
        yaw: hotspot?.yaw,
        pitch: hotspot?.pitch,
        status: hotspot?.generationStatus,
      }))
    : [];
  const scenarioStructurePrompt = buildScenarioStructurePrompt(reqBody);

  return `
You are a map preload director for a first-person 360 equirectangular panorama.

Image 1 is the current playable panorama. Pick at most one visible place that is worth preloading as a connected next location.

Goal:
- Choose a real in-world navigation affordance visible in the panorama: a place the player could plausibly enter, pass through, move toward, climb into, descend into, cross into, or otherwise use to reach another map node in this scenario's own style.
- The choice must be anchored to the image, not to the screen center.
- Prefer a target that would lead to a meaningfully different connected place, not a reskin of the current view.
- Avoid decorative-only details, isolated characters, random props, UI-like overlays, and locations already covered by existing hotspots.
- If there is no clear useful target, return shouldPreload=false.
- Do not use the generic label "继续深入".

Current scene:
Title: ${String(currentScene?.title || "").slice(0, 100)}
Location key: ${String(currentScene?.locationKey || "").slice(0, 120)}
Narrative:
${String(currentScene?.narrativeText || "").slice(0, 1000)}

Scene image prompt:
${String(currentScene?.imagePrompt || "").slice(0, 1000)}

Scenario:
Title: ${String(reqBody?.scenarioTitle || "").slice(0, 100)}
Description: ${String(reqBody?.scenarioDescription || "").slice(0, 500)}
${scenarioStructurePrompt}
World rules:
${String(reqBody?.scenarioPrompt || "").slice(0, 1200)}
Visual style:
${String(reqBody?.scenarioImagePrompt || "").slice(0, 800)}

Recent map history:
${JSON.stringify(recentScenes)}

Existing hotspots to avoid:
${JSON.stringify(existingHotspots)}

Coordinate rules:
- Image size is width=${baseSize.width}, height=${baseSize.height}.
- selection is a loose rectangle around the visible entry affordance.
- x/y/width/height may be normalized 0..1 or full image pixels.

Return valid JSON only:
{
  "shouldPreload": true,
  "label": "short Chinese target name, 2 to 12 characters",
  "actionText": "前往...",
  "targetDescription": "one Chinese sentence describing what the next place should become, based on the visible target",
  "imagePromptHint": "一句短中文画面提示，描述选中目标后面会是什么地方",
  "reason": "short Chinese reason",
  "confidence": 0.0,
  "selection": { "x": 0, "y": 0, "width": 100, "height": 120 }
}
`.trim();
}

export function normalizePreloadEntrySuggestion(
  raw: any,
  baseSize: { width: number; height: number },
) {
  const source = raw?.suggestion || raw?.preloadEntry || raw?.entry || raw;
  if (!source || source?.shouldPreload === false || source?.usable === false)
    return null;

  const rawRect =
    source.selection ||
    source.rect ||
    source.entryRect ||
    source.targetRect ||
    source.hotspotRect;
  const rawPoint =
    source.point ||
    source.position ||
    source.anchor ||
    source.center ||
    rawRect;

  let width = Number(rawRect?.width);
  let height = Number(rawRect?.height);
  let x = Number(rawRect?.x);
  let y = Number(rawRect?.y);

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
  const valuesLookNormalized = [x, y, width, height].every(
    (value) => value >= -0.05 && value <= 1.5,
  );
  if (!valuesLookNormalized) {
    x /= Math.max(1, baseSize.width);
    y /= Math.max(1, baseSize.height);
    width /= Math.max(1, baseSize.width);
    height /= Math.max(1, baseSize.height);
  }

  width = clampNumber(width, 0.04, 0.28);
  height = clampNumber(height, 0.05, 0.3);
  x = clampNumber(x, 0, 1 - width);
  y = clampNumber(y, 0.02, 1 - height);

  const confidence = Number(source.confidence);
  if (Number.isFinite(confidence) && confidence < 0.25) return null;

  const label =
    String(source.label || source.name || source.targetName || "可进入处")
      .replace(/继续深入/g, "")
      .trim()
      .slice(0, 18) || "可进入处";
  const actionText =
    String(source.actionText || `前往${label}`)
      .replace(/继续深入/g, "")
      .trim()
      .slice(0, 40) || `前往${label}`;

  return {
    shouldPreload: true,
    label,
    actionText,
    targetDescription: String(
      source.targetDescription || source.description || "",
    )
      .trim()
      .slice(0, 260),
    imagePromptHint: String(source.imagePromptHint || source.visualHint || "")
      .trim()
      .slice(0, 420),
    reason: String(source.reason || source.notes || "")
      .trim()
      .slice(0, 220),
    confidence: Number.isFinite(confidence)
      ? clampNumber(confidence, 0, 1)
      : undefined,
    selection: {
      x,
      y,
      width,
      height,
    },
  };
}

export function buildEntryTransitionPlanPrompt(
  reqBody: any,
  baseSize: { width: number; height: number },
) {
  const targetDraftScene = reqBody?.currentScene || {};
  const currentScene =
    reqBody?.sourceScene || reqBody?.previousScene || targetDraftScene;
  const regionAction = reqBody?.regionAction || {};
  const transitionReference = getTransitionReferenceImage(reqBody);
  const scenarioStructurePrompt = buildScenarioStructurePrompt(reqBody);
  const targetDesignBrief = buildLocationDesignBriefPrompt(targetDraftScene);
  const recentScenes = Array.isArray(reqBody?.sceneHistory)
    ? reqBody.sceneHistory.slice(-4).map((scene: any) => ({
        title: scene?.title,
        locationKey: scene?.locationKey,
        createdByAction: scene?.createdByAction,
      }))
    : [];

  return `
You are naming a newly generated connected location in a first-person 360 panorama story game.

Image 1 is the previous/current panorama; the visible rectangle or mark is the exact region the player selected to enter.

Task:
- Decide what the next map location should be called, based on the selected visible region, player action, current scene, scenario rules, and recent map history.
- This is a lightweight map/director label, not a full scene-writing pass.
- Return a concrete in-world location name. Do not use generic names like "新地点", "继续深入", "前方", "里面", "入口", or "未知地点".
- The name should be short enough for a map node and hotspot label.
  - Preserve continuity: the new location should feel connected to the selected region, not like a random reskin.
  - If the player's action explicitly names the destination (for example, “进入博丽神社内部”), use that destination wording as title and label. Do not silently narrow it into a newly invented sub-room; put specific room details in targetDescription instead.
- Prefer Chinese names when the scenario language is Chinese.
- Classify the selected target's spaceTopology before image generation: "enclosed" for rooms/shops/cabins/offices/interiors, "passage" for corridors/stairs/elevators/bridges/tunnels/route segments, "hub" for plazas/junctions/transit nodes/lobbies/atriums, "open_area" for outdoor streets/yards/platforms/terraces/rooftops, and "unknown" only when uncertain.
- Also describe the new location's spatial relation to the source for a generic fixed-node 3D map. This must be setting-agnostic: do not assume any specific genre, architecture, vehicle, dungeon, city, shrine, ship, tower, or world card. Use only semantic movement: same height, higher/lower, deeper/inner, outer, left/right/forward/back, near/far, and generic connection form.
- verticalDelta is the relative change on the 3D map's z coordinate, not a fixed floor enum. Use 0 for same-height movement, a positive number for clearly higher movement, and a negative number for clearly lower movement. Put the real in-world layer name, floor name, deck name, depth name, or region label in floorLabel when it matters.
- Do not invent vertical movement unless the selected region or player action clearly implies it. If uncertain, use verticalDelta 0 and relation "forward" or "adjacent".

Previous/source scene:
Title: ${String(currentScene?.title || "").slice(0, 100)}
Location key: ${String(currentScene?.locationKey || "").slice(0, 120)}
Narrative:
${String(currentScene?.narrativeText || "").slice(0, 1000)}

Scene image prompt:
${String(currentScene?.imagePrompt || "").slice(0, 260)}

Temporary target draft:
Title: ${String(targetDraftScene?.title || "").slice(0, 100)}
Created by action: ${String(targetDraftScene?.createdByAction || "").slice(0, 220)}
Draft narrative:
${String(targetDraftScene?.narrativeText || "").slice(0, 700)}
${targetDesignBrief}
Draft image prompt:
${String(targetDraftScene?.imagePrompt || "").slice(0, 900)}

Player selected action:
${String(regionAction?.actionText || transitionReference?.actionText || "").slice(0, 220)}

Selected target context:
${String(transitionReference?.recognizedTarget || "").slice(0, 180)}

Scenario:
Title: ${String(reqBody?.scenarioTitle || "").slice(0, 100)}
Description: ${String(reqBody?.scenarioDescription || "").slice(0, 500)}
${scenarioStructurePrompt}
World rules:
${String(reqBody?.scenarioPrompt || "").slice(0, 1200)}
Visual style:
${String(reqBody?.scenarioImagePrompt || "").slice(0, 800)}

Recent map history:
${JSON.stringify(recentScenes)}

Image size: width=${baseSize.width}, height=${baseSize.height}

Return valid JSON only:
{
  "title": "short concrete Chinese location name, 2 to 14 characters",
  "label": "same or shorter display label",
  "actionText": "前往...",
  "recognizedTarget": "what visible selected target is",
  "targetDescription": "one Chinese sentence describing the connected location",
  "imagePromptHint": "一句短中文画面连续性提示",
  "spaceTopology": "enclosed | passage | hub | open_area | unknown",
  "mapPlacement": {
    "relation": "forward | back | left | right | up | down | inward | outward | adjacent | remote",
    "verticalDelta": -2,
    "distance": "near | medium | far",
    "connectionType": "path | threshold | passage | vertical | transit | bridge | portal | boundary | unknown",
    "floorLabel": "optional short in-world layer label, Chinese if natural",
    "reason": "short Chinese spatial reason",
    "confidence": 0.0
  },
  "reason": "short Chinese reason",
  "confidence": 0.0
}
`.trim();
}

export function extractExplicitEntryLocationTitle(reqBody: any) {
  const transitionReference = getTransitionReferenceImage(reqBody);
  const actionText = String(
    reqBody?.regionAction?.actionText || transitionReference?.actionText || "",
  ).trim();
  if (!actionText) return "";
  const match = actionText.match(
    /(?:进入|走进|前往|来到|抵达|通往)\s*([^，。；;！？!?\n]{2,24})/,
  );
  const title = String(match?.[1] || "")
    .replace(/^(?:了|到)\s*/, "")
    .trim()
    .slice(0, 24);
  if (!title) return "";
  if (
    /^(?:这里|那里|这边|那边|里面|内部|前方|入口|新地点|下一地点|这扇门|那扇门|右侧门|左侧门)$/.test(
      title,
    )
  ) {
    return "";
  }
  if (/^(?:这|那|左|右|前|后)(?:个|处|边|侧|扇|道)/.test(title)) return "";
  return title;
}

export function normalizeEntryTransitionPlan(raw: any) {
  const source =
    raw?.plan || raw?.entryPlan || raw?.transitionPlan || raw?.entry || raw;
  if (!source || source?.usable === false) return null;
  const genericNamePattern =
    /^(新地点|继续深入|前方|里面|入口|未知地点|可进入处|某处|下一地点)$/;
  const title = String(
    source.title || source.locationTitle || source.name || source.label || "",
  )
    .replace(/^前往\s*/, "")
    .trim()
    .slice(0, 24);
  if (!title || genericNamePattern.test(title)) return null;
  const label =
    String(source.label || title)
      .replace(/^前往\s*/, "")
      .trim()
      .slice(0, 18) || title;
  const actionText =
    String(source.actionText || `前往${label}`)
      .replace(/新地点/g, label)
      .trim()
      .slice(0, 40) || `前往${label}`;
  const confidence = Number(source.confidence);
  if (Number.isFinite(confidence) && confidence < 0.2) return null;
  const rawPlacement =
    source.mapPlacement ||
    source.map ||
    source.spatialRelation ||
    source.placement ||
    {};
  const relationValues = new Set([
    "forward",
    "back",
    "left",
    "right",
    "up",
    "down",
    "inward",
    "outward",
    "adjacent",
    "remote",
  ]);
  const distanceValues = new Set(["near", "medium", "far"]);
  const connectionValues = new Set([
    "path",
    "threshold",
    "passage",
    "vertical",
    "transit",
    "bridge",
    "portal",
    "boundary",
    "unknown",
  ]);
  const relation = relationValues.has(
    String(rawPlacement.relation || "").trim(),
  )
    ? String(rawPlacement.relation).trim()
    : undefined;
  const distance = distanceValues.has(
    String(rawPlacement.distance || "").trim(),
  )
    ? String(rawPlacement.distance).trim()
    : undefined;
  const connectionType = connectionValues.has(
    String(rawPlacement.connectionType || rawPlacement.connection || "").trim(),
  )
    ? String(rawPlacement.connectionType || rawPlacement.connection).trim()
    : undefined;
  const verticalDeltaRaw = Number(
    rawPlacement.verticalDelta ??
      rawPlacement.zDelta ??
      rawPlacement.levelDelta ??
      0,
  );
  const verticalDelta = Number.isFinite(verticalDeltaRaw)
    ? Number(Math.max(-999, Math.min(999, verticalDeltaRaw)).toFixed(2))
    : 0;
  const placementConfidence = Number(rawPlacement.confidence);
  const mapPlacement =
    relation ||
    distance ||
    connectionType ||
    verticalDelta !== 0 ||
    rawPlacement.floorLabel
      ? {
          relation:
            relation ||
            (verticalDelta > 0
              ? "up"
              : verticalDelta < 0
                ? "down"
                : "adjacent"),
          verticalDelta,
          distance: distance || "medium",
          connectionType:
            connectionType || (verticalDelta !== 0 ? "vertical" : "path"),
          floorLabel:
            String(rawPlacement.floorLabel || rawPlacement.layerLabel || "")
              .trim()
              .slice(0, 18) || undefined,
          reason:
            String(rawPlacement.reason || rawPlacement.notes || "")
              .trim()
              .slice(0, 160) || undefined,
          confidence: Number.isFinite(placementConfidence)
            ? clampNumber(placementConfidence, 0, 1)
            : undefined,
        }
      : undefined;

  return {
    title,
    label,
    actionText,
    recognizedTarget: String(source.recognizedTarget || source.target || label)
      .trim()
      .slice(0, 120),
    targetDescription: String(
      source.targetDescription || source.description || "",
    )
      .trim()
      .slice(0, 260),
    imagePromptHint: String(source.imagePromptHint || source.visualHint || "")
      .trim()
      .slice(0, 420),
    spaceTopology: normalizeSpaceTopology(
      source.spaceTopology || source.spatialTopology || source.topology,
    ),
    mapPlacement,
    reason: String(source.reason || source.notes || "")
      .trim()
      .slice(0, 220),
    confidence: Number.isFinite(confidence)
      ? clampNumber(confidence, 0, 1)
      : undefined,
  };
}

export async function planEntryTransition(reqBody: any) {
  const startedAt = perfNowMs();
  const transitionReference = getTransitionReferenceImage(reqBody);
  const rawImage = String(
    reqBody?.imageDataUrl ||
      transitionReference?.dataUrl ||
      reqBody?.imageUrl ||
      "",
  );
  const imageDataUrl = rawImage.startsWith(`${GENERATED_IMAGE_ROUTE}/`)
    ? await localImageUrlToDataUrl(rawImage)
    : rawImage;
  if (!imageDataUrl.startsWith("data:image")) {
    throw new Error("新地点命名需要入口局部图或带框全景参考图。");
  }
  const baseSize = readDataUrlImageSize(imageDataUrl);
  if (!baseSize) {
    throw new Error("无法读取当前全景图尺寸。");
  }

  const rawPlan = await callCharacterTextJsonWithImages({
    settings: reqBody?.settings,
    prompt: buildEntryTransitionPlanPrompt(reqBody, baseSize),
    images: [
      {
        label: getTransitionReferenceImageLabel(transitionReference),
        url: imageDataUrl,
      },
    ],
    promptId: "entry-transition-lightweight-plan",
    label: "entry transition lightweight plan",
    timeoutMs: 60000,
  });
  const normalizedPlan = normalizeEntryTransitionPlan(rawPlan);
  const explicitTitle = extractExplicitEntryLocationTitle(reqBody);
  const plan =
    normalizedPlan && explicitTitle
      ? {
          ...normalizedPlan,
          title: explicitTitle,
          label: explicitTitle,
          actionText: `前往${explicitTitle}`,
        }
      : normalizedPlan;
  logPerf("entry-transition:plan", startedAt, {
    ok: Boolean(plan),
    sourceSceneId:
      reqBody?.sourceScene?.id || transitionReference?.sourceSceneId,
    targetSceneId: reqBody?.currentScene?.id,
    title: plan?.title,
    confidence: plan?.confidence,
  });
  return plan;
}

export async function suggestPreloadEntry(reqBody: any) {
  const startedAt = perfNowMs();
  const rawImage = String(reqBody?.imageDataUrl || reqBody?.imageUrl || "");
  const imageDataUrl = rawImage.startsWith(`${GENERATED_IMAGE_ROUTE}/`)
    ? await localImageUrlToDataUrl(rawImage)
    : rawImage;
  if (!imageDataUrl.startsWith("data:image")) {
    throw new Error("预加载入口识别需要当前全景图。");
  }
  const baseSize = readDataUrlImageSize(imageDataUrl);
  if (!baseSize) {
    throw new Error("无法读取当前全景图尺寸。");
  }

  const rawSuggestion = await callCharacterTextJsonWithImages({
    settings: reqBody?.settings,
    prompt: buildPreloadEntrySuggestionPrompt(reqBody, baseSize),
    images: [{ label: "current playable panorama", url: imageDataUrl }],
    promptId: "auto-preload-entry-suggestion",
    label: "auto preload entry suggestion",
    timeoutMs: 120000,
  });
  const suggestion = normalizePreloadEntrySuggestion(rawSuggestion, baseSize);
  logPerf("auto-preload-entry:suggest", startedAt, {
    ok: Boolean(suggestion),
    sceneId: reqBody?.currentScene?.id,
    label: suggestion?.label,
    confidence: suggestion?.confidence,
  });
  return suggestion;
}

export async function placeReturnHotspot(reqBody: any) {
  const startedAt = perfNowMs();
  const transitionReference = getTransitionReferenceImage(reqBody);
  if (!transitionReference?.dataUrl) {
    throw new Error("返回热点定位需要上一场景的带框参考图。");
  }
  const rawImage = String(reqBody?.imageDataUrl || reqBody?.imageUrl || "");
  const sourceImageDataUrl = rawImage.startsWith(`${GENERATED_IMAGE_ROUTE}/`)
    ? await localImageUrlToDataUrl(rawImage)
    : rawImage;
  if (!sourceImageDataUrl.startsWith("data:image")) {
    throw new Error("返回热点定位需要新场景全景图。");
  }
  const [compactTransitionRefUrl, imageDataUrl] = await Promise.all([
    downscalePanoramaForPlacement(
      transitionReference.dataUrl,
      RETURN_PLACEMENT_IMAGE_WIDTH,
      84,
    ),
    downscalePanoramaForPlacement(
      sourceImageDataUrl,
      RETURN_PLACEMENT_IMAGE_WIDTH,
      84,
    ),
  ]);
  const baseSize = readDataUrlImageSize(imageDataUrl);
  if (!baseSize) {
    throw new Error("无法读取新场景全景图尺寸。");
  }

  const rawPlacement = await callCharacterTextJsonWithImages({
    settings: reqBody?.settings,
    prompt: buildReturnHotspotPlacementPrompt(
      reqBody,
      baseSize,
      transitionReference,
    ),
    images: [
      {
        label: getTransitionReferenceImageLabel(transitionReference),
        url: compactTransitionRefUrl,
      },
      { label: "new scene panorama", url: imageDataUrl },
    ],
    promptId: "natural-panorama-return-hotspot-placement",
    label: "natural panorama return hotspot placement",
    timeoutMs: 75000,
    providerRetries: 2,
    providerRetryDelayMs: 0,
    attemptLimit: 1,
    webSearch: false,
    reasoningEffort: "low",
  });
  const placement = normalizeReturnHotspotPlacement(
    rawPlacement,
    baseSize,
    transitionReference,
  );
  logPerf("return-hotspot:place", startedAt, {
    ok: Boolean(placement),
    sceneId: reqBody?.currentScene?.id,
    sourceSceneId: transitionReference.sourceSceneId,
    confidence: placement?.confidence,
  });
  return placement;
}

export function buildOpeningHotspotPlacementPrompt(
  reqBody: any,
  baseSize: { width: number; height: number },
) {
  const scene = reqBody?.scene || {};
  const sourceLocation = reqBody?.sourceLocation || {};
  const placementInstruction = typeof reqBody?.placementInstruction === "string"
    ? reqBody.placementInstruction.trim().slice(0, 600) : "";
  if (reqBody?.placementMode === "calibrate") {
    const destination = reqBody.destinations?.[0] || {};
    return `
Locate the one selected entrance in Image 1, an existing 360 equirectangular panorama. This is visual measurement, not scene design.
Source location: ${JSON.stringify({
  name: String(sourceLocation.name || "").slice(0, 80),
  description: String(sourceLocation.description || "").slice(0, 500),
})}
Selected destination: ${JSON.stringify({
  id: String(destination.id || "").slice(0, 80),
  name: String(destination.name || "").slice(0, 80),
  description: String(destination.description || "").slice(0, 360),
  navigationHint: String(destination.navigationHint || "").slice(0, 260),
})}
${placementInstruction ? `Author's correction: ${JSON.stringify(placementInstruction)}` : ""}
Use these descriptions only to identify a visible entrance, not to change destinations, routes, or the image. The image is the evidence; do not infer a position from the destination name, reuse old coordinates, or invent a passage. If the described entrance is not visible, omit the placement.
Do not substitute unrelated windows, decorative panels, empty air or text for an entrance. The rectangle must fit the actual visible passage.
Image size: width=${baseSize.width}, height=${baseSize.height}. Use full image pixels only, with origin at its top left. x/y are the TOP-LEFT corner of routeRect, not its center; width/height are positive pixel lengths. All four values use this same unit and the whole rectangle must be inside the image.
Return JSON only, with either no placement or exactly one for the exact selected destination ID:
{"placements":[{"destinationLocationId":"exact selected ID","usable":true,"visibleEvidence":"brief visible evidence","confidence":0.9,"routeRect":{"x":0,"y":0,"width":100,"height":120}}]}
`.trim();
  }
  const destinations = Array.isArray(reqBody?.destinations)
    ? reqBody.destinations.slice(0, 10).map((location: any) => ({
        id: String(location?.id || "").slice(0, 80),
        name: String(location?.name || "").slice(0, 80),
        role: String(location?.role || "").slice(0, 40),
        description: String(location?.description || "").slice(0, 360),
        navigationHint: String(location?.navigationHint || "").slice(0, 260),
        interactionFocus: String(location?.interactionFocus || "").slice(
          0,
          600,
        ),
      }))
    : [];
  const scenarioStructurePrompt = buildScenarioStructurePrompt(reqBody);
  const allowProgramConfirmedRouteFallback =
    reqBody?.allowProgramConfirmedRouteFallback === true &&
    destinations.length === 1;
  const fallbackInstruction = allowProgramConfirmedRouteFallback
    ? `- This single destination connection is already confirmed by the program. The panorama does not need to prove the destination's identity. Choose the most plausible actually visible passable doorway, road opening, stairs, corridor, gate, or other spatial boundary for this connection. Omit it only when the panorama contains no visible passable boundary at all; never use empty air or decoration.`
    : "- If a destination is not visibly supported by the panorama, omit it from placements. There is no directional fallback.";
  return `
You are placing navigation hotspots inside a first-person 360 equirectangular panorama for a generated opening world package.

Image 1 is the already-generated panorama for the source location. The image prompt was told to include visible route affordances for connected destinations.

Task:
- For each connected destination, read its supplied name and one-sentence description, then find the visible part of Image 1 that most naturally serves as the entrance to that destination in this world.
- Do not assume what form an entrance must take. Use only the actual panorama and the supplied destination information; the entrance may be any visible spatial boundary or transition that makes sense.
- Hotspots must be anchored to the panorama image, not to the screen UI.
- Do not place hotspots on decorative-only details, characters, text outside the world, UI overlays, or empty air.
${fallbackInstruction}
- Set usable=true only when the route is visibly anchored, and explain the visible evidence.
- walkable: true when the viewer could walk from where they stand to this entrance on a continuous surface a person can stand on (ground, floor, road, stairs, deck, bridge, shore), including stairs or a slope up or down; false when the way crosses open water, air or cloud, a drop, or the entrance itself is in the sky. The game draws a marker on the floor for walkable entrances and at the opening otherwise.
- Use destinationLocationId exactly from the provided destination list.
- Also act as the player who has just seen this panorama and is choosing what to explore next. For each usable route, write a concrete actionText that combines the visible way through with the specific thing worth finding in that destination.
- actionText must feel like a player's authored scene request, for example: "推开偏殿木门进入神社内室，博丽灵梦正在赛钱箱旁整理御币". Do not return only "前往地点名" or another generic movement command.
- Ground that imagined destination in its supplied description, navigationHint, and interactionFocus. You may make the moment visually specific, but must not invent a new character, gameplay function, resource, quest, or rule that is absent from those fields.

Source location:
${JSON.stringify({
  id: sourceLocation?.id,
  name: sourceLocation?.name,
  role: sourceLocation?.role,
  description: String(sourceLocation?.description || "").slice(0, 500),
  navigationHint: String(sourceLocation?.navigationHint || "").slice(0, 320),
})}

Connected destinations:
${JSON.stringify(destinations)}

Current generated scene:
${JSON.stringify({
  title: scene?.title,
  subtitle: scene?.subtitle,
  locationKey: scene?.locationKey,
  narrativeText: String(scene?.narrativeText || "").slice(0, 900),
  imagePrompt: String(scene?.imagePrompt || "").slice(0, 1400),
})}

Scenario:
Title: ${String(reqBody?.scenarioTitle || "").slice(0, 100)}
Description: ${String(reqBody?.scenarioDescription || "").slice(0, 500)}
${scenarioStructurePrompt}
World rules:
${String(reqBody?.scenarioPrompt || "").slice(0, 1200)}
Visual style:
${String(reqBody?.scenarioImagePrompt || "").slice(0, 800)}

Coordinate rules:
- Image size is width=${baseSize.width}, height=${baseSize.height}.
- routeRect is a loose clickable rectangle around the visible affordance.
- The hotspot is placed at the center of routeRect.
- routeRect must cover the most recognizable visible entrance area itself, not merely the lowest point where movement begins or where a player's feet would touch the ground.
- x/y/width/height may be normalized 0..1 or full image pixels.
- x and y are the TOP-LEFT corner of routeRect, not its center. Use one coordinate unit consistently for all four values.

${placementInstruction ? `Author's correction of the selected entrance:
${JSON.stringify(placementInstruction)}
Use this only to identify a visible entrance in Image 1, not to change destinations, routes, or the image. Do not reuse an old hotspot position. If the described entrance is not visible, omit the placement.` : ""}

Return valid JSON only:
{
  "placements": [
    {
      "destinationLocationId": "exact id from connected destinations",
      "usable": true,
      "visibleEvidence": "visible evidence in Image 1 that this is the most natural entrance to the supplied destination",
      "label": "short Chinese visible route name, 2 to 12 characters",
      "actionText": "20-100 Chinese characters: visible entry movement + concrete destination scene",
      "reason": "short Chinese reason tied to the image",
      "confidence": 0.0,
      "walkable": true,
      "routeRect": { "x": 0, "y": 0, "width": 100, "height": 120 }
    }
  ]
}
`.trim();
}

export function normalizeOpeningHotspotPlacements(
  raw: any,
  baseSize: { width: number; height: number },
  destinations: any[],
  calibrating = false,
) {
  if (calibrating && (!Array.isArray(raw?.placements) || raw.placements.length !== 1)) return [];
  const normalizeDestinationLabel = (value: unknown) =>
    String(value || "")
      .trim()
      .toLocaleLowerCase()
      .replace(/[\s\u3000]+/g, "")
      .replace(/[“”‘’「」『』【】()[\]{}<>《》、，。；：:!?！？·/\\_-]+/g, "")
      // Vision models sometimes put a movement verb or a generic suffix in
      // the destination field. Strip only those wrappers; never fuzzy-bind a
      // different location merely because it is nearby in the list.
      .replace(/^(前往|通往|进入|去往|返回|探索|目的地|目标地点)+/g, "")
      .replace(/(地点|场景|区域)$/g, "")
      .replace(/的/g, "");
  const destinationById = new Map<string, any>();
  const destinationIdByName = new Map<string, string>();
  for (const location of destinations) {
    const id = String(location?.id || "").trim();
    if (!id) continue;
    destinationById.set(id, location);
    const name = normalizeDestinationLabel(location?.name);
    if (name) destinationIdByName.set(name, id);
  }
  const source =
    raw?.placements ||
    raw?.hotspots ||
    raw?.entries ||
    raw?.links ||
    raw?.results ||
    raw;
  const items: any[] = Array.isArray(source)
    ? source
    : source && typeof source === "object"
      ? Object.values(source)
      : [];
  const usedIds = new Set<string>();
  const result: any[] = [];

  for (const item of items) {
    if (
      !item ||
      typeof item !== "object" ||
      item?.usable !== true ||
      item?.visible === false
    ) {
      continue;
    }
    if (calibrating && (
      item.destinationLocationId !== destinations[0]?.id
      || typeof item.visibleEvidence !== "string"
      || typeof item.confidence !== "number" || item.confidence > 1
    )) continue;
    const visibleEvidence = String(
      item.visibleEvidence || item.evidence || "",
    ).trim();
    if (!visibleEvidence) continue;
    const rawId = String(
      item.destinationLocationId ||
        item.locationId ||
        item.destinationId ||
        item.targetLocationId ||
        item.id ||
        "",
    ).trim();
    const rawName = normalizeDestinationLabel(
      item.destinationName || item.targetName || item.name || item.label || "",
    );
    const destinationLocationId =
      (rawId && destinationById.has(rawId) ? rawId : "") ||
      destinationIdByName.get(rawName) ||
      "";
    if (!destinationLocationId || usedIds.has(destinationLocationId)) continue;

    const confidence = Number(item.confidence);
    if (!Number.isFinite(confidence) || confidence < 0.45) continue;
    const routeRect = normalizePanoramaRouteRect(
      calibrating ? item.routeRect : item.routeRect ||
        item.selection ||
        item.rect ||
        item.entryRect ||
        item.bounds,
      baseSize,
      calibrating,
    );
    if (!routeRect) continue;
    const destination = destinationById.get(destinationLocationId);
    const label =
      String(item.label || item.routeLabel || destination?.name || "入口")
        .trim()
        .slice(0, 18) || "入口";

    usedIds.add(destinationLocationId);
    result.push({
      destinationLocationId,
      label,
      actionText:
        String(item.actionText || `前往${destination?.name || label}`)
          .trim()
          .slice(0, 160) || `前往${label}`,
      reason: String(item.reason || item.notes || visibleEvidence)
        .trim()
        .slice(0, 220),
      confidence: clampNumber(confidence, 0, 1),
      ...(typeof item.walkable === "boolean" ? { walkable: item.walkable } : {}),
      placementSource: "vision",
      ...routeRect,
    });
  }

  return result;
}

// RULES G43: finding entrances does not need the full panorama. Measured 2026-11-09 on 7 scenes x 2
// runs: 1536 wide was 27.5s -> 20.1s average (max 55.6s -> 27.3s) with the same entrances found and
// boxes at least as close. Rects come back as fractions, so the smaller size maps back unchanged.
// Author calibration keeps the full image.
const OPENING_PLACEMENT_IMAGE_WIDTH = 1536;
const RETURN_PLACEMENT_IMAGE_WIDTH = 1024;

async function downscalePanoramaForPlacement(
  dataUrl: string,
  maxWidth = OPENING_PLACEMENT_IMAGE_WIDTH,
  jpegQuality = 88,
) {
  const match = /^data:image\/[a-z0-9.+-]+;base64,(.+)$/i.exec(dataUrl);
  if (!match) return dataUrl;
  try {
    const source = Buffer.from(match[1], "base64");
    const { width = 0 } = await sharp(source).metadata();
    if (width <= maxWidth && /^data:image\/jpeg;/i.test(dataUrl)) return dataUrl;
    const pipeline = sharp(source).rotate();
    if (width > maxWidth) {
      pipeline.resize({ width: maxWidth });
    }
    const scaled = await pipeline.jpeg({ quality: jpegQuality }).toBuffer();
    return `data:image/jpeg;base64,${scaled.toString("base64")}`;
  } catch {
    return dataUrl;
  }
}

export async function placeOpeningHotspots(reqBody: any) {
  const startedAt = perfNowMs();
  const calibrating = reqBody?.placementMode === "calibrate";
  if (reqBody?.placementMode !== undefined && !calibrating) {
    throw new Error("不支持的入口定位模式。");
  }
  if (calibrating && (!Array.isArray(reqBody.destinations) || reqBody.destinations.length !== 1
    || typeof reqBody.destinations[0]?.id !== "string" || !reqBody.destinations[0].id.trim())) {
    throw new Error("请只选择一个有效入口进行校准。");
  }
  const rawImage = String(reqBody?.imageDataUrl || reqBody?.imageUrl || "");
  const sourceDataUrl = rawImage.startsWith(`${GENERATED_IMAGE_ROUTE}/`)
    ? await localImageUrlToDataUrl(rawImage)
    : rawImage;
  if (!sourceDataUrl.startsWith("data:image")) {
    throw new Error("开局热点放置需要已生成的全景图。");
  }
  const imageDataUrl = calibrating ? sourceDataUrl : await downscalePanoramaForPlacement(sourceDataUrl);
  const baseSize = readDataUrlImageSize(imageDataUrl);
  if (!baseSize) {
    throw new Error("无法读取开局全景图尺寸。");
  }
  const destinations = Array.isArray(reqBody?.destinations)
    ? reqBody.destinations.slice(0, 10)
    : [];
  if (destinations.length === 0) return [];

  const rawPlacements = await callCharacterTextJsonWithImages({
    settings: reqBody?.settings,
    prompt: buildOpeningHotspotPlacementPrompt(reqBody, baseSize),
    images: [{ label: "generated opening panorama", url: imageDataUrl }],
    label: calibrating ? "creator entrance calibration" : "opening world hotspot placement",
    timeoutMs: calibrating ? 90000 : 75000,
    webSearch: false,
    reasoningEffort: "low",
    ...(calibrating ? {
      promptId: "creator-entrance-calibration",
      temperature: 0, providerRetries: 2, providerRetryDelayMs: 0, attemptLimit: 1,
    } : {}),
  });
  const placements = normalizeOpeningHotspotPlacements(
    rawPlacements,
    baseSize,
    destinations,
    calibrating,
  );
  logPerf("opening-hotspots:place", startedAt, {
    sceneId: reqBody?.scene?.id,
    destinations: destinations.length,
    placements: placements.length,
  });
  return placements;
}
