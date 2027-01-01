import type { PackedRelief } from "./mapReliefGeometry";

// Only the local depth service names files by the hash of both source and
// model. Imported URLs and editable image paths must be read again.
export function isLocalDepthUrl(url: string) {
  return /^\/generated-images\/map-depth\/[a-f0-9]{64}\/depth\.png$/.test(url);
}

export function reliefKey(url: string, size: number, smooth: boolean) {
  return isLocalDepthUrl(url)
    ? `${url}:${size}:${smooth}` : undefined;
}

// The worker always generates the same grid topology. Its UVs and indices are
// immutable, as are the returned surface arrays. Each mount still gets its own
// grid buffers. Terrain and neighbour-dependent sidewalls are per surface.
export function createReliefCache(budget = 48 * 1024 * 1024) {
  const entries = new Map<string, PackedRelief>();
  let bytes = 0;
  const surfaceSize = (data: PackedRelief) => data.position.byteLength + data.normal.byteLength;
  return {
    get(key: string) {
      const data = entries.get(key);
      if (data) {
        entries.delete(key);
        entries.set(key, data);
      }
      return data;
    },
    put(key: string, data: PackedRelief) {
      const first = entries.values().next().value;
      if (first && (first.parameters.widthSegments !== data.parameters.widthSegments ||
          first.parameters.heightSegments !== data.parameters.heightSegments)) return;
      const available = budget - data.uv.byteLength - data.index.byteLength;
      const size = surfaceSize(data);
      if (size > available || entries.has(key)) return;
      for (const [oldKey, old] of entries) {
        if (bytes + size <= available) break;
        entries.delete(oldKey);
        bytes -= surfaceSize(old);
      }
      entries.set(key, first ? { ...data, uv: first.uv, index: first.index } : data);
      bytes += size;
    },
  };
}

export const mapReliefCache = createReliefCache();
