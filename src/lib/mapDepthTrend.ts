import type { MapDepthField } from "./illustratedMapDepth";

export type DepthTrend = { x: number; y: number };

export function depthTrendAt(trend: DepthTrend, u: number, v: number) {
  return trend.x * (u - .5) + trend.y * (v - .5);
}

export function fitDepthTrend(field: MapDepthField): DepthTrend {
  let xx = 0, yy = 0, xz = 0, yz = 0;
  for (let y = 0; y < field.height; y++) {
    for (let x = 0; x < field.width; x++) {
      const u = field.width > 1 ? x / (field.width - 1) - .5 : 0;
      const v = field.height > 1 ? y / (field.height - 1) - .5 : 0;
      const depth = field.pixels[(y * field.width + x) * 4] / 255;
      xx += u * u; yy += v * v;
      xz += u * depth; yz += v * depth;
    }
  }
  // A complete rectangular grid has centered, orthogonal x/y columns.
  // This fits an image-space trend, not a camera pose or a ground plane.
  return { x: xx ? xz / xx : 0, y: yy ? yz / yy : 0 };
}

export function depthTrendRange(field: MapDepthField, trend: DepthTrend, amount: number) {
  let min = 0, max = 1;
  for (let y = 0; y < field.height; y++) {
    for (let x = 0; x < field.width; x++) {
      const u = field.width > 1 ? x / (field.width - 1) : .5;
      const v = field.height > 1 ? y / (field.height - 1) : .5;
      const value = field.pixels[(y * field.width + x) * 4] / 255
        - depthTrendAt(trend, u, v) * amount;
      min = Math.min(min, value); max = Math.max(max, value);
    }
  }
  // Keep both surfaces above the pedestal without clipping or stretching relief.
  return { offset: -min, displayMax: max - min };
}
