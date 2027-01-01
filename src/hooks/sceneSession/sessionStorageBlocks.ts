import type { WorldSaveSession } from "../../types/game";

// A directory points to complete groups of scenes, portraits and state. Each
// group has two slots, so a failed update leaves the last commit readable.
const groupSize = { scenes: 4, art: 2, state: 1 };
const kinds = ["scenes", "art", "state"] as const;
type Group = [slot: 0 | 1, length: number];
type Index = Record<typeof kinds[number], Group[]>;
type Kind = keyof Index;
const keyFor = (key: string, kind: Kind, i: number, slot: number) => `wg.temp:${kind}:${i}:${slot}:${key}`;

const stateFields = ["worldState", "worldExtensions", "sceneOrder", "sceneMapEdges", "sceneMapNodes", "worldCharacters"] as const;

function validDirectory(version: number, blocks: Index): Index | undefined {
  if (version === 2 && blocks) blocks.state = [];
  if (version !== 2 && version !== 3) return;
  if (version === 3 && blocks?.state?.length !== stateFields.length) return;
  if (kinds.every(kind => Array.isArray(blocks?.[kind]) && blocks[kind].every(row =>
    Array.isArray(row) && (row[0] === 0 || row[0] === 1) && Number.isSafeInteger(row[1]) && row[1] >= 2))) return blocks;
}

function blockIndex(raw: string | null): Index | undefined {
  if (!raw || raw.startsWith('{"version":1,')) return;
  try {
    const { version, blocks } = JSON.parse(raw);
    return validDirectory(version, blocks);
  } catch { /* An unreadable header can be replaced by a fresh full record. */ }
}

function discard(key: string, index?: Index, keep?: Index) {
  if (!index) return;
  for (const kind of kinds) {
    index[kind].forEach(([slot], i) => {
      if (keep?.[kind][i]?.[0] === slot) return;
      try { sessionStorage.removeItem(keyFor(key, kind, i, slot)); }
      catch { /* Unreferenced slots can be reused. Keep the original commit result. */ }
    });
  }
}

// A big world keeps a small pointer to its last acknowledged local save.
// A pending first save must not pretend to be a durable recovery point.
const large = new Map<string, WorldSaveSession>();
export async function hydrateSessionSnapshot(key: string, scenarioId: string,
  read: (id: string) => Promise<{session: WorldSaveSession} | null>) {
  const raw = sessionStorage.getItem(key);
  if (!raw?.startsWith('{"version":4,')) return;
  const pointer = JSON.parse(raw);
  if (!pointer.activeWorldSaveId || pointer.scenarioId !== scenarioId) return;
  const save = await read(pointer.activeWorldSaveId);
  if (save && save.session.activeWorldSaveId === pointer.activeWorldSaveId &&
      save.session.selectedScenarioId === scenarioId && save.session.activeWorldSaveStorage === "local" &&
      sessionStorage.getItem(key) === raw && !large.has(key)) large.set(key, save.session);
}

export function writeSessionPointer(key: string, session: WorldSaveSession, force = false) {
  if (!force && !large.has(key) && (session.sceneOrder?.length ?? 0) < 128) return false;
  if (!session.activeWorldSaveId || session.activeWorldSaveStorage !== "local" || !session.lastWorldSavedAt) return false;
  const old = blockIndex(sessionStorage.getItem(key));
  sessionStorage.setItem(key, JSON.stringify({version:4, scenarioId:session.selectedScenarioId,
    activeWorldSaveId:session.activeWorldSaveId, updatedAt:session.lastWorldSavedAt}));
  large.set(key, session);
  discard(key, old);
  return true;
}

export function removeSessionSnapshot(key: string) {
  const old = blockIndex(sessionStorage.getItem(key));
  large.delete(key);
  sessionStorage.removeItem(key);
  discard(key, old);
}

export function writeSessionSnapshot(key: string, session: WorldSaveSession) {
  if (writeSessionPointer(key, session)) return;
  const before = sessionStorage.getItem(key);
  const old = blockIndex(before);
  const { scenesById, worldCharacters, ...rest } = session;
  // Keep old tabs in their single-record format. Staging a second copy of
  // the entire world during migration can exceed sessionStorage capacity.
  if (!old && (before !== null || Object.keys(scenesById).length < 32)) {
    sessionStorage.setItem(key, JSON.stringify(session));
    return;
  }
  const blocks: Index = { scenes: [], art: [], state: [] };
  const art: Record<string, unknown> = Object.create(null);
  const characters = worldCharacters && Object.fromEntries(Object.entries(worldCharacters).map(([id, character]) => {
    if (!character?.artProfile) return [id, character];
    const { artProfile, ...state } = character;
    art[id] = artProfile;
    return [id, state];
  }));
  function stage(kind: Kind, rows: Record<string, unknown>) {
    const size = groupSize[kind];
    const entries = Object.entries(rows);
    for (let offset = 0; offset < entries.length; offset += size) {
      const i = blocks[kind].length;
      const text = JSON.stringify(Object.fromEntries(entries.slice(offset, offset + size)));
      const prior = old?.[kind][i];
      if (prior && prior[1] === text.length && sessionStorage.getItem(keyFor(key, kind, i, prior[0])) === text) {
        blocks[kind].push(prior);
      } else {
        const slot = prior?.[0] === 0 ? 1 : 0;
        sessionStorage.setItem(keyFor(key, kind, i, slot), text);
        blocks[kind].push([slot, text.length]);
      }
    }
  }
  try {
    stage("scenes", scenesById);
    stage("art", art);
    // A previous v2 session may have no room to duplicate its inline state.
    // Leave it in v2. New directories keep only light fields in the commit.
    const separateState = !old || old.state.length > 0;
    const progress: Partial<WorldSaveSession> = rest;
    if (separateState) {
      const state = Object.fromEntries(stateFields.map(field => [field, field === "worldCharacters" ? characters : session[field]]));
      stage("state", state);
      for (const field of stateFields) delete progress[field];
    }
    // Commit last. The active slot remains directly visible to the save tools.
    sessionStorage.setItem(key, JSON.stringify({
      version: separateState ? 3 : 2, blocks, activeWorldSaveId: session.activeWorldSaveId,
      session: separateState ? progress : { ...rest, worldCharacters: characters },
    }));
  } catch (error) {
    discard(key, blocks, old);
    if (!old && (error as Error)?.name === "QuotaExceededError") {
      sessionStorage.setItem(key, JSON.stringify(session));
      return;
    }
    throw error;
  }
  discard(key, old, blocks);
}

export function readSessionSnapshot(key: string, raw: string): WorldSaveSession {
  const session = JSON.parse(raw);
  if (session?.version === 4) {
    const cached = large.get(key);
    if (!cached || cached.activeWorldSaveId !== session.activeWorldSaveId) throw new Error("请从本地存档继续");
    return cached;
  }
  if (session?.version !== 2 && session?.version !== 3) return session;
  const { session: rest } = session;
  const blocks = validDirectory(session.version, session.blocks);
  if (!blocks || !rest || typeof rest !== "object") throw new Error("临时进度不完整");
  const read = (kind: Kind) => {
    const entries = blocks[kind].flatMap(([slot, length], i) => {
      const text = sessionStorage.getItem(keyFor(key, kind, i, slot));
      if (!text || text.length !== length) throw new Error("临时进度不完整");
      const row = JSON.parse(text);
      if (!row || typeof row !== "object" || Array.isArray(row)) throw new Error("临时进度不完整");
      const fields = Object.entries(row);
      if (kind === "state" && fields.some(([field]) => field !== stateFields[i])) throw new Error("临时进度分组错位");
      return fields;
    });
    const result = Object.fromEntries(entries);
    if (Object.keys(result).length !== entries.length) throw new Error("临时记录重复");
    return result;
  };
  if (session.version === 3) {
    const state = read("state");
    if (![state.sceneOrder, state.sceneMapEdges, state.sceneMapNodes].every(Array.isArray)) throw new Error("临时进度不完整");
    Object.assign(rest, state);
  }
  for (const [id, artProfile] of Object.entries(read("art"))) {
    if (!Object.hasOwn(rest.worldCharacters, id)) throw new Error("临时人物记录不完整");
    rest.worldCharacters[id].artProfile = artProfile;
  }
  return { ...rest, scenesById: read("scenes") };
}
