import type { ScenarioWorldSourceMode } from "../types/game";
import { normalizeLocationImagePrompt } from "../../shared/locationImagePrompt";

function cleanPart(value: unknown, maxLength: number) {
  return String(value ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

export function buildLocationIdentityLabel(params: {
  mode?: ScenarioWorldSourceMode | unknown;
  sourceName?: unknown;
  locationName?: unknown;
}) {
  const sourceName = cleanPart(params.sourceName, 120);
  const locationName = cleanPart(params.locationName, 120);
  if (!locationName) return "";
  if (params.mode === "fanwork" && sourceName) {
    return `《${sourceName}》中的“${locationName}”`;
  }
  return `“${locationName}”`;
}

export function ensureLocationIdentityInImagePrompt(params: {
  prompt: string;
  mode?: ScenarioWorldSourceMode | unknown;
  sourceName?: unknown;
  locationName?: unknown;
}) {
  const prompt = normalizeLocationImagePrompt(params.prompt);
  const identity = buildLocationIdentityLabel(params);
  if (!prompt || !identity) return prompt;
  const sourceName = cleanPart(params.sourceName, 120);
  const locationName = cleanPart(params.locationName, 120);
  const needsSource = params.mode === "fanwork" && Boolean(sourceName) && !prompt.includes(sourceName);
  const hasLocation = Boolean(locationName) && prompt.includes(locationName);
  if (hasLocation && !needsSource) return prompt;
  return normalizeLocationImagePrompt(`当前地点是${identity}。\n${prompt}`);
}
