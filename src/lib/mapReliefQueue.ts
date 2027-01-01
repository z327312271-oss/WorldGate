import { mapReliefCache, reliefKey } from "./mapReliefCache";
import { buildTileRelief, packRelief, unpackRelief, type PackedRelief, type ReliefInput } from "./mapReliefGeometry";
import { readDepthTile, type DepthTile, type ReliefReply } from "./mapDepthTile";

type Job = {
  input: ReliefInput | DepthTile<HTMLImageElement>;
  attach: (tile: ReturnType<typeof buildTileRelief>) => void;
};

// Only the head of the queue can own an outstanding bitmap or worker request.
// Keep the source image until success so a failed transfer can be retried locally.
export function createMapReliefQueue() {
  const jobs: Job[] = [];
  const ready: Array<{ data: PackedRelief; attach: Job["attach"] }> = [];
  let readyFrame: number | undefined;
  let waitForTextures: ReturnType<typeof setTimeout> | undefined;
  let worker: Worker | undefined;
  let fallback = false, disposed = false, frame: number | undefined;

  // All tiles in this queue belong to one map, with the same regular grid.
  // Share immutable UV/index GPU buffers for that mount only. Heights, normals,
  // bounds and side walls stay per tile. All surfaces are retired together.
  type Surface = ReturnType<typeof buildTileRelief>;
  let grid: { uv: Surface["attributes"]["uv"]; index: Surface["index"] } | undefined;
  function attachSurface(tile: Surface, attach: Job["attach"]) {
    if (!grid) grid = { uv: tile.attributes.uv, index: tile.index };
    else {
      tile.setAttribute("uv", grid.uv);
      tile.setIndex(grid.index);
    }
    attach(tile);
  }
  function finish(tile?: Surface) {
    const job = jobs.shift()!;
    if (jobs.length) startNext();
    if (tile) attachSurface(tile, job.attach);
  }
  function useFallback() {
    if (disposed || fallback) return;
    worker?.terminate();
    worker = undefined;
    fallback = true;
    if (jobs.length) startNext();
  }
  async function sendImage(target: Worker, input: DepthTile<HTMLImageElement>) {
    let bitmap: ImageBitmap | undefined;
    try {
      bitmap = await createImageBitmap(input.image);
      if (disposed || target !== worker) return;
      target.postMessage({ ...input, image: bitmap }, [bitmap]);
      bitmap = undefined; // ownership transferred
    } catch {
      useFallback();
    } finally {
      bitmap?.close();
    }
  }
  function startNext() {
    const { input } = jobs[0];
    if (fallback) {
      frame = requestAnimationFrame(() => {
        frame = undefined;
        if (disposed) return;
        let tile: ReturnType<typeof buildTileRelief> | undefined;
        try {
          const data = "image" in input ? readDepthTile(document.createElement("canvas"), input) : input;
          tile = buildTileRelief(data);
        } catch (error) {
          // An unreadable tile stays flat. It must not block the rest of the map.
          console.warn("无法读取这块地图的地形，保留原画", error);
        }
        finish(tile);
      });
      return;
    }
    try {
      if (!worker) {
        worker = new Worker(new URL("./mapRelief.worker.ts", import.meta.url), { type: "module" });
        worker.onmessage = ({ data }: MessageEvent<ReliefReply>) => {
          if (disposed || fallback) return;
          if ("error" in data) { useFallback(); return; }
          finish(unpackRelief(data));
        };
        worker.onerror = useFallback;
        worker.onmessageerror = useFallback;
      }
      if ("image" in input) {
        if (typeof createImageBitmap === "function" && typeof OffscreenCanvas !== "undefined") {
          void sendImage(worker, input);
        } else {
          // Older browsers may still support background geometry construction.
          worker.postMessage(readDepthTile(document.createElement("canvas"), input));
        }
      } else worker.postMessage(input);
    } catch {
      useFallback();
    }
  }
  function add(input: Job["input"], attach: Job["attach"]) {
    if (disposed) return;
    jobs.push({ input, attach });
    if (jobs.length === 1) startNext();
  }
  function attachReady() {
    readyFrame = undefined;
    // Bound uploads and skirt construction even if every tile is cached.
    for (let count = 0; count < 2 && ready.length; count++) {
      const job = ready.shift()!;
      attachSurface(unpackRelief(job.data), job.attach);
    }
    if (ready.length) readyFrame = requestAnimationFrame(attachReady);
  }
  function startCachedTiles() {
    clearTimeout(waitForTextures);
    waitForTextures = undefined;
    if (!disposed && ready.length && readyFrame === undefined) readyFrame = requestAnimationFrame(attachReady);
  }
  return {
    add,
    startCachedTiles,
    load(loader: import("three").TextureLoader, url: string, size: number, smooth: boolean, attach: Job["attach"]) {
      if (disposed) return;
      const key = reliefKey(url, size, smooth);
      const data = key && mapReliefCache.get(key);
      if (data) {
        ready.push({ data, attach });
        // Let colour textures reach the GPU first. A slow or missing image
        // must not indefinitely block relief for the rest of the map.
        waitForTextures ??= setTimeout(startCachedTiles, 1000);
        return;
      }
      loader.load(url, texture => {
        const image = texture.image as HTMLImageElement;
        texture.dispose();
        if (disposed) return;
        add({ image, size, smooth }, tile => {
          if (key) mapReliefCache.put(key, packRelief(tile));
          attach(tile);
        });
      }, undefined, () => {});
    },
    dispose() {
      disposed = true;
      worker?.terminate();
      if (frame !== undefined) cancelAnimationFrame(frame);
      clearTimeout(waitForTextures);
      if (readyFrame !== undefined) cancelAnimationFrame(readyFrame);
      grid = undefined;
      ready.length = 0;
      jobs.length = 0;
    },
  };
}
