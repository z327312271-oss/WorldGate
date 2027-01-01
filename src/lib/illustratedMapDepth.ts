import * as THREE from "three";
import { depthTrendAt, depthTrendRange, fitDepthTrend } from "./mapDepthTrend";

export type MapDepthField = { pixels: Uint8ClampedArray; width: number; height: number };
export type MapDepthSurface = {
  signature: string;
  image: string;
  mask: string;
  depth: string;
  originalSize: [number, number];
  displaySize: [number, number];
  regions: Array<{ id: string; rect: [number, number, number, number] }>;
  tileCount: number;
};
export const MAP_REFERENCE_DISTANCE = 24;
export const MAP_OBSERVATION_DEFAULTS = { motion: 100, depth: 100 };
export const MAP_OBSERVATION_LIMITS = { motion: 200, depth: 300 };
export const MAP_OBSERVATION_TRANSLATION = { x: 0.2, y: 0.1 };
export const MAP_TILE_RELIEF_BASE_HEIGHT = 0.16;
export const MAP_TILE_RELIEF_DEFAULT_GAIN = 4;
export const MAP_TILE_RELIEF_EDGE_COLLAR = 0.16;
export const MAP_TILE_RELIEF_DEPTH_SIZE = 518;
export const MAP_TILE_RELIEF_SEGMENTS = 256;
export const MAP_TILE_RELIEF_DEFAULTS = Object.freeze({
  gain: MAP_TILE_RELIEF_DEFAULT_GAIN, collar: false, detrend: true, removal: 100,
});
export type MapPhotoFrame = { x: number; y: number; visibleHeight: number; regionId: string };

export function makeMapReliefGeometry(
  width: number, height: number, segments: number, field: MapDepthField, trendField = field, computeNormals = true,
) {
  return applyMapReliefField(new THREE.PlaneGeometry(width, height, segments, segments), field, trendField, computeNormals);
}

export function applyMapReliefField(
  geometry: THREE.PlaneGeometry, field: MapDepthField, trendField: MapDepthField, computeNormals: boolean,
) {
  const segments = geometry.parameters.widthSegments;
  const trend = fitDepthTrend(trendField);
  const { gain, collar, detrend, removal } = MAP_TILE_RELIEF_DEFAULTS;
  const amount = detrend ? removal / 100 : 0;
  const { offset } = depthTrendRange(trendField, trend, amount);
  const positions = geometry.attributes.position, uv = geometry.attributes.uv;
  let minHeight = Infinity, maxHeight = 0, edgeHeight = 0;
  for (let i = 0; i < positions.count; i++) {
    const u = uv.getX(i), v = 1 - uv.getY(i);
    const boundary = Math.min(u, v, 1 - u, 1 - v);
    const taper = collar ? THREE.MathUtils.smoothstep(boundary, 0, MAP_TILE_RELIEF_EDGE_COLLAR) : 1;
    const value = (sampleMapDepth(field, u, v) - depthTrendAt(trend, u, v) * amount + offset)
      * MAP_TILE_RELIEF_BASE_HEIGHT * gain * taper;
    positions.setZ(i, value);
    minHeight = Math.min(minHeight, value); maxHeight = Math.max(maxHeight, value);
    if (boundary === 0) edgeHeight = Math.max(edgeHeight, value);
  }
  if (computeNormals) geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.userData.reliefProfile = {
    gain, collar, removal: amount, minHeight, maxHeight, edgeHeight,
    depthWidth: field.width, depthHeight: field.height,
    trendWidth: trendField.width, trendHeight: trendField.height,
    segments, vertices: positions.count, triangles: geometry.index!.count / 3,
  };
  return geometry;
}

export function makeMapReliefSkirt(
  surface: THREE.PlaneGeometry,
  isExposed: (x: number, y: number) => boolean = () => true,
  options?: { floorZ?: number; topColor?: number; bottomColor?: number },
) {
  const positions = surface.attributes.position;
  const { widthSegments: columns, heightSegments: rows } = surface.parameters;
  const stride = columns + 1;
  const floorZ = options?.floorZ ?? 0;
  const useColors = options?.topColor !== undefined && options?.bottomColor !== undefined;
  const topCol = useColors ? new THREE.Color(options!.topColor!) : null;
  const botCol = useColors ? new THREE.Color(options!.bottomColor!) : null;
  const vertices: number[] = [];
  const colors: number[] = [];
  const bottomVertexIndices: number[] = [];

  const pushVert = (x: number, y: number, z: number, isBottom: boolean) => {
    const idx = vertices.length / 3;
    vertices.push(x, y, z);
    if (isBottom) bottomVertexIndices.push(idx);
    if (useColors && topCol && botCol) {
      const c = isBottom ? botCol : topCol;
      colors.push(c.r, c.g, c.b);
    }
  };

  const edge = (from: number, to: number) => {
    const a = new THREE.Vector3().fromBufferAttribute(positions, from);
    const b = new THREE.Vector3().fromBufferAttribute(positions, to);
    if (!isExposed((a.x + b.x) / 2, (a.y + b.y) / 2)) return;
    // Reuse the actual surface vertices so the sidewall top has no sampling gap.
    pushVert(a.x, a.y, a.z, false);
    pushVert(b.x, b.y, b.z, false);
    pushVert(b.x, b.y, floorZ, true);
    pushVert(a.x, a.y, a.z, false);
    pushVert(b.x, b.y, floorZ, true);
    pushVert(a.x, a.y, floorZ, true);
  };
  for (let col = 0; col < columns; col++) {
    edge(col, col + 1);
    edge(rows * stride + col + 1, rows * stride + col);
  }
  for (let row = 0; row < rows; row++) {
    edge((row + 1) * stride, row * stride);
    edge(row * stride + columns, (row + 1) * stride + columns);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  if (useColors) {
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  }
  geometry.userData.bottomVertexIndices = bottomVertexIndices;
  geometry.computeVertexNormals();
  if (vertices.length) geometry.computeBoundingSphere();
  return geometry;
}

export function updateMapReliefSkirtFloor(geometry: THREE.BufferGeometry, floorZ: number) {
  const positions = geometry.attributes.position as THREE.BufferAttribute | undefined;
  const bottomIndices = geometry.userData.bottomVertexIndices as number[] | undefined;
  if (!positions || !bottomIndices?.length) return;
  // Every bottom vertex is created and moved together, in Float32 storage.
  if (Object.is(positions.getZ(bottomIndices[0]), Math.fround(floorZ))) return;
  for (let i = 0; i < bottomIndices.length; i++) {
    positions.setZ(bottomIndices[i], floorZ);
  }
  positions.needsUpdate = true;
  geometry.computeBoundingSphere();
}

export function updateMapPhotoView(
  view: THREE.PerspectiveCamera, navigation: THREE.PerspectiveCamera,
  viewportWidth: number, viewportHeight: number, hoverX = 0, hoverY = 0,
) {
  const visibleHeight = 2 * MAP_REFERENCE_DISTANCE * Math.tan(THREE.MathUtils.degToRad(navigation.fov / 2)) / navigation.zoom;
  const visibleWidth = visibleHeight * viewportWidth / viewportHeight;
  // Navigation crops the reference image; only hover moves the physical viewpoint.
  view.copy(navigation);
  view.position.set(hoverX, hoverY, MAP_REFERENCE_DISTANCE);
  view.quaternion.identity();
  view.setViewOffset(
    viewportWidth, viewportHeight,
    navigation.position.x / visibleWidth * viewportWidth,
    -navigation.position.y / visibleHeight * viewportHeight,
    viewportWidth, viewportHeight,
  );
  view.updateMatrixWorld();
}

export function normalizeMapObservationSettings(value: unknown) {
  const input = value as Partial<typeof MAP_OBSERVATION_DEFAULTS> | null;
  const bounded = (key: keyof typeof MAP_OBSERVATION_DEFAULTS) => {
    const number = input?.[key];
    return typeof number === "number" && Number.isFinite(number)
      ? THREE.MathUtils.clamp(number, 0, MAP_OBSERVATION_LIMITS[key])
      : MAP_OBSERVATION_DEFAULTS[key];
  };
  return { motion: bounded("motion"), depth: bounded("depth") };
}

export function sampleMapDepth(field: MapDepthField, u: number, v: number) {
  const x = THREE.MathUtils.clamp(u, 0, 1) * (field.width - 1);
  const y = THREE.MathUtils.clamp(v, 0, 1) * (field.height - 1);
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const x1 = Math.min(x0 + 1, field.width - 1), y1 = Math.min(y0 + 1, field.height - 1);
  const at = (px: number, py: number) => field.pixels[(py * field.width + px) * 4] / 255;
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(at(x0, y0), at(x1, y0), x - x0),
    THREE.MathUtils.lerp(at(x0, y1), at(x1, y1), x - x0), y - y0,
  );
}

export function mapPhotoPoint(u: number, v: number, width: number, height: number, inverseDepth: number, strength = 100) {
  // Preserve each pixel's reference ray. Visual depth is not geographical elevation.
  const distance = MAP_REFERENCE_DISTANCE / (1 + (inverseDepth - 0.5) * 0.42 * strength / 100);
  return new THREE.Vector3(
    (u - 0.5) * width * distance / MAP_REFERENCE_DISTANCE,
    (0.5 - v) * height * distance / MAP_REFERENCE_DISTANCE,
    MAP_REFERENCE_DISTANCE - distance,
  );
}

export function mapPhotoRectCenter(
  rect: readonly [number, number, number, number],
  width: number,
  height: number,
) {
  const [x, y, rectWidth, rectHeight] = rect;
  return new THREE.Vector3(
    (x + rectWidth / 2 - 0.5) * width,
    0,
    (y + rectHeight / 2 - 0.5) * height,
  );
}

export function mapSurfaceDepth(field: MapDepthField, u: number, v: number, rects: number[][]) {
  const mu = 2 / field.width, mv = 2 / field.height;
  if (rects.some(([x, y, w, h]) => u >= x + mu && u <= x + w - mu && v >= y + mv && v <= y + h - mv)) {
    return sampleMapDepth(field, u, v);
  }
  let best = Infinity, nearU = u, nearV = v;
  for (const [x, y, w, h] of rects) {
    const cu = THREE.MathUtils.clamp(u, x + mu, x + w - mu);
    const cv = THREE.MathUtils.clamp(v, y + mv, y + h - mv);
    const distance = (cu - u) ** 2 + (cv - v) ** 2;
    if (distance < best) { best = distance; nearU = cu; nearV = cv; }
  }
  return sampleMapDepth(field, nearU, nearV);
}

// All points in a column share the same horizontal distance to a region.
// Precompute those distances once, preserving the source order for ties.
function photoDepthSampler(columns: number, field: MapDepthField, rects: number[][]) {
  const mu = 2 / field.width, mv = 2 / field.height;
  const stride = rects.length;
  const nearestU = new Float64Array((columns + 1) * stride);
  const dx2 = new Float64Array(nearestU.length);
  const nearestV = new Float64Array(stride), dy2 = new Float64Array(stride);
  for (let x = 0; x <= columns; x++) {
    const u = Math.fround(x / columns);
    for (let i = 0; i < stride; i++) {
      const rect = rects[i], slot = x * stride + i;
      nearestU[slot] = THREE.MathUtils.clamp(u, rect[0] + mu, rect[0] + rect[2] - mu);
      dx2[slot] = (nearestU[slot] - u) ** 2;
    }
  }
  return (x: number, u: number, v: number) => {
    if (x === 0) {
      for (let i = 0; i < stride; i++) {
        const rect = rects[i];
        nearestV[i] = THREE.MathUtils.clamp(v, rect[1] + mv, rect[1] + rect[3] - mv);
        dy2[i] = (nearestV[i] - v) ** 2;
      }
    }
    let best = Infinity, closest = -1;
    for (let i = 0; i < stride; i++) {
      const distance = dx2[x * stride + i] + dy2[i];
      if (distance === 0) { closest = -1; break; }
      if (distance < best) { best = distance; closest = i; }
    }
    return closest < 0 ? sampleMapDepth(field, u, v)
      : sampleMapDepth(field, nearestU[x * stride + closest], nearestV[closest]);
  };
}

export function makeMapPhotoGeometry(width: number, height: number, columns: number, field: MapDepthField, rects: number[][], strength = 100) {
  // The positions of this plane are completely replaced by the depth pass.
  // Write the final grid buffers directly instead of expanding temporary JS
  // arrays for hundreds of thousands of vertices and then converting them.
  const rows = Math.max(1, Math.round(columns * height / width));
  const geometry = new THREE.PlaneGeometry();
  Object.assign(geometry.parameters, { width, height, widthSegments: columns, heightSegments: rows });
  const count = (rows + 1) * (columns + 1);
  const uv = new Float32Array(count * 2), normal = new Float32Array(count * 3);
  const depths = new Float32Array(count);
  const index = new (count > 65535 ? Uint32Array : Uint16Array)(rows * columns * 6);
  const depthAt = photoDepthSampler(columns, field, rects);
  let vertex = 0, offset = 0;
  for (let y = 0; y <= rows; y++) {
    const v = Math.fround(1 - y / rows);
    for (let x = 0; x <= columns; x++, vertex++) {
      const u = Math.fround(x / columns);
      uv[vertex * 2] = u;
      uv[vertex * 2 + 1] = v;
      normal[vertex * 3 + 2] = 1;
      depths[vertex] = depthAt(x, u, 1 - v);
      if (x === columns || y === rows) continue;
      const below = vertex + columns + 1;
      index[offset++] = vertex;
      index[offset++] = below;
      index[offset++] = vertex + 1;
      index[offset++] = below;
      index[offset++] = below + 1;
      index[offset++] = vertex + 1;
    }
  }
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.setAttribute("mapInverseDepth", new THREE.BufferAttribute(depths, 1));
  updateMapPhotoGeometry(geometry, width, height, strength);
  return geometry;
}

export function updateMapPhotoGeometry(geometry: THREE.PlaneGeometry, width: number, height: number, strength: number) {
  const positions = geometry.attributes.position as THREE.BufferAttribute;
  const uv = geometry.attributes.uv as THREE.BufferAttribute;
  const depths = geometry.attributes.mapInverseDepth as THREE.BufferAttribute;
  for (let i = 0; i < positions.count; i++) {
    const u = uv.getX(i), v = 1 - uv.getY(i);
    const p = mapPhotoPoint(u, v, width, height, depths.getX(i), strength);
    positions.setXYZ(i, p.x, p.y, p.z);
  }
  positions.needsUpdate = true;
  geometry.computeBoundingSphere();
}

// Every vertex stays on the ray from (0, 0, MAP_REFERENCE_DISTANCE) to its
// original grid point. Project the pick ray at both depth extremes onto the
// original plane. Its row is monotone between them, even on a folded surface.
// This surface is always untransformed. Keep one extra row for Float32 edges.
export function pickMapPhoto(raycaster: THREE.Raycaster, mesh: THREE.Mesh<THREE.PlaneGeometry>) {
  const { origin, direction } = raycaster.ray;
  const geometry = mesh.geometry;
  const { height, widthSegments, heightSegments } = geometry.parameters;
  const { start, count } = geometry.drawRange;
  if (!direction.z || start || count !== Infinity) return raycaster.intersectObject(mesh);
  const row = (depth: number) => {
    const z = mapPhotoPoint(0.5, 0.5, 1, 1, depth, MAP_OBSERVATION_LIMITS.depth).z;
    const y = origin.y + (z - origin.z) * direction.y / direction.z;
    return (0.5 - y * MAP_REFERENCE_DISTANCE / (MAP_REFERENCE_DISTANCE - z) / height) * heightSegments;
  };
  const a = row(0), b = row(1);
  const first = Math.max(0, Math.floor(Math.min(a, b)) - 1);
  const end = Math.min(heightSegments, Math.floor(Math.max(a, b)) + 2);
  if (end <= first) return [];
  const stride = widthSegments * 6;
  geometry.setDrawRange(first * stride, (end - first) * stride);
  try { return raycaster.intersectObject(mesh); }
  finally { geometry.setDrawRange(start, count); }
}
