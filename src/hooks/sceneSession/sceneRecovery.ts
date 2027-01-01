import type { SceneSnapshot } from "../../types/game";
import {
  getDurableImageVariants,
  getRequiredImageIndexes,
  getUsableImageVariants,
  hasExplicitOwnedImage,
} from "./imageVariants";
import { AUTO_PRELOAD_ACTION_TEXT } from "./mapCoordinates";

export function hasImageForIndex(scene: SceneSnapshot, imageIndex: number, includeTransient = true) {
  const variants = includeTransient
    ? getUsableImageVariants(scene)
    : getDurableImageVariants(scene);
  const existing = new Set(
    variants.map((image) => image.imageIndex ?? 0),
  );
  return existing.has(imageIndex);
}

export function sceneHasPendingEntryGeneration(scene: SceneSnapshot | null | undefined) {
  if (!scene) return false;
  // A generated scene may come from an older save or a recovery path where
  // the image was persisted without ownerSceneId/ownerLocationKey.  It is
  // still a real playable image; only treat the entry as pending when no
  // durable usable image exists at all.
  const hasDurableSceneImage = (scene.imageVariants || []).some(
    (image) =>
      !image.transient &&
      !image.error &&
      Boolean(image.url),
  );
  return Boolean(
    scene.needsNewImage &&
      scene.pendingTransitionReferenceImage?.url &&
      !(scene.hotspots || []).some((hotspot) => hotspot.characterStatePackageId) &&
      !hasDurableSceneImage &&
      !hasExplicitOwnedImage(scene),
  );
}

function sceneHasCompletedGeneratedCore(scene: SceneSnapshot | null | undefined) {
  if (!scene) return false;
  const hasOwnedImage = hasExplicitOwnedImage(scene);
  const hasCharacterPackage = (scene.hotspots || []).some(
    (hotspot) => Boolean(hotspot.characterStatePackageId),
  );
  return Boolean(hasOwnedImage || hasCharacterPackage);
}

export function recoverCompletedGeneratedScene(scene: SceneSnapshot): SceneSnapshot {
  if (!sceneHasCompletedGeneratedCore(scene)) return scene;
  if (!scene.needsNewImage && !scene.pendingTransitionReferenceImage?.url) return scene;
  return {
    ...scene,
    needsNewImage: false,
    pendingTransitionReferenceImage: undefined,
  };
}

function targetSceneReadyForRecoveredEntrance(scene: SceneSnapshot | null | undefined) {
  if (!scene) return false;
  if (sceneHasPendingEntryGeneration(scene)) return false;
  return sceneHasCompletedGeneratedCore(scene);
}

export function recoverGeneratedEntranceHotspots(
  scene: SceneSnapshot,
  scenesById: Record<string, SceneSnapshot>,
) {
  let changed = false;
  const hotspots = (scene.hotspots || []).map((hotspot) => {
    if (
      hotspot.type !== "entrance" ||
      hotspot.generationStatus !== "generating" ||
      !hotspot.targetSceneId
    ) {
      return hotspot;
    }
    const targetScene = scenesById[hotspot.targetSceneId];
    if (!targetSceneReadyForRecoveredEntrance(targetScene)) return hotspot;
    changed = true;
    const recoveredTargetScene = recoverCompletedGeneratedScene(targetScene);
    const hasLightSceneCore = Boolean(
      (recoveredTargetScene.state?.world as Record<string, unknown> | undefined)?.lightSceneRegistry ||
        (recoveredTargetScene.state?.world as Record<string, unknown> | undefined)?.lightSceneDirectorEvent,
    );
    return {
      ...hotspot,
      generationStatus: "ready" as const,
      generationMessage: hasLightSceneCore
        ? "新地点核心内容已生成，可进入；若人物或物品补图未完成，会在后台继续补齐。"
        : "新地点已生成，可进入。",
    };
  });
  const recoveredScene = recoverCompletedGeneratedScene(scene);
  return changed ? { ...recoveredScene, hotspots } : recoveredScene;
}

export function recoverGeneratedSceneCollection(
  scenesById: Record<string, SceneSnapshot>,
) {
  return Object.fromEntries(
    Object.entries(scenesById).map(([sceneId, scene]) => [
      sceneId,
      recoverGeneratedEntranceHotspots(recoverCompletedGeneratedScene(scene), scenesById),
    ]),
  );
}

export function getMissingImageIndexes(scene: SceneSnapshot, includeTransient = true) {
  return getRequiredImageIndexes(scene).filter(
    (index) => !hasImageForIndex(scene, index, includeTransient),
  );
}

export function shouldRefreshImageForVisualAction(
  action: string,
  scene: SceneSnapshot,
  previousScene?: SceneSnapshot | null,
) {
  if (!previousScene || scene.locationKey !== previousScene.locationKey) return false;
  const text = `${action}\n${scene.narrativeText || ""}`;
  return /换|更换|穿|脱|衣服|服装|裙|发型|头发|表情|姿势|动作|站到|站在|走到|来到|靠近镜头|镜头|正中央|正前方|全身|清楚可见|清楚看见|抬起|举起|放下|挥动|侧身|转身|坐下|站起|拿起|移动|挪开|打开|关闭|点亮|熄灭|出现|消失|变成|变得|修复|破坏|打碎|结界/.test(text);
}

function sceneHasAutoPreloadEntrance(scene: SceneSnapshot | null | undefined) {
  return Boolean(
    scene?.hotspots?.some(
      (hotspot) =>
        hotspot.type === "entrance" &&
        hotspot.createdByAction === AUTO_PRELOAD_ACTION_TEXT &&
        hotspot.generationStatus === "generating",
    ),
  );
}

function sceneHasUsableEntrance(scene: SceneSnapshot | null | undefined) {
  return Boolean(
    scene?.hotspots?.some(
      (hotspot) =>
        hotspot.type === "entrance" &&
        hotspot.createdByAction !== AUTO_PRELOAD_ACTION_TEXT &&
        hotspot.generationStatus !== "failed",
    ),
  );
}

function isFastEntryGeneratedScene(scene: SceneSnapshot | null | undefined) {
  return Boolean(scene?.state?.flags?.fastEntryScene);
}

export function shouldAutoPreloadNextScene(
  scene: SceneSnapshot | null | undefined,
  enabled: boolean,
) {
  if (!enabled) return false;
  if (!scene) return false;
  if (isFastEntryGeneratedScene(scene)) return false;
  if (!hasExplicitOwnedImage(scene)) return false;
  if (scene.pendingTransitionReferenceImage?.url) return false;
  if (sceneHasPendingEntryGeneration(scene)) return false;
  if (sceneHasAutoPreloadEntrance(scene)) return false;
  if (sceneHasUsableEntrance(scene)) return false;
  return true;
}
