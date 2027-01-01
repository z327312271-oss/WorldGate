import { isAiRulebookPatchId } from "../shared/aiContentRules";
import { resolveRulebookSections, type RuntimePromptMeta } from "../shared/rulebookSections";

function injectEditableContentRules(settings: any, prompt: string, meta: RuntimePromptMeta) {
  const sections = resolveRulebookSections(settings, meta)
    .map((section) => `[${section.title}]\n${section.content}`);

  if (!sections.length) return String(prompt || "");
  const rulebook = [
    "[创作规则]",
    "请按下面的规则完成正文交代的工作。具体资料和最终格式以正文为准。",
    ...sections,
  ].join("\n\n");
  const sourcePrompt = String(prompt || "");
  const insertBefore = String(meta.rulebookInsertBefore || "").trim();
  if (insertBefore) {
    const markerIndex = sourcePrompt.indexOf(insertBefore);
    if (markerIndex >= 0) {
      return [
        sourcePrompt.slice(0, markerIndex).trimEnd(),
        rulebook,
        sourcePrompt.slice(markerIndex).trimStart(),
      ].filter(Boolean).join("\n\n");
    }
  }
  return [sourcePrompt, rulebook].filter(Boolean).join("\n\n");
}

export function applyRuntimePromptPatches(
  settings: any,
  prompt: string,
  meta: RuntimePromptMeta,
) {
  const patches = Array.isArray(settings?.runtimePromptPatches)
    ? settings.runtimePromptPatches
    : [];
  const key = `${meta.promptId || ""} ${meta.label || ""}`.toLowerCase();
  let next = injectEditableContentRules(settings, prompt, meta);

  for (const patch of patches) {
    if (!patch || patch.enabled === false) continue;
    if (isAiRulebookPatchId(patch.id)) continue;
    const target = String(patch.target || "all");
    if (target !== "all" && target !== meta.target) continue;
    const match = String(patch.match || "").trim().toLowerCase();
    if (match && !key.includes(match)) continue;
    const content = String(patch.content || "").trim();
    if (!content) continue;

    if (patch.mode === "replace") {
      next = content;
      continue;
    }

    const name = String(patch.name || patch.id || "runtime prompt").trim();
    next = [next, `[创作者实时规则：${name}]`, content].filter(Boolean).join("\n\n");
  }

  return next;
}

export function compileGlobalPresets(settings: any, type: "text" | "image" | "interaction") {
  const presets = Array.isArray(settings?.globalPresets) ? settings.globalPresets : [];
  return presets
    .filter((preset: any) => preset?.enabled !== false)
    .filter((preset: any) => type === "text" ? !preset?.type || preset.type === "text" : preset.type === type)
    .map((preset: any) => {
      const content = String(preset?.content || "").trim();
      if (!content) return "";
      if (type === "text" || type === "interaction") {
        const name = String(preset?.name || "未命名规则").trim();
        return `[${name}]\n${content}`;
      }
      return content;
    })
    .filter(Boolean)
    .join(type === "image" ? ", " : "\n\n");
}
