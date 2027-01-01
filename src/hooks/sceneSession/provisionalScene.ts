import type { ActionOption, Scenario, SceneSnapshot } from "../../types/game";
import { actionLooksLikeNewLocation, createLocationTitleFromAction } from "./entryDesign";

export function normalizeStreamText(text: string) {
  return String(text || "").replace(/\r\n/g, "\n").trimEnd();
}

export function appendWithOverlap(previous: string, next: string) {
  const prev = normalizeStreamText(previous);
  const incoming = normalizeStreamText(next);
  if (!incoming) return prev;
  if (!prev) return incoming;
  if (incoming.startsWith(prev)) return incoming;
  if (prev.startsWith(incoming) || prev.includes(incoming)) return prev;

  const maxOverlap = Math.min(prev.length, incoming.length);
  for (let length = maxOverlap; length >= 12; length -= 1) {
    if (prev.endsWith(incoming.slice(0, length))) {
      return `${prev}${incoming.slice(length)}`;
    }
  }

  return incoming.length > prev.length ? incoming : prev;
}

export function sceneWithNarrativeText(scene: SceneSnapshot, narrativeText: string): SceneSnapshot {
  return {
    ...scene,
    narrativeText,
    segments: [{ text: narrativeText, imageIndex: 0 }],
  };
}

function buildProvisionalOptions(): ActionOption[] {
  return [
    { id: "provisional_inspect", iconName: "Search", label: "继续检查" },
    { id: "provisional_custom", iconName: "PenLine", label: "自由行动" },
  ];
}

export function createProvisionalScene({
  action,
  fallbackScene,
  narrativeText,
  scenario,
  streamPreviewId,
  transitionVisualScene,
}: {
  action: string;
  fallbackScene: SceneSnapshot | null;
  narrativeText: string;
  scenario: Scenario;
  streamPreviewId: string;
  transitionVisualScene?: SceneSnapshot | null;
}): SceneSnapshot {
  const source = fallbackScene || transitionVisualScene;
  const stableText = normalizeStreamText(narrativeText);
  const now = Date.now();
  const shouldCreateFreshLocation = actionLooksLikeNewLocation(action, stableText);
  const title = shouldCreateFreshLocation
    ? createLocationTitleFromAction(action, stableText, scenario.title || "新场景")
    : source?.title || scenario.title || "新场景";
  const locationKey = shouldCreateFreshLocation
    ? `${scenario.id || "scene"}_provisional_${now}`
    : source?.locationKey ||
      transitionVisualScene?.locationKey ||
      `${scenario.id || "scene"}_provisional`;
  const imagePrompt = shouldCreateFreshLocation
      ? [
          `画出${title}。`,
          scenario.imagePrompt,
      ]
        .filter(Boolean)
        .join("\n")
    : source?.imagePrompt ||
      scenario.imagePrompt ||
      `画出${title}。`;

  return {
    id: streamPreviewId,
    title,
    subtitle: shouldCreateFreshLocation ? "正在生成新地点" : source?.subtitle || "剧情继续",
    locationKey,
    narrativeText: stableText,
    segments: [{ text: stableText, imageIndex: 0 }],
    state: shouldCreateFreshLocation ? {} : source?.state || transitionVisualScene?.state || {},
    objects: !shouldCreateFreshLocation && source?.objects?.length
      ? source.objects
      : shouldCreateFreshLocation
        ? []
        : transitionVisualScene?.objects || [],
    options: buildProvisionalOptions(),
    interaction: source?.interaction,
    imagePrompt,
    imagePrompts: shouldCreateFreshLocation
      ? [imagePrompt]
      : source?.imagePrompts?.length
        ? source.imagePrompts
        : [imagePrompt],
    imageVariants: shouldCreateFreshLocation ? [] : source?.imageVariants || [],
    activeImageId: shouldCreateFreshLocation ? undefined : source?.activeImageId,
    parentSceneId: transitionVisualScene?.id,
    createdByAction: action,
    createdAt: shouldCreateFreshLocation ? now : source?.createdAt || now,
    needsNewImage: shouldCreateFreshLocation,
  };
}
