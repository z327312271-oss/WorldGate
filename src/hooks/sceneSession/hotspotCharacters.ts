import type { SceneHotspot, SceneSnapshot, WorldCharacterState } from "../../types/game";
import { createSceneActivityLocation } from "../../lib/characterDossiers";
import {
  createWorldCharacterId,
  isFollowingPlayer,
  isNavigationCharacterName,
  isNavigationHotspot,
} from "../../lib/worldCharacters";
import { normalizeInteractiveEntityKind } from "./interactionTargets";
import { findWorldCharacterRecordId } from "./characterLookup";
import { hasFormalCharacterSchedule } from "../../lib/characterSchedules";

function inferCharacterActivityTagsFromScene(scene: SceneSnapshot) {
  const tags = [
    ...(Array.isArray(scene.sceneTags) ? scene.sceneTags : []),
    scene.explorationPlan?.spaceTopology,
    scene.explorationPlan?.role,
  ]
    .map((tag) => String(tag || "").trim().toLowerCase())
    .filter(Boolean);
  return Array.from(new Set(tags)).slice(0, 8);
}

export function getHotspotCharacterStateLabel(hotspot: SceneHotspot, fallback = "") {
  const fullLabel = String(hotspot.label || "").trim();
  const actionLabel = fullLabel.includes("：")
    ? fullLabel.split("：").slice(1).join("：").trim()
    : hotspot.type === "visual_patch"
      ? fullLabel
      : "";
  return [actionLabel, fallback]
    .map((value) => String(value || "").trim())
    .find((value) => value && !(
      /^[a-z0-9_-]+$/i.test(value) &&
      (value.includes("__") || /(?:^|_)s\d+$/i.test(value))
    )) || "在这里活动";
}

export function registerSceneHotspotCharacters(
  scene: SceneSnapshot,
  currentCharacters: Record<string, WorldCharacterState>,
  options: { forcePresent?: boolean } = {},
) {
  const now = Date.now();
  const next = { ...currentCharacters };
  let changed = false;
  const activityTags = inferCharacterActivityTagsFromScene(scene);
  const sceneLocation = createSceneActivityLocation(scene, "home");
  for (const hotspot of scene.hotspots || []) {
    if (hotspot.visible === false || hotspot.generationStatus === "failed") continue;
    if (hotspot.type === "visual_patch" && hotspot.patchVisible === false) continue;
    if (isNavigationHotspot(hotspot)) continue;
    if (isNavigationCharacterName(hotspot.characterName || hotspot.entityName || hotspot.label)) continue;
    if (normalizeInteractiveEntityKind(hotspot.entityKind) !== "character" && !hotspot.characterName) continue;
    const name = String(hotspot.characterName || hotspot.entityName || hotspot.label || "").trim();
    if (!name) continue;
    const id =
      findWorldCharacterRecordId(next, hotspot.characterId, name) ||
      hotspot.characterId ||
      createWorldCharacterId(name);
    const existing = next[id];
    if (hasFormalCharacterSchedule(existing) || isFollowingPlayer(existing)) continue;
    const stateLabel = getHotspotCharacterStateLabel(hotspot, existing?.currentStateLabel || "");
    next[id] = {
      ...(existing || {}),
      id,
      name: existing?.name || name,
      profileId: existing?.profileId || hotspot.characterId || null,
      currentSceneId: options.forcePresent ? scene.id : existing?.currentSceneId ?? scene.id,
      currentLocationKey: options.forcePresent ? scene.locationKey : existing?.currentLocationKey ?? scene.locationKey,
      currentStateId: options.forcePresent
        ? hotspot.characterStateId || existing?.currentStateId || hotspot.id
        : existing?.currentStateId || hotspot.characterStateId || hotspot.id,
      currentStateLabel: options.forcePresent
        ? stateLabel
        : getHotspotCharacterStateLabel(hotspot, existing?.currentStateLabel || stateLabel),
      homeSceneId: existing?.homeSceneId ?? scene.id,
      homeLocationKey: existing?.homeLocationKey ?? scene.locationKey,
      activityTags: existing?.activityTags?.length ? existing.activityTags : activityTags,
      activityLocations: existing?.activityLocations?.length
        ? existing.activityLocations
        : sceneLocation
          ? [sceneLocation]
          : [],
      mobilityMode: existing?.mobilityMode || "fixed",
      appearanceFrequency: existing?.appearanceFrequency || (hotspot.characterStatePackageId ? "common" : "occasional"),
      importance: existing?.importance || "temporary",
      presence: options.forcePresent ? "present" : existing?.presence || "present",
      autoMove: existing?.autoMove ?? false,
      source: existing?.source || (hotspot.characterStatePackageId ? "character_state_package" : "manual"),
      updatedAt: now,
      lastSeenAt: now,
    };
    changed = true;
  }
  return changed ? next : currentCharacters;
}

export function isRuntimeRegionCharacterScene(scene: SceneSnapshot) {
  return (
    Number(scene.state?.flags?.runtimeRegionContractVersion || 0) >= 3 &&
    scene.state?.flags?.runtimeRegionSlot === "character"
  );
}

export function getVisibleStatePackageCharacterIds(scene: SceneSnapshot) {
  return Array.from(
    new Set(
      (scene.hotspots || [])
        .filter((hotspot) => {
          if (!hotspot.characterStatePackageId || !hotspot.characterId) return false;
          if (normalizeInteractiveEntityKind(hotspot.entityKind) !== "character") return false;
          if (hotspot.type === "visual_patch") return hotspot.patchVisible !== false;
          return hotspot.visible !== false;
        })
        .map((hotspot) => String(hotspot.characterId || "").trim())
        .filter(Boolean),
    ),
  );
}
