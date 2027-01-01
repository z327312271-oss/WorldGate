import { decodeAnimationBank } from "../characterAnimationAssets";

self.onmessage = async ({ data }: MessageEvent<{ bytes: Uint8Array; expected: number }>) => {
  try {
    const bytes = await decodeAnimationBank(data.bytes, data.expected);
    self.postMessage({ bytes }, { transfer: [bytes.buffer] });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
