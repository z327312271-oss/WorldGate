import { commitDiskSave } from "./localPlayerFiles";
import { commitLocalWorldSave, type WriteLocalWorldSaveParams } from "./localWorldSaveWrite";

self.onmessage = async ({ data }: MessageEvent<{ disk?: boolean; databaseName?: string; params: WriteLocalWorldSaveParams }>) => {
  try {
    const { id, name, updatedAt } = data.disk ? await commitDiskSave(data.params, true) : await commitLocalWorldSave(data.params, data.databaseName);
    self.postMessage({ receipt: { id, name, updatedAt } });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
self.postMessage({ ready: true });
