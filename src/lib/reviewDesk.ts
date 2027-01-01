import type { WorldCharacterArtReference } from "../types/game";
import { clock, type Resident, type ProductionChoice } from "./residentPlan";
import type { RuntimeRegionPlanV6 } from "./runtimeRegionPlan";

export type Draft = {
  region?: RuntimeRegionPlanV6;
  residents: Resident[];
  reference?: WorldCharacterArtReference;
};
export type ReviewAction =
  | { type: "revise"; text: string }
  | { type: "portrait" }
  | { type: "confirm"; choice: ProductionChoice }
  | { type: "cancel" };
export type ReviewJob = {
  id: string;
  label: string;
  message: string;
  draft?: Draft;
  titles: Record<string, string>;
  respond?: (action: ReviewAction) => void;
  cancel?: () => void;
  retry?: () => void;
  done?: boolean;
  residentId?: string;
};
// Separate from save data: closures, in-flight requests and model settings never enter a world file.
export function createReviewDesk() {
  let jobs: ReviewJob[] = [];
  const listeners = new Set<() => void>();
  function change(id: string, next?: ReviewJob) {
    jobs = jobs.filter((j) => j.id !== id);
    if (next) jobs.push(next);
    listeners.forEach((fn) => fn());
  }
  function begin(id: string, label: string, signal: AbortSignal, titles: Record<string, string>) {
    const remove = () => change(id);
    signal.addEventListener("abort", remove, { once: true });
    const set = (message: string, extra: Partial<ReviewJob> = {}) => {
      if (!signal.aborted) change(id, { id, label, message, titles, ...extra });
    };
    return { set, remove, signal, id };
  }
  return {
    begin,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    get: () => jobs,
    dismiss: (id: string) => change(id),
    cancel: (id: string) => jobs.find((j) => j.id === id)?.cancel?.(),
  };
}
export type ReviewDesk = ReturnType<typeof createReviewDesk>;
export type ReviewTicket = ReturnType<ReviewDesk["begin"]>;
export async function reviewDesign(
  job: ReviewTicket,
  plan: (revision?: { instruction: string; previous: string }) => Promise<Draft>,
  portrait?: (p: Resident) => Promise<WorldCharacterArtReference>,
  initial?: Draft,
) {
  let draft = initial,
    note = "",
    instruction = "";
  const controller = new AbortController();
  const cancel = () => {
    controller.abort();
    job.remove();
  };
  const signal = AbortSignal.any([controller.signal, job.signal]);
  const wait = (message: string) =>
    new Promise<ReviewAction>((resolve) => {
      let closed = false;
      const onAbort = () => respond({ type: "cancel" });
      function respond(action: ReviewAction) {
        if (closed) return;
        closed = true;
        signal.removeEventListener("abort", onAbort);
        resolve(action);
      }
      if (signal.aborted) return onAbort();
      signal.addEventListener("abort", onAbort, { once: true });
      job.set(message, { draft, respond, cancel });
    });
  while (!signal.aborted) {
    if (!draft || instruction) {
      job.set(instruction ? "正在修改文字方案…" : "正在规划…", { cancel });
      try {
        const revision =
          instruction && draft
            ? {
                instruction,
                previous: JSON.stringify({
                  region: draft.region && {
                    name: draft.region.name,
                    description: draft.region.description,
                    visualGuide: draft.region.visualGuide,
                    lightMode: draft.region.lightMode,
                    fixedLight: draft.region.fixedLight,
                    layerName: draft.region.suggestedLayerName,
                  },
                  scenes: draft.region?.scenes.map((s) => ({
                    sceneIndex: s.index,
                    name: s.name,
                    description: s.description,
                    visualContent: s.visualBrief,
                    painterPlaceDescription: s.painterPlaceDescription,
                    mapLandmark: s.mapLandmark,
                    mapPosition: { x: s.mapX, y: s.mapY },
                    lighting: s.lighting,
                    lightMode: s.lightMode,
                    fixedLight: s.fixedLight,
                  })),
                  residents: draft.residents.map((p) => ({
                    name: p.name,
                    existingId: p.existingId,
                    home: p.home,
                    setting: p.setting,
                    appearance: p.appearance,
                    heightCm: p.heightCm,
                    wake: clock(p.hours[0]),
                    sleep: clock(p.hours[1]),
                    routine: p.rules.map((r) => ({
                      place: r.sceneId,
                      activity: r.activity,
                      kind: r.kind,
                      start: clock(r.startMinute),
                      end: clock(r.endMinute),
                    })),
                  })),
                }),
              }
            : undefined;
        const next = await plan(revision);
        if (signal.aborted) return;
        if (
          draft?.reference &&
          draft.residents[0]?.appearance === next.residents[0]?.appearance &&
          draft.residents[0]?.name === next.residents[0]?.name
        )
          next.reference = draft.reference;
        draft = next;
        note = "";
      } catch (error) {
        if (signal.aborted) return;
        if (!draft) throw error;
        note = "修改未完成，仍是上一稿。" + (error as Error).message;
      }
      instruction = "";
    }
    if (!draft) return;
    const action = await wait(note || "设计完成，等待确认");
    if (action.type === "cancel" || signal.aborted) {
      cancel();
      return;
    }
    if (action.type === "revise") {
      instruction = action.text.trim();
      continue;
    }
    if (action.type === "portrait" && portrait) {
      job.set("正在制作主立绘…", { cancel });
      try {
        draft = { ...draft, reference: await portrait(draft.residents[0]) };
        note = "立绘完成，请确认。";
      } catch (error) {
        note = (error as Error).message;
      }
      continue;
    }
    if (action.type === "confirm") {
      if (!draft.region && action.choice.portraits && !draft.reference) {
        note = "请先生成并确认立绘。";
        continue;
      }
      job.set("已确认，正在准备制作…");
      return { draft, choice: { ...action.choice, reference: draft.reference } };
    }
  }
}
