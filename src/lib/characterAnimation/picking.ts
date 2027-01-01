import { DataUtils } from "three";
import { bodyWeights, clamp, type Pose } from "./motion";

export type Crop = "full" | "face" | "head";
export type Point = [number, number];
export const cropRegion = (crop: Crop): [number, number, number] =>
  crop === "head" ? [160 / 512, 32 / 512, 192 / 512] :
    crop === "face" ? [128 / 512, 16 / 512, 256 / 512] : [0, 0, 1];

// Match the shader's half-float flow sampling, including the three packed fields.
export function bodySource(uv: Point, pose: Pose, data: Uint16Array, size: number, layers = 30): Point {
  const x = clamp(uv[0] * size - .5, 0, size - 1);
  const y = clamp(uv[1] * size - .5, 0, size - 1);
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const sampleFlow = (layer: number): Point => {
    const out: Point = [0, 0];
    for (const [ix, wx] of [[x0, 1 - fx], [Math.min(x0 + 1, size - 1), fx]]) {
      for (const [iy, wy] of [[y0, 1 - fy], [Math.min(y0 + 1, size - 1), fy]]) {
        const offset = ((layer * size + iy) * size * 3 + ix) * 4;
        for (let c = 0; c < 2; c++)
          out[c] += DataUtils.fromHalfFloat(data[offset + c]) * wx * wy;
      }
    }
    return out;
  };
  const flow: Point = [0, 0];
  for (const [layer, weight] of bodyWeights(pose)) {
    const s = sampleFlow(layer);
    flow[0] += s[0] * weight;
    flow[1] += s[1] * weight;
  }
  const tilt = clamp(pose.tilt ?? 0, -1, 1);
  if (layers >= 32 && Math.abs(tilt) > 1e-4) {
    const tiltSample = sampleFlow(tilt < 0 ? 30 : 31);
    const neutralSample = sampleFlow(7);
    const w = Math.abs(tilt);
    flow[0] += (tiltSample[0] - neutralSample[0]) * w;
    flow[1] += (tiltSample[1] - neutralSample[1]) * w;
  }
  return [clamp(uv[0] + flow[0] * .5), clamp(uv[1] + flow[1] * .5)];
}

export function screenUv(point: Point, width: number, height: number, crop: Crop): Point | null {
  if (width <= 0 || height <= 0) return null;
  const size = Math.min(width, height);
  const x = (point[0] - (width - size) / 2) / size;
  const y = (point[1] - (height - size) / 2) / size;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  const [ox, oy, span] = cropRegion(crop);
  return [ox + x * span, oy + y * span];
}

export function uvScreen(uv: Point, width: number, height: number, crop: Crop): Point {
  const [ox, oy, span] = cropRegion(crop), size = Math.min(width, height);
  return [(uv[0] - ox) / span * size + (width - size) / 2,
    (uv[1] - oy) / span * size + (height - size) / 2];
}
