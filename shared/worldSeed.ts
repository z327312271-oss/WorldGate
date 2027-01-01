import type { ScenarioMapPortalBlueprint, ScenarioMapRegion, ScenarioMapSpaceBlueprint, ScenarioPresetLocation } from "../src/types/game";
import { validateCreatorLocationGraph } from "../src/lib/creatorWorldPlan";

export function assertWorldSeedBlueprint(plan: {
  regions: ScenarioMapRegion[];
  locations: ScenarioPresetLocation[];
  mapSpaces?: ScenarioMapSpaceBlueprint[];
  mapPortals?: ScenarioMapPortalBlueprint[];
}, regionCount = 1, scenesPerRegion = 3) {
  const issues = validateCreatorLocationGraph(plan.regions, plan.locations, plan.mapPortals);
  const count = regionCount * scenesPerRegion;
  if (plan.regions.length !== regionCount || plan.locations.length !== count
    || new Set(plan.locations.map(location => location.id)).size !== count
    || plan.regions.some(region => plan.locations.filter(location => location.regionId === region.id).length !== scenesPerRegion)
    || plan.locations.filter(location => location.role === "start").length !== 1
    || plan.regions.some(region => (region.connectedRegionIds || []).some(id => !plan.regions.some(other => other.id === id)))
    || new Set(plan.regions.map(region => `${region.mapSpaceId}:${region.gridX}:${region.gridY}`)).size !== regionCount
    || plan.regions.some(region => !(plan.mapSpaces || []).some(space => space.id === region.mapSpaceId))
    || (plan.mapPortals || []).length
    || issues.length) {
    throw new Error(`起点规划尚未通过，没有生成图片：${issues.join("；") || `需要 ${regionCount} 个区域、每区 ${scenesPerRegion} 个连通场景和唯一出生点`}。`);
  }
}

export function worldSeedSize(regionCount: number) {
  const regions = [1, 2, 3].includes(regionCount) ? regionCount : 2;
  return { regionCount: regions, scenesPerRegion: regions === 1 ? 7 : 5 };
}

export function seedWorldErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "世界种子生成失败。";
  return /Insufficient account balance/i.test(message)
    ? "文字或图片服务的账户余额不足，本次生成已停止。请补充额度后重试。"
    : message;
}
