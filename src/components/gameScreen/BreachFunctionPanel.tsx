import { playUiSound } from "../../lib/uiFeedback";
import { breachExtensionKindMeta } from "./regionPresentation";
import { type useFocusPanelPreferences } from "./useFocusPanelPreferences";
import { type WorldExtensionBase } from "../../types/game";

type Props = Pick<ReturnType<typeof useFocusPanelPreferences>, "setBreachDrawerOpen"> & {
  playerBreachExtensions: WorldExtensionBase[];
};

export function BreachFunctionPanel({
  setBreachDrawerOpen, playerBreachExtensions,
}: Props) {
  return (
    <div data-testid="breach-player-panel" className="space-y-3">
      <section className="rounded-lg border border-cyan-200/14 bg-cyan-300/[0.045] p-2.5">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold tracking-[0.18em] text-cyan-100/70">
              越界规则
            </div>
            <div className="mt-0.5 truncate text-[10px] text-white/32">
              这里只放玩家创造的新规则、面板或小程序
            </div>
          </div>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              playUiSound("open");
              setBreachDrawerOpen(true);
            }}
            onMouseEnter={() => playUiSound("hover")}
            className="shrink-0 rounded-full border border-cyan-200/18 bg-cyan-300/10 px-2 py-1 text-[10px] font-semibold text-cyan-100 transition hover:border-cyan-100/35 hover:bg-cyan-300/16"
            title="提出新的越界功能"
          >
            新功能
          </button>
        </div>

        {playerBreachExtensions.length === 0 ? (
          <div className="rounded-lg border border-white/9 bg-black/18 px-3 py-3 text-[12px] leading-relaxed text-white/42">
            还没有新的越界规则。这里不会显示普通行动、状态栏或视觉改造，只收纳会改变玩法或信息结构的存档内功能。
          </div>
        ) : (
          <div className="space-y-2">
            {playerBreachExtensions.map((extension, index) => {
              const meta = breachExtensionKindMeta[extension.kind];
              const Icon = meta.icon;
              return (
                <div
                  key={extension.id}
                  data-testid="breach-tool-card"
                  className="group rounded-lg border border-white/10 bg-black/18 px-3 py-2.5 transition hover:border-cyan-200/24 hover:bg-cyan-300/[0.06]"
                  style={{ animationDelay: `${Math.min(index, 8) * 34}ms` }}
                >
                  <div className="mb-1.5 flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-cyan-200/16 bg-cyan-300/10 text-cyan-100/82">
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[12px] font-semibold text-stone-50">
                          {extension.title}
                        </div>
                        <div className="mt-0.5 text-[10px] text-cyan-100/52">
                          {meta.surfaceLabel}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full border border-emerald-200/20 bg-emerald-300/10 px-2 py-0.5 text-[9px] font-semibold text-emerald-50/82">
                      可用
                    </span>
                  </div>
                  <div className="line-clamp-2 text-[11px] leading-relaxed text-white/48">
                    {extension.description || meta.description}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
