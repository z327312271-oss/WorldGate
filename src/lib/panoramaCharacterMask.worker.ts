import { combineCharacterMask, type MaskLayers } from "./panoramaCharacterMask";

self.onmessage = ({ data }: MessageEvent<MaskLayers>) => {
  const pixels = combineCharacterMask(data);
  self.postMessage(pixels, { transfer: [pixels.buffer] });
};
