import type { Scenario, ScenarioCreativeBrief } from "../src/types/game";

export type CreatorWorldDesignTarget = NonNullable<ScenarioCreativeBrief["worldDesignTarget"]>;

export const creatorWorldDesignTargets = [
  { value: "foundation", label: "世界概览" },
  { value: "regions", label: "区域规划" },
  { value: "scenes", label: "场景与连接" },
] as const;

export function getCreatorWorldDesignTarget(scenario?: Scenario | null): CreatorWorldDesignTarget {
  const saved = scenario?.creativeBrief?.worldDesignTarget;
  if (creatorWorldDesignTargets.some(item => item.value === saved)) return saved!;
  const brief = scenario?.creativeBrief;
  if (brief?.worldDesign?.planningMode === "connected"
    && scenario?.mapRegions?.length && !scenario.presetLocations?.length) return "regions";
  if (brief?.worldDesign?.phase === "regions" && brief.planText?.trim()
    && !scenario?.mapRegions?.length) return "foundation";
  return "scenes";
}

export function isCreatorWorldDesignTargetComplete(
  scenario: Scenario, target: CreatorWorldDesignTarget, options: { requireVisualBriefs?: boolean } = {},
) {
  const brief = scenario.creativeBrief;
  const checkpoint = brief?.worldDesign;
  if (checkpoint && checkpoint.wish.trim() !== (brief?.wish || "").trim()) return false;
  if (target === "foundation") return Boolean(brief?.planText?.trim() && checkpoint?.phase !== "foundation");
  const hasRegions = Boolean(scenario.mapRegions?.length);
  if (target === "regions") return hasRegions && checkpoint?.phase !== "foundation"
    && checkpoint?.phase !== "regions";
  return hasRegions && checkpoint?.phase === "complete"
    && scenario.mapRegions!.every(region => scenario.presetLocations?.some(location => location.regionId === region.id))
    && (options.requireVisualBriefs === false || scenario.presetLocations!.every(location =>
      Boolean(location.imagePromptHint?.trim())));
}
