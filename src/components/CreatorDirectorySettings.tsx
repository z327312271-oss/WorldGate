import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { ChevronDown, Download, FolderOpen, History, Loader2, RefreshCcw, Save, Unplug } from "lucide-react";
import type { Scenario } from "../types/game";
import {
  authorizeCreatorDirectory,
  backupCreatorProjects,
  chooseCreatorDirectory,
  disconnectCreatorDirectory,
  getCreatorDirectorySnapshot,
  initializeCreatorDirectory,
  subscribeCreatorDirectory,
} from "../lib/creatorDirectoryStorage";
import {
  authorizeCreatorWorkDirectory, chooseCreatorWorkDirectory, getCreatorWorkSnapshot,
  initializeCreatorWorkDirectory, subscribeCreatorWork, setCreatorArchiveMode, supportsCreatorLargeFiles,
  authorizeCreatorProjectRecovery, downloadCreatorProjectRecovery, listCreatorProjectRecovery, type CreatorProjectRecovery,
} from "../lib/creatorProjectAssets";
import { saveCreatorProjectRecovery } from "../lib/creatorProjectFiles";

export function CreatorDirectorySettings({ scenarios, compact = false, getScenarios }: {
  scenarios: Scenario[];
  compact?: boolean;
  getScenarios?: () => Scenario[];
}) {
  const state = useSyncExternalStore(subscribeCreatorDirectory, getCreatorDirectorySnapshot);
  const work = useSyncExternalStore(subscribeCreatorWork, getCreatorWorkSnapshot);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [recoveries, setRecoveries] = useState<CreatorProjectRecovery[] | null>(null);
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const [recoveryPermission, setRecoveryPermission] = useState("");
  const modeName = useId();
  const largeMode = work.archiveMode === "large-file";
  useEffect(() => {
    if (state.phase === "loading") void initializeCreatorDirectory();
  }, [state.phase]);
  useEffect(() => {
    if (work.phase === "loading") void initializeCreatorWorkDirectory();
  }, [work.phase]);
  const working = busy || state.phase === "writing";
  const run = async (action: () => Promise<unknown>) => {
    if (working) return;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "文件夹设置失败。"); }
    finally { setBusy(false); }
  };
  const refreshRecoveries = () => run(async () => {
    setRecoveryMessage("");
    setRecoveries(await listCreatorProjectRecovery());
  });
  const recover = (entry: CreatorProjectRecovery, version: "prepared" | "previous") => run(async () => {
    setRecoveryMessage("");
    try {
      if (recoveryPermission === `${entry.id}:${version}`) {
        await authorizeCreatorProjectRecovery(entry, version);
        setRecoveryPermission("");
        if (largeMode) {
          setRecoveryMessage("恢复目录已授权，可以另存版本。");
          return;
        }
      }
      const name = largeMode ? await saveCreatorProjectRecovery(entry, version)
        : await downloadCreatorProjectRecovery(entry.id, version);
      if (name) setRecoveryMessage(`${largeMode ? "已另存" : "已请求下载"}：${name}。原工程未改动。`);
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "NotAllowedError") {
        setRecoveryPermission(`${entry.id}:${version}`);
        throw new Error("此恢复副本需要目录读取权限，原文件未改动。");
      }
      throw cause;
    }
  });
  const label = state.phase === "loading" ? "正在读取"
    : state.phase === "unsupported" ? "此浏览器环境不支持"
    : state.phase === "off" ? "未选择文件夹"
    : state.phase === "permission" ? "需要重新授权"
    : state.phase === "error" ? "副本保存失败"
    : state.phase === "writing" ? "正在保存"
    : state.savedAt ? `已保存 ${new Date(state.savedAt).toLocaleTimeString("zh-CN")}` : "已选择，待保存";
  const actionClass = "inline-flex min-h-8 items-center justify-center gap-1.5 rounded-md border border-white/15 px-2.5 py-1.5 text-xs text-white/75 hover:bg-white/10 disabled:opacity-40";
  const content = (
    <div className="mt-2 min-w-0">
      <div className="mb-3 min-w-0 border-b border-white/10 pb-3">
        <div className="mb-2 flex flex-wrap gap-x-2 gap-y-1 text-xs">
          <span className="text-white/75">工程工作目录</span>
          <span className="break-all text-white/50">{work.directory ||
            (work.phase === "loading" ? "正在读取" : work.phase === "unsupported" ? "使用浏览器暂存" : "浏览器暂存")}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={actionClass}
            disabled={working || work.phase === "loading" || work.phase === "unsupported"}
            onClick={() => void run(chooseCreatorWorkDirectory)}>
            <FolderOpen className="h-3.5 w-3.5 shrink-0" />
            {work.directory ? "更换工作目录" : "选择工作目录"}
          </button>
          {work.phase === "permission" && <button type="button" className={actionClass} disabled={working}
            onClick={() => void run(authorizeCreatorWorkDirectory)}>
            <RefreshCcw className="h-3.5 w-3.5 shrink-0" /> 授权工作目录
          </button>}
        </div>
        <fieldset className="mt-3 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 text-xs text-white/75">
          <legend className="mb-1.5 text-white/50">工程容量</legend>
          {([{ value: "standard", label: "标准 512 MiB" }, { value: "large-file", label: "大工程 3 GiB" }] as const).map(mode => (
            <label key={mode.value} className="inline-flex min-h-8 items-center gap-1.5">
              <input type="radio" name={modeName} value={mode.value}
                checked={(work.archiveMode || "standard") === mode.value}
                disabled={working || work.phase === "loading" || !globalThis.indexedDB ||
                  (mode.value === "large-file" && (work.phase !== "ready" || !supportsCreatorLargeFiles()))}
                onChange={() => void run(() => setCreatorArchiveMode(mode.value))} />
              {mode.label}
            </label>
          ))}
        </fieldset>
        {work.message && <div role="alert" className="mt-2 break-words text-xs text-red-300">{work.message}</div>}
      </div>
      {state.directory && <div className="mb-2 break-all text-xs leading-relaxed text-white/65">{state.directory}</div>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={working || state.phase === "loading" || state.phase === "unsupported"}
          className={actionClass} onClick={() => void run(async () => {
            if (await chooseCreatorDirectory()) await backupCreatorProjects(getScenarios?.() || scenarios);
          })}>
          <FolderOpen className="h-3.5 w-3.5 shrink-0" />
          {state.directory ? "更换文件夹" : "选择本机文件夹"}
        </button>
        {state.directory && <>
          <button type="button" disabled={working} className={actionClass}
            onClick={() => void run(async () => {
              await authorizeCreatorDirectory();
              await backupCreatorProjects(getScenarios?.() || scenarios);
            })}>
            {working ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCcw className="h-3.5 w-3.5" />}
            {state.phase === "permission" ? "重新授权并备份" : "立即备份"}
          </button>
          <button type="button" disabled={working} className={actionClass}
            title="停止写入此文件夹，已保存的文件保留"
            onClick={() => void run(disconnectCreatorDirectory)}>
            <Unplug className="h-3.5 w-3.5" /> 停止备份
          </button>
        </>}
      </div>
      <div className="mt-2 text-[11px] leading-relaxed text-white/40">
        {state.phase === "unsupported"
          ? "可继续导出工程文件；选择目录需要支持该能力的浏览器与 HTTPS（或 localhost）。"
          : "完整 .worldproject 副本，包含工程引用的图片与已登记动画。旧 JSON 文件保留。"}
      </div>
      <details className="mt-3 border-t border-white/10 pt-3" data-testid="creator-project-recovery"
        onToggle={event => { if (event.currentTarget.open) void refreshRecoveries(); }}>
        <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 text-xs text-white/75">
          <History className="h-3.5 w-3.5 shrink-0" />
          <span>工程恢复副本</span>
          {recoveries && <span className="text-white/40">{recoveries.length}</span>}
          <ChevronDown className="ml-auto h-3.5 w-3.5 shrink-0" />
        </summary>
        <div className="mt-2 flex items-center justify-between gap-2 text-xs">
          <span role="status" className="text-white/50">{working ? "正在处理" :
            recoveries === null ? "尚未读取" : recoveries.length ? `${recoveries.filter(entry => entry.pending).length} 项待确认` : "没有恢复副本"}</span>
          <button type="button" className={actionClass} title="刷新恢复副本" aria-label="刷新恢复副本"
            disabled={working} onClick={() => void refreshRecoveries()}>
            <RefreshCcw className="h-3.5 w-3.5" />
          </button>
        </div>
        <ul className="mt-2 max-h-64 overflow-y-auto">
          {recoveries?.map(entry => (
            <li key={entry.id} className="min-w-0 border-b border-white/10 py-3 last:border-b-0">
              <div className="break-all text-xs text-white/80">{entry.targetName}</div>
              <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-[11px] text-white/45">
                <span className={entry.pending ? "text-amber-300" : ""}>{entry.pending ? "保存待确认" : "上次版本"}</span>
                {entry.createdAt && <time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString("zh-CN")}</time>}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {(["prepared", "previous"] as const).map(version => {
                  const bytes = version === "prepared" ? entry.preparedBytes : entry.previousBytes;
                  return typeof bytes === "number" && bytes > 0 ? (
                    <button key={version} type="button" className={actionClass} disabled={working}
                      onClick={() => void recover(entry, version)}>
                      {largeMode ? <Save className="h-3.5 w-3.5 shrink-0" /> : <Download className="h-3.5 w-3.5 shrink-0" />}
                      {recoveryPermission === `${entry.id}:${version}` && largeMode ? "授权恢复目录"
                        : `${recoveryPermission === `${entry.id}:${version}` ? "授权并下载" : largeMode ? "另存" : "下载"}${version === "prepared" ? "本次" : "上次"}版本`}
                      <span className="text-white/40">{bytes < 1024 ** 2
                        ? `${Math.max(1, Math.round(bytes / 1024))} KiB` : `${(bytes / 1024 ** 2).toFixed(1)} MiB`}</span>
                    </button>
                  ) : null;
                })}
                {entry.preparedBytes === undefined && entry.previousBytes === undefined &&
                  <span className="text-xs text-amber-300">暂存不完整，原记录保留</span>}
              </div>
            </li>
          ))}
        </ul>
        {recoveryMessage && <p role="status" className="mt-2 break-all text-xs text-emerald-300">{recoveryMessage}</p>}
      </details>
      {(error || state.message) && <div role="alert" className="mt-2 break-words text-xs leading-relaxed text-red-300">
        {error || state.message}
      </div>}
    </div>
  );
  const heading = <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
    <span className="text-white/75">本机文件夹副本</span>
    <span role="status" className={state.phase === "error" || state.phase === "permission" ? "text-amber-300" : "text-white/45"}>{label}</span>
  </span>;
  return compact ? (
    <details className="group w-full min-w-0 border-b border-white/10 pb-2 text-xs">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
        {heading}<ChevronDown className="h-3.5 w-3.5 shrink-0 text-white/45 group-open:rotate-180" />
      </summary>
      {content}
    </details>
  ) : (
    <section aria-label="工程文件夹设置" className="min-w-0 border-t border-white/10 pt-3">
      {heading}
      {content}
    </section>
  );
}
