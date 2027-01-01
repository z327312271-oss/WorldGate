import type { GameSettings, RuntimePromptPatch } from "../config/defaultSettings";
import {
  AI_CONTENT_RULES,
  activeRulebookScopes,
  validRulebookScopes,
  AI_RULEBOOK_CATEGORIES,
  AI_RULEBOOK_CUSTOM_PATCH_PREFIX,
  AI_RULEBOOK_PATCH_PREFIX,
  AI_RULEBOOK_SCOPES,
  getAiContentRulePrimaryMatch,
  getAiRulebookCategoryPatchId,
  getAiRulebookPatchId,
  isAiRulebookCustomPatch,
  isAiRulebookPatchId,
  type AiContentRule,
  type AiRulebookCategoryId,
  type AiRulebookScopeId,
} from "../../shared/aiContentRules";

export type AiRulebookRule = AiContentRule;
export type AiRulebookEntry = AiContentRule & {
  custom: boolean;
  order: number;
};

export const AI_RULEBOOK_RULES = AI_CONTENT_RULES;
export { AI_RULEBOOK_CATEGORIES, AI_RULEBOOK_SCOPES, getAiRulebookPatchId };

function getPatchById(settings: GameSettings, id: string) {
  return (settings.runtimePromptPatches || []).find((patch) => patch.id === id) || null;
}

function getCustomEntry(patch: RuntimePromptPatch, fallbackOrder: number): AiRulebookEntry | null {
  if (!isAiRulebookCustomPatch(patch)) return null;
  const category = AI_RULEBOOK_CATEGORIES.find((item) => item.id === patch.rulebookCategory);
  if (!category) return null;
  const scopeIds = activeRulebookScopes(patch.rulebookScopeIds);
  return {
    id: patch.id,
    category: category.id,
    title: patch.name ?? "自定义规则",
    description: "玩家添加的内容规则。",
    scopeIds,
    defaultContent: "",
    custom: true,
    order: Number.isFinite(patch.rulebookOrder) ? Number(patch.rulebookOrder) : fallbackOrder,
  };
}

export function getAiRulebookEntries(settings: GameSettings, categoryId: AiRulebookCategoryId) {
  const systemEntries = AI_CONTENT_RULES
    .filter((rule) => rule.category === categoryId)
    .map((rule, index): AiRulebookEntry => {
      const patch = getAiRulebookPatch(settings, rule);
      const scopeIds = activeRulebookScopes(patch?.rulebookScopeIds, rule.scopeIds);
      return {
        ...rule,
        scopeIds,
        custom: false,
        order: Number.isFinite(patch?.rulebookOrder) ? Number(patch?.rulebookOrder) : index * 100,
      };
    });
  const customEntries = (settings.runtimePromptPatches || [])
    .map((patch, index) => getCustomEntry(patch, 10000 + index * 100))
    .filter((entry): entry is AiRulebookEntry => Boolean(entry && entry.category === categoryId));
  return [...systemEntries, ...customEntries].sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, "zh-CN"));
}

export function getAiRulebookPatch(settings: GameSettings, rule: AiRulebookRule) {
  return getPatchById(settings, getAiRulebookPatchId(rule.id));
}

export function getAiRulebookEntryPatch(settings: GameSettings, entry: AiRulebookEntry) {
  return getPatchById(settings, entry.custom ? entry.id : getAiRulebookPatchId(entry.id));
}

function getSystemRuleContent(rule: AiRulebookRule, patch: RuntimePromptPatch | null) {
  if (!patch || patch.rulebookUsesDefault) return rule.defaultContent;
  const customContent = String(patch.content || "").trim();
  if (patch.mode === "append") {
    return [rule.defaultContent, customContent && "【原有自定义要求】", customContent]
      .filter(Boolean)
      .join("\n");
  }
  return patch.content;
}

export function getAiRulebookContent(settings: GameSettings, rule: AiRulebookRule) {
  return getSystemRuleContent(rule, getAiRulebookPatch(settings, rule));
}

export function getAiRulebookEntryContent(settings: GameSettings, entry: AiRulebookEntry) {
  const patch = getAiRulebookEntryPatch(settings, entry);
  if (entry.custom) return String(patch?.content || "");
  return getSystemRuleContent(entry, patch);
}

export function isAiRulebookEntryEnabled(settings: GameSettings, entry: AiRulebookEntry) {
  return getAiRulebookEntryPatch(settings, entry)?.enabled !== false;
}

function replacePatch(settings: GameSettings, nextPatch: RuntimePromptPatch) {
  const source = settings.runtimePromptPatches || [];
  const exists = source.some((patch) => patch.id === nextPatch.id);
  return {
    ...settings,
    runtimePromptPatches: exists
      ? source.map((patch) => (patch.id === nextPatch.id ? nextPatch : patch))
      : [...source, nextPatch],
  };
}

export function updateAiRulebookPatch(
  settings: GameSettings,
  rule: AiRulebookRule,
  update: Pick<RuntimePromptPatch, "content" | "enabled">,
) {
  const existing = getAiRulebookPatch(settings, rule);
  const primaryMatch = getAiContentRulePrimaryMatch(rule);
  return replacePatch(settings, {
    id: getAiRulebookPatchId(rule.id),
    name: rule.title,
    target: primaryMatch.target,
    mode: "replace",
    match: primaryMatch.match,
    content: update.content,
    enabled: update.enabled,
    rulebookCategory: rule.category,
    rulebookScopeIds: existing?.rulebookScopeIds || rule.scopeIds,
    rulebookOrder: existing?.rulebookOrder,
    rulebookUsesDefault: false,
  });
}

export function updateAiRulebookEntry(
  settings: GameSettings,
  entry: AiRulebookEntry,
  update: {
    title?: string;
    content?: string;
    enabled?: boolean;
    scopeIds?: AiRulebookScopeId[];
  },
) {
  const existing = getAiRulebookEntryPatch(settings, entry);
  const primaryMatch = getAiContentRulePrimaryMatch(entry);
  const scopeIds = update.scopeIds ?? existing?.rulebookScopeIds ?? entry.scopeIds;
  return replacePatch(settings, {
    id: entry.custom ? entry.id : getAiRulebookPatchId(entry.id),
    name: entry.custom ? String(update.title ?? entry.title).slice(0, 80) : entry.title,
    target: entry.custom ? "all" : primaryMatch.target,
    mode: update.content === undefined && existing ? existing.mode : "replace",
    match: entry.custom ? "" : primaryMatch.match,
    content: update.content ?? existing?.content ?? "",
    enabled: update.enabled ?? existing?.enabled ?? true,
    rulebookCategory: entry.category,
    rulebookScopeIds: scopeIds,
    rulebookCustom: entry.custom || undefined,
    rulebookOrder: existing?.rulebookOrder ?? entry.order,
    rulebookUsesDefault: entry.custom ? false : update.content === undefined && (existing?.rulebookUsesDefault ?? !existing),
  });
}

export function resetAiRulebookPatch(settings: GameSettings, rule: AiRulebookRule) {
  const id = getAiRulebookPatchId(rule.id);
  return {
    ...settings,
    runtimePromptPatches: (settings.runtimePromptPatches || []).filter((patch) => patch.id !== id),
  };
}

export function createAiRulebookCustomEntryId() {
  const suffix = globalThis.crypto?.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  return `${AI_RULEBOOK_CUSTOM_PATCH_PREFIX}${suffix}`;
}

export function addAiRulebookCustomEntry(
  settings: GameSettings,
  categoryId: AiRulebookCategoryId,
  id = createAiRulebookCustomEntryId(),
) {
  const category = AI_RULEBOOK_CATEGORIES.find((item) => item.id === categoryId) || AI_RULEBOOK_CATEGORIES[0];
  const entries = getAiRulebookEntries(settings, category.id);
  const order = (entries.at(-1)?.order ?? 0) + 100;
  return replacePatch(settings, {
    id,
    name: "新规则",
    target: "all",
    mode: "replace",
    match: "",
    content: "",
    enabled: true,
    rulebookCategory: category.id,
    rulebookScopeIds: category.defaultScopeIds,
    rulebookCustom: true,
    rulebookOrder: order,
    rulebookUsesDefault: false,
  });
}

export function deleteAiRulebookCustomEntry(settings: GameSettings, entry: AiRulebookEntry) {
  if (!entry.custom) return settings;
  return {
    ...settings,
    runtimePromptPatches: (settings.runtimePromptPatches || []).filter((patch) => patch.id !== entry.id),
  };
}

export function isAiRulebookCategoryEnabled(settings: GameSettings, categoryId: AiRulebookCategoryId) {
  return getPatchById(settings, getAiRulebookCategoryPatchId(categoryId))?.enabled !== false;
}

export function setAiRulebookCategoryEnabled(
  settings: GameSettings,
  categoryId: AiRulebookCategoryId,
  enabled: boolean,
) {
  const category = AI_RULEBOOK_CATEGORIES.find((item) => item.id === categoryId) || AI_RULEBOOK_CATEGORIES[0];
  return replacePatch(settings, {
    id: getAiRulebookCategoryPatchId(category.id),
    name: `${category.title}总开关`,
    target: "all",
    mode: "append",
    match: "",
    content: "",
    enabled,
    rulebookCategory: category.id,
  });
}

export function moveAiRulebookEntry(
  settings: GameSettings,
  categoryId: AiRulebookCategoryId,
  entryId: string,
  direction: -1 | 1,
  visibleIds?: string[],
) {
  const entries = getAiRulebookEntries(settings, categoryId);
  const index = entries.findIndex((entry) => entry.id === entryId);
  const neighbor = visibleIds && visibleIds[visibleIds.indexOf(entryId) + direction];
  const swapIndex = visibleIds ? entries.findIndex(entry => entry.id === neighbor) : index + direction;
  if (index < 0 || swapIndex < 0 || swapIndex >= entries.length) return settings;
  [entries[index], entries[swapIndex]] = [entries[swapIndex], entries[index]];
  return entries.reduce((current, entry, orderIndex) => {
    const existing = getAiRulebookEntryPatch(current, entry);
    const next = updateAiRulebookEntry(current, entry, {});
    const patchId = entry.custom ? entry.id : getAiRulebookPatchId(entry.id);
    return {
      ...next,
      runtimePromptPatches: (next.runtimePromptPatches || []).map((patch) => patch.id === patchId
        ? {
            ...patch,
            rulebookOrder: orderIndex * 100,
            rulebookUsesDefault: entry.custom ? false : (existing?.rulebookUsesDefault ?? !existing),
          }
        : patch),
    };
  }, settings);
}

export type AiRulebookExportPayload = {
  format: "world-gate-ai-rulebook";
  version: 1;
  exportedAt: string;
  patches: RuntimePromptPatch[];
};

export function exportAiRulebookData(settings: GameSettings): AiRulebookExportPayload {
  const patches = (settings.runtimePromptPatches || [])
    .filter((patch) => patch && isAiRulebookPatchId(patch.id))
    .map((patch) => ({ ...patch }));
  return {
    format: "world-gate-ai-rulebook",
    version: 1,
    exportedAt: new Date().toISOString(),
    patches,
  };
}

export function importAiRulebookData(
  settings: GameSettings,
  raw: unknown,
): { ok: true; settings: GameSettings; importedCount: number } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "文件格式无效：请导入 AI 规则书 JSON 文件。" };
  }
  const record = raw as Record<string, unknown>;
  const rawPatches = Array.isArray(record.patches)
    ? record.patches
    : Array.isArray(record.runtimePromptPatches)
      ? record.runtimePromptPatches
      : null;
  if (!rawPatches) {
    return { ok: false, error: "未找到有效的规则书条目（patches 数组）。" };
  }
  const validTargets = new Set<RuntimePromptPatch["target"]>(["all", "text", "image"]);
  const validModes = new Set<RuntimePromptPatch["mode"]>(["append", "replace"]);

  const normalizedIncoming: RuntimePromptPatch[] = [];
  const seenIds = new Set<string>();
  for (const item of rawPatches) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const p = item as Record<string, unknown>;
    const id = String(p.id || "").trim();
    if (!id.startsWith(AI_RULEBOOK_PATCH_PREFIX) || seenIds.has(id)) continue;
    seenIds.add(id);
    const category = AI_RULEBOOK_CATEGORIES.find(c => c.id === p.rulebookCategory)?.id;
    const scopeIds = validRulebookScopes(p.rulebookScopeIds);
    const target =
      typeof p.target === "string" && validTargets.has(p.target as RuntimePromptPatch["target"])
        ? (p.target as RuntimePromptPatch["target"])
        : "all";
    const mode =
      typeof p.mode === "string" && validModes.has(p.mode as RuntimePromptPatch["mode"])
        ? (p.mode as RuntimePromptPatch["mode"])
        : "replace";
    normalizedIncoming.push({
      id,
      name: String(p.name || "规则条目").trim().slice(0, 80) || "规则条目",
      target,
      mode,
      match: String(p.match || "").trim().slice(0, 120),
      content: String(p.content || "").slice(0, 12000),
      enabled: p.enabled !== false,
      ...(category ? { rulebookCategory: category } : {}),
      ...(Array.isArray(p.rulebookScopeIds) ? { rulebookScopeIds: scopeIds } : {}),
      ...(p.rulebookCustom === true ? { rulebookCustom: true } : {}),
      ...(Number.isFinite(Number(p.rulebookOrder)) ? { rulebookOrder: Number(p.rulebookOrder) } : {}),
      ...(typeof p.rulebookUsesDefault === "boolean" ? { rulebookUsesDefault: p.rulebookUsesDefault } : {}),
    });
  }

  if (rawPatches.length > 0 && normalizedIncoming.length === 0) {
    return { ok: false, error: "文件中没有可导入的 AI 规则书条目。" };
  }

  // 仅替换 ai_rulebook_* 条目与分类开关，不影响其他运行时补丁或 API 设置。
  const preservedOtherPatches = (settings.runtimePromptPatches || []).filter(
    (patch) => patch && !isAiRulebookPatchId(patch.id),
  );
  return {
    ok: true,
    settings: {
      ...settings,
      runtimePromptPatches: [...preservedOtherPatches, ...normalizedIncoming],
    },
    importedCount: normalizedIncoming.length,
  };
}
