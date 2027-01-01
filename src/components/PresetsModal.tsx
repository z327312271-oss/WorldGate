import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  Eye,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Download,
  Image,
  Map,
  MessageCircle,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  UserRound,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { defaultSettings, type GameSettings } from "../config/defaultSettings";
import {
  AI_RULEBOOK_CATEGORIES,
  AI_RULEBOOK_SCOPES,
  addAiRulebookCustomEntry,
  createAiRulebookCustomEntryId,
  deleteAiRulebookCustomEntry,
  exportAiRulebookData,
  getAiRulebookEntries,
  getAiRulebookEntryContent,
  getAiRulebookEntryPatch,
  importAiRulebookData,
  isAiRulebookCategoryEnabled,
  isAiRulebookEntryEnabled,
  moveAiRulebookEntry,
  resetAiRulebookPatch,
  setAiRulebookCategoryEnabled,
  updateAiRulebookEntry,
  type AiRulebookEntry,
} from "../lib/aiRulebook";
import { resolveRulebookSections } from "../../shared/rulebookSections";
import { PLAY_SCOPES, getAiRulebookScope, type AiRulebookCategoryId, type AiRulebookScopeId } from "../../shared/aiContentRules";
import type { PresetEntry } from "../types/game";

type PresetsModalProps = {
  presetsOpen: boolean;
  setPresetsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  settings: GameSettings;
  setSettings: React.Dispatch<React.SetStateAction<GameSettings>>;
};

const categoryIcons = {
  story: BookOpen,
  narrative: MessageCircle,
  character: UserRound,
  interaction: MessageCircle,
  scene: Map,
} as const;

const legacyPresetTypeLabels: Record<PresetEntry["type"], string> = {
  text: "广泛文字流程",
  image: "旧版图片流程",
  interaction: "轻互动识别",
};

const legacyPresetTypeDescriptions: Record<PresetEntry["type"], string> = {
  text: "会附加到仍使用旧全局文字预设的多种 AI 请求。",
  image: "会附加到仍使用旧全局图片预设的图片请求。",
  interaction: "会附加到轻互动热点识别请求。",
};

export function PresetsModal({
  presetsOpen,
  setPresetsOpen,
  settings,
  setSettings,
}: PresetsModalProps) {
  const [selectedCategoryId, setSelectedCategoryId] = useState<AiRulebookCategoryId>("story");
  const [preview, setPreview] = useState<AiRulebookScopeId | null>(null);
  const [showArt, setShowArt] = useState(false);
  const editor = useRef<HTMLElement | null>(null);
  const [showLegacyPresets, setShowLegacyPresets] = useState(false);
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);
  const [transferNotice, setTransferNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const selectedCategory = AI_RULEBOOK_CATEGORIES.find((category) => category.id === selectedCategoryId)
    || AI_RULEBOOK_CATEGORIES[0];
  const allEntries = getAiRulebookEntries(settings, selectedCategory.id);
  const isArt = (entry: AiRulebookEntry) => !entry.custom && (entry.id === "character-art" || entry.id.startsWith("character-portrait-"));
  const entries = showArt ? allEntries : allEntries.filter(entry => !isArt(entry));
  const visibleIds = entries.map(entry => entry.id);
  const previewScope = preview && getAiRulebookScope(preview);
  const previewSections = previewScope ? resolveRulebookSections(settings, {
    target: "text", promptId: previewScope.matches[0].promptIds?.[0], liveDialogue: preview === "character-interaction",
  }) : [];
  const navigate = (page: AiRulebookCategoryId | "legacy" | "preview", entryId?: string) => {
    setPreview(page === "preview" ? "character-interaction" : null);
    setShowLegacyPresets(page === "legacy");
    if (page !== "legacy" && page !== "preview") setSelectedCategoryId(page);
    setExpandedEntryId(entryId || null);
    setShowArt(!!entryId && getAiRulebookEntries(settings, "character").some(e => e.id === entryId && isArt(e)));
    editor.current?.scrollTo(0, 0);
  };
  const legacyPresets = settings.globalPresets || [];
  const categoryEnabled = isAiRulebookCategoryEnabled(settings, selectedCategory.id);
  const availableScopes = useMemo(
    () => AI_RULEBOOK_SCOPES.filter((scope) => scope.availableIn.includes(selectedCategory.id)),
    [selectedCategory.id],
  );

  useEffect(() => {
    if (!presetsOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPresetsOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [presetsOpen, setPresetsOpen]);

  useEffect(() => {
    if (!expandedEntryId || preview) return;
    const row = document.getElementById(`rule-row-${expandedEntryId}`);
    if (row && editor.current) editor.current.scrollTop += row.getBoundingClientRect().top - editor.current.getBoundingClientRect().top - 12;
  }, [expandedEntryId, preview]);

  const commitSettings = (updater: (current: GameSettings) => GameSettings) => {
    setSettings(updater);
  };

  const addEntry = () => {
    const id = createAiRulebookCustomEntryId();
    commitSettings((current) => addAiRulebookCustomEntry(current, selectedCategory.id, id));
    setExpandedEntryId(id);
  };

  const updateLegacyPreset = (preset: PresetEntry, update: Partial<PresetEntry>) => {
    commitSettings((current) => ({
      ...current,
      globalPresets: (current.globalPresets || []).map((item) => (
        item.id === preset.id ? { ...item, ...update } : item
      )),
    }));
  };

  const resetLegacyPreset = (preset: PresetEntry) => {
    const original = defaultSettings.globalPresets.find((item) => item.id === preset.id);
    if (!original) return;
    commitSettings((current) => ({
      ...current,
      globalPresets: (current.globalPresets || []).map((item) => (
        item.id === preset.id ? { ...original } : item
      )),
    }));
  };

  const updateEntry = (
    entry: AiRulebookEntry,
    update: Parameters<typeof updateAiRulebookEntry>[2],
  ) => {
    commitSettings((current) => updateAiRulebookEntry(current, entry, update));
  };

  const handleExportRulebook = () => {
    try {
      const payload = exportAiRulebookData(settings);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "world-gate-ai-rulebook.json";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setTransferNotice({
        kind: "ok",
        text: `已导出规则书（${payload.patches.length} 项配置）`,
      });
    } catch (error) {
      setTransferNotice({
        kind: "error",
        text: error instanceof Error ? `导出失败：${error.message}` : "导出失败",
      });
    }
  };

  const handleImportRulebookFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const result = importAiRulebookData(settings, parsed);
      if ("error" in result) {
        setTransferNotice({ kind: "error", text: result.error });
        return;
      }
      if (!window.confirm(`导入会替换现有规则书的自定义内容和开关（导入 ${result.importedCount} 项配置）。不影响存档和接口设置。确定继续吗？`)) return;
      commitSettings(current => {
        const imported = importAiRulebookData(current, parsed);
        return imported.ok ? imported.settings : current;
      });
      navigate("story");
      setTransferNotice({
        kind: "ok",
        text: `已导入规则书（${result.importedCount} 项配置）`,
      });
    } catch {
      setTransferNotice({ kind: "error", text: "导入失败：JSON 解析错误。" });
    }
  };

  const toggleScope = (entry: AiRulebookEntry, scopeId: AiRulebookScopeId) => {
    const nextScopeIds = entry.scopeIds.includes(scopeId)
      ? entry.scopeIds.filter((id) => id !== scopeId)
      : [...entry.scopeIds, scopeId];
    // An empty selection is deliberately inactive, never a fallback to every scope.
    updateEntry(entry, { scopeIds: nextScopeIds });
  };

  return (
    <AnimatePresence>
      {presetsOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="wg-game-modal-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPresetsOpen(false);
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="wg-game-modal-panel flex h-[min(860px,94dvh)] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-white/12 bg-[#101116] shadow-2xl"
          >
            <header className="flex shrink-0 items-start justify-between gap-4 border-b border-white/10 px-4 py-4 sm:px-5">
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 font-serif text-xl font-bold text-border-gold">
                  <BookOpen className="h-5 w-5" />
                  AI 规则书
                </h2>
                <p className="mt-1 text-xs leading-5 text-white/48">
                  跨世界生效。单独修改请用「编辑世界」或本局「剧情偏好」。
                </p>
                {transferNotice && (
                  <p
                    className={`mt-1 text-xs ${
                      transferNotice.kind === "error" ? "text-red-300/90" : "text-emerald-300/85"
                    }`}
                    data-testid="ai-rulebook-transfer-notice"
                  >
                    {transferNotice.text}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(event) => void handleImportRulebookFile(event)}
                />
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="wg-command-button flex h-9 items-center gap-1.5 rounded border border-white/12 bg-white/[0.03] px-3 text-xs font-medium text-white/75 transition hover:border-border-gold/42 hover:text-white"
                  title="导入规则书 JSON"
                  data-testid="ai-rulebook-import"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">导入</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportRulebook}
                  className="wg-command-button flex h-9 items-center gap-1.5 rounded border border-white/12 bg-white/[0.03] px-3 text-xs font-medium text-white/75 transition hover:border-border-gold/42 hover:text-white"
                  title="导出规则书 JSON"
                  data-testid="ai-rulebook-export"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">导出</span>
                </button>
                <button
                  onClick={() => setPresetsOpen(false)}
                  className="wg-modal-close flex h-9 w-9 shrink-0 items-center justify-center rounded border border-white/10 text-white/55 transition hover:border-white/25 hover:text-white"
                  title="关闭"
                  aria-label="关闭 AI 规则书"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </header>

            <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[210px_minmax(0,1fr)] md:grid-rows-1">
              <div className="border-b border-white/10 bg-black/12 p-3 md:hidden">
                <label htmlFor="ai-rulebook-category" className="sr-only">选择规则分类</label>
                <div className="relative">
                  <select
                    id="ai-rulebook-category"
                    value={preview ? "preview" : showLegacyPresets ? "legacy" : selectedCategory.id}
                    onChange={event => navigate(event.target.value as Parameters<typeof navigate>[0])}
                    className="h-11 w-full appearance-none rounded border border-border-gold/24 bg-[#17171b] px-3 pr-10 text-sm font-medium text-white outline-none transition focus:border-border-gold/50"
                  >
                    {AI_RULEBOOK_CATEGORIES.map((category) => (
                      <option key={category.id} value={category.id}>{category.title}</option>
                    ))}
                    <option value="preview">生效预览</option>
                    <option value="legacy">旧版兼容</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-border-gold/70" />
                </div>
              </div>

              <nav className="hidden space-y-1 overflow-y-auto border-r border-white/10 bg-black/12 p-3 md:block">
                {AI_RULEBOOK_CATEGORIES.map((category) => {
                  const Icon = categoryIcons[category.id];
                  const active = !preview && !showLegacyPresets && category.id === selectedCategory.id;
                  const count = getAiRulebookEntries(settings, category.id).length;
                  return (
                    <button
                      key={category.id}
                      type="button"
                      onClick={() => navigate(category.id)}
                      className={`flex w-full items-center gap-3 rounded px-3 py-3 text-left transition ${
                        active
                          ? "bg-border-gold/12 text-white ring-1 ring-inset ring-border-gold/28"
                          : "text-white/60 hover:bg-white/5 hover:text-white/88"
                      }`}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${active ? "text-border-gold" : "text-white/38"}`} />
                      <span className="min-w-0 flex-1 text-sm font-medium">{category.title}</span>
                      <span className="text-[11px] tabular-nums text-white/32">{count}</span>
                    </button>
                  );
                })}
                <div className="my-2 border-t border-white/8" />
                <button
                  type="button"
                  onClick={() => navigate("preview")}
                  className={`flex w-full items-center gap-3 rounded px-3 py-3 text-sm ${preview ? "bg-border-gold/12 text-border-gold" : "text-white/70 hover:bg-white/5"}`}
                >
                  <Eye className="h-4 w-4" />生效预览
                </button>
                <button
                  type="button"
                  onClick={() => navigate("legacy")}
                  className={`flex w-full items-center gap-3 rounded px-3 py-3 text-left transition ${
                    showLegacyPresets
                      ? "bg-border-gold/12 text-white ring-1 ring-inset ring-border-gold/28"
                      : "text-white/60 hover:bg-white/5 hover:text-white/88"
                  }`}
                >
                  <Archive className={`h-4 w-4 shrink-0 ${showLegacyPresets ? "text-border-gold" : "text-white/38"}`} />
                  <span className="min-w-0 flex-1 text-sm font-medium">旧版兼容</span>
                  <span className="text-[11px] tabular-nums text-white/32">{legacyPresets.length}</span>
                </button>
              </nav>

              <main ref={editor} className="min-w-0 min-h-0 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6">
                {previewScope ? (
                  <div className="mx-auto max-w-4xl">
                    <h3 className="text-lg font-semibold text-white">生效预览</h3>
                    <p className="mt-2 text-sm text-white/60">只显示本次会用到的规则书内容，不调用 AI。世界设定、人物资料和剧情偏好另行加入。</p>
                    <div className="my-4 flex flex-wrap gap-2">
                      {PLAY_SCOPES.map(id => (
                        <button key={id} type="button" aria-pressed={preview === id} onClick={() => setPreview(id)}
                          className={`rounded border px-3 py-2 text-sm ${preview === id ? "border-border-gold/50 bg-border-gold/10 text-border-gold" : "border-white/15 text-white/65"}`}>
                          {getAiRulebookScope(id)?.title}
                        </button>
                      ))}
                    </div>
                    <p className="mb-3 text-sm text-white/60">{previewScope.description}</p>
                    {previewSections.length === 0 && <p className="py-5 text-sm text-white/60">这里还没有启用的规则。</p>}
                    {previewSections.map(section => (
                      <section key={section.id} className="border-t border-white/10 py-4">
                        <button className="text-sm text-border-gold hover:underline" type="button" onClick={() => navigate(section.category, section.id)}>
                          {section.title} · 编辑
                        </button>
                        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-white/75">{section.content}</p>
                      </section>
                    ))}
                  </div>
                ) : showLegacyPresets ? (
                  <div className="mx-auto max-w-4xl">
                    <div className="border-b border-white/10 pb-5">
                      <div className="flex items-center gap-2">
                        <Archive className="h-5 w-5 text-border-gold" />
                        <h3 className="text-lg font-semibold text-white">旧版兼容</h3>
                      </div>
                      <p className="mt-2 text-sm leading-6 text-white/56">
                        保留旧设置供仍使用它们的制作和探索流程读取。不控制当前人物对话、开场和过夜故事，不随规则书导出。
                      </p>
                    </div>

                    <div className="mt-4 space-y-2">
                      {legacyPresets.map((preset) => {
                        const expanded = preset.id === expandedEntryId;
                        const original = defaultSettings.globalPresets.find((item) => item.id === preset.id);
                        const changed = Boolean(original) && (
                          original?.name !== preset.name
                          || original?.content !== preset.content
                          || original?.enabled !== preset.enabled
                          || original?.type !== preset.type
                        );
                        return (
                          <section
                            key={preset.id}
                            className={`overflow-hidden rounded border transition ${
                              expanded ? "border-border-gold/28 bg-white/[0.035]" : "border-white/9 bg-black/10"
                            }`}
                          >
                            <div className="flex min-h-14 items-center gap-2 px-3 sm:px-4">
                              <button
                                type="button"
                                onClick={() => setExpandedEntryId(expanded ? null : preset.id)}
                                className="flex min-w-0 flex-1 items-center gap-3 py-3 text-left"
                                aria-expanded={expanded}
                              >
                                {preset.type === "image" ? (
                                  <Image className="h-4 w-4 shrink-0 text-white/34" />
                                ) : (
                                  <MessageCircle className="h-4 w-4 shrink-0 text-white/34" />
                                )}
                                <span className="min-w-0 flex-1">
                                  <span className="flex items-center gap-2">
                                    <span className="truncate text-sm font-medium text-white/88">{preset.name}</span>
                                    <span className="shrink-0 text-[10px] text-amber-100/38">兼容</span>
                                  </span>
                                  <span className="mt-0.5 block truncate text-xs text-white/55">
                                    {legacyPresetTypeLabels[preset.type]}
                                  </span>
                                </span>
                              </button>

                              <label className="flex h-8 cursor-pointer items-center px-1" title={preset.enabled ? "停用条目" : "启用条目"}>
                                <input
                                  type="checkbox"
                                  className="peer sr-only"
                                  checked={preset.enabled}
                                  onChange={(event) => updateLegacyPreset(preset, { enabled: event.target.checked })}
                                />
                                <span className="relative h-5 w-9 rounded-full bg-white/14 transition peer-checked:bg-emerald-500/70 after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-4" />
                              </label>
                              <button
                                type="button"
                                onClick={() => setExpandedEntryId(expanded ? null : preset.id)}
                                className="flex h-8 w-8 items-center justify-center rounded text-white/42 transition hover:bg-white/6 hover:text-white"
                                title={expanded ? "收起" : "展开编辑"}
                                aria-label={`${expanded ? "收起" : "展开"} ${preset.name}`}
                              >
                                <ChevronDown className={`h-4 w-4 transition ${expanded ? "rotate-180" : ""}`} />
                              </button>
                            </div>

                            {expanded && (
                              <div className="border-t border-white/8 px-4 py-4 sm:px-5">
                                <label htmlFor={`legacy-preset-name-${preset.id}`} className="mb-1.5 block text-xs font-medium text-white/62">
                                  条目名称
                                </label>
                                <input
                                  id={`legacy-preset-name-${preset.id}`}
                                  value={preset.name}
                                  onChange={(event) => updateLegacyPreset(preset, { name: event.target.value })}
                                  maxLength={80}
                                  className="mb-4 h-10 w-full rounded border border-white/12 bg-[#090a0e] px-3 text-sm text-white/88 outline-none transition focus:border-border-gold/42"
                                />
                                <p className="mb-3 text-xs leading-5 text-white/45">
                                  {legacyPresetTypeDescriptions[preset.type]}
                                </p>
                                <label htmlFor={`legacy-preset-content-${preset.id}`} className="mb-2 block text-xs font-medium text-white/62">
                                  规则内容
                                </label>
                                <textarea
                                  id={`legacy-preset-content-${preset.id}`}
                                  value={preset.content}
                                  onChange={(event) => updateLegacyPreset(preset, { content: event.target.value })}
                                  rows={8}
                                  placeholder="留空表示不附加内容。"
                                  className="min-h-44 w-full resize-y rounded border border-white/12 bg-[#090a0e] px-4 py-3 text-sm leading-6 text-white/88 outline-none transition placeholder:text-white/24 focus:border-border-gold/42 focus:ring-1 focus:ring-border-gold/18"
                                />
                                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-4">
                                  <span className="text-xs text-white/55">仅用于旧版流程</span>
                                  <button
                                    type="button"
                                    onClick={() => resetLegacyPreset(preset)}
                                    disabled={!changed}
                                    className="wg-command-button flex items-center gap-1.5 rounded border border-white/10 px-3 py-2 text-xs text-white/52 transition hover:border-red-300/24 hover:text-red-100 disabled:cursor-not-allowed disabled:opacity-30"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                    恢复原版
                                  </button>
                                </div>
                              </div>
                            )}
                          </section>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                <div className="mx-auto max-w-4xl">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {React.createElement(categoryIcons[selectedCategory.id], { className: "h-5 w-5 text-border-gold" })}
                        <h3 className="text-lg font-semibold text-white">{selectedCategory.title}</h3>
                      </div>
                      <p className="mt-2 text-sm leading-6 text-white/56">{selectedCategory.description}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="flex cursor-pointer items-center gap-2 px-2 text-xs text-white/58">
                        <input
                          type="checkbox"
                          className="peer sr-only"
                          checked={categoryEnabled}
                          onChange={(event) => commitSettings((current) => setAiRulebookCategoryEnabled(
                            current,
                            selectedCategory.id,
                            event.target.checked,
                          ))}
                        />
                        <span className="relative h-5 w-9 rounded-full bg-white/14 transition peer-checked:bg-border-gold/70 after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-4" />
                        {categoryEnabled ? "分类已启用" : "分类已停用"}
                      </label>
                      <button
                        type="button"
                        onClick={addEntry}
                        className="wg-command-button flex h-9 items-center gap-1.5 rounded border border-border-gold/28 bg-border-gold/10 px-3 text-xs font-medium text-border-gold transition hover:border-border-gold/48 hover:bg-border-gold/16"
                      >
                        <Plus className="h-4 w-4" />
                        新增规则
                      </button>
                    </div>
                  </div>

                  {selectedCategory.id === "character" && (
                    <button type="button" className="mt-4 text-sm text-border-gold" aria-expanded={showArt} onClick={() => setShowArt(v => !v)}>
                      {showArt ? "收起" : "显示"}立绘与差分制作规则
                    </button>
                  )}
                  <div className={`mt-4 space-y-2 ${categoryEnabled ? "" : "opacity-55"}`}>
                    {entries.map((entry, index) => {
                      const expanded = entry.id === expandedEntryId;
                      const patch = getAiRulebookEntryPatch(settings, entry);
                      const content = getAiRulebookEntryContent(settings, entry);
                      const enabled = isAiRulebookEntryEnabled(settings, entry);
                      const scopeSummary = AI_RULEBOOK_SCOPES
                        .filter((scope) => entry.scopeIds.includes(scope.id))
                        .map((scope) => scope.title)
                        .join("、");
                      return (
                        <section
                          key={entry.id}
                          id={`rule-row-${entry.id}`}
                          className={`overflow-hidden rounded border transition ${
                            expanded ? "border-border-gold/28 bg-white/[0.035]" : "border-white/9 bg-black/10"
                          }`}
                        >
                          <div className="flex min-h-14 items-center gap-2 px-3 sm:px-4">
                            <button
                              type="button"
                              onClick={() => setExpandedEntryId(expanded ? null : entry.id)}
                              className="flex min-w-0 flex-1 items-center gap-3 py-3 text-left"
                              aria-expanded={expanded}
                            >
                              {entry.category === "scene" ? (
                                <Image className="h-4 w-4 shrink-0 text-white/34" />
                              ) : (
                                <MessageCircle className="h-4 w-4 shrink-0 text-white/34" />
                              )}
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-2">
                                  <span className="truncate text-sm font-medium text-white/88">{entry.title.trim() || "自定义规则"}</span>
                                  <span className="shrink-0 text-[10px] text-white/28">{entry.custom ? "自定义" : "系统"}</span>
                                </span>
                                <span className="mt-0.5 block truncate text-xs text-white/55">{scopeSummary || "未选择生效位置，不会发送"}</span>
                              </span>
                            </button>

                            <div className="flex shrink-0 items-center gap-1">
                              <div className="hidden items-center sm:flex">
                                <button
                                  type="button"
                                  onClick={() => commitSettings((current) => moveAiRulebookEntry(current, selectedCategory.id, entry.id, -1, visibleIds))}
                                  disabled={index === 0}
                                  className="flex h-8 w-8 items-center justify-center rounded text-white/34 transition hover:bg-white/6 hover:text-white/72 disabled:opacity-20"
                                  title="上移"
                                  aria-label={`上移 ${entry.title}`}
                                >
                                  <ChevronUp className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => commitSettings((current) => moveAiRulebookEntry(current, selectedCategory.id, entry.id, 1, visibleIds))}
                                  disabled={index === entries.length - 1}
                                  className="flex h-8 w-8 items-center justify-center rounded text-white/34 transition hover:bg-white/6 hover:text-white/72 disabled:opacity-20"
                                  title="下移"
                                  aria-label={`下移 ${entry.title}`}
                                >
                                  <ChevronDown className="h-4 w-4" />
                                </button>
                              </div>
                              <label className="flex h-8 cursor-pointer items-center px-1" title={enabled ? "停用条目" : "启用条目"}>
                                <input
                                  type="checkbox"
                                  className="peer sr-only"
                                  aria-label={`启用 ${entry.title}`}
                                  checked={enabled}
                                  onChange={(event) => updateEntry(entry, { enabled: event.target.checked })}
                                />
                                <span className="relative h-5 w-9 rounded-full bg-white/14 transition peer-checked:bg-emerald-500/70 after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-4" />
                              </label>
                              <button
                                type="button"
                                onClick={() => setExpandedEntryId(expanded ? null : entry.id)}
                                className="flex h-8 w-8 items-center justify-center rounded text-white/42 transition hover:bg-white/6 hover:text-white"
                                title={expanded ? "收起" : "展开编辑"}
                                aria-label={`${expanded ? "收起" : "展开"} ${entry.title}`}
                              >
                                <ChevronDown className={`h-4 w-4 transition ${expanded ? "rotate-180" : ""}`} />
                              </button>
                            </div>
                          </div>

                          {expanded && (
                            <div className="border-t border-white/8 px-4 py-4 sm:px-5">
                              {entry.custom ? (
                                <div className="mb-4">
                                  <label htmlFor={`ai-rulebook-name-${entry.id}`} className="mb-1.5 block text-xs font-medium text-white/62">
                                    条目名称
                                  </label>
                                  <input
                                    onFocus={event => event.currentTarget.select()}
                                    id={`ai-rulebook-name-${entry.id}`}
                                    value={entry.title}
                                    placeholder="新规则"
                                    onChange={(event) => updateEntry(entry, { title: event.target.value })}
                                    maxLength={80}
                                    className="h-10 w-full rounded border border-white/12 bg-[#090a0e] px-3 text-sm text-white/88 outline-none transition focus:border-border-gold/42"
                                  />
                                </div>
                              ) : (
                                <p className="mb-4 text-xs leading-5 text-white/45">{entry.description}</p>
                              )}

                              <fieldset className="mb-4">
                                <legend className="mb-2 text-xs font-medium text-white/62">生效位置</legend>
                                <div className="flex flex-wrap gap-2">
                                  {availableScopes.map((scope) => {
                                    const checked = entry.scopeIds.includes(scope.id);
                                    return (
                                      <label
                                        key={scope.id}
                                        className={`flex cursor-pointer items-center gap-2 rounded border px-2.5 py-2 text-xs transition ${
                                          checked
                                            ? "border-border-gold/34 bg-border-gold/10 text-white/82"
                                            : "border-white/9 text-white/42 hover:border-white/18 hover:text-white/68"
                                        }`}
                                        title={scope.description}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={() => toggleScope(entry, scope.id)}
                                          className="h-3.5 w-3.5 accent-[#c6a45b]"
                                        />
                                        {scope.title}
                                      </label>
                                    );
                                  })}
                                </div>
                              </fieldset>

                              <label htmlFor={`ai-rulebook-${entry.id}`} className="mb-2 block text-xs font-medium text-white/62">
                                规则内容
                              </label>
                              <textarea
                                id={`ai-rulebook-${entry.id}`}
                                value={content}
                                onChange={(event) => updateEntry(entry, { content: event.target.value })}
                                rows={5}
                                maxLength={12000}
                                placeholder="写下希望 AI 在所选流程中遵守的内容。"
                                className="min-h-44 w-full resize-y rounded border border-white/12 bg-[#090a0e] px-4 py-3 text-sm leading-6 text-white/88 outline-none transition placeholder:text-white/24 focus:border-border-gold/42 focus:ring-1 focus:ring-border-gold/18"
                              />
                              <p className="mt-2 text-[11px] leading-5 text-white/34">
                                不会改写已生成的内容。初见自报姓名、输出格式和存档结构由游戏处理。
                              </p>

                              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-4">
                                <span className="text-xs text-emerald-100/42">
                                  {!categoryEnabled || !enabled ? "已停用，不会发送" : !entry.scopeIds.length ? "未选生效位置，不会发送" : !content.trim() ? "内容为空，不会发送" : patch ? "下次对应生成时使用" : "系统默认"}
                                </span>
                                <div className="flex items-center gap-1 sm:hidden">
                                  <button
                                    type="button"
                                    onClick={() => commitSettings((current) => moveAiRulebookEntry(current, selectedCategory.id, entry.id, -1, visibleIds))}
                                    disabled={index === 0}
                                    className="flex h-8 w-8 items-center justify-center rounded border border-white/10 text-white/48 disabled:opacity-20"
                                    title="上移"
                                    aria-label={`上移 ${entry.title}`}
                                  >
                                    <ChevronUp className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => commitSettings((current) => moveAiRulebookEntry(current, selectedCategory.id, entry.id, 1, visibleIds))}
                                    disabled={index === entries.length - 1}
                                    className="flex h-8 w-8 items-center justify-center rounded border border-white/10 text-white/48 disabled:opacity-20"
                                    title="下移"
                                    aria-label={`下移 ${entry.title}`}
                                  >
                                    <ChevronDown className="h-4 w-4" />
                                  </button>
                                </div>
                                {entry.custom ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      commitSettings((current) => deleteAiRulebookCustomEntry(current, entry));
                                      setExpandedEntryId(null);
                                    }}
                                    className="wg-command-button flex items-center gap-1.5 rounded border border-white/10 px-3 py-2 text-xs text-white/52 transition hover:border-red-300/24 hover:text-red-100"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    删除条目
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => commitSettings((current) => resetAiRulebookPatch(current, entry))}
                                    disabled={!patch}
                                    className="wg-command-button flex items-center gap-1.5 rounded border border-white/10 px-3 py-2 text-xs text-white/52 transition hover:border-red-300/24 hover:text-red-100 disabled:cursor-not-allowed disabled:opacity-30"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                    恢复系统默认
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </section>
                      );
                    })}
                  </div>
                </div>
                )}
              </main>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
