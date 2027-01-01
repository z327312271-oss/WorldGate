import type { GameSettings } from "../config/defaultSettings";
export function configured(settings: GameSettings, target: "text" | "image") {
  const fields =
    target === "text"
      ? [settings.textBaseUrl, settings.textApiKey, settings.textModel]
      : settings.imageApiType === "novelai"
        ? [settings.naiBaseUrl, settings.naiApiKey, settings.naiModel]
        : [settings.imageBaseUrl, settings.imageApiKey, settings.imageModel];
  return fields.every((v) => !!v?.trim());
}
export function textConnection({
  textApiType,
  textBaseUrl,
  textApiKey,
  textModel,
}: GameSettings) {
  return { textApiType, textBaseUrl, textApiKey, textModel };
}

// Only the selected public model ID and host belong in the storybook, never a URL or key.
export function storyModelLabel({ textApiType, textBaseUrl, textModel }: Pick<GameSettings, "textApiType" | "textBaseUrl" | "textModel">) {
  if (textApiType !== "custom") return "gemini-3.5-flash · Google";
  const model = textModel?.trim() || "";
  const safe = (value: string) => !/(?:sk-|AIza|Bearer|[a-zA-Z0-9_]{32,})/i.test(value);
  const parts: string[] = [];
  if (/^[a-zA-Z0-9][a-zA-Z0-9._:/+ -]{0,79}$/.test(model) && safe(model) && !model.includes("://")) {
    parts.push(model);
  }
  try {
    const url = new URL(textBaseUrl);
    if (/^https?:$/.test(url.protocol) && safe(url.hostname)) parts.push(url.hostname);
  } catch { /* Never echo a malformed address. */ }
  return parts.join(" · ") || "请检查文本模型设置";
}
