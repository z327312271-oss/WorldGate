import { useCallback, useState } from "react";
import { GameScreenProps } from "./GameScreen.types";
import { InventoryCategoryFilter } from "./focusVisuals";

type Inputs = Pick<GameScreenProps, "setSceneMapOpen">;

export function useWorldPanelState({ setSceneMapOpen }: Inputs) {
  const [worldPanelOpen, setWorldPanelOpen] = useState<
    "inventory" | "quests" | "clues" | "characters" | null
  >(null);

  const [questPanelFilter, setQuestPanelFilter] = useState<"active" | "completed" | "failed">("active");

  const [functionalObjectMessage, setFunctionalObjectMessage] = useState("");

  const [focusedInventoryItemId, setFocusedInventoryItemId] = useState<string | null>(null);

  const [inventoryItemInspectOpen, setInventoryItemInspectOpen] = useState(false);

  const [inventoryMobilePane, setInventoryMobilePane] = useState<"character" | "items">("items");

  const [inventoryCategoryFilter, setInventoryCategoryFilter] = useState<InventoryCategoryFilter>("all");

  const [inventorySlotFilterId, setInventorySlotFilterId] = useState<string | null>(null);

  const openInventoryItemInteraction = useCallback(
    (itemId: string) => {
      setWorldPanelOpen(null);
      setSceneMapOpen(false);
      setFocusedInventoryItemId(itemId);
      setInventoryItemInspectOpen(true);
    },
    [setSceneMapOpen],
  );

  const closeInventoryItemInteraction = useCallback(() => {
    setInventoryItemInspectOpen(false);
    setFocusedInventoryItemId(null);
  }, []);

  return { worldPanelOpen, setWorldPanelOpen, questPanelFilter, setQuestPanelFilter, functionalObjectMessage, setFunctionalObjectMessage, focusedInventoryItemId, setFocusedInventoryItemId, inventoryItemInspectOpen, setInventoryItemInspectOpen, inventoryMobilePane, setInventoryMobilePane, inventoryCategoryFilter, setInventoryCategoryFilter, inventorySlotFilterId, setInventorySlotFilterId, openInventoryItemInteraction, closeInventoryItemInteraction };
}
