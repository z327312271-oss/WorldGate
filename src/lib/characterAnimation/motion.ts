export const clamp = (n: number, low = 0, high = 1) => Math.max(low, Math.min(high, n));
export type Pose = {
  yaw: number; pitch: number; eyeX: number; eyeY: number; blink: number; mouth: number;
  breath: number; emotion: number;
  /** Optional smooth emotion crossfade (works on both V5 and V6). */
  emotionTo?: number;
  emotionMix?: number;
  /** V6 continuous expressive channels (gracefully ignored on V5). */
  tilt?: number;
  happyEyes?: number;
  winkLeft?: number;
  winkRight?: number;
  mouthOoo?: number;
};
export type Weight = [number, number];
export const motionPresets = {
  natural: { label: "自然", eyeStrength: .75, headStrength: .55, mouthStrength: .50 },
  expressive: { label: "鲜明", eyeStrength: 1, headStrength: 1, mouthStrength: .68 },
  wide: { label: "大幅对照", eyeStrength: 1, headStrength: 1, mouthStrength: 1 },
} as const;
export function mouthWeights(mouth: number, samples: 3 | 7): Weight[] {
  return neighbors(mouth, samples).map(([i, w]) => [27 + i * (6 / (samples - 1)), w]);
}
export const neutral: Pose = {
  yaw: 0, pitch: 0, eyeX: 0, eyeY: 0, blink: 0, mouth: 0, breath: 0, emotion: 0,
  emotionTo: 0, emotionMix: 0, tilt: 0, happyEyes: 0, winkLeft: 0, winkRight: 0, mouthOoo: 0,
};
export function neighbors(n: number, count: number): Weight[] {
  const v = clamp(n) * (count - 1), i = Math.floor(v), f = v - i;
  return f < 1e-7 ? [[i, 1]] : [[i, 1 - f], [Math.min(i + 1, count - 1), f]];
}
export function faceWeights(p: Pose): Weight[] {
  const result: Weight[] = [];
  for (const [b, wb] of neighbors(p.blink, 3))
    for (const [y, wy] of neighbors((p.eyeY + 1) / 2, 3))
      for (const [x, wx] of neighbors((p.eyeX + 1) / 2, 3))
        result.push([b * 9 + y * 3 + x, wb * wy * wx]);
  return result;
}
export function bodyWeights(p: Pose): Weight[] {
  const result: Weight[] = [];
  for (const [b, wb] of neighbors(p.breath, 2))
    for (const [y, wy] of neighbors((p.pitch + 1) / 2, 3))
      for (const [x, wx] of neighbors((p.yaw + 1) / 2, 5))
        result.push([b * 15 + y * 5 + x, wb * wy * wx]);
  return result;
}
export type Motion = { pose: Pose; time: number; nextBlink: number; blinkStart: number; seed: number };
export function newMotion(): Motion {
  return { pose: { ...neutral }, time: 0, nextBlink: 2.6, blinkStart: -10, seed: 173 };
}
export function advance(m: Motion, dt: number, target: [number, number], o: {
  eyes: boolean; head: boolean; blink: boolean; breath: boolean; talking: boolean; emotion: number;
  mouthStrength?: number; headStrength?: number; eyeStrength?: number;
}) {
  dt = clamp(dt, 0, .06);
  m.time += dt;
  const ease = (old: number, next: number, speed: number) => old + (next - old) * (1 - Math.exp(-speed * dt));
  const p = m.pose;
  const eyeStrength = clamp(o.eyeStrength ?? 1);
  // Gaze and head are independent channels. The eyes must keep pointing at
  // the pointer after the head catches up instead of being cancelled by it.
  p.eyeX = ease(p.eyeX, o.eyes ? clamp(target[0], -1, 1) * eyeStrength : 0, 18);
  p.eyeY = ease(p.eyeY, o.eyes ? clamp(target[1], -1, 1) * eyeStrength : 0, 18);
  const headStrength = clamp(o.headStrength ?? 1);
  const speechNod = o.talking ? .10 * Math.sin(m.time * 4.6) : 0;
  p.yaw = ease(p.yaw, o.head ? clamp(target[0], -1, 1) * .92 * headStrength : 0, 4);
  p.pitch = ease(p.pitch, o.head ? clamp(target[1] * .8 + speechNod, -1, 1) * headStrength : 0, 4);
  if (m.time >= m.nextBlink) {
    m.blinkStart = m.time;
    m.seed = (m.seed * 16807) % 2147483647;
    m.nextBlink = m.time + 2.8 + m.seed / 2147483647 * 2.2;
  }
  const blinkAge = m.time - m.blinkStart;
  p.blink = o.blink ? clamp(1 - Math.abs(blinkAge - .12) / .12) : 0;
  const syllable = o.talking ? clamp(.32 + .75 * Math.sin(m.time * 13.1) + .30 * Math.sin(m.time * 21.7))
    * clamp(o.mouthStrength ?? 1) : 0;
  const oooSyllable = o.talking
    ? clamp(.18 + .42 * Math.sin(m.time * 7.9 + 1.4) + .22 * Math.cos(m.time * 16.3)) * clamp(o.mouthStrength ?? 1) * .55
    : 0;
  p.mouth = ease(p.mouth, syllable, o.talking ? 25 : 22);
  p.mouthOoo = ease(p.mouthOoo ?? 0, oooSyllable, o.talking ? 18 : 20);
  p.breath = ease(p.breath, o.breath ? .5 - .43 * Math.cos(m.time * 1.65) : 0, 6);
  p.emotion = o.emotion;
  p.emotionTo = o.emotion;
  p.emotionMix = 0;
  p.tilt = ease(p.tilt ?? 0, 0, 8);
  p.happyEyes = ease(p.happyEyes ?? 0, 0, 12);
  p.winkLeft = ease(p.winkLeft ?? 0, 0, 14);
  p.winkRight = ease(p.winkRight ?? 0, 0, 14);
  return p;
}
