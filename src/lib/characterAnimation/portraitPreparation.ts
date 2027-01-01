import type * as THREE from "three";
import { decodeAnimationBank } from "../characterAnimationAssets";

export async function decodePlaybackBank(bytes: Uint8Array, expected: number, signal: AbortSignal) {
  signal.throwIfAborted();
  let worker: Worker | undefined;
  let rejectRead: (reason: unknown) => void;
  const cancel = () => rejectRead(signal.reason);
  let reply: { bytes: Uint8Array } | { error: string };
  try {
    const reader = new Worker(new URL("./portraitBank.worker.ts", import.meta.url), { type: "module" });
    worker = reader;
    reply = await new Promise((resolve, reject) => {
      rejectRead = reject;
      signal.addEventListener("abort", cancel, { once: true });
      reader.onmessage = event => resolve(event.data);
      reader.onerror = reader.onmessageerror = reject;
      // Keep the compressed input for browsers unable to start a module worker.
      reader.postMessage({ bytes, expected });
    });
  } catch {
    signal.throwIfAborted();
    return decodeAnimationBank(bytes, expected);
  } finally {
    signal.removeEventListener("abort", cancel);
    worker?.terminate();
  }
  // Invalid artwork must fail once, without retrying the same bytes on the UI thread.
  if ("error" in reply) throw new Error(reply.error);
  return reply.bytes;
}

function nextFrame(signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const cancel = () => { cancelAnimationFrame(id); reject(signal.reason); };
    const id = requestAnimationFrame(() => {
      signal.removeEventListener("abort", cancel);
      resolve();
    });
    signal.addEventListener("abort", cancel, { once: true });
  });
}

// Keep the static portrait visible until all layers have reached the GPU.
export async function preparePortraitTextures(renderer: THREE.WebGLRenderer, source: THREE.Texture,
  brows: THREE.Texture, face: THREE.DataArrayTexture, body: THREE.DataArrayTexture, signal: AbortSignal,
  backdrop?: THREE.Texture) {
  await nextFrame(signal);
  renderer.initTexture(source);
  if (backdrop) renderer.initTexture(backdrop);
  renderer.initTexture(brows);
  const layers = face.image.depth;
  const batch = Math.ceil(layers / 3);
  for (let first = 0; first < layers; first += batch) {
    await nextFrame(signal);
    for (let i = first; i < Math.min(first + batch, layers); i++) face.addLayerUpdate(i);
    face.needsUpdate = true;
    renderer.initTexture(face);
  }
  renderer.initTexture(body);
  await nextFrame(signal);
}
