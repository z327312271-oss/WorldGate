import { useReplyDraft } from "./replyDraft";
import { useRef, useState } from "react";

export function useDialogueInputState() {
  const [dialogueInput, setDialogueInput] = useReplyDraft();

  const [selectedInventoryByHotspot, setSelectedInventoryByHotspot] = useState<Record<string, string[]>>({});

  const [selectedInventoryQuantityByHotspot, setSelectedInventoryQuantityByHotspot] = useState<
    Record<string, Record<string, number>>
  >({});

  const [dialogueComposerHotspotId, setDialogueComposerHotspotId] = useState<string | null>(null);

  const [dialoguePageByHotspot, setDialoguePageByHotspot] = useState<Record<string, number>>({});

  const [dialogueBubbleDragId, setDialogueBubbleDragId] = useState<string | null>(null);

  const dialogueInputRef = useRef<HTMLInputElement | null>(null);

  const dialogueBubbleDragRef = useRef<{
    pointerId: number;
    hotspotId: string;
    startX: number;
    startY: number;
    originOffsetX: number;
    originOffsetY: number;
    originLeft: number;
    originTop: number;
    width: number;
    height: number;
    viewportWidth: number;
    viewportHeight: number;
  } | null>(null);

  return { dialogueInput, setDialogueInput, selectedInventoryByHotspot, setSelectedInventoryByHotspot, selectedInventoryQuantityByHotspot, setSelectedInventoryQuantityByHotspot, dialogueComposerHotspotId, setDialogueComposerHotspotId, dialoguePageByHotspot, setDialoguePageByHotspot, dialogueBubbleDragId, setDialogueBubbleDragId, dialogueInputRef, dialogueBubbleDragRef };
}
