import type { Scenario } from "../../types/game";
import { creatorProjectValue } from "../../lib/creatorProjectFiles";
import { prepareScenarioForPlayOrSave } from "../../lib/scenarioDefaults";
import { loadScenariosFromLocalProjectLibrary, saveScenarios } from "../../lib/storage";
import { isLocalScenarioLibraryConflictError, waitForLocalScenarioLibrarySave } from "../../lib/localProjectStorage";

/** Recover only this planning draft; all other projects come from the latest library. */
export async function recoverCreatorPlanningDraft(
  baseline: Scenario | null,
  current: Scenario,
  isCurrent: () => boolean,
  forceCopy = false,
) {
  if (!current.creativeBrief?.creatorInterview || current.creativeBrief.creatorInterview.phase === "submitted"
    || current.creativeBrief.planText?.trim() || current.mapRegions?.length) {
    throw new Error("这个世界已经进入制作，请从工程列表打开最新内容。");
  }
  const copyId = `custom_${crypto.randomUUID()}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    const library = await loadScenariosFromLocalProjectLibrary([]);
    if (!library) throw new Error("暂时无法读取已保存的世界。你的输入仍在本页，请稍后重试。");
    if (!isCurrent()) throw new Error("当前草稿已改变，未覆盖新内容。请再试一次。");
    const remote = library.find(item => item.id === current.id);
    const unchanged = remote && baseline?.id === current.id
      && creatorProjectValue(prepareScenarioForPlayOrSave(remote)) === creatorProjectValue(prepareScenarioForPlayOrSave(baseline));
    const copied = forceCopy || Boolean(remote && !unchanged);
    const title = copied ? `${current.title.slice(0, 70)} · 恢复副本` : current.title;
    const interview = current.creativeBrief.creatorInterview;
    const scenario: Scenario = copied ? {
      ...current, id: copyId, title,
      creativeBrief: { ...current.creativeBrief, creatorInterview: {
        ...interview, ...(interview.suggestion ? { suggestion: { ...interview.suggestion, title } } : {}),
      } },
    } : {
      ...(remote || current), title,
      creativeBrief: { ...(remote || current).creativeBrief, creatorInterview: interview },
    };
    const scenarios = library.some(item => item.id === scenario.id)
      ? library.map(item => item.id === scenario.id ? scenario : item)
      : [scenario, ...library];
    try {
      saveScenarios(scenarios);
      await waitForLocalScenarioLibrarySave();
      return { scenario, scenarios, copied };
    } catch (error) {
      if (!isLocalScenarioLibraryConflictError(error) || attempt === 1) throw error;
    }
  }
  throw new Error("草稿尚未保存，请稍后重试。");
}
