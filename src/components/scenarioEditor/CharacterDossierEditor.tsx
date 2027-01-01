import React from "react";
import { Sparkles, RefreshCw, User, Map } from "lucide-react";
import { normalizeActivityLocations } from "../../lib/characterDossiers";
import type { ScenarioCharacterProfile, WorldCharacterActivityLocation } from "../../types/game";
import type { ProfileEditorProps } from "./profileEditorTypes";

function scenarioActivityLocationsToText(locations: unknown) {
  return normalizeActivityLocations(locations, [])
    .map((location) => location.title || location.locationKey || location.sceneId || "")
    .filter(Boolean)
    .join("\n");
}

function scenarioActivityLocationsFromText(text: string): WorldCharacterActivityLocation[] {
  const now = Date.now();
  return normalizeActivityLocations(
    String(text || "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => ({
        title: line,
        locationKey: line,
        weight: 1,
        source: "manual" as const,
        updatedAt: now,
      })),
    [],
  );
}

type Props = ProfileEditorProps & {
  setCharacterComposerTargetId: (id: string) => void;
  setCharacterActivityPlaceTargetId: (id: string) => void;
  handleGenerateCharacterDesign: (profile: ScenarioCharacterProfile) => void;
  dedicatedLocation: boolean;
};

export const CharacterDossierEditor = React.memo(function CharacterDossierEditor({
  profile, updateCharacterProfile, characterVisualGeneration, dedicatedLocation,
  setCharacterComposerTargetId, handleGenerateCharacterDesign, setCharacterActivityPlaceTargetId,
}: Props) {
  const mobilityMode = profile.mobilityMode || "mobile";
  const activityLocations = normalizeActivityLocations(profile.activityLocations, []);
  const fieldClass =
    "rounded-md border border-white/10 bg-black/24 px-2.5 py-1.5 text-[12px] text-white outline-none placeholder:text-white/24 focus:border-border-gold/40";
  const textareaClass =
    "min-h-[72px] resize-y rounded-md border border-white/10 bg-black/24 px-2.5 py-2 text-[12px] leading-relaxed text-white outline-none placeholder:text-white/24 focus:border-border-gold/40";
  return (
    <>
      <div className="rounded-lg border border-border-gold/14 bg-border-gold/[0.035] p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={profile.name || ""}
                onChange={(event) =>
                  updateCharacterProfile(profile.id, { name: event.target.value })
                }
                className={`${fieldClass} w-[min(260px,100%)] text-sm font-semibold`}
                placeholder="角色名"
                data-testid="scenario-character-dossier-name"
              />
              <span className="rounded-full border border-white/10 bg-black/22 px-2 py-0.5 text-[10px] text-white/45">
                世界卡模板
              </span>
            </div>
            <div className="mt-1 text-[11px] text-white/35">
              这里编辑的是开局模板；进入游戏后会复制成当前存档人物档案，游戏内修改不会污染世界卡。
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCharacterComposerTargetId(profile.id)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/12 bg-white/[0.04] px-2.5 text-[11px] font-semibold text-white/64 transition hover:border-border-gold/34 hover:text-border-gold"
            data-testid="scenario-character-ai-edit"
          >
            <Sparkles className="h-3.5 w-3.5" />
            AI 修改设定
          </button>
          <button
            type="button"
            onClick={() => void handleGenerateCharacterDesign(profile)}
            disabled={Boolean(characterVisualGeneration)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-gold/26 bg-border-gold/10 px-2.5 text-[11px] font-semibold text-border-gold transition hover:border-border-gold/46 disabled:cursor-not-allowed disabled:opacity-45"
            data-testid="scenario-character-generate-reference"
          >
            {characterVisualGeneration?.profileId === profile.id &&
            characterVisualGeneration.kind === "design" ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <User className="h-3.5 w-3.5" />
            )}
            生成参考图
          </button>
          <button
            type="button"
            onClick={() => setCharacterActivityPlaceTargetId(profile.id)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-cyan-200/20 bg-cyan-300/10 px-2.5 text-[11px] font-semibold text-cyan-100/82 transition hover:border-cyan-100/38"
            data-testid="scenario-character-create-place"
          >
            <Map className="h-3.5 w-3.5" />
            {dedicatedLocation ? "修改专属地点" : "建立专属地点"}
          </button>
          </div>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-4">
        <input
          value={profile.aliases || ""}
          onChange={(event) =>
            updateCharacterProfile(profile.id, { aliases: event.target.value })
          }
          className={fieldClass}
          placeholder="别名/识别词"
          data-testid="scenario-character-dossier-aliases"
        />
        <input
          value={profile.age || ""}
          onChange={(event) =>
            updateCharacterProfile(profile.id, { age: event.target.value })
          }
          className={fieldClass}
          placeholder="年龄"
          data-testid="scenario-character-dossier-age"
        />
        <input
          value={profile.gender || ""}
          onChange={(event) =>
            updateCharacterProfile(profile.id, { gender: event.target.value })
          }
          className={fieldClass}
          placeholder="性别"
          data-testid="scenario-character-dossier-gender"
        />
        <input
          value={profile.identity || profile.role || ""}
          onChange={(event) =>
            updateCharacterProfile(profile.id, {
              identity: event.target.value,
              role: event.target.value,
            })
          }
          className={fieldClass}
          placeholder="身份/职业"
          data-testid="scenario-character-dossier-identity"
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-[11px] text-white/42">
          人物设定
          <textarea
            value={profile.description || ""}
            onChange={(event) =>
              updateCharacterProfile(profile.id, { description: event.target.value })
            }
            className={textareaClass}
            data-testid="scenario-character-dossier-memory"
          />
        </label>
        <label className="grid gap-1 text-[11px] text-white/42">
          性格
          <textarea
            value={profile.personality || ""}
            onChange={(event) =>
              updateCharacterProfile(profile.id, { personality: event.target.value })
            }
            className={textareaClass}
            data-testid="scenario-character-dossier-personality"
          />
        </label>
        <label className="grid gap-1 text-[11px] text-white/42">
          说话方式
          <textarea
            value={profile.speakingStyle || ""}
            onChange={(event) =>
              updateCharacterProfile(profile.id, { speakingStyle: event.target.value })
            }
            className={textareaClass}
            data-testid="scenario-character-dossier-speaking-style"
          />
        </label>
        <label className="grid gap-1 text-[11px] text-white/42">
          说话例句（一行一句）
          <textarea
            value={(profile.speechExamples || []).join("\n")}
            onChange={(event) =>
              updateCharacterProfile(profile.id, {
                speechExamples: event.target.value
                  .split(/\r?\n/)
                  .map((line) => line.trim())
                  .filter(Boolean),
              })
            }
            className={textareaClass}
            data-testid="scenario-character-dossier-speech-examples"
          />
        </label>
        <label className="grid gap-1 text-[11px] text-white/42">
          外貌服装设定
          <textarea
            value={profile.appearance || ""}
            onChange={(event) =>
              updateCharacterProfile(profile.id, { appearance: event.target.value })
            }
            className={textareaClass}
            data-testid="scenario-character-dossier-appearance"
          />
        </label>
        <label className="grid gap-1 text-[11px] text-white/42">
          人物生成提示词
          <textarea
            value={profile.visualPrompt || profile.artProfile?.visualPrompt || profile.appearanceRules || ""}
            onChange={(event) =>
              updateCharacterProfile(profile.id, {
                visualPrompt: event.target.value,
                artProfile: {
                  ...(profile.artProfile || {}),
                  visualPrompt: event.target.value,
                  updatedAt: Date.now(),
                },
              })
            }
            className={textareaClass}
            data-testid="scenario-character-dossier-visual-prompt"
          />
        </label>
        <label className="grid gap-1 text-[11px] text-white/42">
          当前状态
          <textarea
            value={profile.currentStateLabel || ""}
            onChange={(event) =>
              updateCharacterProfile(profile.id, { currentStateLabel: event.target.value })
            }
            className={textareaClass}
            data-testid="scenario-character-dossier-current-state"
          />
        </label>
        <label className="grid gap-1 text-[11px] text-white/42">
          备注
          <textarea
            value={profile.dossierNotes || ""}
            onChange={(event) =>
              updateCharacterProfile(profile.id, { dossierNotes: event.target.value })
            }
            className={textareaClass}
            data-testid="scenario-character-dossier-notes"
          />
        </label>
      </div>

      <div className="rounded-lg border border-white/10 bg-black/18 p-3">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-semibold tracking-[0.16em] text-white/48">行动模式</div>
            <div className="mt-1 text-[11px] text-white/34">
              跟随主角会作为开局模板写入游戏存档；固定人物不会参与流动抽签。
            </div>
          </div>
          <div className="inline-flex rounded-md border border-white/10 bg-black/24 p-0.5">
            {([
              { id: "mobile", label: "流动人物" },
              { id: "fixed", label: "固定人物" },
              { id: "following", label: "跟随主角" },
            ] as const).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() =>
                  updateCharacterProfile(profile.id, {
                    mobilityMode: mode.id,
                  })
                }
                className={`rounded px-3 py-1.5 text-[11px] font-semibold transition ${
                  mobilityMode === mode.id
                    ? "bg-border-gold/18 text-border-gold"
                    : "text-white/45 hover:text-white"
                }`}
                data-testid={`scenario-character-dossier-mobility-${mode.id}`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>
        <label className="grid gap-1 text-[11px] text-white/42">
          可能活动地点（一行一个；概率隐藏，进入游戏后由系统机械抽签）
          <textarea
            value={scenarioActivityLocationsToText(activityLocations)}
            onChange={(event) =>
              updateCharacterProfile(profile.id, {
                activityLocations: scenarioActivityLocationsFromText(event.target.value),
              })
            }
            className="min-h-[62px] resize-y rounded-md border border-white/10 bg-black/24 px-2.5 py-2 text-[12px] leading-relaxed text-white outline-none placeholder:text-white/24 focus:border-border-gold/40"
            placeholder={"例如：自己的房间\n常去的工作地点\n附近的公共活动区"}
            data-testid="scenario-character-dossier-activity-locations"
          />
        </label>
        <div className="mt-2 flex flex-wrap gap-2">
          {activityLocations.length > 0 ? (
            activityLocations.map((location, index) => (
              <span
                key={`${location.sceneId || ""}:${location.locationKey || ""}:${index}`}
                className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] text-white/54"
              >
                {location.title || location.locationKey || location.sceneId || "地点"}
              </span>
            ))
          ) : (
            <span className="text-[11px] text-white/35">还没有登记可能活动地点。</span>
          )}
        </div>
      </div>
    </>
  );
});
