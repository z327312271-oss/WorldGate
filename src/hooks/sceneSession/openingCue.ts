import type {
  RuntimeEventPerformanceCue,
  Scenario,
  ScenarioCharacterProfile,
  ScenarioOpeningFirstMomentEvent,
  SceneSnapshot,
} from "../../types/game";
import { characterProfileMatchKey } from "./characterLookup";
import { createHotspotId } from "./regionHotspots";

function openingFirstMomentAnchorType(
  event: ScenarioOpeningFirstMomentEvent,
): RuntimeEventPerformanceCue["anchorType"] {
  if (event.targetType === "character") return "character";
  if (event.targetType === "item" || event.targetType === "clue") return "item";
  if (event.targetType === "mechanism") return "mechanism";
  if (event.targetType === "region") return "location";
  return event.targetHotspotId ? "hotspot" : "location";
}

function findOpeningFirstMomentBoundHotspot(
  event: ScenarioOpeningFirstMomentEvent,
  scene: SceneSnapshot,
  profile?: ScenarioCharacterProfile | null,
) {
  const hotspots = scene.hotspots || [];
  const explicitHotspotId = String(event.targetHotspotId || "").trim();
  if (explicitHotspotId) {
    return hotspots.find((hotspot) => hotspot.id === explicitHotspotId) || null;
  }

  const targetNames = [
    event.targetName,
    profile?.name,
  ]
    .map((value) => characterProfileMatchKey(value))
    .filter(Boolean);
  if (!targetNames.length) return null;

  return (
    hotspots.find((hotspot) => {
      const hotspotKeys = [
        hotspot.label,
        hotspot.entityName,
        hotspot.characterName,
        hotspot.characterId,
        hotspot.content,
      ]
        .map((value) => characterProfileMatchKey(value))
        .filter(Boolean);
      return targetNames.some((targetKey) =>
        hotspotKeys.some(
          (hotspotKey) =>
            hotspotKey === targetKey ||
            hotspotKey.includes(targetKey) ||
            targetKey.includes(hotspotKey),
        ),
      );
    }) || null
  );
}

export function createOpeningFirstMomentCue(params: {
  scenario: Scenario;
  scene: SceneSnapshot;
  now: number;
}): RuntimeEventPerformanceCue | null {
  const event = params.scenario.openingFirstMomentEvent;
  if (!event?.enabled) return null;

  const profile =
    event.targetProfileId && Array.isArray(params.scenario.characterProfiles)
      ? params.scenario.characterProfiles.find((item) => item.id === event.targetProfileId)
      : null;
  const boundHotspot = findOpeningFirstMomentBoundHotspot(event, params.scene, profile);
  if (!boundHotspot) return null;

  const anchorName = event.targetName || profile?.name || "";
  const title = event.title || anchorName || "开局事件";
  const lines = (event.lines || [])
    .map((line) => String(line || "").trim())
    .filter(Boolean)
    .slice(0, 6);
  const line = lines.length ? lines.join("\n") : event.line || title;

  return {
    id: createHotspotId("opening_first_moment"),
    mineId: `opening_first_moment:${params.scenario.id}:${params.scene.id}`,
    source: "opening_first_moment",
    sceneId: params.scene.id,
    locationKey: params.scene.locationKey,
    hotspotId: boundHotspot.id,
    anchorType: openingFirstMomentAnchorType(event),
    anchorName,
    title,
    line,
    lines,
    summary: line || event.title || anchorName,
    presentation: event.presentation,
    delayMs: event.delayMs,
    waitForPlayerStart: event.waitForPlayerStart !== false,
    createdAt: params.now,
  };
}
