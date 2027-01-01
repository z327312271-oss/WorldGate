import * as THREE from "three";

// Dense 256×256 relief is ideal for the rendered landscape but excessive for
// repeated label occlusion rays. Keep the original silhouette/profile shape and
// exact sampled heights while reducing the ray-only mesh to at most 32×32 cells.
export function createStudioMapRaycastGeometry(source: THREE.BufferGeometry, maxSegments = 32) {
  const { widthSegments = 1, heightSegments = 1 } = source.parameters;
  const columns = Math.min(widthSegments, Math.max(1, maxSegments));
  const rows = Math.min(heightSegments, Math.max(1, maxSegments));
  if (columns === widthSegments && rows === heightSegments) return source;
  const sourcePositions = source.getAttribute("position");
  const sourceStride = widthSegments + 1;
  const positions = new Float32Array((columns + 1) * (rows + 1) * 3);
  const sourceVertex = new Uint32Array((columns + 1) * (rows + 1));
  for (let y = 0; y <= rows; y++) for (let x = 0; x <= columns; x++) {
    const col = Math.round(x * widthSegments / columns);
    const row = Math.round(y * heightSegments / rows);
    const from = row * sourceStride + col, to = y * (columns + 1) + x;
    positions.set([sourcePositions.getX(from), sourcePositions.getY(from), sourcePositions.getZ(from)], to * 3);
  }
  const indices: number[] = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
    const a = y * (columns + 1) + x, b = a + 1, d = a + columns + 1, c = d + 1;
    indices.push(a, b, d, b, c, d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.parameters = { ...source.parameters, widthSegments: columns, heightSegments: rows };
  geometry.boundingBox = source.boundingBox?.clone() || null;
  geometry.boundingSphere = source.boundingSphere?.clone() || null;
  return geometry;
}
