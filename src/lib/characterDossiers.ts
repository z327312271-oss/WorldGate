import type {
  Scenario,
  ScenarioCharacterPortraitVariant,
  ScenarioCharacterProfile,
  ScenarioCharacterReferenceImage,
  SceneEventBeat,
  SceneEventParticipant,
  SceneHotspot,
  SceneSnapshot,
  WorldCharacterActivityLocation,
  WorldCharacterArtProfile,
  WorldCharacterArtReference,
  WorldCharacterMobilityMode,
  WorldCharacterState,
  WorldExtensions,
} from "../types/game";
import { normalizeCharacterPortraitMood } from "../../shared/characterPortraitLibrary";
import {
  createWorldCharacterId,
  filterPortraitVariantsForSelectedReference,
  findWorldCharacterEntryForHotspot,
  getHotspotWorldCharacterId,
  isLikelyBrokenCutoutMeta,
  normalizeWorldCharacterHeightCm,
} from "./worldCharacters";

const MAX_REFERENCES = 8;
const MAX_REFERENCE_VARIANTS = 64;
const MAX_ACTIVITY_LOCATIONS = 16;

function cleanText(value: unknown, maxLength = 280) {
  return String(value || "").trim().slice(0, maxLength);
}

function cleanLongText(value: unknown, maxLength = 1600) {
  return String(value || "").trim().slice(0, maxLength);
}

type CharacterTextFieldsSource = Partial<
  Pick<
    ScenarioCharacterProfile & WorldCharacterState,
    | "characterSetting"
    | "identity"
    | "role"
    | "age"
    | "gender"
    | "description"
    | "personality"
    | "speakingStyle"
    | "speechExamples"
    | "dossierNotes"
    | "appearance"
    | "visualPrompt"
    | "artProfile"
  >
>;

/** 优先读取自由角色设定大框；若老档案未填，则把旧分类字段自然汇总成易读文本，绝不丢旧数据。 */
export function composeCharacterSettingText(
  primary?: CharacterTextFieldsSource | null,
  fallback?: CharacterTextFieldsSource | null,
): string {
  const direct = String(primary?.characterSetting || fallback?.characterSetting || "").trim();
  if (direct) return direct;
  const pick = (key: keyof CharacterTextFieldsSource) =>
    String((primary?.[key] as unknown) || (fallback?.[key] as unknown) || "").trim();
  const identity = pick("identity") || pick("role");
  const age = pick("age");
  const gender = pick("gender");
  const description = pick("description");
  const personality = pick("personality");
  const speakingStyle = pick("speakingStyle");
  const rawExamples =
    Array.isArray(primary?.speechExamples) && primary.speechExamples.length
      ? primary.speechExamples
      : Array.isArray(fallback?.speechExamples)
        ? fallback.speechExamples
        : [];
  const speechExamples = rawExamples
    .map((line) => String(line || "").trim())
    .filter(Boolean)
    .slice(0, 8);
  const dossierNotes = pick("dossierNotes");

  const blocks: string[] = [];
  const metaParts = [
    identity ? `身份：${identity}` : "",
    gender ? `性别：${gender}` : "",
    age ? `年龄：${age}` : "",
  ].filter(Boolean);
  if (metaParts.length) blocks.push(metaParts.join("；"));
  if (description) blocks.push(description);
  if (personality) blocks.push(`性格：${personality}`);
  if (speakingStyle) blocks.push(`说话方式：${speakingStyle}`);
  if (speechExamples.length) {
    blocks.push(`说话例句：\n${speechExamples.map((line) => `- ${line}`).join("\n")}`);
  }
  if (dossierNotes) blocks.push(`补充：${dossierNotes}`);
  return blocks.join("\n\n").trim();
}

/** 给图片模型看的统一外貌描述（兼容旧 appearance / visualPrompt / artProfile.visualPrompt）。 */
export function composeCharacterAppearanceText(
  primary?: CharacterTextFieldsSource | null,
  fallback?: CharacterTextFieldsSource | null,
): string {
  return String(
    primary?.appearance ||
      primary?.visualPrompt ||
      primary?.artProfile?.visualPrompt ||
      fallback?.appearance ||
      fallback?.visualPrompt ||
      fallback?.artProfile?.visualPrompt ||
      "",
  ).trim();
}

export function isCompleteCharacterDossier(
  profile: Partial<ScenarioCharacterProfile> | null | undefined,
) {
  if (!profile) return false;
  const speechExamples = Array.isArray(profile.speechExamples)
    ? profile.speechExamples.filter((example) => cleanText(example, 320)).length
    : 0;
  return Boolean(
    cleanText(profile.name, 80) &&
      cleanText(profile.identity || profile.role, 240) &&
      cleanLongText(profile.description) &&
      cleanLongText(profile.personality, 1200) &&
      cleanLongText(profile.speakingStyle, 800) &&
      speechExamples >= 2 &&
      cleanLongText(profile.appearance, 1200) &&
      cleanLongText(profile.dossierNotes, 1200),
  );
}

export function mergeCreatorDossierArtProfile(
  current: Partial<ScenarioCharacterProfile>,
  draft: Partial<ScenarioCharacterProfile>,
) {
  const visualPrompt = draft.visualPrompt?.trim();
  return current.artProfile && visualPrompt && visualPrompt !== current.visualPrompt?.trim()
    ? { ...current.artProfile, visualPrompt }
    : current.artProfile;
}

export function applyCreatorCharacterDossier(
  current: ScenarioCharacterProfile,
  draft: ScenarioCharacterProfile,
): ScenarioCharacterProfile {
  if (!isCompleteCharacterDossier(draft)) {
    throw new Error(`“${current.name}”返回的人物档案不完整，原档案未改变。`);
  }
  const next = { ...current };
  // A dossier edit cannot rewrite placement, media bindings or runtime state.
  const fields = [
    "aliases", "age", "gender", "heightCm", "identity", "role", "description",
    "characterSetting", "appearance", "visualPrompt", "personality", "speakingStyle", "speechExamples",
    "dossierNotes", "presenceRules", "appearanceRules",
  ] as const;
  for (const field of fields) {
    if (draft[field] !== undefined) Object.assign(next, { [field]: draft[field] });
  }
  // If the profile uses the G66 unified characterSetting box and the dossier API returned updated
  // structured fields without a new characterSetting, refresh characterSetting so edits are not shadowed.
  const draftSetting = String(draft.characterSetting || "").trim();
  if (draftSetting) {
    next.characterSetting = draftSetting;
  } else if (String(current.characterSetting || "").trim()) {
    const narrativeChanged = (
      ["identity", "role", "description", "personality", "speakingStyle", "dossierNotes"] as const
    ).some((key) => String(next[key] || "").trim() !== String(current[key] || "").trim())
      || JSON.stringify(next.speechExamples || []) !== JSON.stringify(current.speechExamples || []);
    if (narrativeChanged) {
      next.characterSetting = composeCharacterSettingText({ ...next, characterSetting: "" });
    }
  }
  if (current.artProfile) next.artProfile = mergeCreatorDossierArtProfile(current, draft);
  return next;
}

function normalizeTimestamp(value: unknown, fallback = Date.now()) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function stableHash(value: string) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash).toString(36) || "0";
}

export function getCharacterDossierKey(character: Pick<WorldCharacterState, "id" | "name"> | null | undefined) {
  if (character?.id) return character.id;
  return createWorldCharacterId(character?.name || "character");
}

export function getCharacterKeyForHotspot(
  hotspot: SceneHotspot,
  worldCharacters?: Record<string, WorldCharacterState>,
) {
  const entry = findWorldCharacterEntryForHotspot(hotspot, worldCharacters);
  if (entry?.[0]) return entry[0];
  return getHotspotWorldCharacterId(hotspot);
}

function normalizeVariant(value: unknown): ScenarioCharacterPortraitVariant | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const id = cleanText(record.id, 160);
  const image = cleanText(record.image || record.cutoutImage, 3000);
  if (!id || !image) return null;
  if (id.startsWith("hotspot_ref_")) return null;
  return {
    id,
    label: cleanText(record.label, 80) || cleanText(record.mood, 80) || "立绘",
    mood: cleanText(record.mood, 80) || undefined,
    image,
    cutoutImage: cleanText(record.cutoutImage, 3000) || undefined,
    cutoutMeta:
      record.cutoutMeta && typeof record.cutoutMeta === "object" && !Array.isArray(record.cutoutMeta)
        ? { ...(record.cutoutMeta as Record<string, unknown>) }
        : undefined,
    prompt: cleanLongText(record.prompt, 1600) || undefined,
    sourceReferenceImageId: cleanText(record.sourceReferenceImageId, 160) || undefined,
    portraitLibraryId: cleanText(record.portraitLibraryId, 160) || undefined,
    actionGroupId: cleanText(record.actionGroupId, 160) || undefined,
    actionRole: cleanText(record.actionRole, 80) || undefined,
    actionLabel: cleanText(record.actionLabel, 80) || undefined,
    statePairId: cleanText(record.statePairId, 160) || undefined,
    stateKey: cleanText(record.stateKey, 80) || undefined,
    variantRole: ["base", "expression", "state"].includes(String(record.variantRole || ""))
      ? record.variantRole as ScenarioCharacterPortraitVariant["variantRole"]
      : undefined,
    note: cleanLongText(record.note, 500) || undefined,
    createdAt: Number(record.createdAt) || undefined,
  };
}

function normalizeReference(value: unknown): WorldCharacterArtReference | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const id = cleanText(record.id, 160);
  const image = cleanText(record.image || record.cutoutImage, 3000);
  if (!id || !image) return null;
  const portraitVariants = Array.isArray(record.portraitVariants)
    ? record.portraitVariants
        .map(normalizeVariant)
        .filter((item): item is ScenarioCharacterPortraitVariant => Boolean(item))
        .slice(0, MAX_REFERENCE_VARIANTS)
    : [];
  return {
    id,
    label: cleanText(record.label, 80) || "人设参考",
    image,
    cutoutImage: cleanText(record.cutoutImage, 3000) || undefined,
    cutoutMeta:
      record.cutoutMeta && typeof record.cutoutMeta === "object" && !Array.isArray(record.cutoutMeta)
        ? { ...(record.cutoutMeta as Record<string, unknown>) }
        : undefined,
    prompt: cleanLongText(record.prompt, 1600) || undefined,
    note: cleanLongText(record.note, 500) || undefined,
    createdAt: Number(record.createdAt) || undefined,
    portraitVariants,
  };
}

export function normalizeCharacterArtProfile(
  value: unknown,
  fallback?: Partial<WorldCharacterArtProfile>,
): WorldCharacterArtProfile | undefined {
  const record =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const references = [
    ...(Array.isArray(record.references) ? record.references : []),
    ...(fallback?.references || []),
  ]
    .map(normalizeReference)
    .filter((item): item is WorldCharacterArtReference => Boolean(item));
  const seen = new Set<string>();
  const uniqueReferences = references
    .filter((reference) => {
      const key = reference.id || reference.image;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, MAX_REFERENCES);
  const selectedReferenceId =
    cleanText(record.selectedReferenceId, 160) ||
    cleanText(fallback?.selectedReferenceId, 160) ||
    uniqueReferences[0]?.id ||
    undefined;
  const visualPrompt =
    cleanLongText(record.visualPrompt, 1600) ||
    cleanLongText(fallback?.visualPrompt, 1600) ||
    undefined;
  if (!visualPrompt && uniqueReferences.length === 0 && !selectedReferenceId) return undefined;
  return {
    visualPrompt,
    selectedReferenceId,
    confirmedReference: (() => {
      const confirmation = (record.confirmedReference || fallback?.confirmedReference) as WorldCharacterArtProfile["confirmedReference"];
      return confirmation && typeof confirmation.id === "string" && typeof confirmation.image === "string"
        ? { id: confirmation.id, image: confirmation.image } : undefined;
    })(),
    references: uniqueReferences,
    updatedAt: Number(record.updatedAt) || fallback?.updatedAt,
  };
}

function referenceFromScenarioImage(
  image: ScenarioCharacterReferenceImage,
  index: number,
): WorldCharacterArtReference | null {
  if (!image.image && !image.cutoutImage) return null;
  return {
    id: image.id || `scenario_ref_${index + 1}`,
    label: image.note || image.usage || `参考 ${index + 1}`,
    image: image.image || image.cutoutImage || "",
    cutoutImage: image.cutoutImage,
    cutoutMeta: image.cutoutMeta,
    prompt: image.prompt,
    note: image.note,
    createdAt: image.createdAt || Date.now(),
    portraitVariants: [],
  };
}

function normalizeActivityWeight(value: unknown, fallback = 1) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return fallback;
  return Math.max(1, Math.min(1000, number));
}

export function normalizeActivityLocations(
  locations: unknown,
  fallback?: WorldCharacterActivityLocation[],
): WorldCharacterActivityLocation[] {
  const source = [
    ...(Array.isArray(locations) ? locations : []),
    ...(fallback || []),
  ];
  const byKey = new Map<string, WorldCharacterActivityLocation>();
  const sceneKeyIndex = new Map<string, string>();
  const locationKeyIndex = new Map<string, string>();
  for (const item of source) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const sceneId = cleanText(record.sceneId, 120) || null;
    const locationKey = cleanText(record.locationKey, 160) || null;
    if (!sceneId && !locationKey) continue;
    const sceneLookup = sceneId ? sceneKeyIndex.get(sceneId) : undefined;
    const locationLookup = locationKey ? locationKeyIndex.get(locationKey) : undefined;
    const key = sceneLookup || locationLookup || `${sceneId || ""}:${locationKey || ""}`;
    const existing = byKey.get(key);
    const existingWeight = normalizeActivityWeight(existing?.weight, 0);
    const incomingWeight = normalizeActivityWeight(record.weight, existingWeight || 1);
    byKey.set(key, {
      sceneId: existing?.sceneId || sceneId,
      locationKey: existing?.locationKey || locationKey,
      title: cleanText(record.title, 120) || existing?.title,
      weight: existing ? Math.max(existingWeight, incomingWeight) : incomingWeight,
      source:
        existing?.source === "home"
          ? "home"
          : record.source === "home"
          ? "home"
          : existing?.source === "promotion"
          ? "promotion"
          : record.source === "promotion"
          ? "promotion"
          : record.source === "scene" ||
              record.source === "ai" ||
              record.source === "manual"
            ? record.source
            : existing?.source || "manual",
      updatedAt: Math.max(
        normalizeTimestamp(record.updatedAt, 0),
        normalizeTimestamp(existing?.updatedAt, 0),
        1,
      ),
    });
    const next = byKey.get(key);
    if (next?.sceneId) sceneKeyIndex.set(next.sceneId, key);
    if (next?.locationKey) locationKeyIndex.set(next.locationKey, key);
  }
  const normalized = [...byKey.values()].slice(0, MAX_ACTIVITY_LOCATIONS);
  const total = normalized.reduce((sum, item) => sum + normalizeActivityWeight(item.weight, 1), 0) || 1;
  const scaled = normalized.map((item, index) => {
    const rawWeight = (normalizeActivityWeight(item.weight, 1) / total) * 1000;
    const floorWeight = Math.max(1, Math.floor(rawWeight));
    return {
      item,
      index,
      weight: floorWeight,
      remainder: rawWeight - Math.floor(rawWeight),
    };
  });
  let sum = scaled.reduce((current, item) => current + item.weight, 0);
  if (sum < 1000 && scaled.length) {
    const byRemainder = [...scaled].sort(
      (left, right) => right.remainder - left.remainder || left.index - right.index,
    );
    for (let remaining = 1000 - sum, index = 0; remaining > 0; remaining -= 1, index += 1) {
      byRemainder[index % byRemainder.length].weight += 1;
    }
  } else if (sum > 1000) {
    const bySmallRemainder = [...scaled].sort(
      (left, right) => left.remainder - right.remainder || right.index - left.index,
    );
    for (let remaining = sum - 1000; remaining > 0; remaining -= 1) {
      const target = bySmallRemainder.find((item) => item.weight > 1);
      if (!target) break;
      target.weight -= 1;
    }
  }
  return scaled.map(({ item, weight }) => ({
    ...item,
    weight,
  }));
}

export function createSceneActivityLocation(
  scene: SceneSnapshot | null | undefined,
  source: WorldCharacterActivityLocation["source"] = "scene",
): WorldCharacterActivityLocation | null {
  if (!scene?.id && !scene?.locationKey) return null;
  return {
    sceneId: scene.id || null,
    locationKey: scene.locationKey || null,
    title: scene.title || scene.locationKey || "当前地点",
    weight: 100,
    source,
    updatedAt: Date.now(),
  };
}

export function upsertCharacterActivityLocation(
  character: WorldCharacterState,
  location: WorldCharacterActivityLocation | null | undefined,
): WorldCharacterState {
  if (!location) return character;
  return {
    ...character,
    activityLocations: normalizeActivityLocations([location], character.activityLocations),
    updatedAt: Date.now(),
  };
}

export function getCharacterMobilityMode(character: WorldCharacterState): WorldCharacterMobilityMode {
  if (character.mobilityMode === "following" || character.companion) return "following";
  if (character.mobilityMode === "fixed" || character.autoMove === false) return "fixed";
  return character.mobilityMode || "mobile";
}

export function characterCanAppearInSceneByDossier(
  character: WorldCharacterState,
  scene: Pick<SceneSnapshot, "id" | "locationKey">,
) {
  const locations = normalizeActivityLocations(character.activityLocations, []);
  if (!locations.length) return true;
  return locations.some(
    (location) =>
      Boolean(location.sceneId && scene.id && location.sceneId === scene.id) ||
      Boolean(location.locationKey && scene.locationKey && location.locationKey === scene.locationKey),
  );
}

export function rollCharacterPresentByActivityLocation(
  character: WorldCharacterState,
  scene: Pick<SceneSnapshot, "id" | "locationKey">,
  moveTick?: number,
) {
  const locations = normalizeActivityLocations(character.activityLocations, []);
  if (!locations.length) return null;
  const total = locations.reduce((sum, item) => sum + normalizeActivityWeight(item.weight, 1), 0) || 1;
  const matched = locations.filter(
    (location) =>
      Boolean(location.sceneId && scene.id && location.sceneId === scene.id) ||
      Boolean(location.locationKey && scene.locationKey && location.locationKey === scene.locationKey),
  );
  if (!matched.length) return "away" as const;
  const weight = matched.reduce((sum, item) => sum + normalizeActivityWeight(item.weight, 1), 0);
  const threshold = Math.max(8, Math.min(92, Math.round((weight / total) * 100)));
  const rollSeed = Number.isFinite(moveTick) ? `:${Math.floor(Number(moveTick))}` : "";
  const roll = Number.parseInt(stableHash(`${scene.id}:${scene.locationKey}:${character.id}:activity${rollSeed}`).slice(0, 6), 36) % 100;
  return roll < threshold ? ("present" as const) : ("nearby" as const);
}

export function getSelectedCharacterArtReference(
  character: WorldCharacterState | null | undefined,
) {
  const profile = normalizeCharacterArtProfile(character?.artProfile);
  const references = profile?.references || [];
  const candidateIds = [profile?.confirmedReference?.id, profile?.selectedReferenceId];
  let brokenFallback: WorldCharacterArtReference | null = null;
  for (const id of candidateIds) {
    if (!id) continue;
    const match = references.find((reference) => reference.id === id);
    if (!match) continue;
    if (!isLikelyBrokenCutoutMeta(match.cutoutMeta)) return match;
    if (!brokenFallback) brokenFallback = match;
  }
  const healthy = references.find((reference) => !isLikelyBrokenCutoutMeta(reference.cutoutMeta));
  return healthy || brokenFallback || references[0] || null;
}

export function getSelectedCharacterPortraitVariants(
  character: WorldCharacterState | null | undefined,
): ScenarioCharacterPortraitVariant[] {
  const reference = getSelectedCharacterArtReference(character);
  const variants = (reference?.portraitVariants || [])
    .filter((variant) => Boolean(variant.image || variant.cutoutImage));
  if (!reference?.image && !reference?.cutoutImage) return variants;
  const calmId = `portrait_reference_${reference.id}_calm`;
  if (variants.some((variant) => variant.id === calmId)) return variants;
  return [{
    id: calmId,
    label: "平静",
    mood: "平静",
    image: reference.image || reference.cutoutImage || "",
    cutoutImage: reference.cutoutImage,
    cutoutMeta: reference.cutoutMeta,
    prompt: reference.prompt,
    note: "当前人设图",
    sourceReferenceImageId: reference.id,
    stateKey: "平静",
    variantRole: "state",
    createdAt: reference.createdAt,
  }, ...variants];
}

export function getActiveCharacterPortraitVariant(
  character: WorldCharacterState | null | undefined,
) {
  const variants = getSelectedCharacterPortraitVariants(character);
  const activeId = cleanText(character?.activePortraitVariantId, 160);
  const activeMood = cleanText(character?.activePortraitMood, 80).toLowerCase();
  const canonicalMood = normalizeCharacterPortraitMood(activeMood);
  return (
    variants.find((variant) => variant.id === activeId) ||
    (canonicalMood
      ? variants.find((variant) =>
          [variant.mood, variant.label].some((value) => normalizeCharacterPortraitMood(value) === canonicalMood),
        )
      : null) ||
    variants.find((variant) =>
      Boolean(
        activeMood &&
          [variant.mood, variant.label]
            .map((value) => cleanText(value, 80).toLowerCase())
            .some((value) => value === activeMood),
      ),
    ) ||
    variants.find((variant) =>
      [variant.mood, variant.label].some((value) => normalizeCharacterPortraitMood(value) === "平静"),
    ) ||
    variants[0] ||
    null
  );
}

export function mergeSceneEventPortraitState(
  current: { portraitVariantId?: string; portraitMood?: string } | undefined,
  patch: { portraitVariantId?: string; portraitMood?: string } | undefined,
) {
  return {
    portraitVariantId:
      patch?.portraitVariantId || (patch?.portraitMood ? undefined : current?.portraitVariantId),
    portraitMood: patch?.portraitMood || current?.portraitMood,
  };
}

export function resolveSceneEventParticipantPortraitStates(
  participants: SceneEventParticipant[],
  beats: SceneEventBeat[],
) {
  const stateByParticipantId = new Map<
    string,
    { portraitVariantId?: string; portraitMood?: string }
  >(
    participants.map((participant) => [
      participant.id,
      {
        portraitVariantId: participant.portraitVariantId,
        portraitMood: participant.portraitMood,
      },
    ]),
  );
  const mergeState = (
    participantId: string | undefined,
    patch: { portraitVariantId?: string; portraitMood?: string } | undefined,
  ) => {
    if (!participantId || !patch) return;
    const current = stateByParticipantId.get(participantId) || {};
    stateByParticipantId.set(participantId, mergeSceneEventPortraitState(current, patch));
  };

  beats.forEach((beat) => {
    Object.entries(beat.participantPortraits || {}).forEach(([participantId, portrait]) => {
      mergeState(participantId, portrait);
    });
    (beat.stageDirections || []).forEach((direction) => {
      mergeState(direction.participantId, direction);
    });
    mergeState(beat.speakerId || beat.actorId, {
      portraitVariantId: beat.portraitVariantId,
      portraitMood: beat.portraitMood,
    });
  });

  return participants.map((participant) => {
    const state = stateByParticipantId.get(participant.id);
    return state
      ? {
          ...participant,
          portraitVariantId: state.portraitVariantId,
          portraitMood: state.portraitMood,
        }
      : participant;
  });
}

export function getCharacterAvatarImage(character: WorldCharacterState | null | undefined) {
  const reference = getSelectedCharacterArtReference(character);
  const variant = getActiveCharacterPortraitVariant(character);
  return getCharacterReferenceDisplayImage(variant) || getCharacterReferenceDisplayImage(reference);
}

export function getCharacterReferenceDisplayImage(
  reference: Pick<ScenarioCharacterReferenceImage, "image" | "cutoutImage"> | null | undefined,
) {
  return reference?.cutoutImage || reference?.image || "";
}

export function buildScenarioProfileFromCharacterDossier(params: {
  character: WorldCharacterState;
  baseProfile?: ScenarioCharacterProfile;
  worldExtensions?: WorldExtensions;
}): ScenarioCharacterProfile {
  const { character, baseProfile, worldExtensions } = params;
  const artProfile = normalizeCharacterArtProfile(character.artProfile);
  const selectedReference = getSelectedCharacterArtReference(character);
  const referenceImages: ScenarioCharacterReferenceImage[] = (selectedReference ? [selectedReference] : [])
    .filter((reference) => Boolean(reference.image || reference.cutoutImage))
    .map((reference) => ({
      id: reference.id,
      image: reference.image || reference.cutoutImage || "",
      cutoutImage: reference.cutoutImage,
      cutoutMeta: reference.cutoutMeta,
      prompt: reference.prompt,
      note: reference.note || reference.label,
      usage: "identity",
      createdAt: reference.createdAt,
    }));
  const styleReferences = worldExtensions?.characterArtStyle?.referenceImages || [];
  return {
    id: character.profileId || baseProfile?.id || character.id,
    name: character.name || baseProfile?.name || character.id,
    aliases: character.aliases || baseProfile?.aliases,
    age: character.age || baseProfile?.age,
    gender: character.gender || baseProfile?.gender,
    heightCm: normalizeWorldCharacterHeightCm(
      character.heightCm,
      baseProfile?.heightCm ?? baseProfile?.portraitStageSettings?.heightCm,
    ),
    identity: character.identity || baseProfile?.identity,
    role: character.identity || character.role || baseProfile?.role,
    description: [baseProfile?.description, character.memory, character.dossierNotes]
      .filter(Boolean)
      .join("\n")
      .slice(0, 1400),
    characterSetting: character.characterSetting || baseProfile?.characterSetting || undefined,
    appearance: [
      character.appearance,
      character.visualPrompt,
      artProfile?.visualPrompt,
      baseProfile?.appearance,
    ]
      .filter(Boolean)
      .join("\n"),
    personality: character.personality || baseProfile?.personality,
    speakingStyle: [
      character.speakingStyle || baseProfile?.speakingStyle,
      character.speechExamples?.length ? `说话例句：${character.speechExamples.join(" / ")}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    speechExamples: character.speechExamples || baseProfile?.speechExamples,
    currentStateLabel: character.currentStateLabel || baseProfile?.currentStateLabel,
    dossierNotes: character.dossierNotes || baseProfile?.dossierNotes,
    presenceRules: baseProfile?.presenceRules,
    appearanceRules: [
      worldExtensions?.characterArtStyle?.prompt
        ? `全局画风：${worldExtensions.characterArtStyle.prompt}`
        : "",
      "保持角色身份、外貌、服装核心设定一致；允许动作、姿态、表情明显变化，以表现当前情绪或行为。",
      baseProfile?.appearanceRules,
    ]
      .filter(Boolean)
      .join("\n"),
    referenceImages: [...referenceImages, ...styleReferences].slice(0, 12),
    portraitVariants: getSelectedCharacterPortraitVariants(character),
    mobilityMode: character.mobilityMode || baseProfile?.mobilityMode,
    activityLocations: character.activityLocations || baseProfile?.activityLocations,
    importance: character.importance || baseProfile?.importance,
  };
}

export function migrateCharacterDossierFromRuntimeSources(params: {
  character: WorldCharacterState;
  scenario?: Scenario | null;
  hotspot?: SceneHotspot | null;
  worldExtensions?: WorldExtensions;
}) {
  const { character, scenario, hotspot, worldExtensions } = params;
  const profile =
    scenario?.characterProfiles?.find(
      (item) =>
        item.id === character.profileId ||
        item.id === character.id ||
        item.name?.trim().toLowerCase() === character.name?.trim().toLowerCase(),
    ) || undefined;
  const now = Date.now();
  const references: WorldCharacterArtReference[] = [];
  for (const [index, image] of (profile?.referenceImages || []).entries()) {
    const reference = referenceFromScenarioImage(image, index);
    if (reference) references.push(reference);
  }
  const existingProfile = normalizeCharacterArtProfile(character.artProfile);
  if (existingProfile?.references?.length) references.push(...existingProfile.references);
  const profileVariants = (profile?.portraitVariants || [])
    .map(normalizeVariant)
    .filter((item): item is ScenarioCharacterPortraitVariant => Boolean(item));
  const fallbackReference: WorldCharacterArtReference | null =
    references[0] ||
    (profileVariants[0]
      ? {
          id: `migrated_ref_${character.id}`,
          label: "默认人设",
          image: profileVariants[0]?.image || "",
          cutoutImage: profileVariants[0]?.cutoutImage,
          note: "从旧立绘库迁移的默认参考",
          createdAt: now,
          portraitVariants: [],
        }
      : null);
  const mergedReferences = normalizeCharacterArtProfile(
    {
      ...existingProfile,
      references: fallbackReference ? [fallbackReference, ...references] : references,
    },
  )?.references || [];
  const selectedId =
    existingProfile?.confirmedReference?.id ||
    profile?.artProfile?.confirmedReference?.id ||
    profile?.artProfile?.selectedReferenceId ||
    existingProfile?.selectedReferenceId ||
    mergedReferences.find((ref) => !isLikelyBrokenCutoutMeta(ref.cutoutMeta))?.id ||
    mergedReferences[0]?.id;
  const nextReferences = mergedReferences.map((reference) => {
    if (reference.id !== selectedId) return reference;
    const seenVariants = new Set<string>();
    const matchingProfileVariants = filterPortraitVariantsForSelectedReference(
      profileVariants,
      reference.id,
    );
    const portraitVariants = [
      ...(reference.portraitVariants || []),
      ...matchingProfileVariants,
    ]
      .filter((variant) => {
        const key = variant.id || variant.image;
        if (!key || seenVariants.has(key)) return false;
        seenVariants.add(key);
        return true;
      })
      .slice(0, MAX_REFERENCE_VARIANTS);
    return { ...reference, portraitVariants };
  });
  const hotspotSourceLocationKey =
    hotspot && "sourceLocationKey" in hotspot
      ? cleanText((hotspot as SceneHotspot & { sourceLocationKey?: unknown }).sourceLocationKey, 160)
      : "";
  const activityFallback: WorldCharacterActivityLocation[] = [
    character.homeSceneId || character.homeLocationKey
      ? {
          sceneId: character.homeSceneId || null,
          locationKey: character.homeLocationKey || null,
          title: "常驻地点",
          weight: 100,
          source: "home" as const,
          updatedAt: now,
        }
      : null,
    hotspot?.sourceSceneId || hotspotSourceLocationKey
      ? {
          sceneId: hotspot.sourceSceneId || null,
          locationKey: hotspotSourceLocationKey || null,
          title: hotspot.label || "出现地点",
          weight: 100,
          source: "scene" as const,
          updatedAt: now,
        }
      : null,
  ].filter(Boolean) as WorldCharacterActivityLocation[];
  return {
    ...character,
    heightCm: normalizeWorldCharacterHeightCm(
      character.heightCm,
      profile?.heightCm ??
        profile?.portraitStageSettings?.heightCm ??
        worldExtensions?.portraitStageSettingsByCharacterKey?.[character.id]?.heightCm ??
        worldExtensions?.portraitStageSettingsByCharacterKey?.[character.profileId || ""]?.heightCm ??
        worldExtensions?.portraitStageSettingsByCharacterKey?.[character.name]?.heightCm,
    ),
    profileId: character.profileId ?? profile?.id ?? null,
    role: character.role || profile?.role,
    identity: character.identity || profile?.role,
    characterSetting: character.characterSetting || profile?.characterSetting,
    personality: character.personality || profile?.personality,
    speakingStyle: character.speakingStyle || profile?.speakingStyle,
    appearance: character.appearance || profile?.appearance,
    visualPrompt: character.visualPrompt || profile?.appearanceRules,
    activityLocations: normalizeActivityLocations(character.activityLocations, activityFallback),
    mobilityMode: getCharacterMobilityMode(character),
    artProfile: normalizeCharacterArtProfile(
      {
        visualPrompt: character.artProfile?.visualPrompt || character.visualPrompt || profile?.appearanceRules,
        selectedReferenceId: selectedId,
        references: nextReferences,
        updatedAt: now,
      },
      character.artProfile,
    ),
  } satisfies WorldCharacterState;
}
