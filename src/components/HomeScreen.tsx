import { CreatorGuideNotice } from "./CreatorGuideNotice";
import { FirstPlay } from "./FirstPlay";
import { DeferredPanel } from "./DeferredPanel";
import { WorldGalleryCard } from "./WorldGalleryCard";
import { creatorPlanningPlaces, isPlanningWrapper } from "../../shared/creatorPlanningDocument";
import { newCreatorInterview } from "../../shared/newCreatorInterview";
import { lazy, useCallback, useEffect, useRef, useState, type CSSProperties, type Dispatch, type ReactNode, type SetStateAction } from "react";
import {
  BookOpen,
  Check,
  ChevronRight,
  Clock3,
  Copy,
  Download,
  FolderOpen,
  HardDrive,
  Loader2,
  Import,
  Maximize2,
  Minimize2,
  Monitor,
  Pencil,
  Plus,
  Play,
  RefreshCcw,
  Settings,
  Share2,
  Trash2,
  Upload,
  Workflow,
  X,
} from "lucide-react";
import { builtInScenarios } from "../data/defaultScenarios";
import type { GameSettings } from "../config/defaultSettings";
import {
  checkWorkflowWorkbenchEnabled,
  deleteWorldSave,
  duplicateWorldSave,
  listWorldSaves,
  readWorldSave,
  renameWorldSave,
  writeWorldSave,
} from "../lib/api";
import type { Scenario, WorldSaveData, WorldSaveSummary } from "../types/game";
import {
  type GeneratedWorldShareMode,
} from "../lib/generatedWorldShare";
import {
  createWorldGatePackage,
  formatPackageBytes,
  importAnyWorldFile,
  triggerBlobDownload,
} from "../lib/worldGatePackage";
import { WorldExportModal } from "./WorldExportModal";
import { downloadCreatorProject, normalizeImportedScenario } from "../lib/scenarioShare";
import { openCreatorProjectFile } from "../lib/creatorProjectFiles";
import {
  getCreatorProjectStorageLocation,
  type CreatorProjectStorageLocation,
} from "../lib/localProjectStorage";
import { isAutoOpeningScene, prepareScenarioForPlayOrSave } from "../lib/scenarioDefaults";
import { loadScenariosFromLocalProjectLibrary } from "../lib/storage";
import { playUiSound } from "../lib/uiFeedback";
import { buildWorldCardViewSummary, matchesScenario, savesForWorld, worldTitle } from "../lib/worldCardView";
import { WorldCardDetailModal } from "./WorldCardDetailModal";
import { CreatorDirectorySettings } from "./CreatorDirectorySettings";
import { SeedWorldDialog } from "./SeedWorldDialog";

const WorkflowWorkbench = import.meta.env.DEV ? lazy(() =>
  import("./WorkflowWorkbench").then(module => ({ default: module.WorkflowWorkbench })),
) : null;

type HomeScreenProps = {
  preloadGameScreen: () => void;
  preloadEditor?: () => Promise<unknown>;
  scenarios: Scenario[];
  setScenarios: Dispatch<SetStateAction<Scenario[]>>;
  selectedScenarioId: string;
  setSelectedScenarioId: Dispatch<SetStateAction<string>>;
  setViewingScenario: Dispatch<SetStateAction<Scenario | null>>;
  isFullscreen: boolean;
  toggleFullscreen: () => void;
  openSettings: () => void;
  settingsOpen: boolean;
  hideGuide: boolean;
  openPresets: () => void;
  saveScenarios: (scenarios: Scenario[], changedId?: string) => void;
  loadWorldSave: (save: WorldSaveData) => void | Promise<void>;
  editWorldSave: (save: WorldSaveData) => void | Promise<void>;
  configureModel: (tab: "text"|"image") => void;
  startInitialWorld: (scenario: Scenario, journey?: import("../../shared/journey").Journey, narratorPreference?: string) => void | Promise<void>;
  scenarioEditorModal: ReactNode;
  settingsModal: ReactNode;
  presetsModal: ReactNode;
  settings: GameSettings;
  setSettings: Dispatch<SetStateAction<GameSettings>>;
};

function parseWorldSaveUpdatedAt(value: string) {
  const timestamp = Date.parse(value || "");
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function dedupeWorldSaveSummaries(saves: WorldSaveSummary[]) {
  const byId = new Map<string, WorldSaveSummary>();
  for (const save of saves) {
    const key = `${save.storage || "local"}:${save.id}`;
    const existing = byId.get(key);
    if (!existing || parseWorldSaveUpdatedAt(save.updatedAt) >= parseWorldSaveUpdatedAt(existing.updatedAt)) {
      byId.set(key, save);
    }
  }
  return [...byId.values()].sort(
    (left, right) => parseWorldSaveUpdatedAt(right.updatedAt) - parseWorldSaveUpdatedAt(left.updatedAt),
  );
}

function creatorDraftProgress(scenario: Scenario) {
  const interview = scenario.creativeBrief?.creatorInterview;
  const messages = interview && "messages" in interview ? interview.messages : [];
  if (interview?.draft?.trim()) return "有一段未发送的文字";
  if (interview && "pendingMessageId" in interview && interview.pendingMessageId) {
    return messages.length === 1 ? "第一句话已保存 · 尚未收到回复" : "上一条消息已保存 · 尚未收到回复";
  }
  const counts = (regions: number, places: number, people = 0) => [
    regions && `${regions} 个区域`, places && `${places} 个地点`, people && `${people} 份人物档案`,
  ].filter(Boolean).join("、");
  const built = counts(scenario.mapRegions?.length || 0, scenario.presetLocations?.length || 0, scenario.characterProfiles?.length || 0);
  if (built) return `工程已有 ${built}`;
  if (interview && "plan" in interview && interview.plan?.trim()) {
    const places = creatorPlanningPlaces(interview.plan);
    const planned = counts(places.filter(p => p.kind !== "场景" && !isPlanningWrapper(p)).length, places.filter(p => p.kind === "场景").length);
    return planned ? `草案已保存 · ${planned}待搭建` : "文字草案已保存";
  }
  return messages.length ? "构思对话已保存" : "世界想法已保存";
}

export function HomeScreen({
  scenarios,
  setScenarios,
  selectedScenarioId,
  setSelectedScenarioId,
  setViewingScenario,
  isFullscreen,
  toggleFullscreen,
  openSettings, settingsOpen, hideGuide,
  openPresets,
  saveScenarios,
  loadWorldSave,
  editWorldSave,
  startInitialWorld, configureModel,
  preloadEditor, preloadGameScreen,
  scenarioEditorModal,
  settingsModal,
  presetsModal,
  settings,
  setSettings,
}: HomeScreenProps) {
  const [worldSaves, setWorldSaves] = useState<WorldSaveSummary[]>([]);
  const [worldSaveError, setWorldSaveError] = useState<string | null>(null);
  const [loadingSaveId, setLoadingSaveId] = useState<string | null>(null);
  const [worldSaveManagerOpen, setWorldSaveManagerOpen] = useState(false);
  const [refreshingSaves, setRefreshingSaves] = useState(false);
  const [editingSaveId, setEditingSaveId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [pendingSaveAction, setPendingSaveAction] = useState<string | null>(null);
  const [deleteConfirmSaveId, setDeleteConfirmSaveId] = useState<string | null>(null);
  const [workflowWorkbenchEnabled, setWorkflowWorkbenchEnabled] = useState(false);
  const [workflowWorkbenchOpen, setWorkflowWorkbenchOpen] = useState(false);
  const [shareMessage, setShareMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [sharingSaveId, setSharingSaveId] = useState<string | null>(null);
  const [importingGeneratedWorld, setImportingGeneratedWorld] = useState(false);
  const [importProgressText, setImportProgressText] = useState<string | null>(null);
  const [shareWorldTarget, setShareWorldTarget] = useState<WorldSaveSummary | null>(null);
  const [exportScenarioTarget, setExportScenarioTarget] = useState<Scenario | null>(null);
  const [exportProgressText, setExportProgressText] = useState<string | null>(null);
  const [exportModalError, setExportModalError] = useState<string | null>(null);
  const [exportModalNotice, setExportModalNotice] = useState<string | null>(null);
  const [worldCardTarget, setWorldCardTarget] = useState<Scenario | null>(null);
  const [identityThresholdOpen, setIdentityThresholdOpen] = useState(false);
  const [previewBackdropSrc, setPreviewBackdropSrc] = useState<string | null>(null);
  const [firstPlayOpen, setFirstPlayOpen] = useState(false);
  const [creatorProgressOpen, setCreatorProgressOpen] = useState(false);
  const [seedOpen, setSeedOpen] = useState(false);
  const [creationSaveSearch, setCreationSaveSearch] = useState("");
  const [creatorMoreOpen, setCreatorMoreOpen] = useState(false);
  const [creatorActionsId, setCreatorActionsId] = useState<string | null>(null);
  const [creatorBackupsOpen, setCreatorBackupsOpen] = useState(false);
  const [restoringCreatorLibrary, setRestoringCreatorLibrary] = useState(false);
  const [deleteCreatorDraftId, setDeleteCreatorDraftId] = useState<string | null>(null);
  const [exportingCreatorId, setExportingCreatorId] = useState<string | null>(null);
  const [creatorStorage, setCreatorStorage] = useState<CreatorProjectStorageLocation | "loading" | "unavailable">("loading");
  const [showFoldedTestCards, setShowFoldedTestCards] = useState(false);
  const [devToolsOpen, setDevToolsOpen] = useState(false);
  const [brokenCoverIds, setBrokenCoverIds] = useState<Record<string, boolean>>({});
  const galleryScrollRef = useRef<HTMLDivElement | null>(null);
  const creatorFileBusy = importingGeneratedWorld || exportingCreatorId !== null;

  // Only warm the screen the player actually selected.
  useEffect(() => {
    if (!worldCardTarget && !creatorProgressOpen) return;
    const warm = () => {
      if (worldCardTarget) preloadGameScreen();
      else void preloadEditor?.().catch(() => {});
    };
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(warm, {timeout: 500});
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(warm, 80);
    return () => window.clearTimeout(id);
  }, [worldCardTarget, creatorProgressOpen, preloadEditor, preloadGameScreen]);

  const restoreCreatorLibrary = async () => {
    if (restoringCreatorLibrary) return;
    setRestoringCreatorLibrary(true);
    setWorldSaveError(null);
    try {
      const loaded = await loadScenariosFromLocalProjectLibrary(builtInScenarios);
      if (!loaded?.length) {
        setWorldSaveError("本机工程库里没有可恢复的创作工程。");
        return;
      }
      setScenarios(loaded);
      setShareMessage({ type: "success", text: `已从本机工程库恢复 ${loaded.length} 个工程。` });
    } catch (error) {
      setWorldSaveError((error as Error).message || "读取本机工程库失败。");
    } finally {
      setRestoringCreatorLibrary(false);
    }
  };
  useEffect(() => {
    if (!creatorProgressOpen) return;
    let cancelled = false;
    setCreatorStorage("loading");
    getCreatorProjectStorageLocation()
      .then((location) => {
        if (!cancelled) setCreatorStorage(location);
      })
      .catch(() => {
        if (!cancelled) setCreatorStorage("unavailable");
      });
    return () => { cancelled = true; };
  }, [creatorProgressOpen]);

  const refreshWorldSaves = useCallback(async () => {
    setRefreshingSaves(true);
    try {
      const saves = await listWorldSaves();
      setWorldSaves(dedupeWorldSaveSummaries(saves));
      setWorldSaveError(null);
    } catch (error) {
      setWorldSaveError((error as Error).message || "读取存档列表失败");
    } finally {
      setRefreshingSaves(false);
    }
  }, []);

  // Returning from a scene preview also mounts Home behind the editor. Do not
  // read every game save until the player can see the list. StrictMode repeats
  // mount effects, so remember when this instance requested its initial list.
  const requestedInitialSaves = useRef(false);
  const editorOpen = Boolean(scenarioEditorModal);
  useEffect(() => {
    if (editorOpen || requestedInitialSaves.current) return;
    requestedInitialSaves.current = true;
    void refreshWorldSaves();
  }, [editorOpen, refreshWorldSaves]);

  useEffect(() => {
    let cancelled = false;
    if (!import.meta.env.DEV) return;
    checkWorkflowWorkbenchEnabled().then((enabled) => {
      if (cancelled) return;
      setWorkflowWorkbenchEnabled(enabled);
      if (enabled && new URLSearchParams(window.location.search).get("promptEditor") === "1") {
        setWorkflowWorkbenchOpen(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const continueWorldSave = async (saveSummary: WorldSaveSummary) => {
    setLoadingSaveId(saveSummary.id);
    setPendingSaveAction(`load:${saveSummary.id}`);
    setWorldSaveError(null);
    try {
      const save =
        saveSummary.storage === "server"
          ? await duplicateWorldSave(saveSummary.id, `${saveSummary.name} - 新分支`, "server")
          : await readWorldSave(saveSummary.id, "local");
      await loadWorldSave(save);
    } catch (error) {
      setWorldSaveError((error as Error).message || "读取存档失败");
    } finally {
      setLoadingSaveId(null);
      setPendingSaveAction(null);
    }
  };

  const editSavedWorld = async (summary: WorldSaveSummary) => {
    if (loadingSaveId) return;
    setLoadingSaveId(summary.id); setWorldSaveError(null);
    try {
      const save = summary.storage === "server"
        ? await duplicateWorldSave(summary.id, `${summary.name} · 创作`, "server")
        : await readWorldSave(summary.id, "local");
      if (!save.session.worldExtensions?.illustratedRegionMaps?.length) throw new Error("这个存档还没有区域地图，请选择已完成地图制作的世界。");
      if (summary.storage !== "server") await duplicateWorldSave(summary.id, `${summary.name} · 编辑前备份`, "local");
      await editWorldSave(save);
    } catch (error) { setWorldSaveError((error as Error).message); }
    finally { setLoadingSaveId(null); }
  };

  const startRenameSave = (save: WorldSaveSummary) => {
    setEditingSaveId(save.id);
    setEditingName(save.name);
    setDeleteConfirmSaveId(null);
    setWorldSaveError(null);
  };

  const submitRenameSave = async (saveId: string) => {
    const name = editingName.trim();
    if (!name) {
      setWorldSaveError("存档名不能为空");
      return;
    }
    setPendingSaveAction(`rename:${saveId}`);
    setWorldSaveError(null);
    try {
      await renameWorldSave(saveId, name, "local");
      setEditingSaveId(null);
      setEditingName("");
      await refreshWorldSaves();
    } catch (error) {
      setWorldSaveError((error as Error).message || "重命名本地存档失败");
    } finally {
      setPendingSaveAction(null);
    }
  };

  const duplicateSave = async (save: WorldSaveSummary) => {
    setPendingSaveAction(`duplicate:${save.id}`);
    setDeleteConfirmSaveId(null);
    setWorldSaveError(null);
    try {
      await duplicateWorldSave(save.id, undefined, save.storage || "local");
      await refreshWorldSaves();
    } catch (error) {
      setWorldSaveError((error as Error).message || "复制存档失败");
    } finally {
      setPendingSaveAction(null);
    }
  };

  const removeSave = async (saveId: string) => {
    if (deleteConfirmSaveId !== saveId) {
      setDeleteConfirmSaveId(saveId);
      setEditingSaveId(null);
      return;
    }

    setPendingSaveAction(`delete:${saveId}`);
    setWorldSaveError(null);
    try {
      await deleteWorldSave(saveId, "local");
      setDeleteConfirmSaveId(null);
      await refreshWorldSaves();
    } catch (error) {
      setWorldSaveError((error as Error).message || "删除本地存档失败");
    } finally {
      setPendingSaveAction(null);
    }
  };

  const formatSaveTime = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const isSaveLikelyDeadOpening = (save: WorldSaveSummary) =>
    save.sceneCount <= 1 && save.hotspotCount <= 0;

  const hasBusySaveAction = Boolean(
    pendingSaveAction ||
      loadingSaveId ||
      refreshingSaves ||
      sharingSaveId ||
      importingGeneratedWorld,
  );

  const createCustomScenario = () => {
    const newId = `custom_${Date.now()}`;
    const newScenario: Scenario = {
      id: newId,
      title: "未命名世界",
      description: "",
      playerIdentity: "",
      startingLocation: "",
      seedLocations: [],
      mainObjective: "",
      systemPrompt: "",
      creativeBrief: { regionCount: 5, creatorDraft: true, creatorWorkflowVersion: 2, creatorInterview: newCreatorInterview() },
    };
    setScenarios((current) => {
      const nextScenarios = [newScenario, ...current];
      saveScenarios(nextScenarios, newScenario.id);
      return nextScenarios;
    });
    setSelectedScenarioId(newId);
    setViewingScenario(newScenario);
    setCreatorProgressOpen(false);
    setDeleteCreatorDraftId(null);
  };

  const creatorDrafts = scenarios.filter(
    (scenario) => scenario.creativeBrief?.creatorDraft === true,
  );
  // RULES G26: the creator list shows only worlds with content; empty drafts
  // are hidden (not deleted), backups/copies sit in a collapsed group.
  const isEmptyCreatorDraft = (scenario: Scenario) => {
    const interview = scenario.creativeBrief?.creatorInterview;
    return !scenario.mapRegions?.length && !scenario.presetLocations?.length
      && !scenario.characterProfiles?.length
      && !(interview && "setupFields" in interview && Object.values(interview.setupFields || {}).some(value => value.trim()))
      && !interview?.wish?.trim() && !interview?.draft?.trim()
      && !(interview && "messages" in interview && interview.messages?.length)
      && !scenario.creativeBrief?.wish?.trim();
  };
  const isCreatorBackupTitle = (title = "") =>
    /备份|副本|应急继续制作|恢复|验收|实测|测试|验证|示例|（\d+）$/.test(title);
  const visibleCreatorDrafts = creatorDrafts
    .filter((scenario) => !isEmptyCreatorDraft(scenario))
    .sort((a, b) => (b.creativeBrief?.updatedAt || 0) - (a.creativeBrief?.updatedAt || 0));
  // Same name: only the most recently edited copy stays in the main list.
  const seenCreatorTitles = new Set<string>();
  const mainCreatorDrafts = visibleCreatorDrafts.filter((scenario) => {
    const title = (scenario.title || "未命名世界").trim();
    if (isCreatorBackupTitle(title) || seenCreatorTitles.has(title)) return false;
    seenCreatorTitles.add(title);
    return true;
  });
  const mainCreatorDraftIds = new Set(mainCreatorDrafts.map((scenario) => scenario.id));
  const backupCreatorDrafts = visibleCreatorDrafts.filter((scenario) => !mainCreatorDraftIds.has(scenario.id));
  const hiddenEmptyDraftCount = creatorDrafts.length - visibleCreatorDrafts.length;
  const renderCreatorDraftRow = (scenario: Scenario) => {
    const title = scenario.title || "未命名世界";
    const interview = scenario.creativeBrief?.creatorInterview;
    const preview = interview?.draft?.trim() || interview?.wish || scenario.creativeBrief?.wish || scenario.description;
    return (
      <div key={scenario.id} className="py-3">
        <div className="flex items-start gap-3">
          <button type="button" onClick={() => continueCreatorDraft(scenario)} disabled={creatorFileBusy}
            className="group min-w-0 flex-1 rounded text-left disabled:opacity-45" aria-label={`继续编辑「${title}」`}>
            <span className="block text-sm font-semibold text-white/90 group-hover:text-border-gold">{title}</span>
            <span className="mt-1 block text-xs leading-5 text-border-gold">{creatorDraftProgress(scenario)}</span>
            {preview && <span className="mt-0.5 block truncate text-xs text-white/50">{preview}</span>}
          </button>
          <button type="button" aria-expanded={creatorActionsId === scenario.id} aria-label={`更多操作：${title}`}
            className="shrink-0 rounded px-2 py-1 text-xs text-white/55 hover:bg-white/5 hover:text-white"
            onClick={() => { setCreatorActionsId(creatorActionsId === scenario.id ? null : scenario.id); setDeleteCreatorDraftId(null); }}>
            更多
          </button>
        </div>
        {creatorActionsId === scenario.id && <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-white/[0.035] p-2">
          <span className="mr-auto text-[11px] text-white/50" title={scenario.id}>工程编号 {scenario.id.slice(-12)}</span>
            <button
              type="button"
              onClick={() => void exportCreatorDraft(scenario)}
              disabled={creatorFileBusy}
              className="inline-flex h-9 gap-1.5 px-2.5 text-xs items-center justify-center rounded-md border border-white/15 text-white/65 transition hover:border-border-gold/40 hover:text-border-gold disabled:opacity-45"
              title="下载完整工程副本，包含文字、图片与已登记动画"
              aria-label={`导出「${scenario.title || "未命名世界"}」工程`}
            >
              {exportingCreatorId === scenario.id
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : <Download className="h-4 w-4" />} 导出
            </button>
            <button
              type="button"
              onClick={() => duplicateCreatorDraft(scenario)}
              disabled={creatorFileBusy}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-white/10 px-2.5 text-[11px] text-white/52 transition hover:border-border-gold/30 hover:text-border-gold"
              title="完整复制这份创作进度，原存档保持不变"
              data-testid="creator-draft-duplicate"
            >
              <Copy className="h-3.5 w-3.5" />
              复制
            </button>
            <button
              type="button"
              onClick={() => removeCreatorDraft(scenario.id)}
              disabled={creatorFileBusy}
              className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-2.5 text-[11px] transition ${
                deleteCreatorDraftId === scenario.id
                  ? "border-red-400/35 bg-red-500/12 text-red-200"
                  : "border-white/10 text-white/42 hover:border-red-400/25 hover:text-red-300"
              }`}
              title={deleteCreatorDraftId === scenario.id ? "再次点击确认删除" : "删除创作进度"}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {deleteCreatorDraftId === scenario.id ? "确认删除" : "删除"}
            </button>
        </div>}
      </div>
    );
  };
  const hasPlayableOpeningScenes = (scenario?: Scenario | null) =>
    Boolean(
      scenario?.openingScenes?.some((opening) => {
        if (!opening || isAutoOpeningScene(opening) || !opening.scene) return false;
        const variants = opening.scene.imageVariants || [];
        return variants.some(
          (variant) =>
            Boolean(variant?.url) &&
            !variant.error &&
            !String(variant.url).startsWith("data:image/svg+xml"),
        );
      }),
    );
  const resolveScenarioCoverImage = (scenario?: Scenario | null) => {
    if (!scenario) return "";
    if (scenario.coverImage) return scenario.coverImage;
    for (const opening of scenario.openingScenes || []) {
      if (!opening || isAutoOpeningScene(opening) || !opening.scene) continue;
      const variants = opening.scene.imageVariants || [];
      const active = variants.find((v) => v.id === opening.scene?.activeImageId) || variants[0];
      if (active?.url && !active.error && !String(active.url).startsWith("data:image/svg+xml")) {
        return active.url;
      }
    }
    return scenario.styleReferenceImages?.[0] || "";
  };
  const playableScenarios = scenarios.filter(
    (scenario) =>
      scenario.creativeBrief?.creatorDraft !== true ||
      hasPlayableOpeningScenes(scenario),
  );
  const isTestWorldCard = (scenario: Scenario) => {
    const title = (scenario.title || "").trim();
    return (
      /^【.*(?:验收|烟测|临时|测试|回归|基准).*】/.test(title) ||
      title === "自定义世界卡" ||
      /验收临时卡|烟测|测试副本/.test(title)
    );
  };
  const featuredScenarios = playableScenarios.filter((scenario) => !isTestWorldCard(scenario));
  const foldedTestScenarios = playableScenarios.filter((scenario) => isTestWorldCard(scenario));
  const displayScenarios = featuredScenarios.length > 0 ? featuredScenarios : playableScenarios;
  const getSavesForScenario = (scenario: Scenario) => savesForWorld(scenario, worldSaves);
  // Imported saves can outlive the card. Keep them accessible without mixing other worlds in.
  const detachedSaves = worldSaves.filter(save => !playableScenarios.some(s => matchesScenario(save, s)));
  const managedSaves = worldCardTarget ? getSavesForScenario(worldCardTarget) : detachedSaves;
  const hasValidCover = (scenario?: Scenario | null) =>
    Boolean(resolveScenarioCoverImage(scenario) && scenario && !brokenCoverIds[scenario.id]);
  const selectedScenarioObj =
    displayScenarios.find((s) => s.id === selectedScenarioId) ||
    playableScenarios.find((s) => s.id === selectedScenarioId) ||
    null;
  const firstCoveredScenario =
    displayScenarios.find((s) => hasPlayableOpeningScenes(s) && hasValidCover(s)) ||
    displayScenarios.find((s) => hasValidCover(s)) ||
    null;
  const activeHeroScenario =
    (hasValidCover(selectedScenarioObj) ? selectedScenarioObj : null) ||
    firstCoveredScenario ||
    selectedScenarioObj ||
    displayScenarios[0] ||
    null;
  const activeHeroCoverSrc = resolveScenarioCoverImage(activeHeroScenario);
  const latestSave = worldSaves[0] || null;
  const heroBgSrc =
    (activeHeroCoverSrc && activeHeroScenario && !brokenCoverIds[activeHeroScenario.id]
      ? activeHeroCoverSrc
      : null) ||
    (latestSave?.thumbnailUrl && !brokenCoverIds[`save:${latestSave.id}`]
      ? latestSave.thumbnailUrl
      : null);

  const continueCreatorDraft = (scenario: Scenario) => {
    setSelectedScenarioId(scenario.id);
    setViewingScenario(scenario);
    setCreatorProgressOpen(false);
    setDeleteCreatorDraftId(null);
  };

  const exportCreatorDraft = async (scenario: Scenario) => {
    if (creatorFileBusy) return;
    setExportingCreatorId(scenario.id);
    setShareMessage(null);
    try {
      const localPath = await downloadCreatorProject(scenario);
      setShareMessage({
        type: "success",
        text: localPath
          ? `已发起「${scenario.title}」工程文件下载，并在项目目录保留副本。`
          : `已发起「${scenario.title}」工程文件下载。`,
      });
    } catch (error) {
      setShareMessage({ type: "error", text: (error as Error).message || "工程导出失败。" });
    } finally {
      setExportingCreatorId(null);
    }
  };

  const duplicateCreatorDraft = (scenario: Scenario) => {
    const baseTitle = `${scenario.title || "未命名世界"}·应急继续制作`;
    let title = baseTitle;
    let suffix = 2;
    while (scenarios.some((candidate) => candidate.title === title)) {
      title = `${baseTitle}（${suffix}）`;
      suffix += 1;
    }
    const duplicate: Scenario = {
      ...structuredClone(scenario),
      id: `custom_${Date.now()}`,
      title,
      creativeBrief: {
        ...(scenario.creativeBrief || {}),
        creatorDraft: true,
        emergencyConnectionMode: true,
      },
    };
    setScenarios((current) => {
      const nextScenarios = [duplicate, ...current];
      saveScenarios(nextScenarios, duplicate.id);
      return nextScenarios;
    });
    setSelectedScenarioId(duplicate.id);
    setViewingScenario(duplicate);
    setCreatorProgressOpen(false);
    setDeleteCreatorDraftId(null);
  };

  const removeCreatorDraft = (scenarioId: string) => {
    if (deleteCreatorDraftId !== scenarioId) {
      setDeleteCreatorDraftId(scenarioId);
      return;
    }
    const updated = scenarios.filter((scenario) => scenario.id !== scenarioId);
    setScenarios(updated);
    saveScenarios(updated, scenarioId);
    if (selectedScenarioId === scenarioId) {
      setSelectedScenarioId(updated[0]?.id || "");
    }
    setDeleteCreatorDraftId(null);
  };

  const getScenarioForSave = (save: WorldSaveData): Scenario => {
    return (
      scenarios.find((scenario) => scenario.id === save.scenarioId) ||
      (!save.scenarioId && scenarios.find((scenario) => matchesScenario(save, scenario))) ||
      prepareScenarioForPlayOrSave({
        id: save.scenarioId || `shared_scenario_${Date.now()}`,
        title: save.scenarioTitle || "导入的世界卡",
        description: "从生成世界文件导入。",
        systemPrompt: "这是从生成世界文件导入的世界设定，请根据已有场景继续推进。",
      })
    );
  };

  const addImportedScenario = (scenario: Scenario) => {
    const preparedScenario = prepareScenarioForPlayOrSave(scenario);
    const nextScenarios = [
      preparedScenario,
      ...scenarios.filter((current) => current.id !== preparedScenario.id),
    ];
    let persisted = true;
    try {
      saveScenarios(nextScenarios, preparedScenario.id);
    } catch (error) {
      persisted = false;
      console.warn("Imported scenario is open in memory but could not be persisted:", error);
    }
    setScenarios(nextScenarios);
    setSelectedScenarioId(preparedScenario.id);
    return persisted;
  };

  const importWorldPackage = (target: "world" | "creator" = "world") => {
    if (importingGeneratedWorld) return;
    if (target === "creator") {
      setImportingGeneratedWorld(true);
      setShareMessage(null);
      void openCreatorProjectFile().then((scenario) => {
        if (!scenario) return;
        const persisted = addImportedScenario(scenario);
        continueCreatorDraft(scenario);
        setShareMessage(persisted
          ? { type: "success", text: `已打开创作工程：${scenario.title}` }
          : { type: "error", text: "工程已打开，但自动恢复记录无法保存，请及时保存工程文件。" });
      }).catch((error) => {
        setShareMessage({ type: "error", text: error instanceof Error ? error.message : "工程文件打开失败。" });
      }).finally(() => setImportingGeneratedWorld(false));
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".worldgate,.zip,.worldproject,.worldproject.json,.worldcard.json,.generated-world.json,.json,application/zip,application/json";
    input.onchange = (event) => {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (!file) return;

      setImportingGeneratedWorld(true);
      setImportProgressText("正在读取世界文件…");
      setShareMessage(null);
      void (async () => {
        try {
          const result = await importAnyWorldFile(file, (message) => setImportProgressText(message));
          if (result.kind === "legacy_creator_project") {
            const scenario = await openCreatorProjectFile();
            if (scenario) {
              const persisted = addImportedScenario(scenario);
              continueCreatorDraft(scenario);
              setShareMessage(persisted
                ? { type: "success", text: `已打开创作工程：${scenario.title}` }
                : { type: "error", text: "工程已打开，但自动恢复记录无法保存，请及时保存工程文件。" });
            }
            return;
          }

          if (result.kind === "world_package") {
            const preparedScenario = prepareScenarioForPlayOrSave(result.scenario);
            if (result.save) {
              await writeWorldSave({
                name: result.save.name,
                scenarioId: preparedScenario.id,
                scenarioTitle: preparedScenario.title,
                session: result.save.session,
                thumbnailDataUrl: result.thumbnailDataUrl,
                thumbnailUrl: result.save.thumbnailUrl,
                storage: "local",
              });
            }
            setScenarios((current) => {
              const nextScenarios = [
                preparedScenario,
                ...current.filter((scenario) => scenario.id !== preparedScenario.id),
              ];
              saveScenarios(nextScenarios, preparedScenario.id);
              return nextScenarios;
            });
            setSelectedScenarioId(preparedScenario.id);
            await refreshWorldSaves();
            const progressLabel = result.shareMode === "with_current_state" ? "（含游玩进度）" : "";
            setShareMessage({
              type: "success",
              text: `已导入世界：${preparedScenario.title}${progressLabel}（${result.summary.sceneCount} 场景 · ${result.summary.characterCount} 人物）`,
            });
            setWorldSaveManagerOpen(false);
            setWorldCardTarget(preparedScenario);
            return;
          }

          const newScenario = result.scenario;
          const persisted = addImportedScenario(newScenario);
          if (newScenario.creativeBrief?.creatorDraft === true) {
            setShareMessage(persisted
              ? { type: "success", text: `已导入创作工程：${newScenario.title}` }
              : {
                  type: "error",
                  text: `已在当前页面打开创作工程：${newScenario.title}。浏览器存储空间不足，本次不会持久保存，请完成后及时导出创作工程。`,
                });
            continueCreatorDraft(newScenario);
            return;
          }
          setWorldSaveManagerOpen(false);
          setWorldCardTarget(newScenario);
          setShareMessage(persisted
            ? { type: "success", text: `已导入世界卡：${newScenario.title}` }
            : {
                type: "error",
                text: `已在当前页面打开世界卡：${newScenario.title}。浏览器存储空间不足，本次不会持久保存。`,
              });
        } catch (err) {
          console.error("Failed to import world package:", err);
          setShareMessage({
            type: "error",
            text: (err as Error).message || "导入失败，文件格式不对。",
          });
        } finally {
          setImportingGeneratedWorld(false);
          setImportProgressText(null);
        }
      })();
    };
    input.click();
  };

  const runUnifiedWorldExport = async (
    scenario: Scenario,
    saveSummary: WorldSaveSummary | null,
    shareMode: GeneratedWorldShareMode,
  ) => {
    setSharingSaveId(saveSummary?.id || scenario.id);
    setExportModalError(null);
    setExportModalNotice(null);
    setExportProgressText("正在准备世界数据…");
    setShareMessage(null);
    try {
      const save = saveSummary
        ? await readWorldSave(saveSummary.id, saveSummary.storage || "local")
        : null;
      const exported = await createWorldGatePackage({
        scenario,
        save,
        shareMode,
        onProgress: (message) => setExportProgressText(message),
      });
      triggerBlobDownload(exported.blob, exported.fileName);
      const skippedHint = exported.skippedAssets > 0 ? `（跳过 ${exported.skippedAssets} 份失效素材）` : "";
      const summaryText = `已导出 ${exported.fileName}（${formatPackageBytes(exported.byteLength)}，含 ${exported.manifest.assets.length} 份素材）${skippedHint}`;
      setExportModalNotice(summaryText);
      setShareMessage({ type: "success", text: summaryText });
    } catch (error) {
      console.error("Failed to export world package:", error);
      const message = (error as Error).message || "世界包导出失败。";
      setExportModalError(message);
      setShareMessage({ type: "error", text: message });
    } finally {
      setSharingSaveId(null);
      setExportProgressText(null);
    }
  };

  const publishGeneratedWorld = async (saveSummary: WorldSaveSummary) => {
    setSharingSaveId(saveSummary.id);
    setShareMessage(null);
    try {
      const save = await readWorldSave(saveSummary.id, "local");
      const published = await writeWorldSave({
        name: save.name,
        scenarioId: save.scenarioId,
        scenarioTitle: save.scenarioTitle,
        session: save.session,
        thumbnailUrl: save.thumbnailUrl,
        storage: "server",
        publish: true,
      });
      setShareWorldTarget(null);
      await refreshWorldSaves();
      setShareMessage({ type: "success", text: `已发布到公共世界：${published.name}` });
    } catch (error) {
      console.error("Failed to publish generated world:", error);
      setShareMessage({
        type: "error",
        text: (error as Error).message || "发布公共世界失败。",
      });
    } finally {
      setSharingSaveId(null);
    }
  };

  const renderWorldCardButton = (scenario: Scenario, compact = false) => (
    <WorldGalleryCard key={scenario.id} rawScenario={scenario} compact={compact}
      scenarioSaveCount={getSavesForScenario(scenario).length}
      coverSrc={resolveScenarioCoverImage(scenario)} broken={Boolean(brokenCoverIds[scenario.id])}
      isSelected={scenario.id === activeHeroScenario?.id} setBrokenCoverIds={setBrokenCoverIds}
      setSelectedScenarioId={setSelectedScenarioId} setWorldCardTarget={setWorldCardTarget} />
  );

  const isWorldCurtainOpen = Boolean(worldCardTarget && !worldSaveManagerOpen);
  const isAnyCenterModalOpen = Boolean(firstPlayOpen || creatorProgressOpen || worldSaveManagerOpen);
  const worldTargetCoverSrc =
    worldCardTarget && hasValidCover(worldCardTarget)
      ? resolveScenarioCoverImage(worldCardTarget)
      : null;
  const effectiveBackdropSrc = previewBackdropSrc || worldTargetCoverSrc || heroBgSrc;
  const showLibrary = () => {
    galleryScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    galleryScrollRef.current?.querySelector("button")?.focus();
  };
  const showCreator = () => {
    setShareMessage(null);
    setCreatorActionsId(null);
    setDeleteCreatorDraftId(null);
    setCreatorProgressOpen(true);
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#07080a] font-sans text-[#f4ece0]">
      {/* Independent top-right Help trigger (outside main menu) */}
      <FirstPlay
        settings={settings}
        configure={configureModel}
        open={firstPlayOpen}
        setOpen={setFirstPlayOpen}
        settingsOpen={settingsOpen}
        hidden={hideGuide || isWorldCurtainOpen || creatorProgressOpen || worldSaveManagerOpen}
        onPlay={() => requestAnimationFrame(showLibrary)}
        onCreate={showCreator}
      />

      {/* Full-bleed living world backdrop with Scheme A two-state depth-of-field atmosphere */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#07080a]">
        {effectiveBackdropSrc && (
          <img
            src={effectiveBackdropSrc}
            alt=""
            onError={() => {
              if (previewBackdropSrc && effectiveBackdropSrc === previewBackdropSrc) {
                setPreviewBackdropSrc(null);
              } else if (activeHeroScenario && heroBgSrc === activeHeroCoverSrc) {
                setBrokenCoverIds((prev) => ({ ...prev, [activeHeroScenario.id]: true }));
              } else if (latestSave && heroBgSrc === latestSave.thumbnailUrl) {
                setBrokenCoverIds((prev) => ({ ...prev, [`save:${latestSave.id}`]: true }));
              }
            }}
            className="h-full w-full object-cover object-center transition-all duration-700 ease-out"
            style={{
              opacity: isWorldCurtainOpen
                ? identityThresholdOpen
                  ? 0.62
                  : 0.88
                : isAnyCenterModalOpen
                  ? 0.48
                  : 0.58,
              filter: isWorldCurtainOpen
                ? identityThresholdOpen
                  ? "blur(4.5px) brightness(0.56) saturate(0.88)"
                  : "blur(0.8px) brightness(0.86) saturate(0.98)"
                : isAnyCenterModalOpen
                  ? "blur(5px) brightness(0.60) saturate(0.86)"
                  : "none",
              transform: isWorldCurtainOpen
                ? identityThresholdOpen
                  ? "scale(1.04)"
                  : "scale(1.01)"
                : isAnyCenterModalOpen
                  ? "scale(1.03)"
                  : "scale(1.0)",
            }}
          />
        )}
        <div
          className="absolute inset-0 transition-all duration-500"
          style={{
            background: isWorldCurtainOpen
              ? identityThresholdOpen
                ? "radial-gradient(ellipse 66% 62% at 50% 48%, rgba(7,8,10,0.44) 0%, rgba(7,8,10,0.84) 100%)"
                : "linear-gradient(90deg, rgba(7,8,10,0.14) 0%, rgba(7,8,10,0.12) 56%, rgba(7,8,10,0.56) 100%), linear-gradient(180deg, rgba(7,8,10,0.24) 0%, transparent 28%, transparent 66%, rgba(7,8,10,0.72) 100%)"
              : "linear-gradient(90deg, rgba(7,8,10,0.94) 0%, rgba(7,8,10,0.72) 34%, rgba(7,8,10,0.34) 68%, rgba(7,8,10,0.56) 100%), linear-gradient(180deg, rgba(7,8,10,0.42) 0%, transparent 28%, transparent 70%, rgba(7,8,10,0.82) 100%)",
          }}
        />
      </div>

      {/* Main Two-Column Gallery Stage (fades away cleanly when right curtain opens so zero ghost cards bleed through) */}
      <div
        className={`relative z-10 mx-auto grid min-h-screen max-w-[1440px] grid-cols-1 items-center gap-10 px-6 py-10 transition-all duration-300 ease-out md:px-12 lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-12 lg:px-16 ${
          isWorldCurtainOpen
            ? "pointer-events-none -translate-x-4 opacity-0"
            : isAnyCenterModalOpen
              ? "pointer-events-none scale-[0.99] opacity-25"
              : "opacity-100"
        }`}
      >
        <aside className="flex min-h-[min(740px,84dvh)] flex-col justify-between gap-8 py-2">
          <div>
            <h1 className="font-serif text-[40px] font-medium leading-[1.2] tracking-[0.14em] text-[#fbf6ec] drop-shadow-[0_2px_18px_rgba(0,0,0,0.72)] md:text-[42px]">
              世界之门
            </h1>

            <nav className="mt-12 flex w-full max-w-[300px] flex-col gap-2" aria-label="主菜单">
              <button
                type="button"
                aria-controls="world-library"
                onMouseEnter={() => playUiSound("hover")}
                onClick={() => {
                  playUiSound("open");
                  showLibrary();
                }}
                className="group flex w-fit items-center gap-3.5 py-2 pl-0.5 text-left font-serif text-[19px] font-medium tracking-[0.10em] text-[#fbf6ec] transition-all duration-300 hover:translate-x-1.5 hover:text-[#e4c37b]"
              >
                <span className="h-px w-8 bg-[#e4c37b] transition-all duration-300 group-hover:w-9" />
                <span>我的世界</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playUiSound("open");
                  showCreator();
                }}
                onMouseEnter={() => playUiSound("hover")}
                className="group flex w-fit items-center gap-3.5 py-2 pl-0.5 text-left font-serif text-[19px] font-medium tracking-[0.10em] text-[#f6eedc]/84 transition-all duration-300 hover:translate-x-1.5 hover:text-[#e4c37b]"
              >
                <span className="h-px w-4 bg-[#d5b474]/45 transition-all duration-300 group-hover:w-8 group-hover:bg-[#e4c37b]" />
                <span>创建世界</span>
              </button>

              <div
                className="my-2.5 h-px w-[120px]"
                style={{
                  background: "linear-gradient(90deg, rgba(243,237,226,0.14), transparent)",
                }}
              />

              <button
                type="button"
                onClick={openSettings}
                onMouseEnter={() => playUiSound("hover")}
                className="group flex w-fit items-center gap-3.5 py-2 pl-0.5 text-left text-[14px] tracking-[0.08em] text-[#f3ede2]/70 transition-all duration-300 hover:translate-x-1.5 hover:text-[#e4c37b]"
              >
                <span className="h-px w-4 bg-[#d5b474]/45 transition-all duration-300 group-hover:w-8 group-hover:bg-[#e4c37b]" />
                <span>设置</span>
              </button>
              <button type="button" onClick={openPresets} onMouseEnter={() => playUiSound("hover")}
                className="group flex w-fit items-center gap-3.5 py-2 pl-0.5 text-[14px] tracking-[0.08em] text-[#f3ede2]/70 transition-colors hover:text-[#e4c37b]">
                <span className="h-px w-4 bg-[#d5b474]/45 transition-all duration-300 group-hover:w-8 group-hover:bg-[#e4c37b]" />
                <span>AI 规则书</span>
              </button>
            </nav>

            {shareMessage && (
              <div
                className={`mt-5 max-w-[300px] rounded-md border px-3 py-2 text-[11.5px] leading-relaxed backdrop-blur-md ${
                  shareMessage.type === "error"
                    ? "border-red-400/25 bg-red-950/45 text-red-100/88"
                    : "border-emerald-300/25 bg-emerald-950/35 text-emerald-100/88"
                }`}
              >
                {shareMessage.text}
              </div>
            )}
            {worldSaveError && (
              <div className="mt-4 max-w-[300px] rounded-md border border-red-400/25 bg-red-950/45 px-3 py-2 text-[11.5px] leading-relaxed text-red-100/88 backdrop-blur-md">
                {worldSaveError}
              </div>
            )}
          </div>

          {/* Quiet Collapsed Drawer for Secondary & Developer Tools */}
          <div className="max-w-[280px] border-t border-[#f3ede2]/10 pt-4">
            <button
              type="button"
              aria-expanded={devToolsOpen}
              onMouseEnter={() => playUiSound("hover")}
              onClick={() => {
                playUiSound("click");
                setDevToolsOpen((v) => !v);
              }}
              className="flex w-full items-center justify-between py-1 text-[12.5px] tracking-[0.06em] text-[#f3ede2]/56 transition hover:text-[#e1c48e]"
            >
              <span>更多选项</span>
              <ChevronRight
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  devToolsOpen ? "rotate-90" : ""
                }`}
              />
            </button>
            {devToolsOpen && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={importingGeneratedWorld}
                  onMouseEnter={() => playUiSound("hover")}
                  onClick={() => {
                    playUiSound("click");
                    importWorldPackage();
                  }}
                  className="inline-flex h-[30px] items-center gap-1.5 rounded-md border border-[#f3ede2]/12 bg-[#0b0d12]/72 px-2.5 text-xs text-[#f3ede2]/74 backdrop-blur-md transition hover:-translate-y-px hover:border-[#e1c48e]/45 hover:bg-[#e1c48e]/12 hover:text-[#fff3d1] disabled:opacity-45"
                >
                  <Import className="h-3.5 w-3.5" />
                  导入世界包
                </button>
                <button
                  type="button"
                  onMouseEnter={() => playUiSound("hover")}
                  onClick={toggleFullscreen}
                  className="inline-flex h-[30px] items-center gap-1.5 rounded-md border border-[#f3ede2]/12 bg-[#0b0d12]/72 px-2.5 text-xs text-[#f3ede2]/74 backdrop-blur-md transition hover:-translate-y-px hover:border-[#e1c48e]/45 hover:bg-[#e1c48e]/12 hover:text-[#fff3d1]"
                >
                  {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  {isFullscreen ? "退出全屏" : "全屏"}
                </button>
                {import.meta.env.DEV && workflowWorkbenchEnabled && (
                  <button
                    type="button"
                    onMouseEnter={() => playUiSound("hover")}
                    onClick={() => setWorkflowWorkbenchOpen(true)}
                    className="inline-flex h-[30px] items-center gap-1.5 rounded-md border border-[#e1c48e]/24 bg-[#0b0d12]/72 px-2.5 text-xs text-[#e1c48e]/82 backdrop-blur-md transition hover:-translate-y-px hover:border-[#e1c48e]/52 hover:bg-[#e1c48e]/14 hover:text-[#fff3d1]"
                    title="本地开发者流程工作台，公开玩家环境默认隐藏"
                  >
                    <Workflow className="h-3.5 w-3.5" />
                    流程工作台
                  </button>
                )}
                {import.meta.env.DEV && (
                  <a
                    href="/expedition-demo"
                    className="inline-flex h-[30px] items-center gap-1.5 rounded-md border border-[#f3ede2]/12 bg-[#0b0d12]/72 px-2.5 text-xs text-[#f3ede2]/74 backdrop-blur-md transition hover:-translate-y-px hover:border-[#e1c48e]/45 hover:bg-[#e1c48e]/12 hover:text-[#fff3d1]"
                  >
                    城镇远行 Demo
                  </a>
                )}
              </div>
            )}
          </div>
        </aside>

        {/* Right Scrollable World Window Gallery (supports 1 world showcase OR arbitrary N scrollable worlds) */}
        <section id="world-library" aria-label="我的世界" className="ml-auto flex w-full max-w-[740px] flex-col">
          <div className="mb-4 flex items-baseline justify-between gap-4 border-b border-[#f3ede2]/10 pb-3.5">
            <h2 className="font-serif text-[15px] font-medium tracking-[0.12em] text-[#f6eedc]/85">
              我的世界
            </h2>
            <button
              type="button"
              data-testid="home-worlds-import"
              disabled={importingGeneratedWorld}
              onMouseEnter={() => playUiSound("hover")}
              onClick={() => importWorldPackage("world")}
              className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-[12.5px] text-[#d8d0c2]/62 transition hover:bg-[#e1c48e]/10 hover:text-[#e4c37b] disabled:opacity-45"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{importProgressText || "导入世界"}</span>
            </button>
          </div>

          <div
            ref={galleryScrollRef}
            className="stream-scroll flex max-h-[72dvh] flex-col gap-3.5 overflow-y-auto py-1 pr-2"
          >
            {!displayScenarios.length && (
              <p className="py-10 text-sm text-[#d8d0c2]/55">
                还没有世界，可以导入或创建一个。
              </p>
            )}
            {displayScenarios.map((scenario) =>
              renderWorldCardButton(scenario, displayScenarios.length > 1),
            )}

            {featuredScenarios.length > 0 && foldedTestScenarios.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onMouseEnter={() => playUiSound("hover")}
                  onClick={() => setShowFoldedTestCards((v) => !v)}
                  className="flex w-full items-center justify-between rounded-md border border-dashed border-[#f3ede2]/14 bg-[#0b0d12]/40 px-4 py-2.5 text-xs text-[#f3ede2]/55 transition hover:border-[#e1c48e]/38 hover:text-[#f6eedc]"
                >
                  <span>已自动收纳的开发测试与验收世界卡</span>
                  <span className="font-mono text-[11px] tabular-nums">
                    {foldedTestScenarios.length} 张 {showFoldedTestCards ? "▾" : "▸"}
                  </span>
                </button>
                {showFoldedTestCards && (
                  <div className="mt-3 flex flex-col gap-3 opacity-85">
                    {foldedTestScenarios.map((scenario) =>
                      renderWorldCardButton(scenario, true),
                    )}
                  </div>
                )}
              </div>
            )}

            {detachedSaves.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onMouseEnter={() => playUiSound("hover")}
                  onClick={() => {
                    playUiSound("open");
                    setWorldSaveManagerOpen(true);
                  }}
                  className="text-xs text-[#f3ede2]/58 transition hover:text-[#e4c37b]"
                >
                  未关联世界卡的存档（{detachedSaves.length}）
                </button>
              </div>
            )}
          </div>
        </section>
      </div>

      {worldCardTarget && !worldSaveManagerOpen && (() => {
        const summary = buildWorldCardViewSummary(worldCardTarget, worldSaves);
        const relatedSaves = getSavesForScenario(worldCardTarget);
        return (
          <WorldCardDetailModal
            key={worldCardTarget.id}
            scenario={worldCardTarget}
            summary={summary}
            relatedSaves={relatedSaves}
            busy={hasBusySaveAction}
            onClose={() => {
              setIdentityThresholdOpen(false);
              setPreviewBackdropSrc(null);
              setWorldCardTarget(null);
            }}
            onOpenCreatorArchive={() => {
              setIdentityThresholdOpen(false);
              setPreviewBackdropSrc(null);
              setWorldCardTarget(null);
              setViewingScenario(worldCardTarget);
            }}
            settings={settings}
            configureText={() => configureModel("text")}
            onEnterInitialWorld={(journey, preference) => {
              setIdentityThresholdOpen(false);
              setPreviewBackdropSrc(null);
              setWorldCardTarget(null);
              void startInitialWorld(worldCardTarget, journey, preference);
            }}
            onEnterSave={(save) => {
              setIdentityThresholdOpen(false);
              setPreviewBackdropSrc(null);
              setWorldCardTarget(null);
              void continueWorldSave(save);
            }}
            onOpenSaveManager={() => {
              setIdentityThresholdOpen(false);
              setPreviewBackdropSrc(null);
              setWorldSaveManagerOpen(true);
            }}
            onExportWorld={() => {
              const latest = relatedSaves[0] || summary.explorationSave || null;
              setExportModalError(null);
              setExportModalNotice(null);
              setExportScenarioTarget(worldCardTarget);
              setShareWorldTarget(latest);
            }}
            onStartingChange={setIdentityThresholdOpen}
            onPreviewBackdrop={setPreviewBackdropSrc}
          />
        );
      })()}

      {seedOpen && <SeedWorldDialog settings={settings} onClose={() => setSeedOpen(false)}
        onReady={async (scenario, save) => {
          setScenarios(current => { const next = [...current.filter(item => item.id !== scenario.id), scenario]; saveScenarios(next, scenario.id); return next; });
          await loadWorldSave(save);
        }} />}

      {creatorProgressOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#06070a]/72 p-4 backdrop-blur-[7px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="creator-progress-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !creatorFileBusy) {
              playUiSound("close");
              setCreatorProgressOpen(false);
              setDeleteCreatorDraftId(null);
            }
          }}
        >
          <div className="wg-folio-sheet flex max-h-[min(720px,90dvh)] w-full max-w-2xl flex-col overflow-hidden text-[#f4ece0]">
            <header className="flex items-center justify-between gap-4 border-b border-[#f3ede2]/10 px-6 py-4">
              <h2 id="creator-progress-title" className="font-serif text-xl font-medium tracking-[0.08em] text-[#fbf6ec]">
                创建世界
              </h2>
              <button
                type="button"
                onMouseEnter={() => playUiSound("hover")}
                onClick={() => {
                  playUiSound("close");
                  setCreatorProgressOpen(false);
                  setDeleteCreatorDraftId(null);
                }}
                className="wg-icon-circle-btn"
                title="关闭"
                aria-label="关闭创作世界"
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            <div className="stream-scroll min-h-0 flex-1 overflow-y-auto px-6 py-5">
              <CreatorGuideNotice />
              <button
                type="button"
                onClick={createCustomScenario}
                disabled={creatorFileBusy}
                data-testid="creator-new-world"
                onMouseEnter={() => playUiSound("hover")}
                className="wg-btn-gold-glass min-h-[52px] w-full px-4 py-3 text-[15px]"
              >
                <Plus className="h-4 w-4 shrink-0" />
                <span>新建世界</span>
              </button>
              {shareMessage && (
                <div
                  role={shareMessage.type === "error" ? "alert" : "status"}
                  className={`mt-3 break-words rounded-md border px-3 py-2 text-xs leading-relaxed ${
                    shareMessage.type === "error"
                      ? "border-red-400/25 bg-red-500/10 text-red-200"
                      : "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
                  }`}
                >
                  {shareMessage.text}
                </div>
              )}


              <div className="mb-3 mt-6 flex items-center justify-between gap-3">
                <div className="text-sm font-semibold text-white/85">继续创作</div>
                <div className="text-[11px] text-white/38">本机 · {mainCreatorDrafts.length} 份</div>
              </div>

              <p className="mb-3 text-xs leading-5 text-white/55">构思时点「保存草稿」，下次就能从这里接着做。</p>
              {mainCreatorDrafts.length === 0 ? (
                <div className="border-y border-white/8 py-8 text-center text-sm text-white/38">
                  还没有创作中的世界。点上面的「新建世界」开始。
                </div>
              ) : (
                <div className="divide-y divide-white/8 border-y border-white/8" data-testid="creator-my-worlds">
                  {mainCreatorDrafts.map(renderCreatorDraftRow)}
                </div>
              )}
              {backupCreatorDrafts.length > 0 && <div className="mt-4">
                <button type="button" onClick={() => setCreatorBackupsOpen(open => !open)}
                  className="text-xs text-white/45 underline underline-offset-4">
                  {creatorBackupsOpen ? "收起" : "显示"}旧的、重名的和测试记录（{backupCreatorDrafts.length}）</button>
                {creatorBackupsOpen && <div className="mt-2 divide-y divide-white/8 border-y border-white/8 opacity-80">
                  {backupCreatorDrafts.map(renderCreatorDraftRow)}
                </div>}
              </div>}
              {hiddenEmptyDraftCount > 0 && <p className="mt-3 text-[11px] text-white/30">另有 {hiddenEmptyDraftCount} 份空白记录没有显示（没写过任何内容）。</p>}

              <div className="mt-6 border-t border-white/10 pt-4">
                <button type="button" onClick={() => setCreatorMoreOpen(open => !open)} data-testid="creator-more"
                  className="text-xs text-white/50 underline underline-offset-4">{creatorMoreOpen ? "收起更多" : "更多：打开文件、恢复、在存档中创造"}</button>
                {creatorMoreOpen && <div className="mt-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    playUiSound("click");
                    importWorldPackage("creator");
                  }}
                  disabled={creatorFileBusy}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-white/20 bg-white/[0.04] px-4 py-3 text-sm font-semibold text-white/80 transition hover:border-white/40 hover:bg-white/[0.08] disabled:opacity-45"
                >
                  {importingGeneratedWorld
                    ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                    : <FolderOpen className="h-4 w-4 shrink-0" />}
                  {importingGeneratedWorld ? "正在打开工程" : "打开工程文件"}
                </button>
                <button
                  type="button"
                  onClick={() => void restoreCreatorLibrary()}
                  disabled={creatorFileBusy || restoringCreatorLibrary}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-emerald-300/30 bg-emerald-300/[0.05] px-4 py-3 text-sm font-semibold text-emerald-100 transition hover:border-emerald-200/60 hover:bg-emerald-300/[0.1] disabled:opacity-45 sm:col-span-2"
                >
                  {restoringCreatorLibrary
                    ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                    : <RefreshCcw className="h-4 w-4 shrink-0" />}
                  {restoringCreatorLibrary ? "正在读取本机工程库" : "从本机工程库恢复"}
                </button>
                  </div>
              <button type="button" className="mt-4 text-xs text-white/45 underline underline-offset-4"
                onClick={() => { setCreatorProgressOpen(false); setSeedOpen(true); }}>恢复旧版世界种子进度</button>
              <div className="mt-6 border-t border-white/10 pt-5">
                <h3 className="text-base text-emerald-100">在存档中创造</h3>
                <p className="mt-1 text-xs text-white/50">选择已保存的世界，在地图上增加地点。打开时保留编辑前副本。</p>
                <input aria-label="搜索可创造的存档" placeholder="搜索世界名称" value={creationSaveSearch}
                  onChange={event => setCreationSaveSearch(event.target.value)}
                  className="mt-3 w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2 text-sm" />
                {worldSaveError && <p role="alert" className="mt-2 text-sm text-red-200">{worldSaveError}</p>}
                <div className="mt-3 max-h-56 overflow-y-auto divide-y divide-white/10">
                  {worldSaves.filter(save => !save.name.endsWith("· 编辑前备份") && save.name.includes(creationSaveSearch.trim()))
                    .sort((a, b) => Number(a.storage === "server") - Number(b.storage === "server"))
                    .map(save => <button key={`${save.storage}:${save.id}`}
                    disabled={Boolean(loadingSaveId)} onClick={() => void editSavedWorld(save)}
                    className="flex w-full items-center justify-between gap-4 py-3 text-left disabled:opacity-40">
                    <span><span className="block text-sm">{save.name}</span><span className="text-xs text-white/45">{save.sceneCount} 个地点 · {save.storage === "server" ? "公共世界，将复制到本机" : "本机存档"}</span></span>
                    <span className="text-xs text-emerald-200">{loadingSaveId === save.id ? "正在打开" : "进入创造"}</span>
                  </button>)}
                  {!worldSaves.length && <p className="py-4 text-sm text-white/40">先创建一个新世界，或游玩并保存一个世界。</p>}
                </div>
              </div>
              <div className="mb-4 space-y-3 border-y border-white/10 py-3 text-xs" aria-live="polite">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-white/70">
                    {typeof creatorStorage === "object" && creatorStorage.kind === "project-directory"
                      ? <HardDrive className="h-4 w-4 shrink-0 text-border-gold/80" />
                      : <Monitor className="h-4 w-4 shrink-0 text-white/50" />}
                    <span>
                      {creatorStorage === "loading" ? "正在确认恢复记录位置"
                        : creatorStorage === "unavailable" ? "恢复记录位置暂时无法确认"
                        : creatorStorage.kind === "project-directory" ? "恢复记录：项目目录（开发环境）"
                        : "恢复记录：当前设备的此浏览器"}
                    </span>
                  </div>
                  <span className="text-white/40">云同步：未启用</span>
                </div>
                {typeof creatorStorage === "object" && creatorStorage.kind === "project-directory" && (
                  <div className="mt-2 break-all font-mono text-[11px] leading-relaxed text-white/45">
                    {creatorStorage.path}
                  </div>
                )}
                <CreatorDirectorySettings scenarios={scenarios} />
              </div>

                </div>}
              </div>
            </div>
          </div>
        </div>
      )}

      {scenarioEditorModal}
      {settingsModal}
      {presetsModal}
      {WorkflowWorkbench && workflowWorkbenchEnabled && (
        <DeferredPanel open={workflowWorkbenchOpen}>
          <WorkflowWorkbench
            open={workflowWorkbenchOpen}
            onClose={() => setWorkflowWorkbenchOpen(false)}
            settings={settings}
            setSettings={setSettings}
          />
        </DeferredPanel>
      )}
      {worldSaveManagerOpen && (
        <div
          className="fixed inset-0 z-[72] flex items-center justify-center bg-[#06070a]/72 p-4 backdrop-blur-[7px]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !hasBusySaveAction) {
              playUiSound("close");
              setWorldSaveManagerOpen(false);
              setEditingSaveId(null);
              setDeleteConfirmSaveId(null);
            }
          }}
        >
          <div className="wg-folio-sheet wg-save-manager-panel flex max-h-[86vh] w-full max-w-5xl flex-col overflow-hidden text-[#f4ece0]">
            <div className="flex items-start justify-between gap-4 border-b border-[#f3ede2]/10 px-6 py-4">
              <div>
                <div className="flex items-center gap-2.5 font-serif text-lg font-medium tracking-[0.06em] text-[#fbf6ec]">
                  <Clock3 className="h-[18px] w-[18px] text-[#e1c48e]" />
                  {worldCardTarget ? `${worldTitle(worldCardTarget)} · 存档管理` : "未关联世界卡的存档"}
                </div>
                <div className="mt-1 text-xs text-[#d8d0c2]/55">
                  共 {managedSaves.length} 份存档。公共存档会复制到本机再进入。
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => importWorldPackage()}
                  disabled={hasBusySaveAction}
                  className="wg-btn-subtle-outline h-9 px-3 text-xs disabled:opacity-45"
                >
                  {importingGeneratedWorld ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  导入世界包
                </button>
                <button
                  onClick={() => void refreshWorldSaves()}
                  disabled={hasBusySaveAction}
                  className="wg-icon-circle-btn disabled:opacity-45"
                  title="刷新存档列表"
                >
                  <RefreshCcw className={`h-3.5 w-3.5 ${refreshingSaves ? "animate-spin" : ""}`} />
                </button>
                <button
                  onClick={() => {
                    playUiSound("close");
                    setWorldSaveManagerOpen(false);
                    setEditingSaveId(null);
                    setDeleteConfirmSaveId(null);
                  }}
                  className="wg-icon-circle-btn"
                  title="关闭"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {worldSaveError && (
              <div className="mx-5 mt-4 rounded-lg border border-red-400/20 bg-red-950/35 px-3 py-2 text-xs text-red-100/85">
                {worldSaveError}
              </div>
            )}

            {shareMessage && (
              <div
                className={`mx-5 mt-4 rounded-lg border px-3 py-2 text-xs ${
                  shareMessage.type === "error"
                    ? "border-red-400/20 bg-red-950/35 text-red-100/85"
                    : "border-emerald-300/20 bg-emerald-950/25 text-emerald-100/82"
                }`}
              >
                {shareMessage.text}
              </div>
            )}

            <div className="overflow-y-auto p-5">
              {managedSaves.length === 0 ? (
                <div className="rounded-lg border border-dashed border-white/12 bg-white/[0.03] px-4 py-10 text-center text-sm text-white/45">
                  还没有存档。
                </div>
              ) : (
                <div className="space-y-3">
                  {managedSaves.map((save) => {
                    const isEditing = editingSaveId === save.id;
                    const isDeleting = deleteConfirmSaveId === save.id;
                    const isDeadOpening = isSaveLikelyDeadOpening(save);
                    const busy =
                      pendingSaveAction?.endsWith(`:${save.id}`) ||
                      loadingSaveId === save.id;
                    return (
                      <div
                        key={`${save.storage || "local"}:${save.id}`}
                        data-testid="world-save-row"
                        data-save-id={save.id}
                        className={`wg-save-row grid gap-3 rounded-lg border p-3 md:grid-cols-[112px_minmax(0,1fr)_auto] ${
                          isDeadOpening
                            ? "border-amber-300/20 bg-amber-950/[0.10]"
                            : "border-white/10 bg-white/[0.035]"
                        }`}
                      >
                        <div className="h-20 overflow-hidden rounded-md border border-white/10 bg-black/40">
                          {save.thumbnailUrl ? (
                            <img
                              src={save.thumbnailUrl}
                              alt={save.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center">
                              <BookOpen className="h-7 w-7 text-white/18" />
                            </div>
                          )}
                        </div>

                        <div className="min-w-0">
                          {isEditing ? (
                            <div className="flex flex-col gap-2 sm:flex-row">
                              <input
                                value={editingName}
                                onChange={(event) => setEditingName(event.target.value)}
                                onKeyDown={(event) => {
                                  if (event.key === "Enter") void submitRenameSave(save.id);
                                  if (event.key === "Escape") {
                                    setEditingSaveId(null);
                                    setEditingName("");
                                  }
                                }}
                                className="min-w-0 flex-1 rounded-lg border border-border-gold/30 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-border-gold"
                                maxLength={60}
                                autoFocus
                              />
                              <div className="flex gap-2">
                                <button
                                  onClick={() => void submitRenameSave(save.id)}
                                  disabled={hasBusySaveAction}
                                  className="wg-icon-button flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-400/25 text-emerald-200 transition hover:bg-emerald-400/10 disabled:opacity-45"
                                  title="保存名称"
                                >
                                  {pendingSaveAction === `rename:${save.id}` ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                  ) : (
                                    <Check className="h-4 w-4" />
                                  )}
                                </button>
                                <button
                                  onClick={() => {
                                    setEditingSaveId(null);
                                    setEditingName("");
                                  }}
                                  disabled={hasBusySaveAction}
                                  className="wg-icon-button flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-white/55 transition hover:text-white disabled:opacity-45"
                                  title="取消"
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex min-w-0 flex-wrap items-center gap-2">
                              <span className="min-w-0 truncate text-sm font-semibold text-white/88">
                                {save.name}
                              </span>
                              <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] ${
                                save.storage === "server"
                                  ? "border-[#e1c48e]/32 bg-[#e1c48e]/10 text-[#f3dfb4]"
                                  : "border-[#f3ede2]/14 bg-white/[0.04] text-[#f3ede2]/60"
                              }`}>
                                {save.storage === "server" ? "公共世界" : "本机存档"}
                              </span>
                              {isDeadOpening && (
                                <span className="shrink-0 rounded border border-amber-300/25 bg-amber-300/10 px-1.5 py-0.5 text-[10px] text-amber-100/82">
                                  旧开局/无入口
                                </span>
                              )}
                            </div>
                          )}

                          <div className="mt-1 truncate text-xs text-border-gold/78">
                            {save.scenarioTitle}
                          </div>
                          <div className="mt-1 truncate text-xs text-white/52">
                            当前：{save.currentSceneTitle || "未记录场景标题"}
                          </div>
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-white/38">
                            <span>{save.sceneCount} 个场景</span>
                            <span>{save.hotspotCount} 个热点</span>
                            <span>最后保存：{formatSaveTime(save.updatedAt) || "未知"}</span>
                          </div>
                          {isDeadOpening && (
                            <div className="mt-2 rounded-md border border-amber-300/18 bg-amber-300/[0.06] px-2 py-1 text-[11px] leading-relaxed text-amber-100/72">
                              这个旧存档没有入口；建议创建新开局或导入世界包。
                            </div>
                          )}
                          {isDeleting && (
                            <div className="mt-2 rounded-md border border-red-400/20 bg-red-950/25 px-2 py-1 text-[11px] text-red-100/82">
                              再点一次删除会移除这个存档文件夹；图片资源暂时不会跟着清理。
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 md:justify-end">
                          <button
                            onClick={() => void continueWorldSave(save)}
                            disabled={hasBusySaveAction}
                            data-testid="world-save-load"
                            className="wg-icon-button flex h-9 w-9 items-center justify-center rounded-lg border border-border-gold/35 text-border-gold transition hover:bg-border-gold/10 disabled:opacity-45"
                            title={save.storage === "server" ? "创建本机分支并游玩" : "继续游玩"}
                          >
                            {pendingSaveAction === `load:${save.id}` ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Play className="h-4 w-4" />
                            )}
                          </button>
                          {save.storage !== "server" && (
                            <button
                              onClick={() => startRenameSave(save)}
                              disabled={hasBusySaveAction}
                              data-testid="world-save-rename"
                              className="wg-icon-button flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-white/55 transition hover:border-white/25 hover:text-white disabled:opacity-45"
                              title="重命名"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            onClick={() => void duplicateSave(save)}
                            disabled={hasBusySaveAction}
                            data-testid="world-save-duplicate"
                            className="wg-icon-button flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-white/55 transition hover:border-white/25 hover:text-white disabled:opacity-45"
                            title={save.storage === "server" ? "创建本机副本" : "复制本机存档"}
                          >
                            {pendingSaveAction === `duplicate:${save.id}` ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Copy className="h-4 w-4" />
                            )}
                          </button>
                          <button
                            onClick={() => {
                              setShareWorldTarget(save);
                              setDeleteConfirmSaveId(null);
                              setEditingSaveId(null);
                            }}
                            disabled={hasBusySaveAction}
                            data-testid="world-save-share"
                            className="wg-icon-button flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-white/55 transition hover:border-border-gold/30 hover:text-border-gold disabled:opacity-45"
                            title="分享生成世界"
                          >
                            {sharingSaveId === save.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Share2 className="h-4 w-4" />
                            )}
                          </button>
                          {save.storage !== "server" && (
                            <button
                              onClick={() => void removeSave(save.id)}
                              disabled={hasBusySaveAction && !busy}
                              data-testid="world-save-delete"
                              className={`wg-icon-button flex h-9 w-9 items-center justify-center rounded-lg border transition disabled:opacity-45 ${
                                isDeleting
                                  ? "border-red-400/45 bg-red-500/12 text-red-100"
                                  : "border-white/10 text-white/55 hover:border-red-400/35 hover:text-red-100"
                              }`}
                              title={isDeleting ? "确认删除" : "删除存档"}
                            >
                              {pendingSaveAction === `delete:${save.id}` ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Trash2 className="h-4 w-4" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {(shareWorldTarget || exportScenarioTarget) && (() => {
        const targetScenario =
          exportScenarioTarget ||
          (shareWorldTarget
            ? scenarios.find((s) => s.id === shareWorldTarget.scenarioId) ||
              scenarios.find((s) => s.title === shareWorldTarget.scenarioTitle) ||
              prepareScenarioForPlayOrSave({
                id: shareWorldTarget.scenarioId || "exported_world",
                title: shareWorldTarget.scenarioTitle || shareWorldTarget.name,
                description: "",
                systemPrompt: "",
              })
            : null);
        if (!targetScenario) return null;
        return (
          <WorldExportModal
            open={true}
            title={targetScenario.title}
            subtitle={shareWorldTarget?.name}
            sceneCount={Math.max(
              shareWorldTarget?.sceneCount || 0,
              targetScenario.presetLocations?.length || 0,
            )}
            characterCount={targetScenario.characterProfiles?.length || 0}
            mapTileCount={targetScenario.illustratedRegionMaps?.length || 0}
            canExportWithProgress={Boolean(shareWorldTarget)}
            busy={Boolean(sharingSaveId)}
            progressText={exportProgressText}
            error={exportModalError}
            notice={exportModalNotice}
            publishTestId="world-save-publish"
            onExport={(mode) =>
              void runUnifiedWorldExport(targetScenario, shareWorldTarget, mode)
            }
            onPublish={
              shareWorldTarget && shareWorldTarget.storage !== "server"
                ? () => void publishGeneratedWorld(shareWorldTarget)
                : undefined
            }
            onClose={() => {
              setShareWorldTarget(null);
              setExportScenarioTarget(null);
              setExportModalError(null);
              setExportModalNotice(null);
            }}
          />
        );
      })()}
    </div>
  );
}
