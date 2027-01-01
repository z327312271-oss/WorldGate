import { useState } from "react";
import { Lock, LockOpen } from "lucide-react";
import {
  PORTRAIT_STAGE_SCALE_MIN, PORTRAIT_STAGE_SCALE_MAX, PORTRAIT_STAGE_OFFSET_X_MIN,
  PORTRAIT_STAGE_OFFSET_X_MAX, PORTRAIT_STAGE_OFFSET_Y_MIN, PORTRAIT_STAGE_OFFSET_Y_MAX,
  PORTRAIT_STAGE_HEIGHT_MIN, PORTRAIT_STAGE_HEIGHT_MAX,
} from "./characterPortraits";
import type { PortraitGroup } from "./portraitGroup";

type Row = {
  id: string; label: string; value: number; min: number; max: number;
  change: (value: number) => void;
};

function renderSlider(row: Row, compact = false) {
  const { id, label, value, min, max, change } = row;
  const height = id === "height";
  const name = height ? label : `全员${label}`;
  const testId = compact ? `following-position-${label}` : `focus-character-stage-${id}`;
  return (
    <div key={id} className={compact ? "mb-1.5 flex items-center gap-2" : "wg-focus-panel-control-row"}>
      <span className={compact ? "w-7 shrink-0 text-white/45" : ""}>{label}</span>
      {!compact && <button type="button" className="wg-focus-panel-step" aria-label={`${name}减小`}
        data-testid={`${testId}-down`} onClick={() => change(Math.max(min, value - 5))}>−</button>}
      <input type="range" min={min} max={max} step={1} value={value} aria-label={name}
        className={compact ? "h-1 min-w-0 flex-1 accent-[#e8c67a]" : ""}
        data-testid={testId} onChange={event => change(Number(event.currentTarget.value))} />
      {!compact && <button type="button" className="wg-focus-panel-step" aria-label={`${name}增大`}
        data-testid={`${testId}-up`} onClick={() => change(Math.min(max, value + 5))}>+</button>}
      <strong className={compact ? "w-9 shrink-0 text-right font-mono font-normal text-white/50" : ""}>
        {value}{height ? "cm" : "%"}
      </strong>
    </div>
  );
}

export function PortraitGroupControls({ group, onChange, compact = false }: {
  group: PortraitGroup; onChange: (group: PortraitGroup) => void; compact?: boolean;
}) {
  const rows: Row[] = [
    { id: "scale", label: "大小", value: Math.round(group.scale * 100), min: Math.round(PORTRAIT_STAGE_SCALE_MIN * 100), max: Math.round(PORTRAIT_STAGE_SCALE_MAX * 100), change: v => onChange({ ...group, scale: v / 100 }) },
    { id: "offset-x", label: "左右", value: group.offsetX, min: PORTRAIT_STAGE_OFFSET_X_MIN, max: PORTRAIT_STAGE_OFFSET_X_MAX, change: offsetX => onChange({ ...group, offsetX }) },
    { id: "offset-y", label: "高低", value: group.offsetY, min: PORTRAIT_STAGE_OFFSET_Y_MIN, max: PORTRAIT_STAGE_OFFSET_Y_MAX, change: offsetY => onChange({ ...group, offsetY }) },
  ];
  return <>{rows.map(row => renderSlider(row, compact))}</>;
}

// Mounted only while the panel is open and keyed by character. Never persist an unlock.
export function PortraitHeightControl({ name, heightCm, onChange }: {
  name: string; heightCm: number; onChange: (value: number) => void;
}) {
  const [unlocked, setUnlocked] = useState(false);
  const Icon = unlocked ? LockOpen : Lock;
  return (
    <div className="space-y-2 border-b border-[#f3ede2]/8 pb-2">
      <div className="flex items-center gap-2 text-xs text-[#f3ede2]/75">
        <span className="min-w-0 flex-1 truncate" title={name}>{name} · 身高</span>
        {!unlocked && <span className="tabular-nums text-[#e4c37b]">{Math.round(heightCm)}cm</span>}
        <button type="button" className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-[11px] text-[#e1c48e] hover:bg-white/10"
          aria-expanded={unlocked} data-testid="focus-character-stage-height-lock"
          title={unlocked ? "锁定身高" : "解锁后只修改这位人物的档案身高"}
          onClick={() => setUnlocked(!unlocked)}>
          <Icon className="h-3 w-3" />{unlocked ? "锁定" : "解锁"}
        </button>
      </div>
      {unlocked && renderSlider({ id: "height", label: "身高", value: Math.round(heightCm),
        min: PORTRAIT_STAGE_HEIGHT_MIN, max: PORTRAIT_STAGE_HEIGHT_MAX, change: onChange })}
    </div>
  );
}
