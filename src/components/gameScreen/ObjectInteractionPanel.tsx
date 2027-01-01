import { gameplayBasePortrait } from "../../lib/displayRepairs";
import { useEffect, useMemo, useRef, useState } from "react";
import { Send, X } from "lucide-react";
import type { DialogueTurn, Scenario, SceneHotspot, WorldCharacterState } from "../../types/game";
import type { GameSettings } from "../../config/defaultSettings";
import { buildScenarioProfileFromCharacterDossier } from "../../lib/characterDossiers";
import {
  getSelectedScenarioCharacterReference,
  isFollowingPlayer,
  isStaleOrBrokenFollowPortrait,
} from "../../lib/worldCharacters";
import {
  resolveDefaultObjectInteractionCharacterId,
  shouldAutoSubmitObjectInteraction,
} from "../../lib/objectInteractionEntry";
import { interactionCgErrorMessage } from "../../../shared/interactionCg";

export function ObjectInteractionPanel({ hotspot, scenario, characters, presentIds, settings, busy,
  initialInput, preferredCharacterId, autoSubmit, onSend, onDraw, onClose }: {
  key?: string; hotspot: SceneHotspot; scenario: Scenario; characters: Record<string, WorldCharacterState>;
  presentIds: string[]; settings: GameSettings; busy: boolean; initialInput?: string;
  preferredCharacterId?: string; autoSubmit?: boolean;
  onSend: (text: string, characterId?: string) => Promise<DialogueTurn | null>;
  onDraw: (turn: DialogueTurn) => Promise<void>; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const autoSubmittedRef = useRef(false);
  const sendingRef = useRef(false);
  const [input, setInput] = useState(initialInput || "");
  const presentCharacters = useMemo(
    () =>
      presentIds
        .filter((id) => Boolean(characters[id]))
        .map((id) => characters[id])
        .sort(
          (a, b) =>
            Number(isFollowingPlayer(b)) - Number(isFollowingPlayer(a)) ||
            (a.followRestore?.followedAt ?? 0) - (b.followRestore?.followedAt ?? 0),
        ),
    [characters, presentIds],
  );
  const [selected, setSelected] = useState(() =>
    resolveDefaultObjectInteractionCharacterId({
      preferredCharacterId,
      presentIds,
      characters,
    }),
  );
  const [sending, setSending] = useState(false);
  const [sendingSeconds, setSendingSeconds] = useState(0);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const profiles = useMemo(() => Object.fromEntries(Object.entries(characters).map(([id, character]) => [id,
    buildScenarioProfileFromCharacterDossier({ character, baseProfile: scenario.characterProfiles?.find(p =>
      p.id === character.profileId || p.id === id || p.name === character.name) }),
  ])), [characters, scenario.characterProfiles]);
  const history = hotspot.dialogueHistory || [];
  const portraitImage = (id: string, variantId?: string) => {
    const profile = profiles[id];
    const character = characters[id];
    const base = gameplayBasePortrait(profile, character);
    if (base) return base.cutoutImage || base.image;
    const variant = profile?.portraitVariants?.find(p => p.id === variantId);
    const selectedRef = getSelectedScenarioCharacterReference(profile, character);
    const validFollowSrc =
      character &&
      isFollowingPlayer(character) &&
      !isStaleOrBrokenFollowPortrait(character.followPortrait, profile, character)
        ? character.followPortrait?.src
        : undefined;
    return (
      validFollowSrc ||
      variant?.cutoutImage ||
      variant?.image ||
      selectedRef?.cutoutImage ||
      selectedRef?.image
    );
  };
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => { if (selected && !presentIds.includes(selected)) setSelected(""); }, [presentIds, selected]);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [history.length, sending]);
  useEffect(() => {
    if (!sending) {
      setSendingSeconds(0);
      return;
    }
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setSendingSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [sending]);
  useEffect(() => {
    if (!autoSubmit || autoSubmittedRef.current || sending || busy) return;
    if (history.length > 0) return;
    const text = (initialInput || "").trim();
    if (!shouldAutoSubmitObjectInteraction(text)) return;
    autoSubmittedRef.current = true;
    void submitText(text);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function submitText(rawText: string) {
    const text = rawText.trim();
    if (!text || sendingRef.current || sending || busy) return;
    sendingRef.current = true;
    setSending(true); setError("");
    try {
      const turn = await onSend(text, selected || undefined);
      if (!turn) throw new Error("这次互动没能完成，请重试。");
      setInput("");
    } catch (e) { setError(e instanceof Error ? e.message : "互动失败，请重试。"); }
    finally { sendingRef.current = false; setSending(false); }
  }
  async function submit() {
    await submitText(input);
  }
  const selectedCharacter = selected ? characters[selected] : undefined;
  const otherPresentNames = presentCharacters
    .filter((ch) => ch.id !== selected)
    .map((ch) => ch.name);
  return <dialog ref={dialog} onCancel={e => { e.preventDefault(); if (expanded) setExpanded(null); else onClose(); }}
    className="m-auto w-[min(860px,96vw)] max-h-[92dvh] overflow-hidden rounded-[20px] border border-white/12 bg-[#0b0d12]/95 p-0 text-[#f4efe6] shadow-[0_28px_80px_rgba(0,0,0,0.72)] backdrop-blur-xl backdrop:bg-black/72"
    aria-label={`${hotspot.entityName || hotspot.label}互动`}
    data-testid="object-interaction-panel">
    <div className="flex max-h-[92dvh] flex-col">
      <header className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3.5">
        <h2 className="truncate text-[16px] font-semibold text-[#f4efe6]">{hotspot.entityName || hotspot.label}</h2>
        <button type="button" onClick={onClose}
          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/65 transition hover:border-border-gold/45 hover:bg-border-gold/10 hover:text-border-gold"
          title="返回全景" aria-label="返回全景">
          <X className="h-4 w-4" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4" aria-live="polite">
        {!history.length && !sending && (
          <p className="py-8 text-center text-[13px] text-[#d6cec0]/48">
            {selectedCharacter
              ? `想对眼前的${hotspot.entityName || hotspot.label}做些什么？${selectedCharacter.name}就在身旁。`
              : "你想对眼前的东西做些什么？"}
          </p>
        )}
        {history.map(turn => <article key={turn.id} className="mb-5">
          {turn.role === "player" ? (
            <div className="wg-dialogue-player-turn">
              <span className="wg-dialogue-player-label">你</span>
              <div className="wg-dialogue-player-bubble">{turn.text}</div>
            </div>
          ) : <>
            {turn.interactionCg?.imageUrl && <button type="button" className="mb-4 block w-full overflow-hidden rounded-xl border border-white/10 bg-black/30" onClick={() => setExpanded(turn.interactionCg!.imageUrl!)} aria-label="放大互动插图">
              <img src={turn.interactionCg.imageUrl} alt="这一幕" className="max-h-[50vh] w-full object-contain" />
            </button>}
            <div className="flex items-start gap-4">
              {turn.speakerId && portraitImage(turn.speakerId, turn.portraitVariantId) && <img
                src={portraitImage(turn.speakerId, turn.portraitVariantId)} alt={turn.speakerName || "人物表情"}
                className="h-36 w-24 shrink-0 rounded-xl bg-black/25 object-contain object-bottom" />}
              <div className="min-w-0 flex-1">
                <div className="mb-1.5 text-[12.5px] font-semibold text-[#e8c77a]">{turn.speakerName || "眼前所见"}</div>
                <p className="whitespace-pre-wrap rounded-[4px_12px_12px_12px] border border-white/[0.07] bg-white/[0.035] px-3.5 py-2.5 text-[14.5px] leading-[1.78] text-[#f4efe6]">{turn.text}</p>
              </div>
            </div>
            {turn.interactionCg && settings.interactionCgMode !== "off" && !turn.interactionCg.imageUrl && <div className="mt-3 flex flex-wrap items-center gap-2">
              {turn.interactionCg.status === "generating" ? (
                <div className="inline-flex items-center gap-2 rounded-full border border-border-gold/30 bg-border-gold/[0.08] px-3.5 py-1.5 text-xs text-border-gold" data-testid="interaction-cg-generating">
                  <span className="wg-thinking-dots scale-75" aria-hidden="true"><span /><span /><span /></span>
                  <span>正在绘制这一幕插图…</span>
                  <button type="button" onClick={() => void onDraw(turn)} className="ml-1 text-[11px] text-white/55 underline decoration-white/25 underline-offset-2 hover:text-white/85">重试</button>
                </div>
              ) : (
                <button type="button" onClick={() => void onDraw(turn)} data-testid="interaction-cg-draw-button" className="rounded-full border border-border-gold/35 bg-border-gold/10 px-3.5 py-1.5 text-xs text-border-gold transition hover:border-border-gold/65 hover:bg-border-gold/18">
                  {turn.interactionCg.status === "failed" ? "这一幕没画出来，点这里再试" : "画出这一幕插图"}
                </button>
              )}
              {turn.interactionCg.status === "failed" && <p className="mt-1 w-full text-xs text-white/45">{interactionCgErrorMessage(turn.interactionCg.error)}</p>}
            </div>}
          </>}
        </article>)}
        {sending && (
          <div className="wg-thinking-card mb-2" data-testid="object-interaction-thinking">
            <div className="wg-thinking-dots" aria-hidden="true">
              <span /><span /><span />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-medium text-[#e8c77a]">
                  {selectedCharacter ? `${selectedCharacter.name}正在看你的动作…` : "正在观察眼前变化…"}
                </span>
                {sendingSeconds >= 3 && (
                  <span className="font-mono text-[10.5px] text-white/42">{sendingSeconds}s</span>
                )}
              </div>
              {otherPresentNames.length > 0 && (
                <div className="text-[11px] text-[#d6cec0]/48">同场：{otherPresentNames.join("、")}</div>
              )}
            </div>
          </div>
        )}
        <div ref={end} />
      </div>
      <form onSubmit={e => { e.preventDefault(); void submit(); }} className="border-t border-white/[0.08] bg-black/30 p-4">
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] text-[#d6cec0]/48">谁在旁边</span>
          <button type="button" aria-pressed={!selected} disabled={sending || busy} onClick={() => setSelected("")}
            className={`rounded-full border px-3 py-1 text-[11.5px] transition ${!selected ? "border-border-gold/62 bg-border-gold/15 font-medium text-border-gold" : "border-white/10 bg-white/[0.03] text-[#e8e0d2]/65 hover:border-border-gold/35 hover:text-[#f4efe6]"}`}>
            独自查看
          </button>
          {presentCharacters.map(ch => {
            const isSel = selected === ch.id;
            const following = isFollowingPlayer(ch);
            const img = portraitImage(ch.id);
            return (
              <button key={ch.id} type="button" aria-pressed={isSel} disabled={sending || busy} onClick={() => setSelected(ch.id)}
                data-following={following ? "true" : undefined}
                className={`inline-flex items-center gap-1.5 rounded-full border py-0.5 pl-1 pr-2.5 text-[11.5px] transition ${isSel ? "border-border-gold/62 bg-border-gold/15 font-medium text-border-gold" : "border-white/10 bg-white/[0.03] text-[#e8e0d2]/75 hover:border-border-gold/35 hover:text-[#f4efe6]"}`}>
                <span className="wg-addressee-chip-ava">
                  {img ? <img src={img} alt="" /> : <span className="text-[10px] text-border-gold">{ch.name.slice(0, 1)}</span>}
                </span>
                <span>{ch.name}</span>
                {following && <span className="rounded-full bg-border-gold/20 px-1.5 py-0.2 text-[9.5px] text-border-gold">同行</span>}
              </button>
            );
          })}
          {!presentCharacters.length && <span className="text-xs text-white/40">此处暂无在场角色</span>}
        </div>
        <div className="flex items-end gap-2 rounded-[14px] border border-white/12 bg-black/50 p-2 pl-3.5 focus-within:border-border-gold/50">
          <textarea value={input} onChange={e => setInput(e.target.value)} rows={2}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); } }}
            placeholder={selectedCharacter ? `当着${selectedCharacter.name}的面做些什么，或问问她…` : "想做什么，或仔细看看什么…"}
            aria-label="对物品的动作" disabled={sending || busy}
            className="min-w-0 flex-1 resize-none bg-transparent py-0.5 text-[13.5px] leading-relaxed text-[#f4efe6] outline-none placeholder:text-[#e8e0d2]/48 disabled:opacity-50" />
          <button type="submit" disabled={sending || busy || !input.trim()}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#e8c77a] px-3.5 text-[12.5px] font-semibold text-[#14110b] transition hover:bg-[#f2d58b] disabled:cursor-not-allowed disabled:opacity-40">
            <Send className="h-3.5 w-3.5" />
            {sending ? "回应中…" : "行动"}
          </button>
        </div>
        {error && <p role="alert" className="mt-2 text-xs text-red-300">{error}</p>}
      </form>
    </div>
    {expanded && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-3" role="dialog" aria-label="互动插图大图">
      <img src={expanded} alt="互动插图大图" className="max-h-full max-w-full object-contain" />
      <button type="button" autoFocus onClick={() => setExpanded(null)} className="absolute right-4 top-4 rounded-lg bg-black/70 px-4 py-3 text-sm text-white hover:bg-black/90">关闭大图</button>
    </div>}
  </dialog>;
}
