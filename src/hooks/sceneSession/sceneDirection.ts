import type {
  CharacterStateCandidate,
  LightSceneDirectorPlan,
  SceneDirectorEntityDirection,
  SceneDirectorPlan,
  SceneHotspot,
  SceneSnapshot,
} from "../../types/game";
import type { DirectorEventMineDraft } from "../../lib/eventBoard";
import { normalizeInteractiveEntityKind } from "./interactionTargets";
import { createHotspotId } from "./regionHotspots";
import { characterProfileMatchKey } from "./characterLookup";

export function createLightSceneDirectorMineDraft(
  scene: SceneSnapshot,
  directorEvent: LightSceneDirectorPlan | null | undefined,
  anchorHotspot?: SceneHotspot | null,
): DirectorEventMineDraft | null {
  if (!directorEvent?.title && !directorEvent?.summary) return null;
  const anchorKind = anchorHotspot ? normalizeInteractiveEntityKind(anchorHotspot.entityKind) : null;
  const anchorName =
    anchorHotspot?.characterName ||
    anchorHotspot?.entityName ||
    anchorHotspot?.pickupItemName ||
    directorEvent?.targetName ||
    anchorHotspot?.label ||
    scene.title;
  const lines = (directorEvent.scriptLines || [])
    .map((line) => String(line || "").trim())
    .filter(Boolean)
    .slice(0, 10);
  return {
    id: `light_scene_opening_${scene.id}`,
    sceneId: scene.id,
    locationKey: scene.locationKey,
    hotspotId: anchorHotspot?.id,
    anchorType:
      anchorKind === "character"
        ? "character"
        : anchorKind === "mechanism"
          ? "mechanism"
          : anchorKind === "item" || anchorKind === "clue"
            ? "item"
            : "hotspot",
    anchorName,
    title: directorEvent.title || `${scene.title}的开场`,
    openingLine: directorEvent.openingLine || lines[0] || directorEvent.summary,
    lines: lines.length
      ? lines
      : [
          directorEvent.openingLine || directorEvent.summary,
          directorEvent.playerPrompt || "玩家可以决定怎样回应这一幕。",
        ].filter(Boolean),
    summary: directorEvent.summary,
    priority: 8,
    delayMs: 180,
  };
}

export function sceneHasLightSceneDirectorEvent(scene: SceneSnapshot | null | undefined) {
  const world = scene?.state?.world;
  return Boolean(
    world &&
      typeof world === "object" &&
      !Array.isArray(world) &&
      (world as Record<string, unknown>).lightSceneDirectorEvent,
  );
}

function normalizeDirectorMatchKey(value: unknown) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
}

export function getDirectorEntityForCandidate(
  directorPlan: SceneDirectorPlan | null | undefined,
  candidate: CharacterStateCandidate,
): SceneDirectorEntityDirection | undefined {
  if (!directorPlan?.entities?.length) return undefined;
  const stateIdKey = normalizeDirectorMatchKey(candidate.id);
  const characterIdKey = normalizeDirectorMatchKey(candidate.characterId);
  const nameKey = normalizeDirectorMatchKey(candidate.characterName);
  const entityNameKey = normalizeDirectorMatchKey(candidate.entityName || candidate.characterName);
  return directorPlan.entities.find((entity) => {
    if (normalizeDirectorMatchKey(entity.stageCandidateId) === stateIdKey) return true;
    if (characterIdKey && normalizeDirectorMatchKey(entity.characterId) === characterIdKey) return true;
    return Boolean(
      (entityNameKey && normalizeDirectorMatchKey(entity.displayName) === entityNameKey) ||
        (nameKey && normalizeDirectorMatchKey(entity.displayName) === nameKey),
    );
  });
}

export function applySceneDirectorPlanToScene(
  scene: SceneSnapshot,
  directorPlan: SceneDirectorPlan | null | undefined,
): SceneSnapshot {
  if (!directorPlan) return scene;
  const currentWorld =
    scene.state?.world && typeof scene.state.world === "object" && !Array.isArray(scene.state.world)
      ? scene.state.world
      : {};
  const narration = String(directorPlan.openingBeat?.narration || "").trim();
  const existingPerformance = scene.turnPerformance;
  const shouldCreatePendingPerformance =
    directorPlan.eventType === "first_enter_scene" &&
    Boolean(narration) &&
    existingPerformance?.directorPlanId !== directorPlan.id &&
    currentWorld.firstEnterDirectorApplied !== true;

  return {
    ...scene,
    directorPlan,
    turnPerformance: shouldCreatePendingPerformance
      ? {
          id: createHotspotId("turn_performance"),
          eventType: directorPlan.eventType,
          directorPlanId: directorPlan.id,
          status: "pending",
          summary: directorPlan.summary,
          narration,
          createdAt: directorPlan.createdAt || Date.now(),
        }
      : existingPerformance || scene.turnPerformance || null,
    state: {
      ...scene.state,
      world: {
        ...currentWorld,
        firstEnterDirectorPlanId: directorPlan.id,
        firstEnterDirectorSummary: directorPlan.summary,
        firstEnterDirectorReady:
          currentWorld.firstEnterDirectorReady === true || shouldCreatePendingPerformance,
      },
    },
  };
}

export function appendTurnPerformanceToScene(scene: SceneSnapshot): SceneSnapshot {
  const performance = scene.turnPerformance;
  const narration = String(performance?.narration || "").trim();
  if (!performance || !narration) return scene;
  const currentWorld =
    scene.state?.world && typeof scene.state.world === "object" && !Array.isArray(scene.state.world)
      ? scene.state.world
      : {};
  const alreadyApplied =
    performance.status === "played" ||
    currentWorld.firstEnterDirectorApplied === true ||
    Boolean(scene.narrativeText.includes(narration));
  const nextNarrativeText = alreadyApplied
    ? scene.narrativeText
    : [scene.narrativeText, narration].filter(Boolean).join("\n\n");
  const nextSegments = alreadyApplied
    ? scene.segments
    : scene.segments?.length
      ? scene.segments.map((segment, index) =>
          index === 0
            ? {
                ...segment,
                text: [segment.text, narration].filter(Boolean).join("\n\n"),
              }
            : segment,
        )
      : [{ text: nextNarrativeText, imageIndex: 0 }];
  return {
    ...scene,
    narrativeText: nextNarrativeText,
    segments: nextSegments,
    turnPerformance: {
      ...performance,
      status: "played",
      playedAt: performance.playedAt || Date.now(),
    },
    state: {
      ...scene.state,
      world: {
        ...currentWorld,
        firstEnterDirectorApplied: true,
        firstEnterDirectorReady: false,
        firstEnterDirectorPlanId:
          performance.directorPlanId || currentWorld.firstEnterDirectorPlanId,
      },
    },
  };
}

export function skipTurnPerformanceForScene(scene: SceneSnapshot): SceneSnapshot {
  const performance = scene.turnPerformance;
  if (!performance) return scene;
  const currentWorld =
    scene.state?.world && typeof scene.state.world === "object" && !Array.isArray(scene.state.world)
      ? scene.state.world
      : {};
  return {
    ...scene,
    turnPerformance: {
      ...performance,
      status: "skipped",
      skippedAt: performance.skippedAt || Date.now(),
    },
    state: {
      ...scene.state,
      world: {
        ...currentWorld,
        firstEnterDirectorReady: false,
        firstEnterDirectorSkipped: true,
      },
    },
  };
}

export function findLightSceneDirectorAnchorHotspot(
  scene: SceneSnapshot,
  directorEvent?: LightSceneDirectorPlan | null,
) {
  const targetNameKey = characterProfileMatchKey(directorEvent?.targetName);
  const targetKind =
    directorEvent?.targetKind && directorEvent.targetKind !== "region"
      ? normalizeInteractiveEntityKind(directorEvent.targetKind)
      : null;
  const candidates = (scene.hotspots || []).filter(
    (hotspot) => hotspot.visible !== false && hotspot.type !== "entrance" && hotspot.type !== "return",
  );
  if (targetNameKey) {
    const named = candidates.find((hotspot) => {
      const names = [
        hotspot.entityName,
        hotspot.characterName,
        hotspot.pickupItemName,
        hotspot.label,
      ].map(characterProfileMatchKey);
      return names.some((key) => key && (key === targetNameKey || key.includes(targetNameKey) || targetNameKey.includes(key)));
    });
    if (named) return named;
  }
  if (targetKind) {
    const byKind = candidates.find((hotspot) => normalizeInteractiveEntityKind(hotspot.entityKind) === targetKind);
    if (byKind) return byKind;
  }
  return candidates.find((hotspot) => hotspot.entityKind === "character" || hotspot.characterName) || candidates[0] || null;
}
