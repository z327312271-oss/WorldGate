export type UiSoundName =
  | "hover"
  | "click"
  | "open"
  | "close"
  | "confirm"
  | "error"
  | "select"
  | "travel";

type ToneStep = {
  frequency: number;
  duration: number;
  delay?: number;
  type?: OscillatorType;
  gain?: number;
};

const hoverCooldownMs = 90;
let audioContext: AudioContext | null = null;
let lastHoverAt = 0;

const soundPatterns: Record<UiSoundName, ToneStep[]> = {
  hover: [{ frequency: 520, duration: 0.035, type: "triangle", gain: 0.012 }],
  click: [{ frequency: 360, duration: 0.045, type: "square", gain: 0.016 }],
  open: [
    { frequency: 390, duration: 0.045, type: "triangle", gain: 0.016 },
    { frequency: 640, duration: 0.06, delay: 0.035, type: "sine", gain: 0.014 },
  ],
  close: [{ frequency: 260, duration: 0.055, type: "triangle", gain: 0.014 }],
  confirm: [
    { frequency: 480, duration: 0.045, type: "triangle", gain: 0.016 },
    { frequency: 720, duration: 0.06, delay: 0.04, type: "triangle", gain: 0.014 },
  ],
  error: [
    { frequency: 170, duration: 0.06, type: "sawtooth", gain: 0.014 },
    { frequency: 120, duration: 0.08, delay: 0.055, type: "sawtooth", gain: 0.012 },
  ],
  select: [{ frequency: 610, duration: 0.05, type: "sine", gain: 0.015 }],
  travel: [
    { frequency: 240, duration: 0.05, type: "triangle", gain: 0.014 },
    { frequency: 410, duration: 0.05, delay: 0.035, type: "triangle", gain: 0.014 },
    { frequency: 690, duration: 0.07, delay: 0.075, type: "sine", gain: 0.012 },
  ],
};

function getAudioContext() {
  if (typeof window === "undefined") return null;
  if (audioContext) return audioContext;

  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return null;

  audioContext = new AudioContextClass();
  return audioContext;
}

function playTone(context: AudioContext, step: ToneStep, startAt: number) {
  const oscillator = context.createOscillator();
  const gainNode = context.createGain();
  const gain = step.gain ?? 0.014;
  const duration = Math.max(0.02, step.duration);
  const start = startAt + (step.delay ?? 0);
  const end = start + duration;

  oscillator.type = step.type ?? "sine";
  oscillator.frequency.setValueAtTime(step.frequency, start);
  oscillator.frequency.exponentialRampToValueAtTime(
    Math.max(40, step.frequency * 0.92),
    end,
  );

  gainNode.gain.setValueAtTime(0.0001, start);
  gainNode.gain.exponentialRampToValueAtTime(gain, start + 0.008);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, end);

  oscillator.connect(gainNode);
  gainNode.connect(context.destination);
  oscillator.start(start);
  oscillator.stop(end + 0.012);
}

export function playUiSound(name: UiSoundName) {
  if (typeof window === "undefined") return;
  if (name === "hover") {
    const now = performance.now();
    if (now - lastHoverAt < hoverCooldownMs) return;
    lastHoverAt = now;
  }

  const context = getAudioContext();
  if (!context) return;

  if (context.state === "suspended") {
    void context.resume().catch(() => undefined);
  }

  const startAt = context.currentTime + 0.004;
  for (const step of soundPatterns[name]) {
    playTone(context, step, startAt);
  }
}
