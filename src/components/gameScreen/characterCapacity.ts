// Extracted from ../GameScreen.tsx without behavior changes.
import { type ImageResolutionProbeResult } from "../../lib/api";
import type { CharacterStateCandidatePlan, CharacterStatePackageResult } from "../../types/game";

export type CharacterCapacityTestSample = {
  id: string;
  stateCount: 2 | 3 | 4;
  sampleNumber: number;
  comparisonMode?: "full_only" | "full_and_clean";
  status: "queued" | "running" | "complete" | "error";
  verdict: "pending" | "pass" | "fail";
  durationMs?: number;
  error?: string;
  result?: CharacterStatePackageResult & {
    debugImages?: {
      fullStateImageUrl?: string;
      cleanBackgroundUrl?: string;
      firstPassOverlayUrl?: string;
      expandedFirstPassOverlayUrl?: string;
      secondPassOverlayUrl?: string;
      fragmentAuditOverlayUrl?: string;
      cleanedPatchContactSheetUrl?: string;
      firstAuditMode?: string;
      cropReviewMode?: string;
      cropReviewFallbackReason?: string;
      cropComparisonMode?: "full_only" | "full_and_clean";
    };
  };
};

export const CHARACTER_CAPACITY_PREVIEW_STORAGE_KEY = "world-gate:character-capacity-preview:v1";

export const CHARACTER_CAPACITY_3840_PREVIEW_URL =
  "/generated-images/character_capacity_latest_3840.json";

export function readStoredCharacterCapacityPreview() {
  if (typeof window === "undefined") return null;
  try {
    const raw =
      window.localStorage.getItem(CHARACTER_CAPACITY_PREVIEW_STORAGE_KEY) ||
      window.sessionStorage.getItem(CHARACTER_CAPACITY_PREVIEW_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CharacterCapacityTestSample;
    return parsed?.result?.cleanBackgroundImage?.url ? parsed : null;
  } catch {
    return null;
  }
}

export type ImageResolutionProbeSample = {
  id: string;
  requestedSize: string;
  status: "queued" | "running" | "complete" | "error";
  result?: ImageResolutionProbeResult;
  error?: string;
};

export const CHARACTER_CAPACITY_REFERENCE_URL =
  "/generated-images/region_transition_reference_1784688698748_d597b4bb7fb25f2f.png";

export const CHARACTER_LAYERING_QA_FULL_STATE_URL =
  "/generated-images/character_state_full_1784768455270_3147f18fe8303f2f.png";

export const CHARACTER_LAYERING_QA_CLEAN_BACKGROUND_URL =
  "/generated-images/character_state_clean_background_1784768487157_abadb6a4d5aa81bf.png";

export const CHARACTER_CAPACITY_ACTIONS: CharacterStateCandidatePlan[] = [
  {
    id: "capacity_reimu_sorting_talismans",
    entityKind: "character",
    entityName: "博丽灵梦",
    interactionMode: "dialogue",
    characterId: "reimu_hakurei",
    characterName: "博丽灵梦",
    stateLabel: "跪坐整理符纸",
    visualDescription:
      "博丽灵梦，黑色长发、头戴大红蝴蝶结、身穿红白巫女服，跪坐在矮桌旁，双手正在整理由自己拿着的一小叠符纸。人物、符纸、衣袖和完整阴影全部留在本区域内。",
    dialogueContext: "灵梦正在整理御币和符纸，可以自然地抬头回应来客。",
    initiallyActive: false,
    placementRect: { x: 80, y: 300, width: 340, height: 580 },
  },
  {
    id: "capacity_reimu_raise_gohei",
    entityKind: "character",
    entityName: "博丽灵梦",
    interactionMode: "dialogue",
    characterId: "reimu_hakurei",
    characterName: "博丽灵梦",
    stateLabel: "抬御币察看异动",
    visualDescription:
      "同一位博丽灵梦，黑色长发、大红蝴蝶结和红白巫女服保持一致；她侧身站立，单手抬起御币，正在察看屋内的细微异动。人物、御币和完整阴影全部留在本区域内。",
    dialogueContext: "灵梦察觉到神社内部有轻微异动，正谨慎确认来源。",
    initiallyActive: false,
    placementRect: { x: 540, y: 300, width: 340, height: 580 },
  },
  {
    id: "capacity_reimu_read_old_book",
    entityKind: "character",
    entityName: "博丽灵梦",
    interactionMode: "dialogue",
    characterId: "reimu_hakurei",
    characterName: "博丽灵梦",
    stateLabel: "俯身查看红墨旧书",
    visualDescription:
      "同一位博丽灵梦，黑色长发、大红蝴蝶结和红白巫女服保持一致；她俯身查看一本由自己拿着的红墨旧书，动作自然且身体轮廓完整。人物、旧书和完整阴影全部留在本区域内。",
    dialogueContext: "灵梦正在核对一本旧书里的红墨记录，注意力集中但仍能交谈。",
    initiallyActive: false,
    placementRect: { x: 1000, y: 300, width: 340, height: 580 },
  },
  {
    id: "capacity_reimu_turn_at_door",
    entityKind: "character",
    entityName: "博丽灵梦",
    interactionMode: "dialogue",
    characterId: "reimu_hakurei",
    characterName: "博丽灵梦",
    stateLabel: "倚门回头搭话",
    visualDescription:
      "同一位博丽灵梦，黑色长发、大红蝴蝶结和红白巫女服保持一致；她自然倚在室内另一侧的木柱旁回头搭话，身体没有被门框遮断。人物和完整阴影全部留在本区域内。",
    dialogueContext: "灵梦正要离开里间，倚着木柱回头向来客补充一句话。",
    initiallyActive: false,
    placementRect: { x: 1460, y: 300, width: 340, height: 580 },
  },
];

export function makeCharacterCapacitySamples(sampleNumbers: number[] = [1, 2, 3]) {
  return ([2, 3, 4] as const).flatMap((stateCount) =>
    sampleNumbers.map((sampleNumber) => ({
      id: `capacity_${stateCount}_${sampleNumber}`,
      stateCount,
      sampleNumber,
      status: "queued" as const,
      verdict: "pending" as const,
    })),
  );
}

export async function loadCharacterCapacityReference() {
  const response = await fetch(CHARACTER_CAPACITY_REFERENCE_URL);
  if (!response.ok) throw new Error(`读取固定入口图失败：HTTP ${response.status}`);
  const blob = await response.blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("无法读取固定入口图。"));
    reader.readAsDataURL(blob);
  });
}
