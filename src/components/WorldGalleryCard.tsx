import { worldTitle } from "../lib/worldCardView";
import { memo, type Dispatch, type SetStateAction } from "react";
import { BookOpen, ChevronRight } from "lucide-react";
import { isAutoOpeningScene } from "../lib/scenarioDefaults";
import { playUiSound } from "../lib/uiFeedback";
import type { Scenario } from "../types/game";

// Hovering a card should only re-render that card and the previous selection.
export const WorldGalleryCard = memo(function WorldGalleryCard({
  rawScenario,
  compact,
  scenarioSaveCount,
  coverSrc,
  broken,
  isSelected,
  setBrokenCoverIds,
  setSelectedScenarioId,
  setWorldCardTarget,
}: {
  rawScenario: Scenario;
  compact: boolean;
  scenarioSaveCount: number;
  coverSrc: string;
  broken: boolean;
  isSelected: boolean;
  setBrokenCoverIds: Dispatch<SetStateAction<Record<string, boolean>>>;
  setSelectedScenarioId: Dispatch<SetStateAction<string>>;
  setWorldCardTarget: Dispatch<SetStateAction<Scenario | null>>;
}) {
  const playableOpeningScenes = (rawScenario.openingScenes || []).filter(
    (openingScene) => !isAutoOpeningScene(openingScene),
  );
  const scenario = {
    ...rawScenario,
    title: worldTitle(rawScenario),
    openingScenes: playableOpeningScenes,
  };
  const coverOk = Boolean(coverSrc && !broken);
  const singleWorld = !compact;

  return (
    <button
      type="button"
      data-selected={isSelected ? "true" : undefined}
      aria-label={`打开世界：${scenario.title}`}
      onClick={() => {
        playUiSound("open");
        setSelectedScenarioId(scenario.id);
        setWorldCardTarget(
          playableOpeningScenes.length === rawScenario.openingScenes?.length
            ? rawScenario
            : scenario,
        );
      }}
      onMouseEnter={() => {
        playUiSound("hover");
        setSelectedScenarioId(scenario.id);
      }}
      className={`wg-world-window group relative flex w-full shrink-0 overflow-hidden rounded-lg border border-[#f3ede2]/12 bg-[#0c0e13] text-left ${
        singleWorld ? "h-[316px]" : "h-[144px]"
      }`}
    >
      {/* Full-bleed world panorama window */}
      <div className="absolute inset-0 bg-[#0c0e13]">
        {coverOk ? (
          <img
            src={coverSrc}
            loading="lazy"
            decoding="async"
            alt={scenario.title}
            onError={() =>
              setBrokenCoverIds((prev) => ({ ...prev, [scenario.id]: true }))
            }
            className="h-full w-full object-cover object-[center_45%] transition-transform duration-700 ease-out group-hover:scale-[1.05]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#c5a059]/10 via-[#101218] to-[#07080a]">
            <BookOpen className="h-9 w-9 text-[#d5b474]/28" />
          </div>
        )}
        <div
          className="absolute inset-0"
          style={{
            background: singleWorld
              ? "linear-gradient(180deg, rgba(7,8,10,0.08) 0%, rgba(7,8,10,0.22) 52%, rgba(7,8,10,0.90) 100%)"
              : "linear-gradient(90deg, rgba(7,8,10,0.84) 0%, rgba(7,8,10,0.46) 44%, rgba(7,8,10,0.14) 100%), linear-gradient(180deg, transparent 32%, rgba(7,8,10,0.86) 100%)",
          }}
        />
      </div>

      {/* Signature 2px antique gold left edge accent */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-4 left-0 top-4 z-10 w-[2px] bg-[#e4c37b] transition-all duration-300 ${
          isSelected
            ? "scale-y-100 opacity-90"
            : "scale-y-40 opacity-0 group-hover:scale-y-100 group-hover:opacity-90"
        }`}
      />

      {/* Editorial caption + quiet right chevron */}
      <div className="relative z-10 flex h-full w-full items-end justify-between gap-4 px-6 py-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span
              className={`truncate font-serif font-medium tracking-[0.08em] text-[#fbf6ec] drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)] transition-colors duration-200 group-hover:text-[#fff3d1] ${
                singleWorld ? "text-[28px]" : "text-[21px]"
              }`}
            >
              {scenario.title}
            </span>
            {scenario.isBuiltin && (
              <span className="inline-flex h-5 shrink-0 items-center rounded border border-[#e1c48e]/35 bg-[#0b0d12]/72 px-1.5 text-[10.5px] tracking-[0.06em] text-[#e1c48e]">
                内置
              </span>
            )}
          </div>
          <div className="mt-1.5 text-[12.5px] tabular-nums text-[#f3ede2]/68 drop-shadow-[0_1px_6px_rgba(0,0,0,0.8)]">
            {scenarioSaveCount ? `${scenarioSaveCount} 份存档` : "尚无存档"}
          </div>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 text-[12.5px] tracking-[0.06em] text-[#f3ede2]/58 transition-all duration-200 group-hover:translate-x-1 group-hover:text-[#e4c37b]">
          <span>{singleWorld ? "进入" : "查看"}</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </span>
      </div>
    </button>
  );
});
