import { type MouseEvent, type Dispatch, type SetStateAction } from "react";
import { generateCharacterDesignImage, generateCharacterPortraitVariants, persistClientImage, planCharacterPortraitVariants } from "../../lib/api";
import { playUiSound } from "../../lib/uiFeedback";
import { createWorldCharacterId, normalizeWorldCharacterHeightCm } from "../../lib/worldCharacters";
import { buildScenarioProfileFromCharacterDossier, getCharacterMobilityMode, getSelectedCharacterArtReference, normalizeCharacterArtProfile } from "../../lib/characterDossiers";
import { generateCharacterPortraitLibrary } from "../../services/characterPortraitLibraryService";
import { CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET, buildCharacterPortraitWorldContext, normalizeCharacterPortraitLibraryTarget } from "../../../shared/characterPortraitLibrary";
import type { ScenarioCharacterProfile, ScenarioCharacterPortraitVariant, WorldCharacterState, WorldExtensions, WorldCharacterArtReference } from "../../types/game";
import { GameScreenProps } from "./GameScreen.types";
import { PortraitLibraryDraft, getPortraitLibraryDraftText, parsePortraitLibraryDrafts, formatPortraitLibraryRequest, readImageFileAsDataUrl, getPortraitStageSettingsForCharacterFromRecord, characterProfileMatchKey, getCharacterProfileAliasKeys } from "./characterPortraits";

type Inputs = Pick<GameScreenProps, "updateWorldCharacterDossier" | "worldCharacters" | "updateWorldExtensions" | "activeWorldSaveId" | "currentScene" | "createCharacterActivityPlace" | "activeScenario" | "worldExtensions" | "settings" | "promoteWorldCharacter"> & {
  characterComposerTargetId: string | null;
  setSelectedCharacterDossierId: Dispatch<SetStateAction<string | null>>;
  setCharacterComposerTargetId: Dispatch<SetStateAction<string | null>>;
  setCharacterDossierStatus: Dispatch<SetStateAction<{
    characterId?: string;
    state: "idle" | "generating" | "error" | "done";
    message?: string;
  }>>;
  characterDossierStatus: {
    characterId?: string;
    state: "idle" | "generating" | "error" | "done";
    message?: string;
  };
  setWorldPanelOpen: Dispatch<SetStateAction<"inventory" | "quests" | "clues" | "characters" | null>>;
  setCharacterUploadedReferenceById: Dispatch<SetStateAction<Record<string, { name: string; dataUrl: string }>>>;
  portraitLibraryCountByCharacter: Record<string, number>;
  portraitLibraryDraftTextByCharacter: Record<string, string>;
  setPortraitLibraryDraftTextByCharacter: Dispatch<SetStateAction<Record<string, string>>>;
  characterReferencePromptById: Record<string, string>;
  characterUploadedReferenceById: Record<string, { name: string; dataUrl: string }>;
  setPromotionDraft: Dispatch<SetStateAction<{
    characterId: string;
    characterName: string;
    source: "presence" | "focus" | "world";
    text: string;
  } | null>>;
  promotionDraft: {
    characterId: string;
    characterName: string;
    source: "presence" | "focus" | "world";
    text: string;
  } | null;
};

export function useCharacterDossierActions({ updateWorldCharacterDossier, characterComposerTargetId, worldCharacters, setSelectedCharacterDossierId, setCharacterComposerTargetId, setCharacterDossierStatus, updateWorldExtensions, activeWorldSaveId, currentScene, characterDossierStatus, setWorldPanelOpen, createCharacterActivityPlace, setCharacterUploadedReferenceById, portraitLibraryCountByCharacter, portraitLibraryDraftTextByCharacter, activeScenario, worldExtensions, settings, setPortraitLibraryDraftTextByCharacter, characterReferencePromptById, characterUploadedReferenceById, setPromotionDraft, promotionDraft, promoteWorldCharacter }: Inputs) {
  const updateCharacterDossierField = (
    characterId: string,
    patch: Partial<WorldCharacterState>,
  ) => {
    updateWorldCharacterDossier(characterId, (current) => ({
      ...(current || {}),
      ...patch,
    }));
  };

  const updateCharacterSpeechExamples = (characterId: string, text: string) => {
    updateCharacterDossierField(characterId, {
      speechExamples: text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 12),
    });
  };

  const getCharacterComposerProfile = (
    character: WorldCharacterState | null | undefined,
  ): ScenarioCharacterProfile | null => {
    if (!character) return null;
    return {
      id: character.profileId || character.id,
      name: character.name,
      aliases: character.aliases,
      age: character.age,
      gender: character.gender,
      heightCm: normalizeWorldCharacterHeightCm(character.heightCm),
      identity: character.identity,
      role: character.role || character.identity,
      description: character.description || "",
      characterSetting: character.characterSetting,
      appearance: character.appearance,
      visualPrompt: character.visualPrompt || character.artProfile?.visualPrompt,
      personality: character.personality,
      speakingStyle: character.speakingStyle,
      speechExamples: character.speechExamples,
      currentStateLabel: character.currentStateLabel || undefined,
      dossierNotes: character.dossierNotes,
      appearanceRules: character.visualPrompt || character.artProfile?.visualPrompt,
      mobilityMode: character.mobilityMode,
      activityLocations: character.activityLocations,
      importance: character.importance,
    };
  };

  const saveComposedWorldCharacter = (profile: ScenarioCharacterProfile) => {
    const editingCharacter =
      characterComposerTargetId && characterComposerTargetId !== "__new__"
        ? worldCharacters[characterComposerTargetId]
        : undefined;
    const baseId = editingCharacter?.id || createWorldCharacterId(profile.name);
    const characterId =
      editingCharacter || !worldCharacters[baseId]
        ? baseId
        : `${baseId}_${Date.now().toString(36)}`;
    const now = Date.now();
    const mobilityMode = editingCharacter
      ? getCharacterMobilityMode(editingCharacter)
      : "fixed";

    updateWorldCharacterDossier(characterId, (current) => ({
      ...(current || {}),
      id: characterId,
      name: profile.name.trim(),
      profileId: current?.profileId || profile.id || characterId,
      aliases: profile.aliases,
      age: profile.age,
      gender: profile.gender,
      heightCm: normalizeWorldCharacterHeightCm(profile.heightCm, current?.heightCm),
      identity: profile.identity || profile.role,
      role: profile.role || profile.identity,
      personality: profile.personality,
      speakingStyle: profile.speakingStyle,
      speechExamples: (profile.speechExamples || []).slice(0, 12),
      appearance: profile.appearance,
      visualPrompt: profile.visualPrompt || profile.appearanceRules || profile.appearance,
      description: profile.description,
      characterSetting: profile.characterSetting,
      memory: current?.memory ?? "",
      dossierNotes: profile.dossierNotes,
      statusValues: profile.statusValues ?? current?.statusValues,
      currentSceneId: current?.currentSceneId ?? currentScene.id,
      currentLocationKey: current?.currentLocationKey ?? currentScene.locationKey,
      presence: current?.presence || "present",
      homeSceneId: current?.homeSceneId ?? currentScene.id,
      homeLocationKey: current?.homeLocationKey ?? currentScene.locationKey,
      activityLocations: current?.activityLocations || [],
      mobilityMode,
      autoMove: mobilityMode === "mobile",
      companion: mobilityMode === "following",
      appearanceFrequency: current?.appearanceFrequency || "occasional",
      importance: current?.importance || "promoted",
      promoted: current?.promoted ?? true,
      source: current?.source || "manual",
      artProfile:
        current?.artProfile ||
        normalizeCharacterArtProfile({
          visualPrompt: profile.visualPrompt || profile.appearanceRules || profile.appearance,
          references: [],
          updatedAt: now,
        }),
      updatedAt: now,
    }));
    setSelectedCharacterDossierId(characterId);
    setCharacterComposerTargetId(null);
    setCharacterDossierStatus({
      characterId,
      state: "done",
      message: editingCharacter
        ? "人物设定已更新；原有位置、参考图和立绘均已保留。"
        : "新人物已加入当前存档。接下来可以制作参考图、立绘和活动地点。",
    });
    playUiSound("confirm");
  };

  const updateWorldCharacterArtStyle = (patch: Partial<NonNullable<WorldExtensions["characterArtStyle"]>>) => {
    updateWorldExtensions((current) => ({
      ...current,
      characterArtStyle: {
        ...(current.characterArtStyle || {}),
        ...patch,
        updatedAt: Date.now(),
      },
    }));
  };

  const handleWorldArtStyleReferenceUpload = async (file: File | null | undefined) => {
    if (!file) return;
    setCharacterDossierStatus({
      state: "generating",
      message: "正在保存世界人物画风参考图...",
    });
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      const url = await persistClientImage(dataUrl, "world_character_style_reference", {
        saveId: activeWorldSaveId || "local",
        source: "world_character_art_style",
      });
      updateWorldExtensions((current) => ({
        ...current,
        characterArtStyle: {
          ...(current.characterArtStyle || {}),
          referenceImages: [
            {
              id: `world_style_ref_${Date.now()}`,
              image: url,
              note: file.name.replace(/\.[^.]+$/, "").slice(0, 40) || "世界画风参考",
              usage: "style" as const,
            },
            ...(current.characterArtStyle?.referenceImages || []),
          ].slice(0, 6),
          updatedAt: Date.now(),
        },
      }));
      setCharacterDossierStatus({
        state: "done",
        message: "已保存世界人物画风参考图。",
      });
      playUiSound("confirm");
    } catch (error) {
      setCharacterDossierStatus({
        state: "error",
        message: (error as Error).message || "保存世界画风参考图失败。",
      });
      playUiSound("error");
    }
  };

  const updateCharacterArtProfile = (
    characterId: string,
    updater: (profile: NonNullable<WorldCharacterState["artProfile"]>) => WorldCharacterState["artProfile"],
  ) => {
    updateWorldCharacterDossier(characterId, (current) => {
      const profile = normalizeCharacterArtProfile(current?.artProfile) || {
        references: [],
      };
      return {
        artProfile: updater(profile),
      };
    });
  };

  const selectCharacterReference = (characterId: string, referenceId: string) => {
    updateCharacterArtProfile(characterId, (profile) => ({
      ...profile,
      selectedReferenceId: referenceId,
      updatedAt: Date.now(),
    }));
  };

  const saveCharacterReference = (
    characterId: string,
    reference: WorldCharacterArtReference,
    options: { select?: boolean } = {},
  ) => {
    updateCharacterArtProfile(characterId, (profile) => {
      const references = [...(profile.references || [])];
      const index = references.findIndex((item) => item.id === reference.id);
      if (index >= 0) references[index] = { ...references[index], ...reference };
      else references.unshift(reference);
      return {
        ...profile,
        references: references.slice(0, 8),
        selectedReferenceId: options.select === false ? profile.selectedReferenceId : reference.id,
        updatedAt: Date.now(),
      };
    });
  };

  const savePortraitVariantsToCharacterReference = (
    characterId: string,
    referenceId: string,
    variants: ScenarioCharacterPortraitVariant[],
    options: { resetGeneratedLibraries?: boolean } = {},
  ) => {
    if (!variants.length) return;
    updateCharacterArtProfile(characterId, (profile) => {
      const references = [...(profile.references || [])];
      const index = references.findIndex((item) => item.id === referenceId);
      if (index < 0) return profile;
      const reference = references[index];
      const existingVariants = options.resetGeneratedLibraries
        ? (reference.portraitVariants || []).filter((variant) => !variant.portraitLibraryId)
        : (reference.portraitVariants || []);
      const seen = new Set<string>();
      const portraitVariants = [
        ...variants,
        ...existingVariants,
      ]
        .filter((variant) => {
          const key = variant.id || variant.image;
          if (!key || seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .slice(0, CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET);
      references[index] = {
        ...reference,
        portraitVariants,
      };
      return {
        ...profile,
        references,
        selectedReferenceId: profile.selectedReferenceId || referenceId,
        updatedAt: Date.now(),
      };
    });
  };

  const setCharacterMobilityMode = (
    characterId: string,
    mobilityMode: NonNullable<WorldCharacterState["mobilityMode"]>,
  ) => {
    updateWorldCharacterDossier(characterId, (current) => {
      const isFollowing = mobilityMode === "following";
      return {
        ...(current || {}),
        mobilityMode,
        companion: isFollowing,
        autoMove: mobilityMode === "mobile",
        presence: isFollowing ? "present" : mobilityMode === "fixed" ? current?.presence || "nearby" : current?.presence,
        currentSceneId: isFollowing ? currentScene.id : current?.currentSceneId,
        currentLocationKey: isFollowing ? currentScene.locationKey : current?.currentLocationKey,
      };
    });
  };

  const requestCharacterActivityPlace = async (
    character: WorldCharacterState,
    instruction = "",
  ) => {
    if (characterDossierStatus.state === "generating") return;
    setWorldPanelOpen(null);
    setCharacterDossierStatus({
      characterId: character.id,
      state: "generating",
      message: "正在生成这个人物的真实活动场所...",
    });
    try {
      const result = await createCharacterActivityPlace(character.id, instruction);
      if (!result?.scene) {
        setCharacterDossierStatus({
          characterId: character.id,
          state: "error",
          message: "专属活动地点生成失败，可以从人物档案里重试。",
        });
        return;
      }
      setCharacterDossierStatus({
        characterId: character.id,
        state: result.statePackageReady ? "done" : "error",
        message: result.statePackageReady
          ? `已生成专属重互动地点：${result.scene.title || result.scene.locationKey}`
          : `地点“${result.scene.title || result.scene.locationKey}”已建立，但重互动画面生成失败，可以进入后重试。`,
      });
      playUiSound(result.statePackageReady ? "confirm" : "error");
    } catch (error) {
      setCharacterDossierStatus({
        characterId: character.id,
        state: "error",
        message: (error as Error).message || "专属活动地点生成失败，可以从人物档案里重试。",
      });
      playUiSound("error");
    }
  };

  const handleCharacterReferenceUpload = async (
    character: WorldCharacterState,
    file: File | null | undefined,
  ) => {
    if (!file) return;
    setCharacterDossierStatus({
      characterId: character.id,
      state: "generating",
      message: "正在保存本地参考图...",
    });
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      const url = await persistClientImage(dataUrl, `character_reference_${character.id}`, {
        characterId: character.id,
        characterName: character.name,
      });
      setCharacterUploadedReferenceById((current) => ({
        ...current,
        [character.id]: { name: file.name, dataUrl: url },
      }));
      saveCharacterReference(character.id, {
        id: `ref_upload_${character.id}_${Date.now()}`,
        label: file.name.replace(/\.[^.]+$/, "").slice(0, 40) || "上传参考图",
        image: url,
        note: "玩家上传的人设参考图",
        createdAt: Date.now(),
        portraitVariants: [],
      });
      setCharacterDossierStatus({
        characterId: character.id,
        state: "done",
        message: "已保存为当前人物参考图。",
      });
      playUiSound("confirm");
    } catch (error) {
      setCharacterDossierStatus({
        characterId: character.id,
        state: "error",
        message: (error as Error).message || "保存参考图失败。",
      });
      playUiSound("error");
    }
  };

  const generateDossierPortraitVariants = async (character: WorldCharacterState) => {
    const selectedReference = getSelectedCharacterArtReference(character);
    if (!selectedReference?.id) {
      setCharacterDossierStatus({
        characterId: character.id,
        state: "error",
        message: "生成立绘前，需要先有一张当前人设参考图。",
      });
      playUiSound("error");
      return;
    }
    if (characterDossierStatus.state === "generating") return;
    const characterKey = character.id;
    const count = normalizeCharacterPortraitLibraryTarget(
      portraitLibraryCountByCharacter[characterKey],
    );
    const draftText =
      portraitLibraryDraftTextByCharacter[characterKey] || getPortraitLibraryDraftText(count);
    const drafts = parsePortraitLibraryDrafts(draftText, count).slice(0, count);
    const profile = buildScenarioProfileFromCharacterDossier({
      character,
      baseProfile: (activeScenario.characterProfiles || []).find(
        (item) => item.id === character.profileId || item.id === character.id || item.name === character.name,
      ),
      worldExtensions,
    });
    setCharacterDossierStatus({
      characterId: character.id,
      state: "generating",
      message: `正在生成 0/${drafts.length} 张立绘差分...`,
    });
    try {
      const stageSettings = getPortraitStageSettingsForCharacterFromRecord(
        worldExtensions.portraitStageSettingsByCharacterKey,
        character,
      );
      const generated: ScenarioCharacterPortraitVariant[] = [];
      let completed = 0;
      let nextIndex = 0;
      const failedMessages: string[] = [];
      const generateOne = async (draft: PortraitLibraryDraft, index: number) => {
        const result = await generateCharacterPortraitVariants({
          settings,
          characterProfile: profile,
          referenceImageId: selectedReference.id,
          stageHeightCm: stageSettings.heightCm,
          variantCount: 1,
          variantRequest: formatPortraitLibraryRequest([draft]),
        });
        const variant = result.variants.find((item) => Boolean(item.image));
        if (!variant) throw new Error(`${draft.label || `第 ${index + 1} 张`}没有返回可用图片。`);
        generated.push({
          ...variant,
          id: variant.id || `dossier_portrait_${character.id}_${Date.now()}_${index}`,
          label: variant.label || draft.label,
          mood: variant.mood || draft.mood || draft.label,
          image: variant.image || variant.cutoutImage,
          sourceReferenceImageId: selectedReference.id,
          note: variant.note || draft.note,
          createdAt: variant.createdAt || Date.now(),
        });
        completed += 1;
        savePortraitVariantsToCharacterReference(character.id, selectedReference.id, generated);
        setCharacterDossierStatus({
          characterId: character.id,
          state: "generating",
          message: `已保存 ${completed}/${drafts.length} 张立绘差分。`,
        });
      };
      await Promise.all(
        Array.from({ length: Math.min(2, drafts.length) }, async () => {
          while (nextIndex < drafts.length) {
            const index = nextIndex;
            nextIndex += 1;
            const draft = drafts[index];
            try {
              await generateOne(draft, index);
            } catch (error) {
              failedMessages.push(`${draft.label || `第 ${index + 1} 张`}：${(error as Error).message}`);
            }
          }
        }),
      );
      if (!generated.length) throw new Error(failedMessages[0] || "立绘生成失败。");
      setCharacterDossierStatus({
        characterId: character.id,
        state: failedMessages.length ? "error" : "done",
        message: failedMessages.length
          ? `已保存 ${generated.length}/${drafts.length} 张；失败 ${failedMessages.length} 张。`
          : `已生成并保存 ${generated.length} 张立绘差分。`,
      });
      playUiSound("confirm");
    } catch (error) {
      setCharacterDossierStatus({
        characterId: character.id,
        state: "error",
        message: (error as Error).message || "生成立绘差分失败。",
      });
      playUiSound("error");
    }
  };

  const planDossierPortraitVariants = async (character: WorldCharacterState) => {
    const selectedReference = getSelectedCharacterArtReference(character);
    if (!selectedReference?.id) {
      setCharacterDossierStatus({
        characterId: character.id,
        state: "error",
        message: "推荐差分前，需要先有一张当前人设参考图。",
      });
      playUiSound("error");
      return;
    }
    const characterKey = character.id;
    const count = normalizeCharacterPortraitLibraryTarget(
      portraitLibraryCountByCharacter[characterKey],
    );
    const currentDraftText =
      portraitLibraryDraftTextByCharacter[characterKey] || getPortraitLibraryDraftText(count);
    const profile = buildScenarioProfileFromCharacterDossier({
      character,
      baseProfile: (activeScenario.characterProfiles || []).find(
        (item) => item.id === character.profileId || item.id === character.id || item.name === character.name,
      ),
      worldExtensions,
    });
    setCharacterDossierStatus({
      characterId: character.id,
      state: "generating",
      message: "正在根据人物档案推荐差分...",
    });
    try {
      const stageSettings = getPortraitStageSettingsForCharacterFromRecord(
        worldExtensions.portraitStageSettingsByCharacterKey,
        character,
      );
      const result = await planCharacterPortraitVariants({
        settings,
        characterProfile: profile,
        referenceImageId: selectedReference.id,
        stageHeightCm: stageSettings.heightCm,
        variantCount: count,
        variantRequest: currentDraftText,
      });
      setPortraitLibraryDraftTextByCharacter((current) => ({
        ...current,
        [character.id]: formatPortraitLibraryRequest(result.variants.slice(0, count)),
      }));
      setCharacterDossierStatus({
        characterId: character.id,
        state: "done",
        message: `已推荐 ${result.variants.length} 个差分想法。`,
      });
      playUiSound("confirm");
    } catch (error) {
      setCharacterDossierStatus({
        characterId: character.id,
        state: "error",
        message: (error as Error).message || "AI 推荐差分失败。",
      });
      playUiSound("error");
    }
  };

  const generateDossierPortraitLibrary = async (character: WorldCharacterState) => {
    const selectedReference = getSelectedCharacterArtReference(character);
    if (!selectedReference?.id) {
      setCharacterDossierStatus({
        characterId: character.id,
        state: "error",
        message: "一键生成差分前，需要先有一张当前人设参考图。",
      });
      playUiSound("error");
      return;
    }
    if (characterDossierStatus.state === "generating") return;
    const profile = buildScenarioProfileFromCharacterDossier({
      character,
      baseProfile: (activeScenario.characterProfiles || []).find(
        (item) => item.id === character.profileId || item.id === character.id || item.name === character.name,
      ),
      worldExtensions,
    });
    const stageSettings = getPortraitStageSettingsForCharacterFromRecord(
      worldExtensions.portraitStageSettingsByCharacterKey,
      character,
    );
    const targetCount = normalizeCharacterPortraitLibraryTarget(
      portraitLibraryCountByCharacter[character.id] || profile.portraitVariantTargetCount,
    );
    setCharacterDossierStatus({
      characterId: character.id,
      state: "generating",
        message: `正在规划基础表情和 ${targetCount - 4} 张动作相关立绘...`,
    });
    try {
      const result = await generateCharacterPortraitLibrary({
        settings,
        characterProfile: profile,
        reference: selectedReference,
        targetCount,
        stageHeightCm: stageSettings.heightCm,
        instruction: portraitLibraryDraftTextByCharacter[character.id]?.trim(),
        worldContext: buildCharacterPortraitWorldContext(activeScenario),
        onProgress: (progress) => {
          setCharacterDossierStatus({
            characterId: character.id,
            state: "generating",
            message: `${progress.message}（图片任务 ${progress.completedCalls}/${progress.totalCalls}）`,
          });
        },
        onVariants: (nextVariants, options) => {
          savePortraitVariantsToCharacterReference(
            character.id,
            selectedReference.id,
            nextVariants,
            { resetGeneratedLibraries: options.resetGeneratedLibrary },
          );
        },
      });
      setCharacterDossierStatus({
        characterId: character.id,
        state: result.failures.length ? "error" : "done",
        message: result.failures.length
          ? `已保存 ${result.variants.length}/${result.targetCount} 张立绘；${result.failures.join("；")}`
          : `已保存基础人设的4张表情，以及动作母图和对应表情，共${result.targetCount}张立绘。`,
      });
      playUiSound(result.failures.length ? "error" : "confirm");
    } catch (error) {
      setCharacterDossierStatus({
        characterId: character.id,
        state: "error",
        message: (error as Error).message || "一键人物差分生成失败。",
      });
      playUiSound("error");
    }
  };

  const generateCharacterReferenceFromDossier = async (character: WorldCharacterState, propagateError = false) => {
    if (characterDossierStatus.state === "generating") {
      if (propagateError) throw new Error("人物外观正在生成，请稍候。");
      return;
    }
    const request = characterReferencePromptById[character.id]?.trim() || "";
    const uploaded = characterUploadedReferenceById[character.id]?.dataUrl || "";
    const baseProfile = (activeScenario.characterProfiles || []).find((profile) => {
      const keys = [profile.id, profile.name, ...getCharacterProfileAliasKeys(profile)]
        .map((value) => characterProfileMatchKey(value))
        .filter(Boolean);
      const idKey = characterProfileMatchKey(character.id);
      const nameKey = characterProfileMatchKey(character.name);
      return keys.some((key) => key === idKey || key === nameKey);
    });
    const characterProfile = buildScenarioProfileFromCharacterDossier({
      character: {
        ...character,
        visualPrompt: [character.visualPrompt, request, uploaded ? "参考玩家上传图保持人物身份。" : ""]
          .filter(Boolean)
          .join("\n"),
        artProfile: normalizeCharacterArtProfile({
          ...(character.artProfile || {}),
          references: [
            ...(uploaded
              ? [
                  {
                    id: `ref_upload_context_${character.id}`,
                    label: "上传参考",
                    image: uploaded,
                    note: "本次生成参考",
                  },
                ]
              : []),
            ...(character.artProfile?.references || []),
          ],
        }),
      },
      baseProfile,
      worldExtensions,
    });
    setCharacterDossierStatus({
      characterId: character.id,
      state: "generating",
      message: "正在生成新的人设参考图...",
    });
    try {
      const result = await generateCharacterDesignImage({
        settings,
        activeScenario,
        characterProfile,
      });
      const reference = result.referenceImage;
      saveCharacterReference(character.id, {
        id: reference.id || `ref_generated_${character.id}_${Date.now()}`,
        label: request.slice(0, 28) || "生成参考图",
        image: reference.image || reference.cutoutImage,
        cutoutImage: reference.cutoutImage,
        cutoutMeta: reference.cutoutMeta,
        note: reference.note || request || "AI 生成人设参考图",
        prompt: reference.prompt || request,
        createdAt: reference.createdAt || Date.now(),
        portraitVariants: [],
      });
      setCharacterDossierStatus({
        characterId: character.id,
        state: "done",
        message: "已生成并选中新的参考图。",
      });
      playUiSound("confirm");
      return reference;
    } catch (error) {
      setCharacterDossierStatus({
        characterId: character.id,
        state: "error",
        message: (error as Error).message || "生成参考图失败。",
      });
      playUiSound("error");
      if (propagateError) throw error;
    }
  };

  const requestFocusCharacterPromotion = (
    characterId: string,
    characterName: string,
    event?: MouseEvent<HTMLButtonElement>,
  ) => {
    event?.stopPropagation();
    setPromotionDraft({
      characterId,
      characterName,
      source: "focus",
      text: "",
    });
  };

  const confirmCharacterPromotion = () => {
    if (!promotionDraft) return;
    const sourceLabel =
      promotionDraft.source === "focus"
        ? "互动层"
        : promotionDraft.source === "world"
          ? "人物记录"
          : "当前在场栏";
    const playerNote = promotionDraft.text.trim();
    const reason = [
      `玩家从${sourceLabel}把${promotionDraft.characterName}升格为长期人物。`,
      playerNote ? `玩家补充：${playerNote}` : "",
    ]
      .filter(Boolean)
      .join(" ");
    const promoted = promoteWorldCharacter(promotionDraft.characterId, {
      sceneId: currentScene.id,
      locationKey: currentScene.locationKey,
      reason,
    });
    if (promoted) {
      setPromotionDraft(null);
    }
  };

  return { updateCharacterDossierField, updateCharacterSpeechExamples, getCharacterComposerProfile, saveComposedWorldCharacter, updateWorldCharacterArtStyle, handleWorldArtStyleReferenceUpload, selectCharacterReference, setCharacterMobilityMode, requestCharacterActivityPlace, handleCharacterReferenceUpload, generateDossierPortraitLibrary, generateCharacterReferenceFromDossier, requestFocusCharacterPromotion, confirmCharacterPromotion };
}
