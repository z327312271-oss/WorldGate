import { worldLayers, interviewPlan } from "../../shared/worldLayers";
import type {
  IllustratedRegionMapTile,
  MapPortal,
  MapSpace,
  ProviderRequestTrace,
  Scenario,
  ScenarioCharacterReferenceImage,
  StageDialogueThread,
  WorldCharacterArtStyle,
  WorldExtensionBase,
  WorldExtensions,
  WorldObjectVisualOverride,
  WorldPortraitStageSettings,
  WorldPortraitOverride,
} from "../types/game";

const MAX_SAVED_VISUAL_OVERRIDES = 80;
const MAX_INSTALLED_EXTENSIONS = 80;
const MAX_STAGE_DIALOGUE_THREADS = 120;
const MAX_ILLUSTRATED_REGION_MAPS = 48;
const MAX_MAP_SPACES = 80;
const MAX_MAP_PORTALS = 160;

export const ROOT_MAP_SPACE_ID = "map_space_surface";
export const ILLUSTRATED_MAP_TILE_SIZE = 2048;
export const ILLUSTRATED_MAP_DISPLAY_SIZE = 1536;
export const ILLUSTRATED_MAP_OVERLAP_SIZE = 307;
export const ILLUSTRATED_MAP_OVERLAP_RATIO =
  ILLUSTRATED_MAP_OVERLAP_SIZE / ILLUSTRATED_MAP_TILE_SIZE;
export const LEGACY_ILLUSTRATED_MAP_OVERLAP_RATIO = 3 / 16;
export const CROPPED_ILLUSTRATED_MAP_STITCH_VERSION = 6;
export const ILLUSTRATED_MAP_SEAM_CORRECTION_VERSION = 2;

export type MapGridSide = "left" | "right" | "top" | "bottom";

export type MapGridCoordinate = {
  gridX?: number | null;
  gridY?: number | null;
  mapSpaceId?: string | null;
};

export const ROOT_MAP_SPACE: MapSpace = {
  id: ROOT_MAP_SPACE_ID,
  name: "地表",
  kind: "surface",
  depth: 0,
  createdAt: 0,
};

export const MAP_GRID_DIRECTIONS = [
  { side: "left", dx: -1, dy: 0, entrySide: "right", label: "西" },
  { side: "right", dx: 1, dy: 0, entrySide: "left", label: "东" },
  { side: "top", dx: 0, dy: -1, entrySide: "bottom", label: "北" },
  { side: "bottom", dx: 0, dy: 1, entrySide: "top", label: "南" },
] as const;

const MAP_GRID_DIRECTIONS_BY_SIDE = new Map(
  MAP_GRID_DIRECTIONS.map((direction) => [direction.side, direction]),
);

function normalizeMapGridCoordinate(value: unknown) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.round(numeric) : 0;
}

function normalizeMapSpaceId(value: unknown) {
  return String(value || ROOT_MAP_SPACE_ID).trim() || ROOT_MAP_SPACE_ID;
}

export function getMapGridNeighborCoordinate(
  coordinate: MapGridCoordinate,
  side: MapGridSide,
) {
  const direction = MAP_GRID_DIRECTIONS_BY_SIDE.get(side);
  if (!direction) throw new Error(`未知地图方向：${side}`);
  return {
    mapSpaceId: normalizeMapSpaceId(coordinate.mapSpaceId),
    gridX: normalizeMapGridCoordinate(coordinate.gridX) + direction.dx,
    gridY: normalizeMapGridCoordinate(coordinate.gridY) + direction.dy,
  };
}

/**
 * Return the side on which `neighbor` is located relative to `target`.
 * Only orthogonal cells in the same map space are neighbors; diagonals and
 * cells from another layer deliberately return null.
 */
export function getMapGridSideBetween(
  target: MapGridCoordinate,
  neighbor: MapGridCoordinate,
): MapGridSide | null {
  if (normalizeMapSpaceId(target.mapSpaceId) !== normalizeMapSpaceId(neighbor.mapSpaceId)) {
    return null;
  }
  const dx = normalizeMapGridCoordinate(neighbor.gridX) - normalizeMapGridCoordinate(target.gridX);
  const dy = normalizeMapGridCoordinate(neighbor.gridY) - normalizeMapGridCoordinate(target.gridY);
  return MAP_GRID_DIRECTIONS.find((direction) => direction.dx === dx && direction.dy === dy)?.side || null;
}

export function getOppositeMapGridSide(side: MapGridSide): MapGridSide {
  const direction = MAP_GRID_DIRECTIONS_BY_SIDE.get(side);
  if (!direction) throw new Error(`未知地图方向：${side}`);
  return direction.entrySide;
}

export function getMapGridNeighbors<T extends MapGridCoordinate & { hidden?: boolean }>(
  tiles: readonly T[],
  target: MapGridCoordinate,
) {
  const mapSpaceId = normalizeMapSpaceId(target.mapSpaceId);
  const occupied = new Map<string, T>();
  tiles
    .filter((tile) => !tile.hidden && normalizeMapSpaceId(tile.mapSpaceId) === mapSpaceId)
    .forEach((tile) => {
      const key = `${normalizeMapGridCoordinate(tile.gridX)}:${normalizeMapGridCoordinate(tile.gridY)}`;
      if (occupied.has(key)) throw new Error(`地图层“${mapSpaceId}”存在重复的地图格 ${key}。`);
      occupied.set(key, tile);
    });
  return MAP_GRID_DIRECTIONS.flatMap((direction) => {
    const coordinate = getMapGridNeighborCoordinate(target, direction.side);
    const neighbor = occupied.get(`${coordinate.gridX}:${coordinate.gridY}`);
    return neighbor ? [{ side: direction.side, entrySide: direction.entrySide, neighbor }] : [];
  });
}

export type AvailableMapGridTarget = {
  gridX: number;
  gridY: number;
  creatorLayout?: IllustratedRegionMapTile["creatorLayout"];
  side: (typeof MAP_GRID_DIRECTIONS)[number]["side"];
  entrySide: (typeof MAP_GRID_DIRECTIONS)[number]["entrySide"];
  label: string;
  adjacentCount: number;
};

export function findIllustratedMapTileForScene(
  tiles: IllustratedRegionMapTile[],
  sceneId: string,
) {
  return tiles.find((tile) => tile.markers.some((marker) => marker.sceneId === sceneId));
}

export function getAvailableAdjacentMapTargets(params: {
  tiles: IllustratedRegionMapTile[];
  sourceTileId: string;
  mapSpaceId: string;
}): AvailableMapGridTarget[] {
  const spaceTiles = params.tiles.filter(
    (tile) => !tile.hidden && (tile.mapSpaceId || ROOT_MAP_SPACE_ID) === params.mapSpaceId,
  );
  const sourceTile = spaceTiles.find((tile) => tile.id === params.sourceTileId);
  if (!sourceTile) return [];
  const occupied = new Set(spaceTiles.map((tile) => `${tile.gridX}:${tile.gridY}`));
  return MAP_GRID_DIRECTIONS.flatMap((direction) => {
    const { gridX, gridY } = getMapGridNeighborCoordinate(sourceTile, direction.side);
    if (occupied.has(`${gridX}:${gridY}`)) return [];
    const x = gridX + (sourceTile.creatorLayout?.offsetX || 0);
    const y = gridY + (sourceTile.creatorLayout?.offsetY || 0);
    if (spaceTiles.some(tile =>
      Math.abs(tile.gridX + (tile.creatorLayout?.offsetX || 0) - x) < 0.98
      && Math.abs(tile.gridY + (tile.creatorLayout?.offsetY || 0) - y) < 0.98)) return [];
    const adjacentCount = MAP_GRID_DIRECTIONS.reduce(
      (count, neighbor) => count + Number(occupied.has(`${gridX + neighbor.dx}:${gridY + neighbor.dy}`)),
      0,
    );
    return [{
      gridX,
      gridY,
      ...(sourceTile.creatorLayout ? { creatorLayout: { ...sourceTile.creatorLayout } } : {}),
      side: direction.side,
      entrySide: direction.entrySide,
      label: direction.label,
      adjacentCount,
    }];
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function normalizeLooseRecord(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? { ...value } : undefined;
}

function cleanText(value: unknown, maxLength: number) {
  return String(value || "").trim().slice(0, maxLength);
}

function normalizeCharacterLookupKey(value: unknown) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s"'“”‘’《》<>【】[\]（）()]+/g, "");
}

function createScenarioWorldCharacterId(name: string | undefined) {
  const normalized = String(name || "character").trim().toLowerCase();
  let hash = 0;
  for (let index = 0; index < normalized.length; index += 1) {
    hash = (hash * 31 + normalized.charCodeAt(index)) | 0;
  }
  return `char_${Math.abs(hash).toString(36) || "0"}`;
}

function normalizeStringRecord(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value)
      .map(([key, raw]) => [cleanText(key, 120), cleanText(raw, 160)])
      .filter(([key, raw]) => Boolean(key && raw)),
  );
}

function clampNumber(value: unknown, min: number, max: number, fallback: number) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}

export const defaultWorldPortraitStageSettings: Required<WorldPortraitStageSettings> = {
  heightCm: 170,
  scale: 1,
  offsetX: 0,
  offsetY: 0,
};

export const PORTRAIT_STAGE_HEIGHT_MIN = 100;
export const PORTRAIT_STAGE_HEIGHT_MAX = 240;
export const PORTRAIT_STAGE_SCALE_MIN = 0.45;
export const PORTRAIT_STAGE_SCALE_MAX = 2.2;
export const PORTRAIT_STAGE_OFFSET_X_MIN = -40;
export const PORTRAIT_STAGE_OFFSET_X_MAX = 40;
export const PORTRAIT_STAGE_OFFSET_Y_MIN = -80;
export const PORTRAIT_STAGE_OFFSET_Y_MAX = 80;

export function normalizeWorldPortraitStageSettings(
  value: unknown,
): Required<WorldPortraitStageSettings> {
  if (!isRecord(value)) return defaultWorldPortraitStageSettings;
  return {
    heightCm: clampNumber(
      value.heightCm,
      PORTRAIT_STAGE_HEIGHT_MIN,
      PORTRAIT_STAGE_HEIGHT_MAX,
      defaultWorldPortraitStageSettings.heightCm,
    ),
    scale: clampNumber(
      value.scale,
      PORTRAIT_STAGE_SCALE_MIN,
      PORTRAIT_STAGE_SCALE_MAX,
      defaultWorldPortraitStageSettings.scale,
    ),
    offsetX: clampNumber(
      value.offsetX,
      PORTRAIT_STAGE_OFFSET_X_MIN,
      PORTRAIT_STAGE_OFFSET_X_MAX,
      defaultWorldPortraitStageSettings.offsetX,
    ),
    offsetY: clampNumber(
      value.offsetY,
      PORTRAIT_STAGE_OFFSET_Y_MIN,
      PORTRAIT_STAGE_OFFSET_Y_MAX,
      defaultWorldPortraitStageSettings.offsetY,
    ),
  };
}

function normalizePortraitStageSettings(value: unknown): WorldPortraitStageSettings | null {
  if (!isRecord(value)) return null;
  return normalizeWorldPortraitStageSettings(value);
}

function normalizePortraitStageSettingsRecord(
  value: unknown,
): Record<string, WorldPortraitStageSettings> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value)
      .map(([key, raw]) => [cleanText(key, 120), normalizePortraitStageSettings(raw)] as const)
      .filter((entry): entry is readonly [string, WorldPortraitStageSettings] =>
        Boolean(entry[0] && entry[1]),
      ),
  );
}

function normalizePortraitOverride(value: unknown): WorldPortraitOverride | null {
  if (!isRecord(value)) return null;
  const id = cleanText(value.id, 120);
  const image = cleanText(value.image, 3000);
  if (!id || !image) return null;
  return {
    id,
    characterProfileId: cleanText(value.characterProfileId, 120) || undefined,
    characterName: cleanText(value.characterName, 120) || undefined,
    label: cleanText(value.label, 80) || "改造立绘",
    mood: cleanText(value.mood, 80) || undefined,
    image,
    cutoutImage: cleanText(value.cutoutImage, 3000) || undefined,
    cutoutMeta: normalizeLooseRecord(value.cutoutMeta),
    prompt: cleanText(value.prompt, 1600) || undefined,
    promptDebug: normalizeLooseRecord(value.promptDebug),
    sourceHotspotId: cleanText(value.sourceHotspotId, 120) || undefined,
    sourceSceneId: cleanText(value.sourceSceneId, 120) || undefined,
    createdAt: Number(value.createdAt) || Date.now(),
  };
}

function normalizeCharacterArtReference(value: unknown): ScenarioCharacterReferenceImage | null {
  if (!isRecord(value)) return null;
  const id = cleanText(value.id, 120);
  const cutoutImage = cleanText(value.cutoutImage, 3000);
  const image = cleanText(value.image, 3000) || cutoutImage;
  if (!id || !image) return null;
  const rawUsage = cleanText(value.usage, 40);
  const usage =
    rawUsage === "identity" ||
    rawUsage === "outfit" ||
    rawUsage === "expression" ||
    rawUsage === "style"
      ? rawUsage
      : "style";
  return {
    id,
    image,
    cutoutImage: cutoutImage || undefined,
    cutoutMeta: normalizeLooseRecord(value.cutoutMeta),
    prompt: cleanText(value.prompt, 1600) || undefined,
    note: cleanText(value.note, 300) || undefined,
    usage,
    createdAt: Number(value.createdAt) || undefined,
  };
}

export function normalizeWorldCharacterArtStyle(value: unknown): WorldCharacterArtStyle | undefined {
  if (!isRecord(value)) return undefined;
  const referenceImages = Array.isArray(value.referenceImages)
    ? value.referenceImages
        .map(normalizeCharacterArtReference)
        .filter((item): item is ScenarioCharacterReferenceImage => Boolean(item))
        .slice(0, 12)
    : [];
  const prompt = cleanText(value.prompt, 1600);
  if (!prompt && referenceImages.length === 0) return undefined;
  return {
    prompt: prompt || undefined,
    referenceImages,
    updatedAt: Number(value.updatedAt) || undefined,
  };
}

function normalizeObjectVisualOverride(value: unknown): WorldObjectVisualOverride | null {
  if (!isRecord(value)) return null;
  const id = cleanText(value.id, 120);
  const image = cleanText(value.image, 3000);
  if (!id || !image) return null;
  return {
    id,
    sceneId: cleanText(value.sceneId, 120) || undefined,
    hotspotId: cleanText(value.hotspotId, 120) || undefined,
    label: cleanText(value.label, 80) || "改造图像",
    image,
    cutoutImage: cleanText(value.cutoutImage, 3000) || undefined,
    cutoutMeta: normalizeLooseRecord(value.cutoutMeta),
    prompt: cleanText(value.prompt, 1600) || undefined,
    promptDebug: normalizeLooseRecord(value.promptDebug),
    sourceHotspotLabel: cleanText(value.sourceHotspotLabel, 120) || undefined,
    createdAt: Number(value.createdAt) || Date.now(),
  };
}

function normalizeInstalledExtension(value: unknown): WorldExtensionBase | null {
  if (!isRecord(value)) return null;
  const id = cleanText(value.id, 120);
  const rawKind = cleanText(value.kind, 40);
  const kind =
    rawKind === "mini_app" ||
    rawKind === "panel" ||
    rawKind === "rule" ||
    rawKind === "visual_override"
      ? rawKind
      : "panel";
  if (!id) return null;
  return {
    id,
    kind,
    title: cleanText(value.title, 80) || "越界扩展",
    description: cleanText(value.description, 600) || undefined,
    enabled: value.enabled !== false,
    scope: value.scope === "world_card" ? "world_card" : "save",
    createdAt: Number(value.createdAt) || Date.now(),
    updatedAt: Number(value.updatedAt) || undefined,
    source: value.source === "breach" ? "breach" : undefined,
    request: cleanText(value.request, 1200) || undefined,
  };
}

function normalizeStageDialogueThread(value: unknown): StageDialogueThread | null {
  if (!isRecord(value)) return null;
  const id = cleanText(value.id, 160);
  if (!id) return null;
  const turns = Array.isArray(value.turns)
    ? value.turns
        .map((raw): StageDialogueThread["turns"][number] | null => {
          if (!isRecord(raw)) return null;
          const turnId = cleanText(raw.id, 160);
          const text = cleanText(raw.text, 4000);
          if (!turnId || !text) return null;
          const role =
            raw.role === "player" || raw.role === "narration" ? raw.role : "character";
          return {
            id: turnId,
            role,
            text,
            displayText: cleanText(raw.displayText, 4000) || undefined,
            createdAt: Number(raw.createdAt) || Date.now(),
            speakerId: cleanText(raw.speakerId, 160) || undefined,
            speakerName: cleanText(raw.speakerName, 160) || undefined,
            portraitVariantId: cleanText(raw.portraitVariantId, 160) || undefined,
            portraitMood: cleanText(raw.portraitMood, 160) || undefined,
          };
        })
        .filter((turn): turn is StageDialogueThread["turns"][number] => Boolean(turn))
        .slice(-40)
    : [];
  if (!turns.length) return null;
  return {
    id,
    sceneId: cleanText(value.sceneId, 160) || undefined,
    locationKey: cleanText(value.locationKey, 160) || undefined,
    hotspotId: cleanText(value.hotspotId, 160) || undefined,
    participantIds: Array.isArray(value.participantIds)
      ? value.participantIds.map((item) => cleanText(item, 160)).filter(Boolean).slice(0, 12)
      : [],
    participantNames: Array.isArray(value.participantNames)
      ? value.participantNames.map((item) => cleanText(item, 160)).filter(Boolean).slice(0, 12)
      : [],
    turns,
    createdAt: Number(value.createdAt) || turns[0].createdAt,
    updatedAt: Number(value.updatedAt) || turns[turns.length - 1].createdAt,
  };
}

function normalizeIllustratedRegionMap(value: unknown): IllustratedRegionMapTile | null {
  if (!isRecord(value)) return null;
  const id = cleanText(value.id, 160);
  const regionId = cleanText(value.regionId, 160);
  const name = cleanText(value.name, 160);
  const imageUrl = cleanText(value.imageUrl, 3000);
  if (!id || !regionId || !name || !imageUrl) return null;
  const markers = Array.isArray(value.markers)
    ? value.markers
        .map((raw): IllustratedRegionMapTile["markers"][number] | null => {
          if (!isRecord(raw)) return null;
          const id = cleanText(raw.id, 160);
          const sceneId = cleanText(raw.sceneId, 160);
          const label = cleanText(raw.label, 160);
          if (!label) return null;
          return {
            id: id || undefined,
            sceneId: sceneId || undefined,
            label,
            x: clampNumber(raw.x, 0, 1, 0.5),
            y: clampNumber(raw.y, 0, 1, 0.5),
          };
        })
        .filter((marker): marker is IllustratedRegionMapTile["markers"][number] => Boolean(marker))
        .slice(0, 40)
    : [];
  return {
    id,
    regionId,
    mapSpaceId: cleanText(value.mapSpaceId, 160) || ROOT_MAP_SPACE_ID,
    name,
    imageUrl,
    displayImageUrl: cleanText(value.displayImageUrl, 3000) || undefined,
    depth: isRecord(value.depth)
      && value.depth.sourceImageUrl === imageUrl
      && /^[a-f0-9]{64}$/.test(String(value.depth.sourceHash))
      && cleanText(value.depth.imageUrl, 3000)
      && cleanText(value.depth.modelVersion, 180)
      ? {
          imageUrl: cleanText(value.depth.imageUrl, 3000),
          sourceImageUrl: imageUrl,
          sourceHash: String(value.depth.sourceHash),
          modelVersion: cleanText(value.depth.modelVersion, 180),
          width: Math.round(clampNumber(value.depth.width, 1, 4096, 518)),
          height: Math.round(clampNumber(value.depth.height, 1, 4096, 518)),
        }
      : undefined,
    gridX: Math.round(clampNumber(value.gridX, -24, 24, 0)),
    gridY: Math.round(clampNumber(value.gridY, -24, 24, 0)),
    creatorLayout: isRecord(value.creatorLayout) ? {
      offsetX: clampNumber(value.creatorLayout.offsetX, -0.5, 0.5, 0),
      offsetY: clampNumber(value.creatorLayout.offsetY, -0.5, 0.5, 0),
      elevation: clampNumber(value.creatorLayout.elevation, -4, 4, 0),
    } : undefined,
    overlapRatio: clampNumber(value.overlapRatio, 0, 0.4, 0) || undefined,
    stitchVersion: Math.max(0, Math.round(clampNumber(value.stitchVersion, 0, 20, 0))) || undefined,
    workingCanvasSize: Math.max(0, Math.round(clampNumber(value.workingCanvasSize, 0, 8192, 0))) || undefined,
    tileSize: Math.max(0, Math.round(clampNumber(value.tileSize, 0, 8192, 0))) || undefined,
    contextBorder: Math.max(0, Math.round(clampNumber(value.contextBorder, 0, 4096, 0))) || undefined,
    displayOverlap: value.displayOverlap === undefined
      ? undefined
      : clampNumber(value.displayOverlap, 0, 0.4, 0),
    seamCorrectionVersion: Math.max(
      0,
      Math.round(clampNumber(value.seamCorrectionVersion, 0, 20, 0)),
    ) || undefined,
    hidden: value.hidden === true,
    markers,
    createdAt: Number(value.createdAt) || Date.now(),
    providerTrace: Array.isArray(value.providerTrace)
      ? value.providerTrace
          .map(normalizeProviderRequestTrace)
          .filter((trace): trace is ProviderRequestTrace => Boolean(trace))
          .slice(-240)
      : undefined,
    generationTimings: Array.isArray(value.generationTimings)
      ? value.generationTimings
          .map((timing) => {
            if (!isRecord(timing)) return null;
            const phase = cleanText(timing.phase, 40);
            const key = cleanText(timing.key, 240);
            const startedAt = Number(timing.startedAt);
            const finishedAt = Number(timing.finishedAt);
            if (
              ![
                "scene-image",
                "character-design",
                "character-state-package",
                "fixed-object-placement",
                "route-placement",
              ].includes(phase) ||
              !key ||
              !Number.isFinite(startedAt) ||
              !Number.isFinite(finishedAt) ||
              finishedAt < startedAt
            ) return null;
            return {
              phase: phase as NonNullable<IllustratedRegionMapTile["generationTimings"]>[number]["phase"],
              key,
              startedAt,
              finishedAt,
            };
          })
          .filter((timing): timing is NonNullable<IllustratedRegionMapTile["generationTimings"]>[number] => Boolean(timing))
          .slice(-240)
      : undefined,
  };
}

function normalizeMapSpace(value: unknown): MapSpace | null {
  if (!isRecord(value)) return null;
  const id = cleanText(value.id, 160);
  const name = cleanText(value.name, 120);
  if (!id || !name) return null;
  const rawKind = cleanText(value.kind, 30);
  const kind: MapSpace["kind"] = ["surface", "underground", "upper", "interior", "special"].includes(rawKind)
    ? rawKind as MapSpace["kind"]
    : "interior";
  return {
    id,
    name,
    kind,
    layer: Number.isSafeInteger(value.layer) ? Number(value.layer) : undefined,
    layerName: typeof value.layerName === "string" ? value.layerName.trim() : undefined,
    parentSpaceId: cleanText(value.parentSpaceId, 160) || undefined,
    parentSceneId: cleanText(value.parentSceneId, 160) || undefined,
    portalId: cleanText(value.portalId, 160) || undefined,
    depth: Math.max(0, Math.round(clampNumber(value.depth, 0, 40, 0))),
    // The default surface is deliberately dated zero, not the current frame.
    createdAt: value.createdAt === 0 ? 0 : Number(value.createdAt) || Date.now(),
  };
}

function normalizeMapPortal(value: unknown): MapPortal | null {
  if (!isRecord(value)) return null;
  const id = cleanText(value.id, 160);
  const parentSpaceId = cleanText(value.parentSpaceId, 160);
  const childSpaceId = cleanText(value.childSpaceId, 160);
  const sourceSceneId = cleanText(value.sourceSceneId, 160);
  const targetSceneId = cleanText(value.targetSceneId, 160);
  const label = cleanText(value.label, 120);
  const visibleFeature = cleanText(value.visibleFeature, 240);
  if (!id || !parentSpaceId || !childSpaceId || !sourceSceneId || !targetSceneId || !label || !visibleFeature) {
    return null;
  }
  const rawDirection = cleanText(value.direction, 30);
  const direction: MapPortal["direction"] = ["up", "down", "inward", "special"].includes(rawDirection)
    ? rawDirection as MapPortal["direction"]
    : "inward";
  return {
    id,
    parentSpaceId,
    childSpaceId,
    sourceSceneId,
    targetSceneId,
    sourceHotspotId: cleanText(value.sourceHotspotId, 160) || undefined,
    targetHotspotId: cleanText(value.targetHotspotId, 160) || undefined,
    direction,
    label,
    visibleFeature,
    createdAt: Number(value.createdAt) || Date.now(),
  };
}

function normalizeProviderRequestTrace(value: unknown): ProviderRequestTrace | null {
  if (!isRecord(value)) return null;
  const id = cleanText(value.id, 160);
  const label = cleanText(value.label, 180);
  const provider = cleanText(value.provider, 180);
  if (!id || !label || !provider) return null;
  const rawStatus = cleanText(value.status, 20);
  const status = ["queued", "sent", "success", "retry", "failed"].includes(rawStatus)
    ? rawStatus as ProviderRequestTrace["status"]
    : "failed";
  const rawKeySlot = cleanText(value.keySlot, 40);
  const keySlot = /^槽位 \d+\/\d+$/.test(rawKeySlot) ? rawKeySlot : "未配置";
  const timestamp = (raw: unknown) => {
    const number = Number(raw);
    return Number.isFinite(number) && number > 0 ? number : undefined;
  };
  return {
    id,
    label,
    provider,
    keySlot,
    model: cleanText(value.model, 160),
    attempt: Math.max(1, Math.round(clampNumber(value.attempt, 1, 20, 1))),
    maxAttempts: Math.max(1, Math.round(clampNumber(value.maxAttempts, 1, 20, 1))),
    uploadBytes: Math.max(0, Math.round(clampNumber(value.uploadBytes, 0, 1024 * 1024 * 1024, 0))),
    queueStartedAt: timestamp(value.queueStartedAt) || Date.now(),
    sentAt: timestamp(value.sentAt),
    firstResponseAt: timestamp(value.firstResponseAt),
    completedAt: timestamp(value.completedAt),
    status,
    httpStatus: timestamp(value.httpStatus),
    error: cleanText(value.error, 500) || undefined,
  };
}

export function createEmptyWorldExtensions(): WorldExtensions {
  return {
    version: 1,
    breachEnabled: false,
    characterArtStyle: undefined,
    portraitOverrides: [],
    objectVisualOverrides: [],
    lockedPortraitByHotspotId: {},
    portraitStageSettingsByCharacterKey: {},
    stageDialogueThreads: [],
    illustratedRegionMaps: [],
    mapSpaces: [ROOT_MAP_SPACE],
    mapPortals: [],
    installedExtensions: [],
  };
}

export function normalizeWorldExtensions(value: unknown): WorldExtensions {
  if (!isRecord(value)) return createEmptyWorldExtensions();
  const normalizedMapSpaces = Array.isArray(value.mapSpaces)
    ? value.mapSpaces
        .map(normalizeMapSpace)
        .filter((space): space is MapSpace => Boolean(space))
    : [];
  const mapSpacesById = new Map<string, MapSpace>();
  normalizedMapSpaces.forEach((space) => {
    if (space.id === ROOT_MAP_SPACE_ID) return;
    mapSpacesById.delete(space.id);
    mapSpacesById.set(space.id, space);
  });
  const mapSpaces = worldLayers([
    normalizedMapSpaces.find(s => s.id === ROOT_MAP_SPACE_ID && s.kind === "surface" && s.layer === 0)
      || normalizeMapSpace(ROOT_MAP_SPACE)!,
    ...Array.from(mapSpacesById.values()).slice(-(MAX_MAP_SPACES - 1)),
  ]);
  const validMapSpaceIds = new Set(mapSpaces.map((space) => space.id));
  return {
    version: 1,
    breachEnabled: value.breachEnabled === true,
    characterArtStyle: normalizeWorldCharacterArtStyle(value.characterArtStyle),
    portraitOverrides: Array.isArray(value.portraitOverrides)
      ? value.portraitOverrides
          .map(normalizePortraitOverride)
          .filter((item): item is WorldPortraitOverride => Boolean(item))
          .slice(-MAX_SAVED_VISUAL_OVERRIDES)
      : [],
    objectVisualOverrides: Array.isArray(value.objectVisualOverrides)
      ? value.objectVisualOverrides
          .map(normalizeObjectVisualOverride)
          .filter((item): item is WorldObjectVisualOverride => Boolean(item))
          .slice(-MAX_SAVED_VISUAL_OVERRIDES)
      : [],
    lockedPortraitByHotspotId: normalizeStringRecord(value.lockedPortraitByHotspotId),
    portraitStageSettingsByCharacterKey: normalizePortraitStageSettingsRecord(
      value.portraitStageSettingsByCharacterKey,
    ),
    stageDialogueThreads: Array.isArray(value.stageDialogueThreads)
      ? value.stageDialogueThreads
          .map(normalizeStageDialogueThread)
          .filter((thread): thread is StageDialogueThread => Boolean(thread))
          .sort((left, right) => left.updatedAt - right.updatedAt)
          .slice(-MAX_STAGE_DIALOGUE_THREADS)
      : [],
    illustratedRegionMaps: Array.isArray(value.illustratedRegionMaps)
      ? value.illustratedRegionMaps
          .map(normalizeIllustratedRegionMap)
          .filter((tile): tile is IllustratedRegionMapTile => Boolean(tile))
          .map((tile) => ({
            ...tile,
            mapSpaceId: validMapSpaceIds.has(tile.mapSpaceId || "")
              ? tile.mapSpaceId
              : ROOT_MAP_SPACE_ID,
          }))
          .slice(-MAX_ILLUSTRATED_REGION_MAPS)
      : [],
    mapSpaces,
    mapPortals: Array.isArray(value.mapPortals)
      ? value.mapPortals
          .map(normalizeMapPortal)
          .filter((portal): portal is MapPortal =>
            Boolean(
              portal &&
              validMapSpaceIds.has(portal.parentSpaceId) &&
              validMapSpaceIds.has(portal.childSpaceId),
            ),
          )
          .slice(-MAX_MAP_PORTALS)
      : [],
    installedExtensions: Array.isArray(value.installedExtensions)
      ? value.installedExtensions
          .map(normalizeInstalledExtension)
          .filter((item): item is WorldExtensionBase => Boolean(item))
          .slice(-MAX_INSTALLED_EXTENSIONS)
      : [],
    updatedAt: Number(value.updatedAt) || undefined,
  };
}

export function createWorldExtensionsFromScenario(scenario: Scenario | null | undefined) {
  const templateArtStyle = normalizeWorldCharacterArtStyle(scenario?.characterArtStyle);
  const prompt = cleanText(templateArtStyle?.prompt || scenario?.characterArtGuide, 1600);
  const referenceImages = (scenario?.styleReferenceImages || [])
    .map((image, index) => ({
      id: `world_style_${index + 1}`,
      image: cleanText(image, 3000),
      note: index === 0 ? "世界卡人物画风主参考" : `世界卡人物画风参考 ${index + 1}`,
      usage: "style" as const,
    }))
    .filter((item) => Boolean(item.image))
    .slice(0, 12);
  const characterStyleReferences =
    templateArtStyle?.referenceImages && templateArtStyle.referenceImages.length > 0
      ? templateArtStyle.referenceImages
      : referenceImages;
  const portraitStageSettingsByCharacterKey: Record<string, WorldPortraitStageSettings> = {};
  for (const profile of scenario?.characterProfiles || []) {
    const settings = normalizePortraitStageSettings(profile.portraitStageSettings);
    if (!settings) continue;
    const keys = [
      profile.id,
      profile.name,
      createScenarioWorldCharacterId(profile.name),
      normalizeCharacterLookupKey(profile.id),
      normalizeCharacterLookupKey(profile.name),
      normalizeCharacterLookupKey(createScenarioWorldCharacterId(profile.name)),
    ].filter(Boolean);
    for (const key of Array.from(new Set(keys))) {
      portraitStageSettingsByCharacterKey[key] = settings;
    }
  }
  const scenarioMapSpaces: MapSpace[] = worldLayers(scenario?.mapSpaces || [], interviewPlan(scenario?.creativeBrief?.creatorInterview)).map((space) => ({
    layer: space.layer, layerName: space.layerName,
    id: space.id,
    name: space.name,
    kind: space.kind,
    parentSpaceId: space.parentSpaceId,
    depth: 0,
    createdAt: Date.now(),
  }));
  const mapSpacesById = new Map(scenarioMapSpaces.map((space) => [space.id, space]));
  const resolveDepth = (space: MapSpace, seen = new Set<string>()): number => {
    if (!space.parentSpaceId || seen.has(space.id)) return 0;
    const parent = mapSpacesById.get(space.parentSpaceId);
    if (!parent) return 0;
    seen.add(space.id);
    return Math.min(40, resolveDepth(parent, seen) + 1);
  };
  return normalizeWorldExtensions({
    characterArtStyle:
      prompt || characterStyleReferences.length > 0
        ? {
            prompt,
            referenceImages: characterStyleReferences,
            updatedAt: templateArtStyle?.updatedAt || Date.now(),
          }
        : undefined,
    portraitStageSettingsByCharacterKey,
    illustratedRegionMaps: scenario?.illustratedRegionMaps,
    mapSpaces: scenarioMapSpaces.map((space) => ({ ...space, depth: resolveDepth(space) })),
  });
}

export function inferWorldExtensionKind(request: string): WorldExtensionBase["kind"] {
  const text = request.toLowerCase();
  if (/扫雷|俄罗斯方块|小游戏|game|app|程序|电脑|终端/.test(text)) return "mini_app";
  if (/规则|每次|进入|消耗|奖励|惩罚|判定/.test(text)) return "rule";
  if (/面板|状态|好感|关系|任务|背包|线索|列表/.test(text)) return "panel";
  return "panel";
}

export function createBreachExtensionRequest(request: string): WorldExtensionBase {
  const trimmed = request.trim();
  const kind = inferWorldExtensionKind(trimmed);
  return {
    id: `breach_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    kind,
    title:
      trimmed
        .replace(/\s+/g, " ")
        .slice(0, 28) || "越界扩展",
    description: trimmed,
    enabled: true,
    scope: "save",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    source: "breach",
    request: trimmed,
  };
}
