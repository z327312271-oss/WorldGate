/** Optional nightly suggestion. Never an appointment, new map location or change to a job. */
export type HabitChange = {
  sceneId: string;
  title: string;
  minute: number;
  direction: "visit" | "avoid";
  reason: string;
};

export type LearnedHabit = HabitChange & {
  since: number;
  until: number;
  lastDay: number;
  confirmations: number;
};

export function validHabit(value: unknown): value is HabitChange {
  if (!value || typeof value !== "object") return false;
  const h = value as HabitChange;
  return [h.sceneId, h.title, h.reason].every(x => typeof x === "string" && x.trim() && x.length <= 160) &&
    Number.isInteger(h.minute) && h.minute >= 0 && h.minute < 1440 &&
    (h.direction === "visit" || h.direction === "avoid");
}

export function parseHabit(raw: string, places: { sceneId: string; title: string }[] = []): HabitChange | undefined {
  const match = raw.trim().match(/^(常去|少去)[|｜]([^|｜]+)[|｜]([01]?\d|2[0-3])[:：]([0-5]\d)[|｜]([^|｜\n]+)$/);
  if (!match || !Array.isArray(places)) return;
  const choices = places.filter(p => p.title === match[2].trim());
  if (choices.length !== 1) return;
  const habit = { ...choices[0], minute: Number(match[3]) * 60 + Number(match[4]),
    direction: match[1] === "常去" ? "visit" : "avoid", reason: match[5].trim() };
  return validHabit(habit) ? habit : undefined;
}

export function learnHabit(previous: LearnedHabit[] = [], change: HabitChange, day: number, wake: number) {
  const live = previous.filter(h => validHabit(h) && h.until > wake);
  const prior = live.find(h => h.sceneId === change.sceneId);
  if (prior && prior.lastDay >= day) return previous;
  const diff = prior ? Math.abs(prior.minute - change.minute) : 1440;
  const repeated = prior && prior.direction === change.direction && Math.min(diff, 1440 - diff) <= 60;
  const confirmations = repeated ? Math.min(3, prior.confirmations + 1) : 1;
  // Repeated reasons across distinct nights last longer; unreinforced inclinations fade.
  const until = wake + (confirmations === 3 ? 14 : confirmations * 2) * 1440;
  return [{ ...change, since: wake, until, lastDay: day, confirmations },
    ...live.filter(h => h.sceneId !== change.sceneId)].slice(0, 3);
}

export function activeHabits(habits: LearnedHabit[] | undefined, tick: number) {
  return (habits || []).filter(h => validHabit(h) && tick >= h.since && tick < h.until &&
    (tick - h.minute + 1440) % 1440 < 120);
}
