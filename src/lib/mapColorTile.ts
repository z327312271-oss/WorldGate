import { DataTexture, type Texture } from "three";
import { isLocalDepthUrl } from "./mapReliefCache";

// Only local display JPEGs named by persistRuntimeMapDisplayImageUrl (and
// its formal import variant) contain a content hash. Never reuse editable URLs.
const displayPath = /^\/generated-images\/runtime_region_map_display_(?:\d+|formal_[a-z0-9_]+)_[a-f0-9]{16}\.jpg$/;
const size = 768;

type Tile = HTMLCanvasElement | { width: number; height: number; data: Uint8Array };

// Keep the exact pixels of the existing resize. Re-uploading a canvas can stall
// the graphics queue every time another WebGL context needs the same JPEG.
function resizeTile(image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d")!;
  context.drawImage(image, 0, 0, size, size);
  return canvas;
}

function readTile(canvas: HTMLCanvasElement): Tile {
  const context = canvas.getContext("2d")!;
  try {
    const { data } = context.getImageData(0, 0, size, size);
    return { width: size, height: size, data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) };
  } catch {
    // Canvas readback can be restricted. Keep the existing upload path.
    return canvas;
  }
}

// At most 54 MiB of RGBA pixels. Each live map owns its own GPU resources.
export function createMapColorCache(limit = 24) {
  const tiles = new Map<string, Tile>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let idle: number | undefined;
  function cancelPreparation() {
    if (idle !== undefined) cancelIdleCallback(idle);
    idle = undefined;
  }
  // Only read back released maps, one tile per idle callback. Opening another
  // map can always use the original canvas while this work is incomplete.
  function prepareForReuse() {
    if (idle !== undefined || typeof requestIdleCallback !== "function") return;
    const pending: string[] = [];
    for (const [key, tile] of tiles) if (!("data" in tile)) pending.push(key);
    let skips = 0;
    function next(deadline: IdleDeadline) {
      idle = undefined;
      if (deadline.timeRemaining() >= 3) {
        skips = 0;
        const key = pending.pop()!;
        const tile = tiles.get(key);
        if (tile && !("data" in tile)) tiles.set(key, readTile(tile));
      } else if (++skips >= 12) return; // Keep the canvas on a busy device.
      if (pending.length) idle = requestIdleCallback(next);
    }
    if (pending.length) idle = requestIdleCallback(next);
  }
  function clear() {
    cancelPreparation();
    clearTimeout(timer);
    tiles.clear();
  }
  function resize(image: HTMLImageElement, url: string, depth?: string) {
    cancelPreparation();
    const key = depth && isLocalDepthUrl(depth) && displayPath.test(url) ? `${url}:${depth}` : undefined;
    const tile = (key && tiles.get(key)) || resizeTile(image);
    if (key) {
      tiles.delete(key);
      tiles.set(key, tile);
      if (tiles.size > limit) tiles.delete(tiles.keys().next().value!);
      clearTimeout(timer);
      timer = setTimeout(clear, 60000);
    }
    return tile;
  }
  return { resize, prepareForReuse, clear };
}

export const mapColorTiles = createMapColorCache();

export function applyMapColorTile(original: Texture, tile: Tile): Texture {
  if (!("data" in tile)) {
    original.image = tile;
    return original;
  }
  const texture = new DataTexture(tile.data, tile.width, tile.height);
  texture.flipY = original.flipY;
  texture.generateMipmaps = original.generateMipmaps;
  texture.needsUpdate = true;
  original.dispose();
  return texture;
}

// On a fresh WebGL context, the first painted tile also initializes lighting.
// Give it its own frame, then bound the remaining uploads per redraw.
export function createMapColorQueue() {
  const pending: { texture: Texture; apply: () => void }[] = [];
  let first = true, frame: number | undefined;
  function flush() {
    frame = undefined;
    const batch = first ? 1 : 4;
    first = false;
    for (let i = 0; i < batch && pending.length; i++) pending.shift()!.apply();
    if (pending.length) frame = requestAnimationFrame(flush);
  }
  return {
    add(texture: Texture, apply: () => void) {
      pending.push({ texture, apply });
      frame ??= requestAnimationFrame(flush);
    },
    dispose() {
      if (frame !== undefined) cancelAnimationFrame(frame);
      for (const { texture } of pending) texture.dispose();
      pending.length = 0;
    },
  };
}
