import { dialogueCharTarget } from "./dialogueLength";
import {
  AI_CONTENT_RULES,
  AI_RULEBOOK_CATEGORIES,
  activeRulebookScopes,
  doesAiRulebookScopeMatch,
  getAiRulebookCategoryPatchId,
  getAiRulebookPatchId,
  isAiRulebookCustomPatch,
  type AiContentRule,
  type AiRulebookCategoryId,
} from "./aiContentRules";

function getEditableContentRule(settings: any, rule: AiContentRule, mode: "all" | "custom-only" = "all") {
  const patches = Array.isArray(settings?.runtimePromptPatches) ? settings.runtimePromptPatches : [];
  const patch = patches.find((item: any) => item?.id === getAiRulebookPatchId(rule.id));
  if (patch?.enabled === false) return "";
  if (!patch || patch.rulebookUsesDefault === true) return rule.defaultContent;

  const customContent = String(patch.content || "").trim();
  if (patch.mode === "append") {
    if (mode === "custom-only") return customContent;
    return [rule.defaultContent, customContent && "【原有自定义要求】", customContent]
      .filter(Boolean)
      .join("\n");
  }
  return customContent;
}

function isRulebookCategoryEnabled(settings: any, categoryId: AiRulebookCategoryId) {
  const patches = Array.isArray(settings?.runtimePromptPatches) ? settings.runtimePromptPatches : [];
  return (
    patches.find((patch: any) => patch?.id === getAiRulebookCategoryPatchId(categoryId))?.enabled !== false
  );
}

type RuleSection = {
  id: string;
  category: AiRulebookCategoryId;
  title: string;
  content: string;
  order: number;
};

export type RuntimePromptMeta = {
  target: "text" | "image";
  label?: string;
  promptId?: string;
  rulebookInsertBefore?: string;
  rulebookMode?: "all" | "custom-only";
  liveDialogue?: boolean;
};

export function resolveRulebookSections(settings: any, meta: RuntimePromptMeta) {
  const patches = Array.isArray(settings?.runtimePromptPatches) ? settings.runtimePromptPatches : [];
  const categoryOrder = new Map(AI_RULEBOOK_CATEGORIES.map((category, index) => [category.id, index]));
  const customLength = meta.liveDialogue && dialogueCharTarget(settings?.dialogueCharTarget);
  const systemSections = AI_CONTENT_RULES.map((rule) => {
    if (!isRulebookCategoryEnabled(settings, rule.category)) return null;
    const patch = patches.find((item: any) => item?.id === getAiRulebookPatchId(rule.id));
    if (
      meta.rulebookMode === "custom-only" &&
      (!patch || patch.rulebookUsesDefault === true || !String(patch.content || "").trim())
    ) {
      return null;
    }
    const scopeIds = activeRulebookScopes(patch?.rulebookScopeIds, rule.scopeIds);
    if (!scopeIds.some((scopeId) => doesAiRulebookScopeMatch(scopeId, meta))) return null;
    // Replace conflicting stock pacing only; keep player replacements and additions.
    const liveContent = meta.liveDialogue
      ? rule.liveDialogueContent ?? (customLength ? rule.customLengthContent : undefined)
      : undefined;
    const scopedRule = liveContent === undefined ? rule : { ...rule, defaultContent: liveContent };
    const content = getEditableContentRule(settings, scopedRule, meta.rulebookMode);
    if (!content) return null;
    return {
      id: rule.id,
      category: rule.category,
      title: rule.title,
      content,
      order:
        (categoryOrder.get(rule.category) || 0) * 100000 +
        (Number.isFinite(patch?.rulebookOrder)
          ? Number(patch.rulebookOrder)
          : AI_CONTENT_RULES.filter((item) => item.category === rule.category).indexOf(rule) * 100),
    };
  }).filter(Boolean) as RuleSection[];
  const customSections = patches
    .map((patch: any, index: number) => {
      if (!isAiRulebookCustomPatch(patch) || patch?.enabled === false) return null;
      const category = AI_RULEBOOK_CATEGORIES.find((item) => item.id === patch.rulebookCategory);
      if (!category || !isRulebookCategoryEnabled(settings, category.id)) return null;
      const scopeIds = activeRulebookScopes(patch.rulebookScopeIds);
      if (!scopeIds.some((scopeId) => doesAiRulebookScopeMatch(scopeId, meta))) return null;
      const content = String(patch.content || "").trim();
      if (!content) return null;
      return {
        id: String(patch.id),
        category: category.id,
        title: String(patch.name || "").trim() || "自定义规则",
        content,
        order:
          (categoryOrder.get(category.id) || 0) * 100000 +
          (Number.isFinite(patch.rulebookOrder) ? Number(patch.rulebookOrder) : 10000 + index * 100),
      };
    })
    .filter(Boolean) as RuleSection[];
  return [...systemSections, ...customSections].sort(
    (a, b) => a.order - b.order || a.title.localeCompare(b.title, "zh-CN"),
  );
}
