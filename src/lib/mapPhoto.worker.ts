import { buildPhoto, packPhoto, type PhotoRequest } from "./mapPhotoGeometry";

self.onmessage = async ({ data }: MessageEvent<PhotoRequest>) => {
  try {
    const response = await fetch(data.url);
    if (!response.ok) throw new Error("读取地图深度失败");
    const image = await createImageBitmap(await response.blob());
    const result = packPhoto(buildPhoto(data, image, new OffscreenCanvas(1, 1)));
    image.close();
    self.postMessage(result, { transfer: [result.field.pixels.buffer, result.index.buffer, ...result.buffers.map(b => b.array.buffer)] });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
