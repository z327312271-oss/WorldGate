import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { COLORS, connectedRegions, occupied, validPosition, type Draft, type Region, type Tool } from "./model";

const STEP = 2.8, HEIGHT = 1.55, SIZE = 2.35;
type State = { draft: Draft; selected: string; tool: Tool; color: number; level: number; reveal: boolean };
type Callbacks = {
  select: (id: string) => void;
  add: (x: number, z: number, level: number) => void;
  move: (id: string, position: Pick<Region, "x" | "z" | "level">) => void;
  link: (a: string, b: string) => void;
  error: (text: string) => void;
  ready: () => void;
};
type TileView = {
  group: THREE.Group; body: THREE.Mesh; cap: THREE.Mesh; relief: THREE.Group;
  image: THREE.Mesh; label: HTMLButtonElement; target: THREE.Vector3; region: Region;
};
type BridgeView = { group: THREE.Group; parts: THREE.Mesh[]; material: THREE.MeshStandardMaterial; a: string; b: string };

export function createSandbox(stage: HTMLElement, initial: State, callbacks: Callbacks) {
  let state = initial, disposed = false, raf = 0, previousTime = 0, fitRequested = true;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#e4ecec");
  scene.fog = new THREE.Fog("#e4ecec", 38, 88);
  const camera = new THREE.PerspectiveCamera(38, 1, .1, 160);
  camera.position.set(12, 15, 18);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.domElement.setAttribute("aria-label", "三维沙盘画布");
  stage.append(renderer.domElement);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = .12;
  controls.minDistance = 8;
  controls.maxDistance = 70;
  controls.minPolarAngle = .15;
  controls.maxPolarAngle = Math.PI * .47;
  controls.target.set(0, 1, 0);
  controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
  controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;

  scene.add(new THREE.HemisphereLight("#ffffff", "#6b7d79", 2.3));
  const sun = new THREE.DirectionalLight("#fff6e5", 3.2);
  sun.position.set(-8, 16, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -26;
  sun.shadow.camera.right = sun.shadow.camera.top = 26;
  sun.shadow.camera.far = 70;
  sun.shadow.normalBias = .025;
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshStandardMaterial({
    color: "#e4ecec", roughness: 1,
  }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -.5;
  floor.receiveShadow = true;
  scene.add(floor);
  const gridPoints: number[] = [];
  for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) {
    gridPoints.push(x * STEP - .07, -.486, z * STEP, x * STEP + .07, -.486, z * STEP,
      x * STEP, -.486, z * STEP - .07, x * STEP, -.486, z * STEP + .07);
  }
  const gridGeometry = new THREE.BufferGeometry();
  gridGeometry.setAttribute("position", new THREE.Float32BufferAttribute(gridPoints, 3));
  const grid = new THREE.LineSegments(gridGeometry, new THREE.LineBasicMaterial({
    color: "#b0bfbd", transparent: true, opacity: .58,
  }));
  scene.add(grid);
  const rounded = new RoundedBoxGeometry(SIZE, .55, SIZE, 4, .13);
  const capGeometry = new RoundedBoxGeometry(SIZE - .13, .12, SIZE - .13, 3, .055);
  const detailGeometry = new RoundedBoxGeometry(1, 1, 1, 3, .10);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const imageGeometry = new THREE.PlaneGeometry(SIZE - .27, SIZE - .27);
  const borderGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-1.21, 0, -1.21), new THREE.Vector3(1.21, 0, -1.21),
    new THREE.Vector3(1.21, 0, 1.21), new THREE.Vector3(-1.21, 0, 1.21),
  ]);
  const ring = new THREE.LineLoop(borderGeometry, new THREE.LineBasicMaterial({ color: "#32776d" }));
  scene.add(ring);
  const ghostMaterial = new THREE.MeshStandardMaterial({
    color: "#7ba99a", transparent: true, opacity: .35, roughness: .7, depthWrite: false,
  });
  const ghost = new THREE.Mesh(rounded, ghostMaterial);
  ghost.visible = false;
  scene.add(ghost);
  const lift = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 1.5, 0x397f75, .24, .15);
  let liftLength = 1.5;
  scene.add(lift);
  const overlay = document.createElement("div");
  overlay.className = "sandbox-anchors";
  stage.append(overlay);
  const heightButton = document.createElement("button");
  heightButton.className = "sandbox-height";
  heightButton.type = "button";
  heightButton.title = "拖动升降";
  heightButton.setAttribute("aria-label", "拖动升降");
  heightButton.dataset.lift = "true";
  heightButton.textContent = "\u2195";
  overlay.append(heightButton);
  const addButtons = [[1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]].map(([dx, dz], index) => {
    const button = document.createElement("button");
    button.type = "button"; button.className = "sandbox-slot"; button.textContent = "+";
    button.setAttribute("aria-label", index === 4 ? "添加上层区域" : `添加相邻区域 ${dx},${dz}`);
    button.title = index === 4 ? "添加上层区域" : "放下区域";
    button.addEventListener("pointerdown", event => event.stopPropagation());
    button.addEventListener("click", event => {
      event.stopPropagation();
      const region = state.draft.regions.find(item => item.id === state.selected);
      if (region) callbacks.add(region.x + dx, region.z + dz, region.level + (index === 4 ? 1 : 0));
    });
    overlay.append(button);
    return { button, dx, dz, upper: index === 4 };
  }).sort((a, b) => Number(b.upper) - Number(a.upper));
  const tiles = new Map<string, TileView>();
  let bridges: BridgeView[] = [], connectionStart: string | null = null;
  let tracing: { ids: Set<string>; start: number } | null = null;
  const textures: THREE.Texture[] = [];
  let textureReady = 0;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const loader = new THREE.TextureLoader();
  for (let i = 0; i < 3; i++) {
    textures[i] = loader.load(`/sandbox-samples/map-${i + 1}.webp`, () => {
      if (disposed) { textures[i].dispose(); return; }
      textureReady++;
      if (textureReady === 3) callbacks.ready();
      invalidate();
    }, undefined, () => !disposed && callbacks.error("示例地图载入失败，沙盘仍可继续摆放。"));
    textures[i].colorSpace = THREE.SRGBColorSpace;
    textures[i].anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  const raycaster = new THREE.Raycaster(), labelRaycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
  const pointers = new Set<number>();
  let multiTouch = false;
  let interaction: {
    kind: "move" | "lift" | "link" | "place";
    id: string; pointerId: number; x: number; y: number; moved: boolean;
    plane: THREE.Plane; start: THREE.Vector3 | null;
    original?: Region; candidate?: Pick<Region, "x" | "z" | "level">;
  } | null = null;

  function invalidate() {
    if (!disposed && !document.hidden && !raf) raf = requestAnimationFrame(frame);
  }
  function show(button: HTMLElement, position: THREE.Vector3, visible = true) {
    const p = position.clone().project(camera);
    button.hidden = !visible || p.z < -1 || p.z > 1 || Math.abs(p.x) > .95 || Math.abs(p.y) > .87;
    button.style.transform = `translate(-50%,-50%) translate(${(p.x + 1) * stage.clientWidth / 2}px,${(1 - p.y) * stage.clientHeight / 2}px)`;
  }
  function setRay(event: { clientX: number; clientY: number }) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    camera.updateMatrixWorld(); scene.updateMatrixWorld(true);
    raycaster.setFromCamera(pointer, camera);
  }
  function pick(event: { clientX: number; clientY: number }) {
    setRay(event);
    const hit = raycaster.intersectObjects([...tiles.values()].map(tile => tile.body), false)[0];
    return hit ? tiles.get(String(hit.object.userData.id)) : undefined;
  }
  function floorPoint(event: { clientX: number; clientY: number }, level = state.level) {
    setRay(event);
    return raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -level * HEIGHT), new THREE.Vector3());
  }
  function disposeTile(view: TileView) {
    view.label.remove(); scene.remove(view.group);
    view.group.traverse(object => {
      const material = (object as THREE.Mesh).material;
      if (material) (Array.isArray(material) ? material : [material]).forEach(item => item.dispose());
    });
  }
  function rebuild(next: State) {
    const old = state;
    state = next;
    if (old.tool !== state.tool) { cancel(); connectionStart = null; }
    for (const [id, view] of tiles) if (!state.draft.regions.some(item => item.id === id)) {
      disposeTile(view); tiles.delete(id);
    }
    for (const [index, region] of state.draft.regions.entries()) {
      let view = tiles.get(region.id);
      if (!view) {
        const group = new THREE.Group();
        const body = new THREE.Mesh(rounded, new THREE.MeshStandardMaterial({ color: "#edf2ec", roughness: .67 }));
        body.castShadow = body.receiveShadow = true; body.userData.id = region.id;
        group.add(body);
        const cap = new THREE.Mesh(capGeometry, new THREE.MeshStandardMaterial({ color: COLORS[region.color], roughness: .8 }));
        cap.position.y = .28; cap.receiveShadow = true; group.add(cap);
        const relief = new THREE.Group();
        const reliefMat = new THREE.MeshStandardMaterial({ color: "#edf2ec", roughness: .8, transparent: true });
        for (let j = 0; j < 2; j++) {
          const detail = new THREE.Mesh(detailGeometry, reliefMat);
          detail.scale.set(1.20 - j * .32, .11 + j * .025, .76 - j * .12);
          detail.position.set(j * .17 - .14, .4 + j * .12, j * .18 - .08);
          detail.rotation.y = (index % 2 ? -1 : 1) * .15;
          detail.castShadow = detail.receiveShadow = true;
          relief.add(detail);
        }
        group.add(relief);
        const image = new THREE.Mesh(imageGeometry, new THREE.MeshStandardMaterial({
          map: textures[region.color % 3], roughness: .85, transparent: true, opacity: 0, depthWrite: false,
        }));
        image.rotation.x = -Math.PI / 2; image.position.y = .346; image.receiveShadow = true; group.add(image);
        const label = document.createElement("button");
        label.className = "sandbox-region-name"; label.type = "button";
        label.addEventListener("pointerdown", event => event.stopPropagation());
        label.addEventListener("click", () => {
          if (state.tool === "connect") finishLink(region.id);
          else callbacks.select(region.id);
        });
        overlay.append(label);
        const target = new THREE.Vector3(region.x * STEP, region.level * HEIGHT, region.z * STEP);
        group.position.copy(target).add(new THREE.Vector3(0, reduceMotion.matches ? 0 : .8, 0));
        view = { group, body, cap, relief, image, label, target, region };
        tiles.set(region.id, view); scene.add(group);
      }
      view.region = region;
      view.target.set(region.x * STEP, region.level * HEIGHT, region.z * STEP);
      (view.cap.material as THREE.MeshStandardMaterial).color.set(COLORS[region.color]);
      (view.image.material as THREE.MeshStandardMaterial).map = textures[region.color % 3];
      view.label.textContent = region.name || `区域 ${index + 1}`;
      view.label.setAttribute("aria-label", `选择${region.name || `区域 ${index + 1}`}`);
      view.label.setAttribute("aria-pressed", String(region.id === state.selected));
    }
    if (old.draft.links !== next.draft.links || bridges.length !== next.draft.links.length) rebuildBridges();
    ghost.visible = false;
    invalidate();
  }
  function rebuildBridges() {
    for (const view of bridges) { scene.remove(view.group); view.material.dispose(); }
    bridges = state.draft.links.map(link => {
      const group = new THREE.Group();
      const material = new THREE.MeshStandardMaterial({ color: "#d9e1de", roughness: .63 });
      const parts = Array.from({ length: 12 }, () => {
        const part = new THREE.Mesh(box, material);
        part.castShadow = part.receiveShadow = true; group.add(part);
        return part;
      });
      scene.add(group);
      return { ...link, group, material, parts };
    });
  }
  function updateBridges(time: number) {
    bridges.forEach((view, index) => {
      const a = tiles.get(view.a)?.group.position, b = tiles.get(view.b)?.group.position;
      if (!a || !b) return;
      const delta = b.clone().sub(a).setY(0), length = delta.length();
      const vertical = length < .01;
      const unit = vertical ? new THREE.Vector3(1, 0, 0) : delta.clone().normalize();
      const start = a.clone().addScaledVector(unit, vertical ? 1.36 : .85);
      const end = b.clone().addScaledVector(unit, vertical ? 1.36 : -.85);
      start.y += .36; end.y += .36;
      const span = start.distanceTo(end);
      for (let i = 0; i < view.parts.length; i++) {
        const part = view.parts[i];
        if (vertical) {
          // A neutral vertical connector expresses reachability, not a generated staircase.
          const t = i / (view.parts.length - 1);
          part.position.copy(start).lerp(end, t);
          part.scale.set(.36, .055, .44);
          part.rotation.y = 0;
        } else {
          part.position.copy(start).lerp(end, (i + .5) / view.parts.length);
          part.scale.set(.43, .12, Math.max(.09, Math.hypot(end.x - start.x, end.z - start.z) / 12 + .025));
          part.rotation.y = Math.atan2(unit.x, unit.z);
          if (span < .1) part.visible = false;
          else part.visible = true;
        }
      }
      const active = tracing?.ids.has(view.a) && tracing.ids.has(view.b);
      const pulse = active && !reduceMotion.matches ? Math.max(0, Math.sin((time - tracing!.start) * .007 - index * .45)) : 0;
      view.material.emissive.set("#427d69");
      view.material.emissiveIntensity = pulse * .9;
      view.material.color.set(active ? "#8ebcb0" : "#d9e1de");
    });
  }
  function frame(time: number) {
    raf = 0;
    const dt = Math.min(.08, Math.max(.001, (time - previousTime) / 1000));
    previousTime = time;
    let moving = controls.update();
    if (fitRequested) { fitRequested = false; fit(); moving = true; }
    let reveals = 0;
    for (const [index, view] of [...tiles.values()].entries()) {
      const destination = view.target.clone();
      if (interaction?.id === view.region.id && (interaction.kind === "move" || interaction.kind === "lift")) destination.y += .12;
      const distance = view.group.position.distanceTo(destination);
      if (reduceMotion.matches || distance < .002) view.group.position.copy(destination);
      else { view.group.position.lerp(destination, 1 - Math.exp(-dt * 15)); moving = true; }
      const mat = view.image.material as THREE.MeshStandardMaterial;
      const targetOpacity = state.reveal && textureReady === 3 ? 1 : 0;
      const revealStarted = reduceMotion.matches || time - revealTime > index * 70;
      if (Math.abs(mat.opacity - targetOpacity) > .005 && (revealStarted || !state.reveal)) {
        mat.opacity = reduceMotion.matches ? targetOpacity : THREE.MathUtils.damp(mat.opacity, targetOpacity, 8, dt);
        moving = true;
      } else if (mat.opacity !== targetOpacity) {
        if (revealStarted || !state.reveal) mat.opacity = targetOpacity;
        else moving = true;
      }
      view.relief.visible = mat.opacity < .98;
      view.relief.scale.y = Math.max(.001, 1 - mat.opacity);
      view.relief.children.forEach(object => ((object as THREE.Mesh).material as THREE.MeshStandardMaterial).opacity = 1 - mat.opacity);
      if (mat.opacity > .98) reveals++;
      const reachable = tracing?.ids.has(view.region.id);
      (view.body.material as THREE.MeshStandardMaterial).color.set(reachable ? "#b5d9cb" : "#edf2ec");
    }
    updateBridges(time);
    scene.updateMatrixWorld(true);
    const selected = tiles.get(state.selected);
    const reserved = [...stage.parentElement!.querySelectorAll<HTMLElement>(
      ".sandbox-header,.sandbox-count,.sandbox-view,.sandbox-selection,.sandbox-tools,.sandbox-message",
    )].map(element => element.getBoundingClientRect());
    const placeAnchor = (button: HTMLElement, position: THREE.Vector3, visible = true) => {
      show(button, position, visible);
      if (button.hidden) return false;
      const rect = button.getBoundingClientRect();
      if (reserved.some(other => rect.left < other.right + 5 && rect.right > other.left - 5
        && rect.top < other.bottom + 5 && rect.bottom > other.top - 5)) {
        button.hidden = true;
        return false;
      }
      reserved.push(rect);
      return true;
    };
    const tileBodies = [...tiles.values()].map(view => view.body);
    const placeLabel = (view: TileView) => {
      const position = view.group.position.clone().add(new THREE.Vector3(0, .44, SIZE / 2 + .08));
      labelRaycaster.set(camera.position, position.clone().sub(camera.position).normalize());
      labelRaycaster.far = position.distanceTo(camera.position) - .03;
      placeAnchor(view.label, position, labelRaycaster.intersectObjects(tileBodies, false).length === 0);
    };
    if (selected) placeLabel(selected);
    ring.visible = Boolean(selected);
    heightButton.hidden = true; lift.visible = false;
    if (selected) {
      ring.position.copy(selected.group.position).add(new THREE.Vector3(0, .36, 0));
      ring.material.color.set(connectionStart ? "#bf786e" : "#32776d");
    }
    for (const slot of addButtons) {
      const region = selected?.region;
      if (!region) { slot.button.hidden = true; continue; }
      const candidate = { x: region.x + slot.dx, z: region.z + slot.dz, level: region.level + (slot.upper ? 1 : 0) };
      const position = new THREE.Vector3(candidate.x * STEP, candidate.level * HEIGHT + .34, candidate.z * STEP);
      placeAnchor(slot.button, position, state.tool === "build" && !interaction
        && validPosition(candidate) && !occupied(state.draft, candidate));
    }
    if (selected && state.tool === "build") {
      lift.position.copy(selected.group.position).add(new THREE.Vector3(.92, .38, -.92));
      // Extend the actual lift arrow until its handle clears the projected build slots.
      for (let length = interaction?.kind === "lift" ? liftLength : 1.5; length <= 8; length += .5) {
        if (placeAnchor(heightButton, lift.position.clone().add(new THREE.Vector3(0, length + .15, 0)))) {
          liftLength = length; lift.setLength(length, .24, .15); lift.visible = true; break;
        }
      }
    }
    for (const view of [...tiles.values()].sort((a, b) =>
      a.group.position.distanceToSquared(camera.position) - b.group.position.distanceToSquared(camera.position))) {
      if (view !== selected) placeLabel(view);
    }
    if (tracing && time - tracing.start < 2500 && !reduceMotion.matches) moving = true;
    else if (tracing) { tracing = null; moving = true; }
    renderer.render(scene, camera);
    if (import.meta.env.DEV) {
      const project = (point: THREE.Vector3) => {
        const p = point.clone().project(camera);
        return { x: (p.x + 1) * stage.clientWidth / 2, y: (1 - p.y) * stage.clientHeight / 2 };
      };
      renderer.domElement.dataset.regions = JSON.stringify([...tiles.values()].map(view =>
        ({ id: view.region.id, ...project(view.group.position.clone().add(new THREE.Vector3(0, .3, 0))) })));
      renderer.domElement.dataset.camera = JSON.stringify(camera.position.toArray());
      renderer.domElement.dataset.cells = JSON.stringify(Array.from({ length: 49 }, (_, i) => {
        const x = i % 7 - 3, z = Math.floor(i / 7) - 3;
        return { gridX: x, gridZ: z, ...project(new THREE.Vector3(x * STEP, state.level * HEIGHT + .3, z * STEP)) };
      }));
      renderer.domElement.dataset.revealed = String(reveals);
      renderer.domElement.dataset.textures = String(textureReady);
      renderer.domElement.dataset.settled = String(!moving);
    }
    if (moving) invalidate();
  }
  function resize() {
    const width = Math.max(1, stage.clientWidth), height = Math.max(1, stage.clientHeight);
    renderer.setSize(width, height);
    camera.aspect = width / height; camera.updateProjectionMatrix();
    if (!previousTime) fitRequested = true;
    invalidate();
  }
  function fit() {
    const bounds = new THREE.Box3();
    for (const view of tiles.values()) {
      bounds.expandByPoint(view.target.clone().add(new THREE.Vector3(-SIZE / 2, -.35, -SIZE / 2)));
      bounds.expandByPoint(view.target.clone().add(new THREE.Vector3(SIZE / 2, .8, SIZE / 2)));
    }
    if (bounds.isEmpty()) bounds.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(6, 3, 6));
    const center = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3());
    const radius = Math.max(3.5, size.length() / 2);
    const vfov = THREE.MathUtils.degToRad(camera.fov), hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const distance = Math.min(70, radius / Math.sin(Math.min(vfov, hfov) / 2) * 1.12);
    controls.target.copy(center);
    camera.position.copy(center).add(new THREE.Vector3(.7, 1.0, 1.2).normalize().multiplyScalar(distance));
    controls.update(); invalidate();
  }
  function finishLink(id: string) {
    if (connectionStart && connectionStart !== id) {
      callbacks.link(connectionStart, id); connectionStart = null;
    } else connectionStart = id;
    callbacks.select(id); invalidate();
  }
  function cancel() {
    if (interaction?.original) {
      const view = tiles.get(interaction.id), old = interaction.original;
      view?.target.set(old.x * STEP, old.level * HEIGHT, old.z * STEP);
    }
    interaction = null; ghost.visible = false; controls.enabled = true;
    stage.style.cursor = ""; invalidate();
  }
  function down(event: PointerEvent) {
    if (event.target instanceof Element && event.target.closest("button") && !event.target.closest("[data-lift]")) return;
    pointers.add(event.pointerId);
    if (pointers.size > 1) { cancel(); multiTouch = true; return; }
    if (event.button !== 0 || state.tool === "orbit" || event.shiftKey) return;
    const lifting = event.target instanceof Element && Boolean(event.target.closest("[data-lift]"));
    const view = lifting ? tiles.get(state.selected) : pick(event);
    if (view) {
      event.stopPropagation();
      controls.enabled = false;
      const plane = lifting
        ? new THREE.Plane().setFromNormalAndCoplanarPoint(camera.position.clone().sub(view.group.position).setY(0).normalize(), view.group.position)
        : new THREE.Plane(new THREE.Vector3(0, 1, 0), -view.region.level * HEIGHT);
      setRay(event);
      interaction = { kind: state.tool === "connect" ? "link" : lifting ? "lift" : "move",
        id: view.region.id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, moved: false,
        plane, start: raycaster.ray.intersectPlane(plane, new THREE.Vector3()), original: { ...view.region } };
      callbacks.select(view.region.id);
      stage.setPointerCapture(event.pointerId); stage.focus({ preventScroll: true });
      stage.style.cursor = lifting ? "ns-resize" : "grabbing"; invalidate();
    } else if (state.tool === "build") {
      interaction = { kind: "place", id: "", pointerId: event.pointerId, x: event.clientX, y: event.clientY,
        moved: false, plane: new THREE.Plane(), start: null };
    }
  }
  function move(event: PointerEvent) {
    if (multiTouch) return;
    if (interaction && event.pointerId === interaction.pointerId) {
      interaction.moved ||= Math.hypot(event.clientX - interaction.x, event.clientY - interaction.y) > 5;
      if (!interaction.moved || interaction.kind === "place") return;
      if (interaction.kind === "link") {
        const hit = pick(event);
        if (hit && hit.region.id !== interaction.id) {
          ring.position.copy(hit.group.position).add(new THREE.Vector3(0, .36, 0));
          ring.material.color.set("#bf786e"); renderer.render(scene, camera);
        }
        return;
      }
      setRay(event);
      const hit = raycaster.ray.intersectPlane(interaction.plane, new THREE.Vector3());
      if (!hit || !interaction.start || !interaction.original) return;
      const original = interaction.original, delta = hit.sub(interaction.start);
      const candidate = interaction.kind === "lift"
        ? { x: original.x, z: original.z, level: THREE.MathUtils.clamp(Math.round(original.level + delta.y / HEIGHT), 0, 4) }
        : { x: Math.round(original.x + delta.x / STEP), z: Math.round(original.z + delta.z / STEP), level: original.level };
      interaction.candidate = candidate;
      const valid = validPosition(candidate) && !occupied(state.draft, candidate, interaction.id);
      ghost.visible = true; ghost.position.set(candidate.x * STEP, candidate.level * HEIGHT, candidate.z * STEP);
      ghostMaterial.color.set(valid ? "#7ba99a" : "#d38f83");
      if (valid) tiles.get(interaction.id)?.target.set(candidate.x * STEP, candidate.level * HEIGHT, candidate.z * STEP);
      invalidate();
    } else if (state.tool === "build" && event.target === renderer.domElement) {
      const point = floorPoint(event);
      if (!point || pick(event)) { ghost.visible = false; invalidate(); return; }
      const candidate = { x: Math.round(point.x / STEP), z: Math.round(point.z / STEP), level: state.level };
      ghost.visible = validPosition(candidate) && !occupied(state.draft, candidate);
      ghost.position.set(candidate.x * STEP, candidate.level * HEIGHT, candidate.z * STEP);
      ghostMaterial.color.set(COLORS[state.color]);
      invalidate();
    }
  }
  function up(event: PointerEvent) {
    pointers.delete(event.pointerId);
    if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
    if (multiTouch) { if (!pointers.size) multiTouch = false; return; }
    const current = interaction;
    if (!current || current.pointerId !== event.pointerId) return;
    const target = current.kind === "link" ? pick(event)?.region.id : null;
    cancel();
    if (event.type !== "pointerup") return;
    if (current.kind === "link") {
      if (target && target !== current.id) { callbacks.link(current.id, target); connectionStart = null; }
      else if (!current.moved) finishLink(current.id);
    } else if (current.kind === "place" && !current.moved) {
      const point = floorPoint(event);
      if (point) callbacks.add(Math.round(point.x / STEP), Math.round(point.z / STEP), state.level);
    } else if (current.moved && current.candidate) callbacks.move(current.id, current.candidate);
  }
  function key(event: KeyboardEvent) {
    if (event.key === "Escape") { cancel(); connectionStart = null; event.stopPropagation(); }
    if (event.target === heightButton && ["ArrowUp", "ArrowDown"].includes(event.key)) {
      const region = state.draft.regions.find(item => item.id === state.selected);
      event.preventDefault();
      if (region) callbacks.move(region.id, { x: region.x, z: region.z,
        level: region.level + (event.key === "ArrowUp" ? 1 : -1) });
    }
  }
  function visibility() {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; cancel(); }
    else { previousTime = performance.now(); invalidate(); }
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(stage);
  controls.addEventListener("change", invalidate);
  stage.addEventListener("pointerdown", down, true);
  stage.addEventListener("pointermove", move);
  stage.addEventListener("pointerup", up);
  stage.addEventListener("pointercancel", up);
  stage.addEventListener("keydown", key);
  document.addEventListener("visibilitychange", visibility);
  let revealTime = 0;
  rebuild(initial); rebuildBridges(); resize();
  return {
    update(next: State) {
      if (next.reveal !== state.reveal) revealTime = performance.now();
      rebuild(next);
    },
    fit,
    trace() { tracing = { ids: connectedRegions(state.draft, state.selected), start: performance.now() }; invalidate(); },
    dispose() {
      disposed = true; cancelAnimationFrame(raf); resizeObserver.disconnect(); controls.dispose();
      stage.removeEventListener("pointerdown", down, true); stage.removeEventListener("pointermove", move);
      stage.removeEventListener("pointerup", up); stage.removeEventListener("pointercancel", up);
      stage.removeEventListener("keydown", key); document.removeEventListener("visibilitychange", visibility);
      overlay.remove();
      for (const view of tiles.values()) disposeTile(view);
      for (const view of bridges) view.material.dispose();
      [rounded, capGeometry, detailGeometry, box, imageGeometry, borderGeometry, gridGeometry, floor.geometry].forEach(item => item.dispose());
      [ghostMaterial, ring.material, grid.material, floor.material].forEach(item => item.dispose());
      lift.traverse(object => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose();
        if (mesh.material) (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(item => item.dispose());
      });
      textures.forEach(texture => texture.dispose()); renderer.dispose(); renderer.domElement.remove();
    },
  };
}
