import { AutoOptionsToggle } from "./AutoOptionsToggle";
import { DialogueStyleControl } from "./DialogueStyleControl";
import { GuideSettings } from "./PlayGuide";
import { DisplayQualitySettings } from "./DisplayQualitySettings";
import { configured } from "../lib/modelConnection";
import React from "react";
import {
  dialogueCharTarget,
  MAX_DIALOGUE_CHARS,
  normalizeDialogueReasoningEffort,
} from "../../shared/dialogueLength";
import {
  formatProactiveGreetingInterval,
  normalizeProactiveGreetingInterval,
} from "../../shared/worldStoryteller";
import { ProactiveGreetingIntervalControl } from "./ProactiveGreetingIntervalControl";
import {
  DAILY_MAP_EVENT_COUNT_OPTIONS,
  normalizeDailyMapEventCount,
} from "../../shared/dailyChronicle";
import {
  Activity,
  ChevronDown,
  ImageIcon,
  MonitorCog,
  Settings,
  Sparkles,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type {
  CameraMotionMode,
  GameSettings,
  PanoramaLookMode,
} from "../config/defaultSettings";
import {
  normalizeTextContextTokenLimit,
  normalizeTextSummaryTriggerTokens,
} from "../lib/contextBudget";

const cameraMotionOptions: Array<{
  id: CameraMotionMode;
  label: string;
  description: string;
}> = [
  { id: "standard", label: "标准", description: "普通进场轻缓环顾；主动打招呼先转向人物再开聊。" },
  { id: "subtle", label: "轻微", description: "只做较短、较轻的镜头提示。" },
  { id: "off", label: "关闭", description: "不做自动镜头转向，只保留手动视角。" },
];

const panoramaLookOptions: Array<{
  id: PanoramaLookMode;
  label: string;
  description: string;
}> = [
  { id: "drag", label: "拖动转头", description: "按住并拖动画面转动视角。" },
  { id: "first_person", label: "第一人称", description: "锁定鼠标，移动鼠标直接转头；Esc 释放鼠标。" },
];

const INTERACTION_REPLY_SENTENCE_TARGET_MAX = 30;
const DEFAULT_DIRECT_IMAGE_TEST_PROMPT = [
  "生成一张高质量场景概念图。",
  "风格是西式幻想，奇幻画风。",
  "画面是一个原创的深渊冒险世界。地表有一座靠深渊探险者生活的城镇，地下是层层向下、生态和危险不同的深渊。",
].join("\n");

type SettingsSectionId = "interface" | "text" | "image" | "diagnostics";

const settingsSections = [
  {
    id: "interface",
    title: "界面与镜头",
    description: "调整全景操作、转场与界面显示。",
    icon: MonitorCog,
  },
  {
    id: "text",
    title: "文本模型",
    description: "连接负责剧情、判断与互动的文本接口。",
    icon: Sparkles,
  },
  {
    id: "image",
    title: "图像模型",
    description: "连接负责全景、人物与互动图的图片接口。",
    icon: ImageIcon,
  },
  {
    id: "diagnostics",
    title: "连接测试",
    description: "检查当前文本与图片接口是否可用。",
    icon: Activity,
  },
] as const;

type SettingsModalProps = {
  initialSection?: SettingsSectionId;
  settingsOpen: boolean;
  settings: GameSettings;
  setSettings: React.Dispatch<React.SetStateAction<GameSettings>>;
  isFetchingModels: boolean;
  availableModels: string[];
  fetchModels: () => void;
  isFetchingImageOptions: boolean;
  availableImageModels: string[];
  availableImageSamplers: string[];
  latencyResults: any;
  latencyTesting: boolean;
  runSpeedTest: (target: "text"|"image") => void;
  visionResult: any;
  visionTesting: boolean;
  runVisionTest: () => void;
  fetchImageOptions: () => void;
  closeSettings: () => void;
};

function splitApiKeys(value: string): string[] {
  return String(value || "")
    .split(/[\s,;|]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function ApiKeyPoolEditor({
  value,
  onChange,
  label = "API Key（可添加多个）",
  helpText,
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  helpText?: string;
}) {
  const [showEmptyRow, setShowEmptyRow] = React.useState(false);
  const keys = splitApiKeys(value);
  const rows = showEmptyRow
    ? [...(keys.length > 0 ? keys : []), ""]
    : keys.length > 0
      ? keys
      : [""];

  const updateKey = (index: number, nextValue: string) => {
    const next = [...rows];
    next[index] = nextValue;
    const normalized = next.filter((item) => item.trim()).join("\n");
    if (nextValue.trim()) setShowEmptyRow(false);
    onChange(normalized);
  };

  const removeKey = (index: number) => {
    setShowEmptyRow(false);
    onChange(rows.filter((_, rowIndex) => rowIndex !== index).filter((item) => item.trim()).join("\n"));
  };

  return (
    <div className="space-y-2">
      <label className="text-xs text-white/50 mb-1 block">{label}</label>
      {rows.map((key, index) => (
        <div key={index} className="flex gap-2">
          <input
            type="password"
            value={key}
            onChange={(e) => updateKey(index, e.target.value)}
            className="min-w-0 flex-1 bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white"
            placeholder={index === 0 ? "sk-...（主 Key）" : "sk-...（备用 Key）"}
          />
          {rows.length > 1 ? (
            <button
              type="button"
              onClick={() => removeKey(index)}
              className="shrink-0 rounded border border-white/10 px-2 text-xs text-white/55 hover:border-red-300/40 hover:text-red-200"
            >
              删除
            </button>
          ) : null}
        </div>
      ))}
      <button
        type="button"
        onClick={() => setShowEmptyRow(true)}
        className="text-xs text-border-gold/85 hover:text-border-gold"
      >
        + 添加一个 Key
      </button>
      <div className="text-[10px] leading-relaxed text-white/35">
        同一供应商的多个 Key 会轮换使用；每个 Key 各占一个并发槽，全部忙时才排队。
      </div>
      {helpText ? <div className="text-[10px] leading-relaxed text-amber-200/75">{helpText}</div> : null}
    </div>
  );
}

export function SettingsModal({
  initialSection = "interface",
  settingsOpen,
  settings,
  setSettings,
  isFetchingModels,
  availableModels,
  fetchModels,
  isFetchingImageOptions,
  availableImageModels,
  availableImageSamplers,
  latencyResults,
  latencyTesting,
  runSpeedTest,
  visionResult,
  visionTesting,
  runVisionTest,
  fetchImageOptions,
  closeSettings,
}: SettingsModalProps) {
  const [selectedSectionId, setSelectedSectionId] =
    React.useState<SettingsSectionId>(initialSection);
  React.useEffect(() => { if (settingsOpen) setSelectedSectionId(initialSection); }, [initialSection, settingsOpen]);
  const [directImagePrompt, setDirectImagePrompt] = React.useState(
    DEFAULT_DIRECT_IMAGE_TEST_PROMPT,
  );
  const [directImageTesting, setDirectImageTesting] = React.useState(false);
  const [directImageResult, setDirectImageResult] = React.useState<{
    image?: string;
    prompt?: string;
    size?: string;
    sourceSize?: string;
    error?: string;
  } | null>(null);
  const selectedSection =
    settingsSections.find((section) => section.id === selectedSectionId) || settingsSections[0];
  const textContextLimitK = Math.max(
    1,
    Math.round((settings.textContextTokenLimit || 25000) / 1000),
  );
  const textSummaryTriggerK = Math.max(
    1,
    Math.round((settings.textSummaryTriggerTokens || 18000) / 1000),
  );
  const interactionReplySentenceTarget = Math.min(
    INTERACTION_REPLY_SENTENCE_TARGET_MAX,
    Math.max(1, Math.round(Number(settings.interactionReplySentenceTarget) || 10)),
  );
  const textApiKeys = new Set(splitApiKeys(settings.textApiKey));
  const sharesTokenStationTextKey =
    settings.imageBaseUrl.includes("tokenstation.top") &&
    splitApiKeys(settings.imageApiKey).some((key) => textApiKeys.has(key));

  const updateTextContextLimitK = (value: string) => {
    const nextLimit = normalizeTextContextTokenLimit(Number(value) * 1000);
    setSettings({
      ...settings,
      textContextTokenLimit: nextLimit,
      textSummaryTriggerTokens: normalizeTextSummaryTriggerTokens(
        settings.textSummaryTriggerTokens,
        nextLimit,
      ),
    });
  };

  const updateTextSummaryTriggerK = (value: string) => {
    setSettings({
      ...settings,
      textSummaryTriggerTokens: normalizeTextSummaryTriggerTokens(
        Number(value) * 1000,
        settings.textContextTokenLimit,
      ),
    });
  };

  const updateInteractionReplySentenceTarget = (value: string) => {
    const nextValue = Math.min(
      INTERACTION_REPLY_SENTENCE_TARGET_MAX,
      Math.max(1, Math.round(Number(value) || 10)),
    );
    setSettings({
      ...settings,
      interactionReplySentenceTarget: nextValue,
    });
  };

  const runDirectImageTest = async () => {
    const prompt = directImagePrompt.trim();
    if (!prompt || directImageTesting) return;
    setDirectImageTesting(true);
    setDirectImageResult(null);
    try {
      const response = await fetch("/api/generate-direct-image-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settings,
          prompt,
          size: "3072x2048",
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result?.error || `HTTP ${response.status}`);
      }
      setDirectImageResult(result);
    } catch (error: any) {
      setDirectImageResult({
        error: error?.message || "直接图片测试失败",
      });
    } finally {
      setDirectImageTesting(false);
    }
  };

  return (
    <AnimatePresence>
      {settingsOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="wg-game-modal-overlay fixed inset-0 z-[85] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeSettings();
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="wg-game-modal-panel wg-settings-panel wg-folio-sheet flex h-[min(860px,94dvh)] w-full max-w-6xl flex-col overflow-hidden text-sm text-[#f4ece0]"
          >
            <header className="flex shrink-0 items-start justify-between gap-4 border-b border-[#f3ede2]/10 px-5 py-4 sm:px-6">
              <div className="min-w-0">
                <h2 className="flex items-center gap-2.5 font-serif text-xl font-medium tracking-[0.08em] text-[#fbf6ec]">
                  <Settings className="h-[18px] w-[18px] text-[#e1c48e]" />
                  游戏引擎设置
                </h2>
                <p className="mt-1 text-xs leading-5 text-[#d8d0c2]/54">
                  分别配置显示方式、文本接口和图片接口；修改会自动保存。
                </p>
              </div>
              <button
                onClick={closeSettings}
                className="wg-icon-circle-btn"
                title="关闭"
                aria-label="关闭游戏引擎设置"
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            <div className="border-b border-white/10 bg-black/12 p-3 md:hidden">
              <label htmlFor="settings-section" className="sr-only">选择设置分类</label>
              <div className="relative">
                <select
                  id="settings-section"
                  value={selectedSectionId}
                  onChange={(event) => setSelectedSectionId(event.target.value as SettingsSectionId)}
                  className="h-11 w-full appearance-none rounded border border-border-gold/24 bg-[#17171b] px-3 pr-10 text-sm font-medium text-white outline-none transition focus:border-border-gold/50"
                >
                  {settingsSections.map((section) => (
                    <option key={section.id} value={section.id}>{section.title}</option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-border-gold/70" />
              </div>
            </div>

            <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)]">
              <nav className="hidden space-y-1.5 overflow-y-auto border-r border-[#f3ede2]/10 bg-[#080a0f]/60 p-3.5 md:block">
                {settingsSections.map((section) => {
                  const Icon = section.icon;
                  const active = section.id === selectedSectionId;
                  return (
                    <button
                      key={section.id}
                      type="button"
                      onClick={() => setSelectedSectionId(section.id)}
                      className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left transition ${
                        active
                          ? "border border-[#e1c48e]/36 bg-[#e1c48e]/12 text-[#fff3d1]"
                          : "border border-transparent text-[#f3ede2]/60 hover:bg-white/[0.04] hover:text-[#fbf6ec]"
                      }`}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${active ? "text-[#e4c37b]" : "text-[#d8d0c2]/45"}`} />
                      <span className="min-w-0 flex-1 text-[13.5px] font-medium">{section.title}</span>
                    </button>
                  );
                })}
              </nav>

              <main className="stream-scroll min-h-0 overflow-y-auto px-5 py-5 sm:px-7 sm:py-6">
                <div className="mx-auto max-w-4xl">
                  <div className="border-b border-[#f3ede2]/10 pb-4">
                    <div className="flex items-center gap-2.5">
                      {React.createElement(selectedSection.icon, { className: "h-[18px] w-[18px] text-[#e1c48e]" })}
                      <h3 className="font-serif text-lg font-medium tracking-[0.06em] text-[#fbf6ec]">{selectedSection.title}</h3>
                    </div>
                    <p className="mt-1.5 text-xs leading-6 text-[#d8d0c2]/58">{selectedSection.description}</p>
                  </div>

                  <div className="mt-5 space-y-6">
              {/* UI Settings */}
              <div className={selectedSectionId === "interface" ? "space-y-3" : "hidden"}>
                <GuideSettings />
                <DisplayQualitySettings />
                <div className="flex items-center justify-between gap-4 rounded-lg border border-[#f3ede2]/10 bg-[#080a0f]/65 p-3.5">
                  <div>
                    <div className="text-xs font-medium text-[#f4ece0]/88">推进转场</div>
                    <div className="mt-1 text-[11px] leading-relaxed text-[#d8d0c2]/50">
                      进入其他地点时，镜头会向入口推进并切换到新场景。
                    </div>
                  </div>
                  <label className="relative inline-flex shrink-0 cursor-pointer items-center">
                    <input
                      type="checkbox"
                      className="peer sr-only"
                      checked={(settings.sceneTransitionMode || "push") !== "none"}
                      onChange={(event) =>
                        setSettings({
                          ...settings,
                          sceneTransitionMode: event.target.checked ? "push" : "none",
                        })
                      }
                    />
                    <div className="h-5 w-9 rounded-full bg-white/20 after:absolute after:left-[2px] after:top-[2px] after:h-4 after:w-4 after:rounded-full after:border after:border-gray-300 after:bg-white after:transition-all after:content-[''] peer-checked:bg-border-gold peer-checked:after:translate-x-full peer-checked:after:border-white" />
                  </label>
                </div>
                <div className="rounded-lg border border-[#f3ede2]/10 bg-[#080a0f]/65 p-3.5">
                  <div className="mb-2.5 flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium text-[#f4ece0]/88">转头方式</div>
                      <div className="mt-1 text-[11px] leading-relaxed text-[#d8d0c2]/50">
                        第一人称模式只在普通全景探索时锁定鼠标；打开窗口会自动释放。
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {panoramaLookOptions.map((option) => {
                      const selected = (settings.panoramaLookMode || "drag") === option.id;
                      return (
                        <button key={option.id} type="button" onClick={() => setSettings({ ...settings, panoramaLookMode: option.id })} className={`wg-region-option rounded-lg border px-3 py-2 text-left ${selected ? "border-[#e1c48e]/55 bg-[#e1c48e]/14 text-[#fff3d1]" : "border-[#f3ede2]/10 bg-white/[0.025] text-[#f3ede2]/75 hover:border-[#e1c48e]/35 hover:bg-[#e1c48e]/10 hover:text-[#fff3d1]"}`} data-selected={selected ? "true" : undefined}>
                          <span className="block text-[11.5px] font-medium">{option.label}</span>
                          <span className="mt-0.5 block text-[10.5px] leading-snug text-[#d8d0c2]/48">{option.description}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="rounded-lg border border-[#f3ede2]/10 bg-[#080a0f]/65 p-3.5">
                  <div className="mb-2.5 flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium text-[#f4ece0]/88">自动镜头引导</div>
                      <div className="mt-1 text-[11px] leading-relaxed text-[#d8d0c2]/50">
                        控制普通进场环顾、主动打招呼寻人以及点击互动时的镜头转向，不影响手动转头。
                      </div>
                    </div>
                    <div className="rounded-full border border-[#e1c48e]/26 bg-[#e1c48e]/10 px-2.5 py-0.5 text-[10.5px] text-[#e1c48e]">
                      {cameraMotionOptions.find(
                        (option) => option.id === (settings.cameraMotionMode || "standard"),
                      )?.label || "标准"}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {cameraMotionOptions.map((option) => {
                      const selected = (settings.cameraMotionMode || "standard") === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() =>
                            setSettings({
                              ...settings,
                              cameraMotionMode: option.id,
                            })
                          }
                          className={`wg-region-option rounded-lg border px-3 py-2 text-left ${
                            selected
                              ? "border-[#e1c48e]/55 bg-[#e1c48e]/14 text-[#fff3d1]"
                              : "border-[#f3ede2]/10 bg-white/[0.025] text-[#f3ede2]/75 hover:border-[#e1c48e]/35 hover:bg-[#e1c48e]/10 hover:text-[#fff3d1]"
                          }`}
                          data-selected={selected ? "true" : undefined}
                        >
                          <span className="block text-[11.5px] font-medium">{option.label}</span>
                          <span className="mt-0.5 block text-[10.5px] leading-snug text-[#d8d0c2]/48">
                            {option.description}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="rounded-lg border border-[#f3ede2]/10 bg-[#080a0f]/65 p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium text-[#f4ece0]/88">角色主动打招呼频率</div>
                      <div className="mt-1 text-[11px] leading-relaxed text-[#d8d0c2]/50">
                        设置同一角色两次主动打招呼之间的最短间隔，默认每 1 天一次，可自由输入任意分钟、小时或天数（如 10 分钟、100 天），或直接关闭。也可在游玩左上角时钟里随时调整。
                      </div>
                    </div>
                    <span
                      data-testid="settings-proactive-interval-summary"
                      className="shrink-0 tabular-nums text-[11.5px] text-[#e1c48e]/90"
                    >
                      {formatProactiveGreetingInterval(
                        normalizeProactiveGreetingInterval(
                          settings.proactiveGreetingInterval,
                          settings.proactiveGreetingFrequency,
                          settings.proactiveCharacterGreetings,
                        ),
                      )}
                    </span>
                  </div>
                  <div className="mt-3">
                    <ProactiveGreetingIntervalControl
                      value={normalizeProactiveGreetingInterval(
                        settings.proactiveGreetingInterval,
                        settings.proactiveGreetingFrequency,
                        settings.proactiveCharacterGreetings,
                      )}
                      testIdPrefix="settings-proactive-interval"
                      onChange={(nextInterval) =>
                        setSettings({
                          ...settings,
                          proactiveGreetingInterval: nextInterval,
                          proactiveCharacterGreetings: nextInterval.enabled,
                        })
                      }
                    />
                  </div>
                </div>
                <div className="rounded-lg border border-[#f3ede2]/10 bg-[#080a0f]/65 p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium text-[#f4ece0]/88">每日大地图事件数</div>
                      <div className="mt-1 text-[11px] leading-relaxed text-[#d8d0c2]/50">
                        控制每天在大地图上自动安排的地点事件数量；默认每天 3 个（设为「关闭」则不排每日事件）。也可在故事书右上角「作息与偏好」里随时调整。
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
                    {DAILY_MAP_EVENT_COUNT_OPTIONS.map((option) => {
                      const activeCount = normalizeDailyMapEventCount(settings.dailyMapEventCount);
                      const selected = activeCount === option.count;
                      return (
                        <button
                          key={option.count}
                          type="button"
                          data-testid="settings-daily-map-event-count-option"
                          data-count={option.count}
                          data-selected={selected ? "true" : undefined}
                          onClick={() =>
                            setSettings({
                              ...settings,
                              dailyMapEventCount: option.count,
                            })
                          }
                          title={option.description}
                          className={`rounded-lg border px-2 py-2 text-center transition ${
                            selected
                              ? "border-[#e1c48e]/55 bg-[#e1c48e]/14 text-[#fff3d1]"
                              : "border-[#f3ede2]/10 bg-white/[0.025] text-[#f3ede2]/75 hover:border-[#e1c48e]/35 hover:bg-[#e1c48e]/10 hover:text-[#fff3d1]"
                          }`}
                        >
                          <span className="block text-[11.5px] font-medium">{option.shortLabel}</span>
                          {option.count === 3 && (
                            <span className="mt-0.5 block text-[10px] text-[#e1c48e]/75">默认</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-4 rounded-lg border border-[#f3ede2]/10 bg-[#080a0f]/65 p-3.5">
                  <div>
                    <div className="text-xs font-medium text-[#f4ece0]/88">3D 法线昼夜光照（实验功能）</div>
                    <div className="mt-1 text-[11px] leading-relaxed text-[#d8d0c2]/50">
                      实验功能，当前效果不够理想，且进入场景后需要稍等片刻才会切换渲染；默认关闭以保留原画最佳配色，也可随时在游玩左上角时钟里开关。
                    </div>
                  </div>
                  <label className="relative inline-flex shrink-0 cursor-pointer items-center">
                    <input
                      type="checkbox"
                      className="sr-only peer"
                      data-testid="settings-panorama-day-night-toggle"
                      checked={Boolean(settings.enablePanoramaDayNightLighting)}
                      onChange={(event) =>
                        setSettings({
                          ...settings,
                          enablePanoramaDayNightLighting: event.target.checked,
                        })
                      }
                    />
                    <div className="h-5 w-9 rounded-full bg-white/20 after:absolute after:left-[2px] after:top-[2px] after:h-4 after:w-4 after:rounded-full after:border after:border-gray-300 after:bg-white after:transition-all after:content-[''] peer-checked:bg-border-gold peer-checked:after:translate-x-full peer-checked:after:border-white" />
                  </label>
                </div>
                <div className="flex items-center justify-between gap-4 rounded-lg border border-[#f3ede2]/10 bg-[#080a0f]/65 p-3.5">
                  <div>
                    <div className="text-xs font-medium text-[#f4ece0]/88">创作者模式显示编辑标签</div>
                    <div className="mt-1 text-[11px] leading-relaxed text-[#d8d0c2]/50">
                      创作者进入场景时，出口和人物默认和玩家看到的一样。打开后改回常显文字标签。
                    </div>
                  </div>
                  <label className="relative inline-flex shrink-0 cursor-pointer items-center">
                    <input
                      type="checkbox"
                      className="peer sr-only"
                      checked={settings.creatorEditableHotspotLabels === true}
                      onChange={(event) =>
                        setSettings({
                          ...settings,
                          creatorEditableHotspotLabels: event.target.checked,
                        })
                      }
                    />
                    <div className="h-5 w-9 rounded-full bg-white/20 after:absolute after:left-[2px] after:top-[2px] after:h-4 after:w-4 after:rounded-full after:border after:border-gray-300 after:bg-white after:transition-all after:content-[''] peer-checked:bg-border-gold peer-checked:after:translate-x-full peer-checked:after:border-white" />
                  </label>
                </div>
              </div>

              {/* Text API */}
              <div className={selectedSectionId === "text" ? "space-y-3" : "hidden"}>

                <div className="text-[10px] leading-relaxed text-white/40">
                  对话、开局和事件只需要文本模型。请填写兼容接口地址、密钥和模型名，再到「连接测试」验证。更换地址会清空对应密钥。
                </div>

                {settings.textApiType === "custom" && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    className="space-y-3 overflow-hidden pt-2"
                  >
                    <div>
                      <label className="text-xs text-white/50 mb-1 block">
                        接口地址（Base URL，通常以 /v1 结尾）
                      </label>
                      <input
                        type="text"
                        value={settings.textBaseUrl}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            textBaseUrl: e.target.value.trim(), textApiKey: "", textModel: "",
                          })
                        }
                        className="w-full bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white"
                        placeholder="https://api.openai.com/v1"
                      />
                    </div>
                    <ApiKeyPoolEditor
                      value={settings.textApiKey}
                      onChange={(value) => setSettings({ ...settings, textApiKey: value })}
                    />
                    <div>
                      <button
                        onClick={fetchModels}
                        disabled={isFetchingModels}
                        className="wg-btn-subtle-outline h-9 w-full px-4 text-xs font-medium"
                      >
                        {isFetchingModels ? (
                          <motion.div
                            animate={{ rotate: 360 }}
                            transition={{
                              repeat: Infinity,
                              duration: 1,
                              ease: "linear",
                            }}
                            className="h-3.5 w-3.5 rounded-full border-2 border-[#fff3d1]/35 border-t-[#fff3d1]"
                          />
                        ) : null}
                        {isFetchingModels
                          ? "正在连接..."
                          : "连接并获取模型列表"}
                      </button>
                    </div>
                    <div>
                      <label className="text-xs text-white/50 mb-1 block">
                        模型名称 (Model)
                      </label>
                      <input type="text" list="text-model-list" value={settings.textModel}
                        onChange={e => setSettings({ ...settings, textModel: e.target.value })}
                        className="w-full rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-white outline-none focus:border-border-gold/50"
                        placeholder="从列表选择，或填入完整模型名称" />
                      <datalist id="text-model-list">
                        {availableModels.map(m => <option key={m} value={m} />)}
                      </datalist>
                    </div>
                  </motion.div>
                )}

                <details className="rounded-lg border border-[#f3ede2]/10 bg-[#080a0f]/65 px-4 py-3">
                  <summary className="cursor-pointer select-none text-xs font-medium tracking-[0.04em] text-[#d8d0c2]/72 transition hover:text-[#fff3d1]">
                    进阶参数（思考加速、回复方式与字数、上下文整理）
                  </summary>
                  <div className="mt-3 space-y-3">
                    <div className="rounded-lg border border-[#f3ede2]/8 bg-[#0a0b0f] p-3 space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <label htmlFor="dialogue-reasoning-effort" className="text-xs font-medium text-[#f4ece0]/85 block">
                            对话思考加速
                          </label>
                          <div id="dialogue-reasoning-help" className="mt-1 text-[10.5px] leading-relaxed text-[#d8d0c2]/48">
                            降低思考型模型回复前的脑内等待时间；不支持该参数的接口会自动兼容忽略。
                          </div>
                        </div>
                        <select
                          id="dialogue-reasoning-effort"
                          aria-describedby="dialogue-reasoning-help"
                          value={normalizeDialogueReasoningEffort(settings.dialogueReasoningEffort)}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              dialogueReasoningEffort: normalizeDialogueReasoningEffort(e.target.value),
                            })
                          }
                          className="w-40 shrink-0 rounded border border-white/10 bg-[#050608] px-2.5 py-2 text-xs text-white outline-none focus:border-border-gold/50"
                        >
                          <option value="low">低思考（推荐）</option>
                          <option value="minimal">极速（尽量不思考）</option>
                          <option value="">模型默认（不发送）</option>
                        </select>
                      </div>
                    </div>

                    <div className="rounded-lg border border-[#f3ede2]/8 bg-[#0a0b0f] p-3 space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <AutoOptionsToggle enabled={settings.autoOptions !== false} onChange={(autoOptions) =>
                          setSettings((prev) => ({ ...prev, autoOptions }))} />
                        <span className="text-[11px] text-[#d8d0c2]/65">每轮显示四条回复，点选后可修改再发送。</span>
                      </div>
                      <DialogueStyleControl value={settings.dialogueStyle} target={settings.dialogueCharTarget} onChange={(dialogueStyle) =>
                        setSettings((prev) => ({ ...prev, dialogueStyle }))} />
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <label htmlFor="dialogue-char-target" className="text-xs font-medium text-[#f4ece0]/85 block">
                            每轮正文下限（字）
                          </label>
                          <div id="dialogue-char-help" className="mt-1 text-[10.5px] leading-relaxed text-[#d8d0c2]/48">
                            台词、动作和旁白合计。留空按回复方式的默认值，实际字数由模型决定。
                          </div>
                        </div>
                        <input
                          id="dialogue-char-target" aria-describedby="dialogue-char-help"
                          type="number" min="1" max={MAX_DIALOGUE_CHARS} step="1" placeholder="默认"
                          value={settings.dialogueCharTarget || ""}
                          onChange={(e) => setSettings({ ...settings, dialogueCharTarget: dialogueCharTarget(e.target.value) })}
                          className="w-24 shrink-0 bg-[#050608] border border-white/10 rounded px-3 py-2 text-right outline-none focus:border-border-gold/50 text-white"
                        />
                      </div>
                    </div>

                    <div className="rounded-lg border border-[#f3ede2]/8 bg-[#0a0b0f] p-3 space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <label className="text-xs font-medium text-[#f4ece0]/85 block">
                            结算类互动回复（句）
                          </label>
                          <div className="mt-1 text-[10.5px] leading-relaxed text-[#d8d0c2]/48">
                            用于交易等需要结算的互动，不控制日常对话。
                          </div>
                        </div>
                        <input
                          type="number"
                          min="1"
                          max={INTERACTION_REPLY_SENTENCE_TARGET_MAX}
                          step="1"
                          value={interactionReplySentenceTarget}
                          onChange={(e) => updateInteractionReplySentenceTarget(e.target.value)}
                          className="w-20 shrink-0 bg-[#050608] border border-white/10 rounded px-3 py-2 text-right outline-none focus:border-border-gold/50 text-white"
                        />
                      </div>
                    </div>

                    <div className="rounded-lg border border-[#f3ede2]/8 bg-[#0a0b0f] p-3 space-y-3">
                      <div>
                        <div className="text-xs font-medium text-[#f4ece0]/85">
                          长上下文与自动整理
                        </div>
                        <div className="mt-1 text-[10.5px] leading-relaxed text-[#d8d0c2]/48">
                          简单模式：填模型大概上下文，以及到多少 token 开始整理旧事件。
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-xs text-[#d8d0c2]/58 mb-1 block">
                            上下文大小 (k)
                          </label>
                          <input
                            type="number"
                            min="8"
                            max="250"
                            step="1"
                            value={textContextLimitK}
                            onChange={(e) => updateTextContextLimitK(e.target.value)}
                            className="w-full bg-[#050608] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white"
                          />
                        </div>
                        <div>
                          <label className="text-xs text-[#d8d0c2]/58 mb-1 block">
                            开始整理 (k)
                          </label>
                          <input
                            type="number"
                            min="4"
                            max={Math.max(4, textContextLimitK - 2)}
                            step="1"
                            value={textSummaryTriggerK}
                            onChange={(e) => updateTextSummaryTriggerK(e.target.value)}
                            className="w-full bg-[#050608] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white"
                          />
                        </div>
                      </div>
                      <div className="text-[10.5px] leading-relaxed text-[#d8d0c2]/42">
                        这是文字模型的通用预算。不同功能会按各自需要整理旧内容，例如剧情保留事件连续性，创作保留已经确认的设计决定。参考：25k 可设 18k；128k 可设 96k；250k 可设 200k。
                      </div>
                    </div>
                  </div>
                </details>
              </div>

              {/* Image API */}
              <div className={selectedSectionId === "image" ? "space-y-3" : "hidden"}>

                <p className="text-xs leading-relaxed text-[#d8d0c2]/60">仅自己创作世界和生图时需要；游玩内置或分享的现成世界可不填。更换地址会清空对应密钥；角色入景需要服务商支持图片编辑。</p>

                {settings.imageApiType === "custom" && (
                  <div className="space-y-3 pt-1">
                    <div>
                      <label className="text-xs text-[#d8d0c2]/58 mb-1 block">
                        接口地址（Base URL）
                      </label>
                      <input
                        type="text"
                        value={settings.imageBaseUrl}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            imageBaseUrl: e.target.value.trim(), imageApiKey: "", imageModel: "", imageEditModel: "",
                          })
                        }
                        className="w-full bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white"
                        placeholder="https://api.openai.com/v1/images/generations"
                      />
                    </div>
                    <ApiKeyPoolEditor
                      value={settings.imageApiKey}
                      onChange={(value) => setSettings({ ...settings, imageApiKey: value })}
                      label="图片 API Key（可添加多个）"
                      helpText={
                        sharesTokenStationTextKey
                          ? "当前图片 Key 与文字 Key 相同，可能进入非生图分组。请改用“生图分组”的独立 Key。分组正确后仍要以供应商原图的真实像素为准。"
                          : settings.imageBaseUrl.includes("tokenstation.top")
                            ? "这里需要填写供应商“生图分组”的独立 Key，不要复用文字模型 Key。分组正确不代表供应商一定兑现请求尺寸，请以原图像素实测为准。"
                            : undefined
                      }
                    />
                    <div>
                      <button
                        onClick={fetchImageOptions}
                        disabled={isFetchingImageOptions}
                        className="wg-btn-subtle-outline h-9 w-full px-4 text-xs font-medium"
                      >
                        {isFetchingImageOptions ? (
                          <motion.div
                            animate={{ rotate: 360 }}
                            transition={{
                              repeat: Infinity,
                              duration: 1,
                              ease: "linear",
                            }}
                            className="h-3.5 w-3.5 rounded-full border-2 border-[#fff3d1]/35 border-t-[#fff3d1]"
                          />
                        ) : null}
                        {isFetchingImageOptions
                          ? "正在连接..."
                          : "连接站点获取模型列表"}
                      </button>
                    </div>
                    <div>
                      <label className="text-xs text-[#d8d0c2]/58 mb-1 block">
                        模型名称 (Model)
                      </label>
                      <input type="text" list="image-model-list" value={settings.imageModel}
                        onChange={e => setSettings({ ...settings, imageModel: e.target.value })}
                        className="w-full rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-white outline-none focus:border-border-gold/50"
                        placeholder="从列表选择，或填入完整模型名称" />
                      <datalist id="image-model-list">
                        {availableImageModels.map(m => <option key={m} value={m} />)}
                      </datalist>
                    </div>
                  </div>
                )}

                {settings.imageApiType === "novelai" && (
                  <div className="space-y-3 pt-1">
                    <div>
                      <label className="text-xs text-[#d8d0c2]/58 mb-1 block">
                        NovelAI API (Key)
                      </label>
                      <input
                        type="password"
                        value={settings.naiApiKey ?? ""}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            naiApiKey: e.target.value,
                          })
                        }
                        className="w-full bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white"
                        placeholder="msty-..."
                      />
                    </div>
                    <div>
                      <label className="text-xs text-[#d8d0c2]/58 mb-1 block">
                        站点 / 服务地址 (需包含 generate-image 等路径)
                      </label>
                      <input
                        type="text"
                        value={settings.naiBaseUrl ?? ""}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            naiBaseUrl: e.target.value.trim(), naiApiKey: "", naiModel: "",
                          })
                        }
                        className="w-full bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white"
                        placeholder="https://api.novelai.net/ai/generate-image"
                      />
                    </div>

                    <div>
                      <button
                        onClick={fetchImageOptions}
                        disabled={isFetchingImageOptions}
                        className="wg-btn-subtle-outline h-9 w-full px-4 text-xs font-medium"
                      >
                        {isFetchingImageOptions ? (
                          <motion.div
                            animate={{ rotate: 360 }}
                            transition={{
                              repeat: Infinity,
                              duration: 1,
                              ease: "linear",
                            }}
                            className="h-3.5 w-3.5 rounded-full border-2 border-[#fff3d1]/35 border-t-[#fff3d1]"
                          />
                        ) : null}
                        {isFetchingImageOptions
                          ? "正在连接..."
                          : "连接站点获取模型/采样器选项"}
                      </button>
                    </div>

                    <div>
                      <label className="text-xs text-[#d8d0c2]/58 mb-1 block">
                        模型 (Model)
                      </label>
                      <input type="text" list="nai-model-list" value={settings.naiModel}
                        onChange={e => setSettings({ ...settings, naiModel: e.target.value })}
                        className="w-full rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-white outline-none focus:border-border-gold/50"
                        placeholder="从列表选择，或填入完整模型名称" />
                      <datalist id="nai-model-list">
                        {availableImageModels.map(m => <option key={m} value={m} />)}
                      </datalist>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs text-[#d8d0c2]/58 mb-1 block">
                          宽度 (width)
                        </label>
                        <input
                          type="number"
                          value={settings.imageWidth}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              imageWidth: Number(e.target.value),
                            })
                          }
                          className="w-full bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-[#d8d0c2]/58 mb-1 block">
                          高度 (height)
                        </label>
                        <input
                          type="number"
                          value={settings.imageHeight}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              imageHeight: Number(e.target.value),
                            })
                          }
                          className="w-full bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs text-[#d8d0c2]/58 mb-1 block">
                          采样方法 (Sampler)
                        </label>
                        {availableImageSamplers.length > 0 ? (
                          <select
                            value={settings.imageSampler}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                imageSampler: e.target.value,
                              })
                            }
                            className="w-full bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white"
                          >
                            {availableImageSamplers.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={settings.imageSampler}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                imageSampler: e.target.value,
                              })
                            }
                            className="w-full bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white"
                            placeholder="k_euler"
                          />
                        )}
                      </div>
                      <div>
                        <label className="text-xs text-[#d8d0c2]/58 mb-1 block">
                          生成步数 (Steps)
                        </label>
                        <input
                          type="number"
                          value={settings.imageSteps}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              imageSteps: Number(e.target.value),
                            })
                          }
                          className="w-full bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs text-[#d8d0c2]/58 mb-1 block">
                        固定正面提示词
                      </label>
                      <textarea
                        rows={3}
                        value={settings.imagePositivePrompt}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            imagePositivePrompt: e.target.value,
                          })
                        }
                        className="w-full bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-[#d8d0c2]/58 mb-1 block">
                        固定负面提示词
                      </label>
                      <textarea
                        rows={3}
                        value={settings.imageNegativePrompt}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            imageNegativePrompt: e.target.value,
                          })
                        }
                        className="w-full bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white font-mono text-xs"
                      />
                    </div>
                  </div>
                )}

                <details className="rounded-lg border border-[#f3ede2]/10 bg-[#080a0f]/65 px-4 py-3">
                  <summary className="cursor-pointer select-none text-xs font-medium tracking-[0.04em] text-[#d8d0c2]/72 transition hover:text-[#fff3d1]">
                    进阶参数（编辑模型、尺寸、画质、互动插图与接口格式）
                  </summary>
                  <div className="mt-3.5 space-y-4">
                    <div>
                      <label className="text-xs text-[#d8d0c2]/58 mb-1 block">
                        接口格式
                      </label>
                      <select
                        value={settings.imageApiType === "novelai" ? "novelai" : "custom"}
                        onChange={(event) =>
                          setSettings({
                            ...settings,
                            imageApiType: event.target.value as "custom" | "novelai",
                          })
                        }
                        className="w-full bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white"
                      >
                        <option value="custom">OpenAI-compatible（默认）</option>
                        <option value="novelai">NovelAI</option>
                      </select>
                    </div>

                    {settings.imageApiType === "custom" && (
                      <>
                        <div>
                          <label className="text-xs text-[#d8d0c2]/58 mb-1 block">
                            图生图编辑模型（全景编辑 / 人物入景，选填）
                          </label>
                          <input
                            type="text"
                            list={
                              availableImageModels.length > 0
                                ? "settings-image-edit-models"
                                : undefined
                            }
                            value={settings.imageEditModel || ""}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                imageEditModel: e.target.value.trim(),
                              })
                            }
                            data-testid="settings-image-edit-model-input"
                            className="w-full bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white"
                            placeholder="留空跟随主模型（如 gpt-image-2.5-sunburst-max）"
                          />
                          {availableImageModels.length > 0 ? (
                            <datalist id="settings-image-edit-models">
                              {availableImageModels.map((m) => (
                                <option key={m} value={m} />
                              ))}
                            </datalist>
                          ) : null}
                          <div className="text-[10.5px] text-[#d8d0c2]/45 mt-1.5">
                            留空时跟随主模型；若主模型是 2.6 且供应商 2:1 编辑图返回 16:9，系统会自动切到同名 2.5 模型重试，也可在此直接固定编辑模型省去首轮试错。
                          </div>
                        </div>
                        <div>
                          <label className="text-xs text-[#d8d0c2]/58 mb-1 block">
                            图像大小 (Size)
                          </label>
                          <div className="flex gap-2">
                            <select
                              value={
                                ["256x256", "512x512", "1024x1024", "1024x512", "1536x768", "1920x960", "2048x1024", "2560x1280", "3072x1536", "3840x1920"].includes(settings.imageSize)
                                  ? settings.imageSize
                                  : "custom"
                              }
                              onChange={(e) => {
                                if (e.target.value !== "custom") {
                                  setSettings({ ...settings, imageSize: e.target.value });
                                }
                              }}
                              className="bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white w-2/3"
                            >
                              <option value="256x256">256x256</option>
                              <option value="512x512">512x512</option>
                              <option value="1024x1024">1024x1024</option>
                              <option value="1024x512">1024x512 (适配全景)</option>
                              <option value="1536x768">1536x768 (适配全景)</option>
                              <option value="1920x960">1920x960 (适配全景)</option>
                              <option value="2048x1024">2048x1024 (高清全景)</option>
                              <option value="2560x1280">2560x1280 (超清全景)</option>
                              <option value="3072x1536">3072x1536 (高精细全景)</option>
                              <option value="3840x1920">3840x1920 (默认，已验证)</option>
                              <option value="custom">自定义输入</option>
                            </select>
                            <input
                              type="text"
                              value={settings.imageSize}
                              onChange={(e) =>
                                setSettings({
                                  ...settings,
                                  imageSize: e.target.value,
                                })
                              }
                              className="w-1/3 bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white"
                              placeholder="例如 3840x1920"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="text-xs text-[#d8d0c2]/58 mb-1 block">
                            图像质量 (Quality)
                          </label>
                          <div className="flex gap-2">
                            <select
                              value={
                                ["", "none", "auto", "low", "medium", "high", "max"].includes(settings.imageQuality || "")
                                  ? settings.imageQuality || ""
                                  : "custom"
                              }
                              onChange={(e) => {
                                if (e.target.value !== "custom") {
                                  setSettings({ ...settings, imageQuality: e.target.value });
                                }
                              }}
                              className="bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white w-2/3"
                            >
                              <option value="">程序默认（推荐）</option>
                              <option value="none">不发送质量参数</option>
                              <option value="auto">auto（自动）</option>
                              <option value="low">low（低）</option>
                              <option value="medium">medium（中）</option>
                              <option value="high">high（高）</option>
                              <option value="max">max（最高画质）</option>
                              <option value="custom">自定义输入</option>
                            </select>
                            <input
                              type="text"
                              value={settings.imageQuality || ""}
                              onChange={(e) =>
                                setSettings({
                                  ...settings,
                                  imageQuality: e.target.value.trim(),
                                })
                              }
                              className="w-1/3 bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white"
                              placeholder="例如 max"
                            />
                          </div>
                          <div className="text-[10.5px] text-[#d8d0c2]/45 mt-1.5">
                            程序默认：场景全景与多人入景在 max 模型上使用 max（其余回退 high），地图块用 auto。供应商不认该参数时选“不发送”。
                          </div>
                        </div>
                      </>
                    )}

                    <div className="space-y-3 border-t border-[#f3ede2]/8 pt-3">
                      <label className="block text-xs text-[#d8d0c2]/65">
                        互动插图绘制方式
                        <select
                          value={settings.interactionCgMode || "auto"}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              interactionCgMode: e.target.value as "auto" | "manual" | "off",
                            })
                          }
                          className="mt-1.5 w-full rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-white outline-none focus:border-border-gold/50"
                        >
                          <option value="auto">自动</option>
                          <option value="manual">只手动</option>
                          <option value="off">关闭</option>
                        </select>
                      </label>
                      <label className="block text-xs text-[#d8d0c2]/65">
                        互动插图模型（选填）
                        <input
                          value={settings.interactionCgModel || ""}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              interactionCgModel: e.target.value.trim(),
                            })
                          }
                          placeholder="留空跟随总图片模型"
                          className="mt-1.5 w-full rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-white outline-none focus:border-border-gold/50"
                        />
                      </label>
                      <p className="text-[10.5px] leading-relaxed text-[#d8d0c2]/45">
                        自动模式只为有可见瞬间的物品互动画插图，文字会先显示；不希望游玩时自动生图可改为「只手动」或「关闭」。
                      </p>
                    </div>
                  </div>
                </details>
              </div>
              {/* API Speed Diagnostic / Benchmarking */}
              <div className={selectedSectionId === "diagnostics" ? "space-y-3" : "hidden"}>
                <div className="flex items-center justify-between gap-3 text-xs text-white/46">
                  <span>对当前配置发起真实请求</span>
                  <span className="text-[10px] text-white/30">图片测试会消耗一次额度</span>
                </div>
                
                <div className="bg-[#0a0b0d] border border-white/5 rounded-lg p-3 space-y-3 text-xs leading-relaxed text-white/80">
                  {(["text", "image"] as const).map(target => {
                    const result = latencyResults?.[target];
                    const ready = configured(settings, target);
                    return <div key={target} className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button type="button" disabled={!ready || latencyTesting} onClick={() => runSpeedTest(target)}
                          className="wg-btn-gold-glass h-9 px-4 text-xs">
                          {target === "text" ? "测试文字 API" : "测试图像 API（会生图）"}
                        </button>
                        <span role="status" className={result?.status === "ok" ? "text-emerald-300" : "text-white/65"}>
                          {!ready ? (target === "image" ? "可选，未配齐" : "请先填写文本模型") : !result ? "未验证" : result.status === "ok" ? `连接成功 · ${result.latencyMs}ms` : "连接失败"}
                        </span>
                      </div>
                      {result?.error && <p className="break-words text-amber-200">{String(result.error).slice(0,160)}</p>}
                    </div>;
                  })}
                  {latencyTesting && <p role="status">正在测试，请稍候…</p>}
                  <p className="text-white/55">测试文字不会生图。图像测试按当前尺寸生成一张图片，不验证图片编辑能力。</p>
                  <div className="pt-3 border-t border-white/5 space-y-2">
                    <div className="text-[11px] text-white/55">
                      图片识别测试：把一张很小的测试图发送给当前文字模型，确认它是否真正接收 image_url。
                    </div>
                    {visionResult?.status && (
                      <div className="rounded bg-black/20 px-2 py-1.5 text-[11px] text-white/70">
                        {visionResult.status === "ok"
                          ? `识别成功（${visionResult.latencyMs || 0}ms）：${visionResult.recognizedText || "（模型没有返回文字）"}`
                          : `识别失败：${visionResult.error || "未知错误"}`}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={runVisionTest}
                      disabled={visionTesting}
                      className="wg-btn-subtle-outline h-9 w-full text-xs font-medium disabled:opacity-50"
                    >
                      {visionTesting ? "正在测试图片识别…" : "测试文字 API 的图片识别"}
                    </button>
                  </div>

                  {import.meta.env.DEV && <details className="border-t border-[#f3ede2]/10 pt-3">
                    <summary className="cursor-pointer select-none text-[11.5px] font-medium text-[#d8d0c2]/68 hover:text-[#fff3d1]">
                      开发者调试：Image2 裸提示词对照
                    </summary>
                    <div className="mt-3 space-y-2.5">
                      <div className="text-[10.5px] leading-relaxed text-[#d8d0c2]/45">
                        不读取世界卡或概念图参考，只把下面这段话交给当前图片模型。尺寸固定为 3072x2048，与创作者向导第二步一致。
                      </div>
                      <textarea
                        aria-label="Image2 裸提示词"
                        value={directImagePrompt}
                        onChange={(event) => setDirectImagePrompt(event.target.value)}
                        rows={5}
                        className="w-full resize-y rounded-md border border-[#f3ede2]/12 bg-black/30 px-3 py-2 text-xs leading-5 text-[#f4ece0] outline-none focus:border-[#e1c48e]/50"
                      />
                      <button
                        type="button"
                        onClick={runDirectImageTest}
                        disabled={directImageTesting || !directImagePrompt.trim()}
                        className="wg-btn-subtle-outline h-9 w-full text-xs font-medium text-[#e1c48e] disabled:opacity-50"
                      >
                        {directImageTesting ? "正在直接生成…" : "直接生成 A 图"}
                      </button>
                      {directImageResult?.error ? (
                        <div className="rounded bg-red-950/40 px-2 py-1.5 text-[11px] text-red-300">
                          {directImageResult.error}
                        </div>
                      ) : null}
                      {directImageResult?.image ? (
                        <div className="space-y-2">
                          <img
                            src={directImageResult.image}
                            alt="Image2 裸提示词测试结果"
                            className="aspect-[3/2] w-full rounded border border-white/10 object-cover"
                          />
                          <div className="text-[10px] text-white/45">
                            请求 {directImageResult.size || "未知"} · 供应商原图 {directImageResult.sourceSize || "未知"}
                          </div>
                          <details className="text-[10px] text-white/45">
                            <summary className="cursor-pointer text-white/60">
                              查看供应商最终收到的提示词
                            </summary>
                            <pre className="mt-2 whitespace-pre-wrap rounded bg-black/30 p-2 font-sans leading-5">
                              {directImageResult.prompt}
                            </pre>
                          </details>
                        </div>
                      ) : null}
                    </div>
                  </details>}
                </div>
              </div>
                  </div>
                </div>
              </main>
            </div>

            <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-[#f3ede2]/10 bg-[#080a0f]/60 px-5 py-3.5 sm:px-6">
              <span className="text-xs text-[#d8d0c2]/48">修改会自动保存在本机</span>
              <button
                onClick={closeSettings}
                className="wg-btn-gold-glass h-9 min-w-[116px] px-5 text-xs"
              >
                完成
              </button>
            </footer>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
