import type { ScenarioCreativeBrief, ScenarioGameplayLoop } from "../types/game";

function cleanGameplayText(value: unknown, maxLength: number) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function createGameplayLoopId(value: unknown, index: number, usedIds: Set<string>) {
  const base =
    cleanGameplayText(value, 60)
      .toLowerCase()
      .replace(/[^a-z0-9_\-\u4e00-\u9fa5]+/g, "_")
      .replace(/^_+|_+$/g, "") || `gameplay_loop_${index + 1}`;
  let id = base;
  let suffix = 2;
  while (usedIds.has(id)) {
    id = `${base}_${suffix}`;
    suffix += 1;
  }
  usedIds.add(id);
  return id;
}

export function normalizeScenarioGameplayLoops(value: unknown): ScenarioGameplayLoop[] {
  if (!Array.isArray(value)) return [];
  const usedIds = new Set<string>();
  return value
    .slice(0, 3)
    .map((entry, index) => {
      if (!entry || typeof entry !== "object") return null;
      const source = entry as Partial<ScenarioGameplayLoop>;
      const title = cleanGameplayText(source.title, 60);
      const coreAction = cleanGameplayText(source.coreAction, 280);
      const progress = cleanGameplayText(source.progress, 280);
      const feedback = cleanGameplayText(source.feedback, 280);
      const motivation = cleanGameplayText(source.motivation, 280);
      if (![title, coreAction, progress, feedback, motivation].some(Boolean)) return null;
      return {
        id: createGameplayLoopId(source.id || title, index, usedIds),
        title: title || `玩法方案 ${index + 1}`,
        coreAction,
        progress,
        feedback,
        motivation,
      };
    })
    .filter((entry): entry is ScenarioGameplayLoop => Boolean(entry));
}

export function normalizeSelectedGameplayLoopId(
  loops: ScenarioGameplayLoop[],
  selectedId: unknown,
) {
  const requested = cleanGameplayText(selectedId, 60);
  return loops.some((loop) => loop.id === requested) ? requested : loops[0]?.id || "";
}

export function getSelectedScenarioGameplayLoop(
  brief:
    | Pick<ScenarioCreativeBrief, "gameplayLoops" | "selectedGameplayLoopId">
    | undefined,
) {
  const loops = normalizeScenarioGameplayLoops(brief?.gameplayLoops);
  const selectedId = normalizeSelectedGameplayLoopId(
    loops,
    brief?.selectedGameplayLoopId,
  );
  return loops.find((loop) => loop.id === selectedId);
}

export function formatScenarioGameplayLoop(loop: ScenarioGameplayLoop | undefined) {
  if (!loop) return "未选择玩法骨架。";
  return [
    `名称：${loop.title}`,
    `核心行为：${loop.coreAction}`,
    `数值进展：${loop.progress}`,
    `世界反馈：${loop.feedback}`,
    `继续动力：${loop.motivation}`,
  ].join("\n");
}
