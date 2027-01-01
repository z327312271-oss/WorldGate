import { drawSelectionMarker, panoramaOutline } from '../../lib/regionLasso';
import type { CharacterStateCandidate, LightSceneHotspotPlacement, RegionActionPayload, SceneHotspot } from "../../types/game";
import { clampPitch, clampUnit, normalizeYaw } from "./mapCoordinates";
import { masterImageUrl } from "../../lib/masterImageUrl";

export function loadCanvasImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    if (!src.startsWith("data:") && !src.startsWith("blob:")) {
      image.crossOrigin = "anonymous";
    }
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("无法读取当前全景图用于局部合成"));
    image.src = masterImageUrl(src);
  });
}

export async function loadImageAsDataUrl(src: string) {
  if (src.startsWith("data:image/")) return src;
  const image = await loadCanvasImage(src);
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth || image.width;
  canvas.height = image.naturalHeight || image.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("浏览器无法恢复进入新场景参考图");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}

export async function cropPanoramaPlacementReference(
  imageDataUrl: string,
  placement: LightSceneHotspotPlacement,
) {
  const image = await loadCanvasImage(imageDataUrl);
  const imageWidth = image.naturalWidth || image.width;
  const imageHeight = image.naturalHeight || image.height;
  const width = Math.min(0.4, Math.max(0.035, Number(placement.width) || 0.12));
  const height = Math.min(0.5, Math.max(0.045, Number(placement.height) || 0.18));
  const centerX = clampUnit(Number(placement.x));
  const centerY = clampUnit(Number(placement.y));
  const cropWidth = Math.min(0.5, width * 1.32);
  const cropHeight = Math.min(0.62, height * 1.2);
  const cropTop = Math.max(0, Math.min(1 - cropHeight, centerY - cropHeight / 2));
  const cropLeft = centerX - cropWidth / 2;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(imageWidth * cropWidth));
  canvas.height = Math.max(1, Math.round(imageHeight * cropHeight));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("浏览器无法裁取全景中的人物外观");

  let consumed = 0;
  while (consumed < cropWidth - 1e-6) {
    const normalizedStart = ((cropLeft + consumed) % 1 + 1) % 1;
    const segmentWidth = Math.min(cropWidth - consumed, 1 - normalizedStart);
    context.drawImage(
      image,
      normalizedStart * imageWidth,
      cropTop * imageHeight,
      segmentWidth * imageWidth,
      cropHeight * imageHeight,
      (consumed / cropWidth) * canvas.width,
      0,
      (segmentWidth / cropWidth) * canvas.width,
      canvas.height,
    );
    consumed += segmentWidth;
  }

  return canvas.toDataURL("image/png");
}


function shortestYawDelta(from: number, to: number) {
  let delta = normalizeYaw(to) - normalizeYaw(from);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

function hotspotBoundsToWorldPosition(hotspot: SceneHotspot) {
  const bounds = hotspot.bounds;
  if (
    !bounds ||
    typeof bounds.minYaw !== "number" ||
    typeof bounds.maxYaw !== "number" ||
    typeof bounds.minPitch !== "number" ||
    typeof bounds.maxPitch !== "number"
  ) {
    return null;
  }

  return {
    yaw: normalizeYaw(bounds.minYaw + shortestYawDelta(bounds.minYaw, bounds.maxYaw) / 2),
    pitch: clampPitch((bounds.minPitch + bounds.maxPitch) / 2),
  };
}

export function getHotspotWorldPosition(hotspot: SceneHotspot) {
  if (typeof hotspot.yaw === "number" && typeof hotspot.pitch === "number") {
    return {
      yaw: normalizeYaw(hotspot.yaw),
      pitch: clampPitch(hotspot.pitch),
    };
  }

  const boundsPosition = hotspotBoundsToWorldPosition(hotspot);
  if (boundsPosition) return boundsPosition;

  return null;
}

function yawToTextureX(yaw: number, imageWidth: number) {
  return (((normalizeYaw(yaw) / (Math.PI * 2) + 0.5) % 1) * imageWidth);
}

export function getPatchTextureRect(
  selection: RegionActionPayload["selection"],
  worldPosition: RegionActionPayload["worldPosition"] | undefined | null,
  worldBounds: RegionActionPayload["worldBounds"] | undefined | null,
  viewState: RegionActionPayload["viewState"] | undefined | null,
  imageWidth: number,
  imageHeight: number,
) {
  if (
    worldBounds &&
    Number.isFinite(worldBounds.minYaw) &&
    Number.isFinite(worldBounds.maxYaw) &&
    Number.isFinite(worldBounds.minPitch) &&
    Number.isFinite(worldBounds.maxPitch)
  ) {
    const centerYaw = normalizeYaw(
      worldBounds.minYaw + shortestYawDelta(worldBounds.minYaw, worldBounds.maxYaw) / 2,
    );
    const halfYawFromBounds = Math.max(
      Math.abs(shortestYawDelta(centerYaw, worldBounds.minYaw)),
      Math.abs(shortestYawDelta(centerYaw, worldBounds.maxYaw)),
    );
    const halfYawFromSelection =
      ((selection.width || 0.12) * Math.PI * 2) / 2;
    const halfYaw = Math.max(0.006, Math.min(Math.PI, halfYawFromBounds || halfYawFromSelection));
    const pitchTop = Math.max(worldBounds.minPitch, worldBounds.maxPitch);
    const pitchBottom = Math.min(worldBounds.minPitch, worldBounds.maxPitch);
    const heightFromBounds =
      ((pitchTop - pitchBottom) / Math.PI) * imageHeight;
    const heightFromSelection = (selection.height || 0.12) * imageHeight;
    const width = Math.max(2, Math.min(imageWidth, (halfYaw * 2 / (Math.PI * 2)) * imageWidth));
    const height = Math.max(2, Math.min(imageHeight, heightFromBounds || heightFromSelection));
    const centerX = yawToTextureX(centerYaw, imageWidth);
    const centerPitch = (pitchTop + pitchBottom) / 2;
    const centerY = ((Math.PI / 2 - centerPitch) / Math.PI) * imageHeight;
    const x = centerX - width / 2;
    const y = Math.max(0, Math.min(imageHeight - height, centerY - height / 2));
    const yTop = Math.max(
      0,
      Math.min(
        imageHeight - 1,
        y,
      ),
    );
    const wrappedX = ((x % imageWidth) + imageWidth) % imageWidth;
    const wraps = wrappedX + width > imageWidth;
    return {
      x: wrappedX,
      y: yTop,
      width,
      height,
      wraps,
    };
  }

  if (worldPosition && Number.isFinite(worldPosition.yaw) && Number.isFinite(worldPosition.pitch)) {
    const horizontalFov = viewState?.horizontalFov || Math.PI * 0.62;
    const verticalFov =
      viewState?.verticalFov ||
      horizontalFov * (selection.viewportHeight / Math.max(1, selection.viewportWidth));
    const centerYaw = normalizeYaw(worldPosition.yaw);
    const centerPitch = Math.min(Math.PI / 2, Math.max(-Math.PI / 2, worldPosition.pitch));
    const width = Math.max(
      2,
      Math.min(imageWidth, (Math.max(0.01, selection.width * horizontalFov) / (Math.PI * 2)) * imageWidth),
    );
    const height = Math.max(
      2,
      Math.min(imageHeight, (Math.max(0.01, selection.height * verticalFov) / Math.PI) * imageHeight),
    );
    const centerX = yawToTextureX(centerYaw, imageWidth);
    const centerY = ((Math.PI / 2 - centerPitch) / Math.PI) * imageHeight;
    const x = centerX - width / 2;
    const y = Math.max(0, Math.min(imageHeight - height, centerY - height / 2));
    const wrappedX = ((x % imageWidth) + imageWidth) % imageWidth;
    return {
      x: wrappedX,
      y,
      width,
      height,
      wraps: wrappedX + width > imageWidth,
    };
  }

  return {
    x: Math.max(0, Math.min(imageWidth - 1, selection.x * imageWidth)),
    y: Math.max(0, Math.min(imageHeight - 1, selection.y * imageHeight)),
    width: Math.max(1, Math.min(imageWidth, selection.width * imageWidth)),
    height: Math.max(1, Math.min(imageHeight, selection.height * imageHeight)),
    wraps: false,
  };
}

function snapPatchTextureRect(
  rect: ReturnType<typeof getPatchTextureRect>,
  imageWidth: number,
  imageHeight: number,
) {
  const x = Math.max(0, Math.min(imageWidth - 1, Math.floor(rect.x)));
  const y = Math.max(0, Math.min(imageHeight - 1, Math.floor(rect.y)));
  const rawRight = rect.x + rect.width;
  const rawBottom = rect.y + rect.height;
  const height = Math.max(1, Math.min(imageHeight - y, Math.ceil(rawBottom) - y));
  const width = rect.wraps
    ? Math.max(1, Math.min(imageWidth, Math.ceil(rect.width)))
    : Math.max(1, Math.min(imageWidth - x, Math.ceil(rawRight) - x));
  return { x, y, width, height, wraps: rect.wraps };
}

function expandTextureRectForSceneBlock(
  rect: CharacterStateCandidate["rect"],
  imageWidth: number,
  imageHeight: number,
) {
  const horizontalPadding = Math.max(40, Math.min(128, Math.round(rect.width * 0.32)));
  const topPadding = Math.max(24, Math.min(96, Math.round(rect.height * 0.16)));
  const bottomPadding = Math.max(40, Math.min(140, Math.round(rect.height * 0.24)));
  const width = Math.max(1, Math.min(imageWidth, rect.width + horizontalPadding * 2));
  const rawX = rect.x - horizontalPadding;
  const x = width >= imageWidth ? 0 : ((rawX % imageWidth) + imageWidth) % imageWidth;
  const y = Math.max(0, Math.floor(rect.y - topPadding));
  const rawBottom = rect.y + rect.height + bottomPadding;
  const height = Math.max(1, Math.min(imageHeight - y, Math.ceil(rawBottom) - y));
  return {
    x,
    y,
    width,
    height,
    wraps: width < imageWidth && (Boolean(rect.wraps) || rawX < 0 || x + width > imageWidth),
  };
}

function expandTextureRectForCharacterState(
  rect: CharacterStateCandidate["rect"],
  imageWidth: number,
  imageHeight: number,
) {
  const horizontalPadding = Math.max(25, Math.min(35, Math.round(rect.width * 0.09)));
  const topPadding = Math.max(25, Math.min(35, Math.round(rect.height * 0.07)));
  const bottomPadding = Math.max(25, Math.min(35, Math.round(rect.height * 0.11)));
  const width = Math.max(1, Math.min(imageWidth, rect.width + horizontalPadding * 2));
  const rawX = rect.x - horizontalPadding;
  const x = width >= imageWidth ? 0 : ((rawX % imageWidth) + imageWidth) % imageWidth;
  const y = Math.max(0, Math.floor(rect.y - topPadding));
  const rawBottom = rect.y + rect.height + bottomPadding;
  const height = Math.max(1, Math.min(imageHeight - y, Math.ceil(rawBottom) - y));
  return {
    x,
    y,
    width,
    height,
    wraps: width < imageWidth && (Boolean(rect.wraps) || rawX < 0 || x + width > imageWidth),
    padding: {
      left: horizontalPadding,
      right: horizontalPadding,
      top: topPadding,
      bottom: bottomPadding,
    },
  };
}

function computePatchFeather(width: number, height: number) {
  return Math.max(2, Math.min(20, Math.round(Math.min(width, height) * 0.075)));
}

function getEdgeAlpha(x: number, y: number, width: number, height: number, feather: number) {
  if (feather <= 0) return 255;
  const edgeDistance = Math.min(x, y, width - 1 - x, height - 1 - y);
  return Math.max(0, Math.min(255, Math.round((edgeDistance / feather) * 255)));
}

function dilateMask(mask: Uint8Array, width: number, height: number, radius: number) {
  if (radius <= 0) return mask;
  const horizontal = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let value = 0;
      const from = Math.max(0, x - radius);
      const to = Math.min(width - 1, x + radius);
      for (let sx = from; sx <= to; sx++) {
        if (mask[row + sx] > 0) {
          value = 255;
          break;
        }
      }
      horizontal[row + x] = value;
    }
  }

  const vertical = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let value = 0;
      const from = Math.max(0, y - radius);
      const to = Math.min(height - 1, y + radius);
      for (let sy = from; sy <= to; sy++) {
        if (horizontal[sy * width + x] > 0) {
          value = 255;
          break;
        }
      }
      vertical[y * width + x] = value;
    }
  }
  return vertical;
}

function blurMask(mask: Uint8Array, width: number, height: number, radius: number) {
  if (radius <= 0) return mask;
  const horizontal = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let x = -radius; x <= radius; x++) {
      const sx = Math.max(0, Math.min(width - 1, x));
      sum += mask[row + sx];
    }
    for (let x = 0; x < width; x++) {
      horizontal[row + x] = Math.round(sum / (radius * 2 + 1));
      const removeX = Math.max(0, x - radius);
      const addX = Math.min(width - 1, x + radius + 1);
      sum += mask[row + addX] - mask[row + removeX];
    }
  }

  const vertical = new Uint8Array(mask.length);
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let y = -radius; y <= radius; y++) {
      const sy = Math.max(0, Math.min(height - 1, y));
      sum += horizontal[sy * width + x];
    }
    for (let y = 0; y < height; y++) {
      vertical[y * width + x] = Math.round(sum / (radius * 2 + 1));
      const removeY = Math.max(0, y - radius);
      const addY = Math.min(height - 1, y + radius + 1);
      sum += horizontal[addY * width + x] - horizontal[removeY * width + x];
    }
  }
  return vertical;
}

function sharpenPatchData(source: Uint8ClampedArray, width: number, height: number, amount: number) {
  const output = new Uint8ClampedArray(source);
  if (amount <= 0 || width < 3 || height < 3) return output;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const index = (y * width + x) * 4;
      const left = index - 4;
      const right = index + 4;
      const top = index - width * 4;
      const bottom = index + width * 4;
      for (let channel = 0; channel < 3; channel++) {
        const value =
          source[index + channel] * (1 + amount * 4) -
          (source[left + channel] + source[right + channel] + source[top + channel] + source[bottom + channel]) *
            amount;
        output[index + channel] = Math.max(0, Math.min(255, Math.round(value)));
      }
    }
  }
  return output;
}

function createBlendedPatchCanvas(
  baseCanvas: HTMLCanvasElement,
  sourceCanvas: HTMLCanvasElement,
  options: { mode?: "semantic-delta" | "scene-block" } = {},
) {
  const width = sourceCanvas.width;
  const height = sourceCanvas.height;
  const mode = options.mode || "semantic-delta";
  const patchCanvas = document.createElement("canvas");
  patchCanvas.width = width;
  patchCanvas.height = height;
  const baseContext = baseCanvas.getContext("2d");
  const sourceContext = sourceCanvas.getContext("2d");
  const patchContext = patchCanvas.getContext("2d");
  if (!baseContext || !sourceContext || !patchContext) {
    throw new Error("浏览器无法创建局部贴片画布");
  }

  const baseImageData = baseContext.getImageData(0, 0, width, height);
  const sourceImageData = sourceContext.getImageData(0, 0, width, height);
  const sharpenAmount = 0.16;
  const sharpenedSource = sharpenPatchData(sourceImageData.data, width, height, sharpenAmount);
  const deltaThreshold = 18;
  const rawMask = new Uint8Array(width * height);
  let changedPixels = 0;

  for (let index = 0; index < rawMask.length; index++) {
    const pixel = index * 4;
    const dr = Math.abs(sourceImageData.data[pixel] - baseImageData.data[pixel]);
    const dg = Math.abs(sourceImageData.data[pixel + 1] - baseImageData.data[pixel + 1]);
    const db = Math.abs(sourceImageData.data[pixel + 2] - baseImageData.data[pixel + 2]);
    const lumaDelta = 0.299 * dr + 0.587 * dg + 0.114 * db;
    const chromaDelta = Math.max(dr, dg, db);
    if (lumaDelta * 0.55 + chromaDelta * 0.45 >= deltaThreshold) {
      rawMask[index] = 255;
      changedPixels++;
    }
  }

  const changeCoverage = changedPixels / Math.max(1, rawMask.length);
  const useDeltaMask = mode === "semantic-delta" && changeCoverage > 0.002 && changeCoverage < 0.22;
  const dilationPx = useDeltaMask
    ? Math.max(2, Math.min(10, Math.round(Math.min(width, height) * 0.045)))
    : 0;
  const blurPx = useDeltaMask ? Math.max(1, Math.min(6, Math.round(dilationPx * 0.65))) : 0;
  const deltaMask = useDeltaMask
    ? blurMask(dilateMask(rawMask, width, height, dilationPx), width, height, blurPx)
    : rawMask;
  const featherPx =
    mode === "scene-block"
      ? Math.min(32, Math.max(20, computePatchFeather(width, height)))
      : computePatchFeather(width, height);
  const output = patchContext.createImageData(width, height);
  let visiblePixels = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      const pixel = index * 4;
      const edgeAlpha = getEdgeAlpha(x, y, width, height, featherPx);
      const deltaAlpha = useDeltaMask ? deltaMask[index] : 255;
      const alpha = Math.min(edgeAlpha, deltaAlpha);
      if (alpha > 8) visiblePixels++;
      output.data[pixel] = sharpenedSource[pixel];
      output.data[pixel + 1] = sharpenedSource[pixel + 1];
      output.data[pixel + 2] = sharpenedSource[pixel + 2];
      output.data[pixel + 3] = alpha;
    }
  }
  patchContext.putImageData(output, 0, 0);

  return {
    canvas: patchCanvas,
    meta: {
      blendMode: mode === "scene-block" ? "scene-block" : useDeltaMask ? "semantic-delta" : "full-region",
      featherPx,
      featherRatio: Number((featherPx / Math.max(1, Math.min(width, height))).toFixed(3)),
      deltaThreshold,
      changeCoverage: Number(changeCoverage.toFixed(4)),
      alphaCoverage: Number((visiblePixels / Math.max(1, rawMask.length)).toFixed(4)),
      dilationPx,
      blurPx,
      sharpenAmount,
    },
  };
}

function patchPath(action: RegionActionPayload, width: number, height: number, rect: ReturnType<typeof getPatchTextureRect>) {
  const path = new Path2D();
  if (!action.worldOutline?.length) path.rect(rect.x, rect.y, rect.width, rect.height);
  else {
    for (const p of panoramaOutline(action.worldOutline, width, height, rect.x)) path.lineTo(p.x, p.y);
    path.closePath();
  }
  return path;
}

export async function createMarkedPanoramaImageUrl({
  baseImageUrl,
  regionAction,
}: {
  baseImageUrl: string;
  regionAction: RegionActionPayload;
}) {
  const baseImage = await loadCanvasImage(baseImageUrl);
  const baseWidth = baseImage.naturalWidth || baseImage.width;
  const baseHeight = baseImage.naturalHeight || baseImage.height;
  const rect = getPatchTextureRect(
    regionAction.selection,
    regionAction.worldPosition,
    regionAction.worldBounds,
    regionAction.viewState,
    baseWidth,
    baseHeight,
  );
  const canvas = document.createElement("canvas");
  canvas.width = baseWidth;
  canvas.height = baseHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("浏览器无法创建带框全景图");
  context.drawImage(baseImage, 0, 0, canvas.width, canvas.height);

  const path = patchPath(regionAction, baseWidth, baseHeight, rect);
  drawSelectionMarker(context, path, baseWidth);
  if (rect.wraps) {
    context.translate(-baseWidth, 0);
    drawSelectionMarker(context, path, baseWidth);
  }

  return canvas.toDataURL("image/png");
}

export async function createLocalPatchImageUrl({
  baseImageUrl,
  patchImageUrl,
  regionAction,
}: {
  baseImageUrl: string;
  patchImageUrl: string;
  regionAction: RegionActionPayload;
}) {
  const [baseImage, patchImage] = await Promise.all([
    loadCanvasImage(baseImageUrl),
    loadCanvasImage(patchImageUrl),
  ]);
  const baseWidth = baseImage.naturalWidth || baseImage.width;
  const baseHeight = baseImage.naturalHeight || baseImage.height;
  const patchWidth = patchImage.naturalWidth || patchImage.width;
  const patchHeight = patchImage.naturalHeight || patchImage.height;
  const rect = getPatchTextureRect(
    regionAction.selection,
    regionAction.worldPosition,
    regionAction.worldBounds,
    regionAction.viewState,
    baseWidth,
    baseHeight,
  );
  const snappedRect = snapPatchTextureRect(rect, baseWidth, baseHeight);

  const looksLikeFullPanorama =
    patchWidth >= baseWidth * 0.72 ||
    patchHeight >= baseHeight * 0.72 ||
    patchWidth / Math.max(1, patchHeight) > 1.55;
  const baseCropCanvas = document.createElement("canvas");
  baseCropCanvas.width = snappedRect.width;
  baseCropCanvas.height = snappedRect.height;
  const baseCropContext = baseCropCanvas.getContext("2d");
  if (!baseCropContext) throw new Error("浏览器无法创建局部底图画布");
  baseCropContext.imageSmoothingEnabled = false;

  const sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = snappedRect.width;
  sourceCanvas.height = snappedRect.height;
  const sourceContext = sourceCanvas.getContext("2d");
  if (!sourceContext) throw new Error("浏览器无法创建局部贴片画布");
  sourceContext.imageSmoothingEnabled = false;

  const drawBaseSlice = (
    sx: number,
    sw: number,
    dx: number,
    dw: number,
  ) => {
    baseCropContext.drawImage(
      baseImage,
      sx,
      snappedRect.y,
      sw,
      snappedRect.height,
      dx,
      0,
      dw,
      sourceCanvas.height,
    );
  };

  if (snappedRect.wraps) {
    const rightWidth = baseWidth - snappedRect.x;
    const leftWidth = Math.max(0, snappedRect.width - rightWidth);
    drawBaseSlice(snappedRect.x, rightWidth, 0, rightWidth);
    if (leftWidth > 0) {
      drawBaseSlice(0, leftWidth, rightWidth, leftWidth);
    }
  } else {
    drawBaseSlice(snappedRect.x, snappedRect.width, 0, sourceCanvas.width);
  }

  if (looksLikeFullPanorama) {
    const scaleX = patchWidth / Math.max(1, baseWidth);
    const scaleY = patchHeight / Math.max(1, baseHeight);
    const sourceX = snappedRect.x * scaleX;
    const sourceY = snappedRect.y * scaleY;
    const sourceWidth = Math.max(1, snappedRect.width * scaleX);
    const sourceHeight = Math.max(1, snappedRect.height * scaleY);
    const drawSlice = (
      sx: number,
      sw: number,
      dx: number,
      dw: number,
    ) => {
      sourceContext.drawImage(
        patchImage,
        sx,
        sourceY,
        sw,
        sourceHeight,
        dx,
        0,
        dw,
        sourceCanvas.height,
      );
    };

    if (snappedRect.wraps) {
      const rightWidth = baseWidth - snappedRect.x;
      const leftWidth = Math.max(0, snappedRect.width - rightWidth);
      const rightSourceWidth = rightWidth * scaleX;
      drawSlice(sourceX, rightSourceWidth, 0, rightWidth);
      if (leftWidth > 0) {
        drawSlice(0, leftWidth * scaleX, rightWidth, leftWidth);
      }
    } else {
      drawSlice(sourceX, sourceWidth, 0, sourceCanvas.width);
    }
  } else {
    sourceContext.drawImage(
      patchImage,
      0,
      0,
      patchWidth,
      patchHeight,
      0,
      0,
      sourceCanvas.width,
      sourceCanvas.height,
    );
  }

  const patch = createBlendedPatchCanvas(baseCropCanvas, sourceCanvas);
  if (regionAction.worldOutline?.length) {
    const ctx = patch.canvas.getContext('2d')!;
    ctx.translate(-snappedRect.x, -snappedRect.y);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fill(patchPath(regionAction, baseWidth, baseHeight, rect), 'evenodd');
  }
  const cropMeta = {
    baseSize: `${baseWidth}x${baseHeight}`,
    returnedSize: `${patchWidth}x${patchHeight}`,
    cropSize: `${sourceCanvas.width}x${sourceCanvas.height}`,
    rect: {
      x: Number(snappedRect.x.toFixed(2)),
      y: Number(snappedRect.y.toFixed(2)),
      width: Number(snappedRect.width.toFixed(2)),
      height: Number(snappedRect.height.toFixed(2)),
      wraps: snappedRect.wraps,
    },
    rawRect: {
      x: Number(rect.x.toFixed(2)),
      y: Number(rect.y.toFixed(2)),
      width: Number(rect.width.toFixed(2)),
      height: Number(rect.height.toFixed(2)),
      wraps: rect.wraps,
    },
    usedFullPanoramaCrop: looksLikeFullPanorama,
    ...patch.meta,
  };
  console.log("[region-patch:crop]", cropMeta);

  return {
    url: patch.canvas.toDataURL("image/png"),
    cropMeta,
    textureRect: {
      x: Number(snappedRect.x.toFixed(2)),
      y: Number(snappedRect.y.toFixed(2)),
      width: Number(snappedRect.width.toFixed(2)),
      height: Number(snappedRect.height.toFixed(2)),
      wraps: snappedRect.wraps,
    },
    imageSize: {
      width: patch.canvas.width,
      height: patch.canvas.height,
    },
  };
}

export async function createLocalPatchFromTextureRect({
  baseImageUrl,
  materialImageUrl,
  textureRect,
  blockPatch = false,
  expandBlockPatch = true,
}: {
  baseImageUrl: string;
  materialImageUrl: string;
  textureRect: CharacterStateCandidate["rect"];
  blockPatch?: boolean;
  expandBlockPatch?: boolean;
}) {
  const [baseImage, materialImage] = await Promise.all([
    loadCanvasImage(baseImageUrl),
    loadCanvasImage(materialImageUrl),
  ]);
  const baseWidth = baseImage.naturalWidth || baseImage.width;
  const baseHeight = baseImage.naturalHeight || baseImage.height;
  const materialWidth = materialImage.naturalWidth || materialImage.width;
  const materialHeight = materialImage.naturalHeight || materialImage.height;
  if (baseWidth !== materialWidth || baseHeight !== materialHeight) {
    throw new Error(
      `角色状态素材图尺寸不一致：当前 ${baseWidth}x${baseHeight}，素材 ${materialWidth}x${materialHeight}`,
    );
  }
  const rawTextureRect = {
    x: textureRect.x,
    y: textureRect.y,
    width: textureRect.width,
    height: textureRect.height,
    wraps: Boolean(textureRect.wraps),
  };
  const visualTextureRect = blockPatch
    ? expandBlockPatch
      ? expandTextureRectForSceneBlock(rawTextureRect, baseWidth, baseHeight)
      : expandTextureRectForCharacterState(rawTextureRect, baseWidth, baseHeight)
    : rawTextureRect;
  const snappedRect = snapPatchTextureRect(visualTextureRect, baseWidth, baseHeight);

  const baseCropCanvas = document.createElement("canvas");
  baseCropCanvas.width = snappedRect.width;
  baseCropCanvas.height = snappedRect.height;
  const baseCropContext = baseCropCanvas.getContext("2d");
  if (!baseCropContext) throw new Error("浏览器无法创建角色状态底图画布");
  baseCropContext.imageSmoothingEnabled = false;

  const sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = snappedRect.width;
  sourceCanvas.height = snappedRect.height;
  const sourceContext = sourceCanvas.getContext("2d");
  if (!sourceContext) throw new Error("浏览器无法创建角色状态贴片画布");
  sourceContext.imageSmoothingEnabled = false;

  const drawSlice = (
    context: CanvasRenderingContext2D,
    image: HTMLImageElement,
    sx: number,
    sw: number,
    dx: number,
    dw: number,
  ) => {
    context.drawImage(
      image,
      sx,
      snappedRect.y,
      sw,
      snappedRect.height,
      dx,
      0,
      dw,
      snappedRect.height,
    );
  };

  if (snappedRect.wraps) {
    const rightWidth = baseWidth - snappedRect.x;
    const leftWidth = Math.max(0, snappedRect.width - rightWidth);
    drawSlice(baseCropContext, baseImage, snappedRect.x, rightWidth, 0, rightWidth);
    drawSlice(sourceContext, materialImage, snappedRect.x, rightWidth, 0, rightWidth);
    if (leftWidth > 0) {
      drawSlice(baseCropContext, baseImage, 0, leftWidth, rightWidth, leftWidth);
      drawSlice(sourceContext, materialImage, 0, leftWidth, rightWidth, leftWidth);
    }
  } else {
    drawSlice(baseCropContext, baseImage, snappedRect.x, snappedRect.width, 0, snappedRect.width);
    drawSlice(sourceContext, materialImage, snappedRect.x, snappedRect.width, 0, snappedRect.width);
  }

  const patch = createBlendedPatchCanvas(baseCropCanvas, sourceCanvas, {
    mode: blockPatch ? "scene-block" : "semantic-delta",
  });
  const cropMeta = {
    kind: "character_state_patch_crop",
    baseSize: `${baseWidth}x${baseHeight}`,
    materialSize: `${materialWidth}x${materialHeight}`,
    cropSize: `${patch.canvas.width}x${patch.canvas.height}`,
    subjectRect: {
      x: rawTextureRect.x,
      y: rawTextureRect.y,
      width: rawTextureRect.width,
      height: rawTextureRect.height,
      wraps: rawTextureRect.wraps,
    },
    autoExpandedRect:
      visualTextureRect === rawTextureRect
        ? null
        : {
            x: Number(visualTextureRect.x.toFixed(2)),
            y: Number(visualTextureRect.y.toFixed(2)),
            width: Number(visualTextureRect.width.toFixed(2)),
            height: Number(visualTextureRect.height.toFixed(2)),
            wraps: visualTextureRect.wraps,
            padding: "padding" in visualTextureRect ? visualTextureRect.padding : undefined,
          },
    rect: {
      x: snappedRect.x,
      y: snappedRect.y,
      width: snappedRect.width,
      height: snappedRect.height,
      wraps: snappedRect.wraps,
    },
    ...patch.meta,
  };
  console.log("[character-package:crop]", cropMeta);

  return {
    url: patch.canvas.toDataURL("image/png"),
    cropMeta,
    textureRect: {
      x: Number(snappedRect.x.toFixed(2)),
      y: Number(snappedRect.y.toFixed(2)),
      width: Number(snappedRect.width.toFixed(2)),
      height: Number(snappedRect.height.toFixed(2)),
      wraps: snappedRect.wraps,
    },
    imageSize: {
      width: patch.canvas.width,
      height: patch.canvas.height,
    },
  };
}

