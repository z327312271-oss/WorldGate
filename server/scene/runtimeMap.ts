// Extracted from ../routes/sceneRoutes.ts without behavior changes.
import sharp from "sharp";
import { optionalMapImageDepth } from "../mapDepth";
import { IMAGE2_GLOBAL_QUALITY_PROMPT } from "../providerUtils";
import { getMapGridNeighbors, getOppositeMapGridSide, ILLUSTRATED_MAP_OVERLAP_SIZE, ILLUSTRATED_MAP_TILE_SIZE, type MapGridSide } from "../../src/lib/worldExtensions";
import { dataUrlToBuffer } from "./breachCutout";
import { persistGeneratedImageUrl, persistRuntimeMapDisplayImageUrl, localImageUrlToDataUrl, resolveImageInputToDataUrl, compactImagePromptText } from "./imageUtils";
import { generateCharacterPackageEditImage, generatePromptOnlyImage, callCharacterTextJsonWithImages, cleanLightSceneText } from "./modelCalls";

export const RUNTIME_MAP_WORK_SIZE = ILLUSTRATED_MAP_TILE_SIZE;

export const RUNTIME_MAP_TILE_SIZE = ILLUSTRATED_MAP_TILE_SIZE;

export const RUNTIME_MAP_EDGE_SIZE = ILLUSTRATED_MAP_OVERLAP_SIZE;

export const RUNTIME_MAP_SEAM_SAMPLE_SIZE = 8;

export const RUNTIME_MAP_SEAM_HARMONIZE_SIZE = 320;

export const RUNTIME_MAP_SEAM_DELTA_SMOOTH_RADIUS = 48;

export const RUNTIME_MAP_PAIR_COLOR_SIZE = 64;

export const MAX_RUNTIME_MAP_EDGE_MEAN_DIFFERENCE = 6;

export type RuntimeMapSide = MapGridSide;

export type RuntimeMapEdgeAsset = {
  side: RuntimeMapSide;
  buffer: Buffer;
  left: number;
  top: number;
};

export function runtimeMapSideLabel(side: unknown) {
  return (
    (
      { left: "左侧", right: "右侧", top: "上侧", bottom: "下侧" } as Record<
        string,
        string
      >
    )[String(side)] || "边缘"
  );
}

export function getRuntimeMapEdgeGeometry(
  side: RuntimeMapSide,
  _sides: ReadonlySet<RuntimeMapSide> = new Set([side]),
) {
  const sourceSide = getOppositeMapGridSide(side);
  if (side === "top" || side === "bottom") {
    return {
      extract: {
        left: 0,
        top:
          sourceSide === "bottom"
            ? RUNTIME_MAP_TILE_SIZE - RUNTIME_MAP_EDGE_SIZE
            : 0,
        width: RUNTIME_MAP_TILE_SIZE,
        height: RUNTIME_MAP_EDGE_SIZE,
      },
      targetLeft: 0,
      targetTop:
        side === "top" ? 0 : RUNTIME_MAP_TILE_SIZE - RUNTIME_MAP_EDGE_SIZE,
      width: RUNTIME_MAP_TILE_SIZE,
      height: RUNTIME_MAP_EDGE_SIZE,
      flipAxis: "none" as const,
    };
  }
  return {
    extract: {
      left:
        sourceSide === "right"
          ? RUNTIME_MAP_TILE_SIZE - RUNTIME_MAP_EDGE_SIZE
          : 0,
      top: 0,
      width: RUNTIME_MAP_EDGE_SIZE,
      height: RUNTIME_MAP_TILE_SIZE,
    },
    targetLeft:
      side === "left" ? 0 : RUNTIME_MAP_TILE_SIZE - RUNTIME_MAP_EDGE_SIZE,
    targetTop: 0,
    width: RUNTIME_MAP_EDGE_SIZE,
    height: RUNTIME_MAP_TILE_SIZE,
    // Shared edge coordinates stay in their original order. Flipping a strip
    // turns north/south or east/west features into the visible mirror artifact.
    flipAxis: "none" as const,
  };
}

export function getRuntimeMapEdgeVerificationGeometry(
  side: RuntimeMapSide,
  sides: ReadonlySet<RuntimeMapSide>,
) {
  const geometry = getRuntimeMapEdgeGeometry(side, sides);
  const vertical = side === "left" || side === "right";
  const topOffset = vertical && sides.has("top") ? RUNTIME_MAP_EDGE_SIZE : 0;
  const bottomOffset =
    vertical && sides.has("bottom") ? RUNTIME_MAP_EDGE_SIZE : 0;
  const height = geometry.height - topOffset - bottomOffset;
  return {
    target: {
      left: geometry.targetLeft,
      top: geometry.targetTop + topOffset,
      width: geometry.width,
      height,
    },
    source: { left: 0, top: topOffset, width: geometry.width, height },
  };
}

export function isRuntimeMapReferencePixelPreserved(
  x: number,
  y: number,
  sides: ReadonlySet<RuntimeMapSide>,
) {
  return [...sides].some((side) => {
    const geometry = getRuntimeMapEdgeGeometry(side, sides);
    return (
      x >= geometry.targetLeft &&
      x < geometry.targetLeft + geometry.width &&
      y >= geometry.targetTop &&
      y < geometry.targetTop + geometry.height
    );
  });
}

export async function buildRuntimeMapEdgeAssets(mapContext: any) {
  const neighborsBySide = new Map<RuntimeMapSide, any>();
  for (const neighbor of Array.isArray(mapContext?.neighbors)
    ? mapContext.neighbors.slice(0, 4)
    : []) {
    const side = String(neighbor?.side || "") as RuntimeMapSide;
    if (!(["left", "right", "top", "bottom"] as string[]).includes(side))
      continue;
    if (!neighborsBySide.has(side)) neighborsBySide.set(side, neighbor);
  }
  const sideSet = new Set(neighborsBySide.keys());
  const assets: RuntimeMapEdgeAsset[] = [];
  for (const side of ["left", "right", "top", "bottom"] as RuntimeMapSide[]) {
    const neighbor = neighborsBySide.get(side);
    if (!neighbor) continue;
    const dataUrl = await resolveImageInputToDataUrl(neighbor?.imageUrl);
    const parsed = dataUrlToBuffer(dataUrl);
    if (!parsed)
      throw new Error(`无法读取${runtimeMapSideLabel(side)}相邻绘卷图块。`);
    const normalized = await sharp(parsed.buffer)
      // Every map tile has one canonical square canvas. `fill` keeps the
      // complete source tile; `cover` would crop a non-square source before
      // its edge is read, which breaks the same coordinate contract at other
      // resolutions or on legacy rectangular assets.
      .resize(RUNTIME_MAP_TILE_SIZE, RUNTIME_MAP_TILE_SIZE, { fit: "fill" })
      .png()
      .toBuffer();
    const geometry = getRuntimeMapEdgeGeometry(side, sideSet);
    const extracted = sharp(normalized).extract(geometry.extract);
    assets.push({
      side,
      buffer: await extracted.png().toBuffer(),
      left: geometry.targetLeft,
      top: geometry.targetTop,
    });
  }
  return assets;
}

export async function createRuntimeMapEditInputs(
  assets: RuntimeMapEdgeAsset[],
) {
  const reference = await sharp({
    create: {
      width: RUNTIME_MAP_WORK_SIZE,
      height: RUNTIME_MAP_WORK_SIZE,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(
      assets.map((asset) => ({
        input: asset.buffer,
        left: asset.left,
        top: asset.top,
      })),
    )
    .png()
    .toBuffer();
  const mask = Buffer.alloc(RUNTIME_MAP_WORK_SIZE * RUNTIME_MAP_WORK_SIZE * 4);
  const preserveSides = new Set(assets.map((asset) => asset.side));
  for (let y = 0; y < RUNTIME_MAP_WORK_SIZE; y += 1) {
    for (let x = 0; x < RUNTIME_MAP_WORK_SIZE; x += 1) {
      const preserve = isRuntimeMapReferencePixelPreserved(x, y, preserveSides);
      const offset = (y * RUNTIME_MAP_WORK_SIZE + x) * 4;
      const channel = preserve ? 255 : 0;
      mask[offset] = channel;
      mask[offset + 1] = channel;
      mask[offset + 2] = channel;
      mask[offset + 3] = preserve ? 255 : 0;
    }
  }
  const maskPng = await sharp(mask, {
    raw: {
      width: RUNTIME_MAP_WORK_SIZE,
      height: RUNTIME_MAP_WORK_SIZE,
      channels: 4,
    },
  })
    .png()
    .toBuffer();
  return {
    referenceImage: `data:image/png;base64,${reference.toString("base64")}`,
    // Retained for offline diagnostics only. The live map request does not send a mask.
    maskImage: `data:image/png;base64,${maskPng.toString("base64")}`,
  };
}

export function buildRuntimeMapImagePrompt(
  plan: any,
  scenes: any[],
  sides: RuntimeMapSide[] = [],
  illustratedMapArtGuide = "",
  hasStyleReference = false,
  /** RULES T24: the work this world comes from, e.g. 东方Project. */
  worldSourceName = "",
) {
  const containsMapMetaText = (value: string) =>
    /(?:绘卷|游戏地图|图块|拼接|热点坐标|后续生成|提示词|图片模型)/u.test(
      value,
    );
  const landmarkVisuals = scenes
    .slice(0, 4)
    .map((scene: any) => cleanLightSceneText(scene?.mapLandmark, 100))
    .map((description: string) => description.replace(/[。！？!?]+$/g, ""))
    .filter(
      (description: string) =>
        Boolean(description) && !containsMapMetaText(description),
    )
    .join("、");
  const rawPlannedMapPrompt = compactImagePromptText(plan?.mapPrompt, 1000);
  const rawSharedStyle = compactImagePromptText(
    plan?.mapStylePrompt || illustratedMapArtGuide,
    1200,
  );
  const sharedStyle = rawSharedStyle;
  const regionName = cleanLightSceneText(plan?.name, 100);
  const regionLabel = regionName
    ? regionName.endsWith("区域")
      ? regionName
      : `${regionName}区域`
    : "当前区域";
  const legacyRegionPrefixes = [
    `${regionLabel}的地图，`,
    `${regionLabel}的地图,`,
    `${regionLabel}地图，`,
    `${regionLabel}地图,`,
  ];
  let plannedMapPrompt =
    rawPlannedMapPrompt && !containsMapMetaText(rawPlannedMapPrompt)
      ? rawPlannedMapPrompt
      : "";
  legacyRegionPrefixes.forEach((prefix) => {
    if (plannedMapPrompt.startsWith(prefix)) {
      plannedMapPrompt = plannedMapPrompt.slice(prefix.length).trim();
    }
  });
  if (plannedMapPrompt && !/[。！？!?]$/u.test(plannedMapPrompt)) {
    plannedMapPrompt = `${plannedMapPrompt}。`;
  }
  const fallbackMapPrompt = landmarkVisuals
    ? `有${landmarkVisuals}。`
    : "由主要地貌、道路、植被和少量建筑组成。";
  return [
    sides.length ? "补全并拓充这张图空白的部分。" : "",
    sides.length ? "并且，禁止修改图中已有的内容。" : "",
    hasStyleReference && !sides.length
      ? "只参考输入图的绘制方式和配色，重新画一张俯视角地图，不沿用参考图的地形、建筑和布局。"
      : "使这整张图变成：俯视角地图。",
    // RULES T24: the program names the work and the place; the image model draws its public look.
    regionName && cleanLightSceneText(worldSourceName, 80)
      ? `这是《${cleanLightSceneText(worldSourceName, 80)}》中的${regionName}一带。`
      : `名称是：${regionLabel}。`,
    "需要补全的画面是：",
    plannedMapPrompt || fallbackMapPrompt,
    // RULES T22: e.g. “地底照不到阳光，光来自灯火和熔岩。” tells the painter there is no sky or trees.
    compactImagePromptText(plan?.fixedLight, 200),
    sharedStyle,
    "不要文字、标记、界面、人物或边框。",
    IMAGE2_GLOBAL_QUALITY_PROMPT,
  ]
    .filter(Boolean)
    .join("\n");
}

export function smoothRuntimeMapSeamDeltas(values: Float64Array, length: number) {
  const smoothed = new Float64Array(values.length);
  for (let channel = 0; channel < 3; channel += 1) {
    const prefix = new Float64Array(length + 1);
    for (let index = 0; index < length; index += 1) {
      prefix[index + 1] = prefix[index] + values[index * 3 + channel];
    }
    for (let index = 0; index < length; index += 1) {
      const start = Math.max(0, index - RUNTIME_MAP_SEAM_DELTA_SMOOTH_RADIUS);
      const end = Math.min(
        length,
        index + RUNTIME_MAP_SEAM_DELTA_SMOOTH_RADIUS + 1,
      );
      smoothed[index * 3 + channel] =
        (prefix[end] - prefix[start]) / Math.max(1, end - start);
    }
  }
  return smoothed;
}

export async function harmonizeRuntimeMapTileSeams(
  tileBuffer: Buffer,
  assets: RuntimeMapEdgeAsset[],
) {
  if (!assets.length) return tileBuffer;
  const tile = await sharp(tileBuffer)
    .resize(RUNTIME_MAP_TILE_SIZE, RUNTIME_MAP_TILE_SIZE, { fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const source = Buffer.from(tile.data);
  const corrected = Buffer.from(source);

  // The provider may redraw pixels that were marked as preserved. Re-apply
  // each real neighbor edge to the outer boundary, then fade that correction
  // into the generated tile. Multi-edge assets intentionally exclude corner
  // squares, so each correction has an unambiguous along-axis range.
  for (const asset of assets) {
    const edge = await sharp(asset.buffer)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const edgeWidth = edge.info.width;
    const edgeHeight = edge.info.height;
    const vertical = asset.side === "left" || asset.side === "right";
    const alongLength = vertical ? edgeHeight : edgeWidth;
    const maxDistance = Math.min(
      RUNTIME_MAP_SEAM_HARMONIZE_SIZE,
      RUNTIME_MAP_EDGE_SIZE,
    );

    for (let along = 0; along < alongLength; along += 1) {
      for (let distance = 0; distance < maxDistance; distance += 1) {
        const weight = 0.5 * (1 + Math.cos((Math.PI * distance) / maxDistance));
        const targetX = vertical
          ? asset.side === "left"
            ? distance
            : RUNTIME_MAP_TILE_SIZE - 1 - distance
          : asset.left + along;
        const targetY = vertical
          ? asset.top + along
          : asset.side === "top"
            ? distance
            : RUNTIME_MAP_TILE_SIZE - 1 - distance;
        if (
          targetX < 0 ||
          targetX >= RUNTIME_MAP_TILE_SIZE ||
          targetY < 0 ||
          targetY >= RUNTIME_MAP_TILE_SIZE
        )
          continue;

        const edgeX = vertical
          ? asset.side === "left"
            ? edgeWidth - 1
            : 0
          : along;
        const edgeY = vertical
          ? along
          : asset.side === "top"
            ? edgeHeight - 1
            : 0;
        const targetOffset = (targetY * RUNTIME_MAP_TILE_SIZE + targetX) * 3;
        const edgeOffset = (edgeY * edgeWidth + edgeX) * 3;
        for (let channel = 0; channel < 3; channel += 1) {
          corrected[targetOffset + channel] = Math.max(
            0,
            Math.min(
              255,
              Math.round(
                source[targetOffset + channel] * (1 - weight) +
                  edge.data[edgeOffset + channel] * weight,
              ),
            ),
          );
        }
      }
    }
  }

  return sharp(corrected, {
    raw: {
      width: RUNTIME_MAP_TILE_SIZE,
      height: RUNTIME_MAP_TILE_SIZE,
      channels: 3,
    },
  })
    .jpeg({ quality: 95, chromaSubsampling: "4:4:4" })
    .toBuffer();
}

export async function harmonizeRuntimeMapTilePair(
  firstBuffer: Buffer,
  secondBuffer: Buffer,
  orientation: "horizontal" | "vertical",
) {
  const [first, second] = await Promise.all(
    [firstBuffer, secondBuffer].map((buffer) =>
      sharp(buffer)
        .resize(RUNTIME_MAP_TILE_SIZE, RUNTIME_MAP_TILE_SIZE, { fit: "fill" })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true }),
    ),
  );
  const firstSource = Buffer.from(first.data);
  const secondSource = Buffer.from(second.data);
  const firstOutput = Buffer.from(firstSource);
  const secondOutput = Buffer.from(secondSource);
  const seamDeltas = new Float64Array(RUNTIME_MAP_TILE_SIZE * 3);
  for (let along = 0; along < RUNTIME_MAP_TILE_SIZE; along += 1) {
    for (let sample = 0; sample < RUNTIME_MAP_SEAM_SAMPLE_SIZE; sample += 1) {
      const firstAcross = RUNTIME_MAP_TILE_SIZE - 1 - sample;
      const secondAcross = sample;
      const firstX = orientation === "horizontal" ? firstAcross : along;
      const firstY = orientation === "horizontal" ? along : firstAcross;
      const secondX = orientation === "horizontal" ? secondAcross : along;
      const secondY = orientation === "horizontal" ? along : secondAcross;
      const firstOffset = (firstY * RUNTIME_MAP_TILE_SIZE + firstX) * 3;
      const secondOffset = (secondY * RUNTIME_MAP_TILE_SIZE + secondX) * 3;
      for (let channel = 0; channel < 3; channel += 1) {
        seamDeltas[along * 3 + channel] +=
          (secondSource[secondOffset + channel] -
            firstSource[firstOffset + channel]) /
          RUNTIME_MAP_SEAM_SAMPLE_SIZE;
      }
    }
  }
  const smoothedDeltas = smoothRuntimeMapSeamDeltas(
    seamDeltas,
    RUNTIME_MAP_TILE_SIZE,
  );

  for (let along = 0; along < RUNTIME_MAP_TILE_SIZE; along += 1) {
    for (
      let distance = 0;
      distance < RUNTIME_MAP_PAIR_COLOR_SIZE;
      distance += 1
    ) {
      const weight =
        0.5 *
        (1 + Math.cos((Math.PI * distance) / RUNTIME_MAP_PAIR_COLOR_SIZE));
      const firstAcross = RUNTIME_MAP_TILE_SIZE - 1 - distance;
      const secondAcross = distance;
      const firstX = orientation === "horizontal" ? firstAcross : along;
      const firstY = orientation === "horizontal" ? along : firstAcross;
      const secondX = orientation === "horizontal" ? secondAcross : along;
      const secondY = orientation === "horizontal" ? along : secondAcross;
      const firstOffset = (firstY * RUNTIME_MAP_TILE_SIZE + firstX) * 3;
      const secondOffset = (secondY * RUNTIME_MAP_TILE_SIZE + secondX) * 3;
      for (let channel = 0; channel < 3; channel += 1) {
        const adjustment = smoothedDeltas[along * 3 + channel] * weight * 0.5;
        firstOutput[firstOffset + channel] = Math.max(
          0,
          Math.min(
            255,
            Math.round(firstSource[firstOffset + channel] + adjustment),
          ),
        );
        secondOutput[secondOffset + channel] = Math.max(
          0,
          Math.min(
            255,
            Math.round(secondSource[secondOffset + channel] - adjustment),
          ),
        );
      }
    }
  }

  const encode = (buffer: Buffer) =>
    sharp(buffer, {
      raw: {
        width: RUNTIME_MAP_TILE_SIZE,
        height: RUNTIME_MAP_TILE_SIZE,
        channels: 3,
      },
    })
      .png()
      .toBuffer();
  const [firstImage, secondImage] = await Promise.all([
    encode(firstOutput),
    encode(secondOutput),
  ]);
  return { first: firstImage, second: secondImage };
}

export async function finalizeRuntimeMapTile(
  dataUrl: string,
  assets: RuntimeMapEdgeAsset[],
) {
  const parsed = dataUrlToBuffer(dataUrl);
  if (!parsed) throw new Error("绘卷图片无法读取。");
  const working = await sharp(parsed.buffer)
    .resize(RUNTIME_MAP_WORK_SIZE, RUNTIME_MAP_WORK_SIZE, { fit: "fill" })
    .png()
    .toBuffer();
  // Match the old continuous-map save: keep the provider's normalized square
  // result intact after the edit. The neighboring strips guide Image2 during
  // generation; the seam is resolved by the real overlap and display order.
  const preserveSides = new Set<RuntimeMapSide>(
    assets.map((asset) => asset.side),
  );
  const edgeChecks = await Promise.all(
    assets.map(async (asset) => {
      const geometry = getRuntimeMapEdgeVerificationGeometry(
        asset.side,
        preserveSides,
      );
      const edgeMetadata = await sharp(asset.buffer).metadata();
      const vertical = asset.side === "left" || asset.side === "right";
      const [actual, expected] = await Promise.all([
        sharp(working)
          .extract(
            vertical
              ? {
                  left: asset.side === "left" ? 0 : RUNTIME_MAP_TILE_SIZE - 1,
                  top: geometry.target.top,
                  width: 1,
                  height: geometry.target.height,
                }
              : {
                  left: geometry.target.left,
                  top: asset.side === "top" ? 0 : RUNTIME_MAP_TILE_SIZE - 1,
                  width: geometry.target.width,
                  height: 1,
                },
          )
          .removeAlpha()
          .raw()
          .toBuffer(),
        sharp(asset.buffer)
          .extract(
            vertical
              ? {
                  left:
                    asset.side === "left"
                      ? Math.max(0, (edgeMetadata.width || 1) - 1)
                      : 0,
                  top: 0,
                  width: 1,
                  height: geometry.source.height,
                }
              : {
                  left: 0,
                  top:
                    asset.side === "top"
                      ? Math.max(0, (edgeMetadata.height || 1) - 1)
                      : 0,
                  width: geometry.source.width,
                  height: 1,
                },
          )
          .removeAlpha()
          .raw()
          .toBuffer(),
      ]);
      if (actual.length !== expected.length) {
        throw new Error(
          `${runtimeMapSideLabel(asset.side)}公共边缘尺寸不一致。`,
        );
      }
      let totalDifference = 0;
      for (let index = 0; index < actual.length; index += 1) {
        totalDifference += Math.abs(actual[index] - expected[index]);
      }
      return {
        side: asset.side,
        meanDifference: totalDifference / Math.max(1, actual.length),
      };
    }),
  );
  const driftedEdges = edgeChecks.filter(
    (check) => check.meanDifference > MAX_RUNTIME_MAP_EDGE_MEAN_DIFFERENCE,
  );
  if (driftedEdges.length) {
    console.warn(
      "[runtime-map-context-drift] provider changed supplied context pixels",
      {
        checks: driftedEdges.map((check) => ({
          side: check.side,
          meanDifference: Number(check.meanDifference.toFixed(3)),
        })),
        action:
          "kept the provider tile intact; the later tile owns the shared display overlap",
      },
    );
  }
  console.log(
    "[runtime-map-stitch] context-checked",
    edgeChecks.map((check) => ({
      side: check.side,
      meanDifference: Number(check.meanDifference.toFixed(3)),
    })),
  );
  const output = await sharp(working)
    .removeAlpha()
    .jpeg({ quality: 95, chromaSubsampling: "4:4:4" })
    .toBuffer();
  return `data:image/jpeg;base64,${output.toString("base64")}`;
}

export async function finalizeStandaloneRuntimeMapTile(dataUrl: string) {
  const parsed = dataUrlToBuffer(dataUrl);
  if (!parsed) throw new Error("绘卷图片无法读取。");
  const output = await sharp(parsed.buffer)
    .resize(RUNTIME_MAP_WORK_SIZE, RUNTIME_MAP_WORK_SIZE, { fit: "fill" })
    .removeAlpha()
    .jpeg({ quality: 95, chromaSubsampling: "4:4:4" })
    .toBuffer();
  return `data:image/jpeg;base64,${output.toString("base64")}`;
}

export async function reconcileRuntimeRegionMapImages(reqBody: any) {
  const tiles = (Array.isArray(reqBody?.tiles) ? reqBody.tiles : [])
    .slice(0, 48)
    .map((tile: any) => ({
      id: cleanLightSceneText(tile?.id, 160),
      regionId: cleanLightSceneText(tile?.regionId, 160),
      mapSpaceId:
        cleanLightSceneText(tile?.mapSpaceId, 160) || "map_space_surface",
      imageUrl: String(tile?.imageUrl || "").trim(),
      gridX: Math.round(Number(tile?.gridX) || 0),
      gridY: Math.round(Number(tile?.gridY) || 0),
    }))
    .filter((tile: any) => tile.id && tile.regionId && tile.imageUrl);
  if (!tiles.length) throw new Error("没有可整理的绘卷图块。");

  const normalizedById = new Map<string, Buffer>();
  await Promise.all(
    tiles.map(async (tile: any) => {
      const dataUrl = await resolveImageInputToDataUrl(tile.imageUrl);
      const parsed = dataUrlToBuffer(dataUrl);
      if (!parsed) throw new Error(`无法读取“${tile.regionId}”的绘卷图块。`);
      normalizedById.set(
        tile.id,
        await sharp(parsed.buffer)
          .resize(RUNTIME_MAP_TILE_SIZE, RUNTIME_MAP_TILE_SIZE, { fit: "fill" })
          .jpeg({ quality: 95, chromaSubsampling: "4:4:4" })
          .toBuffer(),
      );
    }),
  );

  const changedIds = new Set<string>();
  const orderedTiles = tiles
    .slice()
    .sort(
      (left: any, right: any) =>
        left.gridY - right.gridY ||
        left.gridX - right.gridX ||
        left.id.localeCompare(right.id),
    );
  for (const tile of orderedTiles) {
    for (const adjacency of getMapGridNeighbors<{
      id: string;
      mapSpaceId: string;
      gridX: number;
      gridY: number;
      hidden?: boolean;
    }>(tiles, tile)) {
      if (adjacency.side !== "right" && adjacency.side !== "bottom") continue;
      const orientation =
        adjacency.side === "right"
          ? ("horizontal" as const)
          : ("vertical" as const);
      const first = normalizedById.get(tile.id);
      const second = normalizedById.get(adjacency.neighbor.id);
      if (!first || !second)
        throw new Error("绘卷接缝两侧图块没有完成归一化。");
      const corrected = await harmonizeRuntimeMapTilePair(
        first,
        second,
        orientation,
      );
      normalizedById.set(tile.id, corrected.first);
      normalizedById.set(adjacency.neighbor.id, corrected.second);
      changedIds.add(tile.id);
      changedIds.add(adjacency.neighbor.id);
    }
  }

  const updates = await Promise.all(
    tiles.map(async (tile: any) => {
      const corrected = normalizedById.get(tile.id);
      if (!corrected)
        throw new Error(`“${tile.regionId}”的绘卷图块没有完成接缝整理。`);
      if (!changedIds.has(tile.id)) {
        return {
          id: tile.id,
          regionId: tile.regionId,
          image: tile.imageUrl,
          changed: false,
        };
      }
      const image = await persistGeneratedImageUrl(
        `data:image/png;base64,${corrected.toString("base64")}`,
        "runtime_region_map",
        { forceJpeg: true },
      );
      return { id: tile.id, regionId: tile.regionId, image, changed: true };
    }),
  );
  return { updates, seamCorrectionVersion: 2 };
}

export function buildRuntimeMapLandmarkPrompt(scenes: any[]) {
  return `
这是一张最终生成的方形俯视区域地图。请找到下面每个地点在地图里实际画出的地标中心。

地点：
${JSON.stringify(
  scenes.map((scene: any, sceneIndex: number) => ({
    sceneIndex,
    name: cleanLightSceneText(scene?.name, 80),
    description: cleanLightSceneText(scene?.description, 220),
  })),
)}

返回有效 JSON。x、y 是 0 到 1 的归一化坐标。每个地点必须匹配图中真实可见的建筑、地貌或路线节点；不要为了凑数把多个地点放在同一点。
{
  "markers": [
    { "sceneIndex": 0, "x": 0.2, "y": 0.7, "confidence": 0.8, "evidence": "实际看见的地标" }
  ]
}
`.trim();
}

export function normalizeRuntimeMapMarkers(raw: any, scenes: any[]) {
  const source = Array.isArray(raw?.markers) ? raw.markers : [];
  const columns = Math.max(1, Math.ceil(Math.sqrt(scenes.length)));
  const rows = Math.max(1, Math.ceil(scenes.length / columns));
  const fallbackFor = (sceneIndex: number) => ({
    x: Number((((sceneIndex % columns) + 0.5) / columns).toFixed(4)),
    y: Number(((Math.floor(sceneIndex / columns) + 0.5) / rows).toFixed(4)),
  });
  const markers = scenes.map((_: any, sceneIndex: number) => {
    const marker = source.find(
      (item: any) => Number(item?.sceneIndex) === sceneIndex,
    );
    const x = Number(marker?.x);
    const y = Number(marker?.y);
    const confidence = Number(marker?.confidence);
    const fallback = fallbackFor(sceneIndex);
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      x < 0.04 ||
      x > 0.96 ||
      y < 0.04 ||
      y > 0.96
    ) {
      return {
        sceneIndex,
        ...fallback,
        confidence: 0,
      };
    }
    return {
      sceneIndex,
      x: Number(x.toFixed(4)),
      y: Number(y.toFixed(4)),
      confidence: Number.isFinite(confidence)
        ? Math.max(0, Math.min(1, confidence))
        : undefined,
    };
  });
  for (let index = 0; index < markers.length; index += 1) {
    for (
      let otherIndex = index + 1;
      otherIndex < markers.length;
      otherIndex += 1
    ) {
      if (
        Math.hypot(
          markers[index].x - markers[otherIndex].x,
          markers[index].y - markers[otherIndex].y,
        ) < 0.07
      ) {
        const fallback = fallbackFor(otherIndex);
        markers[otherIndex] = {
          ...markers[otherIndex],
          ...fallback,
          confidence: 0,
        };
      }
    }
  }
  return markers;
}

export async function generateRuntimeRegionMapImage(reqBody: any, mode: "single" | "batch" = "single") {
  const settings = reqBody?.settings || {};
  const plan = reqBody?.plan || {};
  const scenes = Array.isArray(plan?.scenes) ? plan.scenes.slice(0, 12) : [];
  if (!scenes.length) throw new Error("新区地图缺少地点方案。");
  const edgeAssets = await buildRuntimeMapEdgeAssets(reqBody?.mapContext);
  // Real adjacent terrain takes precedence. Style-only images seed new maps.
  const styleReference = !edgeAssets.length && reqBody?.illustratedMapArtReferenceImage
    ? await resolveImageInputToDataUrl(reqBody.illustratedMapArtReferenceImage)
    : "";
  if (!edgeAssets.length && reqBody?.illustratedMapArtReferenceImage && !styleReference.startsWith("data:image/")) {
    throw new Error("大地图画风参考图无法读取，请重新选择；尚未调用图片模型。");
  }
  const effectiveMapArtGuide =
    String(reqBody?.illustratedMapArtGuide || "").trim() ||
    String(reqBody?.scenarioImagePrompt || "").trim();
  const prompt = buildRuntimeMapImagePrompt(
    plan,
    scenes,
    edgeAssets.map((asset) => asset.side),
    effectiveMapArtGuide,
    Boolean(styleReference),
    reqBody?.worldSourceName,
  );
  if (
    reqBody?.mapContext?.requireNeighborEdges === true &&
    !edgeAssets.length
  ) {
    throw new Error("这张绘卷必须读取相邻图块，但服务端没有收到可用邻边。");
  }
  let generatedDataUrl = "";
  let generatedPrompt = prompt;
  // Single requests have 360s client-side: reserve 75s for landmarks and
  // ~30s for transfer/processing. Batch streams have a 900s idle timeout.
  // Retry an early failure (including 25s backoff on 429), not a slow paid edit.
  const editTiming = {
    timeoutMs: mode === "batch" ? 300000 : 220000,
    providerRetries: 1,
    retryStartWindowMs: 35000,
  };
  if (edgeAssets.length) {
    const editInputs = await createRuntimeMapEditInputs(edgeAssets);
    const generated = await generateCharacterPackageEditImage({
      settings,
      referenceImage: editInputs.referenceImage,
      skipReferenceCompression: true,
      persistResult: false,
      prompt,
      size: `${RUNTIME_MAP_WORK_SIZE}x${RUNTIME_MAP_WORK_SIZE}`,
      quality: "auto",
      ...editTiming,
      prefix: "runtime_region_map",
      label: "runtime-region-map-image-edits",
      promptId: "runtime-region-map-image",
      referenceFileName: "adjacent-map-edges.png",
      imageFieldName: "image[]",
      outputFormat: "jpeg",
      moderation: "auto",
      normalizeReturnedSize: false,
    });
    generatedDataUrl = await finalizeRuntimeMapTile(
      generated.dataUrl,
      edgeAssets,
    );
    generatedPrompt = generated.prompt;
  } else if (styleReference) {
    const generated = await generateCharacterPackageEditImage({
      settings,
      referenceImage: styleReference,
      persistResult: false,
      prompt,
      size: `${RUNTIME_MAP_WORK_SIZE}x${RUNTIME_MAP_WORK_SIZE}`,
      quality: "auto",
      ...editTiming,
      prefix: "runtime_region_map",
      label: "runtime-region-map-style-seed",
      promptId: "runtime-region-map-image",
      referenceFileName: "map-art-style.png",
      imageFieldName: "image[]",
      outputFormat: "jpeg",
      moderation: "auto",
      normalizeReturnedSize: false,
    });
    generatedDataUrl = await finalizeStandaloneRuntimeMapTile(generated.dataUrl);
    generatedPrompt = generated.prompt;
  } else {
    const generated = await generatePromptOnlyImage({
      settings,
      prompt,
      size: `${RUNTIME_MAP_WORK_SIZE}x${RUNTIME_MAP_WORK_SIZE}`,
      prefix: "runtime_region_map",
      label: "runtime-region-map-image",
    });
    generatedDataUrl = await finalizeStandaloneRuntimeMapTile(
      await localImageUrlToDataUrl(generated.url),
    );
    generatedPrompt = generated.prompt;
  }
  const [image, displayImage] = await Promise.all([
    persistGeneratedImageUrl(
      generatedDataUrl,
      "runtime_region_map",
      { forceJpeg: true },
    ),
    persistRuntimeMapDisplayImageUrl(generatedDataUrl).catch((error) => {
      console.warn("[runtime-map-display-image] using full-size fallback", {
        message: error instanceof Error ? error.message : String(error),
      });
      return "";
    }),
  ]);
  const depthPromise = optionalMapImageDepth(image);
  let normalizedMarkers: ReturnType<typeof normalizeRuntimeMapMarkers>;
  try {
    let landmarkVisionUrl = generatedDataUrl;
    try {
      const parsedMap = dataUrlToBuffer(generatedDataUrl);
      if (parsedMap) {
        const compactMapBuf = await sharp(parsedMap.buffer)
          .resize(1024, 1024, { fit: "inside", withoutEnlargement: true })
          .jpeg({ quality: 82 })
          .toBuffer();
        landmarkVisionUrl = `data:image/jpeg;base64,${compactMapBuf.toString("base64")}`;
      }
    } catch {
      landmarkVisionUrl = generatedDataUrl;
    }
    const rawMarkers = await callCharacterTextJsonWithImages({
      settings,
      prompt: buildRuntimeMapLandmarkPrompt(scenes),
      images: [{ label: "final generated region map", url: landmarkVisionUrl }],
      label: "runtime region map landmark placement",
      timeoutMs: 75000,
      webSearch: false,
      reasoningEffort: "low",
    });
    normalizedMarkers = normalizeRuntimeMapMarkers(rawMarkers, scenes);
  } catch (error) {
    console.warn("[runtime-map-markers] using deterministic fallback", {
      reason: error instanceof Error ? error.message : String(error),
      sceneCount: scenes.length,
    });
    normalizedMarkers = normalizeRuntimeMapMarkers({}, scenes);
  }
  return {
    image,
    displayImage: displayImage || undefined,
    depth: await depthPromise,
    prompt: generatedPrompt,
    markers: normalizedMarkers,
    createdAt: Date.now(),
  };
}
