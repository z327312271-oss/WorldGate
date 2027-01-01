import type {
  LightSceneBlueprint,
  LightSceneBlueprintFixedCharacter,
  LightSceneRegistryPlan,
  ScenarioCharacterProfile,
  SceneSnapshot,
  WorldCharacterState,
} from "../../types/game";
import {
  createSceneActivityLocation,
  getCharacterMobilityMode,
  getSelectedCharacterArtReference,
  normalizeActivityLocations,
} from "../../lib/characterDossiers";
import { characterProfileMatchKey } from "./characterLookup";
import { createWorldCharacterId, normalizeWorldCharacterHeightCm } from "../../lib/worldCharacters";
import { CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET } from "../../../shared/characterPortraitLibrary";
import { generateCharacterDesignImage } from "../../lib/api";

function getLightSceneActivityLocationWeight(
  hint?: LightSceneRegistryPlan["activityUpdates"] extends Array<infer T>
    ? T extends { locationWeightHint?: infer H }
      ? H
      : never
    : never,
) {
  if (hint === "high") return 240;
  if (hint === "low") return 60;
  return 120;
}

export function upsertLightSceneCharacterRecords(params: {
  scene: SceneSnapshot;
  currentCharacters: Record<string, WorldCharacterState>;
  blueprint?: LightSceneBlueprint | null;
  registry?: LightSceneRegistryPlan | null;
}) {
  type LightSceneCharacterDraft = Partial<WorldCharacterState> &
    Partial<LightSceneBlueprintFixedCharacter> & {
      fixedByBlueprint?: boolean;
    };
  const now = Date.now();
  const next = { ...params.currentCharacters };
  const sceneLocation = createSceneActivityLocation(params.scene, "ai");
  const fixedCharacters = params.blueprint?.fixedCharacters || [];
  const registryCharacters = params.registry?.characters || [];
  const allCharacters: LightSceneCharacterDraft[] = [
    ...fixedCharacters.map((character) => ({
      ...character,
      mobilityMode: "fixed" as const,
      importance: "temporary" as const,
      appearanceFrequency: "common" as const,
      presence: "present" as const,
      currentSceneId: params.scene.id,
      currentLocationKey: params.scene.locationKey,
      homeSceneId: params.scene.id,
      homeLocationKey: params.scene.locationKey,
      autoMove: false,
      fixedByBlueprint: true,
    })),
    ...registryCharacters.map((character) => ({
      ...character,
      fixedByBlueprint: character.mobilityMode === "fixed",
    })),
  ];
  const findExistingIdByName = (name: string) =>
    Object.entries(next).find(([, character]) => characterProfileMatchKey(character.name) === characterProfileMatchKey(name))?.[0];
  const resolveId = (character: LightSceneCharacterDraft) => {
    const name = String(character.name || "").trim();
    const existingId = name ? findExistingIdByName(name) : "";
    if (existingId) return existingId;
    const rawId = String(character.id || "").trim();
    if (rawId && !/^fixed_character_\d+$/i.test(rawId) && !/^light_scene_character_\d+$/i.test(rawId)) {
      return rawId;
    }
    return createWorldCharacterId(name || "character");
  };
  const processedNames = new Set<string>();
  for (const character of allCharacters) {
    if (!character?.name) continue;
    const id = resolveId(character);
    const nameKey = characterProfileMatchKey(character.name);
    if (nameKey && processedNames.has(nameKey)) continue;
    if (nameKey) processedNames.add(nameKey);
    const existing = next[id];
    const isFixed =
      !existing ||
      character.mobilityMode === "fixed" ||
      character.fixedByBlueprint ||
      fixedCharacters.some((item) => (item.id && item.id === character.id) || item.name === character.name);
    const artVisualPrompt =
      character.artProfile?.visualPrompt ||
      character.visualPrompt ||
      character.appearance ||
      existing?.artProfile?.visualPrompt ||
      existing?.visualPrompt;
    next[id] = {
      ...(existing || {}),
      id,
      name: existing?.name || character.name,
      profileId: existing?.profileId || null,
      age: character.age || existing?.age,
      gender: character.gender || existing?.gender,
      heightCm: normalizeWorldCharacterHeightCm(character.heightCm, existing?.heightCm),
      identity: character.identity || character.role || existing?.identity,
      role: character.role || character.identity || existing?.role,
      personality: character.personality || existing?.personality,
      speakingStyle: character.speakingStyle || existing?.speakingStyle,
      speechExamples: character.speechExamples?.length ? character.speechExamples : existing?.speechExamples,
      appearance: character.appearance || existing?.appearance,
      visualPrompt: character.visualPrompt || existing?.visualPrompt,
      currentSceneId: isFixed ? params.scene.id : existing?.currentSceneId ?? params.scene.id,
      currentLocationKey: isFixed ? params.scene.locationKey : existing?.currentLocationKey ?? params.scene.locationKey,
      presence: isFixed ? "present" : existing?.presence || "nearby",
      homeSceneId: isFixed ? params.scene.id : existing?.homeSceneId ?? null,
      homeLocationKey: isFixed ? params.scene.locationKey : existing?.homeLocationKey ?? null,
      activityTags:
        existing?.activityTags?.length
          ? existing.activityTags
          : Array.from(new Set([...(params.scene.sceneTags || []), ...(character.activityTags || [])])).slice(0, 8),
      activityLocations: normalizeActivityLocations(
        sceneLocation ? [{ ...sceneLocation, source: isFixed ? "home" : "ai", weight: isFixed ? 1000 : 120 }] : [],
        isFixed ? undefined : existing?.activityLocations,
      ),
      mobilityMode: isFixed ? "fixed" : character.mobilityMode || existing?.mobilityMode || "mobile",
      appearanceFrequency: character.appearanceFrequency || existing?.appearanceFrequency || (isFixed ? "common" : "occasional"),
      importance: character.importance || existing?.importance || "temporary",
      currentStateLabel: character.currentStateLabel || existing?.currentStateLabel || "在场",
      autoMove: isFixed ? false : existing?.autoMove ?? true,
      source: existing?.source || "manual",
      artProfile: artVisualPrompt
        ? {
            ...(existing?.artProfile || {}),
            visualPrompt: artVisualPrompt,
            references: existing?.artProfile?.references || [],
            selectedReferenceId: existing?.artProfile?.selectedReferenceId,
            updatedAt: now,
          }
        : existing?.artProfile,
      updatedAt: now,
      lastSeenAt: isFixed ? now : existing?.lastSeenAt,
    };
  }

  for (const update of params.registry?.activityUpdates || []) {
    const characterId =
      update.characterId ||
      Object.entries(next).find(([, character]) => character.name === update.characterName)?.[0] ||
      (update.characterName ? createWorldCharacterId(update.characterName) : "");
    if (!characterId || !next[characterId] || !sceneLocation) continue;
    const character = next[characterId];
    if (getCharacterMobilityMode(character) !== "mobile") continue;
    next[characterId] = {
      ...character,
      activityLocations: normalizeActivityLocations(
        [{ ...sceneLocation, weight: getLightSceneActivityLocationWeight(update.locationWeightHint), source: "ai" }],
        character.activityLocations,
      ),
      updatedAt: now,
    };
  }
  return next;
}

export function applyLightSceneRegistryPresence(params: {
  scene: SceneSnapshot;
  characters: Record<string, WorldCharacterState>;
  registry?: LightSceneRegistryPlan | null;
}) {
  const registry = params.registry;
  if (!registry) return params.characters;
  const now = Date.now();
  const sceneLocation = createSceneActivityLocation(params.scene, "ai");
  const findCharacterId = (rawIdOrName: string | undefined) => {
    const value = String(rawIdOrName || "").trim();
    if (!value) return "";
    if (params.characters[value]) return value;
    const key = characterProfileMatchKey(value);
    return (
      Object.entries(params.characters).find(
        ([id, character]) =>
          characterProfileMatchKey(id) === key ||
          characterProfileMatchKey(character.name) === key,
      )?.[0] || ""
    );
  };
  const presentIds = new Set(
    (registry.presentCharacterIds || [])
      .map(findCharacterId)
      .filter(Boolean),
  );
  const nearbyIds = new Set(
    (registry.nearbyCharacterIds || [])
      .map(findCharacterId)
      .filter((id) => id && !presentIds.has(id)),
  );
  for (const character of registry.characters || []) {
    const id = findCharacterId(character.id || character.name);
    if (!id || presentIds.has(id) || nearbyIds.has(id)) continue;
    const mobilityMode = getCharacterMobilityMode({
      ...params.characters[id],
      ...character,
    } as WorldCharacterState);
    if (mobilityMode === "fixed" || mobilityMode === "following" || character.presence === "present") presentIds.add(id);
  }
  if (!presentIds.size && !nearbyIds.size) return params.characters;
  let changed = false;
  const next = { ...params.characters };
  for (const id of presentIds) {
    const character = next[id];
    if (!character) continue;
    const isMobile = getCharacterMobilityMode(character) === "mobile";
    next[id] = {
      ...character,
      presence: "present",
      currentSceneId: params.scene.id,
      currentLocationKey: params.scene.locationKey,
      activityLocations: isMobile && sceneLocation
        ? normalizeActivityLocations(
            [{ ...sceneLocation, weight: 120, source: "ai" }],
            character.activityLocations,
          )
        : character.activityLocations,
      updatedAt: now,
      lastSeenAt: now,
    };
    changed = true;
  }
  for (const id of nearbyIds) {
    const character = next[id];
    if (!character) continue;
    const isMobile = getCharacterMobilityMode(character) === "mobile";
    next[id] = {
      ...character,
      presence: "nearby",
      currentSceneId: null,
      currentLocationKey: params.scene.locationKey,
      activityLocations: isMobile && sceneLocation
        ? normalizeActivityLocations(
            [{ ...sceneLocation, weight: 60, source: "ai" }],
            character.activityLocations,
          )
        : character.activityLocations,
      updatedAt: now,
    };
    changed = true;
  }
  return changed ? next : params.characters;
}

export function buildScenarioProfileFromLightSceneCharacter(
  character: WorldCharacterState,
): ScenarioCharacterProfile {
  const stableAppearance =
    character.appearance?.trim() ||
    character.artProfile?.visualPrompt?.trim() ||
    character.visualPrompt?.trim() ||
    "";
  const references = (character.artProfile?.references || [])
    .filter((reference) => Boolean(reference.image || reference.cutoutImage))
    .map((reference) => ({
      id: reference.id,
      image: reference.image || reference.cutoutImage || "",
      cutoutImage: reference.cutoutImage,
      cutoutMeta: reference.cutoutMeta,
      prompt: reference.prompt,
      note: reference.note || reference.label || "存档人物参考图",
      createdAt: reference.createdAt,
      usage: "identity" as const,
    }));
  const selectedReference = character.artProfile?.selectedReferenceId
    ? references.find((reference) => reference.id === character.artProfile?.selectedReferenceId)
    : references[0];
  const orderedReferences = selectedReference
    ? [selectedReference, ...references.filter((reference) => reference.id !== selectedReference.id)]
    : references;
  const portraitVariants = orderedReferences.flatMap((reference) => {
    const source = (character.artProfile?.references || []).find((item) => item.id === reference.id);
    return source?.portraitVariants || [];
  });
  return {
    id: character.profileId || character.id,
    name: character.name,
    aliases: character.id,
    age: character.age,
    gender: character.gender,
    heightCm: normalizeWorldCharacterHeightCm(character.heightCm),
    identity: character.identity,
    role: character.identity || character.role || "当前世界人物",
    description: [
      character.identity,
      character.role,
      character.dossierNotes,
    ].filter(Boolean).join("\n"),
    appearance: stableAppearance,
    personality: character.personality || character.relationship || "",
    speakingStyle: character.speakingStyle || "保持当前世界观和人物设定说话。",
    speechExamples: character.speechExamples,
    currentStateLabel: character.currentStateLabel || undefined,
    dossierNotes: character.dossierNotes,
    mobilityMode: character.mobilityMode,
    activityLocations: character.activityLocations,
    importance: character.importance,
    presenceRules:
      getCharacterMobilityMode(character) === "following"
        ? "这是跟随主角的人物，会始终出现在玩家当前场景。"
        : getCharacterMobilityMode(character) === "fixed"
          ? "这是当前地点的固定人物。"
          : "这是会按可能活动地点移动的长期人物。",
    appearanceRules:
      "参考裁图只用于确认同一人物的脸、发型、服装核心设定和画风。重新画成精致自然、比例协调、面部细节清晰的完整人设立绘；只保留人物本体及其穿戴、随身装备，不继承姿态、构图、光照、画面质量、家具或房间陈设。",
    referenceImages: orderedReferences.slice(0, 8),
    portraitVariants: portraitVariants.slice(0, CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET),
  };
}

export function characterNeedsInitialArt(character: WorldCharacterState) {
  const selected = getSelectedCharacterArtReference(character);
  return !selected?.image && !selected?.cutoutImage;
}

export function mergeGeneratedReferenceIntoCharacter(
  character: WorldCharacterState,
  reference: NonNullable<Awaited<ReturnType<typeof generateCharacterDesignImage>>["referenceImage"]>,
): WorldCharacterState {
  const now = Date.now();
  const referenceId = reference.id || `ref_generated_${character.id}_${now}`;
  const existingProfile = character.artProfile || {};
  const existingReferences = existingProfile.references || [];
  return {
    ...character,
    artProfile: {
      ...existingProfile,
      visualPrompt: existingProfile.visualPrompt || character.visualPrompt || character.appearance,
      references: [
        {
          id: referenceId,
          label: "自动人设参考",
          image: reference.image,
          cutoutImage: reference.cutoutImage,
          cutoutMeta: reference.cutoutMeta,
          prompt: reference.prompt,
          note: reference.note || "新轻互动场景自动登记人物时生成。",
          createdAt: reference.createdAt || now,
          portraitVariants: [],
        },
        ...existingReferences.filter((item) => item.id !== referenceId),
      ].slice(0, 8),
      selectedReferenceId: referenceId,
      updatedAt: now,
    },
    updatedAt: now,
  };
}
