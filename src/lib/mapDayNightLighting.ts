import * as THREE from "three";
import {
  MAP_TILE_RELIEF_BASE_HEIGHT,
  MAP_TILE_RELIEF_DEFAULTS,
  sampleMapDepth,
  type MapDepthField,
} from "./illustratedMapDepth";
import { depthTrendAt, depthTrendRange, fitDepthTrend } from "./mapDepthTrend";
import type { MapSpaceKind } from "../types/game";

export type MapTileLightMode = "world" | "fixed";

export interface WorldDayNightLighting {
  totalMinutes: number;
  day: number;
  minuteOfDay: number;
  timeText: string;
  phaseLabel: string;
  dotColor: string;
  isMoon: boolean;
  lightDir: THREE.Vector3;
  dirColor: THREE.Color;
  dirIntensity: number;
  skyColor: THREE.Color;
  groundColor: THREE.Color;
  hemiIntensity: number;
  /** Gentle terrain self-shadow intensity (kept subtle so reliefs feel sculpted without darkening regions). */
  shadowIntensity: number;
  /** Final grade applied after relighting (all exactly neutral at the reference noon). */
  exposure: number;
  saturation: number;
  contrast: number;
  lift: THREE.Color;
}

interface PaletteStop {
  hour: number;
  dirColor: string;
  dirIntensity: number;
  skyColor: string;
  groundColor: string;
  hemiIntensity: number;
  shadowIntensity: number;
  exposure: number;
  saturation: number;
  contrast: number;
  lift: string;
}

/**
 * The painted map tiles already contain daylight. Lighting is applied RELATIVE to this moment:
 * at 12:30 the lit map equals the painting exactly; other times only add the change from noon
 * (see MAP_RELIGHT_COMMON_GLSL). Shared with the 360° panorama experiment (v4).
 */
export const MAP_RELIGHT_REFERENCE_MINUTES = 12 * 60 + 30;

const NIGHT_STOP: Omit<PaletteStop, "hour"> = {
  dirColor: "#a6c2ff",
  dirIntensity: 0.66,
  skyColor: "#5269a6",
  groundColor: "#2e3858",
  hemiIntensity: 0.75,
  shadowIntensity: 0.30,
  exposure: 1.65,
  saturation: 0.80,
  contrast: 1.06,
  lift: "#04070c",
};

// 24-hour stops. Dusk pairs a golden sun with a neutral cool-blue sky fill (a violet fill
// turned warm ground into grey-mauve); night is moonlit blue but kept readable via exposure.
const DAY_NIGHT_STOPS: readonly PaletteStop[] = [
  { hour: 0.0, ...NIGHT_STOP },
  {
    hour: 4.8,
    dirColor: "#98b4f5", dirIntensity: 0.57,
    skyColor: "#576d9e", groundColor: "#363e5a", hemiIntensity: 0.84,
    shadowIntensity: 0.28,
    exposure: 1.55, saturation: 0.84, contrast: 1.05, lift: "#06080f",
  },
  {
    hour: 6.35, // 黎明
    dirColor: "#ffc286", dirIntensity: 2.10,
    skyColor: "#93a6ca", groundColor: "#9a8372", hemiIntensity: 1.28,
    shadowIntensity: 0.34,
    exposure: 1.10, saturation: 1.04, contrast: 1.08, lift: "#000000",
  },
  {
    hour: 8.5, // 上午
    dirColor: "#fff3dc", dirIntensity: 2.20,
    skyColor: "#cadaf0", groundColor: "#bdb5a6", hemiIntensity: 1.85,
    shadowIntensity: 0.26,
    exposure: 1.02, saturation: 1.02, contrast: 1.02, lift: "#000000",
  },
  {
    hour: 12.5, // 正午 = 原画
    dirColor: "#fffaf0", dirIntensity: 2.09,
    skyColor: "#dfe9f5", groundColor: "#c2bcb0", hemiIntensity: 1.98,
    shadowIntensity: 0.20,
    exposure: 1.0, saturation: 1.0, contrast: 1.0, lift: "#000000",
  },
  {
    hour: 15.6, // 午后
    dirColor: "#ffe4b4", dirIntensity: 2.30,
    skyColor: "#c4d2e6", groundColor: "#c6ae90", hemiIntensity: 1.76,
    shadowIntensity: 0.28,
    exposure: 1.03, saturation: 1.03, contrast: 1.04, lift: "#000000",
  },
  {
    hour: 17.35, // 黄昏
    dirColor: "#ffae58", dirIntensity: 2.75,
    skyColor: "#8e9cc0", groundColor: "#a87c5e", hemiIntensity: 1.14,
    shadowIntensity: 0.36,
    exposure: 1.12, saturation: 1.10, contrast: 1.12, lift: "#000000",
  },
  {
    hour: 18.75, // 暮色
    dirColor: "#a0b6ff", dirIntensity: 0.53,
    skyColor: "#5d74a8", groundColor: "#404866", hemiIntensity: 0.88,
    shadowIntensity: 0.30,
    exposure: 1.55, saturation: 0.88, contrast: 1.05, lift: "#05070e",
  },
  { hour: 21.2, ...NIGHT_STOP }, // 月夜
  { hour: 24.0, ...NIGHT_STOP },
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpHex(hexA: string, hexB: string, t: number): THREE.Color {
  return new THREE.Color(hexA).lerp(new THREE.Color(hexB), t);
}

function phaseInfo(hour: number): { label: string; dot: string } {
  if (hour < 5.2) return { label: "深夜", dot: "#7ba7ff" };
  if (hour < 7.0) return { label: "黎明", dot: "#ff9b5c" };
  if (hour < 10.5) return { label: "上午", dot: "#ffe296" };
  if (hour < 14.2) return { label: "正午", dot: "#fff6d6" };
  if (hour < 16.5) return { label: "午后", dot: "#ffd88a" };
  if (hour < 18.25) return { label: "黄昏", dot: "#ff7a3b" };
  if (hour < 19.6) return { label: "暮色", dot: "#8d8eff" };
  return { label: "月夜", dot: "#85b8ff" };
}

export function evaluateWorldDayNightLighting(totalMinutesRaw: number): WorldDayNightLighting {
  const safeTotal = Number.isFinite(totalMinutesRaw) ? Math.max(0, totalMinutesRaw) : 10 * 60;
  const day = Math.floor(safeTotal / 1440) + 1;
  const minuteOfDay = ((safeTotal % 1440) + 1440) % 1440;
  const hour = minuteOfDay / 60;
  const hh = Math.floor(hour);
  const mm = Math.floor(minuteOfDay % 60);
  const timeText = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;

  let idx = 0;
  while (idx < DAY_NIGHT_STOPS.length - 2 && hour > DAY_NIGHT_STOPS[idx + 1].hour) idx++;
  const a = DAY_NIGHT_STOPS[idx];
  const b = DAY_NIGHT_STOPS[idx + 1];
  const rawT = b.hour > a.hour ? (hour - a.hour) / (b.hour - a.hour) : 0;
  const t = rawT * rawT * (3 - 2 * rawT);

  // Sun sweeps East (+X) at 06:00 -> High South (+Z) at 12:00 -> West (-X) at 18:00
  const sunAngle = ((hour - 6) / 12) * Math.PI;
  const sunElevRad = Math.sin(sunAngle) * THREE.MathUtils.degToRad(62);
  const sunHoriz = Math.cos(sunElevRad);
  const sunDir = new THREE.Vector3(
    Math.cos(sunAngle) * sunHoriz,
    Math.sin(sunElevRad),
    0.34 * sunHoriz + 0.14 * Math.sin(sunAngle),
  ).normalize();

  // Moon sweeps East -> West smoothly through the night (18:00..06:00)
  const moonHour = (hour + 12) % 24;
  const moonAngle = ((moonHour - 6) / 12) * Math.PI;
  const moonElevRad = Math.sin(moonAngle) * THREE.MathUtils.degToRad(50);
  const moonHoriz = Math.cos(moonElevRad);
  const moonDir = new THREE.Vector3(
    Math.cos(moonAngle) * moonHoriz,
    Math.sin(moonElevRad),
    -0.22 * moonHoriz + 0.20 * Math.sin(moonAngle),
  ).normalize();

  const isMoon = hour < 5.75 || hour >= 18.35;
  const lightDir = (isMoon ? moonDir : sunDir).clone();
  const minY = Math.sin(THREE.MathUtils.degToRad(14));
  if (lightDir.y < minY) {
    lightDir.y = minY;
    lightDir.normalize();
  }

  // Soft transition dip at the sun/moon handoff so shadows never pop harshly
  const dawnDip = 1 - 0.5 * Math.exp(-Math.pow((hour - 5.75) / 0.34, 2));
  const duskDip = 1 - 0.5 * Math.exp(-Math.pow((hour - 18.35) / 0.34, 2));
  const handoff = Math.min(dawnDip, duskDip);

  const { label: phaseLabel, dot: dotColor } = phaseInfo(hour);

  return {
    totalMinutes: safeTotal,
    day,
    minuteOfDay,
    timeText,
    phaseLabel,
    dotColor,
    isMoon,
    lightDir,
    dirColor: lerpHex(a.dirColor, b.dirColor, t),
    dirIntensity: lerp(a.dirIntensity, b.dirIntensity, t) * handoff,
    skyColor: lerpHex(a.skyColor, b.skyColor, t),
    groundColor: lerpHex(a.groundColor, b.groundColor, t),
    hemiIntensity: lerp(a.hemiIntensity, b.hemiIntensity, t),
    shadowIntensity: lerp(a.shadowIntensity, b.shadowIntensity, t) * handoff,
    exposure: lerp(a.exposure, b.exposure, t),
    saturation: lerp(a.saturation, b.saturation, t),
    contrast: lerp(a.contrast, b.contrast, t),
    lift: lerpHex(a.lift, b.lift, t),
  };
}

// ---------------------------------------------------------------------------
// Relative-to-noon relighting shared by the 3D overview tiles and the focused photo map.
// result = painting * shading(now) / shading(noon), then a gentle grade (neutral at noon).
// ---------------------------------------------------------------------------

export interface MapRelightUniforms {
  [name: string]: THREE.IUniform;
  uMapNoonDir: THREE.IUniform<THREE.Vector3>;
  uMapNoonDirColor: THREE.IUniform<THREE.Color>;
  uMapNoonSky: THREE.IUniform<THREE.Color>;
  uMapNoonGround: THREE.IUniform<THREE.Color>;
  uMapDir: THREE.IUniform<THREE.Vector3>;
  uMapDirColor: THREE.IUniform<THREE.Color>;
  uMapSky: THREE.IUniform<THREE.Color>;
  uMapGround: THREE.IUniform<THREE.Color>;
  uMapExposure: THREE.IUniform<number>;
  uMapSaturation: THREE.IUniform<number>;
  uMapContrast: THREE.IUniform<number>;
  uMapLift: THREE.IUniform<THREE.Color>;
  uMapRelightOn: THREE.IUniform<number>;
}

export function createMapRelightUniforms(): MapRelightUniforms {
  return {
    uMapNoonDir: { value: new THREE.Vector3(0, 1, 0) },
    uMapNoonDirColor: { value: new THREE.Color(1, 1, 1) },
    uMapNoonSky: { value: new THREE.Color(1, 1, 1) },
    uMapNoonGround: { value: new THREE.Color(0.5, 0.5, 0.5) },
    uMapDir: { value: new THREE.Vector3(0, 1, 0) },
    uMapDirColor: { value: new THREE.Color(1, 1, 1) },
    uMapSky: { value: new THREE.Color(1, 1, 1) },
    uMapGround: { value: new THREE.Color(0.5, 0.5, 0.5) },
    uMapExposure: { value: 1 },
    uMapSaturation: { value: 1 },
    uMapContrast: { value: 1 },
    uMapLift: { value: new THREE.Color(0, 0, 0) },
    uMapRelightOn: { value: 0 },
  };
}

/**
 * Fills relight uniforms. `frame` maps world directions into the shader's space:
 * "world" keeps three.js world axes (overview); "photo" converts to the top-down photo plane
 * (x = east, y = image up/north, z = up toward the camera).
 */
export function updateMapRelightUniforms(
  uniforms: MapRelightUniforms,
  state: WorldDayNightLighting,
  enabled: boolean,
  frame: "world" | "photo" = "world",
) {
  const noon = evaluateWorldDayNightLighting(MAP_RELIGHT_REFERENCE_MINUTES);
  const toFrame = (dir: THREE.Vector3, out: THREE.Vector3) =>
    frame === "photo" ? out.set(dir.x, -dir.z, dir.y).normalize() : out.copy(dir).normalize();
  toFrame(noon.lightDir, uniforms.uMapNoonDir.value);
  uniforms.uMapNoonDirColor.value.copy(noon.dirColor).multiplyScalar(noon.dirIntensity);
  uniforms.uMapNoonSky.value.copy(noon.skyColor).multiplyScalar(noon.hemiIntensity);
  uniforms.uMapNoonGround.value.copy(noon.groundColor).multiplyScalar(noon.hemiIntensity);
  toFrame(state.lightDir, uniforms.uMapDir.value);
  uniforms.uMapDirColor.value.copy(state.dirColor).multiplyScalar(state.dirIntensity);
  uniforms.uMapSky.value.copy(state.skyColor).multiplyScalar(state.hemiIntensity);
  uniforms.uMapGround.value.copy(state.groundColor).multiplyScalar(state.hemiIntensity);
  uniforms.uMapExposure.value = state.exposure;
  uniforms.uMapSaturation.value = state.saturation;
  uniforms.uMapContrast.value = state.contrast;
  uniforms.uMapLift.value.copy(state.lift);
  uniforms.uMapRelightOn.value = enabled ? 1 : 0;
}

export const MAP_RELIGHT_COMMON_GLSL = /* glsl */ `
uniform vec3 uMapNoonDir;
uniform vec3 uMapNoonDirColor;
uniform vec3 uMapNoonSky;
uniform vec3 uMapNoonGround;
uniform vec3 uMapDir;
uniform vec3 uMapDirColor;
uniform vec3 uMapSky;
uniform vec3 uMapGround;
uniform float uMapExposure;
uniform float uMapSaturation;
uniform float uMapContrast;
uniform vec3 uMapLift;
uniform float uMapRelightOn;

// Same form as three.js Lambert: directional N.L plus hemisphere sky/ground blend.
vec3 mapRelightShade(vec3 n, vec3 l, vec3 up, vec3 dirColor, vec3 sky, vec3 ground) {
  return max(dot(n, l), 0.0) * dirColor + mix(ground, sky, 0.5 * dot(n, up) + 0.5);
}

// Neutral at noon: exposure 1, saturation 1, contrast 1, no lift; hue-preserving soft shoulder.
vec3 mapRelightGrade(vec3 c) {
  c = c * uMapExposure + uMapLift;
  float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(y), c, uMapSaturation);
  c = 0.18 * pow(max(c, vec3(0.0)) / 0.18, vec3(uMapContrast));
  float m = max(max(c.r, c.g), c.b);
  if (m > 0.94) {
    float mm = 0.94 + 0.06 * (1.0 - exp(-(m - 0.94) / 0.06));
    c *= mm / m;
  }
  return c;
}
`;

/**
 * Patches a lit MeshLambertMaterial: three.js computes shading at the current time (with the
 * real shadow map); we divide by the shading the same surface gets at noon.
 */
export function applyMapRelightToLambert(material: THREE.MeshLambertMaterial, uniforms: MapRelightUniforms) {
  material.toneMapped = false;
  material.defines = { ...(material.defines || {}), MAP_RELIGHT_LAMBERT: "" };
  material.customProgramCacheKey = () => "map-relight-lambert-v1";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${MAP_RELIGHT_COMMON_GLSL}`)
      .replace("#include <opaque_fragment>", /* glsl */ `
        {
          vec3 mapAlbedo = max(diffuseColor.rgb, vec3(1e-3));
          vec3 mapNoonL = normalize((viewMatrix * vec4(uMapNoonDir, 0.0)).xyz);
          vec3 mapUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          vec3 mapShadeNoon = mapRelightShade(normal, mapNoonL, mapUp, uMapNoonDirColor, uMapNoonSky, uMapNoonGround) * RECIPROCAL_PI;
          vec3 mapRatio = clamp((outgoingLight / mapAlbedo) / max(mapShadeNoon, vec3(0.02)), 0.0, 2.6);
          outgoingLight = mapRelightGrade(diffuseColor.rgb * mapRatio);
        }
        #include <opaque_fragment>`);
  };
  material.needsUpdate = true;
}

/**
 * Patches the focused photo map (MeshBasicMaterial). Normals come from a smoothed normal texture;
 * worldMask (R) is 1 where the region follows world time and 0 for fixed-light regions (RULES T22).
 */
export function applyMapRelightToPhoto(
  material: THREE.MeshBasicMaterial,
  uniforms: MapRelightUniforms,
  normalTexture: THREE.Texture,
  worldMaskTexture: THREE.Texture,
) {
  material.customProgramCacheKey = () => "map-relight-photo-v1";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, {
      uMapNormalTex: { value: normalTexture },
      uMapWorldMaskTex: { value: worldMaskTexture },
    });
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${MAP_RELIGHT_COMMON_GLSL}\nuniform sampler2D uMapNormalTex;\nuniform sampler2D uMapWorldMaskTex;`)
      .replace("#include <opaque_fragment>", /* glsl */ `
        if (uMapRelightOn > 0.5) {
          vec3 mapN = normalize(texture2D(uMapNormalTex, vMapUv).xyz * 2.0 - 1.0);
          float mapWorldLit = texture2D(uMapWorldMaskTex, vMapUv).r;
          vec3 mapUp = vec3(0.0, 0.0, 1.0);
          vec3 mapShadeNow = mapRelightShade(mapN, normalize(uMapDir), mapUp, uMapDirColor, uMapSky, uMapGround);
          vec3 mapShadeNoon = mapRelightShade(mapN, normalize(uMapNoonDir), mapUp, uMapNoonDirColor, uMapNoonSky, uMapNoonGround);
          vec3 mapLit = mapRelightGrade(outgoingLight * clamp(mapShadeNow / max(mapShadeNoon, vec3(0.02)), 0.0, 2.6));
          outgoingLight = mix(outgoingLight, mapLit, mapWorldLit);
        }
        #include <opaque_fragment>`);
  };
  material.needsUpdate = true;
}

function boxBlurGrid(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  if (radius <= 0) return src.slice();
  return boxBlur2D(src, w, h, radius);
}

/**
 * Builds a smoothed normal texture for a stitched photo map from its depth field
 * (same two-scale smoothing idea as applySmoothReliefNormals, so slopes read without brush speckle).
 * Encoded in the photo frame: x = east, y = image up, z = toward the camera.
 */
export function makeMapPhotoNormalTexture(
  field: MapDepthField,
  tileWidthU: number,
  tileWorldSize: number,
): THREE.CanvasTexture {
  const pxPerTile = 96;
  const w = Math.max(16, Math.min(1024, Math.round(pxPerTile / Math.max(0.04, tileWidthU))));
  const h = Math.max(16, Math.min(1024, Math.round(w * field.height / Math.max(1, field.width))));
  const raw = new Float32Array(w * h);
  const heightScale = MAP_TILE_RELIEF_BASE_HEIGHT * MAP_TILE_RELIEF_DEFAULTS.gain;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      raw[y * w + x] = sampleMapDepth(field, x / (w - 1), y / (h - 1)) * heightScale;
    }
  }
  const meso = boxBlurGrid(boxBlurGrid(raw, w, h, 1), w, h, 1);
  const macro = boxBlurGrid(boxBlurGrid(meso, w, h, 2), w, h, 2);
  const worldPerPxX = tileWorldSize / (tileWidthU * (w - 1));
  // Grid keeps the image aspect, so one pixel step is (almost exactly) the same world length in y.
  const worldPerPxY = worldPerPxX * (field.height / Math.max(1, field.width)) * ((w - 1) / Math.max(1, h - 1));
  const at = (x: number, y: number) => {
    const cx = Math.max(0, Math.min(w - 1, x));
    const cy = Math.max(0, Math.min(h - 1, y));
    const i = cy * w + cx;
    return macro[i] * 0.64 + meso[i] * 0.36;
  };
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(w, h);
  const n = new THREE.Vector3();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dhdx = (at(x + 1, y) - at(x - 1, y)) / (2 * worldPerPxX);
      // Image rows grow downward; photo-frame +y points up the image.
      const dhdy = -(at(x, y + 1) - at(x, y - 1)) / (2 * worldPerPxY);
      n.set(-dhdx * 1.15, -dhdy * 1.15, 1).normalize();
      const o = (y * w + x) * 4;
      image.data[o] = Math.round((n.x * 0.5 + 0.5) * 255);
      image.data[o + 1] = Math.round((n.y * 0.5 + 0.5) * 255);
      image.data[o + 2] = Math.round((n.z * 0.5 + 0.5) * 255);
      image.data[o + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

/** R = 1 where the region follows world time, 0 for fixed-light regions (RULES T22). */
export function makeMapPhotoWorldMaskTexture(
  regions: Array<{ id: string; rect: readonly [number, number, number, number] }>,
  spaceKind: MapSpaceKind | undefined,
  regionLightModes?: Record<string, MapTileLightMode>,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = "#fff";
  for (const region of regions) {
    if (resolveMapTileLightMode(region.id, spaceKind, regionLightModes) !== "world") continue;
    const [x, y, rw, rh] = region.rect;
    ctx.fillRect(Math.floor(x * 256) - 1, Math.floor(y * 256) - 1, Math.ceil(rw * 256) + 2, Math.ceil(rh * 256) + 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

/**
 * RULES T22 universal lighting mode lookup for any world's 3D map tiles:
 * explicit region lightMode ("world" | "fixed") wins first; legacy worlds without
 * regionMeta fall back to "fixed" for underground/interior layers and "world" for outdoor layers.
 */
export function resolveMapTileLightMode(
  regionId: string | undefined,
  spaceKind: MapSpaceKind | undefined,
  regionLightModes?: Record<string, MapTileLightMode>,
): MapTileLightMode {
  const explicit = regionId ? regionLightModes?.[regionId] : undefined;
  if (explicit === "fixed" || explicit === "world") return explicit;
  if (spaceKind === "underground" || spaceKind === "interior") return "fixed";
  return "world";
}

export function extractScenarioRegionLightModes(scenario: unknown): Record<string, MapTileLightMode> {
  const result: Record<string, MapTileLightMode> = {};
  if (!scenario || typeof scenario !== "object") return result;
  const record = scenario as {
    creativeBrief?: { creatorStudio?: { regionMeta?: Record<string, { lightMode?: unknown }> } };
    mapRegions?: Array<{ id?: unknown; lightMode?: unknown }>;
  };
  const regionMeta = record.creativeBrief?.creatorStudio?.regionMeta;
  if (regionMeta && typeof regionMeta === "object") {
    for (const [id, meta] of Object.entries(regionMeta)) {
      if (meta?.lightMode === "fixed" || meta?.lightMode === "world") {
        result[id] = meta.lightMode;
      }
    }
  }
  if (Array.isArray(record.mapRegions)) {
    for (const region of record.mapRegions) {
      const id = typeof region?.id === "string" ? region.id : "";
      if (id && !result[id] && (region?.lightMode === "fixed" || region?.lightMode === "world")) {
        result[id] = region.lightMode;
      }
    }
  }
  return result;
}

function boxBlur2D(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  const inv = 1 / (2 * radius + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      sum += src[row + Math.max(0, Math.min(w - 1, k))];
    }
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum * inv;
      const addX = Math.min(w - 1, x + radius + 1);
      const remX = Math.max(0, x - radius);
      sum += src[row + addX] - src[row + remX];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      sum += tmp[Math.max(0, Math.min(h - 1, k)) * w + x];
    }
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum * inv;
      const addY = Math.min(h - 1, y + radius + 1);
      const remY = Math.max(0, y - radius);
      sum += tmp[addY * w + x] - tmp[remY * w + x];
    }
  }
  return dst;
}

/**
 * Replaces raw per-vertex normals on a relief PlaneGeometry with two-scale
 * Gaussian-smoothed heightfield normals so global directional sun/moon lighting
 * sculpts macro terrain slopes smoothly without brushstroke speckle noise.
 */
export function applySmoothReliefNormals(
  geometry: THREE.PlaneGeometry,
  width: number,
  height: number,
  field: MapDepthField,
  trendField: MapDepthField = field,
) {
  const gridSize = 192;
  const trend = fitDepthTrend(trendField);
  const { gain, detrend, removal } = MAP_TILE_RELIEF_DEFAULTS;
  const amount = detrend ? removal / 100 : 0;
  const { offset } = depthTrendRange(trendField, trend, amount);

  const raw = new Float32Array(gridSize * gridSize);
  for (let y = 0; y < gridSize; y++) {
    const v = y / (gridSize - 1);
    for (let x = 0; x < gridSize; x++) {
      const u = x / (gridSize - 1);
      raw[y * gridSize + x] =
        (sampleMapDepth(field, u, v) - depthTrendAt(trend, u, v) * amount + offset) *
        MAP_TILE_RELIEF_BASE_HEIGHT *
        gain;
    }
  }

  const meso = boxBlur2D(boxBlur2D(raw, gridSize, gridSize, 2), gridSize, gridSize, 2);
  const macro = boxBlur2D(boxBlur2D(meso, gridSize, gridSize, 4), gridSize, gridSize, 4);
  const blended = new Float32Array(gridSize * gridSize);
  for (let i = 0; i < blended.length; i++) {
    blended[i] = macro[i] * 0.64 + meso[i] * 0.36;
  }

  const sampleGrid = (u: number, v: number) => {
    const gx = Math.max(0, Math.min(gridSize - 1, u * (gridSize - 1)));
    const gy = Math.max(0, Math.min(gridSize - 1, v * (gridSize - 1)));
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const x1 = Math.min(gridSize - 1, x0 + 1);
    const y1 = Math.min(gridSize - 1, y0 + 1);
    const fx = gx - x0;
    const fy = gy - y0;
    const a = blended[y0 * gridSize + x0] * (1 - fx) + blended[y0 * gridSize + x1] * fx;
    const b = blended[y1 * gridSize + x0] * (1 - fx) + blended[y1 * gridSize + x1] * fx;
    return a * (1 - fy) + b * fy;
  };

  const uv = geometry.attributes.uv;
  const normals = geometry.attributes.normal;
  const eps = 2.0 / gridSize;
  const n = new THREE.Vector3();
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = 1 - uv.getY(i);
    const hL = sampleGrid(u - eps, v);
    const hR = sampleGrid(u + eps, v);
    const hU = sampleGrid(u, v - eps);
    const hD = sampleGrid(u, v + eps);
    const dhdx = (hR - hL) / (2 * eps * width);
    const dhdy = -(hD - hU) / (2 * eps * height);
    n.set(-dhdx * 1.15, -dhdy * 1.15, 1.0).normalize();
    normals.setXYZ(i, n.x, n.y, n.z);
  }
  normals.needsUpdate = true;
}
