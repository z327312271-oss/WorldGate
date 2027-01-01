import type { getEffectivePlayerStatusValues } from "../../lib/gameplayItems";
import { WORLD_ENERGY_ENABLED, type formatWorldClock } from "../../lib/worldRuntime";
import {
  type WorldInventoryItem,
  type StatusPanelItem,
  type StatusPanelValues,
  type WorldRuntimeState,
} from "../../types/game";
import { WORLD_MONEY_ITEM_ID } from "../../lib/worldState";
import { Package, X, Zap, Clock3, Coins, Sparkles, Check, PersonStanding, Plus } from "lucide-react";
import { type CSSProperties } from "react";
import { formatStatusValue, getStatusValueBand } from "../../lib/statusPanel";
import {
  getInventoryItemVisual,
  type InventoryCategoryFilter,
  equipmentSlotPresentation,
  getInventoryItemTypeLabel,
} from "./focusVisuals";
import {
  canEquipItemInSlot,
  getEquipmentTargetLabel,
  type getScenarioGameplayCatalog,
  type hydrateWorldStateGameplay,
} from "../../lib/gameplayItems";
import { type useWorldPanelState } from "./useWorldPanelState";
import { type GameScreenProps } from "./GameScreen.types";

export type InventoryProps = Pick<GameScreenProps, "performInventoryItemAction"> & {
  gameplayWorldState: ReturnType<typeof hydrateWorldStateGameplay>;
  gameplayCatalog: ReturnType<typeof getScenarioGameplayCatalog>;
  focusedInventoryItem: WorldInventoryItem | null;
  formatInventoryEffectLabels: (effects: WorldInventoryItem["useEffects"]) => string[];
};

type Props = InventoryProps & Pick<ReturnType<typeof useWorldPanelState>,
  "setFocusedInventoryItemId" | "inventoryMobilePane" | "setInventoryMobilePane" |
  "inventoryCategoryFilter" | "setInventoryCategoryFilter" | "inventorySlotFilterId" | "setInventorySlotFilterId"
> & {
  statusValues: StatusPanelValues;
  runtimeState: WorldRuntimeState;
  worldClock: ReturnType<typeof formatWorldClock>;
  effectivePlayerStatus: ReturnType<typeof getEffectivePlayerStatusValues>;
  moneyInventoryItem: WorldInventoryItem | null;
  inventoryPlayerStatusItems: StatusPanelItem[];
};

export function InventoryWorldPanel({
  performInventoryItemAction, statusValues, setFocusedInventoryItemId, inventoryMobilePane,
  setInventoryMobilePane, inventoryCategoryFilter, setInventoryCategoryFilter,
  inventorySlotFilterId, setInventorySlotFilterId, runtimeState, worldClock, gameplayWorldState,
  gameplayCatalog, effectivePlayerStatus, moneyInventoryItem, focusedInventoryItem,
  inventoryPlayerStatusItems, formatInventoryEffectLabels,
}: Props) {
  const slotFilter = gameplayCatalog.equipmentSlots.find((slot) => slot.id === inventorySlotFilterId);
  const allItems = [
    ...(moneyInventoryItem ? [moneyInventoryItem] : []),
    ...gameplayWorldState.inventory,
  ];
  const equippedItemIds = new Set(Object.values(gameplayWorldState.equipment || {}));
  const matchesCategoryFilter = (item: WorldInventoryItem, filter: InventoryCategoryFilter) => {
    if (filter === "all") return true;
    if (filter === "common") {
      return item.id === WORLD_MONEY_ITEM_ID || (item.type !== "consumable" && item.type !== "equipment");
    }
    return item.type === filter;
  };
  const matchesInventoryFilter = (item: WorldInventoryItem) => inventorySlotFilterId && slotFilter
    ? canEquipItemInSlot(item, slotFilter) && !equippedItemIds.has(item.id)
    : matchesCategoryFilter(item, inventoryCategoryFilter);
  const visibleItems = allItems.filter(matchesInventoryFilter);
  const selectedItem = focusedInventoryItem;
  const selectedItemVisual = selectedItem ? getInventoryItemVisual(selectedItem) : "";
  const selectedEquippedSlotId = selectedItem
    ? Object.entries(gameplayWorldState.equipment || {})
        .find(([, equippedItemId]) => equippedItemId === selectedItem.id)?.[0]
    : undefined;
  const selectedEquipmentSlot = gameplayCatalog.equipmentSlots.find(
    (slot) => slot.id === selectedEquippedSlotId,
  ) || gameplayCatalog.equipmentSlots.find(
    (slot) => slot.targetId === selectedItem?.equipSlotId,
  );
  const selectedUseEffects = formatInventoryEffectLabels(selectedItem?.useEffects);
  const selectedEquipmentEffects = formatInventoryEffectLabels(selectedItem?.equipmentModifiers);
  const filters: Array<{ id: InventoryCategoryFilter; label: string }> = [
    { id: "all", label: "全部" },
    { id: "consumable", label: "消耗品" },
    { id: "equipment", label: "装备" },
    { id: "common", label: "其他" },
  ];
  const selectFilter = (filter: InventoryCategoryFilter) => {
    setInventoryCategoryFilter(filter);
    setInventorySlotFilterId(null);
    const nextItem = allItems.find((item) => matchesCategoryFilter(item, filter));
    if (!selectedItem || !matchesCategoryFilter(selectedItem, filter)) {
      setFocusedInventoryItemId(nextItem?.id || null);
    }
  };
  const selectEquipmentSlot = (slotId: string, equippedItemId?: string) => {
    setInventoryMobilePane("items");
    if (equippedItemId) {
      setInventorySlotFilterId(null);
      setFocusedInventoryItemId(equippedItemId);
      return;
    }
    const targetSlot = gameplayCatalog.equipmentSlots.find((slot) => slot.id === slotId);
    setInventoryCategoryFilter("equipment");
    setInventorySlotFilterId(slotId);
    setFocusedInventoryItemId(
      targetSlot
        ? gameplayWorldState.inventory.find((item) =>
            canEquipItemInSlot(item, targetSlot) && !equippedItemIds.has(item.id),
          )?.id || null
        : null,
    );
  };

  return (
    <div className="wg-inventory-layout min-h-0 flex-1">
      <div className="wg-inventory-mobile-tabs" role="tablist" aria-label="背包页面">
        <button
          type="button"
          role="tab"
          aria-selected={inventoryMobilePane === "character"}
          onClick={() => setInventoryMobilePane("character")}
          className={inventoryMobilePane === "character" ? "is-active" : ""}
        >
          角色
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={inventoryMobilePane === "items"}
          onClick={() => setInventoryMobilePane("items")}
          className={inventoryMobilePane === "items" ? "is-active" : ""}
        >
          背包
        </button>
      </div>

      <section
        className={`wg-inventory-character-pane ${inventoryMobilePane === "character" ? "is-mobile-active" : ""}`}
        data-testid="inventory-character-pane"
      >
        <div className="wg-inventory-pane-heading">
          <div>
            <div className="text-sm font-semibold text-stone-50">角色与装备</div>
            <div className="mt-0.5 text-[11px] text-white/38">
              {gameplayCatalog.equipmentSlots.length > 0
                ? `${Object.keys(gameplayWorldState.equipment || {}).length} / ${gameplayCatalog.equipmentSlots.length} 个槽位已装备`
                : "当前世界没有装备槽"}
            </div>
          </div>
          <PersonStanding className="h-5 w-5 text-sky-100/58" />
        </div>

        <div className="wg-inventory-body-stage" data-testid="inventory-body-stage">
          <PersonStanding
            className="wg-inventory-mannequin"
            strokeWidth={0.8}
            role="presentation"
            aria-hidden="true"
          />
          <svg className="wg-inventory-slot-links" aria-hidden="true">
            {gameplayCatalog.equipmentSlots.map((slot) => {
              const presentation = equipmentSlotPresentation[slot.id];
              if (!presentation?.anchor) return null;
              return (
                <g key={slot.id}>
                  <line
                    x1={`${presentation.left}%`}
                    y1={`${presentation.top}%`}
                    x2={`${presentation.anchor.x}%`}
                    y2={`${presentation.anchor.y}%`}
                  />
                </g>
              );
            })}
          </svg>
          {gameplayCatalog.equipmentSlots.map((slot) => {
            const equippedItemId = gameplayWorldState.equipment?.[slot.id];
            const equippedItem = gameplayWorldState.inventory.find((item) => item.id === equippedItemId);
            const itemVisual = equippedItem ? getInventoryItemVisual(equippedItem) : "";
            const position = equipmentSlotPresentation[slot.id];
            if (!position) return null;
            return (
              <div
                key={slot.id}
                className={`wg-inventory-slot-anchor ${slot.targetId === "accessory" ? "is-accessory" : "is-body-slot"}${position.rail ? ` is-${position.rail}-rail` : ""}`}
                style={{ left: `${position.left}%`, top: `${position.top}%` } as CSSProperties}
              >
                <button
                  type="button"
                  className={`wg-inventory-equipment-slot ${equippedItem ? "is-equipped" : "is-empty"}`}
                  onClick={() => selectEquipmentSlot(slot.id, equippedItem?.id)}
                  title={equippedItem ? `${slot.label}：${equippedItem.name}` : `${slot.label}：未装备`}
                  data-testid="inventory-equipment-slot"
                  data-equipment-slot-id={slot.id}
                >
                  {itemVisual ? (
                    <img src={itemVisual} alt="" draggable={false} />
                  ) : equippedItem ? (
                    <Package className="h-5 w-5" />
                  ) : (
                    <Plus className="h-5 w-5" />
                  )}
                </button>
                <span>{slot.label}</span>
              </div>
            );
          })}
        </div>

        <div className="wg-inventory-character-summary">
          <div className={`grid gap-px border-b border-white/8 bg-white/8 ${WORLD_ENERGY_ENABLED ? "grid-cols-2" : "grid-cols-1"}`}>
            <div className="bg-[#0b0e12] px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[10px] text-white/36">
                <Clock3 className="h-3 w-3" />
                时间
              </div>
              <div className="mt-1 text-sm font-semibold text-stone-100">{worldClock.label}</div>
            </div>
            {WORLD_ENERGY_ENABLED && (
              <div className="bg-[#0b0e12] px-3 py-2.5">
                <div className="flex items-center gap-1.5 text-[10px] text-white/36">
                  <Zap className="h-3 w-3" />
                  精力
                </div>
                <div className="mt-1 text-sm font-semibold text-stone-100">
                  {runtimeState.energy} / {runtimeState.maxEnergy}
                </div>
              </div>
            )}
          </div>
          <div className="wg-inventory-status-list stream-scroll">
            {inventoryPlayerStatusItems.length > 0 ? (
              inventoryPlayerStatusItems.map((statusItem) => {
                const baseValue = statusValues[statusItem.id] ?? statusItem.initialValue;
                const effectiveValue = statusItem.type === "number"
                  ? effectivePlayerStatus.values[statusItem.id] ?? baseValue
                  : baseValue;
                const modifier = statusItem.type === "number"
                  ? effectivePlayerStatus.modifiers[statusItem.id] || 0
                  : 0;
                const band = getStatusValueBand(statusItem, effectiveValue);
                return (
                  <div key={statusItem.id} className="wg-inventory-status-row">
                    <div className="min-w-0">
                      <div className="truncate text-[11px] text-white/52">{statusItem.label}</div>
                      {band?.label && <div className="truncate text-[9px] text-white/28">{band.label}</div>}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="text-[12px] font-semibold text-stone-100">
                        {formatStatusValue(effectiveValue)}
                      </span>
                      {modifier !== 0 && (
                        <span className="rounded border border-sky-200/16 bg-sky-300/[0.07] px-1.5 py-0.5 text-[9px] text-sky-100/78">
                          {modifier > 0 ? "+" : ""}{modifier}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="px-3 py-6 text-center text-xs text-white/32">当前世界没有玩家数值</div>
            )}
          </div>
        </div>
      </section>

      <section
        className={`wg-inventory-items-pane ${inventoryMobilePane === "items" ? "is-mobile-active" : ""}`}
        data-testid="inventory-items-pane"
      >
        <div className="wg-inventory-items-toolbar">
          <div className="flex min-w-0 items-center gap-1" role="tablist" aria-label="物品分类">
            {filters.map((filter) => (
              <button
                key={filter.id}
                type="button"
                role="tab"
                aria-selected={!inventorySlotFilterId && inventoryCategoryFilter === filter.id}
                onClick={() => selectFilter(filter.id)}
                className={!inventorySlotFilterId && inventoryCategoryFilter === filter.id ? "is-active" : ""}
              >
                {filter.label}
              </button>
            ))}
          </div>
          <span className="shrink-0 text-[10px] text-white/32">{visibleItems.length} 种</span>
        </div>

        {slotFilter && (
          <div className="wg-inventory-slot-filter">
            <span>可装备到：{slotFilter.label}</span>
            <button
              type="button"
              onClick={() => {
                setInventorySlotFilterId(null);
                setInventoryCategoryFilter("all");
              }}
              title="清除槽位筛选"
              aria-label="清除槽位筛选"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="wg-inventory-item-grid stream-scroll" data-testid="inventory-item-grid">
          {visibleItems.length > 0 ? (
            visibleItems.map((item) => {
              const itemVisual = getInventoryItemVisual(item);
              const isSelected = item.id === selectedItem?.id;
              const isEquipped = Object.values(gameplayWorldState.equipment || {}).includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFocusedInventoryItemId(item.id)}
                  className={`wg-inventory-item-tile ${isSelected ? "is-selected" : ""}`}
                  data-testid="inventory-item-tile"
                  data-inventory-item-id={item.id}
                >
                  <span className="wg-inventory-item-icon">
                    {itemVisual ? (
                      <img src={itemVisual} alt="" draggable={false} />
                    ) : item.id === WORLD_MONEY_ITEM_ID ? (
                      <Coins className="h-5 w-5" />
                    ) : (
                      <Package className="h-5 w-5" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] font-semibold text-stone-100">{item.name}</span>
                    <span className="mt-0.5 block truncate text-[9px] text-white/34">
                      {getInventoryItemTypeLabel(item)}
                    </span>
                  </span>
                  <span className={`wg-inventory-item-count ${isEquipped ? "is-equipped" : ""}`}>
                    {isEquipped ? <Check className="h-3 w-3" /> : `x${item.quantity}`}
                  </span>
                </button>
              );
            })
          ) : (
            <div className="col-span-full flex min-h-28 items-center justify-center text-xs text-white/32">
              {slotFilter ? `背包里没有可装备到“${slotFilter.label}”的物品` : "这个分类里没有物品"}
            </div>
          )}
        </div>

        <div className="wg-inventory-item-detail" data-testid="inventory-item-detail">
          {selectedItem ? (
            <>
              <div className="wg-inventory-detail-main">
                <div className="wg-inventory-detail-visual">
                  {selectedItemVisual ? (
                    <img src={selectedItemVisual} alt={selectedItem.name} draggable={false} />
                  ) : (
                    <Package className="h-7 w-7 text-white/30" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <h3 className="truncate text-sm font-semibold text-stone-50">{selectedItem.name}</h3>
                    <span className="shrink-0 text-[10px] text-white/34">x{selectedItem.quantity}</span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-border-gold/70">
                    {getInventoryItemTypeLabel(selectedItem)}
                    {selectedItem.equipSlotId
                      ? ` · ${selectedEquippedSlotId
                          ? selectedEquipmentSlot?.label || getEquipmentTargetLabel(selectedItem.equipSlotId)
                          : getEquipmentTargetLabel(selectedItem.equipSlotId)}`
                      : ""}
                  </div>
                  <div className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-white/52">
                    {selectedItem.description || "没有更多说明。"}
                  </div>
                </div>
              </div>

              {(selectedUseEffects.length > 0 || selectedEquipmentEffects.length > 0) && (
                <div className="wg-inventory-detail-effects">
                  {selectedUseEffects.map((label) => (
                    <span key={`use:${label}`} className="is-use">使用后 {label}</span>
                  ))}
                  {selectedEquipmentEffects.map((label) => (
                    <span key={`equip:${label}`} className="is-equipment">装备时 {label}</span>
                  ))}
                </div>
              )}

              {(selectedItem.usable || selectedItem.equipSlotId) && (
                <div className="wg-inventory-detail-actions">
                  {selectedItem.usable && (
                    <button
                      type="button"
                      data-testid="inventory-use-button"
                      onClick={() => performInventoryItemAction(selectedItem.id, "use")}
                      className="is-use"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      使用
                    </button>
                  )}
                  {selectedItem.equipSlotId && !selectedEquippedSlotId && (
                    <button
                      type="button"
                      data-testid="inventory-equip-button"
                      onClick={() => performInventoryItemAction(selectedItem.id, "equip", inventorySlotFilterId || undefined)}
                      className="is-equipment"
                    >
                      <Check className="h-3.5 w-3.5" />
                      装备
                    </button>
                  )}
                  {selectedEquippedSlotId && (
                    <button
                      type="button"
                      data-testid="inventory-unequip-button"
                      onClick={() => performInventoryItemAction(selectedItem.id, "unequip")}
                    >
                      <X className="h-3.5 w-3.5" />
                      卸下
                    </button>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="flex h-full min-h-24 items-center justify-center text-xs text-white/32">
              选择一个物品查看详情
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
