// Extracted from ../GameScreen.tsx without behavior changes.
import type { SceneHotspot, RuntimeEventPerformanceCue } from "../../types/game";
import { getHotspotWorldPosition } from "./panoramaGeometry";
import { characterProfileMatchKey } from "./characterPortraits";

export type RuntimeEventVisibleCue = {
  cueId: string;
  hotspotId?: string;
  title: string;
  line: string;
  createdAt: number;
};

export function cleanRuntimeEventText(value: unknown, maxLength = 360) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

export function getRuntimeEventLine(cue: RuntimeEventPerformanceCue) {
  const lines = Array.isArray(cue.lines)
    ? cue.lines
        .map((line) => String(line || "").trim().replace(/[ \t]+/g, " ").slice(0, 260))
        .filter(Boolean)
    : [];
  if (lines.length) return lines.join("\n\n").slice(0, 900);
  return cleanRuntimeEventText(cue.line || cue.summary || cue.title, 900);
}

export function getRuntimeEventScriptLines(cue: RuntimeEventPerformanceCue) {
  const titleKey = characterProfileMatchKey(cue.title);
  const rawLines =
    Array.isArray(cue.lines) && cue.lines.length
      ? cue.lines
      : String(cue.line || cue.summary || cue.title || "").split(/\n+/);
  const lines: string[] = [];
  const seen = new Set<string>();

  const addLine = (value: unknown, maxLength = 360) => {
    const line = String(value || "")
      .replace(/[ \t]+/g, " ")
      .trim()
      .slice(0, maxLength);
    const key = characterProfileMatchKey(line);
    if (!line || !key || key === titleKey || seen.has(key)) return;
    seen.add(key);
    lines.push(line);
  };

  rawLines.forEach((line) => addLine(line, 360));
  if (!lines.length) addLine(cue.summary, 360);
  if (!lines.length) addLine(cue.title, 160);
  return lines.slice(0, 28);
}

export function getRuntimeEventMatchKeys(cue: RuntimeEventPerformanceCue) {
  return [
    cue.anchorName,
    cue.title,
    cue.summary,
    cue.line,
  ]
    .map((value) => characterProfileMatchKey(value))
    .filter(Boolean);
}

export function hotspotMatchKeys(hotspot: SceneHotspot) {
  return [
    hotspot.id,
    hotspot.label,
    hotspot.entityName,
    hotspot.characterName,
    hotspot.characterId,
    hotspot.content,
  ]
    .map((value) => characterProfileMatchKey(value))
    .filter(Boolean);
}

export function getRuntimeEventHotspotScore(
  cue: RuntimeEventPerformanceCue,
  hotspot: SceneHotspot,
  hotspotsById?: ReadonlyMap<string, SceneHotspot>,
) {
  if (cue.hotspotId && hotspot.id === cue.hotspotId) return 1000;

  let score = 0;
  const cueKeys = getRuntimeEventMatchKeys(cue);
  const hotspotKeys = hotspotMatchKeys(hotspot);
  for (const cueKey of cueKeys) {
    for (const hotspotKey of hotspotKeys) {
      if (cueKey === hotspotKey) score += 180;
      else if (cueKey.length >= 2 && hotspotKey.includes(cueKey)) score += 92;
      else if (hotspotKey.length >= 2 && cueKey.includes(hotspotKey)) score += 48;
    }
  }

  if (cue.anchorType === "character") {
    if (hotspot.type === "dialogue") score += 72;
    if (hotspot.type === "visual_patch" && hotspot.characterName) score += 64;
  } else if (cue.anchorType === "item" || cue.anchorType === "mechanism") {
    if (hotspot.type === "note" || hotspot.type === "visual_patch") score += 58;
    if (hotspot.entityKind === cue.anchorType) score += 42;
  } else if (cue.anchorType === "hotspot" && hotspot.type !== "entrance") {
    score += 36;
  }

  if (cue.presentation === "dialogue" && hotspot.type === "dialogue") score += 80;
  if (cue.presentation === "inspect" && hotspot.type === "note") score += 80;
  if (cue.presentation === "camera_only" && getHotspotWorldPosition(hotspot, hotspotsById)) score += 24;
  if (hotspot.type === "dialogue") score += 18;
  if (getHotspotWorldPosition(hotspot, hotspotsById)) score += 10;
  return score;
}

export function findRuntimeEventHotspotTarget(
  cue: RuntimeEventPerformanceCue,
  hotspots: SceneHotspot[],
  hotspotsById?: ReadonlyMap<string, SceneHotspot>,
) {
  if (cue.hotspotId) {
    const exact = hotspots.find((hotspot) => hotspot.id === cue.hotspotId);
    if (exact) return exact;
  }

  const scored = hotspots
    .map((hotspot) => ({
      hotspot,
      score: getRuntimeEventHotspotScore(cue, hotspot, hotspotsById),
    }))
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score);
  if (scored[0]) return scored[0].hotspot;

  return (
    hotspots.find((hotspot) => hotspot.type === "dialogue" && getHotspotWorldPosition(hotspot, hotspotsById)) ||
    hotspots.find((hotspot) => hotspot.type !== "entrance" && hotspot.type !== "return" && getHotspotWorldPosition(hotspot, hotspotsById)) ||
    hotspots.find((hotspot) => Boolean(getHotspotWorldPosition(hotspot, hotspotsById))) ||
    null
  );
}

export function findRuntimeEventDialogueHotspot(
  target: SceneHotspot,
  hotspots: SceneHotspot[],
) {
  if (target.type === "dialogue") return target;
  return (
    hotspots.find(
      (hotspot) =>
        hotspot.type === "dialogue" &&
        hotspot.linkedPatchHotspotId &&
        hotspot.linkedPatchHotspotId === target.id,
    ) ||
    hotspots.find(
      (hotspot) =>
        hotspot.type === "dialogue" &&
        target.characterStateId &&
        hotspot.characterStateId === target.characterStateId,
    ) ||
    hotspots.find(
      (hotspot) =>
        hotspot.type === "dialogue" &&
        characterProfileMatchKey(hotspot.characterName || hotspot.entityName || hotspot.label) ===
          characterProfileMatchKey(target.characterName || target.entityName || target.label),
    ) ||
    null
  );
}

export function appendRuntimeEventLineToHotspot(
  hotspot: SceneHotspot,
  line: string,
): Partial<SceneHotspot> | null {
  const existingContent = cleanRuntimeEventText(hotspot.content, 1200);
  if (existingContent.includes(line)) return null;
  return {
    content: existingContent ? `${existingContent}\n\n${line}` : line,
    expandedByDefault: false,
  };
}
