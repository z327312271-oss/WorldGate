import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeAutoOptions } from '../shared/autoOptions';
import { parseArrival, readJourney } from '../shared/journey';
import { formatOpeningPremiseSummaryForPrompt } from '../shared/worldOpening';
import { buildPlanDayPrompts, parsePlannedDailyEvents } from '../server/scene/dailyChronicle';
import { buildActiveDailyEventStageBlock, normalizeDailyChronicleState } from '../shared/dailyChronicle';
import { buildPlainDialoguePromptPair, normalizeDirectedEventTurnResult } from '../server/scene/director';
import { parseStageHarnessOutput } from '../shared/stageDirectorHarness';

const choices = ['我来帮忙。', '几点开船？', '（去看水位）', '还有别的路吗？'];
const scene = { id: 's', title: '旧港' };
const actor = { id: 'p', name: '南屿', homeSceneId: 's', canAppearInMapEvent: true };

test('keep distinct player drafts, never fill in missing choices or count them as dialogue', () => {
  assert.deepEqual(normalizeAutoOptions([null, 42, '1. 我来帮忙。', ...choices, '多出一条']), choices);
  assert.deepEqual(normalizeAutoOptions(['「你好」', '你好', '', '[[MOVE:旧港]]', 'a'.repeat(41)]), ['你好']);
  const result = parseStageHarnessOutput('「要搭把手吗？」\n[[CHOICES:我来帮忙。|（去看水位）', []);
  assert.equal(result.visibleText, '「要搭把手吗？」');
  assert.deepEqual(result.quickChoices, []);
});

test('initial journey keeps options separate from the opening premise', () => {
  const raw = JSON.stringify({ choice: 1, narration: '前面是码头。', speech: '「早。」', quickChoices: choices });
  const journey = parseArrival(raw, [{ sceneId: scene.id, location: scene.title, actorId: actor.id, name: actor.name, character: '修船师' }], '乘客');
  assert.deepEqual(readJourney(journey)?.script.quickChoices, choices);
  assert.doesNotMatch(formatOpeningPremiseSummaryForPrompt(journey?.script), /水位/);
});

test('event options survive reload without becoming facts; disabled does not ask or parse', () => {
  const plan = { dayNumber: 1, scenes: [scene], characters: [actor], settings: { autoOptions: false } };
  assert.doesNotMatch(buildPlanDayPrompts(plan).systemPrompt, /<options>/);
  const { systemPrompt, scenes, characters } = buildPlanDayPrompts({ ...plan, settings: {} });
  assert.match(systemPrompt, /<options>/);
  const raw = `<event><delivery>map</delivery><title>没到的船</title><place>旧港</place><actors>南屿</actors><premise>船还没到。</premise><opening>「早。」</opening><options>${choices.join('|')}</options></event>`;
  const todayEvents = parsePlannedDailyEvents(raw, 1, characters, scenes, 1);
  const event = normalizeDailyChronicleState({ todayEvents, dayNumber: 1 }, 480).todayEvents[0];
  assert.deepEqual(event.quickChoices, choices);
  assert.doesNotMatch(buildActiveDailyEventStageBlock(event, scene.title, [actor.name]), /水位/);
  assert.equal(parsePlannedDailyEvents(raw, 1, characters, scenes, 1, false)[0].quickChoices, undefined);
});

test('structured dialogue respects the same setting and never adds choices to the beats', () => {
  const req = { currentScene: scene, interactionKind: 'dialogue', playerText: '早。', sceneEventParticipants: [{ ...actor, characterId: actor.id, kind: 'character' }] };
  const disabled = { ...req, settings: { autoOptions: false } };
  assert.match(JSON.stringify(buildPlainDialoguePromptPair(req)), /quickChoices/);
  assert.doesNotMatch(JSON.stringify(buildPlainDialoguePromptPair(disabled)), /quickChoices/);
  const raw = { outcome: 'continue', text: '「早。」', quickChoices: choices };
  const turn = normalizeDirectedEventTurnResult(raw, req);
  assert.deepEqual(turn.quickChoices, choices);
  assert.doesNotMatch(JSON.stringify(turn.beats), /水位/);
  assert.equal(normalizeDirectedEventTurnResult(raw, disabled).quickChoices, undefined);
});
