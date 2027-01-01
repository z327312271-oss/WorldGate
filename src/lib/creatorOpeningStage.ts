import type { Scenario, ScenarioCharacterProfile, ScenarioMapRegion, ScenarioOpeningSceneBlueprint, ScenarioOpeningFirstMomentEvent } from "../types/game";
import { isAutoOpeningScene } from "./scenarioDefaults";

export function mergeOpeningSceneSnapshots(
  ...sources: Array<Scenario["openingScenes"] | undefined>
): NonNullable<Scenario["openingScenes"]> {
  const merged: NonNullable<Scenario["openingScenes"]> = [];
  const usedIds = new Set<string>();
  sources.forEach((source) => {
    (source || []).forEach((openingScene) => {
      if (!openingScene?.id || usedIds.has(openingScene.id)) return;
      usedIds.add(openingScene.id);
      merged.push(openingScene);
    });
  });
  const hasRealOpening = merged.some((openingScene) => !isAutoOpeningScene(openingScene));
  return (hasRealOpening
    ? merged.filter((openingScene) => !isAutoOpeningScene(openingScene))
    : merged
  ).slice(0, 99);
}

export function orderGeneratedRegionOpenings(
  openingScenes: NonNullable<Scenario["openingScenes"]>,
  mapRegions: ScenarioMapRegion[],
) {
  const regionOrder = new globalThis.Map(
    mapRegions.map((region, index) => [region.id, index]),
  );
  const getGeneratedRegionId = (
    openingScene: NonNullable<Scenario["openingScenes"]>[number],
  ) => {
    const scenes = [openingScene.scene, ...(openingScene.scenes || [])].filter(Boolean);
    if (!scenes.some((scene) => scene.state?.flags?.openingWorldPackage === true)) return "";
    return String(
      scenes.find((scene) => scene.state?.flags?.presetRegionId)?.state?.flags?.presetRegionId || "",
    );
  };
  const orderedGenerated = openingScenes
    .map((openingScene, index) => ({ openingScene, index, regionId: getGeneratedRegionId(openingScene) }))
    .filter((entry) => entry.regionId)
    .sort((left, right) => {
      const leftOrder = regionOrder.get(left.regionId) ?? Number.MAX_SAFE_INTEGER;
      const rightOrder = regionOrder.get(right.regionId) ?? Number.MAX_SAFE_INTEGER;
      return leftOrder - rightOrder || left.index - right.index;
    })
    .map((entry) => entry.openingScene);
  let generatedIndex = 0;
  return openingScenes.map((openingScene) =>
    getGeneratedRegionId(openingScene)
      ? orderedGenerated[generatedIndex++] || openingScene
      : openingScene,
  );
}

export function splitOpeningPerformanceLines(value: string) {
  return value
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 6);
}

export function getOpeningPerformanceText(event: ScenarioOpeningFirstMomentEvent) {
  const lines = Array.isArray(event.lines)
    ? event.lines.map((line) => String(line || "").trim()).filter(Boolean)
    : [];
  return lines.length ? lines.join("\n") : event.line || "";
}

export const openingStageSceneTypeOptions: Array<{
  value: NonNullable<ScenarioOpeningSceneBlueprint["sceneType"]>;
  label: string;
}> = [
  { value: "room", label: "房间" },
  { value: "shop", label: "店铺" },
  { value: "outdoor", label: "室外" },
  { value: "base", label: "据点" },
  { value: "event_site", label: "事件现场" },
];

export function formatOpeningStageObjects(
  items: NonNullable<ScenarioOpeningSceneBlueprint["fixedObjects"]>,
) {
  return (items || [])
    .map((item) =>
      [item.name, item.description || "", item.placementHint || ""].join("｜"),
    )
    .join("\n");
}

export function parseOpeningStageObjects(value: string) {
  return String(value || "")
    .split(/\r?\n/)
    .map((line, index) => {
      const [name, description, placementHint] = line.split("｜").map((item) => item.trim());
      if (!name) return null;
      return {
        id: `opening_object_${index + 1}_${name.slice(0, 12)}`,
        name,
        description,
        placementHint,
      };
    })
    .filter(Boolean) as NonNullable<ScenarioOpeningSceneBlueprint["fixedObjects"]>;
}

export function formatOpeningStagePickups(
  items: NonNullable<ScenarioOpeningSceneBlueprint["pickupItems"]>,
) {
  return (items || [])
    .map((item) =>
      [
        item.name,
        item.description || "",
        item.pickupMode === "requires_condition" ? "可能拾取" : "可拾取",
      ].join("｜"),
    )
    .join("\n");
}

export function parseOpeningStagePickups(value: string) {
  return String(value || "")
    .split(/\r?\n/)
    .map((line, index) => {
      const [name, description, mode] = line.split("｜").map((item) => item.trim());
      if (!name) return null;
      return {
        id: `opening_pickup_${index + 1}_${name.slice(0, 12)}`,
        name,
        description,
        pickupMode: /可能|条件|requires/i.test(mode || "") ? "requires_condition" : "allowed",
      };
    })
    .filter(Boolean) as NonNullable<ScenarioOpeningSceneBlueprint["pickupItems"]>;
}

function getOpeningStageProfile(
  blueprintCharacter: NonNullable<ScenarioOpeningSceneBlueprint["presentCharacters"]>[number],
  profiles: ScenarioCharacterProfile[],
) {
  return profiles.find(
    (profile) =>
      profile.id === blueprintCharacter.profileId ||
      profile.id === blueprintCharacter.id ||
      profile.name === blueprintCharacter.name,
  );
}

export function applyOpeningStageBlueprintToScenario(scenario: Scenario): Scenario {
  const blueprint = scenario.openingSceneBlueprint;
  if (!blueprint?.enabled) return scenario;
  const locationName = String(blueprint.locationName || scenario.startingLocation || "开局场景").trim();
  const stageLines = [
    blueprint.locationDescription ? `第一幕地点：${blueprint.locationDescription}` : "",
    blueprint.sceneType ? `第一幕类型：${blueprint.sceneType}` : "",
    blueprint.presentCharacters?.length
      ? `第一幕在场/附近人物：${blueprint.presentCharacters
          .map((character) => `${character.name}${character.role ? `(${character.role})` : ""}${character.note ? `：${character.note}` : ""}`)
          .join("；")}`
      : "",
    blueprint.fixedObjects?.length
      ? `第一幕固定互动物：${blueprint.fixedObjects
          .map((item) => `${item.name}${item.description ? `：${item.description}` : ""}${item.placementHint ? `，位置：${item.placementHint}` : ""}`)
          .join("；")}`
      : "",
    blueprint.pickupItems?.length
      ? `第一幕可拾取叠加物：${blueprint.pickupItems
          .map((item) => `${item.name}${item.description ? `：${item.description}` : ""}${item.pickupMode === "requires_condition" ? "（可能拾取）" : "（可拾取）"}`)
          .join("；")}。这些不要强制画进全景，可作为后续叠加热点。`
      : "",
    blueprint.firstEvent?.enabled
      ? `第一幕事件锚点：${blueprint.firstEvent.targetName || "自动选择"}。${blueprint.firstEvent.intent || ""}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
  const presetLocations = scenario.presetLocations?.length
    ? scenario.presetLocations.map((location, index) =>
        location.role === "start" || index === 0
          ? {
              ...location,
              name: locationName,
              role: "start" as const,
              description: [blueprint.locationDescription, location.description]
                .filter(Boolean)
                .join("\n"),
              openingMode: "natural_panorama" as const,
              openingPriority: "core" as const,
              interactionFocus: [stageLines, location.interactionFocus]
                .filter(Boolean)
                .join("\n"),
              navigationHint: [
                "第一幕舞台优先保证玩家第一分钟有可互动的人、物或事件锚点。",
                location.navigationHint,
              ]
                .filter(Boolean)
                .join("\n"),
            }
          : location,
      )
    : [
        {
          id: "opening_stage_start",
          name: locationName,
          description: blueprint.locationDescription || scenario.startingLocation || locationName,
          role: "start" as const,
          x: 0,
          y: 0,
          z: 0,
          openingMode: "natural_panorama" as const,
          openingPriority: "core" as const,
          connections: [],
          interactionFocus: stageLines,
          navigationHint: "第一幕舞台起点。",
        },
      ];
  const event = blueprint.firstEvent;
  const eventProfile =
    event?.targetKind === "character" && event.targetName
      ? (scenario.characterProfiles || []).find((profile) => profile.name === event.targetName)
      : blueprint.presentCharacters
          ?.map((character) => getOpeningStageProfile(character, scenario.characterProfiles || []))
          .find(Boolean);
  const openingFirstMomentEvent =
    event?.enabled && event.intent
      ? {
          ...scenario.openingFirstMomentEvent,
          enabled: true,
          targetType:
            event.targetKind === "character"
              ? "character"
              : event.targetKind === "object"
                ? "mechanism"
                : event.targetKind === "item"
                  ? "item"
                  : "auto",
          targetProfileId: eventProfile?.id,
          targetName: event.targetName || eventProfile?.name,
          title: event.title || "第一幕事件",
          line: event.intent,
          lines: splitOpeningPerformanceLines(event.intent),
          presentation: event.targetKind === "character" || eventProfile ? "dialogue" : "event_prompt",
          waitForPlayerStart: true,
        } satisfies ScenarioOpeningFirstMomentEvent
      : scenario.openingFirstMomentEvent;
  return {
    ...scenario,
    startingLocation: locationName,
    presetLocations,
    openingFirstMomentEvent,
  };
}
