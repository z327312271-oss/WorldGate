import { useId } from "react";
import { Check, CircleDashed, RotateCcw } from "lucide-react";
import { creatorWorldDesignTargets, type CreatorWorldDesignTarget } from "../../../shared/creatorWorldDesignTarget";

const contents: Record<CreatorWorldDesignTarget, string> = {
  foundation: "背景规则",
  regions: "区域层级通路",
  scenes: "场所出入口",
};

export function CreatorWorldDesignTargetSelect({ value, onChange, disabled, completedTargets = [], onRegenerate, regenerableTargets = [] }: {
  value: CreatorWorldDesignTarget;
  onChange: (value: CreatorWorldDesignTarget) => void;
  disabled?: boolean;
  completedTargets?: readonly CreatorWorldDesignTarget[];
  onRegenerate?: (target: CreatorWorldDesignTarget) => void;
  regenerableTargets?: readonly CreatorWorldDesignTarget[];
}) {
  const name = useId();
  const targetIndex = creatorWorldDesignTargets.findIndex(item => item.value === value);
  return (
    <fieldset disabled={disabled} aria-label="本次生成到" className="min-w-0 w-full">
      <legend className="mb-1 flex flex-wrap items-center gap-x-2 text-xs leading-5 text-neutral-400">
        文字规划 · 本次生成到
        <span className="font-medium text-sky-200">{creatorWorldDesignTargets[targetIndex].label}</span>
      </legend>
      <ol className="grid grid-cols-3 gap-1">
        {creatorWorldDesignTargets.map((item, index) => {
          const complete = completedTargets.includes(item.value);
          const id = `${name}-${item.value}`;
          return <li key={item.value} className="relative min-w-0">
            <input
              type="radio" id={id} name={name} value={item.value} checked={value === item.value}
              aria-label={item.label} aria-describedby={`${id}-contents ${id}-status`}
              onChange={() => onChange(item.value)}
              className="peer absolute left-1.5 top-2 z-10 h-3 w-3 accent-sky-300"
            />
            <label htmlFor={id}
              className={`grid min-h-11 min-w-0 cursor-pointer grid-rows-[minmax(20px,auto)_minmax(18px,auto)] gap-0.5 border-b-2 px-1.5 py-1 transition-colors hover:bg-white/5 peer-checked:border-sky-300 peer-checked:bg-sky-300/10 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-sky-300 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 ${index <= targetIndex ? "border-sky-300/35" : "border-white/10"}`}
            >
              <span className="flex min-w-0 items-center gap-0.5 pl-4 text-[11px] tabular-nums text-neutral-400">
                <span aria-hidden="true" className="shrink-0">{index + 1}</span>
                <span className="min-w-0 flex-1 break-words text-left font-medium leading-4 text-neutral-100">{item.label}</span>
                <span className="shrink-0">
                  {complete ? <Check aria-hidden="true" className="h-3 w-3 text-emerald-300" />
                    : <CircleDashed aria-hidden="true" className="h-3 w-3 text-neutral-500" />}
                  <span id={`${id}-status`} className="sr-only">{complete ? "已完成" : "待完成"}</span>
                </span>
              </span>
              <span id={`${id}-contents`} className="min-w-0 break-words text-[11px] leading-4 text-neutral-400">{contents[item.value]}</span>
            </label>
            {onRegenerate && regenerableTargets.includes(item.value) && <button type="button"
              disabled={disabled} onClick={() => onRegenerate(item.value)}
              aria-label={`重新生成${item.label}`} title={`重新生成${item.label}`}
              className="mt-1 inline-flex min-h-8 items-center gap-1 px-1.5 text-[11px] text-neutral-400 hover:text-neutral-100 disabled:opacity-40">
              <RotateCcw aria-hidden="true" className="h-3 w-3 shrink-0" />重新生成
            </button>}
          </li>;
        })}
      </ol>
    </fieldset>
  );
}
