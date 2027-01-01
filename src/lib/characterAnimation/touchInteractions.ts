import { clamp, type Pose } from "./motion";
import type { Point } from "./picking";
import type { FaceBlush } from "./renderer";

export type HeadBoxRegistration = {
  headBox?: { x: number; y: number; width: number; height: number };
  scale: number;
  translateX: number;
  translateY: number;
};

export type TouchZoneName = "crown" | "eyes" | "cheekLeft" | "cheekRight" | "chin" | "face" | "none";

export type TouchAttitude = "warm" | "shy" | "guarded";

export type TouchInteractionKind =
  | "idle"
  | "headpat"
  | "poke"
  | "pout"
  | "gaze"
  | "startle"
  | "dizzy"
  | "chinLift"
  | "wink"
  | "curiousTilt";

export type TouchGesturePreset =
  | "headpat"
  | "poke"
  | "pout"
  | "gaze"
  | "startle"
  | "dizzy"
  | "chinLift"
  | "wink"
  | "curiousTilt";

export type TouchEventNotice = {
  kind: Exclude<TouchInteractionKind, "idle">;
  summary: string;
  label: string;
  attitude: TouchAttitude;
  timestamp: number;
};

export type EllipseZone = { x: number; y: number; rx: number; ry: number };

export type CharacterZones = {
  headBounds: { x: number; y: number; width: number; height: number };
  crown: EllipseZone;
  eyes: EllipseZone;
  cheekLeft: EllipseZone;
  cheekRight: EllipseZone;
  chin: EllipseZone;
  face: EllipseZone;
  blush: FaceBlush;
};

export const EMOTION_INDEX = {
  neutral: 0,
  happy: 1,
  laugh: 2,
  surprised: 3,
  shy: 4,
  sad: 5,
  unimpressed: 6,
  angry: 7,
} as const;

/**
 * Derive universal anatomy hit-zones and GPU cheek blush ellipses automatically
 * from THA3's normalized 1536×1536 head registration — zero per-character manual calibration.
 */
export function deriveCharacterZones(registration?: HeadBoxRegistration | null): CharacterZones {
  let bx = 618;
  let by = 222;
  let bw = 300;
  let bh = 348;
  if (
    registration?.headBox &&
    [
      registration.headBox.x,
      registration.headBox.y,
      registration.headBox.width,
      registration.headBox.height,
      registration.scale,
      registration.translateX,
      registration.translateY,
    ].every(Number.isFinite) &&
    registration.scale > 0 &&
    registration.headBox.width > 0 &&
    registration.headBox.height > 0
  ) {
    bx = (registration.headBox.x * registration.scale + registration.translateX) * 3;
    by = (registration.headBox.y * registration.scale + registration.translateY) * 3;
    bw = registration.headBox.width * registration.scale * 3;
    bh = registration.headBox.height * registration.scale * 3;
  }

  return {
    headBounds: { x: bx, y: by, width: bw, height: bh },
    // Crown extends slightly above skull hairline to feel natural when patting hair / hats.
    crown: { x: bx + bw * 0.5, y: by + bh * 0.16, rx: bw * 0.52, ry: bh * 0.34 },
    eyes: { x: bx + bw * 0.5, y: by + bh * 0.53, rx: bw * 0.36, ry: bh * 0.15 },
    cheekLeft: { x: bx + bw * 0.25, y: by + bh * 0.69, rx: bw * 0.21, ry: bh * 0.16 },
    cheekRight: { x: bx + bw * 0.75, y: by + bh * 0.69, rx: bw * 0.21, ry: bh * 0.16 },
    chin: { x: bx + bw * 0.5, y: by + bh * 0.94, rx: bw * 0.26, ry: bh * 0.15 },
    face: { x: bx + bw * 0.5, y: by + bh * 0.62, rx: bw * 0.42, ry: bh * 0.29 },
    blush: {
      left: [bx + bw * 0.31, by + bh * 0.64, bw * 0.115, bh * 0.056],
      right: [bx + bw * 0.69, by + bh * 0.64, bw * 0.115, bh * 0.056],
    },
  };
}

export function inEllipse(point: Point | null | undefined, ellipse: EllipseZone): boolean {
  if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) return false;
  if (ellipse.rx <= 0 || ellipse.ry <= 0) return false;
  const dx = (point[0] - ellipse.x) / ellipse.rx;
  const dy = (point[1] - ellipse.y) / ellipse.ry;
  return dx * dx + dy * dy <= 1;
}

export function hitTestZone(point: Point | null, zones: CharacterZones): TouchZoneName {
  if (!point) return "none";
  // Priority order avoids overlap ambiguity: crown > chin > cheeks > eyes > general face.
  if (inEllipse(point, zones.crown)) return "crown";
  if (inEllipse(point, zones.chin)) return "chin";
  if (inEllipse(point, zones.cheekLeft)) return "cheekLeft";
  if (inEllipse(point, zones.cheekRight)) return "cheekRight";
  if (inEllipse(point, zones.eyes)) return "eyes";
  if (inEllipse(point, zones.face)) return "face";
  return "none";
}

export function resolveMoodEmotionTarget(liveMood?: string | null): {
  emotion: number;
  blushBase: number;
  happyEyesBase: number;
  pitchOffset: number;
} {
  const text = String(liveMood || "").trim().toLowerCase();
  if (!text) return { emotion: EMOTION_INDEX.neutral, blushBase: 0, happyEyesBase: 0, pitchOffset: 0 };
  if (/(大笑|眯眼笑|哈哈|欢笑|捧腹|乐不可支|喜笑颜开|laugh)/.test(text)) {
    return { emotion: EMOTION_INDEX.laugh, blushBase: 0.24, happyEyesBase: 0, pitchOffset: -0.04 };
  }
  if (/(害羞|脸红|羞涩|羞赧|不好意思|腼腆|shy|blush)/.test(text)) {
    return { emotion: EMOTION_INDEX.shy, blushBase: 0.58, happyEyesBase: 0, pitchOffset: 0.12 };
  }
  if (/(委屈|悲伤|难过|低落|忧郁|担忧|失落|哭|sad|worried|troubled)/.test(text)) {
    return { emotion: EMOTION_INDEX.sad, blushBase: 0.06, happyEyesBase: 0, pitchOffset: 0.16 };
  }
  if (/(开心|高兴|微笑|愉快|欣喜|兴奋|得意|温柔|笑|happy|cheerful|smile)/.test(text)) {
    // Keep eyes 100% sharp open (happy lower eyelids + open smile live inside EMOTIONS[1])
    return { emotion: EMOTION_INDEX.happy, blushBase: 0.16, happyEyesBase: 0, pitchOffset: -0.02 };
  }
  if (/(惊讶|吃惊|惊愕|震惊|意外|慌张|惊|surprised|shocked)/.test(text)) {
    return { emotion: EMOTION_INDEX.surprised, blushBase: 0, happyEyesBase: 0, pitchOffset: -0.1 };
  }
  if (/(嫌弃|无语|无奈|白眼|冷淡|敷衍|轻蔑|吐槽|半月眼|annoyed|unimpressed)/.test(text)) {
    return { emotion: EMOTION_INDEX.unimpressed, blushBase: 0, happyEyesBase: 0, pitchOffset: 0.04 };
  }
  if (/(生气|愤怒|发火|恼怒|怒|严肃|angry|furious)/.test(text)) {
    return { emotion: EMOTION_INDEX.angry, blushBase: 0.1, happyEyesBase: 0, pitchOffset: 0.08 };
  }
  return { emotion: EMOTION_INDEX.neutral, blushBase: 0, happyEyesBase: 0, pitchOffset: 0 };
}

export function resolveCharacterTouchAttitude(params: {
  moodState?: string | null;
  relationshipValue?: number | null;
  relationship?: string | null;
}): TouchAttitude {
  const mood = String(params.moodState || "").toLowerCase();
  if (mood === "angry" || mood === "annoyed") return "guarded";
  if (mood === "cheerful") return "warm";
  const relText = String(params.relationship || "");
  if (/(恋人|挚友|亲密|信赖|熟稔|好友|同伴|伴侣)/.test(relText)) return "warm";
  if (/(敌对|戒备|警惕|冷淡|讨厌|反感)/.test(relText)) return "guarded";
  if (typeof params.relationshipValue === "number" && Number.isFinite(params.relationshipValue)) {
    if (params.relationshipValue >= 45) return "warm";
    if (params.relationshipValue <= -15) return "guarded";
  }
  return "shy";
}

type Spring = { value: number; velocity: number };

function stepSpring(s: Spring, target: number, stiffness: number, damping: number, dt: number): number {
  const force = (target - s.value) * stiffness;
  const accel = force - s.velocity * damping;
  s.velocity += accel * dt;
  s.value += s.velocity * dt;
  if (Math.abs(target - s.value) < 1e-4 && Math.abs(s.velocity) < 1e-4) {
    s.value = target;
    s.velocity = 0;
  }
  return s.value;
}

const smoothstep = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};

export type TouchEngineState = {
  now: number;
  hoverZone: TouchZoneName;
  activeKind: TouchInteractionKind;

  // Headpat spring & stroke state
  patHeld: boolean;
  patStartedAt: number;
  patDuration: number;
  patComfort: number;
  patRoughness: number;
  patAfterglowUntil: number;
  patNotified: boolean;
  patDepth: Spring;
  patSway: Spring;
  patTilt: Spring;
  patStrokeTarget: number;
  patHappyEyes: number;

  // Chin lift state
  chinHeld: boolean;
  chinStartY: number;
  chinLiftTarget: number;
  chinLiftSpring: Spring;
  chinAfterglowUntil: number;
  chinNotified: boolean;

  // Poke / Pout state
  pokeStartedAt: number;
  pokeSide: number;
  pokeCountWindow: number[];
  poutUntil: number;
  poutSide: number;
  recoilYaw: Spring;
  recoilTilt: Spring;
  recoilPitch: Spring;

  // Gaze dwell state
  gazeAnchor: Point | null;
  gazeDwell: number;
  gazeArmed: boolean;
  gazeStartedAt: number;
  gazeUntil: number;
  gazeSide: number;

  // Startle & Dizzy (eye swipe / wave) state
  lastPointerSource: Point | null;
  lastPointerTime: number;
  startleStartedAt: number;
  startleUntil: number;
  startleSide: number;
  waveReversals: number[];
  lastWaveDir: number;
  dizzyStartedAt: number;
  dizzyUntil: number;

  // Expressive one-shot presets (wink / curious tilt)
  winkStartedAt: number;
  winkUntil: number;
  winkSide: number;
  curiousStartedAt: number;
  curiousUntil: number;
  curiousSide: number;

  // Global warmth / blush & smooth emotion transition
  blush: number;
  emotionFrom: number;
  emotionTo: number;
  emotionMix: number;

  // Event notice throttle
  lastNoticeTime: number;
  lastNotice: TouchEventNotice | null;

  // Pointer drag tracking
  dragMode: "none" | "headpat" | "chinLift";
  pointerDownAt: number;
  pointerDownSource: Point | null;
  pointerMovedPx: number;
};

export function createTouchEngineState(): TouchEngineState {
  return {
    now: 0,
    hoverZone: "none",
    activeKind: "idle",

    patHeld: false,
    patStartedAt: -10,
    patDuration: 0,
    patComfort: 0,
    patRoughness: 0,
    patAfterglowUntil: -10,
    patNotified: false,
    patDepth: { value: 0, velocity: 0 },
    patSway: { value: 0, velocity: 0 },
    patTilt: { value: 0, velocity: 0 },
    patStrokeTarget: 0,
    patHappyEyes: 0,

    chinHeld: false,
    chinStartY: 0,
    chinLiftTarget: 0,
    chinLiftSpring: { value: 0, velocity: 0 },
    chinAfterglowUntil: -10,
    chinNotified: false,

    pokeStartedAt: -10,
    pokeSide: 1,
    pokeCountWindow: [],
    poutUntil: -10,
    poutSide: 1,
    recoilYaw: { value: 0, velocity: 0 },
    recoilTilt: { value: 0, velocity: 0 },
    recoilPitch: { value: 0, velocity: 0 },

    gazeAnchor: null,
    gazeDwell: 0,
    gazeArmed: true,
    gazeStartedAt: -10,
    gazeUntil: -10,
    gazeSide: 1,

    lastPointerSource: null,
    lastPointerTime: 0,
    startleStartedAt: -10,
    startleUntil: -10,
    startleSide: 1,
    waveReversals: [],
    lastWaveDir: 0,
    dizzyStartedAt: -10,
    dizzyUntil: -10,

    winkStartedAt: -10,
    winkUntil: -10,
    winkSide: 1,
    curiousStartedAt: -10,
    curiousUntil: -10,
    curiousSide: 1,

    blush: 0,
    emotionFrom: 0,
    emotionTo: 0,
    emotionMix: 0,

    lastNoticeTime: -10,
    lastNotice: null,

    dragMode: "none",
    pointerDownAt: 0,
    pointerDownSource: null,
    pointerMovedPx: 0,
  };
}

function emitNotice(
  state: TouchEngineState,
  kind: Exclude<TouchInteractionKind, "idle">,
  attitude: TouchAttitude,
  onNotice?: (notice: TouchEventNotice) => void,
) {
  const minGap = kind === "headpat" ? 0.18 : 1.1;
  if (state.now - state.lastNoticeTime < minGap && state.lastNotice?.kind === kind) return;
  const descriptions: Record<Exclude<TouchInteractionKind, "idle">, { label: string; summary: string }> = {
    headpat: {
      label: attitude === "guarded" ? "躲开了摸头" : attitude === "shy" ? "被摸头有些害羞" : "舒服地享受摸头",
      summary:
        attitude === "guarded"
          ? "玩家刚才伸手想摸你的头，你有点不快地偏头躲开了"
          : attitude === "shy"
            ? "玩家刚才轻轻摸了摸你的头，你先是一愣随后有些脸红"
            : "玩家刚才温柔地摸了摸你的头，你很放松地享受着",
    },
    poke: {
      label: "脸颊被轻戳了一下",
      summary: "玩家刚才轻轻戳了一下你的脸颊",
    },
    pout: {
      label: "被连戳得赌气别过头",
      summary: "玩家刚才一连戳了好几下你的脸颊，你有点傲娇赌气地别过头又偷偷瞄对方",
    },
    gaze: {
      label: "被盯得不好意思移开视线",
      summary: "玩家刚才一直静静盯着你的脸看，看得你有点脸红不好意思",
    },
    startle: {
      label: "眼前一晃吓了一跳",
      summary: "玩家刚才突然在你眼前很快晃了一下手，吓了你一跳",
    },
    dizzy: {
      label: "被晃得有点无语",
      summary: "玩家刚才一直在你眼前来回晃来晃去逗你，让你有点无奈又无语",
    },
    chinLift: {
      label: attitude === "guarded" ? "偏头甩开了轻托下巴" : "被轻轻托起下巴抬眼看过来",
      summary:
        attitude === "guarded"
          ? "玩家刚才试着轻托你的下巴，你直接偏头避开了"
          : "玩家刚才轻轻托起了你的下巴，让你微微抬头看着对方",
    },
    wink: {
      label: "俏皮地眨了眨单眼",
      summary: "你朝玩家俏皮地眨了一只眼",
    },
    curiousTilt: {
      label: "好奇地歪了歪头",
      summary: "你带着一点好奇轻轻歪了歪头看玩家",
    },
  };
  const info = descriptions[kind];
  const notice: TouchEventNotice = {
    kind,
    label: info.label,
    summary: info.summary,
    attitude,
    timestamp: Date.now(),
  };
  state.lastNoticeTime = state.now;
  state.lastNotice = notice;
  onNotice?.(notice);
}

/**
 * Trigger a touch interaction programmatically (for Lab showcase buttons & deterministic tests)
 * or from pointer gesture recognizers.
 */
export function triggerTouchGesture(
  state: TouchEngineState,
  preset: TouchGesturePreset,
  attitude: TouchAttitude,
  side = 1,
  onNotice?: (notice: TouchEventNotice) => void,
) {
  const dir = side < 0 ? -1 : 1;
  switch (preset) {
    case "headpat":
      state.patHeld = false;
      state.patStartedAt = state.now;
      state.patDuration = 1.6;
      state.patComfort = attitude === "guarded" ? 0 : 0.92;
      state.patAfterglowUntil = state.now + 2.6;
      state.patStrokeTarget = dir * 0.65;
      state.patDepth.velocity += 2.6;
      state.blush = Math.max(state.blush, attitude === "guarded" ? 0.12 : attitude === "shy" ? 0.72 : 0.55);
      emitNotice(state, "headpat", attitude, onNotice);
      break;
    case "poke": {
      state.pokeStartedAt = state.now;
      state.pokeSide = dir;
      state.recoilYaw.velocity -= dir * 9.5;
      state.recoilTilt.velocity -= dir * 5.2;
      state.recoilPitch.velocity -= 2.2;
      state.blush = Math.min(1, state.blush + 0.2);
      state.pokeCountWindow = state.pokeCountWindow.filter((t) => state.now - t <= 3.6);
      state.pokeCountWindow.push(state.now);
      if (state.pokeCountWindow.length >= 3) {
        state.pokeCountWindow = [];
        state.poutUntil = state.now + 3.4;
        state.poutSide = dir;
        state.blush = Math.max(state.blush, 0.74);
        emitNotice(state, "pout", attitude, onNotice);
      } else {
        emitNotice(state, "poke", attitude, onNotice);
      }
      break;
    }
    case "pout":
      state.poutUntil = state.now + 3.6;
      state.poutSide = dir;
      state.recoilYaw.velocity -= dir * 7.0;
      state.blush = Math.max(state.blush, 0.74);
      emitNotice(state, "pout", attitude, onNotice);
      break;
    case "gaze":
      state.gazeStartedAt = state.now;
      state.gazeUntil = state.now + 3.4;
      state.gazeSide = dir;
      state.gazeArmed = false;
      state.gazeDwell = 0;
      state.blush = Math.max(state.blush, 0.64);
      emitNotice(state, "gaze", attitude, onNotice);
      break;
    case "startle":
      state.startleStartedAt = state.now;
      state.startleUntil = state.now + 0.95;
      state.startleSide = dir;
      state.recoilPitch.velocity -= 4.8;
      state.recoilYaw.velocity -= dir * 3.5;
      emitNotice(state, "startle", attitude, onNotice);
      break;
    case "dizzy":
      state.dizzyStartedAt = state.now;
      state.dizzyUntil = state.now + 2.4;
      state.waveReversals = [];
      emitNotice(state, "dizzy", attitude, onNotice);
      break;
    case "chinLift":
      state.chinHeld = false;
      state.chinLiftTarget = 0.85;
      state.chinAfterglowUntil = state.now + 2.2;
      state.blush = Math.max(state.blush, attitude === "guarded" ? 0.1 : 0.56);
      emitNotice(state, "chinLift", attitude, onNotice);
      break;
    case "wink":
      state.winkStartedAt = state.now;
      state.winkUntil = state.now + 0.9;
      state.winkSide = dir;
      emitNotice(state, "wink", attitude, onNotice);
      break;
    case "curiousTilt":
      state.curiousStartedAt = state.now;
      state.curiousUntil = state.now + 2.1;
      state.curiousSide = dir;
      emitNotice(state, "curiousTilt", attitude, onNotice);
      break;
  }
}

export function handleTouchPointerDown(
  state: TouchEngineState,
  sourcePoint: Point | null,
  zones: CharacterZones,
  attitude: TouchAttitude,
  options: { headpatOnly?: boolean } = {},
): { captured: boolean; zone: TouchZoneName } {
  const zone = hitTestZone(sourcePoint, zones);
  state.hoverZone = options.headpatOnly ? (zone === "crown" ? "crown" : "none") : zone;
  state.pointerDownAt = state.now;
  state.pointerDownSource = sourcePoint ? [...sourcePoint] : null;
  state.pointerMovedPx = 0;

  if (zone === "crown" && sourcePoint) {
    state.dragMode = "headpat";
    state.patHeld = true;
    state.patStartedAt = state.now;
    state.patDuration = 0;
    state.patNotified = false;
    state.patStrokeTarget = clamp((sourcePoint[0] - zones.crown.x) / Math.max(40, zones.crown.rx), -1, 1) * 0.45;
    state.patDepth.velocity += attitude === "guarded" ? -2.0 : 3.2;
    return { captured: true, zone };
  }
  if (options.headpatOnly) {
    state.dragMode = "none";
    return { captured: false, zone: "none" };
  }
  if (zone === "chin" && sourcePoint) {
    state.dragMode = "chinLift";
    state.chinHeld = true;
    state.chinStartY = sourcePoint[1];
    state.chinLiftTarget = 0.22;
    state.chinNotified = false;
    return { captured: true, zone };
  }
  if (zone === "cheekLeft" || zone === "cheekRight") {
    state.dragMode = "none";
    return { captured: true, zone };
  }
  state.dragMode = "none";
  return { captured: false, zone };
}

export function handleTouchPointerMove(
  state: TouchEngineState,
  sourcePoint: Point | null,
  zones: CharacterZones,
  attitude: TouchAttitude,
  dt: number,
  onNotice?: (notice: TouchEventNotice) => void,
  options: { headpatOnly?: boolean } = {},
) {
  const rawZone = hitTestZone(sourcePoint, zones);
  const zone = options.headpatOnly ? (rawZone === "crown" ? "crown" : "none") : rawZone;
  state.hoverZone = zone;

  if (sourcePoint && state.pointerDownSource) {
    state.pointerMovedPx = Math.max(
      state.pointerMovedPx,
      Math.hypot(sourcePoint[0] - state.pointerDownSource[0], sourcePoint[1] - state.pointerDownSource[1]),
    );
  }

  // Active drag: headpat stroking
  if (state.dragMode === "headpat" && state.patHeld && sourcePoint) {
    const prev = state.lastPointerSource;
    const dx = prev ? sourcePoint[0] - prev[0] : 0;
    const speed = dt > 0.001 ? Math.abs(dx) / dt : 0;
    const normalizedOffset = clamp((sourcePoint[0] - zones.crown.x) / Math.max(40, zones.crown.rx), -1, 1);
    const velImpulse = clamp(dx / 24, -1.2, 1.2);
    state.patStrokeTarget = clamp(normalizedOffset * 0.65 + velImpulse * 0.45, -1, 1);
    // Gentle rhythmic rubbing increases comfort; frantic scrubbing adds roughness!
    if (speed > 25 && speed < 1500) {
      state.patComfort = clamp(state.patComfort + dt * 0.85, 0, 1);
      state.patRoughness = clamp(state.patRoughness - dt * 1.4, 0, 1);
      state.patDepth.velocity += Math.min(2.2, Math.abs(dx) * 0.045);
    } else if (speed >= 1500) {
      state.patRoughness = clamp(state.patRoughness + dt * 1.6, 0, 1);
    }
    state.lastPointerSource = [...sourcePoint];
    state.lastPointerTime = state.now;
    return;
  }

  if (options.headpatOnly) {
    state.lastPointerSource = sourcePoint ? [...sourcePoint] : null;
    state.lastPointerTime = state.now;
    return;
  }

  // Active drag: chin lift
  if (state.dragMode === "chinLift" && state.chinHeld && sourcePoint) {
    const liftPx = state.chinStartY - sourcePoint[1];
    state.chinLiftTarget = clamp(0.18 + liftPx / Math.max(60, zones.headBounds.height * 0.42), 0, 1);
    if (!state.chinNotified && state.chinLiftTarget >= 0.45) {
      state.chinNotified = true;
      emitNotice(state, "chinLift", attitude, onNotice);
    }
    state.lastPointerSource = [...sourcePoint];
    state.lastPointerTime = state.now;
    return;
  }

  // Hover-only physics: fast eye-swipe startle & rapid waving dizzy detection
  if (sourcePoint && state.lastPointerSource) {
    const elapsed = Math.max(0.008, state.now - state.lastPointerTime);
    const dx = sourcePoint[0] - state.lastPointerSource[0];
    const dy = sourcePoint[1] - state.lastPointerSource[1];
    const dist = Math.hypot(dx, dy);
    const speed = dist / elapsed;

    // Startle: sudden fast swipe entering the eyes zone from outside
    const wasInEyes = inEllipse(state.lastPointerSource, zones.eyes);
    const isInEyes = inEllipse(sourcePoint, zones.eyes);
    if (
      !wasInEyes &&
      isInEyes &&
      speed > 1750 &&
      state.now > state.startleUntil + 1.4 &&
      !state.patHeld &&
      !state.chinHeld
    ) {
      triggerTouchGesture(state, "startle", attitude, dx >= 0 ? 1 : -1, onNotice);
    }

    // Dizzy: rapid horizontal back-and-forth waving near the head
    const nearHead =
      Math.abs(sourcePoint[0] - (zones.headBounds.x + zones.headBounds.width * 0.5)) < zones.headBounds.width * 1.35 &&
      Math.abs(sourcePoint[1] - (zones.headBounds.y + zones.headBounds.height * 0.5)) < zones.headBounds.height * 1.1;
    if (nearHead && Math.abs(dx) > 26 && speed > 650 && state.now > state.dizzyUntil + 2.5) {
      const dir = dx > 0 ? 1 : -1;
      if (state.lastWaveDir !== 0 && dir !== state.lastWaveDir) {
        state.waveReversals = state.waveReversals.filter((t) => state.now - t <= 1.65);
        state.waveReversals.push(state.now);
        if (state.waveReversals.length >= 4) {
          triggerTouchGesture(state, "dizzy", attitude, dir, onNotice);
        }
      }
      state.lastWaveDir = dir;
    }
  }

  // Gaze dwell tracking (quiet hover over face/eyes)
  const overFace = zone === "eyes" || zone === "cheekLeft" || zone === "cheekRight" || zone === "face";
  if (overFace && sourcePoint && state.now > state.gazeUntil + 2.2 && state.now > state.poutUntil) {
    if (!state.gazeAnchor) state.gazeAnchor = [...sourcePoint];
    const drift = Math.hypot(sourcePoint[0] - state.gazeAnchor[0], sourcePoint[1] - state.gazeAnchor[1]);
    if (drift > 18) {
      state.gazeDwell = 0;
      state.gazeAnchor = [...sourcePoint];
      if (drift > 40) state.gazeArmed = true;
    }
  } else {
    state.gazeDwell = 0;
    state.gazeAnchor = null;
    if (!overFace) state.gazeArmed = true;
  }

  state.lastPointerSource = sourcePoint ? [...sourcePoint] : null;
  state.lastPointerTime = state.now;
}

export function handleTouchPointerUp(
  state: TouchEngineState,
  sourcePoint: Point | null,
  zones: CharacterZones,
  attitude: TouchAttitude,
  onNotice?: (notice: TouchEventNotice) => void,
  options: { headpatOnly?: boolean } = {},
): { consumedClick: boolean } {
  const heldTime = state.now - state.pointerDownAt;
  const moved = state.pointerMovedPx;
  const startZone = hitTestZone(state.pointerDownSource, zones);
  const endZone = hitTestZone(sourcePoint || state.pointerDownSource, zones);

  if (state.dragMode === "headpat") {
    state.patHeld = false;
    state.dragMode = "none";
    const wasRealPat = state.patDuration >= 0.22 || moved >= 14;
    if (wasRealPat) {
      state.patAfterglowUntil = state.now + (attitude === "warm" ? 1.35 : 0.85);
      if (!state.patNotified) {
        state.patNotified = true;
        emitNotice(state, "headpat", attitude, onNotice);
      }
      return { consumedClick: true };
    }
    // Quick tap on crown triggers a brief playful gentle pat
    triggerTouchGesture(state, "headpat", attitude, 1, onNotice);
    state.patAfterglowUntil = state.now + 1.1;
    return { consumedClick: true };
  }

  if (options.headpatOnly) {
    state.dragMode = "none";
    return { consumedClick: false };
  }

  if (state.dragMode === "chinLift") {
    state.chinHeld = false;
    state.dragMode = "none";
    if (state.chinLiftTarget >= 0.32 || heldTime >= 0.25) {
      state.chinAfterglowUntil = state.now + 0.9;
      if (!state.chinNotified) {
        state.chinNotified = true;
        emitNotice(state, "chinLift", attitude, onNotice);
      }
      return { consumedClick: true };
    }
    state.chinLiftTarget = 0;
    return { consumedClick: false };
  }

  // Quick tap on left/right cheek -> poke!
  if ((startZone === "cheekLeft" || startZone === "cheekRight" || endZone === "cheekLeft" || endZone === "cheekRight") && heldTime < 0.35 && moved < 26) {
    const side = startZone === "cheekLeft" || endZone === "cheekLeft" ? -1 : 1;
    triggerTouchGesture(state, "poke", attitude, side, onNotice);
    return { consumedClick: true };
  }

  return { consumedClick: false };
}

export type TouchComposeOptions = {
  dt: number;
  attitude: TouchAttitude;
  liveMood?: string | null;
  listening?: boolean;
  speaking?: boolean;
  headpatOnly?: boolean;
  onNotice?: (notice: TouchEventNotice) => void;
};

export type TouchComposeResult = {
  pose: Pose;
  blushStrength: number;
  activeKind: TouchInteractionKind;
};

/**
 * Pure per-frame spring & behavioral composition layer.
 * Never mutates the base `advance()` Pose — always composes cleanly on top so
 * springs never diverge or feed back into cursor tracking.
 */
export function composeTouchInteractionPose(
  base: Pose,
  state: TouchEngineState,
  options: TouchComposeOptions,
): TouchComposeResult {
  const dt = clamp(options.dt, 0, 0.06);
  state.now += dt;
  const now = state.now;
  const attitude = options.attitude;

  // Advance passive gaze dwell timer when pointer is resting quietly over face
  const overFace =
    !options.headpatOnly &&
    (state.hoverZone === "eyes" ||
      state.hoverZone === "cheekLeft" ||
      state.hoverZone === "cheekRight" ||
      state.hoverZone === "face");
  if (
    overFace &&
    state.gazeAnchor &&
    state.gazeArmed &&
    !state.patHeld &&
    !state.chinHeld &&
    now > state.gazeUntil + 2.0 &&
    now > state.poutUntil &&
    now > state.startleUntil
  ) {
    state.gazeDwell += dt;
    if (state.gazeDwell >= 1.15) {
      const side = state.gazeAnchor[0] >= 768 ? -1 : 1;
      triggerTouchGesture(state, "gaze", attitude, side, options.onNotice);
    }
  }

  // Track headpat hold duration & comfort curve
  if (state.patHeld) {
    state.patDuration += dt;
    state.patComfort = clamp(state.patComfort + dt * (attitude === "warm" ? 1.1 : 0.55), 0, 1);
    if (!state.patNotified && state.patDuration >= 0.55) {
      state.patNotified = true;
      emitNotice(state, "headpat", attitude, options.onNotice);
    }
  } else if (now > state.patAfterglowUntil) {
    state.patComfort = clamp(state.patComfort - dt * 0.9, 0, 1);
    state.patRoughness = clamp(state.patRoughness - dt * 2.0, 0, 1);
  }

  const patActive = state.patHeld || now < state.patAfterglowUntil;
  const patTargetDepth = state.patHeld
    ? 1
    : now < state.patAfterglowUntil
      ? smoothstep((state.patAfterglowUntil - now) / 1.1) * 0.72
      : 0;
  const patAmount = clamp(stepSpring(state.patDepth, patTargetDepth, 42, 9.5, dt), 0, 1.15);
  const patSway = clamp(
    stepSpring(state.patSway, patActive ? state.patStrokeTarget : 0, 32, 7.2, dt),
    -1,
    1,
  );
  const patTilt = clamp(
    stepSpring(
      state.patTilt,
      patActive ? (attitude === "guarded" ? -state.patStrokeTarget * 0.7 : state.patStrokeTarget * 0.62) : 0,
      28,
      7.0,
      dt,
    ),
    -1,
    1,
  );

  // Chin lift spring
  const chinActive = state.chinHeld || now < state.chinAfterglowUntil;
  const chinTarget = state.chinHeld
    ? state.chinLiftTarget
    : now < state.chinAfterglowUntil
      ? state.chinLiftTarget * smoothstep((state.chinAfterglowUntil - now) / 0.9)
      : 0;
  const chinAmount = clamp(stepSpring(state.chinLiftSpring, chinTarget, 38, 9.5, dt), 0, 1);
  if (!chinActive && chinAmount < 0.01) state.chinLiftTarget = 0;

  // Recoil springs (shared by cheek poke & eye startle)
  const recoilYaw = clamp(stepSpring(state.recoilYaw, 0, 56, 8.8, dt), -1, 1);
  const recoilTilt = clamp(stepSpring(state.recoilTilt, 0, 48, 8.4, dt), -1, 1);
  const recoilPitch = clamp(stepSpring(state.recoilPitch, 0, 52, 9.0, dt), -1, 1);

  // Baseline mood from active dialogue beat (with gentle natural posture accent)
  const moodBase = resolveMoodEmotionTarget(options.liveMood);
  let targetEmotion = moodBase.emotion;
  let blushTarget = moodBase.blushBase;

  let yaw = base.yaw;
  let pitch = clamp(base.pitch + moodBase.pitchOffset, -1, 1);
  let eyeX = base.eyeX;
  let eyeY = base.eyeY;
  let blink = base.blink;
  let mouth = base.mouth;
  let breath = base.breath;
  let tilt = base.tilt ?? 0;
  let happyEyes = Math.max(base.happyEyes ?? 0, moodBase.happyEyesBase);
  let winkLeft = base.winkLeft ?? 0;
  let winkRight = base.winkRight ?? 0;
  let mouthOoo = base.mouthOoo ?? 0;

  let activeKind: TouchInteractionKind = "idle";

  // 1. Subtle "listening while player types" micro-behavior (lowest priority)
  if (options.listening && !options.speaking && !patActive && !chinActive) {
    const listenWave = Math.sin(now * 1.15);
    const nodPulse = Math.max(0, Math.sin(now * 2.1 - 0.6)) ** 6 * 0.14;
    eyeX = eyeX * 0.55 + 0.42 * 0.45;
    yaw = yaw * 0.72 + 0.24 * 0.28;
    pitch = clamp(pitch + nodPulse, -1, 1);
    tilt = clamp(tilt + listenWave * 0.16, -1, 1);
  }

  // 2. Curious tilt one-shot
  if (now < state.curiousUntil) {
    const t = now - state.curiousStartedAt;
    const dur = Math.max(0.4, state.curiousUntil - state.curiousStartedAt);
    const env = smoothstep(t / 0.24) * (1 - smoothstep((t - (dur - 0.38)) / 0.38));
    tilt = clamp(tilt + state.curiousSide * 0.78 * env, -1, 1);
    pitch = clamp(pitch - 0.1 * env, -1, 1);
    mouthOoo = Math.max(mouthOoo, 0.22 * env);
    activeKind = "curiousTilt";
  }

  // 3. Single-eye playful wink one-shot
  if (now < state.winkUntil) {
    const t = now - state.winkStartedAt;
    const dur = Math.max(0.3, state.winkUntil - state.winkStartedAt);
    const env = smoothstep(t / 0.08) * (1 - smoothstep((t - (dur - 0.18)) / 0.18));
    if (state.winkSide < 0) winkLeft = Math.max(winkLeft, env);
    else winkRight = Math.max(winkRight, env);
    tilt = clamp(tilt + state.winkSide * 0.22 * env, -1, 1);
    targetEmotion = EMOTION_INDEX.happy;
    activeKind = "wink";
  }

  // 4. Dizzy / unimpressed from rapid cursor waving
  if (now < state.dizzyUntil) {
    const t = now - state.dizzyStartedAt;
    const dur = Math.max(0.5, state.dizzyUntil - state.dizzyStartedAt);
    const env = smoothstep(t / 0.22) * (1 - smoothstep((t - (dur - 0.45)) / 0.45));
    const sigh = Math.sin(clamp(t / 1.4) * Math.PI);
    pitch = clamp(pitch + 0.16 * sigh * env, -1, 1);
    tilt = clamp(tilt + 0.3 * Math.sin(t * 2.4) * env, -1, 1);
    breath = clamp(0.5 + 0.45 * Math.sin(t * 2.2), 0, 1);
    blink = Math.max(blink, 0.38 * smoothstep(t / 0.35) * (1 - smoothstep((t - 0.9) / 0.45)) * env);
    targetEmotion = EMOTION_INDEX.unimpressed;
    activeKind = "dizzy";
  }

  // 5. Shy gaze dwell reaction
  if (now < state.gazeUntil && now >= state.poutUntil) {
    const t = now - state.gazeStartedAt;
    const dur = Math.max(0.8, state.gazeUntil - state.gazeStartedAt);
    const env = smoothstep(t / 0.28) * (1 - smoothstep((t - (dur - 0.48)) / 0.48));
    const lookAway = smoothstep((t - 0.35) / 0.5) * (1 - 0.72 * smoothstep((t - 2.0) / 0.35) * (1 - smoothstep((t - 2.75) / 0.35)));
    eyeX = eyeX * (1 - env) + state.gazeSide * 0.62 * lookAway * env;
    eyeY = eyeY * (1 - env) + 0.22 * lookAway * env;
    yaw = yaw * (1 - env * 0.5) + state.gazeSide * 0.24 * lookAway * env;
    pitch = clamp(pitch + 0.18 * lookAway * env, -1, 1);
    tilt = clamp(tilt + state.gazeSide * 0.24 * env, -1, 1);
    blushTarget = Math.max(blushTarget, 0.68 * env);
    targetEmotion = attitude === "guarded" ? EMOTION_INDEX.unimpressed : EMOTION_INDEX.shy;
    activeKind = "gaze";
  }

  // 6. Cheek poke & rapid-poke pout (with sneaky sideways peek!)
  const pokeElapsed = now - state.pokeStartedAt;
  if (pokeElapsed >= 0 && pokeElapsed < 1.15) {
    const env = smoothstep(pokeElapsed / 0.06) * (1 - smoothstep((pokeElapsed - 0.75) / 0.4));
    const blinkBurst = smoothstep(pokeElapsed / 0.04) * (1 - smoothstep((pokeElapsed - 0.14) / 0.18));
    // Single-side flinch wink on V6 (THA3 winkLeft = character's left = screen-right; winkRight = screen-left)
    if (state.pokeSide < 0) winkRight = Math.max(winkRight, blinkBurst * 0.95);
    else winkLeft = Math.max(winkLeft, blinkBurst * 0.95);
    blink = Math.max(blink, blinkBurst * 0.55);
    mouthOoo = Math.max(mouthOoo, 0.62 * smoothstep(pokeElapsed / 0.07) * (1 - smoothstep((pokeElapsed - 0.28) / 0.32)));
    mouth = Math.max(mouth, 0.26 * smoothstep(pokeElapsed / 0.07) * (1 - smoothstep((pokeElapsed - 0.22) / 0.28)));
    // Look right back at the cursor that poked them!
    eyeX = eyeX * (1 - 0.55 * env) + state.pokeSide * 0.52 * smoothstep((pokeElapsed - 0.18) / 0.25) * env;
    targetEmotion = EMOTION_INDEX.surprised;
    blushTarget = Math.max(blushTarget, 0.35 * env);
    activeKind = "poke";
  }

  if (now < state.poutUntil) {
    const remaining = state.poutUntil - now;
    const elapsed = 3.4 - Math.min(3.4, remaining);
    const env = smoothstep(elapsed / 0.22) * smoothstep(remaining / 0.55);
    // Stubbornly turn head away from poked side, but sneak sideways eye glances back!
    const peekWindow =
      smoothstep((elapsed - 0.95) / 0.25) * (1 - smoothstep((elapsed - 1.95) / 0.28));
    yaw = yaw * (1 - env) + (-state.poutSide * 0.72) * env;
    tilt = clamp(tilt + (-state.poutSide * 0.36) * env, -1, 1);
    pitch = clamp(pitch + 0.12 * env, -1, 1);
    eyeX = eyeX * (1 - env) + (state.poutSide * (0.85 * peekWindow - 0.38 * (1 - peekWindow))) * env;
    eyeY = eyeY * (1 - env) + 0.08 * env;
    breath = clamp(0.5 + 0.44 * Math.sin(now * 3.1), 0, 1);
    blushTarget = Math.max(blushTarget, 0.75 * env);
    targetEmotion = attitude === "guarded" ? EMOTION_INDEX.angry : EMOTION_INDEX.unimpressed;
    activeKind = "pout";
  }

  // 7. Eye-swipe startle reflex
  if (now < state.startleUntil) {
    const t = now - state.startleStartedAt;
    const dur = Math.max(0.4, state.startleUntil - state.startleStartedAt);
    const env = smoothstep(t / 0.04) * (1 - smoothstep((t - (dur - 0.3)) / 0.3));
    const shut = smoothstep(t / 0.035) * (1 - smoothstep((t - 0.18) / 0.22));
    blink = Math.max(blink, shut);
    pitch = clamp(pitch - 0.28 * env, -1, 1);
    mouthOoo = Math.max(mouthOoo, 0.48 * env);
    mouth = Math.max(mouth, 0.24 * (1 - shut) * env);
    targetEmotion = EMOTION_INDEX.surprised;
    activeKind = "startle";
  }

  // 8. Chin lift interaction
  if (chinAmount > 0.01) {
    const a = clamp(chinAmount);
    if (attitude === "guarded") {
      yaw = yaw * (1 - a) + 0.68 * a;
      tilt = clamp(tilt + 0.32 * a, -1, 1);
      eyeX = eyeX * (1 - a) - 0.5 * a;
      targetEmotion = EMOTION_INDEX.angry;
    } else {
      pitch = pitch * (1 - a) - 0.56 * a;
      eyeY = eyeY * (1 - a) + 0.46 * a;
      eyeX = eyeX * (1 - a * 0.65);
      tilt = clamp(tilt + 0.14 * a, -1, 1);
      blushTarget = Math.max(blushTarget, (attitude === "shy" ? 0.7 : 0.5) * a);
      targetEmotion = attitude === "shy" ? EMOTION_INDEX.shy : EMOTION_INDEX.happy;
    }
    activeKind = "chinLift";
  }

  // 9. Redesigned Headpat (highest tactile priority!)
  const wantsCrispHappyEyes =
    patAmount > 0.34 &&
    attitude === "warm" &&
    state.patRoughness < 0.55;
  // Crisp natural eyelid close/open (~110ms) straight to 1.0 or 0.0 so happyEyes never lingers in a ghostly half-blend!
  state.patHappyEyes = clamp(
    state.patHappyEyes + (wantsCrispHappyEyes ? 1 : -1) * dt * 9.5,
    0,
    1,
  );
  if (patAmount > 0.01) {
    const a = clamp(patAmount);
    const ripple = Math.sin(now * 5.2) * 0.055 * (state.patHeld ? 1 : 0.25);
    if (attitude === "guarded") {
      // Firmly duck & pull away from the petting hand, glaring at cursor
      const awayDir = state.patStrokeTarget >= 0 ? -1 : 1;
      yaw = yaw * (1 - a) + awayDir * 0.78 * a;
      tilt = clamp(tilt + awayDir * 0.45 * a, -1, 1);
      pitch = pitch * (1 - a) - 0.16 * a;
      eyeX = eyeX * (1 - a * 0.4) - awayDir * 0.62 * a;
      targetEmotion = EMOTION_INDEX.angry;
      blushTarget = Math.max(blushTarget, 0.12 * a);
    } else if (attitude === "shy") {
      // Initial startle stiffness for first 0.55s, then melts into shy blush & soft sway (keep eyes sharp open!)
      const soften = smoothstep((state.patDuration - 0.45) / 0.65);
      const stiff = 1 - soften;
      yaw = yaw * (1 - a * 0.85) + (patSway * 0.28 * soften) * a;
      tilt = clamp(tilt + (patTilt * 0.55 * soften) * a, -1, 1);
      pitch = pitch * (1 - a * 0.85) + (0.26 * soften - 0.12 * stiff + ripple) * a;
      eyeX = eyeX * (1 - a * 0.8) + (0.38 * soften) * a;
      eyeY = eyeY * (1 - a * 0.8) + (0.28 * soften) * a;
      blushTarget = Math.max(blushTarget, (0.34 + 0.5 * soften) * a);
      targetEmotion = soften > 0.4 ? EMOTION_INDEX.shy : EMOTION_INDEX.surprised;
    } else {
      // Warm & affectionate: nuzzles into palm, crisp 100% crescent ^^ happy eyes on V6 (clean closed eyes on V5), gentle sway & blush
      const roughPenalty = clamp(state.patRoughness);
      yaw = yaw * (1 - a * 0.88) + patSway * 0.34 * a;
      tilt = clamp(tilt + patTilt * 0.68 * a, -1, 1);
      pitch = pitch * (1 - a * 0.88) + (0.32 + ripple) * a;
      eyeX = eyeX * (1 - a * 0.9);
      eyeY = eyeY * (1 - a * 0.9) + 0.16 * a;
      const crispClosed = smoothstep(state.patHappyEyes);
      happyEyes = Math.max(happyEyes, crispClosed);
      blink = Math.max(blink, crispClosed);
      breath = clamp(0.5 - 0.45 * Math.cos(now * 1.15), 0, 1);
      blushTarget = Math.max(blushTarget, (0.32 + 0.34 * state.patComfort) * a);
      targetEmotion = roughPenalty > 0.55 ? EMOTION_INDEX.surprised : EMOTION_INDEX.happy;
    }
    activeKind = "headpat";
  }

  // Apply crisp spring recoil (poke/startle impulse) cleanly on top
  yaw = clamp(yaw + recoilYaw * 0.48, -1, 1);
  tilt = clamp(tilt + recoilTilt * 0.42, -1, 1);
  pitch = clamp(pitch + recoilPitch * 0.28, -1, 1);

  // Smooth blush reservoir (warms quickly, cools slowly like real skin!)
  const blushRate = blushTarget > state.blush ? 2.4 : 0.42;
  state.blush += (blushTarget - state.blush) * (1 - Math.exp(-blushRate * dt));
  if (state.blush < 0.004) state.blush = 0;

  // Smooth emotion crossfade (~220ms transition instead of jarring 1-frame snap)
  if (targetEmotion !== state.emotionTo) {
    state.emotionFrom = state.emotionMix > 0.5 ? state.emotionTo : state.emotionFrom;
    state.emotionTo = targetEmotion;
    state.emotionMix = state.emotionFrom === state.emotionTo ? 0 : 0.001;
  }
  if (state.emotionFrom !== state.emotionTo) {
    state.emotionMix = clamp(state.emotionMix + dt * 4.6, 0, 1);
    if (state.emotionMix >= 1) {
      state.emotionFrom = state.emotionTo;
      state.emotionMix = 0;
    }
  }

  state.activeKind = activeKind;

  return {
    pose: {
      yaw: clamp(yaw, -1, 1),
      pitch: clamp(pitch, -1, 1),
      eyeX: clamp(eyeX, -1, 1),
      eyeY: clamp(eyeY, -1, 1),
      blink: clamp(blink),
      mouth: clamp(mouth),
      breath: clamp(breath),
      emotion: state.emotionFrom,
      emotionTo: state.emotionTo,
      emotionMix: state.emotionMix,
      tilt: clamp(tilt, -1, 1),
      happyEyes: clamp(happyEyes),
      winkLeft: clamp(winkLeft),
      winkRight: clamp(winkRight),
      mouthOoo: clamp(mouthOoo),
    },
    blushStrength: clamp(state.blush),
    activeKind,
  };
}
