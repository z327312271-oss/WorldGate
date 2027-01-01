import React from "react";
import { dialogueMinimum, DIALOGUE_STYLES, normalizeDialogueStyle, type DialogueStyle } from "../../shared/dialogueLength";

export function DialogueStyleControl({ value, target, onChange }: {
  value: DialogueStyle;
  target: number;
  onChange: (style: DialogueStyle) => void;
}) {
  const selected = normalizeDialogueStyle(value);
  const minimum = dialogueMinimum(target, selected);
  return (
    <div>
      <div role="group" aria-label="人物回复方式" className="grid grid-cols-3 gap-1.5">
        {(Object.keys(DIALOGUE_STYLES) as DialogueStyle[]).map((style) => (
          <button
            key={style}
            type="button"
            aria-pressed={selected === style}
            onClick={() => onChange(style)}
            className={`rounded border px-1 py-1.5 text-xs transition ${selected === style
              ? "border-[#e1c48e]/60 bg-[#e1c48e]/16 text-[#fff3d1]"
              : "border-[#f3ede2]/12 bg-white/[0.03] text-[#f3ede2]/72 hover:border-[#e1c48e]/38 hover:text-[#fff3d1]"}`}
          >
            {DIALOGUE_STYLES[style].label}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-[#d8d0c2]/70">
        {DIALOGUE_STYLES[selected].hint}
        {minimum ? `${minimum} 字起。` : "说完即停，不设字数下限。"}
      </p>
    </div>
  );
}
