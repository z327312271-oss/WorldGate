import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseSceneIslands } from '../src/lib/chooseSceneIslands';
import { projectCharacterPresenceToScenes } from '../src/lib/characterSchedules';
import { compatibleScenePatchPreview } from '../src/lib/characterSceneConflicts';
import { advanceCharactersForTime } from '../src/lib/characterMovement';
import type { SceneSnapshot, WorldCharacterState } from '../src/types/game';

function fixture(edges: string[][]) {
  const actors: Record<string, WorldCharacterState> = {};
  const scene = { id: 'hall', state: {}, hotspots: [], objects: [] } as unknown as SceneSnapshot;
  edges.forEach((links, i) => {
    const id = String(i);
    actors[id] = { id, name: id, currentSceneId: 'hall', currentStateId: id, updatedAt: 1, presence: 'present' };
    scene.hotspots!.push({ id, type: 'visual_patch', characterStatePackageId: 'pack', characterStateId: id,
      characterId: id, conflictingStateIds: links, patchVisible: true } as NonNullable<SceneSnapshot['hotspots']>[number]);
  });
  return { scenesById: { hall: scene } as Record<string, SceneSnapshot>, worldCharacters: actors };
}
const visible = (state: ReturnType<typeof fixture>) =>
  compatibleScenePatchPreview(state.scenesById.hall.hotspots!.filter(h => h.patchVisible)).map(h => h.id);

test('asymmetric star: favor both sides, then grant the center a stable turn even after reload', () => {
  const start = fixture([['1', '2'], [], []]);
  assert.deepEqual(visible(start), ['1', '2']);
  let state = projectCharacterPresenceToScenes({ ...start, totalMinutes: 0 });
  for (const totalMinutes of [0, 10, 30, 60, 89]) {
    state = projectCharacterPresenceToScenes({ ...state, totalMinutes });
    assert.deepEqual(visible(state), ['1', '2']);
    assert.equal(state.worldCharacters['0'].sceneIslandSuppressed?.sinceEpoch, 0);
  }
  state = projectCharacterPresenceToScenes({ ...state, totalMinutes: 90 });
  assert.deepEqual(visible(state), ['0']);
  state = projectCharacterPresenceToScenes({ ...JSON.parse(JSON.stringify(state)), totalMinutes: 95 });
  assert.equal(state.changed, false);
  assert.deepEqual(visible(state), ['0']);
  state = projectCharacterPresenceToScenes({ ...state, totalMinutes: 95, activeDialogueCharacterIds: ['1'] });
  assert.deepEqual(visible(state), ['1', '2']);
  assert.equal(projectCharacterPresenceToScenes({ ...state, totalMinutes: 96 }).changed, false);
});

test('everyone gets a turn in a clique, without hiding disconnected people', () => {
  const ids = Array.from({ length: 8 }, (_, i) => String(i));
  let state = fixture([...ids.map(id => ids.filter(x => x !== id)), []]);
  const seen = new Set<string>();
  for (let t = 0; t < 240; t += 30) {
    state = projectCharacterPresenceToScenes({ ...state, totalMinutes: t });
    const shown = visible(state);
    assert.equal(shown.length, 2);
    assert(shown.includes('8'));
    shown.forEach(id => seen.add(id));
  }
  assert.equal(seen.size, 9);
});

test('maximum compatible count on every five-person graph; large crowds stay collision-free', () => {
  for (let mask = 0; mask < 1024; mask++) {
    let e = 0;
    const people = ['a','b','c','d','e'].map((id, i, ids) => ({ id,
      conflictingStateIds: ids.slice(0, i).filter(() => (mask >> e++) & 1) }));
    const valid = (list: typeof people) => list.every(a => !list.some(b => a.conflictingStateIds.includes(b.id)));
    const chosen = chooseSceneIslands(people);
    assert(valid(chosen));
    for (let bits = 0; bits < 32; bits++) {
      const subset = people.filter((_, i) => (bits >> i) & 1);
      if (subset.length > chosen.length) assert(!valid(subset));
    }
  }
  const crowd = Array.from({ length: 45 }, (_, i) => ({ id: String(i), conflictingStateIds: [String(i+1)] }));
  const kept = chooseSceneIslands(crowd);
  assert(kept.length > 1 && kept.every(a => !kept.some(b => a.conflictingStateIds.includes(b.id))));
});

const walker: WorldCharacterState = {
  id: 'x', name: 'x', updatedAt: 1, currentSceneId: 'hall', currentStateId: 's', mobilityMode: 'mobile',
  presence: 'nearby', sceneIslandSuppressed: { sceneId: 'hall', stateId: 's', sinceEpoch: 15 },
  activityLocations: [{ sceneId: 'hall', weight: 10 }, { sceneId: 'garden', weight: 10 }],
};
function walk(actor = walker, overrides: Partial<Parameters<typeof advanceCharactersForTime>[0]> = {}) {
  return advanceCharactersForTime({ worldCharacters: { x: actor },
    scenesById: Object.fromEntries(['hall', 'path', 'garden'].map(id => [id, { id, title: id } as SceneSnapshot])),
    sceneMapEdges: [{ id: '1', fromSceneId: 'hall', toSceneId: 'path', createdAt: 1 },
      { id: '2', fromSceneId: 'path', toSceneId: 'garden', createdAt: 1 }],
    fromTotalMinutes: 600, toTotalMinutes: 610, freeMoveProbability: 0.2,
    random: (_, __, purpose) => purpose === 'move' ? 0.26 : 0.35, ...overrides,
  }).worldCharacters.x;
}

test('only idle walkers make room, one edge at a time, without carrying queue priority', () => {
  const next = walk();
  assert.equal(next.currentSceneId, 'path');
  assert.equal(next.movement?.destinationSceneId, 'garden');
  assert.equal(next.sceneIslandSuppressed, undefined);
  assert.deepEqual(next.activityVisitDays, { hall: 0 });
  for (const options of [{ activeDialogueCharacterIds: ['x'] }, { pinnedCharacterIds: ['x'] },
    { sceneMapEdges: [] }, { freeMoveProbability: 0 }]) assert.equal(walk(walker, options).currentSceneId, 'hall');
  assert.equal(walk({ ...walker, mobilityMode: 'fixed' }).currentSceneId, 'hall');
  assert.equal(walk({ ...walker, sceneIslandSuppressed: undefined }).currentSceneId, 'hall');
  assert.equal(walk({ ...walker, routineChoices: [{ sceneId: 'garden', until: 700 }] }).currentSceneId, 'hall');
});

test('neglected activities receive a bounded boost, not a mandatory trip', () => {
  const normal: WorldCharacterState = { ...walker, presence: 'present', sceneIslandSuppressed: undefined };
  const options = { fromTotalMinutes: 12 * 1440 + 600, toTotalMinutes: 12 * 1440 + 610, freeMoveProbability: 1 };
  assert.equal(walk(normal, options).currentSceneId, 'hall');
  const old = { ...normal, activityVisitDays: { hall: 12, garden: 1 } };
  assert.equal(walk(old, options).currentSceneId, 'path');
  assert.equal(walk(old, { ...options, random: () => 0.01 }).currentSceneId, 'hall');
});
