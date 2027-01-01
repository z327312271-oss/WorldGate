import React from "react";
import { RefreshCw, Trash2, X, Sparkles } from "lucide-react";
import {
  countScenarioCharacterReferenceVariants, getScenarioCharacterPortraitActionGroups,
  type ScenarioCharacterPortraitActionGroup,
} from "../../lib/creatorCharacterArt";
import { confirmCreatorCharacterDesign } from "../../lib/creatorCharacterApproval";
import { getCharacterReferenceDisplayImage } from "../../lib/characterDossiers";
import { normalizeCharacterPortraitLibraryTarget, CHARACTER_PORTRAIT_LIBRARY_TARGET_OPTIONS } from "../../../shared/characterPortraitLibrary";
import type { Scenario, ScenarioCharacterProfile, ScenarioCharacterPortraitVariant } from "../../types/game";
import type { AnimationSource } from "../CharacterAnimationStudio";
import type { ProfileEditorProps, EditorImagePreview } from "./profileEditorTypes";

type SetByProfile<T> = React.Dispatch<React.SetStateAction<Record<string, T>>>;
type Props = ProfileEditorProps & {
  selectedReferenceId: string;
  selectedReferenceVariants: ScenarioCharacterPortraitVariant[];
  handleRegenerateCharacterPortraitStatePair: (profile: ScenarioCharacterProfile, id: string, group: ScenarioCharacterPortraitActionGroup) => void;
  removeCharacterPortraitActionGroup: (id: string, group: ScenarioCharacterPortraitActionGroup) => void;
  removeCharacterPortraitVariant: (id: string, variantId: string) => void;
  setImagePreview: (value: EditorImagePreview) => void;
  request: string;
  setPortraitVariantRequestByProfile: SetByProfile<string>;
  characterAnimations: Scenario["characterAnimations"];
  setAnimationSource: (source: AnimationSource) => void;
  count?: number;
  setPortraitVariantCountByProfile: SetByProfile<number>;
  creatorAnyAiBusy: boolean;
  handleGenerateCharacterPortraitLibrary: (profile: ScenarioCharacterProfile, referenceId: string) => void;
};

export const CharacterPortraitEditor = React.memo(function CharacterPortraitEditor({
  profile, updateCharacterProfile, characterVisualGeneration, selectedReferenceId, selectedReferenceVariants,
  handleRegenerateCharacterPortraitStatePair, removeCharacterPortraitActionGroup, removeCharacterPortraitVariant,
  setImagePreview, request, setPortraitVariantRequestByProfile, characterAnimations, setAnimationSource,
  count, setPortraitVariantCountByProfile, creatorAnyAiBusy,
  handleGenerateCharacterPortraitLibrary,
}: Props) {
  const selectedReferenceActionGroups = getScenarioCharacterPortraitActionGroups(
    selectedReferenceVariants,
  );
  const selectedReference = (profile.referenceImages || []).find(
    (reference) => reference.id === selectedReferenceId,
  );
  const isGeneratingForProfile = characterVisualGeneration?.profileId === profile.id;
  return (
    <div className="rounded-lg border border-white/10 bg-black/18 p-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[10px] font-semibold tracking-[0.16em] text-white/48">按人设图分类的立绘差分库</div>
          <div className="mt-1 text-[11px] text-white/34">
            当前人设图作为平静立绘；其余状态按每组两张查看和重做。
          </div>
        </div>
      </div>
      {(profile.referenceImages || []).length > 0 && (
        <div className="mb-3 flex gap-2 overflow-x-auto pb-1" data-testid="scenario-character-portrait-reference-tabs">
          {(profile.referenceImages || []).map((reference, referenceIndex) => {
            const selected = reference.id === selectedReferenceId;
            const variantCount = countScenarioCharacterReferenceVariants(profile, reference.id);
            return (
              <button
                key={reference.id}
                type="button"
                onClick={() => updateCharacterProfile(
                  profile.id,
                  confirmCreatorCharacterDesign(profile, reference.id),
                )}
                className={`flex w-28 shrink-0 items-center gap-2 border p-1.5 text-left transition ${
                  selected
                    ? "border-border-gold/55 bg-border-gold/[0.08]"
                    : "border-white/10 bg-white/[0.025] opacity-68 hover:border-white/22 hover:opacity-100"
                }`}
                data-testid="scenario-character-portrait-reference-tab"
              >
                <img
                  src={getCharacterReferenceDisplayImage(reference)}
                  alt={reference.note || `${profile.name || "人物"}人设 ${referenceIndex + 1}`}
                  className="h-10 w-8 shrink-0 object-cover object-top"
                  draggable={false}
                />
                <span className="min-w-0">
                  <span className="block truncate text-[10px] font-semibold text-white/68">
                    {reference.note?.trim() || `人设 ${referenceIndex + 1}`}
                  </span>
                  <span className={`mt-0.5 block text-[9px] ${selected ? "text-border-gold/72" : "text-white/32"}`}>
                    {variantCount} 张立绘
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      {selectedReferenceActionGroups.length > 0 ? (
        <div className="mb-3 space-y-4" data-testid="scenario-character-portrait-action-groups">
          {selectedReferenceActionGroups.map((actionGroup) => {
            const canRegenerate = Boolean(actionGroup.statePairId && actionGroup.variants.length >= 1 && actionGroup.variants.length <= 2);
            return (
            <section key={actionGroup.id} data-testid="scenario-character-portrait-action-group">
              <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/8 pb-1.5">
                <h5 className="min-w-0 break-words text-[11px] font-semibold leading-4 text-white/64">
                  {actionGroup.label}
                </h5>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="text-[10px] text-white/30">{actionGroup.variants.length} 张</span>
                  {canRegenerate && (
                    <button
                      type="button"
                      onClick={() => void handleRegenerateCharacterPortraitStatePair(profile, selectedReferenceId, actionGroup)}
                      disabled={Boolean(characterVisualGeneration)}
                      className="inline-flex h-6 items-center gap-1 border border-sky-200/18 px-1.5 text-[9px] text-sky-100/64 hover:border-sky-200/36 hover:text-sky-50 disabled:opacity-35"
                      title="直接根据当前人设重做这两张状态"
                      data-testid="scenario-character-redo-state-pair"
                    >
                      <RefreshCw className="h-3 w-3" />重做状态
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => removeCharacterPortraitActionGroup(profile.id, actionGroup)}
                    disabled={Boolean(characterVisualGeneration)}
                    className="inline-flex h-6 w-6 items-center justify-center border border-red-200/14 text-red-100/52 hover:border-red-200/34 hover:text-red-100 disabled:opacity-35"
                    title="删除整个状态组"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                {actionGroup.variants.map((variant) => (
                  <div
                    key={variant.id}
                    className="group relative min-w-0 border border-white/10 bg-white/[0.025] p-2"
                    data-testid="scenario-character-portrait-variant"
                  >
                    <button
                      type="button"
                      onClick={() => setImagePreview({
                        src: getCharacterReferenceDisplayImage(variant),
                        title: `${profile.name || "角色"}：${variant.label || variant.mood || "立绘"}`,
                        description: variant.note || variant.mood,
                      })}
                      className="block aspect-[3/4] w-full overflow-hidden bg-black/24"
                      title="查看大图"
                    >
                      <img
                        src={getCharacterReferenceDisplayImage(variant)}
                        alt={variant.label || "立绘"}
                        className="h-full w-full object-contain object-bottom"
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                      />
                    </button>
                    <div className="mt-1.5 flex items-start gap-1">
                      <span className={`shrink-0 border px-1 py-0.5 text-[8px] leading-none ${
                        variant.variantRole === "state"
                          ? "border-sky-300/24 text-sky-100/70"
                          : "border-white/12 text-white/42"
                      }`}>
                        {variant.variantRole === "state" ? "状态" : "旧差分"}
                      </span>
                      <span className="min-w-0 break-words text-[10px] font-semibold leading-4 text-white/70">
                        {variant.label || variant.mood || "未命名"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeCharacterPortraitVariant(profile.id, variant.id)}
                      className="absolute right-1 top-1 bg-red-950/75 p-1 text-red-100/80 opacity-0 transition hover:bg-red-700/85 group-hover:opacity-100"
                      title="删除这个差分"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
            );
          })}
        </div>
      ) : (
        <div className="mb-3 border border-white/10 bg-black/24 px-3 py-5 text-center text-[12px] text-white/40">
          当前人设图下还没有立绘差分。
        </div>
      )}
      <textarea
        value={request}
        onChange={(event) =>
          setPortraitVariantRequestByProfile((current) => ({
            ...current,
            [profile.id]: event.target.value,
          }))
        }
        className="min-h-[72px] w-full resize-y rounded-md border border-white/10 bg-black/24 px-2.5 py-2 text-[12px] leading-relaxed text-white outline-none placeholder:text-white/24"
        placeholder="可选：特别提醒 AI 想要或不要的动作、表情。留空时由 AI 根据人物设定安排。"
        data-testid="scenario-character-portrait-drafts"
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 text-[11px] text-white/42">
          {selectedReference
            ? "生成后会保存到当前选中参考图，不污染其他参考图。"
            : "先上传或生成一张当前人设参考图。"}
          {isGeneratingForProfile && characterVisualGeneration?.kind !== "design"
            ? ` ${characterVisualGeneration.completed || 0}/${characterVisualGeneration.total || 0}`
            : ""}
        </div>
         <div className="flex shrink-0 flex-wrap items-center gap-2">
           {selectedReference && (import.meta.env.DEV || characterAnimations?.some(b => b.characterId === profile.id)) && (
             <button type="button"
               onClick={() => setAnimationSource({
                 image: selectedReference.cutoutImage || selectedReference.image, name: profile.name,
                 characterId: profile.id, portraitId: selectedReference.id, portraitKind: "reference",
                 binding: characterAnimations?.find(b => b.characterId === profile.id && b.portraitId === selectedReference.id && b.portraitKind === "reference"),
               })}
               className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-gold/28 bg-border-gold/12 px-2.5 text-[11px] font-medium text-border-gold"
               data-testid="scenario-character-animation">
               <Sparkles className="h-3.5 w-3.5" />动态立绘
             </button>
           )}
           <label className="inline-flex h-8 items-center gap-1 border border-white/10 bg-white/[0.04] px-2 text-[10px] text-white/60">
             数量
             <select
               value={normalizeCharacterPortraitLibraryTarget(
                 count || profile.portraitVariantTargetCount,
               )}
               onChange={(event) => {
                 const nextCount = normalizeCharacterPortraitLibraryTarget(event.target.value);
                 setPortraitVariantCountByProfile((current) => ({ ...current, [profile.id]: nextCount }));
                 updateCharacterProfile(profile.id, { portraitVariantTargetCount: nextCount });
               }}
               disabled={creatorAnyAiBusy}
               className="h-5 bg-black/35 text-center text-[10px] text-white outline-none"
               aria-label={`${profile.name || "人物"}差分目标数量`}
             >
               {CHARACTER_PORTRAIT_LIBRARY_TARGET_OPTIONS.map((option) => (
                 <option key={option} value={option}>{option}</option>
               ))}
             </select>
           </label>
           <button
            type="button"
            onClick={() => {
              void handleGenerateCharacterPortraitLibrary(profile, selectedReferenceId);
            }}
            disabled={!selectedReference || Boolean(characterVisualGeneration)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-gold/28 bg-border-gold/12 px-2.5 text-[11px] font-medium text-border-gold transition hover:border-border-gold/55 disabled:cursor-not-allowed disabled:opacity-40"
            data-testid="scenario-character-generate-portrait-library"
          >
            {isGeneratingForProfile && characterVisualGeneration?.kind === "portrait-library" ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
             补齐到 {normalizeCharacterPortraitLibraryTarget(profile.portraitVariantTargetCount)} 张差分
          </button>
        </div>
      </div>
    </div>
  );
});
