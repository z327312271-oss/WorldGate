export const COORDINATED_CHARACTER_PLANNING = "coordinated-v2" as const;
export const PROFILE_FIRST_CHARACTER_PLANNING = "profile-first-v3" as const;
export const PROGRAM_CHARACTER_PLANNING = "candidate-program-v4" as const;
export const PERSON_ROSTER_CHARACTER_PLANNING = "person-roster-v5" as const;
export type CreatorCharacterPlanningVersion = typeof COORDINATED_CHARACTER_PLANNING | typeof PROFILE_FIRST_CHARACTER_PLANNING | typeof PROGRAM_CHARACTER_PLANNING | typeof PERSON_ROSTER_CHARACTER_PLANNING;

export function isProfileFirstPlanning(version: unknown): boolean {
  return version === PROFILE_FIRST_CHARACTER_PLANNING || version === PROGRAM_CHARACTER_PLANNING || version === PERSON_ROSTER_CHARACTER_PLANNING;
}

export function isCoordinatedCharacterPlanning(version: unknown): boolean {
  return version === COORDINATED_CHARACTER_PLANNING || isProfileFirstPlanning(version);
}

export function creatorSceneCharacterLimit(version: unknown): number {
  if (version === PERSON_ROSTER_CHARACTER_PLANNING) return Infinity;
  return isCoordinatedCharacterPlanning(version) ? 3 : 4;
}

export function recommendCreatorCharacterCount(sceneCount: number): number {
  const scenes = Number.isFinite(sceneCount) ? Math.max(0, Math.floor(sceneCount)) : 0;
  return Math.max(1, Math.min(99, Math.round(scenes / 3)));
}

/** Leave room for meaningful visits; the arithmetic is not a proof of semantic feasibility. */
export function creatorRosterBudget(requestedCount: number, sceneCount: number, manual = false, unlimitedScenes = false) {
  const scenes = Math.max(0, Math.floor(sceneCount));
  if (scenes < 3) throw new Error("人物规划至少需要 3 个真实场景。");
  if (manual) {
    if (!Number.isInteger(requestedCount) || requestedCount < 1 || requestedCount > 99) {
      throw new Error("人物数量请输入 1–99 的整数。");
    }
    if (!unlimitedScenes && requestedCount > Math.floor(scenes / 2)) {
      throw new Error(`你指定了 ${requestedCount} 位人物，但当前 ${scenes} 个场景按既有人物活动预算最多支持 ${Math.floor(scenes / 2)} 人。请增加场景或明确调整人数，系统没有自动下调。`);
    }
    return { target: requestedCount, min: requestedCount, max: requestedCount, sceneCount: scenes };
  }
  const target = Math.max(1, Math.min(
    99, Math.round(requestedCount) || 1, unlimitedScenes ? 99 : Math.max(1, Math.floor(scenes / 2)),
  ));
  return {
    target,
    min: Math.max(1, Math.floor(target * 0.85)),
    max: Math.min(99, Math.ceil(target * 1.15), unlimitedScenes ? 99 : Math.floor(scenes * 3 / 5)),
    sceneCount: scenes,
  };
}
