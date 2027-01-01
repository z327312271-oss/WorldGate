import { useLayoutEffect, useEffect, useRef, useState } from 'react';
import {
  invitationHistory,
  walkLines,
  readInvitationScript,
  type InvitationRun,
} from '../../../shared/characterInvitation';
import { planInvitations, type InvitationInput, type InviteCommand } from '../../lib/characterInvitation';
import { requestCharacterInvitation } from '../../lib/api';
import type { GameSettings } from '../../config/defaultSettings';
import type { WorldCharacterState } from '../../types/game';
import './InvitationStage.css';

type Props = InvitationInput & {
  advance?: (minutes: number, options: { kind: 'custom' }) => { nextMinutes: number };
  settings: GameSettings;
  saveKey: string;
  time: string;
  blocked: boolean;
  visualReady: boolean;
  portrait: (c: WorldCharacterState, mood?: string) => { src: string } | null;
  commit: (expected: InvitationRun | undefined, command: InviteCommand | InvitationRun) => void;
  reply: (run: InvitationRun) => boolean;
};
export function useInvitationStage(p: Props) {
  const run = p.worldState.characterInvitation;
  const latest = useRef(p);
  latest.current = p;
  const controller = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [arrivals, setArrivals] = useState<string[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [armed, setArmed] = useState(false);
  const [waiting, setWaiting] = useState<{ here: string; start: number; now: number; save: string } | null>(null);
  const toggleIdle = () => {
    setArmed((on) => !on);
    setError('');
  };
  const [error, setError] = useState('');
  const [speed, setSpeed] = useState(1);
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const reset = () => {
    controller.current?.abort();
    controller.current = null;
    setBusy(false);
    setError('');
    setPaused(false);
    setArmed(false);
    setWaiting(null);
  };
  useEffect(() => {
    reset();
    const check = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', check);
    return () => {
      controller.current?.abort();
      controller.current = null;
      document.removeEventListener('visibilitychange', check);
    };
  }, [p.saveKey]);
  const start = () => {
    if (controller.current || run || waiting) return;
    setArmed(false);
    setError('');
    setPaused(false);
    const now = p.worldState.runtime.totalMinutes;
    setWaiting({ here: p.here, save: p.saveKey, start: now, now });
  };
  const meet = async (p: Props) => {
    if (
      controller.current ||
      !waiting ||
      p.worldState.characterInvitation ||
      document.hidden ||
      p.blocked ||
      !p.visualReady
    )
      return;
    const { plans, brief } = planInvitations(p, p.time, (c) => !!p.portrait(c)?.src, true);
    if (!plans.length) {
      if (!p.advance || waiting.now - waiting.start >= 60) {
        setWaiting(null);
        setError('这段时间没人邀你同行。没有请求文字 AI。');
        return;
      }
      const { nextMinutes } = p.advance(10, { kind: 'custom' });
      if (nextMinutes !== waiting.now + 10) {
        setWaiting(null);
        return;
      }
      setWaiting({ ...waiting, now: nextMinutes });
      return;
    }
    setWaiting(null);
    const request = new AbortController();
    controller.current = request;
    setElapsed(0);
    setArrivals([plans[0].guide, ...(plans[0].visitor ? [plans[0].visitor] : [])]);
    setBusy(true);
    try {
      const { choice, script } = await requestCharacterInvitation(p.settings, brief, request.signal);
      if (request.signal.aborted) return;
      const plan = plans[choice];
      if (
        !plan ||
        latest.current.here !== p.here ||
        latest.current.saveKey !== p.saveKey ||
        latest.current.worldState.runtime.totalMinutes !== p.worldState.runtime.totalMinutes
      )
        throw Error('你已经离开或时间有变，这次邀约取消了。');
      const parsed = readInvitationScript(script, !!plan.host, !!plan.visitor);
      if (plan.approach.length === 1 && parsed.decline.action === 'return')
        throw Error('拒绝后的去向不成立，已停止。');
      latest.current.commit(undefined, {
        ...plan,
        script: parsed,
        id: crypto.randomUUID(),
        phase: 'opening',
        index: 0,
      });
    } catch (e) {
      if (!request.signal.aborted) setError(e instanceof Error ? e.message : '邀约生成失败');
    } finally {
      if (controller.current === request) {
        controller.current = null;
        setBusy(false);
      }
    }
  };
  useEffect(() => {
    if (!busy) return;
    const since = Date.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - since) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [busy]);
  const dispatch = (command: InviteCommand) => {
    if (command !== 'tick') setPaused(false);
    try {
      latest.current.commit(run, command);
    } catch (e) {
      latest.current.commit(run, 'stop');
      setError(e instanceof Error ? e.message : '行程中断');
    }
  };
  const expected =
    run?.phase === 'lead'
      ? run.route[run.index]
      : run?.phase === 'invite' || run?.phase === 'opening' || run?.phase === 'approach'
        ? run.route[0]
        : run?.phase === 'scene' || run?.phase === 'reply'
          ? run.route.at(-1)
          : undefined;
  const unavailable =
    !!run &&
    (!p.worldCharacters[run.guide] ||
      (!!run.host && !p.worldCharacters[run.host]) ||
      (!!run.visitor && !p.worldCharacters[run.visitor]) ||
      !run.route.every((id) => p.scenes[id]) ||
      !run.approach.every((id) => p.scenes[id]));
  const key = run ? `${run.id}:${run.phase}:${run.index}:${run.offset ?? 0}` : '';
  const history = run && !unavailable ? invitationHistory(run) : [];
  const current = history.at(-1);
  const ready = p.visualReady && !hidden && !p.blocked;
  useEffect(() => {
    if (!waiting) return;
    if (
      run ||
      waiting.save !== p.saveKey ||
      waiting.here !== p.here ||
      waiting.now !== p.worldState.runtime.totalMinutes
    ) {
      setWaiting(null);
      return;
    }
    if (!ready) return;
    const timer = window.setTimeout(() => void meet(latest.current), 650);
    return () => window.clearTimeout(timer);
  }, [waiting, ready, run, p.here, p.saveKey, p.worldState.runtime.totalMinutes]);
  const startRef = useRef(start);
  startRef.current = start;
  useEffect(() => {
    if (!armed || !ready || busy || run) return;
    let timer: number;
    const resetIdle = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!document.hidden && !latest.current.blocked && latest.current.visualReady) void startRef.current();
      }, 15000);
    };
    resetIdle();
    const events = ['pointerdown', 'wheel', 'keydown', 'touchstart'];
    events.forEach((name) => window.addEventListener(name, resetIdle, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((name) => window.removeEventListener(name, resetIdle));
    };
  }, [armed, ready, p.here, p.saveKey, busy, run]);
  useEffect(() => {
    if (!run || !ready) return;
    if (unavailable || (expected && expected !== p.here)) {
      dispatch('stop');
      setError('本次行程已结束。');
      return;
    }
    if (paused || run.phase === 'invite' || run.phase === 'done' || run.phase === 'reply') return;
    const ms =
      run.phase === 'approach'
        ? 1200
        : run.phase === 'decline' && run.index > 0
          ? 1350
          : Math.max(run.phase === 'lead' ? 3900 : 2700, (current?.text.length || 0) * 136);
    const timer = window.setTimeout(() => {
      if (!document.hidden && !latest.current.blocked) dispatch('tick');
    }, ms / speed);
    return () => window.clearTimeout(timer);
  }, [key, paused, speed, ready, p.here, unavailable]);
  useEffect(() => {
    if (run?.phase !== 'reply' || !ready || unavailable || expected !== p.here) return;
    if (p.reply(run)) dispatch('finish');
    else {
      dispatch('stop');
      setError('对方已离开。');
    }
  }, [key, ready, unavailable, p.here]);
  const active = !!run || busy || !!waiting;
  const visible = !p.blocked && !unavailable && (active || !!error) && run?.phase !== 'reply';
  const traveling = run?.phase === 'lead';
  const invited = run?.phase === 'invite';
  const away = run?.phase === 'decline' && run.index > 0;
  const done = run?.phase === 'done';
  const guide = run && p.worldCharacters[run.guide];
  const stageIds =
    visible && busy
      ? arrivals.filter((id) => p.worldCharacters[id]?.currentSceneId === p.here)
      : visible && run && guide && !away && !done && run.phase !== 'approach'
        ? [
            run.guide,
            ...(run.visitor && (run.phase === 'opening' || run.phase === 'invite') ? [run.visitor] : []),
            ...(run.host && run.phase === 'scene' ? [run.host] : []),
          ].filter((id) => p.worldCharacters[id]?.currentSceneId === p.here)
        : [];
  const speaker = busy ? stageIds[0] : run?.[current?.actor ?? 'guide'];
  const linesAtStop = run ? walkLines(run) : [];
  const moveNext = traveling && (run.offset ?? 0) + 1 >= linesAtStop.length;
  const cue = waiting
    ? `在这里等一会儿 · ${waiting.now - waiting.start} / 60 分钟`
    : busy
      ? `${stageIds.map((id) => p.worldCharacters[id].name).join('、') || '有人'}在你面前停下脚步…${elapsed ? ` 已等待 ${elapsed} 秒` : ''}`
      : error
        ? error
        : run?.phase === 'approach'
          ? '有人在来找你的路上'
          : invited
            ? `${guide?.name}邀请你同行`
            : traveling
              ? `跟着${guide?.name} · 前往${p.scenes[run.route[run.index + 1]]?.title}`
              : done
                ? run?.outcome
                : away
                  ? `${guide?.name}已经出发`
                  : '';
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = body.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [key, visible, cue]);
  const blocks: Array<{ name: string; lines: typeof history }> = [];
  history.forEach((line, i) => {
    const name = p.worldCharacters[run![line.actor]!].name;
    if (!i || blocks.at(-1)?.name !== name || i === (run?.script.opening?.length || 0) + 1)
      blocks.push({ name, lines: [] });
    blocks.at(-1)!.lines.push(line);
  });
  const panel = visible ? (
    <>
      <div className="wg-focus-avg-header wg-curtain-header">
        <div className="wg-curtain-speaker-tabs">
          {stageIds.length ? (
            stageIds.map((id) => (
              <span key={id} className={`wg-curtain-speaker-tab ${id === speaker ? 'is-target' : ''}`}>
                {p.worldCharacters[id].name}
              </span>
            ))
          ) : (
            <span className="wg-curtain-speaker-tab is-target">
              {done ? '后来' : guide && away ? guide.name : '邀约'}
            </span>
          )}
        </div>
        {run && !invited && !done && (
          <div className="wg-curtain-actions">
            <button className="wg-curtain-text-action" onClick={() => setPaused((b) => !b)}>
              {paused ? '继续' : '暂停'}
            </button>
            <button
              className="wg-curtain-text-action"
              aria-label={`调整速度，当前${speed}倍`}
              onClick={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 0.5 : 1))}
            >
              {speed}×
            </button>
          </div>
        )}
      </div>
      <div
        ref={body}
        className="wg-focus-avg-body stream-scroll min-h-0 flex-1 overflow-y-auto"
        onWheel={(e) => e.stopPropagation()}
      >
        <div className="wg-dialogue-stream" aria-live="polite" aria-relevant="additions">
          {blocks.map(({ name, lines }, i) => (
            <div className="wg-turn-group" key={i} data-beat-role="stage">
              <div className="wg-turn-speaker-head">
                <span className="wg-speaker-name">{name}：</span>
              </div>
              <div className="wg-turn-lines">
                {lines.map((line, j) =>
                  line.kind === 'action' ? (
                    <div key={j} className="wg-beat-action">
                      {line.text}
                    </div>
                  ) : (
                    <div key={j} className={`wg-beat-speech ${line === current ? 'is-latest' : ''}`}>
                      「{line.text.replace(/^(?:「(.*)」|『(.*)』|“(.*)”)$/s, '$1$2$3')}」
                    </div>
                  ),
                )}
              </div>
            </div>
          ))}
          {done && <div className="wg-dialogue-scene-cue">后来</div>}
          {cue && <div className={done ? 'wg-beat-speech' : 'wg-dialogue-scene-cue'}>{cue}</div>}
        </div>
      </div>
      <div className="wg-focus-avg-footer shrink-0">
        <div className="wg-focus-input-shell invitation-controls" data-phase={run?.phase || 'waiting'}>
          {invited ? (
            <>
              <button onClick={() => dispatch('accept')}>一起去</button>
              <button onClick={() => dispatch('decline')}>这次不去</button>
            </>
          ) : error || busy || waiting ? (
            <button onClick={reset}>{busy || waiting ? '取消' : '知道了'}</button>
          ) : done ? (
            <button onClick={() => dispatch('finish')}>知道了</button>
          ) : (
            <>
              <button disabled={!ready} onClick={() => dispatch('tick')}>
                {moveNext ? '下一处' : away || run?.phase === 'approach' ? '继续一步' : '下一句'}
              </button>
              <button onClick={() => dispatch('stop')}>{traveling ? '不跟了' : '结束'}</button>
            </>
          )}
        </div>
      </div>
    </>
  ) : null;
  return {
    active,
    start,
    armed,
    toggleIdle,
    panel,
    stageIds,
    speaker,
    current,
    dialogue: stageIds.length > 0 && !traveling,
    key,
    history,
  };
}
