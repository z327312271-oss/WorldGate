export const IMAGE_PROMPT_QUALITY_RULE = "不要假细节、假纹理。";
// Keep the generated style-reference library available, but do not upload
// those images to later image requests until the reference workflow is proven.
export const IMAGE_STYLE_REFERENCE_INPUTS_ENABLED = false;

/** Keep the quality boundary close to the visible subject and style. */
export function placeImagePromptQualityAfterStyle(prompt: string): string {
  const cleanPrompt = String(prompt || "").trim();
  if (!cleanPrompt || cleanPrompt.includes(IMAGE_PROMPT_QUALITY_RULE)) return cleanPrompt;

  const styleSentence = /[^。！？.!?\n]*?(?:画风|风格)(?!参考)[^。！？.!?\n]*?(?:[。！？.!?]|(?=\n|$))/u;
  const match = cleanPrompt.match(styleSentence);
  if (!match || match.index === undefined) {
    return `${cleanPrompt}\n${IMAGE_PROMPT_QUALITY_RULE}`.trim();
  }

  const insertAt = match.index + match[0].length;
  return [
    cleanPrompt.slice(0, insertAt).trimEnd(),
    IMAGE_PROMPT_QUALITY_RULE,
    cleanPrompt.slice(insertAt).trimStart(),
  ]
    .filter(Boolean)
    .join("\n");
}
