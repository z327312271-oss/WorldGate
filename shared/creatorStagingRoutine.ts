// A location's one still image must not choose arbitrarily between different time slots.
// This helper never reads saved patch labels (they are outputs, not schedule data).
type Activity = { locationId?: string; activity?: string };
type Source = {
  coreSchedule?: Activity[];
  routineProfile?: { rules?: (Activity & { kind?: string })[] };
  visitActionsByLocationId?: Record<string, string>;
};

// Even when two different shifts need visual planning, this is not a passer-by.
export function hasCreatorSceneCommitment(locationId: string, profile?: Source, roster?: Source) {
  const here = (item: Activity) => item?.locationId === locationId;
  const rules = profile?.routineProfile?.rules;
  return Boolean(
    (Array.isArray(profile?.coreSchedule) && profile.coreSchedule.some(here)) ||
    (Array.isArray(roster?.coreSchedule) && roster.coreSchedule.some(here)) ||
    (Array.isArray(rules) && rules.some(rule => here(rule) && rule.kind === "job")) ||
    (roster?.visitActionsByLocationId?.[locationId] && creatorRoutineAction(locationId, undefined, roster)),
  );
}
const unspecified = new Set([
  "固定安排",
  "短暂停留",
  "自由活动",
  "处理日常",
  "在场",
  "默认状态",
  "查看环境",
  "观察环境",
  "自然站立",
  "站立",
  "摆姿势",
]);

export function creatorRoutineAction(
  locationId: string,
  profile?: Source | null,
  roster?: Source | null,
) {
  if (!locationId) return;
  for (const entries of [
    profile?.coreSchedule,
    roster?.coreSchedule,
    profile?.routineProfile?.rules,
    // A visitor's still frame does not create a recurring commitment. A conflict
    // in a higher-priority source must go to the planner, not the visit fallback.
    [{ locationId, activity: roster?.visitActionsByLocationId?.[locationId] }],
  ]) {
    if (!Array.isArray(entries)) continue;
    const activities = new Set<string>();
    for (const item of entries) {
      if (item?.locationId !== locationId || typeof item.activity !== "string") {
        continue;
      }
      const text = item.activity
        .trim()
        .replace(/\s+/g, " ")
        .replace(/[。！？!?]+$/, "");
      if (text && !unspecified.has(text)) activities.add(text);
    }
    if (!activities.size) continue;
    const [action] = activities;
    // Long descriptions, a sequence or a non-visual brief still need the existing planner.
    if (
      activities.size > 1 ||
      action.length > 96 ||
      /随后|然后|接着|之后再|宣布|决定|安排|计划|管理|接待流程|人物意图|事件结果|[“”「」：:]/.test(
        action,
      )
    ) {
      return;
    }
    return action;
  }
}
