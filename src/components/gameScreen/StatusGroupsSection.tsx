import type { getEffectivePlayerStatusValues } from "../../lib/gameplayItems";
import { type CSSProperties } from "react";
import { type StatusPanelItem, type StatusPanelValues } from "../../types/game";
import { getStatusTone, getStatusNumberPercent } from "./viewPreferences";
import { formatStatusValue, getStatusValueBand } from "../../lib/statusPanel";

type Props = {
  statusValues: StatusPanelValues;
  effectivePlayerStatus: ReturnType<typeof getEffectivePlayerStatusValues>;
  statusGroups: Array<{ group: string; label: string; description: string; items: StatusPanelItem[] }>;
};

export function StatusGroupsSection({
  statusValues, effectivePlayerStatus, statusGroups,
}: Props) {
  const renderStatusItem = (item: StatusPanelItem, index: number) => {
    const isPlayerNumber = item.type === "number" && item.group === "player";
    const value = isPlayerNumber
      ? effectivePlayerStatus.values[item.id] ?? item.initialValue
      : statusValues[item.id] ?? item.initialValue;
    const equipmentModifier = isPlayerNumber ? effectivePlayerStatus.modifiers[item.id] || 0 : 0;
    const currentBand = getStatusValueBand(item, value);
    const tone = getStatusTone(index);

    if (item.type === "number") {
      const percent = getStatusNumberPercent(item, value);
      return (
        <div
          key={item.id}
          className="wg-status-card rounded-lg border border-white/10 bg-white/[0.035] px-3 py-2.5"
          style={{ "--wg-status-delay": `${Math.min(index, 10) * 32}ms` } as CSSProperties}
        >
          <div className="mb-2 flex items-center justify-between gap-3">
            <span className="min-w-0 truncate text-[12px] font-semibold text-white/78">
              {item.label}
            </span>
            <span className={`shrink-0 text-[12px] font-semibold ${tone.text}`}>
              {formatStatusValue(value)}
              {Number.isFinite(Number(item.max)) ? ` / ${item.max}` : ""}
            </span>
          </div>
          <div className="wg-progress-track h-1.5 overflow-hidden rounded-full bg-black/36">
            <div
              className={`h-full rounded-full bg-gradient-to-r ${tone.bar} transition-all duration-500`}
              style={{ width: `${percent}%` }}
            />
          </div>
          {(currentBand || equipmentModifier !== 0) && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
              <span className="text-white/42" title={currentBand?.meaning}>
                {currentBand?.label || "当前区间"}
              </span>
              {equipmentModifier !== 0 && (
                <span className="rounded-full border border-sky-200/18 bg-sky-300/10 px-2 py-0.5 text-sky-50/78">
                  装备 {equipmentModifier > 0 ? "+" : ""}{equipmentModifier}
                </span>
              )}
            </div>
          )}
        </div>
      );
    }

    if (item.type === "toggle") {
      const enabled = Boolean(value);
      return (
        <div
          key={item.id}
          className="wg-status-card flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.035] px-3 py-2.5"
          style={{ "--wg-status-delay": `${Math.min(index, 10) * 32}ms` } as CSSProperties}
        >
          <span className="min-w-0 truncate text-[12px] font-semibold text-white/78">
            {item.label}
          </span>
          <span
            className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
              enabled
                ? "border-emerald-200/25 bg-emerald-300/12 text-emerald-50"
                : "border-white/10 bg-black/24 text-white/42"
            }`}
          >
            {enabled ? "开启" : "关闭"}
          </span>
        </div>
      );
    }

    if (item.type === "list" || item.type === "tags") {
      const entries = Array.isArray(value)
        ? value.map(String).filter(Boolean)
        : String(value || "")
            .split(/[、,\n]/)
            .map((entry) => entry.trim())
            .filter(Boolean);
      return (
        <div
          key={item.id}
          className="wg-status-card rounded-lg border border-white/10 bg-white/[0.035] px-3 py-2.5"
          style={{ "--wg-status-delay": `${Math.min(index, 10) * 32}ms` } as CSSProperties}
        >
          <div className="mb-2 text-[12px] font-semibold text-white/78">
            {item.label}
          </div>
          {entries.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {entries.slice(0, 12).map((entry) => (
                <span
                  key={entry}
                  className={`max-w-full truncate rounded-full border px-2 py-0.5 text-[10px] ${tone.chip}`}
                >
                  {entry}
                </span>
              ))}
            </div>
          ) : (
            <div className="text-[11px] text-white/32">暂无</div>
          )}
        </div>
      );
    }

    return (
      <div
        key={item.id}
        className="wg-status-card rounded-lg border border-white/10 bg-white/[0.035] px-3 py-2.5"
        style={{ "--wg-status-delay": `${Math.min(index, 10) * 32}ms` } as CSSProperties}
      >
        <div className="mb-1 text-[12px] font-semibold text-white/78">
          {item.label}
        </div>
        <div className="whitespace-pre-wrap break-words text-[12px] leading-relaxed text-white/58">
          {formatStatusValue(value) || "暂无"}
        </div>
      </div>
    );
  };

  return statusGroups.length > 0 ? (
      <div className="space-y-3">
        {statusGroups.map((group, groupIndex) => (
          <section
            key={group.group}
            className="wg-status-group rounded-lg border border-white/9 bg-black/16 p-2.5"
            style={{ animationDelay: `${Math.min(groupIndex, 8) * 42}ms` }}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold tracking-[0.18em] text-white/56">
                  {group.label}
                </div>
                <div className="mt-0.5 truncate text-[10px] text-white/28">
                  {group.description}
                </div>
              </div>
              <div className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-white/42">
                {group.items.length}
              </div>
            </div>
            <div className="space-y-2">
              {group.items.map((item, itemIndex) =>
                renderStatusItem(item, groupIndex + itemIndex),
              )}
            </div>
          </section>
        ))}
      </div>
    ) : (
      <div className="rounded-lg border border-white/8 bg-white/[0.025] px-3 py-3 text-[12px] leading-relaxed text-white/38">
        这张角色卡没有启用状态栏。
      </div>
    );
}
