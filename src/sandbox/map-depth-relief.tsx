import { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  MAP_TILE_RELIEF_BASE_HEIGHT,
  MAP_TILE_RELIEF_DEFAULTS,
  MAP_TILE_RELIEF_EDGE_COLLAR,
  mapPhotoRectCenter,
  sampleMapDepth,
  type MapDepthField,
} from "../lib/illustratedMapDepth";
import { depthTrendAt, depthTrendRange, fitDepthTrend, type DepthTrend } from "../lib/mapDepthTrend";
import "./map-depth-relief.css";

type Manifest = {
  title: string;
  tileCount: number;
  tiles: Array<{ name: string; gridX: number; gridY: number }>;
  composite: {
    color: string;
    depth: string;
    mask: string;
    report: {
      rects: Array<[number, number, number, number]>;
      seconds: number;
      displaySize: [number, number];
    };
  };
};

type Settings = {
  gain: number;
  surface: "image" | "depth" | "clay";
  collar: boolean;
  detrend: boolean;
  removal: number;
};

const DEFAULT_SETTINGS: Settings = {
  ...MAP_TILE_RELIEF_DEFAULTS,
  surface: "image",
};
const WORLD_HEIGHT = 5.6;
const BASE_HEIGHT = 0.16;

function makeField(image: CanvasImageSource): MapDepthField {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(image, 0, 0, 128, 128);
  return { pixels: context.getImageData(0, 0, 128, 128).data, width: 128, height: 128 };
}

function createPreview(hosts: HTMLElement[], manifest: Manifest, ready: () => void, fail: () => void) {
  let disposed = false;
  let syncing = false;
  let frame = 0;
  let settings = DEFAULT_SETTINGS;
  const [displayWidth, displayHeight] = manifest.composite.report.displaySize;
  const worldWidth = WORLD_HEIGHT * displayWidth / Math.max(1, displayHeight);
  const worldHeight = WORLD_HEIGHT;
  const rects = manifest.composite.report.rects;
  const edges = (values: number[]) => [...new Set(values.map(value => +value.toFixed(8)))].sort((a, b) => a - b);
  const xs = edges(rects.flatMap(([x, , w]) => [x, x + w]));
  const ys = edges(rects.flatMap(([, y, , h]) => [y, y + h]));
  const cells = ys.slice(1).map((y, row) => xs.slice(1).map((x, col) => {
    const u = (x + xs[col]) / 2, v = (y + ys[row]) / 2;
    return rects.some(([rx, ry, w, h]) => u > rx && u < rx + w && v > ry && v < ry + h);
  }));
  // Seal the actual sparse footprint, not internal shared tile boundaries.
  const rim: number[] = [];
  const edge = (u1: number, v1: number, u2: number, v2: number) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(u2 - u1, v2 - v1) * 128));
    for (let i = 0; i < steps; i++) {
      const a = [THREE.MathUtils.lerp(u1, u2, i / steps), THREE.MathUtils.lerp(v1, v2, i / steps)];
      const b = [THREE.MathUtils.lerp(u1, u2, (i + 1) / steps), THREE.MathUtils.lerp(v1, v2, (i + 1) / steps)];
      for (const [point, raised] of [[a, 1], [b, 1], [b, 0], [a, 1], [b, 0], [a, 0]] as const) {
        rim.push(point[0], point[1], raised);
      }
    }
  };
  cells.forEach((row, y) => row.forEach((filled, x) => {
    if (!filled) return;
    const l = xs[x], r = xs[x + 1], t = ys[y], b = ys[y + 1];
    if (!cells[y - 1]?.[x]) edge(l, t, r, t);
    if (!cells[y + 1]?.[x]) edge(r, b, l, b);
    if (!row[x - 1]) edge(l, b, l, t);
    if (!row[x + 1]) edge(r, t, r, b);
  }));
  const textures: THREE.Texture[] = [];
  const color = new THREE.TextureLoader();
  const views = hosts.map((host, index) => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#e4ece9");
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.setAttribute("aria-label", index ? "自动处理拼接地图" : "原始拼接地图");
    host.append(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(34, 1, 0.01, 80);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.minDistance = 3.2;
    controls.maxDistance = 25;
    controls.minPolarAngle = 0.02;
    controls.maxPolarAngle = Math.PI * 0.485;
    const geometry = new THREE.PlaneGeometry(worldWidth, worldHeight, 128, 128);
    const picture = new THREE.MeshStandardMaterial({
      side: THREE.DoubleSide,
      transparent: true,
      alphaTest: 0.02,
      roughness: 0.92,
      metalness: 0,
    });
    const clay = new THREE.MeshStandardMaterial({
      color: "#b7cbc2",
      side: THREE.DoubleSide,
      transparent: true,
      alphaTest: 0.02,
      roughness: 0.96,
      metalness: 0,
    });
    const processedDepth = new THREE.DataTexture(new Uint8Array(128 * 128 * 4), 128, 128);
    processedDepth.colorSpace = THREE.NoColorSpace;
    processedDepth.needsUpdate = true;
    const mesh = new THREE.Mesh(geometry, picture);
    mesh.rotation.x = -Math.PI / 2;
    scene.add(mesh);
    const skirtGeometry = new THREE.BufferGeometry();
    skirtGeometry.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(rim.length), 3));
    const skirt = new THREE.Mesh(skirtGeometry, new THREE.MeshStandardMaterial({
      color: "#708782", side: THREE.DoubleSide, roughness: 0.98,
    }));
    skirt.rotation.copy(mesh.rotation);
    scene.add(skirt);
    const bases = manifest.composite.report.rects.map(([x, y, w, h]) => {
      const center = mapPhotoRectCenter([x, y, w, h], worldWidth, worldHeight);
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(w * worldWidth, BASE_HEIGHT, h * worldHeight),
        new THREE.MeshStandardMaterial({ color: "#708782", roughness: 0.98 }),
      );
      base.position.set(center.x, -BASE_HEIGHT / 2, center.z);
      scene.add(base);
      return base;
    });
    scene.add(new THREE.HemisphereLight("#ffffff", "#526761", 2));
    const light = new THREE.DirectionalLight("#ffffff", 2.4);
    light.position.set(-3, 6, 3);
    scene.add(light);
    const grid = new THREE.GridHelper(Math.max(worldWidth, worldHeight) * 1.45, 24, "#b9cbc5", "#d0ddda");
    grid.position.y = -BASE_HEIGHT - 0.03;
    scene.add(grid);
    return { host, renderer, scene, camera, controls, geometry, picture, clay, processedDepth, mesh, skirt, bases, grid };
  });

  const load = (url: string) => color.loadAsync(url).then(texture => {
    if (disposed) {
      texture.dispose();
      throw new Error("Disposed");
    }
    textures.push(texture);
    return texture;
  });

  let colorTexture: THREE.Texture;
  let depthTexture: THREE.Texture;
  let maskTexture: THREE.Texture;
  let field: MapDepthField;
  let trend: DepthTrend;

  function invalidate() {
    if (!frame && !disposed && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function draw() {
    frame = 0;
    if (disposed || document.hidden) return;
    views.forEach(view => {
      view.renderer.render(view.scene, view.camera);
      view.renderer.domElement.dataset.camera = JSON.stringify(view.camera.position.toArray());
      view.renderer.domElement.dataset.bounds = JSON.stringify(view.mesh.geometry.boundingSphere
        ? [view.mesh.geometry.boundingSphere.radius, view.mesh.geometry.boundingSphere.center.y]
        : []);
    });
  }

  function resize() {
    views.forEach(view => {
      const { width, height } = view.host.getBoundingClientRect();
      view.renderer.setSize(width, height);
      view.camera.aspect = width / Math.max(1, height);
      view.camera.updateProjectionMatrix();
    });
    invalidate();
  }

  function pose(mode: "oblique" | "top" | "low" = "oblique") {
    syncing = true;
    views.forEach(view => {
      const target = new THREE.Vector3(0, 0.2, 0);
      const direction = mode === "top"
        ? new THREE.Vector3(0, 1, 0.01)
        : mode === "low"
          ? new THREE.Vector3(0.8, 0.38, 1)
          : new THREE.Vector3(0.78, 1.48, 1);
      const vertical = THREE.MathUtils.degToRad(view.camera.fov / 2);
      const horizontal = Math.atan(Math.tan(vertical) * view.camera.aspect);
      const distance = Math.hypot(worldWidth, worldHeight) / 2 / Math.sin(Math.min(vertical, horizontal)) * 1.08;
      view.controls.target.copy(target);
      view.camera.position.copy(direction.normalize().multiplyScalar(distance)).add(target);
      view.controls.update();
    });
    syncing = false;
    invalidate();
  }

  function update(next: Settings) {
    settings = next;
    if (!field || !trend) return;
    const amount = next.detrend ? next.removal / 100 : 0;
    const range = depthTrendRange(field, trend, amount);
    views.forEach((view, index) => {
      const removal = index ? amount : 0;
      const processed = (u: number, v: number) =>
        sampleMapDepth(field, u, v) - depthTrendAt(trend, u, v) * removal + range.offset;
      const gain = index || next.detrend ? next.gain : 1;
      const heightAt = (u: number, v: number) => {
        const collar = next.collar
          ? THREE.MathUtils.smoothstep(Math.min(u, v, 1 - u, 1 - v), 0, MAP_TILE_RELIEF_EDGE_COLLAR)
          : 1;
        return processed(u, v) * MAP_TILE_RELIEF_BASE_HEIGHT * collar * gain;
      };
      const positions = view.geometry.attributes.position;
      const uv = view.geometry.attributes.uv;
      let peak = 0;
      for (let i = 0; i < positions.count; i++) {
        const u = uv.getX(i);
        const v = 1 - uv.getY(i);
        const height = heightAt(u, v);
        positions.setZ(i, height);
        peak = Math.max(peak, height);
      }
      positions.needsUpdate = true;
      view.geometry.computeVertexNormals();
      view.geometry.computeBoundingSphere();
      const skirtPositions = view.skirt.geometry.attributes.position;
      for (let i = 0; i < skirtPositions.count; i++) {
        const [u, v, raised] = rim.slice(i * 3, i * 3 + 3);
        skirtPositions.setXYZ(i, (u - 0.5) * worldWidth, (0.5 - v) * worldHeight, raised * heightAt(u, v));
      }
      skirtPositions.needsUpdate = true;
      view.skirt.geometry.computeVertexNormals();
      view.skirt.geometry.computeBoundingSphere();
      if (next.detrend && next.surface === "depth") {
        const pixels = view.processedDepth.image.data;
        for (let y = 0; y < 128; y++) {
          for (let x = 0; x < 128; x++) {
            const value = Math.round(THREE.MathUtils.clamp(processed(x / 127, y / 127) / range.displayMax, 0, 1) * 255);
            const offset = (y * 128 + x) * 4;
            pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = value;
            pixels[offset + 3] = 255;
          }
        }
        view.processedDepth.needsUpdate = true;
      }
      view.picture.map = next.surface === "depth"
        ? next.detrend ? view.processedDepth : depthTexture
        : colorTexture;
      view.picture.alphaMap = maskTexture;
      view.picture.needsUpdate = true;
      view.mesh.material = next.surface === "clay" ? view.clay : view.picture;
      view.clay.alphaMap = maskTexture;
      view.clay.needsUpdate = true;
      view.renderer.domElement.dataset.gain = String(gain);
      view.renderer.domElement.dataset.peak = String(peak);
      view.renderer.domElement.dataset.removal = String(removal);
      view.renderer.domElement.dataset.collar = String(next.collar);
      view.renderer.domElement.dataset.rimTriangles = String(rim.length / 9);
      view.renderer.domElement.dataset.tileCount = String(manifest.tileCount);
      view.renderer.domElement.dataset.worldSize = JSON.stringify([worldWidth, worldHeight]);
      view.renderer.domElement.dataset.tileAspect = String(worldWidth / worldHeight);
      view.renderer.domElement.dataset.ready = "true";
    });
    invalidate();
  }

  views.forEach(view => view.controls.addEventListener("change", () => {
    if (syncing) return;
    syncing = true;
    views.forEach(other => {
      if (other === view) return;
      other.camera.position.copy(view.camera.position);
      other.controls.target.copy(view.controls.target);
      other.controls.update();
    });
    syncing = false;
    invalidate();
  }));
  const observer = new ResizeObserver(resize);
  hosts.forEach(host => observer.observe(host));
  document.addEventListener("visibilitychange", invalidate);

  Promise.all([
    load(manifest.composite.color),
    load(manifest.composite.depth),
    load(manifest.composite.mask),
  ]).then(([colorMap, depthMap, maskMap]) => {
    colorTexture = colorMap;
    colorTexture.colorSpace = THREE.SRGBColorSpace;
    colorTexture.anisotropy = Math.min(8, views[0].renderer.capabilities.getMaxAnisotropy());
    depthTexture = depthMap;
    maskTexture = maskMap;
    field = makeField(depthMap.image);
    trend = fitDepthTrend(field);
    views.forEach(view => {
      view.picture.map = colorTexture;
      view.picture.alphaMap = maskTexture;
      view.clay.alphaMap = maskTexture;
      view.processedDepth.image.data.fill(255);
      view.processedDepth.needsUpdate = true;
    });
    update(settings);
    ready();
  }).catch(fail);
  resize();
  pose();

  return {
    update,
    pose,
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", invalidate);
      views.forEach(view => {
        view.controls.dispose();
        view.geometry.dispose();
        view.picture.dispose();
        view.clay.dispose();
        view.processedDepth.dispose();
        view.skirt.geometry.dispose();
        view.skirt.material.dispose();
        view.bases.forEach(base => { base.geometry.dispose(); (base.material as THREE.Material).dispose(); });
        view.grid.geometry.dispose();
        const materials = Array.isArray(view.grid.material) ? view.grid.material : [view.grid.material];
        materials.forEach(material => material.dispose());
        view.renderer.dispose();
        view.renderer.domElement.remove();
      });
      textures.forEach(texture => texture.dispose());
    },
  };
}

function App() {
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [status, setStatus] = useState("正在读取多区域拼接");
  const [view, setView] = useState<"oblique" | "top" | "low">("oblique");
  const left = useRef<HTMLDivElement>(null);
  const right = useRef<HTMLDivElement>(null);
  const api = useRef<ReturnType<typeof createPreview> | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/sandbox-samples/multi-region/manifest.json", { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error("Missing manifest"); return response.json() as Promise<Manifest>; })
      .then(setManifest)
      .catch(error => { if (error.name !== "AbortError") setStatus("多区域拼接资源读取失败"); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!manifest || !left.current || !right.current) return;
    try {
      api.current = createPreview([left.current, right.current], manifest,
        () => setStatus(`已拼接 ${manifest.tileCount} 个区域 · 复用本地深度 · ${manifest.composite.report.seconds}s`),
        () => setStatus("多区域深度资源读取失败"));
    } catch {
      setStatus("三维画面初始化失败");
    }
    return () => { api.current?.dispose(); api.current = null; };
  }, [manifest]);

  useEffect(() => { api.current?.update(settings); }, [settings]);
  const patch = (value: Partial<Settings>) => setSettings(old => ({ ...old, ...value }));
  const selectView = (value: "oblique" | "top" | "low") => { setView(value); api.current?.pose(value); };

  return <main className="map-depth-lab">
    <header className="map-depth-header">
      <div>
        <h1>多区域地图深度拼接</h1>
        <p>先把区域拼成一张地图，再观察整体落差是否连贯</p>
      </div>
      <span className="map-depth-status" role="status">{status}</span>
    </header>
    {manifest && <section className="map-depth-summary" aria-label="本次拼接区域">
      <strong>{manifest.tileCount} 块区域</strong>
      <span>{manifest.tiles.map(tile => `${tile.name}（${tile.gridX},${tile.gridY}）`).join(" · ")}</span>
      <em>同一地表空间 · 保留原地图网格</em>
    </section>}
    <section className="map-depth-controls" aria-label="拼接观察设置">
      <label className="map-depth-gain">落差倍率
        <input aria-label="落差倍率" type="range" min="0" max="8" step=".25" value={settings.gain}
          onChange={event => patch({ gain: Number(event.target.value) })} />
        <output>{settings.gain.toFixed(2).replace(/\.?0+$/, "") || "0"}x</output>
      </label>
      <div className="map-depth-segment" role="group" aria-label="表面">
        {([["image", "贴图"], ["depth", "深度图"], ["clay", "素模"]] as const).map(([key, label]) =>
          <button key={key} aria-pressed={settings.surface === key} onClick={() => patch({ surface: key })}>{label}</button>)}
      </div>
      <label className="map-depth-check"><input type="checkbox" checked={settings.collar}
        onChange={event => patch({ collar: event.target.checked })} />边缘归平</label>
      <label className="map-depth-check"><input type="checkbox" checked={settings.detrend}
        onChange={event => patch({ detrend: event.target.checked })} />消减整体倾斜</label>
      {settings.detrend && <label className="map-depth-gain">倾斜消减
        <input aria-label="倾斜消减" type="range" min="0" max="100" step="5" value={settings.removal}
          onChange={event => patch({ removal: Number(event.target.value) })} />
        <output>{settings.removal}%</output>
      </label>}
    </section>
    <div className="map-depth-views">
      <section className="map-depth-panel">
        <h2>{settings.detrend ? "原始拼接深度" : "原始拼接地图"} <b>{settings.detrend ? settings.gain : 1}x</b></h2>
        <div className="map-depth-stage" ref={left} />
      </section>
      <section className="map-depth-panel">
        <h2>{settings.detrend ? `消减倾斜 ${settings.removal}%` : "放大落差对照"} <b>{settings.gain}x</b></h2>
        <div className="map-depth-stage" ref={right} />
      </section>
    </div>
    <footer className="map-depth-footer">
      <div className="map-depth-segment" role="group" aria-label="观察角度">
        {([["oblique", "斜视"], ["top", "俯视"], ["low", "低视角"]] as const).map(([key, label]) =>
          <button key={key} aria-pressed={view === key} onClick={() => selectView(key)}>{label}</button>)}
      </div>
      <button className="map-depth-icon" title="恢复镜头" aria-label="恢复镜头"
        onClick={() => selectView("oblique")}><RotateCcw size={18} /></button>
    </footer>
  </main>;
}

document.title = "多区域地图深度拼接实验";
import("react-dom/client").then(({ createRoot }) => createRoot(document.getElementById("root")!).render(<App />));
