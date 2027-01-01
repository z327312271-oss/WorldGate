import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Focus, Layers3, Orbit, Route, Sparkles } from "lucide-react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import "./spatial-atlas.css";

type AtlasNode = {
  id: string;
  label: string;
  subtitle: string;
  space: "surface" | "sky" | "underground" | "afterlife";
  scenes: string[];
  position: [number, number, number];
  size: [number, number];
  image?: string;
  tone: number;
  kind: "surface" | "mountain" | "sky" | "underground" | "afterlife" | "waypoint";
  focus?: [number, number, number];
};

type AtlasLink = {
  from: string;
  to: string;
  label: string;
  kind: "path" | "vertical" | "portal";
};

const NODES: AtlasNode[] = [
  {
    id: "hakurei_shrine",
    label: "博丽神社",
    subtitle: "地表区域",
    space: "surface",
    scenes: ["神社参道", "神社前庭", "博丽神社拜殿", "巫女居所", "神社后方林地"],
    position: [-5.4, 0, -1.2],
    size: [3.1, 2.2],
    image: "/generated-images/world-gate-video-map-demo-v5-continuous/gensokyo-hakurei-shrine-v2.png",
    tone: 0x6d9d82,
    kind: "surface",
    focus: [-4, 1.2, -1],
  },
  {
    id: "human_village",
    label: "人间之里",
    subtitle: "地表区域",
    space: "surface",
    scenes: ["外围耕地", "主街", "中央广场", "商店街", "住宅巷"],
    position: [-1.5, 0, -.3],
    size: [3.7, 2.6],
    image: "/generated-images/runtime_region_map_display_formal_human_village_15fc3ec669695916.jpg",
    tone: 0xa68c59,
    kind: "surface",
    focus: [-1, 1.1, 0],
  },
  {
    id: "forest_of_magic",
    label: "魔法森林",
    subtitle: "地表区域",
    space: "surface",
    scenes: ["森林入口", "林间道路", "雾中的林地", "魔法使居所"],
    position: [1.9, 0, 1.8],
    size: [3.2, 2.4],
    image: "/generated-images/runtime_region_map_display_formal_forest_of_magic_c27ec6096c5afca0.jpg",
    tone: 0x5f9d75,
    kind: "surface",
  },
  {
    id: "misty_lake",
    label: "雾之湖",
    subtitle: "地表区域",
    space: "surface",
    scenes: ["湖岸", "湖心浅滩", "红魔馆外围", "雾中的林缘"],
    position: [-4.5, 0, 2.6],
    size: [3.1, 2.1],
    image: "/generated-images/runtime_region_map_display_formal_misty_lake_41e78696e1f23845.jpg",
    tone: 0x668fb0,
    kind: "surface",
  },
  {
    id: "youkai_mountain",
    label: "妖怪之山",
    subtitle: "从地表升向云海的区域",
    space: "surface",
    scenes: ["山麓入口", "山路交叉处", "妖怪之山大瀑布", "天狗之里外围", "玄武之泽"],
    position: [4.6, 3.2, -1.6],
    size: [3.8, 2.6],
    image: "/generated-images/runtime_region_map_display_formal_youkai_mountain_f2293053c8fd5ff5.jpg",
    tone: 0xc79b59,
    kind: "mountain",
    focus: [4.6, 5.5, -1],
  },
  {
    id: "clouds",
    label: "云海",
    subtitle: "天空区域",
    space: "sky",
    scenes: ["云海流层", "妖怪之山上空的云层边缘", "雷云之间", "云隙"],
    position: [5.8, 9, -1.1],
    size: [4, 2.5],
    image: "/generated-images/runtime_region_map_display_formal_sea_of_clouds_0ed2604c78e682dd.jpg",
    tone: 0x91b7c8,
    kind: "sky",
    focus: [5.5, 14, -1],
  },
  {
    id: "heaven",
    label: "天界",
    subtitle: "天空区域",
    space: "sky",
    scenes: ["天界云海边缘", "天界桃园", "天界庭园", "有顶天", "天界宫殿"],
    position: [6.2, 14.5, -1],
    size: [4.4, 2.8],
    image: "/generated-images/runtime_region_map_display_formal_heaven_cfa0556f4ec75976.jpg",
    tone: 0xe1b968,
    kind: "sky",
    focus: [6, 18.5, -1],
  },
  {
    id: "underground",
    label: "旧地狱",
    subtitle: "地下区域",
    space: "underground",
    scenes: ["旧地狱入口", "旧都主街", "旧都居住巷", "地灵殿侧入口"],
    position: [-2.8, -4.2, .4],
    size: [4.4, 2.7],
    image: "/generated-images/runtime_region_map_display_formal_former_hell_83da918ed62b4d7b.jpg",
    tone: 0x85736d,
    kind: "underground",
    focus: [-2.5, -4, 0],
  },
  {
    id: "palace",
    label: "地灵殿",
    subtitle: "地下区域",
    space: "underground",
    scenes: ["地灵殿玄关", "中央大厅", "地灵殿中庭", "古明地觉的房间", "古明地恋的房间"],
    position: [-4.6, -8.6, 0.5],
    size: [3.6, 2.4],
    image: "/generated-images/runtime_region_map_display_formal_palace_of_earth_spirits_bc966d31ddaf4eef.jpg",
    tone: 0xba6b62,
    kind: "underground",
  },
  {
    id: "hell",
    label: "灼热地狱",
    subtitle: "地下区域",
    space: "underground",
    scenes: ["灼热地狱入口", "火海边缘", "灼热地狱岩窟", "深部裂隙"],
    position: [-5.2, -12.8, 0.5],
    size: [4, 2.5],
    image: "/generated-images/runtime_region_map_display_formal_remains_of_blazing_hell_6989a406d090c596.jpg",
    tone: 0xb85842,
    kind: "underground",
    focus: [-4.8, -13.5, 0],
  },
  {
    id: "afterlife",
    label: "彼岸",
    subtitle: "彼岸区域",
    space: "afterlife",
    scenes: ["再思之道", "三途之河", "彼岸渡口", "彼岸花田"],
    position: [8.8, -.8, 1.2],
    size: [3.4, 2.3],
    image: "/generated-images/runtime_region_map_display_formal_higan_f86868d5f58a68ee.jpg",
    tone: 0x9c7cae,
    kind: "afterlife",
    focus: [10.5, -1, 1],
  },
];

const LINKS: AtlasLink[] = [
  { from: "human_village", to: "youkai_mountain", label: "地表 → 妖怪之山", kind: "path" },
  { from: "youkai_mountain", to: "clouds", label: "妖怪之山 → 云海", kind: "vertical" },
  { from: "clouds", to: "heaven", label: "云海 → 天界", kind: "portal" },
  { from: "human_village", to: "underground", label: "地表 → 旧地狱", kind: "vertical" },
  { from: "underground", to: "palace", label: "地下 → 地灵殿", kind: "vertical" },
  { from: "palace", to: "hell", label: "地灵殿 → 灼热地狱", kind: "vertical" },
  { from: "human_village", to: "afterlife", label: "地表 → 彼岸", kind: "path" },
];

function makeTextTexture(text: string, color = "#f4f1d0") {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 160;
  const context = canvas.getContext("2d")!;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.font = '600 52px "Microsoft YaHei", sans-serif';
  context.fillStyle = color;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, canvas.width / 2, canvas.height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeCurve(a: THREE.Vector3, b: THREE.Vector3, kind: AtlasLink["kind"]) {
  const delta = b.clone().sub(a);
  const controlA = a.clone().add(delta.clone().multiplyScalar(.34));
  const controlB = b.clone().add(delta.clone().multiplyScalar(.66));
  if (kind === "vertical") {
    controlA.x += delta.y > 0 ? .9 : -.9;
    controlB.x += delta.y > 0 ? -.5 : .5;
  } else if (kind === "portal") {
    controlA.z += 1.4;
    controlB.z += 1.4;
  }
  return new THREE.CatmullRomCurve3([a, controlA, controlB, b]);
}

function createAtlas(stage: HTMLElement, selected: string, reducedMotion: boolean, onReady: () => void) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#071214");
  scene.fog = new THREE.Fog("#071214", 42, 150);
  const camera = new THREE.PerspectiveCamera(35, 1, .1, 180);
  camera.position.set(39, 29, 58);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.domElement.setAttribute("aria-label", "幻想乡宏观三维空间地图");
  stage.append(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = .08;
  controls.minDistance = 12;
  controls.maxDistance = 86;
  controls.maxPolarAngle = Math.PI * .49;
  controls.target.set(1, 2, 0);

  scene.add(new THREE.HemisphereLight("#d9f2ff", "#18231f", 2.1));
  const sun = new THREE.DirectionalLight("#ffe5ae", 3.5);
  sun.position.set(-10, 28, 12);
  sun.castShadow = true;
  scene.add(sun);

  const stars = new THREE.BufferGeometry();
  const starPositions: number[] = [];
  for (let i = 0; i < 420; i++) {
    const theta = Math.random() * Math.PI * 2;
    const radius = 40 + Math.random() * 42;
    starPositions.push(Math.cos(theta) * radius, 9 + Math.random() * 34, Math.sin(theta) * radius);
  }
  stars.setAttribute("position", new THREE.Float32BufferAttribute(starPositions, 3));
  scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ color: 0xb8d7c9, size: .08, transparent: true, opacity: .65 })));

  const root = new THREE.Group();
  root.position.y = -.6;
  scene.add(root);
  const nodeGroups = new Map<string, THREE.Group>();
  const nodeCenters = new Map<string, THREE.Vector3>();
  const animated: THREE.Object3D[] = [];
  const loader = new THREE.TextureLoader();
  const imageMeshes: THREE.Mesh[] = [];
  let pendingTextures = NODES.filter(node => node.image).length;
  let readyCalled = false;
  const markReady = () => {
    pendingTextures -= 1;
    if (pendingTextures <= 0 && !readyCalled) {
      readyCalled = true;
      onReady();
    }
  };

  const addPlatform = (node: AtlasNode) => {
    const [width, depth] = node.size;
    const group = new THREE.Group();
    group.position.set(...node.position);
    const height = node.kind === "surface" ? .58 : .38;
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, depth),
      new THREE.MeshStandardMaterial({ color: 0x172b2d, roughness: .78, metalness: .08 }),
    );
    base.position.y = -height / 2;
    base.castShadow = base.receiveShadow = true;
    group.add(base);
    const rim = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(width + .06, height + .05, depth + .06)),
      new THREE.LineBasicMaterial({ color: node.tone, transparent: true, opacity: .72 }),
    );
    rim.position.y = -height / 2;
    group.add(rim);

    if (node.image) {
      const image = new THREE.Mesh(
        new THREE.PlaneGeometry(width - .18, depth - .18),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .96 }),
      );
      image.rotation.x = -Math.PI / 2;
      image.position.y = .04;
      group.add(image);
      imageMeshes.push(image);
      loader.load(node.image, texture => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        (image.material as THREE.MeshBasicMaterial).map = texture;
        image.material.needsUpdate = true;
        markReady();
      }, undefined, markReady);
    } else {
      const top = new THREE.Mesh(new THREE.CircleGeometry(Math.min(width, depth) * .26, 32),
        new THREE.MeshBasicMaterial({ color: node.tone, transparent: true, opacity: .22, side: THREE.DoubleSide }));
      top.rotation.x = -Math.PI / 2;
      top.position.y = .08;
      group.add(top);
    }

    const aura = new THREE.Mesh(
      new THREE.RingGeometry(Math.min(width, depth) * .42, Math.min(width, depth) * .49, 64),
      new THREE.MeshBasicMaterial({ color: node.tone, transparent: true, opacity: .12, side: THREE.DoubleSide }),
    );
    aura.rotation.x = -Math.PI / 2;
    aura.position.y = .09;
    group.add(aura);
    if (!reducedMotion) animated.push(aura);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeTextTexture(node.label),
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }));
    label.scale.set(Math.min(4.4, Math.max(2.8, width * .72)), .65, 1);
    label.position.set(0, .95, 0);
    group.add(label);
    root.add(group);
    nodeGroups.set(node.id, group);
    nodeCenters.set(node.id, new THREE.Vector3(node.position[0], node.position[1] + .14, node.position[2]));
  };

  NODES.forEach(addPlatform);

  const linkObjects: THREE.Object3D[] = [];
  LINKS.forEach(link => {
    const from = nodeCenters.get(link.from)!;
    const to = nodeCenters.get(link.to)!;
    const curve = makeCurve(from, to, link.kind);
    const color = link.kind === "portal" ? 0xe6c46e : link.kind === "vertical" ? 0x85c8bc : 0xa18fc2;
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 28, link.kind === "vertical" ? .055 : .04, 8, false),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .74 }),
    );
    root.add(tube);
    linkObjects.push(tube);
    const beads = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const bead = new THREE.Mesh(new THREE.SphereGeometry(.11, 10, 10),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .88 }));
      bead.userData.phase = i / 7;
      bead.userData.curve = curve;
      beads.add(bead);
    }
    root.add(beads);
    linkObjects.push(beads);
  });

  const mountainSpine = new THREE.Mesh(
    new THREE.TubeGeometry(makeCurve(
      new THREE.Vector3(2.5, 1.2, -.4),
      new THREE.Vector3(5.8, 16.4, -1),
      "vertical",
    ), 48, .18, 8, false),
    new THREE.MeshStandardMaterial({ color: 0x486d66, roughness: .8, transparent: true, opacity: .52 }),
  );
  root.add(mountainSpine);

  const groundGrid = new THREE.GridHelper(44, 22, 0x214144, 0x102426);
  groundGrid.position.y = -.78;
  (groundGrid.material as THREE.Material).transparent = true;
  (groundGrid.material as THREE.Material).opacity = .3;
  root.add(groundGrid);

  const focusTarget = NODES.find(node => node.id === selected)?.focus;
  if (focusTarget && selected !== "overview") {
    controls.target.set(...focusTarget);
    camera.position.set(focusTarget[0] + 17, focusTarget[1] + 10, focusTarget[2] + 24);
  }

  let disposed = false;
  let frame = 0;
  let last = performance.now();
  const animate = (time: number) => {
    if (disposed) return;
    frame = requestAnimationFrame(animate);
    const delta = Math.min(.04, (time - last) / 1000);
    last = time;
    if (!reducedMotion) {
      animated.forEach((object, index) => {
        object.scale.setScalar(1 + Math.sin(time * .0011 + index) * .045);
      });
      linkObjects.forEach((object, index) => {
        if (!(object instanceof THREE.Group)) return;
        object.children.forEach(child => {
          const curve = child.userData.curve as THREE.CatmullRomCurve3;
          const phase = (time * .00014 + child.userData.phase + index * .01) % 1;
          child.position.copy(curve.getPoint(phase));
        });
      });
    }
    controls.update(delta);
    renderer.render(scene, camera);
  };
  const resize = () => {
    const rect = stage.getBoundingClientRect();
    renderer.setSize(Math.max(1, rect.width), Math.max(1, rect.height), false);
    camera.aspect = Math.max(1, rect.width) / Math.max(1, rect.height);
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  resize();
  animate(performance.now());
  if (!pendingTextures && !readyCalled) {
    readyCalled = true;
    onReady();
  }
  return {
    focus(id: string) {
      if (id === "overview") {
        controls.target.set(1, 2, 0);
        camera.position.set(39, 29, 58);
        return;
      }
      const node = NODES.find(item => item.id === id);
      const target = node?.focus || node?.position;
      if (!target) return;
      controls.target.set(...target);
      camera.position.set(target[0] + 15, target[1] + 8, target[2] + 21);
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      renderer.dispose();
      scene.traverse(object => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose?.();
        const material = mesh.material;
        if (material) (Array.isArray(material) ? material : [material]).forEach(item => item.dispose());
      });
      renderer.domElement.remove();
    },
  };
}

function App() {
  const stage = useRef<HTMLDivElement>(null);
  const atlas = useRef<ReturnType<typeof createAtlas> | null>(null);
  const [selected, setSelected] = useState("overview");
  const [ready, setReady] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const selectedRegion = NODES.find(node => node.id === selected);
  const selectedLinks = selectedRegion
    ? LINKS
      .filter(link => link.from === selectedRegion.id || link.to === selectedRegion.id)
      .map(link => {
        const otherId = link.from === selectedRegion.id ? link.to : link.from;
        const other = NODES.find(node => node.id === otherId);
        return `${other?.label || otherId} · ${link.label}`;
      })
    : [];

  useEffect(() => {
    if (!stage.current) return;
    atlas.current = createAtlas(stage.current, selected, reducedMotion, () => setReady(true));
    return () => atlas.current?.dispose();
  }, [reducedMotion]);

  const focus = (id: string) => {
    setSelected(id);
    atlas.current?.focus(id);
  };

  return <main className="atlas-app" data-ready={ready}>
    <div className="atlas-stage" ref={stage} />
    <div className="atlas-vignette" />
    <header className="atlas-header">
      <div className="atlas-title">
        <div className="atlas-mark"><Layers3 size={19} /></div>
        <div><h1>幻想乡 · 宏观空间图册</h1><p>把世界的上下、远近与深度，放进同一个可旋转的空间</p></div>
      </div>
      <div className="atlas-header-status"><span className="atlas-status-dot" /> {ready ? "素材已载入" : "正在载入空间图册"}</div>
    </header>
    <aside className="atlas-legend">
      <div className="atlas-eyebrow"><Sparkles size={14} /> 一张世界的纵向骨架</div>
      <h2>从地表到天界<br /><em>从地表到最深处</em></h2>
      <p>这里一块只代表一个区域。区域里面的房屋、道路、瀑布等，属于该区域的内部场景，不会在这张宏观图上各自占一块。</p>
      <div className="atlas-metrics"><div><b>{NODES.length}</b><span>区域块</span></div><div><b>{LINKS.length}</b><span>跨区域连接</span></div><div><b>4</b><span>空间层</span></div></div>
    </aside>
    <nav className="atlas-controls" aria-label="空间焦点">
      <div className="atlas-control-heading"><Orbit size={15} /> 观察世界</div>
      <button className={selected === "overview" ? "active" : ""} onClick={() => focus("overview")}><span className="atlas-swatch overview" />世界总览</button>
      <button className={selected === "youkai_mountain" ? "active" : ""} onClick={() => focus("youkai_mountain")}><span className="atlas-swatch mountain" />妖怪之山区域</button>
      <button className={selected === "heaven" ? "active" : ""} onClick={() => focus("heaven")}><span className="atlas-swatch sky" />天界区域</button>
      <button className={selected === "hell" ? "active" : ""} onClick={() => focus("hell")}><span className="atlas-swatch underground" />灼热地狱区域</button>
      <button className={selected === "afterlife" ? "active" : ""} onClick={() => focus("afterlife")}><span className="atlas-swatch afterlife" />彼岸区域</button>
      <div className="atlas-control-foot"><Route size={14} /> 拖动旋转 · 滚轮缩放</div>
    </nav>
    <aside className="atlas-inspector" aria-live="polite">
      {selectedRegion ? <>
        <div className="atlas-inspector-kicker">当前选中的是一个区域</div>
        <h3>{selectedRegion.label}</h3>
        <p className="atlas-inspector-subtitle">{selectedRegion.subtitle}</p>
        <div className="atlas-inspector-section">
          <span>内部场景</span>
          <div className="atlas-scene-list">
            {selectedRegion.scenes.map(scene => <span key={scene}>{scene}</span>)}
          </div>
        </div>
        <div className="atlas-inspector-section">
          <span>宏观连接</span>
          <div className="atlas-link-list">
            {selectedLinks.map(link => <span key={link}>{link}</span>)}
          </div>
        </div>
        <div className="atlas-inspector-note">这些场景仍由区域内部的场景图和全景图承载，不会被拆成宏观地图上的独立方块。</div>
      </> : <>
        <div className="atlas-inspector-kicker">当前查看世界总览</div>
        <h3>区域层，不是场景层</h3>
        <p>这张图回答的是“区域之间在世界中处于什么高度、深度和方向”。点击一个区域后，右下角会显示它包含的内部场景。</p>
        <div className="atlas-inspector-note">例如：妖怪之山只有一个区域块；大瀑布是妖怪之山内部的场景。</div>
      </>}
    </aside>
    <div className="atlas-bottom">
      <button onClick={() => focus("overview")}><Focus size={16} /> 回到总览</button>
      <button aria-pressed={!reducedMotion} onClick={() => setReducedMotion(value => !value)}><Sparkles size={16} /> {reducedMotion ? "静止动画" : "空间微动"}</button>
      <span>独立实验 · 不调用AI · 不修改正式存档</span>
    </div>
  </main>;
}

createRoot(document.getElementById("root")!).render(<App />);
