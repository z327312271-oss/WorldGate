import { sameJsonContent } from "../../lib/jsonContent";
import { hydrateSessionSnapshot, writeSessionPointer, readSessionSnapshot, writeSessionSnapshot, removeSessionSnapshot } from "./sessionStorageBlocks";
import {
  coalesceWorldCharacterIdentities,
  createWorldCharacterId,
  findWorldCharacterEntryForHotspot,
  getHotspotWorldCharacterId,
  getHotspotWorldCharacterName,
  normalizeWorldCharacterStateLabel,
} from "../../lib/worldCharacters";
import { normalizeEventBoard } from "../../lib/eventBoard";
import { normalizeWorldState } from "../../lib/worldState";
import { normalizeWorldExtensions } from "../../lib/worldExtensions";
import { sanitizeBaicangPortraitVariantsInData } from "../../lib/baicangPortraitCleanup";
import {
  repairStaleRuntimeRegionHotspots,
  repairWorldSaveSceneCollection,
  repairWorldSaveSession,
} from "../../lib/worldSaveRepair";
import {
  createSceneActivityLocation,
  getCharacterMobilityMode,
  migrateCharacterDossierFromRuntimeSources,
  normalizeActivityLocations,
} from "../../lib/characterDossiers";
import type {
  SceneHotspot,
  SceneSnapshot,
  WorldExtensions,
  WorldCharacterState,
  WorldSaveSession,
} from "../../types/game";
import {
  getUsableImageVariants,
  imageExplicitlyBelongsToScene,
  isFallbackImageVariant,
} from "./imageVariants";

const SESSION_STORAGE_PREFIX = "avgSceneSession";
export const SESSION_STORAGE_VERSION = 1;
export const WORLD_SAVE_SESSION_VERSION = 1;
const LAST_SESSION_SCENARIO_STORAGE_KEY = `${SESSION_STORAGE_PREFIX}:lastScenarioId`;

export type StoredSceneSession = WorldSaveSession;

const getSessionStorageKey = (scenarioId: string) =>
  `${SESSION_STORAGE_PREFIX}:${scenarioId || "default"}`;

function rememberLastStoredScenarioId(scenarioId: string) {
  if (typeof window === "undefined" || !scenarioId) return;
  try {
    sessionStorage.setItem(LAST_SESSION_SCENARIO_STORAGE_KEY, scenarioId);
  } catch {
    // Session recovery is best-effort; failure should not block gameplay.
  }
}

function stripLargeImageData(scene: SceneSnapshot): SceneSnapshot {
  const activeImageId = scene.activeImageId;
  const imageVariants = (scene.imageVariants || [])
    .filter((image) => !image.url?.startsWith("data:image"))
    .map((image) => ({ ...image }));
  const hotspots = (scene.hotspots || []).map((hotspot) => ({
    ...hotspot,
    patchImageUrl: hotspot.patchImageUrl?.startsWith("data:image")
      ? undefined
      : hotspot.patchImageUrl,
    compositeImageUrl: hotspot.compositeImageUrl?.startsWith("data:image")
      ? undefined
      : hotspot.compositeImageUrl,
  }));
  return {
    ...scene,
    hotspots,
    imageVariants,
    activeImageId: imageVariants.some((image) => image.id === activeImageId)
      ? activeImageId
      : undefined,
  };
}

function cleanSceneImageOwnership(scene: SceneSnapshot): SceneSnapshot {
  const usableImages = getUsableImageVariants(scene);
  const explicitOwnedIds = new Set(
    usableImages
      .filter((image) => imageExplicitlyBelongsToScene(image, scene))
      .map((image) => image.id),
  );

  if (!explicitOwnedIds.size) return scene;

  const imageVariants = (scene.imageVariants || []).filter((image) => {
    if (image.patchOfHotspotId || image.sourceImageId) return true;
    if (isFallbackImageVariant(image)) return true;
    return explicitOwnedIds.has(image.id);
  });
  const activeImageId = explicitOwnedIds.has(scene.activeImageId || "")
    ? scene.activeImageId
    : imageVariants
        .filter((image) => explicitOwnedIds.has(image.id))
        .at(-1)?.id;

  return {
    ...scene,
    imageVariants,
    activeImageId,
  };
}

export function cleanSceneCollectionImageOwnership(
  scenesById: Record<string, SceneSnapshot>,
) {
  return Object.fromEntries(
    Object.entries(scenesById).map(([sceneId, scene]) => [
      sceneId,
      cleanSceneImageOwnership(scene),
    ]),
  );
}

export function createStoredScenes(
  scenesById: Record<string, SceneSnapshot>,
) {
  const cleaned = cleanSceneCollectionImageOwnership(scenesById);
  const repairedScenes = repairWorldSaveSceneCollection(cleaned).data;
  return Object.fromEntries(
    Object.entries(repairedScenes).map(([sceneId, scene]) => [
      sceneId,
      stripLargeImageData(scene === cleaned[sceneId] ? scene : cleanSceneImageOwnership(scene)),
    ]),
  );
}

function getStateLabelFromHotspot(hotspot: SceneHotspot) {
  return (
    hotspot.label.split("：").slice(1).join("：").trim() ||
    (hotspot.label !== getHotspotWorldCharacterName(hotspot) ? hotspot.label : "在场")
  );
}

export function deriveWorldCharactersFromScenes(
  scenesById: Record<string, SceneSnapshot>,
  existing: Record<string, WorldCharacterState> = {},
  worldExtensions?: WorldExtensions | null,
) {
  const next = { ...existing };
  for (const scene of Object.values(scenesById)) {
    const candidatesByCharacter = new globalThis.Map<string, SceneHotspot[]>();
    for (const hotspot of scene.hotspots || []) {
      const characterName = getHotspotWorldCharacterName(hotspot);
      const characterId =
        findWorldCharacterEntryForHotspot(hotspot, next)?.[0] ||
        getHotspotWorldCharacterId(hotspot) ||
        (characterName ? createWorldCharacterId(characterName) : "");
      if (!characterId || !characterName) continue;
      const group = candidatesByCharacter.get(characterId) || [];
      group.push(hotspot);
      candidatesByCharacter.set(characterId, group);
    }

    for (const [characterId, candidates] of candidatesByCharacter) {
      const selected =
        candidates.find((hotspot) => hotspot.patchVisible !== false) ||
        candidates[0];
      const selectedName = getHotspotWorldCharacterName(selected);
      if (!selectedName) continue;
      const updatedAt = Math.max(
        ...candidates.map((hotspot) => Number(hotspot.createdAt || 0)),
        0,
      );
      const existingCharacter = next[characterId];
      // Package timestamps describe asset production, never movement in the saved world.
      const shouldRefreshPosition = !existingCharacter || (
        existingCharacter.currentSceneId === undefined && existingCharacter.currentLocationKey === undefined
      );
      const draft: WorldCharacterState = {
        ...(existingCharacter || {}),
        id: characterId,
        name: existingCharacter?.name || selectedName,
        currentSceneId: shouldRefreshPosition ? scene.id : existingCharacter?.currentSceneId,
        currentLocationKey: shouldRefreshPosition ? scene.locationKey : existingCharacter?.currentLocationKey,
        currentStateId: existingCharacter?.currentStateId || selected.characterStateId || selected.id,
        currentStateLabel: normalizeWorldCharacterStateLabel(
          existingCharacter?.currentStateLabel === existingCharacter?.currentStateId && existingCharacter?.currentStateId
            ? "在场" : existingCharacter?.currentStateLabel || getStateLabelFromHotspot(selected),
          existingCharacter?.name || selectedName,
          "在场",
        ),
        activityLocations: normalizeActivityLocations(
          existingCharacter?.activityLocations,
          [createSceneActivityLocation(scene, "scene")].filter(Boolean) as NonNullable<WorldCharacterState["activityLocations"]>,
        ),
        homeSceneId: existingCharacter?.homeSceneId ?? scene.id,
        homeLocationKey: existingCharacter?.homeLocationKey ?? scene.locationKey,
        mobilityMode: existingCharacter ? getCharacterMobilityMode(existingCharacter) : "fixed",
        importance: existingCharacter?.importance || "temporary",
        autoMove: existingCharacter ? getCharacterMobilityMode(existingCharacter) === "mobile" : false,
        source: existingCharacter?.source || (selected.characterStatePackageId ? "character_state_package" : "manual"),
        updatedAt: shouldRefreshPosition ? updatedAt || Date.now() : existingCharacter?.updatedAt || Date.now(),
        lastSeenAt: shouldRefreshPosition ? updatedAt || Date.now() : existingCharacter?.lastSeenAt,
      };
      const migrated = migrateCharacterDossierFromRuntimeSources({
        character: draft,
        hotspot: selected,
        worldExtensions: worldExtensions || undefined,
      });
      // Migration rebuilds object keys and sets a fresh top-level timestamp.
      // Preserve the saved bytes when the image set and all its revisions match.
      const art = existingCharacter?.artProfile;
      if (art && migrated.artProfile && sameJsonContent(art, { ...migrated.artProfile, updatedAt: art.updatedAt })) {
        migrated.artProfile = art;
      }
      next[characterId] = migrated;
    }
  }
  return coalesceWorldCharacterIdentities(next);
}

export function loadStoredSceneSession(scenarioId: string): StoredSceneSession | null {
  if (typeof window === "undefined") return null;
  try {
    const storageKey = getSessionStorageKey(scenarioId);
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = readSessionSnapshot(storageKey, raw);
    if (
      parsed.version !== SESSION_STORAGE_VERSION ||
      parsed.selectedScenarioId !== scenarioId ||
      !parsed.currentSceneId ||
      !parsed.scenesById?.[parsed.currentSceneId] ||
      !Array.isArray(parsed.sceneOrder)
    ) {
      return null;
    }
    const repairedSession = repairWorldSaveSession({
      ...(parsed as StoredSceneSession),
      scenesById: cleanSceneCollectionImageOwnership(
        (parsed.scenesById || {}) as Record<string, SceneSnapshot>,
      ),
    });
    const staleRuntimeRepair = repairStaleRuntimeRegionHotspots(
      repairedSession.data.scenesById || {},
    );
    const repairedPayload = staleRuntimeRepair.changed
      ? { ...repairedSession.data, scenesById: staleRuntimeRepair.data }
      : repairedSession.data;
    const scenesById = repairedPayload.scenesById;
    const normalizedWorldExtensions = normalizeWorldExtensions(parsed.worldExtensions);
    const derivedWorldCharacters =
      parsed.worldCharacters && Object.keys(parsed.worldCharacters).length > 0
        ? deriveWorldCharactersFromScenes(
            scenesById,
            parsed.worldCharacters,
            normalizedWorldExtensions,
          )
        : deriveWorldCharactersFromScenes(scenesById, {}, normalizedWorldExtensions);
    const parsedWorldCharacters = coalesceWorldCharacterIdentities(derivedWorldCharacters);
    const repairedCharacterIdentities =
      Object.keys(parsedWorldCharacters).length !== Object.keys(derivedWorldCharacters).length;
    const restoredSession: StoredSceneSession = {
      ...repairedPayload,
      // Shared worlds are imported as local branches. A legacy remote id
      // must never select a local slot with the same name or publish a save.
      activeWorldSaveId: repairedPayload.activeWorldSaveStorage === "server"
        ? null : repairedPayload.activeWorldSaveId,
      activeWorldSaveStorage: "local",
      scenesById,
      worldCharacters: parsedWorldCharacters,
      worldState: normalizeWorldState(parsed.worldState),
      eventBoard: normalizeEventBoard(parsed.eventBoard),
      worldExtensions: normalizedWorldExtensions,
    };
    const cleaned = sanitizeBaicangPortraitVariantsInData(restoredSession);
    if (cleaned.changed || repairedSession.changed || staleRuntimeRepair.changed || repairedCharacterIdentities) {
      try {
        writeSessionSnapshot(storageKey, cleaned.data);
      } catch {
        // Read recovery should still return the sanitized session.
      }
    }
    return cleaned.data;
  } catch {
    return null;
  }
}

export async function prepareSessionRecovery() {
  const id = sessionStorage.getItem("avgSelectedScenarioId") || sessionStorage.getItem(LAST_SESSION_SCENARIO_STORAGE_KEY);
  if (!id) return;
  await hydrateSessionSnapshot(getSessionStorageKey(id), id, async saveId => {
    const { readLocalWorldSave } = await import("../../lib/localWorldSaves");
    return readLocalWorldSave(saveId);
  });
}

export function loadInitialStoredSceneSession(selectedScenarioId: string): StoredSceneSession | null {
  const selectedSession = loadStoredSceneSession(selectedScenarioId);
  if (selectedSession) return selectedSession;
  if (typeof window === "undefined") return null;
  try {
    const lastScenarioId = sessionStorage.getItem(LAST_SESSION_SCENARIO_STORAGE_KEY);
    if (!lastScenarioId || lastScenarioId === selectedScenarioId) return null;
    return loadStoredSceneSession(lastScenarioId);
  } catch {
    return null;
  }
}

export function clearStoredSceneSession(scenarioId: string) {
  if (typeof window === "undefined") return;
  try {
    oversize.delete(getSessionStorageKey(scenarioId));
    removeSessionSnapshot(getSessionStorageKey(scenarioId));
    if (sessionStorage.getItem(LAST_SESSION_SCENARIO_STORAGE_KEY) === scenarioId) {
      sessionStorage.removeItem(LAST_SESSION_SCENARIO_STORAGE_KEY);
    }
  } catch {
    // Best-effort cleanup only.
  }
}

// Compare only the very next React commit with the inputs of a successful
// synchronous save. Scene dictionaries and visit nodes may be rebuilt by the
// functional React updaters. Every scene must still be the same object.
export function matchesImmediateSave(saved: StoredSceneSession, current: StoredSceneSession) {
  const keys = Object.keys(current) as (keyof StoredSceneSession)[];
  if (keys.length !== Object.keys(saved).length) return false;
  return keys.every(key => {
    if (!Object.hasOwn(saved, key)) return false;
    if (saved[key] === current[key]) return true;
    if (key === "scenesById") {
      const ids = Object.keys(current.scenesById);
      return ids.length === Object.keys(saved.scenesById).length && ids.every(id =>
        Object.hasOwn(saved.scenesById, id) && saved.scenesById[id] === current.scenesById[id]);
    }
    if (key === "sceneMapNodes") {
      return saved.sceneMapNodes.length === current.sceneMapNodes.length && current.sceneMapNodes.every((node, i) =>
        saved.sceneMapNodes[i] === node || JSON.stringify(saved.sceneMapNodes[i]) === JSON.stringify(node));
    }
    return false;
  });
}

const oversize = new Set<string>();
export function persistStoredSceneSession(payload: StoredSceneSession): boolean {
  if (typeof window === "undefined") return false;
  try {
    const key = getSessionStorageKey(payload.selectedScenarioId);
    if (writeSessionPointer(key, payload, oversize.has(key))) {
      rememberLastStoredScenarioId(payload.selectedScenarioId);
      return true;
    }
    if (oversize.has(key) && !payload.activeWorldSaveId) return false;
    const repairedPayload = repairWorldSaveSession({
      ...payload,
      eventBoard: normalizeEventBoard(payload.eventBoard),
      worldExtensions: normalizeWorldExtensions(payload.worldExtensions),
    }).data;
    const normalizedPayload = sanitizeBaicangPortraitVariantsInData(repairedPayload).data;
    try { writeSessionSnapshot(key, normalizedPayload); }
    catch (error) {
      if ((error as Error).name !== "QuotaExceededError") throw error;
      oversize.add(key);
      if (!writeSessionPointer(key, normalizedPayload, true)) return false;
    }
    rememberLastStoredScenarioId(payload.selectedScenarioId);
    return true;
  } catch (error) {
    console.warn("[scene-session:persist]", error);
    return false;
  }
}

export function isValidWorldSession(payload: unknown): payload is WorldSaveSession {
  const session = payload as Partial<WorldSaveSession>;
  return Boolean(
    session &&
      typeof session === "object" &&
      session.selectedScenarioId &&
      session.currentSceneId &&
      session.scenesById?.[session.currentSceneId] &&
      Array.isArray(session.sceneOrder),
  );
}

export function createWorldSaveSignature(session: WorldSaveSession) {
  const {
    activeWorldSaveId: _activeWorldSaveId,
    activeWorldSaveName: _activeWorldSaveName,
    activeWorldSaveStorage: _activeWorldSaveStorage,
    lastWorldSavedAt: _lastWorldSavedAt,
    ...stableSession
  } = session;
  // Keep the full JSON for each row, including its key and position. Avoid
  // allocating and flattening one multi-megabyte string on every autosave.
  const parts: string[] = [];
  for (const [field, value] of Object.entries({ ...stableSession, inputValue: "" })) {
    if (value === undefined) continue;
    if ((field === "scenesById" || field === "worldCharacters") && value && !Array.isArray(value)) {
      const entries = Object.entries(value).filter(([, row]) => row !== undefined);
      parts.push(field, JSON.stringify(entries.map(([id]) => id)));
      for (const [, row] of entries) parts.push(JSON.stringify(row));
    } else {
      parts.push(field, JSON.stringify(value));
    }
  }
  return parts;
}

export function sameWorldSaveSignature(previous: readonly string[] | null, current: readonly string[]) {
  return previous?.length === current.length && current.every((part, index) => previous[index] === part);
}
