import { creatorInterviewSchema, upgradeCreatorInterview, type CreatorPlanningSession } from "../../../shared/creatorInterview";

const key = (projectId: string) => `world-gate.creator-planning-draft.v1:${projectId}`;
const same = (a: CreatorPlanningSession, b: CreatorPlanningSession) => JSON.stringify(a) === JSON.stringify(b);

// Keep keystrokes out of the full project library. sessionStorage isolates tabs and survives reloads.
export function saveCreatorPlanningDraft(
  storage: Storage, projectId: string, baseline: CreatorPlanningSession, state: CreatorPlanningSession,
  recovery?: CreatorPlanningSession,
) {
  if (same(baseline, state) && !recovery) storage.removeItem(key(projectId));
  else storage.setItem(key(projectId), JSON.stringify({ version: 1, baseline, state, recovery }));
}

export function loadCreatorPlanningDraft(storage: Storage, projectId: string, baseline: CreatorPlanningSession) {
  const raw = storage.getItem(key(projectId));
  if (!raw) return { state: baseline };
  const record = JSON.parse(raw);
  if (record.version !== 1) throw new Error("无法读取之前暂存的草稿，请先保留当前文字。");
  const state = upgradeCreatorInterview(creatorInterviewSchema.parse(record.state));
  const previous = upgradeCreatorInterview(creatorInterviewSchema.parse(record.baseline));
  const recovery = record.recovery ? upgradeCreatorInterview(creatorInterviewSchema.parse(record.recovery)) : undefined;
  if (same(state, baseline)) {
    if (!recovery) storage.removeItem(key(projectId));
    return { state: baseline, recovery };
  }
  // A newer project must not be silently replaced by an old tab's unsent work.
  return same(previous, baseline) ? { state, recovery } : { state: baseline, recovery: state };
}
