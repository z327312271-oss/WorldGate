export const DEFAULT_TEXT_CONTEXT_TOKEN_LIMIT = 25000;
export const DEFAULT_TEXT_SUMMARY_TRIGGER_TOKENS = 18000;

export const MIN_TEXT_CONTEXT_TOKEN_LIMIT = 8000;
export const MAX_TEXT_CONTEXT_TOKEN_LIMIT = 250000;
export const MIN_TEXT_SUMMARY_TRIGGER_TOKENS = 4000;
const MIN_OUTPUT_RESERVE_TOKENS = 2000;
const MAX_OUTPUT_RESERVE_TOKENS = 6000;
const SUMMARY_TRIGGER_HEADROOM_TOKENS = 2000;

export interface TextContextBudgetSettings {
  textContextTokenLimit?: unknown;
  textSummaryTriggerTokens?: unknown;
}

export interface TextContextBudget {
  contextTokenLimit: number;
  summaryTriggerTokens: number;
  outputReserveTokens: number;
  modelInputTokenLimit: number;
  summaryTargetTokens: number;
  recentRawKeepTokens: number;
  sceneHistoryTokenBudget: number;
  eventBoardTokenBudget: number;
}

function clampInteger(value: unknown, fallback: number, min: number, max: number) {
  const number = Math.floor(Number(value));
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}

export function normalizeTextContextTokenLimit(value: unknown) {
  return clampInteger(
    value,
    DEFAULT_TEXT_CONTEXT_TOKEN_LIMIT,
    MIN_TEXT_CONTEXT_TOKEN_LIMIT,
    MAX_TEXT_CONTEXT_TOKEN_LIMIT,
  );
}

export function normalizeTextSummaryTriggerTokens(
  value: unknown,
  contextTokenLimit = DEFAULT_TEXT_CONTEXT_TOKEN_LIMIT,
) {
  const normalizedLimit = normalizeTextContextTokenLimit(contextTokenLimit);
  const maxTrigger = Math.max(
    MIN_TEXT_SUMMARY_TRIGGER_TOKENS,
    normalizedLimit - SUMMARY_TRIGGER_HEADROOM_TOKENS,
  );
  const fallback = Math.min(DEFAULT_TEXT_SUMMARY_TRIGGER_TOKENS, maxTrigger);
  return clampInteger(
    value,
    fallback,
    MIN_TEXT_SUMMARY_TRIGGER_TOKENS,
    maxTrigger,
  );
}

export function deriveTextContextBudget(
  settings?: TextContextBudgetSettings | null,
): TextContextBudget {
  const contextTokenLimit = normalizeTextContextTokenLimit(
    settings?.textContextTokenLimit,
  );
  const summaryTriggerTokens = normalizeTextSummaryTriggerTokens(
    settings?.textSummaryTriggerTokens,
    contextTokenLimit,
  );
  const outputReserveTokens = clampInteger(
    Math.round(contextTokenLimit * 0.15),
    MIN_OUTPUT_RESERVE_TOKENS,
    MIN_OUTPUT_RESERVE_TOKENS,
    MAX_OUTPUT_RESERVE_TOKENS,
  );
  const modelInputTokenLimit = Math.max(
    MIN_TEXT_SUMMARY_TRIGGER_TOKENS,
    contextTokenLimit - outputReserveTokens,
  );
  const summaryTargetTokens = clampInteger(
    Math.round(contextTokenLimit * 0.08),
    1200,
    800,
    2400,
  );
  const recentRawKeepTokens = clampInteger(
    Math.round(contextTokenLimit * 0.3),
    8000,
    4000,
    14000,
  );
  const sceneHistoryTokenBudget = clampInteger(
    Math.round(summaryTriggerTokens * 0.35),
    8000,
    2400,
    32000,
  );
  const eventBoardTokenBudget = clampInteger(
    Math.round(summaryTriggerTokens * 0.18),
    3000,
    1200,
    12000,
  );

  return {
    contextTokenLimit,
    summaryTriggerTokens,
    outputReserveTokens,
    modelInputTokenLimit,
    summaryTargetTokens,
    recentRawKeepTokens,
    sceneHistoryTokenBudget,
    eventBoardTokenBudget,
  };
}

export function estimateTextTokens(value: unknown): number {
  const text =
    typeof value === "string"
      ? value
      : (() => {
          try {
            return JSON.stringify(value ?? "");
          } catch {
            return String(value ?? "");
          }
        })();
  if (!text) return 0;
  let ascii = 0;
  let nonAscii = 0;
  for (const char of text) {
    if (char.charCodeAt(0) <= 0x7f) ascii += 1;
    else nonAscii += 1;
  }
  return Math.ceil(ascii / 4 + nonAscii * 0.75);
}

export function tokenCountToK(tokens: unknown) {
  const number = Math.max(1, Math.round(Number(tokens || 0) / 1000));
  return `${number}k`;
}
