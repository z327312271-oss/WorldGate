import { readSaveSummaries } from "./localWorldSaveStore";

self.onmessage = async ({ data }: MessageEvent<string>) => {
  try {
    self.postMessage({ rows: await readSaveSummaries(data) });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
