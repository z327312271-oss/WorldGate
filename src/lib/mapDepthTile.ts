import { MAP_TILE_RELIEF_DEPTH_SIZE } from "./illustratedMapDepth";
import type { PackedRelief, ReliefInput } from "./mapReliefGeometry";

export type DepthTile<T> = { image: T; size: number; smooth: boolean };
export type ReliefRequest = ReliefInput | DepthTile<ImageBitmap>;
export type ReliefReply = PackedRelief | { error: string };

// Keep both samplers identical. Only the small trend field estimates the tilt.
export function readDepthTile(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  { image, size, smooth }: DepthTile<HTMLImageElement | ImageBitmap>,
): ReliefInput {
  const scale = Math.min(1, MAP_TILE_RELIEF_DEPTH_SIZE / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法读取地图深度图");
  ctx.drawImage(image, 0, 0, width, height);
  const field = { pixels: ctx.getImageData(0, 0, width, height).data, width, height };
  canvas.width = canvas.height = 64;
  ctx.drawImage(image, 0, 0, 64, 64);
  const trendField = { pixels: ctx.getImageData(0, 0, 64, 64).data, width: 64, height: 64 };
  return { field, trendField, size, smooth };
}
