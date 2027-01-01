import type { Scenario } from "../types/game";
import { creatorSceneCharacterLimit } from "../../shared/creatorCharacterPlanning";

export function getCharacterAssignmentIssues(scenario: Scenario): string[] {
  const limit = creatorSceneCharacterLimit(scenario.creativeBrief?.characterPlanningVersion);
  const locations = scenario.presetLocations || [];
  const locationById = new Map(
    locations.filter((location) => location.id?.trim()).map((location) => [location.id, location]),
  );
  const roster = scenario.creativeBrief?.characterRoster || [];
  const issues: string[] = [];
  if (locationById.size < 3) {
    issues.push(`当前只有 ${locationById.size} 个有效地点，人物活动安排要求至少 3 个不同地点，请先补齐地点。`);
  }
  if (locationById.size !== locations.length) issues.push("地点编号为空或重复，无法确认人物活动分配。");
  if (!roster.length) issues.push("还没有人物名单");
  const characterIds = new Set<string>();
  const occupants = new Map<string, number>();
  for (const entry of roster) {
    const name = entry.name || entry.id || "未命名人物";
    if (!entry.id?.trim() || characterIds.has(entry.id)) issues.push(`${name}的人物编号为空或重复`);
    characterIds.add(entry.id);
    if (!entry.primaryLocationId || !locationById.has(entry.primaryLocationId)) {
      issues.push(`${name}缺少真实的主要活动地点`);
    }
    const assigned = new Set(
      [entry.primaryLocationId, ...(entry.frequentLocationIds || [])]
        .filter((id): id is string => Boolean(id?.trim())),
    );
    if (assigned.size < 3 || assigned.size > 12) {
      issues.push(`${name}的活动地点为 ${assigned.size} 个，要求 3–12 个不同地点`);
    }
    const referencedIds = [
      ...(entry.frequentLocationIds || []),
      ...Object.keys(entry.activityLocationWeights || {}),
      ...(entry.coreSchedule || []).map((action) => action.locationId),
    ];
    if (referencedIds.some((id) => !locationById.has(id) || !assigned.has(id))) {
      issues.push(`${name}的活动安排引用了失效或未分配的地点`);
    }
    for (const id of assigned) {
      if (locationById.has(id)) occupants.set(id, (occupants.get(id) || 0) + 1);
    }
  }
  for (const [id, count] of occupants) {
    if (count > limit) issues.push(`${locationById.get(id)!.name}安排了 ${count} 人，单场最多 ${limit} 人`);
  }
  return issues;
}
