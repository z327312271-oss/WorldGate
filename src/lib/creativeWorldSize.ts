import type { ScenarioWorldSize } from "../types/game";
import { recommendCreatorCharacterCount } from "../../shared/creatorCharacterPlanning";

export function estimateCreatorWorldScale(regionCount: number) {
  const regions = normalizeWorldRegionCount(regionCount);
  return {
    sceneMin: regions * 5,
    sceneMax: regions * 7,
    characterCount: recommendCreatorCharacterCount(regions * 6),
  };
}

export const DEFAULT_WORLD_REGION_COUNT = 5;
export const MIN_WORLD_REGION_COUNT = 1;
export const MIN_CREATOR_WORLD_REGION_COUNT = 1;
export const MAX_WORLD_REGION_COUNT = 99;
export const MIN_WORLD_CHARACTER_COUNT = 1;
export const MAX_WORLD_CHARACTER_COUNT = 99;
export const MIN_CREATOR_REGION_LOCATION_COUNT = 2;
export const MAX_CREATOR_REGION_LOCATION_COUNT = 7;
export const DEFAULT_CREATOR_REGION_LOCATION_COUNT_MIN = 3;
export const DEFAULT_CREATOR_REGION_LOCATION_COUNT_MAX = 5;
const DEFAULT_LEGACY_WORLD_SIZE: ScenarioWorldSize = "small";

export function normalizeCreatorRegionLocationCountRange(
  minValue: unknown,
  maxValue: unknown,
) {
  const clamp = (value: unknown, fallback: number) => {
    const parsed = Number(value);
    return Math.max(
      MIN_CREATOR_REGION_LOCATION_COUNT,
      Math.min(
        MAX_CREATOR_REGION_LOCATION_COUNT,
        Number.isFinite(parsed) ? Math.round(parsed) : fallback,
      ),
    );
  };
  const min = clamp(minValue, DEFAULT_CREATOR_REGION_LOCATION_COUNT_MIN);
  const max = clamp(maxValue, DEFAULT_CREATOR_REGION_LOCATION_COUNT_MAX);
  return min <= max ? { min, max } : { min: max, max: min };
}

export function normalizeScenarioWorldSize(
  value: unknown,
  fallback: ScenarioWorldSize = DEFAULT_LEGACY_WORLD_SIZE,
): ScenarioWorldSize {
  return value === "large" || value === "small" ? value : fallback;
}

export function normalizeWorldRegionCount(
  value: unknown,
  legacyWorldSize?: unknown,
  fallback = DEFAULT_WORLD_REGION_COUNT,
) {
  const parsed = Number(value);
  if (Number.isFinite(parsed)) {
    return Math.max(MIN_WORLD_REGION_COUNT, Math.min(MAX_WORLD_REGION_COUNT, Math.round(parsed)));
  }
  if (normalizeScenarioWorldSize(legacyWorldSize) === "large") return 24;
  return fallback;
}

export function normalizeCreatorWorldRegionCount(
  value: unknown,
  fallback = DEFAULT_WORLD_REGION_COUNT,
) {
  return Math.max(
    MIN_CREATOR_WORLD_REGION_COUNT,
    normalizeWorldRegionCount(value, undefined, fallback),
  );
}

export function describeWorldRegionCount(value: unknown) {
  const count = normalizeWorldRegionCount(value);
  if (count <= 4) return "局部舞台或旧卡规模，不作为新建完整世界的推荐值";
  if (count <= 9) return "小型世界，适合先完整做出几片相邻区域";
  if (count <= 19) return "中型世界，可以容纳多个生活圈与主要路线";
  if (count <= 39) return "大型世界，适合分批规划和生成";
  return "超大型世界，建议先确认全部区域蓝图，再逐批生成";
}

export function getWorldRegionPlan(value: unknown, legacyWorldSize?: unknown) {
  const regionCount = normalizeWorldRegionCount(value, legacyWorldSize);
  return {
    regionCount,
    characterRange: [
      Math.max(3, Math.round(regionCount * 1.2)),
      Math.max(5, Math.round(regionCount * 2)),
    ] as const,
  };
}

export function recommendWorldCharacterCount(regionCount: unknown) {
  const count = normalizeWorldRegionCount(regionCount);
  const multiplier = count <= 9 ? 2 : count <= 39 ? 1.5 : 1.2;
  return Math.max(
    MIN_WORLD_CHARACTER_COUNT,
    Math.min(MAX_WORLD_CHARACTER_COUNT, Math.round(count * multiplier)),
  );
}

export function normalizeWorldCharacterCount(
  value: unknown,
  regionCount: unknown = DEFAULT_WORLD_REGION_COUNT,
) {
  const parsed = Number(value);
  const fallback = recommendWorldCharacterCount(regionCount);
  return Math.max(
    MIN_WORLD_CHARACTER_COUNT,
    Math.min(MAX_WORLD_CHARACTER_COUNT, Number.isFinite(parsed) ? Math.round(parsed) : fallback),
  );
}
