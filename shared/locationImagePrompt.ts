export const LOCATION_VISUAL_BRIEF_BATCH_SIZE = 40;
export const MAX_LOCATION_IMAGE_PROMPT_CHARS = 12000;

export class LocationImagePromptBudgetError extends RangeError {
  constructor(length: number, label: string) {
    super(`${label}有 ${length} 个字符，超过 ${MAX_LOCATION_IMAGE_PROMPT_CHARS} 字符安全上限；请精简后重试，内容未被裁切。`);
    this.name = "LocationImagePromptBudgetError";
  }
}

export function normalizeLocationImagePrompt(value: unknown, label = "地点图片句") {
  const prompt = String(value ?? "").trim();
  if (prompt.length > MAX_LOCATION_IMAGE_PROMPT_CHARS) {
    throw new LocationImagePromptBudgetError(prompt.length, label);
  }
  return prompt;
}

export function previousLocationImagePrompt(location: {
  imagePromptHint?: unknown;
  previousImagePromptHint?: unknown;
}) {
  if (normalizeLocationImagePrompt(location.imagePromptHint)) return undefined;
  return normalizeLocationImagePrompt(location.previousImagePromptHint, "待重编的旧图片句") || undefined;
}
