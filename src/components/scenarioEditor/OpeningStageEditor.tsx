import React from "react";
import { Sparkles } from "lucide-react";
import type { ScenarioCharacterProfile, ScenarioOpeningSceneBlueprint } from "../../types/game";
import {
  openingStageSceneTypeOptions,
  formatOpeningStageObjects,
  parseOpeningStageObjects,
  formatOpeningStagePickups,
  parseOpeningStagePickups,
} from "../../lib/creatorOpeningStage";

type Props = {
  editOpeningSceneBlueprint: ScenarioOpeningSceneBlueprint;
  setEditOpeningSceneBlueprint: React.Dispatch<React.SetStateAction<ScenarioOpeningSceneBlueprint>>;
  editCharacterProfiles: ScenarioCharacterProfile[];
  isGeneratingOpeningWorldPackage: boolean;
  generateOpeningWorld: (scope: "recommended") => void;
};

export const OpeningStageEditor = React.memo(function OpeningStageEditor({
  editOpeningSceneBlueprint, setEditOpeningSceneBlueprint, editCharacterProfiles,
  isGeneratingOpeningWorldPackage, generateOpeningWorld,
}: Props) {
  const updateOpeningSceneBlueprint = React.useCallback(
    (patch: Partial<ScenarioOpeningSceneBlueprint>) => {
      setEditOpeningSceneBlueprint((current) => ({
        ...current,
        ...patch,
        updatedAt: Date.now(),
      }));
    },
    [setEditOpeningSceneBlueprint],
  );

  const toggleOpeningStageCharacter = React.useCallback(
    (profile: ScenarioCharacterProfile, checked: boolean) => {
      setEditOpeningSceneBlueprint((current) => {
        const existing = current.presentCharacters || [];
        const nextCharacters = checked
          ? existing.some((item) => item.profileId === profile.id || item.name === profile.name)
            ? existing
            : [
                ...existing,
                {
                  id: `opening_character_${profile.id || Date.now()}`,
                  profileId: profile.id,
                  name: profile.name || profile.id,
                  role: "present" as const,
                },
              ]
          : existing.filter((item) => item.profileId !== profile.id && item.name !== profile.name);
        return {
          ...current,
          presentCharacters: nextCharacters,
          updatedAt: Date.now(),
        };
      });
    },
    [setEditOpeningSceneBlueprint],
  );

  const updateOpeningStageCharacterRole = React.useCallback(
    (profileId: string, role: NonNullable<ScenarioOpeningSceneBlueprint["presentCharacters"]>[number]["role"]) => {
      setEditOpeningSceneBlueprint((current) => ({
        ...current,
        presentCharacters: (current.presentCharacters || []).map((item) =>
          item.profileId === profileId || item.id === profileId ? { ...item, role } : item,
        ),
        updatedAt: Date.now(),
      }));
    },
    [setEditOpeningSceneBlueprint],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <label className="text-sm font-semibold text-white/75">
            第一幕舞台
          </label>
          <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-white/42">
            这是轻量开局设计，不是完整大地图；生成后会成为玩家侧的“作者推荐开局”。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex h-8 items-center gap-2 rounded-md border border-white/10 bg-white/[0.04] px-2.5 text-xs text-white/68">
            <input
              type="checkbox"
              checked={editOpeningSceneBlueprint.enabled !== false}
              onChange={(event) =>
                updateOpeningSceneBlueprint({ enabled: event.target.checked })
              }
              className="accent-border-gold"
            />
            <span>启用第一幕</span>
          </label>
          <button
            type="button"
            onClick={() => void generateOpeningWorld("recommended")}
            disabled={isGeneratingOpeningWorldPackage}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-gold/28 bg-border-gold/12 px-3 text-xs font-semibold text-border-gold transition hover:border-border-gold/55 hover:bg-border-gold/18 disabled:cursor-not-allowed disabled:opacity-45"
            title="按照第一幕舞台生成作者推荐开局"
          >
            <Sparkles className={`h-3.5 w-3.5 ${isGeneratingOpeningWorldPackage ? "animate-pulse" : ""}`} />
            {isGeneratingOpeningWorldPackage ? "生成中..." : "生成作者推荐开局"}
          </button>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.1fr)_220px]">
        <label className="grid gap-1 text-xs text-white/45">
          开局地点
          <input
            value={editOpeningSceneBlueprint.locationName || ""}
            onChange={(event) =>
              updateOpeningSceneBlueprint({
                locationName: event.target.value,
              })
            }
            className="rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-sm text-white outline-none focus:border-border-gold/50"
            placeholder="例如：临时住处、山顶神殿内部、地下宿舍房间"
          />
        </label>
        <label className="grid gap-1 text-xs text-white/45">
          场景类型
          <select
            value={editOpeningSceneBlueprint.sceneType || "room"}
            onChange={(event) =>
              updateOpeningSceneBlueprint({
                sceneType: event.target.value as ScenarioOpeningSceneBlueprint["sceneType"],
              })
            }
            className="rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-sm text-white outline-none focus:border-border-gold/50"
          >
            {openingStageSceneTypeOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="grid gap-1 text-xs text-white/45">
        场景描述
        <textarea
          rows={4}
          value={editOpeningSceneBlueprint.locationDescription || ""}
          onChange={(event) =>
            updateOpeningSceneBlueprint({
              locationDescription: event.target.value,
            })
          }
          className="resize-y rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-sm leading-relaxed text-white outline-none focus:border-border-gold/50"
          placeholder="写玩家一开始所在的具体地方，哪些东西应该看起来触手可及，第一分钟应该让玩家想点什么。"
        />
      </label>

      <div className="rounded-lg border border-white/10 bg-black/24 p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-white/70">开局在场人物</div>
            <div className="mt-0.5 text-[11px] text-white/35">
              从世界卡角色档案选择；进存档后会复制成游戏内人物档案。
            </div>
          </div>
        </div>
        {editCharacterProfiles.length > 0 ? (
          <div className="grid gap-2 md:grid-cols-2">
            {editCharacterProfiles.map((profile) => {
              const selected = (editOpeningSceneBlueprint.presentCharacters || []).find(
                (item) => item.profileId === profile.id || item.name === profile.name,
              );
              return (
                <div
                  key={profile.id}
                  className="flex items-center gap-2 rounded border border-white/8 bg-white/[0.025] px-2 py-2"
                >
                  <label className="flex min-w-0 flex-1 items-center gap-2 text-xs text-white/70">
                    <input
                      type="checkbox"
                      checked={Boolean(selected)}
                      onChange={(event) =>
                        toggleOpeningStageCharacter(profile, event.target.checked)
                      }
                      className="accent-border-gold"
                    />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">
                        {profile.name || profile.id}
                      </span>
                      <span className="block truncate text-[10px] text-white/34">
                        {profile.role || profile.description || "角色档案"}
                      </span>
                    </span>
                  </label>
                  {selected && (
                    <select
                      value={selected.role || "present"}
                      onChange={(event) =>
                        updateOpeningStageCharacterRole(
                          selected.profileId || selected.id,
                          event.target.value as NonNullable<ScenarioOpeningSceneBlueprint["presentCharacters"]>[number]["role"],
                        )
                      }
                      className="w-20 rounded border border-white/10 bg-black/30 px-1.5 py-1 text-[10px] text-white outline-none focus:border-border-gold/45"
                    >
                      <option value="present">在场</option>
                      <option value="nearby">附近</option>
                      <option value="fixed">固定</option>
                    </select>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded border border-white/8 bg-white/[0.025] px-3 py-2 text-[11px] text-white/38">
            还没有角色档案。可以先去“人物与角色档案”添加，再回到这里勾选。
          </div>
        )}
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <label className="grid gap-1 text-xs text-white/45">
          固定互动物（一行一个）
          <textarea
            rows={5}
            value={formatOpeningStageObjects(editOpeningSceneBlueprint.fixedObjects || [])}
            onChange={(event) =>
              updateOpeningSceneBlueprint({
                fixedObjects: parseOpeningStageObjects(event.target.value),
              })
            }
            className="resize-y rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-xs leading-relaxed text-white outline-none focus:border-border-gold/50"
            placeholder={"床｜玩家可以休息或发现异常｜靠墙\n电脑｜收到第一条任务信息｜桌上\n地图｜标出附近地点｜墙面或桌面"}
          />
          <span className="text-[10px] text-white/30">
            固定互动物可以画进全景，适合床、电脑、告示牌、赛钱箱、柜子、终端等。
          </span>
        </label>
        <label className="grid gap-1 text-xs text-white/45">
          可拾取 / 可能拾取物（一行一个）
          <textarea
            rows={5}
            value={formatOpeningStagePickups(editOpeningSceneBlueprint.pickupItems || [])}
            onChange={(event) =>
              updateOpeningSceneBlueprint({
                pickupItems: parseOpeningStagePickups(event.target.value),
              })
            }
            className="resize-y rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-xs leading-relaxed text-white outline-none focus:border-border-gold/50"
            placeholder={"旧钥匙｜能打开附近某扇门｜可拾取\n写着名字的纸条｜需要先询问在场人物｜可能拾取"}
          />
          <span className="text-[10px] text-white/30">
            可拾取物优先做成叠加热点，不强制画进全景，拿走后热点消失。
          </span>
        </label>
      </div>

      <div className="rounded-lg border border-border-gold/18 bg-border-gold/[0.035] p-3">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-border-gold/85">第一事件</div>
            <div className="mt-0.5 text-[11px] text-white/36">
              事件仍然绑定在热点上，不是进场自动旁白。
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-white/62">
            <input
              type="checkbox"
              checked={editOpeningSceneBlueprint.firstEvent?.enabled === true}
              onChange={(event) =>
                updateOpeningSceneBlueprint({
                  firstEvent: {
                    ...(editOpeningSceneBlueprint.firstEvent || { targetKind: "auto" }),
                    enabled: event.target.checked,
                  },
                })
              }
              className="accent-border-gold"
            />
            <span>启用</span>
          </label>
        </div>
        <div className="grid gap-3 lg:grid-cols-[160px_minmax(0,1fr)]">
          <label className="grid gap-1 text-xs text-white/45">
            事件目标
            <select
              value={editOpeningSceneBlueprint.firstEvent?.targetName || ""}
              onChange={(event) => {
                const value = event.target.value;
                const profile = editCharacterProfiles.find((item) => item.name === value);
                updateOpeningSceneBlueprint({
                  firstEvent: {
                    ...(editOpeningSceneBlueprint.firstEvent || { enabled: true }),
                    enabled: true,
                    targetKind: profile ? "character" : "auto",
                    targetName: value || undefined,
                  },
                });
              }}
              className="rounded border border-white/10 bg-[#0a0b0d] px-2 py-2 text-xs text-white outline-none focus:border-border-gold/50"
            >
              <option value="">自动选择热点</option>
              {(editOpeningSceneBlueprint.presentCharacters || []).map((character) => (
                <option key={character.profileId || character.id} value={character.name}>
                  {character.name}
                </option>
              ))}
              {(editOpeningSceneBlueprint.fixedObjects || []).map((item) => (
                <option key={item.id} value={item.name}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs text-white/45">
            事件内容 / 台词方向
            <textarea
              rows={4}
              value={editOpeningSceneBlueprint.firstEvent?.intent || ""}
              onChange={(event) =>
                updateOpeningSceneBlueprint({
                  firstEvent: {
                    ...(editOpeningSceneBlueprint.firstEvent || { enabled: true, targetKind: "auto" }),
                    enabled: true,
                    intent: event.target.value,
                  },
                })
              }
              className="resize-y rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-xs leading-relaxed text-white outline-none focus:border-border-gold/50"
              placeholder="例如：守门人看到玩家后皱了皱眉：你是新来的？先在这里登记，别往里面乱走。"
            />
          </label>
        </div>
      </div>
    </div>
  );
});
