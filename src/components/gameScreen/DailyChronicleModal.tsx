import { StoryPreferenceField } from "../StoryPreferenceButton";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Compass,
  MapPin,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import {
  DAILY_MAP_EVENT_COUNT_OPTIONS,
  DEFAULT_DAILY_MAP_EVENT_COUNT,
  SLEEP_SCHEDULE_PRESETS,
  computeSleepSettlementAdvance,
  formatAwakeWindowLabel,
  formatHourClock,
  formatSleepWindowLabel,
  getWakeHourForSleepStart,
  isMinuteInsideCircularRange,
  normalizeDailyMapEventCount,
  type DailyChronicleChapter,
  type DailyChronicleState,
  type DailyWorldEvent,
} from "../../../shared/dailyChronicle";
import { describeWorldTimePhase } from "../../lib/worldRuntime";
import { computeAllCharacterAwakeOverlaps } from "../../lib/dailyChronicleRuntime";
import type { IllustratedMapConnections } from "../../lib/illustratedMapConnections";
import type { MapTileLightMode } from "../../lib/mapDayNightLighting";
import type {
  IllustratedRegionMapTile,
  LiveWorldEvent,
  MapPortal,
  MapSpace,
  ScenarioMapRegion,
  SceneSnapshot,
  WorldCharacterState,
} from "../../types/game";
import {
  LayeredIllustratedMapView,
  type MapSearchCharacter,
} from "./LayeredIllustratedMapView";

export type DailyChronicleModalMode = "book" | "sleep";

type LayeredMapSpace = Pick<MapSpace, "id" | "name" | "kind" | "parentSpaceId"> &
  Partial<Pick<MapSpace, "depth" | "createdAt" | "layer" | "layerName">>;

export type DailyChronicleAtlasProps = {
  mapSpaces: LayeredMapSpace[];
  connections?: IllustratedMapConnections;
  searchCharacters?: MapSearchCharacter[];
  mapPortals?: MapPortal[];
  tiles?: IllustratedRegionMapTile[];
  planningRegions?: ScenarioMapRegion[];
  regionLightModes?: Record<string, MapTileLightMode>;
  activeMapSpaceId?: string | null;
  currentMapSpaceId?: string | null;
  currentSceneId?: string | null;
  initialFocusRegionId?: string | null;
  onVisitScene?: (sceneId: string, origin: { clientX: number; clientY: number }) => void;
};

type Props = {
  open: boolean;
  mode: DailyChronicleModalMode;
  autoTriggeredSleep?: boolean;
  initialSettingsOpen?: boolean;
  worldTitle: string;
  currentSceneTitle: string;
  currentTotalMinutes: number;
  dailyChronicle: DailyChronicleState;
  dailyMapEventCount?: number;
  modelLabel?: string;
  liveWorldEvents: LiveWorldEvent[];
  worldCharacters: Record<string, WorldCharacterState>;
  scenesById: Record<string, SceneSnapshot>;
  atlasProps?: DailyChronicleAtlasProps;
  planningDay: boolean;
  planError?: string | null;
  onClose: () => void;
  onChangeDailyMapEventCount?: (count: number) => void;
  onUpdateSettings: (patch: {
    sleepStartHour?: number;
    configured?: boolean;
    narratorPreference?: string;
    focusCharacterIds?: string[];
    pendingAutoSleep?: boolean;
  }) => DailyChronicleState;
  onPlanTodayNow: (mapEventCountOverride?: number) => Promise<DailyWorldEvent[] | void>;
  onSettleToday: (options?: {
    signal?: AbortSignal;
    onStreamDelta?: (accumulatedPreview: string) => void;
  }) => Promise<DailyChronicleChapter>;
  onCompleteSleepAndWake: (params: {
    chapter?: DailyChronicleChapter | null;
    skipNextDayEvents?: boolean;
    nextSleepStartHour: number;
    focusCharacterIds: string[];
    narratorPreference: string;
    signal?: AbortSignal;
  }) => Promise<{
    nextDayNumber: number;
    wakeMinutes: number;
    nextDayEvents: DailyWorldEvent[];
  }>;
  onVisitMapEvent: (event: DailyWorldEvent) => void;
  onSwitchToSleep?: () => void;
};

type AtlasTimelapsePaneProps = {
  worldTitle: string;
  mode: DailyChronicleModalMode;
  sleepStartHour: number;
  sleepPhase: "idle" | "settling" | "ready_to_wake" | "waking" | "revealed_next_day";
  timelapseFromMinutes: number;
  timelapseToMinutes: number;
  replayNonce: number;
  currentTotalMinutes: number;
  dayNumber: number;
  revealedDayNumber: number | null;
  liveWorldEvents: LiveWorldEvent[];
  mapEvents: DailyWorldEvent[];
  atlasProps?: DailyChronicleAtlasProps;
  onReplayTimelapse: () => void;
  onVisitMapEvent: (event: DailyWorldEvent) => void;
  onVisitSceneDirect?: (sceneId: string, origin: { clientX: number; clientY: number }) => void;
};

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function quadBezierPoint(
  t: number,
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
) {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}

function computeSunBlendForMinute(minuteOfDay: number): number {
  const m = ((minuteOfDay % 1440) + 1440) % 1440;
  // Sunrise ramp 05:15 (315) -> 06:45 (405)
  if (m >= 315 && m <= 405) return (m - 315) / 90;
  // Daylight 06:45 -> 17:45 (1065)
  if (m > 405 && m < 1065) return 1;
  // Sunset ramp 17:45 (1065) -> 19:15 (1155)
  if (m >= 1065 && m <= 1155) return 1 - (m - 1065) / 90;
  return 0;
}

function computeTwilightGlowForMinute(minuteOfDay: number): number {
  const m = ((minuteOfDay % 1440) + 1440) % 1440;
  const dawn = Math.exp(-Math.pow((m - 365) / 55, 2));
  const dusk = Math.exp(-Math.pow((m - 1100) / 55, 2));
  return Math.max(dawn, dusk);
}

function mergeMinuteBucketsToPctRanges(buckets: number[], step = 15): Array<{ left: number; width: number }> {
  if (!buckets.length) return [];
  const sorted = Array.from(new Set(buckets)).sort((a, b) => a - b);
  const ranges: Array<[number, number]> = [];
  for (const m of sorted) {
    const last = ranges[ranges.length - 1];
    if (last && m === last[1]) last[1] = m + step;
    else ranges.push([m, m + step]);
  }
  return ranges.map(([s, e]) => ({
    left: (s / 1440) * 100,
    width: ((e - s) / 1440) * 100,
  }));
}

function buildSchedule24hBars(
  charStartMinute: number,
  charEndMinute: number,
  playerSleepStartHour: number,
): {
  baseRanges: Array<{ left: number; width: number }>;
  overlapRanges: Array<{ left: number; width: number }>;
} {
  const wakeMod = getWakeHourForSleepStart(playerSleepStartHour) * 60;
  const sleepMod = ((Math.floor(playerSleepStartHour) % 24) + 24) % 24 * 60;
  const baseBuckets: number[] = [];
  const overlapBuckets: number[] = [];
  for (let m = 0; m < 1440; m += 15) {
    if (!isMinuteInsideCircularRange(m, charStartMinute, charEndMinute)) continue;
    baseBuckets.push(m);
    if (isMinuteInsideCircularRange(m, wakeMod, sleepMod)) {
      overlapBuckets.push(m);
    }
  }
  return {
    baseRanges: mergeMinuteBucketsToPctRanges(baseBuckets, 15),
    overlapRanges: mergeMinuteBucketsToPctRanges(overlapBuckets, 15),
  };
}

/**
 * Renders light-novel / era style short-line chronicle entries with crisp visual hierarchy:
 * speaker names in muted gold, spoken lines「……」in bright cream, inner thoughts（……）in cool slate,
 * factual/action lines in calm stone, and blank lines preserved as airy reading gaps.
 */
function renderEraChronicleLines(rawText: string, showTrailingCursor = false) {
  const normalized = String(rawText || "").replace(/\r\n/g, "\n").trim();
  if (!normalized) return null;
  const rawLines = normalized.split("\n");
  const blocks: Array<{ kind: "gap" | "speaker" | "speech" | "thought" | "prose"; text: string }> =
    [];
  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (blocks.length > 0 && blocks[blocks.length - 1].kind !== "gap") {
        blocks.push({ kind: "gap", text: "" });
      }
      continue;
    }
    if (/^[^\s「『（(《【]{1,18}[：:]$/.test(trimmed)) {
      blocks.push({ kind: "speaker", text: trimmed });
    } else if (/^[「『]/.test(trimmed)) {
      blocks.push({ kind: "speech", text: trimmed });
    } else if (/^[（(].+[）)]$/.test(trimmed)) {
      blocks.push({ kind: "thought", text: trimmed });
    } else {
      blocks.push({ kind: "prose", text: trimmed });
    }
  }
  while (blocks.length > 0 && blocks[blocks.length - 1].kind === "gap") {
    blocks.pop();
  }
  if (!blocks.length) return null;
  const lastIdx = blocks.length - 1;
  return (
    <div className="space-y-1 text-[13.6px] leading-[1.8] tracking-[0.01em]">
      {blocks.map((item, idx) => {
        const cursor =
          showTrailingCursor && idx === lastIdx ? (
            <span className="ml-0.5 inline-block h-3.5 w-[2px] animate-pulse bg-[#e7cf9a] align-middle" />
          ) : null;
        if (item.kind === "gap") {
          return <div key={idx} className="h-2.5" aria-hidden="true" />;
        }
        if (item.kind === "speaker") {
          return (
            <div key={idx} className="pt-1.5 text-[12.5px] font-medium text-[#edd292]">
              {item.text}
              {cursor}
            </div>
          );
        }
        if (item.kind === "speech") {
          return (
            <p key={idx} className="text-[#faf4e8]">
              {item.text}
              {cursor}
            </p>
          );
        }
        if (item.kind === "thought") {
          return (
            <p key={idx} className="text-[#c5cbd8]/82">
              {item.text}
              {cursor}
            </p>
          );
        }
        return (
          <p key={idx} className="text-stone-200/90">
            {item.text}
            {cursor}
          </p>
        );
      })}
    </div>
  );
}

function parseStreamingChronicleCuts(
  rawPreview: string,
): Array<{ location: string; actors: string; body: string }> {
  if (!rawPreview) return [];
  const lines = rawPreview.replace(/\r\n/g, "\n").split("\n");
  const cuts: Array<{ header: string; bodyLines: string[] }> = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("## ")) {
      cuts.push({ header: trimmed.slice(3).trim(), bodyLines: [] });
    } else {
      if (!cuts.length) cuts.push({ header: "", bodyLines: [] });
      cuts[cuts.length - 1].bodyLines.push(line);
    }
  }
  return cuts
    .map((cut) => {
      const [loc, ...rest] = cut.header.split(/\s*·\s*/);
      return {
        location: (loc || "").trim(),
        actors: rest.join(" · ").trim(),
        body: cut.bodyLines.join("\n").trim(),
      };
    })
    .filter((cut) => cut.location || cut.actors || cut.body);
}

const ChronicleAtlasPane = React.memo(function ChronicleAtlasPane({
  worldTitle,
  mode,
  sleepStartHour,
  sleepPhase,
  timelapseFromMinutes,
  timelapseToMinutes,
  replayNonce,
  currentTotalMinutes,
  dayNumber,
  revealedDayNumber,
  liveWorldEvents,
  mapEvents,
  atlasProps,
  onReplayTimelapse,
  onVisitMapEvent,
  onVisitSceneDirect,
}: AtlasTimelapsePaneProps) {
  const isSleepMode = mode === "sleep";
  const [animatedMinutes, setAnimatedMinutes] = useState(
    isSleepMode ? timelapseFromMinutes : currentTotalMinutes,
  );
  const [timelapseProgress, setTimelapseProgress] = useState(isSleepMode ? 0 : 1);
  const [timelapseDone, setTimelapseDone] = useState(!isSleepMode);
  const [isScrubbingArc, setIsScrubbingArc] = useState(false);
  const rafIdRef = useRef<number>(0);
  const celestialSvgRef = useRef<SVGSVGElement | null>(null);

  // Keep book-mode map synced with live game clock
  useEffect(() => {
    if (isSleepMode) return;
    setAnimatedMinutes(currentTotalMinutes);
    setTimelapseProgress(1);
    setTimelapseDone(true);
  }, [isSleepMode, currentTotalMinutes]);

  // Run smooth 8-hour (or sleep-window) GPU lighting timelapse across the real 3D Atlas
  useEffect(() => {
    if (!isSleepMode) return;
    const startMin = timelapseFromMinutes;
    const endMin = Math.max(startMin + 60, timelapseToMinutes);
    const span = endMin - startMin;
    // ~8.2s for an 8h sleep sweep, scaling gently up to 10.5s if player turned in early
    const durationMs = Math.min(10500, Math.max(7600, (span / 480) * 8400));

    window.cancelAnimationFrame(rafIdRef.current);
    let lastEmit = 0;
    const startedAt = performance.now();
    setAnimatedMinutes(startMin);
    setTimelapseProgress(0);
    setTimelapseDone(false);

    const tick = (now: number) => {
      const raw = Math.min(1, (now - startedAt) / durationMs);
      const eased = easeInOutCubic(raw);
      // Throttle React prop push to ~30fps (32ms) so WebGL relighting glides smoothly with zero DOM jank
      if (raw >= 1 || now - lastEmit >= 32) {
        lastEmit = now;
        setAnimatedMinutes(startMin + span * eased);
        setTimelapseProgress(raw);
      }
      if (raw < 1) {
        rafIdRef.current = window.requestAnimationFrame(tick);
      } else {
        setAnimatedMinutes(endMin);
        setTimelapseProgress(1);
        setTimelapseDone(true);
      }
    };
    rafIdRef.current = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafIdRef.current);
  }, [isSleepMode, timelapseFromMinutes, timelapseToMinutes, replayNonce]);

  const scrubCelestialArc = useCallback(
    (clientX: number) => {
      const svg = celestialSvgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 10) return;
      const t = Math.max(0, Math.min(1, (clientX - rect.left - rect.width * 0.07) / (rect.width * 0.86)));
      window.cancelAnimationFrame(rafIdRef.current);
      const startMin = timelapseFromMinutes;
      const endMin = Math.max(startMin + 60, timelapseToMinutes);
      setAnimatedMinutes(startMin + (endMin - startMin) * t);
      setTimelapseProgress(t);
      setTimelapseDone(true);
    },
    [timelapseFromMinutes, timelapseToMinutes],
  );

  // Once Day N+1 is revealed, keep the map locked to the real morning clock unless player drags the arc
  const displayMinutes =
    sleepPhase === "revealed_next_day" && !isScrubbingArc && timelapseProgress >= 0.99
      ? currentTotalMinutes
      : isSleepMode
        ? animatedMinutes
        : currentTotalMinutes;

  const displayClock = useMemo(
    () => describeWorldTimePhase(Math.round(displayMinutes)),
    [displayMinutes],
  );
  const fromClock = useMemo(
    () => describeWorldTimePhase(Math.round(timelapseFromMinutes)),
    [timelapseFromMinutes],
  );
  const toClock = useMemo(
    () => describeWorldTimePhase(Math.round(timelapseToMinutes)),
    [timelapseToMinutes],
  );

  // During late night of the timelapse (before Day N+1 is woken), gently clear yesterday's map beacons
  // so tomorrow's brand-new beacons pop in cleanly right after waking!
  const effectiveMapEvents = useMemo(() => {
    if (!isSleepMode) return liveWorldEvents;
    if (sleepPhase === "revealed_next_day") return liveWorldEvents;
    if (sleepPhase === "waking") return [];
    if (timelapseProgress >= 0.55) return [];
    return liveWorldEvents;
  }, [isSleepMode, sleepPhase, timelapseProgress, liveWorldEvents]);

  const hasMapTiles = Boolean(atlasProps && atlasProps.mapSpaces.length > 0);
  const [preview, setPreview] = useState({ id: "", revision: 0 });
  // Wait for the new day's state, never preview yesterday's events during the handoff.
  const previewEvent = sleepPhase === "revealed_next_day" && dayNumber === revealedDayNumber
    ? mapEvents.find((event) => event.id === preview.id) ?? mapEvents[0] : undefined;
  const previewRequest = previewEvent && {
    key: `${dayNumber}:${previewEvent.id}:${preview.revision}`,
    sceneId: previewEvent.sceneId,
    locationName: previewEvent.locationName,
  };
  const timelapseSpanMinutes = Math.max(60, timelapseToMinutes - timelapseFromMinutes);
  const isFullSleepOnlySpan = timelapseSpanMinutes <= 500;

  // Celestial arc SVG geometry & sky ambience synced to displayMinutes
  const arcPathLen = 404;
  const clampedProgress = Math.max(0, Math.min(1, sleepPhase === "revealed_next_day" && !isScrubbingArc ? 1 : timelapseProgress));
  const orbPt = quadBezierPoint(
    clampedProgress,
    { x: 32, y: 72 },
    { x: 220, y: -16 },
    { x: 408, y: 72 },
  );
  const displayModMin = ((Math.round(displayMinutes) % 1440) + 1440) % 1440;
  const sunBlend = computeSunBlendForMinute(displayModMin);
  const nightDepth = 1 - sunBlend;
  const twilightGlow = computeTwilightGlowForMinute(displayModMin);

  return (
    <div
      className="relative flex min-h-[280px] flex-1 flex-col overflow-hidden bg-[#07080a]"
      data-testid="chronicle-atlas-pane"
      data-timelapse-progress={clampedProgress.toFixed(2)}
      data-map-clock={displayClock.timeText}
    >
      {hasMapTiles && atlasProps ? (
        <div className="absolute inset-0 flex flex-col">
          <LayeredIllustratedMapView
            worldTitle={worldTitle}
            worldTimeMinutes={displayMinutes}
            chronicleDockMode={true}
            forceDayNightOn={isSleepMode}
            regionLightModes={atlasProps.regionLightModes}
            mapSpaces={atlasProps.mapSpaces}
            connections={atlasProps.connections}
            searchCharacters={atlasProps.searchCharacters}
            liveWorldEvents={effectiveMapEvents}
            eventPreview={previewRequest}
            mapPortals={atlasProps.mapPortals}
            tiles={atlasProps.tiles}
            planningRegions={atlasProps.planningRegions}
            activeMapSpaceId={atlasProps.activeMapSpaceId}
            currentMapSpaceId={atlasProps.currentMapSpaceId}
            currentSceneId={atlasProps.currentSceneId}
            initialFocusRegionId={atlasProps.initialFocusRegionId}
            disabled={sleepPhase === "waking"}
            onVisitScene={onVisitSceneDirect}
          />
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center text-sm text-stone-400">
          当前世界尚未绘制大地图
        </div>
      )}

      {/* Subtle ambient starlight & dawn/night sky wash (non-occluding, fades cleanly with sun/moon!) */}
      {isSleepMode && (
        <>
          <div
            className="wg-chronicle-starfield pointer-events-none absolute inset-0 z-[5] transition-opacity duration-200"
            style={{ opacity: Number((nightDepth * 0.72).toFixed(2)) }}
          />
          <div
            className="pointer-events-none absolute inset-0 z-[5]"
            style={{
              background:
                twilightGlow > 0.14
                  ? `radial-gradient(ellipse at 50% 14%, rgba(235, 162, 86, ${(twilightGlow * 0.18).toFixed(3)}) 0%, transparent 56%)`
                  : `radial-gradient(ellipse at 50% 14%, rgba(72, 108, 186, ${(nightDepth * 0.15).toFixed(3)}) 0%, transparent 56%)`,
            }}
          />
        </>
      )}

      {/* Subtle cinematic vignette around edges */}
      <div
        className="pointer-events-none absolute inset-0 z-[6]"
        style={{
          background:
            "radial-gradient(ellipse at center, transparent 60%, rgba(7,8,10,0.48) 100%)",
        }}
      />

      {/* Top-center Celestial Sun/Moon Arc Instrument (Sleep mode) or sleek Obsidian Clock Pill (Book mode) */}
      {isSleepMode ? (
        <div
          className="pointer-events-none absolute left-1/2 top-3.5 z-20 flex w-[min(390px,calc(100%-230px))] -translate-x-1/2 flex-col items-center"
          data-testid="chronicle-timelapse-ribbon"
        >
          <svg
            ref={celestialSvgRef}
            className="pointer-events-auto h-[90px] w-full cursor-ew-resize overflow-visible"
            viewBox="0 0 440 94"
            aria-label="日月流逝轨迹（可拖动回看光影）"
            onPointerDown={(e) => {
              e.stopPropagation();
              setIsScrubbingArc(true);
              e.currentTarget.setPointerCapture(e.pointerId);
              scrubCelestialArc(e.clientX);
            }}
            onPointerMove={(e) => {
              if (!isScrubbingArc) return;
              e.stopPropagation();
              scrubCelestialArc(e.clientX);
            }}
            onPointerUp={(e) => {
              if (isScrubbingArc) {
                e.stopPropagation();
                setIsScrubbingArc(false);
              }
            }}
          >
            <defs>
              <linearGradient id="wgChronicleArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#6b89c9" />
                <stop offset="56%" stopColor="#c98f5c" />
                <stop offset="100%" stopColor="#f6d884" />
              </linearGradient>
              <radialGradient id="wgChronicleMoonGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(182, 210, 255, 0.85)" />
                <stop offset="50%" stopColor="rgba(130, 168, 235, 0.28)" />
                <stop offset="100%" stopColor="rgba(130, 168, 235, 0)" />
              </radialGradient>
              <radialGradient id="wgChronicleSunGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(255, 236, 178, 0.95)" />
                <stop offset="45%" stopColor="rgba(246, 198, 108, 0.35)" />
                <stop offset="100%" stopColor="rgba(246, 198, 108, 0)" />
              </radialGradient>
            </defs>
            {/* Horizon baseline */}
            <line x1="20" y1="74" x2="420" y2="74" stroke="rgba(243,237,226,0.12)" strokeWidth="1" />
            {/* Clean left/right endpoint labels (zero overlap with center readout!) */}
            <text
              x="20"
              y="90"
              fill="rgba(235,228,214,0.52)"
              fontSize="10.5"
              textAnchor="start"
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {fromClock.timeText} {fromClock.phaseLabel}
            </text>
            <text
              x="420"
              y="90"
              fill="rgba(246,223,164,0.74)"
              fontSize="10.5"
              textAnchor="end"
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {toClock.timeText} {toClock.phaseLabel}
            </text>
            {/* Track rail */}
            <path d="M 32 72 Q 220 -16 408 72" fill="none" stroke="rgba(243,237,226,0.14)" strokeWidth="1.5" />
            {/* Active illuminated arc */}
            <path
              d="M 32 72 Q 220 -16 408 72"
              fill="none"
              stroke="url(#wgChronicleArcGrad)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray={arcPathLen}
              strokeDashoffset={Math.round(arcPathLen * (1 - clampedProgress))}
            />
            {/* Moving celestial orb (morphs cleanly between crescent moon and golden sun) */}
            <g transform={`translate(${orbPt.x.toFixed(1)}, ${orbPt.y.toFixed(1)})`}>
              <circle
                r="22"
                fill={sunBlend > 0.45 ? "url(#wgChronicleSunGlow)" : "url(#wgChronicleMoonGlow)"}
              />
              <circle r="6.5" fill="#fff2c8" opacity={sunBlend.toFixed(2)} />
              <path
                d="M 2 -6 A 6.5 6.5 0 1 0 2 6 A 4.8 4.8 0 1 1 2 -6 Z"
                fill="#dce9ff"
                opacity={(1 - sunBlend).toFixed(2)}
              />
            </g>
          </svg>

          <div className="-mt-7 text-center">
            <div className="flex items-baseline justify-center gap-2.5 font-serif text-[23px] font-medium tracking-[0.04em] tabular-nums text-[#fbf4e4] drop-shadow-[0_2px_18px_rgba(0,0,0,0.92)]">
              <span>
                第 {displayClock.day} 天 · {displayClock.timeText}
              </span>
              <span className="font-sans text-[13px] font-normal tracking-[0.08em] text-[#e1c48e]">
                {displayClock.phaseLabel}
              </span>
            </div>
            <div className="pointer-events-auto mt-1 flex items-center justify-center gap-2.5 text-[11.5px] text-[#ebe4d6]/62">
              <span>
                {sleepPhase === "revealed_next_day"
                  ? "新一天已亮起 · 左侧地图已标出今日动静"
                  : timelapseDone
                    ? isFullSleepOnlySpan
                      ? `已越过 8 小时睡梦（${fromClock.timeText} → ${toClock.timeText}）`
                      : `已跨过余下昼夜与 8 小时睡梦（${fromClock.timeText} → 次日 ${toClock.timeText}）`
                    : isFullSleepOnlySpan
                      ? `8 小时睡梦流逝中 · ${fromClock.timeText} → ${toClock.timeText}`
                      : `昼夜流逝中 · ${fromClock.timeText} → 次日 ${toClock.timeText}`}
              </span>
              {sleepPhase !== "waking" && (
                <button
                  type="button"
                  onClick={onReplayTimelapse}
                  title="重播昼夜光影变化"
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#e1c48e]/36 bg-[#0b0c10]/74 px-2.5 py-0.5 text-[11px] text-[#f6dfa4] backdrop-blur-md transition hover:border-[#e1c48e]/72 hover:bg-[#e1c48e]/16"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  <span>重播光影</span>
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div
          className="pointer-events-auto absolute left-1/2 top-3.5 z-20 flex -translate-x-1/2 items-center gap-3 rounded-full border border-[#e1c48e]/24 bg-[#0a0b0f]/86 px-4 py-1.5 text-[12px] text-[#f3ede2] shadow-[0_12px_32px_rgba(0,0,0,0.62)] backdrop-blur-md"
          data-testid="chronicle-timelapse-ribbon"
        >
          <span
            className="inline-block h-2 w-2 shrink-0 rounded-full"
            style={{
              backgroundColor: displayClock.dotColor,
              boxShadow: `0 0 10px ${displayClock.dotColor}`,
            }}
          />
          <strong className="font-serif text-[13px] font-medium tabular-nums text-[#fbf4e4]">
            第 {displayClock.day} 天 · {displayClock.timeText}
          </strong>
          <span className="text-[#e1c48e]">{displayClock.phaseLabel}</span>
          <span className="h-3 w-px bg-white/12" aria-hidden="true" />
          <span className="tabular-nums text-[11.5px] text-[#ebe4d6]/62">
            休息 {formatSleepWindowLabel(sleepStartHour)}
          </span>
        </div>
      )}

      {/* Bottom floating map event dock */}
      <div className="pointer-events-none absolute inset-x-5 bottom-5 z-20 flex flex-wrap items-end justify-between gap-2">
        {sleepPhase === "waking" ? (
          <div className="pointer-events-auto inline-flex items-center gap-2 rounded-[10px] border border-[#e1c48e]/32 bg-[#0a0b0f]/90 px-4 py-2.5 text-[12.5px] text-[#f6e4bc] shadow-[0_16px_40px_rgba(0,0,0,0.72)] backdrop-blur-[18px]">
            <Sparkles className="h-3.5 w-3.5 animate-pulse text-[#f6dfa4]" />
            <span>正在刷新明日大地图上的动静…</span>
          </div>
        ) : sleepPhase === "revealed_next_day" ? (
          <div
            className="pointer-events-auto flex w-full max-w-full flex-col gap-2 rounded-[10px] border border-[#e1c48e]/36 bg-[#0a0b0f]/90 px-4 py-3 shadow-[0_18px_46px_rgba(0,0,0,0.74)] backdrop-blur-[18px]"
            data-testid="chronicle-next-day-markers-bar"
          >
            {previewEvent ? (
              <>
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                    {mapEvents.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        aria-pressed={ev.id === previewEvent.id}
                        data-testid={`chronicle-new-event-chip-${ev.id}`}
                        onClick={() => setPreview((prev) => ({ id: ev.id, revision: prev.revision + 1 }))}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-transparent bg-white/[0.04] px-3 py-1 text-[12px] text-[#ebe4d6]/62 transition hover:bg-white/[0.08] hover:text-[#fbf6ec] aria-pressed:border-[#e1c48e]/56 aria-pressed:bg-[#e1c48e]/16 aria-pressed:text-[#fff2ce]"
                      >
                        <MapPin className="h-3 w-3" />
                        <span className="max-w-[10em] truncate">{ev.locationName || ev.title}</span>
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    data-testid="chronicle-visit-preview"
                    onClick={() => onVisitMapEvent(previewEvent)}
                    className="wg-btn-subtle-outline shrink-0 border-[#e1c48e]/48 px-3 py-1 text-[12px] text-[#fff2ce]"
                  >
                    {previewEvent.sceneId === atlasProps?.currentSceneId ? "看看" : "前往此处"}
                  </button>
                </div>
                <p aria-live="polite" className="text-[13px] leading-[1.65] text-[#f6eedc]">
                  {previewEvent.teaser?.trim() || previewEvent.title}
                </p>
              </>
            ) : (
              <span className="text-xs text-[#ebe4d6]/65">地图上暂时没有新动静。</span>
            )}
          </div>
        ) : !isSleepMode && mapEvents.length > 0 ? (
          <div className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1.5 rounded-[10px] border border-[#e1c48e]/22 bg-[#0a0b0f]/86 px-3.5 py-2 text-[11.5px] shadow-[0_14px_34px_rgba(0,0,0,0.65)] backdrop-blur-md">
            <span className="inline-flex items-center gap-1 text-[#e1c48e]">
              <Compass className="h-3.5 w-3.5" />
              今日大地图：
            </span>
            {mapEvents.map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => onVisitMapEvent(ev)}
                className="inline-flex items-center gap-1 rounded-full border border-[#e1c48e]/26 bg-white/[0.04] px-2.5 py-0.5 text-[11.5px] text-[#f5e7c8] transition hover:border-[#e1c48e]/65 hover:bg-[#e1c48e]/16"
              >
                <span>{ev.locationName}</span>
                <span className="max-w-[120px] truncate text-[#ebe4d6]/60">
                  · {ev.title}
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
});

export function DailyChronicleModal({
  open,
  mode,
  autoTriggeredSleep,
  initialSettingsOpen = false,
  worldTitle,
  currentSceneTitle,
  currentTotalMinutes,
  dailyChronicle,
  dailyMapEventCount = DEFAULT_DAILY_MAP_EVENT_COUNT,
  modelLabel,
  liveWorldEvents,
  worldCharacters,
  scenesById,
  atlasProps,
  planningDay,
  planError,
  onClose,
  onChangeDailyMapEventCount,
  onUpdateSettings,
  onPlanTodayNow,
  onSettleToday,
  onCompleteSleepAndWake,
  onVisitMapEvent,
  onSwitchToSleep,
}: Props) {
  const [selectedDayNumber, setSelectedDayNumber] = useState<number>(
    dailyChronicle.chapters.length > 0
      ? dailyChronicle.chapters[dailyChronicle.chapters.length - 1].dayNumber
      : dailyChronicle.dayNumber,
  );
  const [settingsDrawerOpen, setSettingsDrawerOpen] = useState(false);
  const [openedDirectToSettings, setOpenedDirectToSettings] = useState(false);
  const [draftSleepHour, setDraftSleepHour] = useState(
    dailyChronicle.sleepSchedule.sleepStartHour,
  );
  const [draftMapEventCount, setDraftMapEventCount] = useState(() =>
    normalizeDailyMapEventCount(dailyMapEventCount),
  );
  const [draftNarrator, setDraftNarrator] = useState(dailyChronicle.narratorPreference);
  const [draftFocusIds, setDraftFocusIds] = useState<string[]>(
    dailyChronicle.focusCharacterIds || [],
  );
  const [rosterPickerOpen, setRosterPickerOpen] = useState(false);
  const [rosterQuery, setRosterQuery] = useState("");
  const [overlapFilter, setOverlapFilter] = useState<"all" | "night">("all");
  const [draggingBand, setDraggingBand] = useState(false);

  // Sleep settlement & transition state
  const [settling, setSettling] = useState(false);
  const [waking, setWaking] = useState(false);
  const [wakeIssue, setWakeIssue] = useState<string | null>(null);
  const attemptStart = useRef(0);
  const [settledChapter, setSettledChapter] = useState<DailyChronicleChapter | null>(null);
  const [revealedDayNumber, setRevealedDayNumber] = useState<number | null>(null);
  const [streamingPreview, setStreamingPreview] = useState("");
  const [sleepError, setSleepError] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [replayNonce, setReplayNonce] = useState(0);

  // Freeze timelapse start/end minutes when entering sleep mode so clock advance doesn't jitter animation
  const [timelapseWindow, setTimelapseWindow] = useState<{ from: number; to: number }>({
    from: currentTotalMinutes,
    to: currentTotalMinutes + 480,
  });

  const abortRef = useRef<AbortController | null>(null);
  const scrollPaneRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);

  const allCharacters = useMemo(
    () =>
      (Object.values(worldCharacters || {}) as WorldCharacterState[]).filter((c) =>
        Boolean(c?.id && c?.name),
      ),
    [worldCharacters],
  );

  const previewOverlaps = useMemo(() => {
    const previewAdv = computeSleepSettlementAdvance(currentTotalMinutes, draftSleepHour);
    const map = computeAllCharacterAwakeOverlaps({
      worldCharacters,
      dayStartMinutes: previewAdv.wakeTotalMinutes,
      nextSleepAtMinutes: previewAdv.nextAutoSleepAtMinutes,
    });
    return Object.values(map);
  }, [currentTotalMinutes, draftSleepHour, worldCharacters]);

  // A late reply from a closed book or superseded attempt must not change the next one.
  useEffect(() => () => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, [open, mode]);

  // Sync state when modal opens / closes
  useEffect(() => {
    setSettling(false);
    setWaking(false);
    setWakeIssue(null);
    if (!open) {
      setSettingsDrawerOpen(false);
      setOpenedDirectToSettings(false);
      setRosterPickerOpen(false);
      setRosterQuery("");
      setRevealedDayNumber(null);
      setSettledChapter(null);
      setStreamingPreview("");
      setSleepError(null);
      return;
    }
    setDraftSleepHour(dailyChronicle.sleepSchedule.sleepStartHour);
    setDraftMapEventCount(normalizeDailyMapEventCount(dailyMapEventCount));
    setDraftNarrator(dailyChronicle.narratorPreference);
    setDraftFocusIds(dailyChronicle.focusCharacterIds || []);
    const startInSettings = Boolean(initialSettingsOpen && mode === "book");
    setSettingsDrawerOpen(startInSettings);
    setOpenedDirectToSettings(startInSettings);
    setRosterPickerOpen(false);
    setRosterQuery("");
    setSleepError(null);

    if (mode === "sleep") {
      const adv = computeSleepSettlementAdvance(
        currentTotalMinutes,
        dailyChronicle.sleepSchedule.sleepStartHour,
      );
      setTimelapseWindow({
        from: currentTotalMinutes,
        to: adv.wakeTotalMinutes,
      });
      setReplayNonce((n) => n + 1);
      setRevealedDayNumber(null);
      setSelectedDayNumber(dailyChronicle.dayNumber);
    } else {
      const latestChapter = dailyChronicle.chapters[dailyChronicle.chapters.length - 1];
      setSelectedDayNumber(latestChapter ? latestChapter.dayNumber : dailyChronicle.dayNumber);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, initialSettingsOpen]);

  // Esc closes roster popover / settings drawer first (then modal if allowed)
  const cancelSettings = useCallback(() => {
    setDraftNarrator(dailyChronicle.narratorPreference);
    setDraftSleepHour(dailyChronicle.sleepSchedule.sleepStartHour);
    setDraftMapEventCount(normalizeDailyMapEventCount(dailyMapEventCount));
    setDraftFocusIds(dailyChronicle.focusCharacterIds || []);
    setSettingsDrawerOpen(false);
    if (openedDirectToSettings) {
      setOpenedDirectToSettings(false);
      onClose();
    }
  }, [dailyChronicle, dailyMapEventCount, onClose, openedDirectToSettings]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (rosterPickerOpen) {
        e.preventDefault();
        e.stopPropagation();
        setRosterPickerOpen(false);
      } else if (settingsDrawerOpen) {
        e.preventDefault();
        e.stopPropagation();
        cancelSettings();
      } else if (!waking && (!autoTriggeredSleep || revealedDayNumber !== null || mode === "book")) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, rosterPickerOpen, settingsDrawerOpen, waking, autoTriggeredSleep, revealedDayNumber, mode, onClose, cancelSettings]);

  // Elapsed timer while LLM is writing or planning next day
  useEffect(() => {
    if (!settling && !waking) {
      setElapsedSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - attemptStart.current) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [settling, waking]);

  // Gentle auto-scroll during live streaming (only if player hasn't scrolled up to read)
  useEffect(() => {
    if (!settling || !streamingPreview || !stickToBottomRef.current) return;
    const el = scrollPaneRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [settling, streamingPreview]);

  const beginAttempt = useCallback(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    attemptStart.current = Date.now();
    setElapsedSeconds(0);
    setWakeIssue(null);
    return controller;
  }, []);

  const cancelAttempt = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (waking) {
      setWaking(false);
      setWakeIssue("已取消生成明日事件。今晚的记录仍在，尚未跨天。");
    } else {
      setSettling(false);
      setSleepError("已取消落笔，尚未跨天。可以重试，或不记录这一天直接醒来。");
    }
  };

  const runSettleToday = useCallback(async () => {
    const controller = beginAttempt();
    setSettling(true);
    setStreamingPreview("");
    setSleepError(null);
    stickToBottomRef.current = true;
    try {
      const chapter = await onSettleToday({
        signal: controller.signal,
        onStreamDelta: (accumulatedPreview) => {
          if (!controller.signal.aborted) {
            setStreamingPreview(accumulatedPreview);
          }
        },
      });
      if (!controller.signal.aborted) {
        setSettledChapter(chapter);
        setSelectedDayNumber(chapter.dayNumber);
      }
    } catch (err: any) {
      if (!controller.signal.aborted) {
        setSleepError(err?.message || "今晚的故事书未能顺利写完，请重试。");
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setSettling(false);
      }
    }
  }, [beginAttempt, onSettleToday]);

  // Auto-trigger streaming storybook settlement when entering sleep mode
  useEffect(() => {
    if (!open || mode !== "sleep" || waking || revealedDayNumber !== null) return;
    if (settledChapter && settledChapter.dayNumber === dailyChronicle.dayNumber) return;
    setSettledChapter(null);
    void runSettleToday();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, dailyChronicle.dayNumber, revealedDayNumber]);

  // Combine archived chapters + just-settled (not yet committed) chapter into continuous timeline
  const allChapters = useMemo(() => {
    const map = new Map<number, DailyChronicleChapter>();
    for (const ch of dailyChronicle.chapters) {
      map.set(ch.dayNumber, ch);
    }
    if (settledChapter && !map.has(settledChapter.dayNumber)) {
      map.set(settledChapter.dayNumber, settledChapter);
    }
    return [...map.values()].sort((a, b) => a.dayNumber - b.dayNumber);
  }, [dailyChronicle.chapters, settledChapter]);

  const activeChapter = useMemo(
    () => allChapters.find((ch) => ch.dayNumber === selectedDayNumber) || null,
    [allChapters, selectedDayNumber],
  );

  const isViewingLiveWriting =
    mode === "sleep" &&
    revealedDayNumber === null &&
    settling &&
    selectedDayNumber === dailyChronicle.dayNumber;

  const mapEvents = useMemo(
    () => dailyChronicle.todayEvents.filter((e) => e.delivery === "map" &&
      (e.status === "active" || e.status === "engaged") && scenesById[e.sceneId]),
    [dailyChronicle.todayEvents, scenesById],
  );

  const sleepPhase: "idle" | "settling" | "ready_to_wake" | "waking" | "revealed_next_day" =
    mode !== "sleep"
      ? "idle"
      : revealedDayNumber !== null
        ? "revealed_next_day"
        : waking
          ? "waking"
          : settling
            ? "settling"
            : "ready_to_wake";

  const handleVisitEventFromAtlas = useCallback(
    (ev: DailyWorldEvent) => {
      onClose();
      onVisitMapEvent(ev);
    },
    [onClose, onVisitMapEvent],
  );

  const handleVisitSceneFromAtlas = useCallback(
    (sceneId: string, origin: { clientX: number; clientY: number }) => {
      if (waking) return;
      onClose();
      atlasProps?.onVisitScene?.(sceneId, origin);
    },
    [atlasProps, onClose, waking],
  );

  const handleReplayTimelapse = useCallback(() => {
    setReplayNonce((n) => n + 1);
  }, []);

  const filteredRosterCharacters = useMemo(() => {
    const q = rosterQuery.trim().toLowerCase();
    if (!q) return allCharacters;
    return allCharacters.filter((c) => c.name.toLowerCase().includes(q));
  }, [allCharacters, rosterQuery]);

  const filteredOverlapRows = useMemo(
    () =>
      previewOverlaps.filter((ov) =>
        overlapFilter === "night" ? ov.sunlightRestricted || ov.activeDuringPlayerSleep : true,
      ),
    [previewOverlaps, overlapFilter],
  );

  if (!open) return null;

  const toggleFocus = (charId: string) => {
    setDraftFocusIds((prev) =>
      prev.includes(charId)
        ? prev.filter((id) => id !== charId)
        : prev.length >= 3
          ? [...prev.slice(1), charId]
          : [...prev, charId],
    );
  };

  const modelInfo = modelLabel && (
    <span className="block max-w-full break-all text-[11px] text-[#ebe4d6]/75" data-testid="chronicle-model-label">
      文本模型：{modelLabel}
    </span>
  );
  const canWakeNextDay = !settling && (Boolean(settledChapter) || Boolean(sleepError));

  const handleWakeNextDay = async (skipNextDayEvents = false) => {
    if (!canWakeNextDay || revealedDayNumber !== null) return;
    const controller = beginAttempt();
    setRosterPickerOpen(false);
    setWaking(true);
    setSleepError(null);
    const activeSettled = settledChapter;
    const currentDayBeforeWake = dailyChronicle.dayNumber;
    try {
      const wakeResult = await onCompleteSleepAndWake({
        chapter: activeSettled ?? null,
        skipNextDayEvents,
        nextSleepStartHour: draftSleepHour,
        focusCharacterIds: draftFocusIds,
        narratorPreference: draftNarrator,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        const nextDay =
          wakeResult?.nextDayNumber ??
          (activeSettled ? activeSettled.dayNumber + 1 : currentDayBeforeWake + 1);
        if (skipNextDayEvents) {
          onClose();
          return;
        }
        setRevealedDayNumber(nextDay);
        // Keep the settled day visible on the right when available; otherwise show the new day cleanly.
        setSelectedDayNumber(activeSettled ? activeSettled.dayNumber : nextDay);
      }
    } catch (err: any) {
      if (!controller.signal.aborted) {
        const message = err?.message || "迎接明天时出了点问题，请重试。";
        if (activeSettled) setWakeIssue(message);
        else setSleepError(message);
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setWaking(false);
      }
    }
  };

  const handleSaveSettings = (keepOpenInBook = false) => {
    onChangeDailyMapEventCount?.(normalizeDailyMapEventCount(draftMapEventCount));
    onUpdateSettings({
      sleepStartHour: draftSleepHour,
      configured: true,
      narratorPreference: draftNarrator,
      focusCharacterIds: draftFocusIds,
    });
    setSettingsDrawerOpen(false);
    if (openedDirectToSettings && !keepOpenInBook) {
      setOpenedDirectToSettings(false);
      onClose();
    } else {
      setOpenedDirectToSettings(false);
    }
  };

  const countChapterChars = (ch: DailyChronicleChapter) =>
    ch.entries.reduce((sum, entry) => sum + entry.story.replace(/\s+/g, "").length, 0);

  const renderChapterEditorial = (chapter: DailyChronicleChapter) => {
    return (
      <div className="space-y-6 pb-6" data-testid={`chronicle-chapter-day-${chapter.dayNumber}`}>
        {/* Camera-cut era / light-novel entries (separated cleanly by 地点 · 人物, zero pretentious titles) */}
        <div className="space-y-6">
          {chapter.entries.map((entry, idx) => {
            const isPlayerCentered =
              entry.kind === "engaged_event" || entry.kind === "casual_talk";
            const cutLocation = entry.locationName || (!entry.actorNames.length ? entry.title : "");
            const cutActors = entry.actorNames.join("、");
            return (
              <article
                key={entry.id}
                data-testid={`chronicle-entry-${idx}`}
                className={`${idx > 0 ? "border-t border-white/[0.07] pt-6" : ""} ${
                  isPlayerCentered
                    ? "border-l-2 border-[#e1c48e]/46 pl-4"
                    : "border-l-2 border-[#a7c4f2]/28 pl-4"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[13px]">
                    {cutLocation && (
                      <span className="font-medium text-[#f6e4bc]">
                        {cutLocation}
                      </span>
                    )}
                    {cutLocation && cutActors && (
                      <span className="text-[#ebe4d6]/45" aria-hidden="true">
                        ·
                      </span>
                    )}
                    {cutActors && <span className="text-[#ebe4d6]/72">{cutActors}</span>}
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] ${
                      isPlayerCentered
                        ? "bg-[#e1c48e]/12 text-[#e1c48e]/85"
                        : "bg-[#a7c4f2]/12 text-[#bad0f5]/82"
                    }`}
                  >
                    {entry.participationLabel}
                  </span>
                </div>

                {renderEraChronicleLines(entry.story)}

                {entry.highlights.length > 0 && (
                  <div className="mt-3 space-y-1 border-l-2 border-[#e1c48e]/38 pl-3">
                    {entry.highlights.map((h, i) => (
                      <p key={i} className="text-[12.5px] leading-[1.68] text-[#f2dfb4]/90">
                        「{h.replace(/^[“"「]|[”"」]$/g, "")}」
                      </p>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>

        {/* Subtle living character evolutions block */}
        {chapter.evolutions.length > 0 && (
          <section className="rounded-[8px] border border-[#e1c48e]/18 bg-gradient-to-b from-[#e1c48e]/[0.055] to-[#e1c48e]/[0.015] p-4">
            <div className="text-[12px] font-medium text-[#e1c48e]">
              {chapter === settledChapter && revealedDayNumber === null
                ? "今日变化（迎接明天后写入人物档案）" : "今日变化（已写入人物档案）"}
            </div>
            <div className="mt-2.5 space-y-2.5">
              {chapter.evolutions.map((ev) => (
                <div
                  key={ev.characterId || ev.characterName}
                  className="border-l-[1.5px] border-[#e1c48e]/36 pl-3 text-[12.5px] leading-[1.65]"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-[#fbf6ec]">{ev.characterName}</span>
                    {ev.currentCondition && ev.currentCondition !== "无" && (
                      <span className="rounded bg-[#e1c48e]/14 px-1.5 py-0.5 text-[10.5px] text-[#f6dfa4]">
                        {ev.currentCondition}
                      </span>
                    )}
                  </div>
                  {ev.livingImpression && (
                    <div className="mt-0.5 text-[#f0eade]/84">
                      {ev.livingImpression.replace(/^[“"「]|[”"」]$/g, "")}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => {
              if (scrollPaneRef.current) {
                scrollPaneRef.current.scrollTop = 0;
              }
            }}
            className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-[11px] text-[#ebe4d6]/55 transition hover:border-[#e1c48e]/40 hover:text-[#f6dfa4]"
          >
            回到本日开头 ↑
          </button>
        </div>
      </div>
    );
  };

  // Build day selector pills (all past chapters + today if currently writing)
  const dayPills: Array<{ dayNumber: number; writing?: boolean }> = allChapters.map((ch) => ({
    dayNumber: ch.dayNumber,
  }));
  if (
    mode === "sleep" &&
    revealedDayNumber === null &&
    !dayPills.some((p) => p.dayNumber === dailyChronicle.dayNumber)
  ) {
    dayPills.push({ dayNumber: dailyChronicle.dayNumber, writing: settling });
  }

  const canClose = !waking && (!autoTriggeredSleep || revealedDayNumber !== null || mode === "book");
  const streamingCharCount = streamingPreview
    .replace(/^##\s+.*$/gm, "")
    .replace(/\s+/g, "").length;
  const streamingCuts = parseStreamingChronicleCuts(streamingPreview);

  const updateSleepHourFromBand = (clientX: number, rect: DOMRect) => {
    const ratio = Math.max(0, Math.min(0.999, (clientX - rect.left) / Math.max(1, rect.width)));
    setDraftSleepHour(Math.floor(ratio * 24));
  };

  const activeWordCountLabel = isViewingLiveWriting
    ? streamingCharCount > 0
      ? `约 ${streamingCharCount.toLocaleString("zh-CN")} 字 · ${elapsedSeconds}s`
      : `落笔中 · ${elapsedSeconds}s`
    : activeChapter
      ? `约 ${countChapterChars(activeChapter).toLocaleString("zh-CN")} 字 · ${activeChapter.entries.length} 段记录`
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === "sleep" ? "入夜与世界故事书" : "世界故事书"}
      data-testid="daily-chronicle-modal"
      data-chronicle-mode={mode}
      data-sleep-phase={sleepPhase}
      className="fixed inset-0 z-[85] flex flex-col bg-[#07080a] text-[#f3ede2] lg:flex-row"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Left (~58%): Real 3D Living Atlas with Celestial Sun/Moon Arc & 8-hour GPU lighting timelapse */}
      <section className="relative flex h-[42vh] min-h-[260px] w-full shrink-0 flex-col border-b border-[#e1c48e]/14 lg:h-full lg:w-[58%] lg:border-b-0 lg:border-r">
        <ChronicleAtlasPane
          worldTitle={worldTitle}
          mode={mode}
          sleepStartHour={dailyChronicle.sleepSchedule.sleepStartHour}
          sleepPhase={sleepPhase}
          timelapseFromMinutes={timelapseWindow.from}
          timelapseToMinutes={timelapseWindow.to}
          replayNonce={replayNonce}
          currentTotalMinutes={currentTotalMinutes}
          dayNumber={dailyChronicle.dayNumber}
          revealedDayNumber={revealedDayNumber}
          liveWorldEvents={liveWorldEvents}
          mapEvents={mapEvents}
          atlasProps={atlasProps}
          onReplayTimelapse={handleReplayTimelapse}
          onVisitMapEvent={handleVisitEventFromAtlas}
          onVisitSceneDirect={handleVisitSceneFromAtlas}
        />
      </section>

      {/* Right (~42%): Redesigned Editorial Storybook Curtain */}
      <aside
        className="relative flex min-h-0 flex-1 flex-col bg-gradient-to-b from-[#0b0c10] to-[#090a0e] lg:w-[42%]"
        data-testid="chronicle-story-pane"
      >
        {/* Right Header */}
        <header className="flex shrink-0 items-center justify-between gap-3 px-6 pb-0 pt-4">
          <h2 className="truncate font-serif text-[17px] font-medium tracking-[0.04em] text-[#fbf6ec]">
            {worldTitle} · 故事书
          </h2>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              data-testid="daily-settings-toggle"
              disabled={waking}
              aria-label="作息与叙事偏好"
              title="作息与叙事偏好"
              onClick={() => (settingsDrawerOpen ? cancelSettings() : setSettingsDrawerOpen(true))}
              className={`rounded-md px-2 py-1 text-[12px] transition ${
                settingsDrawerOpen
                  ? "bg-[#e1c48e]/10 text-[#f6dfa4]"
                  : "text-[#ebe4d6]/58 hover:bg-[#e1c48e]/[0.08] hover:text-[#f6dfa4]"
              }`}
            >
              作息与偏好
            </button>
            {canClose && (
              <button
                type="button"
                aria-label="关闭故事书"
                data-testid="daily-chronicle-close"
                onClick={onClose}
                className="wg-icon-circle-btn h-[30px] w-[30px]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </header>

        {/* Gold-Underlined Bookmark Day Tabs */}
        <nav
          aria-label="往日篇章"
          data-testid="chronicle-day-strip"
          className="flex shrink-0 items-center gap-4 overflow-x-auto border-b border-[#f3ede2]/10 px-6 pt-2.5"
        >
          {dayPills.length > 0 ? (
            dayPills.map((pill) => {
              const active = selectedDayNumber === pill.dayNumber;
              return (
                <button
                  key={pill.dayNumber}
                  type="button"
                  data-testid={`chronicle-day-pill-${pill.dayNumber}`}
                  onClick={() => setSelectedDayNumber(pill.dayNumber)}
                  className={`relative shrink-0 pb-2.5 text-[13px] transition ${
                    active
                      ? "font-medium text-[#f6dfa4]"
                      : "text-[#ebe4d6]/58 hover:text-[#fbf6ec]"
                  }`}
                >
                  <span>
                    第 {pill.dayNumber} 天{pill.writing ? " · 落笔中" : ""}
                  </span>
                  {active && (
                    <span
                      className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-gradient-to-r from-[#f6dfa4] to-[#e1c48e]/45"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })
          ) : (
            <span className="relative pb-2.5 text-[13px] font-medium text-[#f6dfa4]">
              第 {dailyChronicle.dayNumber} 天
              <span
                className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-gradient-to-r from-[#f6dfa4] to-[#e1c48e]/45"
                aria-hidden="true"
              />
            </span>
          )}
          {activeWordCountLabel && (
            <span className="ml-auto shrink-0 pb-2.5 text-[11px] tabular-nums text-[#ebe4d6]/36">
              {activeWordCountLabel}
            </span>
          )}
        </nav>

        {/* Main Continuous Reading Scroll */}
        <div
          ref={scrollPaneRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            stickToBottomRef.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 64;
          }}
          className="wg-chronicle-scrollbar relative min-h-0 flex-1 overflow-y-auto px-6 py-6"
          data-testid="chronicle-scroll-body"
        >
          {/* Error Banner */}
          {sleepError && (
            <div className="mb-4 rounded-lg border border-red-400/35 bg-red-950/35 p-3.5 text-[12.5px] text-red-100" data-testid="chronicle-sleep-error">
              <div>{sleepError}</div>
              {!settledChapter && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={settling || waking}
                    onClick={() => void runSettleToday()}
                    className="rounded-md border border-red-200/35 bg-red-200/10 px-3 py-1 text-[11.5px] text-red-100 hover:bg-red-200/20 disabled:opacity-45"
                  >
                    重新落笔这一天
                  </button>
                  {mode === "sleep" && (
                    <button
                      type="button"
                      data-testid="chronicle-skip-to-next-day-button"
                      disabled={settling || waking}
                      onClick={() => void handleWakeNextDay()}
                      className="rounded-md border border-[#e1c48e]/45 bg-[#e1c48e]/14 px-3 py-1 text-[11.5px] text-[#fff2ce] hover:bg-[#e1c48e]/24 disabled:opacity-45"
                    >
                      跳过记录，直接迎接第 {dailyChronicle.dayNumber + 1} 天
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Live Streaming Prose View (during nightly settlement) */}
          {isViewingLiveWriting ? (
            <div className="space-y-5" data-testid="chronicle-streaming-view">
              <div className="flex items-center justify-between border-b border-[#e1c48e]/14 pb-3">
                <div className="flex items-center gap-2 text-[12.5px] text-[#f4e0b1]">
                  <Sparkles className="h-3.5 w-3.5 animate-pulse text-[#f6dfa4]" />
                  <span>
                    夜色流过，第 {dailyChronicle.dayNumber} 天见闻正在落笔…
                  </span>
                </div>
              </div>

              {streamingCuts.length > 0 ? (
                <div className="space-y-6">
                  {streamingCuts.map((cut, cIdx) => {
                    const isLastCut = cIdx === streamingCuts.length - 1;
                    return (
                      <article
                        key={cIdx}
                        className={`${cIdx > 0 ? "border-t border-white/[0.07] pt-6" : ""} border-l-2 border-[#e1c48e]/42 pl-4`}
                      >
                        {(cut.location || cut.actors) && (
                          <div className="flex flex-wrap items-center gap-1.5 pb-2.5 text-[13px]">
                            {cut.location && (
                              <span className="font-medium text-[#f6e4bc]">
                                {cut.location}
                              </span>
                            )}
                            {cut.location && cut.actors && (
                              <span className="text-[#ebe4d6]/45" aria-hidden="true">
                                ·
                              </span>
                            )}
                            {cut.actors && <span className="text-[#ebe4d6]/72">{cut.actors}</span>}
                            {isLastCut && !cut.body && (
                              <span className="ml-0.5 inline-block h-3.5 w-[2px] animate-pulse bg-[#e7cf9a] align-middle" />
                            )}
                          </div>
                        )}
                        {cut.body ? renderEraChronicleLines(cut.body, isLastCut) : null}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <Moon className="h-6 w-6 animate-pulse text-[#e1c48e]" />
                  <p className="mt-3 font-serif text-[14px] text-[#f5e7c6]">
                    趁着今夜流转的光影，把这一天写下来……
                  </p>
                  <p className="mt-1.5 text-[11.5px] text-[#ebe4d6]/52">
                    左侧大地图的光影会先带你跨过余下昼夜与睡梦，文字马上接上。
                  </p>
                </div>
              )}
            </div>
          ) : activeChapter ? (
            renderChapterEditorial(activeChapter)
          ) : (
            /* Day 1 before first sleep: calm atmospheric live page */
            <div className="space-y-6 py-2">
              <div className="border-b border-[#e1c48e]/14 pb-4">
                <h3 className="font-serif text-[18px] font-medium text-[#fbf6ec]">
                  第 {dailyChronicle.dayNumber} 天 · 尚未入夜
                </h3>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-[12px] font-medium text-[#e1c48e]">
                    此刻大地图上的动静
                  </div>
                  {planningDay && (
                    <span className="text-[11px] text-[#ebe4d6]/52">正在听风声…</span>
                  )}
                </div>
                {planError && (
                  <div className="rounded-lg border border-red-400/30 bg-red-950/30 px-3 py-2 text-[11.5px] text-red-200">
                    {planError}
                  </div>
                )}
                {mapEvents.length === 0 ? (
                  <p className="text-[12.5px] text-[#ebe4d6]/55">
                    {planningDay
                      ? "正在为今天安排大地图上的去处与动静……"
                      : "这一刻大地图上还很安静。也可以在右上角「作息与偏好」里重新安排今日动静。"}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {mapEvents.map((ev) => {
                      const alreadyEngaged = ev.status === "engaged" || ev.transcript.length > 0;
                      return (
                        <div
                          key={ev.id}
                          className="border-l-2 border-[#e1c48e]/42 bg-white/[0.02] py-2.5 pl-4 pr-3"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#e1c48e]/85">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3 w-3" />
                              {ev.locationName}
                            </span>
                            <span className="flex items-center gap-1.5 text-[#ebe4d6]/55">
                              <span>{ev.actorNames.join("、")}</span>
                              {alreadyEngaged && (
                                <span className="rounded-full bg-emerald-300/14 px-2 py-0.5 text-[10px] text-emerald-200">
                                  已参与
                                </span>
                              )}
                            </span>
                          </div>
                          <div className="mt-1 text-[14px] font-medium text-[#fbf6ec]">
                            {ev.title}
                          </div>
                          <p className="mt-1 text-[12.5px] leading-[1.7] text-[#ebe4d6]/72">
                            {ev.teaser || ev.premise}
                          </p>
                          <div className="mt-2.5 flex justify-end">
                            <button
                              type="button"
                              onClick={() => handleVisitEventFromAtlas(ev)}
                              className="wg-btn-subtle-outline border-[#e1c48e]/42 px-2.5 py-1 text-[11.5px] text-[#fff2ce]"
                            >
                              {alreadyEngaged ? "再次前往" : "前往此处"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {mode === "book" && onSwitchToSleep && (
                <div className="pt-2">
                  <button
                    type="button"
                    data-testid="daily-book-turn-in-button"
                    onClick={onSwitchToSleep}
                    className="wg-btn-gold-glass px-4 py-2 text-[12.5px] tracking-[0.04em]"
                  >
                    <Moon className="h-3.5 w-3.5" />
                    <span>提前入夜休息，写下今天的故事书</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Clean Bottom Footer for Sleep Mode (with Searchable Full-Roster Picker!) */}
        {mode === "sleep" && (
          <footer className="relative shrink-0 space-y-3 border-t border-[#f3ede2]/10 bg-[#090a0e]/96 px-6 py-4">
            {/* Searchable All-Roster Character Picker Popover (zero 8-character cap!) */}
            {rosterPickerOpen && revealedDayNumber === null && (
              <div
                data-testid="chronicle-roster-picker-popover"
                className="absolute inset-x-6 bottom-[calc(100%+8px)] z-40 flex flex-col gap-2.5 rounded-[10px] border border-[#e1c48e]/30 bg-[#0b0c11]/97 p-3 shadow-[0_20px_52px_rgba(0,0,0,0.82)] backdrop-blur-[20px]"
              >
                <div className="flex items-center justify-between text-[12px] text-[#f6e7c5]">
                  <span>选择明天更想遇见的人物（最多 3 位）</span>
                  <button
                    type="button"
                    onClick={() => setRosterPickerOpen(false)}
                    className="rounded px-1.5 py-0.5 text-[11.5px] text-[#ebe4d6]/62 transition hover:bg-[#e1c48e]/10 hover:text-[#f6dfa4]"
                  >
                    完成
                  </button>
                </div>
                <input
                  type="text"
                  value={rosterQuery}
                  onChange={(e) => setRosterQuery(e.target.value)}
                  placeholder="按名字搜索全部角色…"
                  autoFocus
                  className="w-full rounded-[6px] border border-[#f3ede2]/12 bg-black/45 px-2.5 py-1.5 text-[12px] text-[#fbf6ec] outline-none placeholder:text-[#ebe4d6]/38 focus:border-[#e1c48e]/55"
                />
                <div className="wg-chronicle-scrollbar flex max-h-[144px] flex-wrap gap-1.5 overflow-y-auto pr-1">
                  {filteredRosterCharacters.length === 0 ? (
                    <span className="py-2 text-[11.5px] text-[#ebe4d6]/45">没有找到匹配的角色</span>
                  ) : (
                    filteredRosterCharacters.map((c) => {
                      const picked = draftFocusIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => toggleFocus(c.id)}
                          className={`rounded-full border px-2.5 py-1 text-[11.5px] transition ${
                            picked
                              ? "border-[#e1c48e]/68 bg-[#e1c48e]/18 text-[#fff2ce]"
                              : "border-[#f3ede2]/12 bg-white/[0.03] text-[#f3ede2]/78 hover:border-[#e1c48e]/45 hover:text-[#fff3d1]"
                          }`}
                        >
                          {c.name}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {revealedDayNumber !== null ? (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 text-[12.5px] text-[#ebe4d6]/60">
                  <strong className="font-medium text-[#f6dfa4]">第 {revealedDayNumber} 天已亮起。</strong>
                  <span className="ml-1">
                    {mapEvents.length > 0 ? "可点左侧事件前往，或原地醒来。" : "可原地醒来。"}
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="daily-wake-return-button"
                  onClick={onClose}
                  className="wg-btn-gold-glass shrink-0 px-4 py-2 text-[13px] tracking-[0.04em]"
                >
                  <span>醒来回到「{currentSceneTitle}」</span>
                </button>
              </div>
            ) : waking || wakeIssue ? (
              <div className="flex flex-wrap items-center justify-end gap-2" data-testid="chronicle-wake-controls">
                <span role="status" className="mr-auto min-w-0 break-words text-[12.5px] tabular-nums text-[#f6e4bc]">
                  {modelInfo}
                  {waking ? `正在生成第 ${dailyChronicle.dayNumber + 1} 天的地图事件 · ${elapsedSeconds} 秒` : wakeIssue}
                </span>
                {waking && (
                  <button type="button" data-testid="chronicle-wake-cancel" onClick={cancelAttempt}
                    className="shrink-0 rounded px-3 py-2 text-[12px] text-[#ebe4d6]/80 hover:bg-white/10">取消</button>
                )}
                <button type="button" data-testid="chronicle-wake-retry" onClick={() => void handleWakeNextDay()}
                  title="只重新生成明日事件，不重写今晚的记录"
                  className="shrink-0 rounded border border-[#e1c48e]/35 px-3 py-2 text-[12px] text-[#f6e4bc] hover:bg-[#e1c48e]/10">重试</button>
                <button type="button" data-testid="chronicle-wake-skip" onClick={() => void handleWakeNextDay(true)}
                  title="保留今晚的记录和人物变化，醒来后可在作息与偏好里重新安排事件"
                  className="wg-btn-gold-glass shrink-0 px-3 py-2 text-[12px]">跳过事件，直接醒来</button>
              </div>
            ) : (
              <>
                {allCharacters.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-0.5 text-[11.5px] text-[#ebe4d6]/58">
                      明天更想遇见：
                    </span>
                    {draftFocusIds.map((id) => {
                      const ch = allCharacters.find((c) => c.id === id);
                      if (!ch) return null;
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => toggleFocus(ch.id)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#e1c48e]/52 bg-[#e1c48e]/15 px-2.5 py-0.5 text-[11.5px] text-[#fff2ce] transition hover:border-[#e1c48e]/80"
                        >
                          <span>{ch.name}</span>
                          <span className="opacity-65">×</span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      data-testid="chronicle-roster-picker-trigger"
                      onClick={() => setRosterPickerOpen((v) => !v)}
                      className="rounded-full border border-dashed border-[#f3ede2]/24 bg-transparent px-2.5 py-0.5 text-[11.5px] text-[#ebe4d6]/62 transition hover:border-[#e1c48e] hover:text-[#f6dfa4]"
                    >
                      + 选择人物
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button type="button" onClick={() => setSettingsDrawerOpen(true)}
                    className="mr-auto border-b border-[#f3ede2]/16 pb-0.5 text-[11.5px] tabular-nums text-[#ebe4d6]/58 transition hover:border-[#e1c48e] hover:text-[#f6dfa4]">
                    休息 {formatSleepWindowLabel(draftSleepHour)} · 调整作息
                  </button>
                  {settling ? (
                    <>
                      <span className="min-w-0 text-[12px] tabular-nums text-[#f6e4bc]">
                        {modelInfo}正在落笔 · {elapsedSeconds} 秒
                      </span>
                      <button type="button" onClick={cancelAttempt} data-testid="chronicle-stream-cancel-button"
                        className="rounded px-3 py-2 text-[12px] text-[#ebe4d6]/80 hover:bg-white/10">取消</button>
                      <button type="button" onClick={() => void runSettleToday()} data-testid="chronicle-stream-retry-button"
                        className="wg-btn-gold-glass px-3 py-2 text-[12px]">重试落笔</button>
                    </>
                  ) : (
                    <button type="button" data-testid="daily-wake-next-day-button" disabled={!canWakeNextDay}
                      onClick={() => void handleWakeNextDay()}
                      className="wg-btn-gold-glass shrink-0 px-4 py-2 text-[13px] tracking-[0.04em]">
                      {sleepError && !settledChapter ? "跳过记录，" : ""}迎接第 {dailyChronicle.dayNumber + 1} 天
                    </button>
                  )}
                </div>
              </>
            )}
          </footer>
        )}

        {/* Slide-Over Drawer inside Right Pane: Interactive 24h Celestial Schedule Band + Overlap Bars */}
        {settingsDrawerOpen && (
          <div
            className="absolute inset-0 z-30 flex flex-col bg-[#0b0c10]"
            data-testid="daily-settings-drawer"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-[#f3ede2]/10 px-6 py-4">
              <h3 className="font-serif text-[16px] font-medium text-[#fbf6ec]">
                作息与叙事偏好
              </h3>
              <div className="flex items-center gap-2">
                {openedDirectToSettings && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenedDirectToSettings(false);
                      setSettingsDrawerOpen(false);
                    }}
                    className="rounded-md px-2 py-1 text-[11.5px] text-[#ebe4d6]/58 transition hover:bg-[#e1c48e]/10 hover:text-[#f6dfa4]"
                  >
                    翻看故事书
                  </button>
                )}
                <button
                  type="button"
                  aria-label="收起设置"
                  onClick={cancelSettings}
                  className="wg-icon-circle-btn h-[30px] w-[30px]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="wg-chronicle-scrollbar min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
              {/* Interactive 24h Celestial Sleep Schedule Band */}
              <div>
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <strong className="text-[13px] font-medium text-[#f6e7c5]">
                    每日 8 小时睡眠时段
                  </strong>
                  <span className="text-[11.5px] tabular-nums text-[#ebe4d6]/58">
                    {formatHourClock(draftSleepHour)} 睡 → {formatHourClock(getWakeHourForSleepStart(draftSleepHour))} 醒 · 活动 {formatAwakeWindowLabel(draftSleepHour)}
                  </span>
                </div>

                {/* Click/Drag 24h Band */}
                <div
                  data-testid="schedule-band-24h"
                  title="点击或拖动色带调整 8 小时睡眠起点"
                  className="wg-band-24h"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDraggingBand(true);
                    e.currentTarget.setPointerCapture(e.pointerId);
                    updateSleepHourFromBand(e.clientX, e.currentTarget.getBoundingClientRect());
                  }}
                  onPointerMove={(e) => {
                    if (!draggingBand) return;
                    e.stopPropagation();
                    updateSleepHourFromBand(e.clientX, e.currentTarget.getBoundingClientRect());
                  }}
                  onPointerUp={(e) => {
                    if (draggingBand) {
                      e.stopPropagation();
                      setDraggingBand(false);
                    }
                  }}
                >
                  {draftSleepHour + 8 <= 24 ? (
                    <div
                      className="pointer-events-none absolute inset-y-0 flex items-center justify-center border-l-[1.5px] border-r-[1.5px] border-l-[#a7c4f2]/78 border-r-[#f6dfa4]/85 bg-[#080a12]/72 text-[11px] tracking-[0.04em] text-[#dbe7ff]"
                      style={{
                        left: `${(draftSleepHour / 24) * 100}%`,
                        width: `${(8 / 24) * 100}%`,
                      }}
                    >
                      睡眠 8h
                    </div>
                  ) : (
                    <>
                      <div
                        className="pointer-events-none absolute inset-y-0 flex items-center justify-center border-l-[1.5px] border-l-[#a7c4f2]/78 bg-[#080a12]/72 text-[11px] tracking-[0.04em] text-[#dbe7ff]"
                        style={{
                          left: `${(draftSleepHour / 24) * 100}%`,
                          width: `${((24 - draftSleepHour) / 24) * 100}%`,
                        }}
                      >
                        {24 - draftSleepHour >= 3 ? "睡眠" : ""}
                      </div>
                      <div
                        className="pointer-events-none absolute inset-y-0 left-0 flex items-center justify-center border-r-[1.5px] border-r-[#f6dfa4]/85 bg-[#080a12]/72 text-[11px] tracking-[0.04em] text-[#dbe7ff]"
                        style={{
                          width: `${((8 - (24 - draftSleepHour)) / 24) * 100}%`,
                        }}
                      >
                        {8 - (24 - draftSleepHour) >= 3 ? "睡眠 8h" : ""}
                      </div>
                    </>
                  )}
                </div>
                <div className="mt-1.5 flex justify-between text-[10px] tabular-nums text-[#ebe4d6]/36">
                  <span>00:00</span>
                  <span>06:00</span>
                  <span>12:00</span>
                  <span>18:00</span>
                  <span>24:00</span>
                </div>

                {/* Presets + 1-hour Nudge Controls */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {SLEEP_SCHEDULE_PRESETS.map((preset) => {
                      const active = draftSleepHour === preset.sleepStartHour;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setDraftSleepHour(preset.sleepStartHour)}
                          className={`rounded-[7px] border px-2.5 py-1 text-[11.5px] transition ${
                            active
                              ? "border-[#e1c48e]/62 bg-[#e1c48e]/16 text-[#fff2ce]"
                              : "border-[#f3ede2]/12 bg-white/[0.03] text-[#f3ede2]/78 hover:border-[#e1c48e]/45 hover:text-[#fff3d1]"
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setDraftSleepHour((h) => (h + 23) % 24)}
                      className="rounded-[6px] border border-[#f3ede2]/12 bg-white/[0.03] px-2 py-1 text-[11px] text-[#f3ede2]/82 transition hover:border-[#e1c48e]/45 hover:text-[#f6dfa4]"
                    >
                      -1h
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftSleepHour((h) => (h + 1) % 24)}
                      className="rounded-[6px] border border-[#f3ede2]/12 bg-white/[0.03] px-2 py-1 text-[11px] text-[#f3ede2]/82 transition hover:border-[#e1c48e]/45 hover:text-[#f6dfa4]"
                    >
                      +1h
                    </button>
                  </div>
                </div>

                {/* Dual-Layer Visual Character Overlap Mini-Bars */}
                {previewOverlaps.length > 0 && (
                  <div className="mt-3 rounded-[8px] border border-[#f3ede2]/11 bg-black/30 px-3 py-2.5">
                    <div className="mb-2 flex items-center justify-between text-[11px] text-[#ebe4d6]/58">
                      <span>各人物与你的清醒重叠</span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => setOverlapFilter("all")}
                          className={`rounded-full px-2 py-0.5 text-[11px] transition ${
                            overlapFilter === "all"
                              ? "bg-[#e1c48e]/16 text-[#f6dfa4]"
                              : "text-[#ebe4d6]/38 hover:text-[#fbf6ec]"
                          }`}
                        >
                          全部
                        </button>
                        <button
                          type="button"
                          onClick={() => setOverlapFilter("night")}
                          className={`rounded-full px-2 py-0.5 text-[11px] transition ${
                            overlapFilter === "night"
                              ? "bg-[#e1c48e]/16 text-[#f6dfa4]"
                              : "text-[#ebe4d6]/38 hover:text-[#fbf6ec]"
                          }`}
                        >
                          夜行 / 畏光
                        </button>
                      </div>
                    </div>

                    <div
                      className="wg-chronicle-scrollbar flex max-h-[168px] flex-col gap-2 overflow-y-auto pb-3 pr-1.5"
                      style={{
                        maskImage: "linear-gradient(180deg, #000 0%, #000 84%, transparent 100%)",
                        WebkitMaskImage: "linear-gradient(180deg, #000 0%, #000 84%, transparent 100%)",
                      }}
                    >
                      {filteredOverlapRows.length === 0 ? (
                        <div className="py-3 text-center text-[11.5px] text-[#ebe4d6]/45">
                          当前名单中暂无标注夜行或畏光的角色
                        </div>
                      ) : (
                        filteredOverlapRows.map((ov) => {
                          const { baseRanges, overlapRanges } = buildSchedule24hBars(
                            ov.activeStartMinute,
                            ov.activeEndMinute,
                            draftSleepHour,
                          );
                          const isNightChar = ov.sunlightRestricted || ov.activeDuringPlayerSleep;
                          const overlapHours = Math.round(ov.overlapMinutes / 60);
                          const hoursLabel =
                            ov.overlapMinutes <= 0
                              ? "错开"
                              : ov.overlapMinutes < 60
                                ? `重叠 ${ov.overlapMinutes}分`
                                : `重叠 ${overlapHours}h`;
                          return (
                            <div
                              key={ov.characterId}
                              className="grid grid-cols-[152px_1fr_56px] items-center gap-2.5 text-[11.5px]"
                              title={`${ov.characterName}：与你重叠 ${ov.overlapRangesText}`}
                            >
                              <div className="truncate text-[#f3e6c8]">
                                {ov.characterName}
                                {ov.sunlightRestricted && (
                                  <span className="ml-1 text-[10px] text-[#a7c4f2]">夜行</span>
                                )}
                              </div>
                              <div className="relative h-[6px] overflow-hidden rounded-full bg-white/[0.06]">
                                {baseRanges.map((seg, i) => (
                                  <span
                                    key={`b-${i}`}
                                    className="absolute inset-y-0 rounded-full bg-white/[0.13]"
                                    style={{ left: `${seg.left}%`, width: `${seg.width}%` }}
                                  />
                                ))}
                                {overlapRanges.map((seg, i) => (
                                  <span
                                    key={`o-${i}`}
                                    className="absolute inset-y-0 rounded-full"
                                    style={{
                                      left: `${seg.left}%`,
                                      width: `${seg.width}%`,
                                      background: isNightChar
                                        ? "linear-gradient(90deg, rgba(147,184,240,0.62), rgba(186,210,252,0.96))"
                                        : "linear-gradient(90deg, rgba(225,196,142,0.62), rgba(246,223,164,0.96))",
                                    }}
                                  />
                                ))}
                              </div>
                              <div className="text-right text-[10.5px] tabular-nums text-[#ebe4d6]/58">
                                {hoursLabel}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Daily map event count */}
              <div className="space-y-2.5 border-t border-[#f3ede2]/10 pt-5">
                <div className="flex items-baseline justify-between gap-2">
                  <strong className="text-[13px] font-medium text-[#f6e7c5]">
                    每日大地图事件数
                  </strong>
                  <span className="text-[11px] text-[#ebe4d6]/52">
                    {draftMapEventCount === 0
                      ? "关闭（不自动排每日事件）"
                      : `每天 ${draftMapEventCount} 个${draftMapEventCount === DEFAULT_DAILY_MAP_EVENT_COUNT ? "（默认）" : ""}`}
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-1.5">
                  {DAILY_MAP_EVENT_COUNT_OPTIONS.map((option) => {
                    const active = draftMapEventCount === option.count;
                    return (
                      <button
                        key={option.count}
                        type="button"
                        data-testid="chronicle-daily-map-event-count-option"
                        data-count={option.count}
                        data-selected={active ? "true" : undefined}
                        title={option.description}
                        onClick={() => setDraftMapEventCount(option.count)}
                        className={`rounded-[7px] border px-1.5 py-1.5 text-center text-[11.5px] transition ${
                          active
                            ? "border-[#e1c48e]/62 bg-[#e1c48e]/16 text-[#fff2ce]"
                            : "border-[#f3ede2]/12 bg-white/[0.03] text-[#f3ede2]/78 hover:border-[#e1c48e]/45 hover:text-[#fff3d1]"
                        }`}
                      >
                        {option.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Natural-language narrator preference */}
              <div className="space-y-2.5 border-t border-[#f3ede2]/10 pt-5">
                <div className="flex items-baseline justify-between gap-2">
                  <strong className="text-[13px] font-medium text-[#f6e7c5]">
                    本局剧情偏好
                  </strong>
                  <span className="text-[11px] text-[#ebe4d6]/52">留空则按世界自然发展</span>
                </div>
                <StoryPreferenceField value={draftNarrator} change={setDraftNarrator} />
              </div>

              {mode === "book" && (
                <div className="border-t border-[#f3ede2]/10 pt-4">
                  <button
                    type="button"
                    data-testid="chronicle-replan-today-button"
                    onClick={() => {
                      const nextCount = normalizeDailyMapEventCount(draftMapEventCount);
                      handleSaveSettings(true);
                      void onPlanTodayNow(nextCount);
                    }}
                    className="wg-btn-subtle-outline px-3 py-1.5 text-[11.5px] disabled:opacity-40"
                  >
                    {planningDay ? "正在安排今日动静…点击重试" : "按新设置重新安排今日大地图动静"}
                  </button>
                </div>
              )}
            </div>

            <div className="flex shrink-0 justify-end gap-2.5 border-t border-[#f3ede2]/10 px-6 py-3.5">
              <button
                type="button"
                onClick={cancelSettings}
                className="wg-btn-subtle-outline px-3.5 py-2 text-[12px]"
              >
                取消
              </button>
              <button
                type="button"
                data-testid="daily-settings-save-button"
                onClick={() => handleSaveSettings(false)}
                className="wg-btn-gold-glass px-4 py-2 text-[12.5px] tracking-[0.04em]"
              >
                保存设置
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
