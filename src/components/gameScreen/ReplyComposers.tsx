import { useLayoutEffect, useRef, type Ref } from "react";
import { RefreshCcw, Send } from "lucide-react";
import { useReplyText, type ReplyDraft } from "./replyDraft";

type ComposerProps = { draft: ReplyDraft; onSubmit: () => void };

export function SceneReplyComposer({ draft, options, disabled, generating, plain, placeholder, hasPendingAttachment, onSubmit, onClose }:
  ComposerProps & { options?: string[]; disabled: boolean; generating: boolean; plain: boolean; placeholder: string; hasPendingAttachment?: boolean; onClose: () => void }) {
  const sceneEventInput = useReplyText(draft);
  const input = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const target = input.current;
    if (!target) return;
    target.style.height = "auto";
    if (sceneEventInput) target.style.height = `${Math.min(88, target.scrollHeight)}px`;
  }, [sceneEventInput]);
  return (
    <>
      {!disabled && !generating && !sceneEventInput && !!options?.length && (
        <div role="group" aria-label="自动选项" data-testid="stage-suggested-actions"
          className="mb-2 grid max-h-[min(25vh,10rem)] gap-1 overflow-y-auto overscroll-contain">
          {options.map((text, index) => (
            <button key={text} type="button" data-testid="stage-suggested-action-chip"
              className="flex items-baseline gap-2 rounded border border-[#e1c48e]/20 bg-[#e1c48e]/[0.04] px-2.5 py-1 text-left text-[12.5px] leading-5 text-[#f3ede2]/90 transition hover:border-[#e1c48e]/50 hover:bg-[#e1c48e]/10 focus-visible:border-[#e1c48e]"
              onClick={(event) => {
                event.stopPropagation();
                if (draft.read()) return;
                draft.set(text);
                input.current?.focus();
              }}
            >
              <span aria-hidden="true" className="text-[11px] tabular-nums text-[#e1c48e]/75">{index + 1}</span>
              <span className="break-words">{text}</span>
            </button>
          ))}
        </div>
      )}
      <div
        data-scene-event-composer="true"
        className="wg-focus-input-shell flex items-end gap-2"
      >
        <textarea
          ref={input}
          rows={1}
          value={sceneEventInput}
          onChange={(event) => draft.set(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              onSubmit();
            }
            if (event.key === "Escape") {
              onClose();
            }
          }}
          disabled={disabled}
          placeholder={placeholder}
          className="wg-focus-dialogue-input max-h-[88px] min-w-0 flex-1 resize-none bg-transparent py-0.5 text-[#f4efe6] outline-none placeholder:text-[#e8e0d2]/52 disabled:opacity-50"
          data-testid="scene-event-reply-input"
        />
        <button
          type="button"
          onClick={onSubmit}
          disabled={disabled || (!sceneEventInput.trim() && !hasPendingAttachment)}
          className="wg-focus-send inline-flex shrink-0 items-center justify-center transition disabled:cursor-not-allowed"
          title={plain ? "发送" : "发送事件回应"}
          data-testid="scene-event-reply-send"
        >
          {generating ? (
            <RefreshCcw className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <span>发送</span>
          )}
        </button>
      </div>
    </>
  );
}

export function DialogueComposer({ draft, inputRef, background, disabled, onSubmit, onClose }:
  ComposerProps & { inputRef: Ref<HTMLInputElement>; background: string; disabled: boolean; onClose: () => void }) {
  const dialogueInput = useReplyText(draft);
  return (
    <div
      className="wg-dialogue-input-shell mt-3 flex items-center gap-2 rounded-[5px] border border-border-gold/12 px-2 py-1.5"
      style={{ backgroundColor: background }}
    >
      <input
        ref={inputRef}
        value={dialogueInput}
        onChange={(event) => draft.set(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
          if (event.key === "Enter") {
            event.preventDefault();
            onSubmit();
          }
          if (event.key === "Escape") {
            onClose();
          }
        }}
        disabled={disabled}
        placeholder="输入回应..."
        className="wg-dialogue-input min-w-0 flex-1 bg-transparent px-1 text-[12px] leading-5 text-stone-100/84 outline-none placeholder:text-stone-200/32 disabled:opacity-50"
      />
      <button
        type="button"
        onClick={onSubmit}
        disabled={disabled}
        className="wg-dialogue-send inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[3px] border border-border-gold/18 bg-border-gold/9 text-border-gold/78 transition-colors hover:border-border-gold/32 hover:bg-border-gold/16 hover:text-yellow-100 disabled:border-white/8 disabled:bg-white/5 disabled:text-white/22"
        title="发送互动"
      >
        <Send className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
