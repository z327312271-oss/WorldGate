import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { ArrowLeft, Box, Rotate3D } from "lucide-react";

const BOX_TEXTURE_URL =
  "/generated-images/breach_object_cutout_1783091319289_f758245caa141ee0.png";

function disposeObject(object: THREE.Object3D) {
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    mesh.geometry?.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (!material) continue;
      const texture = (material as THREE.MeshStandardMaterial).map;
      texture?.dispose();
      material.dispose();
    }
  });
}

export function HingedBoxExperiment() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const openRef = useRef(false);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    openRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x07090a, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x07090a, 7, 14);
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 30);
    const world = new THREE.Group();
    world.rotation.y = -0.35;
    scene.add(world);

    scene.add(new THREE.HemisphereLight(0xc9d9df, 0x17130d, 1.8));
    const keyLight = new THREE.DirectionalLight(0xf2d8a1, 2.4);
    keyLight.position.set(4, 6, 5);
    keyLight.castShadow = true;
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x8fb7bf, 1.4);
    rimLight.position.set(-4, 2, -3);
    scene.add(rimLight);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(6, 64),
      new THREE.MeshStandardMaterial({ color: 0x0c0e0e, roughness: 1, metalness: 0 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.45;
    floor.receiveShadow = true;
    world.add(floor);

    const shellMaterial = new THREE.MeshStandardMaterial({
      color: 0x3e5059,
      metalness: 0.72,
      roughness: 0.68,
    });
    const trimMaterial = new THREE.MeshStandardMaterial({
      color: 0x182126,
      metalness: 0.86,
      roughness: 0.42,
    });
    const interiorMaterial = new THREE.MeshStandardMaterial({
      color: 0x151718,
      metalness: 0.48,
      roughness: 0.78,
    });

    const back = new THREE.Mesh(new THREE.BoxGeometry(3.36, 4.36, 0.38), shellMaterial);
    back.position.z = -0.12;
    back.castShadow = true;
    back.receiveShadow = true;
    world.add(back);

    const interior = new THREE.Mesh(
      new THREE.BoxGeometry(2.58, 2.45, 0.14),
      interiorMaterial,
    );
    interior.position.set(-0.02, 0.05, 0.22);
    interior.castShadow = true;
    world.add(interior);

    const orangeLight = new THREE.PointLight(0xff8b2d, 2.4, 3.2, 2);
    orangeLight.position.set(0.72, 0.12, 0.56);
    world.add(orangeLight);
    const indicator = new THREE.Mesh(
      new THREE.SphereGeometry(0.115, 20, 14),
      new THREE.MeshStandardMaterial({
        color: 0xff6d18,
        emissive: 0xff3d00,
        emissiveIntensity: 3,
        roughness: 0.3,
      }),
    );
    indicator.position.copy(orangeLight.position);
    world.add(indicator);

    const switchMaterial = new THREE.MeshStandardMaterial({
      color: 0x4a4540,
      metalness: 0.65,
      roughness: 0.52,
    });
    for (let index = 0; index < 4; index += 1) {
      const switchBlock = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.55, 0.18), switchMaterial);
      switchBlock.position.set(-0.82 + index * 0.42, 0.22, 0.36);
      switchBlock.castShadow = true;
      world.add(switchBlock);
    }

    const railGeometry = new THREE.BoxGeometry(0.16, 4.18, 0.2);
    const topRailGeometry = new THREE.BoxGeometry(3.18, 0.16, 0.2);
    for (const x of [-1.51, 1.51]) {
      const rail = new THREE.Mesh(railGeometry, trimMaterial);
      rail.position.set(x, 0, 0.26);
      world.add(rail);
    }
    for (const y of [-2.01, 2.01]) {
      const rail = new THREE.Mesh(topRailGeometry, trimMaterial);
      rail.position.set(0, y, 0.26);
      world.add(rail);
    }

    const hinge = new THREE.Group();
    hinge.position.set(1.36, 0, 0.38);
    world.add(hinge);
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(2.72, 3.78, 0.2),
      new THREE.MeshStandardMaterial({ color: 0x46545a, metalness: 0.78, roughness: 0.62 }),
    );
    door.position.x = -1.36;
    door.castShadow = true;
    door.receiveShadow = true;
    hinge.add(door);

    const doorTextureMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.2,
      roughness: 0.64,
    });
    const doorFace = new THREE.Mesh(new THREE.PlaneGeometry(2.48, 3.48), doorTextureMaterial);
    doorFace.position.set(-1.36, 0, 0.112);
    hinge.add(doorFace);

    const textureLoader = new THREE.TextureLoader();
    textureLoader.load(
      BOX_TEXTURE_URL,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.ClampToEdgeWrapping;
        texture.wrapT = THREE.ClampToEdgeWrapping;
        texture.repeat.set(0.72, 0.74);
        texture.offset.set(0.14, 0.14);
        texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
        doorTextureMaterial.map = texture;
        doorTextureMaterial.needsUpdate = true;
      },
      undefined,
      () => console.warn("Hinged box texture failed to load."),
    );

    const hingeMaterial = new THREE.MeshStandardMaterial({
      color: 0x111819,
      metalness: 0.95,
      roughness: 0.35,
    });
    for (const y of [-1.2, 0, 1.2]) {
      const hingePin = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.48, 20), hingeMaterial);
      hingePin.position.set(1.38, y, 0.43);
      hingePin.castShadow = true;
      world.add(hingePin);
    }

    const bolts = new THREE.Group();
    for (const x of [-1.4, 1.4]) {
      for (const y of [-1.85, 1.85]) {
        const bolt = new THREE.Mesh(
          new THREE.CylinderGeometry(0.1, 0.1, 0.07, 16),
          trimMaterial,
        );
        bolt.rotation.x = Math.PI / 2;
        bolt.position.set(x, y, 0.4);
        bolts.add(bolt);
      }
    }
    world.add(bolts);

    const orbit = { yaw: 0.24, pitch: 0.12, distance: 7.1 };
    const pointer = { active: false, x: 0, y: 0, moved: false };
    let frameId = 0;

    const resize = () => {
      const bounds = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.round(bounds.width));
      const height = Math.max(1, Math.round(bounds.height));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const updateCamera = () => {
      const horizontal = Math.cos(orbit.pitch) * orbit.distance;
      camera.position.set(
        Math.sin(orbit.yaw) * horizontal,
        Math.sin(orbit.pitch) * orbit.distance + 0.1,
        Math.cos(orbit.yaw) * horizontal,
      );
      camera.lookAt(0, -0.05, 0.1);
    };
    const onPointerDown = (event: PointerEvent) => {
      pointer.active = true;
      pointer.moved = false;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      canvas.setPointerCapture(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!pointer.active) return;
      const dx = event.clientX - pointer.x;
      const dy = event.clientY - pointer.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) pointer.moved = true;
      orbit.yaw -= dx * 0.008;
      orbit.pitch = Math.max(-0.6, Math.min(0.62, orbit.pitch - dy * 0.006));
      pointer.x = event.clientX;
      pointer.y = event.clientY;
    };
    const onPointerUp = (event: PointerEvent) => {
      pointer.active = false;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      orbit.distance = Math.max(4.8, Math.min(10.5, orbit.distance + event.deltaY * 0.006));
    };
    const render = () => {
      const targetAngle = openRef.current ? -1.42 : 0;
      hinge.rotation.y += (targetAngle - hinge.rotation.y) * 0.12;
      updateCamera();
      renderer.render(scene, camera);
      frameId = requestAnimationFrame(render);
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    resize();
    render();

    return () => {
      cancelAnimationFrame(frameId);
      observer.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      disposeObject(world);
      renderer.dispose();
    };
  }, []);

  return (
    <main className="min-h-screen bg-[#07090a] px-4 py-4 text-[#f0eee7] sm:px-8 sm:py-8">
      <section className="mx-auto grid min-h-[calc(100vh-2rem)] max-w-6xl grid-rows-[auto_1fr] overflow-hidden border border-white/12 bg-[#111514] shadow-[0_28px_90px_rgba(0,0,0,0.52)] sm:min-h-[calc(100vh-4rem)] sm:grid-cols-[minmax(0,1fr)_260px] sm:grid-rows-1">
        <div className="relative min-h-[520px] bg-[radial-gradient(circle_at_48%_38%,#263239_0%,#111618_44%,#07090a_100%)]">
          <canvas ref={canvasRef} className="h-full min-h-[520px] w-full touch-none cursor-grab active:cursor-grabbing" />
          <button
            type="button"
            onClick={() => {
              window.location.href = window.location.pathname;
            }}
            className="absolute left-4 top-4 grid size-10 place-items-center border border-white/14 bg-black/35 text-white/80 transition hover:border-[#d6bd82]/60 hover:text-[#f7d995]"
            aria-label="返回游戏"
            title="返回游戏"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="pointer-events-none absolute bottom-5 left-5 border-l border-[#d6bd82]/70 pl-3">
            <p className="font-serif text-lg">封锁回路机箱</p>
            <p className="mt-1 text-[11px] tracking-[0.16em] text-white/45">P-4162 / HINGED CONTAINER</p>
          </div>
        </div>

        <aside className="flex border-t border-white/10 bg-[#101311] sm:border-l sm:border-t-0">
          <div className="flex w-full flex-col justify-between p-5 sm:p-6">
            <div>
              <div className="flex items-center gap-2 text-[#d6bd82]">
                <Box size={17} />
                <span className="text-xs tracking-[0.18em]">EXPERIMENT</span>
              </div>
              <h1 className="mt-4 font-serif text-2xl">铰链容器</h1>
              <p className="mt-3 text-sm leading-6 text-white/58">
                {isOpen ? "内部回路已暴露。" : "外壳处于闭合状态。"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen((current) => !current)}
              className="mt-8 flex w-full items-center justify-between border border-[#d6bd82]/48 bg-[#d6bd82]/10 px-4 py-3 text-left text-sm text-[#f4e7bd] transition hover:border-[#f2d793] hover:bg-[#d6bd82]/18"
            >
              <span>{isOpen ? "合上外盖" : "打开外盖"}</span>
              <Rotate3D size={18} />
            </button>
          </div>
        </aside>
      </section>
    </main>
  );
}
