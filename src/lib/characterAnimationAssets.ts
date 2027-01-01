import type { Scenario } from "../types/game";

export const CHARACTER_RUNTIME = "factorized-tha3-operators-v5";
export const CHARACTER_RUNTIME_V6 = "factorized-tha3-operators-v6";
export function isSupportedCharacterRuntime(version: unknown): version is typeof CHARACTER_RUNTIME | typeof CHARACTER_RUNTIME_V6 {
  return version === CHARACTER_RUNTIME || version === CHARACTER_RUNTIME_V6;
}
export type AnimationSettings = {
  eyeStrength: number; headStrength: number; mouthStrength: number;
  eyes: boolean; head: boolean; blink: boolean; breath: boolean;
};
export const DEFAULT_ANIMATION_SETTINGS: AnimationSettings = {
  eyeStrength: 1, headStrength: 1, mouthStrength: .68,
  eyes: true, head: true, blink: true, breath: true,
};
export type CharacterAnimationBinding = {
  characterId: string; portraitKind: "reference" | "variant"; portraitId: string;
  source: string; runtimeVersion: string; report: string;
  files: Record<string, string>; settings: AnimationSettings;
};
// Desktop serves the same files on a new loopback port after each restart.
// Older saves kept the report relative but its siblings on the expired port.
export function portableAnimationBinding(binding: CharacterAnimationBinding): CharacterAnimationBinding {
  if (!binding.report?.startsWith("/generated-images/character-animations/")) return binding;
  const directory = binding.report.slice(0, binding.report.lastIndexOf("/") + 1);
  let files = binding.files;
  for (const [name, url] of Object.entries(binding.files)) {
    if (!/^[a-z0-9_-]+\.(webp|bin\.gz)$/.test(name) || !/^https?:\/\/(?:127\.0\.0\.1|localhost):\d+\//.test(url)) continue;
    const relative = url.replace(/^https?:\/\/[^/]+/, "");
    if (relative !== directory + name) continue;
    if (files === binding.files) files = { ...files };
    files[name] = relative;
  }
  return files === binding.files ? binding : { ...binding, files };
}
export function animationPortraits(scenario: Scenario) {
  return (scenario.characterProfiles || []).flatMap(profile => {
    const references = [...(profile.referenceImages || []), ...(profile.artProfile?.references || [])];
    const variants = [...(profile.portraitVariants || []),
      ...(profile.artProfile?.references || []).flatMap(ref => ref.portraitVariants || [])];
    const seen = new Set<string>();
    return [...references.map(p => ({ p, kind: "reference" as const })),
      ...variants.map(p => ({ p, kind: "variant" as const }))].filter(({ p, kind }) => {
      const key = `${kind}:${p.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).map(({ p, kind }) => ({
      characterId: profile.id, portraitKind: kind, portraitId: p.id,
      source: p.cutoutImage || p.image, label: `${profile.name} / ${"label" in p ? p.label || p.id : p.id}`,
    }));
  });
}
export function validateAnimationReport(report: any) {
  if (!isSupportedCharacterRuntime(report?.version)) throw new Error("不支持的人物动画版本。");
  const isV6 = report.version === CHARACTER_RUNTIME_V6;
  const specs = isV6
    ? ([["face", 192, 36], ["body", 128, 32]] as const)
    : ([["face", 192, 37], ["body", 128, 30]] as const);
  for (const [name, size, layers] of specs) {
    const bank = report[name];
    if (!bank || bank.size !== size || bank.layers !== layers ||
        bank.decodedBytes !== layers * size * size * 24 ||
        !Number.isSafeInteger(bank.bytes) || bank.bytes <= 0 || bank.bytes > 64 * 1024 ** 2 ||
        !/^[a-f0-9]{64}$/.test(bank.sha256) || !/^[a-z0-9_-]+\.bin\.gz$/.test(bank.file)) {
      throw new Error(`人物动画 ${name} 规格不正确。`);
    }
  }
  const files = [...new Set(["source.webp", "brows.webp", report.face.file, report.body.file, ...(report.runtimeFiles || [])])];
  if (files.length > 16 || files.some(f => typeof f !== "string" || !/^[a-z0-9_-]+\.(webp|bin\.gz)$/.test(f))) {
    throw new Error("人物动画包含不支持的运行文件。");
  }
  return files as string[];
}
export async function decodeAnimationBank(bytes: Uint8Array, expected: number) {
  if (!Number.isSafeInteger(expected) || expected <= 0 || expected > 48 * 1024 ** 2) {
    throw new Error("动作解压规格超过限制。");
  }
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
  const result = new Uint8Array(expected);
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > expected) throw new Error("动作解压长度超过声明，已停止。");
      result.set(value, offset); offset += value.length;
    }
    if (offset !== expected) throw new Error("动作数据长度不正确。");
    return result;
  } finally { await reader.cancel().catch(() => {}); }
}
