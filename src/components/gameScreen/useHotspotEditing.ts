import { useState } from "react";
import { playUiSound } from "../../lib/uiFeedback";
import { getHotspotDisplayLabel } from "./hotspots";
import type { SceneHotspot } from "../../types/game";
import { GameScreenProps } from "./GameScreen.types";

type Inputs = Pick<GameScreenProps, "deleteHotspot" | "currentScene" | "updateHotspot">;

export function useHotspotEditing({ deleteHotspot, currentScene, updateHotspot }: Inputs) {
  const [expandedHotspotIds, setExpandedHotspotIds] = useState<string[]>([]);

  const [editingHotspotId, setEditingHotspotId] = useState<string | null>(null);

  const [hotspotLabelDraft, setHotspotLabelDraft] = useState("");

  const [pendingDeleteHotspotId, setPendingDeleteHotspotId] = useState<string | null>(null);

  const toggleNoteHotspot = (hotspotId: string) => {
    setExpandedHotspotIds((prev) =>
      prev.includes(hotspotId)
        ? prev.filter((id) => id !== hotspotId)
        : [...prev, hotspotId],
    );
  };

  const requestDeletePatchHotspot = (hotspot: SceneHotspot) => {
    if (hotspot.type !== "visual_patch") return;
    setPendingDeleteHotspotId(hotspot.id);
    setEditingHotspotId(null);
  };

  const confirmDeletePatchHotspot = async (hotspot: SceneHotspot) => {
    if (hotspot.type !== "visual_patch") return;
    setPendingDeleteHotspotId(null);
    setExpandedHotspotIds((prev) => prev.filter((id) => id !== hotspot.id));
    await Promise.resolve(deleteHotspot(currentScene.id, hotspot.id));
  };

  const beginRenameHotspot = (hotspot: SceneHotspot) => {
    playUiSound("select");
    setEditingHotspotId(hotspot.id);
    setHotspotLabelDraft(getHotspotDisplayLabel(hotspot));
  };

  const saveHotspotName = (hotspot: SceneHotspot) => {
    const label = hotspotLabelDraft.trim();
    if (label) {
      playUiSound("confirm");
      updateHotspot(currentScene.id, hotspot.id, { label });
    }
    setEditingHotspotId(null);
    setHotspotLabelDraft("");
    setPendingDeleteHotspotId(null);
  };

  return {
    expandedHotspotIds,
    setExpandedHotspotIds,
    editingHotspotId,
    setEditingHotspotId,
    hotspotLabelDraft,
    setHotspotLabelDraft,
    pendingDeleteHotspotId,
    setPendingDeleteHotspotId,
    toggleNoteHotspot,
    requestDeletePatchHotspot,
    confirmDeletePatchHotspot,
    beginRenameHotspot,
    saveHotspotName,
  };
}
