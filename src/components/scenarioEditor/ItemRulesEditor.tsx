import React from "react";
import { Plus, Trash2 } from "lucide-react";
import type { ScenarioItemDefinition, StatusPanelItem } from "../../types/game";
import { equipmentTargetOptions } from "../../lib/gameplayItems";
import {
  type InitialInventoryEditorRow,
  parseInitialInventoryEditorRows,
  formatInitialInventoryEditorRows,
  findInitialInventoryEditorRow,
} from "../../lib/creatorInitialState";

type Props = {
  editItemDefinitions: ScenarioItemDefinition[];
  setEditItemDefinitions: React.Dispatch<React.SetStateAction<ScenarioItemDefinition[]>>;
  editInitialInventoryText: string;
  setEditInitialInventoryText: React.Dispatch<React.SetStateAction<string>>;
  playerNumericStatusItems: StatusPanelItem[];
};

export const ItemRulesEditor = React.memo(function ItemRulesEditor({
  editItemDefinitions, setEditItemDefinitions, editInitialInventoryText, setEditInitialInventoryText,
  playerNumericStatusItems,
}: Props) {
  const initialInventoryRows = React.useMemo(
    () => parseInitialInventoryEditorRows(editInitialInventoryText),
    [editInitialInventoryText],
  );
  const setInitialItemQuantity = React.useCallback(
    (definition: ScenarioItemDefinition, quantity: number | null) => {
      setEditInitialInventoryText((current) => {
        const rows = parseInitialInventoryEditorRows(current);
        const matchingIndex = rows.findIndex((item) =>
          item.definitionId === definition.id ||
          (!item.definitionId && item.name === definition.name),
        );
        if (quantity === null || quantity <= 0) {
          return formatInitialInventoryEditorRows(
            rows.filter((_, index) => index !== matchingIndex),
          );
        }
        const nextRow: InitialInventoryEditorRow = {
          name: definition.name,
          type: definition.type || "common",
          quantity: Math.max(1, Math.min(999, Math.round(quantity))),
          description: definition.description || "",
          definitionId: definition.id,
        };
        if (matchingIndex < 0) return formatInitialInventoryEditorRows([...rows, nextRow]);
        return formatInitialInventoryEditorRows(
          rows.map((item, index) => index === matchingIndex ? nextRow : item),
        );
      });
    },
    [setEditInitialInventoryText],
  );
  const addItemDefinition = React.useCallback(() => {
    const id = `item_${Date.now().toString(36)}`;
    setEditItemDefinitions((current) => [
      ...current,
      {
        id,
        name: "新物品",
        type: "common",
        description: "",
        usable: false,
        consumeOnUse: false,
      },
    ]);
  }, [setEditItemDefinitions]);
  const updateItemDefinition = React.useCallback(
    (id: string, patch: Partial<ScenarioItemDefinition>) => {
      setEditItemDefinitions((current) => current.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ));
    },
    [setEditItemDefinitions],
  );
  const removeItemDefinition = React.useCallback(
    (definition: ScenarioItemDefinition) => {
      setEditItemDefinitions((current) => current.filter((item) => item.id !== definition.id));
      setInitialItemQuantity(definition, null);
    },
    [setEditItemDefinitions, setInitialItemQuantity],
  );

  return (
    <div className="border-t border-white/10 pt-4" data-testid="scenario-gameplay-items-editor">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-white/78">物品与装备规则</div>
          <div className="mt-1 max-w-2xl text-[11px] leading-relaxed text-white/42">
            只登记会反复使用的机械物品。拾取只改变持有数量；使用和装备效果只能修改上方已有的主角数值。
          </div>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={addItemDefinition}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-border-gold/24 bg-border-gold/10 px-2.5 text-[11px] text-border-gold transition hover:bg-border-gold/16"
          >
            <Plus className="h-3.5 w-3.5" />
            物品定义
          </button>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {equipmentTargetOptions.map((option) => (
          <span
            key={option.id}
            className="rounded border border-white/10 bg-black/24 px-2 py-1 text-[10px] text-white/52"
          >
            {option.label}{option.id === "hand" ? " ×2" : option.id === "accessory" ? " ×3" : " ×1"}
          </span>
        ))}
      </div>

      <div className="space-y-2">
        {editItemDefinitions.map((definition) => (
          <div key={definition.id} className="space-y-2 rounded-lg border border-white/10 bg-[#0a0b0d]/70 p-3">
            <div className="grid gap-2 sm:grid-cols-[1fr_128px_auto]">
              <input
                value={definition.name}
                onChange={(event) => updateItemDefinition(definition.id, { name: event.target.value })}
                className="min-w-0 rounded border border-white/10 bg-black/35 px-2.5 py-1.5 text-sm text-white outline-none focus:border-border-gold/50"
                placeholder="物品名称"
              />
              <select
                value={definition.type || "common"}
                onChange={(event) => {
                  const type = event.target.value as ScenarioItemDefinition["type"];
                  updateItemDefinition(definition.id, {
                    type,
                    equipSlotId: type === "equipment"
                      ? definition.equipSlotId || "accessory"
                      : undefined,
                    equipmentModifiers: type === "equipment" ? definition.equipmentModifiers : undefined,
                  });
                }}
                className="rounded border border-white/10 bg-black/35 px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
              >
                <option value="common">普通</option>
                <option value="consumable">消耗品</option>
                <option value="equipment">装备</option>
                <option value="skill">学习物</option>
                <option value="key">钥匙</option>
                <option value="quest">任务物品</option>
                <option value="clue">线索</option>
              </select>
              <button
                type="button"
                onClick={() => removeItemDefinition(definition)}
                className="h-8 w-8 rounded-md text-red-300/70 transition hover:bg-red-400/10 hover:text-red-200"
                title="删除物品定义"
              >
                <Trash2 className="m-auto h-3.5 w-3.5" />
              </button>
            </div>
            <input
              value={definition.description || ""}
              onChange={(event) => updateItemDefinition(definition.id, { description: event.target.value })}
              className="w-full rounded border border-white/10 bg-black/35 px-2.5 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
              placeholder="它在这个世界里的用途"
            />

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-white/58">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={Boolean(findInitialInventoryEditorRow(initialInventoryRows, definition))}
                  onChange={(event) => setInitialItemQuantity(definition, event.target.checked ? 1 : null)}
                  className="accent-border-gold"
                />
                开局持有
              </label>
              {findInitialInventoryEditorRow(initialInventoryRows, definition) && (
                <label className="inline-flex items-center gap-1.5">
                  <span>数量</span>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={findInitialInventoryEditorRow(initialInventoryRows, definition)?.quantity || 1}
                    onChange={(event) => setInitialItemQuantity(definition, Number(event.target.value) || 1)}
                    className="h-7 w-16 rounded border border-white/10 bg-black/35 px-2 text-xs text-white outline-none focus:border-border-gold/50"
                  />
                </label>
              )}
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={definition.usable === true}
                  onChange={(event) => updateItemDefinition(definition.id, { usable: event.target.checked })}
                  className="accent-border-gold"
                />
                可使用
              </label>
              {definition.usable && (
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={definition.consumeOnUse === true}
                    onChange={(event) => updateItemDefinition(definition.id, { consumeOnUse: event.target.checked })}
                    className="accent-border-gold"
                  />
                  使用后消耗 1 个
                </label>
              )}
              {definition.type === "equipment" && (
                <select
                  value={definition.equipSlotId || ""}
                  onChange={(event) => updateItemDefinition(definition.id, { equipSlotId: event.target.value || undefined })}
                  className="rounded border border-white/10 bg-black/35 px-2 py-1 text-xs text-white outline-none focus:border-border-gold/50"
                >
                  <option value="">选择装备位</option>
                  {equipmentTargetOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                </select>
              )}
            </div>

            {definition.usable && (
              <div className="space-y-1.5 border-t border-white/8 pt-2">
                <div className="flex items-center justify-between text-[11px] text-white/48">
                  <span>使用效果</span>
                  <button
                    type="button"
                    disabled={!playerNumericStatusItems.length}
                    onClick={() => updateItemDefinition(definition.id, {
                      useEffects: [
                        ...(definition.useEffects || []),
                        { statusId: playerNumericStatusItems[0]?.id || "", steps: 1 },
                      ],
                    })}
                    className="inline-flex items-center gap-1 text-border-gold disabled:text-white/24"
                  >
                    <Plus className="h-3 w-3" /> 添加
                  </button>
                </div>
                {(definition.useEffects || []).map((effect, effectIndex) => (
                  <div key={`${definition.id}_use_${effectIndex}`} className="grid grid-cols-[1fr_72px_auto] gap-2">
                    <select
                      value={effect.statusId}
                      onChange={(event) => updateItemDefinition(definition.id, {
                        useEffects: (definition.useEffects || []).map((entry, index) => index === effectIndex ? { ...entry, statusId: event.target.value } : entry),
                      })}
                      className="min-w-0 rounded border border-white/10 bg-black/35 px-2 py-1 text-xs text-white"
                    >
                      {playerNumericStatusItems.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                    </select>
                    <input
                      type="number"
                      min="-3"
                      max="3"
                      value={effect.steps}
                      onChange={(event) => updateItemDefinition(definition.id, {
                        useEffects: (definition.useEffects || []).map((entry, index) => index === effectIndex ? { ...entry, steps: Number(event.target.value) || 1 } : entry),
                      })}
                      className="rounded border border-white/10 bg-black/35 px-2 py-1 text-xs text-white"
                      title="变化步数（-3 到 3）"
                    />
                    <button type="button" onClick={() => updateItemDefinition(definition.id, { useEffects: (definition.useEffects || []).filter((_, index) => index !== effectIndex) })} className="h-7 w-7 text-red-300/70"><Trash2 className="m-auto h-3.5 w-3.5" /></button>
                  </div>
                ))}
              </div>
            )}

            {definition.type === "equipment" && definition.equipSlotId && (
              <div className="space-y-1.5 border-t border-white/8 pt-2">
                <div className="flex items-center justify-between text-[11px] text-white/48">
                  <span>装备修正</span>
                  <button
                    type="button"
                    disabled={!playerNumericStatusItems.length}
                    onClick={() => updateItemDefinition(definition.id, {
                      equipmentModifiers: [
                        ...(definition.equipmentModifiers || []),
                        { statusId: playerNumericStatusItems[0]?.id || "", steps: 1 },
                      ],
                    })}
                    className="inline-flex items-center gap-1 text-border-gold disabled:text-white/24"
                  >
                    <Plus className="h-3 w-3" /> 添加
                  </button>
                </div>
                {(definition.equipmentModifiers || []).map((effect, effectIndex) => (
                  <div key={`${definition.id}_equip_${effectIndex}`} className="grid grid-cols-[1fr_72px_auto] gap-2">
                    <select
                      value={effect.statusId}
                      onChange={(event) => updateItemDefinition(definition.id, {
                        equipmentModifiers: (definition.equipmentModifiers || []).map((entry, index) => index === effectIndex ? { ...entry, statusId: event.target.value } : entry),
                      })}
                      className="min-w-0 rounded border border-white/10 bg-black/35 px-2 py-1 text-xs text-white"
                    >
                      {playerNumericStatusItems.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                    </select>
                    <input
                      type="number"
                      min="-3"
                      max="3"
                      value={effect.steps}
                      onChange={(event) => updateItemDefinition(definition.id, {
                        equipmentModifiers: (definition.equipmentModifiers || []).map((entry, index) => index === effectIndex ? { ...entry, steps: Number(event.target.value) || 1 } : entry),
                      })}
                      className="rounded border border-white/10 bg-black/35 px-2 py-1 text-xs text-white"
                      title="修正步数（-3 到 3）"
                    />
                    <button type="button" onClick={() => updateItemDefinition(definition.id, { equipmentModifiers: (definition.equipmentModifiers || []).filter((_, index) => index !== effectIndex) })} className="h-7 w-7 text-red-300/70"><Trash2 className="m-auto h-3.5 w-3.5" /></button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
});
