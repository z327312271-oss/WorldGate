import React, { useEffect, useState } from "react";
import {
  MAX_PROACTIVE_GREETING_INTERVAL_VALUE,
  PROACTIVE_GREETING_UNIT_OPTIONS,
  normalizeProactiveGreetingInterval,
  type ProactiveGreetingInterval,
} from "../../shared/worldStoryteller";

interface ProactiveGreetingIntervalControlProps {
  value: ProactiveGreetingInterval;
  onChange: (next: ProactiveGreetingInterval) => void;
  disabled?: boolean;
  compact?: boolean;
  testIdPrefix: string;
}

export const ProactiveGreetingIntervalControl: React.FC<
  ProactiveGreetingIntervalControlProps
> = ({ value, onChange, disabled = false, compact = false, testIdPrefix }) => {
  const normalized = normalizeProactiveGreetingInterval(value);
  const [draftValue, setDraftValue] = useState(String(normalized.value));

  useEffect(() => {
    setDraftValue(String(normalized.value));
  }, [normalized.value]);

  const intervalDisabled = disabled || !normalized.enabled;
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D+/g, "").slice(0, 4);
    setDraftValue(raw);
    if (Number(raw) >= 1) {
      onChange({ ...normalized, value: Math.min(MAX_PROACTIVE_GREETING_INTERVAL_VALUE, Number(raw)) });
    }
  };

  const inputCls = compact
    ? "w-[56px] rounded-md border px-1.5 py-1 text-center text-[11.5px] tabular-nums"
    : "w-[76px] rounded-lg border px-2 py-1.5 text-center text-[12px] tabular-nums";

  return (
    <div
      className={`flex flex-wrap items-center ${compact ? "gap-1.5" : "gap-2"}`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        disabled={disabled}
        role="switch"
        aria-label="角色主动打招呼"
        aria-checked={normalized.enabled}
        data-testid={`${testIdPrefix}-switch`}
        onClick={() => onChange({ ...normalized, enabled: !normalized.enabled })}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-md py-1 text-[12px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#e1c48e] disabled:opacity-45"
      >
        <span
          aria-hidden="true"
          className={`flex h-5 w-9 items-center rounded-full border p-0.5 transition-colors ${
            normalized.enabled ? "border-[#e1c48e] bg-[#e1c48e]" : "border-white/30 bg-white/10"
          }`}
        >
          <span className={`size-3.5 rounded-full transition-transform ${
            normalized.enabled ? "translate-x-4 bg-[#241e16]" : "bg-[#ebe4d6]"
          }`} />
        </span>
        <span className={normalized.enabled ? "text-[#e1c48e]" : "text-[#ebe4d6]"}>
          {normalized.enabled ? "开" : "关"}
        </span>
      </button>

      <div
        className={`flex min-w-0 flex-1 items-center ${compact ? "gap-1" : "gap-1.5"} ${
          normalized.enabled ? "opacity-100" : "opacity-55"
        }`}
      >
        <span className="shrink-0 text-[11px] text-[#ebe4d6]/62">每</span>
        <input
          type="text"
          inputMode="numeric"
          aria-label="主动打招呼间隔数值"
          disabled={intervalDisabled}
          data-testid={`${testIdPrefix}-value-input`}
          value={draftValue}
          onChange={handleInputChange}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={() => setDraftValue(String(normalized.value))}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          className={`min-w-0 bg-black/45 text-[#fbf6ec] outline-none transition disabled:cursor-not-allowed ${inputCls} ${
            normalized.enabled
              ? "border-[#e1c48e]/45 focus:border-[#e1c48e]"
              : "border-[#f3ede2]/12 focus:border-[#e1c48e]/60"
          }`}
        />
        <div
          className="inline-flex shrink-0 overflow-hidden rounded-md border border-[#f3ede2]/12 bg-white/[0.02]"
          role="group"
          aria-label="主动打招呼间隔单位"
        >
          {PROACTIVE_GREETING_UNIT_OPTIONS.map((unitOpt, idx) => {
            const active = normalized.unit === unitOpt.id;
            return (
              <button
                key={unitOpt.id}
                type="button"
                disabled={intervalDisabled}
                data-testid={`${testIdPrefix}-unit-option`}
                data-unit={unitOpt.id}
                data-selected={active ? "true" : undefined}
                onClick={() => onChange({ ...normalized, unit: unitOpt.id })}
                className={`${idx > 0 ? "border-l border-[#f3ede2]/10" : ""} ${
                  compact ? "px-1.5 py-1 text-[10.5px]" : "px-2.5 py-1.5 text-[11.5px]"
                } font-medium transition disabled:cursor-not-allowed ${
                  active
                    ? "bg-[#e1c48e]/18 text-[#fff3d1]"
                    : "text-[#ebe4d6]/68 hover:bg-[#e1c48e]/10 hover:text-[#fff3d1]"
                }`}
              >
                {unitOpt.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
