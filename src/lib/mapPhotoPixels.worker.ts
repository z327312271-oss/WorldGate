import type { Pixels } from "./mapPhotoTexture";
import { packMapCoverage } from "./mapCoverage";

self.onmessage = async ({ data }: MessageEvent<{ url: string; mask: boolean }>) => {
  try {
    const response = await fetch(data.url);
    if (!response.ok) throw new Error("读取地图图片失败");
    const image = await createImageBitmap(await response.blob(), { imageOrientation: "flipY", premultiplyAlpha: "none" });
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    const read = (scale: number): Pixels => {
      const width = Math.round(image.width * scale), height = Math.round(image.height * scale);
      context.drawImage(image, 0, 0, width, height);
      const raw = context.getImageData(0, 0, width, height).data;
      if (data.mask) return { data: packMapCoverage(raw), width, height, mask: true };
      return { data: new Uint8Array(raw.buffer), width, height };
    };
    // The local mosaic is opaque RGB and the separate coverage image is grayscale.
    // Both are stored in GPU orientation, including the short camera transition.
    const full = read(1);
    const scale = 2048 / Math.max(image.width, image.height);
    const preview = scale < 1 ? read(scale) : full;
    image.close();
    const transfer = [full.data.buffer];
    if (preview !== full) transfer.push(preview.data.buffer);
    self.postMessage({ full, preview }, { transfer });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
