import type {
  Scenario,
  SceneSnapshot,
  WorldCharacterArtReference,
  WorldCharacterState,
  CharacterRoutineGravityRule,
  CharacterStatePackageResult,
} from "../types/game";
import type { GameSettings } from "../config/defaultSettings";
import type { ReviewTicket } from "./reviewDesk";
import {
  registerResident,
  resolveResident,
  residentProfile,
  stagingRules,
  type ProductionChoice,
  type Resident,
} from "./residentPlan";
import { generateCharacterDesignImage } from "./api";
import { getBaseSceneImage } from "../hooks/sceneSession/regionHotspots";
import { getSelectedScenarioCharacterReference } from "./worldCharacters";
import { animationPortraits, portableAnimationBinding } from "./characterAnimationAssets";

export async function drawResident(
  p: Resident,
  id: string,
  settings: GameSettings,
  activeScenario: Scenario,
) {
  const { referenceImage: ref } = await generateCharacterDesignImage({
    activeScenario,
    settings,
    characterProfile: residentProfile(p, id),
    webResearch:
      activeScenario.creativeBrief?.worldSourceMode === "fanwork" &&
      activeScenario.creativeBrief.allowWebSearch === true,
    researchMode: "reference_only",
  });
  return {
    ...ref,
    id: ref.id || `ref_${id}`,
    portraitVariants: [],
    createdAt: ref.createdAt || Date.now(),
  };
}
export function selectedArt(c: WorldCharacterState) {
  return getSelectedScenarioCharacterReference(undefined, c) || undefined;
}
function matchesPortrait(p: WorldCharacterState) {
  const ref = selectedArt(p);
  return (
    ref &&
    ref.id === p.residentAnimation?.portraitId &&
    (ref.cutoutImage || ref.image) === p.residentAnimation.source
  );
}
// Runtime-only overlay: don't patch the player's world template or other saves.
export function withResidentAnimations(scenario: Scenario, people: Record<string, WorldCharacterState>) {
  const actors = Object.values(people).filter((p) => p.residentAnimation && matchesPortrait(p));
  if (!actors.length) return scenario;
  return {
    ...scenario,
    characterProfiles: [
      ...(scenario.characterProfiles || []),
      ...actors.map((p) => ({ id: p.profileId || p.id, name: p.name, artProfile: p.artProfile })),
    ],
    characterAnimations: [
      ...(scenario.characterAnimations || []),
      ...actors.map((p) => portableAnimationBinding(p.residentAnimation!)),
    ],
  };
}
export async function animateResident(
  c: WorldCharacterState,
  settings: GameSettings,
  signal: AbortSignal,
  check: () => void,
) {
  const ref = selectedArt(c);
  const target = animationPortraits({
    characterProfiles: [{ id: c.profileId || c.id, name: c.name, artProfile: c.artProfile }],
  } as Scenario).find((t) => t.portraitKind === "reference" && t.portraitId === ref?.id);
  if (!target) throw Error("未找到主立绘");
  const { prepareCreatorPortraitAnimation } = await import("./creatorProjectAssets");
  check();
  const result = await prepareCreatorPortraitAnimation(target, settings, signal, check, () => {});
  if (!result.binding) throw Error(result.error || "未完成动态");
  return result.binding;
}
// Eager work is local to one approved review. Observe errors immediately, but
// publish neither results nor failures until the region itself has committed.
function observe<T>(work: Promise<T>) {
  return work.then(value => ({ ok: true, value } as const), error => ({ ok: false, error } as const));
}
async function consume<T>(task: ReturnType<typeof observe<T>>) {
  const result = await task;
  if (result.ok === false) throw result.error;
  return result.value;
}
type Island = CharacterStatePackageResult;
type EarlyWork = {
  cancelled: () => boolean;
  people: Options["people"];
  scenes: Options["scenes"];
  animate: Options["animate"];
  render: (c: WorldCharacterState, rule: CharacterRoutineGravityRule, scene: SceneSnapshot) => Promise<Island>;
};
type Row = {
  p: Resident;
  id: string;
  art?: WorldCharacterArtReference;
  registered?: boolean;
  synced?: boolean;
  animated?: boolean;
  staged: Set<string>;
  animation?: ReturnType<typeof observe<NonNullable<WorldCharacterState["residentAnimation"]>>>;
  islands: Map<string, { imageId: string; url: string; art: WorldCharacterArtReference;
    task: ReturnType<typeof observe<Island>> }>;
};
type Options = {
  job: ReviewTicket;
  currentMinutes?: () => number;
  choice: ProductionChoice;
  slots: string[];
  people: () => Record<string, WorldCharacterState>;
  scenes: () => Record<string, SceneSnapshot>;
  write: (id: string, change: Partial<WorldCharacterState>) => unknown;
  draw: (p: Resident, id: string) => Promise<WorldCharacterArtReference>;
  animate: (
    c: WorldCharacterState,
    check: () => void,
  ) => Promise<NonNullable<WorldCharacterState["residentAnimation"]>>;
  place: (c: WorldCharacterState, rule: CharacterRoutineGravityRule, prepared?: Island) => Promise<void>;
};
export function prepareResidents(choice: ProductionChoice, draw: Options["draw"], early?: EarlyWork) {
  const rows: Row[] = choice.residents.map((p) => ({
    p,
    id: p.existingId || `resident_${crypto.randomUUID()}`,
    art: choice.reference,
    staged: new Set(),
    islands: new Map(),
  }));
  const available = new Map<string, SceneSnapshot>();
  let animationQueue = Promise.resolve();
  function startEligible(row: Row) {
    if (!early || early.cancelled()) return;
    const { p, id } = row;
    if (!p.existingId && !row.art) return;
    const actor = p.existingId ? early.people()[id] : undefined;
    const art = actor ? selectedArt(actor) : row.art;
    if (!art || (p.existingId && actor?.name !== p.name)) return;
    // Only the visual identity is used here. Do not publish temporary @slot ids.
    const preview: WorldCharacterState = actor ?? {
      ...residentProfile(p, id), id, profileId: id, name: p.name, source: "manual",
      importance: "promoted", promoted: true, presence: "present", mobilityMode: "mobile", autoMove: true,
      artProfile: { selectedReferenceId: art.id, references: [art], visualPrompt: p.appearance, updatedAt: Date.now() },
      updatedAt: Date.now(),
    };
    if (choice.animation && !p.existingId && !row.animation) {
      const check = () => { if (early.cancelled()) throw Error("区域制作已取消"); };
      row.animation = observe(animationQueue.then(() => {
        check();
        return early.animate(preview, check);
      }));
      animationQueue = row.animation.then(() => undefined);
    }
    if (!choice.staging) return;
    for (const rule of stagingRules(p)) {
      const key = rule.sceneId!;
      const scene = key.startsWith("@") ? available.get(key) : early.scenes()[key];
      if (!scene || row.islands.has(key)) continue;
      const image = getBaseSceneImage(scene, scene.activeImageId);
      if (!image?.url) continue;
      const resolved = { ...rule, sceneId: scene.id, locationName: scene.title };
      const task = observe(Promise.resolve().then(() => {
        if (early.cancelled()) throw Error("区域制作已取消");
        return early.render(preview, resolved, scene);
      }));
      row.islands.set(key, { imageId: image.id, url: image.url, art, task });
    }
  }
  function panoramaReady(index: number, scene: SceneSnapshot) {
    available.set(`@${index}`, scene);
    rows.forEach(startEligible);
  }
  // Start approved portraits alongside the panoramas; no character is published before the region commits.
  const pending = rows.map(async (row) => {
    if (!row.p.existingId && choice.portraits && !row.art) row.art = await draw(row.p, row.id);
    startEligible(row);
  });
  return { rows, portraits: pending.map(observe), panoramaReady };
}
export async function makeResidents(o: Options, prepared = prepareResidents(o.choice, o.draw)) {
  const { job, choice } = o;
  const { signal } = job;
  const { rows } = prepared;
  if (!rows.length) {
    job.remove();
    return;
  }
  let busy = false;
  const run = async (initial = false) => {
    if (busy || signal.aborted) return;
    busy = true;
    const issues: string[] = [];
    const error = (label: string, e: unknown) => {
      issues.push(label + "：" + (e instanceof Error ? e.message : "未完成"));
    };
    job.set("正在登记作息和主立绘…");
    let animationQueue = Promise.resolve();
    await Promise.all(
      rows.map(async (row, i) => {
        const { id } = row;
        try {
          signal.throwIfAborted();
          const p = resolveResident(row.p, o.scenes(), o.slots);
          if (initial) await consume(prepared.portraits[i]);
          if (!p.existingId && choice.portraits && !row.art) row.art = await o.draw(p, id);
          signal.throwIfAborted();
          if (!row.registered) {
            const next = registerResident(p, id, o.people(), o.scenes(), row.art, o.currentMinutes?.());
            o.write(id, next);
            row.registered = true;
            row.art = selectedArt(next);
          }
          if (p.existingId && !row.art && o.people()[id]) row.art = selectedArt(o.people()[id]);
          const check = () => {
            signal.throwIfAborted();
            const c = o.people()[id];
            if (
              !c ||
              c.name !== p.name ||
              selectedArt(c)?.id !== row.art?.id ||
              selectedArt(c)?.image !== row.art?.image ||
              selectedArt(c)?.cutoutImage !== row.art?.cutoutImage
            )
              throw Error("角色或主立绘已更换，未写入旧结果");
            return c;
          };
          const character = check();
          if (choice.syncProfile && !row.synced && !p.existingId) {
            try {
              choice.syncProfile(character);
              row.synced = true;
            } catch (e) {
              error(p.name + " 同步档案", e);
            }
          }
          if (!row.art) {
            if (choice.staging && p.existingId) throw Error("访客缺少主立绘，未制作入景");
            return;
          }
          if (choice.animation && !p.existingId && !row.animated) {
            animationQueue = animationQueue
              .then(async () => {
                const binding = initial && row.animation
                  ? await consume(row.animation)
                  : await o.animate(check(), check);
                check();
                o.write(id, { residentAnimation: binding });
                row.animated = true;
              })
              .catch((e) => error(p.name + " 动态（保留静态）", e));
          }
          if (choice.staging)
            await Promise.all(
              stagingRules(p).map(async (rule) => {
                const place = rule.sceneId!;
                if (row.staged.has(place)) return;
                try {
                  check();
                  job.set(`${p.name} · ${rule.locationName} · ${rule.activity}`);
                  const slot = o.slots.indexOf(place);
                  const cached = initial && row.islands.get(slot < 0 ? place : `@${slot}`);
                  const result = cached ? await consume(cached.task) : undefined;
                  const current = check();
                  if (cached) {
                    const scene = o.scenes()[place];
                    const image = scene && getBaseSceneImage(scene, scene.activeImageId);
                    if (!image || cached.imageId !== image.id || cached.url !== image.url ||
                        cached.art.id !== row.art?.id || cached.art.image !== row.art?.image ||
                        cached.art.cutoutImage !== row.art?.cutoutImage) {
                      throw Error("空景或立绘已变更，未使用旧入景图，请确认后重试");
                    }
                  }
                  await o.place(current, rule, result);
                  row.staged.add(place);
                } catch (e) {
                  error(`${p.name} · ${rule.locationName}`, e);
                }
              }),
            );
        } catch (e) {
          error(row.p.name, e);
        }
      }),
    );
    await animationQueue;
    // Retry keeps the registered art and completion flags, not all resolved image packages.
    for (const row of rows) {
      row.islands.clear();
      row.animation = undefined;
    }
    busy = false;
    const count = rows.filter((r) => r.registered).length;
    const single = o.currentMinutes && rows.length === 1 && rows[0].registered ? rows[0] : undefined;
    const label = single ? `${single.p.name} 已加入世界` : `已登记 ${count}/${rows.length} 人`;
    const summary = choice.staging ? `${label} · 完成 ${rows.reduce((n, r) => n + r.staged.size, 0)} 处入景` : label;
    job.set(issues.length ? `${summary}。${issues.join("；")}` : summary, {
      done: true,
      residentId: single?.id,
      retry: issues.length ? () => void run() : undefined,
    });
  };
  await run(true);
}
