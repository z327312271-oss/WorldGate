import * as THREE from "three";
import { applyMapReliefField, MAP_TILE_RELIEF_SEGMENTS, type MapDepthField } from "./illustratedMapDepth";
import { applySmoothReliefNormals } from "./mapDayNightLighting";

export type ReliefInput = { size: number; field: MapDepthField; trendField: MapDepthField; smooth: boolean };

// A map worker handles many tiles of the same dimensions. Keep one blank
// plane and clone the typed buffers before modifying or transferring them.
let blankGrid: THREE.PlaneGeometry | undefined;
export function buildTileRelief({ size, field, trendField, smooth }: ReliefInput) {
  if (blankGrid?.parameters.width !== size) {
    blankGrid = new THREE.PlaneGeometry(size, size, MAP_TILE_RELIEF_SEGMENTS, MAP_TILE_RELIEF_SEGMENTS);
  }
  const geometry = applyMapReliefField(blankGrid.clone(), field, trendField, !smooth);
  if (smooth) applySmoothReliefNormals(geometry, size, size, field, trendField);
  return geometry;
}

// Transfer typed arrays, not a Three.js object graph. Keep the bounding sphere
// and grid metadata used for picking, frustum culling and real edge skirts.
export function packRelief(g: THREE.PlaneGeometry) {
  return {
    position: g.attributes.position.array, normal: g.attributes.normal.array,
    uv: g.attributes.uv.array, index: g.index!.array, parameters: g.parameters,
    center: g.boundingSphere!.center.toArray(), radius: g.boundingSphere!.radius,
    profile: g.userData.reliefProfile,
  };
}

export type PackedRelief = ReturnType<typeof packRelief>;

// Keep bounds tied to the exact, unmodified buffer returned by the worker.
// A replacement or edited attribute must go through the ordinary vertex scan.
const tileBounds = new WeakMap<THREE.BufferAttribute, THREE.Box3>();
export function mapGeometryBounds(position: THREE.BufferAttribute) {
  const box = position.version === 0 && tileBounds.get(position);
  return box || new THREE.Box3().setFromBufferAttribute(position);
}

export function unpackRelief(data: PackedRelief) {
  const g = new THREE.PlaneGeometry();
  Object.assign(g.parameters, data.parameters);
  const position = new THREE.BufferAttribute(data.position, 3);
  g.setAttribute("position", position);
  // Only Z varies on the regular grid. Read the actual Float32 corners and
  // round the extrema exactly as they were written into the position buffer.
  const last = position.count - 1;
  tileBounds.set(position, new THREE.Box3().setFromPoints([
    new THREE.Vector3(position.getX(0), position.getY(0), Math.fround(data.profile.minHeight)),
    new THREE.Vector3(position.getX(last), position.getY(last), Math.fround(data.profile.maxHeight)),
  ]));
  g.setAttribute("normal", new THREE.BufferAttribute(data.normal, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(data.uv, 2));
  g.setIndex(new THREE.BufferAttribute(data.index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3().fromArray(data.center), data.radius);
  g.userData.reliefProfile = data.profile;
  return g;
}
