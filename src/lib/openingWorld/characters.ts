import { creatorRoutineAction } from "../../../shared/creatorStagingRoutine";
import { resolveCharacterSceneConflicts } from ".././characterSceneConflicts";
import type { CharacterStateCandidate, CharacterStateCandidatePlan, CharacterStatePackageResult, Scenario, ScenarioPresetLocation, SceneDirectorEntityRole, SceneHotspot, SceneObject, SceneSnapshot, WorldCharacterState } from "../../types/game";
import { getPanoramaReferenceDepth } from ".././panoramaLineage";
import { normalizeActivityLocations } from ".././characterDossiers";
import { createWorldCharacterId } from ".././worldCharacters";
import { materializeCreatorCharacterSchedules } from ".././characterSchedules";
import { worldStartMinutesForTimeOfDay } from ".././worldRuntime";
import { resolveCharacterDesignKey } from "../../../shared/characterPatchFreshness";
import { mergeExistingOpeningCharacters, buildCreatorVisualPromptSignature, cleanText, makeSafeId, createHotspotId, clampUnit, parseImageSize, getSceneImage } from "./openingUtils";



export function applyCreatorRosterSceneAssignments(params: {
  scenario: Scenario;
  worldCharacters: Record<string, WorldCharacterState>;
  locationScenes: Array<{
    locationId: string;
    sceneId: string;
    locationKey?: string | null;
    title?: string;
  }>;
  now: number;
}) {
  const roster = params.scenario.creativeBrief?.characterRoster || [];
  if (!roster.length || !params.locationScenes.length) return params.worldCharacters;
  const sceneByLocationId = new Map(
    params.locationScenes.map((item) => [item.locationId, item]),
  );
  let next = params.worldCharacters;

  roster.forEach((entry) => {
    const characterEntry = Object.entries(next).find(
      ([characterId, character]) =>
        characterId === entry.id ||
        character.id === entry.id ||
        character.profileId === entry.id ||
        character.name.trim().toLocaleLowerCase() === entry.name.trim().toLocaleLowerCase(),
    );
    if (!characterEntry) return;
    const primaryScene = entry.primaryLocationId
      ? sceneByLocationId.get(entry.primaryLocationId)
      : undefined;
    const frequentScenes = (entry.frequentLocationIds || [])
      .map((locationId) => sceneByLocationId.get(locationId))
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
    if (!primaryScene && !frequentScenes.length) return;

    const [characterId, character] = characterEntry;
    const rosterActivityLocations = [
      primaryScene
        ? {
            sceneId: primaryScene.sceneId,
            locationKey: primaryScene.locationKey || null,
            title: primaryScene.title,
            weight: Math.max(1, Math.min(1000, Math.round(
              Number(entry.activityLocationWeights?.[entry.primaryLocationId || ""]) || 100,
            ))),
            source: "scene" as const,
            updatedAt: params.now,
          }
        : null,
      ...frequentScenes.map((scene) => ({
        sceneId: scene.sceneId,
        locationKey: scene.locationKey || null,
        title: scene.title,
        weight: Math.max(1, Math.min(1000, Math.round(
          Number(entry.activityLocationWeights?.[
            (entry.frequentLocationIds || []).find((locationId) => sceneByLocationId.get(locationId)?.sceneId === scene.sceneId) || ""
          ]) || 70,
        ))),
        source: "scene" as const,
        updatedAt: params.now,
      })),
    ].filter(Boolean);
    if (next === params.worldCharacters) next = { ...params.worldCharacters };
    next[characterId] = {
      ...character,
      ...(primaryScene
        ? {
            currentSceneId: primaryScene.sceneId,
            currentLocationKey: primaryScene.locationKey || null,
            presence: "present" as const,
          }
        : {}),
      activityLocations: normalizeActivityLocations(
        rosterActivityLocations,
        character.activityLocations,
      ),
      updatedAt: Math.max(character.updatedAt || 0, params.now),
    };
  });

  return next;
}


export function creatorLocationKind(location: ScenarioPresetLocation) {
  const text = [location.name, location.description, location.role, location.interactionFocus]
    .filter(Boolean)
    .join(" ");
  if (/房间|居所|住宅|屋内|室内|书房|厨房|工房|店内|大厅|客厅|room|house|home|shop/i.test(text)) {
    return "indoor" as const;
  }
  if (/拜殿|殿堂|祭坛|礼拜|圣所|altar|sanctuary/i.test(text)) {
    return "sacred" as const;
  }
  if (/道路|街|巷|路口|小路|山道|参道|入口|门口|通道|走廊|桥|gate|road|path|corridor/i.test(text)) {
    return "transit" as const;
  }
  if (
    /神社|寺|教堂|shrine|temple|church/i.test(text)
    && !/森林|林地|荒野|草地|湖|河|海|山坡|前庭|户外|边界|forest|wood|field|lake|river|mountain|garden/i.test(text)
  ) {
    return "sacred" as const;
  }
  if (/森林|林地|荒野|草地|湖|河|海|山|庭院|前庭|户外|forest|wood|field|lake|river|mountain|garden/i.test(text)) {
    return "outdoor" as const;
  }
  return "general" as const;
}


export function stableCreatorActionIndex(profile: Scenario["characterProfiles"][number], locationId: string, variantIndex: number) {
  const source = `${profile.id}:${locationId}`;
  const hash = Array.from(source).reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return Math.abs(hash + variantIndex) % 3;
}


export function creatorCharacterAction(
  profile: Scenario["characterProfiles"][number],
  isPrimary: boolean,
  location: ScenarioPresetLocation,
  variantIndex: number,
  usedActions: string[] = [],
) {
  const identity = [profile.role, profile.identity, profile.description]
    .filter(Boolean)
    .join(" ");
  const kind = creatorLocationKind(location);
  const choose = (options: string[]) => {
    const start = (stableCreatorActionIndex(profile, location.id, variantIndex) + (isPrimary ? 0 : 1)) % options.length;
    return options.find((option, offset) => !usedActions.includes(option) && offset === start)
      || options.find((option) => !usedActions.includes(option))
      || options[start];
  };

  if (/守卫|守门|门卫|护卫|警卫|巡逻|哨兵|guard|watch/i.test(identity)) {
    return choose(["站在一旁观察四周。", "沿一侧留意周围动静。", "在附近查看通行情况。"]);
  }
  if (/记者|新闻|摄影|记录|调查|journal|report|photo/i.test(identity)) {
    return choose(["记录眼前所见。", "低头查看手里的记录。", "在附近观察周围。"]);
  }
  if (/商人|店员|摊主|老板|交易|merchant|shop|seller/i.test(identity)) {
    return choose(["整理随身带着的货物。", "查看手边的货物。", "在一旁照看货物。"]);
  }
  if (/学者|研究|法师|术士|wizard|mage|research|scholar/i.test(identity)) {
    return choose(["低头查看手里的记录。", "翻看手里的书页。", "在附近观察环境。"]);
  }
  if (/工匠|铁匠|修理|机械|制作|craft|smith|mechanic/i.test(identity)) {
    return choose(["检查手边的工具。", "整理随身带着的材料。", "处理手边的小物件。"]);
  }
  if (/医生|医师|治疗|药剂|护士|doctor|healer|medic/i.test(identity)) {
    return choose(["整理随身带着的用品。", "查看手里的药瓶。", "在一旁照看用品。"]);
  }
  if (/厨师|料理|烹饪|cook|chef/i.test(identity)) {
    return choose(["准备手边的食物。", "整理手边的餐具。", "查看手边的食材。"]);
  }

  if (kind === "transit") {
    return choose(["沿着一侧缓步经过。", "在一侧停步看看。", "顺着通道慢慢走过。"]);
  }
  if (kind === "indoor") {
    return choose(["整理身边的物品。", "低头查看手里的东西。", "在一旁短暂休息。"]);
  }
  if (kind === "outdoor") {
    return choose(["沿着边缘慢慢走过。", "在附近停步查看。", "从一旁安静经过。"]);
  }
  if (kind === "sacred") {
    return choose(["整理身边的供品。", "在一旁安静等候。", "低头查看手里的记录。"]);
  }
  return choose(["沿一侧缓步经过。", "在附近停步查看。", "整理身边的物品。"]);
}


export function buildCreatorCharacterStatesByLocationId(
  scenario: Scenario,
  locations: ScenarioPresetLocation[],
) {
  const locationIds = new Set(locations.map((location) => location.id));
  const profileById = new Map((scenario.characterProfiles || []).map((profile) => [profile.id, profile]));
  const profileByName = new Map(
    (scenario.characterProfiles || []).map((profile) => [profile.name.trim().toLocaleLowerCase(), profile]),
  );
  const result: Record<string, CharacterStateCandidatePlan[]> = {};
  const fixedActions = new Map<CharacterStateCandidatePlan, string>();
  for (const entry of scenario.creativeBrief?.characterRoster || []) {
    const profile = profileById.get(entry.id) || profileByName.get(entry.name.trim().toLocaleLowerCase());
    if (!profile) continue;
    const assignedLocationIds = Array.from(new Set([
      entry.primaryLocationId,
      ...(entry.frequentLocationIds || []),
    ].filter(Boolean))) as string[];
    for (const locationId of assignedLocationIds) {
      if (!locationIds.has(locationId)) continue;
      const isPrimary = locationId === entry.primaryLocationId;
      const candidates = result[locationId] || [];
      const location = locations.find((item) => item.id === locationId);
      if (!location) continue;
      const edit = scenario.creativeBrief?.creatorCharacterActionEditsByLocationId?.[locationId];
      const fixed = edit ? undefined : creatorRoutineAction(locationId, profile, entry);
      const visualDescription = fixed ? `${fixed}。` : creatorCharacterAction(
        profile,
        isPrimary,
        location,
        candidates.length,
        candidates.map((candidate) => candidate.visualDescription),
      );
      const candidate: CharacterStateCandidatePlan = {
        id: `creator_${makeSafeId(profile.id, "character")}_${makeSafeId(locationId, "location")}`,
        entityKind: "character",
        entityName: profile.name,
        interactionMode: "dialogue",
        characterId: profile.id,
        characterName: profile.name,
        stateLabel: fixed || visualDescription.replace(/[。！？!?]$/, ""),
        visualDescription,
        ...(fixed ? { actionSource: "routine" as const } : {}),
        dialogueContext: [profile.personality, profile.speakingStyle].filter(Boolean).join(" "),
        initiallyActive: false,
      };
      candidates.push(candidate);
      if (fixed) fixedActions.set(candidate, fixed);
      result[locationId] = candidates;
    }
  }
  const plannedActions = scenario.creativeBrief?.creatorCharacterActionsByLocationId || {};
  for (const [locationId, candidates] of Object.entries(result)) {
    const saved = plannedActions[locationId] || [];
    const edit = scenario.creativeBrief?.creatorCharacterActionEditsByLocationId?.[locationId];
    const inputSignature = edit ? creatorCharacterActionInputSignature(scenario, locationId, edit) : "";
    const allDirectRoutine = !edit && candidates.length > 0 && candidates.every((candidate) => fixedActions.has(candidate));
    const canReuse = !allDirectRoutine && creatorCharacterStatePlanMatches(candidates, saved) && candidates.every((candidate) => {
      const fixed = fixedActions.get(candidate);
      const old = saved.find((item) => item.id === candidate.id);
      return !fixed || (old?.stateLabel === fixed && old.visualDescription === candidate.visualDescription);
    });
    result[locationId] = candidates.map((candidate) => {
      const planned = saved.find((item) => item.id === candidate.id);
      return {
        ...candidate,
        ...(canReuse && planned ? {
          stateLabel: planned.stateLabel,
          visualDescription: planned.visualDescription,
          preferredZone: planned.preferredZone,
          placementPoint2d: planned.placementPoint2d,
        } : {}),
        ...(edit ? { creatorActionRevision: edit.inputSignature === inputSignature
          ? edit.revision : `${edit.revision}:stale:${inputSignature}` } : {}),
      };
    });
  }
  return result;
}


export function creatorCharacterActionInputSignature(
  scenario: Scenario,
  locationId: string,
  edit: { message: string; instruction: string; targetCharacterId?: string },
) {
  const location = scenario.presetLocations?.find(item => item.id === locationId);
  const scene = (scenario.openingScenes || []).flatMap(opening =>
    [opening.scene, ...(opening.scenes || [])],
  ).find(item => item.state?.flags?.presetLocationId === locationId);
  const roster = (scenario.creativeBrief?.characterRoster || []).filter(entry =>
    entry.primaryLocationId === locationId || entry.frequentLocationIds?.includes(locationId));
  const profiles = (scenario.characterProfiles || []).filter(profile =>
    roster.some(entry => entry.id === profile.id || entry.name === profile.name));
  const region = scenario.mapRegions?.find(region => region.id === location?.regionId);
  return buildCreatorVisualPromptSignature(JSON.stringify({
    message: edit.message, instruction: edit.instruction, targetCharacterId: edit.targetCharacterId,
    world: [scenario.title, scenario.description, scenario.systemPrompt,
      scenario.creativeBrief?.wish, scenario.creativeBrief?.planText],
    region: region && { id: region.id, name: region.name, description: region.description, visualGuide: region.visualGuide },
    location,
    baseImageUrl: scene && getSceneImage(scene)?.url,
    characters: profiles.map(profile => ({
      id: profile.id, name: profile.name, identity: profile.identity, role: profile.role,
      description: profile.description, personality: profile.personality, presenceRules: profile.presenceRules,
      appearance: profile.appearance, speakingStyle: profile.speakingStyle,
      selectedReferenceId: profile.artProfile?.selectedReferenceId,
      references: profile.referenceImages?.map(reference => ({ id: reference.id, image: reference.image })),
    })),
  }), []);
}


export function creatorCharacterStatePlanMatches(
  requiredStates: CharacterStateCandidatePlan[],
  plannedStates: CharacterStateCandidatePlan[] | undefined,
) {
  if (!plannedStates || requiredStates.length !== plannedStates.length) return false;
  const plannedById = new Map(plannedStates.map((state) => [state.id, state]));
  return requiredStates.every((required) => {
    const planned = plannedById.get(required.id);
    return Boolean(
      planned &&
      planned.characterId === required.characterId &&
      planned.characterName === required.characterName &&
      planned.stateLabel.trim() &&
      planned.visualDescription.trim() &&
      Array.isArray(planned.placementPoint2d) &&
      planned.placementPoint2d.length === 2 &&
      planned.placementPoint2d.every(coordinate => typeof coordinate === "number"
        && Number.isFinite(coordinate) && coordinate >= 0 && coordinate <= 1000),
    );
  });
}


export function getCreatorCharacterStateCoverage(
  scene: SceneSnapshot | undefined,
  requiredStates: CharacterStateCandidatePlan[],
) {
  const patches = (scene?.hotspots || []).filter(
    (hotspot) => hotspot.type === "visual_patch" && Boolean(hotspot.patchImageUrl),
  );
  const generatedStateIds = new Set(
    patches.map((hotspot) => String(hotspot.characterStateId || "").trim()).filter(Boolean),
  );
  const generatedCharacterIds = new Set(
    patches.map((hotspot) => String(hotspot.characterId || "").trim()).filter(Boolean),
  );
  const generatedCharacterNames = new Set(
    patches
      .map((hotspot) => String(hotspot.characterName || hotspot.entityName || "").trim().toLocaleLowerCase())
      .filter(Boolean),
  );
  const matchedStates = requiredStates.filter((state) =>
    (!state.creatorActionRevision || scene?.state?.flags?.creatorCharacterActionRevision === state.creatorActionRevision) &&
    (generatedStateIds.has(state.id) ||
    Boolean(state.characterId && generatedCharacterIds.has(state.characterId)) ||
    generatedCharacterNames.has(state.characterName.trim().toLocaleLowerCase())),
  );
  const missingStates = requiredStates.filter((state) => !matchedStates.includes(state));
  return {
    patches,
    matchedStates,
    missingStates,
    complete: requiredStates.length > 0 && missingStates.length === 0,
  };
}


export function createSelectionFromTextureRect(
  rect: CharacterStateCandidate["rect"],
  baseWidth: number,
  baseHeight: number,
) {
  const width = Math.max(0.035, Math.min(0.3, rect.width / Math.max(1, baseWidth)));
  const height = Math.max(0.055, Math.min(0.42, rect.height / Math.max(1, baseHeight)));
  return {
    x: Math.max(0, Math.min(1 - width, rect.x / Math.max(1, baseWidth))),
    y: Math.max(0, Math.min(1 - height, rect.y / Math.max(1, baseHeight))),
    width,
    height,
  };
}


export function textureRectToWorldPosition(
  rect: CharacterStateCandidate["rect"],
  baseWidth: number,
  baseHeight: number,
) {
  const centerX = ((rect.x + rect.width / 2) % baseWidth + baseWidth) % baseWidth;
  const centerY = Math.max(0, Math.min(baseHeight, rect.y + rect.height / 2));
  return {
    yaw: ((centerX / Math.max(1, baseWidth)) - 0.5) * Math.PI * 2,
    pitch: Math.PI / 2 - (centerY / Math.max(1, baseHeight)) * Math.PI,
  };
}


export function textureRectToWorldBounds(
  rect: CharacterStateCandidate["rect"],
  baseWidth: number,
  baseHeight: number,
) {
  const minX = ((rect.x % baseWidth) + baseWidth) % baseWidth;
  const maxX = ((rect.x + rect.width) % baseWidth + baseWidth) % baseWidth;
  const topY = Math.max(0, Math.min(baseHeight, rect.y));
  const bottomY = Math.max(0, Math.min(baseHeight, rect.y + rect.height));
  return {
    minYaw: (minX / Math.max(1, baseWidth) - 0.5) * Math.PI * 2,
    maxYaw: (maxX / Math.max(1, baseWidth) - 0.5) * Math.PI * 2,
    minPitch: Math.PI / 2 - (bottomY / Math.max(1, baseHeight)) * Math.PI,
    maxPitch: Math.PI / 2 - (topY / Math.max(1, baseHeight)) * Math.PI,
  };
}


export const openingInteractiveEntityKinds = new Set<SceneDirectorEntityRole>([
  "character",
  "item",
  "mechanism",
  "clue",
  "threat",
  "background",
]);


export function normalizeOpeningEntityKind(value: unknown): SceneDirectorEntityRole {
  const normalized = String(value || "").trim().toLowerCase() as SceneDirectorEntityRole;
  return openingInteractiveEntityKinds.has(normalized) ? normalized : "character";
}


export function normalizeOpeningInteractionMode(
  value: unknown,
  entityKind: SceneDirectorEntityRole,
): "dialogue" | "inspect" | "use" {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "dialogue" || normalized === "inspect" || normalized === "use") return normalized;
  if (entityKind === "character" || entityKind === "threat") return "dialogue";
  if (entityKind === "mechanism") return "use";
  return "inspect";
}


export function openingEntityLabel(
  entityKind: SceneDirectorEntityRole,
  entityName: string,
  interactionMode: "dialogue" | "inspect" | "use",
) {
  if (entityKind === "character") return `互动 ${entityName}`;
  if (interactionMode === "use" || entityKind === "mechanism") return `操作 ${entityName}`;
  if (entityKind === "threat") return `应对 ${entityName}`;
  return `查看 ${entityName}`;
}


export function openingEntityContent(
  entityKind: SceneDirectorEntityRole,
  entityName: string,
  interactionMode: "dialogue" | "inspect" | "use",
) {
  if (entityKind === "character") return `和${entityName}互动。`;
  if (interactionMode === "use" || entityKind === "mechanism") return `操作${entityName}。`;
  if (entityKind === "threat") return `应对${entityName}。`;
  return `查看${entityName}。`;
}


export function chooseVisibleCharacterStates(candidates: CharacterStateCandidate[]) {
  const byEntity = new Map<string, CharacterStateCandidate[]>();
  for (const candidate of candidates) {
    const entityKind = normalizeOpeningEntityKind(candidate.entityKind);
    const entityName = cleanText(candidate.entityName || candidate.characterName, 60) || "entity";
    const entityId =
      entityKind === "character"
        ? cleanText(candidate.characterId, 60) || createWorldCharacterId(entityName)
        : `${entityKind}:${candidate.id}`;
    const group = byEntity.get(entityId) || [];
    group.push(candidate);
    byEntity.set(entityId, group);
  }

  const selected = new Set<string>();
  for (const group of byEntity.values()) {
    const item =
      group.find((candidate) => candidate.initiallyActive && candidate.quality === "good") ||
      group.find((candidate) => candidate.quality === "good") ||
      group[0];
    if (item) selected.add(item.id);
  }
  return selected;
}


export function chooseOneCharacterPatchPerScene(candidates: CharacterStateCandidate[]) {
  const byCharacter = new Map<string, CharacterStateCandidate[]>();
  for (const candidate of candidates) {
    if (normalizeOpeningEntityKind(candidate.entityKind) !== "character") continue;
    const key = cleanText(candidate.characterId || candidate.characterName || candidate.entityName, 80)
      .toLocaleLowerCase();
    if (!key) continue;
    const group = byCharacter.get(key) || [];
    group.push(candidate);
    byCharacter.set(key, group);
  }
  const keptIds = new Set<string>();
  for (const group of byCharacter.values()) {
    const kept =
      group.find((candidate) => candidate.initiallyActive && candidate.quality === "good") ||
      group.find((candidate) => candidate.quality === "good") ||
      group[0];
    if (kept) keptIds.add(kept.id);
  }
  return candidates.filter((candidate) =>
    normalizeOpeningEntityKind(candidate.entityKind) !== "character" || keptIds.has(candidate.id),
  );
}


export function applyCharacterPackageToOpeningScene(params: {
  scene: SceneSnapshot;
  result: CharacterStatePackageResult;
  worldCharacters: Record<string, WorldCharacterState>;
  characterProfiles?: Scenario["characterProfiles"];
}) {
  const { scene, result, worldCharacters } = params;
  const cleanBackgroundImage = result.cleanBackgroundImage;
  const baseImage = cleanBackgroundImage || getSceneImage(scene);
  const baseSize = parseImageSize(baseImage?.size || result.materialImage.size);
  const packageId = result.materialImage.id;
  const patchBaseImageId = cleanBackgroundImage?.id || scene.activeImageId;
  const sceneCandidates = chooseOneCharacterPatchPerScene(result.candidates);
  const visibleCandidateIds = chooseVisibleCharacterStates(sceneCandidates);
  const now = Date.now();
  const nextHotspots: SceneHotspot[] = [];
  const nextObjects: SceneObject[] = [];
  const nextWorldCharacters = { ...worldCharacters };

  for (const candidate of sceneCandidates) {
    const rect = candidate.patchTextureRect || candidate.rect;
    if (!rect) continue;
    const entityKind = normalizeOpeningEntityKind(candidate.entityKind);
    const entityName = cleanText(candidate.entityName || candidate.characterName, 30) || "互动对象";
    const interactionMode = normalizeOpeningInteractionMode(candidate.interactionMode, entityKind);
    const isCharacterEntity = entityKind === "character";
    const selection = createSelectionFromTextureRect(rect, baseSize.width, baseSize.height);
    const worldPosition = textureRectToWorldPosition(rect, baseSize.width, baseSize.height);
    const worldBounds = textureRectToWorldBounds(rect, baseSize.width, baseSize.height);
    const profileCharacterId =
      isCharacterEntity
        ? cleanText(candidate.characterId, 60) || createWorldCharacterId(entityName)
        : "";
    const existingWorldCharacterEntry = isCharacterEntity
      ? Object.entries(nextWorldCharacters).find(
          ([key, character]) =>
            key === profileCharacterId ||
            character.profileId === profileCharacterId ||
            character.name === entityName,
        )
      : undefined;
    // Hotspots and objects use the runtime world-character key. A state package
    // often returns the scenario profile id instead (e.g. profile_x vs char_*).
    const characterId = isCharacterEntity
      ? existingWorldCharacterEntry?.[0] || profileCharacterId
      : "";
    const patchHotspotId = createHotspotId("opening_char_patch");
    const dialogueHotspotId = createHotspotId("opening_char_dialogue");
    const patchVisible = visibleCandidateIds.has(candidate.id);
    const labelName = entityName;
    const stateLabel = cleanText(candidate.stateLabel, 28) || "当前状态";
    const material = result.materialImages?.find(image => image.id === candidate.materialImageId) || result.materialImage;
    const patchImageUrl = candidate.patchImageUrl || material.url;
    const patchTextureRect = candidate.patchTextureRect || rect;
    const patchHotspot: SceneHotspot = {
      id: patchHotspotId,
      type: "visual_patch",
      label: `${labelName}：${stateLabel}`,
      x: selection.x + selection.width / 2,
      y: selection.y + selection.height / 2,
      yaw: worldPosition.yaw,
      pitch: worldPosition.pitch,
      width: selection.width,
      height: selection.height,
      bounds: {
        minX: clampUnit(selection.x),
        maxX: clampUnit(selection.x + selection.width),
        minY: clampUnit(selection.y),
        maxY: clampUnit(selection.y + selection.height),
        ...worldBounds,
      },
      content: candidate.description || `${labelName}处于“${stateLabel}”状态。`,
      sourceSceneId: scene.id,
      createdByAction: "开局世界包互动对象状态包",
      createdAt: now,
      expandedByDefault: false,
      patchImageId: material.id,
      patchImageUrl,
      patchImageSize: candidate.patchImageSize || baseSize,
      patchTextureRect,
      ...(candidate.patchSilhouetteUrl ? { patchSilhouetteUrl: candidate.patchSilhouetteUrl } : {}),
      baseImageId: patchBaseImageId,
      patchVisible,
      entityKind,
      entityName,
      interactionMode,
      characterName: isCharacterEntity ? labelName : undefined,
      characterId: isCharacterEntity ? characterId : undefined,
      characterStatePackageId: packageId,
      characterStateId: candidate.id,
      sourceDesignKey: isCharacterEntity
        ? resolveCharacterDesignKey({
            characterId,
            characterName: labelName,
            profiles: params.characterProfiles,
            worldCharacters: nextWorldCharacters,
          }) || undefined
        : undefined,
      conflictingStateIds: candidate.conflictingStateIds,
    };
    const initialInteractionText = cleanText(
      candidate.initialInteractionText ||
        candidate.interactionContext ||
        candidate.dialogueContext ||
        (isCharacterEntity
          ? `${labelName}正处于“${stateLabel}”状态，注意到你靠近后给出了回应。`
          : `${labelName}处于“${stateLabel}”状态，可以进一步${interactionMode === "use" ? "操作" : "查看"}。`),
      420,
    );
    const dialogueHotspot: SceneHotspot = {
      id: dialogueHotspotId,
      type: "dialogue",
      label: openingEntityLabel(entityKind, labelName, interactionMode),
      x: patchHotspot.x,
      y: patchHotspot.y,
      yaw: patchHotspot.yaw,
      pitch: patchHotspot.pitch,
      width: patchHotspot.width,
      height: patchHotspot.height,
      bounds: patchHotspot.bounds,
      content:
        initialInteractionText ||
        `${openingEntityContent(entityKind, labelName, interactionMode)}当前状态：${stateLabel}。`,
      sourceSceneId: scene.id,
      baseImageId: patchBaseImageId,
      entityKind,
      entityName,
      interactionMode,
      characterName: labelName,
      characterId: isCharacterEntity ? characterId : undefined,
      visible: patchVisible,
      linkedPatchHotspotId: patchHotspotId,
      dialogueHistory: [],
      dialogueSettings: {
        tailSide: "auto",
        width: 332,
        opacity: 82,
        offsetX: 0,
        offsetY: 0,
      },
      characterStatePackageId: packageId,
      characterStateId: candidate.id,
      createdByAction: `开局世界包互动：${labelName} / ${stateLabel}`,
      createdAt: now,
      expandedByDefault: false,
    };
    nextHotspots.push(patchHotspot, dialogueHotspot);
    nextObjects.push(
      {
        id: patchHotspot.id,
        name: patchHotspot.label,
        description: patchHotspot.content || "",
        state: {
          hotspotType: patchHotspot.type,
          entityKind,
          entityName,
          interactionMode,
          characterName: labelName,
          characterId: isCharacterEntity ? characterId : undefined,
          stateLabel,
          packageId,
          stateId: candidate.id,
          quality: candidate.quality,
          visible: patchVisible,
        },
      },
      {
        id: dialogueHotspot.id,
        name: dialogueHotspot.label,
        description: dialogueHotspot.content || "",
        state: {
          hotspotType: dialogueHotspot.type,
          entityKind,
          entityName,
          interactionMode,
          characterName: labelName,
          characterId: isCharacterEntity ? characterId : undefined,
          stateLabel,
          packageId,
          stateId: candidate.id,
          linkedPatchHotspotId: patchHotspot.id,
          visible: patchVisible,
        },
      },
    );

    if (patchVisible && isCharacterEntity && characterId) {
      const worldCharacterKey = existingWorldCharacterEntry?.[0] || characterId;
      nextWorldCharacters[worldCharacterKey] = {
        ...(existingWorldCharacterEntry?.[1] || {}),
        // Keep the runtime key/id when a package references the profile id.
        // The world-character map may use char_* ids while candidate.characterId
        // is the scenario profile id.
        id: existingWorldCharacterEntry?.[1]?.id || characterId,
        name: labelName,
        profileId: cleanText(candidate.characterId, 60) || profileCharacterId || null,
        currentSceneId: scene.id,
        currentLocationKey: scene.locationKey,
        presence: "present",
        currentStateId: candidate.id,
        currentStateLabel: stateLabel,
        autoMove: existingWorldCharacterEntry?.[1]?.autoMove ?? true,
        source: "character_state_package",
        updatedAt: now,
        lastSeenAt: now,
      };
    }
  }

  const nextScene: SceneSnapshot = {
    ...scene,
    imageVariants: [
      ...scene.imageVariants,
      ...(cleanBackgroundImage
        ? [
            {
              ...cleanBackgroundImage,
              sourceImageId: cleanBackgroundImage.sourceImageId || scene.activeImageId,
              ownerSceneId: scene.id,
              ownerLocationKey: scene.locationKey,
              generatedReason: "initial" as const,
              panoramaReferenceDepth:
                cleanBackgroundImage.panoramaReferenceDepth ??
                getPanoramaReferenceDepth(getSceneImage(scene)),
              panoramaReferenceMode:
                cleanBackgroundImage.panoramaReferenceMode ||
                getSceneImage(scene)?.panoramaReferenceMode ||
                "text",
              panoramaParentImageId:
                cleanBackgroundImage.panoramaParentImageId ??
                getSceneImage(scene)?.panoramaParentImageId,
            },
          ]
        : []),
      ...(result.materialImages || [result.materialImage]).map(image => ({
        ...image,
        ownerSceneId: scene.id,
        ownerLocationKey: scene.locationKey,
        generatedReason: "initial" as const,
        sourceImageId: cleanBackgroundImage?.id || scene.activeImageId,
        transient: true,
      })),
    ],
    activeImageId: cleanBackgroundImage?.id || scene.activeImageId,
    hotspots: [...(scene.hotspots || []), ...nextHotspots],
    objects: [...(scene.objects || []), ...nextObjects],
    directorPlan: result.directorPlan || scene.directorPlan || null,
  };

  const resolved = resolveCharacterSceneConflicts({ scenesById: { [nextScene.id]: nextScene }, worldCharacters: nextWorldCharacters });
  return { scene: resolved.scenesById[nextScene.id], worldCharacters: resolved.worldCharacters };
}


export function removeExistingCharacterPackage(scene: SceneSnapshot) {
  const packageIds = new Set(
    (scene.hotspots || [])
      .map((hotspot) => hotspot.characterStatePackageId)
      .filter(Boolean) as string[],
  );
  return {
    ...scene,
    imageVariants: (scene.imageVariants || []).filter((image) => !packageIds.has(image.id)),
    hotspots: (scene.hotspots || []).filter((hotspot) => !hotspot.characterStatePackageId),
    objects: (scene.objects || []).filter((object) => {
      const packageId = String((object.state as { packageId?: unknown } | undefined)?.packageId || "");
      return !packageId || !packageIds.has(packageId);
    }),
  };
}


// Removes only one person's painted-in patches and their dialogue hotspots.
// Other people in the scene keep their artwork (RULES.md P14: redraw only what
// changed). The package image is removed only when no remaining hotspot uses it.
export function removeCharacterFromScenePackages(
  scene: SceneSnapshot, characterId: string, characterName?: string, runtimeId?: string,
) {
  const matches = (hotspot: SceneHotspot) =>
    Boolean(hotspot.characterStatePackageId) &&
    hotspot.entityKind !== "item" &&
    (hotspot.characterId === characterId || (runtimeId && hotspot.characterId === runtimeId) ||
      (!hotspot.characterId && Boolean(characterName) && hotspot.characterName === characterName));
  const removedIds = new Set((scene.hotspots || []).filter(matches).map((hotspot) => hotspot.id));
  const hotspots = (scene.hotspots || []).filter((hotspot) => !removedIds.has(hotspot.id));
  const stillUsed = new Set(hotspots.map((hotspot) => hotspot.characterStatePackageId).filter(Boolean) as string[]);
  const removedPackages = new Set(
    (scene.hotspots || []).filter(matches).map((hotspot) => hotspot.characterStatePackageId).filter(Boolean) as string[],
  );
  const orphaned = new Set([...removedPackages].filter((id) => !stillUsed.has(id)));
  return {
    ...scene,
    imageVariants: (scene.imageVariants || []).filter((image) => !orphaned.has(image.id)),
    hotspots,
    objects: (scene.objects || []).filter((object) => !removedIds.has(object.id)),
  };
}


export function applyCreatorStatePackagesToScenario(params: {
  scenario: Scenario;
  resultsBySceneId: Record<string, CharacterStatePackageResult>;
  preserveCharacterAssignments?: boolean;
  // When set, only this person is replaced; everyone else in the scene is kept.
  onlyCharacterId?: string;
}) {
  let worldCharacters = mergeExistingOpeningCharacters(params.scenario);
  const openingScenes = (params.scenario.openingScenes || []).map((opening) => {
    const updateScene = (scene: SceneSnapshot) => {
      const result = params.resultsBySceneId[scene.id];
      if (!result) return scene;
      const onlyCharacterId = params.onlyCharacterId;
      const onlyCharacterName = onlyCharacterId
        ? params.scenario.characterProfiles?.find((profile) => profile.id === onlyCharacterId)?.name
          || worldCharacters[onlyCharacterId]?.name
        : undefined;
      // A single-person redraw must only return that person; anything else
      // would silently replace people who were not asked to change.
      if (onlyCharacterId && result.candidates.some((candidate) =>
        normalizeOpeningEntityKind(candidate.entityKind) === "character"
        && candidate.characterId !== onlyCharacterId
        && cleanText(candidate.characterName || candidate.entityName, 80) !== onlyCharacterName)) {
        throw new Error(`${scene.title}的单人重画返回了其他人物，原画面未改变。`);
      }
      // A creator selects a profile id, but imported worlds can already use
      // another runtime key on both the painted hotspot and its dialogue.
      const runtimeId = onlyCharacterId && !worldCharacters[onlyCharacterId]
        ? Object.keys(worldCharacters).find(key => worldCharacters[key].profileId === onlyCharacterId)
        : undefined;
      const applied = applyCharacterPackageToOpeningScene({
        scene: onlyCharacterId
          ? removeCharacterFromScenePackages(scene, onlyCharacterId, onlyCharacterName, runtimeId)
          : removeExistingCharacterPackage(scene),
        result,
        worldCharacters,
        characterProfiles: params.scenario.characterProfiles,
      });
      worldCharacters = applied.worldCharacters;
      const locationId = String(scene.state?.flags?.presetLocationId || "");
      const edit = params.scenario.creativeBrief?.creatorCharacterActionEditsByLocationId?.[locationId];
      if (edit) {
        const required = params.scenario.creativeBrief?.creatorCharacterActionsByLocationId?.[locationId] || [];
        if (!required.length || !getCreatorCharacterStateCoverage(applied.scene,
          required.map(({ creatorActionRevision: _revision, ...state }) => state)).complete) {
          throw new Error(`${scene.title}的新人物贴片不完整，旧图和待更新动作仍保留。`);
        }
        applied.scene = { ...applied.scene, state: { ...applied.scene.state, flags: {
          ...applied.scene.state?.flags, creatorCharacterActionRevision: edit.revision,
        } } };
      }
      return applied.scene;
    };
    return {
      ...opening,
      scene: updateScene(opening.scene),
      scenes: (opening.scenes || []).map(updateScene),
    };
  });
  const uniqueScenes = [
    ...new Map(
      openingScenes
        .flatMap((opening) => [opening.scene, ...(opening.scenes || [])])
        .map((scene) => [scene.id, scene]),
    ).values(),
  ];
  const edits = { ...params.scenario.creativeBrief?.creatorCharacterActionEditsByLocationId };
  for (const scene of uniqueScenes) {
    const locationId = String(scene.state?.flags?.presetLocationId || "");
    if (params.resultsBySceneId[scene.id] && edits[locationId]) {
      edits[locationId] = { ...edits[locationId], pendingVisual: false,
        inputSignature: creatorCharacterActionInputSignature(
          { ...params.scenario, openingScenes }, locationId, edits[locationId]),
      };
    }
  }
  const creativeBrief = params.scenario.creativeBrief && {
    ...params.scenario.creativeBrief,
    ...(Object.keys(edits).length ? { creatorCharacterActionEditsByLocationId: edits } : {}),
  };
  if (params.preserveCharacterAssignments) {
    // Refresh only action labels. Do not relocate characters or rebuild their schedules.
    const labels = new Map(uniqueScenes.filter(scene => params.resultsBySceneId[scene.id]).flatMap(scene =>
      (scene.hotspots || []).filter(h => h.type === "visual_patch" && h.characterStateId)
        .map(h => [`${scene.id}:${h.characterStateId}`, String(h.label || "").replace(/^.*?[：:]/, "").trim()] as const)));
    return { ...params.scenario, creativeBrief, openingScenes: openingScenes.map(opening => ({
      ...opening,
      worldCharacters: Object.fromEntries(Object.entries(opening.worldCharacters || {}).map(([id, character]) => {
        const label = labels.get(`${character.currentSceneId}:${character.currentStateId}`);
        const actions = character.schedule?.actions.map(action => {
          const stateLabel = labels.get(`${action.sceneId}:${action.stateId}`);
          return stateLabel ? { ...action, stateLabel } : action;
        });
        return [id, { ...character, ...(label ? { currentStateLabel: label } : {}),
          ...(actions && character.schedule ? { schedule: { ...character.schedule, actions } } : {}) }];
      })),
    })) };
  }
  worldCharacters = applyCreatorRosterSceneAssignments({
    scenario: params.scenario,
    worldCharacters,
    locationScenes: uniqueScenes.flatMap((scene) => {
      const locationId = String(scene.state?.flags?.presetLocationId || "").trim();
      return locationId
        ? [{ locationId, sceneId: scene.id, locationKey: scene.locationKey, title: scene.title }]
        : [];
    }),
    now: Date.now(),
  });
  const scheduled = materializeCreatorCharacterSchedules({
    scenarioId: params.scenario.id,
    roster: params.scenario.creativeBrief?.characterRoster || [],
    profiles: params.scenario.characterProfiles || [],
    scenesById: Object.fromEntries(uniqueScenes.map((scene) => [scene.id, scene])),
    worldCharacters,
    totalMinutes: worldStartMinutesForTimeOfDay(params.scenario.worldTimeOfDay),
    now: Date.now(),
  });
  return {
    ...params.scenario,
    creativeBrief,
    openingScenes: openingScenes.map((opening) => ({
      ...opening,
      scene: scheduled.scenesById[opening.scene.id] || opening.scene,
      scenes: (opening.scenes || []).map((scene) => scheduled.scenesById[scene.id] || scene),
      worldCharacters: scheduled.worldCharacters,
    })),
  };
}
