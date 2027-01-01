import type { DirectorCard, SceneHotspot, SceneSnapshot } from "../../types/game";
import { normalizeInteractiveEntityKind } from "./interactionTargets";

function buildDirectorCardImageGuidance(card: DirectorCard | null | undefined) {
  if (!card) return "";
  const lines = [
    "Optional director discovery target for this new scene:",
    card.title ? `- Beat: ${card.title}` : "",
    card.visualIntent ? `- Visible target to include naturally: ${card.visualIntent}` : "",
    card.targetName ? `- Target name: ${card.targetName}` : "",
    card.summary ? `- Playable intent: ${card.summary}` : "",
    "The visible target must belong to the scene, be physically present, and read as an optional curiosity rather than a forced cutscene.",
  ].filter(Boolean);
  return lines.join("\n");
}

export function withDirectorCardImageGuidance(
  scene: SceneSnapshot,
  card: DirectorCard | null | undefined,
) {
  const cardPrompt = buildDirectorCardImageGuidance(card);
  if (!cardPrompt || scene.imagePrompt.includes(cardPrompt)) return scene;
  const nextPlan = scene.explorationPlan
    ? {
        ...scene.explorationPlan,
        inSceneInteractionFocus: [
          ...(scene.explorationPlan.inSceneInteractionFocus || []),
          card?.targetName || card?.title || "",
          card?.summary || "",
        ].filter(Boolean).slice(0, 8),
        ambientLifeGuidance: [
          scene.explorationPlan.ambientLifeGuidance || "",
          card?.visualIntent
            ? `Naturally include the director card target if it fits the scene: ${card.visualIntent}`
            : "",
        ].filter(Boolean).join("\n"),
      }
    : scene.explorationPlan;
  const fallbackPrompt = [scene.imagePrompt, cardPrompt].filter(Boolean).join("\n");
  return {
    ...scene,
    imagePrompt: fallbackPrompt,
    imagePrompts:
      scene.imagePrompts && scene.imagePrompts.length > 0
        ? scene.imagePrompts.map((prompt) => [prompt, cardPrompt].filter(Boolean).join("\n"))
        : fallbackPrompt
          ? [fallbackPrompt]
          : scene.imagePrompts,
    explorationPlan: nextPlan,
    objects: [
      ...(scene.objects || []).filter((object) => object.id !== "director_discovery_card"),
      {
        id: "director_discovery_card",
        name: card?.title || "导演发现牌",
        description: card?.summary || card?.visualIntent || "",
        state: {
          cardId: card?.id,
          targetKind: card?.targetKind,
          targetName: card?.targetName,
          openingLine: card?.openingLine,
          playerPrompt: card?.playerPrompt,
          rewardHint: card?.rewardHint,
          penaltyHint: card?.penaltyHint,
          minTurns: card?.minTurns,
          maxTurns: card?.maxTurns,
        },
      },
    ],
  };
}

export function getDirectorCardSceneCard(scene: SceneSnapshot | null | undefined) {
  const state = (scene?.objects || []).find((object) => object.id === "director_discovery_card")?.state;
  if (!state || typeof state !== "object") return null;
  const record = state as Record<string, unknown>;
  const id = String(record.cardId || "").trim();
  const title = String((scene?.objects || []).find((object) => object.id === "director_discovery_card")?.name || "").trim();
  if (!id || !title) return null;
  return {
    id,
    kind: "discovery" as const,
    status: "reserved" as const,
    title,
    summary: String((scene?.objects || []).find((object) => object.id === "director_discovery_card")?.description || "").trim(),
    targetKind: String(record.targetKind || "auto") as DirectorCard["targetKind"],
    targetName: String(record.targetName || "").trim() || undefined,
    openingLine: String(record.openingLine || "").trim() || undefined,
    playerPrompt: String(record.playerPrompt || "").trim() || undefined,
    rewardHint: String(record.rewardHint || "").trim() || undefined,
    penaltyHint: String(record.penaltyHint || "").trim() || undefined,
    minTurns: Number(record.minTurns) || 2,
    maxTurns: Number(record.maxTurns) || 8,
    createdAt: scene?.createdAt || Date.now(),
  } satisfies DirectorCard;
}

function getDirectorCardMatchText(card: DirectorCard | null | undefined) {
  if (!card) return "";
  return [
    card.title,
    card.summary,
    card.visualIntent,
    card.targetName,
    card.openingLine,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function scoreDirectedEventHotspot(card: DirectorCard, hotspot: SceneHotspot) {
  if (hotspot.type === "entrance" || hotspot.type === "return") return -100;
  let score = 0;
  const targetKind = card.targetKind === "region" ? "background" : card.targetKind;
  const hotspotKind = normalizeInteractiveEntityKind(hotspot.entityKind);
  if (card.targetKind === "auto") score += 12;
  if (targetKind === hotspotKind) score += 60;
  if (targetKind === "item" && hotspot.type === "note") score += 20;
  if (targetKind === "clue" && hotspot.type === "note") score += 32;
  if (targetKind === "mechanism" && hotspot.interactionMode === "use") score += 24;
  if ((targetKind === "character" || targetKind === "threat") && hotspot.type === "dialogue") score += 28;
  const cardText = getDirectorCardMatchText(card);
  const hotspotText = [
    hotspot.label,
    hotspot.entityName,
    hotspot.characterName,
    hotspot.content,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  const targetName = String(card.targetName || "").trim().toLowerCase();
  if (targetName && hotspotText.includes(targetName)) score += 80;
  for (const token of cardText.split(/[\s,，。；;、:：]+/).filter((token) => token.length >= 2)) {
    if (hotspotText.includes(token)) score += 8;
  }
  return score;
}

export function findDirectedEventTargetHotspot(
  scene: SceneSnapshot,
  card: DirectorCard | null | undefined,
) {
  if (!card) return null;
  const hasNamedTarget = Boolean(String(card.targetName || "").trim());
  const minScore = card.targetKind === "auto" && !hasNamedTarget ? 32 : 20;
  const candidates = (scene.hotspots || [])
    .filter((hotspot) => hotspot.visible !== false)
    .map((hotspot) => ({
      hotspot,
      score: scoreDirectedEventHotspot(card, hotspot),
    }))
    .filter((item) => item.score >= minScore)
    .sort((left, right) => right.score - left.score);
  return candidates[0]?.hotspot || null;
}

export function enrichDirectorDiscoveryHotspot(
  scene: SceneSnapshot,
  targetHotspot: SceneHotspot,
  card: DirectorCard,
): SceneHotspot {
  const cardLine = card.openingLine || card.summary || card.visualIntent || card.title;
  return {
    ...targetHotspot,
    label: targetHotspot.label || card.targetName || card.title,
    content: cardLine || targetHotspot.content,
    entityName: targetHotspot.entityName || card.targetName || targetHotspot.characterName,
    directorCardId: card.id,
    directedEventLocked: false,
    createdByAction: `导演发现牌：${card.title}`,
  };
}
