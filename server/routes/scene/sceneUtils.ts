import sharp from "sharp";
import { IMAGE_STYLE_REFERENCE_INPUTS_ENABLED } from "../../../src/lib/imagePromptRules";
import { formatCharacterActionForPanoramaPrompt } from "../../scene/panoramaCharacterStaging";
import { decodeImageToRgba, encodeRgbaPng, dataUrlToBuffer, pngBufferToDataUrl, collectBreachBorderSamples, selectBreachBackgroundSamples, buildBreachBackgroundClusters, floodBreachBackground, remattePortraitSourceToKeyColor } from "../../scene/breachCutout";
import { makeId, parseImageSize, compactImagePromptText } from "../../scene/imageUtils";
import { callCharacterTextJsonWithImages } from "../../scene/modelCalls";
import { cleanWorldText, cleanWorldLongText, worldItemTypes, characterProfileMatchKey, normalizeInteractiveEntityKind, normalizeRegionInteractionPickupMode, clampNumber } from "../../scene/worldState";
import { normalizeScenarioPresetLocations } from "../../scene/characterProfiles";
import { normalizeSceneDirectorEntityRole, normalizeInteractionMode } from "../../scene/lightScene";



export const validOptionIcons = new Set([
  "DoorOpen",
  "Eye",
  "Footprints",
  "MessageCircle",
  "PenLine",
  "Search",
  "Shield",
  "Sword",
]);


export const fallbackOptions = [
  { id: "inspect", iconName: "Search", label: "检查四周" },
  { id: "custom", iconName: "PenLine", label: "自由行动" },
];


export const DEFAULT_PANORAMA_IMAGE_SIZE = "3840x1920";

export const CHARACTER_PORTRAIT_IMAGE_SIZE = "2048x3072";

export const STABLE_FIRST_PERSON_CAMERA_PROMPT =
  "First-person camera, ordinary standing eye level, natural walking posture. The view shows the scene ahead.";


export function isPanoramaImageSize(size: string | undefined) {
  const parsed = parseImageSize(size);
  return parsed ? Math.abs(parsed.width / parsed.height - 2) < 0.02 : false;
}


export function resolveSceneImageSize(settings: any) {
  if (settings?.enablePanorama !== false) {
    return isPanoramaImageSize(settings?.imageSize)
      ? settings.imageSize
      : DEFAULT_PANORAMA_IMAGE_SIZE;
  }
  return settings?.imageSize || "1024x1024";
}


export function normalizeOptions(options: any[]) {
  const normalized = Array.isArray(options) ? options.slice(0, 6) : [];
  const usedIds = new Set<string>();

  const result = normalized.map((option, index) => {
    let id =
      typeof option?.id === "string" && option.id.trim()
        ? option.id.trim()
        : String(index + 1);
    while (usedIds.has(id)) id = `${id}_${usedIds.size + 1}`;
    usedIds.add(id);

    return {
      id,
      iconName: validOptionIcons.has(option?.iconName)
        ? option.iconName
        : fallbackOptions[index % fallbackOptions.length].iconName,
      label:
        typeof option?.label === "string" && option.label.trim()
          ? option.label.trim().slice(0, 18)
          : fallbackOptions[index % fallbackOptions.length].label,
    };
  });

  if (!result.length) {
    fallbackOptions.forEach((fallback) => {
      usedIds.add(fallback.id);
      result.push({ ...fallback });
    });
    return result;
  }

  const hasFreeAction = result.some(
    (option) => option.iconName === "PenLine" || option.label.includes("自由"),
  );
  if (!hasFreeAction && result.length < 6) {
    const fallback =
      fallbackOptions.find((option) => option.iconName === "PenLine") ||
      fallbackOptions[0];
    let id = fallback.id;
    while (usedIds.has(id)) id = `${id}_${usedIds.size + 1}`;
    usedIds.add(id);
    result.push({ ...fallback, id });
  }

  return result;
}


export function normalizeSceneChoiceGate(options: any[], interaction: any) {
  const gateOptions = options
    .filter((option) => option.iconName !== "PenLine")
    .slice(0, 4)
    .map((option, index) => ({
      id: option.id?.trim() || String(index + 1),
      iconName: validOptionIcons.has(option.iconName) ? option.iconName : "Eye",
      label:
        option.label?.trim().slice(0, 12) ||
        fallbackOptions[index % fallbackOptions.length].label,
    }));

  const usedIds = new Set<string>();
  for (const option of gateOptions) {
    let id = option.id;
    while (usedIds.has(id)) id = `${id}_${usedIds.size + 1}`;
    option.id = id;
    usedIds.add(id);
  }

  for (let index = gateOptions.length; index < 4; index += 1) {
    const fallback = fallbackOptions[index % fallbackOptions.length];
    let id = fallback.id;
    while (usedIds.has(id)) id = `${id}_${usedIds.size + 1}`;
    usedIds.add(id);
    gateOptions.push({ ...fallback, id });
  }

  const optionIds = new Set(gateOptions.map((option) => option.id));
  const correctOptionId =
    interaction?.type === "choice_gate" &&
    optionIds.has(interaction.correctOptionId)
      ? interaction.correctOptionId
      : gateOptions[0].id;
  const wrongFeedback =
    interaction?.wrongFeedback && typeof interaction.wrongFeedback === "object"
      ? { ...interaction.wrongFeedback }
      : {};

  for (const option of gateOptions) {
    if (option.id === correctOptionId) {
      delete wrongFeedback[option.id];
    } else if (
      typeof wrongFeedback[option.id] !== "string" ||
      !wrongFeedback[option.id].trim()
    ) {
      wrongFeedback[option.id] =
        "这个方向没有推动局面。画面里还有一个更可靠的线索。";
    }
  }

  return {
    options: gateOptions,
    interaction: {
      type: "choice_gate",
      correctOptionId,
      visualHint:
        typeof interaction?.visualHint === "string" &&
        interaction.visualHint.trim()
          ? interaction.visualHint.trim()
          : `The correct action is hinted by environmental details pointing toward "${gateOptions.find((option) => option.id === correctOptionId)?.label}".`,
      wrongFeedback,
    },
  };
}


export function parseCountPreference(
  value: any,
  fallback: number,
  min: number,
  max: number,
) {
  const text = String(value ?? "").trim();
  if (!text) return fallback;
  const range = text.match(/(\d+)\s*(?:[-~]|至|到)\s*(\d+)/);
  if (range) {
    const low = Number(range[1]);
    const high = Number(range[2]);
    const midpoint = Math.round((low + high) / 2);
    return Math.min(max, Math.max(min, midpoint));
  }
  const firstNumber = text.match(/\d+/)?.[0];
  if (!firstNumber) return fallback;
  return Math.min(max, Math.max(min, Number(firstNumber)));
}


export function normalizeScenarioOpeningSceneBlueprint(reqBody: any) {
  const source = reqBody?.scenarioOpeningSceneBlueprint;
  if (!source || typeof source !== "object") return null;
  const cleanList = (value: unknown, pick: (item: any) => string) =>
    Array.isArray(value)
      ? value
          .slice(0, 8)
          .map((item) => pick(item).replace(/\s+/g, " ").trim().slice(0, 140))
          .filter(Boolean)
      : [];
  const firstEvent =
    source.firstEvent && typeof source.firstEvent === "object"
      ? source.firstEvent
      : null;
  return {
    locationName: String(source.locationName || "")
      .trim()
      .slice(0, 120),
    locationDescription: String(source.locationDescription || "")
      .trim()
      .slice(0, 700),
    sceneType: String(source.sceneType || "")
      .trim()
      .slice(0, 60),
    presentCharacters: cleanList(source.presentCharacters, (item) =>
      [
        item?.name,
        item?.role ? `(${item.role})` : "",
        item?.note ? `：${item.note}` : "",
      ]
        .filter(Boolean)
        .join(""),
    ),
    fixedObjects: cleanList(source.fixedObjects, (item) =>
      [
        item?.name,
        item?.description ? `：${item.description}` : "",
        item?.placementHint ? `，位置：${item.placementHint}` : "",
      ]
        .filter(Boolean)
        .join(""),
    ),
    pickupItems: cleanList(source.pickupItems, (item) =>
      [item?.name, item?.description ? `：${item.description}` : ""]
        .filter(Boolean)
        .join(""),
    ),
    firstEvent:
      firstEvent?.enabled === false
        ? ""
        : [firstEvent?.targetName, firstEvent?.intent]
            .filter(Boolean)
            .join("：")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 220),
  };
}


export function getOpeningAnchorParts(reqBody: any) {
  const startingLocation = String(reqBody?.scenarioStartingLocation || "")
    .trim()
    .slice(0, 120);
  const blueprint = normalizeScenarioOpeningSceneBlueprint(reqBody);
  const presetLocations = normalizeScenarioPresetLocations(reqBody);
  const primaryPreset =
    presetLocations.find((location: any) => location.role === "start") ||
    presetLocations.find(
      (location: any) => location.openingPriority === "core",
    ) ||
    presetLocations[0] ||
    null;
  const name =
    blueprint?.locationName || primaryPreset?.name || startingLocation || "";
  const details = [
    blueprint?.locationDescription,
    primaryPreset?.description,
    primaryPreset?.interactionFocus,
    primaryPreset?.navigationHint,
    blueprint?.sceneType ? `场景类型：${blueprint.sceneType}` : "",
    blueprint?.presentCharacters?.length
      ? `在场/附近人物：${blueprint.presentCharacters.join("；")}`
      : "",
    blueprint?.fixedObjects?.length
      ? `固定互动物：${blueprint.fixedObjects.join("；")}`
      : "",
    blueprint?.pickupItems?.length
      ? `可拾取叠加物：${blueprint.pickupItems.join("；")}`
      : "",
    blueprint?.firstEvent ? `第一幕事件：${blueprint.firstEvent}` : "",
    String(reqBody?.scenarioOpeningPrompt || "")
      .trim()
      .slice(0, 500),
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 1400);
  return { name, details };
}


export function getInteractiveEntityName(item: any) {
  return String(
    item?.entityName ||
      item?.objectName ||
      item?.itemName ||
      item?.mechanismName ||
      item?.clueName ||
      item?.threatName ||
      item?.characterName ||
      item?.displayName ||
      item?.name ||
      "",
  )
    .trim()
    .slice(0, 40);
}


export function candidateHasExplicitNonCharacterKind(candidate: any) {
  const rawKind = String(
    candidate?.entityKind || candidate?.kind || candidate?.role || "",
  ).trim();
  return Boolean(
    rawKind && normalizeInteractiveEntityKind(rawKind) !== "character",
  );
}


export function findCharacterProfileForCandidate(
  reqBody: any,
  candidate: any,
): any | undefined {
  if (candidateHasExplicitNonCharacterKind(candidate)) return undefined;
  const profiles = Array.isArray(reqBody?.scenarioCharacterProfiles)
    ? reqBody.scenarioCharacterProfiles
    : [];
  if (profiles.length === 0) return undefined;
  const rawId = characterProfileMatchKey(
    candidate?.characterId || candidate?.profileId,
  );
  if (rawId) {
    const byId = profiles.find(
      (profile: any) => characterProfileMatchKey(profile?.id) === rawId,
    );
    if (byId) return byId;
  }
  const nameKey = characterProfileMatchKey(
    candidate?.characterName || candidate?.name,
  );
  if (!nameKey) return undefined;
  return profiles.find((profile: any) => {
    if (characterProfileMatchKey(profile?.name) === nameKey) return true;
    const aliases = Array.isArray(profile?.aliases)
      ? profile.aliases
      : String(profile?.aliases || "")
          .split(/[，,、/|]/)
          .map((alias: unknown) => String(alias || "").trim());
    return aliases
      .map((alias: unknown) => characterProfileMatchKey(alias))
      .filter(Boolean)
      .includes(nameKey);
  });
}


export function findWorldCharacterForCandidate(reqBody: any, candidate: any) {
  if (candidateHasExplicitNonCharacterKind(candidate)) return undefined;
  const characters = Object.values(reqBody?.worldCharacters || {}) as any[];
  const rawId = characterProfileMatchKey(
    candidate?.characterId || candidate?.profileId,
  );
  if (rawId) {
    const byId = characters.find(
      (character) =>
        characterProfileMatchKey(character?.id) === rawId ||
        characterProfileMatchKey(character?.profileId) === rawId,
    );
    if (byId) return byId;
  }
  const nameKey = characterProfileMatchKey(
    candidate?.characterName || candidate?.entityName || candidate?.name,
  );
  return nameKey
    ? characters.find(
        (character) => characterProfileMatchKey(character?.name) === nameKey,
      )
    : undefined;
}


export function collectCharacterReferenceImagesForPlan(
  reqBody: any,
  plan: any,
) {
  const candidates = Array.isArray(plan?.candidates) ? plan.candidates : [];
  const requiresExactCharacterReferences =
    Array.isArray(reqBody?.requiredCharacterStates) &&
    reqBody.requiredCharacterStates.length > 0;
  const seen = new Set<string>();
  const references: Array<{
    label: string;
    url: string;
    fileName: string;
    characterId: string;
    characterName: string;
    referenceImageId: string;
    usage: string;
    note: string;
  }> = [];

  for (const candidate of candidates) {
    const profile = findCharacterProfileForCandidate(reqBody, candidate);
    const worldCharacter = findWorldCharacterForCandidate(reqBody, candidate);
    const characterId = String(
      profile?.id ||
        worldCharacter?.profileId ||
        worldCharacter?.id ||
        candidate?.characterId ||
        "",
    ).trim();
    const characterName = String(
      profile?.name ||
        worldCharacter?.name ||
        candidate?.characterName ||
        candidate?.entityName ||
        "",
    ).trim();
    if (requiresExactCharacterReferences && !profile && !worldCharacter) {
      throw new Error(
        `人物“${characterName || characterId}”没有匹配到完整人物档案，已停止本场景图片生成。`,
      );
    }
    const profileReferences = Array.isArray(profile?.referenceImages)
      ? profile.referenceImages
          .filter(
            (ref: any) =>
              String(ref?.usage || "identity")
                .trim()
                .toLowerCase() !== "style",
          )
          .map((ref: any, index: number) => ({
            id: String(ref?.id || `profile_ref_${index + 1}`),
            image: String(ref?.image || ref?.cutoutImage || ""),
            usage: String(ref?.usage || "identity"),
            note: String(ref?.note || ref?.label || ""),
          }))
      : [];
    const worldReferences = Array.isArray(
      worldCharacter?.artProfile?.references,
    )
      ? worldCharacter.artProfile.references.map((ref: any, index: number) => ({
          id: String(ref?.id || `world_ref_${index + 1}`),
          image: String(ref?.image || ref?.cutoutImage || ""),
          usage: "identity",
          note: String(ref?.note || ref?.label || ""),
        }))
      : [];
    const allReferences = [...profileReferences, ...worldReferences];
    const selectedReferenceId = String(
      profile?.artProfile?.selectedReferenceId ||
        profile?.selectedReferenceId ||
        worldCharacter?.artProfile?.selectedReferenceId ||
        "",
    ).trim();
    if (requiresExactCharacterReferences && !selectedReferenceId) {
      throw new Error(
        `人物“${characterName || characterId}”没有当前选中的人设图，已停止本场景图片生成。`,
      );
    }
    if (
      selectedReferenceId &&
      !allReferences.some(
        (ref) => String(ref?.id || "") === selectedReferenceId,
      )
    ) {
      throw new Error(
        `人物“${characterName || characterId}”当前选中的人设图已经不存在，已停止本场景图片生成。`,
      );
    }
    const selectedReference =
      allReferences.find(
        (ref) =>
          selectedReferenceId && String(ref?.id || "") === selectedReferenceId,
      ) ||
      allReferences.find((ref) => ref?.usage === "identity") ||
      allReferences[0];
    if ((profile || worldCharacter) && !selectedReference?.image) {
      throw new Error(
        `人物“${characterName || characterId}”没有可用的人设图，已停止本场景图片生成。`,
      );
    }
    for (const ref of selectedReference ? [selectedReference] : []) {
      if (!ref.image) continue;
      const key = `${characterId}:${ref.image}`;
      if (seen.has(key)) continue;
      seen.add(key);
      references.push({
        label: `character dossier reference: ${characterName} (${characterId}), usage=${ref.usage}, note=${ref.note || "none"}`,
        url: ref.image,
        fileName: `character_${characterId}_${ref.id}.png`,
        characterId,
        characterName,
        referenceImageId: ref.id,
        usage: ref.usage,
        note: ref.note,
      });
      if (references.length >= 8) return references;
    }
  }

  return references;
}


export function buildCharacterReferencePromptSection(
  references: ReturnType<typeof collectCharacterReferenceImagesForPlan>,
) {
  if (references.length === 0) return "";
  return references
    .map(
      (ref, index) =>
        `第 ${index + 2} 张输入图是${ref.characterName}的人物设计参考。画面中的${ref.characterName}必须对应这张图，不要和其他人物混用。`,
    )
    .join("\n");
}


export function normalizeSceneObjectState(rawState: any, object: any) {
  const source =
    rawState && typeof rawState === "object" && !Array.isArray(rawState)
      ? rawState
      : {};
  const entityKind = normalizeSceneDirectorEntityRole(
    source.entityKind || source.objectClass || source.kind,
  );
  const interactionMode = normalizeInteractionMode(
    source.interactionMode,
    entityKind,
  );
  const pickupMode = normalizeRegionInteractionPickupMode(
    source.pickupMode || source.takeMode || source.collectMode,
    entityKind,
  );
  const pickupItemType = cleanWorldText(
    source.pickupItemType || source.itemType || source.type,
    30,
  );
  const pickupQuantity = Number(source.pickupQuantity ?? source.quantity);
  return {
    ...source,
    entityKind,
    entityName:
      cleanWorldText(
        source.entityName ||
          source.pickupItemName ||
          source.name ||
          object?.name,
        80,
      ) || cleanWorldText(object?.name, 80),
    objectClass: (() => {
      const rawClass = cleanWorldText(
        source.objectClass || source.class || "",
        30,
      ).toLowerCase();
      if (["background", "scene", "independent", "fixed"].includes(rawClass))
        return rawClass;
      return pickupMode === "allowed"
        ? "independent"
        : pickupMode === "none"
          ? "fixed"
          : "scene";
    })(),
    interactionMode,
    pickupMode,
    pickupDisabledReason:
      pickupMode === "requires_condition"
        ? cleanWorldText(
            source.pickupDisabledReason ||
              source.blockedReason ||
              source.reason,
            180,
          ) || "需要满足条件后才能拿走。"
        : cleanWorldText(
            source.pickupDisabledReason || source.blockedReason || "",
            180,
          ),
    pickupItemId:
      cleanWorldText(source.pickupItemId || source.itemId, 80) || undefined,
    pickupItemName:
      pickupMode === "none"
        ? cleanWorldText(source.pickupItemName || "", 80) || undefined
        : cleanWorldText(
            source.pickupItemName || source.itemName || object?.name,
            80,
          ) || undefined,
    pickupItemType: worldItemTypes.has(pickupItemType)
      ? pickupItemType
      : undefined,
    pickupQuantity: Number.isFinite(pickupQuantity)
      ? Math.max(1, Math.min(99, Math.floor(pickupQuantity)))
      : undefined,
    pickupDescription:
      cleanWorldLongText(
        source.pickupDescription || source.itemDescription || "",
        500,
      ) || undefined,
  };
}


export function normalizeScene(raw: any, context: any) {
  const now = Date.now();
  const puzzleModeEnabled = false;
  const narrativeText =
    typeof raw?.narrativeText === "string" && raw.narrativeText.trim()
      ? raw.narrativeText.trim()
      : Array.isArray(raw?.segments)
        ? raw.segments
            .map((segment: any) => segment?.text)
            .filter(Boolean)
            .join("\n")
        : "你停下脚步，重新整理眼前的线索。";

  const segments =
    Array.isArray(raw?.segments) && raw.segments.length > 0
      ? raw.segments
          .map((segment: any) => ({
            text: String(segment?.text || "").trim(),
            imageIndex: Number.isFinite(Number(segment?.imageIndex))
              ? Number(segment.imageIndex)
              : 0,
          }))
          .filter((segment: any) => segment.text)
      : narrativeText
          .split(/\n+/)
          .map((text: string) => ({ text: text.trim(), imageIndex: 0 }))
          .filter((segment: any) => segment.text);

  const imagePrompt =
    typeof raw?.imagePrompt === "string" && raw.imagePrompt.trim()
      ? raw.imagePrompt.trim()
      : "画面清晰干净。";
  const requestedImageCount = 1;
  const rawImagePrompts = Array.isArray(raw?.imagePrompts)
    ? raw.imagePrompts
    : Array.isArray(raw?.imagePrompt)
      ? raw.imagePrompt
      : [imagePrompt];
  const imagePrompts = rawImagePrompts
    .map((prompt: any) => String(prompt || "").trim())
    .filter(Boolean)
    .slice(0, requestedImageCount);
  while (imagePrompts.length < requestedImageCount) {
    imagePrompts.push(imagePrompts[imagePrompts.length - 1] || imagePrompt);
  }
  if (
    puzzleModeEnabled &&
    raw?.interaction?.visualHint &&
    imagePrompts.length > 0
  ) {
    const clueIndex = imagePrompts.length - 1;
    imagePrompts[clueIndex] = [
      imagePrompts[clueIndex],
      `Hidden environmental clue for the correct choice: ${String(raw.interaction.visualHint).slice(0, 240)}`,
    ].join(". ");
  }
  const maxImageIndex = Math.max(0, imagePrompts.length - 1);
  const normalizedSegments = (
    segments.length > 0 ? segments : [{ text: narrativeText, imageIndex: 0 }]
  ).map((segment: any) => ({
    ...segment,
    imageIndex: Math.min(
      maxImageIndex,
      Math.max(
        0,
        Number.isFinite(Number(segment.imageIndex))
          ? Number(segment.imageIndex)
          : 0,
      ),
    ),
  }));
  const normalizedOptions = normalizeOptions(raw?.options);
  const optionBundle = puzzleModeEnabled
    ? normalizeSceneChoiceGate(normalizedOptions, raw?.interaction)
    : { options: normalizedOptions, interaction: undefined };
  const sceneTags = Array.isArray(raw?.sceneTags)
    ? raw.sceneTags
        .map((tag: any) =>
          String(tag || "")
            .trim()
            .toLowerCase()
            .slice(0, 40),
        )
        .filter(Boolean)
        .slice(0, 12)
    : [];

  return {
    id: makeId("scene"),
    title:
      typeof raw?.title === "string" && raw.title.trim()
        ? raw.title.trim().slice(0, 40)
        : "新的场景",
    subtitle:
      typeof raw?.subtitle === "string" && raw.subtitle.trim()
        ? raw.subtitle.trim().slice(0, 80)
        : "行动后的局面",
    locationKey:
      typeof raw?.locationKey === "string" && raw.locationKey.trim()
        ? raw.locationKey.trim().slice(0, 80)
        : String(raw?.title || "unknown_location").toLowerCase(),
    narrativeText,
    segments: normalizedSegments,
    state: raw?.state && typeof raw.state === "object" ? raw.state : {},
    sceneTags,
    objects: Array.isArray(raw?.objects)
      ? raw.objects.slice(0, 8).map((object: any, index: number) => ({
          id:
            typeof object?.id === "string" && object.id.trim()
              ? object.id.trim()
              : `object_${index + 1}`,
          name:
            typeof object?.name === "string" && object.name.trim()
              ? object.name.trim().slice(0, 30)
              : `瀵硅薄 ${index + 1}`,
          description:
            typeof object?.description === "string"
              ? object.description.trim().slice(0, 160)
              : "",
          state: normalizeSceneObjectState(object?.state, object),
        }))
      : [],
    options: optionBundle.options,
    interaction: optionBundle.interaction,
    imagePrompt: imagePrompts[0] || imagePrompt,
    imagePrompts,
    imageVariants: [],
    activeImageId: undefined,
    parentSceneId: context.currentScene?.id,
    createdByAction: context.action,
    createdAt: now,
    needsNewImage: Boolean(raw?.needsNewImage),
    explorationPlan: raw?.explorationPlan || null,
  };
}


export function collectScenarioReferenceImages(
  reqBody: any,
  includeCharacterRef = true,
) {
  if (!IMAGE_STYLE_REFERENCE_INPUTS_ENABLED) return [];
  const refs = [
    ...(Array.isArray(reqBody?.scenarioRefImages)
      ? reqBody.scenarioRefImages
      : []),
    reqBody?.scenarioRefImage,
    includeCharacterRef ? reqBody?.scenarioCharRefImage : undefined,
  ];
  const used = new Set<string>();
  return refs
    .map((ref) => String(ref || "").trim())
    .filter(Boolean)
    .filter((ref) => {
      const key = ref.toLowerCase();
      if (used.has(key)) return false;
      used.add(key);
      return true;
    })
    .slice(0, 4);
}


export function normalizeYawRadians(yaw: number) {
  const full = Math.PI * 2;
  return ((yaw % full) + full) % full;
}


export function yawToTextureX(yaw: number, imageWidth: number) {
  return ((normalizeYawRadians(yaw) / (Math.PI * 2) + 0.5) % 1) * imageWidth;
}


export function degreesToRadians(value: number) {
  return (value * Math.PI) / 180;
}


export function normalizeCharacterWorldRegion(rawRegion: any) {
  const source = rawRegion && typeof rawRegion === "object" ? rawRegion : {};
  const centerYawDeg = Number(
    source.centerYawDeg ?? source.yawDeg ?? source.yaw,
  );
  const centerPitchDeg = Number(
    source.centerPitchDeg ?? source.pitchDeg ?? source.pitch,
  );
  const yawSpanDeg = Number(
    source.yawSpanDeg ?? source.widthDeg ?? source.horizontalSpanDeg,
  );
  const pitchSpanDeg = Number(
    source.pitchSpanDeg ?? source.heightDeg ?? source.verticalSpanDeg,
  );
  if (
    !Number.isFinite(centerYawDeg) ||
    !Number.isFinite(centerPitchDeg) ||
    !Number.isFinite(yawSpanDeg) ||
    !Number.isFinite(pitchSpanDeg)
  ) {
    return null;
  }
  return {
    centerYawDeg: clampNumber(centerYawDeg, -180, 180),
    centerPitchDeg: clampNumber(centerPitchDeg, -82, 82),
    yawSpanDeg: clampNumber(Math.abs(yawSpanDeg), 3, 80),
    pitchSpanDeg: clampNumber(Math.abs(pitchSpanDeg), 4, 92),
    placementHint: String(source.placementHint || source.note || "")
      .trim()
      .slice(0, 120),
  };
}


export function worldRegionToTextureRect(
  rawRegion: any,
  baseSize: { width: number; height: number },
) {
  const worldRegion = normalizeCharacterWorldRegion(rawRegion);
  if (!worldRegion) return null;
  const centerYaw = degreesToRadians(worldRegion.centerYawDeg);
  const centerPitch = degreesToRadians(worldRegion.centerPitchDeg);
  const halfYaw = degreesToRadians(worldRegion.yawSpanDeg) / 2;
  const halfPitch = degreesToRadians(worldRegion.pitchSpanDeg) / 2;
  const width = clampNumber(
    ((halfYaw * 2) / (Math.PI * 2)) * baseSize.width,
    Math.max(64, baseSize.width * 0.045),
    Math.max(64, baseSize.width * 0.3),
  );
  const height = clampNumber(
    ((halfPitch * 2) / Math.PI) * baseSize.height,
    Math.max(96, baseSize.height * 0.09),
    Math.max(96, baseSize.height * 0.62),
  );
  const centerX = yawToTextureX(centerYaw, baseSize.width);
  const centerY = ((Math.PI / 2 - centerPitch) / Math.PI) * baseSize.height;
  const rawX = centerX - width / 2;
  const x = ((rawX % baseSize.width) + baseSize.width) % baseSize.width;
  const y = clampNumber(centerY - height / 2, 0, baseSize.height - height);
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
    wraps: x + width > baseSize.width,
    source: "world-region",
    worldRegion,
  };
}


export async function splitPortraitExpressionSheet(
  dataUrl: string,
  keyColor: { r: number; g: number; b: number } = { r: 255, g: 43, b: 214 },
  layout: { columns?: 2; rows?: 1 | 2; count?: 2 | 4; label?: string } = {},
) {
  const columns = layout.columns || 2;
  const rows = layout.rows || 2;
  const count = layout.count || columns * rows;
  const sheetLabel = layout.label || (count === 2 ? "双动作表" : "四格表情");
  const parsed = dataUrlToBuffer(dataUrl);
  const decoded = parsed ? await decodeImageToRgba(parsed.buffer) : null;
  if (!decoded || decoded.width < 2 || decoded.height < 2) {
    throw new Error(`${sheetLabel}无法读取，不能拆分成${count}张立绘。`);
  }
  const pixelCount = decoded.width * decoded.height;
  const borderSampling = collectBreachBorderSamples(decoded);
  const expectedHex = `#${[keyColor.r, keyColor.g, keyColor.b]
    .map((channel) =>
      Math.max(0, Math.min(255, channel)).toString(16).padStart(2, "0"),
    )
    .join("")}`;
  const selectedSamples = selectBreachBackgroundSamples(
    borderSampling.samples,
    expectedHex,
  );
  const backgroundClusters = buildBreachBackgroundClusters(
    selectedSamples.samples,
  );
  if (!backgroundClusters.length) {
    throw new Error(`${sheetLabel}无法识别实际背景，不能安全拆分。`);
  }
  const background = floodBreachBackground(decoded, backgroundClusters);
  const foreground = new Uint8Array(pixelCount);
  const componentIds = new Int32Array(pixelCount);
  componentIds.fill(-1);
  for (let index = 0; index < pixelCount; index += 1) {
    const offset = index * 4;
    if (decoded.rgba[offset + 3] > 24 && !background[index]) {
      foreground[index] = 1;
    }
  }

  const queue = new Int32Array(pixelCount);
  const components: Array<{
    id: number;
    area: number;
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    centerX: number;
    centerY: number;
  }> = [];
  for (let start = 0; start < pixelCount; start += 1) {
    if (!foreground[start] || componentIds[start] >= 0) continue;
    const id = components.length;
    let head = 0;
    let tail = 0;
    let area = 0;
    let minX = decoded.width;
    let minY = decoded.height;
    let maxX = 0;
    let maxY = 0;
    let sumX = 0;
    let sumY = 0;
    queue[tail++] = start;
    componentIds[start] = id;
    while (head < tail) {
      const current = queue[head++];
      const x = current % decoded.width;
      const y = Math.floor(current / decoded.width);
      area += 1;
      sumX += x;
      sumY += y;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
      const neighbors = [
        x > 0 ? current - 1 : -1,
        x + 1 < decoded.width ? current + 1 : -1,
        y > 0 ? current - decoded.width : -1,
        y + 1 < decoded.height ? current + decoded.width : -1,
      ];
      for (const neighbor of neighbors) {
        if (
          neighbor < 0 ||
          !foreground[neighbor] ||
          componentIds[neighbor] >= 0
        )
          continue;
        componentIds[neighbor] = id;
        queue[tail++] = neighbor;
      }
    }
    components.push({
      id,
      area,
      minX,
      minY,
      maxX,
      maxY,
      centerX: sumX / area,
      centerY: sumY / area,
    });
  }

  const mainComponents = new Array<(typeof components)[number] | undefined>(
    count,
  );
  const minimumMainArea = Math.max(512, Math.floor(pixelCount * 0.003));
  for (const component of components) {
    if (component.area < minimumMainArea) continue;
    const column = Math.min(
      columns - 1,
      Math.floor((component.centerX / decoded.width) * columns),
    );
    const row = Math.min(
      rows - 1,
      Math.floor((component.centerY / decoded.height) * rows),
    );
    const cellIndex = row * columns + column;
    if (cellIndex >= count) continue;
    if (
      !mainComponents[cellIndex] ||
      component.area > mainComponents[cellIndex]!.area
    ) {
      mainComponents[cellIndex] = component;
    }
  }
  if (mainComponents.some((component) => !component)) {
    throw new Error(
      `${sheetLabel}中的人物彼此粘连，无法安全拆分，请重新生成这一组立绘。`,
    );
  }

  const owners = new Int8Array(components.length);
  owners.fill(-1);
  mainComponents.forEach((component, index) => {
    owners[component!.id] = index;
  });
  const attachmentDistance = Math.max(
    32,
    Math.floor(Math.min(decoded.width / columns, decoded.height / rows) * 0.32),
  );
  for (const component of components) {
    if (owners[component.id] >= 0) continue;
    let nearestOwner = -1;
    let nearestDistanceSquared = Number.POSITIVE_INFINITY;
    mainComponents.forEach((main, owner) => {
      const horizontalGap =
        component.maxX < main!.minX
          ? main!.minX - component.maxX
          : component.minX > main!.maxX
            ? component.minX - main!.maxX
            : 0;
      const verticalGap =
        component.maxY < main!.minY
          ? main!.minY - component.maxY
          : component.minY > main!.maxY
            ? component.minY - main!.maxY
            : 0;
      const distanceSquared =
        horizontalGap * horizontalGap + verticalGap * verticalGap;
      if (distanceSquared < nearestDistanceSquared) {
        nearestDistanceSquared = distanceSquared;
        nearestOwner = owner;
      }
    });
    if (nearestDistanceSquared <= attachmentDistance * attachmentDistance) {
      owners[component.id] = nearestOwner;
    }
  }

  return mainComponents.map((main, index) => {
    const owned = components.filter(
      (component) => owners[component.id] === index,
    );
    const padding = Math.max(
      10,
      Math.floor(Math.min(decoded.width / 2, decoded.height / 2) * 0.025),
    );
    const left = Math.max(
      0,
      Math.min(...owned.map((component) => component.minX)) - padding,
    );
    const top = Math.max(
      0,
      Math.min(...owned.map((component) => component.minY)) - padding,
    );
    const right = Math.min(
      decoded.width - 1,
      Math.max(...owned.map((component) => component.maxX)) + padding,
    );
    const bottom = Math.min(
      decoded.height - 1,
      Math.max(...owned.map((component) => component.maxY)) + padding,
    );
    const width = right - left + 1;
    const height = bottom - top + 1;
    const rgba = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const sourcePixel = (top + y) * decoded.width + left + x;
        const sourceOffset = sourcePixel * 4;
        const targetOffset = (y * width + x) * 4;
        const componentId = componentIds[sourcePixel];
        const isForeignSubject =
          componentId >= 0 &&
          owners[componentId] >= 0 &&
          owners[componentId] !== index;
        if (!isForeignSubject) {
          decoded.rgba.copy(rgba, targetOffset, sourceOffset, sourceOffset + 4);
        } else {
          rgba[targetOffset] = keyColor.r;
          rgba[targetOffset + 1] = keyColor.g;
          rgba[targetOffset + 2] = keyColor.b;
          rgba[targetOffset + 3] = 255;
        }
      }
    }
    const png = encodeRgbaPng(width, height, rgba);
    return {
      png,
      dataUrl: pngBufferToDataUrl(png),
      index,
      width,
      height,
    };
  });
}


export async function createPortraitExpressionSourceSheet(
  dataUrl: string,
  keyColor: { r: number; g: number; b: number },
  sourceBackgroundColor?: string,
) {
  const normalizedSource = await remattePortraitSourceToKeyColor(
    dataUrl,
    keyColor,
    sourceBackgroundColor,
  );
  const parsed = dataUrlToBuffer(normalizedSource);
  if (!parsed) throw new Error("无法读取动作母图，不能制作四格表情输入图。");
  const sheetWidth = 1536;
  const sheetHeight = 2048;
  const cellWidth = sheetWidth / 2;
  const cellHeight = sheetHeight / 2;
  const resized = await sharp(parsed.buffer)
    .resize(Math.max(1, cellWidth - 64), Math.max(1, cellHeight - 64), {
      fit: "contain",
      background: { r: keyColor.r, g: keyColor.g, b: keyColor.b, alpha: 1 },
    })
    .png()
    .toBuffer();
  const sheet = await sharp({
    create: {
      width: sheetWidth,
      height: sheetHeight,
      channels: 4,
      background: { r: keyColor.r, g: keyColor.g, b: keyColor.b, alpha: 1 },
    },
  })
    .composite([
      { input: resized, left: 32, top: 32 },
      { input: resized, left: cellWidth + 32, top: 32 },
      { input: resized, left: 32, top: cellHeight + 32 },
      { input: resized, left: cellWidth + 32, top: cellHeight + 32 },
    ])
    .png()
    .toBuffer();
  return pngBufferToDataUrl(sheet);
}


export async function splitPortraitActionPairSheet(
  dataUrl: string,
  keyColor: { r: number; g: number; b: number },
) {
  return splitPortraitExpressionSheet(dataUrl, keyColor, {
    columns: 2,
    rows: 1,
    count: 2,
    label: "双动作表",
  });
}


export function createFallbackPlacementRect(
  index: number,
  total: number,
  baseSize: { width: number; height: number },
) {
  const slots = [
    { x: 0.08, y: 0.46, width: 0.16, height: 0.42 },
    { x: 0.32, y: 0.38, width: 0.14, height: 0.36 },
    { x: 0.55, y: 0.42, width: 0.15, height: 0.38 },
    { x: 0.78, y: 0.38, width: 0.15, height: 0.42 },
    { x: 0.18, y: 0.56, width: 0.16, height: 0.36 },
    { x: 0.44, y: 0.56, width: 0.15, height: 0.36 },
    { x: 0.66, y: 0.56, width: 0.15, height: 0.36 },
    { x: 0.88, y: 0.48, width: 0.12, height: 0.4 },
  ];
  const slot = slots[index % slots.length];
  const width = Math.max(
    120,
    Math.min(
      Math.round(baseSize.width * 0.24),
      Math.round(baseSize.width * slot.width),
    ),
  );
  const height = Math.max(
    180,
    Math.min(
      Math.round(baseSize.height * 0.54),
      Math.round(baseSize.height * slot.height),
    ),
  );
  const x = Math.max(
    0,
    Math.min(baseSize.width - width, Math.round(baseSize.width * slot.x)),
  );
  const y = Math.max(
    0,
    Math.min(baseSize.height - height, Math.round(baseSize.height * slot.y)),
  );
  return {
    x,
    y,
    width,
    height,
    wraps: false,
    source: total > slots.length ? "fallback-reused-slot" : "fallback",
  };
}


export const CHARACTER_STAGE_DEPTHS = ["foreground", "middle", "background"] as const;

export const CHARACTER_GAZE_TARGETS = new Set([
  "road",
  "own_action",
  "scene_object",
  "side",
  "distance",
  "visitor",
  "other",
]);


export function normalizeCharacterStageDepth(value: unknown, index: number) {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  if (
    CHARACTER_STAGE_DEPTHS.includes(
      normalized as (typeof CHARACTER_STAGE_DEPTHS)[number],
    )
  ) {
    return normalized;
  }
  return CHARACTER_STAGE_DEPTHS[index % CHARACTER_STAGE_DEPTHS.length];
}


export function normalizeCharacterGazeTarget(value: unknown, index: number) {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  if (CHARACTER_GAZE_TARGETS.has(normalized)) return normalized;
  return ["own_action", "road", "side"][index % 3];
}


export function balanceCharacterStateStaging(candidates: any[]) {
  const items = Array.isArray(candidates)
    ? candidates.map((candidate) => ({ ...candidate }))
    : [];
  if (items.length >= 3) {
    const usedDepths = new Set(items.map((candidate) => candidate.stageDepth));
    if (usedDepths.size < 2) {
      items.forEach((candidate, index) => {
        candidate.stageDepth =
          CHARACTER_STAGE_DEPTHS[index % CHARACTER_STAGE_DEPTHS.length];
      });
    }
  }
  return items;
}


export function normalizeCharacterPlacementRect(
  rawRect: any,
  baseSize: { width: number; height: number },
) {
  const source = rawRect && typeof rawRect === "object" ? rawRect : {};
  let x = Number(source.x);
  let y = Number(source.y);
  let width = Number(source.width);
  let height = Number(source.height);
  const values = [x, y, width, height];
  if (
    values.every((value) => Number.isFinite(value)) &&
    values.every((value) => value >= 0 && value <= 1.5)
  ) {
    x *= baseSize.width;
    width *= baseSize.width;
    y *= baseSize.height;
    height *= baseSize.height;
  }
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height)
  ) {
    return null;
  }
  const minWidth = Math.max(64, Math.round(baseSize.width * 0.045));
  const minHeight = Math.max(96, Math.round(baseSize.height * 0.09));
  const maxWidth = Math.max(minWidth, Math.round(baseSize.width * 0.3));
  const maxHeight = Math.max(minHeight, Math.round(baseSize.height * 0.62));
  const clampedWidth = Math.max(
    minWidth,
    Math.min(maxWidth, Math.round(width)),
  );
  const clampedHeight = Math.max(
    minHeight,
    Math.min(maxHeight, Math.round(height)),
  );
  const clampedX = Math.max(
    0,
    Math.min(baseSize.width - clampedWidth, Math.round(x)),
  );
  const clampedY = Math.max(
    0,
    Math.min(baseSize.height - clampedHeight, Math.round(y)),
  );
  return {
    x: clampedX,
    y: clampedY,
    width: clampedWidth,
    height: clampedHeight,
    wraps: Boolean(source.wraps),
    source: "planned",
  };
}


export function characterPlacementRectParts(
  rect: {
    x: number;
    y: number;
    width: number;
    height: number;
    wraps?: boolean;
  },
  baseSize: { width: number; height: number },
) {
  if (rect.wraps && rect.x + rect.width > baseSize.width) {
    return [
      {
        x: rect.x,
        y: rect.y,
        width: baseSize.width - rect.x,
        height: rect.height,
      },
      {
        x: 0,
        y: rect.y,
        width: rect.width - (baseSize.width - rect.x),
        height: rect.height,
      },
    ].filter((part) => part.width > 0 && part.height > 0);
  }
  return [{ x: rect.x, y: rect.y, width: rect.width, height: rect.height }];
}


export function characterPlacementRectsOverlap(
  a: { x: number; y: number; width: number; height: number; wraps?: boolean },
  b: { x: number; y: number; width: number; height: number; wraps?: boolean },
  baseSize: { width: number; height: number },
  gapPx: number,
) {
  const aParts = characterPlacementRectParts(a, baseSize);
  const bParts = characterPlacementRectParts(b, baseSize);
  return aParts.some((aPart) =>
    bParts.some(
      (bPart) =>
        aPart.x < bPart.x + bPart.width + gapPx &&
        aPart.x + aPart.width + gapPx > bPart.x &&
        aPart.y < bPart.y + bPart.height + gapPx &&
        aPart.y + aPart.height + gapPx > bPart.y,
    ),
  );
}


export function characterPlacementOverlapsAny(
  rect: {
    x: number;
    y: number;
    width: number;
    height: number;
    wraps?: boolean;
  },
  placedRects: Array<{
    x: number;
    y: number;
    width: number;
    height: number;
    wraps?: boolean;
  }>,
  baseSize: { width: number; height: number },
  gapPx: number,
) {
  return placedRects.some((placed) =>
    characterPlacementRectsOverlap(rect, placed, baseSize, gapPx),
  );
}


export function findNonOverlappingCharacterPlacementRect(
  rect: {
    x: number;
    y: number;
    width: number;
    height: number;
    wraps?: boolean;
    source?: string;
  },
  placedRects: Array<{
    x: number;
    y: number;
    width: number;
    height: number;
    wraps?: boolean;
  }>,
  baseSize: { width: number; height: number },
) {
  // The image model needs visibly separate action islands, not rectangles that are
  // merely non-overlapping on paper. A narrow gap lets sleeves, floor props, and
  // cast shadows merge even when both planned boxes are technically valid.
  const gapPx = Math.max(72, Math.round(baseSize.width * 0.05));
  const initialRect = {
    x: Math.max(0, Math.min(baseSize.width - rect.width, Math.round(rect.x))),
    y: Math.max(0, Math.min(baseSize.height - rect.height, Math.round(rect.y))),
    width: rect.width,
    height: rect.height,
    wraps: false,
  };
  if (
    !characterPlacementOverlapsAny(initialRect, placedRects, baseSize, gapPx)
  ) {
    return { ...rect, ...initialRect, adjusted: false };
  }

  const originalCenterX = rect.x + rect.width / 2;
  const originalCenterY = rect.y + rect.height / 2;
  const sizeScales = [1, 0.92, 0.84];
  let best: {
    x: number;
    y: number;
    width: number;
    height: number;
    wraps: false;
    score: number;
  } | null = null;

  for (const scale of sizeScales) {
    const width = Math.max(
      Math.round(baseSize.width * 0.06),
      Math.round(rect.width * scale),
    );
    const height = Math.max(
      Math.round(baseSize.height * 0.14),
      Math.round(rect.height * scale),
    );
    if (width >= baseSize.width || height >= baseSize.height) continue;
    const stepX = Math.max(36, Math.round(width * 0.32));
    const stepY = Math.max(36, Math.round(height * 0.25));
    const minY = Math.min(
      baseSize.height - height,
      Math.max(0, Math.round(baseSize.height * 0.18)),
    );
    const candidatePositions: Array<{ x: number; y: number }> = [
      {
        x: Math.max(
          0,
          Math.min(
            baseSize.width - width,
            Math.round(originalCenterX - width / 2),
          ),
        ),
        y: Math.max(
          0,
          Math.min(
            baseSize.height - height,
            Math.round(originalCenterY - height / 2),
          ),
        ),
      },
    ];
    for (let y = minY; y <= baseSize.height - height; y += stepY) {
      for (let x = 0; x <= baseSize.width - width; x += stepX) {
        candidatePositions.push({ x, y });
      }
      if (candidatePositions.at(-1)?.x !== baseSize.width - width) {
        candidatePositions.push({ x: baseSize.width - width, y });
      }
    }

    const seen = new Set<string>();
    for (const position of candidatePositions) {
      const x = Math.max(
        0,
        Math.min(baseSize.width - width, Math.round(position.x)),
      );
      const y = Math.max(
        0,
        Math.min(baseSize.height - height, Math.round(position.y)),
      );
      const key = `${x},${y},${width},${height}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const candidate = { x, y, width, height, wraps: false as const };
      if (
        characterPlacementOverlapsAny(candidate, placedRects, baseSize, gapPx)
      )
        continue;
      const centerX = x + width / 2;
      const centerY = y + height / 2;
      const score =
        Math.abs(centerX - originalCenterX) +
        Math.abs(centerY - originalCenterY) * 1.15 +
        (scale < 1 ? (1 - scale) * baseSize.width : 0);
      if (!best || score < best.score) {
        best = { ...candidate, score };
      }
    }
    if (best) break;
  }

  if (!best) {
    return {
      ...rect,
      ...initialRect,
      adjusted: false,
      unresolvedOverlap: true,
    };
  }

  return {
    ...rect,
    x: best.x,
    y: best.y,
    width: best.width,
    height: best.height,
    wraps: false,
    adjusted: true,
    source: rect.source || "planned",
  };
}


export function separateCharacterPlacementRects(
  candidates: any[],
  baseSize: { width: number; height: number },
) {
  const placedRects: Array<{
    x: number;
    y: number;
    width: number;
    height: number;
    wraps?: boolean;
  }> = [];
  let adjustedCount = 0;
  let unresolvedCount = 0;
  const separated = candidates.map((candidate, index) => {
    const placementRect = findNonOverlappingCharacterPlacementRect(
      candidate.placementRect,
      placedRects,
      baseSize,
    );
    placedRects.push(placementRect);
    if (placementRect.adjusted) adjustedCount += 1;
    if ("unresolvedOverlap" in placementRect && placementRect.unresolvedOverlap)
      unresolvedCount += 1;
    return {
      ...candidate,
      regionId: String.fromCharCode(65 + index),
      placementRect,
    };
  });
  if (adjustedCount > 0 || unresolvedCount > 0) {
    console.warn("[character-package:placement-rects]", {
      adjustedCount,
      unresolvedCount,
      total: separated.length,
    });
  }
  return separated;
}


export function isGenericCharacterName(value: unknown) {
  const name = String(value || "")
    .replace(/\s+/g, "")
    .trim();
  if (!name) return false;
  return /^(?:普通参拜者|普通参拜客|参拜者|参拜客|普通村民|村民|路人|游客|当地观察者|当地人|观察者|陌生人|居民|村民[甲乙丙丁]|路人[甲乙丙丁])$/.test(
    name,
  );
}


export function normalizeCharacterPlacementPoint2d(value: unknown): [number, number] | undefined {
  if (!Array.isArray(value) || value.length < 2) return undefined;
  const x = Number(value[0]);
  const y = Number(value[1]);
  if (![x, y].every((coordinate) => Number.isFinite(coordinate) && coordinate >= 0 && coordinate <= 1000)) {
    return undefined;
  }
  return [Math.round(x), Math.round(y)];
}


export function normalizeCharacterStatePlan(
  raw: any,
  baseSize: { width: number; height: number },
) {
  const source = raw?.plan && typeof raw.plan === "object" ? raw.plan : raw;
  const rawCandidates = Array.isArray(source?.candidates)
    ? source.candidates
    : Array.isArray(source?.states)
      ? source.states
      : [];
  const usedIds = new Set<string>();
  const candidates = rawCandidates
    .slice(0, 8)
    .map((item: any, index: number) => {
      const entityKind = normalizeInteractiveEntityKind(
        item?.entityKind || item?.kind || item?.role,
      );
      if (entityKind !== "character") return null;
      const entityName = getInteractiveEntityName(item).slice(0, 30);
      const characterName =
        entityName ||
        String(item?.characterName || item?.name || "")
          .trim()
          .slice(0, 30);
      if (isGenericCharacterName(characterName)) return null;
      const stateLabel = String(
        item?.stateLabel || item?.label || item?.action || "",
      )
        .trim()
        .slice(0, 28);
      const visualDescription = String(
        item?.visualDescription || item?.description || item?.prompt || "",
      )
        .trim()
        .slice(0, 420);
      if (!characterName || !stateLabel || !visualDescription) return null;
      let id = String(item?.id || `state_${index + 1}`)
        .trim()
        .replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5]/g, "_")
        .slice(0, 80);
      if (!id) id = `state_${index + 1}`;
      while (usedIds.has(id)) id = `${id}_${usedIds.size + 1}`;
      usedIds.add(id);
      const placementRect =
        normalizeCharacterPlacementRect(
          item?.placementRect ||
            item?.regionRect ||
            item?.cropRect ||
            item?.rect ||
            item?.region,
          baseSize,
        ) ||
        worldRegionToTextureRect(
          normalizeCharacterWorldRegion(
            item?.worldRegion || item?.panoramaRegion || item?.sphericalRegion,
          ),
          baseSize,
        ) ||
        createFallbackPlacementRect(index, rawCandidates.length, baseSize);
      return {
        id,
        entityKind,
        entityName: entityName || characterName,
        interactionMode: normalizeInteractionMode(
          item?.interactionMode || item?.mode,
          entityKind,
        ),
        characterId:
          entityKind === "character"
            ? String(item?.characterId || item?.profileId || "")
                .trim()
                .slice(0, 48) || undefined
            : undefined,
        characterName,
        stateLabel,
        visualDescription: compactCharacterStateActionForImagePrompt(
          {
            entityName: characterName,
            characterName,
            stateLabel,
            visualDescription,
          },
          index,
        ),
        preferredZone: String(item?.preferredZone || "")
          .trim()
          .slice(0, 160),
        placementPoint2d: normalizeCharacterPlacementPoint2d(
          item?.placementPoint2d,
        ),
        stageDepth: normalizeCharacterStageDepth(
          item?.stageDepth || item?.depth || item?.distance,
          index,
        ),
        gazeTarget: normalizeCharacterGazeTarget(
          item?.gazeTarget || item?.lookTarget,
          index,
        ),
        regionId: String.fromCharCode(65 + index),
        placementRect,
        worldRegion: (placementRect as any).worldRegion || null,
        dialogueContext: String(
          item?.dialogueContext || item?.interactionContext || "",
        )
          .trim()
          .slice(0, 260),
        interactionContext: String(
          item?.interactionContext || item?.dialogueContext || "",
        )
          .trim()
          .slice(0, 320),
        initialInteractionText: String(
          item?.initialInteractionText || item?.openingInteraction || "",
        )
          .trim()
          .slice(0, 420),
        initiallyActive: item?.initiallyActive === true || index === 0,
      };
    })
    .filter(Boolean);

  if (candidates.length === 0) {
    throw new Error("人物状态规划没有返回可用候选。");
  }

  return {
    summary: String(source?.summary || "当前场景人物状态素材包")
      .trim()
      .slice(0, 180),
    candidates: separateCharacterPlacementRects(
      balanceCharacterStateStaging(candidates),
      baseSize,
    ),
  };
}


/**
 * Image2 should receive one visible, frozen moment per character. Keep this
 * cleanup deliberately small: it removes sequencing language without
 * rewriting the planned pose or inventing scene details.
 */
export function normalizeCharacterStateActionForImagePrompt(value: unknown) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/听见[^，。！？!?]{0,40}(?:后|时)/g, "")
    .replace(/(?:随后|然后|接着|之后|再之后)/g, "")
    .replace(/^[：:，,\s]+|[。！？!?]+$/g, "")
    .trim()
    .slice(0, 260);
}


/**
 * Keep the image-model instruction to one concise, visible, environment-grounded action.
 * Delegates to the single source of truth in `server/scene/panoramaCharacterStaging.ts`.
 */
export function compactCharacterStateActionForImagePrompt(
  candidate: any,
  index = 0,
) {
  return formatCharacterActionForPanoramaPrompt(candidate, index);
}


export function buildCharacterStateSceneCompositionPlanPrompt(
  reqBody: any,
  plan: ReturnType<typeof normalizeCharacterStatePlan>,
) {
  const currentScene = reqBody?.currentScene || {};
  const actions = plan.candidates.map((candidate: any) => ({
    characterName: candidate.characterName,
    visualDescription: String(candidate.visualDescription || "").slice(0, 260),
    preferredZone: String(candidate.preferredZone || "").slice(0, 120),
  }));
  return `
你是一名场景构图沟通员。请把地点、入口、人物动作和世界画风整理成一份给画师看的简短画面说明。
先说清楚当前要画的空间是什么，再说明人物在里面各自做什么、彼此怎样错开；只写画面里能看见的空间、入口、人物位置、光线和材料。不要写故事、用途、功能、数值、生成原因或后续步骤。

通用判断例子：
- 正例：先说明这是一个室内房间，再写人物站在窗边整理东西、另一个人在门旁回头；读者能知道空间和动作。
- 反例：只写“人物 A 位于 x=200，人物 B 位于 x=600，方便后续裁切”；这不是给画师的画面说明。

只返回 JSON。

${JSON.stringify({
  imagePrompt: String(currentScene.imagePrompt || "").slice(0, 1800),
  locationDesign: String(
    currentScene.explorationPlan?.locationDesignBrief || "",
  ).slice(0, 900),
  visibleEntrance: String(
    currentScene.explorationPlan?.sourceSceneAnchor || "",
  ).slice(0, 700),
  characters: actions,
  scenarioVisualStyle: String(reqBody?.scenarioImagePrompt || "").slice(0, 600),
  locationDesignGuide: String(reqBody?.scenarioLocationDesignGuide || "").slice(
    0,
    800,
  ),
})}

{
  "space": "空间和入口怎样相连",
  "foreground": "前景能看到什么",
  "middleDistance": "中景能看到什么",
  "farDistance": "远景能看到什么",
  "lightingAndMaterials": "光线、色彩和材料"
}
`.trim();
}


export function normalizeCharacterStateSceneComposition(raw: any, reqBody: any) {
  const source =
    raw?.composition && typeof raw.composition === "object"
      ? raw.composition
      : raw || {};
  const currentScene = reqBody?.currentScene || {};
  const clean = (value: unknown, max: number) =>
    String(value || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max);
  const space = clean(source.space || source.spatialSkeleton, 520);
  if (!space) throw new Error("场景构图规划没有返回空间描述。");
  return [
    space,
    clean(source.foreground, 320),
    clean(source.middleDistance, 320),
    clean(source.farDistance, 320),
    clean(source.lightingAndMaterials, 360),
  ]
    .filter(Boolean)
    .join("\n");
}


export function createFallbackCharacterStateSceneComposition(reqBody: any) {
  const currentScene = reqBody?.currentScene || {};
  const plan = currentScene?.explorationPlan || {};
  return [
    compactImagePromptText(
      currentScene.imagePrompt || plan.locationDesignBrief,
      520,
    ),
    compactImagePromptText(plan.sourceSceneAnchor, 260),
  ]
    .filter(Boolean)
    .join("\n");
}


export async function planCharacterStateSceneComposition(
  reqBody: any,
  plan: ReturnType<typeof normalizeCharacterStatePlan>,
  referenceImage: string,
) {
  try {
    const raw = await callCharacterTextJsonWithImages({
      settings: reqBody?.settings,
      prompt: buildCharacterStateSceneCompositionPlanPrompt(reqBody, plan),
      images: referenceImage.startsWith("data:image")
        ? [
            {
              label:
                "previous panorama with the selected transition area marked",
              url: referenceImage,
            },
          ]
        : [],
      promptId: "character-package-scene-composition",
      label: "character package scene composition",
      timeoutMs: 120000,
    });
    return normalizeCharacterStateSceneComposition(raw, reqBody);
  } catch (error) {
    console.warn("[character-package:scene-composition:fallback]", {
      message: error instanceof Error ? error.message : String(error),
      sceneId: reqBody?.currentScene?.id,
    });
    return createFallbackCharacterStateSceneComposition(reqBody);
  }
}


export async function streamConcurrentBatch(
  res: any,
  requests: any[],
  run: (request: any, index: number) => Promise<Record<string, unknown>>,
) {
  res.status(200);
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.flushHeaders();
  await Promise.all(
    requests.map(async (request, index) => {
      const startedAt = Date.now();
      try {
        const result = await run(request, index);
        if (!res.destroyed && !res.writableEnded) {
          res.write(
            `${JSON.stringify({
              ...result,
              ok: true,
              elapsedMs: Date.now() - startedAt,
            })}\n`,
          );
        }
      } catch (error) {
        if (!res.destroyed && !res.writableEnded) {
          res.write(
            `${JSON.stringify({
              requestId: String(request?.requestId || index),
              profileId: request?.profileId
                ? String(request.profileId)
                : undefined,
              locationId: request?.locationId
                ? String(request.locationId)
                : undefined,
              sceneId: request?.currentScene?.id
                ? String(request.currentScene.id)
                : undefined,
              name: String(
                request?.name ||
                  request?.characterProfile?.name ||
                  request?.currentScene?.title ||
                  "未命名任务",
              ),
              ok: false,
              error: error instanceof Error ? error.message : String(error),
              elapsedMs: Date.now() - startedAt,
            })}\n`,
          );
        }
      }
    }),
  );
  if (!res.destroyed && !res.writableEnded) res.end();
}
