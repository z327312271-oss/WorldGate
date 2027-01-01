import type {
  Scenario,
  ScenarioOpeningFirstMomentEvent,
  ScenarioOpeningFirstMomentPresentation,
  ScenarioOpeningFirstMomentTargetType,
} from "../types/game";

export const OPENING_FIRST_MOMENT_DEFAULT_DELAY_MS = 800;

const targetTypes: ScenarioOpeningFirstMomentTargetType[] = [
  "auto",
  "character",
  "item",
  "mechanism",
  "clue",
  "region",
];

const presentations: ScenarioOpeningFirstMomentPresentation[] = [
  "dialogue",
  "inspect",
  "event_prompt",
  "camera_only",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function cleanText(value: unknown, maxLength: number) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function normalizeTargetType(value: unknown): ScenarioOpeningFirstMomentTargetType {
  return targetTypes.includes(value as ScenarioOpeningFirstMomentTargetType)
    ? (value as ScenarioOpeningFirstMomentTargetType)
    : "auto";
}

function normalizePresentation(
  value: unknown,
  targetType: ScenarioOpeningFirstMomentTargetType,
): ScenarioOpeningFirstMomentPresentation {
  if (presentations.includes(value as ScenarioOpeningFirstMomentPresentation)) {
    return value as ScenarioOpeningFirstMomentPresentation;
  }
  return targetType === "character" ? "dialogue" : "event_prompt";
}

function normalizeDelayMs(value: unknown) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return OPENING_FIRST_MOMENT_DEFAULT_DELAY_MS;
  return Math.max(0, Math.min(5000, Math.round(numeric)));
}

export function normalizeOpeningPerformanceLines(value: unknown, fallback?: unknown) {
  const rawValue =
    Array.isArray(value) && value.length ? value : String(fallback || value || "").split(/\n+/);
  const rawLines = Array.isArray(rawValue)
    ? rawValue
    : String(rawValue || "")
        .split(/\n+/)
        .map((line) => line.trim());
  const lines = rawLines
    .map((line) => cleanText(line, 260))
    .filter(Boolean)
    .slice(0, 6);
  if (lines.length) return lines;
  const fallbackLine = cleanText(fallback, 260);
  return fallbackLine ? [fallbackLine] : [];
}

export function createDefaultOpeningFirstMomentEvent(): ScenarioOpeningFirstMomentEvent {
  return {
    enabled: false,
    targetType: "auto",
    presentation: "event_prompt",
    delayMs: OPENING_FIRST_MOMENT_DEFAULT_DELAY_MS,
    waitForPlayerStart: true,
    lines: [],
  };
}

export function normalizeOpeningFirstMomentEvent(
  value: unknown,
): ScenarioOpeningFirstMomentEvent | undefined {
  if (!isRecord(value)) return undefined;

  const targetType = normalizeTargetType(value.targetType);
  const lines = normalizeOpeningPerformanceLines(value.lines, value.line);
  return {
    enabled: value.enabled === true,
    targetType,
    targetProfileId: cleanText(value.targetProfileId, 100) || undefined,
    targetHotspotId: cleanText(value.targetHotspotId, 140) || undefined,
    targetName: cleanText(value.targetName, 120) || undefined,
    title: cleanText(value.title, 80) || undefined,
    line: lines.join("\n") || cleanText(value.line, 420) || undefined,
    lines,
    presentation: normalizePresentation(value.presentation, targetType),
    delayMs: normalizeDelayMs(value.delayMs),
    waitForPlayerStart: value.waitForPlayerStart !== false,
  };
}

export function normalizeScenarioOpeningFirstMoment(
  scenario: Scenario,
): ScenarioOpeningFirstMomentEvent | undefined {
  return normalizeOpeningFirstMomentEvent(scenario.openingFirstMomentEvent);
}
