import { useEffect, type Dispatch, type SetStateAction } from "react";
import { WORLD_MONEY_ITEM_ID } from "../../lib/worldState";
import { getScenarioGameplayCatalog, hydrateWorldStateGameplay } from "../../lib/gameplayItems";
import type { WorldInventoryItem } from "../../types/game";

type Inputs = {
  worldPanelOpen: "inventory" | "quests" | "clues" | "characters" | null;
  setInventoryItemInspectOpen: Dispatch<SetStateAction<boolean>>;
  focusedInventoryItemId: string | null;
  moneyInventoryItem: WorldInventoryItem | null;
  gameplayWorldState: ReturnType<typeof hydrateWorldStateGameplay>;
  gameplayCatalog: ReturnType<typeof getScenarioGameplayCatalog>;
  setFocusedInventoryItemId: Dispatch<SetStateAction<string | null>>;
};

export function useInventoryPanelSelection({ worldPanelOpen, setInventoryItemInspectOpen, focusedInventoryItemId, moneyInventoryItem, gameplayWorldState, gameplayCatalog, setFocusedInventoryItemId }: Inputs) {
  useEffect(() => {
    if (worldPanelOpen !== "inventory") return;
    setInventoryItemInspectOpen(false);
    if (
      focusedInventoryItemId === WORLD_MONEY_ITEM_ID
        ? moneyInventoryItem
        : gameplayWorldState.inventory.some((item) => item.id === focusedInventoryItemId)
    ) {
      return;
    }
    const firstEquippedItemId = gameplayCatalog.equipmentSlots
      .map((slot) => gameplayWorldState.equipment?.[slot.id])
      .find(Boolean);
    setFocusedInventoryItemId(
      firstEquippedItemId || gameplayWorldState.inventory[0]?.id || moneyInventoryItem?.id || null,
    );
  }, [
    focusedInventoryItemId,
    gameplayCatalog.equipmentSlots,
    gameplayWorldState.equipment,
    gameplayWorldState.inventory,
    moneyInventoryItem,
    worldPanelOpen,
  ]);
}
