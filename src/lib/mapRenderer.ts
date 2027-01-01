import { LineBasicMaterial, MeshBasicMaterial, MeshLambertMaterial, WebGLRenderer, type Material } from "three";

// Three releases a shader when its last material is disposed. Hold one example
// per common variant until the next map closes. These are never drawn again.
export class MapProgramKeepers {
  private readonly materials = new Map<string, Material>();

  retain(material: Material) {
    if (this.materials.size >= 16) return false;
    if (!(material instanceof MeshBasicMaterial || material instanceof MeshLambertMaterial || material instanceof LineBasicMaterial)) return false;
    const key = [material.type, material.side, material.transparent, material.vertexColors, material.toneMapped,
      !!material.map, "alphaMap" in material && !!material.alphaMap, !!material.alphaTest].join();
    if (this.materials.has(key)) return false;
    this.materials.set(key, material);
    return true;
  }

  dispose() {
    for (const material of this.materials.values()) material.dispose();
    this.materials.clear();
  }
}

type IdleMap = { renderer: WebGLRenderer; programs: MapProgramKeepers };
let idle: IdleMap | undefined;
let expiry: ReturnType<typeof setTimeout> | undefined;

function takeIdle() {
  const entry = idle;
  if (entry) {
    idle = undefined;
    clearTimeout(expiry);
    window.removeEventListener("pagehide", clearIdleMapRenderer);
  }
  return entry;
}

function destroy(renderer: WebGLRenderer) {
  renderer.dispose();
  renderer.forceContextLoss();
}

export function clearIdleMapRenderer() {
  const entry = takeIdle();
  if (entry) {
    entry.programs.dispose();
    destroy(entry.renderer);
  }
}

if (import.meta.hot) import.meta.hot.dispose(clearIdleMapRenderer);

export function acquireMapRenderer(reusable: boolean) {
  if (reusable && idle?.renderer.getContext().isContextLost()) clearIdleMapRenderer();
  const previous = reusable ? takeIdle() : undefined;
  const renderer = previous?.renderer ?? new WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: import.meta.env.DEV,
    powerPreference: "high-performance",
  });
  return { renderer, previous: previous?.programs, keepers: reusable ? new MapProgramKeepers() : undefined };
}

export function releaseMapRenderer({ renderer, previous, keepers }: ReturnType<typeof acquireMapRenderer>, loaded: boolean) {
  previous?.dispose();
  if (!keepers || !loaded || renderer.getContext().isContextLost()) {
    keepers?.dispose();
    destroy(renderer);
    return;
  }
  // Only one detached canvas, with no full-size drawing buffer or old render list.
  clearIdleMapRenderer();
  renderer.renderLists.dispose();
  renderer.resetState();
  renderer.setSize(1, 1, false);
  const canvas = renderer.domElement;
  canvas.style.cursor = "";
  for (const key of Object.keys(canvas.dataset)) if (key !== "engine") delete canvas.dataset[key];
  idle = { renderer, programs: keepers };
  expiry = setTimeout(clearIdleMapRenderer, 45000);
  window.addEventListener("pagehide", clearIdleMapRenderer);
}
