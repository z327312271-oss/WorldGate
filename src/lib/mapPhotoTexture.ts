import { displayProfile, watchQuality } from "./displayQuality";
import { CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RGFormat, RGBAFormat, Texture, TextureLoader } from "three";
import { runPhotoWorker } from "./prepareMapPhoto";

export type Pixels = { data: Uint8Array; width: number; height: number; mask?: boolean };
export type MapPhotoImage = HTMLImageElement | ImageBitmap | Pixels;
export type MapPhotoImages = { color: MapPhotoImage; mask: MapPhotoImage };

function uploadTexture({ data, width, height, mask }: Pixels) {
  const texture = new DataTexture(data, width, height, mask ? RGFormat : RGBAFormat);
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

type PreparedPixels = { full: Pixels; preview: Pixels };

// Only the local, content-addressed mosaic has immutable pixels. Keep one
// layer for a quick return, never its WebGL context, uniforms or game state.
export function createPhotoPixelCache(lifetime = () => 15000) {
  const entries = new Map<string, PreparedPixels>();
  let layer = "";
  let expiry: ReturnType<typeof setTimeout>;
  function clear() {
    entries.clear();
    layer = "";
    clearTimeout(expiry);
    window.removeEventListener("pagehide", clear);
  }
  function put(url: string, pixels: PreparedPixels) {
    const key = /^\/generated-images\/map-depth\/space-([0-9a-f]{64})\/(?:color\.jpg|mask\.png)$/.exec(url)?.[1];
    if (!key || !lifetime() || pixels.full.data.byteLength + pixels.preview.data.byteLength > 64 * 1024 * 1024) return;
    if (layer && layer !== key) clear();
    layer = key;
    entries.set(url, pixels);
    clearTimeout(expiry);
    expiry = setTimeout(clear, lifetime());
    window.addEventListener("pagehide", clear);
  }
  return { get: (url: string) => entries.get(url), put, clear };
}
const lastPhoto = createPhotoPixelCache(() => displayProfile().returnMs);
const stopQuality = watchQuality(lastPhoto.clear);
if (import.meta.hot) import.meta.hot.dispose(() => { stopQuality(); lastPhoto.clear(); });

function preparedTexture(url: string, pixels: PreparedPixels, signal: AbortSignal) {
  const texture = uploadTexture(pixels.full);
  const release = () => {
    texture.removeEventListener("dispose", release);
    lastPhoto.put(url, pixels);
  };
  if (!signal.aborted) texture.addEventListener("dispose", release);
  return { texture, preview: pixels.preview };
}

// Decode and flip from the compressed file. Decoding an HTMLImageElement
// during its first upload can stall the map camera for hundreds of ms.
export async function loadMapPhotoTexture(url: string, signal: AbortSignal): Promise<{ texture: Texture; preview: MapPhotoImage }> {
  signal.throwIfAborted();
  const saved = lastPhoto.get(url);
  if (saved) return preparedTexture(url, saved, signal);
  if (typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined") {
    try {
      const worker = new Worker(new URL("./mapPhotoPixels.worker.ts", import.meta.url), { type: "module" });
      const request = { url, mask: url.endsWith("/mask.png") };
      const pixels = await runPhotoWorker<PreparedPixels>(worker, request, signal);
      return preparedTexture(url, pixels, signal);
    } catch { signal.throwIfAborted(); }
  }
  if (typeof createImageBitmap === "function") {
    try {
      const response = await fetch(url, { signal });
      if (!response.ok) throw new Error("读取地图图片失败");
      const bitmap = await createImageBitmap(await response.blob(), {
        imageOrientation: "flipY", premultiplyAlpha: "none",
      });
      const texture = new Texture(bitmap);
      texture.needsUpdate = true;
      texture.addEventListener("dispose", () => bitmap.close());
      return { texture, preview: bitmap };
    } catch {
      signal.throwIfAborted();
      // Older browsers may support only the image element path.
    }
  }
  const texture = await new TextureLoader().loadAsync(url);
  return { texture, preview: texture.image };
}

// The transition canvas expects top-down pixels. The GPU bitmap was flipped
// at decode time, while the fallback HTML image retains the original axes.
export function mapTransitionTexture(image: MapPhotoImage) {
  if ("data" in image) return uploadTexture(image);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 2048 / Math.max(image.width, image.height));
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext("2d")!;
  if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) {
    context.setTransform(1, 0, 0, -1, 0, canvas.height);
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new CanvasTexture(canvas);
}
