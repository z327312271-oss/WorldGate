import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, X } from "lucide-react";
import { STORY_PREFERENCE_LIMIT, storyPreference, type DailyWorldEvent } from "../../shared/dailyChronicle";

export function preferenceLabel(value: string) {
  return !value.trim() ? "顺其自然" : "自定义";
}

export function StoryPreferenceField({ value, change, local = false }: {
  value: string; change: (value: string) => void; local?: boolean;
}) {
  return <div className="space-y-2" data-testid="story-preference-field">
    <textarea rows={4} maxLength={STORY_PREFERENCE_LIMIT} value={value} onChange={e => change(e.target.value)}
      aria-label={local ? "这件事的剧情偏好" : "本局剧情偏好"}
      placeholder={local ? "留空跟随本局，自由写下你希望这件事怎么发展。" : "留空，按世界设定和人物性格自然发展；也可自由写下你想偏重的方向。"}
      className="block w-full resize-y rounded-md border border-white/15 bg-black/20 px-3 py-2.5 text-[14px] leading-relaxed text-[#fbf6ec] outline-none placeholder:text-white/40 focus:border-[#e4c37b]/60" />
    {value.trim() && (
      <div className="flex justify-end">
        <button type="button" onClick={() => change("")}
          className="text-xs text-white/55 transition-colors hover:text-[#ffe4a8]">
          {local ? "清空（跟随本局）" : "清空（恢复顺其自然）"}
        </button>
      </div>
    )}
  </div>;
}

interface Props {
  value: string;
  event?: DailyWorldEvent;
  opening?: boolean;
  disabled?: boolean;
  onSave: (value: string, event?: { id: string; text: string }) => void;
}

export function StoryPreferenceButton(props: Props) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" disabled={props.disabled} aria-haspopup="dialog" aria-expanded={open}
      onClick={e => { e.stopPropagation(); setOpen(true); }}
      className={`inline-flex items-center gap-1 rounded py-1 transition-colors hover:text-[#e4c37b] disabled:opacity-50 ${props.opening ? "text-[13px] text-[#f3ede2]/70" : "px-1.5 text-[11.5px] text-[#d8d0c2]/70"}`}>
      剧情偏好：{props.event?.storyPreference ? "仅此事件" : preferenceLabel(props.value)}<ChevronRight size={13} />
    </button>
    {open && createPortal(<PreferenceDialog {...props} key={props.event?.id || "save"} close={() => setOpen(false)} />, document.body)}
  </>;
}

function PreferenceDialog({ value, event, opening, close, onSave }: Props & { key?: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [general, setGeneral] = useState(value);
  const [specific, setSpecific] = useState(event?.storyPreference || "");
  const [local, setLocal] = useState(!!event?.storyPreference);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.isComposing) { e.stopImmediatePropagation(); e.preventDefault(); close(); }
    };
    window.addEventListener("keydown", escape, true);
    return () => { window.removeEventListener("keydown", escape, true); el.close(); };
  }, []);
  return <dialog ref={dialog} aria-label="剧情偏好" onCancel={close}
    onPointerDown={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}
    onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget) close(); }}
    className="m-auto max-h-[88dvh] w-[min(440px,92vw)] overflow-auto rounded-xl border border-[#d5b474]/30 bg-[#0b0d12] p-0 text-left text-[#fbf6ec] shadow-2xl backdrop:bg-black/55">
    <div className="space-y-4 p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-serif text-lg">剧情偏好</h2>
        <button type="button" aria-label="关闭剧情偏好" onClick={close} className="p-1 text-white/60 hover:text-white"><X size={17} /></button>
      </div>
      {event && <div className="flex flex-wrap gap-2 text-sm">
        {[false, true].map(one => <button key={String(one)} type="button" aria-pressed={local === one} onClick={() => setLocal(one)}
          className="break-all border-b border-transparent pb-1 text-white/60 aria-pressed:border-[#e4c37b] aria-pressed:text-[#e4c37b]">
          {one ? `仅这件事 · ${event.title}` : "本次旅程"}
        </button>)}
      </div>}
      <StoryPreferenceField value={local ? specific : general} change={local ? setSpecific : setGeneral} local={local} />
      <p className="text-xs leading-relaxed text-[#d8d0c2]/65">{local ? "只影响这件事接下来的互动和后续。" : "只影响本局，不改世界卡和人设。"} 这不是你说出口的话，也不保证结果。</p>
      <div className="flex justify-end gap-3 text-sm">
        <button type="button" className="px-3 text-white/65 hover:text-white" onClick={close}>取消</button>
        <button type="button" className="rounded-md border border-[#e4c37b]/50 bg-[#e4c37b]/15 px-4 py-2 text-[#ffe4a8]" onClick={() => {
          onSave(storyPreference(general), event ? { id: event.id, text: storyPreference(specific) } : undefined);
          close();
        }}>{opening ? "确定" : "保存"}</button>
      </div>
    </div>
  </dialog>;
}
