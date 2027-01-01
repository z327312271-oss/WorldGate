import type {
  Scenario,
  ScenarioCharacterPortraitVariant,
  ScenarioCharacterProfile,
  SceneHotspot,
  WorldCharacterArtReference,
  WorldCharacterState,
  WorldPortraitStageSettings,
} from "../types/game";
import { createInitialCharacterStatusValues } from "./statusPanel";
import { CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET } from "../../shared/characterPortraitLibrary";

const NAVIGATION_HOTSPOT_TYPES = new Set(["entrance", "return"]);
const NAVIGATION_LABEL_PATTERN = /^(前往|进入|返回|去往|通往|离开|回到|go to|enter|return to|back to)\s*[:：]?\s*/i;

export const DEFAULT_WORLD_CHARACTER_HEIGHT_CM = 170;
export const WORLD_CHARACTER_HEIGHT_MIN_CM = 100;
export const WORLD_CHARACTER_HEIGHT_MAX_CM = 240;

export function isLikelyBrokenCutoutMeta(meta: unknown): boolean {
  if (!meta || typeof meta !== "object") return false;
  const record = meta as Record<string, unknown>;
  const subjectCoverage = Number(record.subjectCoverage);
  if (Number.isFinite(subjectCoverage) && subjectCoverage > 0 && subjectCoverage < 0.12) {
    return true;
  }
  const cleanup = record.cleanup as Record<string, unknown> | undefined;
  if (cleanup && typeof cleanup === "object") {
    const keptArea = Number(cleanup.keptArea);
    const removedArea = Number(cleanup.removedArea);
    const components = Number(cleanup.components);
    if (
      Number.isFinite(components) &&
      components >= 500 &&
      Number.isFinite(keptArea) &&
      Number.isFinite(removedArea) &&
      removedArea > keptArea
    ) {
      return true;
    }
  }
  return false;
}

export function getSelectedScenarioCharacterReference(
  profile: ScenarioCharacterProfile | undefined,
  character?: Pick<WorldCharacterState, "artProfile" | "activePortraitVariantId"> | null,
  preferredReferenceId?: string,
) {
  const artReferences = (character?.artProfile?.references || []).filter((item) =>
    Boolean(item.cutoutImage || item.image),
  );
  const profileReferences = (profile?.referenceImages || []).filter((item) =>
    Boolean(item.cutoutImage || item.image),
  );
  const allCandidates = [...artReferences, ...profileReferences];

  // Collect broken cutout IDs and URLs across BOTH character & scenario profile so that
  // even if a legacy localStorage copy stripped `cutoutMeta`, the scenario profile's
  // `cutoutMeta` (e.g. subjectCoverage < 12%) still marks that broken cutout unusable.
  const brokenIds = new Set<string>();
  const brokenCutoutUrls = new Set<string>();
  for (const item of allCandidates) {
    if (isLikelyBrokenCutoutMeta(item.cutoutMeta)) {
      if (item.id) brokenIds.add(item.id);
      if (item.cutoutImage) brokenCutoutUrls.add(item.cutoutImage);
    }
  }
  const isBrokenCandidate = (item: (typeof allCandidates)[number] | null | undefined) => {
    if (!item) return false;
    if (isLikelyBrokenCutoutMeta(item.cutoutMeta)) return true;
    if (item.id && brokenIds.has(item.id)) return true;
    if (item.cutoutImage && brokenCutoutUrls.has(item.cutoutImage)) return true;
    return false;
  };

  const findById = (id: string | undefined) => {
    if (!id) return null;
    return (
      artReferences.find((item) => item.id === id) ||
      profileReferences.find((item) => item.id === id) ||
      null
    );
  };

  const activeVariantRefId = (() => {
    const activeId = String(character?.activePortraitVariantId || "").trim();
    if (!activeId) return undefined;
    const calmMatch = activeId.match(/^portrait_reference_(.+)_calm$/);
    if (calmMatch) return calmMatch[1];
    for (const ref of artReferences) {
      if ((ref.portraitVariants || []).some((v) => v.id === activeId)) {
        const hit = (ref.portraitVariants || []).find((v) => v.id === activeId);
        return hit?.sourceReferenceImageId || ref.id;
      }
    }
    const profileHit = (profile?.portraitVariants || []).find((v) => v.id === activeId);
    return profileHit?.sourceReferenceImageId;
  })();

  // Priority: explicit preferredId -> confirmed reference (character or profile) ->
  // active portrait variant's reference -> profile/character selectedReferenceId.
  // Any broken cutout candidate is automatically bypassed when a healthy alternative exists.
  const orderedIds: Array<string | undefined> = [
    preferredReferenceId,
    character?.artProfile?.confirmedReference?.id,
    profile?.artProfile?.confirmedReference?.id,
    activeVariantRefId,
  ];
  const charSelectedId = character?.artProfile?.selectedReferenceId;
  const profileSelectedId = profile?.artProfile?.selectedReferenceId;
  const firstRefId = profileReferences[0]?.id || artReferences[0]?.id;
  if (
    profileSelectedId &&
    charSelectedId &&
    charSelectedId === firstRefId &&
    charSelectedId !== profileSelectedId &&
    !character?.artProfile?.confirmedReference?.id
  ) {
    orderedIds.push(profileSelectedId, charSelectedId);
  } else {
    orderedIds.push(charSelectedId, profileSelectedId);
  }

  let brokenFallback: (typeof allCandidates)[number] | null = null;
  for (const id of orderedIds) {
    const match = findById(id);
    if (!match) continue;
    if (!isBrokenCandidate(match)) return match;
    if (!brokenFallback) brokenFallback = match;
  }

  const healthyFallback = allCandidates.find((item) => !isBrokenCandidate(item));
  return healthyFallback || brokenFallback || allCandidates[0] || null;
}

/**
 * Detects a stale or poisoned `followPortrait` cached on a world character — e.g.
 * pointing to a broken cutout (`subjectCoverage < 12%`), pointing to an unselected
 * reference image, or pairing a selected reference ID with an unselected reference's URL.
 */
export function isStaleOrBrokenFollowPortrait(
  followPortrait: WorldCharacterState["followPortrait"] | null | undefined,
  profile: ScenarioCharacterProfile | undefined,
  character?: Pick<WorldCharacterState, "artProfile" | "activePortraitVariantId"> | null,
): boolean {
  const src = String(followPortrait?.src || "").trim();
  if (!src) return true;
  const selectedRef = getSelectedScenarioCharacterReference(profile, character);
  const allRefs = [
    ...(character?.artProfile?.references || []),
    ...(profile?.referenceImages || []),
  ];
  for (const ref of allRefs) {
    const matchesRefUrl = ref.cutoutImage === src || ref.image === src;
    if (!matchesRefUrl) continue;
    if (isLikelyBrokenCutoutMeta(ref.cutoutMeta)) return true;
    if (selectedRef?.id && ref.id && ref.id !== selectedRef.id) return true;
  }
  if (
    followPortrait?.portraitId &&
    selectedRef?.id &&
    followPortrait.portraitId === selectedRef.id
  ) {
    const expectedUrls = [selectedRef.cutoutImage, selectedRef.image].filter(Boolean);
    if (expectedUrls.length > 0 && !expectedUrls.includes(src)) {
      return true;
    }
  }
  return false;
}

export function filterPortraitVariantsForSelectedReference(
  variants: readonly ScenarioCharacterPortraitVariant[] | undefined,
  selectedReferenceId?: string,
): ScenarioCharacterPortraitVariant[] {
  const valid = (variants || []).filter((variant) => Boolean(variant.cutoutImage || variant.image));
  if (!selectedReferenceId) return valid;
  const scoped = valid.filter((variant) => {
    if (variant.sourceReferenceImageId) {
      return variant.sourceReferenceImageId === selectedReferenceId;
    }
    const calmRefMatch = variant.id.match(/^portrait_reference_(.+)_calm$/);
    if (calmRefMatch) {
      return calmRefMatch[1] === selectedReferenceId;
    }
    return true;
  });
  return scoped.length > 0 ? scoped : valid;
}

export function getScenarioCharacterReferenceCalmPortrait(
  profile: ScenarioCharacterProfile | undefined,
  referenceId?: string,
  character?: Pick<WorldCharacterState, "artProfile"> | null,
): ScenarioCharacterPortraitVariant | null {
  const reference = getSelectedScenarioCharacterReference(profile, character, referenceId);
  const image = reference?.image || reference?.cutoutImage;
  if (!reference || !image) return null;
  return {
    id: `portrait_reference_${reference.id}_calm`,
    label: "平静",
    mood: "平静",
    image,
    cutoutImage: reference.cutoutImage,
    cutoutMeta: reference.cutoutMeta,
    prompt: reference.prompt,
    note: "当前人设图",
    sourceReferenceImageId: reference.id,
    stateKey: "平静",
    variantRole: "state",
    createdAt: reference.createdAt,
  };
}

export function normalizeWorldCharacterHeightCm(
  value: unknown,
  fallback = DEFAULT_WORLD_CHARACTER_HEIGHT_CM,
) {
  const number = Number(value);
  const fallbackNumber = Number.isFinite(Number(fallback))
    ? Number(fallback)
    : DEFAULT_WORLD_CHARACTER_HEIGHT_CM;
  return Math.round(
    Math.max(
      WORLD_CHARACTER_HEIGHT_MIN_CM,
      Math.min(WORLD_CHARACTER_HEIGHT_MAX_CM, Number.isFinite(number) ? number : fallbackNumber),
    ),
  );
}

export function getWorldCharacterHeightScale(value: unknown) {
  return Math.max(
    0.58,
    Math.min(1.45, normalizeWorldCharacterHeightCm(value) / DEFAULT_WORLD_CHARACTER_HEIGHT_CM),
  );
}

export function createWorldCharacterId(name: string) {
  const normalized = String(name || "character").trim().toLowerCase();
  let hash = 0;
  for (let index = 0; index < normalized.length; index += 1) {
    hash = (hash * 31 + normalized.charCodeAt(index)) | 0;
  }
  return `char_${Math.abs(hash).toString(36) || "0"}`;
}

function cleanText(value: unknown, maxLength = 2000) {
  return String(value || "").trim().slice(0, maxLength);
}

function normalizeWorldCharacterIdentityName(value: unknown) {
  return cleanText(value, 80).toLocaleLowerCase().replace(/[\s\u3000]+/g, "");
}

function sameWorldCharacterIdentity(
  leftKey: string,
  left: WorldCharacterState,
  rightKey: string,
  right: WorldCharacterState,
) {
  const leftIds = new Set([leftKey, left.id, left.profileId].filter(Boolean));
  if ([rightKey, right.id, right.profileId].some((id) => id && leftIds.has(id))) return true;
  const leftName = normalizeWorldCharacterIdentityName(left.name);
  return Boolean(leftName && leftName === normalizeWorldCharacterIdentityName(right.name));
}

/** Collapse legacy/profile/runtime keys that identify the same person into the first existing key. */
export function coalesceWorldCharacterIdentities(
  worldCharacters: Record<string, WorldCharacterState>,
) {
  const next: Record<string, WorldCharacterState> = {};
  for (const [key, character] of Object.entries(worldCharacters || {})) {
    const existingEntry = Object.entries(next).find(([existingKey, existing]) =>
      sameWorldCharacterIdentity(existingKey, existing, key, character),
    );
    if (!existingEntry) {
      next[key] = character;
      continue;
    }
    const [existingKey, existing] = existingEntry;
    const newer = (character.updatedAt || 0) >= (existing.updatedAt || 0) ? character : existing;
    const older = newer === character ? existing : character;
    next[existingKey] = {
      ...older,
      ...newer,
      id: existing.id || existingKey,
      profileId: existing.profileId || character.profileId || newer.profileId,
      name: existing.name || character.name,
    };
  }
  return next;
}

export function normalizeWorldCharacterStateLabel(
  value: unknown,
  characterName: unknown,
  fallback = "",
) {
  const label = cleanText(value, 120);
  const name = cleanText(characterName, 80);
  if (!label) return cleanText(fallback, 120);
  if (!name || !label.startsWith(name)) return label;
  const suffix = label.slice(name.length);
  if (!/^[\s:：,，·—-]+/.test(suffix)) return label;
  return cleanText(suffix.replace(/^[\s:：,，·—-]+/, ""), 120) || cleanText(fallback, 120);
}

function normalizeSpeechExamples(value: unknown) {
  if (Array.isArray(value)) {
    return value
      .map((item) => cleanText(item, 220))
      .filter(Boolean)
      .slice(0, 12);
  }
  return String(value || "")
    .split(/\r?\n/)
    .map((item) => cleanText(item, 220))
    .filter(Boolean)
    .slice(0, 12);
}

function portraitVariantsForReference(
  profile: ScenarioCharacterProfile,
  referenceId: string,
): ScenarioCharacterPortraitVariant[] {
  const firstReferenceId = profile.referenceImages?.[0]?.id || "default_reference";
  const calm = getScenarioCharacterReferenceCalmPortrait(profile, referenceId);
  const variants = (profile.portraitVariants || [])
    .filter((variant) => {
      // Older exports can already contain the synthetic calm state, sometimes more than once.
      // Keep other artwork even if a legacy editor reused that id.
      if (calm && variant.id === calm.id && variant.image === calm.image &&
          variant.cutoutImage === calm.cutoutImage) return false;
      if (!variant.image && !variant.cutoutImage) return false;
      if (variant.sourceReferenceImageId) return variant.sourceReferenceImageId === referenceId;
      return referenceId === firstReferenceId;
    })
    .map((variant) => ({ ...variant, sourceReferenceImageId: variant.sourceReferenceImageId || referenceId }))
    .slice(0, CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET);
  return calm ? [calm, ...variants] : variants;
}

function createArtReferencesFromProfile(
  profile: ScenarioCharacterProfile,
  now: number,
): WorldCharacterArtReference[] {
  const references = (profile.referenceImages || [])
    .filter((reference) => Boolean(reference.image || reference.cutoutImage))
    .map((reference, index) => ({
      id: reference.id || `profile_ref_${index + 1}`,
      label: reference.note || (index === 0 ? "默认人设参考" : `人设参考 ${index + 1}`),
      image: reference.image || reference.cutoutImage || "",
      cutoutImage: reference.cutoutImage,
      cutoutMeta: reference.cutoutMeta,
      prompt: reference.prompt || profile.visualPrompt || profile.appearance || profile.appearanceRules || "",
      note: reference.note,
      createdAt: reference.createdAt || now,
      portraitVariants: portraitVariantsForReference(profile, reference.id || `profile_ref_${index + 1}`),
    }));

  if (references.length > 0) return references;
  const legacyPortraits = (profile.portraitVariants || [])
    .filter((variant) => Boolean(variant.image || variant.cutoutImage))
    .slice(0, CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET);
  if (!legacyPortraits.length) return [];
  return [
    {
      id: "default_reference",
      label: "默认人设参考",
      image: legacyPortraits[0].image || legacyPortraits[0].cutoutImage || "",
      prompt: profile.visualPrompt || profile.appearance || profile.appearanceRules || "",
      note: "由旧立绘差分自动整理。",
      createdAt: now,
      portraitVariants: legacyPortraits.map((variant) => ({
        ...variant,
        sourceReferenceImageId: variant.sourceReferenceImageId || "default_reference",
      })),
    },
  ];
}

function hasOwnField(record: object, key: string) {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function mergeProfileArtReferences(
  profile: ScenarioCharacterProfile,
  derivedReferences: WorldCharacterArtReference[],
) {
  const existingReferences = profile.artProfile?.references || [];
  const hasReferenceImages = hasOwnField(profile, "referenceImages");
  const hasPortraitVariants = hasOwnField(profile, "portraitVariants");

  if (hasReferenceImages && derivedReferences.length === 0) return [];
  if (!hasReferenceImages && !hasPortraitVariants && existingReferences.length > 0) {
    return existingReferences;
  }
  if (!existingReferences.length) return derivedReferences;

  const existingById = new Map(existingReferences.map((reference) => [reference.id, reference]));
  return derivedReferences.map((reference) => {
    const existing = existingById.get(reference.id);
    return {
      ...(existing || {}),
      ...reference,
      label: reference.label || existing?.label,
      portraitVariants: hasPortraitVariants
        ? reference.portraitVariants || []
        : existing?.portraitVariants || reference.portraitVariants || [],
    };
  });
}

export function scenarioProfileArtReferences(profile: ScenarioCharacterProfile, now: number) {
  return mergeProfileArtReferences(profile, createArtReferencesFromProfile(profile, now));
}

export function scenarioCharacterProfileToWorldCharacter(
  profile: ScenarioCharacterProfile,
  options: {
    sceneId?: string | null;
    locationKey?: string | null;
    presence?: WorldCharacterState["presence"];
    mobilityMode?: WorldCharacterState["mobilityMode"];
    now?: number;
    scenario?: Scenario | null;
  } = {},
): WorldCharacterState | null {
  const name = cleanText(profile.name, 80);
  if (!name) return null;
  const now = options.now || Date.now();
  const id = createWorldCharacterId(name);
  const references = scenarioProfileArtReferences(profile, now);
  const selectedReferenceId =
    profile.artProfile?.selectedReferenceId ||
    references.find((reference) => reference.id === profile.referenceImages?.[0]?.id)?.id ||
    references[0]?.id;
  const mobilityMode = options.mobilityMode || profile.mobilityMode || "mobile";
  const isFollowing = mobilityMode === "following";
  const currentSceneId = options.sceneId || null;
  const currentLocationKey = options.locationKey || null;
  const activityLocations =
    profile.activityLocations && profile.activityLocations.length > 0
      ? profile.activityLocations
      : currentSceneId || currentLocationKey
        ? [
            {
              sceneId: currentSceneId,
              locationKey: currentLocationKey,
              title: currentLocationKey || currentSceneId || "开局场景",
              weight: 100,
              source: "home" as const,
              updatedAt: now,
            },
          ]
        : [];
  return {
    id,
    name,
    profileId: profile.id || id,
    aliases: profile.aliases,
    age: profile.age,
    gender: profile.gender,
    heightCm: normalizeWorldCharacterHeightCm(
      profile.heightCm ?? profile.portraitStageSettings?.heightCm,
    ),
    identity: profile.identity || profile.role,
    role: profile.role,
    description: profile.description,
    characterSetting: profile.characterSetting,
    personality: profile.personality,
    speakingStyle: profile.speakingStyle,
    speechExamples: normalizeSpeechExamples(profile.speechExamples),
    appearance: profile.appearance,
    visualPrompt: profile.visualPrompt || profile.appearanceRules || profile.appearance,
    memory: profile.description,
    statusValues: options.scenario
      ? createInitialCharacterStatusValues(options.scenario, profile.statusValues)
      : profile.statusValues,
    currentSceneId,
    currentLocationKey,
    presence: options.presence || (currentSceneId || currentLocationKey ? "present" : "unknown"),
    homeSceneId: currentSceneId,
    homeLocationKey: currentLocationKey,
    activityTags: [],
    activityLocations,
    mobilityMode,
    appearanceFrequency: mobilityMode === "fixed" || isFollowing ? "common" : "occasional",
    importance: profile.importance || "preset",
    promoted: profile.importance === "promoted",
    currentStateLabel: profile.currentStateLabel || (currentSceneId || currentLocationKey ? "在场" : ""),
    routineProfile: profile.routineProfile,
    autoMove: mobilityMode === "mobile",
    companion: isFollowing,
    dossierNotes: profile.dossierNotes || profile.presenceRules,
    notes: [profile.presenceRules, profile.appearanceRules].filter(Boolean) as string[],
    artProfile: {
      ...(profile.artProfile || {}),
      visualPrompt:
        profile.artProfile?.visualPrompt ||
        profile.visualPrompt ||
        profile.appearanceRules ||
        profile.appearance,
      selectedReferenceId,
      references,
      updatedAt: now,
    },
    source: "world_card",
    updatedAt: now,
  };
}

export function registerScenarioCharacterProfiles(params: {
  scenario?: Scenario | null;
  currentCharacters?: Record<string, WorldCharacterState> | null;
  sceneId?: string | null;
  locationKey?: string | null;
  presentProfileIds?: string[];
  fixedProfileIds?: string[];
  now?: number;
}) {
  const profiles = params.scenario?.characterProfiles || [];
  if (!profiles.length) return params.currentCharacters || {};
  const now = params.now || Date.now();
  const presentIds = new Set((params.presentProfileIds || []).filter(Boolean));
  const fixedIds = new Set((params.fixedProfileIds || []).filter(Boolean));
  const next = coalesceWorldCharacterIdentities(params.currentCharacters || {});
  for (const profile of profiles) {
    const profileMobilityMode = fixedIds.has(profile.id) ? "fixed" : profile.mobilityMode || "mobile";
    const shouldPlaceAtCurrentScene =
      presentIds.has(profile.id) || fixedIds.has(profile.id) || profileMobilityMode === "following";
    const template = scenarioCharacterProfileToWorldCharacter(profile, {
      sceneId: shouldPlaceAtCurrentScene ? params.sceneId : null,
      locationKey: shouldPlaceAtCurrentScene ? params.locationKey : null,
      presence: shouldPlaceAtCurrentScene ? "present" : "unknown",
      mobilityMode: profileMobilityMode,
      now,
      scenario: params.scenario,
    });
    if (!template) continue;
    const existingEntry = Object.entries(next).find(([key, character]) =>
      sameWorldCharacterIdentity(key, character, template.id, template),
    );
    const worldCharacterKey = existingEntry?.[0] || template.id;
    const existing = existingEntry?.[1];
    next[worldCharacterKey] = {
      ...template,
      ...(existing || {}),
      id: existing?.id || worldCharacterKey,
      name: existing?.name || template.name,
      profileId: existing?.profileId || template.profileId,
      aliases: existing?.aliases || template.aliases,
      age: existing?.age || template.age,
      gender: existing?.gender || template.gender,
      heightCm: normalizeWorldCharacterHeightCm(
        existing?.heightCm,
        template.heightCm,
      ),
      identity: existing?.identity || template.identity,
      role: existing?.role || template.role,
      description: existing?.description || template.description,
      characterSetting: existing?.characterSetting || template.characterSetting,
      personality: existing?.personality || template.personality,
      speakingStyle: existing?.speakingStyle || template.speakingStyle,
      speechExamples: existing?.speechExamples?.length ? existing.speechExamples : template.speechExamples,
      appearance: existing?.appearance || template.appearance,
      visualPrompt: existing?.visualPrompt || template.visualPrompt,
      memory: existing?.memory || template.memory,
      statusValues: existing?.statusValues || createInitialCharacterStatusValues(
        params.scenario,
        profile.statusValues,
      ),
      artProfile:
        existing?.artProfile?.references?.length || existing?.artProfile?.visualPrompt
          ? existing.artProfile
          : template.artProfile,
      activityLocations: existing?.activityLocations?.length
        ? existing.activityLocations
        : template.activityLocations,
      routineProfile: existing?.routineProfile || template.routineProfile,
      mobilityMode: existing?.mobilityMode || template.mobilityMode,
      companion: existing?.companion ?? template.companion,
      importance: existing?.importance || template.importance,
      source: existing?.source || template.source,
      updatedAt: Math.max(existing?.updatedAt || 0, template.updatedAt),
    };
    if (profile.id && profile.id !== template.id && profile.id !== worldCharacterKey && next[profile.id]) {
      delete next[profile.id];
    }
  }
  return next;
}

export function worldCharacterToScenarioProfile(
  character: WorldCharacterState,
  existing?: ScenarioCharacterProfile,
  options: { portraitStageSettings?: WorldPortraitStageSettings } = {},
): ScenarioCharacterProfile {
  const artProfileReferencesWereProvided = Array.isArray(character.artProfile?.references);
  const references = character.artProfile?.references || [];
  const selectedReferenceId = character.artProfile?.selectedReferenceId;
  const selectedReference =
    references.find((reference) => reference.id === selectedReferenceId) || references[0];
  const portraitVariants = references.flatMap((reference) =>
    (reference.portraitVariants || []).map((variant) => ({
      ...variant,
      sourceReferenceImageId: variant.sourceReferenceImageId || reference.id,
    })),
  );
  return {
    ...(existing || {}),
    id: existing?.id || character.profileId || character.id,
    name: character.name,
    aliases: character.aliases || existing?.aliases,
    age: character.age,
    gender: character.gender,
    heightCm: normalizeWorldCharacterHeightCm(
      character.heightCm,
      existing?.heightCm ?? existing?.portraitStageSettings?.heightCm,
    ),
    identity: character.identity,
    role: character.role || character.identity,
    description: character.description || character.memory || existing?.description,
    characterSetting: character.characterSetting ?? existing?.characterSetting,
    appearance: character.appearance,
    visualPrompt: character.visualPrompt || character.artProfile?.visualPrompt,
    personality: character.personality,
    speakingStyle: character.speakingStyle,
    speechExamples: character.speechExamples,
    statusValues: character.statusValues || existing?.statusValues,
    currentStateLabel: character.currentStateLabel,
    dossierNotes: character.dossierNotes,
    presenceRules: character.dossierNotes || existing?.presenceRules,
    appearanceRules: character.visualPrompt || existing?.appearanceRules,
    mobilityMode: character.mobilityMode,
    activityLocations: character.activityLocations,
    routineProfile: character.routineProfile ?? existing?.routineProfile,
    portraitStageSettings: options.portraitStageSettings || existing?.portraitStageSettings,
    importance: character.importance,
    artProfile: character.artProfile,
    referenceImages:
      artProfileReferencesWereProvided
        ? references.map((reference) => ({
            id: reference.id,
            image: reference.image || reference.cutoutImage || "",
            cutoutImage: reference.cutoutImage,
            cutoutMeta: reference.cutoutMeta,
            prompt: reference.prompt,
            note: reference.note || reference.label,
            usage: reference.id === selectedReference?.id ? "identity" : "outfit",
            createdAt: reference.createdAt,
          }))
        : existing?.referenceImages,
    portraitVariants: artProfileReferencesWereProvided ? portraitVariants : existing?.portraitVariants,
  };
}

export function isNavigationHotspot(hotspot: Pick<SceneHotspot, "type"> | null | undefined) {
  return Boolean(hotspot?.type && NAVIGATION_HOTSPOT_TYPES.has(hotspot.type));
}

export function isNavigationCharacterName(value: unknown) {
  return NAVIGATION_LABEL_PATTERN.test(String(value || "").trim());
}

export function getHotspotWorldCharacterId(hotspot: SceneHotspot) {
  if (isNavigationHotspot(hotspot)) return null;
  if (hotspot.entityKind && hotspot.entityKind !== "character") return null;
  if (isNavigationCharacterName(hotspot.characterName || hotspot.entityName || hotspot.label)) return null;
  if (hotspot.characterId) return hotspot.characterId;
  if (hotspot.characterName) return createWorldCharacterId(hotspot.characterName);
  if (hotspot.entityName) return createWorldCharacterId(hotspot.entityName);
  return null;
}

function normalizeCharacterLookupKey(value: unknown) {
  return String(value || "").trim().toLowerCase();
}

export function getHotspotWorldCharacterName(hotspot: SceneHotspot) {
  if (isNavigationHotspot(hotspot)) return "";
  if (hotspot.entityKind && hotspot.entityKind !== "character") return "";
  const name = String(hotspot.characterName || hotspot.entityName || "").trim();
  return isNavigationCharacterName(name || hotspot.label) ? "" : name;
}

export function findWorldCharacterEntryForHotspot(
  hotspot: SceneHotspot,
  worldCharacters?: Record<string, WorldCharacterState>,
) {
  const characterId = getHotspotWorldCharacterId(hotspot);
  if (characterId && worldCharacters?.[characterId]) {
    return [characterId, worldCharacters[characterId]] as const;
  }

  const characterName = normalizeCharacterLookupKey(getHotspotWorldCharacterName(hotspot));
  if (characterName && worldCharacters) {
    const entry = Object.entries(worldCharacters).find(
      ([, character]) => normalizeCharacterLookupKey(character.name) === characterName,
    );
    if (entry) return entry as [string, WorldCharacterState];
  }

  if (characterId) return [characterId, undefined] as const;
  return null;
}

/** 跟着玩家走的人只在玩家身边：全景贴片和场景对话点都不显示。 */
export function isFollowingPlayer(character: WorldCharacterState | null | undefined) {
  return Boolean(character && (character.mobilityMode === "following" || character.companion === true));
}

// 在场旁听的记忆只追加在原有记忆后面，并且只保留最近几条：原有人物记忆一个字都不能被挤掉。
export const WITNESS_MEMORY_MARK = "【在场听见】";
const WITNESS_MEMORY_KEEP = 6;

export function appendWitnessMemory(memory: string | null | undefined, line: string) {
  const text = String(memory || "");
  // 旧版本直接接在末尾的「 我听见玩家对…」也认成旁听条目，换成统一记号。
  const normalized = text.replace(/\s*我听见(?=玩家对)/g, WITNESS_MEMORY_MARK);
  const firstMark = normalized.indexOf(WITNESS_MEMORY_MARK);
  const base = (firstMark >= 0 ? normalized.slice(0, firstMark) : normalized).trimEnd();
  const previous = firstMark >= 0
    ? normalized
        .slice(firstMark)
        .split(WITNESS_MEMORY_MARK)
        .map((entry) => entry.trim())
        .filter(Boolean)
        .map((entry) => `${WITNESS_MEMORY_MARK}${entry}`)
    : [];
  const entries = [...previous, line.trim()].slice(-WITNESS_MEMORY_KEEP);
  return [base, entries.join(" ")].filter(Boolean).join(" ");
}

function characterIsInScene(
  character: WorldCharacterState,
  currentSceneId: string | null | undefined,
  currentLocationKey: string | null | undefined,
) {
  if (character.presence === "away" || character.presence === "nearby") return false;
  if (character.currentSceneId && currentSceneId) {
    return character.currentSceneId === currentSceneId;
  }
  if (character.currentLocationKey && currentLocationKey) {
    return character.currentLocationKey === currentLocationKey;
  }
  return true;
}

export function worldCharacterAllowsHotspot({
  hotspot,
  currentSceneId,
  currentLocationKey,
  worldCharacters,
  hotspotsById,
}: {
  hotspot: SceneHotspot;
  currentSceneId?: string | null;
  currentLocationKey?: string | null;
  worldCharacters?: Record<string, WorldCharacterState>;
  hotspotsById?: ReadonlyMap<string, SceneHotspot>;
}) {
  if (hotspot.type === "visual_patch" && hotspot.patchVisible === false) return false;

  // 只带名字的人物热点（比如框选新建的点）也要按名字认回世界人物，否则她去了别处或跟着玩家时这个点还留在原地。
  const character = findWorldCharacterEntryForHotspot(hotspot, worldCharacters)?.[1];
  if (!character) return true;
  if (isFollowingPlayer(character)) return false;
  if (!characterIsInScene(character, currentSceneId, currentLocationKey)) return false;

  if (hotspot.type === "dialogue" && hotspot.linkedPatchHotspotId && hotspotsById) {
    const linkedPatch = hotspotsById.get(hotspot.linkedPatchHotspotId);
    if (linkedPatch) {
      return worldCharacterAllowsHotspot({
        hotspot: linkedPatch,
        currentSceneId,
        currentLocationKey,
        worldCharacters,
        hotspotsById,
      });
    }
  }

  if (hotspot.type === "visual_patch" && hotspot.characterStatePackageId) {
    if (character.currentStateId && hotspot.characterStateId) {
      return character.currentStateId === hotspot.characterStateId;
    }
    if (character.currentStateLabel) {
      return hotspot.label.includes(character.currentStateLabel);
    }
  }

  return true;
}

export function getWorldCharacterHotspotHiddenReason({
  hotspot,
  currentSceneId,
  currentLocationKey,
  worldCharacters,
  hotspotsById,
}: {
  hotspot: SceneHotspot;
  currentSceneId?: string | null;
  currentLocationKey?: string | null;
  worldCharacters?: Record<string, WorldCharacterState>;
  hotspotsById?: ReadonlyMap<string, SceneHotspot>;
}) {
  if (hotspot.type === "visual_patch" && hotspot.patchVisible === false) {
    return "贴片已隐藏";
  }

  const character = findWorldCharacterEntryForHotspot(hotspot, worldCharacters)?.[1];
  if (!character) return null;
  if (isFollowingPlayer(character)) return "角色正跟着玩家";
  if (!characterIsInScene(character, currentSceneId, currentLocationKey)) {
    return `角色在其他地点：${character.currentLocationKey || character.currentSceneId || "未知"}`;
  }
  if (
    hotspot.type === "dialogue" &&
    hotspot.linkedPatchHotspotId &&
    hotspotsById?.has(hotspot.linkedPatchHotspotId)
  ) {
    return getWorldCharacterHotspotHiddenReason({
      hotspot: hotspotsById.get(hotspot.linkedPatchHotspotId)!,
      currentSceneId,
      currentLocationKey,
      worldCharacters,
      hotspotsById,
    });
  }
  if (
    hotspot.type === "visual_patch" &&
    hotspot.characterStatePackageId &&
    character.currentStateId &&
    hotspot.characterStateId &&
    character.currentStateId !== hotspot.characterStateId
  ) {
    return `当前动作是：${character.currentStateLabel || character.currentStateId}`;
  }
  return null;
}
