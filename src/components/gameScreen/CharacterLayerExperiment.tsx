// Extracted from ../GameScreen.tsx without behavior changes.
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import * as THREE from "three";
import { Eye, EyeOff, LocateFixed, RefreshCcw, UserRound, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { PanoramaPosition, PanoramaProjection, PanoramaViewState } from "../PanoramaViewer";
import { normalizeYaw, degreesToRadians, radiansToDegrees, roundTo, shortestYawDelta, clampPitch, screenPointToWorld, projectPanoramaPosition } from "./panoramaGeometry";
import { CharacterLayerDraft, CharacterSceneLighting, defaultCharacterLayerDraft, characterLayerPoses, ThreeCharacterRuntime, updateThreeCharacterRuntime } from "./characterLayer";

export function CharacterLayerExperiment({
  layer,
  onChange,
  panelOpen,
  setPanelOpen,
  projection,
  viewState,
  viewportElement,
  lighting,
}: {
  layer: CharacterLayerDraft;
  onChange: (patch: Partial<CharacterLayerDraft>) => void;
  panelOpen: boolean;
  setPanelOpen: Dispatch<SetStateAction<boolean>>;
  projection: PanoramaProjection | null;
  viewState: PanoramaViewState;
  viewportElement: HTMLDivElement | null;
  lighting: CharacterSceneLighting;
}) {
  const dragRef = useRef<{
    pointerId: number;
    startWorld: PanoramaPosition;
    originYaw: number;
    originPitch: number;
  } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const runtimeRef = useRef<ThreeCharacterRuntime | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const viewportWidth =
    viewportSize.width ||
    viewportElement?.clientWidth ||
    (typeof window !== "undefined" ? window.innerWidth : 960);
  const viewportHeight =
    viewportSize.height ||
    viewportElement?.clientHeight ||
    (typeof window !== "undefined" ? window.innerHeight : 540);
  const horizontalFov = viewState.horizontalFov || Math.PI * 0.62;
  const verticalFov =
    viewState.verticalFov || horizontalFov * (viewportHeight / Math.max(1, viewportWidth));
  const projected =
    projection?.project({ yaw: layer.yaw, pitch: layer.pitch }) ||
    projectPanoramaPosition(
      { yaw: layer.yaw, pitch: layer.pitch },
      viewState,
      viewportWidth,
      viewportHeight,
    );
  const angularHeight = 2 * Math.atan(layer.height / Math.max(0.8, layer.distance * 2));
  const characterHeightPx = Math.min(
    viewportHeight * 1.18,
    Math.max(150, (angularHeight / Math.max(0.42, verticalFov)) * viewportHeight * 1.08),
  );
  const hitWidthPx = Math.max(90, characterHeightPx * 0.48);
  const shouldRenderCharacter = layer.visible && projected.visible;
  const activePose =
    characterLayerPoses.find((pose) => pose.id === layer.poseId) || characterLayerPoses[0];
  const runtimeViewRef = useRef({ layer, viewState, viewportWidth, viewportHeight, lighting });

  useEffect(() => {
    const element = viewportElement;
    if (!element) return;

    const updateSize = () => {
      setViewportSize({
        width: Math.max(1, Math.round(element.clientWidth)),
        height: Math.max(1, Math.round(element.clientHeight)),
      });
    };
    updateSize();

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateSize);
    observer.observe(element);
    return () => observer.disconnect();
  }, [viewportElement]);

  useEffect(() => {
    runtimeViewRef.current = { layer, viewState, viewportWidth, viewportHeight, lighting };
  }, [layer, lighting, viewState, viewportHeight, viewportWidth]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!shouldRenderCharacter || !canvas) return;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 100);
    const edgeMaterial = new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      alphaTest: 0.02,
      toneMapped: false,
    });
    const edge = new THREE.Mesh(new THREE.BufferGeometry(), edgeMaterial);
    edge.frustumCulled = false;
    scene.add(edge);

    const characterMaterial = new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      alphaTest: 0.035,
      toneMapped: false,
    });
    const character = new THREE.Mesh(new THREE.BufferGeometry(), characterMaterial);
    character.frustumCulled = false;
    scene.add(character);

    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(1, 48),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    scene.add(shadow);

    const runtime: ThreeCharacterRuntime = {
      renderer,
      scene,
      camera,
      character,
      shadow,
      edge,
      aspect: 0.48,
      texture: null,
    };
    runtimeRef.current = runtime;

    updateThreeCharacterRuntime(
      runtime,
      layer,
      viewState,
      viewportWidth,
      viewportHeight,
      lighting,
    );

    return () => {
      runtimeRef.current = null;
      runtime.texture?.dispose();
      runtime.edge.geometry.dispose();
      runtime.edge.material.dispose();
      runtime.character.geometry.dispose();
      runtime.character.material.dispose();
      runtime.shadow.geometry.dispose();
      runtime.shadow.material.dispose();
      runtime.renderer.dispose();
    };
  }, [shouldRenderCharacter]);

  useEffect(() => {
    const runtime = runtimeRef.current;
    if (!runtime || !shouldRenderCharacter) return;

    let cancelled = false;
    const loader = new THREE.TextureLoader();
    loader.load(
      activePose.src,
      (texture) => {
        if (cancelled) {
          texture.dispose();
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = runtime.renderer.capabilities.getMaxAnisotropy();
        const image = texture.image as { width?: number; height?: number };
        runtime.aspect =
          image?.width && image?.height ? Math.max(0.25, image.width / image.height) : 0.48;
        runtime.texture?.dispose();
        runtime.texture = texture;
        runtime.edge.material.map = texture;
        runtime.edge.material.needsUpdate = true;
        runtime.character.material.map = texture;
        runtime.character.material.needsUpdate = true;
        const latest = runtimeViewRef.current;
        updateThreeCharacterRuntime(
          runtime,
          latest.layer,
          latest.viewState,
          latest.viewportWidth,
          latest.viewportHeight,
          latest.lighting,
        );
      },
      undefined,
      (error) => console.warn("Character layer texture failed:", error),
    );

    return () => {
      cancelled = true;
    };
  }, [activePose.src, shouldRenderCharacter]);

  useEffect(() => {
    const runtime = runtimeRef.current;
    if (!runtime || !shouldRenderCharacter) return;
    runtime.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    updateThreeCharacterRuntime(runtime, layer, viewState, viewportWidth, viewportHeight, lighting);
  }, [layer, lighting, shouldRenderCharacter, viewState, viewportHeight, viewportWidth]);

  const pointToWorld = (clientX: number, clientY: number) => {
    const bounds = viewportElement?.getBoundingClientRect();
    if (!bounds) return null;
    const point = {
      x: Math.min(bounds.width, Math.max(0, clientX - bounds.left)),
      y: Math.min(bounds.height, Math.max(0, clientY - bounds.top)),
    };
    return (
      projection?.screenToWorld(point) ||
      screenPointToWorld(point.x, point.y, bounds.width, bounds.height, viewState)
    );
  };

  const placeAtCurrentView = () => {
    onChange({
      visible: true,
      yaw: normalizeYaw(viewState.yaw),
      pitch: clampPitch(viewState.pitch - verticalFov * 0.31),
    });
  };

  return (
    <>
      <AnimatePresence>
        {shouldRenderCharacter && (
          <motion.div
            className="absolute inset-0 z-[24] pointer-events-none overflow-hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            aria-hidden="true"
          >
            <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
            <div
              className="absolute select-none pointer-events-auto cursor-grab active:cursor-grabbing"
              style={{
                left: `${projected.x}px`,
                top: `${projected.y}px`,
                width: `${hitWidthPx}px`,
                height: `${characterHeightPx}px`,
                transform: "translate(-50%, -100%)",
              }}
              onPointerDown={(event) => {
                const startWorld = pointToWorld(event.clientX, event.clientY);
                if (!startWorld) return;
                event.stopPropagation();
                event.currentTarget.setPointerCapture(event.pointerId);
                dragRef.current = {
                  pointerId: event.pointerId,
                  startWorld,
                  originYaw: layer.yaw,
                  originPitch: layer.pitch,
                };
              }}
              onPointerMove={(event) => {
                const drag = dragRef.current;
                if (!drag || drag.pointerId !== event.pointerId) return;
                const nextWorld = pointToWorld(event.clientX, event.clientY);
                if (!nextWorld) return;
                event.stopPropagation();
                const deltaYaw = shortestYawDelta(drag.startWorld.yaw, nextWorld.yaw);
                const deltaPitch = nextWorld.pitch - drag.startWorld.pitch;
                onChange({
                  yaw: normalizeYaw(drag.originYaw + deltaYaw),
                  pitch: clampPitch(drag.originPitch + deltaPitch),
                });
              }}
              onPointerUp={(event) => {
                if (dragRef.current?.pointerId === event.pointerId) {
                  event.stopPropagation();
                  dragRef.current = null;
                }
              }}
              onPointerCancel={(event) => {
                if (dragRef.current?.pointerId === event.pointerId) {
                  dragRef.current = null;
                }
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {panelOpen && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className="absolute left-4 top-[154px] z-[42] w-[min(280px,calc(100%-2rem))] rounded-xl border border-cyan-200/20 bg-[#061014]/82 p-3 text-white shadow-[0_18px_45px_rgba(0,0,0,0.48)] backdrop-blur-md"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-2 border-b border-white/10 pb-2">
              <div className="flex min-w-0 items-center gap-2">
                <UserRound className="h-4 w-4 shrink-0 text-cyan-100/85" />
                <span className="truncate text-[11px] font-semibold tracking-[0.16em] text-cyan-50/88">
                  人物层实验
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  title={layer.visible ? "隐藏人物" : "显示人物"}
                  onClick={() => onChange({ visible: !layer.visible })}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${
                    layer.visible
                      ? "border-cyan-100/30 bg-cyan-400/14 text-cyan-50"
                      : "border-white/10 bg-black/25 text-white/45 hover:text-white"
                  }`}
                >
                  {layer.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  title="关闭面板"
                  onClick={() => setPanelOpen(false)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-black/25 text-white/52 transition-colors hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="grid grid-cols-[42px_1fr] items-start gap-2 text-[10px] text-white/62">
                <span className="pt-1.5">姿势</span>
                <div className="grid min-w-0 grid-cols-5 gap-1">
                  {characterLayerPoses.map((pose) => {
                    const selected = pose.id === activePose.id;
                    return (
                      <button
                        key={pose.id}
                        type="button"
                        title={`切换立绘：${pose.label}`}
                        onClick={() => onChange({ poseId: pose.id })}
                        className={`min-w-0 rounded-md border px-1.5 py-1 text-[10px] transition-colors ${
                          selected
                            ? "border-cyan-100/34 bg-cyan-300/16 text-cyan-50"
                            : "border-white/10 bg-black/20 text-white/52 hover:text-white"
                        }`}
                      >
                        {pose.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <label className="grid grid-cols-[42px_1fr_42px] items-center gap-2 text-[10px] text-white/62">
                <span>方向</span>
                <input
                  type="range"
                  min={0}
                  max={360}
                  value={Math.round(radiansToDegrees(normalizeYaw(layer.yaw)))}
                  onChange={(event) =>
                    onChange({ yaw: normalizeYaw(degreesToRadians(Number(event.target.value))) })
                  }
                  className="h-1.5 min-w-0 accent-cyan-200"
                />
                <span className="text-right font-mono text-white/42">
                  {Math.round(radiansToDegrees(normalizeYaw(layer.yaw)))}°
                </span>
              </label>
              <label className="grid grid-cols-[42px_1fr_42px] items-center gap-2 text-[10px] text-white/62">
                <span>脚点</span>
                <input
                  type="range"
                  min={-70}
                  max={35}
                  value={Math.round(radiansToDegrees(layer.pitch))}
                  onChange={(event) =>
                    onChange({ pitch: clampPitch(degreesToRadians(Number(event.target.value))) })
                  }
                  className="h-1.5 min-w-0 accent-cyan-200"
                />
                <span className="text-right font-mono text-white/42">
                  {Math.round(radiansToDegrees(layer.pitch))}°
                </span>
              </label>
              <label className="grid grid-cols-[42px_1fr_42px] items-center gap-2 text-[10px] text-white/62">
                <span>距离</span>
                <input
                  type="range"
                  min={1.2}
                  max={8}
                  step={0.1}
                  value={layer.distance}
                  onChange={(event) => onChange({ distance: roundTo(Number(event.target.value), 1) })}
                  className="h-1.5 min-w-0 accent-cyan-200"
                />
                <span className="text-right font-mono text-white/42">
                  {layer.distance.toFixed(1)}
                </span>
              </label>
              <label className="grid grid-cols-[42px_1fr_42px] items-center gap-2 text-[10px] text-white/62">
                <span>身高</span>
                <input
                  type="range"
                  min={1.2}
                  max={2.2}
                  step={0.05}
                  value={layer.height}
                  onChange={(event) => onChange({ height: roundTo(Number(event.target.value), 2) })}
                  className="h-1.5 min-w-0 accent-cyan-200"
                />
                <span className="text-right font-mono text-white/42">
                  {layer.height.toFixed(2)}
                </span>
              </label>
              <label className="grid grid-cols-[42px_1fr_42px] items-center gap-2 text-[10px] text-white/62">
                <span>融入</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={layer.blend}
                  onChange={(event) => onChange({ blend: Number(event.target.value) })}
                  className="h-1.5 min-w-0 accent-cyan-200"
                />
                <span className="text-right font-mono text-white/42">{layer.blend}</span>
              </label>
              <label className="grid grid-cols-[42px_1fr_42px] items-center gap-2 text-[10px] text-white/62">
                <span>影子</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={layer.shadow}
                  onChange={(event) => onChange({ shadow: Number(event.target.value) })}
                  className="h-1.5 min-w-0 accent-cyan-200"
                />
                <span className="text-right font-mono text-white/42">{layer.shadow}</span>
              </label>
              <div className="grid grid-cols-[42px_1fr] items-center gap-2 text-[10px] text-white/44">
                <span>环境</span>
                <span className="truncate">
                  {lighting.warmth > 0.08 ? "偏暖" : lighting.warmth < -0.08 ? "偏冷" : "中性"} /
                  亮度 {Math.round(lighting.brightness * 100)} /
                  地面 {Math.round(lighting.floorBrightness * 100)}
                </span>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-white/10 pt-2">
              <button
                type="button"
                onClick={placeAtCurrentView}
                className="inline-flex items-center gap-1.5 rounded-full border border-cyan-100/18 bg-cyan-400/10 px-2.5 py-1 text-[10px] text-cyan-50/78 transition-colors hover:text-cyan-50"
              >
                <LocateFixed className="h-3 w-3" />
                放到眼前
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...defaultCharacterLayerDraft,
                    visible: true,
                    yaw: normalizeYaw(viewState.yaw),
                    pitch: clampPitch(viewState.pitch - verticalFov * 0.31),
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/22 px-2.5 py-1 text-[10px] text-white/58 transition-colors hover:text-white"
              >
                <RefreshCcw className="h-3 w-3" />
                复位
              </button>
              <button
                type="button"
                onClick={() => onChange({ visible: false })}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/22 px-2.5 py-1 text-[10px] text-white/58 transition-colors hover:text-white"
              >
                <EyeOff className="h-3 w-3" />
                隐藏
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
