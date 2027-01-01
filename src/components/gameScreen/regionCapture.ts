import type { PanoramaPosition } from "../PanoramaViewer";
import type { SceneHotspot, RegionActionPayload, RegionSelection } from "../../types/game";
import { masterImageUrl } from "../../lib/masterImageUrl";
import type { PanoramaPng } from "../../lib/panoramaDisplay";

import { drawSelectionMarker, regionPath, type RegionRect } from '../../lib/regionLasso';
export type SelectionRect = RegionRect;

export type RegionDraft = {
  selection: RegionSelection;
  worldOutline?: PanoramaPosition[];
  rect: SelectionRect;
  regionImage: string | null;
  fullImage: string | null;
  markedImage: string | null;
  regionImageSize: { width: number; height: number } | null;
  worldPosition: PanoramaPosition | null;
  worldBounds: RegionActionPayload["worldBounds"];
};

export function loadImageForComposition(src: string, signal?: AbortSignal) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    if (!src.startsWith("data:") && !src.startsWith("blob:")) {
      image.crossOrigin = "anonymous";
    }
    image.decoding = "async";
    image.onload = async () => {
      if (signal?.aborted) return reject(signal.reason);
      try { await image.decode?.(); } catch { /* use the original drawImage fallback */ }
      resolve(image);
    };
    image.onerror = () => reject(new Error("无法读取局部改图用于全景合成"));
    image.src = masterImageUrl(src);
  });
}

function drawLayer(
  context: CanvasRenderingContext2D,
  patchImage: HTMLImageElement,
  rect: NonNullable<SceneHotspot["patchTextureRect"]>,
) {
  const drawPatch = (
    x: number,
    width: number,
    sourceX = 0,
    sourceWidth = patchImage.naturalWidth || patchImage.width,
  ) => {
    context.drawImage(
      patchImage,
      sourceX,
      0,
      sourceWidth,
      patchImage.naturalHeight || patchImage.height,
      x,
      rect.y,
      width,
      rect.height,
    );
  };

  if (rect.wraps) {
    const rightWidth = context.canvas.width - rect.x;
    const leftWidth = Math.max(0, rect.width - rightWidth);
    const patchWidth = patchImage.naturalWidth || patchImage.width;
    const rightSourceWidth = Math.max(1, Math.round((rightWidth / rect.width) * patchWidth));
    drawPatch(rect.x, rightWidth, 0, rightSourceWidth);
    if (leftWidth > 0) drawPatch(0, leftWidth, rightSourceWidth, patchWidth - rightSourceWidth);
  } else {
    drawPatch(rect.x, rect.width);
  }
}

type WorkerPatchRect = NonNullable<SceneHotspot["patchTextureRect"]>;
type WorkerReply = { type: "ready" | "drawn" } | { type: "done"; blob: Blob; width: number; height: number } | { type: "error"; message: string };

function createPanoramaCompositionWorker(signal?: AbortSignal) {
  if (typeof Worker === "undefined" || typeof createImageBitmap !== "function" || typeof OffscreenCanvas === "undefined") return null;
  let worker: Worker;
  try {
    worker = new Worker(new URL("../../workers/panoramaPatchComposition.worker.ts", import.meta.url), { type: "module" });
  } catch {
    return null;
  }
  let pending: { resolve: (reply: WorkerReply) => void; reject: (error: unknown) => void } | null = null;
  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    signal?.removeEventListener("abort", onAbort);
    worker.terminate();
  };
  const onAbort = () => {
    pending?.reject(signal?.reason || new DOMException("Aborted", "AbortError"));
    pending = null;
    cleanup();
  };
  worker.onmessage = (event: MessageEvent<WorkerReply>) => {
    const reply = event.data;
    if (reply.type === "error") {
      pending?.reject(new Error(reply.message));
      pending = null;
      cleanup();
      return;
    }
    const task = pending;
    pending = null;
    task?.resolve(reply);
  };
  worker.onerror = (event) => {
    pending?.reject(event.error || new Error(event.message || "全景合成 Worker 失败"));
    pending = null;
    cleanup();
  };
  signal?.addEventListener("abort", onAbort, { once: true });

  const send = (payload: Record<string, unknown>, transfers: Transferable[] = []) => {
    if (closed) return Promise.reject(signal?.reason || new Error("全景合成 Worker 已关闭"));
    signal?.throwIfAborted();
    return new Promise<WorkerReply>((resolve, reject) => {
      pending = { resolve, reject };
      worker.postMessage(payload, transfers);
    });
  };
  return {
    async start(image: HTMLImageElement) {
      const bitmap = await createImageBitmap(image);
      try { await send({ type: "start", image: bitmap }, [bitmap]); }
      catch (error) { try { bitmap.close(); } catch { /* already transferred */ } throw error; }
    },
    async drawPatch(image: HTMLImageElement, rect: WorkerPatchRect) {
      const bitmap = await createImageBitmap(image);
      try { await send({ type: "patch", image: bitmap, rect }, [bitmap]); }
      catch (error) { try { bitmap.close(); } catch { /* already transferred */ } throw error; }
    },
    async finish(): Promise<PanoramaPng> {
      const reply = await send({ type: "finish" });
      if (reply.type !== "done") throw new Error("全景合成 Worker 未返回图片");
      return { blob: reply.blob, width: reply.width, height: reply.height };
    },
    dispose: cleanup,
  };
}

async function composeOnMainThread(baseSrc: string, layers: Array<{ id: string; src: string; rect: WorkerPatchRect }>, signal?: AbortSignal, drawnPatchIds?: Set<string>): Promise<PanoramaPng | string> {
  const baseImage = await loadImageForComposition(baseSrc, signal);
  signal?.throwIfAborted();
  const canvas = document.createElement("canvas");
  canvas.width = baseImage.naturalWidth || baseImage.width;
  canvas.height = baseImage.naturalHeight || baseImage.height;
  const context = canvas.getContext("2d");
  if (!context) return baseSrc;
  context.drawImage(baseImage, 0, 0, canvas.width, canvas.height);
  const lookahead = 2;
  const preload = (layer: typeof layers[number]) => loadImageForComposition(layer.src, signal).catch(error => {
    if (!signal?.aborted) console.warn("Failed to load patch hotspot:", error);
    return null;
  });
  const pending = layers.slice(0, lookahead).map(preload);
  for (const [index, layer] of layers.entries()) {
    const image = await pending.shift()!;
    signal?.throwIfAborted();
    const next = layers[index + lookahead];
    if (next) pending.push(preload(next));
    if (!image) continue;
    try { drawLayer(context, image, layer.rect); drawnPatchIds?.add(layer.id); }
    catch (error) { console.warn("Failed to compose patch hotspot:", error); }
  }
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
  signal?.throwIfAborted();
  return blob ? { blob, width: canvas.width, height: canvas.height } : canvas.toDataURL("image/png");
}
export async function composeVisiblePatchHotspots(
  baseSrc: string,
  hotspots: SceneHotspot[],
  signal?: AbortSignal,
  drawnPatchIds?: Set<string>,
) {
  drawnPatchIds?.clear();
  const layers = hotspots.flatMap(hotspot =>
    hotspot.type === "visual_patch" && hotspot.patchVisible !== false && hotspot.patchImageUrl && hotspot.patchTextureRect
      ? [{ id: hotspot.id, src: hotspot.patchImageUrl, rect: hotspot.patchTextureRect }]
      : [],
  );
  if (!baseSrc || !layers.length) return baseSrc;
  signal?.throwIfAborted();

  const preload = (layer: typeof layers[number]) => loadImageForComposition(layer.src, signal).catch(error => {
    if (!signal?.aborted) console.warn("Failed to load patch hotspot:", error);
    return null;
  });
  const base = loadImageForComposition(baseSrc, signal);
  const lookahead = 2;
  const pending = layers.slice(0, lookahead).map(preload);
  const baseImage = await base;
  signal?.throwIfAborted();

  // Canvas composition of a 4K panorama and its large edit patches can block
  // the game thread for multiple frames. Keep the same full-size pixels and
  // order, but rasterize/encode them in a short-lived worker when supported.
  const compositor = createPanoramaCompositionWorker(signal);
  if (compositor) {
    try {
      await compositor.start(baseImage);
      for (const [index, layer] of layers.entries()) {
        const image = await pending.shift()!;
        signal?.throwIfAborted();
        const next = layers[index + lookahead];
        if (next) pending.push(preload(next));
        if (image) {
          await compositor.drawPatch(image, layer.rect);
          drawnPatchIds?.add(layer.id);
        }
      }
      signal?.throwIfAborted();
      return await compositor.finish();
    } catch (error) {
      signal?.throwIfAborted();
      console.warn("全景后台合成失败，改用兼容路径", error);
      drawnPatchIds?.clear(); // The failed worker canvas is discarded.
      return await composeOnMainThread(baseSrc, layers, signal, drawnPatchIds);
    } finally {
      compositor.dispose();
    }
  }

  // Older browsers retain the original, visually identical main-thread path.
  const canvas = document.createElement("canvas");
  canvas.width = baseImage.naturalWidth || baseImage.width;
  canvas.height = baseImage.naturalHeight || baseImage.height;
  const context = canvas.getContext("2d");
  if (!context) return baseSrc;
  context.drawImage(baseImage, 0, 0, canvas.width, canvas.height);
  for (const [index, layer] of layers.entries()) {
    const image = await pending.shift()!;
    signal?.throwIfAborted();
    const next = layers[index + lookahead];
    if (next) pending.push(preload(next));
    if (!image) continue;
    try { drawLayer(context, image, layer.rect); drawnPatchIds?.add(layer.id); }
    catch (error) { console.warn("Failed to compose patch hotspot:", error); }
  }
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
  signal?.throwIfAborted();
  return blob ? { blob, width: canvas.width, height: canvas.height } : canvas.toDataURL("image/png");
}

export function normalizeRect(startX: number, startY: number, endX: number, endY: number): SelectionRect {
  return {
    x: Math.min(startX, endX),
    y: Math.min(startY, endY),
    width: Math.abs(endX - startX),
    height: Math.abs(endY - startY),
  };
}

export async function loadImageForCanvas(src: string, options: { master?: boolean } = {}) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    if (!src.startsWith("data:") && !src.startsWith("blob:")) {
      image.crossOrigin = "anonymous";
    }
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("无法读取当前图片用于框选判定"));
    image.src = options.master === false ? src : masterImageUrl(src);
  });
}

function maskCrop(ctx: CanvasRenderingContext2D | null, rect: SelectionRect) {
  if (!ctx || !rect.outline) return;
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fill(regionPath(rect, 0, 0, ctx.canvas.width, ctx.canvas.height), 'evenodd');
  ctx.globalCompositeOperation = 'source-over';
}

export async function captureRegionImages(src: string, rect: SelectionRect, viewport: DOMRect) {
  if (!src) {
    return { regionImage: null, fullImage: null, markedImage: null, regionImageSize: null };
  }
  const image = await loadImageForCanvas(src);
  const scale = Math.max(
    image.naturalWidth / Math.max(1, viewport.width),
    image.naturalHeight / Math.max(1, viewport.height),
  );
  const displayedWidth = image.naturalWidth / scale;
  const displayedHeight = image.naturalHeight / scale;
  const offsetX = (viewport.width - displayedWidth) / 2;
  const offsetY = (viewport.height - displayedHeight) / 2;
  const sourceX = Math.max(0, Math.round((rect.x - offsetX) * scale));
  const sourceY = Math.max(0, Math.round((rect.y - offsetY) * scale));
  const sourceWidth = Math.min(
    image.naturalWidth - sourceX,
    Math.max(1, Math.round(rect.width * scale)),
  );
  const sourceHeight = Math.min(
    image.naturalHeight - sourceY,
    Math.max(1, Math.round(rect.height * scale)),
  );

  const regionCanvas = document.createElement("canvas");
  regionCanvas.width = Math.min(512, Math.max(128, sourceWidth));
  regionCanvas.height = Math.min(512, Math.max(128, sourceHeight));
  const regionCtx = regionCanvas.getContext("2d");
  regionCtx?.drawImage(
    image,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    0,
    0,
    regionCanvas.width,
    regionCanvas.height,
  );

  maskCrop(regionCtx, rect);
  const fullCanvas = document.createElement("canvas");
  const fullWidth = 1024;
  const fullHeight = Math.max(512, Math.round((image.naturalHeight / image.naturalWidth) * fullWidth));
  fullCanvas.width = fullWidth;
  fullCanvas.height = fullHeight;
  const fullCtx = fullCanvas.getContext("2d");
  const markedCanvas = document.createElement("canvas");
  markedCanvas.width = image.naturalWidth;
  markedCanvas.height = image.naturalHeight;
  const markedCtx = markedCanvas.getContext("2d");
  if (fullCtx) {
    fullCtx.drawImage(image, 0, 0, fullWidth, fullHeight);
    drawSelectionMarker(fullCtx, regionPath(rect,
      (sourceX / image.naturalWidth) * fullWidth,
      (sourceY / image.naturalHeight) * fullHeight,
      (sourceWidth / image.naturalWidth) * fullWidth,
      (sourceHeight / image.naturalHeight) * fullHeight,
    ), fullWidth);
  }
  if (markedCtx) {
    markedCtx.drawImage(image, 0, 0, markedCanvas.width, markedCanvas.height);
    drawSelectionMarker(markedCtx, regionPath(rect, sourceX, sourceY, sourceWidth, sourceHeight), markedCanvas.width);
  }

  return {
    regionImage: rect.outline ? regionCanvas.toDataURL("image/png") : regionCanvas.toDataURL("image/jpeg", 0.72),
    fullImage: fullCanvas.toDataURL("image/jpeg", 0.82),
    markedImage: markedCtx ? markedCanvas.toDataURL("image/jpeg", 0.9) : null,
    regionImageSize: {
      width: regionCanvas.width,
      height: regionCanvas.height,
    },
  };
}

export function getCanvasVisualStats(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  try {
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const stride = Math.max(4, Math.floor(data.length / 4 / 1200) * 4);
    let count = 0;
    let sum = 0;
    let sumSquares = 0;
    let min = 255;
    let max = 0;

    for (let index = 0; index < data.length; index += stride) {
      const alpha = data[index + 3];
      if (alpha < 8) continue;
      const luminance =
        data[index] * 0.2126 +
        data[index + 1] * 0.7152 +
        data[index + 2] * 0.0722;
      count += 1;
      sum += luminance;
      sumSquares += luminance * luminance;
      min = Math.min(min, luminance);
      max = Math.max(max, luminance);
    }

    if (!count) return { mean: 0, deviation: 0, range: 0 };
    const mean = sum / count;
    const variance = Math.max(0, sumSquares / count - mean * mean);
    return {
      mean,
      deviation: Math.sqrt(variance),
      range: max - min,
    };
  } catch {
    return null;
  }
}

export function isUsableRegionCapture(canvas: HTMLCanvasElement) {
  const stats = getCanvasVisualStats(canvas);
  if (!stats) return true;
  const isBlankBlack = stats.mean < 3 && stats.deviation < 2 && stats.range < 8;
  const isBlankFlat = stats.deviation < 1.2 && stats.range < 5;
  if (isBlankBlack || isBlankFlat) {
    console.warn("Region viewport capture looked blank; falling back to source image crop.", stats);
    return false;
  }
  return true;
}

export function captureRegionFromViewport(viewportElement: HTMLElement, rect: SelectionRect, photoOnly = false) {
  const source =
    viewportElement.querySelector<HTMLCanvasElement>("canvas.psv-canvas") ||
    viewportElement.querySelector("canvas") ||
    viewportElement.querySelector("img");
  if (!source) return null;

  const viewport = viewportElement.getBoundingClientRect();
  const sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = Math.max(1, Math.round(viewport.width));
  sourceCanvas.height = Math.max(1, Math.round(viewport.height));
  const sourceCtx = sourceCanvas.getContext("2d");
  if (!sourceCtx) return null;

  sourceCtx.drawImage(source, 0, 0, sourceCanvas.width, sourceCanvas.height);

  const regionCanvas = document.createElement("canvas");
  const scale = Math.min(1, 960 / Math.max(rect.width, rect.height));
  regionCanvas.width = photoOnly ? Math.max(1, Math.round(rect.width * scale)) : Math.min(512, Math.max(128, Math.round(rect.width)));
  regionCanvas.height = photoOnly ? Math.max(1, Math.round(rect.height * scale)) : Math.min(512, Math.max(128, Math.round(rect.height)));
  const regionCtx = regionCanvas.getContext("2d");
  regionCtx?.drawImage(
    sourceCanvas,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    0,
    0,
    regionCanvas.width,
    regionCanvas.height,
  );
  if (!isUsableRegionCapture(regionCanvas)) return null;

  maskCrop(regionCtx, rect);
  if (photoOnly) return {
    regionImage: rect.outline ? regionCanvas.toDataURL("image/png") : regionCanvas.toDataURL("image/jpeg", 0.9),
    regionImageSize: { width: regionCanvas.width, height: regionCanvas.height },
    fullImage: null, markedImage: null,
  };
  const fullCanvas = document.createElement("canvas");
  const fullWidth = 1024;
  const fullHeight = Math.max(512, Math.round((sourceCanvas.height / sourceCanvas.width) * fullWidth));
  fullCanvas.width = fullWidth;
  fullCanvas.height = fullHeight;
  const fullCtx = fullCanvas.getContext("2d");
  const markedCanvas = document.createElement("canvas");
  markedCanvas.width = sourceCanvas.width;
  markedCanvas.height = sourceCanvas.height;
  const markedCtx = markedCanvas.getContext("2d");
  if (fullCtx) {
    fullCtx.drawImage(sourceCanvas, 0, 0, fullWidth, fullHeight);
    drawSelectionMarker(fullCtx, regionPath(rect,
      (rect.x / sourceCanvas.width) * fullWidth,
      (rect.y / sourceCanvas.height) * fullHeight,
      (rect.width / sourceCanvas.width) * fullWidth,
      (rect.height / sourceCanvas.height) * fullHeight,
    ), fullWidth);
  }
  if (markedCtx) {
    markedCtx.drawImage(sourceCanvas, 0, 0, markedCanvas.width, markedCanvas.height);
    drawSelectionMarker(markedCtx, regionPath(rect, rect.x, rect.y, rect.width, rect.height), markedCanvas.width);
  }

  return {
    regionImage: rect.outline ? regionCanvas.toDataURL("image/png") : regionCanvas.toDataURL("image/jpeg", 0.72),
    fullImage: fullCanvas.toDataURL("image/jpeg", 0.82),
    markedImage: markedCtx ? markedCanvas.toDataURL("image/jpeg", 0.9) : null,
    regionImageSize: {
      width: regionCanvas.width,
      height: regionCanvas.height,
    },
  };
}
