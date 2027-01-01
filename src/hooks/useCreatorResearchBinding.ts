import React from "react";
import { mergeCreatorKnowledge, type CreatorKnowledgeEntry } from "../../shared/creatorKnowledge";
import { bindCreatorResearch } from "../lib/creatorResearchClient";
import { mergeCreatorResearch } from "../lib/creatorResearch";
import type { Scenario } from "../types/game";

type Save = (scenario: Scenario, options: { updateViewing: false }) => unknown;

/** Bind research only for the active project. Read the latest edits again when replies arrive. */
export function useCreatorResearchBinding(creatorMode: boolean, viewingScenario: Scenario | null | undefined,
  currentEditorSnapshotRef: React.RefObject<Scenario | null>) {
  const persistResearchSnapshotRef = React.useRef<Save>(() => undefined);
  const [researchState, setResearchState] = React.useState(() => ({
    projectId: viewingScenario?.id || "",
    records: mergeCreatorResearch(viewingScenario?.creativeBrief?.researchRecords),
  }));
  const researchRef = React.useRef(researchState);
  // Knowledge the server extracted during this editing session. Every save merges
  // it in, so a snapshot taken before the response arrived cannot drop it.
  const knowledgeRef = React.useRef<{ projectId: string; entries: CreatorKnowledgeEntry[] }>({
    projectId: viewingScenario?.id || "",
    entries: [],
  });
  const [researchPending, setResearchPending] = React.useState(0);
  React.useEffect(() => {
    const projectId = viewingScenario?.id;
    if (researchRef.current.projectId !== (projectId || "")) {
      const state = {
        projectId: projectId || "",
        records: mergeCreatorResearch(viewingScenario?.creativeBrief?.researchRecords),
      };
      researchRef.current = state;
      setResearchState(state);
    }
    setResearchPending(0);
    if (knowledgeRef.current.projectId !== (projectId || "")) {
      knowledgeRef.current = { projectId: projectId || "", entries: [] };
    }
    if (!creatorMode || !projectId) return;
    let active = true;
    const unbind = bindCreatorResearch({
      getContext: () => {
        const snapshot = currentEditorSnapshotRef.current;
        if (!active || snapshot?.id !== projectId) return null;
        return {
          projectId,
          worldSourceMode: snapshot.creativeBrief?.worldSourceMode,
          worldSourceName: snapshot.creativeBrief?.worldSourceName,
          allowWebSearch: snapshot.creativeBrief?.allowWebSearch !== false,
          records: mergeCreatorResearch(snapshot.creativeBrief?.researchRecords, researchRef.current.records),
          creatorKnowledge: mergeCreatorKnowledge(snapshot.creativeBrief?.creatorKnowledge, knowledgeRef.current.entries),
        };
      },
      onKnowledge: (id, entries) => {
        const snapshot = currentEditorSnapshotRef.current;
        if (!active || id !== projectId || snapshot?.id !== id) return;
        knowledgeRef.current = { projectId, entries: mergeCreatorKnowledge(knowledgeRef.current.entries, entries) };
        persistResearchSnapshotRef.current(snapshot, { updateViewing: false });
      },
      onPending: (id, delta) => {
        if (active && id === projectId) setResearchPending((count) => Math.max(0, count + delta));
      },
      onRecords: (id, records) => {
        // The ref follows committed editor fields and synchronous generation saves.
        // Research must preserve an author's in-flight edit, not restore saved fields.
        const snapshot = currentEditorSnapshotRef.current;
        if (!active || id !== projectId || snapshot?.id !== id || !records.length) return;
        const next = { projectId, records: mergeCreatorResearch(researchRef.current.records, records) };
        researchRef.current = next;
        setResearchState(next);
        persistResearchSnapshotRef.current({
          ...snapshot,
          creativeBrief: { ...snapshot.creativeBrief, researchRecords: next.records },
        }, { updateViewing: false });
      },
    });
    return () => { active = false; unbind(); };
  }, [creatorMode, viewingScenario?.id]);

  return { researchState, researchPending, researchRef, knowledgeRef, persistResearchSnapshotRef };
}
