/** Prompt minimum for visible prose, not a token budget. Zero selects the default. */
export const DEFAULT_DIALOGUE_CHARS = 400;
export const MAX_DIALOGUE_CHARS = 1000;

/**
 * Reasoning effort hint for live character dialogue (`/chat/completions`).
 * - "low" (default): cuts 20–40s hidden-thinking stalls on reasoning models while staying compatible.
 * - "minimal": fastest first-token latency on models that support minimal reasoning.
 * - "": omit parameter and let the upstream model use its own default.
 * Note: "none" is intentionally excluded because live benchmarks showed it stalls on gpt-5.6-sol / gpt-6.3-astra.
 */
export type DialogueReasoningEffort = "" | "low" | "minimal";
export const DEFAULT_DIALOGUE_REASONING_EFFORT: DialogueReasoningEffort = "low";

export function normalizeDialogueReasoningEffort(
  value: unknown,
  fallback: DialogueReasoningEffort = DEFAULT_DIALOGUE_REASONING_EFFORT,
): DialogueReasoningEffort {
  if (value === undefined || value === null) return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (normalized === "" || normalized === "default" || normalized === "off") return "";
  if (normalized === "low" || normalized === "minimal") return normalized;
  return fallback;
}

/** Sentinel selectedParticipantId indicating the player is speaking to everyone on stage. */
export const GROUP_ADDRESSEE_ID = "__all__";

export function dialogueCharTarget(value: unknown): number {
  if (typeof value !== "number" && typeof value !== "string") return 0;
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(MAX_DIALOGUE_CHARS, Math.max(0, Math.round(n))) : 0;
}

export const DIALOGUE_STYLES = {
  conversation: { label: "对话为主", hint: "以台词推进，只写必要的动作和环境变化。" },
  minimal: { label: "极简台词", hint: "不铺景，只保留极少的必要动作。" },
  narrative: { label: "叙事展开", hint: "让对话、动作和周围发生的事共同推进故事。" },
} as const;
export type DialogueStyle = keyof typeof DIALOGUE_STYLES;
export const DEFAULT_DIALOGUE_STYLE: DialogueStyle = "conversation";

export function normalizeDialogueStyle(value: unknown): DialogueStyle {
  return value === "minimal" || value === "narrative" ? value : DEFAULT_DIALOGUE_STYLE;
}

export function dialogueMinimum(target: number, style: DialogueStyle): number {
  return dialogueCharTarget(target) || (style === "minimal" ? 0 : DEFAULT_DIALOGUE_CHARS);
}

const styleInstructions: Record<DialogueStyle, string> = {
  conversation: "让人物用自己的话接住眼前的话头。台词能听出的情绪，不再用旁白解释。只在动作改变了局面、或眼前的变化会影响这段交谈时，简短写一笔。",
  minimal: "直接写人物说出口的台词，不铺景、不写旁白。只有不写就听不懂这句话时，才单独补一句极短的动作。",
  narrative: "把这次交谈写成一段正在发生的故事。让人物手头的事、动作与周围的变化穿插在对话里，写出话里没说的部分。",
};

export function dialogueLengthInstruction(target: number, preference?: unknown, headpat = false): string {
  const style = normalizeDialogueStyle(preference);
  const minimum = dialogueMinimum(target, style);
  return [
    `- ${styleInstructions[style]}`,
    headpat
      ? "- 顺着当下自然回应，一两句话也可以，不设字数下限。"
      : minimum
        ? `- 本轮可见正文至少 ${minimum} 字。所有人物合计，不含姓名标签、表情和幕后场记。`
        : "- 不设字数下限。该说的话说完就停。",
    "- 所有台词都用「……」包住并单独成行。话少的人不必硬凑台词，也别靠反复写动作、景物凑字数。",
    "- 严守基本防抢边界：只写当前场景、旁白与在场人物自己的反应和台词，绝不替来访者说话、提问、追问、回答、表态、做动作或做决定，也不描写来访者的心理、感受或评价；不要假装来访者在中间插话或帮对方接答，说完自然停下，把回应空间留给来访者。",
  ].join("\n");
}
