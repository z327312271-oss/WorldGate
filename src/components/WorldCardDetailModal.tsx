import { JourneyOptions } from "./JourneyOptions";
import type { GameSettings } from "../config/defaultSettings";
import type { Journey } from "../../shared/journey";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight, X } from "lucide-react";
import { playUiSound } from "../lib/uiFeedback";
import type {
  Scenario,
  WorldCardViewSummary,
  WorldSaveSummary,
} from "../types/game";

type WorldCardDetailModalProps = {
  key?: string;
  scenario: Scenario;
  summary: WorldCardViewSummary;
  relatedSaves: WorldSaveSummary[];
  busy?: boolean;
  onClose: () => void;
  onOpenCreatorArchive: () => void;
  onEnterInitialWorld: (journey?: Journey, narratorPreference?: string) => void;
  settings: GameSettings;
  configureText: () => void;
  onEnterSave: (save: WorldSaveSummary) => void;
  onOpenSaveManager?: () => void;
  onExportWorld?: () => void;
  onStartingChange?: (starting: boolean) => void;
  onPreviewBackdrop?: (url: string | null) => void;
};

function formatShortTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function WorldCardDetailModal({
  scenario,
  summary,
  relatedSaves = [],
  busy = false,
  onClose,
  onOpenCreatorArchive,
  onEnterInitialWorld,
  settings,
  configureText,
  onEnterSave,
  onOpenSaveManager,
  onExportWorld,
  onStartingChange,
  onPreviewBackdrop,
}: WorldCardDetailModalProps) {
  const [starting, setStarting] = useState(false);
  const [brokenThumbIds, setBrokenThumbIds] = useState<Record<string, boolean>>({});

  const updateStarting = (next: boolean) => {
    setStarting(next);
    onStartingChange?.(next);
    if (next) onPreviewBackdrop?.(null);
  };

  useEffect(() => {
    return () => {
      onStartingChange?.(false);
      onPreviewBackdrop?.(null);
    };
  }, []);

  const back = () => {
    playUiSound("close");
    if (starting) {
      updateStarting(false);
    } else {
      onClose();
    }
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.isComposing) {
        event.stopPropagation();
        back();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [starting]);

  if (starting) {
    return (
      <section
        className="wg-threshold-enter fixed inset-0 z-[65] flex flex-col items-center overflow-y-auto px-6 pb-12 pt-20"
        role="dialog"
        aria-modal="true"
        aria-labelledby="world-card-detail-title"
      >
        <div className="pointer-events-none fixed left-6 right-6 top-6 flex items-center justify-between sm:left-9 sm:right-9 sm:top-7">
          <button
            type="button"
            aria-label="返回存档列表"
            onMouseEnter={() => playUiSound("hover")}
            onClick={back}
            className="wg-icon-circle-btn pointer-events-auto"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="关闭世界卡"
            onMouseEnter={() => playUiSound("hover")}
            onClick={() => {
              playUiSound("close");
              onClose();
            }}
            className="wg-icon-circle-btn pointer-events-auto"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="my-auto w-full max-w-[540px]">
          <h2
            id="world-card-detail-title"
            className="font-serif text-[32px] font-medium tracking-[0.12em] text-[#fbf6ec] drop-shadow-[0_2px_22px_rgba(0,0,0,0.82)] sm:text-[34px]"
          >
            你是谁？
          </h2>
          <JourneyOptions
            scenario={scenario}
            settings={settings}
            enter={onEnterInitialWorld}
            configure={configureText}
          />
        </div>
      </section>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[65]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          playUiSound("close");
          onClose();
        }
      }}
    >
      {/* Open left-canvas quiet world name caption (zero clutter, pure atmosphere) */}
      <div className="pointer-events-none fixed bottom-11 left-12 hidden lg:block">
        <div className="font-serif text-[32px] font-medium tracking-[0.12em] text-[#fbf6ec] drop-shadow-[0_2px_14px_rgba(0,0,0,0.92)]">
          {summary.title}
        </div>
      </div>

      {/* Scheme A Right Edge Curtain (identical surface grammar to in-game dialogue curtain) */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="world-card-detail-title"
        className="wg-edge-curtain fixed bottom-0 right-0 top-0 flex w-full max-w-[468px] flex-col text-[#f4ece0]"
      >
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-[#f3ede2]/10 px-7 pb-5 pt-6">
          <h2
            id="world-card-detail-title"
            className="truncate font-serif text-2xl font-medium tracking-[0.08em] text-[#fbf6ec]"
          >
            {summary.title}
          </h2>
          <button
            type="button"
            aria-label="关闭世界卡"
            onMouseEnter={() => playUiSound("hover")}
            onClick={() => {
              playUiSound("close");
              onClose();
            }}
            className="wg-icon-circle-btn"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="stream-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-7 py-6">
          <button
            type="button"
            autoFocus
            disabled={busy || !summary.hasInitialWorld}
            onMouseEnter={() => playUiSound("hover")}
            onClick={() => {
              playUiSound("open");
              updateStarting(true);
            }}
            className="wg-btn-gold-glass is-between h-[46px] w-full shrink-0 px-5 text-[14.5px]"
          >
            <span>
              {summary.hasInitialWorld ? "新旅程" : "暂无可进入的场景"}
            </span>
            {summary.hasInitialWorld && <ArrowRight className="h-4 w-4" />}
          </button>

          <div className="mb-3 mt-7 flex items-center justify-between">
            <h3 className="text-[12.5px] tracking-[0.08em] text-[#d8d0c2]/60">
              存档
            </h3>
            {relatedSaves.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onMouseEnter={() => playUiSound("hover")}
                onClick={() => {
                  playUiSound("open");
                  onOpenSaveManager?.();
                }}
                className="rounded px-1.5 py-1 text-xs text-[#d8d0c2]/60 transition hover:bg-[#e1c48e]/10 hover:text-[#e4c37b] disabled:opacity-45"
              >
                管理存档
              </button>
            )}
          </div>

          <div className="min-h-16 flex-1">
            {!relatedSaves.length ? (
              <p className="border-t border-[#f3ede2]/10 py-9 text-[13.5px] text-[#d8d0c2]/42">
                还没有存档
              </p>
            ) : (
              <div className="divide-y divide-[#f3ede2]/10 border-y border-[#f3ede2]/10">
                {relatedSaves.map((save) => {
                  const prefix = `${save.scenarioTitle} - `;
                  const name = save.name.startsWith(prefix)
                    ? save.name.slice(prefix.length)
                    : save.name;
                  const timeText = formatShortTime(save.updatedAt);
                  const sceneLabel =
                    save.currentSceneTitle && save.currentSceneTitle !== name
                      ? save.currentSceneTitle
                      : "";
                  const thumbKey = `${save.storage}:${save.id}`;
                  const thumbOk = Boolean(save.thumbnailUrl && !brokenThumbIds[thumbKey]);
                  return (
                    <button
                      type="button"
                      key={thumbKey}
                      data-save-id={save.id}
                      aria-label={`读取存档：${name}`}
                      disabled={busy}
                      onMouseEnter={() => {
                        playUiSound("hover");
                        if (thumbOk && save.thumbnailUrl) {
                          onPreviewBackdrop?.(save.thumbnailUrl);
                        }
                      }}
                      onMouseLeave={() => onPreviewBackdrop?.(null)}
                      onClick={() => {
                        playUiSound("open");
                        onEnterSave(save);
                      }}
                      className="wg-save-curtain-row group flex w-full items-center gap-3.5 rounded px-3 py-3 text-left disabled:opacity-45"
                    >
                      <div className="h-[44px] w-[68px] shrink-0 overflow-hidden rounded border border-[#f3ede2]/12 bg-[#0d0f14]">
                        {thumbOk && save.thumbnailUrl ? (
                          <img
                            src={save.thumbnailUrl}
                            loading="lazy"
                            decoding="async"
                            alt=""
                            onError={() =>
                              setBrokenThumbIds((prev) => ({
                                ...prev,
                                [thumbKey]: true,
                              }))
                            }
                            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#c5a059]/10 via-[#101218] to-[#07080a]">
                            <BookOpen className="h-4 w-4 text-[#d5b474]/35" />
                          </div>
                        )}
                      </div>

                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] text-[#f4ece0] transition-colors group-hover:text-[#fff3d1]">
                          {name}
                        </span>
                        <span className="mt-1 flex items-center gap-1.5 truncate text-[11.5px] tabular-nums text-[#d8d0c2]/45">
                          <span
                            className={`shrink-0 rounded border px-1 py-px text-[10px] ${
                              save.storage === "server"
                                ? "border-[#e1c48e]/28 text-[#e1c48e]/85"
                                : "border-[#f3ede2]/12 bg-white/[0.03] text-[#f3ede2]/58"
                            }`}
                          >
                            {save.storage === "server"
                              ? "公共 · 复制到本机"
                              : "本机"}
                          </span>
                          {sceneLabel && (
                            <span className="truncate">{sceneLabel}</span>
                          )}
                          {sceneLabel && timeText && <span>·</span>}
                          {timeText && (
                            <span className="shrink-0">{timeText}</span>
                          )}
                        </span>
                      </span>

                      <ChevronRight className="h-4 w-4 shrink-0 text-[#f3ede2]/28 transition-all duration-200 group-hover:translate-x-1 group-hover:text-[#e4c37b]" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <footer className="flex shrink-0 items-center justify-end gap-5 border-t border-[#f3ede2]/10 px-7 py-4">
          <button
            type="button"
            disabled={busy}
            onMouseEnter={() => playUiSound("hover")}
            onClick={() => {
              playUiSound("open");
              onOpenCreatorArchive();
            }}
            className="rounded px-1.5 py-1 text-xs text-[#d8d0c2]/60 transition hover:bg-[#e1c48e]/10 hover:text-[#e4c37b] disabled:opacity-45"
          >
            编辑世界
          </button>
          <button
            type="button"
            disabled={busy}
            onMouseEnter={() => playUiSound("hover")}
            onClick={() => {
              playUiSound("open");
              onExportWorld?.();
            }}
            className="rounded px-1.5 py-1 text-xs text-[#d8d0c2]/60 transition hover:bg-[#e1c48e]/10 hover:text-[#e4c37b] disabled:opacity-45"
          >
            导出世界
          </button>
        </footer>
      </aside>
    </div>
  );
}
