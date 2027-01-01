import { mapGeometryBounds } from "./mapReliefGeometry";
import * as THREE from "three";

type LabelRect = { x: number; y: number; width: number; height: number };

export function clipMapLabel(
  pixels: Uint8Array, mapWidth: number, mapHeight: number, rect: LabelRect, depth: number,
) {
  const rectangles: LabelRect[] = [];
  let previous = new Map<string, LabelRect>(), visiblePixels = 0;
  let visiblePoint: number[] | null = null, occludedPoint: number[] | null = null;
  for (let y = 0; y < rect.height; y++) {
    const runs = new Map<string, LabelRect>();
    let start = -1;
    for (let x = 0; x <= rect.width; x++) {
      const px = Math.floor(rect.x + x + 0.5), py = Math.floor(rect.y + y + 0.5);
      const index = ((mapHeight - 1 - py) * mapWidth + px) * 4;
      // Matches Three.js packing.glsl.js unpackRGBAToDepth (RGBA8, not sRGB).
      const surfaceDepth = pixels[index] / 256 + pixels[index + 1] / 65536
        + (pixels[index + 2] + pixels[index + 3] / 255) / 16777216;
      const visible = x < rect.width && px >= 0 && px < mapWidth && py >= 0 && py < mapHeight
        && depth <= surfaceDepth + 1e-7;
      if (x >= 4 && x < rect.width - 4 && y >= 4 && y < rect.height - 4) {
        if (visible) visiblePoint ??= [x + 0.5, y + 0.5];
        else occludedPoint ??= [x + 0.5, y + 0.5];
      }
      if (visible) {
        visiblePixels++;
        if (start < 0) start = x;
      } else if (start >= 0) {
        const key = `${start}:${x}`, prior = previous.get(key);
        const run = prior || { x: start, y, width: x - start, height: 0 };
        run.height++;
        if (!prior) rectangles.push(run);
        runs.set(key, run); start = -1;
      }
    }
    previous = runs;
  }
  const totalPixels = rect.width * rect.height;
  return {
    visiblePixels, totalPixels, visiblePoint, occludedPoint,
    clipPath: visiblePixels === totalPixels ? "none" : !visiblePixels ? "inset(50%)"
      : `path("${rectangles.map((r) => `M${r.x} ${r.y}h${r.width}v${r.height}h-${r.width}z`).join("")}")`,
  };
}

// Labels are measured in CSS pixels from the top left. Keep the original
// projection and sample centres, but only transfer their bounding rectangle.
export function labelReadBounds(rects: LabelRect[], width: number, height: number): LabelRect {
  let left = width, top = height, right = 0, bottom = 0;
  for (const rect of rects) {
    left = Math.min(left, Math.floor(rect.x));
    top = Math.min(top, Math.floor(rect.y));
    right = Math.max(right, Math.ceil(rect.x + rect.width));
    bottom = Math.max(bottom, Math.ceil(rect.y + rect.height));
  }
  const x = Math.max(0, left), y = Math.max(0, top);
  return { x, y, width: Math.max(0, Math.min(right, width) - x), height: Math.max(0, Math.min(bottom, height) - y) };
}

export class MapLabelOcclusion {
  private readonly scene = new THREE.Scene();
  private readonly material = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide,
  });
  private readonly target = new THREE.WebGLRenderTarget(1, 1, {
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
  });
  private readonly localBounds = new WeakMap<THREE.BufferAttribute, { id: number; version: number; box: THREE.Box3 }>();
  private nextBoundsId = 0;
  private readonly worldBox = new THREE.Box3();
  private readonly viewProjection = new THREE.Matrix4();
  private readonly crop = new THREE.Matrix4();
  private readonly labelFrusta: THREE.Frustum[] = [];
  private proxies: THREE.Mesh[] = [];
  private pixels = new Uint8Array(4);
  private signature = "";
  private bounds: LabelRect = { x: 0, y: 0, width: 0, height: 0 };
  passes = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly sources: THREE.Mesh[]) {}

  update(camera: THREE.PerspectiveCamera, width: number, height: number, rects: LabelRect[]) {
    width = Math.max(1, Math.ceil(width)); height = Math.max(1, Math.ceil(height));
    const bounds = labelReadBounds(rects, width, height);
    if (!bounds.width || !bounds.height) return;
    // Only geometry that could cover a sampled label needs a depth pass.
    // Pad by one CSS pixel to include fractional label origins and roundoff.
    this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    rects.forEach((rect, i) => {
      const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
      const w = rect.width + 2, h = rect.height + 2;
      this.crop.set(
        width / w, 0, 0, (width - 2 * x) / w,
        0, height / h, 0, (2 * y - height) / h,
        0, 0, 1, 0,
        0, 0, 0, 1,
      ).multiply(this.viewProjection);
      (this.labelFrusta[i] ??= new THREE.Frustum()).setFromProjectionMatrix(this.crop);
    });
    const visible: THREE.Mesh[] = [];
    const inputs = [width, height, bounds.x, bounds.y, bounds.width, bounds.height,
      ...camera.matrixWorld.elements, ...camera.projectionMatrix.elements];
    for (const mesh of this.sources) {
      if (!mesh.visible) continue;
      const position = mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
      if (!position?.count) continue;
      // Terrain is replaced when depth finishes loading. Side walls can also
      // change in place as the lowest point of their layer is updated.
      let local = this.localBounds.get(position);
      if (!local || local.version !== position.version) {
        const box = mapGeometryBounds(position);
        local = { id: ++this.nextBoundsId, version: position.version, box };
        this.localBounds.set(position, local);
      }
      this.worldBox.copy(local.box).applyMatrix4(mesh.matrixWorld);
      for (let i = 0; i < rects.length; i++) {
        if (!this.labelFrusta[i].intersectsBox(this.worldBox)) continue;
        visible.push(mesh);
        inputs.push(mesh.geometry.id, local.id, ...mesh.matrixWorld.elements);
        break;
      }
    }
    const signature = inputs.join(",");
    if (signature === this.signature) return;
    while (this.proxies.length > visible.length) this.scene.remove(this.proxies.pop()!);
    visible.forEach((source, index) => {
      let proxy = this.proxies[index];
      if (!proxy) {
        proxy = new THREE.Mesh(source.geometry, this.material);
        proxy.matrixAutoUpdate = false;
        this.scene.add(proxy);
        this.proxies.push(proxy);
      }
      proxy.geometry = source.geometry;
      proxy.matrix.copy(source.matrixWorld);
      proxy.matrixWorldNeedsUpdate = true;
    });
    if (width !== this.target.width || height !== this.target.height) {
      this.target.setSize(width, height);
    }
    const size = bounds.width * bounds.height * 4;
    if (this.pixels.length < size) this.pixels = new Uint8Array(size);
    const bottom = height - bounds.y - bounds.height;
    this.target.scissor.set(bounds.x, bottom, bounds.width, bounds.height);
    this.target.scissorTest = true;
    const previousTarget = this.renderer.getRenderTarget();
    const color = this.renderer.getClearColor(new THREE.Color()), alpha = this.renderer.getClearAlpha();
    try {
      this.renderer.setRenderTarget(this.target);
      this.renderer.setClearColor(0xffffff, 1);
      this.renderer.render(this.scene, camera);
      this.renderer.readRenderTargetPixels(this.target, bounds.x, bottom, bounds.width, bounds.height, this.pixels);
      this.bounds = bounds;
      this.signature = signature;
      this.passes++;
    } finally {
      this.renderer.setRenderTarget(previousTarget);
      this.renderer.setClearColor(color, alpha);
    }
  }

  clip(rect: LabelRect, depth: number) {
    const { x, y, width, height } = this.bounds;
    return clipMapLabel(this.pixels, width, height, { ...rect, x: rect.x - x, y: rect.y - y }, depth);
  }

  dispose() {
    // Proxy geometries belong to the live map, not this depth pass.
    this.scene.clear(); this.proxies = [];
    this.target.dispose(); this.material.dispose();
  }
}
