import { combineCharacterMask, type MaskLayers } from "./panoramaCharacterMask";
import * as THREE from "three";
import type { MapSpaceKind } from "../types/game";
import type { MapTileLightMode } from "./mapDayNightLighting";

export type PanoramaLightMode = "world" | "fixed";

export interface PanoramaLightingMaps {
  sourceImageUrl: string;
  normalUrl: string;
  skyMaskUrl: string;
  depthUrl: string;
  width: number;
  height: number;
  underRoof: boolean;
  skyRatio: number;
  zenithSkyRatio: number;
  cached?: boolean;
  seconds?: number;
}

export interface PanoramaLightingResolution {
  lightMode: PanoramaLightMode;
  reason: string;
  legacyFixedTimeGuard: boolean;
  /** Default active state when the player has not explicitly overridden the toggle. */
  defaultActive: boolean;
}

export interface PanoramaCelestialState {
  totalMinutes: number;
  day: number;
  minuteOfDay: number;
  timeText: string;
  phaseLabel: string;
  dotColor: string;
  isMoon: boolean;
  celestialSummary: string;
  sunDir: THREE.Vector3;
  moonDir: THREE.Vector3;
  dayFactor: number;
  twilightFactor: number;
  nightFactor: number;
  dawnBias: number;
}

export type PanoramaLightingRuntimePhase =
  | "off"
  | "fixed"
  | "legacy-guarded"
  | "loading"
  | "ready"
  | "unavailable";

export interface PanoramaLightingRuntimeStatus {
  phase: PanoramaLightingRuntimePhase;
  underRoof?: boolean;
  skyRatio?: number;
  cached?: boolean;
  seconds?: number;
}

const BAKED_DARK_WORLD_TIME_PATTERN =
  /傍晚|黄昏|日落|夕阳|薄暮|夜晚|夜间|夜里|晚上|深夜|午夜|半夜|子夜|凌晨|黎明|拂晓|破晓|日出/;

const CLOSED_SPACE_VISUAL_CUE_PATTERN =
  /地下室|地底|地窖|洞窟|洞穴|矿坑|矿洞|坑道|地牢|牢房|旧地狱|地狱|深渊|下水道|暗渠|地下隧道|隧道|地铁|防空洞|地堡|掩体|墓穴|墓室|陵墓|海底|深海|潜艇|太空站|空间站|轨道站|外太空|星舰|宇宙飞船|飞船舱|服务器|机房|数据中心|密室|无窗|全封闭|封闭室内|封闭空间|暗室|禁闭室|金库|藏宝库|保险库|酒窖|地下仓库|地下书库|地下图书馆|月球|月之都|月面|冥界|白玉楼|彼岸|幽冥|永夜|血月/;

const DIFFUSE_BASE_PROMPT_PATTERN =
  /柔和均匀|漫射平光|均匀漫射|无强烈直射|无明显方向光|漫反射自然平光|均匀散射|阴天漫射|flat overcast|even diffuse/i;

/**
 * Older worlds explicitly painted in baked dusk/night/dawn (e.g. worldTimeOfDay="傍晚")
 * default dynamic panorama relighting OFF to avoid double-tinting legacy artwork.
 */
export function isLegacyBakedDarkTimeWorld(worldTimeOfDay?: unknown): boolean {
  const text = String(worldTimeOfDay || "").trim();
  if (!text) return false;
  return BAKED_DARK_WORLD_TIME_PATTERN.test(text);
}

/**
 * Detects completely sealed / underground / non-day-night realm cues when neither
 * scene nor region has an explicit lightMode flag. Ordinary indoor rooms with
 * windows or doors (e.g. 铃奈庵, 店铺, 走廊, 大厅) stay "world".
 */
export function hasClosedSpaceVisualCue(text?: unknown): boolean {
  const raw = String(text || "").trim();
  if (!raw) return false;
  return CLOSED_SPACE_VISUAL_CUE_PATTERN.test(raw);
}

/**
 * Returns true if the scene prompt looks like a legacy sunny painting with baked shadows
 * rather than our neutral overcast diffuse base.
 */
export function shouldSoftenBakedShadows(imagePrompt?: unknown): boolean {
  const text = String(imagePrompt || "").trim();
  if (!text) return true;
  return !DIFFUSE_BASE_PROMPT_PATTERN.test(text);
}

/**
 * Binary lighting resolution for a single 360° panorama scene (RULES T22 / T26):
 *   1. Explicit scene `lightMode` / `fixedLight`
 *   2. Explicit region `lightMode` (`regionLightModes`)
 *   3. Underground map space (`spaceKind === "underground"`)
 *   4. Closed/sealed/underground/non-day-night visual cues in scene metadata
 *   5. Default: `"world"` (including outdoor scenes AND open-view indoor rooms)
 */
export function resolveSceneLightMode(params: {
  sceneLightMode?: PanoramaLightMode | null;
  sceneFixedLight?: string | null;
  regionId?: string | null;
  regionLightModes?: Record<string, MapTileLightMode> | null;
  spaceKind?: MapSpaceKind | null;
  sceneName?: string | null;
  sceneDescription?: string | null;
  spaceType?: string | null;
  floorLabel?: string | null;
  worldTimeOfDay?: string | null;
}): PanoramaLightingResolution {
  const legacyDark = isLegacyBakedDarkTimeWorld(params.worldTimeOfDay);
  const explicitSceneMode = params.sceneLightMode;
  const sceneFixedText = String(params.sceneFixedLight || "").trim();

  let lightMode: PanoramaLightMode = "world";
  let reason = "随世界时间变化";

  if (explicitSceneMode === "fixed" || (explicitSceneMode !== "world" && sceneFixedText)) {
    lightMode = "fixed";
    reason = "场景已设为封闭/固定光";
  } else if (explicitSceneMode === "world") {
    lightMode = "world";
    reason = "场景已设为随世界时间";
  } else {
    const regionId = String(params.regionId || "").trim();
    const explicitRegionMode = regionId ? params.regionLightModes?.[regionId] : undefined;
    if (explicitRegionMode === "fixed") {
      lightMode = "fixed";
      reason = "所属区域为固定光";
    } else if (explicitRegionMode === "world") {
      const cueText = [params.sceneName, params.spaceType, params.floorLabel, params.sceneDescription]
        .filter(Boolean)
        .join(" ");
      if (hasClosedSpaceVisualCue(cueText)) {
        lightMode = "fixed";
        reason = "封闭/无窗/地下空间";
      } else {
        lightMode = "world";
        reason = "随世界时间变化";
      }
    } else if (params.spaceKind === "underground") {
      lightMode = "fixed";
      reason = "地下层空间";
    } else {
      const cueText = [params.sceneName, params.spaceType, params.floorLabel, params.sceneDescription]
        .filter(Boolean)
        .join(" ");
      if (hasClosedSpaceVisualCue(cueText)) {
        lightMode = "fixed";
        reason = "封闭/无窗/独立天色空间";
      }
    }
  }

  const legacyFixedTimeGuard = lightMode === "world" && legacyDark;
  return {
    lightMode,
    reason,
    legacyFixedTimeGuard,
    // RULES G69 (2026-12-10 rev): default OFF so every world preserves its original artwork palette;
    // players opt into real-time 3D normal day/night lighting via the in-game clock switch or Settings.
    defaultActive: false,
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Exact 24-hour celestial geometry & phase evaluation synchronized with `worldState.runtime.totalMinutes`.
 */
export function evaluatePanoramaCelestial(totalMinutes: number): PanoramaCelestialState {
  const safeTotal = Number.isFinite(totalMinutes) ? Math.max(0, totalMinutes) : 10 * 60;
  const day = Math.floor(safeTotal / 1440) + 1;
  const minuteOfDay = ((safeTotal % 1440) + 1440) % 1440;
  const roundedMin = Math.floor(minuteOfDay) % 1440;
  const hh = String(Math.floor(roundedMin / 60)).padStart(2, "0");
  const mm = String(roundedMin % 60).padStart(2, "0");
  const timeText = `${hh}:${mm}`;

  const h = minuteOfDay / 60;
  const sunAngle = ((h - 6.0) / 12.0) * Math.PI;
  const elev = Math.sin(sunAngle) * 0.92;
  const horiz = Math.cos(sunAngle);
  const sunDir = new THREE.Vector3(
    -horiz * 0.92,
    elev,
    -0.38 * Math.sin(sunAngle * 0.8 + 0.4),
  ).normalize();

  const moonAngle = ((((h + 12.0) % 24.0) - 6.0) / 12.0) * Math.PI;
  const moonElev = Math.sin(moonAngle) * 0.68;
  const moonHoriz = Math.cos(moonAngle);
  const moonDir = new THREE.Vector3(-moonHoriz * 0.86, moonElev, -0.46).normalize();

  const sunSin = Math.sin(sunAngle);
  const dayFactor = smoothstep(-0.05, 0.36, sunSin);
  const twilightFactor = Math.exp(-Math.pow((sunSin - 0.04) / 0.24, 2.0));
  const nightFactor = smoothstep(-0.06, 0.28, -sunSin);
  const dawnBias = h < 12.0 ? 1.0 : 0.0;

  let phaseLabel = "月夜";
  let dotColor = "#8ab4ff";
  if (h >= 5.2 && h < 7.4) {
    phaseLabel = "黎明";
    dotColor = "#ff9d57";
  } else if (h >= 7.4 && h < 11.0) {
    phaseLabel = "上午";
    dotColor = "#ffd57a";
  } else if (h >= 11.0 && h < 14.8) {
    phaseLabel = "正午";
    dotColor = "#fff1b8";
  } else if (h >= 14.8 && h < 16.7) {
    phaseLabel = "午后";
    dotColor = "#ffcf72";
  } else if (h >= 16.7 && h < 18.4) {
    phaseLabel = "黄昏";
    dotColor = "#ff7d40";
  } else if (h >= 18.4 && h < 19.6) {
    phaseLabel = "蓝调暮色";
    dotColor = "#7a86ff";
  }

  const isMoon = nightFactor > 0.55;
  const activeDir = isMoon ? moonDir : sunDir;
  const elevDeg = Math.max(0, Math.round((Math.asin(Math.max(-1, Math.min(1, activeDir.y))) * 180) / Math.PI));
  const azLabel = activeDir.x < -0.25 ? "东侧" : activeDir.x > 0.25 ? "西侧" : "高空";
  const body = isMoon ? "月亮" : "太阳";
  const celestialSummary = `${body} · ${azLabel} · 仰角 ${elevDeg}°`;

  return {
    totalMinutes: safeTotal,
    day,
    minuteOfDay,
    timeText,
    phaseLabel,
    dotColor,
    isMoon,
    celestialSummary,
    sunDir,
    moonDir,
    dayFactor,
    twilightFactor,
    nightFactor,
    dawnBias,
  };
}

/**
 * Lightweight synchronized CSS ambient filter for foreground 2D character portraits
 * (companions, passersby, dialogue stage) so portraits integrate naturally during
 * dawn, dusk, and night while remaining cleanly readable.
 */
export function computePortraitDayNightFilter(totalMinutes: number, active: boolean): string {
  if (!active) return "";
  const c = evaluatePanoramaCelestial(totalMinutes);
  const duskW = c.twilightFactor * (1.0 - c.dawnBias * 0.35);
  const nightW = c.nightFactor;

  if (duskW < 0.08 && nightW < 0.06) return "";

  const brightness = Math.max(0.56, Math.min(1.0, 1.0 - duskW * 0.13 - nightW * 0.40));
  const saturate = Math.max(0.78, Math.min(1.12, 1.0 + duskW * 0.10 - nightW * 0.16));
  const contrast = 1.0 + nightW * 0.04;
  const sepia = Math.max(0, duskW * 0.18 * (1.0 - nightW * 0.7));
  const hueDeg = nightW * 12.0 - duskW * 10.0 * (1.0 - nightW * 0.6);

  const parts = [
    `brightness(${brightness.toFixed(3)})`,
    `saturate(${saturate.toFixed(3)})`,
  ];
  if (Math.abs(contrast - 1.0) > 0.005) parts.push(`contrast(${contrast.toFixed(3)})`);
  if (sepia > 0.01) parts.push(`sepia(${sepia.toFixed(3)})`);
  if (Math.abs(hueDeg) > 0.4) parts.push(`hue-rotate(${hueDeg.toFixed(1)}deg)`);
  return parts.join(" ");
}

// ============================================================================
// Pure Matte 3D Normal + Sky + Depth Panorama Day-Night Shader
// - Uses Photo Sphere Viewer's SphereGeometry UV directly (exact alignment)
// - Pole-safe analytical spherical tangent basis (zero NaN at zenith/nadir)
// - Matte anime diffuse + cavity AO + soft depth shadows + procedural 24h sky
// - Zero specular plastic sheen, zero LLM scene lamps, zero idle GPU spin
// ============================================================================

export const PANORAMA_3D_LIGHTING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Keep the original picture path independent of the optional lighting samplers.
// Both fragment programs use the same seam, pole, color and opacity handling.
const PANORAMA_SAMPLE = /* glsl */ `
    vec2 uv = vec2(fract(vUv.x), clamp(vUv.y, 0.001, 0.999));
    vec3 albedoSrgb = texture2D(uAlbedoTex, uv).rgb;`;

const PANORAMA_ORIGINAL_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uAlbedoTex;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    ${PANORAMA_SAMPLE}
    gl_FragColor = vec4(albedoSrgb, uOpacity);
  }
`;

export function selectPanoramaShader(material: THREE.ShaderMaterial, lighting: boolean) {
  const fragment = lighting ? PANORAMA_3D_LIGHTING_FRAG : PANORAMA_ORIGINAL_FRAG;
  if (material.fragmentShader === fragment) return;
  material.fragmentShader = fragment;
  material.needsUpdate = true;
}

export const PANORAMA_3D_LIGHTING_FRAG = /* glsl */ `
  precision highp float;

  const float PI = 3.14159265359;

  uniform sampler2D uAlbedoTex;
  uniform sampler2D uNormalTex;
  uniform sampler2D uSkyMaskTex;
  uniform sampler2D uDepthTex;
  uniform sampler2D uCharMaskTex;

  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform float uDayFactor;
  uniform float uTwilightFactor;
  uniform float uNightFactor;
  uniform float uDawnBias;
  uniform float uTimeSec;

  uniform float uUnderRoof;
  uniform float uFollowTime;
  uniform float uBlend;
  uniform float uUseRawSoft;
  uniform float uOpacity;

  varying vec2 vUv;

  vec3 toLin(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
  vec3 toSrgb(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }

  vec3 aces(vec3 x) {
    float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float s = 0.0;
    float a = 0.52;
    mat2 m = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      s += a * vnoise(p);
      p = m * p * 2.04 + vec2(13.1, 7.7);
      a *= 0.48;
    }
    return s;
  }

  // Recolor original painted sky & cumulus clouds cleanly across 24h instead of erasing anime clouds at noon.
  vec3 evalPreservedSky(vec3 V, vec3 origSrgb, vec3 origLin, float dayF, float twF, float nightF, float dawnB, vec3 sunD, vec3 moonD) {
    float elev = clamp(V.y, 0.0, 1.0);
    float horz = pow(1.0 - elev, 2.4);

    // Detect original painted white/bright anime clouds vs open blue sky
    float lum = dot(origSrgb, vec3(0.299, 0.587, 0.114));
    float blueExcess = origSrgb.b - max(origSrgb.r, origSrgb.g * 0.96);
    float origCloud = smoothstep(0.56, 0.88, lum) * smoothstep(0.26, 0.02, blueExcess);

    // Dawn / dusk sunset sky gradient that preserves painted cloud silhouettes & lighting
    vec3 dawnZenith  = vec3(0.15, 0.25, 0.54);
    vec3 dawnHoriz   = vec3(0.98, 0.62, 0.40);
    vec3 duskZenith  = vec3(0.11, 0.17, 0.42);
    vec3 duskHoriz   = vec3(0.96, 0.46, 0.25);
    vec3 twZenith    = mix(duskZenith, dawnZenith, dawnB);
    vec3 twHoriz     = mix(duskHoriz, dawnHoriz, dawnB);
    vec3 twBase      = mix(twZenith, twHoriz, horz);

    float sunDot = max(dot(V, sunD), 0.0);
    float sunVis = smoothstep(-0.08, 0.14, sunD.y);
    vec3 twCloudCol  = mix(vec3(0.68, 0.39, 0.46), vec3(1.06, 0.68, 0.36), pow(sunDot, 2.2) * 0.85 + horz * 0.35);
    // Preserve original sky hue variation subtly while coloring painted clouds into warm sunset clouds
    vec3 twSky       = mix(twBase * (0.78 + 0.32 * lum), twCloudCol, origCloud * 0.82);

    // Deep starry night sky preserving faint moonlit contours of original clouds
    vec3 nightZenith = vec3(0.010, 0.020, 0.056);
    vec3 nightHoriz  = vec3(0.032, 0.058, 0.125);
    vec3 nightBase   = mix(nightZenith, nightHoriz, horz);
    float moonDot    = max(dot(V, moonD), 0.0);
    vec3 nightCloud  = vec3(0.048, 0.080, 0.155) + vec3(0.12, 0.17, 0.26) * pow(moonDot, 6.0);
    vec3 nightSky    = mix(nightBase, nightCloud, origCloud * 0.58);

    // Daytime keeps original painted deep-blue sky and crisp hand-painted anime cumulus clouds intact!
    vec3 sky = mix(nightSky, origLin, dayF);
    sky = mix(sky, twSky, twF * 0.90);

    // Directional solar glow (subtle at noon so original clouds stay crisp; rich at dawn/dusk)
    vec3 sunGlowCol = mix(vec3(1.0, 0.46, 0.18), vec3(1.0, 0.95, 0.84), clamp(sunD.y * 2.2, 0.0, 1.0));
    float mieWide   = pow(sunDot, 6.0) * (0.04 + 0.52 * twF);
    float mieCore   = pow(sunDot, 48.0) * (0.12 + 0.65 * twF);
    float sunDisk   = smoothstep(0.9986, 0.9995, sunDot) * (0.65 + 2.1 * twF);
    sky += sunGlowCol * (mieWide + mieCore + sunDisk) * sunVis;

    // Moon halo & crisp lunar disk at night
    float moonVis  = smoothstep(-0.04, 0.12, moonD.y) * nightF;
    vec3 moonCol   = vec3(0.84, 0.90, 1.0);
    float moonHalo = pow(moonDot, 16.0) * 0.20 + pow(moonDot, 120.0) * 0.58;
    float moonDisk = smoothstep(0.9990, 0.9995, moonDot) * 2.2;
    sky += moonCol * (moonHalo + moonDisk) * moonVis;

    // Gentle twinkling stars on clear dark night sky (dimmed slightly behind original clouds)
    if (nightF > 0.15 && V.y > 0.03) {
      vec3 starCell = floor(V * 240.0);
      float h = hash31(starCell);
      if (h > 0.9945) {
        float d = length(V - normalize(starCell + 0.5)) * 240.0;
        float twinkle = 0.72 + 0.28 * sin(uTimeSec * (1.2 + fract(h * 91.0) * 2.0) + h * 100.0);
        float star = smoothstep(0.42, 0.05, d) * twinkle * smoothstep(0.03, 0.25, V.y) * (1.0 - origCloud * 0.72);
        sky += vec3(0.76, 0.86, 1.0) * star * nightF * 1.15;
      }
    }

    return sky;
  }

  float computeSoftShadow(vec2 uv, vec3 L, vec3 right, vec3 up, float centerDepth) {
    if (L.y < 0.04) return 1.0;
    vec2 stepDir = vec2(dot(L, right), dot(L, up));
    float len = length(stepDir);
    if (len < 0.02) return 1.0;
    stepDir = (stepDir / len) * vec2(0.011, 0.016);

    float occ = 0.0;
    for (int i = 1; i <= 6; i++) {
      float fi = float(i);
      vec2 suv = vec2(fract(uv.x + stepDir.x * fi), clamp(uv.y + stepDir.y * fi, 0.005, 0.995));
      float sd = texture2D(uDepthTex, suv).r;
      float sSky = texture2D(uSkyMaskTex, suv).r;
      float heightTest = (sd - centerDepth) - 0.036 * fi * clamp(L.y * 1.35, 0.28, 1.0);
      float hit = smoothstep(0.012, 0.14, heightTest) * (1.0 - sSky);
      occ = max(occ, hit * (1.0 - fi * 0.10));
    }
    return mix(1.0, 0.56, occ * smoothstep(0.04, 0.25, L.y));
  }

  void main() {
    ${PANORAMA_SAMPLE}
    float activeBlend = clamp(uFollowTime * uBlend, 0.0, 1.0);

    if (activeBlend <= 0.001) {
      gl_FragColor = vec4(albedoSrgb, uOpacity);
      return;
    }

    // Exact pole-safe spherical ray and tangent basis directly from equirectangular UV
    float lon = (uv.x - 0.5) * 2.0 * PI;
    float lat = (uv.y - 0.5) * PI;
    float cosLat = cos(lat);
    float sinLat = sin(lat);
    float cosLon = cos(lon);
    float sinLon = sin(lon);

    vec3 V = vec3(sinLon * cosLat, sinLat, -cosLon * cosLat);
    vec3 right = vec3(cosLon, 0.0, sinLon);
    vec3 up = vec3(-sinLat * sinLon, cosLat, sinLat * cosLon);

    vec3 nRaw = texture2D(uNormalTex, uv).rgb * 2.0 - 1.0;
    vec3 N = normalize((-nRaw.x) * right + nRaw.y * up + max(nRaw.z, 0.06) * (-V));

    // uCharMaskTex channels: R = exact character silhouette (silhouette ∪ |patch - base|), G = +3px dilated for crisp sky/moon protection
    vec3 cmSample = texture2D(uCharMaskTex, uv).rgb;
    float charMask = clamp(cmSample.r, 0.0, 1.0);
    float charDilated = max(cmSample.g, charMask);
    // Tiny 4-tap GPU max (~2px) keeps fine ribbon edges & hair tips completely free of sky/moon bleed
    vec2 cmStep = vec2(0.0018, 0.0036);
    charDilated = max(charDilated, texture2D(uCharMaskTex, vec2(fract(uv.x + cmStep.x), uv.y)).g);
    charDilated = max(charDilated, texture2D(uCharMaskTex, vec2(fract(uv.x - cmStep.x), uv.y)).g);
    charDilated = max(charDilated, texture2D(uCharMaskTex, vec2(uv.x, clamp(uv.y + cmStep.y, 0.002, 0.998))).g);
    charDilated = max(charDilated, texture2D(uCharMaskTex, vec2(uv.x, clamp(uv.y - cmStep.y, 0.002, 0.998))).g);

    float skyProtect = smoothstep(0.06, 0.28, charDilated);
    float normalCharW = smoothstep(0.08, 0.45, charMask);

    if (normalCharW > 0.01) {
      // Standing scene-island characters get a coherent upright figure normal so background
      // floor-to-wall horizon jumps never cut a harsh light seam across their clothes.
      vec3 charN = normalize((-V) * 0.86 + up * 0.28);
      N = normalize(mix(N, charN, normalCharW * 0.90));
    }

    vec3 albedo = toLin(albedoSrgb);
    float isFoliage = smoothstep(0.03, 0.12, albedoSrgb.g - max(albedoSrgb.r, albedoSrgb.b) * 0.88);
    if (uUseRawSoft > 0.5) {
      float soften = clamp(uTwilightFactor * 0.36 + uNightFactor * 0.55, 0.0, 0.55);
      albedo = mix(albedo, pow(max(albedo, vec3(0.001)), vec3(0.88)) * 0.94, soften);
      // Dampen daytime sunlit olive-green foliage hotspots at night so trees blend naturally into moonlit shadow
      if (uNightFactor > 0.05 && isFoliage > 0.02) {
        float leafLum = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
        float sunlitLeaf = smoothstep(0.09, 0.36, leafLum) * isFoliage * uNightFactor;
        vec3 coolLeaf = mix(albedo, vec3(leafLum) * vec3(0.76, 0.92, 1.12), sunlitLeaf * 0.52);
        albedo = coolLeaf * (1.0 - sunlitLeaf * 0.26);
      }
    }

    float skyMask = smoothstep(0.08, 0.88, texture2D(uSkyMaskTex, uv).r);
    skyMask *= (1.0 - skyProtect);
    float depth = texture2D(uDepthTex, uv).r;
    vec3 skyCol = evalPreservedSky(V, albedoSrgb, albedo, uDayFactor, uTwilightFactor, uNightFactor, uDawnBias, uSunDir, uMoonDir);

    // Subtle local cavity ambient occlusion from depth (kept gentle at night so under-eave wood stays legible)
    vec2 aoStep = vec2(0.008, 0.012);
    float dAvg = 0.25 * (
      texture2D(uDepthTex, vec2(fract(uv.x + aoStep.x), uv.y)).r +
      texture2D(uDepthTex, vec2(fract(uv.x - aoStep.x), uv.y)).r +
      texture2D(uDepthTex, vec2(uv.x, clamp(uv.y + aoStep.y, 0.01, 0.99))).r +
      texture2D(uDepthTex, vec2(uv.x, clamp(uv.y - aoStep.y, 0.01, 0.99))).r
    );
    float aoFloor = mix(0.78, 0.84, uNightFactor);
    float cavityAO = clamp(1.0 - max(dAvg - depth, 0.0) * 1.10, aoFloor, 1.0);
    cavityAO = mix(cavityAO, 1.0, normalCharW * 0.85);

    float sunVis = smoothstep(-0.04, 0.14, uSunDir.y);
    float moonVis = smoothstep(0.0, 0.18, uMoonDir.y) * uNightFactor;

    vec3 sunNoonCol = vec3(1.06, 1.02, 0.95);
    vec3 sunDawnCol = vec3(1.50, 0.90, 0.50);
    vec3 sunDuskCol = vec3(1.55, 0.76, 0.36);
    vec3 sunTwCol   = mix(sunDuskCol, sunDawnCol, uDawnBias);
    vec3 sunCol     = mix(sunTwCol, sunNoonCol, smoothstep(0.08, 0.52, uSunDir.y));
    float sunPower  = mix(0.95, 1.10, uDayFactor) * sunVis;

    vec3 moonCol    = vec3(0.32, 0.46, 0.76);
    float moonPower = 0.44 * moonVis;

    vec3 ambSkyDay   = vec3(0.48, 0.58, 0.74);
    vec3 ambGndDay   = vec3(0.44, 0.41, 0.36);
    vec3 ambSkyTw    = mix(vec3(0.36, 0.30, 0.50), vec3(0.48, 0.40, 0.52), uDawnBias);
    vec3 ambGndTw    = mix(vec3(0.44, 0.28, 0.20), vec3(0.42, 0.30, 0.22), uDawnBias);
    // Lifted nocturnal ground bounce (+18%) so under-eave pillars & shrine interiors stay clear at night
    vec3 ambSkyNight = vec3(0.068, 0.108, 0.205);
    vec3 ambGndNight = vec3(0.052, 0.072, 0.114);

    vec3 ambSky = mix(ambSkyNight, ambSkyDay, uDayFactor);
    ambSky = mix(ambSky, ambSkyTw, uTwilightFactor * 0.85);
    vec3 ambGnd = mix(ambGndNight, ambGndDay, uDayFactor);
    ambGnd = mix(ambGnd, ambGndTw, uTwilightFactor * 0.85);

    float hemi = N.y * 0.5 + 0.5;
    vec3 ambient = mix(ambGnd, ambSky, hemi) * cavityAO;

    float ndlSun = dot(N, uSunDir);
    float sunDiff = clamp((ndlSun + 0.24) / 1.24, 0.0, 1.0);
    float sunShadow = mix(computeSoftShadow(uv, uSunDir, right, up, depth), 1.0, normalCharW * 0.72);
    vec3 directSun = sunCol * (sunDiff * sunPower * sunShadow);

    float ndlMoon = dot(N, uMoonDir);
    float moonDiff = clamp((ndlMoon + 0.24) / 1.24, 0.0, 1.0);
    vec3 directMoon = moonCol * (moonDiff * moonPower);

    float backlit = pow(max(dot(V, uSunDir), 0.0), 4.0) * isFoliage * uTwilightFactor * sunVis * 0.30;
    vec3 targetLight = ambient + directSun + directMoon + sunCol * backlit;

    vec3 litScene;
    if (uUseRawSoft > 0.5) {
      // Relative-to-noon relighting for existing sunny paintings: at 12:30 noon targetLight == noonLight,
      // so daytime reproduces the original painting faithfully while dawn/dusk/night apply full 3D normal shifts!
      vec3 noonSunDir = normalize(vec3(0.121, 0.919, -0.376));
      float noonDiff = clamp((dot(N, noonSunDir) + 0.24) / 1.24, 0.0, 1.0);
      float noonShadow = mix(computeSoftShadow(uv, noonSunDir, right, up, depth), 1.0, normalCharW * 0.72);
      vec3 noonAmbient = mix(ambGndDay, ambSkyDay, hemi) * cavityAO;
      vec3 noonLight = noonAmbient + sunNoonCol * (noonDiff * 1.10 * noonShadow);
      vec3 relGain = clamp(targetLight / max(noonLight, vec3(0.28)), vec3(0.0), vec3(2.25));
      litScene = albedo * relGain;
    } else {
      litScene = albedo * targetLight;
    }

    // Distant aerial perspective only during twilight/night outdoors (zero daytime haze washing out distant hills)
    float mistSchedule = clamp(uTwilightFactor * 0.85 + uNightFactor * 0.75, 0.0, 1.0);
    float distFactor = smoothstep(0.06, 0.008, depth) * smoothstep(-0.04, 0.14, V.y) * (1.0 - uUnderRoof) * mistSchedule;
    vec3 mistTw    = mix(vec3(0.74, 0.38, 0.24), vec3(0.76, 0.48, 0.34), uDawnBias);
    vec3 mistNight = vec3(0.032, 0.058, 0.122);
    vec3 mistCol   = mix(mistNight, mistTw, uTwilightFactor / max(uTwilightFactor + uNightFactor, 0.001));
    litScene = mix(litScene, mistCol, distFactor * (0.09 * uTwilightFactor + 0.08 * uNightFactor));

    float edgeBand = skyMask * (1.0 - skyMask) * 4.0;
    vec3 cleanLit = mix(litScene, litScene * mix(1.0, 0.58, uNightFactor), edgeBand * 0.50);
    vec3 combined = mix(cleanLit, skyCol, skyMask);

    // Apply gentle ACES compression only during twilight/night (or diffuse scenes) so noon matches original painting 1:1
    float toneWeight = uUseRawSoft > 0.5 ? clamp(uTwilightFactor * 0.65 + uNightFactor * 0.75, 0.0, 0.80) : 1.0;
    vec3 toned = mix(combined, aces(combined * 1.05), toneWeight);
    vec3 litSrgb = toSrgb(toned);
    gl_FragColor = vec4(mix(albedoSrgb, litSrgb, activeBlend), uOpacity);
  }
`;

function makeSolidTexture(r: number, g: number, b: number, a = 255): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

let sharedFallbacks: {
  albedo: THREE.DataTexture;
  normal: THREE.DataTexture;
  sky: THREE.DataTexture;
  depth: THREE.DataTexture;
  charMask: THREE.DataTexture;
} | null = null;

export function getPanoramaFallbackTextures() {
  if (!sharedFallbacks) {
    sharedFallbacks = {
      albedo: makeSolidTexture(18, 18, 22),
      normal: makeSolidTexture(128, 128, 255),
      sky: makeSolidTexture(0, 0, 0),
      depth: makeSolidTexture(90, 90, 90),
      charMask: makeSolidTexture(0, 0, 0),
    };
  }
  return sharedFallbacks;
}

export function createPanoramaLightingMaterial(): THREE.ShaderMaterial {
  const fb = getPanoramaFallbackTextures();
  const initial = evaluatePanoramaCelestial(10 * 60);
  return new THREE.ShaderMaterial({
    vertexShader: PANORAMA_3D_LIGHTING_VERT,
    fragmentShader: PANORAMA_3D_LIGHTING_FRAG,
    depthTest: false,
    depthWrite: false,
    transparent: false,
    uniforms: {
      uAlbedoTex: { value: fb.albedo },
      uNormalTex: { value: fb.normal },
      uSkyMaskTex: { value: fb.sky },
      uDepthTex: { value: fb.depth },
      uCharMaskTex: { value: fb.charMask },
      uSunDir: { value: initial.sunDir.clone() },
      uMoonDir: { value: initial.moonDir.clone() },
      uDayFactor: { value: initial.dayFactor },
      uTwilightFactor: { value: initial.twilightFactor },
      uNightFactor: { value: initial.nightFactor },
      uDawnBias: { value: initial.dawnBias },
      uTimeSec: { value: initial.minuteOfDay * 0.08 },
      uUnderRoof: { value: 0.0 },
      uFollowTime: { value: 0.0 },
      uBlend: { value: 0.0 },
      uUseRawSoft: { value: 1.0 },
      uOpacity: { value: 1.0 },
    },
  });
}

export interface PanoramaLightingTextureBundle {
  sourceImageUrl: string;
  normalTex: THREE.Texture;
  skyMaskTex: THREE.Texture;
  depthTex: THREE.Texture;
  underRoof: boolean;
  skyRatio: number;
  cached?: boolean;
  seconds?: number;
}

const mapsRequestCache = new Map<string, Promise<PanoramaLightingMaps | null>>();
const textureBundleCache = new Map<string, Promise<PanoramaLightingTextureBundle | null>>();
const loadedBundleLru: Array<{ url: string; bundle: PanoramaLightingTextureBundle }> = [];
const MAX_CACHED_TEXTURE_BUNDLES = 12;

export function requestPanoramaLightingMaps(imageUrl: string): Promise<PanoramaLightingMaps | null> {
  const cleanUrl = String(imageUrl || "").trim();
  if (!cleanUrl || !cleanUrl.startsWith("/generated-images/")) {
    return Promise.resolve(null);
  }
  const existing = mapsRequestCache.get(cleanUrl);
  if (existing) return existing;

  const job = fetch("/api/panorama-lighting/maps", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ imageUrl: cleanUrl }),
  })
    .then(async (res) => {
      if (!res.ok) return null;
      const payload = await res.json();
      const maps = payload?.maps as PanoramaLightingMaps | undefined;
      if (!maps?.normalUrl || !maps?.skyMaskUrl || !maps?.depthUrl) return null;
      return maps;
    })
    .catch(() => null)
    .then((maps) => {
      if (!maps) mapsRequestCache.delete(cleanUrl);
      return maps;
    });

  mapsRequestCache.set(cleanUrl, job);
  return job;
}

function loadRawTexture(url: string): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.NoColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      resolve(tex);
    };
    img.onerror = () => reject(new Error(`Failed to load panorama lighting texture: ${url}`));
    img.src = url;
  });
}

function touchBundleLru(url: string, bundle: PanoramaLightingTextureBundle) {
  const existingIndex = loadedBundleLru.findIndex((item) => item.url === url);
  if (existingIndex >= 0) {
    loadedBundleLru.splice(existingIndex, 1);
  }
  loadedBundleLru.push({ url, bundle });
  while (loadedBundleLru.length > MAX_CACHED_TEXTURE_BUNDLES) {
    const evicted = loadedBundleLru.shift();
    if (!evicted) break;
    textureBundleCache.delete(evicted.url);
    evicted.bundle.normalTex.dispose();
    evicted.bundle.skyMaskTex.dispose();
    evicted.bundle.depthTex.dispose();
  }
}

export function loadPanoramaLightingTextureBundle(
  imageUrl: string,
): Promise<PanoramaLightingTextureBundle | null> {
  const cleanUrl = String(imageUrl || "").trim();
  if (!cleanUrl || !cleanUrl.startsWith("/generated-images/")) {
    return Promise.resolve(null);
  }
  const existing = textureBundleCache.get(cleanUrl);
  if (existing) {
    void existing.then((bundle) => {
      if (bundle) touchBundleLru(cleanUrl, bundle);
    });
    return existing;
  }

  const job = requestPanoramaLightingMaps(cleanUrl)
    .then(async (maps) => {
      if (!maps) return null;
      const [normalTex, skyMaskTex, depthTex] = await Promise.all([
        loadRawTexture(maps.normalUrl),
        loadRawTexture(maps.skyMaskUrl),
        loadRawTexture(maps.depthUrl),
      ]);
      const bundle: PanoramaLightingTextureBundle = {
        sourceImageUrl: cleanUrl,
        normalTex,
        skyMaskTex,
        depthTex,
        underRoof: maps.underRoof,
        skyRatio: maps.skyRatio,
        cached: maps.cached,
        seconds: maps.seconds,
      };
      touchBundleLru(cleanUrl, bundle);
      return bundle;
    })
    .catch(() => null)
    .then((bundle) => {
      if (!bundle) textureBundleCache.delete(cleanUrl);
      return bundle;
    });

  textureBundleCache.set(cleanUrl, job);
  return job;
}

export interface PanoramaCharacterPatchMaskInput {
  id: string;
  patchImageUrl: string;
  patchSilhouetteUrl?: string;
  patchTextureRect: {
    x: number;
    y: number;
    width: number;
    height: number;
    wraps?: boolean;
  };
}

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    img.src = url;
  });
}

function startMaskWorker() {
  if (typeof Worker === "undefined") return null;
  try {
    return new Worker(new URL("./panoramaCharacterMask.worker.ts", import.meta.url), { type: "module" });
  } catch {
    return null;
  }
}

/**
 * Composites visible scene-island character masks into a 1024x512 texture using BOTH:
 *   1) Saved YOLOE silhouette (`character_silhouette_*.png`), AND
 *   2) Exact pixel difference `|patchImage - baseImage|` inside `patchTextureRect`
 *      so accessories missed by YOLOE (e.g. tall red hair ribbons, hats, gohei wands)
 *      are 100% protected from sky/moon replacement while open sky pixels inside the
 *      patch box remain 0.0 (zero rectangular/trapezoidal sky artifacts!).
 * Channels: R = exact union mask (normal smoothing), G = +3px dilated mask (sky/moon protection).
 */
export async function buildPanoramaCharacterMaskTexture(
  baseImageUrl: string,
  patches: PanoramaCharacterPatchMaskInput[],
  signal?: AbortSignal,
): Promise<THREE.CanvasTexture | null> {
  if (signal?.aborted || !baseImageUrl || !patches.length) return null;
  // Load the worker module while images decode. A startup error can arrive before painting finishes.
  const worker = startMaskWorker();
  let failed = false;
  let cancel = () => {};
  const result = new Promise<Uint8ClampedArray | null>((resolve) => {
    if (!worker) return resolve(null);
    cancel = () => {
      worker.terminate();
      resolve(null);
    };
    signal?.addEventListener("abort", cancel, { once: true });
    worker.onmessage = ({ data }) => resolve(data);
    worker.onerror = worker.onmessageerror = () => {
      failed = true;
      resolve(null);
    };
  });
  try {
    const readLayers = await paintCharacterMaskLayers(baseImageUrl, patches, signal);
    if (!readLayers || signal?.aborted) return null;
    let layers = readLayers();
    if (worker && !failed) {
      try {
        worker.postMessage(layers, [layers.basePx.buffer, layers.compPx.buffer, layers.silPx.buffer]);
        const pixels = await result;
        if (signal?.aborted) return null;
        if (pixels) return packMaskTexture(pixels, layers.cw, layers.ch);
      } catch {
        // A failed transfer can detach the source arrays. Read them again from the canvases.
      }
      layers = readLayers();
    }
    return packMaskTexture(combineCharacterMask(layers), layers.cw, layers.ch);
  } finally {
    signal?.removeEventListener("abort", cancel);
    if (!signal?.aborted) worker?.terminate();
  }
}

async function paintCharacterMaskLayers(
  baseImageUrl: string,
  patches: PanoramaCharacterPatchMaskInput[],
  signal?: AbortSignal,
): Promise<(() => MaskLayers) | null> {
  const baseImg = await loadHtmlImage(baseImageUrl).catch(() => null);
  if (!baseImg || signal?.aborted) return null;
  const baseW = baseImg.naturalWidth || baseImg.width;
  const baseH = baseImg.naturalHeight || baseImg.height;
  if (baseW <= 0 || baseH <= 0) return null;

  const cw = 1024;
  const ch = 512;
  const makeLayer = () => {
    const c = document.createElement("canvas");
    c.width = cw;
    c.height = ch;
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return null;
    g.fillStyle = "#000000";
    g.fillRect(0, 0, cw, ch);
    return { c, g };
  };
  const baseLayer = makeLayer();
  const patchCompositeLayer = makeLayer();
  const exactLayer = makeLayer();
  if (!baseLayer || !patchCompositeLayer || !exactLayer) return null;

  baseLayer.g.drawImage(baseImg, 0, 0, cw, ch);
  patchCompositeLayer.g.drawImage(baseImg, 0, 0, cw, ch);

  const sx = cw / baseW;
  const sy = ch / baseH;

  for (const patch of patches) {
    const rect = patch.patchTextureRect;
    const legacyId = /^\/generated-images\/character_state_scene_island_pat_(\d+_[0-9a-f]+)\.png$/.exec(
      patch.patchImageUrl,
    )?.[1];
    const maskUrl = patch.patchSilhouetteUrl || (legacyId ? `/generated-images/character_silhouette_${legacyId}.png` : "");
    const [maskImg, patchImg] = await Promise.all([
      maskUrl ? loadHtmlImage(maskUrl).catch(() => null) : Promise.resolve(null),
      patch.patchImageUrl ? loadHtmlImage(patch.patchImageUrl).catch(() => null) : Promise.resolve(null),
    ]);

    if (signal?.aborted) return null;
    const drawSegment = (dx: number, dw: number, srcFracStart: number, srcFracSpan: number) => {
      const rx = dx * sx;
      const ry = rect.y * sy;
      const rw = dw * sx;
      const rh = rect.height * sy;

      if (patchImg) {
        const pw = patchImg.naturalWidth || patchImg.width;
        const ph = patchImg.naturalHeight || patchImg.height;
        patchCompositeLayer.g.drawImage(
          patchImg,
          srcFracStart * pw,
          0,
          Math.max(1, srcFracSpan * pw),
          ph,
          rx,
          ry,
          rw,
          rh,
        );
      }

      if (maskImg) {
        const mw = maskImg.naturalWidth || maskImg.width;
        const mh = maskImg.naturalHeight || maskImg.height;
        exactLayer.g.save();
        exactLayer.g.globalCompositeOperation = "lighter";
        exactLayer.g.drawImage(
          maskImg,
          srcFracStart * mw,
          0,
          Math.max(1, srcFracSpan * mw),
          mh,
          rx,
          ry,
          rw,
          rh,
        );
        exactLayer.g.restore();
      }
    };

    if (rect.wraps) {
      const rightW = baseW - rect.x;
      const leftW = Math.max(0, rect.width - rightW);
      const rightFrac = rightW / Math.max(1, rect.width);
      drawSegment(rect.x, rightW, 0, rightFrac);
      if (leftW > 0) drawSegment(0, leftW, rightFrac, Math.max(0, 1 - rightFrac));
    } else {
      drawSegment(rect.x, rect.width, 0, 1);
    }
  }

  return () => ({
    cw,
    ch,
    basePx: baseLayer.g.getImageData(0, 0, cw, ch).data,
    compPx: patchCompositeLayer.g.getImageData(0, 0, cw, ch).data,
    silPx: exactLayer.g.getImageData(0, 0, cw, ch).data,
  });
}

function packMaskTexture(pixels: Uint8ClampedArray, cw: number, ch: number) {
  // Pack R=clean union mask, G=solid +3px dilated mask into final CanvasTexture
  const outCanvas = document.createElement("canvas");
  outCanvas.width = cw;
  outCanvas.height = ch;
  const outCtx = outCanvas.getContext("2d");
  if (!outCtx) return null;
  const packed = outCtx.createImageData(cw, ch);
  packed.data.set(pixels);
  outCtx.putImageData(packed, 0, 0);

  const tex = new THREE.CanvasTexture(outCanvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
