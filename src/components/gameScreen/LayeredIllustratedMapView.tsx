import { displayProfile, displayRatio, sampleDisplayFrame, useMapRelief, watchQuality } from "../../lib/displayQuality";
import { readMapPreference, saveMapPreference } from "../../lib/mapDisplayPreferences";
import { useAtlasDust } from "./useAtlasDust";
import { pickReliefTiles } from "../../lib/pickReliefTiles";
import { worldLayers, layerNumber, spaceLabel } from "../../../shared/worldLayers";
import { ArrowLeft, ArrowLeftRight, ArrowRight, ChevronDown, ChevronRight, Globe2, Layers3, LoaderCircle, LocateFixed, MapPin, Moon, Pencil, RotateCcw, Search, Sun, UserRound, X, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type {
  IllustratedRegionMapTile,
  LiveWorldEvent,
  MapPortal,
  MapSpace,
  MapSpaceKind,
  ScenarioMapRegion,
} from "../../types/game";
import {
  ROOT_MAP_SPACE_ID,
} from "../../lib/worldExtensions";
import { getIllustratedMapOverlapRatio } from "./IllustratedRegionMapView";
import { SpatialIllustratedMapView, type MapZoomInput } from "./SpatialIllustratedMapView";
import {
  makeMapReliefSkirt,
  updateMapReliefSkirtFloor,
  type MapPhotoFrame,
} from "../../lib/illustratedMapDepth";
import { illustratedMapPlaceId, type IllustratedMapConnections } from "../../lib/illustratedMapConnections";
import { buildAtlasIndex, locateAtlasEvent, locateAtlasCharacters, countAtlasEvents, searchAtlas, type MapSearchCharacter } from "../../lib/atlasIndex";
export type { MapSearchCharacter } from "../../lib/atlasIndex";
import { applyMapColorTile, createMapColorQueue, mapColorTiles } from "../../lib/mapColorTile";
import { createMapReliefQueue } from "../../lib/mapReliefQueue";
import { createReliefLabelLayout, fitReliefBeacon, type ReliefBox } from "../../lib/reliefLabelLayout";
import { createTerrainShadowTracker, positionTerrainSun } from "../../lib/mapTerrainShadow";
import { layoutAtlasLeaderButtons, layoutSpaceButtons, type AtlasLeaderButton } from "./layoutSpaceButtons";
import { prepareMapReturn } from "../../lib/mapReturnPreparation";
import { acquireMapRenderer, releaseMapRenderer, type MapProgramKeepers } from "../../lib/mapRenderer";
import { mapTransitionTexture, type MapPhotoImage, type MapPhotoImages } from "../../lib/mapPhotoTexture";
import { MapLabelOcclusion } from "../../lib/mapLabelOcclusion";
import { buildLayeredMapTiles, type LayeredMapTile } from "../../lib/layeredMapTiles";
import { buildPlanningRegionRelations } from "../../lib/planningRegionRelations";
import { createWorldCreation3D, type CreationMapControls, type CreationTileObject } from "./worldCreation3D";
import { StudioSceneMap, type StudioMapScene } from "./StudioSceneMap";
import { createStudioMap3D, type StudioMapControls, type StudioTileEntry } from "./studioMap3D";

import {
  applyMapRelightToLambert,
  createMapRelightUniforms,
  evaluateWorldDayNightLighting,
  resolveMapTileLightMode,
  updateMapRelightUniforms,
  type MapTileLightMode,
} from "../../lib/mapDayNightLighting";
import { createTravelMapLayer, type TravelMapControls } from "./travelMapLayer";

type LayeredMapSpace = Pick<MapSpace, "id" | "name" | "kind" | "parentSpaceId">
  & Partial<Pick<MapSpace, "depth" | "createdAt" | "layer" | "layerName">>;

// Stable defaults keep selection and hover from rebuilding the WebGL scene.
const EMPTY_PORTALS: MapPortal[] = [];
const EMPTY_TILES: IllustratedRegionMapTile[] = [];
const EMPTY_REGIONS: ScenarioMapRegion[] = [];

const EMPTY_SEARCH_CHARACTERS: MapSearchCharacter[] = [];
const EMPTY_LIVE_WORLD_EVENTS: LiveWorldEvent[] = [];

type LayeredIllustratedMapViewProps = {
  travel?: TravelMapControls;
  connections?: IllustratedMapConnections;
  searchCharacters?: MapSearchCharacter[];
  liveWorldEvents?: LiveWorldEvent[];
  eventPreview?: { key: string; sceneId: string; locationName: string };
  mapSpaces: LayeredMapSpace[];
  mapPortals?: MapPortal[];
  tiles?: IllustratedRegionMapTile[];
  planningRegions?: ScenarioMapRegion[];
  planningMode?: boolean;
  activeMapSpaceId?: string | null;
  currentMapSpaceId?: string | null;
  currentSceneId?: string | null;
  initialFocusRegionId?: string | null;
  compact?: boolean;
  disabled?: boolean;
  /** Optional world display title for the fullscreen gallery atlas header. */
  worldTitle?: string;
  /** Real game clock in total minutes (synced from worldState.runtime.totalMinutes or worldTimeOfDay). */
  worldTimeMinutes?: number;
  /** Embedded split-view mode inside the Daily Chronicle screen (auto-focuses current layer, compact chrome). */
  chronicleDockMode?: boolean;
  /** Open detail on mount, bypassing the saved overview and last camera position. */
  initialDetailSpaceId?: string | null;
  /** Forces real sun/moon directional relighting on (used during 8-hour sleep timelapse). */
  forceDayNightOn?: boolean;
  /** RULES T22 per-region lighting mode ("world" follows sun/moon; "fixed" preserves original baked light). */
  regionLightModes?: Record<string, MapTileLightMode>;
  creation?: CreationMapControls;
  /** RULES G27/G28: creator-studio building on the same 3D map. */
  studio?: StudioMapControls;
  studioScenes?: StudioMapScene[];
  studioActiveScene?: string;
  onStudioScene?: (id: string) => void;
  onRenameLayer?: (layer: number, name: string) => void;
  onSelectMapSpace?: (mapSpaceId: string) => void;
  onSelectRegion?: (regionId: string) => void;
  onEditRegion?: (regionId: string) => void;
  onVisitScene?: (
    sceneId: string,
    origin: { clientX: number; clientY: number },
  ) => void;
};

type SpaceLayout = {
  space: LayeredMapSpace;
  tiles: LayeredMapTile[];
  minGridX: number;
  minGridY: number;
  width: number;
  depth: number;
  tileSize: number;
  tileStep: number;
  tileOverlap: number;
  position: THREE.Vector3;
};

type OrbitState = {
  theta: number;
  phi: number;
  radius: number;
  target: THREE.Vector3;
};

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  moved: boolean;
  mode: "orbit" | "pan";
  studioSceneId?: string;
};

type MarkerCallout = {
  pendingLabel?: string;
  root: THREE.Group;
  regionId: string;
  sceneId: string;
  anchor: THREE.Mesh;
  hitTarget: THREE.Mesh;
  labelSprite: THREE.Sprite;
  anchorMaterial: THREE.MeshBasicMaterial;
  anchorRingMaterial: THREE.MeshBasicMaterial;
  labelMaterial: THREE.SpriteMaterial;
};

const TILE_UNIT = 2.35;
/**
 * RULES G34 (owner 2026-11-06: "区域都是块，只要是块都统一"): every region is one block of the
 * same size and the same thickness, on every kind of layer. A white block is that block with a
 * flat top; a drawn block is the same block whose top is the drawn terrain.
 */
const BLOCK_THICKNESS = 0.34;
const RELIEF_FLOOR_LIP = 0.032;
const LAYER_GAP = 3.6;
const INITIAL_THETA = 0.42;
const INITIAL_PHI = 0.63;
const MIN_RADIUS = 3;
const MAX_RADIUS = 90;
const SPACE_FOCUS_THETA = 0.28;
const SPACE_FOCUS_PHI = 0.84;
const SPACE_FOCUS_RELEASE_RADIUS_RATIO = 1.28;
const SPACE_FOCUS_RELEASE_THETA = 0.48;
const SPACE_FOCUS_RELEASE_PHI = 0.42;
const FOCUS_TRANSITION_MS = 620;
const VIEW_STATE_STORAGE_PREFIX = "world-gate.layered-map-view:";
const OVERVIEW_LAYOUT_VERSION = 2;


const spaceKindColors: Record<MapSpaceKind, number> = {
  surface: 0xb2c99a,
  upper: 0xa8d7ee,
  underground: 0xc7ac91,
  interior: 0xc5c9b9,
  special: 0xd4b8c5,
};

// Build a single footprint, including real gaps, so shared tile edges have no side walls.
function makeSpaceFoundation(layout: SpaceLayout, rimY = -BLOCK_THICKNESS) {
  const rectangles = layout.tiles.map((tile) => {
    const center = getTileCenter(layout, tile);
    return { left: center.x - layout.tileSize / 2, right: center.x + layout.tileSize / 2,
      top: center.z - layout.tileSize / 2, bottom: center.z + layout.tileSize / 2 };
  });
  const sortedEdges = (values: number[]) => [...new Set(values.map((n) => Math.round(n * 1e6) / 1e6))].sort((a, b) => a - b);
  const xs = sortedEdges(rectangles.flatMap((r) => [r.left, r.right]));
  const zs = sortedEdges(rectangles.flatMap((r) => [r.top, r.bottom]));
  const cells = zs.slice(1).map((z, row) => xs.slice(1).map((x, column) => {
    const cx = (x + xs[column]) / 2, cz = (z + zs[row]) / 2;
    return rectangles.some((r) => cx > r.left && cx < r.right && cz > r.top && cz < r.bottom);
  }));
  const vertices: number[] = [], rim: number[] = [];
  const top = 0, bottom = -BLOCK_THICKNESS;
  const quad = (...corners: number[][]) => {
    for (const index of [0, 1, 2, 0, 2, 3]) vertices.push(...corners[index]);
  };
  const wall = (x1: number, z1: number, x2: number, z2: number) => {
    quad([x1, top, z1], [x2, top, z2], [x2, bottom, z2], [x1, bottom, z1]);
    rim.push(x1, rimY, z1, x2, rimY, z2);
  };
  cells.forEach((row, z) => row.forEach((filled, x) => {
    if (!filled) return;
    const left = xs[x], right = xs[x + 1], back = zs[z], front = zs[z + 1];
    quad([left, top, back], [left, top, front], [right, top, front], [right, top, back]);
    quad([left, bottom, back], [right, bottom, back], [right, bottom, front], [left, bottom, front]);
    if (!cells[z - 1]?.[x]) wall(left, back, right, back);
    if (!cells[z + 1]?.[x]) wall(right, front, left, front);
    if (!row[x - 1]) wall(left, front, left, back);
    if (!row[x + 1]) wall(right, back, right, front);
  }));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  const outline = new THREE.BufferGeometry();
  outline.setAttribute("position", new THREE.Float32BufferAttribute(rim, 3));
  return { geometry, outline };
}

function disposeMaterial(material: THREE.Material, keepers?: MapProgramKeepers) {
  const mapped = material as THREE.Material & {
    map?: THREE.Texture | null;
    alphaMap?: THREE.Texture | null;
  };
  mapped.map?.dispose();
  mapped.alphaMap?.dispose();
  if (keepers?.retain(material)) {
    mapped.map = mapped.alphaMap = null;
  } else material.dispose();
}

function disposeObject3D(object: THREE.Object3D, keepers?: MapProgramKeepers) {
  const seenMaterials = new Set<THREE.Material>();
  const seenGeometries = new Set<THREE.BufferGeometry>();
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry && !seenGeometries.has(mesh.geometry)) {
      seenGeometries.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const candidates: THREE.Material[] = [];
    const material = mesh.material;
    if (Array.isArray(material)) candidates.push(...material);
    else if (material) candidates.push(material);
    const extraLit = mesh.userData?.litMaterial as THREE.Material | undefined;
    const extraUnlit = mesh.userData?.unlitMaterial as THREE.Material | undefined;
    if (extraLit) candidates.push(extraLit);
    if (extraUnlit) candidates.push(extraUnlit);
    for (const candidate of candidates) {
      if (seenMaterials.has(candidate)) continue;
      seenMaterials.add(candidate);
      disposeMaterial(candidate, keepers);
    }
  });
}

function makeSpaceLabelTexture(space: LayeredMapSpace, selected: boolean, current: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 176;
  const context = canvas.getContext("2d");
  if (!context) return null;

  context.clearRect(0, 0, canvas.width, canvas.height);
  const borderColor = current
    ? "rgba(244, 205, 111, 0.82)"
    : selected
      ? "rgba(143, 219, 222, 0.68)"
      : "rgba(224, 230, 222, 0.24)";
  context.beginPath();
  context.roundRect(12, 12, canvas.width - 24, canvas.height - 24, 16);
  context.fillStyle = "rgba(7, 10, 11, 0.9)";
  context.fill();
  context.lineWidth = current || selected ? 3 : 2;
  context.strokeStyle = borderColor;
  context.stroke();
  context.fillStyle = borderColor;
  context.fillRect(30, 34, 5, 108);

  context.textAlign = "left";
  context.textBaseline = "middle";
  context.lineJoin = "round";
  context.font = '600 23px "Inter", "Segoe UI Variable", "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
  context.fillStyle = current ? "rgba(247, 211, 126, 0.96)" : "rgba(192, 213, 211, 0.78)";
  context.fillText(
    current ? `${layerNumber(space.layer ?? 0)} · 人物所在` : layerNumber(space.layer ?? 0),
    58,
    54,
  );

  let fontSize = selected || current ? 39 : 36;
  const setNameFont = () => {
    context.font = `650 ${fontSize}px "Inter", "Segoe UI Variable", "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif`;
  };
  setNameFont();
  while (fontSize > 27 && context.measureText(space.name).width > canvas.width - 112) {
    fontSize -= 2;
    setNameFont();
  }
  context.fillStyle = current
    ? "rgba(255, 241, 202, 0.98)"
    : selected
      ? "rgba(218, 248, 246, 0.98)"
      : "rgba(244, 241, 229, 0.94)";
  context.fillText(space.kind === "interior" ? space.name : space.layerName || "", 58, 108);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function prepareRegionLabel(label: THREE.Sprite, name: string, tileSize: number, planning: boolean) {
  const texture = makeRegionLabelTexture(name, planning);
  if (!texture) {
    label.material.visible = false;
    return;
  }
  const ratio = texture.image.width / texture.image.height;
  const width = planning ? tileSize * 0.88 : Math.min(tileSize * 0.72, 0.28 * ratio);
  label.material.map = texture;
  label.material.needsUpdate = true;
  label.userData.maxLabelWidth = width;
  label.scale.set(width, width / ratio, 1);
}

function makeRegionLabelTexture(label: string, horizontal = false) {
  const text = label.trim() || "未命名区域";
  const characters = Array.from(text);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return null;

  if (horizontal) {
    const columns = 4;
    canvas.width = Math.min(columns, characters.length) * 42 + 32;
    canvas.height = Math.ceil(characters.length / columns) * 44 + 24;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.lineJoin = "round";
    context.font = '600 36px "Microsoft YaHei", "PingFang SC", sans-serif';
    context.lineWidth = 4;
    context.strokeStyle = "rgba(243, 248, 247, 0.98)";
    context.fillStyle = "#20332e";
    for (let i = 0; i < characters.length; i += columns) {
      const line = characters.slice(i, i + columns).join("");
      const y = 34 + i / columns * 44;
      context.strokeText(line, canvas.width / 2, y);
      context.fillText(line, canvas.width / 2, y);
    }
  } else {
    const font = '600 30px "Noto Serif SC", "Songti SC", "PingFang SC", "Microsoft YaHei", serif';
    context.font = font;
    const textWidth = Math.ceil(context.measureText(text).width);
    const padX = 28;
    const width = Math.max(120, Math.min(640, textWidth + padX * 2));
    const height = 68;
    canvas.width = width;
    canvas.height = height;
    context.clearRect(0, 0, width, height);

    const r = 10;
    const x = 2;
    const y = 2;
    const w = width - 4;
    const h = height - 4;
    context.beginPath();
    context.moveTo(x + r, y);
    context.lineTo(x + w - r, y);
    context.quadraticCurveTo(x + w, y, x + w, y + r);
    context.lineTo(x + w, y + h - r);
    context.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    context.lineTo(x + r, y + h);
    context.quadraticCurveTo(x, y + h, x, y + h - r);
    context.lineTo(x, y + r);
    context.quadraticCurveTo(x, y, x + r, y);
    context.closePath();
    context.fillStyle = "rgba(9, 11, 15, 0.86)";
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = "rgba(213, 180, 116, 0.42)";
    context.stroke();

    context.font = font;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = "#f4e5c3";
    context.fillText(text, width / 2, height / 2 + 1);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function makeSceneMarkerLabelTexture(label: string) {
  const text = label.trim() || "地点";
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return null;
  const font = '500 28px "PingFang SC", "Microsoft YaHei", sans-serif';
  context.font = font;
  const textWidth = Math.ceil(context.measureText(text).width);
  const width = Math.max(108, Math.min(720, textWidth + 44));
  const height = 60;
  canvas.width = width;
  canvas.height = height;
  context.clearRect(0, 0, width, height);

  const r = 9;
  const x = 2;
  const y = 2;
  const w = width - 4;
  const h = height - 4;
  context.beginPath();
  context.moveTo(x + r, y);
  context.lineTo(x + w - r, y);
  context.quadraticCurveTo(x + w, y, x + w, y + r);
  context.lineTo(x + w, y + h - r);
  context.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  context.lineTo(x + r, y + h);
  context.quadraticCurveTo(x, y + h, x, y + h - r);
  context.lineTo(x, y + r);
  context.quadraticCurveTo(x, y, x + r, y);
  context.closePath();
  context.fillStyle = "rgba(8, 10, 14, 0.84)";
  context.fill();
  context.lineWidth = 1.5;
  context.strokeStyle = "rgba(213, 180, 116, 0.34)";
  context.stroke();

  context.font = font;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = "#f2ede4";
  context.fillText(text, width / 2, height / 2 + 1);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

// Markers still participate in picking before their text is visible. The
// overview and photo-map layers never need a canvas for each hidden name.
function prepareMarkerLabel(callout: MarkerCallout) {
  if (callout.pendingLabel === undefined) return;
  const label = callout.pendingLabel;
  callout.pendingLabel = undefined;
  const texture = makeSceneMarkerLabelTexture(label);
  const height = 0.22;
  const width = texture
    ? Math.max(0.42, Math.min(1.65, height * Number(texture.image?.width || 160) / Math.max(1, Number(texture.image?.height || 60))))
    : Math.max(0.78, Math.min(1.48, label.length * 0.08 + 0.44));
  callout.labelMaterial.map = texture;
  callout.labelMaterial.needsUpdate = true;
  callout.labelSprite.userData = { ...callout.labelSprite.userData, maxLabelWidth: width };
  callout.labelSprite.scale.set(width, height, 1);
}

function makeBlendAlphaTexture(insets: {
  top: number;
  right: number;
  bottom: number;
  left: number;
}) {
  if (!insets.top && !insets.right && !insets.bottom && !insets.left) return null;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const image = context.createImageData(size, size);
  const cosine = (ratio: number) => (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, ratio)))) / 2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let alpha = 1;
      const unitX = x / Math.max(1, size - 1);
      const unitY = y / Math.max(1, size - 1);
      if (insets.top > 0 && unitY < insets.top) alpha *= cosine(unitY / insets.top);
      if (insets.right > 0 && unitX > 1 - insets.right) alpha *= cosine((1 - unitX) / insets.right);
      if (insets.bottom > 0 && unitY > 1 - insets.bottom) alpha *= cosine((1 - unitY) / insets.bottom);
      if (insets.left > 0 && unitX < insets.left) alpha *= cosine(unitX / insets.left);
      const value = Math.round(alpha * 255);
      const index = (y * size + x) * 4;
      image.data[index] = value;
      image.data[index + 1] = value;
      image.data[index + 2] = value;
      image.data[index + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function getTileCenter(layout: SpaceLayout, tile: LayeredMapTile) {
  return new THREE.Vector3(
    (tile.gridX + (tile.creatorLayout?.offsetX || 0) - layout.minGridX) * layout.tileStep - layout.width / 2 + layout.tileSize / 2,
    (tile.creatorLayout?.elevation || 0) * layout.tileSize * 0.14,
    (tile.gridY + (tile.creatorLayout?.offsetY || 0) - layout.minGridY) * layout.tileStep - layout.depth / 2 + layout.tileSize / 2,
  );
}

function getSceneMarkerLocalPosition(layout: SpaceLayout, sceneId: string) {
  for (const tile of layout.tiles) {
    const marker = tile.markers.find((candidate, index) =>
      candidate.sceneId === sceneId || illustratedMapPlaceId(tile, candidate, index) === sceneId);
    if (!marker) continue;
    const tileCenter = getTileCenter(layout, tile);
    return new THREE.Vector3(
      tileCenter.x + (marker.x - 0.5) * layout.tileSize,
      tileCenter.y + 0.13,
      tileCenter.z + (marker.y - 0.5) * layout.tileSize,
    );
  }
  return null;
}

function getSceneMarkerPosition(layout: SpaceLayout, sceneId: string) {
  return layout.position.clone().add(
    getSceneMarkerLocalPosition(layout, sceneId) || new THREE.Vector3(0, 0.13, 0),
  );
}

function getRegionLocalPosition(layout: SpaceLayout, regionId: string) {
  const tile = layout.tiles.find((candidate) => candidate.regionId === regionId);
  return tile ? getTileCenter(layout, tile) : null;
}

function getFallbackChildDirection(kind: MapSpaceKind, siblingIndex: number) {
  const direction = kind === "upper"
    ? new THREE.Vector3(-0.75, 0, -1)
    : kind === "underground"
      ? new THREE.Vector3(0.75, 0, 1)
      : kind === "interior"
        ? new THREE.Vector3(1, 0, 0)
        : new THREE.Vector3(-1, 0, 0);
  const angle = (siblingIndex % 2 ? -1 : 1) * Math.ceil(siblingIndex / 2) * 0.28;
  return direction.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle).normalize();
}

function layoutsOverlap(left: SpaceLayout, right: SpaceLayout, padding = 0.55) {
  return Math.abs(left.position.y - right.position.y) < 0.5
    && Math.abs(left.position.x - right.position.x) < (left.width + right.width) / 2 + padding
    && Math.abs(left.position.z - right.position.z) < (left.depth + right.depth) / 2 + padding;
}

function buildSpaceLayouts(
  mapSpaces: LayeredMapSpace[],
  tiles: LayeredMapTile[],
  mapPortals: MapPortal[],
  planningRegions: ScenarioMapRegion[],
  compact = false,
) {
  const visibleTiles = tiles.filter((tile) => !tile.hidden);
  const knownSpaceIds = new Set(mapSpaces.map((space) => space.id));
  const spaces = mapSpaces.length
    ? mapSpaces
    : [{
        id: ROOT_MAP_SPACE_ID,
        name: "地表",
        kind: "surface" as const,
        depth: 0,
        createdAt: 0,
      }];
  const completeSpaces = [...spaces];
  const orphanIds = new Set(
    visibleTiles
      .map((tile) => tile.mapSpaceId || ROOT_MAP_SPACE_ID)
      .filter((spaceId) => !knownSpaceIds.has(spaceId)),
  );
  orphanIds.forEach((spaceId) => completeSpaces.push({
    id: spaceId,
    name: spaceId === ROOT_MAP_SPACE_ID ? "地表" : "地图空间",
    kind: spaceId === ROOT_MAP_SPACE_ID ? "surface" : "special",
    depth: 0,
    createdAt: 0,
  }));

  const layouts = new Map<string, SpaceLayout>();
  worldLayers(completeSpaces).forEach((space) => {
    const spaceTiles = visibleTiles.filter(
      (tile) => (tile.mapSpaceId || ROOT_MAP_SPACE_ID) === space.id,
    );
    if (!spaceTiles.length) return;
    const xs = spaceTiles.map((tile) => tile.gridX + (tile.creatorLayout?.offsetX || 0));
    const ys = spaceTiles.map((tile) => tile.gridY + (tile.creatorLayout?.offsetY || 0));
    const minGridX = Math.min(...xs);
    const minGridY = Math.min(...ys);
    const columns = Math.max(...xs) - minGridX + 1;
    const rows = Math.max(...ys) - minGridY + 1;
    const overlap = getIllustratedMapOverlapRatio(spaceTiles);
    const tileSize = !compact && space.kind === "interior" ? TILE_UNIT * 0.62 : TILE_UNIT;
    const tileStep = tileSize * (1 - overlap);
    layouts.set(space.id, {
      space,
      tiles: spaceTiles,
      minGridX,
      minGridY,
      width: (columns - 1) * tileStep + tileSize,
      depth: (rows - 1) * tileStep + tileSize,
      tileSize,
      tileStep,
      tileOverlap: tileSize - tileStep,
      position: new THREE.Vector3(),
    });
  });

  const childrenByParent = new Map<string, SpaceLayout[]>();
  const roots: SpaceLayout[] = [];
  layouts.forEach((layout) => {
    const parentId = layout.space.parentSpaceId;
    if (parentId && layouts.has(parentId)) {
      const children = childrenByParent.get(parentId) || [];
      children.push(layout);
      childrenByParent.set(parentId, children);
    } else {
      roots.push(layout);
    }
  });
  roots.sort((left, right) => Number(right.space.kind === "surface") - Number(left.space.kind === "surface") || Number(left.space.createdAt || 0) - Number(right.space.createdAt || 0));
  roots.forEach((root, index) => root.position.set(index * (root.width + 4.5), 0, 0));

  const placeChildren = (parent: SpaceLayout) => {
    const children = (childrenByParent.get(parent.space.id) || [])
      .slice()
      .sort((left, right) => left.space.createdAt - right.space.createdAt);
    const kindCounts = new Map<MapSpaceKind, number>();
    const placedChildren: SpaceLayout[] = [];
    children.forEach((child) => {
      const kindIndex = kindCounts.get(child.space.kind) || 0;
      kindCounts.set(child.space.kind, kindIndex + 1);
      const portal = mapPortals.find(
        (candidate) => candidate.parentSpaceId === parent.space.id && candidate.childSpaceId === child.space.id,
      );
      const portalAnchor = portal
        ? getSceneMarkerLocalPosition(parent, portal.sourceSceneId)
        : null;
      const childParentRegionId = planningRegions.find(
        (region) => (region.mapSpaceId || ROOT_MAP_SPACE_ID) === child.space.id && region.parentRegionId,
      )?.parentRegionId;
      const regionAnchor = childParentRegionId
        ? getRegionLocalPosition(parent, childParentRegionId)
        : null;
      const direction = (portalAnchor || regionAnchor)?.clone().setY(0)
        || getFallbackChildDirection(child.space.kind, kindIndex);
      if (direction.lengthSq() < 0.16) direction.copy(getFallbackChildDirection(child.space.kind, kindIndex));
      direction.normalize();
      if (!compact && (child.space.kind === "interior" || child.space.kind === "special")) {
        const side = new THREE.Vector3(Math.cos(INITIAL_THETA), 0, -Math.sin(INITIAL_THETA));
        // Attached spaces stay beside their owning layer, not visually above or below it.
        direction.copy(side.multiplyScalar(direction.dot(side) >= 0 ? 1 : -1));
      }
      const tangent = new THREE.Vector3(-direction.z, 0, direction.x);
      const parentReach = Math.abs(direction.x) * parent.width / 2 + Math.abs(direction.z) * parent.depth / 2;
      const childReach = Math.abs(direction.x) * child.width / 2 + Math.abs(direction.z) * child.depth / 2;
      const delta = (child.space.layer ?? 0) - (parent.space.layer ?? 0);
      const vertical = delta !== 0;
      const basePosition = parent.position.clone();
      if (vertical) {
        // Keep vertical spaces over their parent footprint, opened slightly toward the viewer.
        const targetAnchor = portal ? getSceneMarkerLocalPosition(child, portal.targetSceneId) : null;
        const anchor = (portalAnchor || regionAnchor || new THREE.Vector3()).clone().sub(targetAnchor || new THREE.Vector3());
        basePosition.x += THREE.MathUtils.clamp(anchor.x, -parent.width * 0.3, parent.width * 0.3);
        basePosition.z += THREE.MathUtils.clamp(anchor.z, -parent.depth * 0.25, parent.depth * 0.25)
          + (child.space.kind === "upper" ? -0.65 : parent.depth * 0.32);
        basePosition.y += delta * LAYER_GAP;
      } else if (!compact && child.space.kind === "interior") {
        // Hang miniature interior cutaway beneath its parent building footprint, peeking slightly forward.
        const targetAnchor = portal ? getSceneMarkerLocalPosition(child, portal.targetSceneId) : null;
        const anchor = (portalAnchor || regionAnchor || new THREE.Vector3()).clone().sub(targetAnchor || new THREE.Vector3());
        basePosition.x += THREE.MathUtils.clamp(anchor.x, -parent.width * 0.44, parent.width * 0.44);
        basePosition.z += THREE.MathUtils.clamp(anchor.z, -parent.depth * 0.44, parent.depth * 0.44) + 0.68;
        basePosition.y = parent.position.y - LAYER_GAP * 0.42;
      } else {
        basePosition.addScaledVector(direction, parentReach + childReach + 0.4);
        // Ownership and portals do not imply a change in altitude.
        basePosition.y = parent.position.y;
      }
      child.position.copy(basePosition);
      let collisionIndex = 0;
      while (placedChildren.some((placed) => layoutsOverlap(child, placed)) && collisionIndex < 6) {
        collisionIndex += 1;
        const side = collisionIndex % 2 ? 1 : -1;
        const distance = Math.ceil(collisionIndex / 2) * (Math.max(1.4, child.depth * 0.55));
        child.position.copy(basePosition).addScaledVector(tangent, side * distance);
        child.position.y = basePosition.y;
      }
      placedChildren.push(child);
      placeChildren(child);
    });
  };
  roots.forEach(placeChildren);
  return Array.from(layouts.values());
}

function makeLayoutSignature(
  mapSpaces: LayeredMapSpace[],
  mapPortals: MapPortal[],
  tiles: LayeredMapTile[],
  planningRegions: ScenarioMapRegion[],
) {
  return [
    ...mapSpaces.map((space) => `${space.id}:${space.name}:${space.parentSpaceId || ""}:${space.kind}:${space.layer}:${space.layerName}:${space.depth}`),
    ...mapPortals.map((portal) => JSON.stringify(portal)),
    ...tiles.map((tile) => `${tile.id}:${tile.mapSpaceId || ROOT_MAP_SPACE_ID}:${tile.gridX}:${tile.gridY}:${JSON.stringify(tile.creatorLayout)}:${tile.name}:${tile.displayImageUrl || tile.imageUrl || "placeholder"}:${JSON.stringify(tile.depth || null)}:${JSON.stringify(tile.markers)}`),
    ...planningRegions.map((region) => `${region.id}:${region.parentRegionId || ""}:${(region.parentRegionIds || []).join(",")}:${(region.connectedRegionIds || []).join(",")}`),
  ].join("|");
}

const COLLECT_MAP_DIAGNOSTICS = import.meta.env.DEV && typeof window !== "undefined" && new URLSearchParams(window.location.search).get("mapDiagnostics") === "1";

export function LayeredIllustratedMapView({
  travel,
  connections,
  searchCharacters = EMPTY_SEARCH_CHARACTERS,
  liveWorldEvents = EMPTY_LIVE_WORLD_EVENTS,
  eventPreview,
  mapSpaces,
  mapPortals = EMPTY_PORTALS,
  tiles = EMPTY_TILES,
  planningRegions = EMPTY_REGIONS,
  planningMode = false,
  activeMapSpaceId,
  currentMapSpaceId,
  currentSceneId,
  initialFocusRegionId,
  compact = false,
  disabled = false,
  worldTitle,
  worldTimeMinutes,
  chronicleDockMode = false,
  initialDetailSpaceId,
  forceDayNightOn = false,
  regionLightModes,
  creation,
  studio, studioScenes, studioActiveScene, onStudioScene,
  onRenameLayer,
  onSelectMapSpace,
  onSelectRegion,
  onEditRegion,
  onVisitScene,
}: LayeredIllustratedMapViewProps) {
  // Expensive canvas snapshots are for explicit browser regression tooling only.
  const rootRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dustCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dampedTargetRef = useRef<OrbitState | null>(null);
  const dampingFrameRef = useRef<number | null>(null);
  const { enabled: reliefEnabled } = useMapRelief();
  const travelMode = Boolean(travel);
  const travelRef = useRef(travel);
  travelRef.current = travel;
  const travelLayerRef = useRef<ReturnType<typeof createTravelMapLayer> | null>(null);
  const overviewTheta = travelMode ? 0 : INITIAL_THETA;
  const overviewPhi = travelMode ? 1.12 : INITIAL_PHI;
  const creationMode = Boolean(creation);
  const creationRef = useRef(creation);
  creationRef.current = creation;
  const studioMode = Boolean(studio);
  const suspended = Boolean(studio?.suspended);
  const sceneMapRedraw = useRef<(() => void) | null>(null);
  const studioSelectRef = useRef(onStudioScene);
  studioSelectRef.current = onStudioScene;
  const studioRef = useRef(studio);

  const pendingStudioResize = useRef<(() => void) | null>(null);
  const studioControllerRef = useRef<ReturnType<typeof createStudioMap3D> | null>(null);
  const creationControllerRef = useRef<ReturnType<typeof createWorldCreation3D> | null>(null);
  const creationOriginsRef = useRef(new Map<string, THREE.Vector3>());
  const creationViewRef = useRef<{ orbit: OrbitState; focusedSpaceId: string | null } | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const mapGroupRef = useRef<THREE.Group | null>(null);
  const sunMoonLightRef = useRef<THREE.DirectionalLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  // Shared by every lit tile: painting x shading(now) / shading(noon), see RULES G68.
  const relightUniformsRef = useRef(createMapRelightUniforms());
  const lowestSunlitLayerYRef = useRef<number>(0);
  const planeMeshesRef = useRef<THREE.Mesh[]>([]);
  const markerCalloutsBySpaceRef = useRef(new Map<string, MarkerCallout[]>());
  const regionLabelsBySpaceRef = useRef(new Map<string, THREE.Sprite[]>());
  const outlineBySpaceRef = useRef(new Map<string, THREE.LineSegments>());
  const labelBySpaceRef = useRef(new Map<string, THREE.Sprite>());
  const overviewLinksRef = useRef<Array<{
    root: THREE.Group;
    line: THREE.Line;
    fromSpaceId: string;
    toSpaceId: string;
    kind: MapSpaceKind | "region";
    fromRegionId?: string;
    toRegionId?: string;
  }>>([]);
  const overviewPreviewRef = useRef<string | null>(null);
  const renderRef = useRef<() => void>(() => {});
  const visualStateRef = useRef<(progress?: number) => void>(() => {});
  const orbitRef = useRef<OrbitState>({
    theta: overviewTheta,
    phi: overviewPhi,
    radius: 24,
    target: new THREE.Vector3(),
  });
  const overviewRef = useRef({ target: new THREE.Vector3(), radius: 24 });
  const raycasterRef = useRef(new THREE.Raycaster());
  const pointerRef = useRef(new THREE.Vector2());
  const dragRef = useRef<DragState | null>(null);
  const animationRef = useRef<number | null>(null);
  const persistViewStateTimerRef = useRef<number | null>(null);
  const focusedSpaceIdRef = useRef<string | null>(null);
  const visualTransitionRef = useRef<{
    fromSpaceId: string | null;
    toSpaceId: string | null;
    searchSceneId?: string;
  } | null>(null);
  const galleryRef = useRef<HTMLElement | null>(null);
  const selectedScenePanelRef = useRef<HTMLDivElement | null>(null);
  const [hoveredSpaceId, setHoveredSpaceId] = useState<string | null>(null);
  const [hoveredRegionId, setHoveredRegionId] = useState<string | null>(null);
  const [hoveredSceneId, setHoveredSceneId] = useState<string | null>(null);
  const [focusedSpaceId, setFocusedSpaceId] = useState<string | null>(null);
  const [detailMode, setDetailMode] = useState(false);
  const detailModeRef = useRef(false);
  const ensureAtlas = useRef<(() => void) | null>(null);
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);
  const [expandedLayers, setExpandedLayers] = useState<Record<number, boolean>>({});
  const spaceButtonMetaRef = useRef(
    new Map<string, {
      button: HTMLButtonElement;
      eventDot: HTMLSpanElement;
      hereDot: HTMLSpanElement;
      layer: number;
      spaceId: string;
    }>(),
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchTab, setSearchTab] = useState<"all" | "character" | "place">("all");
  const [showCharacterPins, setShowCharacterPins] = useState(() => readMapPreference("characterPins"));
  const [dayNightEnabled, setDayNightEnabled] = useState(() => readMapPreference("dayNight"));
  const [lightingPopoverOpen, setLightingPopoverOpen] = useState(false);
  const [previewMinutesOverride, setPreviewMinutesOverride] = useState<number | null>(null);
  const syncedWorldMinutes = Number.isFinite(worldTimeMinutes) ? Math.max(0, Number(worldTimeMinutes)) : 10 * 60;
  const effectiveDayNightEnabled = forceDayNightOn ? true : dayNightEnabled;
  const effectiveMapMinutes =
    !forceDayNightOn && previewMinutesOverride !== null ? previewMinutesOverride : syncedWorldMinutes;
  const mapDayNightState = useMemo(
    () => evaluateWorldDayNightLighting(effectiveMapMinutes),
    [effectiveMapMinutes],
  );
  const dayNightStateRef = useRef(mapDayNightState);
  dayNightStateRef.current = mapDayNightState;
  const dayNightEnabledRef = useRef(effectiveDayNightEnabled);
  dayNightEnabledRef.current = effectiveDayNightEnabled;
  useEffect(() => {
    if (forceDayNightOn) {
      setPreviewMinutesOverride(null);
    }
  }, [forceDayNightOn]);
  const regionLightModesRef = useRef(regionLightModes);
  regionLightModesRef.current = regionLightModes;
  const [pendingSearchPlaceId, setPendingSearchPlaceId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  studioRef.current = studio && !studio.enabled && selectedRegionId ? { ...studio, selectedRegionId } : studio;
  const [selectedSceneId, setSelectedSceneId] = useState<string | null>(null);
  const [failedSpatialSignature, setFailedSpatialSignature] = useState("");
  const [spatialCommand, setSpatialCommand] = useState({ id: 0, action: "" });
  const [spatialPhase, setSpatialPhase] = useState<"entering" | "detail" | "leaving">("entering");
  const [opening, setOpening] = useState(!compact);
  const openingRef = useRef(!compact);
  const spatialSpacesRef = useRef(new Set<string>());
  const [cameraMoving, setCameraMoving] = useState(false);
  const photoFrameRef = useRef<MapPhotoFrame | null>(null);
  const initialPhotoFrameRef = useRef<MapPhotoFrame | undefined>(undefined);
  const zoomGateRef = useRef({ locked: false, until: 0, lastWheel: -Infinity, needsWheelPause: false });
  const bridgeRef = useRef<THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null>(null);
  const returnOrbitRef = useRef<OrbitState | null>(null);
  const handoffTimerRef = useRef<number | null>(null);
  const handoffSequenceRef = useRef(0);
  const autoFocusRef = useRef(true);
  const restorePhotoViewRef = useRef(true);
  const spaceFocusActionRef = useRef<(id: string) => void>(() => {});
  const previousActiveMapSpaceIdRef = useRef(activeMapSpaceId);
  const renderTiles = useMemo<LayeredMapTile[]>(
    () => buildLayeredMapTiles(tiles, planningRegions, planningMode),
    [planningRegions, tiles, planningMode],
  );
  const showPlanningTopology = (planningMode || tiles.length === 0) && planningRegions.length > 0;
  const overviewConnectionSignature = useMemo(() => JSON.stringify([
    connections?.links, connections?.places.map((place) => [place.id, place.spaceId, place.regionId]),
  ]), [connections?.links, connections?.places]);
  const layoutSignature = useMemo(
    () => makeLayoutSignature(mapSpaces, mapPortals, renderTiles, planningRegions),
    [mapPortals, mapSpaces, planningRegions, renderTiles],
  );
  const layouts = useMemo(() => {
    const result = buildSpaceLayouts(mapSpaces, renderTiles, mapPortals, planningRegions, compact);
    if (creationMode) result.forEach(layout => {
      const origin = layout.position.clone().add(new THREE.Vector3(
        -layout.minGridX * layout.tileStep - layout.width / 2 + layout.tileSize / 2,
        0, -layout.minGridY * layout.tileStep - layout.depth / 2 + layout.tileSize / 2,
      ));
      const saved = creationOriginsRef.current.get(layout.space.id);
      // Bounds can change after a drop; keep the same world-space grid origin.
      if (saved) layout.position.add(saved.clone().sub(origin));
      else creationOriginsRef.current.set(layout.space.id, origin);
    });
    return result;
  }, [layoutSignature, compact, creationMode]);
  const layoutById = useMemo(
    () => new Map(layouts.map((layout) => [layout.space.id, layout])),
    [layouts],
  );
  const visibleTextureCount = layouts.reduce(
    (total, layout) => total + layout.tiles.filter((tile) => tile.displayImageUrl || tile.imageUrl).length,
    0,
  );
  const selectedSpaceId = focusedSpaceId || activeMapSpaceId || currentMapSpaceId || layouts[0]?.space.id || null;
  const planningRelationRows = useMemo(
    () => showPlanningTopology ? buildPlanningRegionRelations(planningRegions) : [],
    [planningRegions, showPlanningTopology],
  );
  const visiblePlanningRelations = planningRelationRows.filter(row => selectedRegionId
    ? row.from.id === selectedRegionId || row.to.id === selectedRegionId
    : !focusedSpaceId || [row.from, row.to].some(region => (region.mapSpaceId || ROOT_MAP_SPACE_ID) === focusedSpaceId));
  const spatialTiles = useMemo(() => renderTiles.filter((tile): tile is IllustratedRegionMapTile =>
    Boolean(tile.imageUrl) && !tile.hidden && (tile.mapSpaceId || ROOT_MAP_SPACE_ID) === focusedSpaceId), [renderTiles, focusedSpaceId]);
  const spatialSignature = useMemo(() => JSON.stringify(spatialTiles.map((tile) => [tile.imageUrl, tile.depth, tile.gridX, tile.gridY])), [spatialTiles]);
  const spatialSpaceIds = useMemo(() => new Set(layouts.filter((layout) => !creationMode && !compact && !studioMode
    && layout.tiles.every((tile) => tile.imageUrl && tile.depth?.sourceImageUrl === tile.imageUrl && !tile.creatorLayout)
    && JSON.stringify(layout.tiles.map((tile) => [tile.imageUrl, tile.depth, tile.gridX, tile.gridY])) !== failedSpatialSignature)
    .map((layout) => layout.space.id)), [compact, creationMode, studioMode, layouts, failedSpatialSignature]);
  spatialSpacesRef.current = spatialSpaceIds;
  const spatialActive = Boolean(focusedSpaceId && detailMode && spatialSpaceIds.has(focusedSpaceId));
  const finishOpening = () => { openingRef.current = false; setOpening(false); };
  const lockZoom = () => { zoomGateRef.current.locked = true; zoomGateRef.current.needsWheelPause = true; };
  const unlockZoom = () => { zoomGateRef.current.locked = false; zoomGateRef.current.until = performance.now() + 220; };
  const allowZoom = (input: MapZoomInput) => {
    const gate = zoomGateRef.current, now = performance.now();
    if (input === "wheel") {
      if (!gate.locked && now >= gate.until && now - gate.lastWheel > 180) gate.needsWheelPause = false;
      gate.lastWheel = now;
    }
    return !disabled && !openingRef.current && !gate.locked
      && (input === "button" || now >= gate.until && (input !== "wheel" || !gate.needsWheelPause));
  };
  const sendSpatialCommand = (action: string) => setSpatialCommand((previous) => ({ id: previous.id + 1, action }));
  const viewStateStorageKey = currentSceneId && !creationMode && !chronicleDockMode && !initialDetailSpaceId
    ? `${VIEW_STATE_STORAGE_PREFIX}${currentSceneId}`
    : null;

  useEffect(() => {
    focusedSpaceIdRef.current = focusedSpaceId;
  }, [focusedSpaceId]);

  useEffect(() => {
    detailModeRef.current = detailMode;
  }, [detailMode]);

  const schedulePersistViewState = () => {
    if (!viewStateStorageKey || typeof window === "undefined") return;
    if (persistViewStateTimerRef.current !== null) return;
    persistViewStateTimerRef.current = window.setTimeout(() => {
      persistViewStateTimerRef.current = null;
      const orbit = orbitRef.current;
      try {
        window.sessionStorage.setItem(viewStateStorageKey, JSON.stringify({
          overviewVersion: OVERVIEW_LAYOUT_VERSION,
          theta: orbit.theta,
          phi: orbit.phi,
          radius: orbit.radius,
          target: [orbit.target.x, orbit.target.y, orbit.target.z],
          focusedSpaceId: focusedSpaceIdRef.current,
        }));
      } catch {
        // Storage can be unavailable in private browsing; the map remains usable.
      }
    }, 120);
  };

  const applyMapVisualState = (transitionProgress?: number) => {
    const transition = visualTransitionRef.current;
    const progress = transition ? Math.max(0, Math.min(1, transitionProgress ?? 1)) : 1;
    const fromSpaceId = transition?.fromSpaceId ?? null;
    const visibleSpaceId = compact ? selectedSpaceId : focusedSpaceIdRef.current;
    const toSpaceId = transition?.toSpaceId ?? visibleSpaceId;
    overviewPreviewRef.current = hoveredSpaceId;
    const focusedTargetId = transition?.toSpaceId ?? visibleSpaceId;
    const isObliqueLayerFocus = Boolean(!compact && !creationMode && !planningMode && !travelMode && focusedTargetId && !detailModeRef.current);
    const purePlayerView = !creationMode && !planningMode && !travelMode && !compact;
    const floatingReliefMaterials = purePlayerView || (studioMode && !studioRef.current?.enabled);
    const overviewWeight = transition
      ? toSpaceId ? 1 - progress : progress
      : visibleSpaceId ? 0 : 1;
    const weightForSpace = (spaceId: string) => {
      if (!transition) {
        if (!visibleSpaceId) return 1;
        if (spaceId === visibleSpaceId) return 1;
        return isObliqueLayerFocus ? 0.16 : 0;
      }
      if (fromSpaceId === toSpaceId) {
        if (spaceId === toSpaceId) return 1;
        return isObliqueLayerFocus ? 0.16 : 0;
      }
      if (spaceId === fromSpaceId) return 1 - progress;
      if (spaceId === toSpaceId) return progress;
      return isObliqueLayerFocus ? 0.16 : 0;
    };

    // Player overview (ALL layers) shows only layer names; region and scene names appear after entering a layer.
    const overviewHidesMapLabels = purePlayerView && !toSpaceId;
    const overviewHoverActive = Boolean(
      hoveredSpaceId && !focusedSpaceIdRef.current && !transition && purePlayerView && !studioMode,
    );
    const isSpaceInOverviewHover = (spaceId: string) => Boolean(
      hoveredSpaceId && (
        spaceId === hoveredSpaceId ||
        layoutById.get(spaceId)?.space.parentSpaceId === hoveredSpaceId
      ),
    );

    markerCalloutsBySpaceRef.current.forEach((callouts, spaceId) => {
      const spaceWeight = compact
        ? (spaceId === selectedSpaceId ? 1 : 0)
        : weightForSpace(spaceId);
      callouts.forEach((callout) => {
        const isCurrent = Boolean(currentSceneId) && callout.sceneId === currentSceneId;
        const isHovered = Boolean(hoveredSceneId) && callout.sceneId === hoveredSceneId;
        const isRegionHovered = Boolean(hoveredRegionId) && callout.regionId === hoveredRegionId;
        const isRegionSelected = Boolean(selectedRegionId) && callout.regionId === selectedRegionId;
        const isSelected = Boolean(selectedSceneId) && callout.sceneId === selectedSceneId;
        const anchorColor = isCurrent ? 0xf3c969 : isSelected || isHovered || isRegionSelected ? 0xf4ffff : 0xd7e2df;
        const labelColor = isCurrent ? 0xf4d178 : isSelected || isHovered || isRegionSelected ? 0xffffff : 0xe1e8e6;
        const isFocusedSpace = Boolean(toSpaceId && spaceId === toSpaceId);
        const showOverviewPlayerBeacon = overviewHidesMapLabels && isCurrent;
        const visible = (!overviewHidesMapLabels && spaceWeight > 0.02 && (!toSpaceId || isFocusedSpace)) || showOverviewPlayerBeacon;
        callout.root.visible = visible && !studioMode;
        callout.labelSprite.visible = !overviewHidesMapLabels && visible && !isSelected && (isCurrent || isRegionHovered || isRegionSelected);
        if (callout.labelSprite.visible && !spatialSpacesRef.current.has(spaceId)) prepareMarkerLabel(callout);
        const disableDepth = !toSpaceId ? isCurrent : true;
        callout.anchorMaterial.depthTest = !disableDepth;
        callout.anchorRingMaterial.depthTest = !disableDepth;
        callout.labelMaterial.depthTest = !toSpaceId;
        callout.root.scale.setScalar(isCurrent ? (overviewHidesMapLabels ? 1.65 : 1.15) : isSelected || isHovered || isRegionSelected ? 1.06 : 1);
        callout.anchorMaterial.color.setHex(anchorColor);
        callout.anchorRingMaterial.color.setHex(isCurrent ? 0xf7dda0 : isSelected || isHovered || isRegionSelected ? 0xbfe7e5 : 0x10191a);
        callout.labelMaterial.color.setHex(labelColor);
        const effectiveWeight = showOverviewPlayerBeacon ? 1 : spaceWeight;
        callout.anchorMaterial.opacity = (isCurrent || isSelected || isHovered || isRegionSelected ? 1 : 0.78) * effectiveWeight;
        callout.anchorRingMaterial.opacity = (isCurrent || isSelected || isHovered || isRegionSelected ? 0.96 : 0.86) * effectiveWeight;
        callout.labelMaterial.opacity = (isCurrent || isSelected || isHovered || isRegionSelected ? 1 : isRegionHovered ? 0.92 : 0.84) * effectiveWeight;
      });
    });
    regionLabelsBySpaceRef.current.forEach((labels, spaceId) => {
      const spaceWeight = compact
        ? (spaceId === selectedSpaceId ? 1 : 0)
        : weightForSpace(spaceId);
      const isFocusedSpace = Boolean(toSpaceId && spaceId === toSpaceId);
      labels.forEach((label) => {
        const labelRegionId = String(label.userData.regionId || "");
        const material = label.material as THREE.SpriteMaterial;
        label.visible = !travelMode && !overviewHidesMapLabels && spaceWeight > 0.02 && (!toSpaceId || isFocusedSpace) && (showPlanningTopology || !selectedRegionId || labelRegionId === selectedRegionId);
        material.depthTest = !toSpaceId;
        material.opacity = spaceWeight;
      });
    });
    outlineBySpaceRef.current.forEach((outline, spaceId) => {
      const spaceWeight = compact
        ? (spaceId === selectedSpaceId ? 1 : 0)
        : weightForSpace(spaceId);
      outline.visible = overviewWeight > 0.02 || spaceWeight > 0.02;
      const material = outline.material as THREE.LineBasicMaterial;
      if (overviewHoverActive) {
        const isHl = isSpaceInOverviewHover(spaceId);
        material.color.setHex(
          isHl
            ? 0xf5d88f
            : spaceId === currentMapSpaceId
              ? 0xe6c87e
              : spaceKindColors[layoutById.get(spaceId)!.space.kind],
        );
        material.opacity = (isHl ? 0.98 : 0.08) * Math.max(overviewWeight, spaceWeight);
      } else {
        material.color.setHex(spaceId === currentMapSpaceId ? 0xe6c87e : spaceKindColors[layoutById.get(spaceId)!.space.kind]);
        material.opacity = (spaceId === hoveredSpaceId ? 0.95 : spaceId === currentMapSpaceId ? 0.58 : 0.28)
          * Math.max(overviewWeight, spaceWeight);
      }
    });
    const dayNightActive = Boolean(dayNightEnabledRef.current && floatingReliefMaterials && !compact && !travelMode && !creationMode);
    const renderer = rendererRef.current;
    if (renderer) {
      // No global tone mapping: lit tiles grade themselves relative to noon, fixed-light tiles stay as painted.
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.toneMappingExposure = 1.0;
    }
    const sunMoonLight = sunMoonLightRef.current;
    const hemiLight = hemiLightRef.current;
    if (sunMoonLight && hemiLight) {
      const light = dayNightStateRef.current;
      const shadowLayerY = toSpaceId ? layoutById.get(toSpaceId)?.position.y : undefined;
      positionTerrainSun(sunMoonLight, light.lightDir, shadowLayerY ?? lowestSunlitLayerYRef.current);
      sunMoonLight.color.copy(light.dirColor);
      sunMoonLight.intensity = dayNightActive ? light.dirIntensity : 0;
      sunMoonLight.castShadow = dayNightActive && reliefEnabled;
      sunMoonLight.shadow.intensity = dayNightActive ? light.shadowIntensity : 0;
      hemiLight.color.copy(light.skyColor);
      hemiLight.groundColor.copy(light.groundColor);
      hemiLight.intensity = dayNightActive ? light.hemiIntensity : 0;
      updateMapRelightUniforms(relightUniformsRef.current, light, dayNightActive, "world");
    }
    planeMeshesRef.current.forEach((plane) => {
      const spaceId = String(plane.userData.mapSpaceId || "");
      const litMat = plane.userData.litMaterial as THREE.MeshLambertMaterial | undefined;
      const unlitMat = plane.userData.unlitMaterial as THREE.MeshBasicMaterial | undefined;
      const tileLightMode = (plane.userData.tileLightMode as MapTileLightMode | undefined) || "world";
      const useWorldLight = Boolean(dayNightActive && litMat && litMat.map && tileLightMode === "world");
      if (litMat && unlitMat) {
        const targetMat = useWorldLight ? litMat : unlitMat;
        if (plane.material !== targetMat) plane.material = targetMat;
      }
      const material = plane.material as THREE.MeshBasicMaterial | THREE.MeshLambertMaterial;
      // The creator studio colors its own tiles by link state (studioMap3D).
      if (showPlanningTopology && !material.map && !studioMode) {
        material.color.setHex(plane.userData.regionId === selectedRegionId ? 0x9de0c5 : 0xdce2e3);
      }
      const weight = compact ? spaceId === selectedSpaceId ? 1 : 0.72
        : Math.max(overviewWeight, weightForSpace(spaceId));
      const baseTileOpacity = (!floatingReliefMaterials || Boolean(material.map))
        ? 1
        : (studioMode && !plane.userData.hasImage ? 0.92 : 0.14);
      const regionWeight = studioMode && !studioRef.current?.enabled && selectedRegionId && plane.userData.regionId !== selectedRegionId ? 0.62 : 1;
      const hoverHighlighted = overviewHoverActive ? isSpaceInOverviewHover(spaceId) : true;
      const hoverOpacityMul = overviewHoverActive
        ? (hoverHighlighted ? 1 : 0.68)
        : (hoveredSpaceId && spaceId !== hoveredSpaceId ? 0.88 : 1);
      const nextOpacity = baseTileOpacity * regionWeight * weight * hoverOpacityMul;
      const nextDepthWrite = floatingReliefMaterials ? Boolean(material.map && weight > 0.5) : false;
      const tileTintHex = overviewHoverActive && !hoverHighlighted ? 0x4b505b : 0xffffff;
      if (material.map) {
        material.color.setHex(tileTintHex);
      }
      material.opacity = nextOpacity;
      material.depthWrite = nextDepthWrite;
      if (litMat) {
        if (litMat.map) litMat.color.setHex(tileTintHex);
        litMat.opacity = nextOpacity;
        litMat.depthWrite = nextDepthWrite;
      }
      if (unlitMat) {
        if (unlitMat.map) unlitMat.color.setHex(tileTintHex);
        unlitMat.opacity = nextOpacity;
        unlitMat.depthWrite = nextDepthWrite;
      }
      plane.visible = weight > 0.01;
      // Never allow cross-layer slab shadows: in overview, only the lowest sunlit layer casts
      // gentle intra-layer terrain shadows; when focusing one layer, only that layer casts shadows.
      const tileLayerY = Number(plane.userData.layerY ?? 0);
      const allowIntraLayerShadow = reliefEnabled && useWorldLight && weight > 0.5 && (
        toSpaceId
          ? spaceId === toSpaceId
          : Math.abs(tileLayerY - lowestSunlitLayerYRef.current) < 0.08
      );
      plane.castShadow = allowIntraLayerShadow;
      plane.receiveShadow = allowIntraLayerShadow;
      plane.children.forEach(child => {
        if (!child.userData.reliefSkirt) return;
        child.visible = plane.visible;
        const skirtLit = child.userData.litMaterial as THREE.MeshLambertMaterial | undefined;
        const skirtUnlit = child.userData.unlitMaterial as THREE.MeshBasicMaterial | undefined;
        if (skirtLit && skirtUnlit) {
          const nextSkirtMat = useWorldLight ? skirtLit : skirtUnlit;
          if ((child as THREE.Mesh).material !== nextSkirtMat) (child as THREE.Mesh).material = nextSkirtMat;
          skirtLit.color.setHex(tileTintHex);
          skirtLit.opacity = nextOpacity;
          skirtLit.depthWrite = weight > 0.5;
          skirtUnlit.color.setHex(tileTintHex);
          skirtUnlit.opacity = nextOpacity;
          skirtUnlit.depthWrite = weight > 0.5;
        } else {
          const side = (child as THREE.Mesh).material as THREE.Material & {
            opacity: number;
            depthWrite: boolean;
            vertexColors?: boolean;
            color?: THREE.Color;
          };
          if (side.vertexColors && side.color) side.color.setHex(tileTintHex);
          side.opacity = nextOpacity;
          side.depthWrite = weight > 0.5;
        }
        (child as THREE.Mesh).receiveShadow = allowIntraLayerShadow;
      });
    });
    mapGroupRef.current?.children.forEach((object) => {
      if (object.userData.planningLink) {
        const { fromSpaceId, toSpaceId } = object.userData;
        const weight = Math.max(overviewWeight, fromSpaceId === toSpaceId ? weightForSpace(fromSpaceId) : 0);
        object.visible = weight > 0.01;
        const related = !selectedRegionId || object.userData.fromRegionId === selectedRegionId
          || object.userData.toRegionId === selectedRegionId;
        ((object as THREE.Line).material as THREE.LineBasicMaterial).opacity = (related ? 1 : 0.22) * weight;
        return;
      }
      if (!object.userData.foundation) return;
      const weight = compact ? 1 : Math.max(overviewWeight, weightForSpace(object.userData.mapSpaceId));
      const material = (object as THREE.Mesh).material as THREE.MeshStandardMaterial;
      material.opacity = weight;
      material.depthWrite = weight > 0.5;
      object.visible = weight > 0.01;
    });
    overviewLinksRef.current.forEach((link) => {
      const related = hoveredSpaceId === link.fromSpaceId || hoveredSpaceId === link.toSpaceId;
      const regionRelated = !hoveredRegionId || link.fromRegionId === hoveredRegionId || link.toRegionId === hoveredRegionId;
      const opacity = link.kind === "region"
        ? related ? regionRelated ? 0.82 : 0.16 : 0.12
        : hoveredSpaceId ? related ? 0.86 : 0.06 : link.kind === "interior" ? 0.42 : 0.24;
      const focusedLinkWeight = showPlanningTopology && link.kind === "region" && link.fromSpaceId === link.toSpaceId
        ? weightForSpace(link.fromSpaceId) : 0;
      link.root.visible = Math.max(overviewWeight, focusedLinkWeight) > 0.01;
      link.root.traverse((object) => {
        const material = (object as THREE.Mesh).material as THREE.Material | undefined;
        if (material) material.opacity = Math.max(opacity * overviewWeight, focusedLinkWeight * (regionRelated ? 0.72 : 0.22));
      });
      link.root.userData.active = related && (link.kind !== "region" || regionRelated);
    });
    // The caller renders once after both materials and camera have settled.
  };
  visualStateRef.current = applyMapVisualState;
  const selectedSceneMarker = useMemo(() => {
    if (!selectedSceneId) return null;
    for (const layout of layouts) {
      for (const tile of layout.tiles) {
        const marker = tile.markers.find((candidate) => candidate.sceneId === selectedSceneId);
        if (marker) return { marker, mapSpaceId: layout.space.id };
      }
    }
    return null;
  }, [layouts, selectedSceneId]);

  const updateSelectedScenePanelPosition = (camera: THREE.PerspectiveCamera, controls: ReliefBox[]) => {
    const panel = selectedScenePanelRef.current;
    const container = containerRef.current;
    if (!container) return;
    const gallery = galleryRef.current?.getBoundingClientRect();
    if (gallery?.width && gallery.height) {
      const bounds = container.getBoundingClientRect();
      controls.push({ left: gallery.left - bounds.left, top: gallery.top - bounds.top,
        right: gallery.right - bounds.left, bottom: gallery.bottom - bounds.top });
    }
    if (!panel || !selectedSceneMarker) return;
    const layout = layoutById.get(selectedSceneMarker.mapSpaceId);
    if (!layout || focusedSpaceId !== selectedSceneMarker.mapSpaceId) {
      panel.style.visibility = "hidden";
      return;
    }
    // A search flight ends with the marker at the optical center. Keep the
    // Enter target there from the first frame so it cannot slide out from
    // under the pointer. Manual panning still tracks the actual marker.
    const sceneId = selectedSceneMarker.marker.sceneId;
    const projected = sceneId && visualTransitionRef.current?.searchSceneId === sceneId
      ? { x: 0, y: 0, z: 0 } : getSceneMarkerPosition(layout, sceneId).project(camera);
    const width = container.clientWidth;
    const height = container.clientHeight;
    const x = (projected.x * 0.5 + 0.5) * width;
    const y = (-projected.y * 0.5 + 0.5) * height;
    const panelWidth = panel.offsetWidth;
    const panelHeight = panel.offsetHeight;
    const minLeftEdge = controls.length ? Math.max(8, controls[0].right + 12) : 8;
    const minCenterX = Math.min(width - panelWidth / 2 - 8, minLeftEdge + panelWidth / 2);
    const clampedX = Math.max(minCenterX, Math.min(width - panelWidth / 2 - 8, x));
    const clampedY = Math.max(panelHeight + 18, Math.min(height - 8, y));
    panel.style.left = `${clampedX}px`;
    panel.style.top = `${clampedY}px`;
    const visible = projected.z >= -1 && projected.z <= 1;
    panel.style.visibility = visible ? "visible" : "hidden";
    // Match the selection card's translate(-50%, calc(-100% - 10px)).
    if (visible) controls.push({ left: clampedX - panelWidth / 2, right: clampedX + panelWidth / 2,
      top: clampedY - panelHeight - 10, bottom: clampedY - 10 });
  };

  // Camera animation continues across renders. Follow the selection that is
  // mounted now, including a new search result selected mid-flight.
  const positionPanelRef = useRef(updateSelectedScenePanelPosition);
  positionPanelRef.current = updateSelectedScenePanelPosition;

  const updateMarkerLabelPositions = (camera: THREE.PerspectiveCamera) => {
    camera.updateMatrixWorld();
    const screenUp = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    screenUp.y = 0;
    if (screenUp.lengthSq() < 0.0001) screenUp.set(0, 0, -1);
    else screenUp.normalize();
    markerCalloutsBySpaceRef.current.forEach((callouts) => {
      callouts.forEach((callout) => {
        callout.labelSprite.position.set(screenUp.x * 0.14, 0.15, screenUp.z * 0.14);
      });
    });
    if (showPlanningTopology) regionLabelsBySpaceRef.current.forEach(labels => labels.forEach(label => {
      const texture = label.material.map;
      if (!texture) return;
      const unitsPerPixel = 2 * camera.position.distanceTo(label.position)
        * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.max(1, containerRef.current?.clientHeight || 1);
      const width = Math.min(label.userData.maxLabelWidth, texture.image.width / 36 * 16 * unitsPerPixel);
      label.scale.set(width, width * texture.image.height / texture.image.width, 1);
    }));
  };

  const updateCamera = () => {
    const camera = cameraRef.current;
    if (!camera) return;
    const orbit = orbitRef.current;
    const horizontal = Math.cos(orbit.phi) * orbit.radius;
    camera.position.set(
      orbit.target.x + Math.sin(orbit.theta) * horizontal,
      orbit.target.y + Math.sin(orbit.phi) * orbit.radius,
      orbit.target.z + Math.cos(orbit.theta) * horizontal,
    );
    camera.lookAt(orbit.target);
    updateMarkerLabelPositions(camera);
    schedulePersistViewState();
    renderRef.current();
  };

  const stopDamping = () => {
    if (dampingFrameRef.current !== null) {
      cancelAnimationFrame(dampingFrameRef.current);
      dampingFrameRef.current = null;
    }
    dampedTargetRef.current = null;
  };

  const ensureDampingLoop = () => {
    if (dampingFrameRef.current !== null) return;
    let lastTime = performance.now();
    const step = (now: number) => {
      const target = dampedTargetRef.current;
      if (!target) {
        dampingFrameRef.current = null;
        return;
      }
      sampleDisplayFrame(now);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
      lastTime = now;
      const alpha = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
        ? 1
        : 1 - Math.exp(-dt * 11.5);
      const orbit = orbitRef.current;
      orbit.theta += (target.theta - orbit.theta) * alpha;
      orbit.phi += (target.phi - orbit.phi) * alpha;
      orbit.radius += (target.radius - orbit.radius) * alpha;
      orbit.target.lerp(target.target, alpha);
      updateCamera();
      releaseFocusIfCameraDrifted();
      const remaining =
        Math.abs(target.theta - orbit.theta)
        + Math.abs(target.phi - orbit.phi)
        + Math.abs(target.radius - orbit.radius) * 0.05
        + orbit.target.distanceTo(target.target) * 0.1;
      if (remaining < 0.0005) {
        orbit.theta = target.theta;
        orbit.phi = target.phi;
        orbit.radius = target.radius;
        orbit.target.copy(target.target);
        updateCamera();
        dampedTargetRef.current = null;
        dampingFrameRef.current = null;
        return;
      }
      dampingFrameRef.current = requestAnimationFrame(step);
    };
    dampingFrameRef.current = requestAnimationFrame(step);
  };

  const getDampedTarget = (): OrbitState => {
    if (!dampedTargetRef.current) {
      const orbit = orbitRef.current;
      dampedTargetRef.current = {
        theta: orbit.theta,
        phi: orbit.phi,
        radius: orbit.radius,
        target: orbit.target.clone(),
      };
    }
    return dampedTargetRef.current;
  };

  const animateCamera = (
    next: OrbitState,
    visualTransition?: { fromSpaceId: string | null; toSpaceId: string | null; searchSceneId?: string },
    onComplete?: () => void,
  ) => {
    stopDamping();
    if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
    setCameraMoving(true);
    visualTransitionRef.current = visualTransition || null;
    const start = performance.now();
    const from = {
      theta: orbitRef.current.theta,
      phi: orbitRef.current.phi,
      radius: orbitRef.current.radius,
      target: orbitRef.current.target.clone(),
    };
    const tick = (time: number) => {
      sampleDisplayFrame(time);
      const raw = studioRef.current?.suspended || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : Math.min(1, (time - start) / FOCUS_TRANSITION_MS);
      const progress = 1 - Math.pow(1 - raw, 3);
      orbitRef.current.theta = THREE.MathUtils.lerp(from.theta, next.theta, progress);
      orbitRef.current.phi = THREE.MathUtils.lerp(from.phi, next.phi, progress);
      orbitRef.current.radius = THREE.MathUtils.lerp(from.radius, next.radius, progress);
      orbitRef.current.target.lerpVectors(from.target, next.target, progress);
      visualStateRef.current(progress);
      updateCamera();
      if (raw < 1) animationRef.current = requestAnimationFrame(tick);
      else {
        animationRef.current = null;
        setCameraMoving(false);
        visualTransitionRef.current = null;
        visualStateRef.current(1);
        renderRef.current();
        onComplete?.();
      }
    };
    animationRef.current = requestAnimationFrame(tick);
  };

  const clearBridge = () => {
    const bridge = bridgeRef.current;
    if (bridge) { bridge.removeFromParent(); disposeObject3D(bridge); bridgeRef.current = null; }
    if (mapGroupRef.current) mapGroupRef.current.visible = true;
    mapGroupRef.current?.children.forEach((child) => {
      if (child.userData.bridgeVisible !== undefined) {
        child.visible = child.userData.bridgeVisible; delete child.userData.bridgeVisible;
      }
    });
  };
  const photoOrbit = (spaceId: string, frame: MapPhotoFrame): OrbitState => {
    const layout = layoutById.get(spaceId)!;
    const scale = layout.width / 10;
    return {
      theta: 0, phi: Math.PI / 2 - 0.000001,
      radius: frame.visibleHeight * scale / (2 * Math.tan(THREE.MathUtils.degToRad(cameraRef.current!.fov / 2))),
      target: layout.position.clone().add(new THREE.Vector3(frame.x * scale, 0.04, -frame.y * scale)),
    };
  };
  const photoReady = (spaceId: string, frame: MapPhotoFrame, images: MapPhotoImages) => {
    if (focusedSpaceIdRef.current !== spaceId || !sceneRef.current) return;
    const sequence = ++handoffSequenceRef.current;
    if (handoffTimerRef.current !== null) window.clearTimeout(handoffTimerRef.current);
    clearBridge();
    const texture = (image: MapPhotoImage, color: boolean) => {
      const result = mapTransitionTexture(image);
      if (color) result.colorSpace = THREE.SRGBColorSpace;
      return result;
    };
    const layout = layoutById.get(spaceId)!;
    const bridge = new THREE.Mesh(new THREE.PlaneGeometry(layout.width, layout.depth), new THREE.MeshBasicMaterial({
      map: texture(images.color, true), alphaMap: texture(images.mask, false), alphaTest: 0.4, side: THREE.DoubleSide,
    }));
    bridge.rotation.x = -Math.PI / 2; bridge.position.copy(layout.position).y += 0.04;
    bridgeRef.current = bridge; sceneRef.current.add(bridge);
    photoFrameRef.current = frame; setSpatialPhase("entering");
    const finish = () => {
      if (sequence === handoffSequenceRef.current) {
        orbitRef.current = photoOrbit(spaceId, photoFrameRef.current || frame);
        if (mapGroupRef.current) mapGroupRef.current.visible = false;
        updateCamera();
        setSpatialPhase("detail");
        finishOpening();
        unlockZoom();
      }
    };
    if (openingRef.current) {
      if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
      animationRef.current = null; visualTransitionRef.current = null; setCameraMoving(false);
      finish();
    } else animateCamera(photoOrbit(spaceId, frame), { fromSpaceId: null, toSpaceId: spaceId }, finish);
  };

  const getSpaceFitRadius = (layout: SpaceLayout) => {
    const camera = cameraRef.current;
    const verticalFov = THREE.MathUtils.degToRad(camera?.fov || 38);
    const fitHeight = layout.depth / Math.max(0.01, 2 * Math.tan(verticalFov / 2));
    const fitWidth = layout.width / Math.max(
      0.01,
      2 * Math.tan(verticalFov / 2) * Math.max(0.45, camera?.aspect || 1),
    );
    return Math.max(4.4, Math.max(fitHeight, fitWidth) * 1.12);
  };

  const releaseFocusIfCameraDrifted = () => {
    if (creationMode || (studioMode && selectedRegionId)) return;
    if (!focusedSpaceId) return;
    const layout = layoutById.get(focusedSpaceId);
    if (!layout) return;
    const orbit = orbitRef.current;
    const thetaDelta = Math.abs(Math.atan2(
      Math.sin(orbit.theta - SPACE_FOCUS_THETA),
      Math.cos(orbit.theta - SPACE_FOCUS_THETA),
    ));
    const phiDelta = Math.abs(orbit.phi - SPACE_FOCUS_PHI);
    const zoomedOut = orbit.radius > getSpaceFitRadius(layout) * SPACE_FOCUS_RELEASE_RADIUS_RATIO;
    if (!zoomedOut && thetaDelta <= SPACE_FOCUS_RELEASE_THETA && phiDelta <= SPACE_FOCUS_RELEASE_PHI) return;
    detailModeRef.current = false;
    setDetailMode(false);
    setHoveredSpaceId(null);
    setHoveredRegionId(null);
    setHoveredSceneId(null);
    setSelectedRegionId(null);
    setSelectedSceneId(null);
    setFocusedSpaceId(null);
  };

  const getRegionFitRadius = (layout: SpaceLayout) => {
    const camera = cameraRef.current;
    const verticalFov = THREE.MathUtils.degToRad(camera?.fov || 38);
    const fitHeight = layout.tileSize / Math.max(0.01, 2 * Math.tan(verticalFov / 2));
    const fitWidth = layout.tileSize / Math.max(0.01, 2 * Math.tan(verticalFov / 2) * Math.max(0.45, camera?.aspect || 1));
    return Math.max(MIN_RADIUS, Math.max(fitHeight, fitWidth) * (studioMode ? 1.35 : showPlanningTopology ? 1.9 : 0.96));
  };

  const focusSpace = (spaceId: string, regionId?: string, entryFrame?: MapPhotoFrame, enterDetail = true, searchPlaceId?: string) => {
    const layout = layoutById.get(spaceId);
    if (!layout) return;
    const wasInDetail = detailModeRef.current;
    const nextDetail = enterDetail || creationMode || planningMode || studioMode;
    detailModeRef.current = nextDetail;
    setDetailMode(nextDetail);
    if (!nextDetail || !spatialSpacesRef.current.has(spaceId)) { ensureAtlas.current?.(); finishOpening(); }
    autoFocusRef.current = false;
    restorePhotoViewRef.current = false;
    setHoveredRegionId(null);
    setHoveredSceneId(null);
    setSelectedRegionId(regionId || null);
    // Depth-free spaces stay in the relief renderer. They have no spatial
    // view to consume a pending place, so focus their own marker directly.
    const tile = regionId && !studioMode && !creationMode && !planningMode && !spatialSpacesRef.current.has(spaceId)
      ? layout.tiles.find(candidate => candidate.regionId === regionId) : undefined;
    const place = searchPlaceId && tile
      ? tile.markers.find((marker, index) => illustratedMapPlaceId(tile, marker, index) === searchPlaceId) : undefined;
    setSelectedSceneId(place?.sceneId || null);
    const fromSpaceId = focusedSpaceIdRef.current;
    if (fromSpaceId === spaceId && nextDetail && spatialSpacesRef.current.has(spaceId) && wasInDetail) {
      sendSpatialCommand(regionId ? `region:${regionId}` : "reset");
      return;
    }
    lockZoom();
    initialPhotoFrameRef.current = entryFrame;
    if (!fromSpaceId) returnOrbitRef.current = { ...orbitRef.current, target: orbitRef.current.target.clone() };
    handoffSequenceRef.current++;
    if (handoffTimerRef.current !== null) window.clearTimeout(handoffTimerRef.current);
    clearBridge(); setSpatialPhase("entering"); photoFrameRef.current = null;
    if (!searchPlaceId) setPendingSearchPlaceId(null);
    focusedSpaceIdRef.current = spaceId;
    setFocusedSpaceId(spaceId);
    onSelectMapSpace?.(spaceId);
    regionLabelsBySpaceRef.current.forEach((labels, candidateSpaceId) => {
      labels.forEach((label) => {
        label.visible = candidateSpaceId === spaceId;
        (label.material as THREE.SpriteMaterial).opacity = candidateSpaceId === spaceId ? 1 : 0;
      });
    });
    // Switching directly between mosaics doesn't need any atlas tiles either.
    // Hide the unpainted atlas until the destination photo replaces the bridge.
    if (ensureAtlas.current && wasInDetail && nextDetail && spatialSpacesRef.current.has(spaceId)) {
      openingRef.current = true;
      setOpening(true);
    }
    renderRef.current();
    animateCamera({
      theta: creationMode ? INITIAL_THETA : SPACE_FOCUS_THETA,
      phi: creationMode ? INITIAL_PHI : SPACE_FOCUS_PHI,
      radius: tile ? getRegionFitRadius(layout) : getSpaceFitRadius(layout),
      target: place && searchPlaceId ? getSceneMarkerPosition(layout, searchPlaceId)
        : tile ? layout.position.clone().add(getTileCenter(layout, tile)) : layout.position.clone(),
    }, { fromSpaceId, toSpaceId: spaceId, searchSceneId: place?.sceneId }, () => {
      if (!nextDetail || !spatialSpacesRef.current.has(spaceId)) unlockZoom();
    });
  };
  spaceFocusActionRef.current = focusSpace;

  // The depth report may fail after search already handed off to the detail
  // view. Complete the same selection once the relief renderer takes over.
  useEffect(() => {
    if (!pendingSearchPlaceId || !focusedSpaceId || spatialActive || !detailMode ||
        failedSpatialSignature !== spatialSignature) return;
    setPendingSearchPlaceId(null);
    focusSpace(focusedSpaceId, selectedRegionId || undefined, undefined, true, pendingSearchPlaceId);
  }, [pendingSearchPlaceId, focusedSpaceId, spatialActive, detailMode, failedSpatialSignature, spatialSignature, selectedRegionId]);

  const focusRegion = (spaceId: string, regionId: string) => {
    const layout = layoutById.get(spaceId);
    const tile = layout?.tiles.find((candidate) => candidate.regionId === regionId);
    if (!layout || !tile) return;
    if (studioMode && focusedSpaceIdRef.current !== spaceId) {
      focusedSpaceIdRef.current = spaceId;
      setFocusedSpaceId(spaceId);
    }
    setSelectedRegionId(regionId);
    setHoveredRegionId(null);
    setHoveredSceneId(null);
    setSelectedSceneId(null);
    animateCamera({
      theta: SPACE_FOCUS_THETA,
      phi: SPACE_FOCUS_PHI,
      radius: getRegionFitRadius(layout),
      target: layout.position.clone().add(getTileCenter(layout, tile)),
    });
  };

  // Creator studio: coming back from a scene re-opens that region with its scene pins (once per region).
  const studioReturnFocusRef = useRef("");
  const focusRegionRef = useRef(focusRegion);
  focusRegionRef.current = focusRegion;
  useEffect(() => {
    if (!studioMode || !initialFocusRegionId || studioReturnFocusRef.current === initialFocusRegionId) return;
    const layout = layouts.find(candidate => candidate.tiles.some(tile => tile.regionId === initialFocusRegionId));
    if (!layout) return;
    // Not cancelled on re-render: the map re-renders while it settles and would keep postponing it.
    studioReturnFocusRef.current = initialFocusRegionId;
    window.setTimeout(() => focusRegionRef.current(layout.space.id, initialFocusRegionId), 400);
  }, [studioMode, initialFocusRegionId, layouts]);

  const resetOverview = (fromZoom = false) => {
    ensureAtlas.current?.();
    finishOpening();
    if (studioMode) onSelectMapSpace?.(ROOT_MAP_SPACE_ID);
    lockZoom();
    initialPhotoFrameRef.current = undefined;
    if (spatialActive && spatialPhase === "detail" && photoFrameRef.current && focusedSpaceId) {
      const sequence = ++handoffSequenceRef.current;
      const pose = photoOrbit(focusedSpaceId, photoFrameRef.current);
      if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
      orbitRef.current = pose; updateCamera(); setSpatialPhase("leaving");
      handoffTimerRef.current = window.setTimeout(() => {
        if (sequence !== handoffSequenceRef.current) return;
        handoffTimerRef.current = null;
        clearBridge();
        detailModeRef.current = false; setDetailMode(false);
        focusedSpaceIdRef.current = null; setFocusedSpaceId(null); setSelectedRegionId(null); setSelectedSceneId(null);
        animateCamera((!fromZoom && returnOrbitRef.current) || {
          theta: overviewTheta, phi: overviewPhi, radius: overviewRef.current.radius, target: overviewRef.current.target.clone(),
        }, { fromSpaceId: focusedSpaceId, toSpaceId: null }, unlockZoom);
      }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 240);
      return;
    }
    handoffSequenceRef.current++;
    if (handoffTimerRef.current !== null) window.clearTimeout(handoffTimerRef.current);
    clearBridge(); setSpatialPhase("entering");
    detailModeRef.current = false;
    setDetailMode(false);
    setHoveredRegionId(null);
    setHoveredSceneId(null);
    setSelectedRegionId(null);
    setSelectedSceneId(null);
    setPendingSearchPlaceId(null);
    const fromSpaceId = focusedSpaceIdRef.current;
    focusedSpaceIdRef.current = null;
    setFocusedSpaceId(null);
    animateCamera({
      theta: overviewTheta,
      phi: overviewPhi,
      radius: overviewRef.current.radius,
      target: overviewRef.current.target.clone(),
    }, { fromSpaceId, toSpaceId: null }, unlockZoom);
  };

  const pickMapSurface = (position?: { clientX: number; clientY: number }) => {
    const camera = cameraRef.current, canvas = rendererRef.current?.domElement;
    if (!camera || !canvas) return undefined;
    const rect = canvas.getBoundingClientRect();
    pointerRef.current.set(position ? (position.clientX - rect.left) / rect.width * 2 - 1 : 0,
      position ? 1 - (position.clientY - rect.top) / rect.height * 2 : 0);
    raycasterRef.current.setFromCamera(pointerRef.current, camera);
    const hits = pickReliefTiles(raycasterRef.current, planeMeshesRef.current);
    const nearestSpaceId = hits[0]?.object.userData.mapSpaceId;
    // Shared-edge blend order must never select a different, occluded layer.
    return hits.filter((hit) => hit.object.userData.mapSpaceId === nearestSpaceId)
      .sort((a, b) => b.object.renderOrder - a.object.renderOrder || a.distance - b.distance)[0];
  };

  const zoomBy = (scale: number, position?: { clientX: number; clientY: number }, input: MapZoomInput = "button") => {
    if (!allowZoom(input)) return;
    const hit = !focusedSpaceIdRef.current ? pickMapSurface(position) : undefined;
    if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
    animationRef.current = null; visualTransitionRef.current = null; setCameraMoving(false);
    const useSmooth = !compact && !creationMode && input !== "pinch";
    if (useSmooth) {
      const target = getDampedTarget();
      const oldRadius = target.radius;
      target.radius = Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, oldRadius * scale));
      if (hit) target.target.lerp(hit.point, 1 - target.radius / oldRadius);
      // Drill into fine spatial map when user intentionally zooms deeply into a space
      if (!travelMode && !creationMode && !planningMode && scale < 1) {
        const focusedLayout = focusedSpaceIdRef.current ? layoutById.get(focusedSpaceIdRef.current) : undefined;
        if (focusedLayout && !detailModeRef.current && target.radius <= getSpaceFitRadius(focusedLayout) * 0.72) {
          detailModeRef.current = true;
          setDetailMode(true);
          return;
        }
        const hitLayout = hit && layoutById.get(String(hit.object.userData.mapSpaceId));
        if (!focusedSpaceIdRef.current && hitLayout && target.radius <= getSpaceFitRadius(hitLayout) * 0.78 && cameraRef.current) {
          const unit = hitLayout.width / 10;
          const camera = cameraRef.current;
          const wholeHeight = Math.max(hitLayout.depth / unit, 10 / camera.aspect) * 1.08;
          focusSpace(hitLayout.space.id, undefined, {
            x: THREE.MathUtils.clamp((hit.point.x - hitLayout.position.x) / unit, -4.8, 4.8),
            y: THREE.MathUtils.clamp((hitLayout.position.z - hit.point.z) / unit, -hitLayout.depth / unit * 0.48, hitLayout.depth / unit * 0.48),
            visibleHeight: THREE.MathUtils.clamp(2 * target.radius
              * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / unit, wholeHeight / 1.4, wholeHeight / 1.1),
            regionId: "",
          }, true);
          return;
        }
      }
      ensureDampingLoop();
      return;
    }
    stopDamping();
    const oldRadius = orbitRef.current.radius;
    orbitRef.current.radius = Math.max(
      MIN_RADIUS,
      Math.min(MAX_RADIUS, oldRadius * scale),
    );
    if (hit) orbitRef.current.target.lerp(hit.point, 1 - orbitRef.current.radius / oldRadius);
    updateCamera();
    releaseFocusIfCameraDrifted();
    const layout = hit && layoutById.get(String(hit.object.userData.mapSpaceId));
    if (!travelMode && !creationMode && scale < 1 && layout && cameraRef.current!.position.distanceTo(hit.point) <= getSpaceFitRadius(layout) * 1.02) {
      const unit = layout.width / 10, camera = cameraRef.current!;
      const wholeHeight = Math.max(layout.depth / unit, 10 / camera.aspect) * 1.08;
      focusSpace(layout.space.id, undefined, {
        x: THREE.MathUtils.clamp((hit.point.x - layout.position.x) / unit, -4.8, 4.8),
        y: THREE.MathUtils.clamp((layout.position.z - hit.point.z) / unit, -layout.depth / unit * 0.48, layout.depth / unit * 0.48),
        visibleHeight: THREE.MathUtils.clamp(2 * camera.position.distanceTo(hit.point)
          * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / unit, wholeHeight / 1.4, wholeHeight / 1.1),
        regionId: "",
      });
    }
  };

  const refocusCurrentSpace = () => {
    if (selectedSpaceId) focusSpace(selectedSpaceId);
  };

  useEffect(() => {
    const camera = cameraRef.current;
    if (!camera || !selectedSceneMarker) return undefined;
    const frame = requestAnimationFrame(() => renderRef.current());
    return () => cancelAnimationFrame(frame);
  }, [focusedSpaceId, selectedSceneMarker]);

  // Let the shell paint before allocating WebGL. A short-lived mount (including
  // StrictMode's setup/cleanup probe) must not create a throwaway renderer.
  const [stageReady, setStageReady] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setStageReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  // Each replacement controller must receive the current controls, even if
  // nothing about the selection changed while the scene was rebuilt.
  const stageDependencies = [stageReady, reliefEnabled, compact, creationMode, studioMode, Boolean(studio?.enabled),
    travelMode, overviewConnectionSignature, initialFocusRegionId, layoutById, layoutSignature,
    layouts, showPlanningTopology, viewStateStorageKey];
  useEffect(() => {
    const container = containerRef.current;
    const root = rootRef.current;
    if (!stageReady || !container || !root || !layouts.length) return undefined;
    // Only diagnostics read these counters. Don't reconcile the whole map per asset.
    let loadedTextures = 0, loadedReliefs = 0;
    root.dataset.loadedTextures = root.dataset.reliefTiles = "0";
    let disposed = false;
    const useGlobalDayNightRig = !compact && !travelMode && !creationMode;
    const lease = acquireMapRenderer(useGlobalDayNightRig);
    const { renderer } = lease;
    const resizeBuffer = () => renderer.setPixelRatio(displayRatio(compact ? 1.4 : 2));
    resizeBuffer();
    const stopQuality = watchQuality(() => { resizeBuffer(); renderRef.current(); });
    renderer.setClearColor(travelMode ? 0x111e21 : 0x000000, travelMode ? 1 : 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    if (useGlobalDayNightRig) {
      renderer.shadowMap.enabled = reliefEnabled;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    renderer.domElement.className = "wg-layered-map-canvas";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(compact ? 48 : 43, 1, 0.05, 180);
    const mapGroup = new THREE.Group();
    const creationEntries: CreationTileObject[] = [];
    const studioEntries: StudioTileEntry[] = [];
    const spaceLabelLayer = document.createElement("div");
    spaceLabelLayer.className = "wg-map-space-labels";
    container.append(spaceLabelLayer);
    const useAtlasLeaderLabels = !compact && !travelMode && !creationMode && !planningMode && !studioMode;
    const SVG_NS = "http://www.w3.org/2000/svg";
    let leaderSvg: SVGSVGElement | null = null;
    if (useAtlasLeaderLabels) {
      leaderSvg = document.createElementNS(SVG_NS, "svg");
      leaderSvg.setAttribute("class", "wg-map-space-leaders");
      leaderSvg.setAttribute("aria-hidden", "true");
      spaceLabelLayer.append(leaderSvg);
    }
    const spaceButtons: AtlasLeaderButton[] = [];
    spaceButtonMetaRef.current.clear();
    const labelOccluders: THREE.Mesh[] = [];
    const labelOcclusion = compact || useAtlasLeaderLabels ? null : new MapLabelOcclusion(renderer, labelOccluders);
    scene.add(mapGroup);

    let sunMoonLight: THREE.DirectionalLight | null = null;
    let hemiLight: THREE.HemisphereLight | null = null;
    if (useGlobalDayNightRig) {
      let maxExtent = 6;
      let lowestSunlitY = Infinity;
      layouts.forEach((layout) => {
        const reach = Math.max(
          Math.abs(layout.position.x) + layout.width / 2,
          Math.abs(layout.position.z) + layout.depth / 2,
        );
        if (reach > maxExtent) maxExtent = reach;
        const hasSunlitTile = layout.tiles.some((tile) =>
          Boolean(tile.displayImageUrl || tile.imageUrl) &&
          resolveMapTileLightMode(tile.regionId, layout.space.kind, regionLightModesRef.current) === "world",
        );
        if (hasSunlitTile && layout.position.y < lowestSunlitY) {
          lowestSunlitY = layout.position.y;
        }
      });
      lowestSunlitLayerYRef.current = Number.isFinite(lowestSunlitY) ? lowestSunlitY : 0;
      const shadowBound = Math.min(34, Math.max(6, maxExtent + 2.4));
      sunMoonLight = new THREE.DirectionalLight(0xfff4e0, 2.2);
      sunMoonLight.castShadow = reliefEnabled;
      sunMoonLight.shadow.mapSize.set(2048, 2048);
      sunMoonLight.shadow.camera.left = -shadowBound;
      sunMoonLight.shadow.camera.right = shadowBound;
      sunMoonLight.shadow.camera.top = shadowBound;
      sunMoonLight.shadow.camera.bottom = -shadowBound;
      sunMoonLight.shadow.camera.near = 1;
      sunMoonLight.shadow.camera.far = 72;
      sunMoonLight.shadow.bias = -0.00045;
      sunMoonLight.shadow.normalBias = 0.032;
      sunMoonLight.shadow.radius = 3.8;
      scene.add(sunMoonLight);
      scene.add(sunMoonLight.target);
      hemiLight = new THREE.HemisphereLight(0xdce9f8, 0x566480, 1.35);
      scene.add(hemiLight);
    } else {
      scene.add(new THREE.AmbientLight(0xffffff, 0.9));
      const keyLight = new THREE.DirectionalLight(0xfff0d9, 2);
      keyLight.position.set(-6, 13, 9);
      scene.add(keyLight);
      const fillLight = new THREE.DirectionalLight(0xa6e4e9, 0.56);
      fillLight.position.set(10, 2, -8);
      scene.add(fillLight);
    }
    sunMoonLightRef.current = sunMoonLight;
    hemiLightRef.current = hemiLight;

    rendererRef.current = renderer;
    cameraRef.current = camera;
    sceneRef.current = scene;
    mapGroupRef.current = mapGroup;
    const terrainShadow = sunMoonLight ? createTerrainShadowTracker(sunMoonLight) : null;
    if (terrainShadow) renderer.domElement.addEventListener("webglcontextrestored", terrainShadow.invalidate);
    const layoutReliefLabels = createReliefLabelLayout();
    const controls: ReliefBox[] = [];
    const visiblePins: THREE.Sprite[] = [];
    let playerBeacon: THREE.Group | undefined;
    const pendingRegionLabels = new Map<THREE.Sprite, { name: string; tileSize: number }>();
    renderRef.current = () => {
      if (studioRef.current?.suspended || (studioMode && !studioControllerRef.current)) return;
      // The restored photo supplies the first visible frame. Its bridge must still draw on handoff.
      if (openingRef.current && detailModeRef.current && focusedSpaceIdRef.current &&
          spatialSpacesRef.current.has(focusedSpaceIdRef.current) && !bridgeRef.current) return;
      creationControllerRef.current?.update();
      studioControllerRef.current?.update();
      if (bridgeRef.current) mapGroup.children.forEach((child) => {
        if (child.userData.mapSpaceId === focusedSpaceIdRef.current) {
          child.userData.bridgeVisible ??= child.visible; child.visible = false;
        }
      });
      // Photo-map spaces use DOM labels, including while their textures or handoff are pending.
      spatialSpacesRef.current.forEach((spaceId) => {
        regionLabelsBySpaceRef.current.get(spaceId)?.forEach((label) => { label.visible = false; });
        markerCalloutsBySpaceRef.current.get(spaceId)?.forEach((callout) => {
          const keepOverviewBeacon = !focusedSpaceIdRef.current && !studioMode && !travelMode && Boolean(currentSceneId) && callout.sceneId === currentSceneId;
          if (!keepOverviewBeacon) callout.root.visible = false;
        });
      });
      // Resolve after photo-map masking so DOM labels never pay for a hidden canvas.
      if (mapGroup.visible && pendingRegionLabels.size) {
        pendingRegionLabels.forEach((tile, label) => {
          if (!label.visible) return;
          prepareRegionLabel(label, tile.name, tile.tileSize, false);
          pendingRegionLabels.delete(label);
        });
      }
      const focused = focusedSpaceIdRef.current;
      const detail = focused && mapGroup.visible && !spatialSpacesRef.current.has(focused) &&
        !studioMode && !creationMode && !planningMode && !compact && !travelMode;
      const mapWidth = container.clientWidth, mapHeight = container.clientHeight;
      controls.length = 0;
      if (detail || selectedScenePanelRef.current) positionPanelRef.current(camera, controls);
      if (playerBeacon) {
        if (detail && playerBeacon.parent?.visible) fitReliefBeacon(playerBeacon, camera, mapHeight);
        else playerBeacon.scale.setScalar(1);
      }
      if (detail && focused) {
        visiblePins.length = 0;
        for (const pin of markerCalloutsBySpaceRef.current.get(focused) || []) {
          if (!pin.root.visible || !pin.labelSprite.visible) continue;
          if (pin.sceneId === currentSceneId) visiblePins.unshift(pin.labelSprite);
          else visiblePins.push(pin.labelSprite);
        }
        layoutReliefLabels(camera, mapWidth, mapHeight, visiblePins, regionLabelsBySpaceRef.current.get(focused) || [], controls);
      }
      travelLayerRef.current?.update(camera);
      terrainShadow?.update(planeMeshesRef.current, mapGroup.visible);
      renderer.render(scene, camera);
      sceneMapRedraw.current?.();
      if (useAtlasLeaderLabels) {
        layoutAtlasLeaderButtons(
          spaceButtons,
          leaderSvg,
          camera,
          container,
          mapWidth,
          mapHeight,
          Boolean(travelMode || focusedSpaceIdRef.current),
          overviewPreviewRef.current,
          COLLECT_MAP_DIAGNOSTICS,
        );
      } else if (labelOcclusion) {
        layoutSpaceButtons(spaceButtons, camera, container, mapWidth, mapHeight,
          Boolean(travelMode || focusedSpaceIdRef.current), overviewPreviewRef.current, labelOcclusion, COLLECT_MAP_DIAGNOSTICS);
      }
      if (COLLECT_MAP_DIAGNOSTICS) {
        renderer.domElement.dataset.reliefProfiles = JSON.stringify(planeMeshesRef.current
          .filter(plane => plane.geometry.userData.reliefProfile)
          .map(plane => ({ ...plane.geometry.userData.reliefProfile,
            skirtVertices: plane.children.reduce((sum, child) => sum + (child.userData.reliefSkirt
              ? (child as THREE.Mesh).geometry.attributes.position.count : 0), 0) })));
        renderer.domElement.dataset.legacyAnnotations = String(mapGroup.visible
          ? [...regionLabelsBySpaceRef.current.values()].flat().filter((label) => label.visible).length
            + [...markerCalloutsBySpaceRef.current.values()].flat().filter((callout) => callout.root.visible).length
          : 0);
        renderer.domElement.dataset.camera = JSON.stringify({ theta: orbitRef.current.theta, phi: orbitRef.current.phi,
          radius: orbitRef.current.radius, target: orbitRef.current.target.toArray() });
        renderer.domElement.dataset.frames = String(Number(renderer.domElement.dataset.frames || 0) + 1);
        renderer.domElement.dataset.labelDepthPasses = String(labelOcclusion?.passes || 0);
        renderer.domElement.dataset.worldLayout = JSON.stringify(layouts.map((layout) => ({
          id: layout.space.id, kind: layout.space.kind, parent: layout.space.parentSpaceId,
          position: layout.position.toArray(), width: layout.width, depth: layout.depth,
          tiles: layout.tiles.length,
        })));
        renderer.domElement.dataset.worldLinks = JSON.stringify(overviewLinksRef.current.map((link) => ({
          from: link.fromSpaceId, to: link.toSpaceId, kind: link.kind,
          active: link.root.userData.active, opacity: (link.line.material as THREE.LineBasicMaterial).opacity,
          visible: link.root.visible,
        })));
        renderer.domElement.dataset.regionTargets = JSON.stringify(planeMeshesRef.current.filter(plane => plane.visible).map(plane => {
          const p = plane.position.clone().project(camera);
          return { id: plane.userData.regionId, spaceId: plane.userData.mapSpaceId,
            x: (p.x + 1) * container.clientWidth / 2, y: (1 - p.y) * container.clientHeight / 2 };
        }));
      }
    };

    const textureLoader = new THREE.TextureLoader();
    const reliefQueue = createMapReliefQueue();
    // Build the picking/layout data immediately. A direct photo view already has
    // its own mosaic; don't read the entire atlas behind that opaque view.
    const pendingTiles: Array<() => void> = [];
    ensureAtlas.current = () => {
      if (disposed) return;
      ensureAtlas.current = null;
      for (const load of pendingTiles.splice(0)) load();
    };
    // Multiple images commonly finish within a single frame. Apply the visual
    // state and draw once, including one label-depth pass for all changed tiles.
    let assetFrame: number | undefined;
    const refreshAssets = () => {
      if (disposed || studioRef.current?.suspended || assetFrame !== undefined) return;
      assetFrame = requestAnimationFrame(() => {
        assetFrame = undefined;
        visualStateRef.current();
        renderRef.current();
      });
    };
    let prepareReturn: ReturnType<typeof prepareMapReturn> | undefined;
    const planeMeshes: THREE.Mesh[] = [];
    const markerCalloutsBySpace = new Map<string, MarkerCallout[]>();
    // RULES G34 (owner 2026-11-06 "这个地板为什么这么厚"): the drawn terrain's lowest point sits on
    // the block top, so a drawn block is the same block as a white one with only hills and
    // buildings rising above it. One shift per layer keeps neighbouring drawn tiles joined.
    const reliefLayers = new Map<string, {
      planes: Array<{ plane: THREE.Mesh; baseY: number; min: number }>;
      skirts: THREE.Mesh[];
      shift: number;
    }>();
    const settleLayerRelief = (spaceId: string) => {
      const layer = reliefLayers.get(spaceId);
      if (!layer?.planes.length) return;
      const low = Math.max(0, Math.min(...layer.planes.map(item => item.min)));
      const delta = low - layer.shift;
      if (Math.abs(delta) >= 1e-6) {
        layer.shift = low;
        layer.planes.forEach(item => { item.plane.position.y = item.baseY - low; });
        (markerCalloutsBySpace.get(spaceId) || []).forEach(callout => { callout.root.position.y -= delta; });
      }
      const unifiedFloorZ = low - RELIEF_FLOOR_LIP;
      layer.skirts.forEach((skirt) => {
        updateMapReliefSkirtFloor(skirt.geometry, unifiedFloorZ);
      });
    };
    // Only geometry and the invisible hit material are shared. Each location
    // keeps its own position, highlight colours and pick identity.
    let anchorGeometry: THREE.CircleGeometry | undefined;
    let ringGeometry: THREE.RingGeometry | undefined;
    let hitGeometry: THREE.CircleGeometry | undefined;
    let hitMaterial: THREE.MeshBasicMaterial | undefined;
    const regionLabelsBySpace = new Map<string, THREE.Sprite[]>();
    const outlines = new Map<string, THREE.LineSegments>();
    const labels = new Map<string, THREE.Sprite>();
    overviewLinksRef.current = [];

const layerRimColorByKind: Record<string, number> = {
  surface: 0xe8c982,
  upper: 0x8ec9fa,
  underground: 0xeb8e5b,
  special: 0xc99df2,
};

const layerSkirtTopColorByKind: Record<string, number> = {
  surface: 0x262d2b,
  upper: 0x26313d,
  underground: 0x332420,
  special: 0x2d2436,
};

    const studioBuildEnabled = Boolean(studioRef.current?.enabled);
    const hasAnyDrawnTile = layouts.some((layout) =>
      layout.tiles.some((tile) => Boolean(tile.displayImageUrl || tile.imageUrl)),
    );
    const pureFloatingRelief =
      !creationMode &&
      !travelMode &&
      !compact &&
      (!planningMode || (studioMode && !studioBuildEnabled && hasAnyDrawnTile));

    const colorQueue = pureFloatingRelief && !studioMode && !lease.previous ? createMapColorQueue() : undefined;

    // Start the three possible lighting programs as assets arrive, before the next draw.
    // The proxy shares the live material and geometry. Never add it to the scene or
    // dispose those resources separately. No pending compileAsync timer on close.
    const warmedMaterials = new Set<string>();
    function prepareLighting(mesh: THREE.Mesh, material: THREE.MeshLambertMaterial | null | undefined) {
      if (studioRef.current?.suspended || !material || !sunMoonLight?.castShadow || !mesh.visible || !pureFloatingRelief) return;
      const key = material.vertexColors ? "skirt" : material.alphaMap ? "blend" : "plain";
      if (warmedMaterials.has(key)) return;
      warmedMaterials.add(key);
      renderer.compile(new THREE.Mesh(mesh.geometry, material), camera, scene);
    }

    layouts.forEach((layout) => {
      const firstChild = mapGroup.children.length;
      const ground = Math.min(0, ...layout.tiles.map(tile => getTileCenter(layout, tile).y));
      const foundation = creationMode
        ? { geometry: new THREE.BufferGeometry(), outline: new THREE.BufferGeometry() }
        : makeSpaceFoundation(layout, pureFloatingRelief ? -RELIEF_FLOOR_LIP : -BLOCK_THICKNESS);
      const baseColor = layout.space.kind === "surface" ? 0x505d4c : layout.space.kind === "upper" ? 0x526575
        : layout.space.kind === "underground" ? 0x61584e : layout.space.kind === "special" ? 0x655562 : 0x5b6158;
      if (!pureFloatingRelief) {
        const base = new THREE.Mesh(foundation.geometry, new THREE.MeshStandardMaterial({
          color: baseColor,
          roughness: 0.94, metalness: 0, transparent: true,
        }));
        base.position.copy(layout.position);
        base.position.y += ground;
        base.userData.foundation = true;
        mapGroup.add(base);
        labelOccluders.push(base);
      }

      const outline = new THREE.LineSegments(
        foundation.outline,
        new THREE.LineBasicMaterial({
          color: pureFloatingRelief
            ? (layerRimColorByKind[layout.space.kind] ?? spaceKindColors[layout.space.kind])
            : spaceKindColors[layout.space.kind],
          transparent: true,
          opacity: pureFloatingRelief ? 0.56 : 0.35,
        }),
      );
      outline.position.copy(layout.position);
      outline.position.y += ground;
      outline.renderOrder = 40;
      mapGroup.add(outline);
      outlines.set(layout.space.id, outline);

      const tileOrder = new Map(layout.tiles.map((tile, index) => [`${tile.gridX}:${tile.gridY}`, index]));
      const imageCells = new Set(layout.tiles.filter((tile) => tile.displayImageUrl || tile.imageUrl)
        .map((tile) => `${tile.gridX}:${tile.gridY}`));
      const regionLabels: THREE.Sprite[] = [];
      layout.tiles.forEach((tile, tileIndex) => {
        const center = getTileCenter(layout, tile);
        if (!pureFloatingRelief && (creationMode || center.y > ground)) {
          const height = creationMode ? 0.22 : center.y - ground;
          const support = new THREE.Mesh(
            new THREE.BoxGeometry(layout.tileSize, height, layout.tileSize),
            new THREE.MeshStandardMaterial({ color: 0x61766b, roughness: 0.94, transparent: true }),
          );
          support.position.copy(layout.position).add(new THREE.Vector3(center.x,
            creationMode ? center.y - height / 2 : ground + height / 2, center.z));
          support.userData.foundation = true;
          support.userData.tileId = tile.id;
          mapGroup.add(support);
          labelOccluders.push(support);
        }
        const imageSource = tile.displayImageUrl || tile.imageUrl;
        const hasTile = (x: number, y: number) => tileOrder.has(`${x}:${y}`);
        const hasOlderTile = (x: number, y: number) => {
          if (creationMode) return false;
          if (layout.tiles.some(item => item.creatorLayout)) return false;
          const index = tileOrder.get(`${x}:${y}`);
          const neighborHasImage = imageCells.has(`${x}:${y}`);
          return imageSource
            ? neighborHasImage && index !== undefined && index < tileIndex
            : neighborHasImage || index !== undefined && index < tileIndex;
        };
        const overlapRatio = layout.tileOverlap / layout.tileSize;
        const alphaMap = makeBlendAlphaTexture({
          top: hasOlderTile(tile.gridX, tile.gridY - 1) ? overlapRatio : 0,
          right: hasOlderTile(tile.gridX + 1, tile.gridY) ? overlapRatio : 0,
          bottom: hasOlderTile(tile.gridX, tile.gridY + 1) ? overlapRatio : 0,
          left: hasOlderTile(tile.gridX - 1, tile.gridY) ? overlapRatio : 0,
        });
        const tileLightMode = resolveMapTileLightMode(tile.regionId, layout.space.kind, regionLightModesRef.current);
        const unlitMaterial = new THREE.MeshBasicMaterial({
          color: pureFloatingRelief
            ? (imageSource ? 0x1a202c : 0xdce2e3)
            : (imageSource ? 0xffffff : 0xdce2e3),
          transparent: true,
          opacity: pureFloatingRelief ? (imageSource ? 0.14 : 0.92) : 1,
          alphaTest: 0,
          polygonOffset: (studioMode || showPlanningTopology) && !imageSource,
          polygonOffsetFactor: -1, polygonOffsetUnits: -1,
          alphaMap: alphaMap || null,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        });
        const litMaterial = (useGlobalDayNightRig && imageSource && tileLightMode === "world")
          ? new THREE.MeshLambertMaterial({
              color: 0xffffff,
              transparent: true,
              opacity: pureFloatingRelief ? 0.14 : 1,
              alphaTest: 0,
              alphaMap: alphaMap || null,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          : undefined;
        if (litMaterial) applyMapRelightToLambert(litMaterial, relightUniformsRef.current);
        const material = unlitMaterial;
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(layout.tileSize, layout.tileSize), material);
        plane.rotation.x = -Math.PI / 2;
        plane.position.copy(layout.position).add(center);
        plane.renderOrder = 10 + tileIndex;
        plane.userData = {
          mapSpaceId: layout.space.id,
          regionId: tile.regionId,
          tileId: tile.id,
          hasImage: Boolean(imageSource),
          tileLightMode,
          layerY: layout.position.y,
          unlitMaterial,
          litMaterial,
        };
        mapGroup.add(plane);
        planeMeshes.push(plane);
        labelOccluders.push(plane);
        if (studioMode && !imageSource) {
          // RULES G34: the studio map is the game map; tiles stay joined like the game's
          // stitched layer. A thin edge (not a gap) shows where one undrawn region ends.
          const half = layout.tileSize / 2 - 0.004;
          const edge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(-half, -half, 0.003), new THREE.Vector3(half, -half, 0.003),
            new THREE.Vector3(half, half, 0.003), new THREE.Vector3(-half, half, 0.003)]),
          new THREE.LineBasicMaterial({ color: 0x55605a, transparent: true, opacity: 0.55 }));
          edge.renderOrder = plane.renderOrder + 1;
          plane.add(edge);
        }
        if (studioMode && planningMode && tile.regionId) {
          studioEntries.push({ regionId: tile.regionId, name: tile.name, drawn: Boolean(imageSource), spaceId: layout.space.id, gridX: tile.gridX, gridY: tile.gridY,
            plane, tileSize: layout.tileSize, tileStep: layout.tileStep });
        }
        if (creationMode) {
          const sourceTile = tiles.find(item => item.id === tile.id);
          if (sourceTile) creationEntries.push({ tile: sourceTile, plane, objects: [], tileSize: layout.tileSize, tileStep: layout.tileStep });
        }

        pendingTiles.push(() => {
          if (imageSource) {
            textureLoader.load(
              imageSource,
              (texture) => {
                if (disposed) {
                  texture.dispose();
                  return;
                }
                const apply = () => {
                  if (!compact && tile.depth?.sourceImageUrl === tile.imageUrl) {
                    const tileColor = mapColorTiles.resize(texture.image, imageSource, tile.depth?.imageUrl);
                    texture = applyMapColorTile(texture, tileColor);
                  }
                  texture.colorSpace = THREE.SRGBColorSpace;
                  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
                  texture.minFilter = THREE.LinearMipmapLinearFilter;
                  texture.magFilter = THREE.LinearFilter;
                  material.map = texture;
                  if (litMaterial) {
                    litMaterial.map = texture;
                    if (pureFloatingRelief) {
                      litMaterial.opacity = 1;
                      litMaterial.depthWrite = true;
                      litMaterial.alphaTest = 0.05;
                    }
                    litMaterial.needsUpdate = true;
                  }
                  if (pureFloatingRelief) {
                    material.color.setHex(0xffffff);
                    material.opacity = 1;
                    material.depthWrite = true;
                    material.alphaTest = 0.05;
                  }
                  material.needsUpdate = true;
                  prepareLighting(plane, litMaterial);
                  prepareReturn?.terrain(plane, sunMoonLight?.castShadow && litMaterial ? litMaterial : material);
                  root.dataset.loadedTextures = String(++loadedTextures);
                  refreshAssets();
                  if (loadedTextures === visibleTextureCount) reliefQueue.startCachedTiles();
                };
                if (colorQueue && !prepareReturn) colorQueue.add(texture, apply);
                else apply();
              },
              undefined,
              refreshAssets,
            );
          }
          if (reliefEnabled && !compact && tile.depth && tile.imageUrl && tile.depth.sourceImageUrl === tile.imageUrl) {
            reliefQueue.load(textureLoader, tile.depth.imageUrl, layout.tileSize,
              useGlobalDayNightRig && tileLightMode === "world", (relief) => {
                plane.geometry.dispose(); plane.geometry = relief;
                const layer = reliefLayers.get(layout.space.id) || { planes: [], skirts: [], shift: 0 };
                reliefLayers.set(layout.space.id, layer);
                const baseY = plane.position.y;
                layer.planes.push({ plane, baseY, min: Number(relief.userData.reliefProfile?.minHeight) || 0 });
                const currentLow = Math.max(0, Math.min(...layer.planes.map(item => item.min)));

                // Exposed outer perimeter drops down to the layer's global lowest terrain floor (+ subtle 0.032 lip).
                const neighbors = layout.tiles.filter(other => other !== tile
                  && Boolean(other.displayImageUrl || other.imageUrl)).map(other => getTileCenter(layout, other));
                const isExposed = (x: number, y: number) => creationMode
                  || !neighbors.some(neighbor => Math.abs(neighbor.y - center.y) < 1e-6
                    && Math.abs(center.x + x - neighbor.x) < layout.tileSize / 2 - 1e-6
                    && Math.abs(center.z - y - neighbor.z) < layout.tileSize / 2 - 1e-6);
                const skirtUnlitMat = pureFloatingRelief
                  ? new THREE.MeshBasicMaterial({
                      vertexColors: true,
                      side: THREE.DoubleSide,
                      transparent: true,
                      opacity: material.opacity,
                      depthWrite: true,
                      toneMapped: false,
                    })
                  : null;
                const skirtLitMat = (pureFloatingRelief && useGlobalDayNightRig && tileLightMode === "world")
                  ? new THREE.MeshLambertMaterial({
                      vertexColors: true,
                      side: THREE.DoubleSide,
                      transparent: true,
                      opacity: material.opacity,
                      depthWrite: true,
                    })
                  : null;
                if (skirtLitMat) applyMapRelightToLambert(skirtLitMat, relightUniformsRef.current);
                const skirt = pureFloatingRelief
                  ? new THREE.Mesh(
                      makeMapReliefSkirt(relief, isExposed, {
                        floorZ: currentLow - RELIEF_FLOOR_LIP,
                        topColor: layerSkirtTopColorByKind[layout.space.kind] ?? 0x272c33,
                        bottomColor: 0x080a0e,
                      }),
                      skirtLitMat || skirtUnlitMat!,
                    )
                  : new THREE.Mesh(
                      makeMapReliefSkirt(relief, isExposed),
                      new THREE.MeshStandardMaterial({
                        color: baseColor,
                        roughness: 0.94,
                        side: THREE.DoubleSide,
                        transparent: true,
                        opacity: material.opacity,
                      }),
                    );
                skirt.userData.reliefSkirt = true;
                if (skirtLitMat && skirtUnlitMat) {
                  skirt.userData.litMaterial = skirtLitMat;
                  skirt.userData.unlitMaterial = skirtUnlitMat;
                }
                skirt.visible = plane.visible;
                skirt.renderOrder = plane.renderOrder - 1;
                plane.add(skirt);
                labelOccluders.push(skirt);
                if (pureFloatingRelief) {
                  layer.skirts.push(skirt);
                }
                plane.position.y = baseY - layer.shift;
                settleLayerRelief(layout.space.id);
                prepareLighting(skirt, skirtLitMat);
                if (skirtUnlitMat) prepareReturn?.terrain(skirt, sunMoonLight?.castShadow && skirtLitMat ? skirtLitMat : skirtUnlitMat);
                root.dataset.reliefTiles = String(++loadedReliefs);
                refreshAssets();
              });
          }
        });

        // The creator studio draws region names as DOM labels (studioMap3D) instead.
        if (!studioMode) {
          const regionLabel = new THREE.Sprite(new THREE.SpriteMaterial({
            transparent: true,
            depthTest: true,
            depthWrite: false,
          }));
          regionLabel.center.set(0.5, 0.5);
          regionLabel.position.copy(layout.position).add(center).add(new THREE.Vector3(
            showPlanningTopology ? 0 : -layout.tileSize * 0.24,
            (showPlanningTopology ? 0.22 : 0.48) + tileIndex * 0.002,
            showPlanningTopology ? 0 : -layout.tileSize * 0.26,
          ));
          regionLabel.userData = { mapSpaceId: layout.space.id, regionId: tile.regionId, tileId: tile.id };
          // Planning needs measured dimensions before positioning the camera.
          if (showPlanningTopology) prepareRegionLabel(regionLabel, tile.name, layout.tileSize, true);
          else pendingRegionLabels.set(regionLabel, { name: tile.name, tileSize: layout.tileSize });
          regionLabel.renderOrder = 80;
          regionLabel.visible = false;
          mapGroup.add(regionLabel);
          regionLabels.push(regionLabel);
        }
      });
      regionLabelsBySpace.set(layout.space.id, regionLabels);

      // StudioSceneMap owns the editor pins and their hit testing. The player's
      // WebGL callouts are always invisible here; do not rasterize their labels.
      const callouts: MarkerCallout[] = [];
      if (!studioMode) layout.tiles.forEach((tile) => {
        const tileCenter = getTileCenter(layout, tile);
        tile.markers.forEach((marker) => {
          const isCurrent = marker.sceneId === currentSceneId;
          const root = new THREE.Group();
          root.position.copy(layout.position).add(new THREE.Vector3(
            tileCenter.x + (marker.x - 0.5) * layout.tileSize,
            tileCenter.y + 0.36,
            tileCenter.z + (marker.y - 0.5) * layout.tileSize,
          ));
          root.visible = false;
          root.userData = {
            mapSpaceId: layout.space.id,
            regionId: tile.regionId,
            tileId: tile.id,
            sceneId: marker.sceneId || "",
          };

          const anchorMaterial = new THREE.MeshBasicMaterial({
            color: isCurrent ? 0xf3c969 : 0xd7e2df,
            transparent: true,
            opacity: isCurrent ? 1 : 0.78,
            depthTest: true,
            side: THREE.DoubleSide,
          });
          const anchor = new THREE.Mesh(anchorGeometry ??= new THREE.CircleGeometry(0.015, 20), anchorMaterial);
          anchor.rotation.x = -Math.PI / 2;
          anchor.renderOrder = 78;
          anchor.userData = root.userData;
          root.add(anchor);

          const anchorRingMaterial = new THREE.MeshBasicMaterial({
            color: isCurrent ? 0xf7dda0 : 0x10191a,
            transparent: true,
            opacity: isCurrent ? 0.96 : 0.86,
            depthTest: true,
            side: THREE.DoubleSide,
          });
          const anchorRing = new THREE.Mesh(ringGeometry ??= new THREE.RingGeometry(0.021, 0.028, 24), anchorRingMaterial);
          anchorRing.rotation.x = -Math.PI / 2;
          anchorRing.renderOrder = 77;
          anchorRing.userData = root.userData;
          root.add(anchorRing);

          if (isCurrent) {
            playerBeacon = new THREE.Group();
            root.add(playerBeacon);
            const beaconHalo = new THREE.Mesh(
              new THREE.RingGeometry(0.11, 0.16, 32),
              new THREE.MeshBasicMaterial({
                color: 0xf7d67e,
                transparent: true,
                opacity: 0.9,
                depthTest: false,
                depthWrite: false,
                side: THREE.DoubleSide,
              }),
            );
            beaconHalo.rotation.x = -Math.PI / 2;
            beaconHalo.position.y = 0.01;
            beaconHalo.renderOrder = 84;
            beaconHalo.userData = root.userData;
            playerBeacon.add(beaconHalo);

            const beaconOuter = new THREE.Mesh(
              new THREE.RingGeometry(0.21, 0.25, 32),
              new THREE.MeshBasicMaterial({
                color: 0xf7d67e,
                transparent: true,
                opacity: 0.42,
                depthTest: false,
                depthWrite: false,
                side: THREE.DoubleSide,
              }),
            );
            beaconOuter.rotation.x = -Math.PI / 2;
            beaconOuter.position.y = 0.01;
            beaconOuter.renderOrder = 83;
            beaconOuter.userData = root.userData;
            playerBeacon.add(beaconOuter);

            const beaconStem = new THREE.Mesh(
              new THREE.CylinderGeometry(0.018, 0.006, 0.5, 8),
              new THREE.MeshBasicMaterial({
                color: 0xf7d67e,
                transparent: true,
                opacity: 0.92,
                depthTest: false,
                depthWrite: false,
              }),
            );
            beaconStem.position.y = 0.26;
            beaconStem.renderOrder = 85;
            beaconStem.userData = root.userData;
            playerBeacon.add(beaconStem);

            const beaconGem = new THREE.Mesh(
              new THREE.OctahedronGeometry(0.095, 0),
              new THREE.MeshBasicMaterial({
                color: 0xfff0b5,
                transparent: true,
                opacity: 1,
                depthTest: false,
                depthWrite: false,
              }),
            );
            beaconGem.position.y = 0.56;
            beaconGem.scale.set(0.84, 1.28, 0.84);
            beaconGem.renderOrder = 86;
            beaconGem.userData = root.userData;
            playerBeacon.add(beaconGem);
          }

          const hitTarget = new THREE.Mesh(
            hitGeometry ??= new THREE.CircleGeometry(0.14, 18),
            hitMaterial ??= new THREE.MeshBasicMaterial({ visible: false }),
          );
          // Keep the generous raycast target, but never draw it over the map.
          hitTarget.visible = false;
          hitTarget.rotation.x = -Math.PI / 2;
          hitTarget.userData = root.userData;
          root.add(hitTarget);

          const labelMaterial = new THREE.SpriteMaterial({
            color: isCurrent ? 0xf4d178 : 0xf2ede4,
            transparent: true,
            opacity: isCurrent ? 1 : 0.92,
            depthTest: true,
            depthWrite: false,
          });
          const labelSprite = new THREE.Sprite(labelMaterial);
          labelSprite.position.set(0, 0.15, -0.14);
          labelSprite.renderOrder = 79;
          labelSprite.userData = root.userData;
          labelSprite.visible = isCurrent;
          root.add(labelSprite);

          mapGroup.add(root);
          callouts.push({
            pendingLabel: marker.label,
            root,
            regionId: tile.regionId,
            sceneId: marker.sceneId || "",
            anchor,
            hitTarget,
            labelSprite,
            anchorMaterial,
            anchorRingMaterial,
            labelMaterial,
          });
        });
      });
      markerCalloutsBySpace.set(layout.space.id, callouts);

      if (!compact) {
        const button = document.createElement("button");
        button.type = "button"; button.className = "wg-map-space-label";
        button.setAttribute("aria-label", spaceLabel(layout.space)); button.title = spaceLabel(layout.space);
        button.dataset.current = String(layout.space.id === currentMapSpaceId);
        button.dataset.spaceId = layout.space.id;
        button.dataset.kind = layout.space.kind;
        button.style.setProperty("--space-color", `#${spaceKindColors[layout.space.kind].toString(16).padStart(6, "0")}`);
        const isInterior = layout.space.kind === "interior";
        let leaderGroup: SVGGElement | null = null;
        let leaderLine: SVGPolylineElement | null = null;
        let leaderDot: SVGCircleElement | null = null;

        if (useAtlasLeaderLabels) {
          button.dataset.leader = "true";
          const layerVal = typeof layout.space.layer === "number" ? layout.space.layer : 0;
          const code = document.createElement("span");
          code.className = "wg-space-code";
          code.textContent = isInterior ? "↳" : (layerVal > 0 ? `+${layerVal}` : `${layerVal}`);
          const name = document.createElement("strong");
          name.className = "wg-space-name";
          name.textContent = isInterior
            ? layout.space.name
            : (layout.space.layerName || layout.space.name || layerNumber(layerVal));
          const eventDot = document.createElement("span");
          eventDot.className = "wg-dot-event";
          eventDot.title = "此层有进行中事件";
          eventDot.hidden = true;
          const hereDot = document.createElement("span");
          hereDot.className = "wg-dot-here";
          hereDot.title = "人物当前所在层";
          hereDot.hidden = layout.space.id !== currentMapSpaceId;
          button.append(code, name, eventDot, hereDot);

          if (!isInterior) {
            const uniqueRegions = new Set(
              layout.tiles.map((t) => t.regionId || t.name || t.id).filter(Boolean),
            ).size;
            if (uniqueRegions > 1) {
              const sub = document.createElement("span");
              sub.className = "wg-space-sub";
              sub.textContent = `${uniqueRegions} 区`;
              button.append(sub);
            }
            if (leaderSvg) {
              leaderGroup = document.createElementNS(SVG_NS, "g");
              leaderGroup.setAttribute("class", "wg-map-leader-group");
              leaderGroup.dataset.spaceId = layout.space.id;
              leaderLine = document.createElementNS(SVG_NS, "polyline");
              leaderDot = document.createElementNS(SVG_NS, "circle");
              leaderGroup.append(leaderLine, leaderDot);
              leaderSvg.append(leaderGroup);
            }
            spaceButtonMetaRef.current.set(layout.space.id, {
              button,
              eventDot,
              hereDot,
              layer: layerVal,
              spaceId: layout.space.id,
            });
          }
        } else {
          const kind = document.createElement("span");
          kind.textContent = isInterior ? "↳" : layerNumber(layout.space.layer ?? 0);
          const name = document.createElement("strong");
          name.textContent = isInterior ? layout.space.name : layout.space.layerName || "";
          if (isInterior || kind.textContent !== layout.space.name) button.append(kind);
          if (name.textContent) button.append(name); else if (!button.childNodes.length) button.append(kind);
        }

        button.addEventListener("click", () => {
          setHoveredSpaceId(null);
          spaceFocusActionRef.current(layout.space.id);
        });
        button.addEventListener("pointerenter", () => { setHoveredRegionId(null); setHoveredSpaceId(layout.space.id); });
        button.addEventListener("pointerleave", () => setHoveredSpaceId((curr) => curr === layout.space.id ? null : curr));
        button.addEventListener("focus", () => { setHoveredRegionId(null); setHoveredSpaceId(layout.space.id); });
        button.addEventListener("blur", () => setHoveredSpaceId((curr) => curr === layout.space.id ? null : curr));
        spaceLabelLayer.append(button);
        spaceButtons.push({ element: button, leaderGroup, leaderLine, leaderDot, layout });
      }
      const labelTexture = compact ? makeSpaceLabelTexture(
        layout.space,
        layout.space.id === activeMapSpaceId,
        layout.space.id === currentMapSpaceId,
      ) : null;
      if (labelTexture) {
        const label = new THREE.Sprite(new THREE.SpriteMaterial({
          map: labelTexture,
          transparent: true,
          depthTest: true,
          depthWrite: false,
        }));
        const width = Math.min(4.35, Math.max(2.8, layout.space.name.length * 0.3 + 1.95));
        label.scale.set(width, width * 0.244, 1);
        label.position.copy(layout.position).add(new THREE.Vector3(0, 0.7, -layout.depth / 2 - 0.38));
        label.renderOrder = 80;
        mapGroup.add(label);
        labels.set(layout.space.id, label);
      }
      mapGroup.children.slice(firstChild).forEach((child) => { child.userData.mapSpaceId = layout.space.id; });
    });

    if (showPlanningTopology) {
      const tileByRegionId = new Map<string, { layout: SpaceLayout; tile: LayeredMapTile }>();
      layouts.forEach((layout) => {
        layout.tiles.forEach((tile) => tileByRegionId.set(tile.regionId, { layout, tile }));
      });
      const getRegionPosition = (regionId: string) => {
        const entry = tileByRegionId.get(regionId);
        if (!entry) return null;
        return entry.layout.position.clone()
          .add(getTileCenter(entry.layout, entry.tile))
          .add(new THREE.Vector3(0, 0.14, 0));
      };
      planningRelationRows.forEach((relation) => {
        const from = getRegionPosition(relation.from.id);
        const to = getRegionPosition(relation.to.id);
        if (!from || !to) return;
        const hierarchy = relation.kind === "hierarchy";
        const curve = new THREE.CatmullRomCurve3([
          from,
          from.clone().lerp(to, 0.5).add(new THREE.Vector3(0, hierarchy ? 0.8 : 0, 0)),
          to,
        ]);
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(curve.getPoints(30)),
          hierarchy ? new THREE.LineDashedMaterial({
            color: 0x7fe0e4,
            dashSize: 0.28,
            gapSize: 0.16,
            transparent: true,
            opacity: 1,
            depthTest: false,
            depthWrite: false,
          }) : new THREE.LineBasicMaterial({
            color: 0xc08a25,
            transparent: true,
            opacity: 1,
            depthTest: false,
            depthWrite: false,
          }),
        );
        if (hierarchy) line.computeLineDistances();
        line.renderOrder = hierarchy ? 97 : 96;
        line.userData = { planningLink: true,
          fromRegionId: relation.from.id, toRegionId: relation.to.id,
          fromSpaceId: tileByRegionId.get(relation.from.id)?.layout.space.id,
          toSpaceId: tileByRegionId.get(relation.to.id)?.layout.space.id };
        mapGroup.add(line);
      });
    }

    const addOverviewLink = (
      from: THREE.Vector3, to: THREE.Vector3, fromSpaceId: string, toSpaceId: string,
      kind: MapSpaceKind | "region", fromRegionId?: string, toRegionId?: string,
    ) => {
      from.y += 0.09; to.y += 0.09;
      const vertical = kind === "upper" || kind === "underground" || kind === "interior";
      const curve = new THREE.CatmullRomCurve3(vertical ? [
        from, new THREE.Vector3(from.x, THREE.MathUtils.lerp(from.y, to.y, 0.55), from.z),
        new THREE.Vector3(to.x, THREE.MathUtils.lerp(from.y, to.y, 0.8), to.z), to,
      ] : [
        from, from.clone().lerp(to, 0.5).add(new THREE.Vector3(0, kind === "region" ? 0.02 : 0.25, 0)), to,
      ]);
      const color = kind === "region" ? 0xe4d4a9 : kind === "interior" ? 0xe8c474 : spaceKindColors[kind];
      const dashed = kind === "special" || kind === "interior";
      const material = dashed ? new THREE.LineDashedMaterial({
        color, dashSize: kind === "special" ? 0.16 : 0.07, gapSize: 0.1,
        transparent: true, opacity: 0.4, depthWrite: false,
      }) : new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false });
      const root = new THREE.Group();
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(42)), material);
      if (dashed) line.computeLineDistances();
      line.renderOrder = 48; root.add(line);
      if (kind !== "region") {
        for (const point of [from, to]) {
          const ring = new THREE.Mesh(new THREE.RingGeometry(0.045, 0.075, 24),
            new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5,
              side: THREE.DoubleSide, depthWrite: false }));
          ring.rotation.x = -Math.PI / 2; ring.position.copy(point); ring.renderOrder = 49;
          root.add(ring);
        }
      }
      mapGroup.add(root);
      overviewLinksRef.current.push({ root, line, fromSpaceId, toSpaceId, kind, fromRegionId, toRegionId });
    };
    mapPortals.forEach((portal) => {
      const parent = layoutById.get(portal.parentSpaceId);
      const child = layoutById.get(portal.childSpaceId);
      if (!parent || !child) return;
      const from = getSceneMarkerPosition(parent, portal.sourceSceneId);
      const to = getSceneMarkerPosition(child, portal.targetSceneId);
      addOverviewLink(from, to, parent.space.id, child.space.id, child.space.kind);
    });
    if (!showPlanningTopology && connections) {
      const places = new Map(connections.places.map((place) => [place.id, place]));
      const emitted = new Set<string>();
      for (const link of connections.links) {
        const from = places.get(link.from), to = places.get(link.to);
        if (!from || !to || from.spaceId !== to.spaceId || from.regionId === to.regionId) continue;
        const key = JSON.stringify([from.regionId, to.regionId].sort());
        if (emitted.has(key)) continue;
        const layout = layoutById.get(from.spaceId);
        if (!layout) continue;
        const a = getSceneMarkerLocalPosition(layout, from.id), b = getSceneMarkerLocalPosition(layout, to.id);
        if (!a || !b) continue;
        emitted.add(key);
        addOverviewLink(a.add(layout.position), b.add(layout.position), from.spaceId, to.spaceId, "region", from.regionId, to.regionId);
      }
    }

    if (travelMode) travelLayerRef.current = createTravelMapLayer(container, mapGroup, planeMeshes, () => travelRef.current!);
    planeMeshesRef.current = planeMeshes;
    markerCalloutsBySpaceRef.current = markerCalloutsBySpace;
    regionLabelsBySpaceRef.current = regionLabelsBySpace;
    outlineBySpaceRef.current = outlines;
    labelBySpaceRef.current = labels;

    const initialVisibleSpaceId = compact ? selectedSpaceId : focusedSpaceIdRef.current;
    regionLabelsBySpace.forEach((spaceLabels, spaceId) => {
      spaceLabels.forEach((label) => {
        label.visible = !travelMode && spaceId === initialVisibleSpaceId;
        (label.material as THREE.SpriteMaterial).opacity = spaceId === initialVisibleSpaceId ? 1 : 0;
      });
    });
    outlines.forEach((outline, spaceId) => {
      outline.visible = spaceId === selectedSpaceId || spaceId === focusedSpaceIdRef.current;
    });

    const min = new THREE.Vector3(Infinity, Infinity, Infinity);
    const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    layouts.forEach((layout) => {
      min.min(layout.position.clone().add(new THREE.Vector3(-layout.width / 2, -0.2, -layout.depth / 2)));
      max.max(layout.position.clone().add(new THREE.Vector3(layout.width / 2, 0.8, layout.depth / 2)));
    });
    const center = min.clone().add(max).multiplyScalar(0.5);
    const radius = Math.max(
      compact ? 13 : 7.8,
      max.clone().sub(min).length() * (compact ? 0.92 : 0.74),
    );
    overviewRef.current = { target: center, radius };
    orbitRef.current = {
      theta: overviewTheta,
      phi: overviewPhi,
      radius,
      target: center.clone(),
    };

    let initialResize = true;
    let restoredViewState = false;
    let lastWidth = 0, lastHeight = 0;
    const resize = () => {
      if (studioRef.current?.suspended) {
        // The observer already consumed this size change. It will not notify
        // us again just because the studio tab became active.
        pendingStudioResize.current = resize;
        return;
      }
      pendingStudioResize.current = null;
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, rect.width);
      const height = Math.max(1, rect.height);
      if (width === lastWidth && height === lastHeight) return;
      lastWidth = width;
      lastHeight = height;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (!compact) {
        const direction = new THREE.Vector3(Math.sin(overviewTheta) * Math.cos(overviewPhi), Math.sin(overviewPhi), Math.cos(overviewTheta) * Math.cos(overviewPhi));
        const right = new THREE.Vector3(Math.cos(overviewTheta), 0, -Math.sin(overviewTheta));
        const up = direction.clone().cross(right), tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        let fit = 0;
        for (const layout of layouts) {
          for (const x of [-layout.width / 2, layout.width / 2]) for (const y of [-0.34, 0.7]) for (const z of [-layout.depth / 2 - 0.25, layout.depth / 2]) {
            const p = layout.position.clone().add(new THREE.Vector3(x, y, z)).sub(center);
            fit = Math.max(fit, p.dot(direction) + Math.max(Math.abs(p.dot(right)) / (tangent * camera.aspect), Math.abs(p.dot(up)) / tangent));
          }
        }
        overviewRef.current = { target: center.clone(), radius: Math.max(7.8, fit * 1.12) };
      }
      if (travelMode && !initialResize) {
        orbitRef.current = { theta: overviewTheta, phi: overviewPhi,
          radius: overviewRef.current.radius, target: overviewRef.current.target.clone() };
      }
      if (initialResize) {
        if (creationMode && creationViewRef.current) {
          const saved = creationViewRef.current;
          orbitRef.current = { ...saved.orbit, target: saved.orbit.target.clone() };
          focusedSpaceIdRef.current = saved.focusedSpaceId;
          setFocusedSpaceId(saved.focusedSpaceId);
          if (saved.focusedSpaceId && spatialSpacesRef.current.has(saved.focusedSpaceId)) {
            detailModeRef.current = true;
            setDetailMode(true);
          }
          restoredViewState = true;
        }
        if (!restoredViewState && viewStateStorageKey) {
          try {
            const raw = window.sessionStorage.getItem(viewStateStorageKey);
            const saved = raw ? JSON.parse(raw) as {
              overviewVersion?: number;
              theta?: number;
              phi?: number;
              radius?: number;
              target?: unknown;
              focusedSpaceId?: string | null;
            } : null;
            const target = Array.isArray(saved?.target) && saved.target.length === 3
              ? saved.target.map(Number)
              : null;
            if (
              saved &&
              saved.overviewVersion === OVERVIEW_LAYOUT_VERSION &&
              Number.isFinite(saved.theta) &&
              Number.isFinite(saved.phi) &&
              Number.isFinite(saved.radius) &&
              target?.every(Number.isFinite)
            ) {
              orbitRef.current = {
                theta: Number(saved.theta),
                phi: Math.max(0.08, Math.min(1.28, Number(saved.phi))),
                radius: Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, Number(saved.radius))),
                target: new THREE.Vector3(target[0], target[1], target[2]),
              };
              if (saved.focusedSpaceId && layoutById.has(saved.focusedSpaceId)) {
                focusedSpaceIdRef.current = saved.focusedSpaceId;
                setFocusedSpaceId(saved.focusedSpaceId);
                if (spatialSpacesRef.current.has(saved.focusedSpaceId)) {
                  detailModeRef.current = true;
                  setDetailMode(true);
                }
              }
              restoredViewState = true;
            }
          } catch {
            // Ignore malformed or unavailable session state and use the normal initial view.
          }
        }
        if (!restoredViewState && compact) {
          const layout = layouts[0];
          const tile = layout?.tiles[0];
          if (layout && tile) {
            const verticalFov = THREE.MathUtils.degToRad(camera.fov);
            const fitHeight = layout.tileSize / Math.max(0.01, 2 * Math.tan(verticalFov / 2));
            const fitWidth = layout.tileSize / Math.max(
              0.01,
              2 * Math.tan(verticalFov / 2) * Math.max(0.45, camera.aspect),
            );
            const compactRadius = Math.max(MIN_RADIUS, Math.max(fitHeight, fitWidth) * 1.04);
            const compactTarget = layout.position.clone().add(getTileCenter(layout, tile));
            overviewRef.current = { target: compactTarget.clone(), radius: compactRadius };
            orbitRef.current = {
              theta: SPACE_FOCUS_THETA,
              phi: SPACE_FOCUS_PHI,
              radius: compactRadius,
              target: compactTarget,
            };
          }
        } else if (!restoredViewState && initialFocusRegionId && (creationMode || planningMode)) {
          const layout = layouts.find((candidate) =>
            candidate.tiles.some((tile) => tile.regionId === initialFocusRegionId),
          );
          const tile = layout?.tiles.find((candidate) => candidate.regionId === initialFocusRegionId);
          if (layout && tile) {
            const verticalFov = THREE.MathUtils.degToRad(camera.fov);
            const fitHeight = layout.tileSize / Math.max(0.01, 2 * Math.tan(verticalFov / 2));
            const fitWidth = layout.tileSize / Math.max(
              0.01,
              2 * Math.tan(verticalFov / 2) * Math.max(0.45, camera.aspect),
            );
            const focusRadius = Math.max(MIN_RADIUS, Math.max(fitHeight, fitWidth) * 0.96);
            orbitRef.current = {
              theta: creationMode ? INITIAL_THETA : SPACE_FOCUS_THETA,
              phi: creationMode ? INITIAL_PHI : SPACE_FOCUS_PHI,
              radius: creationMode ? focusRadius * 2 : focusRadius,
              target: layout.position.clone().add(getTileCenter(layout, tile)),
            };
            focusedSpaceIdRef.current = layout.space.id;
            setFocusedSpaceId(layout.space.id);
          } else orbitRef.current.radius = overviewRef.current.radius;
        } else if (!restoredViewState && (chronicleDockMode || initialDetailSpaceId)) {
          // The gameplay dock opens a region, not the entire layer. Keep the sleep
          // atlas and explicit event previews independent of the player's position.
          const regionId = initialDetailSpaceId && !chronicleDockMode && !eventPreview ? initialFocusRegionId : null;
          const explicitLayout = initialDetailSpaceId ? layoutById.get(initialDetailSpaceId) : undefined;
          const regionLayout = regionId && !explicitLayout?.tiles.some(tile => tile.regionId === regionId)
            ? layouts.find(layout => layout.tiles.some(tile => tile.regionId === regionId)) : undefined;
          const currentLayout = currentMapSpaceId ? layoutById.get(currentMapSpaceId) : undefined;
          const preferredId =
            regionLayout?.space.id || explicitLayout?.space.id ||
            (currentLayout && currentLayout.space.kind !== "interior" ? currentLayout.space.id : null) ||
            layouts.find((l) => l.space.kind !== "interior")?.space.id ||
            (activeMapSpaceId && layoutById.has(activeMapSpaceId) ? activeMapSpaceId : null) ||
            layouts[0]?.space.id ||
            null;
          const preferredLayout = preferredId ? layoutById.get(preferredId) : undefined;
          if (preferredLayout) {
            const tile = regionId ? preferredLayout.tiles.find(tile => tile.regionId === regionId) : undefined;
            setSelectedRegionId(tile?.regionId || null);
            focusedSpaceIdRef.current = preferredLayout.space.id;
            setFocusedSpaceId(preferredLayout.space.id);
            autoFocusRef.current = false;
            restorePhotoViewRef.current = false;
            orbitRef.current = {
              theta: SPACE_FOCUS_THETA,
              phi: SPACE_FOCUS_PHI,
              radius: tile ? getRegionFitRadius(preferredLayout) : getSpaceFitRadius(preferredLayout),
              target: tile ? preferredLayout.position.clone().add(getTileCenter(preferredLayout, tile))
                : preferredLayout.position.clone(),
            };
            if (spatialSpacesRef.current.has(preferredLayout.space.id)) {
              detailModeRef.current = true;
              setDetailMode(true);
            }
          } else {
            orbitRef.current.radius = overviewRef.current.radius;
          }
        } else if (!restoredViewState) {
          orbitRef.current.radius = overviewRef.current.radius;
        }
        // Choose the actual layer and materials before the first draw instead
        // of rendering an unconfigured overview behind the studio.
        initialResize = false;
        visualStateRef.current();
        if (
          !focusedSpaceIdRef.current ||
          !detailModeRef.current ||
          !spatialSpacesRef.current.has(focusedSpaceIdRef.current)
        ) {
          finishOpening();
        }
      }
      updateCamera();
    };
    // Sync the studio controls once, after the camera has its real size. The
    // first studio render is requested by the sync effect below.
    resize();
    if (compact || creationMode || studioMode || travelMode || planningMode || !detailModeRef.current ||
        !focusedSpaceIdRef.current || !spatialSpacesRef.current.has(focusedSpaceIdRef.current)) ensureAtlas.current?.();
    if (openingRef.current && detailModeRef.current && !creationMode && !studioMode) {
      const restoredSpace = focusedSpaceIdRef.current;
      prepareReturn = prepareMapReturn(renderer, camera, scene, () => !disposed && detailModeRef.current &&
        focusedSpaceIdRef.current === restoredSpace && !!restoredSpace && spatialSpacesRef.current.has(restoredSpace));
      for (const outline of outlines.values()) prepareReturn.enqueue("outline", outline);
    }
    if (creationMode) {
      creationEntries.forEach(entry => {
        entry.objects = mapGroup.children.filter(object => object.userData.tileId === entry.tile.id);
      });
      creationControllerRef.current = createWorldCreation3D({
        stage: container, camera, scene, entries: creationEntries,
        getControls: () => creationRef.current!, render: () => renderRef.current(),
      });
      renderRef.current();
    }
    if (studioMode) {
      studioControllerRef.current = createStudioMap3D({
        stage: container, camera, scene, entries: studioEntries,
        getControls: () => studioRef.current!, render: () => renderRef.current(), layerGap: LAYER_GAP,
      });
    }
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    return () => {
      disposed = true;
      stopQuality();
      pendingTiles.length = 0;
      ensureAtlas.current = null;
      reliefQueue.dispose();
      prepareReturn?.dispose();
      colorQueue?.dispose();
      if (assetFrame !== undefined) cancelAnimationFrame(assetFrame);
      if (creationMode) {
        creationViewRef.current = { orbit: { ...orbitRef.current, target: orbitRef.current.target.clone() },
          focusedSpaceId: focusedSpaceIdRef.current };
      }
      creationControllerRef.current?.dispose();
      creationControllerRef.current = null;
      studioControllerRef.current?.dispose();
      studioControllerRef.current = null;
      pendingStudioResize.current = null;
      handoffSequenceRef.current++;
      if (handoffTimerRef.current !== null) window.clearTimeout(handoffTimerRef.current);
      clearBridge();
      observer.disconnect();
      stopDamping();
      if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
      visualTransitionRef.current = null;
      if (persistViewStateTimerRef.current !== null) {
        window.clearTimeout(persistViewStateTimerRef.current);
        persistViewStateTimerRef.current = null;
      }
      travelLayerRef.current?.dispose();
      travelLayerRef.current = null;
      disposeObject3D(mapGroup, lease.keepers);
      labelOcclusion?.dispose();
      if (terrainShadow) renderer.domElement.removeEventListener("webglcontextrestored", terrainShadow.invalidate);
      sunMoonLight?.shadow.dispose();
      renderRef.current = () => {};
      renderer.domElement.remove();
      releaseMapRenderer(lease, loadedTextures > 0 && !!displayProfile().returnMs);
      if (!displayProfile().returnMs) mapColorTiles.clear();
      else if (!compact && loadedTextures) mapColorTiles.prepareForReuse();
      spaceLabelLayer.remove();
      spaceButtonMetaRef.current.clear();
      rendererRef.current = null;
      cameraRef.current = null;
      sceneRef.current = null;
      mapGroupRef.current = null;
      sunMoonLightRef.current = null;
      hemiLightRef.current = null;
      planeMeshesRef.current = [];
      markerCalloutsBySpaceRef.current = new Map();
      regionLabelsBySpaceRef.current = new Map();
      outlineBySpaceRef.current = new Map();
      labelBySpaceRef.current = new Map();
      overviewLinksRef.current = [];
    };
  // Region counts and new array identities do not change map geometry. Only
  // rebuild for the content signatures above, preserving the live camera.
  }, stageDependencies);

  useEffect(() => {
    // Also covers a lost photo layer and camera-driven focus changes. resize()
    // may have promoted the initial view to detail before React's next render.
    if (!detailModeRef.current || !focusedSpaceIdRef.current ||
        !spatialSpacesRef.current.has(focusedSpaceIdRef.current)) ensureAtlas.current?.();
  }, [spatialActive, focusedSpaceId, spatialSpaceIds]);

  useEffect(() => {
    if (!suspended) return;
    stopDamping();
    dragRef.current = null;
    setSearchOpen(false);
    setHoveredRegionId(null);
    setHoveredSceneId(null);
    setHoveredSpaceId(null);
  }, [suspended]);

  useEffect(() => {
    if (suspended) return;
    pendingStudioResize.current?.();
    studioControllerRef.current?.sync();
  }, [...stageDependencies, studio, selectedRegionId, suspended]);

  useEffect(() => { if (travel) renderRef.current(); }, [stageReady, travel]);

  useEffect(() => {
    if (creation?.disabled || creation?.tool !== "arrange") creationControllerRef.current?.cancel();
    creationControllerRef.current?.sync();
  }, [stageReady, creation]);

  useEffect(() => {
    if (suspended || visualTransitionRef.current) return;
    applyMapVisualState();
    renderRef.current();
  }, [stageReady, suspended, compact, currentMapSpaceId, currentSceneId, effectiveDayNightEnabled, effectiveMapMinutes, focusedSpaceId, hoveredRegionId, hoveredSceneId, hoveredSpaceId, selectedRegionId, selectedSceneId, selectedSpaceId, layouts, spatialSpaceIds]);

  useEffect(() => {
    if (!labelBySpaceRef.current.size) return;
    labelBySpaceRef.current.forEach((label, spaceId) => {
      const layout = layoutById.get(spaceId);
      if (!layout) return;
      label.visible = !compact && !focusedSpaceId;
      const material = label.material as THREE.SpriteMaterial;
      const nextTexture = makeSpaceLabelTexture(
        layout.space,
        spaceId === selectedSpaceId,
        spaceId === currentMapSpaceId,
      );
      if (!nextTexture) return;
      material.map?.dispose();
      material.map = nextTexture;
      material.needsUpdate = true;
    });
    renderRef.current();
  }, [
    stageReady,
    compact,
    currentMapSpaceId,
    focusedSpaceId,
    layoutById,
    selectedSpaceId,
  ]);

  useEffect(() => {
    const changed = previousActiveMapSpaceIdRef.current !== activeMapSpaceId;
    previousActiveMapSpaceIdRef.current = activeMapSpaceId;
    // Follow editor selections without pulling manual overview navigation back into a layer.
    if ((planningMode || creationMode) && changed && activeMapSpaceId && focusedSpaceIdRef.current !== activeMapSpaceId) {
      spaceFocusActionRef.current(activeMapSpaceId);
    }
  }, [activeMapSpaceId, planningMode, creationMode]);

  useEffect(() => {
    if (suspended || compact || disabled) return undefined;
    const renderer = rendererRef.current;
    const camera = cameraRef.current;
    const interactionElement = containerRef.current;
    if (!renderer || !camera || !interactionElement) return undefined;
    const canvas = renderer.domElement;
    const pointers = new Map<number, THREE.Vector2>();
    let pinch = 0, pinching = false;
    const isSpaceLabelTarget = (target: EventTarget | null) => target instanceof Element
      && Boolean(target.closest(".wg-map-space-label, .wg-travel-map-node"));

    const pickMapTarget = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointerRef.current.x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointerRef.current.y = -(((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
      raycasterRef.current.setFromCamera(pointerRef.current, camera);
      if (focusedSpaceId) {
        const markerHit = raycasterRef.current.intersectObjects(
          (markerCalloutsBySpaceRef.current.get(focusedSpaceId) || [])
            .filter((callout) => callout.root.visible)
            .flatMap((callout) => callout.labelSprite.visible && callout.labelMaterial.visible
              ? [callout.labelSprite, callout.hitTarget]
              : [callout.hitTarget]),
          false,
        )[0];
        const sceneId = String(markerHit?.object.userData.sceneId || "");
        if (sceneId) {
          return {
            mapSpaceId: focusedSpaceId,
            regionId: String(markerHit?.object.userData.regionId || ""),
            sceneId,
          };
        }
      }
      const hit = pickMapSurface(event);
      const mapSpaceId = String(hit?.object.userData.mapSpaceId || "");
      if (!mapSpaceId) return null;
      return {
        mapSpaceId,
        regionId: String(hit?.object.userData.regionId || ""),
        sceneId: "",
      };
    };

    const onPointerDown = (event: PointerEvent) => {
      if (zoomGateRef.current.locked) return;
      pointers.set(event.pointerId, new THREE.Vector2(event.clientX, event.clientY));
      if (pointers.size > 1) {
        creationControllerRef.current?.cancel();
        for (const pointerId of pointers.keys()) interactionElement.setPointerCapture(pointerId);
        pinching = true; dragRef.current = null;
        pinch = [...pointers.values()][0].distanceTo([...pointers.values()][1]);
        return;
      }
      if (isSpaceLabelTarget(event.target)) return;
      interactionElement.setPointerCapture(event.pointerId);
      if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
      animationRef.current = null; visualTransitionRef.current = null; setCameraMoving(false);
      if (creationControllerRef.current?.down(event) || studioControllerRef.current?.down(event)) {
        dragRef.current = null;
        interactionElement.focus({ preventScroll: true });
        return;
      }
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        moved: false,
        studioSceneId: event.target instanceof Element ? event.target.closest<HTMLElement>("[data-studio-scene]")?.dataset.studioScene : undefined,
        mode: event.button === 2 || event.shiftKey ? "pan" : "orbit",
      };
      canvas.style.cursor = "grabbing";
    };
    const onPointerMove = (event: PointerEvent) => {
      if (pointers.has(event.pointerId)) pointers.set(event.pointerId, new THREE.Vector2(event.clientX, event.clientY));
      if (pinching) {
        if (pointers.size === 2) {
          const [a, b] = [...pointers.values()], distance = a.distanceTo(b);
          if (pinch > 0 && distance > 0) zoomBy(pinch / distance,
            { clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 }, "pinch");
          pinch = distance;
        }
        return;
      }
      if (creationControllerRef.current?.move(event) || studioControllerRef.current?.move(event)) return;
      const drag = dragRef.current;
      if (drag?.pointerId === event.pointerId) {
        const dx = event.clientX - drag.lastX;
        const dy = event.clientY - drag.lastY;
        drag.moved = drag.moved || Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 3;
        drag.lastX = event.clientX;
        drag.lastY = event.clientY;
        const useSmooth = !compact && !creationMode;
        const target = useSmooth ? getDampedTarget() : orbitRef.current;
        if (drag.mode === "pan") {
          const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
          const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
          const factor = target.radius / Math.max(280, canvas.clientHeight) * 1.25;
          target.target.addScaledVector(right, -dx * factor);
          target.target.addScaledVector(up, dy * factor);
        } else {
          target.theta -= dx * 0.007;
          target.phi = Math.max(0.08, Math.min(1.28, target.phi + dy * 0.0055));
        }
        if (useSmooth) {
          ensureDampingLoop();
        } else {
          updateCamera();
          releaseFocusIfCameraDrifted();
        }
        return;
      }
      if (isSpaceLabelTarget(event.target)) return;
      const target = pickMapTarget(event);
      setHoveredSceneId((current) => current === target?.sceneId ? current : target?.sceneId || null);
      setHoveredRegionId((current) => current === target?.regionId ? current : target?.regionId || null);
      setHoveredSpaceId((current) => current === target?.mapSpaceId ? current : target?.mapSpaceId || null);
      canvas.style.cursor = target ? "pointer" : "grab";
    };
    const onPointerUp = (event: PointerEvent) => {
      pointers.delete(event.pointerId);
      if (interactionElement.hasPointerCapture(event.pointerId)) interactionElement.releasePointerCapture(event.pointerId);
      if (pinching) {
        if (!pointers.size) { pinching = false; pinch = 0; }
        return;
      }
      if (creationControllerRef.current?.up(event) || studioControllerRef.current?.up(event)) return;
      if (isSpaceLabelTarget(event.target)) return;
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      dragRef.current = null;
      canvas.style.cursor = "grab";
      if (drag.studioSceneId) {
        if (!drag.moved && event.type === "pointerup" && event.button === 0) studioSelectRef.current?.(drag.studioSceneId);
        return;
      }
      if (creationMode) {
        if (!drag.moved && event.type === "pointerup" && event.button === 0) creationControllerRef.current?.select(event);
        return;
      }
      if (!drag.moved && event.type === "pointerup" && event.button === 0 && studioControllerRef.current?.click(event)) return;
      if (!drag.moved && event.type === "pointerup") {
        const target = pickMapTarget(event);
        if (travelMode && target?.regionId) {
          const node = travelRef.current?.nodes.find(n => n.regionId === target.regionId);
          if (node?.interactive) travelRef.current?.onSelect(target.regionId);
        } else if (studioRef.current && !studioRef.current.enabled && target?.regionId) {
          focusRegion(target.mapSpaceId, target.regionId);
          onSelectRegion?.("");
        } else if (target?.sceneId && focusedSpaceId === target.mapSpaceId && onVisitScene) {
          if (selectedSceneId === target.sceneId && target.sceneId !== currentSceneId) {
            setSelectedSceneId(null);
            onVisitScene(target.sceneId, { clientX: event.clientX, clientY: event.clientY });
          } else {
            setSelectedSceneId(target.sceneId);
          }
        } else if (target?.sceneId && focusedSpaceId === target.mapSpaceId) {
          setSelectedSceneId(target.sceneId);
        } else if (target?.regionId && !focusedSpaceId) {
          focusSpace(target.mapSpaceId, undefined, undefined, true);
        } else if (target?.regionId && focusedSpaceId === target.mapSpaceId) {
          if (!detailModeRef.current && spatialSpacesRef.current.has(target.mapSpaceId)) {
            focusSpace(target.mapSpaceId, target.regionId, undefined, true);
          } else {
            focusRegion(target.mapSpaceId, target.regionId);
          }
          onSelectRegion?.(target.regionId);
        } else if (target?.mapSpaceId) {
          focusSpace(target.mapSpaceId, undefined, undefined, true);
        }
      }
    };
    const onPointerLeave = () => {
      setHoveredSceneId(null);
      setHoveredRegionId(null);
      setHoveredSpaceId(null);
      if (!dragRef.current) canvas.style.cursor = "grab";
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (creationControllerRef.current?.dragging || studioControllerRef.current?.dragging) return;
      if (event.deltaY) zoomBy(Math.exp(THREE.MathUtils.clamp(
        event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1), -250, 250,
      ) * 0.002), event, "wheel");
    };
    const onContextMenu = (event: MouseEvent) => event.preventDefault();

    interactionElement.addEventListener("pointerdown", onPointerDown);
    interactionElement.addEventListener("pointermove", onPointerMove);
    interactionElement.addEventListener("pointerup", onPointerUp);
    interactionElement.addEventListener("pointercancel", onPointerUp);
    interactionElement.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("contextmenu", onContextMenu);
    return () => {
      interactionElement.removeEventListener("pointerdown", onPointerDown);
      interactionElement.removeEventListener("pointermove", onPointerMove);
      interactionElement.removeEventListener("pointerup", onPointerUp);
      interactionElement.removeEventListener("pointercancel", onPointerUp);
      interactionElement.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", onContextMenu);
    };
  }, [
    stageReady,
    suspended,
    compact,
    creationMode,
    travelMode,
    currentSceneId,
    disabled,
    focusedSpaceId,
    layoutById,
    onSelectMapSpace,
    onSelectRegion,
    planningMode,
    onVisitScene,
    selectedRegionId,
    selectedSceneId,
  ]);

  const allowAtlasUi = !creationMode && (!planningMode || studioMode);

  const atlasBackground = !compact && !travelMode && allowAtlasUi;
  useAtlasDust(dustCanvasRef, atlasBackground && !suspended, spatialActive && spatialPhase === "detail");

  useEffect(() => {
    if (suspended || !searchOpen) return;
    const timer = window.setTimeout(() => searchInputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [searchOpen, suspended]);

  useEffect(() => {
    if (suspended || compact || travelMode || !allowAtlasUi) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const inInput = Boolean(target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable));
      if (event.key === "Escape" && searchOpen) {
        event.preventDefault();
        event.stopPropagation();
        setSearchOpen(false);
        return;
      }
      if (!inInput && event.key === "/") {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [suspended, compact, travelMode, allowAtlasUi, searchOpen]);

  const canSearch = searchOpen && !compact && !travelMode && allowAtlasUi;
  const needsAtlas = Boolean(eventPreview) || canSearch || searchCharacters.length > 0 || liveWorldEvents.some(event => event.status !== "completed");
  const atlas = useMemo(() => needsAtlas ? buildAtlasIndex(layouts, connections?.places) : null,
    [needsAtlas, layouts, connections?.places]);
  const { mapped, characterCountByRegion, characterCountBySpace } = useMemo(
    () => locateAtlasCharacters(atlas, searchCharacters), [atlas, searchCharacters]);
  const mappedCharacterCount = mapped.length;
  const { eventCountByRegion, eventCountBySpace, eventCountByLayer } = useMemo(
    () => countAtlasEvents(atlas, liveWorldEvents), [atlas, liveWorldEvents]);

  // Keep 3D overview leader plaques' event & current-location indicators synchronized without rebuilding WebGL.
  useEffect(() => {
    if (!spaceButtonMetaRef.current.size) return;
    const currentLayout = currentMapSpaceId ? layoutById.get(currentMapSpaceId) : undefined;
    const currentLayer = typeof currentLayout?.space.layer === "number" ? currentLayout.space.layer : null;
    let changed = false;
    spaceButtonMetaRef.current.forEach((meta) => {
      const hasEvents = (eventCountByLayer.get(meta.layer) || 0) > 0;
      const isHere = Boolean(
        currentMapSpaceId && (
          meta.spaceId === currentMapSpaceId ||
          (currentLayer !== null && meta.layer === currentLayer)
        ),
      );
      if (meta.eventDot.hidden === hasEvents) {
        meta.eventDot.hidden = !hasEvents;
        changed = true;
      }
      if (meta.hereDot.hidden === isHere) {
        meta.hereDot.hidden = !isHere;
        changed = true;
      }
      meta.button.dataset.current = String(isHere);
    });
    if (changed && !focusedSpaceIdRef.current) {
      renderRef.current();
    }
  }, [stageReady, eventCountByLayer, currentMapSpaceId, layoutById]);
  const searchResults = useMemo(() => canSearch && atlas
    ? searchAtlas(atlas, mapped, { searchQuery, searchTab, currentSceneId, studioMode, studioScenes }) : [],
    [canSearch, atlas, mapped, searchQuery, searchTab, currentSceneId, studioMode, studioScenes]);

  const handleSelectSearchHit = (hit: (typeof searchResults)[number]) => {
    setExpandedLayers((prev) => ({ ...prev, [hit.layer]: true }));
    if (hit.kind === "character") setShowCharacterPins(true);
    setSearchOpen(false);
    if (studioMode) {
      focusSpace(hit.spaceId, hit.regionId, undefined, true);
      if (hit.studioSceneId && onStudioScene) {
        onStudioScene(hit.studioSceneId);
      } else if (hit.kind === "place" && studioScenes?.length && onStudioScene) {
        const matched = studioScenes.find(
          (scene) => scene.regionId === hit.regionId && scene.name.trim() === hit.title.trim(),
        );
        if (matched) onStudioScene(matched.id);
        else if (hit.regionId) onSelectRegion?.(hit.regionId);
      } else if (hit.regionId) {
        onSelectRegion?.(hit.regionId);
      }
      return;
    }
    if (hit.placeId && spatialActive && focusedSpaceId === hit.spaceId) {
      setPendingSearchPlaceId(null);
      setSelectedRegionId(hit.regionId);
      sendSpatialCommand(`place:${hit.placeId}`);
      return;
    }
    setPendingSearchPlaceId(spatialSpaceIds.has(hit.spaceId) ? hit.placeId || null : null);
    focusSpace(hit.spaceId, hit.regionId, undefined, true, hit.placeId);
  };

  // One camera move per reveal or explicit re-focus. Never select/enter a scene on the player's behalf.
  const shownPreview = useRef("");
  useEffect(() => {
    if (!eventPreview) { shownPreview.current = ""; return; }
    if (shownPreview.current === eventPreview.key || !atlas || opening || disabled) return;
    const place = locateAtlasEvent(atlas, eventPreview);
    if (!place) return;
    if (spatialSpaceIds.has(place.spaceId)) {
      if (!spatialActive || focusedSpaceId !== place.spaceId) {
        setPendingSearchPlaceId(null);
        focusSpace(place.spaceId, place.regionId);
        return;
      }
      // Cross-layer navigation must finish loading the new detail view before sending a command.
      if (spatialPhase !== "detail") return;
      setSelectedRegionId(place.regionId);
      sendSpatialCommand(`preview:${place.placeId}`);
    } else {
      focusSpace(place.spaceId, place.regionId, undefined, true, place.placeId);
      setSelectedSceneId(null);
    }
    shownPreview.current = eventPreview.key;
  }, [eventPreview, atlas, opening, disabled, spatialSpaceIds, spatialActive, focusedSpaceId, spatialPhase]);

  if (!layouts.length) return null;
  const selectedLayout = focusedSpaceId ? layoutById.get(focusedSpaceId) : null;
  const expandedTile = studio && !studio.enabled && selectedLayout?.tiles.find(tile => tile.regionId === selectedRegionId);
  const orderedLayouts = layouts
    .slice()
    .sort(
      (left, right) =>
        right.position.y - left.position.y ||
        Number(left.space.depth || 0) - Number(right.space.depth || 0) ||
        Number(left.space.createdAt || 0) - Number(right.space.createdAt || 0),
    );

  return (
    <div
      ref={rootRef}
      className="wg-layered-map-root"
      data-testid={compact ? "layered-map-compact" : chronicleDockMode ? "chronicle-layered-map-view" : "layered-map-view"}
      data-compact={compact ? "true" : undefined}
      data-chronicle-dock={chronicleDockMode ? "true" : undefined}
      data-overview={!focusedSpaceId ? "true" : undefined}
      data-active-map-space-id={activeMapSpaceId || undefined}
      data-focused-map-space-id={focusedSpaceId || undefined}
      data-selected-region-id={selectedRegionId || undefined}
      data-planning-map={showPlanningTopology ? "true" : undefined}
      data-studio-map={studioMode ? "true" : undefined}
      data-creation-map={creationMode ? "true" : undefined}
      data-visible-textures={visibleTextureCount}
      data-navigation-phase={spatialActive ? spatialPhase : cameraMoving ? "overview-moving" : "overview"}
      data-opening={opening}
      aria-busy={opening}
    >
      {atlasBackground && (
        <canvas ref={dustCanvasRef} className="wg-atlas-dust-canvas" aria-hidden="true" />
      )}
      <div ref={containerRef} className="wg-layered-map-stage" tabIndex={creationMode ? 0 : undefined}
        aria-label={creationMode ? "三维世界创作" : undefined} style={{ visibility: opening ? "hidden" : undefined }}>
        {expandedTile && selectedLayout && studioScenes && onStudioScene && <StudioSceneMap
          // A drawn tile carries the vision-placed markers; they beat the editor's blueprint grid.
          scenes={studioScenes.filter(scene => scene.regionId === expandedTile.regionId).map(scene => {
            const marker = expandedTile.markers?.find(m => m.sceneId === `creator_map_marker_${scene.id}` || m.label === scene.name);
            return marker ? { ...scene, markerX: marker.x, markerY: marker.y } : scene;
          })} regionName={expandedTile.name}
          center={selectedLayout.position.clone().add(getTileCenter(selectedLayout, expandedTile))} size={selectedLayout.tileSize}
          camera={cameraRef} redraw={sceneMapRedraw} activeId={studioActiveScene} select={onStudioScene} />}
      </div>
      {opening && <div className="wg-map-opening" role="status" aria-label="地图加载中">
        <LoaderCircle size={22} aria-hidden="true" />
      </div>}
      {spatialActive && (
        <div key={focusedSpaceId} className="wg-spatial-map-layer" data-phase={spatialPhase}
          inert={spatialPhase !== "detail"} style={{ opacity: spatialPhase === "detail" ? 1 : 0 }}>
        <SpatialIllustratedMapView
          reliefEnabled={reliefEnabled}
          tiles={spatialTiles}
          connections={connections}
          dayNight={{
            enabled: Boolean(effectiveDayNightEnabled && !compact && !travelMode && !creationMode && (!planningMode || studioMode)),
            totalMinutes: effectiveMapMinutes,
          }}
          regionLightModes={regionLightModes}
          spaceKind={focusedSpaceId ? layoutById.get(focusedSpaceId)?.space.kind : undefined}
          tileWorldSize={TILE_UNIT}
          characters={showCharacterPins && !creationMode && !planningMode ? searchCharacters : undefined}
          liveWorldEvents={!creationMode && !planningMode ? liveWorldEvents : undefined}
          spaceId={focusedSpaceId!}
          currentSceneId={currentSceneId}
          initialRegionId={
            chronicleDockMode
              ? selectedRegionId || undefined
              : selectedRegionId || (autoFocusRef.current && focusedSpaceId === currentMapSpaceId ? initialFocusRegionId : undefined)
          }
          initialSceneId={pendingSearchPlaceId}
          disabled={disabled}
          transitioning={spatialPhase !== "detail"}
          persistView={!chronicleDockMode}
          restoreView={chronicleDockMode ? false : restorePhotoViewRef.current}
          initialFrame={initialPhotoFrameRef.current}
          allowZoom={allowZoom}
          onZoomOut={() => resetOverview(true)}
          command={spatialCommand}
          hideRegionSelect={!creationMode && !planningMode}
          onSelectRegion={onSelectRegion}
          onVisitScene={onVisitScene}
          onFrame={(frame) => { photoFrameRef.current = frame; }}
          onReady={(frame, images) => {
            setPendingSearchPlaceId(null);
            photoReady(focusedSpaceId!, frame, images);
          }}
          onRegionChange={(id) => setSelectedRegionId(id || null)}
          onBrowseRegion={(spaceId, regionId) => focusSpace(spaceId, regionId)}
          onError={() => { ensureAtlas.current?.(); clearBridge(); setFailedSpatialSignature(spatialSignature); setSpatialPhase("entering"); finishOpening(); unlockZoom(); }}
        />
        </div>
      )}
      {travelMode && <div className="wg-layered-map-toolbar wg-travel-map-tools" aria-label="远行地图视角">
        <button title="放大地图" onClick={() => zoomBy(.8)}><ZoomIn size={18}/></button>
        <button title="缩小地图" onClick={() => zoomBy(1.25)}><ZoomOut size={18}/></button>
        <button title="看全图" onClick={() => resetOverview()}><LocateFixed size={18}/></button>
      </div>}
      {!compact && !travelMode && (
        <>
          {allowAtlasUi ? (() => {
            const groupsByLayer = new Map<number, SpaceLayout[]>();
            orderedLayouts.forEach((layout) => {
              const layer = typeof layout.space.layer === "number" ? layout.space.layer : 0;
              const list = groupsByLayer.get(layer) || [];
              list.push(layout);
              groupsByLayer.set(layer, list);
            });
            const placeById = connections
              ? new Map(connections.places.map((p) => [p.id, p]))
              : null;

            const layerGroups = [...groupsByLayer.entries()]
              .sort((a, b) => b[0] - a[0])
              .map(([layer, groupLayouts]) => {
                const primary = groupLayouts.find((item) => item.space.kind !== "interior") || groupLayouts[0];
                const code = layer > 0 ? `+${layer}` : `${layer}`;
                const primaryName = primary.space.layerName || primary.space.name || spaceLabel(primary.space);
                const seenKeys = new Set<string>();
                const regionChildren: Array<{
                  key: string;
                  label: string;
                  spaceId: string;
                  regionId?: string;
                  isHere: boolean;
                  isInterior?: boolean;
                }> = [];

                // Add concrete regions on the primary space of this layer.
                primary.tiles.forEach((tile) => {
                  const name = (tile.name || "").trim();
                  if (!name || seenKeys.has(`r:${tile.regionId || name}`)) return;
                  seenKeys.add(`r:${tile.regionId || name}`);
                  const hasCurrentScene = Boolean(
                    currentSceneId && tile.markers?.some((m) => m.sceneId === currentSceneId),
                  );
                  regionChildren.push({
                    key: `r:${primary.space.id}:${tile.regionId || tile.id}`,
                    label: name,
                    spaceId: primary.space.id,
                    regionId: tile.regionId,
                    isHere: hasCurrentScene,
                  });
                });

                // Nest interior/sibling spaces directly beneath their owning parent region when known.
                const findParentRegionId = (childSpaceId: string): string | undefined => {
                  const portal = mapPortals.find(
                    (p) => p.parentSpaceId === primary.space.id && p.childSpaceId === childSpaceId,
                  );
                  if (portal?.sourceSceneId) {
                    const sourceTile = primary.tiles.find((t) =>
                      t.markers?.some((m) => m.sceneId === portal.sourceSceneId),
                    );
                    if (sourceTile?.regionId) return sourceTile.regionId;
                  }
                  const planned = planningRegions.find(
                    (r) => (r.mapSpaceId || ROOT_MAP_SPACE_ID) === childSpaceId && r.parentRegionId,
                  );
                  if (planned?.parentRegionId) return planned.parentRegionId;
                  if (connections && placeById) {
                    for (const link of connections.links) {
                      const a = placeById.get(link.from);
                      const b = placeById.get(link.to);
                      if (a?.spaceId === primary.space.id && b?.spaceId === childSpaceId && a.regionId) {
                        return a.regionId;
                      }
                      if (b?.spaceId === primary.space.id && a?.spaceId === childSpaceId && b.regionId) {
                        return b.regionId;
                      }
                    }
                  }
                  return undefined;
                };

                const interiorsByParentRegion = new Map<string, typeof regionChildren>();
                const unattachedInteriors: typeof regionChildren = [];
                groupLayouts.forEach((item) => {
                  if (item.space.id === primary.space.id) return;
                  const subName = (item.space.name || spaceLabel(item.space)).trim();
                  if (!subName || seenKeys.has(`s:${item.space.id}`)) return;
                  seenKeys.add(`s:${item.space.id}`);
                  const entry = {
                    key: `s:${item.space.id}`,
                    label: subName,
                    spaceId: item.space.id,
                    isHere: item.space.id === currentMapSpaceId,
                    isInterior: true,
                  };
                  const parentRegionId = findParentRegionId(item.space.id);
                  if (parentRegionId && regionChildren.some((rc) => rc.regionId === parentRegionId)) {
                    const bucket = interiorsByParentRegion.get(parentRegionId) || [];
                    bucket.push(entry);
                    interiorsByParentRegion.set(parentRegionId, bucket);
                  } else {
                    unattachedInteriors.push(entry);
                  }
                });

                const children: typeof regionChildren = [];
                regionChildren.forEach((rc) => {
                  children.push(rc);
                  if (rc.regionId) {
                    const nested = interiorsByParentRegion.get(rc.regionId);
                    if (nested?.length) children.push(...nested);
                  }
                });
                children.push(...unattachedInteriors);

                // Hide redundant single child whose name duplicates the layer name itself.
                const filteredChildren =
                  children.length === 1 && children[0].label === primaryName ? [] : children;

                const isHere = groupLayouts.some((item) => item.space.id === currentMapSpaceId);
                const containsFocused = Boolean(
                  focusedSpaceId && groupLayouts.some((item) => item.space.id === focusedSpaceId),
                );
                return {
                  layer,
                  code,
                  label: primaryName,
                  primarySpaceId: primary.space.id,
                  spaceIds: groupLayouts.map((item) => item.space.id),
                  isHere,
                  containsFocused,
                  children: filteredChildren,
                };
              });

            return (
              <aside ref={galleryRef} className="wg-atlas-gallery-panel" aria-label="地图层界导航" data-testid="atlas-gallery-panel">
                <div className="wg-atlas-layer-list" role="tablist" aria-label="层界列表">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={!focusedSpaceId}
                    data-active={!focusedSpaceId ? "true" : undefined}
                    onClick={() => resetOverview()}
                    className="wg-atlas-layer-item"
                  >
                    <span className="wg-atlas-layer-code">ALL</span>
                    <span className="wg-atlas-layer-name">全部层界</span>
                  </button>
                  {layerGroups.map((group) => {
                    const isExpanded = Boolean(expandedLayers[group.layer]);
                    const hasChildren = group.children.length > 0;
                    const isPrimaryActive = focusedSpaceId === group.primarySpaceId && !selectedRegionId;
                    const isHoveredLayer = Boolean(
                      !focusedSpaceId &&
                      hoveredSpaceId &&
                      (hoveredSpaceId === group.primarySpaceId || group.spaceIds.includes(hoveredSpaceId)),
                    );
                    return (
                      <div key={group.layer} className="wg-atlas-layer-group">
                        <div
                          className="wg-atlas-layer-row"
                          data-active={isPrimaryActive || group.containsFocused ? "true" : undefined}
                          data-hl={isHoveredLayer ? "true" : undefined}
                          onPointerEnter={() => {
                            if (!focusedSpaceId) setHoveredSpaceId(group.primarySpaceId);
                          }}
                          onPointerLeave={() => {
                            if (!focusedSpaceId) {
                              setHoveredSpaceId((curr) => curr === group.primarySpaceId ? null : curr);
                            }
                          }}
                        >
                          <button
                            type="button"
                            role="tab"
                            aria-selected={isPrimaryActive}
                            onClick={() => {
                              setHoveredSpaceId(null);
                              if (hasChildren) {
                                setExpandedLayers((prev) => ({ ...prev, [group.layer]: true }));
                              }
                              focusSpace(group.primarySpaceId, undefined, undefined, true);
                            }}
                            className="wg-atlas-layer-main"
                          >
                            <span className="wg-atlas-layer-code">{group.code}</span>
                            <span className="wg-atlas-layer-name">{group.label}</span>
                            {(eventCountByLayer.get(group.layer) || 0) > 0 && (
                              <span
                                className="wg-atlas-event-tag"
                                data-testid="atlas-layer-event-tag"
                                title={`此层有 ${eventCountByLayer.get(group.layer)} 处正在发生的事件`}
                              >
                                事件
                              </span>
                            )}
                            {group.isHere && <span className="wg-atlas-layer-here" title="人物当前所在层" />}
                          </button>
                          {studioMode && onRenameLayer && (
                            <button
                              type="button"
                              aria-label={`修改${group.label}层名`}
                              title="修改层名"
                              onClick={(event) => {
                                event.stopPropagation();
                                const primarySpace = orderedLayouts.find((item) => item.space.id === group.primarySpaceId)?.space;
                                const changed = window.prompt("层名（留空只显示层号）", primarySpace?.layerName || "");
                                if (changed !== null) onRenameLayer(group.layer, changed.trim().slice(0, 60));
                              }}
                              className="wg-atlas-layer-toggle"
                            >
                              <Pencil size={11} />
                            </button>
                          )}
                          {hasChildren && (
                            <button
                              type="button"
                              aria-label={isExpanded ? `收起${group.label}` : `展开${group.label}`}
                              aria-expanded={isExpanded}
                              onClick={(event) => {
                                event.stopPropagation();
                                setExpandedLayers((prev) => ({
                                  ...prev,
                                  [group.layer]: !prev[group.layer],
                                }));
                              }}
                              className="wg-atlas-layer-toggle"
                            >
                              {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                            </button>
                          )}
                        </div>
                        {hasChildren && isExpanded && (
                          <div className="wg-atlas-sublist">
                            {group.children.map((child) => {
                              const childActive = child.regionId
                                ? focusedSpaceId === child.spaceId && selectedRegionId === child.regionId
                                : focusedSpaceId === child.spaceId;
                              return (
                                <button
                                  key={child.key}
                                  type="button"
                                  data-active={childActive ? "true" : undefined}
                                  data-interior={!child.regionId ? "true" : undefined}
                                  onClick={() => {
                                    focusSpace(child.spaceId, child.regionId, undefined, true);
                                    if (studioMode && child.regionId) {
                                      onSelectRegion?.(child.regionId);
                                    }
                                  }}
                                  className="wg-atlas-subitem"
                                >
                                  {!child.regionId ? (
                                    <span className="wg-atlas-subitem-interior-arrow" aria-hidden="true">↳</span>
                                  ) : (
                                    <span className="wg-atlas-subitem-dot" />
                                  )}
                                  <span className="wg-atlas-subitem-name">{child.label}</span>
                                  {(() => {
                                    const evCount = child.regionId
                                      ? eventCountByRegion.get(`${child.spaceId}:${child.regionId}`) || 0
                                      : eventCountBySpace.get(child.spaceId) || 0;
                                    return evCount > 0 ? (
                                      <span
                                        className="wg-atlas-event-tag"
                                        data-testid="atlas-region-event-tag"
                                        title={`此处有 ${evCount} 处正在发生的事件`}
                                      >
                                        事件
                                      </span>
                                    ) : null;
                                  })()}
                                  {showCharacterPins && (() => {
                                    const count = child.regionId
                                      ? characterCountByRegion.get(`${child.spaceId}:${child.regionId}`) || 0
                                      : characterCountBySpace.get(child.spaceId) || 0;
                                    return count > 0 ? (
                                      <span className="wg-atlas-subitem-count" title={`此处有 ${count} 位人物`}>
                                        {count}人
                                      </span>
                                    ) : null;
                                  })()}
                                  {child.isHere && <span className="wg-atlas-layer-here" title="当前所在" />}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </aside>
            );
          })() : (
            <nav className="wg-map-navigation" aria-label="地图层级路径">
              <button type="button" title="返回层级总览" aria-label="返回层级总览" onClick={() => resetOverview()}>
                <Globe2 size={15} aria-hidden="true" />世界
              </button>
              {selectedLayout && <>
                <ChevronRight size={12} aria-hidden="true" />
                <button type="button" title={`返回${selectedLayout.space.name}`} onClick={() => spatialActive ? sendSpatialCommand("reset") : focusSpace(selectedLayout.space.id)}>
                  {spaceLabel(selectedLayout.space)}
                </button>
              </>}
              <label className="wg-layered-map-space-selector">
              {!selectedLayout && <strong>空间</strong>}
              <select
                aria-label="地图空间"
                value={focusedSpaceId || ""}
                onChange={(event) => event.target.value ? focusSpace(event.target.value) : resetOverview()}
              >
                <option value="">层级总览</option>
                {orderedLayouts.map((layout) => (
                  <option key={layout.space.id} value={layout.space.id}>
                    {spaceLabel(layout.space)}
                    {layout.space.id === currentMapSpaceId ? " · 人物所在" : ""}
                  </option>
                ))}
              </select>
              <ChevronDown className="wg-layered-map-space-selector-chevron h-4 w-4" aria-hidden="true" />
              </label>
              {selectedLayout && onRenameLayer && <button type="button" onClick={() => {
                const changed = window.prompt("层名（留空只显示层号）", selectedLayout.space.layerName || "");
                if (changed !== null) onRenameLayer(selectedLayout.space.layer ?? 0, changed.trim().slice(0, 60));
              }}>改层名</button>}
              {selectedRegionId && <>
                <ChevronRight size={12} aria-hidden="true" />
                {studioMode && !studio?.enabled && <button type="button" onClick={() => onSelectRegion?.(selectedRegionId)}>区域介绍</button>}
                <span title={renderTiles.find((tile) => tile.regionId === selectedRegionId)?.name}>
                  {renderTiles.find((tile) => tile.regionId === selectedRegionId)?.name}
                </span>
              </>}
            </nav>
          )}

          {!creationMode && !planningMode && (
            <div className="wg-atlas-gallery-footer" aria-hidden="true">
              <span>{spatialActive ? "拖拽平移 · 滚轮缩放" : "拖拽旋转 · 滚轮缩放 · 点击层界聚焦"}</span>
            </div>
          )}

          <div className="wg-layered-map-toolbar" aria-label="层级地图视角控制">
            <button type="button" title="返回上一级" disabled={!focusedSpaceId || spatialPhase === "leaving"}
              onClick={() => selectedRegionId && focusedSpaceId
                ? spatialActive ? sendSpatialCommand("reset") : focusSpace(focusedSpaceId)
                : resetOverview()}>
              <ArrowLeft className="h-4 w-4" />
            </button>
            <button type="button" disabled={opening} onClick={() => spatialActive ? sendSpatialCommand("in") : zoomBy(0.88)} title="放大地图">
              <ZoomIn className="h-4 w-4" />
            </button>
            <button type="button" disabled={opening} onClick={() => spatialActive ? sendSpatialCommand("out") : zoomBy(1.12)} title="缩小地图">
              <ZoomOut className="h-4 w-4" />
            </button>
            <button type="button" disabled={opening} onClick={() => spatialActive ? sendSpatialCommand("reset") : refocusCurrentSpace()} title="回正当前层">
              <LocateFixed className="h-4 w-4" />
            </button>
            {onEditRegion && selectedRegionId && <button type="button" title="编辑选中区域" aria-label="编辑选中区域"
              onClick={() => onEditRegion(selectedRegionId)}>
              <Pencil className="h-4 w-4" />
            </button>}
            {!planningMode && !creationMode && <button type="button" title="定位人物" disabled={opening || !currentMapSpaceId} onClick={() => {
              if (spatialActive && focusedSpaceId === currentMapSpaceId) sendSpatialCommand("locate");
              else if (currentMapSpaceId) {
                autoFocusRef.current = true;
                focusSpace(currentMapSpaceId, undefined, undefined, true); autoFocusRef.current = true;
              }
            }}>
              <MapPin className="h-4 w-4" />
            </button>}
            {!planningMode && !creationMode && (
              <button
                type="button"
                title={showCharacterPins ? "隐藏地图人物头像" : "显示地图人物头像"}
                aria-label={showCharacterPins ? "隐藏地图人物头像" : "显示地图人物头像"}
                aria-pressed={showCharacterPins}
                data-testid="map-character-pins-toggle"
                data-active={showCharacterPins ? "true" : undefined}
                disabled={opening}
                onClick={() => setShowCharacterPins(saveMapPreference("characterPins", !showCharacterPins))}
              >
                <UserRound className="h-4 w-4" />
              </button>
            )}
            {allowAtlasUi && (
              <button
                type="button"
                title={dayNightEnabled ? `日月光照 · ${mapDayNightState.timeText} ${mapDayNightState.phaseLabel}` : "日月光照：已关闭（点击调节）"}
                aria-label="日月光照设置"
                aria-expanded={lightingPopoverOpen}
                data-testid="map-day-night-toggle"
                data-active={dayNightEnabled || lightingPopoverOpen ? "true" : undefined}
                disabled={opening}
                onClick={() => {
                  setLightingPopoverOpen((open) => !open);
                  setSearchOpen(false);
                }}
              >
                {mapDayNightState.isMoon ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              </button>
            )}
            {allowAtlasUi && (
              <button
                type="button"
                title={studioMode ? "搜索区域或场景 (/)" : "搜索地点或人物 (/)"}
                aria-label={studioMode ? "搜索区域或场景" : "搜索地点或人物"}
                aria-expanded={searchOpen}
                data-testid="map-search-toggle"
                data-active={searchOpen ? "true" : undefined}
                disabled={opening}
                onClick={() => {
                  setSearchOpen((open) => !open);
                  setLightingPopoverOpen(false);
                }}
              >
                <Search className="h-4 w-4" />
              </button>
            )}
          </div>

          {allowAtlasUi && lightingPopoverOpen && (
            <div className="wg-map-lighting-popover" role="dialog" aria-label="日月光照" data-testid="map-lighting-popover">
              <div className="wg-map-lighting-header">
                <div className="wg-map-lighting-clock">
                  <span className="wg-map-lighting-dot" style={{ backgroundColor: dayNightEnabled ? mapDayNightState.dotColor : "#7d8590" }} />
                  <strong>{mapDayNightState.timeText}</strong>
                  <span>{dayNightEnabled ? mapDayNightState.phaseLabel : "已关闭"}</span>
                  {previewMinutesOverride === null ? (
                    <em className="wg-map-lighting-sync">同步游戏时间 · 第 {mapDayNightState.day} 天</em>
                  ) : (
                    <em className="wg-map-lighting-sync" data-preview="true">预览时刻</em>
                  )}
                </div>
                <button
                  type="button"
                  className="wg-map-search-clear"
                  aria-label="关闭光照面板"
                  onClick={() => setLightingPopoverOpen(false)}
                >
                  <X size={13} />
                </button>
              </div>
              <div className="wg-map-lighting-body">
                <div className="wg-map-lighting-row">
                  <button
                    type="button"
                    className="wg-map-lighting-pill"
                    data-active={dayNightEnabled ? "true" : undefined}
                    onClick={() => setDayNightEnabled(saveMapPreference("dayNight", !dayNightEnabled))}
                  >
                    {dayNightEnabled ? "日月光照：开" : "日月光照：关（原图）"}
                  </button>
                  {previewMinutesOverride !== null && (
                    <button
                      type="button"
                      className="wg-map-lighting-pill"
                      onClick={() => setPreviewMinutesOverride(null)}
                      title="恢复同步当前游戏世界时钟"
                    >
                      <RotateCcw size={11} /> 回到游戏时间
                    </button>
                  )}
                </div>
                <div className="wg-map-lighting-scrubber">
                  <div className="wg-map-lighting-track" />
                  <input
                    type="range"
                    min={0}
                    max={1439}
                    step={1}
                    value={Math.round(mapDayNightState.minuteOfDay)}
                    aria-label="预览地图时刻"
                    onChange={(event) => {
                      const minute = Number(event.target.value);
                      if (!dayNightEnabled) setDayNightEnabled(true);
                      setPreviewMinutesOverride((mapDayNightState.day - 1) * 1440 + minute);
                    }}
                  />
                </div>
                <div className="wg-map-lighting-presets">
                  {[
                    { label: "黎明", m: 385 },
                    { label: "上午", m: 555 },
                    { label: "正午", m: 750 },
                    { label: "黄昏", m: 1040 },
                    { label: "月夜", m: 1320 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      className="wg-map-lighting-chip"
                      data-active={dayNightEnabled && Math.abs(mapDayNightState.minuteOfDay - preset.m) < 25 ? "true" : undefined}
                      onClick={() => {
                        if (!dayNightEnabled) setDayNightEnabled(true);
                        setPreviewMinutesOverride((mapDayNightState.day - 1) * 1440 + preset.m);
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {allowAtlasUi && searchOpen && (
            <div className="wg-map-search-popover" role="dialog" aria-label={studioMode ? "搜索区域或场景" : "搜索地图地点或人物"} data-testid="map-search-popover">
              <div className="wg-map-search-input-row">
                <Search size={14} className="wg-map-search-icon" aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && searchResults.length > 0) {
                      event.preventDefault();
                      handleSelectSearchHit(searchResults[0]);
                    }
                  }}
                  placeholder={studioMode ? "搜索区域或场景…" : "搜索地点、区域或人物…"}
                  aria-label={studioMode ? "搜索区域或场景" : "搜索地点、区域或人物"}
                  data-testid="map-search-input"
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="wg-map-search-clear"
                    aria-label="清空搜索"
                    onClick={() => {
                      setSearchQuery("");
                      searchInputRef.current?.focus();
                    }}
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                )}
              </div>
              <div className="wg-map-search-tabs" role="tablist" aria-label="搜索分类">
                <button
                  type="button"
                  role="tab"
                  aria-selected={searchTab === "all"}
                  data-active={searchTab === "all" ? "true" : undefined}
                  className="wg-map-search-tab"
                  data-testid="map-search-tab-all"
                  onClick={() => setSearchTab("all")}
                >
                  全部
                </button>
                {(!studioMode || searchCharacters.length > 0) && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={searchTab === "character"}
                    data-active={searchTab === "character" ? "true" : undefined}
                    className="wg-map-search-tab"
                    data-testid="map-search-tab-character"
                    onClick={() => setSearchTab("character")}
                  >
                    人物
                    {mappedCharacterCount > 0 && <small>{mappedCharacterCount}</small>}
                  </button>
                )}
                <button
                  type="button"
                  role="tab"
                  aria-selected={searchTab === "place"}
                  data-active={searchTab === "place" ? "true" : undefined}
                  className="wg-map-search-tab"
                  data-testid="map-search-tab-place"
                  onClick={() => setSearchTab("place")}
                >
                  {studioMode ? "场景" : "地点"}
                </button>
              </div>
              <div className="wg-map-search-results" role="listbox" aria-label="搜索结果">
                {searchResults.length === 0 ? (
                  <div className="wg-map-search-empty">
                    {searchQuery.trim()
                      ? searchTab === "character"
                        ? "没有找到匹配的人物"
                        : searchTab === "place"
                          ? "没有找到匹配的地点或区域"
                          : studioMode
                            ? "没有找到匹配的区域或场景"
                            : "没有找到匹配的地点或人物"
                      : studioMode
                        ? "输入区域或场景名称即可快速定位"
                        : "输入地点、区域或人物名称即可定位"}
                  </div>
                ) : (
                  searchResults.map((hit) => (
                    <button
                      key={hit.key}
                      type="button"
                      role="option"
                      className="wg-map-search-item"
                      data-kind={hit.kind}
                      data-current={hit.isCurrent ? "true" : undefined}
                      onClick={() => handleSelectSearchHit(hit)}
                    >
                      <span className="wg-map-search-leading" aria-hidden="true">
                        {hit.kind === "character" ? (
                          hit.avatarUrl ? (
                            <img src={hit.avatarUrl} alt="" className="wg-map-search-avatar" />
                          ) : (
                            <UserRound size={14} />
                          )
                        ) : hit.kind === "region" ? (
                          <Layers3 size={14} />
                        ) : (
                          <MapPin size={14} />
                        )}
                      </span>
                      <span className="wg-map-search-copy">
                        <strong>{hit.title}</strong>
                        <small>{hit.subtitle}</small>
                      </span>
                      <span className="wg-map-search-badge">
                        {hit.isFollowing ? "同行" : hit.isCurrent ? "当前" : hit.kind === "character" ? "人物" : hit.kind === "region" ? "区域" : "地点"}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {!spatialActive && selectedSceneMarker && focusedSpaceId === selectedSceneMarker.mapSpaceId ? (
            <div ref={selectedScenePanelRef} className="wg-layered-map-scene-selection" aria-live="polite">
              <span>{selectedSceneMarker.marker.label}</span>
              <button
                type="button"
                disabled={!onVisitScene || selectedSceneId === currentSceneId}
                onClick={(event) => {
                  if (!selectedSceneId || selectedSceneId === currentSceneId || !onVisitScene) return;
                  setSelectedSceneId(null);
                  onVisitScene(selectedSceneId, { clientX: event.clientX, clientY: event.clientY });
                }}
              >
                {selectedSceneId === currentSceneId ? "当前" : "进入"}
                {selectedSceneId !== currentSceneId ? <ArrowRight className="h-3 w-3" /> : null}
              </button>
            </div>
          ) : null}

          {planningMode && !studio?.enabled && planningRelationRows.length > 0 && (
            <details className="wg-planning-relations">
              <summary>
                <span>区域连接</span>
                <small>{visiblePlanningRelations.length} 条</small>
                <ChevronDown size={14} aria-hidden="true" />
              </summary>
              <div className="wg-planning-relations-body">
                <div className="wg-planning-relations-legend">
                  <span><i data-kind="region" />区域相连</span>
                  <span><i data-kind="hierarchy" />层级入口</span>
                </div>
                <ul>
                  {visiblePlanningRelations.map(row => (
                    <li key={row.id} aria-label={`${row.kind === "hierarchy" ? "层级入口" : "区域相连"}：${row.from.name}与${row.to.name}`}>
                      <i data-kind={row.kind} aria-hidden="true" />
                      <button type="button" disabled={disabled || opening}
                        title={`定位${row.from.name}`}
                        onClick={() => focusSpace(row.from.mapSpaceId || ROOT_MAP_SPACE_ID, row.from.id)}>{row.from.name}</button>
                      <ArrowLeftRight size={13} aria-hidden="true" />
                      <button type="button" disabled={disabled || opening}
                        title={`定位${row.to.name}`}
                        onClick={() => focusSpace(row.to.mapSpaceId || ROOT_MAP_SPACE_ID, row.to.id)}>{row.to.name}</button>
                    </li>
                  ))}
                </ul>
              </div>
            </details>
          )}

        </>
      )}
    </div>
  );
}
