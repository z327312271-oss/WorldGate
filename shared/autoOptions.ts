/** Drafts are UI metadata, never player turns or consequences. */
export const AUTO_OPTIONS_GUIDE =
  "根据玩家身份和刚才可见的细节，给出4条走向不同、可以直接发出的玩家短回复（每条不超过40字）。可以说话，也可以用括号写动作；不要编号、解释、预演结果或泄露未知信息。这些只是候选，不算正文字数，也不写进正文、场记或后果。";
export const AUTO_OPTIONS_MARKER = `每轮正文结束后单独写一行 [[CHOICES:回复一|回复二|回复三|回复四]]。${AUTO_OPTIONS_GUIDE}`;
export const AUTO_OPTIONS_JSON = `在 JSON 顶层另加 quickChoices 字符串数组。${AUTO_OPTIONS_GUIDE}`;

export function autoOptionsEnabled(request: {
  settings?: { autoOptions?: boolean };
  stageHarness?: { allowQuickChoices?: boolean };
}) {
  return request?.settings?.autoOptions !== false && request?.stageHarness?.allowQuickChoices !== false;
}

export function normalizeAutoOptions(raw: unknown): string[] {
  const options = new Set<string>();
  if (!Array.isArray(raw)) return [];
  for (const value of raw) {
    if (typeof value !== "string") continue;
    const text = value.trim().replace(/^[1-4一二三四][.、)）]\s*/, "").replace(/^[「『"“]|[」』"”]$/g, "").trim();
    if (!text || text.length > 40 || /[\r\n<>\[\]|｜]/.test(text)) continue;
    options.add(text);
    if (options.size === 4) break;
  }
  return [...options];
}
