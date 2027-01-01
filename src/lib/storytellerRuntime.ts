import type {
  SceneHotspot,
  SceneMapEdge,
  SceneSnapshot,
  StageWorldFactAnchor,
  StorytellerActorBrief,
  StorytellerReachablePlace,
  WorldCharacterState,
} from "../types/game";
import {
  findSceneRoute,
  getCharacterActiveRoutineStatus,
  isPrivateBedroomScene,
} from "./characterMovement";
import { findWorldCharacterEntryForHotspot, isFollowingPlayer } from "./worldCharacters";
import { resolveEffectiveCharacterMood } from "../../shared/eraConsequences";

export function hasPlayableSceneVisual(scene?: SceneSnapshot | null): boolean {
  if (!scene) return false;
  if (typeof (scene as { imageUrl?: unknown }).imageUrl === "string" && (scene as { imageUrl?: string }).imageUrl) {
    return true;
  }
  return Boolean(
    Array.isArray(scene.imageVariants) &&
      scene.imageVariants.some((v) => v?.url && !v.error && !v.transient),
  );
}

export function getAdjacentPlayableScenes(
  currentSceneId: string,
  scenesById: Record<string, SceneSnapshot>,
  mapEdges: SceneMapEdge[],
): SceneSnapshot[] {
  const ids = new Set<string>();
  for (const edge of mapEdges) {
    if (edge.fromSceneId === currentSceneId) ids.add(edge.toSceneId);
    else if (edge.toSceneId === currentSceneId) {
      ids.add(edge.fromSceneId);
    }
  }
  return [...ids]
    .map((id) => scenesById[id])
    .filter((s): s is SceneSnapshot => Boolean(s && hasPlayableSceneVisual(s)));
}

export function collectStorytellerReachablePlaces(params: {
  currentSceneId: string;
  scenesById: Record<string, SceneSnapshot>;
  mapEdges: SceneMapEdge[];
  worldCharacters: Record<string, WorldCharacterState>;
}): StorytellerReachablePlace[] {
  const { currentSceneId, scenesById, mapEdges, worldCharacters } = params;
  const list: StorytellerReachablePlace[] = [];
  for (const scene of Object.values(scenesById)) {
    if (!scene || scene.id === currentSceneId) continue;
    if (!hasPlayableSceneVisual(scene)) continue;
    if (isPrivateBedroomScene(scene)) continue;
    const route = findSceneRoute(currentSceneId, scene.id, mapEdges);
    if (route.length < 2 || route.length > 5) continue;
    const routePlayable = route.every((id) => hasPlayableSceneVisual(scenesById[id]));
    if (!routePlayable) continue;
    const presentActorNames = Object.values(worldCharacters)
      .filter((c) => c.currentSceneId === scene.id && !isFollowingPlayer(c))
      .map((c) => c.name);
    list.push({
      sceneId: scene.id,
      title: scene.title,
      hops: route.length - 1,
      routeTitles: route.map((id) => scenesById[id]?.title || id),
      presentActorNames,
      brief: String(scene.subtitle || "")
        .replace(/^已生成场景$/u, "")
        .trim()
        .slice(0, 32),
    });
  }
  list.sort(
    (a, b) => a.hops - b.hops || b.presentActorNames.length - a.presentActorNames.length,
  );
  return list.slice(0, 10);
}

// Use the compositor's result, never all the scene's possible character states.
export function paintedGreetingActors(
  layers: readonly SceneHotspot[] | undefined,
  worldCharacters: Record<string, WorldCharacterState>,
  sceneId: string,
) {
  const ids = new Set<string>();
  for (const patch of layers ?? []) {
    if (patch.type !== "visual_patch" || patch.visible === false || patch.patchVisible === false ||
        !patch.patchImageUrl || !patch.patchTextureRect || patch.generationStatus === "failed") continue;
    const character = findWorldCharacterEntryForHotspot(patch, worldCharacters)?.[1];
    if (!character || character.currentSceneId !== sceneId || character.presence !== "present" ||
        isFollowingPlayer(character) ||
        character.sceneIslandSuppressed?.sceneId === sceneId) continue;
    ids.add(character.id);
  }
  return ids;
}

export function buildStorytellerActorBriefs(params: {
  worldCharacters: Record<string, WorldCharacterState>;
  scenesById: Record<string, SceneSnapshot>;
  totalMinutes: number;
  justArrivedIds?: ReadonlySet<string>;
}): StorytellerActorBrief[] {
  const { worldCharacters, scenesById, totalMinutes, justArrivedIds } = params;
  return Object.values(worldCharacters)
    .filter((c) => Boolean(c && c.id && c.name))
    .map((c) => {
      const status = getCharacterActiveRoutineStatus(c, totalMinutes, scenesById);
      const effMood = resolveEffectiveCharacterMood({
        moodState: c.moodState,
        moodReason: c.moodReason,
        moodUpdatedAtMinutes: c.moodUpdatedAtMinutes,
        currentTotalMinutes: totalMinutes,
      });
      return {
        id: c.id,
        name: c.name,
        currentSceneId: c.currentSceneId || null,
        homeSceneId: c.homeSceneId || null,
        isFollowing: isFollowingPlayer(c),
        isSleeping: status.isSleepingTime,
        moodState: effMood.mood,
        activeJobLabel: status.activeJob?.atWorkplace ? status.activeJob.activity : null,
        jobCompletedToday: Boolean(status.jobCompletedToday),
        isInTransit: status.isInTransit,
        destinationSceneId: status.destinationSceneId || null,
        destinationName: status.destinationName || null,
        justArrived: Boolean(justArrivedIds?.has(c.id)),
        lastContactMinutes: c.playerContact?.lastMinute ?? null,
      };
    });
}

export function buildStageWorldFactAnchor(params: {
  currentSceneId: string;
  stageActorNames: string[];
  worldCharacters: Record<string, WorldCharacterState>;
  scenesById: Record<string, SceneSnapshot>;
  totalMinutes: number;
  recentVisitedEmptyScenes?: string[];
  recentLocalMovements?: string[];
}): StageWorldFactAnchor {
  const {
    currentSceneId,
    stageActorNames,
    worldCharacters,
    scenesById,
    totalMinutes,
    recentVisitedEmptyScenes,
    recentLocalMovements,
  } = params;
  const otherKnownLocations = Object.values(worldCharacters)
    .filter((c) => c.currentSceneId && c.currentSceneId !== currentSceneId)
    .slice(0, 8)
    .map((c) => {
      const st = getCharacterActiveRoutineStatus(c, totalMinutes, scenesById);
      return {
        actorName: c.name,
        sceneTitle: scenesById[c.currentSceneId!]?.title || c.currentSceneId!,
        activity: st.activeJob?.atWorkplace
          ? st.activeJob.activity
          : st.isInTransit && st.destinationName
            ? `正往${st.destinationName}走`
            : undefined,
      };
    });
  return {
    presentActorNames: stageActorNames,
    otherKnownLocations,
    recentVisitedEmptyScenes: (recentVisitedEmptyScenes || []).slice(0, 4),
    recentLocalMovements: (recentLocalMovements || []).slice(0, 3),
  };
}
