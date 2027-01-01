import type { CreatorRegionPlanReview } from "../../shared/creatorRegionPlan";
import type { ScenarioMapPortalBlueprint, ScenarioPresetLocation } from "../types/game";
import type { CreatorTopologyDraft } from "../../shared/creatorTopologyFirst";
import { normalizePresetLocationBlueprint } from "./presetLocationBlueprint";

export function ensureSingleStartLocationForWizard(locations: ScenarioPresetLocation[]) {
  const normalizedLocations = normalizePresetLocationBlueprint(locations);
  const isAutoStartPlaceholder = (location: ScenarioPresetLocation) =>
    location.id === "auto_start"
    || String(location.description || "").includes("世界卡自动派生的开局地点");
  const normalized = normalizedLocations.some((location) => !isAutoStartPlaceholder(location))
    ? normalizedLocations.filter((location) => !isAutoStartPlaceholder(location))
    : normalizedLocations;
  let hasStart = false;
  const nextLocations = normalized.map((location, index) => {
    if (location.role === "start") {
      if (!hasStart) {
        hasStart = true;
        return location;
      }
      return {
        ...location,
        role: index <= 2 ? ("transit" as const) : ("other" as const),
      };
    }
    return location;
  });
  if (!hasStart && nextLocations[0]) {
    return [
      { ...nextLocations[0], role: "start" as const },
      ...nextLocations.slice(1),
    ];
  }
  return nextLocations;
}

export function mergeTopologyRegion(
  draft: CreatorTopologyDraft, existing: ScenarioPresetLocation[],
  additions: ScenarioPresetLocation[], regionId: string,
) {
  const expected = draft.locations.filter(place => place.regionId === regionId);
  if (expected.length !== additions.length || new Set(additions.map(place => place.id)).size !== expected.length
    || expected.some(place => !additions.some(row => row.id === place.id && row.regionId === regionId
      && row.name?.trim() && row.description?.trim()))) {
    throw new Error("区域填空未完整覆盖固定场景，原工程未改变。");
  }
  if (existing.some(place => place.regionId === regionId)) throw new Error("区域已有场景，不能追加覆盖。");
  const existingIds = new Set(existing.map(place => place.id));
  for (const place of existing) {
    const slot = draft.locations.find(row => row.id === place.id && row.regionId === place.regionId);
    if (!slot || JSON.stringify([...(place.connections || [])].sort())
      !== JSON.stringify(slot.connections.filter(id => existingIds.has(id)).sort())) {
      throw new Error("已保存的连接已被修改，不能用固定结构覆盖。");
    }
  }
  const next = [...existing, ...additions];
  const ids = new Set(next.map(place => place.id));
  if (ids.size !== next.length || next.some(place => !draft.locations.some(slot => slot.id === place.id && slot.regionId === place.regionId))) {
    throw new Error("已保存场景与固定结构不一致，未覆盖已有内容。");
  }
  // Deferred cross-region links become visible only once both endpoints exist.
  return next.map(place => ({
    ...place, connections: draft.locations.find(slot => slot.id === place.id)!.connections.filter(id => ids.has(id)),
  }));
}

export function completeTopologyLocations(draft: CreatorTopologyDraft, locations: ScenarioPresetLocation[]) {
  if (locations.length !== draft.locations.length || new Set(locations.map(place => place.id)).size !== locations.length) {
    throw new Error("空白场景尚未全部填写，不能完成世界结构。");
  }
  return draft.locations.map(slot => {
    const place = locations.find(row => row.id === slot.id && row.regionId === slot.regionId);
    if (!place?.name?.trim() || !place.description?.trim()) throw new Error("固定场景缺少名称或说明，不能冒充完成。");
    const current = [...(place.connections || [])].sort();
    if (JSON.stringify(current) !== JSON.stringify([...slot.connections].sort())) {
      throw new Error("已保存的连接与固定结构不一致，未覆盖玩家编辑。");
    }
    return { ...place, connections: [...slot.connections] };
  });
}

export async function settleCreatorRegionalScenes<T>(
  regions: readonly T[],
  generateAndSave: (region: T) => Promise<void>,
  concurrency = 3,
): Promise<PromiseSettledResult<void>[]> {
  const results: PromiseSettledResult<void>[] = new Array(regions.length);
  let next = 0;
  let stopReason: Error | undefined;
  // The multiplexed transport leaves browser connections free for saves.
  await Promise.all(Array.from({ length: Math.min(concurrency, regions.length) }, async () => {
    while (next < regions.length && !stopReason) {
      const index = next++;
      try {
        await generateAndSave(regions[index]);
        results[index] = { status: "fulfilled", value: undefined };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
        if ((reason as { code?: string })?.code === "CREATOR_PROVIDER_UNAVAILABLE"
          || reason instanceof TypeError && /fetch|network/i.test(reason.message)) {
          stopReason = new Error("文字服务不可用，本区域尚未发送；已停止后续排队，已完成内容保留，恢复后可继续。");
        }
      }
    }
  }));
  while (next < regions.length) results[next++] = { status: "rejected", reason: stopReason };
  return results;
}

// Pass the latest review after the request completes and the request's region.id.
// Never infer provenance from names or migrate shared notes into this field.
export function mergeCreatorRegionalPlanningNotes(
  latestReview: undefined,
  regionId: string,
  notes: readonly string[],
): CreatorRegionPlanReview;
export function mergeCreatorRegionalPlanningNotes<T extends CreatorRegionPlanReview>(
  latestReview: T,
  regionId: string,
  notes: readonly string[],
): T;
export function mergeCreatorRegionalPlanningNotes(
  latestReview: CreatorRegionPlanReview | undefined,
  regionId: string,
  notes: readonly string[],
): CreatorRegionPlanReview;
export function mergeCreatorRegionalPlanningNotes(
  latestReview: CreatorRegionPlanReview | undefined,
  regionId: string,
  notes: readonly string[],
): CreatorRegionPlanReview {
  if (typeof regionId !== "string" || !regionId.trim() || regionId !== regionId.trim()
    || !Array.isArray(notes) || notes.some(note => typeof note !== "string")) {
    throw new Error("区域编号或场景规划备注无效，原记录未改变。");
  }
  const review: CreatorRegionPlanReview = latestReview ?? {
    createdAt: Date.now(), status: "needs_review", sources: [], evidence: [], notes: [],
  };
  const previous = review.scenePlanningNotes;
  if (previous !== undefined && (!Array.isArray(previous) || previous.some(entry =>
    !entry || typeof entry !== "object" || typeof entry.regionId !== "string" || !Array.isArray(entry.notes)))) {
    throw new Error("已有分区场景规划备注格式无法识别，原记录未改变。");
  }
  const replacement = { regionId, notes: [...notes] };
  const scenePlanningNotes = previous?.some(entry => entry.regionId === regionId)
    ? previous.map(entry => entry.regionId === regionId ? { ...entry, ...replacement } : entry)
    : [...(previous || []), replacement];
  return {
    ...review,
    scenePlanningNotes,
  };
}

export function mergeCreatorRegionPlanReview(
  previous: CreatorRegionPlanReview | undefined,
  next: CreatorRegionPlanReview | undefined,
): CreatorRegionPlanReview | undefined {
  if (!next) return previous;
  return previous?.scenePlanningNotes !== undefined
    ? { ...next, scenePlanningNotes: previous.scenePlanningNotes }
    : next;
}

export function describeCreatorRegionFailures(failures: Array<{ regionName: string; message: string }>) {
  if (!failures.length) return "";
  const groups = new Map<string, string[]>();
  for (const failure of failures) {
    const names = groups.get(failure.message) || [];
    names.push(failure.regionName);
    groups.set(failure.message, names);
  }
  return `场景设计有 ${failures.length} 个区域未完成：\n${[...groups]
    .map(([message, names]) => `${names.join("、")}：${message}`).join("\n")}`;
}

export function mergeCreatorRegionalScenes(
  existing: ScenarioPresetLocation[],
  additions: ScenarioPresetLocation[],
  regionId: string,
  finalizedIds = false,
) {
  if (!additions.length) throw new Error("区域没有返回具体场景，原工程未改变。");
  const ids = new Map<string, string>();
  const names = new Set<string>();
  for (const location of additions) {
    if (!location.id || !location.name?.trim() || location.regionId !== regionId
      || ids.has(location.id) || names.has(location.name.trim())) {
      throw new Error("区域场景编号、名称或归属无效，原工程未改变。");
    }
    // Independent region requests can both return short IDs such as "room1".
    ids.set(location.id, finalizedIds ? location.id : `${regionId}__${location.id}`.slice(0, 80));
    names.add(location.name.trim());
  }
  const occupied = new Set(existing.map(location => location.id));
  const normalized = additions.map(location => {
    const id = ids.get(location.id)!;
    if (occupied.has(id)) throw new Error("区域场景编号冲突，原工程未改变。");
    occupied.add(id);
    return {
      ...location,
      id,
      connections: (location.connections || []).map(target => {
        const mapped = ids.get(target);
        if (!mapped) throw new Error("区域内部路线引用了其他区域或不存在的场景。");
        return mapped;
      }),
    };
  });
  return [...existing, ...normalized];
}

export function collectCreatorRegionalSceneLinks(locations: ScenarioPresetLocation[], portals: ScenarioMapPortalBlueprint[]) {
  const byId = new Map(locations.map(location => [location.id, location]));
  const pairs = new Map<string, string[]>();
  const add = (from: string, to: string) => {
    if (byId.get(from)?.regionId === byId.get(to)?.regionId || !byId.has(from) || !byId.has(to)) return;
    const pair = [from, to].sort();
    pairs.set(JSON.stringify(pair), pair);
  };
  for (const location of locations) for (const target of location.connections || []) add(location.id, target);
  for (const portal of portals) add(portal.sourceLocationId, portal.targetLocationId);
  return [...pairs.values()];
}
