import {
  normalizeOpeningSceneScript,
  type ScenarioOpeningSceneScript,
} from "./worldOpening";

export interface Journey {
  identity: string;
  sceneId: string;
  location: string;
  script: ScenarioOpeningSceneScript;
}
export interface Arrival {
  sceneId: string;
  location: string;
  actorId: string;
  name: string;
  character: string;
}
export function readJourney(value: unknown): Journey | undefined {
  if (!value || typeof value !== "object") return;
  const j = value as Journey;
  const script = normalizeOpeningSceneScript(j.script);
  if (
    !script?.characterId ||
    !script.characterOpening ||
    !script.narration ||
    ![j.identity, j.sceneId, j.location].every(
      (v) => typeof v === "string" && v.trim(),
    )
  )
    return;
  return {
    identity: j.identity.trim().slice(0, 500),
    sceneId: j.sceneId,
    location: j.location,
    script,
  };
}

// Keep a location and its actual opening occupant together. Never accept invented scene IDs.
export function parseArrival(
  text: string,
  candidates: Arrival[],
  identity: string,
) {
  const clean = text.replace(/<think>[\s\S]*?<\/think>/gi, "");
  const data = JSON.parse(
    clean.slice(clean.indexOf("{"), clean.lastIndexOf("}") + 1),
  );
  const pair = candidates[Number(data.choice) - 1];
  if (
    !pair ||
    !Number.isInteger(Number(data.choice)) ||
    typeof data.speech !== "string" ||
    typeof data.narration !== "string"
  )
    return;
  return readJourney({
    identity: identity || data.identity,
    sceneId: pair.sceneId,
    location: pair.location,
    script: {
      characterId: pair.actorId,
      characterName: pair.name,
      narration: data.narration,
      characterOpening: data.speech,
      quickChoices: data.quickChoices,
    },
  });
}

// Sample without replacement. Same save/day -> same ordering even after a reload.
export function shuffled<T>(values: T[], seed: number) {
  const copy = values.slice();
  let state = seed >>> 0;
  for (let i = copy.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((state / 4294967296) * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
export function eventPool<T extends { id: string }>(
  values: T[],
  seed: number,
  priority: Set<string>,
  avoid: string[],
  limit: number,
) {
  const fresh = values.filter((item) => !avoid.includes(item.id));
  return shuffled(fresh.length ? fresh : values, seed)
    .sort((a, b) => Number(priority.has(b.id)) - Number(priority.has(a.id)))
    .slice(0, limit);
}
