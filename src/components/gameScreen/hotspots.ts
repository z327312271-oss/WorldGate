import {
  AlertTriangle,
  DoorOpen,
  Eye,
  EyeOff,
  Image as ImageIcon,
  LoaderCircle,
  MessageCircle,
  Package,
} from "lucide-react";
import {
  hasHotspotSceneWorldAnchor,
  isCharacterSceneHotspot,
} from "../../lib/hotspotAnchors";
import {
  getHotspotWorldCharacterId,
  getHotspotWorldCharacterName,
  worldCharacterAllowsHotspot,
} from "../../lib/worldCharacters";
import type {
  SceneMapEdge,
  SceneMapNode,
  SceneHotspot,
  SceneImageVariant,
  SceneSnapshot,
  WorldCharacterState,
} from "../../types/game";

export type SceneLayerKind =
  | "navigation"
  | "dialogue"
  | "observation"
  | "visual_state"
  | "system_hidden";

export function getHotspotPresentation(hotspot: SceneHotspot, isExpanded = false) {
  const generationStatus = hotspot.generationStatus;
  if (generationStatus === "generating") {
    return {
      Icon: LoaderCircle,
      title: hotspot.generationMessage || "正在后台生成",
      badge: "生成中",
      buttonClass: "wg-hotspot-theme-generating",
      glowClass: "wg-hotspot-glow-generating",
      badgeClass: "wg-hotspot-badge-generating",
    };
  }

  if (generationStatus === "failed") {
    return {
      Icon: AlertTriangle,
      title: hotspot.generationMessage || "后台生成失败",
      badge: "失败",
      buttonClass: "wg-hotspot-theme-failed",
      glowClass: "wg-hotspot-glow-failed",
      badgeClass: "wg-hotspot-badge-failed",
    };
  }

  if (hotspot.resourceEcologyId && hotspot.pickupMode === "allowed") {
    return {
      Icon: Package,
      title: "查看物品",
      badge: "物品",
      buttonClass: "wg-hotspot-theme-visual",
      glowClass: "wg-hotspot-glow-visual",
      badgeClass: "wg-hotspot-badge-visual",
    };
  }

  if (hotspot.type === "visual_patch") {
    const isVisible = hotspot.patchVisible !== false;
    return {
      Icon: isVisible ? ImageIcon : EyeOff,
      title: isVisible ? "隐藏这处改动" : "显示这处改动",
      badge: isVisible ? "局部改图" : "已隐藏",
      buttonClass: isVisible ? "wg-hotspot-theme-visual" : "wg-hotspot-theme-muted",
      glowClass: isVisible ? "wg-hotspot-glow-visual" : "wg-hotspot-glow-muted",
      badgeClass: isVisible ? "wg-hotspot-badge-visual" : "wg-hotspot-badge-muted",
    };
  }

  if (hotspot.type === "note") {
    return {
      Icon: MessageCircle,
      title: isExpanded ? "收起详情" : "查看详情",
      badge: hotspot.entityKind === "character" ? "人物" : "对象",
      buttonClass: "wg-hotspot-theme-dialogue",
      glowClass: "wg-hotspot-glow-dialogue",
      badgeClass: "wg-hotspot-badge-dialogue",
    };
  }

  if (hotspot.type === "dialogue") {
    const isCharacter = hotspot.entityKind === "character";
    return {
      Icon: MessageCircle,
      title: isExpanded ? "收起互动" : isCharacter ? "与人物交谈" : "与对象互动",
      badge: isCharacter ? "交谈" : "互动",
      buttonClass: "wg-hotspot-theme-dialogue",
      glowClass: "wg-hotspot-glow-dialogue",
      badgeClass: "wg-hotspot-badge-dialogue",
    };
  }

  if (hotspot.type === "return") {
    return {
      Icon: DoorOpen,
      title: "前往已发现地点",
      badge: "返回",
      buttonClass: "wg-hotspot-theme-return",
      glowClass: "wg-hotspot-glow-return",
      badgeClass: "wg-hotspot-badge-return",
    };
  }

  if (hotspot.type === "entrance" && hotspot.generationStatus === "generating") {
    return {
      Icon: DoorOpen,
      title: hotspot.generationMessage || "新地点正在后台生成",
      badge: "生成中",
      buttonClass: "wg-hotspot-theme-generating",
      glowClass: "wg-hotspot-glow-generating",
      badgeClass: "wg-hotspot-badge-generating",
    };
  }

  if (hotspot.type === "entrance" && hotspot.generationStatus === "failed") {
    return {
      Icon: DoorOpen,
      title: hotspot.generationMessage || "新地点生成失败",
      badge: "失败",
      buttonClass: "wg-hotspot-theme-failed",
      glowClass: "wg-hotspot-glow-failed",
      badgeClass: "wg-hotspot-badge-failed",
    };
  }

  return {
    Icon: DoorOpen,
    title: "进入已发现地点",
    badge: "入口",
    buttonClass: "wg-hotspot-theme-navigation",
    glowClass: "wg-hotspot-glow-navigation",
    badgeClass: "wg-hotspot-badge-navigation",
  };
}

function cleanInteractionTargetLabel(value: unknown) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/^(事件[:：]?|观察点|查看细节|观察|查看|细看|端详|看一看|看看|拿起|拾取|捡起|收起|取得|尝试取得|打开|操作|启动|拉动|按下|使用|询问|交谈|对话|检查|调查|触碰|应对|互动)\s*[:：-]?\s*/u, "")
    .trim();
}

function formatHotspotTargetLabel(...candidates: unknown[]) {
  const targetName = candidates
    .map(cleanInteractionTargetLabel)
    .find(Boolean);
  return targetName || "对象";
}

export function getHotspotDisplayLabel(hotspot: SceneHotspot) {
  if (hotspot.generationStatus === "generating") {
    const destination = hotspot.label.replace(/^(?:前往|正在生成)\s*/, "").trim() || "新地点";
    return `正在生成 ${destination}`;
  }
  if (hotspot.generationStatus === "failed") {
    const destination = hotspot.label.replace(/^(?:前往|生成失败)\s*/, "").trim() || "新地点";
    return `生成失败 ${destination}`;
  }
  if (hotspot.resourceEcologyId && hotspot.pickupMode === "allowed") {
    const targetName = cleanInteractionTargetLabel(
      hotspot.pickupItemName || hotspot.entityName || hotspot.label,
    );
    return targetName || "物品";
  }
  if (hotspot.type === "dialogue") {
    return formatHotspotTargetLabel(
      hotspot.entityName,
      hotspot.characterName,
      hotspot.pickupItemName,
      hotspot.label,
    );
  }
  if (hotspot.type === "note") {
    return formatHotspotTargetLabel(
      hotspot.entityName ||
      hotspot.characterName ||
      hotspot.pickupItemName ||
      hotspot.label,
    );
  }
  if (
    (hotspot.type === "entrance" || hotspot.type === "return") &&
    (hotspot.targetSceneId || hotspot.targetLocationKey) &&
    hotspot.content
  ) {
    const targetFromContent = hotspot.content.match(/^前往[“"]([^”"]+)[”"]/);
    const destination = targetFromContent?.[1]?.trim();
    if (destination) return `前往 ${destination}`;
  }
  if (hotspot.type === "return" && !/^前往\s*/.test(hotspot.label)) {
    const destination = hotspot.label.replace(/^返回\s*/, "").trim() || "来处";
    return `前往 ${destination}`;
  }
  return hotspot.label;
}

/**
 * Short, player-facing labels for the lightweight panorama marker.
 * The semantic hotspot label remains unchanged for logs and dialogue state;
 * this only gives navigation and character interaction a single readable verb.
 */
export function getHotspotUiLabel(hotspot: SceneHotspot) {
  const displayLabel = getHotspotDisplayLabel(hotspot);
  if (hotspot.generationStatus === "generating" || hotspot.generationStatus === "failed") {
    return displayLabel;
  }

  if (hotspot.type === "entrance" || hotspot.type === "return") {
    const destination = displayLabel
      .replace(/^前往\s*/u, "")
      .replace(/^返回\s*/u, "")
      .trim();
    return destination || "地点";
  }

  if (hotspot.type === "dialogue") {
    const character = displayLabel.replace(/^交谈\s*/u, "").trim();
    return character || "人物";
  }

  return displayLabel;
}

export function isSceneVersionHotspot(hotspot: SceneHotspot) {
  return (
    hotspot.type === "note" ||
    hotspot.type === "visual_patch" ||
    hotspot.type === "dialogue"
  );
}

export function getHotspotLayerKind(hotspot: SceneHotspot): SceneLayerKind {
  if (hotspot.visible === false) return "system_hidden";
  if (hotspot.type === "entrance" || hotspot.type === "return") return "navigation";
  if (hotspot.type === "dialogue") return "dialogue";
  if (
    hotspot.type === "note" &&
    (hotspot.entityKind ||
      hotspot.interactionMode ||
      hotspot.pickupMode === "allowed" ||
      hotspot.pickupMode === "requires_condition" ||
      hotspot.id.startsWith("event_anchor") ||
      hotspot.createdByAction?.startsWith("轻互动事件锚点："))
  ) {
    return "dialogue";
  }
  if (hotspot.type === "note") return "dialogue";
  if (hotspot.type === "visual_patch") return "visual_state";
  return "system_hidden";
}

export const sceneLayerLabels: Record<SceneLayerKind, string> = {
  navigation: "移动连接",
  dialogue: "互动",
  observation: "记录",
  visual_state: "视觉状态",
  system_hidden: "后台隐藏",
};

export function hotspotMatchesActiveImage(
  hotspot: SceneHotspot,
  activeImageId: string | undefined,
  // Variants that are the same picture as the active one (same URL or derived from it).
  // A redraw of the clean background keeps the URL but gets a new id; hotspots made on
  // any of those ids still belong to the picture the player sees.
  equivalentImageIds?: ReadonlySet<string>,
) {
  if (!isSceneVersionHotspot(hotspot)) return true;
  if (!hotspot.baseImageId || !activeImageId) return true;
  return hotspot.baseImageId === activeImageId || Boolean(equivalentImageIds?.has(hotspot.baseImageId));
}

/**
 * Keep navigation hotspots tied to the panorama recognition result.
 *
 * Map edges do not contain image coordinates. Creating a left/right hotspot
 * from an edge would make a missing visual placement look like a real entry,
 * so an incomplete edge is left for diagnostics and recognition retry.
 */
export function recoverMissingMapNavigationHotspots(params: {
  scene: SceneSnapshot;
  scenesById: Record<string, SceneSnapshot>;
  sceneMapEdges: SceneMapEdge[];
  sceneMapNodes?: SceneMapNode[];
  now?: number;
}) {
  // Navigation placement is visual evidence from the panorama. A map edge by
  // itself contains no coordinates, so recovering a hotspot at a guessed
  // left/right position would create a misleading entrance on the floor.
  // Keep the saved hotspots exactly as generated; an incomplete edge remains
  // visible in diagnostics and can be re-run through hotspot recognition.
  return params.scene.hotspots || [];
}

export function getLatestCharacterPackageId(hotspots: SceneHotspot[]) {
  return hotspots.reduce(
    (latest, hotspot) => {
      if (!hotspot.characterStatePackageId) return latest;
      const createdAt = Number(hotspot.createdAt || 0);
      return !latest.id || createdAt >= latest.createdAt
        ? { id: hotspot.characterStatePackageId, createdAt }
        : latest;
    },
    { id: "", createdAt: -1 },
  ).id;
}

export function isArchivedCharacterPackageHotspot(
  hotspot: SceneHotspot,
  latestCharacterPackageId: string,
) {
  if (hotspot.baseImageId) return false;
  return Boolean(
    hotspot.characterStatePackageId &&
      latestCharacterPackageId &&
      hotspot.characterStatePackageId !== latestCharacterPackageId,
  );
}

export function linkedPatchIsHidden(
  hotspot: SceneHotspot,
  hotspotsById: ReadonlyMap<string, SceneHotspot>,
  characterContext?: {
    currentSceneId?: string | null;
    currentLocationKey?: string | null;
    worldCharacters?: Record<string, WorldCharacterState>;
  },
) {
  if (!hotspot.linkedPatchHotspotId) return false;
  const linkedPatch = hotspotsById.get(hotspot.linkedPatchHotspotId);
  if (
    linkedPatch?.type === "visual_patch" &&
    linkedPatch.characterStatePackageId
  ) {
    return !worldCharacterAllowsHotspot({
      hotspot: linkedPatch,
      currentSceneId: characterContext?.currentSceneId,
      currentLocationKey: characterContext?.currentLocationKey,
      worldCharacters: characterContext?.worldCharacters,
      hotspotsById,
    });
  }
  return linkedPatch?.type === "visual_patch" && linkedPatch.patchVisible === false;
}

export function isPlayerVisibleHotspot(
  hotspot: SceneHotspot,
  activeImageId: string | undefined,
  latestCharacterPackageId: string,
  hotspotsById: ReadonlyMap<string, SceneHotspot>,
  characterContext?: {
    currentSceneId?: string | null;
    currentLocationKey?: string | null;
    worldCharacters?: Record<string, WorldCharacterState>;
  },
  equivalentImageIds?: ReadonlySet<string>,
) {
  if (hotspot.visible === false) return false;
  if (hotspot.id.startsWith("opening_anchor_")) return false;
  if (hotspot.id.startsWith("event_anchor")) return false;
  if (hotspot.createdByAction?.startsWith("轻互动事件锚点：")) return false;
  if (hotspot.type === "entrance" || hotspot.type === "return") return true;
  if (isArchivedCharacterPackageHotspot(hotspot, latestCharacterPackageId)) return false;
  if (!hotspotMatchesActiveImage(hotspot, activeImageId, equivalentImageIds)) return false;
  if (isCharacterSceneHotspot(hotspot) && !hasHotspotSceneWorldAnchor(hotspot, hotspotsById)) {
    return false;
  }
  if (hotspot.type === "visual_patch" && hotspot.characterStatePackageId) return false;
  if (linkedPatchIsHidden(hotspot, hotspotsById, characterContext)) return false;
  if (
    !worldCharacterAllowsHotspot({
      hotspot,
      currentSceneId: characterContext?.currentSceneId,
      currentLocationKey: characterContext?.currentLocationKey,
      worldCharacters: characterContext?.worldCharacters,
      hotspotsById,
    })
  ) {
    return false;
  }
  return true;
}

function getNormalizedCharacterHotspotName(hotspot: SceneHotspot) {
  return getHotspotWorldCharacterName(hotspot)
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .toLocaleLowerCase();
}

function getCharacterHotspotDedupeKey(
  hotspot: SceneHotspot,
  explicitIdByName?: ReadonlyMap<string, string | null>,
) {
  if (!isCharacterSceneHotspot(hotspot)) return null;

  const explicitCharacterId = String(hotspot.characterId || "").trim();
  if (explicitCharacterId) {
    const characterId = getHotspotWorldCharacterId(hotspot);
    return characterId ? `id:${characterId.toLocaleLowerCase()}` : null;
  }

  const characterName = getNormalizedCharacterHotspotName(hotspot);
  const matchingExplicitId = characterName ? explicitIdByName?.get(characterName) : null;
  if (matchingExplicitId) return matchingExplicitId;
  return characterName ? `name:${characterName}` : null;
}

function getCharacterHotspotRepresentationPriority(hotspot: SceneHotspot) {
  if (hotspot.linkedPatchHotspotId || hotspot.characterStatePackageId) return 3;
  if (hotspot.focusDisplayMode !== "dialogue-bust") return 2;
  return 1;
}

export function deduplicateCharacterHotspots(hotspots: SceneHotspot[]) {
  const explicitIdByName = new Map<string, string | null>();
  for (const hotspot of hotspots) {
    const characterId = String(hotspot.characterId || "").trim();
    const characterName = getNormalizedCharacterHotspotName(hotspot);
    if (!characterId || !characterName) continue;
    const idKey = getCharacterHotspotDedupeKey(hotspot);
    if (!idKey) continue;
    const existingId = explicitIdByName.get(characterName);
    explicitIdByName.set(
      characterName,
      existingId === undefined || existingId === idKey ? idKey : null,
    );
  }

  const winners = new Map<string, { hotspot: SceneHotspot; priority: number }>();

  for (const hotspot of hotspots) {
    const key = getCharacterHotspotDedupeKey(hotspot, explicitIdByName);
    if (!key) continue;
    const priority = getCharacterHotspotRepresentationPriority(hotspot);
    const current = winners.get(key);
    if (!current || priority > current.priority) {
      winners.set(key, { hotspot, priority });
    }
  }

  return hotspots.filter((hotspot) => {
    const key = getCharacterHotspotDedupeKey(hotspot, explicitIdByName);
    return !key || winners.get(key)?.hotspot === hotspot;
  });
}

export function imageBelongsToCurrentScene(image: SceneImageVariant, scene: SceneSnapshot) {
  if (image.transient) return false;
  if (image.ownerSceneId) return image.ownerSceneId === scene.id;
  if (image.ownerLocationKey) return image.ownerLocationKey === scene.locationKey;
  return !scene.imageVariants?.some(
    (candidate) =>
      !candidate.transient &&
      (candidate.ownerSceneId === scene.id || candidate.ownerLocationKey === scene.locationKey),
  );
}
