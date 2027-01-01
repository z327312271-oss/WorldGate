import { Package, X, Sparkles, Check } from "lucide-react";
import { getInventoryItemVisual, getInventoryItemTypeLabel } from "./focusVisuals";
import { motion, AnimatePresence } from "motion/react";
import { getEquipmentTargetLabel, type InventoryItemAction } from "../../lib/gameplayItems";
import { type useWorldPanelState } from "./useWorldPanelState";
import { type InventoryProps } from "./InventoryWorldPanel";

type Props = InventoryProps & Pick<ReturnType<typeof useWorldPanelState>,
  "inventoryItemInspectOpen" | "closeInventoryItemInteraction"
>;

export function InventoryItemInspect({
  performInventoryItemAction, inventoryItemInspectOpen, closeInventoryItemInteraction,
  gameplayWorldState, gameplayCatalog, focusedInventoryItem, formatInventoryEffectLabels,
}: Props) {
  const item = focusedInventoryItem;
  if (!item || !inventoryItemInspectOpen) return null;
  const itemVisual = getInventoryItemVisual(item);
  const itemTypeLabel = getInventoryItemTypeLabel(item);
  const equippedSlotId = Object.entries(gameplayWorldState.equipment || {})
    .find(([, equippedItemId]) => equippedItemId === item.id)?.[0];
  const equipmentSlot = gameplayCatalog.equipmentSlots.find((slot) => slot.id === equippedSlotId);
  const equipmentTargetLabel = getEquipmentTargetLabel(item.equipSlotId);
  const useEffectLabels = formatInventoryEffectLabels(item.useEffects);
  const equipmentEffectLabels = formatInventoryEffectLabels(item.equipmentModifiers);
  const runInventoryAction = (action: InventoryItemAction) => {
    performInventoryItemAction(item.id, action);
  };

  return (
    <AnimatePresence>
      <motion.div
        key={item.id}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="wg-focus-layer wg-focus-layer--inventory pointer-events-auto absolute inset-0 z-[76] overflow-hidden bg-black/38 text-stone-100 backdrop-blur-[4px]"
        onClick={closeInventoryItemInteraction}
        data-testid="inventory-item-interaction-layer"
      >
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_36%,rgba(255,255,255,0.08),rgba(0,0,0,0.2)_34%,rgba(0,0,0,0.7)_100%)]" />
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.985 }}
          transition={{ duration: 0.18 }}
          className="absolute inset-0 overflow-hidden"
          onClick={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            onMouseDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onClick={(event) => {
              event.stopPropagation();
              closeInventoryItemInteraction();
            }}
            className="pointer-events-auto absolute right-4 top-4 z-[80] inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-black/34 text-white/62 shadow-[0_14px_34px_rgba(0,0,0,0.42)] backdrop-blur-md transition hover:border-border-gold/34 hover:text-border-gold sm:right-6 sm:top-6"
            title="关闭物品互动"
            aria-label="关闭物品互动"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="wg-focus-visual-stage wg-inventory-item-visual-stage pointer-events-none absolute inset-x-4 bottom-[calc(54dvh+1.25rem)] top-[6dvh] flex items-center justify-center sm:inset-x-8">
            {itemVisual ? (
              <img
                src={itemVisual}
                alt={item.name}
                className="max-h-[32dvh] max-w-[min(70vw,560px)] object-contain object-center drop-shadow-[0_34px_52px_rgba(0,0,0,0.72)] sm:max-w-[min(46vw,620px)]"
                draggable={false}
              />
            ) : (
              <div className="flex h-28 w-28 items-center justify-center rounded-full border border-white/12 bg-black/28 backdrop-blur-sm">
                <Package className="h-14 w-14 text-white/30" />
              </div>
            )}
            <div className="pointer-events-none absolute inset-x-[22%] bottom-0 h-16 bg-gradient-to-t from-black/34 to-transparent blur-xl" />
          </div>

          <div className="wg-focus-avg-panel wg-focus-avg-panel--inventory pointer-events-auto absolute inset-x-3 mx-auto flex w-[min(1120px,calc(100vw-1.5rem))] flex-col overflow-hidden text-left">
            <div className="wg-focus-avg-header flex items-start justify-between gap-3 px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <div className="mb-1 flex items-center gap-2 text-[9px] font-semibold tracking-[0.18em] text-border-gold/72">
                  <Package className="h-3 w-3" />
                  <span>背包物品</span>
                </div>
                <div className="wg-focus-avg-title truncate text-[17px] font-semibold text-stone-50">
                  {item.name}
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                <span className="rounded-full border border-border-gold/22 bg-border-gold/10 px-2 py-0.5 text-[10px] uppercase tracking-[0.14em] text-border-gold/76">
                  {itemTypeLabel}
                </span>
                <span className="rounded-full border border-white/10 bg-black/28 px-2 py-0.5 text-xs text-white/70">
                  x{item.quantity}
                </span>
              </div>
            </div>

            <div className="wg-focus-avg-body stream-scroll min-h-0 flex-1 overflow-y-auto px-4 py-3 sm:px-5">
              <div className="space-y-3 text-sm leading-relaxed">
                {item.description ? (
                  <div className="whitespace-pre-wrap text-stone-100/72">{item.description}</div>
                ) : (
                  <div className="text-stone-100/48">没有更多说明。</div>
                )}
                {(item.source || item.sourceHotspotLabel) && (
                  <div className="flex flex-wrap gap-1.5 text-[11px] text-white/42">
                    {item.source && (
                      <span className="rounded-md border border-white/10 bg-white/[0.035] px-2 py-1">
                        来源：{item.source}
                      </span>
                    )}
                    {item.sourceHotspotLabel && (
                      <span className="rounded-md border border-white/10 bg-white/[0.035] px-2 py-1">
                        原对象：{item.sourceHotspotLabel}
                      </span>
                    )}
                  </div>
                )}
                {(useEffectLabels.length > 0 || equipmentEffectLabels.length > 0) && (
                  <div
                    className="space-y-2 border-t border-white/10 pt-3"
                    data-testid="inventory-item-effects"
                  >
                    {useEffectLabels.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] text-white/42">使用后</span>
                        {useEffectLabels.map((label) => (
                          <span
                            key={label}
                            className="rounded-md border border-emerald-200/16 bg-emerald-300/[0.07] px-2 py-1 text-[11px] text-emerald-50/82"
                          >
                            {label}
                          </span>
                        ))}
                      </div>
                    )}
                    {equipmentEffectLabels.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] text-white/42">装备时</span>
                        {equipmentEffectLabels.map((label) => (
                          <span
                            key={label}
                            className="rounded-md border border-sky-200/16 bg-sky-300/[0.07] px-2 py-1 text-[11px] text-sky-50/82"
                          >
                            {label}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {(item.usable || item.equipSlotId) && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
                    {item.usable && (
                      <button
                        type="button"
                        data-testid="inventory-use-button"
                        onClick={() => runInventoryAction("use")}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-200/20 bg-emerald-300/10 px-3 text-[11px] font-semibold text-emerald-50 transition hover:bg-emerald-300/16"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        使用
                      </button>
                    )}
                    {item.equipSlotId && !equippedSlotId && (
                      <button
                        type="button"
                        data-testid="inventory-equip-button"
                        onClick={() => runInventoryAction("equip")}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-sky-200/20 bg-sky-300/10 px-3 text-[11px] font-semibold text-sky-50 transition hover:bg-sky-300/16"
                      >
                        <Check className="h-3.5 w-3.5" />
                        装备到{equipmentTargetLabel || "装备槽"}
                      </button>
                    )}
                    {equippedSlotId && (
                      <button
                        type="button"
                        data-testid="inventory-unequip-button"
                        onClick={() => runInventoryAction("unequip")}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/12 bg-white/[0.045] px-3 text-[11px] font-semibold text-white/68 transition hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                        卸下
                      </button>
                    )}
                    <span className="text-[10px] text-white/38">
                      {equippedSlotId
                        ? `已装备在 ${equipmentSlot?.label || equippedSlotId}`
                        : item.consumeOnUse
                          ? "使用后消耗 1 个"
                          : "物品不会自动消耗"}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
