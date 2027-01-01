import React from "react";
import { Plus, Trash2 } from "lucide-react";
import type { ScenarioStatusPanel, StatusPanelItem } from "../../types/game";
import { createDefaultStatusItem, statusPanelGroupLabels, statusPanelTypeLabels } from "../../lib/statusPanel";

const STATUS_PANEL_GROUP_OPTIONS = Object.entries(statusPanelGroupLabels).filter(
  ([group]) => group === "player" || group === "character" || group === "world",
);

type Props = {
  editStatusPanel: ScenarioStatusPanel;
  setEditStatusPanel: React.Dispatch<React.SetStateAction<ScenarioStatusPanel>>;
  children: React.ReactNode;
};

export const StatusRulesEditor = React.memo(function StatusRulesEditor({
  editStatusPanel, setEditStatusPanel, children,
}: Props) {
  const updateStatusPanelItem = React.useCallback(
    (id: string, patch: Partial<StatusPanelItem>) => {
      setEditStatusPanel((current) => ({
        ...current,
        items: (current.items || []).map((item) =>
          item.id === id ? { ...item, ...patch } : item,
        ),
      }));
    },
    [setEditStatusPanel],
  );

  const addCleanStatusPanelItem = React.useCallback(
    (type: StatusPanelItem["type"] = "number") => {
      setEditStatusPanel((current) => ({
        ...current,
        version: 2,
        enabled: true,
        title: current.title || "状态栏",
        items: [
          ...(current.items || []),
          createDefaultStatusItem(
            type,
            (current.items || []).map((item) => item.id),
          ),
        ],
      }));
    },
    [setEditStatusPanel],
  );

  const applyCleanStatusPanelPreset = React.useCallback(
    (preset: "adventure" | "relationship") => {
      const existingIds = new Set<string>();
      const makeItem = (
        label: string,
        type: StatusPanelItem["type"],
        initialValue: StatusPanelItem["initialValue"],
        extra: Partial<StatusPanelItem> = {},
      ): StatusPanelItem => {
        const base =
          label
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_\-\u4e00-\u9fa5]+/g, "_")
            .replace(/^_+|_+$/g, "")
            .slice(0, 32) || "status";
        let id = base;
        let index = 2;
        while (existingIds.has(id)) {
          id = `${base}_${index}`;
          index += 1;
        }
        existingIds.add(id);
        return {
          id,
          label,
          type,
          group: "player",
          initialValue,
          visible: true,
          aiWritable: true,
          ...extra,
        };
      };

      const items =
        preset === "adventure"
          ? [
              makeItem("主角血量", "number", 100, {
                group: "player",
                min: 0,
                max: 100,
                step: 10,
                bands: [
                  { min: 0, max: 25, label: "危急", meaning: "行动能力明显受限。" },
                  { min: 26, max: 70, label: "受损", meaning: "仍能行动，但需要治疗或休息。" },
                  { min: 71, max: 100, label: "健康", meaning: "可以正常行动。" },
                ],
                description: "0 是失去行动能力，100 是健康；受伤减少，治疗恢复，普通观察不改变。",
              }),
              makeItem("耐力", "number", 80, {
                group: "player",
                min: 0,
                max: 100,
                step: 10,
                bands: [
                  { min: 0, max: 25, label: "疲惫", meaning: "高消耗行动会受到限制。" },
                  { min: 26, max: 70, label: "尚可", meaning: "可以继续普通行动。" },
                  { min: 71, max: 100, label: "充沛", meaning: "能够承担高消耗行动。" },
                ],
                description: "奔跑、战斗、搬运和长距离探索会消耗；休息或安全等待会恢复。",
              }),
              makeItem("危险度", "number", 15, {
                group: "world",
                min: 0,
                max: 100,
                step: 10,
                bands: [
                  { min: 0, max: 30, label: "平稳", meaning: "环境风险较低。" },
                  { min: 31, max: 70, label: "紧张", meaning: "风险正在影响行动。" },
                  { min: 71, max: 100, label: "失控", meaning: "环境会主动制造严重后果。" },
                ],
                description: "陷阱、敌意、污染、失控环境会提高；脱离危险后降低。",
              }),
            ]
          : [
              makeItem("好感度", "number", 0, {
                group: "character",
                min: -1000,
                max: 1000,
                step: 25,
                bands: [
                  { min: -1000, max: -101, label: "敌对", meaning: "拒绝合作并可能主动阻碍玩家。" },
                  { min: -100, max: 100, label: "陌生", meaning: "保持谨慎，只按已知事实回应。" },
                  { min: 101, max: 500, label: "信任", meaning: "愿意合作和透露更多信息。" },
                  { min: 501, max: 1000, label: "亲近", meaning: "会主动维护关系并提供帮助。" },
                ],
                description: "兑现承诺、帮助、欺骗或伤害该角色时改变。",
              }),
              makeItem("信任", "number", 10, {
                group: "character",
                min: 0,
                max: 100,
                step: 5,
                bands: [
                  { min: 0, max: 30, label: "戒备", meaning: "不愿交付重要信息。" },
                  { min: 31, max: 70, label: "合作", meaning: "愿意进行普通合作。" },
                  { min: 71, max: 100, label: "托付", meaning: "愿意承担风险或托付秘密。" },
                ],
                description: "对方愿意相信玩家、交付信息或靠近玩家时提高。",
              }),
              makeItem("紧张度", "number", 20, {
                group: "world",
                min: 0,
                max: 100,
                step: 10,
                bands: [
                  { min: 0, max: 30, label: "舒缓", meaning: "人物可以自然交流。" },
                  { min: 31, max: 70, label: "紧张", meaning: "人物会更加谨慎。" },
                  { min: 71, max: 100, label: "冲突", meaning: "场面容易出现拒绝或对抗。" },
                ],
                description: "场面尴尬、危险、冲突升级时提高；关系缓和或环境安全时降低。",
              }),
            ];

      setEditStatusPanel({
        version: 2,
        enabled: true,
        title: "状态栏",
        items,
      });
    },
    [setEditStatusPanel],
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <label className="text-sm text-white/75 font-semibold">
            9. 游戏数值
          </label>
          <p className="mt-1 text-[11px] leading-relaxed text-white/42">
            先定义主角、所有角色共用、世界三类数值。角色共用同一套定义，但每个人可以有不同初值；每一步代表一次普通互动通常改变多少。
          </p>
        </div>
        <label className="flex shrink-0 items-center gap-2 text-xs text-white/65">
          <input
            type="checkbox"
            checked={editStatusPanel.enabled !== false}
            onChange={(event) =>
              setEditStatusPanel((current) => ({
                ...current,
                enabled: event.target.checked,
              }))
            }
            className="accent-border-gold"
          />
          <span>启用</span>
        </label>
      </div>

      <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <input
          value={editStatusPanel.title || ""}
          onChange={(event) =>
            setEditStatusPanel((current) => ({
              ...current,
              title: event.target.value,
            }))
          }
          className="min-w-0 rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-sm text-white outline-none focus:border-border-gold/50"
          placeholder="状态栏标题，例如：状态栏"
        />
        <button
          onClick={() => applyCleanStatusPanelPreset("adventure")}
          className="rounded border border-border-gold/25 bg-border-gold/10 px-3 py-2 text-xs text-border-gold hover:bg-border-gold/18"
        >
          探险模板
        </button>
        <button
          onClick={() => applyCleanStatusPanelPreset("relationship")}
          className="rounded border border-border-gold/25 bg-border-gold/10 px-3 py-2 text-xs text-border-gold hover:bg-border-gold/18"
        >
          恋爱模板
        </button>
      </div>

      <div className="space-y-2">
        {(editStatusPanel.items || []).map((item) => {
          const listValue = Array.isArray(item.initialValue)
            ? item.initialValue.join("\n")
            : String(item.initialValue || "");
          return (
            <div
              key={item.id}
              className="rounded-lg border border-white/10 bg-[#0a0b0d]/70 p-2.5 space-y-2"
            >
              <div className="grid gap-2 sm:grid-cols-[1fr_96px_104px_auto]">
                <input
                  value={item.label}
                  onChange={(event) =>
                    updateStatusPanelItem(item.id, {
                      label: event.target.value,
                    })
                  }
                  className="min-w-0 rounded border border-white/10 bg-black/35 px-2.5 py-1.5 text-sm text-white outline-none focus:border-border-gold/50"
                  placeholder="状态名称，例如：生命值 / 魔力 / 警戒度"
                />
                <select
                  value={item.group === "quest" ? "custom" : item.group || "player"}
                  onChange={(event) =>
                    updateStatusPanelItem(item.id, {
                      group: event.target.value as StatusPanelItem["group"],
                    })
                  }
                  className="rounded border border-white/10 bg-black/35 px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                  title="这个状态属于哪个游戏面板分组"
                >
                  {STATUS_PANEL_GROUP_OPTIONS.map(([group, label]) => (
                    <option key={group} value={group}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  value={item.type}
                  onChange={(event) => {
                    const type = event.target.value as StatusPanelItem["type"];
                    updateStatusPanelItem(item.id, {
                      type,
                      initialValue:
                        type === "number"
                          ? 0
                          : type === "toggle"
                            ? false
                            : type === "list" || type === "tags"
                              ? []
                              : "",
                      min: type === "number" ? 0 : undefined,
                      max: type === "number" ? 100 : undefined,
                    });
                  }}
                  className="rounded border border-white/10 bg-black/35 px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                >
                  {Object.entries(statusPanelTypeLabels)
                    .filter(([type]) => editStatusPanel.version !== 2 || type === "number")
                    .map(([type, label]) => (
                    <option key={type} value={type}>
                      {label}
                    </option>
                    ))}
                </select>
                <button
                  onClick={() =>
                    setEditStatusPanel((current) => ({
                      ...current,
                      items: (current.items || []).filter(
                        (entry) => entry.id !== item.id,
                      ),
                    }))
                  }
                  className="h-8 w-8 rounded text-red-300/75 hover:bg-red-500/12 hover:text-red-200"
                  title="删除状态项"
                >
                  <Trash2 className="m-auto h-3.5 w-3.5" />
                </button>
              </div>

              {item.type === "number" ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <label className="space-y-1">
                    <span className="block text-[10px] text-white/38">开局值</span>
                    <input
                      type="number"
                      value={Number(item.initialValue) || 0}
                      onChange={(event) =>
                        updateStatusPanelItem(item.id, {
                          initialValue: Number(event.target.value) || 0,
                        })
                      }
                      className="w-full rounded border border-white/10 bg-black/35 px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                      placeholder="例如 100"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[10px] text-white/38">最小值</span>
                    <input
                      type="number"
                      value={item.min ?? 0}
                      onChange={(event) =>
                        updateStatusPanelItem(item.id, {
                          min: Number(event.target.value) || 0,
                        })
                      }
                      className="w-full rounded border border-white/10 bg-black/35 px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                      placeholder="例如 0"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[10px] text-white/38">最大值</span>
                    <input
                      type="number"
                      value={item.max ?? 100}
                      onChange={(event) =>
                        updateStatusPanelItem(item.id, {
                          max: Number(event.target.value) || 100,
                        })
                      }
                      className="w-full rounded border border-white/10 bg-black/35 px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                      placeholder="例如 100"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[10px] text-white/38">每步变化</span>
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      value={item.step ?? 1}
                      onChange={(event) =>
                        updateStatusPanelItem(item.id, {
                          step: Math.max(0.01, Math.abs(Number(event.target.value) || 1)),
                        })
                      }
                      className="w-full rounded border border-white/10 bg-black/35 px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                    />
                  </label>
                </div>
              ) : item.type === "toggle" ? (
                <label className="flex items-center gap-2 text-xs text-white/60">
                  <input
                    type="checkbox"
                    checked={Boolean(item.initialValue)}
                    onChange={(event) =>
                      updateStatusPanelItem(item.id, {
                        initialValue: event.target.checked,
                      })
                    }
                    className="accent-border-gold"
                  />
                  <span>初始为开启</span>
                </label>
              ) : item.type === "list" || item.type === "tags" ? (
                <textarea
                  rows={2}
                  value={listValue}
                  onChange={(event) =>
                    updateStatusPanelItem(item.id, {
                      initialValue: event.target.value
                        .split(/\n|、|,/)
                        .map((part) => part.trim())
                        .filter(Boolean),
                    })
                  }
                  className="w-full rounded border border-white/10 bg-black/35 px-2.5 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                  placeholder="一行一个初始内容，也可以留空"
                />
              ) : (
                <input
                  value={String(item.initialValue || "")}
                  onChange={(event) =>
                    updateStatusPanelItem(item.id, {
                      initialValue: event.target.value,
                    })
                  }
                  className="w-full rounded border border-white/10 bg-black/35 px-2.5 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                  placeholder="初始内容"
                />
              )}

              {item.type === "number" && (
                <div className="space-y-2 border-t border-white/8 pt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-white/55">数值区间</span>
                    <button
                      type="button"
                      onClick={() => {
                        const bands = item.bands || [];
                        const start = bands.length
                          ? Math.min(item.max ?? 100, bands[bands.length - 1].max + 1)
                          : item.min ?? 0;
                        updateStatusPanelItem(item.id, {
                          bands: [
                            ...bands,
                            { min: start, max: item.max ?? 100, label: "新区间", meaning: "" },
                          ],
                        });
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-border-gold hover:text-white"
                    >
                      <Plus className="h-3 w-3" />
                      添加区间
                    </button>
                  </div>
                  {(item.bands || []).map((band, bandIndex) => (
                    <div
                      key={`${item.id}_band_${bandIndex}`}
                      className="grid gap-1.5 sm:grid-cols-[72px_72px_100px_1fr_auto]"
                    >
                      <input
                        type="number"
                        value={band.min}
                        onChange={(event) =>
                          updateStatusPanelItem(item.id, {
                            bands: (item.bands || []).map((entry, index) =>
                              index === bandIndex ? { ...entry, min: Number(event.target.value) || 0 } : entry,
                            ),
                          })
                        }
                        className="rounded border border-white/10 bg-black/35 px-2 py-1 text-xs text-white"
                        title="区间最小值"
                      />
                      <input
                        type="number"
                        value={band.max}
                        onChange={(event) =>
                          updateStatusPanelItem(item.id, {
                            bands: (item.bands || []).map((entry, index) =>
                              index === bandIndex ? { ...entry, max: Number(event.target.value) || 0 } : entry,
                            ),
                          })
                        }
                        className="rounded border border-white/10 bg-black/35 px-2 py-1 text-xs text-white"
                        title="区间最大值"
                      />
                      <input
                        value={band.label}
                        onChange={(event) =>
                          updateStatusPanelItem(item.id, {
                            bands: (item.bands || []).map((entry, index) =>
                              index === bandIndex ? { ...entry, label: event.target.value } : entry,
                            ),
                          })
                        }
                        className="rounded border border-white/10 bg-black/35 px-2 py-1 text-xs text-white"
                        placeholder="区间名"
                      />
                      <input
                        value={band.meaning || ""}
                        onChange={(event) =>
                          updateStatusPanelItem(item.id, {
                            bands: (item.bands || []).map((entry, index) =>
                              index === bandIndex ? { ...entry, meaning: event.target.value } : entry,
                            ),
                          })
                        }
                        className="min-w-0 rounded border border-white/10 bg-black/35 px-2 py-1 text-xs text-white"
                        placeholder="这个区间如何影响游戏"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateStatusPanelItem(item.id, {
                            bands: (item.bands || []).filter((_, index) => index !== bandIndex),
                          })
                        }
                        className="h-7 w-7 text-red-300/70 hover:text-red-200"
                        title="删除区间"
                      >
                        <Trash2 className="m-auto h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
                <input
                  value={item.description || ""}
                  onChange={(event) =>
                    updateStatusPanelItem(item.id, {
                      description: event.target.value,
                    })
                  }
                  className="min-w-0 rounded border border-white/10 bg-black/35 px-2.5 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                  placeholder="AI 更新规则 / 世界规则：什么会改变它、数值区间代表什么、会怎样影响剧情或对话"
                />
                <label className="flex items-center gap-1.5 text-[11px] text-white/55">
                  <input
                    type="checkbox"
                    checked={item.visible !== false}
                    onChange={(event) =>
                      updateStatusPanelItem(item.id, {
                        visible: event.target.checked,
                      })
                    }
                    className="accent-border-gold"
                  />
                  <span>显示</span>
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-white/55">
                  <input
                    type="checkbox"
                    checked={item.aiWritable !== false}
                    onChange={(event) =>
                      updateStatusPanelItem(item.id, {
                        aiWritable: event.target.checked,
                      })
                    }
                    className="accent-border-gold"
                  />
                  <span>AI 可改</span>
                </label>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => addCleanStatusPanelItem("number")}
          className="rounded border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-white/65 hover:border-border-gold/30 hover:text-border-gold"
        >
          <Plus className="mr-1 inline h-3 w-3" />
          添加数值
        </button>
      </div>

      {(editStatusPanel.items || []).length === 0 && (
        <p className="rounded border border-white/8 bg-white/[0.03] px-3 py-2 text-[11px] leading-relaxed text-white/42">
          当前没有状态项。进入游戏时右侧不会显示状态栏内容。
        </p>
      )}

      {children}
    </div>
  );
});
