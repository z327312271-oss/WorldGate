import type {
  CharacterRoutineGravityRule,
  SceneSnapshot,
  WorldCharacterArtReference,
  WorldCharacterState,
  ScenarioCharacterProfile,
  CharacterStateCandidatePlan,
} from "../types/game";
import { normalizeWorldCharacterHeightCm } from "./worldCharacters";
import { isMinuteInsideCircularRange } from "../../shared/dailyChronicle";
import { normalizeCreatorCoreSchedule } from "./characterSchedules";

// @0, @1 ... are temporary slot names, never written into a save.
export type Resident = {
  name: string;
  existingId?: string;
  setting: string;
  appearance: string;
  heightCm: number;
  home: string;
  hours: [number, number];
  rules: CharacterRoutineGravityRule[];
};
export type DraftIndex = {
  scenes: { id: string; title: string }[];
  people: { id: string; name: string }[];
};
export type ProductionChoice = {
  residents: Resident[];
  portraits: boolean;
  animation: boolean;
  staging: boolean;
  reference?: WorldCharacterArtReference;
  syncProfile?: (character: WorldCharacterState) => void;
};
export const sameName = (s: string) => s.normalize("NFKC").replace(/\s/g, "").toLowerCase();
export const clock = (m: number) =>
  [Math.floor(m / 60), m % 60].map((x) => String(x).padStart(2, "0")).join(":");
function text(value: unknown, size = 160) {
  return typeof value === "string" ? value.trim().slice(0, size) : "";
}
function minute(value: unknown) {
  const pair = /^(\d{1,2}):(\d\d)$/.exec(text(value));
  if (!pair || +pair[1] > 23 || +pair[2] > 59) throw Error("请用 00:00 到 23:59 填写活跃时段。");
  return Number(pair[1]) * 60 + Number(pair[2]);
}
export function readResidents(input: unknown, index: DraftIndex, single = false): Resident[] {
  if (!Array.isArray(input) || (single ? input.length !== 1 : input.length > 6))
    throw Error(single ? "需要一份完整的人物设计。" : "请返回居民名单，最多四位新人和两位访客。");
  const places = new Map(index.scenes.map((s) => [s.id, s.title]));
  const names = new Set<string>();
  let fresh = 0,
    guests = 0;
  return input.map((row, i) => {
    const name = text(row?.name, 80),
      existingId = text(row?.existingId, 160) || undefined;
    if (!name || names.has(sameName(name))) throw Error("需要姓名且同一个人只能安排一次。");
    names.add(sameName(name));
    if (existingId) {
      if (single || ++guests > 2 || !index.people.some((p) => p.id === existingId && p.name === name))
        throw Error(`无法匹配来访者：${name}`);
    } else {
      if (++fresh > 4) throw Error("一次最多安排四位新居民。");
      if (index.people.some((p) => sameName(p.name) === sameName(name)))
        throw Error(`${name} 已在世界中，请复用而非重复创建。`);
    }
    const home = existingId ? "" : text(row.home),
      setting = text(row.setting, 1500),
      appearance = text(row.appearance, 600);
    if (!existingId && (!setting || !appearance || !places.has(home)))
      throw Error(`${name} 需要人物设定、外貌和真实的归处。`);
    if (!Array.isArray(row.routine) || row.routine.length > 8 || (existingId && !row.routine.length))
      throw Error(`${name} 的作息格式不对。`);
    if (single && !row.routine.length) throw Error(`${name} 缺少日常活动，请重新设计作息。`);
    const hours: [number, number] = existingId ? [0, 0] : [minute(row.wake || "06:00"), minute(row.sleep || "23:00")];
    const occupied = new Set<number>();
    const rules = row.routine.map((item: unknown, j: number) => {
      const r = item as Record<string, unknown>;
      const locationId = text(r?.place),
        kind = r?.kind,
        activity = text(r?.activity);
      if (
        !places.has(locationId) ||
        !activity ||
        (kind !== "job" && kind !== "gravity") ||
        (existingId && (kind !== "gravity" || !locationId.startsWith("@")))
      )
        throw Error(`${name} 的活动地点、动作或类型有误；老居民只能顺路来访。`);
      const [slot] = normalizeCreatorCoreSchedule(
        [
          {
            id: `life_${i}_${j}`,
            locationId,
            kind,
            startMinute: minute(r.start),
            endMinute: minute(r.end),
            activity,
          },
        ],
        places.keys(),
      );
      if (!slot) throw Error(`${name} 的起止时间相同。`);
      for (let m = slot.startMinute; m !== slot.endMinute; m = (m + 1) % 1440) {
        if (occupied.has(m)) throw Error(`${name} 有重叠的活动时间。`);
        if (single && !isMinuteInsideCircularRange(m, ...hours))
          throw Error(`${name} 的活动超出了清醒时段，请重新设计作息。`);
        occupied.add(m);
      }
      return {
        ...slot,
        kind,
        sceneId: locationId,
        locationName: places.get(locationId),
      } as CharacterRoutineGravityRule;
    });
    if (occupied.size === 1440) throw Error(`${name} 需要留出未排班时间。`);
    return {
      name,
      existingId,
      home,
      setting: existingId ? "" : setting,
      appearance: existingId ? "" : appearance,
      heightCm: normalizeWorldCharacterHeightCm(row.heightCm),
      rules,
      hours,
    };
  });
}
export function residentProfile(p: Resident, id: string): ScenarioCharacterProfile {
  return {
    id,
    name: p.name,
    characterSetting: p.setting,
    description: p.setting,
    appearance: p.appearance,
    visualPrompt: p.appearance,
    heightCm: p.heightCm,
  };
}
export function resolveResident(p: Resident, scenes: Record<string, SceneSnapshot>, slots: string[]) {
  const resolve = (key: string) => {
    const id = /^@\d+$/.test(key) ? slots[Number(key.slice(1))] : key;
    const scene = id && Object.hasOwn(scenes, id) && scenes[id];
    if (!scene) throw Error(`${p.name} 的活动地点已变化，请重新规划。`);
    return scene;
  };
  return {
    ...p,
    home: p.existingId ? "" : resolve(p.home).id,
    rules: p.rules.map((rule) => {
      const scene = resolve(rule.sceneId!);
      return {
        ...rule,
        sceneId: scene.id,
        locationId: String(scene.state?.flags?.presetLocationId || scene.id),
        locationName: scene.title,
      };
    }),
  };
}
export function registerResident(
  p: Resident,
  id: string,
  people: Record<string, WorldCharacterState>,
  scenes: Record<string, SceneSnapshot>,
  ref?: WorldCharacterArtReference,
  totalMinutes?: number,
): WorldCharacterState {
  const previous = people[id];
  if (
    p.existingId
      ? !previous || previous.name !== p.name || p.existingId !== id
      : previous || Object.values(people).some((x) => sameName(x.name) === sameName(p.name))
  )
    throw Error(`${p.name} 的名单已改变，未覆盖已有角色。`);
  const now = Date.now();
  const locations = [...(previous?.activityLocations || [])];
  const rules = [...(previous?.routineProfile?.rules || [])];
  for (const rule of p.rules) {
    if (previous && rule.kind !== "gravity") throw Error("不能改写原居民的固定事务。");
    if (
      !rules.some(
        (r) =>
          r.sceneId === rule.sceneId &&
          r.startMinute === rule.startMinute &&
          r.endMinute === rule.endMinute &&
          r.activity === rule.activity,
      )
    )
      rules.push({ ...rule, id: `visit_${now}_${rule.id}` });
  }
  for (const place of new Set([p.home, ...p.rules.map((r) => r.sceneId!)].filter(Boolean))) {
    const scene = scenes[place];
    if (!scene) throw Error("地点已经不存在。");
    if (!locations.some((x) => x.sceneId === place))
      locations.push({
        sceneId: place,
        title: scene.title,
        locationKey: scene.locationKey,
        source: "ai",
        weight: place === p.home ? 100 : 35,
        updatedAt: now,
      });
  }
  if (previous)
    return {
      ...previous,
      activityLocations: locations,
      routineProfile: { ...previous.routineProfile, rules },
      updatedAt: now,
    };
  const home = scenes[p.home];
  // Only seed the first position. A later retry must never move a registered resident.
  const active = totalMinutes !== undefined && isMinuteInsideCircularRange(totalMinutes, ...p.hours)
    ? p.rules.find(r => isMinuteInsideCircularRange(totalMinutes, r.startMinute, r.endMinute))
    : undefined;
  const initial = active?.sceneId ? scenes[active.sceneId] : home;
  return {
    ...residentProfile(p, id),
    id,
    profileId: id,
    name: p.name,
    source: "manual",
    importance: "promoted",
    promoted: true,
    currentSceneId: initial.id,
    currentLocationKey: initial.locationKey,
    homeSceneId: home.id,
    homeLocationKey: home.locationKey,
    presence: "present",
    mobilityMode: "mobile",
    autoMove: true,
    activityLocations: locations,
    routineProfile: { activeStartMinute: p.hours[0], activeEndMinute: p.hours[1], rules },
    artProfile: ref
      ? { selectedReferenceId: ref.id, references: [ref], visualPrompt: p.appearance, updatedAt: now }
      : undefined,
    updatedAt: now,
  };
}
// One callable island per place. A commitment takes precedence over a casual visit.
export function stagingRules(p: Resident) {
  const byPlace = new Map<string, CharacterRoutineGravityRule>();
  for (const r of p.rules) if (!byPlace.has(r.sceneId!) || r.kind === "job") byPlace.set(r.sceneId!, r);
  return [...byPlace.values()];
}
export function residentAction(
  id: string,
  name: string,
  rule: CharacterRoutineGravityRule,
): CharacterStateCandidatePlan {
  return {
    id: `${id}_${rule.id}`,
    characterId: id,
    characterName: name,
    entityKind: "character",
    interactionMode: "dialogue",
    stateLabel: rule.activity,
    visualDescription: rule.activity,
    actionSource: "routine",
    initiallyActive: true,
  };
}
