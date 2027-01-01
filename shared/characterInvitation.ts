// A script selects a pre-checked itinerary. It never supplies scene IDs or runnable code.
export type InvitationBeat = {
  actor: 'guide' | 'host' | 'visitor';
  kind: 'action' | 'speech';
  text: string;
  mood: string;
};
export interface InvitationScript {
  // Old saves have only the single invitation, departure and midpoint lines.
  opening?: InvitationBeat[];
  invite: string;
  accept: {
    action: 'lead';
    departure: string;
    onRoad: string;
    stops?: InvitationBeat[][];
    scene: InvitationBeat[];
    exit: 'stay' | 'leave';
    reply: InvitationBeat;
  };
  decline: { action: 'go' | 'return'; farewell: string; reaction?: InvitationBeat[]; outcome: string };
}
export type Itinerary = { visitor?: string; guide: string; host?: string; approach: string[]; route: string[] };
export type InvitationPhase = 'approach' | 'opening' | 'invite' | 'lead' | 'scene' | 'reply' | 'decline' | 'done';
export interface InvitationRun extends Itinerary {
  id: string;
  script: InvitationScript;
  phase: InvitationPhase;
  index: number;
  offset?: number;
  outcome?: string;
}
export type InvitationBrief = {
  world: string;
  time: string;
  context?: string;
  recent?: string[];
  playerIdentity?: string;
  openingPremise?: string;
  dialogueStyle?: string;
  meeting?: { purpose: string; visitor?: string; present: string[]; surroundings?: string[] };
  choices: Array<{
    choice: number;
    guide: string;
    host?: string;
    from: string;
    route: string[];
    surroundings?: string[];
  }>;
};
function text(value: unknown, limit = 180) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit || /\[\[|```|<script/i.test(value))
    throw Error('邀约文本缺失或太长');
  return value.trim();
}
function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T {
  if (!allowed.some((x) => x === value)) throw Error('邀约动作不在可用范围内');
  return value as T;
}
export function readInvitationScript(value: unknown, hasHost: boolean, hasVisitor = false): InvitationScript {
  const v = value as InvitationScript;
  const a = v?.accept,
    d = v?.decline;
  if (!a || !d || !Array.isArray(a.scene) || a.scene.length < 2 || a.scene.length > 26)
    throw Error('缺少完整的邀约分支');
  const beat = (line: InvitationBeat): InvitationBeat => ({
    actor: oneOf(line?.actor, hasHost ? ['guide', 'host'] : ['guide']),
    kind: oneOf(line?.kind, ['speech', 'action']),
    text: text(line?.text),
    mood: typeof line.mood === 'string' ? line.mood.slice(0, 12) : '',
  });
  const solo = (line: InvitationBeat) => {
    const parsed = beat(line);
    if (parsed.actor !== 'guide') throw Error('目的地角色不能提前出现');
    return parsed;
  };
  const list = (lines: InvitationBeat[], max: number) => {
    if (!Array.isArray(lines) || !lines.length || lines.length > max) throw Error('邀约片段数不正确');
    return lines.map(solo);
  };
  const opening = v.opening?.map((line) =>
    line.actor === 'visitor' && hasVisitor
      ? { ...beat({ ...line, actor: 'guide' }), actor: 'visitor' as const }
      : solo(line),
  );
  if (opening && (opening.length > 10 || !opening.some((line) => line.actor === 'guide')))
    throw Error('开场缺少邀约人');
  const reply = beat(a.reply);
  const exit = oneOf(a.exit, hasHost ? (['stay', 'leave'] as const) : (['stay'] as const));
  if (reply.kind !== 'speech' || (exit === 'leave' && reply.actor !== 'host')) throw Error('接话角色已离开');
  return {
    ...(opening ? { opening } : {}),
    invite: text(v.invite),
    accept: {
      action: oneOf(a.action, ['lead']),
      departure: text(a.departure),
      onRoad: text(a.onRoad),
      ...(a.stops ? { stops: a.stops.map((lines) => (lines.length === 0 ? [] : list(lines, 12))) } : {}),
      scene: a.scene.map(beat),
      exit,
      reply,
    },
    decline: {
      action: oneOf(d.action, ['go', 'return']),
      farewell: text(d.farewell),
      ...(d.reaction ? { reaction: list(d.reaction, 5) } : {}),
      outcome: text(d.outcome, 100),
    },
  };
}
export function restoreInvitation(value: unknown): InvitationRun | undefined {
  if (!value) return;
  try {
    const v = value as InvitationRun;
    const path = (list: string[]) => {
      if (!Array.isArray(list) || list.length < 1 || list.length > 10 || new Set(list).size !== list.length)
        throw Error('路线无效');
      return list.map((x) => text(x, 512));
    };
    const approach = path(v.approach),
      route = path(v.route);
    if (approach.at(-1) !== route[0] || route.length < 3 || v.guide === v.host) return;
    const phase: InvitationPhase = oneOf(v.phase, [
      'approach',
      'opening',
      'invite',
      'lead',
      'scene',
      'reply',
      'decline',
      'done',
    ]);
    if (v.visitor && (v.visitor === v.guide || v.visitor === v.host)) return;
    const script = readInvitationScript(v.script, Boolean(v.host), Boolean(v.visitor));
    if (approach.length === 1 && (phase === 'approach' || script.decline.action === 'return')) return;
    if (script.accept.stops && script.accept.stops.length !== route.length - 2) return;
    const length =
      phase === 'opening'
        ? script.opening?.length || 0
        : phase === 'approach' || (phase === 'decline' && script.decline.action === 'return')
          ? approach.length
          : phase === 'scene'
            ? script.accept.scene.length
            : phase === 'lead' || phase === 'decline'
              ? route.length
              : 1;
    const walking = phase === 'approach' || phase === 'lead' || phase === 'decline';
    if (!Number.isInteger(v.index) || v.index < 0 || v.index >= length - Number(walking)) return;
    const offset = v.offset ?? 0;
    if (
      !Number.isInteger(offset) ||
      offset < 0 ||
      offset >= Math.max(1, walkLines({ ...v, script, route }).length)
    )
      return;
    return {
      ...(offset ? { offset } : {}),
      id: text(v.id, 128),
      ...(v.visitor ? { visitor: text(v.visitor, 512) } : {}),
      guide: text(v.guide, 512),
      host: v.host ? text(v.host, 512) : undefined,
      approach,
      route,
      script,
      phase,
      index: v.index,
      ...(phase === 'done' ? { outcome: script.decline.outcome } : {}),
    };
  } catch {
    return;
  }
}

// Compact model format keeps the entire branching script inside one text request.
// Each tuple is decoded here, never interpreted as code or a navigation command.
export function decodeInvitation(
  raw: Record<string, any>,
  hasHost: boolean,
  intermediateCount: number,
  hasVisitor = false,
) {
  const group = (input: unknown, min: number, max: number): InvitationBeat[] => {
    if (!Array.isArray(input) || input.length < min || input.length > max) throw Error('演出阶段不完整');
    return input.map((row) => {
      if (!Array.isArray(row) || (row.length !== 4 && row.length !== 3)) throw Error('演出格式错误');
      return {
        actor: oneOf(row[0], ['guide', 'host', 'visitor'] as const),
        kind: oneOf(row[1], ['action', 'speech'] as const),
        text: text(row[2]),
        mood: typeof row[3] === 'string' ? row[3] : '',
      };
    });
  };
  if (
    !Number.isInteger(intermediateCount) ||
    intermediateCount < 1 ||
    intermediateCount > 8 ||
    !Array.isArray(raw.road)
  )
    throw Error('途中路线无效');
  // Preserve authored station boundaries. Legacy flat lists still use the original distribution.
  const grouped = raw.road.every((row: unknown) => Array.isArray(row) && Array.isArray(row[0]));
  const rows = raw.road.flatMap((row: unknown) => (Array.isArray(row) && Array.isArray(row[0]) ? row : [row]));
  const road = group(rows, 2, 12);
  const stops = grouped && raw.road.length === intermediateCount
    ? raw.road.map((stop: unknown) => group(stop, 1, 12))
    : Array.from({ length: intermediateCount }, (_, i) =>
        road.slice(
          Math.ceil((i * road.length) / intermediateCount),
          Math.ceil(((i + 1) * road.length) / intermediateCount),
        ),
      );
  const scene = raw.scene === undefined
    ? [...group(raw.arrival, 2, 7), ...group(raw.development, 4, 11), ...group(raw.turn, 3, 8)]
    : group(raw.scene, 6, 26);
  if (!scene.some((b) => b.kind === 'action') || (hasHost && !scene.some((b) => b.actor === 'host')))
    throw Error('缺少现场互动');
  return readInvitationScript(
    {
      opening: group(raw.opening, 1, 10),
      invite: raw.invite,
      accept: {
        action: raw.action,
        departure: raw.departure,
        onRoad: stops[0][0].text,
        stops,
        scene,
        exit: raw.exit,
        reply: group(Array.isArray(raw.reply?.[0]) ? raw.reply : [raw.reply], 1, 1)[0],
      },
      decline: {
        action: raw.decline?.action,
        farewell: raw.decline?.farewell,
        reaction: group(raw.decline?.reaction, 1, 5),
        outcome: raw.decline?.outcome,
      },
    },
    hasHost,
    hasVisitor,
  );
}
const say = (text: string): InvitationBeat => ({ actor: 'guide', kind: 'speech', text, mood: '' });
export function walkLines(run: InvitationRun): InvitationBeat[] {
  const {
    script: { accept: a, decline: d },
    phase,
    index,
    route,
  } = run;
  if (phase === 'decline') return index === 0 ? [...(d.reaction || []), say(d.farewell)] : [];
  if (phase !== 'lead') return [];
  if (index === 0) return [say(a.departure)];
  return a.stops?.[index - 1] ?? (index === Math.floor((route.length - 1) / 2) ? [say(a.onRoad)] : []);
}
// The same timeline drives live reading, reloading mid-scene and the eventual chat history.
export function invitationHistory(run: InvitationRun): InvitationBeat[] {
  const { script, phase, index, route, offset = 0 } = run;
  if (phase === 'approach') return [];
  const opening = script.opening || [];
  if (phase === 'opening') return opening.slice(0, index + 1);
  const out = [...opening, say(script.invite)];
  if (phase === 'invite') return out;
  if (phase === 'decline' || phase === 'done') {
    const lines = walkLines({ ...run, phase: 'decline', index: 0 });
    return out.concat(phase === 'decline' && !index ? lines.slice(0, offset + 1) : lines);
  }
  for (let i = 0; i < route.length - 1; i++) {
    const lines = walkLines({ ...run, phase: 'lead', index: i });
    if (phase === 'lead' && index === i) return out.concat(lines.slice(0, offset + 1));
    out.push(...lines);
  }
  if (phase === 'scene') return out.concat(script.accept.scene.slice(0, index + 1));
  return out.concat(script.accept.scene, script.accept.reply);
}
