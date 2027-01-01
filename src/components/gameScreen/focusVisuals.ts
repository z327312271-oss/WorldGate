// Extracted from ../GameScreen.tsx without behavior changes.
import { buildScenarioProfileFromCharacterDossier } from "../../lib/characterDossiers";
import { isAnchoredCharacterSceneHotspot } from "../../lib/hotspotAnchors";
import { WORLD_MONEY_ITEM_ID } from "../../lib/worldState";
import type { BackgroundGenerationTask, ScenarioCharacterProfile, ScenarioCharacterReferenceImage, SceneHotspot, WorldCharacterState, WorldExtensions, WorldInventoryItem, WorldObjectVisualOverride } from "../../types/game";

export type FocusHotspotVisual = {
  src: string;
  portraitId?: string;
  label: string;
  badge: string;
  kind: NonNullable<SceneHotspot["focusVisualKind"]>;
  displayMode: NonNullable<SceneHotspot["focusDisplayMode"]>;
  cutoutMeta?: Record<string, unknown>;
  isCutout?: boolean;
} | null;

export function worldVisualOverrideEnabled(
  worldExtensions: WorldExtensions | undefined,
  overrideId: string,
) {
  const extension = (worldExtensions?.installedExtensions || []).find(
    (item) => item.id === `breach_visual_${overrideId}`,
  );
  return extension?.enabled !== false;
}

export function getLatestObjectVisualOverride(
  worldExtensions: WorldExtensions | undefined,
  sceneId: string,
  hotspot: SceneHotspot,
): WorldObjectVisualOverride | null {
  const candidates = (worldExtensions?.objectVisualOverrides || []).filter(
    (override) =>
      override.image &&
      worldVisualOverrideEnabled(worldExtensions, override.id) &&
      (!override.sceneId || override.sceneId === sceneId) &&
      (!override.hotspotId || override.hotspotId === hotspot.id),
  );
  return candidates.sort((a, b) => b.createdAt - a.createdAt)[0] || null;
}

export function getFocusVisualKindForHotspot(
  hotspot: SceneHotspot,
  isCharacterFocus = false,
): NonNullable<SceneHotspot["focusVisualKind"]> {
  if (hotspot.focusVisualKind) return hotspot.focusVisualKind;
  if (isCharacterFocus || hotspot.entityKind === "character") return "character";
  if (hotspot.entityKind === "mechanism") return "device";
  if (hotspot.entityKind === "clue") return "paper";
  if (hotspot.interactionMode === "use") return "device";
  return "object";
}

export function getFocusDisplayModeForKind(
  kind: NonNullable<SceneHotspot["focusVisualKind"]>,
): NonNullable<SceneHotspot["focusDisplayMode"]> {
  if (kind === "character") return "dialogue-portrait";
  if (kind === "paper" || kind === "screen") return "readable-panel";
  return "inspect-object";
}

export function normalizeFocusDisplayMode(
  mode: SceneHotspot["focusDisplayMode"] | undefined,
  kind: NonNullable<SceneHotspot["focusVisualKind"]>,
): NonNullable<SceneHotspot["focusDisplayMode"]> {
  if (mode === "dialogue-bust") return "dialogue-portrait";
  return mode || getFocusDisplayModeForKind(kind);
}

export function getFocusTargetName(hotspot: SceneHotspot, profile?: ScenarioCharacterProfile) {
  return (
    profile?.name ||
    hotspot.entityName ||
    hotspot.characterName ||
    hotspot.label?.replace(/^(互动|对话|查看|操作|应对)\s*/, "") ||
    "互动对象"
  ).trim();
}

export function getRuntimeCharacterProfileForHotspot({
  profile,
  hotspot,
  worldCharacter,
  focusVisual,
  worldExtensions,
}: {
  profile?: ScenarioCharacterProfile;
  hotspot: SceneHotspot;
  worldCharacter?: WorldCharacterState;
  focusVisual?: FocusHotspotVisual;
  worldExtensions?: WorldExtensions;
}): ScenarioCharacterProfile | undefined {
  const name = getFocusTargetName(hotspot, profile);
  if (!name) return profile;

  if (worldCharacter?.artProfile || worldCharacter?.visualPrompt || worldCharacter?.appearance) {
    // A passing character may have only a text dossier. Keep the world card's
    // selected portrait and expressions; global style samples aren't people.
    const runtime = buildScenarioProfileFromCharacterDossier({
      character: worldCharacter,
      baseProfile: profile,
      worldExtensions,
    });
    const identity = runtime.referenceImages?.filter(ref => ref.usage === "identity") || [];
    if (identity.length || runtime.portraitVariants?.length) {
      return { ...runtime, referenceImages: identity };
    }
    const sameCharacter = profile && (worldCharacter.profileId
      ? profile.id === worldCharacter.profileId
      : profile.id === worldCharacter.id || profile.name === worldCharacter.name);
    if (!profile || !sameCharacter) return { ...runtime, referenceImages: [] };
    return {
      ...runtime,
      artProfile: profile.artProfile,
      referenceImages: profile.referenceImages?.filter(ref => ref.usage !== "style"),
      portraitVariants: profile.portraitVariants,
    };
  }

  const referenceCandidates = [...(profile?.referenceImages || [])].filter(
    (item): item is ScenarioCharacterReferenceImage => Boolean(item?.image),
  );
  const seenImages = new Set<string>();
  const referenceImages = referenceCandidates.filter((reference) => {
    const key = reference.image.trim();
    if (!key || seenImages.has(key)) return false;
    seenImages.add(key);
    return true;
  });

  if (profile) {
    return {
      ...profile,
      referenceImages,
    };
  }

  if (!hotspot.characterId && !hotspot.characterName && hotspot.entityKind !== "character") {
    return undefined;
  }

  const descriptionParts = [
    hotspot.content,
    worldCharacter?.memory ? `记忆：${worldCharacter.memory}` : "",
    worldCharacter?.relationship ? `关系：${worldCharacter.relationship}` : "",
    worldCharacter?.currentStateLabel ? `当前状态：${worldCharacter.currentStateLabel}` : "",
    ...(worldCharacter?.notes || []),
  ].filter(Boolean);

  return {
    id: hotspot.characterId || `runtime_profile_${hotspot.id}`,
    name,
    role: worldCharacter?.role || hotspot.entityName || "当前场景人物",
    description: descriptionParts.join("\n").slice(0, 900),
    appearance: focusVisual?.label
      ? `以当前参考图“${focusVisual.label}”为准，保持同一人物外貌、服装、配色和画风。`
      : "以当前互动对象已有视觉素材为准，保持同一人物外貌、服装、配色和画风。",
    personality: worldCharacter?.relationship || worldCharacter?.memory || "",
    speakingStyle: "保持当前世界观和角色状态，不要跳出戏。",
    presenceRules: "这是当前场景中已经真实存在的人物。立绘差分只改变表情或动作，不改变身份。",
    appearanceRules: "所有差分都应保持同一角色设计，源图完整全身，便于后续舞台构图和完整显示。",
    referenceImages,
    portraitVariants: [],
  };
}

export function getInventoryItemVisual(item: WorldInventoryItem) {
  if (item.id === WORLD_MONEY_ITEM_ID) return worldMoneyVisualUrl;
  return item.cutoutImageUrl || item.imageUrl || "";
}

export const worldMoneyVisualUrl =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" fill="none">' +
      '<defs><radialGradient id="coinBg" cx="35%" cy="30%" r="70%">' +
      '<stop offset="0%" stop-color="#fff4cc"/>' +
      '<stop offset="48%" stop-color="#e8c77a"/>' +
      '<stop offset="100%" stop-color="#9e7226"/>' +
      '</radialGradient></defs>' +
      '<circle cx="48" cy="48" r="40" fill="url(#coinBg)" stroke="#f8e3a3" stroke-width="3"/>' +
      '<circle cx="48" cy="48" r="31" fill="none" stroke="#7d5617" stroke-opacity="0.55" stroke-width="2" stroke-dasharray="4 3"/>' +
      '<rect x="37" y="37" width="22" height="22" rx="3" fill="#23180a" fill-opacity="0.82" stroke="#f7df9d" stroke-width="2.5"/>' +
      '</svg>',
  );

export const focusCutoutFallbackBackgroundColor = "#FF2BD6";

export const focusVisualPromptVersion = "breach_visual_override_v19_complete_subject_assets";

export const focusVisualPrewarmBatchSize = 2;

export function getInventoryItemTypeLabel(item: WorldInventoryItem) {
  if (item.id === WORLD_MONEY_ITEM_ID) return "货币";
  if (item.type === "consumable") return "消耗品";
  if (item.type === "equipment") return "装备";
  return "其他物品";
}

export type InventoryCategoryFilter = "all" | "consumable" | "equipment" | "common";

export const equipmentSlotPresentation: Record<string, {
  left: number;
  top: number;
  anchor?: { x: number; y: number };
  rail?: "left" | "right";
}> = {
  accessory_1: { left: 10, top: 12 },
  accessory_2: { left: 50, top: 12 },
  accessory_3: { left: 90, top: 12 },
  head: { left: 18, top: 43, anchor: { x: 50, y: 31 }, rail: "left" },
  body: { left: 82, top: 53, anchor: { x: 50, y: 48 }, rail: "right" },
  left_hand: { left: 18, top: 64, anchor: { x: 42, y: 59 }, rail: "left" },
  right_hand: { left: 82, top: 72, anchor: { x: 58, y: 59 }, rail: "right" },
  legs: { left: 18, top: 86, anchor: { x: 50, y: 77 }, rail: "left" },
};

export type FocusVisualGenerationSource = "prewarm" | "open" | "manual";

export function getFocusVisualGenerationKey(sceneId: string, hotspotId: string) {
  return `${sceneId}:${hotspotId}`;
}

export function getFocusVisualPromptVersion(meta?: Record<string, unknown>) {
  const promptDebug = meta?.promptDebug as { promptVersion?: unknown } | undefined;
  return typeof promptDebug?.promptVersion === "string" ? promptDebug.promptVersion : "";
}

export function hasCurrentFocusVisualPrompt(meta?: Record<string, unknown>) {
  return getFocusVisualPromptVersion(meta) === focusVisualPromptVersion;
}

export function getFocusVisualBackgroundColor(meta?: Record<string, unknown>) {
  const direct = typeof meta?.fixedBackgroundColor === "string" ? meta.fixedBackgroundColor : "";
  const promptDebug = meta?.promptDebug as { fixedBackgroundColor?: unknown } | undefined;
  const debugColor =
    typeof promptDebug?.fixedBackgroundColor === "string" ? promptDebug.fixedBackgroundColor : "";
  return direct || debugColor || focusCutoutFallbackBackgroundColor;
}

export function isFocusVisualNavigationHotspot(hotspot: SceneHotspot) {
  return hotspot.type === "entrance" || hotspot.type === "return";
}

export function hasHotspotObjectInteractionMetadata(hotspot: SceneHotspot) {
  return Boolean(
    hotspot.pickupMode ||
      hotspot.pickupItemId ||
      hotspot.pickupItemName ||
      hotspot.focusVisualKind ||
      hotspot.focusImageUrl ||
      hotspot.focusCutoutImageUrl ||
      hotspot.patchImageUrl,
  );
}

export function canHotspotStartStageInteraction(hotspot: SceneHotspot) {
  if (isFocusVisualNavigationHotspot(hotspot)) return false;
  if (hotspot.visible === false || hotspot.generationStatus === "failed") return false;
  return (
    hotspot.type === "dialogue" ||
    hotspot.type === "note" ||
    hotspot.type === "visual_patch" ||
    Boolean(hotspot.entityKind) ||
    hasHotspotObjectInteractionMetadata(hotspot)
  );
}

export function getCharacterEvaluationTask(characterId: string | undefined, tasks: BackgroundGenerationTask[]) {
  const key = String(characterId || "").trim();
  if (!key) return null;
  return tasks.find(
    (task) =>
      task.kind === "interaction_evaluation" &&
      task.status === "generating" &&
      task.characterId === key,
  ) || null;
}

export function isLightSceneEventAnchorHotspot(hotspot: SceneHotspot) {
  return (
    hotspot.id.startsWith("event_anchor") ||
    hotspot.createdByAction?.startsWith("轻互动事件锚点：")
  );
}

export function shouldShowHotspotPickupState(hotspot: SceneHotspot) {
  if (isFocusVisualNavigationHotspot(hotspot)) return false;
  if (isFocusVisualCharacterTarget(hotspot)) return false;
  if (isLightSceneEventAnchorHotspot(hotspot)) return false;
  if (hotspot.entityKind && hotspot.entityKind !== "character") return true;
  if (hasHotspotObjectInteractionMetadata(hotspot)) return true;
  return hotspot.type === "note" || hotspot.type === "visual_patch";
}

export function isFocusVisualCharacterTarget(hotspot: SceneHotspot) {
  if (hotspot.entityKind) return hotspot.entityKind === "character";
  return Boolean(
    hotspot.characterId ||
      hotspot.characterName ||
      hotspot.focusVisualKind === "character" ||
      hotspot.focusDisplayMode === "dialogue-portrait" ||
      hotspot.focusDisplayMode === "dialogue-bust",
  );
}

export function isSceneEventCharacterHotspotCandidate(
  hotspot: SceneHotspot,
  hotspotsById?: ReadonlyMap<string, SceneHotspot>,
) {
  return (
    canHotspotStartStageInteraction(hotspot) &&
    isFocusVisualCharacterTarget(hotspot) &&
    (!hotspotsById || isAnchoredCharacterSceneHotspot(hotspot, hotspotsById))
  );
}

export function formatFocusVisualDuration(value: unknown) {
  const ms = Number(value);
  if (!Number.isFinite(ms) || ms < 0) return "";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)}s`;
}

export function getFocusVisualTimings(meta?: Record<string, unknown>) {
  const timings = meta?.timings as
    | { designMs?: unknown; imageGenerationMs?: unknown; cutoutMs?: unknown; totalMs?: unknown }
    | undefined;
  return {
    designMs: timings?.designMs,
    imageGenerationMs: timings?.imageGenerationMs,
    cutoutMs: timings?.cutoutMs,
    totalMs: timings?.totalMs,
  };
}
