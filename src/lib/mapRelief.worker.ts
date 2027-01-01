import { buildTileRelief, packRelief } from "./mapReliefGeometry";
import { readDepthTile, type ReliefRequest } from "./mapDepthTile";

self.onmessage = ({ data }: MessageEvent<ReliefRequest>) => {
  try {
    const input = "image" in data ? readDepthTile(new OffscreenCanvas(1, 1), data) : data;
    const result = packRelief(buildTileRelief(input));
    self.postMessage(result, { transfer: [result.position.buffer, result.normal.buffer, result.uv.buffer, result.index.buffer] });
  } catch (error) {
    self.postMessage({ error: String(error) });
  } finally {
    if ("image" in data) data.image.close();
  }
};
