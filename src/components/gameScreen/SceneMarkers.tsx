// Player-facing scene markers, drawn by the program (no image model). G61 (look) on top of G42 (placement):
// - exits: a small still ring with one arrow on the floor below the opening (walkable), or a still dot at the
//   opening when the way is not walkable (water, sky);
// - characters and objects: a still dot;
// - aiming at any of them shows the same small card: icon, name, "点击前往 / 点击说话 / 点击查看".
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import type { PanoramaProjection } from "../PanoramaViewer";
import type { SceneHotspot } from "../../types/game";
import "./sceneMarkers.css";

export type MarkerTagKind = "exit" | "talk" | "look";
const TAG_ICON: Record<MarkerTagKind, string> = {
  exit: "M3 8h9.5M9 4.5 12.5 8 9 11.5",
  talk: "M3 4.5h10v6H8l-3 2.5v-2.5H3z",
  look: "M1.8 8s2.4-4 6.2-4 6.2 4 6.2 4-2.4 4-6.2 4S1.8 8 1.8 8zM9.7 8a1.7 1.7 0 1 1-3.4 0 1.7 1.7 0 0 1 3.4 0z",
};
const TAG_HINT: Record<MarkerTagKind, string> = { exit: "点击前往", talk: "点击说话", look: "点击查看" };

/** The one tag every interactable uses: a still dot at rest, the name card on aim. */
export function MarkerTag({ kind, name, hint, aimed, dot = true, style, className = "" }: {
  key?: string; kind: MarkerTagKind; name: string; hint?: string; aimed?: boolean; dot?: boolean; style?: CSSProperties; className?: string;
}) {
  return (
    <span className={`wg-mk-tag ${className}`} data-kind={kind} data-dot={dot ? "1" : "0"} data-aimed={aimed ? "1" : "0"} style={style}>
      <span className="wg-mk-tag-dot" />
      <span className="wg-mk-tag-card">
        <svg viewBox="0 0 16 16" className="wg-mk-tag-icon"><path d={TAG_ICON[kind]} /></svg>
        <span className="wg-mk-tag-name">{name}</span>
        <span className="wg-mk-tag-hint">{hint || TAG_HINT[kind]}</span>
      </span>
    </span>
  );
}

type Pos = { yaw: number; pitch: number };
type Pt = { x: number; y: number };
type Stand = { yaw: number; halfYaw: number; d: number };
export type SceneMarkerCharacter = { hotspot: SceneHotspot; patch: SceneHotspot; name: string };

const EYE = 1.6;     // assumed eye height (m) for floor markers
const groundDistance = (pitch: number) => EYE / Math.tan(-pitch);
// Small on purpose (owner 11-27: the old ring was too big): about a step wide, a bit wider far away.
const ringRadius = (d: number) => Math.min(0.55, Math.max(0.26, d * 0.075));
const worldToPos = (x: number, y: number, z: number): Pos => ({ yaw: Math.atan2(x, z), pitch: Math.atan2(y - EYE, Math.hypot(x, z)) });
const pathOf = (pts: (Pt | null)[], close = false) =>
  pts.some(p => !p || !Number.isFinite(p.x) || !Number.isFinite(p.y))
    ? ""
    : pts.map((p, i) => `${i ? "L" : "M"}${p!.x.toFixed(1)},${p!.y.toFixed(1)}`).join("") + (close ? "Z" : "");
const pointInPolygon = (p: Pt, poly: Pt[]) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};
const loadImage = (src: string) => new Promise<HTMLImageElement>((ok, fail) => {
  const img = new Image(); img.crossOrigin = "anonymous"; img.onload = () => ok(img); img.onerror = fail; img.src = src;
});

/** Opening rectangle in yaw/pitch, from the saved hotspot bounds. */
export function exitOpening(hotspot: SceneHotspot) {
  const b = (hotspot.bounds || {}) as Record<string, number | undefined>;
  const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  const yawOf = (x: number) => (x - 0.5) * 2 * Math.PI, pitchOf = (y: number) => (0.5 - y) * Math.PI;
  const wrapSignedYaw = (v: number) => (((v + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  let minYaw = num(b.minYaw) ? b.minYaw : num(b.minX) ? yawOf(b.minX) : undefined;
  let maxYaw = num(b.maxYaw) ? b.maxYaw : num(b.maxX) ? yawOf(b.maxX) : undefined;
  let maxPitch = num(b.maxPitch) ? b.maxPitch : num(b.minY) ? pitchOf(b.minY) : undefined;
  let minPitch = num(b.minPitch) ? b.minPitch : num(b.maxY) ? pitchOf(b.maxY) : undefined;
  if (num(minYaw) && num(maxYaw)) {
    const rawSpan = (((maxYaw - minYaw) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const span = rawSpan > Math.PI ? 2 * Math.PI - rawSpan : rawSpan;
    const baseMin = rawSpan > Math.PI ? maxYaw : minYaw;
    const midYaw = wrapSignedYaw(baseMin + span / 2);
    minYaw = midYaw - span / 2;
    maxYaw = midYaw + span / 2;
  }
  if (num(minPitch) && num(maxPitch) && minPitch > maxPitch) {
    const tmp = minPitch;
    minPitch = maxPitch;
    maxPitch = tmp;
  }
  const yaw = num(minYaw) && num(maxYaw)
    ? (minYaw + maxYaw) / 2
    : num(hotspot.yaw)
      ? wrapSignedYaw(hotspot.yaw)
      : undefined;
  const pitch = num(hotspot.pitch) ? hotspot.pitch : num(minPitch) && num(maxPitch) ? (minPitch + maxPitch) / 2 : undefined;
  if (!num(yaw) || !num(pitch)) return null;
  return { yaw, pitch, minYaw: minYaw ?? yaw - 0.15, maxYaw: maxYaw ?? yaw + 0.15, minPitch: minPitch ?? pitch - 0.15, maxPitch: maxPitch ?? pitch + 0.15 };
}
type Opening = NonNullable<ReturnType<typeof exitOpening>>;

/** Floor point below the opening (program-computed from the opening's lower edge). */
function exitFoot(o: Opening, stands: Stand[], figureAt?: (x: number, z: number) => boolean) {
  const yaw = (o.minYaw + o.maxYaw) / 2;
  const pitch = Math.min(o.minPitch + 0.04, o.pitch);
  const onGround = pitch < -0.07;
  let d = onGround ? Math.min(groundDistance(pitch), 6.5) : 6;
  // The ring lies over the picture: keep it in front of anyone standing on the same line.
  for (let pass = 0; pass < 3; pass++) {
    const r = ringRadius(d);
    const blocker = stands.find(c => Math.abs(Math.atan2(Math.sin(c.yaw - yaw), Math.cos(c.yaw - yaw))) < c.halfYaw + Math.atan2(r, d) && d + r > c.d - 0.15);
    if (!blocker) break;
    d = Math.max(2.2, blocker.d - 0.15 - ringRadius(d));
  }
  let gx = d * Math.sin(yaw), gz = d * Math.cos(yaw);
  // Still on someone's legs (they stand too close to step in front of): slide the ring sideways off the figure.
  if (figureAt) {
    const r = ringRadius(d);
    const hits = (cx: number, cz: number) => {
      if (figureAt(cx, cz)) return true;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 2 * Math.PI;
        if (figureAt(cx + Math.cos(a) * r, cz + Math.sin(a) * r)) return true;
      }
      return false;
    };
    if (hits(gx, gz)) {
      const px = Math.cos(yaw), pz = -Math.sin(yaw);
      for (const step of [1, -1, 2, -2, 3, -3, 4, -4]) {
        const sx = gx + px * step * r * 1.15, sz = gz + pz * step * r * 1.15;
        if (!hits(sx, sz)) { gx = sx; gz = sz; break; }
      }
    }
  }
  return { d, gx, gz, dir: [Math.sin(yaw), Math.cos(yaw)] as const };
}

function prepareExit(hotspot: SceneHotspot, stands: Stand[], figureAt?: (x: number, z: number) => boolean) {
  const o = exitOpening(hotspot);
  if (!o) return null;
  const edge: Pos[] = [];
  for (let i = 0; i <= 6; i++) edge.push({ yaw: o.minYaw + (o.maxYaw - o.minYaw) * i / 6, pitch: o.minPitch });
  for (let i = 0; i <= 6; i++) edge.push({ yaw: o.maxYaw, pitch: o.minPitch + (o.maxPitch - o.minPitch) * i / 6 });
  for (let i = 0; i <= 6; i++) edge.push({ yaw: o.maxYaw - (o.maxYaw - o.minYaw) * i / 6, pitch: o.maxPitch });
  for (let i = 0; i <= 6; i++) edge.push({ yaw: o.minYaw, pitch: o.maxPitch - (o.maxPitch - o.minPitch) * i / 6 });
  const mid = { yaw: (o.minYaw + o.maxYaw) / 2, pitch: (o.minPitch + o.maxPitch) / 2 };
  if (hotspot.walkable === false) return { hotspot, edge, mid, ground: null };
  const foot = exitFoot(o, stands, figureAt);
  const [dx, dz] = foot.dir, px = dz, pz = -dx;
  const point = (along: number, side: number) => worldToPos(foot.gx + dx * along + px * side, 0, foot.gz + dz * along + pz * side);
  const radius = ringRadius(foot.d);
  const ring = (r: number) => Array.from({ length: 49 }, (_, i) =>
    point(Math.cos(i / 48 * 2 * Math.PI) * r, Math.sin(i / 48 * 2 * Math.PI) * r));
  const k = radius * 0.36;
  return { hotspot, edge, mid, ground: {
    distance: foot.d, hub: point(0, 0), ring: ring(radius), outer: ring(radius * 1.2),
    arrow: [point(-k * 0.55, -k), point(k * 0.45, 0), point(-k * 0.55, k)],
  } };
}

// ---------- characters ----------
// Only what the hit test and the tag need: the figure's alpha, its head and where it stands.
// The old rim light around the figure is gone (owner 11-27: the outline looked odd).
type Prepared = { key: string; alpha: Uint8ClampedArray; w: number; h: number; rect: { x: number; y: number; width: number; height: number }; head: Pos; face?: Pos; stand: Stand; hasFigure: boolean; W: number; H: number };

async function prepareCharacter(patch: SceneHotspot, W: number, H: number, signal: AbortSignal, prior?: Prepared): Promise<Prepared | null> {
  if (!patch.patchImageUrl || !patch.patchTextureRect) return null;
  const rect = patch.patchTextureRect;
  // Older saves can predate the mask field even when the local cutout already exists.
  const legacyId = /^\/generated-images\/character_state_scene_island_pat_(\d+_[0-9a-f]+)\.png$/.exec(patch.patchImageUrl)?.[1];
  const maskUrl = patch.patchSilhouetteUrl || (legacyId && `/generated-images/character_silhouette_${legacyId}.png`);
  const [img, maskImg] = await Promise.all([
    loadImage(patch.patchImageUrl),
    maskUrl ? loadImage(maskUrl).catch(() => null) : null,
  ]);
  if (signal.aborted) return null;
  // Legacy scenes may gain a silhouette later. Retry it each time, but avoid
  // extracting the same fallback alpha again from a generated local patch.
  if (!maskImg && legacyId && prior && !prior.hasFigure && prior.W === W && prior.H === H
    && prior.w === img.naturalWidth && prior.h === img.naturalHeight) return prior;
  // Decode only the image used for picking. Some browsers can still draw an
  // already loaded image when decode() rejects, so keep the canvas fallback.
  const coverage = maskImg || img;
  await coverage.decode?.().catch(() => {});
  if (signal.aborted) return null;
  const w = img.naturalWidth, h = img.naturalHeight;
  const src = document.createElement("canvas"); src.width = w; src.height = h;
  const sctx = src.getContext("2d", { willReadFrequently: true })!;
  // Only one channel is needed for picking. A silhouette stores coverage in
  // red, an unmasked island in alpha. Do not upload and read the pixels again.
  sctx.drawImage(coverage, 0, 0, w, h);
  const rgba = sctx.getImageData(0, 0, w, h).data;
  const alpha = new Uint8ClampedArray(w * h);
  for (let i = 0, channel = maskImg ? 0 : 3; i < alpha.length; i++, channel += 4) alpha[i] = rgba[channel];
  const sx = rect.width / w, sy = rect.height / h;
  let headX = w / 2, headY = 0;
  outer: for (let y = 0; y < h; y += 2) {
    let min = -1, max = -1;
    for (let x = 0; x < w; x += 2) if (alpha[y * w + x] > 160) { if (min < 0) min = x; max = x; }
    if (min >= 0 && max - min > 6) { headX = (min + max) / 2; headY = y; break outer; }
  }
  const toYaw = (px: number) => ((px / W) - 0.5) * 2 * Math.PI, toPitch = (py: number) => (0.5 - py / H) * Math.PI;
  // Without a figure mask the island's top is above the head; use the hotspot's own anchor instead.
  const head = maskImg || typeof patch.yaw !== "number" || typeof patch.pitch !== "number"
    ? { yaw: toYaw(rect.x + headX * sx), pitch: toPitch(rect.y + (headY + 6) * sy) }
    : { yaw: patch.yaw, pitch: patch.pitch };
  let footY = h - 1, minX = w, maxX = 0;
  for (let y = h - 1; y >= 0; y -= 2) { let hit = false; for (let x = 0; x < w; x += 2) if (alpha[y * w + x] > 160) { hit = true; break; } if (hit) { footY = y; break; } }
  for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) if (alpha[y * w + x] > 160) { if (x < minX) minX = x; if (x > maxX) maxX = x; }
  const footPitch = toPitch(rect.y + footY * sy);
  const figureHeight = footY - headY;
  let face: Pos | undefined;
  if (maskImg && figureHeight > 12) {
    const faceY = headY + figureHeight * 0.18;
    const faceBandBottom = Math.min(footY, Math.round(headY + figureHeight * 0.26));
    let faceXSum = 0;
    let faceXCount = 0;
    for (let y = headY; y <= faceBandBottom; y += 2) {
      let rowMin = -1, rowMax = -1;
      for (let x = 0; x < w; x += 2) {
        if (alpha[y * w + x] > 160) {
          if (rowMin < 0) rowMin = x;
          rowMax = x;
        }
      }
      if (rowMin >= 0) {
        faceXSum += (rowMin + rowMax) / 2;
        faceXCount += 1;
      }
    }
    const faceX = faceXCount > 0 ? faceXSum / faceXCount : headX;
    face = { yaw: toYaw(rect.x + faceX * sx), pitch: toPitch(rect.y + faceY * sy) };
  }
  const stand: Stand = { yaw: toYaw(rect.x + (minX + maxX) / 2 * sx), halfYaw: Math.max(0, maxX - minX) * sx / 2 / W * 2 * Math.PI,
    d: footPitch < -0.02 ? groundDistance(footPitch) : 30 };
  return { key: patch.id, alpha, w, h, rect, head, face, stand, W, H, hasFigure: Boolean(maskImg) };
}

// The overlay may remount as dialogue opens or closes. The room owns just
// its last successful set of silhouettes, released on scene or image change.
export type SceneMarkerCache = { last?: { source: string; key: string; items: Prepared[] } };

/** 返回已解码人物人形轮廓算出的真实脸部球面坐标，供开对话镜头对准脸部使用。 */
export function findPreparedCharacterFacePosition(
  cache: SceneMarkerCache | null | undefined,
  hotspot: SceneHotspot | null | undefined,
): Pos | null {
  const items = cache?.last?.items;
  if (!items?.length || !hotspot) return null;
  const linkedId = hotspot.linkedPatchHotspotId;
  const matched = items.find(
    (item) =>
      item.hasFigure &&
      item.face &&
      (item.key === hotspot.id || (Boolean(linkedId) && item.key === linkedId)),
  );
  if (!matched?.face) return null;
  if (!Number.isFinite(matched.face.yaw) || !Number.isFinite(matched.face.pitch)) return null;
  return matched.face;
}
const EMPTY_FIGURES: Prepared[] = [];

export function SceneMarkers(props: {
  projection: PanoramaProjection | null;
  /** Changes whenever the camera moves, so markers follow the picture. */
  viewKey: unknown;
  hostRef: RefObject<HTMLElement | null>;
  activateReticleRef?: RefObject<(() => boolean) | null>;
  onButtonAim?: (id: string | null) => void;
  baseImageUrl: string;
  cache: SceneMarkerCache;
  exits: SceneHotspot[];
  characters: SceneMarkerCharacter[];
  onActivate: (hotspot: SceneHotspot) => void;
  suspended?: boolean;
}) {
  const { projection, hostRef, baseImageUrl, cache, exits, characters, onActivate, suspended } = props;
  const { activateReticleRef, onButtonAim } = props;
  const refreshReticle = useRef<(() => void) | null>(null);
  const source = characters.length ? baseImageUrl : "";
  const characterKey = useMemo(() => JSON.stringify(characters.map(({ patch: p }) => [
    p.id, p.patchImageUrl, p.patchSilhouetteUrl, p.patchTextureRect, p.yaw, p.pitch,
  ])), [characters]);
  const [loaded, setLoaded] = useState<{ key: string; source: string; items: Prepared[] } | null>(null);
  // Never let the last room's silhouettes intercept a click while the next room loads.
  const prepared = loaded && loaded.source === source && loaded.key === characterKey ? loaded.items : EMPTY_FIGURES;
  const [aimed, setAimed] = useState("");
  const figureDots = useRef<{ id: string; pt: Pt }[]>([]);
  const hitAreas = useRef<{ id: string; ring: Pt[]; opening: Pt[]; hub: Pt | null }[]>([]);
  const live = useRef({ prepared, exits, characters, aimed, projection, onActivate, suspended });
  live.current = { prepared, exits, characters, aimed, projection, onActivate, suspended };

  useEffect(() => {
    if (!source) {
      setLoaded(null);
      return;
    }
    const prior = cache.last?.source === source && cache.last.key === characterKey ? cache.last : null;
    if (prior?.items.every(p => p.hasFigure)) {
      setLoaded(prior);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    loadImage(source).then(async img => {
      if (signal.aborted) return;
      const list = await Promise.all(characters.map((c, i) =>
        prepareCharacter(c.patch, img.naturalWidth, img.naturalHeight, signal, prior?.items[i]).catch(() => null),
      ));
      if (signal.aborted) return;
      const items = list.filter((p): p is Prepared => Boolean(p));
      const result = { source, key: characterKey, items };
      if (items.length === characters.length) cache.last = result;
      setLoaded(result);
    }).catch(() => {});
    return () => controller.abort();
    // All patch inputs used by prepareCharacter are included in characterKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [characterKey, source, cache]);

  // Aim and click: hit-tested here so dragging the panorama keeps working everywhere.
  useLayoutEffect(() => {
    const host: HTMLElement | null = hostRef.current;
    if (!host) return;
    let down: Pt | null = null;
    const local = (e: PointerEvent) => { const r = host.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const onPanorama = (e: PointerEvent) => Boolean((e.target as Element | null)?.closest?.(".psv-container"));
    const pick = (pt: Pt): string => {
      const s = live.current;
      const pos = s.projection?.screenToWorld(pt);
      if (pos) {
        const c = hitPrepared(s.prepared, pos);
        if (c) return c.key;
      }
      // A head dot may be offset from the silhouette to clear the top HUD.
      const dot = figureDots.current.find(d => Math.hypot(pt.x - d.pt.x, pt.y - d.pt.y) <= 12);
      if (dot) return dot.id;
      let best = Infinity, id = "";
      for (const a of hitAreas.current) {
        const onRing = a.ring.length > 2 && pointInPolygon(pt, a.ring);
        const nearHub = a.hub && Math.hypot(a.hub.x - pt.x, a.hub.y - pt.y) < 34;
        if (onRing || nearHub) return a.id;
        if (a.opening.length > 2 && pointInPolygon(pt, a.opening)) {
          const area = Math.abs(a.opening.reduce((acc, p, i) => { const q = a.opening[(i + 1) % a.opening.length]; return acc + p.x * q.y - q.x * p.y; }, 0));
          if (area < best) { best = area; id = a.id; }
        }
      }
      return id;
    };
    const activate = (id: string) => {
      const s = live.current;
      const target = s.exits.find(x => x.id === id) || s.characters.find(c => c.patch.id === id)?.hotspot;
      if (!target) return false;
      setAimed("");
      host.style.cursor = "";
      s.onActivate(target);
      return true;
    };
    const lockedSurface = () => {
      const surface = document.pointerLockElement;
      return surface && host.contains(surface) ? surface : null;
    };
    // Pointer lock freezes clientX/Y. Use the actual reticle, in the same local
    // coordinates as free aiming. Overlay buttons normally intercept the pointer first.
    let wasLocked = false;
    let buttonId: string | null = null;
    const reticle = (click = false) => {
      const surface = lockedSurface();
      if (!surface && !wasLocked) return false;
      down = null;
      host.style.cursor = "";
      let button: HTMLButtonElement | undefined;
      let id = "";
      if (surface && !live.current.suspended) {
        const r = surface.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        button = Array.from(host.querySelectorAll<HTMLButtonElement>("button.wg-hotspot-button[data-hotspot-id]:enabled"))
          .find(b => [b, ...b.querySelectorAll(".wg-spatial-overlay-visual, .wg-hotspot-label, .wg-hotspot-ring, .wg-hotspot-anchor")]
            .some(part => {
              const box = part.getBoundingClientRect();
              return box.width > 0 && box.height > 0 && x >= box.left - 10 && x <= box.right + 10 && y >= box.top - 10 && y <= box.bottom + 10;
            }));
        if (!button) {
          const bounds = host.getBoundingClientRect();
          id = pick({ x: x - bounds.left, y: y - bounds.top });
        }
      }
      const nextButton = button?.dataset.hotspotId ?? null;
      if (!wasLocked || buttonId !== nextButton) onButtonAim?.(nextButton);
      wasLocked = Boolean(surface);
      buttonId = nextButton;
      if (id !== live.current.aimed) setAimed(id);
      if (!click) return false;
      if (button) { button.click(); return true; }
      return Boolean(id) && activate(id);
    };
    const refresh = () => { reticle(); };
    refreshReticle.current = refresh;
    if (activateReticleRef) activateReticleRef.current = () => reticle(true);
    document.addEventListener("pointerlockchange", refresh);
    const onMove = (e: PointerEvent) => {
      if (lockedSurface() || live.current.suspended) return;
      const id = onPanorama(e) ? pick(local(e)) : "";
      if (id !== live.current.aimed) setAimed(id);
      host.style.cursor = id ? "pointer" : "";
    };
    const onDown = (e: PointerEvent) => { down = !lockedSurface() && onPanorama(e) ? local(e) : null; };
    const onUp = (e: PointerEvent) => {
      const start = down; down = null;
      if (!start || lockedSurface() || live.current.suspended || !onPanorama(e)) return;
      const pt = local(e);
      if (Math.hypot(pt.x - start.x, pt.y - start.y) > 6) return;
      const id = pick(pt);
      if (id) activate(id);
    };
    const onLeave = () => { if (!lockedSurface()) { setAimed(""); host.style.cursor = ""; } };
    host.addEventListener("pointermove", onMove);
    host.addEventListener("pointerdown", onDown);
    host.addEventListener("pointerup", onUp);
    host.addEventListener("pointerleave", onLeave);
    return () => {
      document.removeEventListener("pointerlockchange", refresh);
      refreshReticle.current = null;
      if (activateReticleRef) activateReticleRef.current = null;
      if (buttonId) onButtonAim?.(null);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerdown", onDown);
      host.removeEventListener("pointerup", onUp);
      host.removeEventListener("pointerleave", onLeave);
      host.style.cursor = "";
    };
  }, [hostRef, activateReticleRef, onButtonAim]);

  // After projection, zoom, room or asynchronously loaded silhouette changes.
  // No polling loop when the player stands still.
  useLayoutEffect(() => { refreshReticle.current?.(); });

  const view = projection?.view?.();
  const zoom = view ? Math.min(1.35, Math.max(0.8, 70 / view.vFov)) : 1;
  const P = (pos: Pos) => {
    const pt = projection?.projectFront?.(pos, view) ?? null;
    return pt && Number.isFinite(pt.x) && Number.isFinite(pt.y) ? pt : null;
  };
  // Only screen projection changes while turning. Keep geometry in world
  // coordinates so occlusion, doorway bounds and hit areas move together.
  const geometry = useMemo(() => {
    const stands = prepared.map(p => p.stand);
    const figureAt = prepared.length
      ? (x: number, z: number) => Boolean(hitPrepared(prepared, worldToPos(x, 0, z)))
      : undefined;
    return exits.map(hotspot => prepareExit(hotspot, stands, figureAt));
  }, [exits, prepared]);

  const areas: typeof hitAreas.current = [];
  const exitTags: { key: string; x: number; y: number; name: string; dot: boolean }[] = [];
  const exitNodes = suspended || !projection?.projectFront ? [] : geometry.map(item => {
    if (!item) return null;
    const { hotspot, edge, ground } = item;
    const openingPts = edge.map(P);
    const opening = openingPts.every(Boolean) ? openingPts as Pt[] : [];
    const isAimed = aimed === hotspot.id;
    const name = (hotspot.label || "").replace(/^(前往|进入|返回)\s*/, "") || hotspot.label;
    if (!ground) {
      // No floor to walk on (water, sky): just the still dot at the opening, card on aim.
      const mid = P(item.mid);
      if (!mid) return null;
      const ring = Array.from({ length: 25 }, (_, i) => ({ x: mid.x + Math.cos(i / 24 * 2 * Math.PI) * 20, y: mid.y + Math.sin(i / 24 * 2 * Math.PI) * 20 }));
      areas.push({ id: hotspot.id, ring, opening, hub: mid });
      exitTags.push({ key: hotspot.id, x: mid.x, y: mid.y, name, dot: true });
      return null;
    }
    const s = Math.max(0.9, Math.min(1.2, 3.6 / ground.distance) * zoom);
    const hub = P(ground.hub);
    const ring = hub ? ground.ring.map(P) : [];
    if (!hub || !ring.every(Boolean)) {
      const mid = P(item.mid);
      if (!mid) { areas.push({ id: hotspot.id, ring: [], opening, hub: null }); return null; }
      const fallbackRing = Array.from({ length: 25 }, (_, i) => ({
        x: mid.x + Math.cos(i / 24 * 2 * Math.PI) * 20,
        y: mid.y + Math.sin(i / 24 * 2 * Math.PI) * 20,
      }));
      areas.push({ id: hotspot.id, ring: fallbackRing, opening, hub: mid });
      exitTags.push({ key: hotspot.id, x: mid.x, y: mid.y, name, dot: true });
      return null;
    }
    const ringPoly = ring as Pt[];
    areas.push({ id: hotspot.id, ring: ringPoly, opening, hub });
    // One arrow pointing into the opening, lying flat on the floor, framed by a subtle outer halo ring.
    const chevD = pathOf(ground.arrow.map(P));
    const ringD = pathOf(ring);
    const outerRingD = pathOf(ground.outer.map(P));
    const top = Math.min(...ringPoly.map(p => p.y));
    exitTags.push({ key: hotspot.id, x: hub.x, y: top, name, dot: false });
    return (
      <g key={hotspot.id} className="wg-mk" data-kind="ground" data-aimed={isAimed ? "1" : "0"} style={{ "--s": s.toFixed(3) } as CSSProperties}>
        {[ringD, chevD].filter(Boolean).map((d, i) => <path key={i} className="wg-mk-under" d={d} />)}
        {outerRingD && <path className="wg-mk-ring-outer" d={outerRingD} />}
        {ringD && <path className="wg-mk-ring" d={ringD} />}
        {chevD && <path className="wg-mk-chev" d={chevD} />}
      </g>
    );
  });
  hitAreas.current = areas;
  figureDots.current = [];

  return (
    <div className="wg-mk-layer" aria-hidden="true">
      <svg className="wg-mk-svg">{exitNodes}</svg>
      {exitTags.map(t => (
        <MarkerTag key={t.key} kind="exit" name={t.name} dot={t.dot} aimed={aimed === t.key}
          style={{ transform: `translate(${t.x.toFixed(1)}px, ${Math.max(t.y, 150).toFixed(1)}px) scale(${zoom.toFixed(3)})` }} />
      ))}
      {!suspended && prepared.map(p => {
        const c = characters.find(x => x.patch.id === p.key);
        const head = c ? P(p.head) : null;
        if (!c || !head) return null;
        // Keep the name tag clear of the top HUD (time, place) when the head is high in view.
        const pt = { x: head.x, y: Math.max(head.y, 160) };
        figureDots.current.push({ id: p.key, pt });
        return (
          <MarkerTag key={p.key} kind="talk" name={c.name} aimed={aimed === p.key}
            style={{ transform: `translate(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px) scale(${zoom.toFixed(3)})` }} />
        );
      })}
    </div>
  );
}

function hitPrepared(chars: Prepared[], pos: Pos) {
  for (const c of chars) {
    const tx = ((pos.yaw / (2 * Math.PI) + 0.5) % 1 + 1) % 1 * c.W, ty = (0.5 - pos.pitch / Math.PI) * c.H;
    // rect is in panorama pixels; the alpha map is in patch pixels.
    const scaleX = c.w / c.rect.width, scaleY = c.h / c.rect.height;
    for (const shift of [0, c.W, -c.W]) {
      const lx = Math.floor((tx + shift - c.rect.x) * scaleX), ly = Math.floor((ty - c.rect.y) * scaleY);
      if (lx >= 0 && ly >= 0 && lx < c.w && ly < c.h && c.alpha[ly * c.w + lx] > 90) return c;
    }
  }
  return null;
}
