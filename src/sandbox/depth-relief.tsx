import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { RotateCcw } from "lucide-react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { sampleMapDepth, type MapDepthField } from "../lib/illustratedMapDepth";
import { depthTrendAt, depthTrendRange, fitDepthTrend, type DepthTrend } from "../lib/mapDepthTrend";
import "./depth-relief.css";

type Sample = { name: string; image: string; depth: string };
type Settings = { sample: number; gain: number; surface: string; collar: boolean; detrend: boolean; removal: number };
const DEFAULT_SETTINGS: Settings = { sample: 0, gain: 4, surface: "image", collar: true, detrend: false, removal: 100 };
const SIZE = 2.35;
const BASE_HEIGHT = 0.16;

function createComparison(hosts: HTMLElement[], samples: Sample[], ready: () => void, fail: () => void) {
  let disposed = false, syncing = false, frame = 0;
  let settings: Settings = DEFAULT_SETTINGS;
  const textures: THREE.Texture[] = [];
  const assets: { color: THREE.Texture; depth: THREE.Texture; field: MapDepthField; trend: DepthTrend }[] = [];
  const views = hosts.map((host, index) => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#e5ebed");
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.setAttribute("aria-label", index ? "放大后地块" : "原强度地块");
    host.append(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(35, 1, .01, 80);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.minDistance = 2.8;
    controls.maxDistance = 24;
    controls.minPolarAngle = .01;
    controls.maxPolarAngle = Math.PI * .485;
    const geometry = new THREE.PlaneGeometry(SIZE, SIZE, 48, 48);
    const picture = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const trendTexture = new THREE.DataTexture(new Uint8Array(64 * 64 * 4), 64, 64);
    trendTexture.flipY = true;
    trendTexture.magFilter = trendTexture.minFilter = THREE.LinearFilter;
    const clay = new THREE.MeshStandardMaterial({ color: "#bed3d0", roughness: .85, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, picture);
    mesh.rotation.x = -Math.PI / 2;
    scene.add(mesh);
    const base = new THREE.Mesh(new THREE.BoxGeometry(SIZE, .16, SIZE),
      new THREE.MeshStandardMaterial({ color: "#71898c", roughness: .95 }));
    base.position.y = -.085;
    scene.add(base);
    const skirt = new THREE.Mesh(new THREE.BufferGeometry(),
      new THREE.MeshStandardMaterial({ color: "#8fa8a8", roughness: 1, side: THREE.DoubleSide }));
    scene.add(skirt);
    scene.add(new THREE.HemisphereLight("#ffffff", "#596d72", 2));
    const light = new THREE.DirectionalLight("#ffffff", 2.3);
    light.position.set(-3, 6, 2);
    scene.add(light);
    const grid = new THREE.GridHelper(8, 16, "#beced2", "#d0dce0");
    grid.position.y = -.17;
    scene.add(grid);
    return { host, renderer, scene, camera, controls, mesh, picture, trendTexture, clay, skirt, base, grid };
  });
  function draw() {
    frame = 0;
    if (disposed || document.hidden) return;
    views.forEach(view => {
      view.renderer.render(view.scene, view.camera);
      const bounds = [Infinity, Infinity, -Infinity, -Infinity];
      const point = new THREE.Vector3();
      const positions = view.mesh.geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i).applyMatrix4(view.mesh.matrixWorld).project(view.camera);
        bounds[0] = Math.min(bounds[0], point.x); bounds[1] = Math.min(bounds[1], point.y);
        bounds[2] = Math.max(bounds[2], point.x); bounds[3] = Math.max(bounds[3], point.y);
      }
      view.renderer.domElement.dataset.bounds = JSON.stringify(bounds);
      view.renderer.domElement.dataset.camera = JSON.stringify(view.camera.position.toArray());
    });
  }
  function invalidate() {
    if (!frame && !disposed && !document.hidden) frame = requestAnimationFrame(draw);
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
  function resize() {
    views.forEach(view => {
      const { width, height } = view.host.getBoundingClientRect();
      view.renderer.setSize(width, height);
      view.camera.aspect = width / Math.max(1, height);
      view.camera.updateProjectionMatrix();
    });
    invalidate();
  }
  const observer = new ResizeObserver(resize);
  hosts.forEach(host => observer.observe(host));
  document.addEventListener("visibilitychange", invalidate);
  function pose(value = "oblique") {
    syncing = true;
    views.forEach(view => {
      const aspect = view.host.clientWidth / Math.max(1, view.host.clientHeight);
      const length = 6.2 / Math.min(1, aspect);
      const direction = value === "top" ? new THREE.Vector3(0, 1, .001)
        : value === "low" ? new THREE.Vector3(.7, .4, 1) : new THREE.Vector3(.7, 1.1, 1);
      view.controls.target.set(0, .18, 0);
      view.camera.position.copy(direction.normalize().multiplyScalar(length)).add(view.controls.target);
      view.controls.update();
    });
    syncing = false;
    invalidate();
  }
  function update(next: Settings) {
    settings = next;
    const asset = assets[next.sample];
    if (!asset) return;
    const amount = next.detrend ? next.removal / 100 : 0;
    const range = depthTrendRange(asset.field, asset.trend, amount);
    views.forEach((view, index) => {
      const gain = index || next.detrend ? next.gain : 1;
      const removal = index ? amount : 0;
      const depthAt = (u: number, v: number) => sampleMapDepth(asset.field, u, v)
        - depthTrendAt(asset.trend, u, v) * removal + range.offset;
      const positions = view.mesh.geometry.attributes.position;
      const uv = view.mesh.geometry.attributes.uv;
      let peak = 0;
      for (let i = 0; i < positions.count; i++) {
        const u = uv.getX(i), v = 1 - uv.getY(i);
        // Trend comparison uses equal gain and one common vertical offset.
        const collar = next.collar ? THREE.MathUtils.smoothstep(Math.min(u, v, 1 - u, 1 - v), 0, .16) : 1;
        const height = depthAt(u, v) * BASE_HEIGHT * collar * gain;
        peak = Math.max(peak, height);
        positions.setZ(i, height);
      }
      positions.needsUpdate = true;
      view.mesh.geometry.computeVertexNormals();
      view.mesh.geometry.computeBoundingSphere();
      if (next.detrend && next.surface === "depth") {
        const pixels = view.trendTexture.image.data;
        for (let y = 0; y < 64; y++) {
          for (let x = 0; x < 64; x++) {
            const i = (y * 64 + x) * 4;
            const value = Math.round(depthAt(x / 63, y / 63) / range.displayMax * 255);
            pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
            pixels[i + 3] = 255;
          }
        }
        view.trendTexture.needsUpdate = true;
      }
      view.picture.map = next.surface === "depth" ? (next.detrend ? view.trendTexture : asset.depth) : asset.color;
      view.picture.needsUpdate = true;
      view.mesh.material = next.surface === "clay" ? view.clay : view.picture;
      const walls: number[] = [];
      const edge = [...Array.from({ length: 49 }, (_, x) => x),
        ...Array.from({ length: 48 }, (_, y) => (y + 1) * 49 + 48),
        ...Array.from({ length: 48 }, (_, x) => 48 * 49 + 47 - x),
        ...Array.from({ length: 47 }, (_, y) => (47 - y) * 49)];
      for (let i = 0; i < edge.length; i++) {
        const a = edge[i], b = edge[(i + 1) % edge.length];
        const pa = [positions.getX(a), positions.getZ(a), -positions.getY(a)];
        const pb = [positions.getX(b), positions.getZ(b), -positions.getY(b)];
        walls.push(...pa, ...pb, pb[0], -.005, pb[2], ...pa, pb[0], -.005, pb[2], pa[0], -.005, pa[2]);
      }
      view.skirt.geometry.dispose();
      view.skirt.geometry = new THREE.BufferGeometry();
      view.skirt.geometry.setAttribute("position", new THREE.Float32BufferAttribute(walls, 3));
      view.skirt.geometry.computeVertexNormals();
      const canvas = view.renderer.domElement;
      canvas.dataset.gain = String(gain);
      canvas.dataset.peak = String(peak);
      canvas.dataset.sample = String(next.sample);
      canvas.dataset.removal = String(removal);
      canvas.dataset.offset = String(range.offset);
      canvas.dataset.trend = JSON.stringify(asset.trend);
      canvas.dataset.ready = "true";
    });
    invalidate();
  }
  const loader = new THREE.TextureLoader();
  async function load(url: string) {
    const texture = await loader.loadAsync(url);
    if (disposed) { texture.dispose(); throw new Error("Disposed"); }
    textures.push(texture);
    return texture;
  }
  Promise.all(samples.map(async sample => {
    const [color, depth] = await Promise.all([load(sample.image), load(sample.depth)]);
    color.colorSpace = THREE.SRGBColorSpace;
    color.anisotropy = Math.min(8, views[0].renderer.capabilities.getMaxAnisotropy());
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const context = canvas.getContext("2d")!;
    context.drawImage(depth.image, 0, 0, 64, 64);
    const field = { pixels: context.getImageData(0, 0, 64, 64).data, width: 64, height: 64 };
    return { color, depth, field, trend: fitDepthTrend(field) };
  })).then(loaded => {
    if (disposed) return;
    assets.push(...loaded);
    update(settings);
    ready();
  }).catch(() => { if (!disposed) fail(); });
  pose();
  resize();
  return {
    update, pose,
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", invalidate);
      views.forEach(view => {
        view.controls.dispose();
        view.mesh.geometry.dispose();
        view.picture.dispose();
        view.trendTexture.dispose();
        view.clay.dispose();
        view.skirt.geometry.dispose();
        view.skirt.material.dispose();
        view.base.geometry.dispose();
        view.base.material.dispose();
        view.grid.geometry.dispose();
        const gridMaterials = Array.isArray(view.grid.material) ? view.grid.material : [view.grid.material];
        gridMaterials.forEach(material => material.dispose());
        view.renderer.dispose();
        view.renderer.domElement.remove();
      });
      textures.forEach(texture => texture.dispose());
    },
  };
}

function App() {
  const [samples, setSamples] = useState<Sample[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [status, setStatus] = useState("正在读取深度");
  const [view, setView] = useState("oblique");
  const left = useRef<HTMLDivElement>(null), right = useRef<HTMLDivElement>(null);
  const api = useRef<ReturnType<typeof createComparison> | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    fetch("/sandbox-samples/depth-manifest.json", { signal: abort.signal })
      .then(response => { if (!response.ok) throw new Error("Missing manifest"); return response.json(); })
      .then(setSamples).catch(error => { if (error.name !== "AbortError") setStatus("深度资源读取失败"); });
    return () => abort.abort();
  }, []);
  useEffect(() => {
    if (!samples.length) return;
    try {
      api.current = createComparison([left.current!, right.current!], samples,
        () => setStatus("现有深度缓存"), () => setStatus("深度资源读取失败"));
    } catch { setStatus("三维画面初始化失败"); }
    return () => { api.current?.dispose(); api.current = null; };
  }, [samples]);
  useEffect(() => { api.current?.update(settings); }, [settings]);
  const patch = (value: Partial<Settings>) => setSettings(old => ({ ...old, ...value }));
  const selectView = (value: string) => { setView(value); api.current?.pose(value); };
  return <main className="depth-lab">
    <header className="depth-header">
      <h1>地图深度起伏</h1>
      <select aria-label="区域样本" value={settings.sample} onChange={event => patch({ sample: Number(event.target.value) })}>
        {samples.map((sample, index) => <option key={sample.image} value={index}>{sample.name}</option>)}
      </select>
      <span className="depth-status" role="status">{status}</span>
    </header>
    <section className="depth-controls" aria-label="对照设置">
      <label className="depth-gain">落差倍率
        <input aria-label="落差倍率" type="range" min="0" max="8" step=".25" value={settings.gain}
          onChange={event => patch({ gain: Number(event.target.value) })} />
        <output>{settings.gain.toFixed(2).replace(/\.?0+$/, "") || "0"}x</output>
      </label>
      <div className="depth-segment" role="group" aria-label="表面">
        {[["image", "贴图"], ["depth", "深度图"], ["clay", "素模"]].map(([key, label]) =>
          <button key={key} aria-pressed={settings.surface === key} onClick={() => patch({ surface: key })}>{label}</button>)}
      </div>
      <label className="depth-collar"><input type="checkbox" checked={settings.collar}
        onChange={event => patch({ collar: event.target.checked })} />边缘归平</label>
      <label className="depth-collar"><input type="checkbox" checked={settings.detrend}
        onChange={event => patch({ detrend: event.target.checked })} />消减整体倾斜（实验）</label>
      {settings.detrend && <label className="depth-gain">倾斜消减
        <input aria-label="倾斜消减" type="range" min="0" max="100" step="5" value={settings.removal}
          onChange={event => patch({ removal: Number(event.target.value) })} />
        <output>{settings.removal}%</output>
      </label>}
    </section>
    <div className="depth-views">
      <section className="depth-panel"><h2>{settings.detrend ? "原始深度" : "原强度"} <b>{settings.detrend ? settings.gain : 1}x</b></h2><div className="depth-stage" ref={left} /></section>
      <section className="depth-panel"><h2>{settings.detrend ? `消减倾斜 ${settings.removal}%` : "对照"} <b>{settings.gain}x</b></h2><div className="depth-stage" ref={right} /></section>
    </div>
    <footer className="depth-footer">
      <div className="depth-segment" role="group" aria-label="观察角度">
        {[["oblique", "斜视"], ["top", "俯视"], ["low", "低视角"]].map(([key, label]) =>
          <button key={key} aria-pressed={view === key} onClick={() => selectView(key)}>{label}</button>)}
      </div>
      <button className="depth-icon" title="恢复镜头" aria-label="恢复镜头" onClick={() => selectView("oblique")}><RotateCcw size={18} /></button>
    </footer>
  </main>;
}

createRoot(document.getElementById("root")!).render(<App />);
