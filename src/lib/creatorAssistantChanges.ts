import type { Scenario } from "../types/game";

type CreatorChangeCategory = "idea" | "overview" | "map" | "characters" | "generated";

const categoryLabels: Record<CreatorChangeCategory, string> = {
  idea: "最初的世界想法",
  overview: "世界概览与美术方向",
  map: "区域、地点与地图连接",
  characters: "人物名单、档案与人物素材",
  generated: "已生成的可玩区域",
};

function imageMarker(value: string) {
  return `${value.length}:${value.slice(0, 24)}:${value.slice(-24)}`;
}

function stableSnapshot(value: unknown) {
  return JSON.stringify(value, (key, item) => {
    if (typeof item === "string" && /image|cutout/i.test(key)) return imageMarker(item);
    if (key === "creatorSession" || key === "updatedAt" || key === "createdAt") return undefined;
    return item;
  });
}

function categorySnapshots(scenario: Scenario) {
  const brief = scenario.creativeBrief || {};
  return {
    idea: stableSnapshot({ title: scenario.title, wish: brief.wish }),
    overview: stableSnapshot({
      description: scenario.description,
      playerIdentity: scenario.playerIdentity,
      systemPrompt: scenario.systemPrompt,
      mainObjective: scenario.mainObjective,
      economyGuide: scenario.economyGuide,
      locationDesignGuide: scenario.locationDesignGuide,
      imagePrompt: scenario.imagePrompt,
      characterArtGuide: scenario.characterArtGuide,
      characterArtStyle: scenario.characterArtStyle,
      styleReferenceImages: scenario.styleReferenceImages,
      planText: brief.planText,
      regionCount: brief.regionCount,
      characterCount: brief.characterCount,
      gameplayLoops: brief.gameplayLoops,
      selectedGameplayLoopId: brief.selectedGameplayLoopId,
      sceneConceptPrompt: brief.sceneConceptPrompt,
      characterConceptPrompt: brief.characterConceptPrompt,
      sceneStyleReferenceImage: brief.sceneStyleReferenceImage,
      characterStyleReferenceImage: brief.characterStyleReferenceImage,
      sceneConceptImage: brief.sceneConceptImage,
      characterConceptImage: brief.characterConceptImage,
    }),
    map: stableSnapshot({
      illustratedMapArtGuide: scenario.illustratedMapArtGuide,
      illustratedMapStyleReferenceImage: scenario.illustratedMapStyleReferenceImage,
      illustratedMapAnchorRegionId: scenario.illustratedMapAnchorRegionId,
      startingLocation: scenario.startingLocation,
      seedLocations: scenario.seedLocations,
      mapRegions: scenario.mapRegions,
      presetLocations: scenario.presetLocations,
      mapSpaces: scenario.mapSpaces,
      mapPortals: scenario.mapPortals,
    }),
    characters: stableSnapshot({
      characterRoster: brief.characterRoster,
      characterProfiles: scenario.characterProfiles,
    }),
    generated: stableSnapshot({
      openingSceneBlueprint: scenario.openingSceneBlueprint,
      openingScenes: scenario.openingScenes,
      openingFirstMomentEvent: scenario.openingFirstMomentEvent,
    }),
  } satisfies Record<CreatorChangeCategory, string>;
}

function expectedCategories(activeStep: number, scope?: "map" | "characters" | "both") {
  if (activeStep === 1) return new Set<CreatorChangeCategory>(["idea", "overview"]);
  if (activeStep === 2) return new Set<CreatorChangeCategory>(["map"]);
  if (activeStep === 3) return new Set<CreatorChangeCategory>(["map", "generated"]);
  if (activeStep === 4) return new Set<CreatorChangeCategory>(["characters", "overview"]);
  return new Set<CreatorChangeCategory>(["map", "characters", "generated"]);
}

function categoryDetail(category: CreatorChangeCategory, scenario: Scenario) {
  if (category === "map") {
    return `${categoryLabels[category]}（${scenario.mapRegions?.length || 0} 个区域、${scenario.presetLocations?.length || 0} 个地点）`;
  }
  if (category === "characters") {
    return `${categoryLabels[category]}（${scenario.creativeBrief?.characterRoster?.length || 0} 位登记人物、${scenario.characterProfiles?.length || 0} 份档案）`;
  }
  if (category === "generated") {
    return `${categoryLabels[category]}（${scenario.openingScenes?.length || 0} 个区域开局）`;
  }
  return categoryLabels[category];
}

export function summarizeCreatorStepChanges(
  before: Scenario | null | undefined,
  after: Scenario | null | undefined,
  activeStep: number,
  scope?: "map" | "characters" | "both",
) {
  if (!before || !after) {
    return {
      changed: false,
      changedCategories: [] as CreatorChangeCategory[],
      unexpectedCategories: [] as CreatorChangeCategory[],
      message: "操作已经结束，但系统没有取得完整的前后快照；请直接检查左侧成果。",
    };
  }
  const beforeSnapshots = categorySnapshots(before);
  const afterSnapshots = categorySnapshots(after);
  const changedCategories = (Object.keys(beforeSnapshots) as CreatorChangeCategory[])
    .filter((category) => beforeSnapshots[category] !== afterSnapshots[category]);
  const expected = expectedCategories(activeStep, scope);
  const unexpectedCategories = changedCategories.filter((category) => !expected.has(category));
  if (!changedCategories.length) {
    return {
      changed: false,
      changedCategories,
      unexpectedCategories,
      message: "操作已经结束，但没有检测到世界卡内容变化；左侧保留了原有内容。",
    };
  }
  const changedText = changedCategories.map((category) => categoryDetail(category, after)).join("、");
  const boundaryText = unexpectedCategories.length
    ? `另外检测到本步骤范围外的变化：${unexpectedCategories.map((category) => categoryLabels[category]).join("、")}，请重点检查。`
    : "没有检测到其他步骤成果被连带改写。";
  return {
    changed: true,
    changedCategories,
    unexpectedCategories,
    message: `实际写入：${changedText}。${boundaryText}`,
  };
}
