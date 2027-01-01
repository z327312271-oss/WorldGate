import { sameCreatorProject } from "../lib/creatorProjectComparison";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Scenario } from "../types/game";
import {
  loadCreatorProjectFile, saveCreatorProjectFile,
  supportsCreatorFileSave, type CreatorProjectFile,
} from "../lib/creatorProjectFiles";

export function useCreatorProjectFile(snapshot: Scenario | null, enabled: boolean) {
  const id = enabled ? snapshot?.id || "" : "";
  const currentId = useRef(id);
  currentId.current = id;
  const saving = useRef(false);
  const [state, setState] = useState<{
    id: string; ready: boolean; busy: boolean; file?: CreatorProjectFile; error: string; message: string;
  }>({ id, ready: false, busy: false, error: "", message: "" });
  useEffect(() => {
    let active = true;
    setState(old => old.id === id ? old : { id, ready: false, busy: false, error: "", message: "" });
    if (!id) return;
    loadCreatorProjectFile(id).then((file) => {
      if (active) setState({ id, ready: true, busy: false, file, error: "", message: "" });
    }).catch(() => {
      if (active) setState({
        id, ready: true, busy: false, error: "无法恢复工程文件关联，请另存为新文件。", message: "",
      });
    });
    return () => { active = false; };
  }, [id]);
  const ready = state.id === id && state.ready;
  const file = state.id === id ? state.file : undefined;
  const dirty = useMemo(() => Boolean(id && (!file || !sameCreatorProject(snapshot, file.snapshot))),
    [id, snapshot, file]);
  const busy = state.id === id && state.busy;
  useEffect(() => {
    if (!id || (!dirty && !busy)) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [id, dirty, busy]);
  const save = async (value: Scenario, saveAs = false) => {
    if (!ready || saving.current || value.id !== id) return null;
    saving.current = true;
    setState((old) => ({ ...old, busy: true, error: "", message: "" }));
    try {
      const result = await saveCreatorProjectFile(value, file, saveAs, message => {
        if (currentId.current === id) setState(old => ({ ...old, message }));
      });
      if (currentId.current === id) {
        setState((old) => ({
          ...old, file: result.kind === "saved" ? result.file : old.file,
          message: result.kind === "downloaded"
            ? "已发起工程副本下载，未更新原文件。此浏览器不支持原位保存。"
            : result.kind === "saved" ? result.warning || "" : "",
        }));
      }
      return result;
    } catch (error) {
      if (currentId.current === id) setState((old) => ({
        ...old, error: error instanceof Error ? error.message : "文件保存失败，原文件未更新。",
      }));
      return null;
    } finally {
      saving.current = false;
      if (currentId.current === id) setState((old) => ({ ...old, busy: false }));
    }
  };
  return {
    ready, busy, dirty, file, save,
    supported: supportsCreatorFileSave(),
    error: state.id === id ? state.error : "",
    message: state.id === id ? state.message : "",
  };
}
