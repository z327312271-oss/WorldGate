import { formatInventorySummary } from "./uiPresentation";
import { Package, ScrollText, Lightbulb, Users } from "lucide-react";
import { playUiSound } from "../../lib/uiFeedback";
import { type CSSProperties } from "react";
import { type useWorldPanelState } from "./useWorldPanelState";
import { type WorldCharacterState, type WorldState } from "../../types/game";

type Props = Pick<ReturnType<typeof useWorldPanelState>, "setWorldPanelOpen"> & {
  worldState: WorldState;
  worldCharacterEntries: WorldCharacterState[];
};

export function WorldStateSection({
  worldState, setWorldPanelOpen, worldCharacterEntries,
}: Props) {
  const entries = [
    {
      panel: "inventory" as const,
      title: "背包",
      detail: formatInventorySummary(worldState),
      icon: Package,
    },
    {
      panel: "quests" as const,
      title: "任务",
      detail: `${worldState.quests.filter((quest) => quest.status === "active").length} 个进行中`,
      icon: ScrollText,
    },
    {
      panel: "clues" as const,
      title: "线索",
      detail:
        worldState.clues.length > 0
          ? `${worldState.clues.length} 条记录`
          : "暂无线索",
      icon: Lightbulb,
    },
    {
      panel: "characters" as const,
      title: "人物",
      detail:
        worldCharacterEntries.length > 0
          ? `${worldCharacterEntries.length} 个对象`
          : "暂无人物",
      icon: Users,
    },
  ];

  return (
    <section className="wg-status-group rounded-lg border border-white/9 bg-black/16 p-2.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold tracking-[0.18em] text-white/56">
            世界记录
          </div>
          <div className="mt-0.5 truncate text-[10px] text-white/28">
            背包、任务、线索和人物事实
          </div>
        </div>
        <div className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-white/42">
          4
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {entries.map(({ panel, title, detail, icon: Icon }, index) => (
          <button
            key={panel}
            type="button"
            data-testid={`world-panel-open-${panel}`}
            onClick={(event) => {
              event.stopPropagation();
              playUiSound("open");
              setWorldPanelOpen(panel);
            }}
            onMouseEnter={() => playUiSound("hover")}
            className="wg-status-card group min-w-0 rounded-lg border border-white/10 bg-white/[0.035] px-2.5 py-2 text-left transition-colors hover:border-border-gold/30 hover:bg-border-gold/10"
            style={{ "--wg-status-delay": `${Math.min(index, 8) * 32}ms` } as CSSProperties}
          >
            <div className="mb-1.5 flex items-center gap-1.5">
              <Icon className="h-3.5 w-3.5 shrink-0 text-border-gold transition-transform group-hover:scale-110" />
              <span className="min-w-0 truncate text-[12px] font-semibold text-white/78">
                {title}
              </span>
            </div>
            <div className="truncate text-[10px] text-white/38">{detail}</div>
          </button>
        ))}
      </div>
    </section>
  );
}
