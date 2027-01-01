import { hasCreatorSceneCommitment } from "../../shared/creatorStagingRoutine";
import type {
  Scenario,
  ScenarioCharacterProfile,
  ScenarioCharacterRosterEntry,
  SceneSnapshot,
  WorldCharacterState,
} from "../types/game";
import {
  confirmCreatorCharacterDesign,
  isCreatorCharacterDesignConfirmed,
} from "./creatorCharacterApproval";
import {
  buildCreatorCharacterStatesByLocationId,
  getCreatorCharacterStateCoverage,
} from "./openingWorld/characters";
import { scenarioCharacterProfileToWorldCharacter } from "./worldCharacters";

export interface ReusableStudioCharacter {
  key: string;
  sourceScenarioId: string;
  sourceScenarioTitle: string;
  profile: ScenarioCharacterProfile;
  previewImageUrl: string;
  variantCount: number;
  alreadyInCurrentWorld: boolean;
}

export interface StudioBatchSceneCharacterItem {
  characterId: string;
  characterName: string;
  isPrimary: boolean;
  designConfirmed: boolean;
}

export interface StudioBatchScenePlan {
  locationId: string;
  sceneId: string;
  sceneName: string;
  regionId: string;
  regionName: string;
  characters: StudioBatchSceneCharacterItem[];
  alreadyPainted: boolean;
  isCoreOrPacked: boolean;
  estimatedImageCalls: number;
  savedImageCalls: number;
  allDesignsConfirmed: boolean;
}

export interface StudioBatchPackingSummary {
  scenePlans: StudioBatchScenePlan[];
  recommendedLocationIds: string[];
  allAssignedDrawnLocationIds: string[];
  roamOnlyDrawnCount: number;
  unconfirmedCharacterNames: string[];
}

function normalizeCharacterNameKey(raw: string | null | undefined): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[・•⋅]/g, "·");
}

function resolveProfilePreviewImage(profile: ScenarioCharacterProfile): string {
  const confirmed = profile.artProfile?.confirmedReference?.image;
  if (confirmed) return confirmed;
  const selectedId = profile.artProfile?.selectedReferenceId;
  const fromRefs =
    (selectedId
      ? profile.referenceImages?.find((item) => item.id === selectedId && item.image)
      : undefined) ||
    profile.referenceImages?.find((item) => Boolean(item.cutoutImage || item.image));
  if (fromRefs?.cutoutImage || fromRefs?.image) {
    return fromRefs.cutoutImage || fromRefs.image;
  }
  const fromArtRefs =
    (selectedId
      ? profile.artProfile?.references?.find((item) => item.id === selectedId && item.image)
      : undefined) ||
    profile.artProfile?.references?.find((item) => Boolean(item.cutoutImage || item.image));
  if (fromArtRefs?.cutoutImage || fromArtRefs?.image) {
    return fromArtRefs.cutoutImage || fromArtRefs.image;
  }
  const fromVariant = profile.portraitVariants?.find((item) => Boolean(item.cutoutImage || item.image));
  return fromVariant?.cutoutImage || fromVariant?.image || "";
}

function countProfileVariants(profile: ScenarioCharacterProfile): number {
  const topLevel = profile.portraitVariants?.length || 0;
  const nested = (profile.artProfile?.references || []).reduce(
    (sum, ref) => sum + (ref.portraitVariants?.length || 0),
    0,
  );
  return Math.max(topLevel, nested);
}

/**
 * Collects unique reusable characters (with real art references) from all other local worlds,
 * preferring the richest version (most portrait variants) per character name.
 */
export function collectReusableStudioCharacters(params: {
  scenarios: readonly Scenario[];
  currentScenarioId?: string | null;
  existingNames?: readonly string[];
}): ReusableStudioCharacter[] {
  const existingNameKeys = new Set(
    (params.existingNames || []).map((name) => normalizeCharacterNameKey(name)).filter(Boolean),
  );
  const bestByName = new Map<string, { score: number; item: ReusableStudioCharacter }>();

  for (const scenario of params.scenarios || []) {
    if (!scenario?.id || scenario.id === params.currentScenarioId) continue;
    const worldCharsByProfileKey = new Map<string, WorldCharacterState>();
    for (const opening of scenario.openingScenes || []) {
      for (const ch of Object.values(opening.worldCharacters || {})) {
        const key = normalizeCharacterNameKey(ch.name);
        if (key && !worldCharsByProfileKey.has(key)) {
          worldCharsByProfileKey.set(key, ch);
        }
      }
    }

    for (const profile of scenario.characterProfiles || []) {
      const name = String(profile?.name || "").trim();
      const nameKey = normalizeCharacterNameKey(name);
      if (!nameKey) continue;
      const previewImageUrl = resolveProfilePreviewImage(profile);
      if (!previewImageUrl) continue;

      const worldChar = worldCharsByProfileKey.get(nameKey);
      // Do not carry retired, prewritten lines into another world from legacy cards.
      const { greetingBank: _legacy, ...profileData } = profile as ScenarioCharacterProfile & { greetingBank?: unknown };
      const mergedProfile: ScenarioCharacterProfile = {
        ...profileData,
        routineProfile: profile.routineProfile || worldChar?.routineProfile,
        characterSetting: profile.characterSetting || worldChar?.characterSetting,
      };
      const variantCount = countProfileVariants(mergedProfile);
      const score =
        variantCount * 10 +
        (isCreatorCharacterDesignConfirmed(mergedProfile) ? 20 : 0) +
        (String(mergedProfile.characterSetting || mergedProfile.description || "").length > 40 ? 5 : 0);

      const prev = bestByName.get(nameKey);
      if (!prev || score > prev.score) {
        bestByName.set(nameKey, {
          score,
          item: {
            key: `${scenario.id}:${profile.id || nameKey}`,
            sourceScenarioId: scenario.id,
            sourceScenarioTitle: scenario.title || "未命名世界",
            profile: mergedProfile,
            previewImageUrl,
            variantCount,
            alreadyInCurrentWorld: existingNameKeys.has(nameKey),
          },
        });
      }
    }
  }

  return Array.from(bestByName.values())
    .map((entry) => entry.item)
    .sort(
      (a, b) =>
        Number(a.alreadyInCurrentWorld) - Number(b.alreadyInCurrentWorld) ||
        b.variantCount - a.variantCount ||
        a.profile.name.localeCompare(b.profile.name, "zh-Hans-CN"),
    );
}

// One catalog per editor input snapshot. Read it only from the roster tab,
// then reuse the same candidates for import and for subsequent visits.
export function studioImportCatalog(input: {
  scenarios: readonly Scenario[];
  currentScenarioId?: string;
  profiles: readonly ScenarioCharacterProfile[];
  roster: readonly ScenarioCharacterRosterEntry[];
}) {
  let catalog: ReusableStudioCharacter[] | undefined;
  return () => catalog ??= collectReusableStudioCharacters({
    scenarios: input.scenarios,
    currentScenarioId: input.currentScenarioId,
    existingNames: [...input.profiles.map(p => p.name), ...input.roster.map(r => r.name)],
  });
}

/**
 * Deep-clones a reusable character into a new world's characterProfile + characterRoster entry,
 * auto-confirming its primary design reference so batch 3-person painting requires 0 portrait regen.
 */
export function cloneReusableCharacterToStudio(
  entry: ReusableStudioCharacter,
  existingIds: ReadonlySet<string>,
): {
  profile: ScenarioCharacterProfile;
  rosterEntry: ScenarioCharacterRosterEntry;
} {
  const source = entry.profile;
  const baseId =
    String(source.id || "")
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, "_") || `char_${Date.now()}`;
  let id = baseId;
  let suffix = 2;
  while (existingIds.has(id)) {
    id = `${baseId}_${suffix}`;
    suffix += 1;
  }

  const rawRefs = Array.isArray(source.referenceImages)
    ? source.referenceImages.filter((item) => Boolean(item?.image))
    : [];
  const artRefs = Array.isArray(source.artProfile?.references)
    ? source.artProfile!.references.filter((item) => Boolean(item?.image))
    : [];

  const normalizedRefs = rawRefs.length
    ? rawRefs.map((ref, idx) => ({
        ...ref,
        id: ref.id || `${id}_ref_${idx + 1}`,
      }))
    : artRefs.length
      ? artRefs.map((ref, idx) => ({
          id: ref.id || `${id}_ref_${idx + 1}`,
          label: ref.label || "角色立绘",
          image: ref.image,
          cutoutImage: ref.cutoutImage,
          prompt: ref.prompt,
        }))
      : entry.previewImageUrl
        ? [
            {
              id: `${id}_ref_1`,
              label: "角色立绘",
              image: entry.previewImageUrl,
            },
          ]
        : [];

  const primaryRefId =
    normalizedRefs.find((ref) => ref.id === source.artProfile?.selectedReferenceId)?.id ||
    normalizedRefs[0]?.id ||
    "";

  let clonedProfile: ScenarioCharacterProfile = {
    ...source,
    id,
    name: source.name.trim(),
    referenceImages: normalizedRefs,
    portraitVariants: Array.isArray(source.portraitVariants)
      ? source.portraitVariants.map((variant) => ({ ...variant }))
      : [],
    artProfile: source.artProfile
      ? {
          ...source.artProfile,
          selectedReferenceId: primaryRefId || source.artProfile.selectedReferenceId,
          references: Array.isArray(source.artProfile.references)
            ? source.artProfile.references.map((ref) => ({ ...ref }))
            : undefined,
        }
      : undefined,
    routineProfile: source.routineProfile
      ? {
          ...source.routineProfile,
          preferredSceneIds: [],
          avoidSceneIds: [],
          rules: [],
        }
      : undefined,
    coreSchedule: [],
  };

  if (primaryRefId) {
    try {
      clonedProfile = confirmCreatorCharacterDesign(clonedProfile, primaryRefId);
    } catch {
      // Keep profile unconfirmed if reference image is somehow invalid
    }
  }

  const rosterEntry: ScenarioCharacterRosterEntry = {
    id,
    name: clonedProfile.name,
    role: clonedProfile.role || clonedProfile.identity || "",
    selectionReason:
      String(clonedProfile.characterSetting || clonedProfile.description || "")
        .trim()
        .slice(0, 180) || clonedProfile.name,
    primaryLocationId: "",
    frequentLocationIds: [],
    coreSchedule: [],
  };

  return { profile: clonedProfile, rosterEntry };
}

/**
 * Plans 3-per-scene batch painting across drawn scenes in a world (RULES G67 + G46 + C3):
 * - Computes exact `ceil(n / 3)` image edit count and saved calls per scene.
 * - Only unplanned solo visits outside the home scene can use the free G67 passer-by card.
 */
export function planStudioBatchScenePacking(params: {
  scenario: Scenario;
  mode?: "smart_pack" | "all_assigned";
}): StudioBatchPackingSummary {
  const mode = params.mode || "smart_pack";
  const scenario = params.scenario;
  const locations = scenario.presetLocations || [];
  const regionsById = new Map((scenario.mapRegions || []).map((r) => [r.id, r]));
  const profilesById = new Map((scenario.characterProfiles || []).map((p) => [p.id, p]));
  const profilesByName = new Map(
    (scenario.characterProfiles || []).map((p) => [normalizeCharacterNameKey(p.name), p]),
  );
  const roster = scenario.creativeBrief?.characterRoster || [];
  const rosterById = new Map(roster.map(entry => [entry.id, entry]));
  const rosterByName = new Map(roster.map(entry => [normalizeCharacterNameKey(entry.name), entry]));

  const scenes = (scenario.openingScenes || []).flatMap((opening) => [
    opening.scene,
    ...(opening.scenes || []),
  ]);
  const sceneByLocationId = new Map<string, SceneSnapshot>();
  for (const scene of scenes) {
    const locId = String(scene.state?.flags?.presetLocationId || "").trim();
    const hasImage = Boolean(
      scene.imageVariants?.some((img) => Boolean(img.url) && !img.error),
    );
    if (locId && hasImage && !sceneByLocationId.has(locId)) {
      sceneByLocationId.set(locId, scene);
    }
  }

  const statesByLocationId = buildCreatorCharacterStatesByLocationId(scenario, locations);
  const unconfirmedSet = new Set<string>();
  const scenePlans: StudioBatchScenePlan[] = [];

  for (const location of locations) {
    const scene = sceneByLocationId.get(location.id);
    const states = statesByLocationId[location.id] || [];
    if (!scene || !states.length) continue;

    let hasCommitment = false;
    const characters: StudioBatchSceneCharacterItem[] = states.map((state) => {
      const entry = rosterById.get(state.characterId) || rosterByName.get(normalizeCharacterNameKey(state.characterName));
      const profile =
        profilesById.get(state.characterId) ||
        profilesByName.get(normalizeCharacterNameKey(state.characterName));
      const confirmed = Boolean(profile && isCreatorCharacterDesignConfirmed(profile));
      if (!confirmed) unconfirmedSet.add(state.characterName);
      hasCommitment ||= hasCreatorSceneCommitment(location.id, profile, entry);
      return {
        characterId: state.characterId,
        characterName: state.characterName,
        isPrimary: entry?.primaryLocationId === location.id,
        designConfirmed: confirmed,
      };
    });

    const coverage = getCreatorCharacterStateCoverage(scene, states);
    const estimatedImageCalls = Math.ceil(characters.length / 3);
    const savedImageCalls = Math.max(0, characters.length - estimatedImageCalls);
    const isCoreOrPacked =
      hasCommitment || characters.some((item) => item.isPrimary) || characters.length >= 2;
    const allDesignsConfirmed = characters.every((item) => item.designConfirmed);

    scenePlans.push({
      locationId: location.id,
      sceneId: scene.id,
      sceneName: location.name || scene.title,
      regionId: location.regionId || "",
      regionName: regionsById.get(location.regionId || "")?.name || "未分区",
      characters,
      alreadyPainted: coverage.complete,
      isCoreOrPacked,
      estimatedImageCalls,
      savedImageCalls,
      allDesignsConfirmed,
    });
  }

  scenePlans.sort(
    (a, b) =>
      Number(a.alreadyPainted) - Number(b.alreadyPainted) ||
      Number(b.isCoreOrPacked) - Number(a.isCoreOrPacked) ||
      b.characters.length - a.characters.length ||
      a.regionName.localeCompare(b.regionName, "zh-Hans-CN") ||
      a.sceneName.localeCompare(b.sceneName, "zh-Hans-CN"),
  );

  const recommendedLocationIds = scenePlans
    .filter((plan) => {
      if (plan.alreadyPainted || !plan.allDesignsConfirmed) return false;
      return mode === "all_assigned" ? true : plan.isCoreOrPacked;
    })
    .map((plan) => plan.locationId);

  const allAssignedDrawnLocationIds = scenePlans
    .filter((plan) => !plan.alreadyPainted && plan.allDesignsConfirmed)
    .map((plan) => plan.locationId);

  const roamOnlyDrawnCount = scenePlans.filter(
    (plan) => !plan.alreadyPainted && !plan.isCoreOrPacked,
  ).length;

  return {
    scenePlans,
    recommendedLocationIds,
    allAssignedDrawnLocationIds,
    roamOnlyDrawnCount,
    unconfirmedCharacterNames: Array.from(unconfirmedSet),
  };
}

/**
 * Non-destructively syncs Studio character profiles, roster assignments and routineProfiles
 * into openingScenes[*].worldCharacters so characters can
 * immediately roam via G67 era movement & foreground passerby portraits even in unpainted scenes.
 */
export function syncStudioCharactersToOpeningWorld(scenario: Scenario): Scenario {
  if (!scenario.openingScenes?.length || !scenario.characterProfiles?.length) {
    return scenario;
  }

  const allScenes = scenario.openingScenes.flatMap((opening) => [
    opening.scene,
    ...(opening.scenes || []),
  ]);
  const sceneByLocationId = new Map<string, SceneSnapshot>();
  for (const scene of allScenes) {
    const locId = String(scene.state?.flags?.presetLocationId || "").trim();
    if (locId && !sceneByLocationId.has(locId)) {
      sceneByLocationId.set(locId, scene);
    }
  }
  const rosterById = new Map(
    (scenario.creativeBrief?.characterRoster || []).map((entry) => [entry.id, entry]),
  );
  const rosterByName = new Map(
    (scenario.creativeBrief?.characterRoster || []).map((entry) => [
      normalizeCharacterNameKey(entry.name),
      entry,
    ]),
  );
  const now = Date.now();

  const openingScenes = scenario.openingScenes.map((opening) => {
    const nextWorldChars: Record<string, WorldCharacterState> = {
      ...(opening.worldCharacters || {}),
    };
    const defaultScene = opening.scene;

    for (const profile of scenario.characterProfiles || []) {
      const rosterEntry =
        rosterById.get(profile.id) ||
        rosterByName.get(normalizeCharacterNameKey(profile.name));
      const existing =
        nextWorldChars[profile.id] ||
        Object.values(nextWorldChars).find(
          (ch) =>
            ch.profileId === profile.id ||
            normalizeCharacterNameKey(ch.name) === normalizeCharacterNameKey(profile.name),
        );
      const targetKey = existing?.id || profile.id;

      const assignedLocationIds = Array.from(
        new Set(
          [
            rosterEntry?.primaryLocationId,
            ...(rosterEntry?.frequentLocationIds || []),
          ].filter(Boolean) as string[],
        ),
      );
      const activityLocations = assignedLocationIds
        .map((locId, index) => {
          const targetScene = sceneByLocationId.get(locId);
          if (!targetScene) return null;
          return {
            sceneId: targetScene.id,
            locationKey: targetScene.locationKey,
            title: targetScene.title,
            weight: index === 0 ? 100 : 70,
          };
        })
        .filter((item): item is NonNullable<typeof item> => Boolean(item));

      const homeScene =
        (rosterEntry?.primaryLocationId
          ? sceneByLocationId.get(rosterEntry.primaryLocationId)
          : undefined) ||
        (activityLocations[0]?.sceneId
          ? allScenes.find((s) => s.id === activityLocations[0].sceneId)
          : undefined) ||
        defaultScene;

      const baseChar =
        existing ||
        scenarioCharacterProfileToWorldCharacter(profile, {
          sceneId: homeScene?.id || null,
          locationKey: homeScene?.locationKey || null,
          mobilityMode: "mobile",
          now,
          scenario,
        });
      if (!baseChar) continue;

      const mergedActivityLocations = activityLocations.length
        ? activityLocations
        : baseChar.activityLocations;

      const preferredSceneIds = Array.from(
        new Set([
          ...(baseChar.routineProfile?.preferredSceneIds || []),
          ...(profile.routineProfile?.preferredSceneIds || []),
          ...mergedActivityLocations.slice(0, 3).map((loc) => loc.sceneId),
        ].filter(Boolean)),
      );

      nextWorldChars[targetKey] = {
        ...baseChar,
        id: targetKey,
        profileId: profile.id,
        name: profile.name,
        role: profile.role || baseChar.role,
        identity: profile.identity || baseChar.identity,
        description: profile.description || baseChar.description,
        personality: profile.personality || baseChar.personality,
        speakingStyle: profile.speakingStyle || baseChar.speakingStyle,
        characterSetting: profile.characterSetting || baseChar.characterSetting,
        homeSceneId: homeScene?.id || baseChar.homeSceneId || null,
        currentSceneId: baseChar.currentSceneId || homeScene?.id || null,
        currentLocationKey: baseChar.currentLocationKey || homeScene?.locationKey || null,
        mobilityMode:
          baseChar.mobilityMode === "following" ? "following" : "mobile",
        activityLocations: mergedActivityLocations,
        routineProfile: {
          ...(profile.routineProfile || {}),
          ...(baseChar.routineProfile || {}),
          preferredSceneIds,
        },
        updatedAt: now,
      };
    }

    return {
      ...opening,
      worldCharacters: nextWorldChars,
    };
  });

  return {
    ...scenario,
    openingScenes,
  };
}
