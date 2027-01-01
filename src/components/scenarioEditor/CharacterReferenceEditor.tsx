import React from "react";
import { Upload, RefreshCw, Sparkles, ImageIcon, X } from "lucide-react";
import { removeScenarioCharacterDesignReference, removeScenarioCharacterReference, updateScenarioCharacterReference } from "../../lib/creatorCharacterArt";
import { confirmCreatorCharacterDesign } from "../../lib/creatorCharacterApproval";
import { getCharacterReferenceDisplayImage } from "../../lib/characterDossiers";
import type { ScenarioCharacterProfile, ScenarioCharacterRosterEntry } from "../../types/game";
import type { ProfileEditorProps, EditorImagePreview } from "./profileEditorTypes";

type Entry = Pick<ScenarioCharacterRosterEntry, "id" | "name" | "role">;
type Props = ProfileEditorProps & {
  selectedReferenceId: string;
  uploadCharacterDesignReference: (entry: Entry, file: File | null | undefined) => void;
  uploadCharacterDesignSourceReferences: (entry: Entry, files: File[]) => void;
  handleGenerateCharacterDesign: (profile: ScenarioCharacterProfile) => void;
  setImagePreview: (value: EditorImagePreview) => void;
  researchesCharacter: (profile: ScenarioCharacterProfile) => boolean;
  creatorWebSearchEnabled: boolean;
  prompt: string;
  setCharacterReferencePromptByProfile: React.Dispatch<React.SetStateAction<Record<string, string>>>;
};

export const CharacterReferenceEditor = React.memo(function CharacterReferenceEditor({
  profile, updateCharacterProfile, characterVisualGeneration, selectedReferenceId,
  uploadCharacterDesignReference, uploadCharacterDesignSourceReferences, handleGenerateCharacterDesign,
  setImagePreview, researchesCharacter, creatorWebSearchEnabled, prompt, setCharacterReferencePromptByProfile,
}: Props) {
  const characterDesignResearchMode =
    profile.characterDesignResearchMode === "reference_and_design_notes"
      ? "reference_and_design_notes"
      : "reference_only";
  return (
    <div className="rounded-lg border border-white/10 bg-black/18 p-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[10px] font-semibold tracking-[0.16em] text-white/48">人设参考图</div>
          <div className="mt-1 text-[11px] text-white/34">
            每张参考图拥有独立立绘库；系统只读取当前选中的参考图。
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2.5 text-[11px] text-white/70 transition hover:border-border-gold/28 hover:text-border-gold">
            <Upload className="h-3.5 w-3.5" />
            上传参考图
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                void uploadCharacterDesignReference(profile, file);
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => void handleGenerateCharacterDesign(profile)}
            disabled={Boolean(characterVisualGeneration)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-gold/26 bg-border-gold/10 px-2.5 text-[11px] font-semibold text-border-gold transition hover:border-border-gold/46 disabled:opacity-45"
          >
            {characterVisualGeneration?.profileId === profile.id &&
            characterVisualGeneration.kind === "design" ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            生成参考图
          </button>
        </div>
      </div>
      <div className="mb-3 border-y border-sky-200/10 py-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold text-sky-100/70">生成人设用的设计参考图</div>
            <div className="mt-1 text-[10px] leading-4 text-white/34">
              最多 3 张，只交给本人物的人设生成；不会成为人设候选，也不会用于生成立绘。
            </div>
          </div>
          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 border border-sky-200/18 bg-sky-400/[0.06] px-2.5 text-[11px] text-sky-100/76 transition hover:border-sky-200/34">
            <ImageIcon className="h-3.5 w-3.5" />
            上传设计参考
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              data-testid="scenario-character-design-source-upload"
              onChange={(event) => {
                const files = Array.from<File>(event.currentTarget.files || []);
                event.currentTarget.value = "";
                void uploadCharacterDesignSourceReferences(profile, files);
              }}
            />
          </label>
        </div>
        {(profile.designReferenceImages || []).length > 0 && (
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1" data-testid="scenario-character-design-source-list">
            {(profile.designReferenceImages || []).map((reference) => (
              <div key={reference.id} className="relative h-20 w-14 shrink-0">
                <button
                  type="button"
                  onClick={() => setImagePreview({
                    src: reference.image,
                    title: `${profile.name || "角色"}的人物设计参考图`,
                    description: "只在 AI 生成人设时使用，不会进入立绘库。",
                  })}
                  className="h-20 w-14 overflow-hidden border border-sky-200/24 bg-black/25"
                  title="查看人物设计参考图"
                >
                  <img
                    src={reference.image}
                    alt={reference.note || "人物设计参考图"}
                    className="h-full w-full object-cover object-top"
                    draggable={false}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => updateCharacterProfile(
                    profile.id,
                    removeScenarioCharacterDesignReference(profile, reference.id),
                  )}
                  className="absolute -right-1 -top-1 bg-red-950/80 p-1 text-red-100/80 transition hover:bg-red-700/85"
                  title="删除这张人物设计参考图"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="mb-3 border-y border-white/8 py-2.5">
        <label className="flex cursor-pointer items-start gap-2 text-[11px] leading-5 text-white/58">
          <input
            type="checkbox"
            checked={researchesCharacter(profile)}
            onChange={(event) => updateCharacterProfile(profile.id, {
              characterDesignWebResearch: event.target.checked,
            })}
            disabled={!creatorWebSearchEnabled || Boolean(characterVisualGeneration)}
            className="mt-0.5 h-3.5 w-3.5 accent-amber-300"
            data-testid="scenario-character-web-research"
          />
          <span>生成前联网核对角色设定</span>
        </label>
        {researchesCharacter(profile) && (
          <div
            className="mt-2 grid grid-cols-2 border border-white/10 bg-black/20 p-0.5"
            data-testid="scenario-character-research-mode"
          >
            <button
              type="button"
              onClick={() => updateCharacterProfile(profile.id, {
                characterDesignResearchMode: "reference_only",
              })}
              disabled={Boolean(characterVisualGeneration)}
              className={`min-w-0 px-2.5 py-2 text-left transition disabled:opacity-40 ${
                characterDesignResearchMode === "reference_only"
                  ? "bg-border-gold/14 text-border-gold"
                  : "text-white/46 hover:bg-white/[0.04] hover:text-white/70"
              }`}
              data-testid="scenario-character-research-mode-reference-only"
            >
              <span className="block text-[11px] font-semibold">设定优先</span>
              <span className="mt-0.5 block text-[10px] leading-4 opacity-70">
                人物设定更符合，但画风可能偏移
              </span>
            </button>
            <button
              type="button"
              onClick={() => updateCharacterProfile(profile.id, {
                characterDesignResearchMode: "reference_and_design_notes",
              })}
              disabled={Boolean(characterVisualGeneration)}
              className={`min-w-0 px-2.5 py-2 text-left transition disabled:opacity-40 ${
                characterDesignResearchMode === "reference_and_design_notes"
                  ? "bg-border-gold/14 text-border-gold"
                  : "text-white/46 hover:bg-white/[0.04] hover:text-white/70"
              }`}
              data-testid="scenario-character-research-mode-design-notes"
            >
              <span className="block text-[11px] font-semibold">画风优先</span>
              <span className="mt-0.5 block text-[10px] leading-4 opacity-70">
                画风一致性更好，但人物设定可能偏移
              </span>
            </button>
          </div>
        )}
      </div>
      <textarea
        value={prompt}
        onChange={(event) =>
          setCharacterReferencePromptByProfile((current) => ({
            ...current,
            [profile.id]: event.target.value,
          }))
        }
        className="mb-3 min-h-[62px] w-full resize-y rounded-md border border-white/10 bg-black/24 px-2.5 py-2 text-[12px] leading-relaxed text-white outline-none placeholder:text-white/24 focus:border-border-gold/40"
        placeholder="可选：描述新参考图，比如更简约、更像实体小生物、服装/外壳细节、年龄感、发型等。"
        data-testid="scenario-character-reference-prompt"
      />
      {(profile.referenceImages || []).length > 0 ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {(profile.referenceImages || []).map((ref, refIndex) => {
            const selected = selectedReferenceId === ref.id;
            return (
              <div key={ref.id} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    updateCharacterProfile(
                      profile.id,
                    confirmCreatorCharacterDesign(profile, ref.id),
                    )
                  }
                  onDoubleClick={() => {
                    if (!ref.image && !ref.cutoutImage) return;
                    setImagePreview({
                      src: getCharacterReferenceDisplayImage(ref),
                      title: `${profile.name || "角色"}的人设参考图`,
                      description: ref.note,
                    });
                  }}
                  className={`h-24 w-16 overflow-hidden rounded-md border transition ${
                    selected
                      ? "border-border-gold/70 shadow-[0_0_18px_rgba(232,199,122,0.18)]"
                      : "border-white/10 opacity-75 hover:border-border-gold/36 hover:opacity-100"
                  }`}
                  title="单击选中；双击查看大图"
                  data-testid="scenario-character-reference"
                >
                  {getCharacterReferenceDisplayImage(ref) ? (
                    <img
                      src={getCharacterReferenceDisplayImage(ref)}
                      alt={ref.note || "参考图"}
                      className="h-full w-full object-cover object-top"
                      draggable={false}
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center bg-black/28 text-white/35">
                      <Upload className="h-4 w-4" />
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateCharacterProfile(
                      profile.id,
                      removeScenarioCharacterReference(profile, ref.id),
                    );
                  }}
                  className="absolute -right-1 -top-1 rounded bg-red-950/80 p-1 text-red-100/80 transition hover:bg-red-700/85"
                  title="删除参考图和它下面的立绘"
                >
                  <X className="h-3 w-3" />
                </button>
                <input
                  value={ref.note || ""}
                  onChange={(event) =>
                    updateCharacterProfile(
                      profile.id,
                      updateScenarioCharacterReference(profile, ref.id, (current) => ({
                        ...current,
                        note: event.target.value,
                      })),
                    )
                  }
                  className="mt-1 h-7 w-16 rounded border border-white/10 bg-black/24 px-1.5 text-[10px] text-white outline-none focus:border-border-gold/40"
                  placeholder={`参考${refIndex + 1}`}
                />
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-lg border border-white/10 bg-black/24 px-3 py-5 text-center text-[12px] text-white/40">
          还没有参考图。上传或生成一张后，立绘会挂在这张参考图下面。
        </div>
      )}
    </div>
  );
});
