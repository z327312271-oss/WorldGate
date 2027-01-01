import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  Activity,
  Cloud,
  Droplets,
  Flame,
  SlidersHorizontal,
  Sparkles,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type {
  PanoramaPosition,
  PanoramaProjection,
  PanoramaViewState,
} from "../PanoramaViewer";
import type { SceneHotspot, SceneSnapshot } from "../../types/game";

type SceneFxEffect = "dust" | "rain" | "fog" | "embers" | "electric";
type SceneFxMode = "auto" | SceneFxEffect;

type SceneFxParticle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  depth: number;
  alpha: number;
  phase: number;
  length: number;
};

type SceneFxProbeProps = {
  scene: SceneSnapshot;
  hotspots: SceneHotspot[];
  viewState: PanoramaViewState;
  projection: PanoramaProjection | null;
  resetKey: string;
};

type EffectMeta = {
  label: string;
  shortLabel: string;
  icon: LucideIcon;
};

const effectMeta: Record<SceneFxMode, EffectMeta> = {
  auto: {
    label: "自动",
    shortLabel: "自动",
    icon: Activity,
  },
  dust: {
    label: "尘埃",
    shortLabel: "尘",
    icon: Sparkles,
  },
  rain: {
    label: "雨丝",
    shortLabel: "雨",
    icon: Droplets,
  },
  fog: {
    label: "雾气",
    shortLabel: "雾",
    icon: Cloud,
  },
  embers: {
    label: "火星",
    shortLabel: "火",
    icon: Flame,
  },
  electric: {
    label: "电气",
    shortLabel: "电",
    icon: Zap,
  },
};

const effectOrder: SceneFxMode[] = ["auto", "dust", "rain", "fog", "embers", "electric"];

const effectBaseCounts: Record<SceneFxEffect, number> = {
  dust: 92,
  rain: 150,
  fog: 26,
  embers: 70,
  electric: 42,
};

const TAU = Math.PI * 2;

function clamp01(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function readInitialFxMode(): SceneFxMode {
  if (typeof window === "undefined") return "auto";
  const value = new URLSearchParams(window.location.search)
    .get("fxPreset")
    ?.trim()
    .toLowerCase();
  return effectOrder.includes(value as SceneFxMode) ? (value as SceneFxMode) : "auto";
}

function readInitialFxIntensity(defaultValue: number) {
  if (typeof window === "undefined") return defaultValue;
  const value = new URLSearchParams(window.location.search).get("fxIntensity");
  if (value === null) return defaultValue;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? clamp01(parsed) : defaultValue;
}

function normalizeYaw(value: number) {
  return ((value % TAU) + TAU) % TAU;
}

function shortestYawDelta(from: number, to: number) {
  let delta = normalizeYaw(to) - normalizeYaw(from);
  if (delta > Math.PI) delta -= TAU;
  if (delta < -Math.PI) delta += TAU;
  return delta;
}

function clampPitch(value: number) {
  return Math.min(Math.PI / 2 - 0.04, Math.max(-Math.PI / 2 + 0.04, value));
}

function wrap(value: number, min: number, max: number) {
  const range = max - min;
  if (range <= 0) return min;
  return ((((value - min) % range) + range) % range) + min;
}

function randomBetween(min: number, max: number) {
  return min + Math.random() * (max - min);
}

function getHotspotWorldPosition(hotspot: SceneHotspot): PanoramaPosition | null {
  if (typeof hotspot.yaw === "number" && typeof hotspot.pitch === "number") {
    return {
      yaw: normalizeYaw(hotspot.yaw),
      pitch: clampPitch(hotspot.pitch),
    };
  }

  const bounds = hotspot.bounds;
  if (
    bounds &&
    typeof bounds.minYaw === "number" &&
    typeof bounds.maxYaw === "number" &&
    typeof bounds.minPitch === "number" &&
    typeof bounds.maxPitch === "number"
  ) {
    return {
      yaw: normalizeYaw(bounds.minYaw + shortestYawDelta(bounds.minYaw, bounds.maxYaw) / 2),
      pitch: clampPitch((bounds.minPitch + bounds.maxPitch) / 2),
    };
  }

  return null;
}

function buildSceneFxSearchText(scene: SceneSnapshot, hotspots: SceneHotspot[]) {
  return [
    scene.title,
    scene.subtitle,
    scene.state?.location,
    scene.state?.mood,
    scene.imagePrompt,
    ...hotspots.flatMap((hotspot) => [
      hotspot.label,
      hotspot.content,
      hotspot.entityName,
      hotspot.characterName,
      hotspot.entityKind,
    ]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function resolveAutoEffect(scene: SceneSnapshot, hotspots: SceneHotspot[]): SceneFxEffect {
  const text = buildSceneFxSearchText(scene, hotspots);

  if (/(火|燃|炉|熔|灰烬|余烬|爆炸|fire|flame|ember|forge|lava|burn)/i.test(text)) {
    return "embers";
  }
  if (/(雨|水|湿|潮|排水|河|湖|海|雾雨|rain|wet|water|drain|river|sea|misty)/i.test(text)) {
    return "rain";
  }
  if (/(电|终端|屏幕|控制台|霓虹|机械|线路|警报|electric|terminal|screen|neon|console|machine|alarm)/i.test(text)) {
    return "electric";
  }
  if (/(雾|烟|蒸汽|冷|雪|冰|云|fog|smoke|steam|cold|snow|ice|cloud)/i.test(text)) {
    return "fog";
  }
  return "dust";
}

function createParticle(effect: SceneFxEffect, width: number, height: number): SceneFxParticle {
  const depth = randomBetween(0.12, 1);
  if (effect === "rain") {
    return {
      x: randomBetween(-width * 0.12, width * 1.12),
      y: randomBetween(-height * 0.24, height * 1.08),
      vx: randomBetween(-0.18, -0.06) * (0.6 + depth),
      vy: randomBetween(8.2, 15.5) * (0.6 + depth),
      size: randomBetween(0.5, 1.2),
      depth,
      alpha: randomBetween(0.08, 0.22),
      phase: randomBetween(0, TAU),
      length: randomBetween(18, 38) * (0.72 + depth),
    };
  }
  if (effect === "fog") {
    return {
      x: randomBetween(-width * 0.28, width * 1.28),
      y: randomBetween(height * 0.12, height * 0.9),
      vx: randomBetween(-0.08, 0.13) * (0.5 + depth),
      vy: randomBetween(-0.015, 0.025),
      size: randomBetween(160, 420) * (0.7 + depth * 0.8),
      depth,
      alpha: randomBetween(0.018, 0.052),
      phase: randomBetween(0, TAU),
      length: randomBetween(0.42, 0.86),
    };
  }
  if (effect === "embers") {
    return {
      x: randomBetween(-20, width + 20),
      y: randomBetween(height * 0.18, height + 60),
      vx: randomBetween(-0.32, 0.34) * (0.5 + depth),
      vy: randomBetween(-1.1, -2.9) * (0.55 + depth),
      size: randomBetween(0.9, 2.7) * (0.7 + depth),
      depth,
      alpha: randomBetween(0.08, 0.28),
      phase: randomBetween(0, TAU),
      length: randomBetween(12, 34),
    };
  }
  if (effect === "electric") {
    return {
      x: randomBetween(-width * 0.1, width * 1.1),
      y: randomBetween(height * 0.08, height * 0.92),
      vx: randomBetween(-0.22, 0.28),
      vy: randomBetween(-0.08, 0.08),
      size: randomBetween(0.8, 2.2),
      depth,
      alpha: randomBetween(0.035, 0.12),
      phase: randomBetween(0, TAU),
      length: randomBetween(16, 60),
    };
  }
  return {
    x: randomBetween(-20, width + 20),
    y: randomBetween(-20, height + 20),
    vx: randomBetween(-0.09, 0.12) * (0.3 + depth),
    vy: randomBetween(-0.05, 0.11) * (0.3 + depth),
    size: randomBetween(0.7, 2.2) * (0.65 + depth),
    depth,
    alpha: randomBetween(0.026, 0.11),
    phase: randomBetween(0, TAU),
    length: randomBetween(0, 1),
  };
}

function createParticles(effect: SceneFxEffect, width: number, height: number, intensity: number) {
  const baseCount = effectBaseCounts[effect];
  const count = Math.max(8, Math.round(baseCount * (0.32 + intensity * 1.05)));
  return Array.from({ length: count }, () => createParticle(effect, width, height));
}

function getParallaxPosition(
  particle: SceneFxParticle,
  width: number,
  height: number,
  viewState: PanoramaViewState,
  origin: PanoramaPosition,
) {
  const yawDelta = shortestYawDelta(origin.yaw, viewState.yaw);
  const pitchDelta = (viewState.pitch || 0) - origin.pitch;
  const x = wrap(
    particle.x + yawDelta * width * (0.2 + particle.depth * 0.34),
    -width * 0.25,
    width * 1.25,
  );
  const y = wrap(
    particle.y + pitchDelta * height * (0.14 + particle.depth * 0.16),
    -height * 0.28,
    height * 1.28,
  );
  return { x, y };
}

function drawHotspotAnchorGlints(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  now: number,
  intensity: number,
  hotspots: SceneHotspot[],
  projection: PanoramaProjection | null,
) {
  if (!projection) return;
  const candidates = hotspots
    .filter((hotspot) => hotspot.generationStatus === "generating" || hotspot.type === "entrance")
    .slice(0, 7);

  for (const hotspot of candidates) {
    const position = getHotspotWorldPosition(hotspot);
    if (!position) continue;
    const projected = projection.project(position);
    if (!projected?.visible) continue;

    const pulse = 0.5 + Math.sin(now * 0.003 + projected.x * 0.01) * 0.5;
    const radius = 16 + pulse * 8;
    const alpha = (hotspot.generationStatus === "generating" ? 0.16 : 0.065) * intensity;
    const x = Math.min(width + 40, Math.max(-40, projected.x));
    const y = Math.min(height + 40, Math.max(-40, projected.y + 20));

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.strokeStyle = `rgba(165, 222, 226, ${alpha})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(x, y, radius, radius * 0.28, 0, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = `rgba(184, 224, 220, ${alpha * 0.32})`;
    ctx.beginPath();
    ctx.arc(x, y, 2.2 + pulse * 1.4, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

export function SceneFxProbe({
  scene,
  hotspots,
  viewState,
  projection,
  resetKey,
}: SceneFxProbeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewStateRef = useRef(viewState);
  const hotspotsRef = useRef(hotspots);
  const projectionRef = useRef(projection);
  const [mode, setMode] = useState<SceneFxMode>(() => readInitialFxMode());
  const [intensity, setIntensity] = useState(() => readInitialFxIntensity(0.42));
  const [effectEnabled, setEffectEnabled] = useState(true);
  const [showAnchors, setShowAnchors] = useState(true);
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const autoEffect = useMemo(() => resolveAutoEffect(scene, hotspots), [scene, hotspots]);
  const activeEffect = mode === "auto" ? autoEffect : mode;
  const ActiveIcon = effectMeta[activeEffect].icon;

  useEffect(() => {
    viewStateRef.current = viewState;
  }, [viewState]);

  useEffect(() => {
    hotspotsRef.current = hotspots;
  }, [hotspots]);

  useEffect(() => {
    projectionRef.current = projection;
  }, [projection]);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent || !effectEnabled || reducedMotion) {
      const context = canvas?.getContext("2d");
      context?.clearRect(0, 0, canvas?.width || 0, canvas?.height || 0);
      return;
    }

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    let frameId = 0;
    let width = 1;
    let height = 1;
    let dpr = 1;
    let lastTime = performance.now();
    let particles: SceneFxParticle[] = [];
    const origin: PanoramaPosition = {
      yaw: viewStateRef.current.yaw || 0,
      pitch: viewStateRef.current.pitch || 0,
    };

    const resize = () => {
      const rect = parent.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      particles = createParticles(activeEffect, width, height, intensity);
    };

    resize();
    const observer = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(resize);
    observer?.observe(parent);

    const draw = (now: number) => {
      const dt = Math.min(3, Math.max(0.2, (now - lastTime) / 16.666));
      lastTime = now;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const view = viewStateRef.current;
      const alphaScale = 0.36 + intensity * 0.88;
      ctx.lineCap = "round";

      if (activeEffect === "rain") {
        ctx.globalCompositeOperation = "screen";
        for (const particle of particles) {
          particle.x += particle.vx * dt;
          particle.y += particle.vy * dt;
          if (particle.y > height + 70 || particle.x < -width * 0.32) {
            Object.assign(particle, createParticle(activeEffect, width, height), {
              y: randomBetween(-90, -10),
            });
          }
          const point = getParallaxPosition(particle, width, height, view, origin);
          const alpha = particle.alpha * alphaScale;
          ctx.strokeStyle = `rgba(176, 203, 211, ${alpha})`;
          ctx.lineWidth = particle.size;
          ctx.beginPath();
          ctx.moveTo(point.x, point.y);
          ctx.lineTo(point.x - particle.length * 0.24, point.y + particle.length);
          ctx.stroke();
        }
      } else if (activeEffect === "fog") {
        ctx.globalCompositeOperation = "screen";
        ctx.filter = "blur(10px)";
        for (const particle of particles) {
          particle.x += particle.vx * dt;
          particle.y += particle.vy * dt;
          const point = getParallaxPosition(particle, width, height, view, origin);
          const wave = Math.sin(now * 0.00055 + particle.phase) * 0.22;
          const radiusX = particle.size * (1 + wave);
          const radiusY = particle.size * particle.length * 0.28;
          const gradient = ctx.createRadialGradient(
            point.x,
            point.y,
            0,
            point.x,
            point.y,
            Math.max(radiusX, radiusY),
          );
          gradient.addColorStop(0, `rgba(206, 217, 206, ${particle.alpha * alphaScale})`);
          gradient.addColorStop(0.58, `rgba(186, 202, 194, ${particle.alpha * alphaScale * 0.34})`);
          gradient.addColorStop(1, "rgba(186, 202, 194, 0)");
          ctx.fillStyle = gradient;
          ctx.beginPath();
          ctx.ellipse(point.x, point.y, radiusX, radiusY, 0, 0, TAU);
          ctx.fill();
          if (particle.x > width * 1.35 || particle.x < -width * 0.35) {
            Object.assign(particle, createParticle(activeEffect, width, height));
          }
        }
        ctx.filter = "none";
      } else if (activeEffect === "embers") {
        ctx.globalCompositeOperation = "screen";
        for (const particle of particles) {
          particle.x += (particle.vx + Math.sin(now * 0.0012 + particle.phase) * 0.08) * dt;
          particle.y += particle.vy * dt;
          if (particle.y < -30) {
            Object.assign(particle, createParticle(activeEffect, width, height), {
              y: height + randomBetween(12, 80),
            });
          }
          const point = getParallaxPosition(particle, width, height, view, origin);
          const pulse = 0.58 + Math.sin(now * 0.004 + particle.phase) * 0.42;
          const alpha = particle.alpha * alphaScale * pulse;
          ctx.shadowBlur = particle.size * 7;
          ctx.shadowColor = `rgba(255, 139, 76, ${alpha})`;
          ctx.fillStyle = `rgba(248, 151, 82, ${alpha})`;
          ctx.beginPath();
          ctx.arc(point.x, point.y, particle.size, 0, TAU);
          ctx.fill();
        }
        ctx.shadowBlur = 0;
      } else if (activeEffect === "electric") {
        ctx.globalCompositeOperation = "screen";
        const scanOffset = (now * 0.03) % 18;
        ctx.lineWidth = 1;
        for (let y = scanOffset; y < height; y += 18) {
          ctx.strokeStyle = `rgba(126, 219, 224, ${0.011 * alphaScale})`;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }
        for (const particle of particles) {
          particle.x += particle.vx * dt;
          particle.y += particle.vy * dt;
          if (particle.x > width + 80 || particle.x < -80) {
            Object.assign(particle, createParticle(activeEffect, width, height));
          }
          const point = getParallaxPosition(particle, width, height, view, origin);
          const blink = Math.max(0, Math.sin(now * 0.006 + particle.phase));
          if (blink < 0.72) continue;
          const alpha = particle.alpha * alphaScale * blink;
          ctx.strokeStyle = `rgba(132, 233, 230, ${alpha})`;
          ctx.lineWidth = particle.size * 0.7;
          ctx.beginPath();
          ctx.moveTo(point.x, point.y);
          ctx.lineTo(point.x + particle.length, point.y + Math.sin(particle.phase) * 4);
          ctx.stroke();
        }
      } else {
        ctx.globalCompositeOperation = "screen";
        for (const particle of particles) {
          particle.x += (particle.vx + Math.sin(now * 0.0008 + particle.phase) * 0.015) * dt;
          particle.y += particle.vy * dt;
          if (
            particle.x < -40 ||
            particle.x > width + 40 ||
            particle.y < -40 ||
            particle.y > height + 40
          ) {
            Object.assign(particle, createParticle(activeEffect, width, height));
          }
          const point = getParallaxPosition(particle, width, height, view, origin);
          const pulse = 0.55 + Math.sin(now * 0.0014 + particle.phase) * 0.45;
          const alpha = particle.alpha * alphaScale * pulse;
          ctx.fillStyle = `rgba(226, 219, 194, ${alpha})`;
          ctx.beginPath();
          ctx.arc(point.x, point.y, particle.size, 0, TAU);
          ctx.fill();
        }
      }

      if (showAnchors) {
        drawHotspotAnchorGlints(
          ctx,
          width,
          height,
          now,
          alphaScale,
          hotspotsRef.current,
          projectionRef.current,
        );
      }

      ctx.globalCompositeOperation = "source-over";
      frameId = window.requestAnimationFrame(draw);
    };

    frameId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(frameId);
      observer?.disconnect();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [activeEffect, effectEnabled, intensity, reducedMotion, resetKey, showAnchors]);

  return (
    <div className="wg-fx-probe pointer-events-none absolute inset-0">
      <canvas
        ref={canvasRef}
        className="wg-fx-probe-canvas pointer-events-none absolute inset-0 z-[28] h-full w-full"
        data-testid="scene-fx-probe-canvas"
      />
      <div className="wg-fx-probe-panel pointer-events-auto absolute right-4 top-[118px] z-[49] w-[min(286px,calc(100vw-2rem))] rounded-lg border border-cyan-100/18 bg-[#050908]/76 p-2.5 text-stone-100/86 shadow-[0_18px_42px_rgba(0,0,0,0.46)] backdrop-blur-md">
        <div className="mb-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setPanelCollapsed((value) => !value)}
            className="flex min-w-0 items-center gap-2 text-left"
            title={panelCollapsed ? "展开特效测试面板" : "收起特效测试面板"}
          >
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-cyan-100/20 bg-cyan-200/8 text-cyan-50/82">
              <ActiveIcon className="h-3.5 w-3.5" />
            </span>
            <span className="min-w-0">
              <span className="block text-[10px] font-semibold tracking-[0.18em] text-cyan-100/58">
                FX TEST
              </span>
              <span className="block truncate text-[12px] text-stone-100/78">
                {effectEnabled ? effectMeta[activeEffect].label : "已暂停"}
                {mode === "auto" ? ` / 自动判断` : ""}
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setEffectEnabled((value) => !value)}
            className={`inline-flex h-7 shrink-0 items-center rounded-md border px-2 text-[10px] transition-colors ${
              effectEnabled
                ? "border-cyan-100/22 bg-cyan-200/8 text-cyan-50/78 hover:bg-cyan-200/12"
                : "border-white/10 bg-black/24 text-white/42 hover:text-white/72"
            }`}
            title={effectEnabled ? "暂停特效" : "开启特效"}
          >
            {effectEnabled ? "ON" : "OFF"}
          </button>
        </div>

        {!panelCollapsed && (
          <div className="space-y-2">
            <div className="grid grid-cols-6 gap-1">
              {effectOrder.map((item) => {
                const meta = effectMeta[item];
                const Icon = meta.icon;
                const selected = mode === item;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setMode(item)}
                    className={`inline-flex h-8 items-center justify-center rounded-md border text-[10px] transition-colors ${
                      selected
                        ? "border-cyan-100/34 bg-cyan-200/14 text-cyan-50"
                        : "border-white/8 bg-black/18 text-white/46 hover:border-cyan-100/20 hover:text-cyan-50/78"
                    }`}
                    title={item === "auto" ? `自动：${effectMeta[autoEffect].label}` : meta.label}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </button>
                );
              })}
            </div>

            <label className="grid grid-cols-[54px_1fr_36px] items-center gap-2 text-[10px] text-white/48">
              <span className="flex items-center gap-1">
                <SlidersHorizontal className="h-3 w-3" />
                强度
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={intensity}
                onChange={(event) => setIntensity(clamp01(Number(event.target.value)))}
                className="h-1.5 min-w-0 accent-cyan-100"
              />
              <span className="text-right font-mono text-white/38">
                {Math.round(intensity * 100)}
              </span>
            </label>

            <label className="flex items-center justify-between gap-3 rounded-md border border-white/8 bg-black/18 px-2 py-1.5 text-[10px] text-white/48">
              <span>
                热点锚点微光
                <span className="ml-1 text-white/25">生成中/入口</span>
              </span>
              <input
                type="checkbox"
                checked={showAnchors}
                onChange={(event) => setShowAnchors(event.target.checked)}
                className="h-3.5 w-3.5 accent-cyan-100"
              />
            </label>

            <div className="rounded-md border border-white/8 bg-black/18 px-2 py-1.5 text-[10px] leading-relaxed text-white/36">
              {reducedMotion
                ? "系统开启了减少动态，canvas 已停用。"
                : `只在 ?fxTest=1 下显示；当前预设 ${effectMeta[activeEffect].label}，不会写入存档。`}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
