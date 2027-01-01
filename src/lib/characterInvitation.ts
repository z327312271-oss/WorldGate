import { formatOpeningPremiseSummaryForPrompt } from '../../shared/worldOpening';
import { contactNote } from './characterContact';
import { walkLines } from '../../shared/characterInvitation';
import type { InvitationRun, Itinerary, InvitationBrief } from '../../shared/characterInvitation';
import type {
  SceneSnapshot,
  SceneMapEdge,
  WorldCharacterState,
  Scenario,
  WorldState,
  StatusPanelValues,
} from '../types/game';
import {
  findSceneRoute,
  getCharacterActiveRoutineStatus,
  isPrivateBedroomScene,
  moveOneStep,
} from './characterMovement';
import { isFollowingPlayer } from './worldCharacters';
import { evaluateSceneNavigationGate } from './navigationGate';
import { composeCharacterSettingText } from './characterDossiers';

export type InvitationInput = {
  scenes: Record<string, SceneSnapshot>;
  edges: SceneMapEdge[];
  here: string;
  worldCharacters: Record<string, WorldCharacterState>;
  worldState: WorldState;
  scenario: Scenario;
  statusValues: StatusPanelValues;
};
export function canWalk(input: InvitationInput, guide: WorldCharacterState, from: string, to: string) {
  const target = input.scenes[to];
  return (
    !!target &&
    target.imageVariants?.some((v) => v.url && !v.error && !v.transient) &&
    !!input.edges.some(
      (e) => (e.fromSceneId === from && e.toSceneId === to) || (e.fromSceneId === to && e.toSceneId === from),
    ) &&
    !guide.routineProfile?.avoidSceneIds?.includes(to) &&
    (!isPrivateBedroomScene(target) || guide.homeSceneId === to) &&
    !evaluateSceneNavigationGate({ ...input, fromSceneId: from, toSceneId: to })
  );
}
export function planInvitations(
  input: InvitationInput,
  time: string,
  hasPortrait: (c: WorldCharacterState) => boolean,
  meetingOnly = true,
) {
  const { worldCharacters, worldState, scenario, here, scenes, edges } = input;
  const minutes = worldState.runtime.totalMinutes;
  const reserved = new Set<string>();
  for (const event of worldState.liveWorldEvents || []) {
    if (event.status !== 'active' && event.status !== 'seen') continue;
    if (event.primaryCharacterId) reserved.add(event.primaryCharacterId);
    if (event.primaryCharacterName) reserved.add(event.primaryCharacterName);
    for (const beat of event.openingBeats || []) if (beat.speakerId) reserved.add(beat.speakerId);
  }
  const available = Object.values(worldCharacters).filter(
    (c) =>
      c.currentSceneId &&
      scenes[c.currentSceneId] &&
      !isFollowingPlayer(c) &&
      c.presence !== 'away' &&
      !reserved.has(c.id) &&
      !reserved.has(c.name) &&
      !reserved.has(c.profileId || '') &&
      hasPortrait(c) &&
      !getCharacterActiveRoutineStatus(c, minutes, scenes).isSleepingTime,
  );
  const paths = new Map<string, string[]>();
  for (const id of Object.keys(scenes)) {
    const route = findSceneRoute(here, id, edges);
    if (route.length >= 2 && route.length <= 8) paths.set(id, route);
  }
  const candidates: Array<Itinerary & { score: number }> = [];
  for (const guide of available) {
    const wish = guide.outing;
    if (
      meetingOnly &&
      (guide.currentSceneId !== here ||
        !wish ||
        !Array.isArray(wish.trail) ||
        wish.trail.at(-1) !== here ||
        minutes < wish.due ||
        minutes >= wish.expires ||
        minutes - (guide.playerContact?.lastInvitation ?? -1000) < 180)
    )
      continue;
    const trail = wish?.trail;
    const approach = meetingOnly
      ? trail && trail.at(-1) === here && new Set(trail).size === trail.length
        ? trail
        : [here]
      : paths.get(guide.currentSceneId!)?.slice().reverse();
    const status = getCharacterActiveRoutineStatus(guide, minutes, scenes);
    if (
      !approach ||
      guide.moodState === 'angry' ||
      (meetingOnly ? status.activeJob : status.activeJob?.atWorkplace) ||
      guide.mobilityMode === 'fixed' ||
      guide.movement?.reason === 'schedule'
    )
      continue;
    const usable = (p: string[]) => p.slice(1).every((s, i) => canWalk(input, guide, p[i], s));
    if (!usable(approach) || !usable(approach.slice().reverse())) continue;
    for (const [id, route] of paths) {
      if (route.length < 3 || !usable(route)) continue;
      const host = available.find((c) => c.id !== guide.id && c.currentSceneId === id);
      if (meetingOnly && wish?.kind === 'errand' && wish.destination && wish.destination !== id) continue;
      const score =
        (meetingOnly && wish?.destination === id ? 30 : 0) +
        (host ? 12 : 0) -
        Math.abs(4 - route.length) -
        approach.length * 0.35 +
        (guide.currentSceneId === id ? -3 : 0);
      candidates.push({ guide: guide.id, host: host?.id, approach, route, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const selected: Itinerary[] = [];
  const guides = new Set<string>();
  for (const c of candidates)
    if (!guides.has(c.guide)) {
      selected.push(c);
      guides.add(c.guide);
    }
  // The cast is fixed on contact. An open-ended outing may also lead back to the guide's own place.
  const first = selected[0];
  const options = meetingOnly
    ? selected.slice(0, 1)
    : [...selected, ...candidates.filter((c) => !selected.includes(c))];
  if (meetingOnly && first) {
    const guide = worldCharacters[first.guide];
    const base = [first.approach[0], guide.homeSceneId];
    for (const id of base) {
      if (!id) continue;
      const alt = candidates.find((c) => c.guide === first.guide && c.route.at(-1) === id);
      if (alt && !options.includes(alt) && !isPrivateBedroomScene(scenes[id])) options.push(alt);
    }
  }
  const plans: Itinerary[] = options
    .slice(0, 6)
    .map(({ guide, host, approach, route }) => ({ guide, host, approach, route }));
  const describe = (id: string) => {
    const c = worldCharacters[id];
    const profile = scenario.characterProfiles?.find((p) => p.id === c.profileId || p.name === c.name);
    // Legacy cards often label whole hypothetical incidents as example lines. Keep actual quotes.
    const card = composeCharacterSettingText(c, profile).replace(
      /(^|\n)说话例句：\n((?:- [^\n]+(?:\n|$))+)/g,
      (_, prefix, block: string) => {
        const spoken = block.split('\n').filter((line) => line && !/^- 情境：.+表现：/.test(line));
        return spoken.length ? `${prefix}说话例句：\n${spoken.join('\n')}\n` : prefix;
      },
    );
    const limit = meetingOnly ? 4800 : 1000;
    const setting = card.length <= limit ? card : `${card.slice(0, limit / 2)}…${card.slice(-limit / 2)}`;
    return `${c.name}｜${contactNote(c, scenes)}｜${setting}｜${(c.memory || '').slice(-300)} ${(c.relationship || '').slice(0, 160)}`;
  };
  const brief: InvitationBrief = {
    recent: worldState.recentInvitations,
    world: `${scenario.title} ${(scenario.description || '').slice(0, 460)}`,
    playerIdentity: scenario.playerIdentity?.trim().slice(0, 700) || undefined,
    dialogueStyle: scenario.dialogueStyleGuide?.trim().slice(0, 900) || undefined,
    openingPremise: worldState.openingScenePlayed
      ? formatOpeningPremiseSummaryForPrompt(scenario.openingSceneScript) || undefined
      : undefined,
    time,
    choices: plans.map((p, choice) => ({
      choice,
      guide: meetingOnly && choice > 0 ? worldCharacters[p.guide].name : describe(p.guide),
      host: p.host ? describe(p.host) : undefined,
      from: scenes[p.approach[0]].title.slice(0, 70),
      route: p.route.map((id) => scenes[id].title.slice(0, 70)),
    })),
  };
  if (meetingOnly && plans.length) {
    const plan = plans[0];
    const guide = worldCharacters[plan.guide];
    const second = selected.find((c) => c.guide !== plan.guide)?.guide;
    for (const [i, option] of plans.entries()) {
      if (second) option.visitor = second;
      brief.choices[i].surroundings = option.route.map((id) =>
        (scenes[id].hotspots || [])
          .filter((h) => !['entrance', 'return', 'visual_patch', 'dialogue'].includes(h.type) && h.entityKind !== 'character')
          .map((h) => h.label)
          .filter(Boolean)
          .slice(0, 4)
          .join('、')
          .slice(0, 100),
      );
    }
    brief.meeting = {
      purpose: guide.outing!.purpose,
      visitor: second ? `${describe(second)}，也有事：${worldCharacters[second].outing!.purpose}` : undefined,
      present: Object.values(worldCharacters)
        .filter((c) => c.currentSceneId === here && c.presence !== 'away')
        .slice(0, 10)
        .map((c) => {
          const r = getCharacterActiveRoutineStatus(c, minutes, scenes);
          return `${c.name}：${isFollowingPlayer(c) ? '与玩家同行' : r.isSleepingTime ? '休息中' : r.activeJob?.activity || r.destinationName || c.currentStateLabel || '在场'}，${c.moodState || '平静'}`;
        }),
    };
  }
  // Keep choices and executable plans in lockstep even for unusually large multi-actor cards.
  while (plans.length > 1 && JSON.stringify(brief).length > 26000) {
    plans.pop();
    brief.choices.pop();
  }
  return { plans, brief };
}
export type InviteCommand = 'tick' | 'accept' | 'decline' | 'stop' | 'finish';
export function invitationStep(input: InvitationInput, run: InvitationRun, command: InviteCommand) {
  const { script, phase, index, route, approach } = run;
  const guide = input.worldCharacters[run.guide];
  const host = run.host ? input.worldCharacters[run.host] : undefined;
  const destination = route.at(-1)!;
  let character = guide;
  let goTo: string | undefined;
  let result: InvitationRun | undefined = run;
  const next = (phase: InvitationRun['phase'], index = 0) => {
    const { offset, ...base } = run;
    result = { ...base, phase, index };
  };
  const walk = (from: string, to: string) => {
    if (guide.currentSceneId !== from || !canWalk(input, guide, from, to))
      throw Error('路线发生了变化，行程已停下。');
    const now = input.worldState.runtime.totalMinutes;
    character = moveOneStep({
      character: {
        ...guide,
        movement: {
          reason: 'visit',
          routeSceneIds: [from, to],
          destinationSceneId: to,
          startedAtTotalMinutes: now,
          lastProcessedAtTotalMinutes: now,
        },
      },
      scenesById: input.scenes,
      atTotalMinutes: now,
      events: [],
    });
  };
  if (command === 'stop' || (command === 'finish' && (phase === 'reply' || phase === 'done')))
    return { result: undefined, character: undefined, goTo };
  if (
    !guide ||
    isFollowingPlayer(guide) ||
    (run.host && (!host || host.currentSceneId !== destination || isFollowingPlayer(host)))
  )
    throw Error('参与者的行程已改变，这次邀约结束了。');
  if (phase === 'approach' || phase === 'opening' || phase === 'invite') {
    if (input.here !== route[0]) throw Error('你离开了约见地点，这次邀约结束了。');
  } else if (phase === 'lead' || phase === 'scene' || phase === 'reply') {
    if (input.here !== (phase === 'lead' ? route[index] : destination)) throw Error('你已离开同行路线。');
  }
  const offset = run.offset ?? 0;
  if (command === 'tick' && offset + 1 < walkLines(run).length) {
    if (guide.currentSceneId !== input.here) throw Error('来访者已经离开。');
    result = { ...run, offset: offset + 1 };
  } else if (phase === 'approach' && command === 'tick') {
    walk(approach[index], approach[index + 1]);
    if (index + 2 === approach.length) next(script.opening?.length ? 'opening' : 'invite');
    else next('approach', index + 1);
  } else if (phase === 'opening' && command === 'tick') {
    if (guide.currentSceneId !== input.here) throw Error('来访者已经离开。');
    if (index + 1 < (script.opening?.length || 0)) next('opening', index + 1);
    else next('invite');
  } else if (phase === 'invite' && (command === 'accept' || command === 'decline')) {
    if (guide.currentSceneId !== input.here) throw Error('来访者已经离开。');
    next(command === 'accept' ? 'lead' : 'decline');
  } else if (phase === 'lead' && command === 'tick') {
    walk(route[index], route[index + 1]);
    goTo = route[index + 1];
    if (index + 2 === route.length) next('scene');
    else next('lead', index + 1);
  } else if (phase === 'scene' && command === 'tick') {
    if (guide.currentSceneId !== destination) throw Error('带路的人已经离开。');
    if (index + 1 < script.accept.scene.length) next('scene', index + 1);
    else {
      if (script.accept.exit === 'leave') walk(destination, route.at(-2)!);
      next('reply');
    }
  } else if (phase === 'decline' && command === 'tick') {
    const path = script.decline.action === 'go' ? route : approach.slice().reverse();
    walk(path[index], path[index + 1]);
    if (index + 2 === path.length) {
      next('done');
      result = { ...result!, outcome: script.decline.outcome };
    } else next('decline', index + 1);
  } else throw Error('邀约已经推进，请按当前画面继续。');
  return { result, character: character === guide ? undefined : character, goTo };
}
