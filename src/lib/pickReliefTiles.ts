import * as THREE from "three";

// Relief tiles keep PlaneGeometry's original row-major index order. Only Z
// changes, so the projection of the ray between the two height extremes bounds
// every possible hit, even when the same ray intersects more than one hill.
export function pickReliefTiles(caster: THREE.Raycaster, planes: readonly THREE.Mesh[]) {
  const hits: THREE.Intersection<THREE.Mesh>[] = [];
  const inverse = new THREE.Matrix4();
  const local = new THREE.Ray();
  for (const plane of planes) {
    if (!plane.visible || !plane.layers.test(caster.layers)) continue;
    const g = plane.geometry;
    const profile = g.userData.reliefProfile;
    const { start, count } = g.drawRange;
    if (!profile || !(g instanceof THREE.PlaneGeometry) || start || count !== Infinity || !g.index) {
      caster.intersectObject(plane, false, hits);
      continue;
    }
    local.copy(caster.ray).applyMatrix4(inverse.copy(plane.matrixWorld).invert());
    const { origin, direction } = local;
    if (Math.abs(direction.z) < 1e-8) {
      caster.intersectObject(plane, false, hits);
      continue;
    }
    const { width, height, widthSegments: cols, heightSegments: rows } = g.parameters;
    const a = (Math.fround(profile.minHeight) - origin.z) / direction.z;
    const b = (Math.fround(profile.maxHeight) - origin.z) / direction.z;
    const x0 = (0.5 + (origin.x + a * direction.x) / width) * cols;
    const x1 = (0.5 + (origin.x + b * direction.x) / width) * cols;
    const y0 = (0.5 - (origin.y + a * direction.y) / height) * rows;
    const y1 = (0.5 - (origin.y + b * direction.y) / height) * rows;
    // Pad both axes by a cell to include shared edges and Float32 roundoff.
    const left = Math.max(0, Math.floor(Math.min(x0, x1)) - 1);
    const right = Math.min(cols, Math.floor(Math.max(x0, x1)) + 2);
    const top = Math.max(0, Math.floor(Math.min(y0, y1)) - 1);
    const bottom = Math.min(rows, Math.floor(Math.max(y0, y1)) + 2);
    if (left >= right || top >= bottom) continue;
    try {
      for (let row = top; row < bottom; row++) {
        g.setDrawRange((row * cols + left) * 6, (right - left) * 6);
        plane.raycast(caster, hits);
      }
    } finally {
      g.setDrawRange(start, count);
    }
  }
  return hits.sort((a, b) => a.distance - b.distance);
}
