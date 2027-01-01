import type { GameSettings } from "../config/defaultSettings";
import type { Scenario, SceneImageVariant } from "../types/game";
import { generateMapBlueprintDraft, generateLocationVisualBriefs, generateCharacterDesignImage, type OpeningHotspotPlacement } from "./api";
import { generateOpeningWorldPackage, prepareCreatorSceneImages } from "./openingWorldBuilder";
import { assertWorldSeedBlueprint, worldSeedSize } from "../../shared/worldSeed";
import { creationDraft } from "./creationDraftStorage";

export async function generateSeedWorld({
  wish, settings, artGuide, referenceImage, onProgress, onCheckpoint, checkpoint, regionCount = 2,
}: {
  wish: string;
  settings: GameSettings;
  artGuide?: string;
  referenceImage?: string;
  onProgress: (message: string) => void;
  onCheckpoint: (scenario: Scenario) => void | Promise<void>;
  checkpoint?: Scenario;
  regionCount?: number;
}) {
  if (!wish.trim() && !referenceImage) throw new Error("请先写下想法或选择一张图片。");
  wish = wish.trim() || "从参考图里的地点开始，探索附近的世界。";
  if (checkpoint?.creativeBrief?.creatorDraft === false && checkpoint.openingScenes?.length) return checkpoint;
  let scenario: Scenario = checkpoint || {
    id: `seed_${crypto.randomUUID()}`,
    title: "新的世界",
    description: wish.trim(),
    systemPrompt: wish.trim(),
    imagePrompt: artGuide?.trim() || "画风是现代二维动漫视觉小说背景，手绘质感。近处的东西画得清楚完整，远处概括成大块颜色。",
    characterProfiles: [],
    creativeBrief: { wish: wish.trim(), creatorDraft: true, regionCount: worldSeedSize(regionCount).regionCount },
  };
  const size = worldSeedSize(scenario.creativeBrief?.regionCount || regionCount);
  if (!scenario.presetLocations?.length) {
    onProgress("正在设计起始区域");
    const plan = await generateMapBlueprintDraft({
      scenario, settings, seedWorld: true, creatorBrief: wish.trim(), seedReferenceImage: referenceImage,
    });
    const regions = plan.regions || [];
    assertWorldSeedBlueprint({ ...plan, regions }, size.regionCount, size.scenesPerRegion);
    if (!plan.characterProfiles?.length || !plan.characterRoster?.length) throw new Error("初始人物尚未完成，请重试规划。");
    scenario = {
      ...scenario, title: regions[0].name,
      mapRegions: regions, characterProfiles: plan.characterProfiles,
      creativeBrief: { ...scenario.creativeBrief, characterRoster: plan.characterRoster, characterCount: plan.characterProfiles.length },
      mapSpaces: plan.mapSpaces, mapPortals: plan.mapPortals,
      presetLocations: plan.locations.map(location => ({
        ...location, imagePromptHint: undefined, openingMode: "natural_panorama", openingPriority: "core",
      })),
      startingLocation: plan.locations.find(location => location.role === "start")?.name,
    };
    await onCheckpoint(scenario);
  }
  const missing = scenario.presetLocations!.filter(location => !location.imagePromptHint);
  if (missing.length) {
    onProgress("正在准备全景作画说明");
    const results = await Promise.all(scenario.mapRegions!.map(async targetRegion => {
      const locations = missing.filter(location => location.regionId === targetRegion.id);
      return locations.length ? generateLocationVisualBriefs({ scenario, settings, targetRegion, locations }) : { briefs: [] };
    }));
    const byId = new Map(results.flatMap(result => result.briefs.map(brief => [brief.id, brief.imagePromptHint] as const)));
    scenario = {
      ...scenario,
      presetLocations: scenario.presetLocations!.map(location => ({
        ...location, imagePromptHint: byId.get(location.id) || location.imagePromptHint,
      })),
    };
    await onCheckpoint(scenario);
  }
  const missingDesigns = (scenario.characterProfiles || []).filter(profile =>
    !profile.referenceImages?.some(ref => ref.image && ref.id === profile.artProfile?.selectedReferenceId));
  let designSave = Promise.resolve();
  const designs = await Promise.allSettled(missingDesigns.map(async profile => {
    onProgress(`正在准备人物外观：${profile.name}`);
    const result = await generateCharacterDesignImage({ settings, activeScenario: scenario, characterProfile: profile });
    scenario = { ...scenario, characterProfiles: scenario.characterProfiles!.map(item => item.id !== profile.id ? item : {
      ...item, referenceImages: [...(item.referenceImages || []), result.referenceImage],
      artProfile: { ...item.artProfile, selectedReferenceId: result.referenceImage.id, updatedAt: Date.now() },
    }) };
    const snapshot = scenario;
    designSave = designSave.then(() => onCheckpoint(snapshot)).then(() => undefined);
    await designSave;
  }));
  const failedDesign = designs.find(result => result.status === "rejected");
  if (failedDesign?.status === "rejected") throw failedDesign.reason;
  onProgress("正在生成起始区域");
  const assetKey = `seed-assets:${scenario.id}`;
  const assets = await creationDraft<Record<string, SceneImageVariant>>(assetKey) || {};
  const navigationKey = `${assetKey}:navigation`;
  const navigation = await creationDraft<Record<string, OpeningHotspotPlacement[]>>(navigationKey);
  let saving = Promise.resolve();
  const generated = await generateOpeningWorldPackage({
    scenario, settings, creatorImageMode: "panorama", scope: "all",
    generateIllustratedMap: true, reuseExistingIllustratedMaps: true, requireSingleConnectedComponent: true,
    prepareInitialSceneImages: async ({ drafts, activeScenario, gameSeed }) => {
      const prepared = await prepareCreatorSceneImages({
      drafts, activeScenario, gameSeed, settings, creatorImageMode: "panorama", onProgress,
      seedReferenceImage: referenceImage,
      initialImagesByLocationId: assets,
      initialNavigationPlacementsByLocationId: navigation,
      onImageReady: (id, image) => {
        assets[id] = image;
        const snapshot = { ...assets };
        saving = saving.then(() => creationDraft(assetKey, snapshot)).then(() => undefined)
          .catch(error => { console.warn("Seed checkpoint failed", error); onProgress("本机进度保存失败，请勿刷新页面。"); });
      },
      });
      await creationDraft(navigationKey, prepared.navigationPlacementsByLocationId);
      return prepared;
    },
    onProgress: progress => onProgress(progress.message),
  }).finally(() => saving);
  if (generated.report.generatedSceneCount !== size.regionCount * size.scenesPerRegion || generated.report.illustratedMapCount !== size.regionCount || generated.report.sceneImageFailures.length
    || generated.report.illustratedMapFailures.length || generated.report.statePackageFailures.length
    || generated.report.hotspotPlacementFailures.length) {
    await onCheckpoint({ ...generated.scenario, creativeBrief: { ...generated.scenario.creativeBrief, creatorDraft: true } });
    const failures = [...generated.report.sceneImageFailures, ...generated.report.illustratedMapFailures,
      ...generated.report.statePackageFailures, ...generated.report.hotspotPlacementFailures];
    throw new Error(`世界尚未完整，已保留成功内容。场景 ${generated.report.generatedSceneCount}/${size.regionCount * size.scenesPerRegion}，地图 ${generated.report.illustratedMapCount}/${size.regionCount}。\n${failures.join("\n")}`);
  }
  const ready: Scenario = {
    ...generated.scenario,
    creativeBrief: { ...generated.scenario.creativeBrief, creatorDraft: false },
  };
  await onCheckpoint(ready);
  await creationDraft(assetKey, null);
  await creationDraft(navigationKey, null);
  return ready;
}
