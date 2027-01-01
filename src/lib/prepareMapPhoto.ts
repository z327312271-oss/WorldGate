import { ImageLoader } from "three";
import { buildPhoto, unpackPhoto, type PhotoRequest, type PackedPhoto } from "./mapPhotoGeometry";

export async function runPhotoWorker<T>(worker: Worker, request: { url: string }, signal: AbortSignal) {
  let cancel = () => {};
  try {
    return await new Promise<T>((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
      worker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data);
      worker.onerror = worker.onmessageerror = reject;
      worker.postMessage({ ...request, url: new URL(request.url, document.baseURI).href });
    });
  } finally {
    signal.removeEventListener("abort", cancel);
    worker.terminate();
  }
}

export async function prepareMapPhoto(request: PhotoRequest, signal: AbortSignal) {
  signal.throwIfAborted();
  if (typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined") {
    try {
      const worker = new Worker(new URL("./mapPhoto.worker.ts", import.meta.url), { type: "module" });
      return unpackPhoto(await runPhotoWorker<PackedPhoto>(worker, request, signal));
    } catch {
      signal.throwIfAborted();
    }
  }
  const image = await new ImageLoader().loadAsync(request.url);
  signal.throwIfAborted();
  return buildPhoto(request, image, document.createElement("canvas"));
}
