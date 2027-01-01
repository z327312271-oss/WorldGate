import { displayRatio, sampleDisplayFrame, watchQuality } from "../../lib/displayQuality";
import { ArrowRight, ArrowUpRight, ChevronDown, DoorOpen, RotateCcw, Signpost, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { IllustratedRegionMapTile, LiveWorldEvent } from "../../types/game";
import {
  pickMapPhoto, updateMapPhotoGeometry, mapPhotoPoint, mapSurfaceDepth, MAP_REFERENCE_DISTANCE,
  MAP_OBSERVATION_DEFAULTS, MAP_OBSERVATION_LIMITS, MAP_OBSERVATION_TRANSLATION, normalizeMapObservationSettings, updateMapPhotoView,
  type MapPhotoFrame,
} from "../../lib/illustratedMapDepth";
import { prepareMapPhoto } from "../../lib/prepareMapPhoto";
import { loadMapPhotoTexture, type MapPhotoImages } from "../../lib/mapPhotoTexture";
import { mapSurfaceRequest, surfaceReport } from "../../lib/mapSurfaceRequest";
import { indexSpatialConnections } from "../../lib/spatialMapIndex";
import "./spatialIllustratedMap.css";

import {
  applyMapRelightToPhoto, createMapRelightUniforms, evaluateWorldDayNightLighting,
  makeMapPhotoNormalTexture, makeMapPhotoWorldMaskTexture, updateMapRelightUniforms,
  type MapTileLightMode,
} from "../../lib/mapDayNightLighting";
import type { MapSpaceKind } from "../../types/game";
import {
  canVisitMapPlace, illustratedMapExits, illustratedMapPlaceId, mapPlaceStatusLabels,
  type IllustratedMapConnections,
} from "../../lib/illustratedMapConnections";

const diagnostics = import.meta.env.DEV && typeof window !== "undefined" && new URLSearchParams(window.location.search).get("mapDiagnostics") === "1";
const noNeighbors = new Set<string>();

export type MapZoomInput = "wheel" | "pinch" | "button";

export type SpatialMapCharacter = {
  id: string;
  name: string;
  aliases?: string;
  avatarUrl?: string;
  sceneId: string;
  locationKey?: string;
  isFollowing?: boolean;
  stateLabel?: string;
};

type Props = {
  reliefEnabled: boolean;
  connections?: IllustratedMapConnections;
  characters?: SpatialMapCharacter[];
  liveWorldEvents?: LiveWorldEvent[];
  tiles: IllustratedRegionMapTile[];
  spaceId: string;
  currentSceneId?: string | null;
  initialRegionId?: string | null;
  initialSceneId?: string | null;
  disabled?: boolean;
  transitioning?: boolean;
  restoreView?: boolean;
  persistView?: boolean;
  initialFrame?: MapPhotoFrame;
  allowZoom?: (input: MapZoomInput) => boolean;
  onZoomOut?: () => void;
  command: { id: number; action: string };
  onSelectRegion?: (regionId: string) => void;
  onVisitScene?: (sceneId: string, origin: { clientX: number; clientY: number }) => void;
  onError: () => void;
  onFrame?: (frame: MapPhotoFrame) => void;
  onReady?: (frame: MapPhotoFrame, images: MapPhotoImages) => void;
  onRegionChange?: (regionId: string) => void;
  onBrowseRegion?: (spaceId: string, regionId: string) => void;
  hideRegionSelect?: boolean;
  /** RULES G68: the focused layer follows the same world day/night as the 3D overview. */
  dayNight?: { enabled: boolean; totalMinutes: number };
  regionLightModes?: Record<string, MapTileLightMode>;
  spaceKind?: MapSpaceKind;
  tileWorldSize?: number;
};
type Label = {
  element: HTMLButtonElement;
  name: HTMLSpanElement;
  avatars?: HTMLSpanElement;
  avatarsKey?: string;
  eventBadge?: HTMLSpanElement;
  position: THREE.Vector3;
  regionId: string;
  sceneId?: string;
  text: string;
  width: number;
  height: number;
  u: number;
  v: number;
  visible: boolean;
  nameVisible: boolean;
  x: number;
  y: number;
  labelX: number;
  labelY: number;
  placement: number;
};
const observationStorageKey = "world-gate.spatial-map-observation:v1";
const navigationMode = "image-window-v1";

export function SpatialIllustratedMapView(props: Props) {
  const { reliefEnabled } = props;
  const host = useRef<HTMLDivElement>(null), latest = useRef(props);
  latest.current = props;
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState(() => {
    try { return normalizeMapObservationSettings(JSON.parse(localStorage.getItem(observationStorageKey) || "null")); }
    catch { return { ...MAP_OBSERVATION_DEFAULTS }; }
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exitsOpen, setExitsOpen] = useState(false);
  const settingsId = useId(), settingsToggle = useRef<HTMLButtonElement>(null);
  const observation = useRef({ settings, open: settingsOpen, exitsOpen });
  observation.current = {
    settings: reliefEnabled ? settings : { ...settings, motion: 0, depth: 0 },
    open: reliefEnabled && settingsOpen, exitsOpen,
  };
  useEffect(() => {
    try { localStorage.setItem(observationStorageKey, JSON.stringify(settings)); }
    catch { /* Display controls work even when browser storage is unavailable. */ }
  }, [settings]);
  const [regionId, setRegionId] = useState(props.initialRegionId || "");
  const [selectedScene, setSelectedScene] = useState(props.initialSceneId || "");
  const selected = useRef({ regionId, sceneId: selectedScene });
  selected.current = { regionId, sceneId: selectedScene };
  const commands = useRef<(action: string) => void>(() => {});
  const focus = useRef<(id: string) => void>(() => {});
  const browsePlace = useRef<(id: string, preview?: boolean) => void>(() => {});
  const panel = useRef<HTMLDivElement>(null);
  const selectionKey = useRef("");
  selectionKey.current = JSON.stringify([regionId, selectedScene, props.currentSceneId, props.disabled, props.transitioning]);
  const connections = useMemo(() => indexSpatialConnections(props.connections, props.spaceId), [props.connections, props.spaceId]);
  const connectionsRef = useRef(connections);
  connectionsRef.current = connections;
  const { charactersByPlaceMap, eventsByPlaceMap } = useMemo(() => {
    const charMap = new Map<string, SpatialMapCharacter[]>();
    const eventMap = new Map<string, LiveWorldEvent>();
    const charList = props.characters || [];
    const eventList = (props.liveWorldEvents || []).filter((item) => item.status !== "completed");
    if (!charList.length && !eventList.length) {
      return { charactersByPlaceMap: charMap, eventsByPlaceMap: eventMap };
    }
    const norm = (value?: string) => (value || "").trim().replace(/\s+/g, "").toLowerCase();
    const spacePlaces = (props.connections?.places || []).filter((place) => place.spaceId === props.spaceId);
    const bySceneId = new Map<string, string>();
    const byLocationId = new Map<string, string>();
    const byName = new Map<string, string>();
    for (const place of spacePlaces) {
      bySceneId.set(place.id, place.id);
      if (place.sceneId) bySceneId.set(place.sceneId, place.id);
      if (place.locationId) byLocationId.set(place.locationId, place.id);
      const n = norm(place.name);
      if (n && !byName.has(n)) byName.set(n, place.id);
    }
    for (const tile of props.tiles) {
      tile.markers.forEach((marker, idx) => {
        const pid = illustratedMapPlaceId(tile, marker, idx);
        if (marker.sceneId && !bySceneId.has(marker.sceneId)) bySceneId.set(marker.sceneId, pid);
        if (!bySceneId.has(pid)) bySceneId.set(pid, pid);
        const n = norm(marker.label);
        if (n && !byName.has(n)) byName.set(n, pid);
      });
    }
    for (const ch of charList) {
      const pid =
        (ch.sceneId && bySceneId.get(ch.sceneId)) ||
        (ch.locationKey && byLocationId.get(ch.locationKey)) ||
        (ch.locationKey && byName.get(norm(ch.locationKey))) ||
        "";
      if (!pid) continue;
      const bucket = charMap.get(pid) || [];
      if (!bucket.some((item) => item.id === ch.id)) bucket.push(ch);
      charMap.set(pid, bucket);
    }
    for (const bucket of charMap.values()) {
      bucket.sort((a, b) => Number(Boolean(b.isFollowing)) - Number(Boolean(a.isFollowing)) || a.name.localeCompare(b.name, "zh-CN"));
    }
    for (const ev of eventList) {
      const pid =
        (ev.sceneId && bySceneId.get(ev.sceneId)) ||
        (ev.sceneId && byLocationId.get(ev.sceneId)) ||
        (ev.locationName && byName.get(norm(ev.locationName))) ||
        "";
      if (!pid) continue;
      const existing = eventMap.get(pid);
      if (!existing || (existing.status !== "active" && ev.status === "active")) {
        eventMap.set(pid, ev);
      }
    }
    return { charactersByPlaceMap: charMap, eventsByPlaceMap: eventMap };
  }, [props.characters, props.liveWorldEvents, props.connections, props.spaceId, props.tiles]);
  const charactersByPlaceRef = useRef(charactersByPlaceMap);
  charactersByPlaceRef.current = charactersByPlaceMap;
  const eventsByPlaceRef = useRef(eventsByPlaceMap);
  eventsByPlaceRef.current = eventsByPlaceMap;
  const selectedPlaceCharacters = selectedScene ? charactersByPlaceMap.get(selectedScene) || [] : [];
  const selectedPlaceEvent = selectedScene ? eventsByPlaceMap.get(selectedScene) : undefined;
  const surfaceBody = useMemo(() => mapSurfaceRequest(props.tiles), [props.tiles]);
  const annotations = useMemo(() => JSON.stringify(props.tiles.map(tile => [tile.name, tile.markers])), [props.tiles]);
  const sceneMarker = props.tiles.flatMap((tile) => tile.markers).find((marker) => marker.sceneId === selectedScene);
  const selectedPlace = props.connections?.places.find((place) => place.id === selectedScene);
  const exits = illustratedMapExits(props.connections, props.spaceId, selectedPlace?.regionId || regionId, selectedScene);
  const selectedPortalExit = selectedScene ? exits.find((item) => item.to.spaceId !== props.spaceId) : undefined;
  const directCount = props.connections?.links.filter((link) => link.from === selectedScene || link.to === selectedScene).length || 0;
  const visitSelected = (clientX: number, clientY: number) => {
    if (props.disabled || props.transitioning || !props.onVisitScene) return;
    if (props.connections) {
      if (canVisitMapPlace(selectedPlace)) props.onVisitScene(selectedPlace!.sceneId!, { clientX, clientY });
    } else if (selectedScene && selectedScene !== props.currentSceneId) props.onVisitScene(selectedScene, { clientX, clientY });
  };

  useEffect(() => { commands.current(props.command.action); }, [props.command]);
  useEffect(() => { focus.current(regionId); }, [regionId]);
  useEffect(() => { latest.current.onRegionChange?.(regionId); }, [regionId]);
  useEffect(() => {
    const element = host.current!;
    let disposed = false, frame = 0, dirty = true, renders = 0;
    let renderer: THREE.WebGLRenderer | undefined, controls: OrbitControls | undefined;
    let geometry: THREE.PlaneGeometry | undefined, material: THREE.MeshBasicMaterial | undefined;
    let observer: ResizeObserver | undefined, cleanup = () => {}, persist = () => {};
    const controller = new AbortController();
    const textures: THREE.Texture[] = [], labels: Label[] = [];
    const labelLayer = document.createElement("div");
    labelLayer.className = "wg-map-place-labels";
    const routeCanvas = document.createElement("canvas");
    routeCanvas.className = "wg-map-routes";
    routeCanvas.setAttribute("aria-label", "地点连接示意");
    const routeContext = routeCanvas.getContext("2d");
    setReady(false);
    const initialize = async () => {
      try {
        const report = await surfaceReport(surfaceBody);
        if (disposed) return;
        const load = async (url: string) => {
          const { texture, preview } = await loadMapPhotoTexture(url, controller.signal);
          if (disposed) texture.dispose(); else textures.push(texture);
          return { texture, preview };
        };
        const width = 10, height = width * report.originalSize[1] / report.originalSize[0];
        const rects = report.regions.map((region) => region.rect);
        const coarse = matchMedia("(pointer: coarse)").matches;
        const columns = Math.max(96, Math.round((coarse ? 384 : 640) * Math.min(1, width / height)));
        let renderedDepth = observation.current.settings.depth, observationState = "";
        const [painting, coverage, surfaceData] = await Promise.all([
          load(report.image), load(report.mask),
          reliefEnabled
            ? prepareMapPhoto({ url: report.depth, width, height, columns, rects, strength: renderedDepth }, controller.signal)
            : null,
        ]);
        if (disposed) return;
        const color = painting.texture, mask = coverage.texture;
        // Keep the same stitched image, UVs, mask and navigation on a two-triangle plane.
        geometry = surfaceData?.geometry ?? new THREE.PlaneGeometry(width, height);
        const field = surfaceData?.field;
        const point = (u: number, v: number) => mapPhotoPoint(u, v, width, height,
          field ? mapSurfaceDepth(field, u, v, rects) : 0.5, observation.current.settings.depth);
        renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: diagnostics });
        const resizeRoutes = () => {
          const ratio = renderer!.getPixelRatio();
          routeCanvas.width = Math.round(element.clientWidth * ratio);
          routeCanvas.height = Math.round(element.clientHeight * ratio);
          routeContext?.setTransform(ratio, 0, 0, ratio, 0, 0);
        };
        const resizeBuffer = () => {
          renderer!.setPixelRatio(displayRatio(coarse ? 1.5 : 2));
          resizeRoutes();
          dirty = true;
        };
        resizeBuffer();
        controller.signal.addEventListener("abort", watchQuality(resizeBuffer), { once: true });
        renderer.setClearColor("#07080a");
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.domElement.setAttribute("aria-label", "绘卷平移观察");
        renderer.domElement.tabIndex = 0;
        Object.assign(renderer.domElement.dataset, {
          projection: reliefEnabled ? "photo-rays" : "flat", observation: reliefEnabled ? "translate" : "none", navigation: navigationMode, tiles: String(report.tileCount),
        });
        element.append(renderer.domElement);
        element.append(routeCanvas);
        element.append(labelLayer);
        color.colorSpace = THREE.SRGBColorSpace;
        color.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        // Let the overview continue animating between the two full-size uploads.
        for (const texture of [color, mask]) {
          await new Promise(requestAnimationFrame);
          if (disposed) return;
          renderer.initTexture(texture);
        }
        await new Promise(requestAnimationFrame);
        if (disposed) return;
        material = new THREE.MeshBasicMaterial({ map: color, alphaMap: mask, alphaTest: 0.4, side: THREE.DoubleSide });
        // Day/night: painting x shading(now) / shading(noon); fixed-light regions (T22) stay as painted.
        const relightUniforms = createMapRelightUniforms();
        const tileWidthU = report.regions.length
          ? [...report.regions.map((region) => region.rect[2])].sort((a, b) => a - b)[Math.floor(report.regions.length / 2)]
          : 1;
        // A single upward normal preserves the independent day/night switch without a height field.
        const normalTexture = field
          ? makeMapPhotoNormalTexture(field, tileWidthU, latest.current.tileWorldSize ?? 2.35)
          : new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
        if (!field) normalTexture.needsUpdate = true;
        const worldMaskTexture = makeMapPhotoWorldMaskTexture(report.regions, latest.current.spaceKind, latest.current.regionLightModes);
        textures.push(normalTexture, worldMaskTexture);
        applyMapRelightToPhoto(material, relightUniforms, normalTexture, worldMaskTexture);
        let lightingState = "";
        const scene = new THREE.Scene(), surface = new THREE.Mesh(geometry, material);
        scene.add(surface);
        const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 150);
        camera.position.set(0, 0, MAP_REFERENCE_DISTANCE);
        const view = camera.clone(), raycaster = new THREE.Raycaster();
        controls = new OrbitControls(camera, element);
        controls.enableRotate = false; controls.enableZoom = false; controls.enableDamping = false;
        controls.screenSpacePanning = true; controls.panSpeed = 0.8;
        controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
        controls.touches.ONE = THREE.TOUCH.PAN; controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
        controls.listenToKeyEvents(renderer.domElement);
        const offset = new THREE.Vector2(), goal = new THREE.Vector2(), mouseOrigin = new THREE.Vector2();
        let fitZoom = 1, inside = false, dragging = false, lastTime = 0, markerState = "", announced = false;
        let navigationTween: { start: number; from: THREE.Vector3; to: THREE.Vector3 } | null = null;
        let zoomExitPending = false, zoomExitSent = false;
        let hoveredLabel = false, hoveredPlaceId = "", detailLabels = false;
        let paintedGraph: typeof connections | undefined;
        let paintedCharacters: typeof charactersByPlaceMap | undefined;
        let paintedEvents: typeof eventsByPlaceMap | undefined;
        const navigate = (x: number, y: number, zoom: number, instant = false) => {
          const to = new THREE.Vector3(x, y, zoom);
          if (instant || matchMedia("(prefers-reduced-motion: reduce)").matches) {
            navigationTween = null;
            camera.position.set(x, y, MAP_REFERENCE_DISTANCE); camera.zoom = zoom;
            controls!.target.set(x, y, 0); controls!.update(); camera.updateProjectionMatrix();
          } else navigationTween = { start: performance.now(), from: new THREE.Vector3(camera.position.x, camera.position.y, camera.zoom), to };
          dirty = true;
        };
        const pointers = new Map<number, THREE.Vector2>();
        let down: { x: number; y: number; moved: boolean; id: number; label?: Label } | null = null, pinch = 0;
        const storageKey = `world-gate.spatial-map:${latest.current.currentSceneId || "creator"}:${latest.current.spaceId}`;
        let persistTimer: number | undefined;
        persist = () => {
          if (latest.current.persistView === false) return;
          try {
            sessionStorage.setItem(storageKey, JSON.stringify({
              signature: report.signature, navigation: navigationMode, x: controls!.target.x, y: controls!.target.y,
              zoom: camera.zoom, regionId: selected.current.regionId,
            }));
          } catch { /* Browsing is available even when storage is full. */ }
        };
        const navigationChanged = () => {
          dirty = true;
          if (persistTimer === undefined) persistTimer = window.setTimeout(() => { persistTimer = undefined; persist(); }, 250);
        };
        controls.addEventListener("change", navigationChanged);
        const resetObservation = () => { offset.set(0, 0); goal.set(0, 0); mouseOrigin.set(0, 0); inside = false; dirty = true; };
        const frameRegion = (id: string, instant = false) => {
          zoomExitPending = false;
          const region = report.regions.find((item) => item.id === id);
          const r = region?.rect || [0, 0, 1, 1];
          const center = new THREE.Vector3((r[0] + r[2] / 2 - 0.5) * width, (0.5 - r[1] - r[3] / 2) * height, 0);
          const visibleHeight = 2 * MAP_REFERENCE_DISTANCE * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
          fitZoom = Math.min(visibleHeight * camera.aspect / (width * 1.08), visibleHeight / (height * 1.08));
          const targetZoom = region
            ? Math.min(visibleHeight * camera.aspect / (r[2] * width * 1.18), visibleHeight / (r[3] * height * 1.18))
            : fitZoom;
          navigate(center.x, center.y, THREE.MathUtils.clamp(targetZoom, fitZoom * 0.6, fitZoom * 8), instant);
          resetObservation(); dirty = true;
        };
        let restoredRegion: string | undefined;
        focus.current = (id) => {
          if (restoredRegion === id) { restoredRegion = undefined; return; }
          frameRegion(id); setSelectedScene("");
        };
        const zoom = (factor: number, instant = false, input: MapZoomInput = "button") => {
          if (latest.current.allowZoom?.(input) === false || latest.current.disabled || latest.current.transitioning || zoomExitSent) return;
          const targetZoom = (navigationTween?.to.z || camera.zoom) * factor;
          zoomExitPending = Boolean(latest.current.onZoomOut && factor < 1 && targetZoom <= fitZoom * 0.72);
          if (targetZoom < fitZoom * 1.08 && selected.current.regionId) {
            restoredRegion = ""; setRegionId(""); setSelectedScene("");
          }
          navigate(camera.position.x, camera.position.y,
            THREE.MathUtils.clamp(targetZoom, fitZoom * (latest.current.onZoomOut ? 0.72 : 0.6), fitZoom * 8), instant);
          navigationChanged();
        };
        commands.current = (action) => {
          if (action === "in" || action === "out") zoom(action === "in" ? 1.2 : 1 / 1.2);
          else if (action === "reset") { setRegionId(""); setSelectedScene(""); frameRegion(""); }
          else if (action.startsWith("region:")) {
            const nextRegion = action.slice("region:".length);
            setRegionId(nextRegion);
            setSelectedScene("");
            frameRegion(nextRegion);
          }
          else if (action.startsWith("preview:")) browsePlace.current(action.slice("preview:".length), true);
          else if (action.startsWith("place:")) {
            const nextPlace = action.slice("place:".length);
            browsePlace.current(nextPlace);
          }
          else if (action === "locate") {
            const tile = latest.current.tiles.find((item) => item.markers.some((marker) => marker.sceneId === latest.current.currentSceneId));
            if (tile) { setRegionId(tile.regionId); setSelectedScene(""); frameRegion(tile.regionId); }
          }
        };
        const chooseTarget = (regionId: string, sceneId?: string, x = 0, y = 0) => {
          if (latest.current.disabled || latest.current.transitioning || navigationTween) return;
          if (sceneId) {
            if (sceneId === selected.current.sceneId && sceneId !== latest.current.currentSceneId) {
              const place = latest.current.connections?.places.find((place) => place.id === sceneId);
              if (!latest.current.connections || canVisitMapPlace(place)) {
                latest.current.onVisitScene?.(place?.sceneId || sceneId, { clientX: x, clientY: y });
              }
            } else setSelectedScene(sceneId);
          } else {
            setRegionId(regionId); setSelectedScene(""); frameRegion(regionId);
            latest.current.onSelectRegion?.(regionId);
          }
          dirty = true;
        };
        const makeLabel = (text: string, u: number, v: number, region: string, sceneId?: string) => {
          const button = document.createElement("button");
          button.type = "button"; button.className = sceneId ? "wg-map-place" : "wg-map-region-name";
          if (sceneId) button.dataset.placeId = sceneId;
          button.setAttribute("aria-label", text);
          const regionName = latest.current.tiles.find((tile) => tile.regionId === region)?.name || "";
          button.title = sceneId ? `${regionName} · ${text}` : text;
          if (sceneId) {
            const dot = document.createElement("span"); dot.className = "wg-map-place-dot"; button.append(dot);
          }
          let avatars: HTMLSpanElement | undefined;
          let eventBadge: HTMLSpanElement | undefined;
          if (sceneId) {
            avatars = document.createElement("span");
            avatars.className = "wg-map-place-avatars";
            avatars.setAttribute("aria-hidden", "true");
            button.append(avatars);
            eventBadge = document.createElement("span");
            eventBadge.className = "wg-map-place-event-badge";
            eventBadge.textContent = "事件";
            eventBadge.hidden = true;
            eventBadge.setAttribute("aria-hidden", "true");
            button.append(eventBadge);
          }
          const name = document.createElement("span");
          name.className = "wg-map-place-name";
          name.textContent = text; button.append(name);
          button.addEventListener("click", (event) => {
            event.stopPropagation();
            if (event.detail === 0) chooseTarget(region, sceneId, event.clientX, event.clientY);
          });
          button.addEventListener("pointerenter", () => { hoveredLabel = true; hoveredPlaceId = sceneId || ""; goal.copy(offset); dirty = true; });
          button.addEventListener("pointerleave", () => { hoveredLabel = false; hoveredPlaceId = ""; goal.set(0, 0); inside = false; dirty = true; });
          button.addEventListener("focus", () => { hoveredPlaceId = sceneId || ""; dirty = true; });
          button.addEventListener("blur", () => { hoveredPlaceId = ""; dirty = true; });
          labelLayer.append(button);
          labels.push({ element: button, name, avatars, avatarsKey: "", eventBadge, position: point(u, v), regionId: region, sceneId, text,
            width: 0, height: 0, u, v,
            visible: false, nameVisible: false, x: 0, y: 0, labelX: 0, labelY: 0, placement: 0 });
        };
        for (const region of report.regions) {
          const tile = latest.current.tiles.find((tile) => tile.regionId === region.id)!;
          const [x, y, w, h] = region.rect;
          makeLabel(tile.name, x + w * 0.23, y + h * 0.18, tile.regionId);
          tile.markers.forEach((marker, index) => {
            makeLabel(marker.label, x + marker.x * w, y + marker.y * h, tile.regionId, illustratedMapPlaceId(tile, marker, index));
          });
        }
        const sceneLabels = new Map(labels.filter((label) => label.sceneId).map((label) => [label.sceneId!, label]));
        const regionLabels = new Map(labels.filter((label) => !label.sceneId).map((label) => [label.regionId, label]));
        browsePlace.current = (id, preview = false) => {
          if (latest.current.disabled || latest.current.transitioning) return;
          const label = sceneLabels.get(id);
          if (!label) return;
          // Browsing frames the actual destination; selection still requires a separate entry action.
          if (selected.current.regionId !== label.regionId) {
            restoredRegion = label.regionId; setRegionId(label.regionId);
          }
          setSelectedScene(preview ? "" : id);
          navigate((label.u - 0.5) * width, (0.5 - label.v) * height, Math.max(camera.zoom, fitZoom * 2.4));
          resetObservation(); navigationChanged();
        };
        const pick = (x: number, y: number) => {
          const bounds = renderer!.domElement.getBoundingClientRect();
          raycaster.setFromCamera(new THREE.Vector2((x - bounds.left) / bounds.width * 2 - 1, 1 - (y - bounds.top) / bounds.height * 2), view);
          const hit = pickMapPhoto(raycaster, surface).find((hit) => hit.uv && rects.some(([rx, ry, rw, rh]) =>
            hit.uv!.x >= rx && hit.uv!.x <= rx + rw && 1 - hit.uv!.y >= ry && 1 - hit.uv!.y <= ry + rh));
          if (!hit?.uv) return null;
          const uv = hit.uv;
          const region = report.regions.slice().reverse().find(({ rect: [rx, ry, rw, rh] }) =>
            uv.x >= rx && uv.x <= rx + rw && 1 - uv.y >= ry && 1 - uv.y <= ry + rh);
          return region ? { regionId: region.id } : null;
        };
        const choose = (x: number, y: number) => {
          const target = pick(x, y);
          if (target?.regionId) chooseTarget(target.regionId, undefined, x, y);
        };
        const mousePosition = (event: PointerEvent) => {
          const bounds = renderer!.domElement.getBoundingClientRect();
          return new THREE.Vector2((event.clientX - bounds.left) / bounds.width * 2 - 1, 1 - (event.clientY - bounds.top) / bounds.height * 2);
        };
        const pointerDown = (event: PointerEvent) => {
          if (latest.current.disabled || latest.current.transitioning) return;
          navigationTween = null; zoomExitPending = false;
          renderer!.domElement.focus({ preventScroll: true });
          pointers.set(event.pointerId, new THREE.Vector2(event.clientX, event.clientY));
          if (pointers.size === 1) down = { x: event.clientX, y: event.clientY, moved: false, id: event.pointerId,
            label: labels.find((label) => event.target instanceof Node && label.element.contains(event.target)) };
          else if (down) down.moved = true;
          dragging = true; goal.copy(offset);
          pinch = pointers.size === 2 ? [...pointers.values()][0].distanceTo([...pointers.values()][1]) : 0;
        };
        const pointerMove = (event: PointerEvent) => {
          if (pointers.has(event.pointerId)) {
            pointers.set(event.pointerId, new THREE.Vector2(event.clientX, event.clientY));
            if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 4) down.moved = true;
            if (pointers.size === 2) {
              const distance = [...pointers.values()][0].distanceTo([...pointers.values()][1]);
              if (pinch > 0 && distance > 0) zoom(distance / pinch, true, "pinch");
              pinch = distance;
            }
          } else if (reliefEnabled && event.pointerType === "mouse" && !hoveredLabel && !latest.current.disabled && !latest.current.transitioning && !navigationTween) {
            inside = true; goal.copy(mousePosition(event).sub(mouseOrigin)).clampScalar(-1, 1);
            if (matchMedia("(prefers-reduced-motion: reduce)").matches) goal.set(0, 0);
          }
        };
        const pointerUp = (event: PointerEvent) => {
          if (!pointers.delete(event.pointerId)) return;
          if (event.type === "pointerup" && !down?.moved && down?.id === event.pointerId && !latest.current.disabled) {
            if (down.label) chooseTarget(down.label.regionId, down.label.sceneId, event.clientX, event.clientY);
            else choose(event.clientX, event.clientY);
          }
          down = null; pinch = 0; dragging = pointers.size > 0;
          if (!dragging && event.pointerType === "mouse") {
            mouseOrigin.copy(mousePosition(event)).sub(offset); goal.copy(offset); inside = true; hoveredLabel = false; hoveredPlaceId = ""; dirty = true;
          }
        };
        const leave = (event?: PointerEvent) => {
          if (event?.relatedTarget instanceof Node && labelLayer.contains(event.relatedTarget)) return;
          inside = false; goal.set(0, 0); mouseOrigin.set(0, 0);
        };
        const cancel = () => { down = null; pointers.clear(); dragging = false; pinch = 0; leave(); };
        const wheel = (event: WheelEvent) => {
          event.preventDefault();
          if (event.deltaY) zoom(Math.exp(-THREE.MathUtils.clamp(
            event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1), -250, 250,
          ) * 0.002), false, "wheel");
        };
        const canvas = renderer.domElement;
        element.addEventListener("pointerdown", pointerDown);
        element.addEventListener("pointermove", pointerMove);
        element.addEventListener("pointerup", pointerUp); element.addEventListener("pointercancel", pointerUp);
        element.addEventListener("lostpointercapture", pointerUp); element.addEventListener("pointerleave", leave);
        element.addEventListener("wheel", wheel, { passive: false });
        window.addEventListener("blur", cancel);
        document.addEventListener("visibilitychange", cancel);
        let initialResize = true;
        const resize = () => {
          if (!element.clientWidth || !element.clientHeight) return;
          const oldFit = fitZoom;
          renderer!.setSize(element.clientWidth, element.clientHeight);
          resizeRoutes();
          camera.aspect = element.clientWidth / element.clientHeight;
          if (initialResize) {
            frameRegion(selected.current.regionId, true);
            const initialPlace = selected.current.sceneId ? sceneLabels.get(selected.current.sceneId) : undefined;
            if (initialPlace) {
              navigate((initialPlace.u - 0.5) * width, (0.5 - initialPlace.v) * height, Math.max(camera.zoom, fitZoom * 2.4), true);
            } else {
              try {
                const saved = JSON.parse(sessionStorage.getItem(storageKey) || "null");
                if (latest.current.restoreView !== false && saved?.signature === report.signature && saved.navigation === navigationMode
                  && [saved.x, saved.y, saved.zoom].every(Number.isFinite)) {
                  camera.position.set(saved.x, saved.y, MAP_REFERENCE_DISTANCE);
                  controls!.target.set(saved.x, saved.y, 0);
                  camera.zoom = THREE.MathUtils.clamp(saved.zoom, fitZoom * 0.6, fitZoom * 8);
                  if (saved.regionId !== selected.current.regionId && (!saved.regionId || report.regions.some((region) => region.id === saved.regionId))) {
                    restoredRegion = saved.regionId; setRegionId(saved.regionId);
                  }
                  controls!.update();
                }
              } catch { /* Ignore stale or malformed camera state. */ }
            }
            initialResize = false;
            const entry = latest.current.initialFrame;
            if (entry && !initialPlace) {
              const visibleHeight = 2 * MAP_REFERENCE_DISTANCE * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
              navigate(entry.x, entry.y, THREE.MathUtils.clamp(visibleHeight / entry.visibleHeight, fitZoom * 1.1, fitZoom * 8), true);
            }
          } else {
            navigationTween = null;
            const visibleHeight = 2 * MAP_REFERENCE_DISTANCE * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
            fitZoom = Math.min(visibleHeight * camera.aspect / (width * 1.08), visibleHeight / (height * 1.08));
            camera.zoom = THREE.MathUtils.clamp(camera.zoom * fitZoom / oldFit, fitZoom * 0.6, fitZoom * 8);
          }
          camera.updateProjectionMatrix(); dirty = true;
        };
        observer = new ResizeObserver(resize); observer.observe(element); resize();
        cleanup = () => {
          if (persistTimer !== undefined) clearTimeout(persistTimer);
          element.removeEventListener("pointerdown", pointerDown); element.removeEventListener("pointermove", pointerMove);
          element.removeEventListener("pointerup", pointerUp); element.removeEventListener("pointercancel", pointerUp);
          element.removeEventListener("lostpointercapture", pointerUp); element.removeEventListener("pointerleave", leave);
          element.removeEventListener("wheel", wheel);
          window.removeEventListener("blur", cancel); document.removeEventListener("visibilitychange", cancel);
        };
        const animate = (time: number) => {
          if (disposed) return;
          const frameDuration = time - lastTime;
          const dt = Math.min(0.05, frameDuration / 1000 || 1 / 60); lastTime = time;
          controls!.enabled = !latest.current.disabled && !latest.current.transitioning;
          controls!.panSpeed = 0.8 / camera.zoom;
          const current = observation.current;
          if (navigationTween) {
            const progress = Math.min(1, (time - navigationTween.start) / 560);
            const p = navigationTween.from.clone().lerp(navigationTween.to, 1 - (1 - progress) ** 3);
            camera.position.set(p.x, p.y, MAP_REFERENCE_DISTANCE); camera.zoom = p.z;
            controls!.target.set(p.x, p.y, 0); controls!.update(); camera.updateProjectionMatrix();
            if (progress === 1) { navigationTween = null; navigationChanged(); }
            dirty = true;
          }
          if (field && renderedDepth !== current.settings.depth) {
            updateMapPhotoGeometry(geometry!, width, height, current.settings.depth);
            for (const label of labels) {
              label.position.copy(point(label.u, label.v));
            }
            renderedDepth = current.settings.depth;
            dirty = true;
          }
          const nextObservationState = `${current.settings.motion}:${current.open}:${current.exitsOpen}:${latest.current.transitioning}`;
          if (observationState !== nextObservationState) { observationState = nextObservationState; dirty = true; }
          const dayNight = latest.current.dayNight;
          const nextLightingState = dayNight?.enabled ? String(Math.round(dayNight.totalMinutes)) : "off";
          if (nextLightingState !== lightingState) {
            lightingState = nextLightingState;
            updateMapRelightUniforms(relightUniforms, evaluateWorldDayNightLighting(dayNight?.totalMinutes ?? 0), Boolean(dayNight?.enabled), "photo");
            renderer!.domElement.dataset.dayNight = nextLightingState;
            dirty = true;
          }
          const limitX = width * 0.48, limitY = height * 0.48;
          const dx = THREE.MathUtils.clamp(controls!.target.x, -limitX, limitX) - controls!.target.x;
          const dy = THREE.MathUtils.clamp(controls!.target.y, -limitY, limitY) - controls!.target.y;
          if (dx || dy) {
            controls!.target.x += dx; controls!.target.y += dy;
            camera.position.x += dx; camera.position.y += dy; dirty = true;
          }
          if (latest.current.transitioning) { offset.set(0, 0); goal.set(0, 0); }
          if (!dragging && !hoveredLabel && (!inside || document.hidden || latest.current.disabled)) goal.set(0, 0);
          if (!dragging && offset.distanceToSquared(goal) > 1e-8) {
            offset.lerp(goal, 1 - Math.exp(-7 * dt)); dirty = true;
          }
          const labelState = selectionKey.current + hoveredPlaceId;
          const index = connectionsRef.current;
          const charMap = charactersByPlaceRef.current;
          const eventMap = eventsByPlaceRef.current;
          const annotationsChanged = markerState !== labelState || paintedGraph !== index ||
            paintedCharacters !== charMap || paintedEvents !== eventMap;
          if (annotationsChanged) dirty = true;
          if (dirty && !document.hidden) {
            const { places, crossSpaceTargets, neighbors, routes, byScene } = index;
            const currentPlaceId = byScene.get(latest.current.currentSceneId || "") || latest.current.currentSceneId;
            const focusPlaceId = selected.current.sceneId || currentPlaceId;
            const activePlaceId = hoveredPlaceId || focusPlaceId;
            const related = neighbors.get(activePlaceId || "") || noNeighbors;
            const contextPlaces = neighbors.get(focusPlaceId || "") || noNeighbors;
            const viewportWidth = element.clientWidth, viewportHeight = element.clientHeight;
            const visibleHeight = 2 * MAP_REFERENCE_DISTANCE * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.zoom;
            const regionPixels = Math.min(...rects.map((r) => Math.min(r[2] * width, r[3] * height))) * viewportHeight / visibleHeight;
            const detailThreshold = Math.min(300, viewportWidth * 0.64, viewportHeight * 0.64);
            if (regionPixels > detailThreshold * 1.08) detailLabels = true;
            else if (regionPixels < detailThreshold * 0.92) detailLabels = false;
            const zoomLimit = Math.min(1, 3 / Math.max(1, camera.zoom / fitZoom)) * current.settings.motion / 100;
            updateMapPhotoView(view, camera, viewportWidth, viewportHeight,
              offset.x * MAP_OBSERVATION_TRANSLATION.x * zoomLimit, offset.y * MAP_OBSERVATION_TRANSLATION.y * zoomLimit);
            for (const label of labels) {
              const p = label.position.clone().project(view);
              label.x = (p.x + 1) / 2 * viewportWidth;
              label.y = (1 - p.y) / 2 * viewportHeight;
            }
            const occupied: Array<{ left: number; right: number; top: number; bottom: number }> = [];
            const hostBounds = element.getBoundingClientRect();
            const mapRoot = element.closest(".wg-layered-map-root");
            mapRoot?.querySelectorAll("select, .wg-layered-map-toolbar, .wg-map-navigation, .wg-spatial-map-settings, .wg-map-exits, .wg-atlas-gallery-panel, .wg-map-search-popover, .wg-map-lighting-popover").forEach((control) => {
              const b = control.getBoundingClientRect();
              if (b.width && b.height) occupied.push({ left: b.left - hostBounds.left, right: b.right - hostBounds.left, top: b.top - hostBounds.top, bottom: b.bottom - hostBounds.top });
            });
            const galleryPanel = mapRoot?.querySelector(".wg-atlas-gallery-panel");
            const gallerySafeLeft = galleryPanel
              ? Math.max(8, galleryPanel.getBoundingClientRect().right - hostBounds.left + 12)
              : 8;
            const selectedLabel = labels.find((label) => label.sceneId === selected.current.sceneId);
            if (panel.current && selectedLabel) {
              const p = selectedLabel.position.clone().project(view);
              const x = (p.x + 1) / 2 * viewportWidth, y = (1 - p.y) / 2 * viewportHeight;
              const w = panel.current.offsetWidth, h = panel.current.offsetHeight;
              const candidates = [[x, y + 34], [x, y - h - 34], [x - w / 2 - 24, y - h / 2],
                [x + w / 2 + 24, y - h / 2], [Math.max(x, gallerySafeLeft + w / 2), THREE.MathUtils.clamp(y - h / 2, 16, Math.max(16, viewportHeight - h - 16))],
                [viewportWidth / 2, viewportHeight - h - 64],
                ...[gallerySafeLeft + w / 2, viewportWidth / 2, viewportWidth - w / 2 - 8].flatMap((cx) =>
                  [8, (viewportHeight - h) / 2, viewportHeight - h - 8].map((cy) => [cx, cy]))];
              const positions = candidates.map(([cx, cy]) => {
                const left = THREE.MathUtils.clamp(cx - w / 2, 8, viewportWidth - w - 8);
                const top = THREE.MathUtils.clamp(cy, 8, viewportHeight - h - 8);
                const bounds = { left, right: left + w, top, bottom: top + h };
                const overlap = occupied.reduce((sum, b) => sum + Math.max(0, Math.min(b.right + 6, bounds.right) - Math.max(b.left - 6, left))
                  * Math.max(0, Math.min(b.bottom + 6, bounds.bottom) - Math.max(b.top - 6, top)), 0);
                return { ...bounds, overlap };
              });
              positions.sort((a, b) => a.overlap - b.overlap);
              const chosen = positions[0];
              panel.current.style.left = `${chosen.left + w / 2}px`;
              panel.current.style.top = `${chosen.top}px`;
              occupied.push(chosen);
            }
            const onScreen = (label: Label) => label.x >= 12 && label.x <= viewportWidth - 12
              && label.y >= 12 && label.y <= viewportHeight - 12;
            const controlsBounds = occupied.slice();
            const priority = (label: Label) => {
              const hasEvent = Boolean(label.sceneId && eventMap.has(label.sceneId));
              const hasChars = Boolean(label.sceneId && (charMap.get(label.sceneId)?.length || 0) > 0);
              if (label.sceneId === selected.current.sceneId) return 7;
              if (label.sceneId === currentPlaceId) return 6;
              if (hasEvent) return 5;
              if (hasChars) return 4;
              if (label.sceneId && contextPlaces.has(label.sceneId)) return 3;
              if (!label.sceneId) return 2;
              return label.regionId === selected.current.regionId ? 1 : 0;
            };
            const orderedLabels = labels.slice().sort((a, b) => priority(b) - priority(a));
            for (const label of orderedLabels) {
              const chars = label.sceneId ? charMap.get(label.sceneId) || [] : [];
              const hasChars = chars.length > 0;
              const hasEvent = Boolean(label.sceneId && eventMap.has(label.sceneId));
              const eligible = label.sceneId
                ? detailLabels || hasEvent || hasChars || label.sceneId === focusPlaceId || label.sceneId === currentPlaceId || contextPlaces.has(label.sceneId)
                : !detailLabels;
              const { x, y } = label;
              label.visible = eligible && onScreen(label)
                && !(label.sceneId ? occupied : controlsBounds).some((b) => x >= b.left - 13 && x <= b.right + 13 && y >= b.top - 13 && y <= b.bottom + 13);
              if (label.element.hidden === label.visible) label.element.hidden = !label.visible;
              if (label.visible) label.element.style.transform = `translate3d(${x}px,${y}px,0)`;
              if (label.visible && label.sceneId) {
                const avatarTopPad = hasChars ? (hasEvent ? 46 : 30) : hasEvent ? 26 : 12;
                const avatarHalfW = hasChars ? Math.min(34, 10 + Math.min(chars.length, 4) * 8) : hasEvent ? 22 : 12;
                occupied.push({ left: x - avatarHalfW, right: x + avatarHalfW, top: y - avatarTopPad, bottom: y + 12 });
              }
            }
            // Keep annotations stable while the camera moves.
            if (annotationsChanged) {
              markerState = labelState;
              paintedGraph = index;
              paintedCharacters = charMap;
              paintedEvents = eventMap;
              for (const label of orderedLabels) {
                const place = label.sceneId ? places.get(label.sceneId) : undefined;
                const portalTargetName = label.sceneId ? crossSpaceTargets.get(label.sceneId) : undefined;
                const chars = label.sceneId ? charMap.get(label.sceneId) || [] : [];
                const hasChars = chars.length > 0;
                const placeEvent = label.sceneId ? eventMap.get(label.sceneId) : undefined;
                label.element.dataset.current = String(label.sceneId === currentPlaceId);
                label.element.dataset.status = place?.status || "";
                label.element.dataset.portal = String(Boolean(portalTargetName));
                label.element.dataset.hasCharacters = String(hasChars);
                label.element.dataset.hasEvent = String(Boolean(placeEvent));
                if (label.eventBadge) {
                  const nextEventId = placeEvent?.id || "";
                  const prevEventId = label.eventBadge.dataset.eventId || "";
                  label.eventBadge.hidden = !placeEvent;
                  if (nextEventId !== prevEventId) {
                    label.eventBadge.dataset.eventId = nextEventId;
                    if (nextEventId) {
                      label.eventBadge.classList.remove("is-fresh");
                      void label.eventBadge.offsetWidth;
                      label.eventBadge.classList.add("is-fresh");
                    } else {
                      label.eventBadge.classList.remove("is-fresh");
                    }
                  }
                }
                if (label.avatars) {
                  const nextKey = chars.map((c) => `${c.id}:${c.name}:${c.avatarUrl || ""}:${c.isFollowing ? 1 : 0}`).join("|");
                  if (label.avatarsKey !== nextKey) {
                    label.avatarsKey = nextKey;
                    label.avatars.textContent = "";
                    if (hasChars) {
                      const shown = chars.slice(0, 3);
                      for (const ch of shown) {
                        const chip = document.createElement("span");
                        chip.className = "wg-map-place-avatar";
                        if (ch.isFollowing) chip.dataset.following = "true";
                        if (ch.avatarUrl) {
                          const img = document.createElement("img");
                          img.src = ch.avatarUrl;
                          img.alt = "";
                          img.loading = "lazy";
                          img.decoding = "async";
                          chip.append(img);
                        } else {
                          chip.textContent = ch.name.slice(0, 1);
                        }
                        label.avatars.append(chip);
                      }
                      if (chars.length > 3) {
                        const more = document.createElement("span");
                        more.className = "wg-map-place-avatar-more";
                        more.textContent = `+${chars.length - 3}`;
                        label.avatars.append(more);
                      }
                    }
                  }
                }
                if (label.sceneId) {
                  const regionName = place?.regionName || latest.current.tiles.find((tile) => tile.regionId === label.regionId)?.name || "";
                  const parts = [`${regionName} · ${label.text}`];
                  if (placeEvent) {
                    parts.push(
                      placeEvent.hookSummary
                        ? `事件：${placeEvent.eventTitle}（${placeEvent.hookSummary}）`
                        : `事件：${placeEvent.eventTitle}`,
                    );
                  }
                  if (portalTargetName) parts.push(`通往 ${portalTargetName}`);
                  if (hasChars) {
                    parts.push(
                      `在场：${chars
                        .map((c) => (c.stateLabel ? `${c.name}（${c.stateLabel}）` : c.name))
                        .join("、")}`,
                    );
                  }
                  label.element.title = parts.join(" · ");
                }
                label.element.dataset.related = String(Boolean(label.sceneId && related.has(label.sceneId)));
                label.element.dataset.muted = String(Boolean((hoveredPlaceId || selected.current.sceneId) && label.sceneId
                  && label.sceneId !== activePlaceId && !related.has(label.sceneId)));
                label.element.dataset.selected = String(Boolean(label.sceneId) && label.sceneId === selected.current.sceneId);
                label.element.setAttribute("aria-pressed", String(Boolean(label.sceneId) && label.sceneId === selected.current.sceneId));
                label.element.disabled = Boolean(latest.current.disabled || latest.current.transitioning);
              }
            }
            // Batch reads before writing any name transforms. A hidden label is measured when it reappears.
            for (const label of orderedLabels) {
              if (!label.visible) continue;
              label.width = label.name.offsetWidth || label.width;
              label.height = label.name.offsetHeight || label.height;
            }
            for (const label of orderedLabels) {
              if (!label.visible) { label.nameVisible = false; continue; }
              const { x, y } = label;
              const hasChars = label.sceneId && charMap.has(label.sceneId);
              const placeEvent = label.sceneId && eventMap.get(label.sceneId);
              const labelOffset = label.height / 2 + 15;
              const placements = label.sceneId
                ? hasChars || placeEvent
                  ? [[0, labelOffset], [label.width / 2 + 20, 0], [-label.width / 2 - 20, 0], [0, -(labelOffset + (hasChars && placeEvent ? 38 : 22))]]
                  : [[0, -labelOffset], [label.width / 2 + 18, 0], [0, labelOffset], [-label.width / 2 - 18, 0]]
                : [[0, 0]];
              label.nameVisible = false;
              const safePlacement = label.placement < placements.length ? label.placement : 0;
              for (const index of [safePlacement, ...placements.map((_, i) => i).filter((i) => i !== safePlacement)]) {
                const [dx, dy] = placements[index];
                const bounds = { left: x + dx - label.width / 2 - 4, right: x + dx + label.width / 2 + 4,
                  top: y + dy - label.height / 2 - 3, bottom: y + dy + label.height / 2 + 3 };
                if (label.visible && label.sceneId !== selected.current.sceneId && bounds.left >= 8 && bounds.right <= viewportWidth - 8
                  && bounds.top >= 8 && bounds.bottom <= viewportHeight - 8
                  && !occupied.some((b) => bounds.left < b.right && bounds.right > b.left && bounds.top < b.bottom && bounds.bottom > b.top)) {
                  label.placement = index; label.nameVisible = true; label.labelX = x + dx; label.labelY = y + dy;
                  label.name.style.transform = `translate(-50%,-50%) translate(${dx}px,${dy}px)`;
                  occupied.push(bounds); break;
                }
              }
              if (label.element.dataset.nameVisible !== String(label.nameVisible)) label.element.dataset.nameVisible = String(label.nameVisible);
              if (!label.sceneId && !label.nameVisible) label.element.hidden = true;
            }
            const renderedLinks: Array<{ id: string; from: string; to: string; active: boolean; planned: boolean; kind: string; points: number[] }> = [];
            if (routeContext) {
              routeContext.clearRect(0, 0, viewportWidth, viewportHeight);
              routeContext.lineCap = "round";
              const sceneConnections = detailLabels || Boolean(selected.current.sceneId);
              const aggregated = new Set<string>();
              for (const link of routes) {
                const a = places.get(link.from), b = places.get(link.to);
                if (!a || !b || a.spaceId !== latest.current.spaceId || b.spaceId !== latest.current.spaceId) continue;
                const isExit = a.regionId !== b.regionId;
                if (isExit && sceneConnections && selected.current.sceneId && link.from !== selected.current.sceneId && link.to !== selected.current.sceneId
                  && link.from !== hoveredPlaceId && link.to !== hoveredPlaceId) continue;
                let from = sceneLabels.get(a.id), to = sceneLabels.get(b.id);
                if (!sceneConnections) {
                  if (a.regionId === b.regionId) continue;
                  const key = [a.regionId, b.regionId].sort().join(":");
                  if (aggregated.has(key)) continue;
                  aggregated.add(key); from = regionLabels.get(a.regionId); to = regionLabels.get(b.regionId);
                }
                if (!from || !to) continue;
                if (sceneConnections && !from.visible && !to.visible) continue;
                const start = new THREE.Vector2(from.x, from.y), end = new THREE.Vector2(to.x, to.y);
                const delta = end.clone().sub(start), length = delta.length();
                if (length < 22) continue;
                const active = Boolean(sceneConnections && (link.from === activePlaceId || link.to === activePlaceId));
                const muted = Boolean(sceneConnections && (hoveredPlaceId || selected.current.sceneId) && !active);
                const color = active ? (activePlaceId === currentPlaceId ? "#e5c77d" : "#bce4d7") : "#d5dfd7";
                start.addScaledVector(delta, 10 / length); end.addScaledVector(delta, -10 / length);
                const bend = Math.min(18, length * 0.08);
                const mid = start.clone().add(end).multiplyScalar(0.5).add(new THREE.Vector2(-delta.y, delta.x).multiplyScalar(bend / length));
                routeContext.beginPath(); routeContext.moveTo(start.x, start.y); routeContext.quadraticCurveTo(mid.x, mid.y, end.x, end.y);
                routeContext.setLineDash(link.planned ? [2, 6] : isExit || !sceneConnections ? [5, 6] : [7, 3]);
                routeContext.lineWidth = active ? 4 : 3;
                routeContext.strokeStyle = "#101b18"; routeContext.globalAlpha = muted ? 0.1 : 0.4; routeContext.stroke();
                routeContext.lineWidth = active ? 1.7 : 1.1;
                routeContext.strokeStyle = color; routeContext.globalAlpha = active ? 0.94 : muted ? 0.13 : 0.45; routeContext.stroke();
                if (diagnostics) renderedLinks.push({ ...link, active, kind: !sceneConnections ? "region" : isExit ? "exit" : "local",
                  points: [start.x, start.y, mid.x, mid.y, end.x, end.y] });
              }
              routeContext.globalAlpha = 1; routeContext.setLineDash([]);
              routeContext.globalCompositeOperation = "destination-out";
              for (const bounds of occupied) routeContext.fillRect(bounds.left - 2, bounds.top - 2, bounds.right - bounds.left + 4, bounds.bottom - bounds.top + 4);
              routeContext.globalCompositeOperation = "source-over";
            }
            if (diagnostics) {
              routeCanvas.dataset.links = JSON.stringify(renderedLinks);
              routeCanvas.dataset.activePlace = activePlaceId || "";
              routeCanvas.dataset.regionId = selected.current.regionId;
              routeCanvas.dataset.labelDetail = detailLabels ? "scene" : "region";
            }
            sampleDisplayFrame(time, frameDuration);
            renderer!.render(scene, view); dirty = false; renders++;
            const photoFrame = { x: camera.position.x, y: camera.position.y, regionId: selected.current.regionId,
              visibleHeight: 2 * MAP_REFERENCE_DISTANCE * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.zoom };
            latest.current.onFrame?.(photoFrame);
            if (!announced) {
              announced = true;
              latest.current.onReady?.(photoFrame, { color: painting.preview, mask: coverage.preview });
            }
            if (diagnostics) Object.assign(canvas.dataset, {
              frames: String(renders), camera: JSON.stringify(view.position.toArray()),
              baseCamera: JSON.stringify([0, 0, MAP_REFERENCE_DISTANCE]),
              windowCenter: JSON.stringify([camera.position.x, camera.position.y]), zoom: String(camera.zoom / fitZoom),
              motionStrength: String(current.settings.motion), depthStrength: String(current.settings.depth),
              geometryVersion: String(geometry!.attributes.position.version),
              observationSettled: String(offset.distanceToSquared(goal) <= 1e-8),
              navigationSettled: String(!navigationTween),
              markers: JSON.stringify(labels.filter((label) => label.visible).map((label) => ({
                text: label.text, sceneId: label.sceneId, regionId: label.regionId, x: label.x, y: label.y,
                labelVisible: label.nameVisible, labelX: label.labelX, labelY: label.labelY, width: label.width, height: label.height,
                surfaceZ: label.position.z,
              }))),
            });
            // Hand off only after drawing the final zoomed-out frame, never the tween's future target.
            if (zoomExitPending && !navigationTween && !zoomExitSent && !latest.current.transitioning) {
              zoomExitPending = false; zoomExitSent = true;
              latest.current.onZoomOut?.();
            }
          }
          frame = requestAnimationFrame(animate);
        };
        frame = requestAnimationFrame(animate);
        setReady(true);
      } catch (error) {
        controller.abort();
        if (!disposed) { console.warn("[spatial-map] flat fallback", error); latest.current.onError(); }
      }
    };
    void initialize();
    return () => {
      disposed = true; controller.abort(); cancelAnimationFrame(frame); persist(); cleanup(); observer?.disconnect(); controls?.dispose();
      geometry?.dispose(); material?.dispose(); textures.forEach((texture) => texture.dispose());
      renderer?.dispose();
      renderer?.forceContextLoss();
      renderer?.domElement.remove();
      commands.current = () => {}; focus.current = () => {}; browsePlace.current = () => {};
      labelLayer.remove();
      routeCanvas.remove();
    };
  }, [surfaceBody, annotations, props.spaceId, reliefEnabled]);

  return (
    <div className="wg-spatial-map" data-testid="spatial-illustrated-map" data-ready={ready} data-space-id={props.spaceId}>
      <div ref={host} className="wg-spatial-map-canvas" style={{ opacity: ready ? 1 : 0 }} />
      {ready && !props.hideRegionSelect && <div className="wg-spatial-map-region-select">
        <select aria-label="绘卷区域" value={regionId} onChange={(event) => {
          setRegionId(event.target.value); setSelectedScene("");
          if (event.target.value) props.onSelectRegion?.(event.target.value);
        }}>
          <option value="">全部区域</option>
          {props.tiles.map((tile) => <option key={tile.regionId} value={tile.regionId}>{tile.name}</option>)}
        </select>
        <ChevronDown size={14} aria-hidden="true" />
        {regionId && <select aria-label="绘卷地点" value={selectedScene} onChange={(event) => setSelectedScene(event.target.value)}>
          <option value="">选择地点</option>
          {selectedPlace && selectedPlace.regionId !== regionId && <option value={selectedPlace.id}>{selectedPlace.regionName} · {selectedPlace.name}</option>}
          {props.tiles.filter((tile) => tile.regionId === regionId).flatMap((tile) => tile.markers.map((marker, index) => {
            const id = illustratedMapPlaceId(tile, marker, index);
            return <option key={id} value={id}>{marker.label}</option>;
          }))}
        </select>}
      </div>}
      {ready && exits.length > 0 && <details className="wg-map-exits" open={exitsOpen} onToggle={(event) => setExitsOpen(event.currentTarget.open)}>
        <summary title={regionId ? "相连去向" : "空间入口"} aria-label={regionId ? "相连去向" : "空间入口"}>
          <Signpost size={14} aria-hidden="true" /><span>{regionId ? "相连去向" : "空间入口"}</span><small>{exits.length}</small><ChevronDown size={12} aria-hidden="true" />
        </summary>
        <div className="wg-map-exit-list">
          {exits.map(({ link, from, to }) => <button key={link.id} type="button"
            title={`查看${to.regionName} · ${to.name}，连接${from.name}`}
            disabled={props.disabled || props.transitioning}
            data-destination-space={to.spaceId} data-destination-region={to.regionId}
            onClick={() => {
              if (to.spaceId === props.spaceId) browsePlace.current(to.id);
              else props.onBrowseRegion?.(to.spaceId, to.regionId);
            }}>
            {to.spaceId === props.spaceId ? <ArrowUpRight size={15} aria-hidden="true" /> : <DoorOpen size={15} aria-hidden="true" />}
            <span><small>{to.regionName}{to.spaceId !== props.spaceId ? " · 空间入口" : ""}</small><strong>{to.name}</strong><small>经 {from.name}</small></span>
            {to.status === "preset" && <i>预设</i>}
          </button>)}
        </div>
      </details>}
      {ready && reliefEnabled && <div className="wg-spatial-map-settings" onKeyDown={(event) => {
        if (event.key === "Escape" && settingsOpen) {
          event.stopPropagation(); setSettingsOpen(false); settingsToggle.current?.focus();
        }
      }}>
        <button ref={settingsToggle} type="button" className="wg-spatial-map-settings-toggle"
          title="观察设置" aria-label="观察设置" aria-expanded={settingsOpen} aria-controls={settingsId}
          onClick={() => setSettingsOpen((open) => !open)}>
          <SlidersHorizontal size={18} aria-hidden="true" />
        </button>
        {settingsOpen && <div id={settingsId} className="wg-spatial-map-settings-panel" role="group" aria-label="绘卷观察设置">
          <div className="wg-spatial-map-settings-heading">
            <span>观察设置</span>
            <button type="button" title="恢复观察默认值" aria-label="恢复观察默认值" disabled={props.disabled}
              onClick={() => setSettings({ ...MAP_OBSERVATION_DEFAULTS })}><RotateCcw size={15} aria-hidden="true" /></button>
          </div>
          <label className="wg-spatial-map-setting">
            <span>晃动幅度</span><output>{settings.motion}%</output>
            <input type="range" min={0} max={MAP_OBSERVATION_LIMITS.motion} step={5} value={settings.motion}
              aria-label="晃动幅度" aria-valuetext={`${settings.motion}%`} disabled={props.disabled}
              onChange={(event) => setSettings((value) => ({ ...value, motion: Number(event.target.value) }))} />
          </label>
          <label className="wg-spatial-map-setting">
            <span>立体强度</span><output>{settings.depth}%</output>
            <input type="range" min={0} max={MAP_OBSERVATION_LIMITS.depth} step={5} value={settings.depth}
              aria-label="立体强度" aria-valuetext={`${settings.depth}%`} disabled={props.disabled}
              onChange={(event) => setSettings((value) => ({ ...value, depth: Number(event.target.value) }))} />
          </label>
        </div>}
      </div>}
      {ready && (selectedPlace || sceneMarker) && <div ref={panel} className="wg-spatial-map-selection" data-status={selectedPlace?.status}>
        <div className="wg-map-selection-copy">{selectedPlace && <span className="wg-map-selection-region">{selectedPlace.regionName}</span>}<strong>{selectedPlace?.name || sceneMarker?.label}</strong>
          {selectedPlace && <small>{mapPlaceStatusLabels[selectedPlace.status]}<span>{directCount} 处直连</span>{selectedPortalExit && <span>通往 {selectedPortalExit.to.regionName}</span>}</small>}
          {selectedPlaceEvent && (
            <div className="wg-map-selection-event" data-testid="map-selection-event">
              <div className="wg-map-selection-event-title">
                事件 · {selectedPlaceEvent.eventTitle}
              </div>
              {selectedPlaceEvent.hookSummary && (
                <div className="wg-map-selection-event-hook">
                  {selectedPlaceEvent.hookSummary}
                </div>
              )}
            </div>
          )}
          {selectedPlaceCharacters.length > 0 && (
            <div className="wg-map-selection-characters" data-testid="map-selection-characters">
              {selectedPlaceCharacters.map((ch) => (
                <div
                  key={ch.id}
                  className="wg-map-selection-char"
                  data-following={ch.isFollowing ? "true" : undefined}
                  title={ch.stateLabel ? `${ch.name} · ${ch.stateLabel}` : ch.name}
                >
                  <span className="wg-map-selection-char-ava">
                    {ch.avatarUrl ? <img src={ch.avatarUrl} alt="" /> : ch.name.slice(0, 1)}
                  </span>
                  <div className="wg-map-selection-char-body">
                    <div className="wg-map-selection-char-top">
                      <span className="wg-map-selection-char-name">{ch.name}</span>
                      {ch.isFollowing && <em>同行</em>}
                    </div>
                    {ch.stateLabel && !ch.isFollowing && (
                      <span className="wg-map-selection-char-activity" data-testid="map-selection-char-activity">
                        {ch.stateLabel}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        {selectedPortalExit && props.onBrowseRegion && (
          <button
            type="button"
            disabled={props.disabled || props.transitioning}
            title={`查看 ${selectedPortalExit.to.regionName}`}
            onClick={() => props.onBrowseRegion?.(selectedPortalExit.to.spaceId, selectedPortalExit.to.regionId)}
          >
            <DoorOpen size={13} aria-hidden="true" />
            <span>切层</span>
          </button>
        )}
        <button type="button" disabled={props.disabled || props.transitioning || !props.onVisitScene || selectedScene === props.currentSceneId
          || (Boolean(props.connections) && !canVisitMapPlace(selectedPlace))}
          onClick={(event) => visitSelected(event.clientX, event.clientY)}>
          {selectedScene === props.currentSceneId ? "当前" : "进入"}<ArrowRight size={14} />
        </button>
        <button type="button" className="wg-map-selection-close" title="取消地点选择" onClick={() => setSelectedScene("")}><X size={13} aria-hidden="true" /></button>
      </div>}
    </div>
  );
}
