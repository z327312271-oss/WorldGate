import type { SceneSnapshot } from "../../types/game";
import { sceneHasPendingEntryGeneration } from "./sceneRecovery";
import { normalizeInteractiveEntityKind } from "./interactionTargets";
import type { DirectorEventMineDraft } from "../../lib/eventBoard";

export function isSceneAvailableForRuntimeEventMine(scene: SceneSnapshot | null | undefined) {
  if (!scene?.id) return false;
  if (sceneHasPendingEntryGeneration(scene)) return false;
  return true;
}

function cleanSceneEventText(value: unknown, maxLength = 360) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function getSceneOpeningEventAnchor(scene: SceneSnapshot) {
  const hotspots = scene.hotspots || [];
  const usableHotspots = hotspots.filter(
    (hotspot) =>
      hotspot.visible !== false &&
      hotspot.generationStatus !== "failed" &&
      hotspot.type !== "entrance" &&
      hotspot.type !== "return",
  );
  return (
    usableHotspots.find((hotspot) => normalizeInteractiveEntityKind(hotspot.entityKind) === "character") ||
    usableHotspots.find((hotspot) => hotspot.characterName || hotspot.characterId) ||
    usableHotspots.find((hotspot) => hotspot.entityKind === "mechanism" || hotspot.interactionMode === "use") ||
    usableHotspots.find((hotspot) => hotspot.pickupMode || hotspot.objectClass) ||
    usableHotspots.find((hotspot) => hotspot.entityKind === "clue" || hotspot.type === "note") ||
    usableHotspots[0] ||
    null
  );
}

export function ensureSceneOpeningAnchorHotspot(
  scene: SceneSnapshot,
  sourceLabel: string,
) {
  void sourceLabel;
  if (getSceneOpeningEventAnchor(scene)) return scene;
  return scene;
}

export function createOpeningEventMineDraftForScene(
  scene: SceneSnapshot,
  sourceLabel: string,
): DirectorEventMineDraft | null {
  if (!isSceneAvailableForRuntimeEventMine(scene)) return null;
  const anchor = getSceneOpeningEventAnchor(scene);
  if (!anchor) return null;
  const anchorKind = normalizeInteractiveEntityKind(anchor.entityKind);
  const anchorName =
    anchor.characterName ||
    anchor.entityName ||
    anchor.pickupItemName ||
    anchor.label ||
    scene.title;
  const title = `${scene.title || "新地点"}的开场`;
  const sceneLine = cleanSceneEventText(scene.narrativeText, 240);
  const anchorLine =
    anchorKind === "character"
      ? `${anchorName}：${anchor.content || `你刚进入${scene.title || "这个地点"}，${anchorName}把注意力转向你。`}`
      : `旁白：${anchor.content || `${anchorName}成为这个地点最先被注意到的东西。`}`;
  return {
    id: `opening_mine_${scene.id}`,
    sceneId: scene.id,
    locationKey: scene.locationKey,
    hotspotId: anchor.id,
    anchorType:
      anchorKind === "character"
        ? "character"
        : anchorKind === "mechanism"
          ? "mechanism"
          : anchor.pickupMode
            ? "item"
            : "hotspot",
    anchorName,
    title,
    openingLine: anchorLine,
    lines: [
      sceneLine ? `旁白：${sceneLine}` : "",
      anchorLine,
      "旁白：这只是这一幕的开场。接下来玩家可以回应、观察、交易、使用道具，或者让同场人物在有明确理由时加入。",
    ].filter(Boolean),
    summary: `玩家通过“${sourceLabel || "探索"}”进入${scene.title || scene.locationKey}后，开场内容绑定到真实互动对象上。`,
    priority: 5,
    delayMs: 200,
  };
}

export function getRuntimeEventMineCandidateScenes(
  scenesById: Record<string, SceneSnapshot>,
  sceneOrder: string[],
) {
  const orderedScenes = sceneOrder
    .map((sceneId) => scenesById[sceneId])
    .filter((scene): scene is SceneSnapshot => isSceneAvailableForRuntimeEventMine(scene));
  const orderedIds = new Set(orderedScenes.map((scene) => scene.id));
  const extraScenes = Object.values(scenesById).filter(
    (scene) => isSceneAvailableForRuntimeEventMine(scene) && !orderedIds.has(scene.id),
  );
  return [...orderedScenes, ...extraScenes];
}

export function isCurrentRuntimeEventMineScene(
  scene: SceneSnapshot | null | undefined,
  currentScene: SceneSnapshot | null | undefined,
) {
  if (!scene || !currentScene) return false;
  if (scene.id && currentScene.id && scene.id === currentScene.id) return true;
  if (scene.locationKey && currentScene.locationKey) {
    return scene.locationKey.toLowerCase() === currentScene.locationKey.toLowerCase();
  }
  return false;
}
