import { displayProfile, displayRatio, nextPortraitFrame, sampleDisplayFrame } from "../lib/displayQuality";
import { dialogueCacheKey, parkPortrait, takePortrait } from "../lib/characterAnimation/idlePortrait";
import { useEffect, useRef, useState } from "react";
import { MessageCircle, Pause, Play, ScanFace } from "lucide-react";
import { ActorRenderer, type ActorCapabilities } from "../lib/characterAnimation/renderer";
import { advance, newMotion, type Pose } from "../lib/characterAnimation/motion";
import {
  composeTouchInteractionPose,
  createTouchEngineState,
  deriveCharacterZones,
  handleTouchPointerDown,
  handleTouchPointerMove,
  handleTouchPointerUp,
  triggerTouchGesture,
  type CharacterZones,
  type HeadBoxRegistration,
  type TouchAttitude,
  type TouchEventNotice,
  type TouchGesturePreset,
  type TouchZoneName,
} from "../lib/characterAnimation/touchInteractions";
import { validateAnimationReport, type CharacterAnimationBinding, type AnimationSettings } from "../lib/characterAnimationAssets";
import { readProjectAsset } from "../lib/creatorProjectAssets";

import { dialogueAnimationFrame, type DialogueAnimationRegistration } from "../lib/dialogueAnimationFrame";
export { dialogueAnimationFrame, dialogueAnimationCoverageBottom, type DialogueAnimationRegistration } from "../lib/dialogueAnimationFrame";

const ZONE_CURSORS: Record<TouchZoneName, string> = {
  crown: "grab",
  chin: "ns-resize",
  cheekLeft: "pointer",
  cheekRight: "pointer",
  eyes: "",
  face: "",
  none: "",
};

export type CharacterAnimationPlayerProps = {
  /** React uses this key for reconciliation; it is not read by the component. */
  key?: string | number | bigint;
  binding: CharacterAnimationBinding;
  onSettings?: (settings: AnimationSettings) => void;
  presentation?: "studio" | "dialogue" | "canvas";
  speaking?: boolean;
  onReady?: (registration: DialogueAnimationRegistration | null) => void;
  onError?: (error: Error) => void;
  sourceSize?: { width: number; height: number };
  /** Character relational attitude for touch branching (warm / shy / guarded). */
  attitude?: TouchAttitude;
  /** Optional active beat mood string mapped smoothly to live facial expression & blush. */
  liveMood?: string | null;
  /** Zero-rerender polling callback returning true while the player is composing a reply. */
  getListening?: () => boolean;
  /** Enable/disable tactile mouse interactions (default true). */
  touchEnabled?: boolean;
  /** Restrict tactile pointer interaction to headpat only (default true — avoids accidental pokes/startles). */
  headpatOnly?: boolean;
  /** Optional callback for subtle touch memory notices (zero extra API cost). */
  onTouchEvent?: (notice: TouchEventNotice) => void;
  /** Optional callback notifying loaded V5/V6 capabilities & head registration. */
  onCapabilities?: (capabilities: ActorCapabilities, registration: HeadBoxRegistration | null) => void;
  /** Optional programmatic one-shot gesture trigger (used by Touch Lab). */
  gestureTrigger?: { kind: TouchGesturePreset; side?: number; nonce: number } | null;
  /** Optional override for crop mode in studio/lab presentation. */
  cropOverride?: "full" | "face" | "head";
  /** Optional transparent canvas output even outside dialogue presentation. */
  transparentCanvas?: boolean;
  /** Optional background color hex for non-transparent presentation. */
  backgroundColor?: string;
  /** Optional callback receiving live projected screen ellipses for zone debug overlay. */
  onZoneOverlayFrame?: (overlay: {
    width: number;
    height: number;
    hoverZone: TouchZoneName;
    activeKind: string;
    blush: number;
    zones: Array<{ id: string; label: string; cx: number; cy: number; rx: number; ry: number; active: boolean }>;
  } | null) => void;
};

export function CharacterAnimationPlayer({
  binding,
  onSettings,
  presentation = "studio",
  speaking = false,
  onReady,
  onError,
  sourceSize,
  attitude = "warm",
  liveMood = null,
  getListening,
  touchEnabled = true,
  headpatOnly = true,
  onTouchEvent,
  onCapabilities,
  gestureTrigger = null,
  cropOverride,
  transparentCanvas,
  backgroundColor = "#edf1ef",
  onZoneOverlayFrame,
}: CharacterAnimationPlayerProps) {
  const dialogue = presentation === "dialogue";
  const canvasOnly = presentation === "canvas";
  const filesSignature = JSON.stringify(binding.files);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const portraitHost = useRef<HTMLSpanElement>(null);
  const touchStateRef = useRef(createTouchEngineState());
  const [status, setStatus] = useState("正在加载包内动画");
  const [error, setError] = useState("");
  const [talking, setTalking] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [crop, setCrop] = useState<"full" | "face">("full");
  const [emotion, setEmotion] = useState(0);
  const [capabilities, setCapabilities] = useState<ActorCapabilities | null>(null);
  const [registration, setRegistration] = useState<DialogueAnimationRegistration | null>(null);
  const [settings, setSettings] = useState(binding.settings);

  const live = useRef({
    settings,
    talking: dialogue ? speaking : talking,
    playing,
    crop: cropOverride ?? crop,
    emotion,
    attitude,
    liveMood,
    getListening,
    touchEnabled,
    headpatOnly,
    backgroundColor,
    onReady,
    onError,
    onTouchEvent,
    onCapabilities,
    onZoneOverlayFrame,
  });
  live.current = {
    settings,
    // Disable synthetic lip-flapping in dialogue & canvas showcase (no audio lip-sync).
    talking: dialogue || canvasOnly ? false : talking,
    playing,
    crop: cropOverride ?? crop,
    emotion,
    attitude,
    liveMood,
    getListening,
    touchEnabled,
    headpatOnly,
    backgroundColor,
    onReady,
    onError,
    onTouchEvent,
    onCapabilities,
    onZoneOverlayFrame,
  };

  useEffect(() => { setSettings(binding.settings); }, [binding.settings]);

  useEffect(() => {
    if (!gestureTrigger) return;
    triggerTouchGesture(
      touchStateRef.current,
      gestureTrigger.kind,
      live.current.attitude,
      gestureTrigger.side ?? 1,
      live.current.onTouchEvent,
    );
  }, [gestureTrigger?.nonce]);

  useEffect(() => {
    const controller = new AbortController();
    let actor: ActorRenderer | undefined, frame = 0, previous = 0;
    const motion = newMotion();
    const touchState = createTouchEngineState();
    touchStateRef.current = touchState;
    let zones: CharacterZones = deriveCharacterZones(null);
    let lastPose: Pose = { ...motion.pose };
    let target: [number, number] = [0, 0];
    let activePointerId: number | null = null;
    let suppressNextClickUntil = 0;
    let lastMoveStamp = performance.now();

    const key = dialogue && transparentCanvas !== false ? dialogueCacheKey(binding.report, filesSignature) : "";
    const saved = dialogue ? takePortrait(key) : undefined;
    let registrationForReuse: HeadBoxRegistration | undefined;
    let due = 0;
    if (dialogue) {
      const surface = saved?.actor.canvas ?? document.createElement("canvas");
      surface.dataset.testid = "dialogue-animation";
      surface.setAttribute("aria-label", "动态人物");
      Object.assign(surface.style, { display: "block", width: "100%", height: "100%", pointerEvents: "none" });
      portraitHost.current!.appendChild(surface);
      canvas.current = surface;
    }
    const element = canvas.current!;
    // In dialogue mode, the outer portrait wrapper owns pointer-events-auto without oversized canvas bleed.
    const hitSurface: HTMLElement = (dialogue ? portraitHost.current?.parentElement?.parentElement : element) || element;
    let appliedCursor = "";

    const setHoverCursor = (next: string) => {
      if (appliedCursor === next) return;
      appliedCursor = next;
      if (hitSurface) hitSurface.style.cursor = next;
    };

    const resolveSourcePoint = (event: PointerEvent): [number, number] | null => {
      if (!actor || !canvas.current) return null;
      const r = canvas.current.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      const localX = event.clientX - r.left;
      const localY = event.clientY - r.top;
      if (localX < 0 || localX > r.width || localY < 0 || localY > r.height) return null;
      return actor.sourcePoint([localX, localY], r.width, r.height, live.current.crop, lastPose);
    };

    const pointerMove = (event: PointerEvent) => {
      const targetElement = dialogue ? portraitHost.current?.parentElement : canvas.current;
      const r = targetElement?.getBoundingClientRect();
      if (r && r.width && r.height) {
        target = [
          Math.max(-1, Math.min(1, (event.clientX - r.left - r.width / 2) / (r.width / 2))),
          Math.max(-1, Math.min(1, (event.clientY - r.top - r.height / 2) / (r.height / 2))),
        ];
      }
      if (!live.current.touchEnabled || !actor) return;
      const nowMs = performance.now();
      const dt = Math.min(0.06, Math.max(0.004, (nowMs - lastMoveStamp) / 1000));
      lastMoveStamp = nowMs;
      const srcPt = resolveSourcePoint(event);
      handleTouchPointerMove(
        touchState,
        srcPt,
        zones,
        live.current.attitude,
        dt,
        live.current.onTouchEvent,
        { headpatOnly: live.current.headpatOnly },
      );
      if (touchState.dragMode === "headpat") {
        setHoverCursor("grabbing");
      } else if (touchState.dragMode === "chinLift") {
        setHoverCursor("ns-resize");
      } else {
        setHoverCursor(ZONE_CURSORS[touchState.hoverZone] || "");
      }
    };

    const pointerDown = (event: PointerEvent) => {
      if (!live.current.touchEnabled || !actor || event.button !== 0) return;
      const srcPt = resolveSourcePoint(event);
      if (!srcPt) return;
      const res = handleTouchPointerDown(touchState, srcPt, zones, live.current.attitude, {
        headpatOnly: live.current.headpatOnly,
      });
      if (!res.captured) return;
      activePointerId = event.pointerId;
      event.stopPropagation();
      if (res.zone === "crown" || res.zone === "chin") {
        event.preventDefault();
        setHoverCursor(res.zone === "crown" ? "grabbing" : "ns-resize");
      }
    };

    const pointerFinish = (event: PointerEvent) => {
      if (activePointerId === null || event.pointerId !== activePointerId) return;
      activePointerId = null;
      const srcPt = resolveSourcePoint(event);
      const { consumedClick } = handleTouchPointerUp(
        touchState,
        srcPt,
        zones,
        live.current.attitude,
        live.current.onTouchEvent,
        { headpatOnly: live.current.headpatOnly },
      );
      if (consumedClick) {
        suppressNextClickUntil = performance.now() + 320;
      }
      setHoverCursor(ZONE_CURSORS[touchState.hoverZone] || "");
    };

    const suppressClick = (event: MouseEvent) => {
      if (performance.now() <= suppressNextClickUntil) {
        event.stopPropagation();
        event.preventDefault();
      }
    };

    const neutral = () => {
      target = [0, 0];
      if (activePointerId !== null) {
        activePointerId = null;
        handleTouchPointerUp(touchState, null, zones, live.current.attitude, live.current.onTouchEvent);
      }
      setHoverCursor("");
    };

    const tick = (time: number) => {
      frame = 0;
      if (controller.signal.aborted || document.hidden || !actor || !canvas.current) return;
      try {
        if (dialogue) {
          sampleDisplayFrame(time);
          if (time + 0.5 < due) { frame = requestAnimationFrame(tick); return; }
          due = nextPortraitFrame(time, due, displayProfile().fps);
          const ratio = displayRatio(1.5);
          if (actor.renderer.getPixelRatio() !== ratio) actor.renderer.setPixelRatio(ratio);
        }
        const options = live.current;
        const el = canvas.current;
        const dt = previous ? (time - previous) / 1000 : 0;
        previous = time;
        if (options.playing) {
          advance(motion, dt, target, {
            ...options.settings,
            talking: options.talking,
            emotion: dialogue ? 0 : options.emotion,
          });
        }
        const effectiveMood = dialogue || canvasOnly
          ? options.liveMood
          : options.emotion > 0
            ? ["", "开心", "大笑", "惊讶", "害羞", "委屈", "嫌弃", "生气"][options.emotion] || null
            : options.liveMood;
        const composed = options.touchEnabled
          ? composeTouchInteractionPose(motion.pose, touchState, {
              dt: options.playing ? dt : 0,
              attitude: options.attitude,
              liveMood: effectiveMood,
              listening: Boolean(options.getListening?.()),
              speaking: options.talking,
              headpatOnly: options.headpatOnly,
              onNotice: options.onTouchEvent,
            })
          : { pose: motion.pose, blushStrength: 0, activeKind: "idle" as const };
        lastPose = composed.pose;
        if (composed.blushStrength > 0.004) {
          actor.setBlush(composed.blushStrength, zones.blush);
        } else {
          actor.clearBlush();
        }
        actor.render(composed.pose, el.clientWidth, el.clientHeight, options.crop, options.backgroundColor);
        el.dataset.pose = JSON.stringify(composed.pose);
        el.dataset.touchKind = composed.activeKind;
        el.dataset.blush = composed.blushStrength.toFixed(2);
        if (options.onZoneOverlayFrame && el.clientWidth > 0 && el.clientHeight > 0) {
          const w = el.clientWidth;
          const h = el.clientHeight;
          const projectEllipse = (id: string, label: string, z: { x: number; y: number; rx: number; ry: number }) => {
            const center = actor!.screenPoint([z.x, z.y], w, h, options.crop, composed.pose);
            const right = actor!.screenPoint([z.x + z.rx, z.y], w, h, options.crop, composed.pose);
            const bottom = actor!.screenPoint([z.x, z.y + z.ry], w, h, options.crop, composed.pose);
            return {
              id,
              label,
              cx: center[0],
              cy: center[1],
              rx: Math.max(8, Math.hypot(right[0] - center[0], right[1] - center[1])),
              ry: Math.max(8, Math.hypot(bottom[0] - center[0], bottom[1] - center[1])),
              active: touchState.hoverZone === id,
            };
          };
          options.onZoneOverlayFrame({
            width: w,
            height: h,
            hoverZone: touchState.hoverZone,
            activeKind: composed.activeKind,
            blush: composed.blushStrength,
            zones: options.headpatOnly
              ? [projectEllipse("crown", "头顶·摸头区", zones.crown)]
              : [
                  projectEllipse("crown", "头顶·摸头", zones.crown),
                  projectEllipse("eyes", "眉眼·凝视/惊吓", zones.eyes),
                  projectEllipse("cheekLeft", "左颊·戳脸", zones.cheekLeft),
                  projectEllipse("cheekRight", "右颊·戳脸", zones.cheekRight),
                  projectEllipse("chin", "下巴·轻托", zones.chin),
                ],
          });
        }
        frame = requestAnimationFrame(tick);
      } catch (reason) {
        fail(reason);
      }
    };
    const visibility = () => {
      cancelAnimationFrame(frame); frame = 0; previous = 0; due = 0; neutral();
      if (!document.hidden && actor && !controller.signal.aborted) frame = requestAnimationFrame(tick);
    };
    const fail = (reason: unknown) => {
      if (controller.signal.aborted) return;
      const failure = reason instanceof Error ? reason : new Error(String(reason));
      controller.abort(); cancelAnimationFrame(frame); actor?.dispose(); actor = undefined;
      setError(failure.message); setStatus("加载失败"); live.current.onError?.(failure);
    };
    const contextLost = (event: Event) => { event.preventDefault(); fail(new Error("人物动画图形上下文已丢失")); };

    element.addEventListener("webglcontextlost", contextLost);
    hitSurface.addEventListener("pointerdown", pointerDown);
    hitSurface.addEventListener("click", suppressClick, true);
    window.addEventListener("pointermove", pointerMove);
    window.addEventListener("pointerup", pointerFinish);
    window.addEventListener("pointercancel", pointerFinish);
    window.addEventListener("blur", neutral);
    document.addEventListener("visibilitychange", visibility);
    setStatus("正在加载包内动画"); setError(""); setRegistration(null); setCapabilities(null);

    void (async () => {
      if (saved) {
        actor = saved.actor;
        registrationForReuse = saved.registration;
      } else {
        const report = JSON.parse(new TextDecoder().decode((await readProjectAsset(binding.report)).bytes));
        if (controller.signal.aborted) return;
        validateAnimationReport(report);
        registrationForReuse = report.registration;
        actor = await ActorRenderer.load(element, "", report, controller.signal, name => {
          const url = binding.files[name];
          if (url) return url;
          if (name === report.backdrop && typeof binding.report === "string" && binding.report.includes("/")) {
            return binding.report.replace(/[^/]+$/, name);
          }
          throw new Error(`动画资源缺失：${name}`);
        }, { transparent: transparentCanvas ?? dialogue });
        if (controller.signal.aborted) { actor.dispose(); return; }
      }
      if (dialogue) actor.renderer.setPixelRatio(displayRatio(1.5));
      const r = registrationForReuse;
      const validRegistration = r && Number.isFinite(r.scale) && r.scale > 0 &&
        Number.isFinite(r.translateX) && Number.isFinite(r.translateY) ? r as DialogueAnimationRegistration : null;
      if (validRegistration) setRegistration(validRegistration);
      zones = deriveCharacterZones(r || null);
      setCapabilities(actor.capabilities);
      live.current.onCapabilities?.(actor.capabilities, r || null);
      actor.render(motion.pose, canvas.current!.clientWidth, canvas.current!.clientHeight, live.current.crop, live.current.backgroundColor);
      setStatus("已就绪");
      live.current.onReady?.(validRegistration);
      visibility();
    })().catch(fail);
    return () => {
      controller.abort(); cancelAnimationFrame(frame);
      element.removeEventListener("webglcontextlost", contextLost);
      if (dialogue) {
        element.remove();
        if (actor) parkPortrait({ key, actor, registration: registrationForReuse });
      } else actor?.dispose();
      setHoverCursor("");
      hitSurface.removeEventListener("pointerdown", pointerDown);
      hitSurface.removeEventListener("click", suppressClick, true);
      window.removeEventListener("pointermove", pointerMove);
      window.removeEventListener("pointerup", pointerFinish);
      window.removeEventListener("pointercancel", pointerFinish);
      window.removeEventListener("blur", neutral);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [binding.report, filesSignature, dialogue, transparentCanvas]);

  const change = (next: AnimationSettings) => { setSettings(next); onSettings?.(next); };
  if (dialogue) {
    // Undo only the saved input framing in CSS; V5/V6 motion and operators stay unchanged.
    const frame = dialogueAnimationFrame(registration, sourceSize);
    return <span ref={portraitHost} style={{ display: "block", pointerEvents: "none", ...frame }} />;
  }
  if (canvasOnly) {
    return (
      <div className="relative h-full w-full select-none">
        <canvas
          ref={canvas}
          aria-label="动态人物"
          data-testid="touch-lab-canvas"
          style={{ display: "block", width: "100%", height: "100%" }}
        />
        {error && (
          <p role="alert" className="absolute bottom-3 left-3 rounded bg-red-950/90 px-3 py-1.5 text-xs text-red-200">
            {error}
          </p>
        )}
      </div>
    );
  }
  return <div className="portable-animation-player" data-testid="portable-animation-player">
    <div className="portable-animation-controls">
      <button title={playing ? "暂停" : "播放"} aria-label={playing ? "暂停" : "播放"} onClick={() => setPlaying(!playing)}>
        {playing ? <Pause size={18} /> : <Play size={18} />}
      </button>
      <button title="说话" aria-label="说话" aria-pressed={talking} onClick={() => setTalking(!talking)}><MessageCircle size={18} /></button>
      <button title="面部近景" aria-label="面部近景" aria-pressed={crop === "face"} onClick={() => setCrop(crop === "full" ? "face" : "full")}><ScanFace size={18} /></button>
      <select aria-label="表情" value={emotion} onChange={e => setEmotion(Number(e.target.value))}>
        <option value={0}>平静</option>
        <option value={1}>开心</option>
        {capabilities?.v6 ? (
          <>
            <option value={2}>大笑</option>
            <option value={3}>惊讶</option>
            <option value={4}>害羞</option>
            <option value={5}>委屈</option>
            <option value={6}>嫌弃</option>
            <option value={7}>生气</option>
          </>
        ) : (
          <option value={2}>惊讶</option>
        )}
      </select>
      <span role="status">{status}</span>
    </div>
    <canvas ref={canvas} aria-label="动态人物" />
    <div className="portable-animation-settings">
      <label>
        头部摆动
        <select
          aria-label="头部摆动模式"
          value={!settings.head || settings.headStrength <= 0.01 ? "face-only" : settings.headStrength <= 0.45 ? "gentle" : "normal"}
          onChange={e => {
            const mode = e.target.value;
            if (mode === "face-only") change({ ...settings, head: false, headStrength: 0 });
            else if (mode === "gentle") change({ ...settings, head: true, headStrength: 0.35 });
            else change({ ...settings, head: true, headStrength: 1 });
          }}
        >
          <option value="normal">正常（全幅度）</option>
          <option value="gentle">轻柔（防背后大道具甩动）</option>
          <option value="face-only">仅面部表情与眼神</option>
        </select>
      </label>
      {([["eyeStrength", "眼睛"], ["headStrength", "头身"], ["mouthStrength", "嘴型"]] as const).map(([key, label]) =>
        <label key={key}>{label}<input type="range" aria-label={`${label}幅度`} min={0} max={1} step={.01} value={settings[key]}
          onChange={e => change({ ...settings, [key]: Number(e.target.value) })} /><output>{Math.round(settings[key] * 100)}%</output></label>)}
      {([["eyes", "视线跟随"], ["head", "头身跟随"], ["blink", "自动眨眼"], ["breath", "呼吸"]] as const).map(([key, label]) =>
        <label key={key}><input type="checkbox" checked={settings[key]} onChange={e => change({ ...settings, [key]: e.target.checked })} />{label}</label>)}
    </div>
    {error && <p role="alert" className="animation-error">{error}</p>}
  </div>;
}
