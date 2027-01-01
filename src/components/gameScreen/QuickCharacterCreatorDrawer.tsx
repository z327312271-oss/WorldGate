import { ResidentPlanner } from "../CreationReviews";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, Layers, Pencil, RefreshCw, Sparkles, Trash2, UserPlus, X } from "lucide-react";
import type { GameSettings } from "../../config/defaultSettings";
import type {
  CharacterRoutineGravityRule,
  CharacterRoutineProfile,
  Scenario,
  ScenarioCharacterProfile,
  SceneSnapshot,
  WorldCharacterArtReference,
  WorldCharacterState,
  WorldExtensions,
} from "../../types/game";
import { extraPortraitCount, quickCharacterProfileIndex } from "../../lib/quickCharacterProfiles";
import type { ReusableCharacterProfileEntry } from "./GameScreen.types";
import {
  generateCharacterDesignImage,
  generateCharacterDossier,
  persistClientImage,
} from "../../lib/api";
import { formatMinuteOfDay } from "../../lib/characterMovement";
import {
  buildScenarioProfileFromCharacterDossier,
  composeCharacterAppearanceText,
  composeCharacterSettingText,
  getCharacterAvatarImage,
  getCharacterReferenceDisplayImage,
  normalizeCharacterArtProfile,
} from "../../lib/characterDossiers";
import {
  createWorldCharacterId,
  getSelectedScenarioCharacterReference,
  isFollowingPlayer,
  normalizeWorldCharacterHeightCm,
  scenarioCharacterProfileToWorldCharacter,
  scenarioProfileArtReferences,
} from "../../lib/worldCharacters";
import { readImageFileAsDataUrl } from "./characterPortraits";

interface QuickCharacterCreatorDrawerProps {
  open: boolean;
  editingCharacter?: WorldCharacterState | null;
  scenario: Scenario;
  settings: GameSettings;
  currentScene: SceneSnapshot;
  scenesById?: Record<string, SceneSnapshot>;
  worldCharacters: Record<string, WorldCharacterState>;
  worldExtensions: WorldExtensions;
  reusableCharacterProfiles?: ReusableCharacterProfileEntry[];
  canSyncToWorld?: boolean;
  onClose: () => void;
  onSaveCharacter: (
    characterId: string,
    nextState: Partial<WorldCharacterState>,
    options: {
      isNew: boolean;
      syncToWorld: boolean;
      followImmediately: boolean;
      keepOpen?: boolean;
    },
  ) => void;
  onPlaceInPanorama?: (characterId: string, sceneId: string) => Promise<unknown>;
  onRemoveFromScene?: (characterId: string) => void;
}

export function QuickCharacterCreatorDrawer({
  open,
  editingCharacter = null,
  scenario,
  settings,
  currentScene,
  scenesById = {},
  worldCharacters,
  worldExtensions,
  reusableCharacterProfiles = [],
  canSyncToWorld = false,
  onClose,
  onSaveCharacter,
  onPlaceInPanorama,
  onRemoveFromScene,
}: QuickCharacterCreatorDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const savedDraftCharIdRef = useRef<string | null>(null);
  const plan = useContext(ResidentPlanner);
  const isEditing = Boolean(editingCharacter);
  const [idea, setIdea] = useState("");
  const [name, setName] = useState("");
  const [heightCm, setHeightCm] = useState("165");
  const [appearance, setAppearance] = useState("");
  const [characterSetting, setCharacterSetting] = useState("");
  const [uploadedPreview, setUploadedPreview] = useState<{ name: string; url: string; id: string; createdAt: number } | null>(null);
  const [generatedRef, setGeneratedRef] = useState<WorldCharacterArtReference | null>(null);
  const [followImmediately, setFollowImmediately] = useState(false);
  const [syncToWorld, setSyncToWorld] = useState(true);
  const [allowAutoMove, setAllowAutoMove] = useState(true);
  const [visitTendency, setVisitTendency] = useState<"homebody" | "balanced" | "social">("balanced");
  const [activeStartHour, setActiveStartHour] = useState(6);
  const [activeEndHour, setActiveEndHour] = useState(23);
  const [routineRules, setRoutineRules] = useState<CharacterRoutineGravityRule[]>([]);
  const [reusedSource, setReusedSource] = useState<ReusableCharacterProfileEntry | null>(null);
  const [reusedArtReferences, setReusedArtReferences] = useState<WorldCharacterArtReference[]>([]);
  const [busyMode, setBusyMode] = useState<"idle" | "dossier" | "portrait" | "upload" | "panorama">("idle");
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const reuseOptions = useMemo(() => reusableCharacterProfiles.map(entry => {
    const key = `${entry.scenarioId}:${entry.profile.id || entry.profile.name}`;
    const references = scenarioProfileArtReferences(entry.profile, 0);
    return { key, name: entry.profile.name, title: entry.scenarioTitle, count: extraPortraitCount(references) };
  }), [reusableCharacterProfiles]);

  const existingScenarioProfile = useMemo(() => {
    if (!editingCharacter) return undefined;
    const profiles = scenario.characterProfiles || [];
    return profiles[quickCharacterProfileIndex(profiles, editingCharacter)];
  }, [editingCharacter, scenario.characterProfiles]);

  const existingPortraitUrl = useMemo(() => {
    if (!editingCharacter) return "";
    const direct = getCharacterAvatarImage(editingCharacter);
    if (direct) return direct;
    const ref = getSelectedScenarioCharacterReference(existingScenarioProfile, editingCharacter);
    return getCharacterReferenceDisplayImage(ref) || "";
  }, [editingCharacter, existingScenarioProfile]);

  useEffect(() => {
    if (!open) return;
    savedDraftCharIdRef.current = editingCharacter?.id || null;
    if (editingCharacter) {
      setIdea("");
      setName(editingCharacter.name || existingScenarioProfile?.name || "");
      setHeightCm(
        String(
          normalizeWorldCharacterHeightCm(
            editingCharacter.heightCm ?? existingScenarioProfile?.heightCm,
            165,
          ),
        ),
      );
      setAppearance(composeCharacterAppearanceText(editingCharacter, existingScenarioProfile));
      setCharacterSetting(composeCharacterSettingText(editingCharacter, existingScenarioProfile));
      setUploadedPreview(null);
      setGeneratedRef(null);
      setFollowImmediately(isFollowingPlayer(editingCharacter));
      setSyncToWorld(false);
      const rp = editingCharacter.routineProfile || existingScenarioProfile?.routineProfile;
      setAllowAutoMove(editingCharacter.mobilityMode !== "fixed" && editingCharacter.autoMove !== false);
      setVisitTendency(rp?.visitTendency || "balanced");
      setActiveStartHour(Math.floor(((rp?.activeStartMinute ?? 360) % 1440) / 60));
      setActiveEndHour(Math.floor(((rp?.activeEndMinute ?? 1380) % 1440) / 60));
      setRoutineRules(Array.isArray(rp?.rules) ? rp.rules : []);
      setReusedSource(null);
      setReusedArtReferences([]);
      setStatusMessage("");
      setErrorMessage("");
    } else {
      setIdea("");
      setName("");
      setHeightCm("");
      setAppearance("");
      setCharacterSetting("");
      setUploadedPreview(null);
      setGeneratedRef(null);
      setFollowImmediately(false);
      setAllowAutoMove(true);
      setVisitTendency("balanced");
      setActiveStartHour(6);
      setActiveEndHour(23);
      setRoutineRules([]);
      setReusedSource(null);
      setReusedArtReferences([]);
      setSyncToWorld(false);
      setStatusMessage("");
      setErrorMessage("");
    }
  }, [open, editingCharacter?.id, canSyncToWorld]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && busyMode === "idle") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busyMode, onClose, open]);

  if (!open) return null;

  const isBusy = busyMode !== "idle";
  const reusedSelectedRef = reusedSource
    ? getSelectedScenarioCharacterReference(reusedSource.profile, {
        artProfile: {
          selectedReferenceId: reusedSource.profile.artProfile?.selectedReferenceId,
          confirmedReference: reusedSource.profile.artProfile?.confirmedReference,
          references: reusedArtReferences,
        },
      })
    : null;
  const reusedPortraitUrl =
    reusedSelectedRef?.cutoutImage || reusedSelectedRef?.image || "";
  const displayPortraitUrl =
    generatedRef?.cutoutImage ||
    generatedRef?.image ||
    uploadedPreview?.url ||
    reusedPortraitUrl ||
    existingPortraitUrl ||
    "";

  const handleApplyReusedProfile = (selectedKey: string) => {
    if (!selectedKey) {
      setReusedSource(null);
      setReusedArtReferences([]);
      setName("");
      setHeightCm("");
      setAppearance("");
      setCharacterSetting("");
      setStatusMessage("");
      return;
    }
    const found = reusableCharacterProfiles.find(
      (item) => `${item.scenarioId}:${item.profile.id || item.profile.name}` === selectedKey,
    );
    if (!found) return;
    const { profile } = found;
    const hydrated = scenarioCharacterProfileToWorldCharacter(profile, {
      sceneId: currentScene.id,
      locationKey: currentScene.locationKey,
      presence: "present",
      mobilityMode: "mobile",
    });
    const refs = hydrated?.artProfile?.references || [];
    setReusedSource(found);
    setReusedArtReferences(refs);
    setName(profile.name || "");
    setHeightCm(String(normalizeWorldCharacterHeightCm(profile.heightCm, 165)));
    setAppearance(composeCharacterAppearanceText(hydrated || undefined, profile));
    setCharacterSetting(composeCharacterSettingText(hydrated || undefined, profile));
    setUploadedPreview(null);
    setGeneratedRef(null);
    setStatusMessage(
      `已从「${found.scenarioTitle}」载入 ${profile.name}${refs.length ? "，将复用选中的主立绘及其表情差分" : "，未找到可用立绘"}。`,
    );
    setErrorMessage("");
  };

  const handleUploadFile = async (file: File | null | undefined) => {
    if (!file || isBusy) return;
    setBusyMode("upload");
    setErrorMessage("");
    setStatusMessage("正在保存参考图…");
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      const savedUrl = await persistClientImage(dataUrl, `quick_char_ref_${Date.now()}`, {
        source: "quick_character_creator",
      });
      setUploadedPreview({
        id: `quick_upload_${crypto.randomUUID()}`,
        createdAt: Date.now(),
        name: file.name.replace(/\.[^.]+$/, "").slice(0, 32) || "上传参考图",
        url: savedUrl,
      });
      setStatusMessage(isEditing ? "已载入参考图，可直接保存或作为重画立绘参考。" : "已载入主立绘，可在确认时选择重画。");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "读取图片失败，请重试。");
      setStatusMessage("");
    } finally {
      setBusyMode("idle");
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleGenerateDossier = async () => {
    if (isBusy) return;
    const promptText =
      idea.trim() ||
      [name.trim(), appearance.trim(), characterSetting.trim().slice(0, 260)].filter(Boolean).join("，");
    if (!promptText) {
      setErrorMessage("先写一句人物想法，或填个名字再生成。");
      return;
    }
    setBusyMode("dossier");
    setErrorMessage("");
    setStatusMessage(isEditing ? "正在按你的意见整理人物设定…" : "正在整理人物设定…");
    try {
      const currentDraft: ScenarioCharacterProfile = {
        id: editingCharacter?.profileId || editingCharacter?.id || `quick_char_${Date.now()}`,
        name: name.trim(),
        heightCm: normalizeWorldCharacterHeightCm(Number(heightCm) || 165),
        description: characterSetting.trim() || idea.trim(),
        characterSetting: characterSetting.trim() || undefined,
        appearance: appearance.trim(),
        visualPrompt: appearance.trim(),
      };
      const result = await generateCharacterDossier({
        settings,
        activeScenario: scenario,
        request: isEditing
          ? `整理并补充“${name.trim() || editingCharacter?.name}”的人物设定（当前地点：${currentScene.title}）。`
          : `${promptText}\n（当前所在地点：${currentScene.title}）`,
        revision: isEditing ? idea.trim() : "",
        currentProfile: currentDraft,
      });
      const p = result.profile;
      if (p.name) setName(p.name);
      if (p.heightCm) setHeightCm(String(normalizeWorldCharacterHeightCm(p.heightCm)));
      const nextAppearance = composeCharacterAppearanceText(p);
      if (nextAppearance) setAppearance(nextAppearance);
      const nextSetting = composeCharacterSettingText(p);
      if (nextSetting) setCharacterSetting(nextSetting);
      setStatusMessage("人设已更新，确认无误后保存即可生效。");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "人物设定生成失败，请重试。");
      setStatusMessage("");
    } finally {
      setBusyMode("idle");
    }
  };

  const handleGeneratePortrait = async () => {
    if (isBusy) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMessage("生成立绘前请先填写角色名字（或先点 AI 生成人设）。");
      return;
    }
    const visualDesc = appearance.trim() || idea.trim() || characterSetting.trim().slice(0, 220);
    if (!visualDesc && !uploadedPreview?.url && !existingPortraitUrl) {
      setErrorMessage("请先写一句角色外貌，或上传一张参考图。");
      return;
    }
    setBusyMode("portrait");
    setErrorMessage("");
    setStatusMessage("正在生成人物立绘（含自动抠图）…");
    try {
      const tempId = editingCharacter?.id || createWorldCharacterId(trimmedName);
      const baseRefs = editingCharacter?.artProfile?.references || [];
      const tempState: WorldCharacterState = {
        ...(editingCharacter || {}),
        id: tempId,
        name: trimmedName,
        heightCm: normalizeWorldCharacterHeightCm(Number(heightCm) || 165),
        description: characterSetting.trim() || idea.trim() || undefined,
        characterSetting: characterSetting.trim() || undefined,
        appearance: appearance.trim() || undefined,
        visualPrompt: [
          visualDesc,
          uploadedPreview?.url ? "参考玩家上传图保持人物身份。" : "",
        ]
          .filter(Boolean)
          .join("\n"),
        updatedAt: Date.now(),
        artProfile: normalizeCharacterArtProfile({
          ...(editingCharacter?.artProfile || {}),
          visualPrompt: visualDesc,
          references: [
            ...(uploadedPreview?.url
              ? [
                  {
                    id: `quick_upload_ref_${Date.now()}`,
                    label: uploadedPreview.name,
                    image: uploadedPreview.url,
                    note: "玩家上传参考图",
                  },
                ]
              : []),
            ...baseRefs,
          ],
        }),
      };
      const characterProfile = buildScenarioProfileFromCharacterDossier({
        character: tempState,
        baseProfile: existingScenarioProfile,
        worldExtensions,
      });
      const result = await generateCharacterDesignImage({
        settings,
        activeScenario: scenario,
        characterProfile,
      });
      const ref = result.referenceImage;
      setGeneratedRef({
        id: ref.id || `quick_gen_ref_${Date.now()}`,
        label: isEditing ? "新生成立绘" : "初始立绘",
        image: ref.image || ref.cutoutImage,
        cutoutImage: ref.cutoutImage,
        cutoutMeta: ref.cutoutMeta,
        note: ref.note || "游戏内快速捏人立绘",
        prompt: ref.prompt || visualDesc,
        createdAt: ref.createdAt || Date.now(),
        portraitVariants: [],
      });
      setStatusMessage("立绘已生成，点击下方保存按钮即可生效。");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "立绘生成失败，请稍后重试。");
      setStatusMessage("");
    } finally {
      setBusyMode("idle");
    }
  };

  const uploadedArt: WorldCharacterArtReference | undefined = uploadedPreview ? {
    id: uploadedPreview.id,
    label: uploadedPreview.name,
    image: uploadedPreview.url,
    note: "玩家上传参考图",
    createdAt: uploadedPreview.createdAt,
    portraitVariants: [],
  } : undefined;
  const buildNextCharacterPayload = () => {
    const trimmedName = name.trim();
    const baseId = editingCharacter?.id || savedDraftCharIdRef.current || createWorldCharacterId(trimmedName);
    const characterId =
      editingCharacter || savedDraftCharIdRef.current ||
      (!worldCharacters[baseId] && !scenario.characterProfiles?.some(profile => profile.id === baseId))
        ? baseId
        : `${baseId}_${Date.now().toString(36)}`;
    savedDraftCharIdRef.current = characterId;
    const now = Date.now();
    const existingRefs = editingCharacter?.artProfile?.references?.length
      ? editingCharacter.artProfile.references
      : reusedArtReferences;
    const newRefs: WorldCharacterArtReference[] = [];
    if (generatedRef) newRefs.push(generatedRef);
    if (uploadedArt) newRefs.push(uploadedArt);
    const mergedReferences = [...newRefs, ...existingRefs].slice(0, 8);
    const selectedReferenceId =
      newRefs[0]?.id ||
      editingCharacter?.artProfile?.selectedReferenceId ||
      reusedSource?.profile.artProfile?.selectedReferenceId ||
      mergedReferences[0]?.id;
    const activePortraitSrc =
      newRefs[0]?.cutoutImage ||
      newRefs[0]?.image ||
      reusedPortraitUrl ||
      editingCharacter?.followPortrait?.src ||
      existingPortraitUrl ||
      "";
    const resolvedHeight = normalizeWorldCharacterHeightCm(Number(heightCm) || 165);
    const trimmedAppearance = appearance.trim();
    const trimmedSetting = characterSetting.trim();
    const visualSummary = trimmedAppearance || idea.trim();

    const existingRp = editingCharacter?.routineProfile || existingScenarioProfile?.routineProfile;
    const cleanedRules = routineRules
      .map((rule) => ({
        ...rule,
        activity: rule.activity.trim(),
      }))
      .filter((rule) => Boolean(rule.activity && (rule.sceneId || rule.locationName)));
    const nextRoutineProfile: CharacterRoutineProfile = {
      ...(existingRp || {}),
      activeStartMinute: Math.max(0, Math.min(23, activeStartHour)) * 60,
      activeEndMinute: Math.max(0, Math.min(23, activeEndHour)) * 60,
      visitTendency,
      rules: cleanedRules,
    };
    const baseLocations =
      editingCharacter?.activityLocations && editingCharacter.activityLocations.length > 0
        ? editingCharacter.activityLocations
        : [
            {
              sceneId: currentScene.id,
              locationKey: currentScene.locationKey,
              title: currentScene.title,
              weight: 100,
              source: "home" as const,
              updatedAt: now,
            },
            ...Object.values(scenesById)
              .filter(
                (s) =>
                  s.id !== currentScene.id &&
                  (!currentScene.state?.flags?.presetRegionId ||
                    !s.state?.flags?.presetRegionId ||
                    s.state?.flags?.presetRegionId === currentScene.state?.flags?.presetRegionId),
              )
              .slice(0, 5)
              .map((s) => ({
                sceneId: s.id,
                locationKey: s.locationKey,
                title: s.title,
                weight: 55,
                source: "scene" as const,
                updatedAt: now,
              })),
          ];
    const fallbackLocations = [...baseLocations];
    for (const rule of cleanedRules) {
      if (rule.sceneId && scenesById[rule.sceneId] && !fallbackLocations.some((l) => l.sceneId === rule.sceneId)) {
        const targetScene = scenesById[rule.sceneId];
        fallbackLocations.push({
          sceneId: targetScene.id,
          locationKey: targetScene.locationKey,
          title: targetScene.title,
          weight: 85,
          source: "scene" as const,
          updatedAt: now,
        });
      }
    }

    const nextState: Partial<WorldCharacterState> = {
      ...(editingCharacter || {}),
      id: characterId,
      name: trimmedName,
      profileId: editingCharacter?.profileId || existingScenarioProfile?.id || characterId,
      heightCm: resolvedHeight,
      description: trimmedSetting || idea.trim() || editingCharacter?.description || undefined,
      characterSetting: trimmedSetting || undefined,
      appearance: trimmedAppearance || undefined,
      visualPrompt: visualSummary || undefined,
      currentStateLabel: editingCharacter?.currentStateLabel || `正在${currentScene.title}`,
      memory: editingCharacter?.memory ?? "",
      presence: editingCharacter?.presence || "present",
      currentSceneId: editingCharacter?.currentSceneId ?? currentScene.id,
      currentLocationKey: editingCharacter?.currentLocationKey ?? currentScene.locationKey,
      homeSceneId: editingCharacter?.homeSceneId ?? currentScene.id,
      homeLocationKey: editingCharacter?.homeLocationKey ?? currentScene.locationKey,
      activityLocations: fallbackLocations,
      routineProfile: nextRoutineProfile,
      mobilityMode: followImmediately
        ? "following"
        : allowAutoMove
          ? "mobile"
          : "fixed",
      autoMove: followImmediately ? false : allowAutoMove,
      companion: followImmediately,
      followRestore: followImmediately
        ? editingCharacter?.followRestore || {
            followedAt: now,
            currentSceneId: currentScene.id,
            currentLocationKey: currentScene.locationKey,
            presence: "present",
            mobilityMode: allowAutoMove ? "mobile" : "fixed",
          }
        : undefined,
      followPortrait:
        followImmediately && activePortraitSrc
          ? {
              src: activePortraitSrc,
              portraitId: selectedReferenceId,
              profileId: editingCharacter?.profileId || existingScenarioProfile?.id || characterId,
              label: trimmedName,
            }
          : followImmediately
            ? editingCharacter?.followPortrait
            : undefined,
      appearanceFrequency: editingCharacter?.appearanceFrequency || "common",
      importance: editingCharacter?.importance || "promoted",
      promoted: editingCharacter?.promoted ?? true,
      source: editingCharacter?.source || "manual",
      artProfile: normalizeCharacterArtProfile({
        ...(editingCharacter?.artProfile || {}),
        visualPrompt: visualSummary || editingCharacter?.artProfile?.visualPrompt,
        references: mergedReferences,
        selectedReferenceId,
        updatedAt: now,
      }),
      updatedAt: now,
    };

    return { characterId, nextState, hasArtReference: mergedReferences.length > 0 };
  };

  const validateRoutineRules = (): string | null => {
    for (let i = 0; i < routineRules.length; i += 1) {
      const rule = routineRules[i];
      if (!rule.activity.trim()) {
        return `请填写第 ${i + 1} 条作息规则的具体事务，或删掉空白规则。`;
      }
      if (rule.startMinute === rule.endMinute) {
        return `第 ${i + 1} 条作息规则的起止时间不能相同。`;
      }
    }
    return null;
  };

  const handleSubmit = () => {
    if (isBusy || !editingCharacter) return;
    if (!name.trim()) {
      setErrorMessage("请先给这位人物起个名字。");
      return;
    }
    const routineErr = validateRoutineRules();
    if (routineErr) {
      setErrorMessage(routineErr);
      return;
    }
    const { characterId, nextState } = buildNextCharacterPayload();
    onSaveCharacter(characterId, nextState, {
      isNew: !isEditing,
      syncToWorld: Boolean(canSyncToWorld && syncToWorld),
      followImmediately,
    });
  };

  const handlePlaceInPanorama = async () => {
    if (isBusy || !name.trim() || !onPlaceInPanorama) return;
    const routineErr = validateRoutineRules();
    if (routineErr) {
      setErrorMessage(routineErr);
      return;
    }
    const { characterId, nextState, hasArtReference } = buildNextCharacterPayload();
    if (!hasArtReference) {
      setErrorMessage("画进全景前，请先复用已有角色、上传一张参考图或点击「生成立绘」。");
      return;
    }
    setBusyMode("panorama");
    setErrorMessage("");
    setStatusMessage(`正在把${nextState.name}画进「${currentScene.title}」的全景画面…`);
    try {
      // First persist latest portrait/fields without closing the drawer
      onSaveCharacter(characterId, nextState, {
        isNew: !isEditing && !worldCharacters[characterId],
        syncToWorld: Boolean(canSyncToWorld && syncToWorld),
        followImmediately,
        keepOpen: true,
      });
      await onPlaceInPanorama(characterId, currentScene.id);
      setStatusMessage(`已将${nextState.name}画进「${currentScene.title}」全景背景中（保留自主作息与移动）。`);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "画进当前场景失败，原立绘与档案已保留。",
      );
      setStatusMessage("");
    } finally {
      setBusyMode("idle");
    }
  };

  const canPlaceCurrentInPanorama = Boolean(
    isEditing && onPlaceInPanorama && displayPortraitUrl && name.trim(),
  );

  const wish = [idea.trim(), name.trim() && `姓名：${name.trim()}`,
    heightCm && `身高：${heightCm} cm`, characterSetting.trim(), appearance.trim() && `外貌：${appearance.trim()}`]
    .filter(Boolean).join("\n");
  const fields = (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_82px] gap-2">
        <div>
          <label className="mb-1 block text-[11px] text-[#d6cec0]/65" htmlFor="wg-quick-char-name">
            名字
          </label>
          <input
            id="wg-quick-char-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={isBusy}
            placeholder="角色名字"
            className="w-full rounded-lg border border-white/12 bg-black/45 px-2.5 py-1.5 text-[12.5px] text-[#f4efe6] outline-none placeholder:text-white/30 focus:border-border-gold/50"
            data-testid="quick-creator-name"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-[#d6cec0]/65" htmlFor="wg-quick-char-height">
            身高 cm
          </label>
          <input
            id="wg-quick-char-height"
            type="number"
            placeholder="自动"
            min={110}
            max={220}
            value={heightCm}
            onChange={(event) => setHeightCm(event.target.value)}
            disabled={isBusy}
            className="w-full rounded-lg border border-white/12 bg-black/45 px-2.5 py-1.5 text-[12.5px] text-[#f4efe6] outline-none focus:border-border-gold/50"
          />
        </div>
      </div>

      <div>
        <label className="mb-1 block text-[11px] text-[#d6cec0]/78" htmlFor="wg-quick-char-appearance">
          角色外貌
          <span className="ml-1.5 text-[10.5px] text-[#d6cec0]/45">给图片模型看，决定角色长相、发型与衣着</span>
        </label>
        <textarea
          id="wg-quick-char-appearance"
          rows={3}
          value={appearance}
          onChange={(event) => setAppearance(event.target.value)}
          disabled={isBusy}
          placeholder="描写发色、五官、身材、衣着与随身特征…"
          className="w-full resize-y rounded-lg border border-white/12 bg-black/45 px-2.5 py-2 text-[12px] leading-relaxed text-[#f4efe6] outline-none placeholder:text-white/30 focus:border-border-gold/50"
          data-testid="quick-creator-appearance"
        />
      </div>

      <div>
        <label className="mb-1 block text-[11px] text-[#d6cec0]/78" htmlFor="wg-quick-char-setting">
          角色设定
          <span className="ml-1.5 text-[10.5px] text-[#d6cec0]/45">给文字模型看，自由写身份、性格、口吻、经历或直接粘贴酒馆角色卡</span>
        </label>
        <textarea
          id="wg-quick-char-setting"
          rows={6}
          value={characterSetting}
          onChange={(event) => setCharacterSetting(event.target.value)}
          disabled={isBusy}
          placeholder="自由写身份、性格、说话口吻、习惯、关系与背景…"
          className="w-full resize-y rounded-lg border border-white/12 bg-black/45 px-2.5 py-2 text-[12px] leading-relaxed text-[#f4efe6] outline-none placeholder:text-white/30 focus:border-border-gold/50"
          data-testid="quick-creator-setting"
        />
      </div>
    </>
  );
  return (
    <aside
      className="wg-quick-creator-drawer pointer-events-auto"
      role="dialog"
      aria-label={isEditing ? `编辑人物 ${name || editingCharacter?.name || ""}` : "捏新人物"}
      data-testid="quick-character-creator-drawer"
      data-mode={isEditing ? "edit" : "create"}
      onClick={(event) => event.stopPropagation()}
    >
      <header className="wg-quick-creator-header">
        <div className="flex min-w-0 items-center gap-2">
          {isEditing ? (
            <Pencil className="h-4 w-4 shrink-0 text-[#e8c77a]" aria-hidden="true" />
          ) : (
            <UserPlus className="h-4 w-4 shrink-0 text-[#e8c77a]" aria-hidden="true" />
          )}
          <h2 className="truncate text-[15px] font-semibold text-[#f4efe6]">
            {isEditing ? `编辑 · ${name || editingCharacter?.name}` : "捏新人物"}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={isBusy}
          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/65 transition hover:border-border-gold/45 hover:bg-border-gold/10 hover:text-border-gold disabled:opacity-40"
          title="收起面板"
          aria-label="关闭人物面板"
          data-testid="quick-creator-close"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </header>

      <div className="wg-quick-creator-body stream-scroll">
        {/* Step 1: One-sentence idea or revision + optional reference image */}
        <section className="space-y-2">
          <label className="block text-[11.5px] font-medium text-[#d6cec0]/78" htmlFor="wg-quick-char-idea">
            {isEditing ? "补充或调整想法（可选）" : "你想创造一个怎样的人？"}
          </label>
          <textarea
            id="wg-quick-char-idea"
            rows={isEditing ? 2 : 3}
            value={idea}
            onChange={(event) => setIdea(event.target.value)}
            disabled={isBusy}
            placeholder={
              isEditing
                ? "例如：让她说话更毒舌一点，换一身深蓝斗篷…"
                : "写一个名字，或描述这个人平时会做什么、去哪儿……"
            }
            className="w-full resize-none rounded-xl border border-white/12 bg-black/50 px-3 py-2.5 text-[12.5px] leading-relaxed text-[#f4efe6] outline-none placeholder:text-[#e8e0d2]/42 focus:border-border-gold/50 disabled:opacity-50"
            data-testid="quick-creator-idea"
          />
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => void handleUploadFile(event.target.files?.[0])}
            />
            <button
              type="button"
              disabled={isBusy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.04] px-3 text-[11.5px] text-[#e8e0d2]/82 transition hover:border-border-gold/40 hover:text-[#f4efe6] disabled:opacity-40"
              data-testid="quick-creator-upload"
            >
              <ImagePlus className="h-3.5 w-3.5 text-[#e8c77a]" />
              {isEditing ? (uploadedPreview ? "更换参考图" : "上传参考图") : (uploadedPreview ? "更换立绘" : "上传立绘")}
            </button>
            {isEditing && <button
              type="button"
              disabled={isBusy || (!idea.trim() && !name.trim())}
              onClick={() => void handleGenerateDossier()}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border-gold/42 bg-border-gold/14 px-3 text-[11.5px] font-medium text-[#e8c77a] transition hover:border-border-gold/75 hover:bg-border-gold/22 disabled:cursor-not-allowed disabled:opacity-40"
              data-testid="quick-creator-generate-dossier"
            >
              {busyMode === "dossier" ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {busyMode === "dossier" ? "整理中…" : "AI 改写人设"}
            </button>}
          </div>
        </section>

        {/* Reuse existing character from other local worlds (zero portrait generation cost) */}
        {!isEditing && reusableCharacterProfiles.length > 0 && (
          <section className="rounded-xl border border-border-gold/20 bg-border-gold/[0.05] px-3 py-2.5">
            <label
              htmlFor="wg-quick-char-reuse"
              className="mb-1.5 block text-[11px] font-medium text-[#e8d9b8]/88"
            >
              复用已有角色
            </label>
            <select
              id="wg-quick-char-reuse"
              disabled={isBusy}
              value={reusedSource ? `${reusedSource.scenarioId}:${reusedSource.profile.id || reusedSource.profile.name}` : ""}
              onChange={(event) => handleApplyReusedProfile(event.target.value)}
              className="w-full rounded-lg border border-white/12 bg-[#12141a] px-2.5 py-1.5 text-[12px] text-[#f4efe6] outline-none focus:border-border-gold/55"
              data-testid="quick-creator-reuse-select"
            >
              <option value="">选择一个角色（可选）</option>
              {reuseOptions.map(({ key, name, title, count }) => (
                <option key={key} value={key}>
                  {name}（{title} · {count} 差分）
                </option>
              ))}
            </select>
          </section>
        )}

        {!isEditing && displayPortraitUrl && (
          <div className="flex items-center gap-3 rounded-xl bg-black/30 p-2 text-xs">
            <img className="h-20 w-16 object-contain" src={displayPortraitUrl} alt="将复用的主立绘" />
            <span className="min-w-0 flex-1 truncate">{uploadedPreview?.name || reusedSource?.profile.name}</span>
            {uploadedPreview && <button type="button" className="p-2 text-white/70" disabled={isBusy}
              onClick={() => {setUploadedPreview(null); setStatusMessage("");}}>移除上传</button>}
          </div>
        )}
        {/* Portrait preview + generate portrait + place into panorama */}
        {isEditing && <section className="rounded-xl border border-white/10 bg-black/35 p-3">
          <div className="flex items-center gap-3">
            <div className="flex h-24 w-20 shrink-0 items-end justify-center overflow-hidden rounded-lg border border-white/10 bg-[#0d1016]">
              {displayPortraitUrl ? (
                <img
                  src={displayPortraitUrl}
                  alt={name || "人物立绘预览"}
                  className="h-full w-full object-contain object-bottom"
                />
              ) : (
                <span className="m-auto px-1 text-center text-[10.5px] text-white/30">暂无立绘</span>
              )}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="text-[12px] font-medium text-[#f4efe6]/90">
                {generatedRef
                  ? "新立绘已就绪"
                  : uploadedPreview
                    ? `已载入：${uploadedPreview.name}`
                    : existingPortraitUrl
                      ? "当前人物立绘"
                      : "立绘外观（可选）"}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={isBusy || !name.trim()}
                  onClick={() => void handleGeneratePortrait()}
                  className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border-gold/38 bg-border-gold/12 px-2.5 text-[11px] font-medium text-[#e8c77a] transition hover:border-border-gold/70 hover:bg-border-gold/20 disabled:cursor-not-allowed disabled:opacity-40"
                  data-testid="quick-creator-generate-portrait"
                >
                  {busyMode === "portrait" ? (
                    <RefreshCw className="h-3 w-3 animate-spin" />
                  ) : (
                    <Sparkles className="h-3 w-3" />
                  )}
                  {busyMode === "portrait"
                    ? "绘制中…"
                    : generatedRef || existingPortraitUrl
                      ? "重画立绘"
                      : "生成立绘"}
                </button>
                {canPlaceCurrentInPanorama && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handlePlaceInPanorama()}
                    className="inline-flex h-7 items-center gap-1 rounded-full border border-white/14 bg-white/[0.05] px-2.5 text-[11px] text-[#e8e0d2]/85 transition hover:border-border-gold/45 hover:text-[#e8c77a] disabled:cursor-not-allowed disabled:opacity-40"
                    title={`把${name || editingCharacter?.name}真正画进「${currentScene.title}」的 360° 全景背景里（会调用生图模型）`}
                    data-testid="quick-creator-place-panorama"
                  >
                    {busyMode === "panorama" ? (
                      <RefreshCw className="h-3 w-3 animate-spin" />
                    ) : (
                      <Layers className="h-3 w-3 text-[#e8c77a]" />
                    )}
                    {busyMode === "panorama" ? "入景中…" : "画进当前全景"}
                  </button>
                )}
                {(generatedRef || uploadedPreview) && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setGeneratedRef(null);
                      setUploadedPreview(null);
                    }}
                    className="inline-flex h-7 items-center gap-1 rounded-full border border-white/10 px-2 text-[11px] text-white/50 transition hover:border-white/25 hover:text-white/85"
                    title="撤销刚载入的图片"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>}

        {/* Editable basic fields */}
        <section className="space-y-2.5">
          {isEditing ? fields : (
            <details className="rounded-xl border border-white/10 px-3 py-2.5">
              <summary className="cursor-pointer text-xs text-[#e8d9b8]">高级编辑</summary>
              <div className="mt-3 space-y-2.5">{fields}</div>
            </details>
          )}
          {isEditing && <details
            className="rounded-lg border border-white/10 bg-black/30 px-2.5 py-2"
            data-testid="quick-creator-routine-details"
          >
            <summary className="cursor-pointer select-none text-[11.5px] font-medium text-[#e8d9b8]/85">
              日常作息与动向
              <span className="ml-1.5 text-[10.5px] font-normal text-white/45">
                {allowAutoMove
                  ? visitTendency === "social"
                    ? "爱串门走动"
                    : visitTendency === "homebody"
                      ? "偏宅常驻"
                      : "自然走动"
                  : "固定留驻"}
                {routineRules.length ? ` · ${routineRules.length} 条固定事务` : ""}
              </span>
            </summary>
            <div className="mt-2.5 space-y-2.5 border-t border-white/8 pt-2.5 text-[11.5px]">
              <label className="flex cursor-pointer items-center gap-2 text-[#e8e0d2]/82">
                <input
                  type="checkbox"
                  checked={allowAutoMove}
                  onChange={(event) => setAllowAutoMove(event.target.checked)}
                  disabled={isBusy}
                  className="h-3.5 w-3.5 accent-[#e8c77a]"
                />
                <span>允许在世界里自主走动与路过（取消则固定留在常驻处）</span>
              </label>

              {allowAutoMove && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-white/50">走动倾向：</span>
                  {(
                    [
                      ["homebody", "偏宅在主场"],
                      ["balanced", "适中"],
                      ["social", "爱串门走动"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      disabled={isBusy}
                      onClick={() => setVisitTendency(val)}
                      className={`rounded-md border px-2 py-0.5 text-[11px] transition ${
                        visitTendency === val
                          ? "border-border-gold/60 bg-border-gold/18 text-border-gold"
                          : "border-white/12 bg-black/30 text-white/60 hover:text-white/85"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 text-[11px] text-white/60">
                <span>活跃时段</span>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={activeStartHour}
                  onChange={(event) => setActiveStartHour(Math.max(0, Math.min(23, Number(event.target.value) || 0)))}
                  disabled={isBusy}
                  className="w-12 rounded border border-white/12 bg-black/45 px-1.5 py-0.5 text-center text-[#f4efe6]"
                />
                <span>点 至</span>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={activeEndHour}
                  onChange={(event) => setActiveEndHour(Math.max(0, Math.min(23, Number(event.target.value) || 0)))}
                  disabled={isBusy}
                  className="w-12 rounded border border-white/12 bg-black/45 px-1.5 py-0.5 text-center text-[#f4efe6]"
                />
                <span>点</span>
                {activeStartHour > activeEndHour && (
                  <span className="text-[10.5px] text-border-gold/80">（夜行 · 跨午夜）</span>
                )}
                {activeStartHour === activeEndHour && (
                  <span className="text-[10.5px] text-white/45">（全天不休息）</span>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-white/55">每日固定事务 / 引力点（期间专心做事，打扰会按性格反应）</span>
                  <button
                    type="button"
                    disabled={isBusy || routineRules.length >= 4}
                    onClick={() =>
                      setRoutineRules((prev) => [
                        ...prev,
                        {
                          id: `rule_${Date.now()}_${prev.length + 1}`,
                          startMinute: 9 * 60,
                          endMinute: 11 * 60,
                          sceneId: currentScene.id,
                          locationName: currentScene.title,
                          activity: "",
                          kind: "job",
                        },
                      ])
                    }
                    className="rounded border border-border-gold/40 bg-border-gold/10 px-2 py-0.5 text-[10.5px] text-border-gold hover:bg-border-gold/20 disabled:opacity-35"
                  >
                    + 添加一条
                  </button>
                </div>

                {(() => {
                  const allScenes = Object.values(scenesById);
                  const titleCount = new Map<string, number>();
                  for (const s of allScenes) {
                    const t = s.title?.trim() || s.id;
                    titleCount.set(t, (titleCount.get(t) || 0) + 1);
                  }
                  const sceneOptions = allScenes.map((s) => {
                    const baseTitle = s.title?.trim() || s.id;
                    const suffix =
                      (titleCount.get(baseTitle) || 0) > 1
                        ? `（${String(s.state?.flags?.floorLabel || s.locationKey || s.id.slice(-4))}）`
                        : "";
                    return { id: s.id, title: `${baseTitle}${suffix}` };
                  });
                  return routineRules.map((rule, idx) => (
                    <div key={rule.id} className="space-y-1.5 rounded-md border border-white/10 bg-black/40 p-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          max={23}
                          value={Math.floor(rule.startMinute / 60)}
                          onChange={(event) => {
                            const h = Math.max(0, Math.min(23, Number(event.target.value) || 0));
                            setRoutineRules((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, startMinute: h * 60 } : item)),
                            );
                          }}
                          className="w-11 rounded border border-white/12 bg-black/50 px-1 py-0.5 text-center text-[11px] text-white"
                          title="开始小时"
                        />
                        <span className="text-[10.5px] text-white/45">-</span>
                        <input
                          type="number"
                          min={0}
                          max={23}
                          value={Math.floor(rule.endMinute / 60)}
                          onChange={(event) => {
                            const h = Math.max(0, Math.min(23, Number(event.target.value) || 0));
                            setRoutineRules((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, endMinute: h * 60 } : item)),
                            );
                          }}
                          className="w-11 rounded border border-white/12 bg-black/50 px-1 py-0.5 text-center text-[11px] text-white"
                          title="结束小时"
                        />
                        <select
                          value={rule.kind}
                          onChange={(event) =>
                            setRoutineRules((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, kind: event.target.value === "gravity" ? "gravity" : "job" } : item,
                              ),
                            )
                          }
                          className="rounded border border-white/12 bg-[#14161a] px-1.5 py-0.5 text-[11px] text-white/85"
                        >
                          <option value="job">固定工作</option>
                          <option value="gravity">顺路引力</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => setRoutineRules((prev) => prev.filter((_, i) => i !== idx))}
                          className="ml-auto text-[10.5px] text-white/40 hover:text-red-300"
                        >
                          删除
                        </button>
                      </div>
                      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-1.5">
                        <select
                          value={rule.sceneId || ""}
                          onChange={(event) => {
                            const sid = event.target.value;
                            const chosen = scenesById[sid];
                            setRoutineRules((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, sceneId: sid, locationName: chosen?.title || item.locationName } : item,
                              ),
                            );
                          }}
                          className="min-w-0 rounded border border-white/12 bg-[#14161a] px-1.5 py-1 text-[11px] text-white/85"
                        >
                          {sceneOptions.length > 0 ? (
                            sceneOptions.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.title}
                              </option>
                            ))
                          ) : (
                            <option value={currentScene.id}>{currentScene.title}</option>
                          )}
                        </select>
                        <input
                          type="text"
                          value={rule.activity}
                          onChange={(event) =>
                            setRoutineRules((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, activity: event.target.value } : item)),
                            )
                          }
                          placeholder="在做什么（如清扫参道、整理书架）"
                          className="min-w-0 rounded border border-white/12 bg-black/50 px-2 py-1 text-[11px] text-white placeholder:text-white/30"
                        />
                      </div>
                    </div>
                  ));
                })()}
              </div>
            </div>
          </details>}
        </section>

        {statusMessage && (
          <div className="rounded-lg border border-border-gold/22 bg-border-gold/[0.07] px-3 py-2 text-[11.5px] leading-relaxed text-[#f0dca8]">
            {statusMessage}
          </div>
        )}
        {errorMessage && (
          <div role="alert" className="rounded-lg border border-red-300/25 bg-red-400/10 px-3 py-2 text-[11.5px] leading-relaxed text-red-200">
            {errorMessage}
          </div>
        )}
      </div>

      <footer className="wg-quick-creator-footer">
        {isEditing && <div className="mb-2.5 space-y-1.5">
          <label className="flex cursor-pointer items-center gap-2 text-[11.5px] text-[#e8e0d2]/78">
            <input
              type="checkbox"
              checked={followImmediately}
              onChange={(event) => setFollowImmediately(event.target.checked)}
              disabled={isBusy}
              className="h-3.5 w-3.5 accent-[#e8c77a]"
              data-testid="quick-creator-follow-checkbox"
            />
            <span>
              设为正在跟我走
            </span>
          </label>
          {canSyncToWorld && (
            <label
              className="flex cursor-pointer items-center gap-2 text-[11.5px] text-[#e8e0d2]/72"
              title="勾选后，创作台编辑器与导出干净世界包都会同步看到这位角色"
            >
              <input
                type="checkbox"
                checked={syncToWorld}
                onChange={(event) => setSyncToWorld(event.target.checked)}
                disabled={isBusy}
                className="h-3.5 w-3.5 accent-[#e8c77a]"
                data-testid="quick-creator-sync-world-checkbox"
              />
              <span>同步保存到世界本体（创作台与导出可见）</span>
            </label>
          )}
        </div>}

        {isEditing ? (
          <div className="flex items-center gap-2">
            {editingCharacter?.source === "manual" && onRemoveFromScene && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onRemoveFromScene(editingCharacter.id)}
                className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] px-3 text-[11.5px] text-white/60 transition hover:border-red-300/35 hover:bg-red-400/10 hover:text-red-200 disabled:opacity-40"
                title="让这位自建人物离开当前场景"
                data-testid="quick-creator-remove-scene"
              >
                移出此处
              </button>
            )}
            <button
              type="button"
              disabled={isBusy || !name.trim()}
              onClick={handleSubmit}
              className="inline-flex h-9 flex-1 items-center justify-center rounded-xl bg-[#e8c77a] px-3 text-[12px] font-semibold text-[#14110b] transition hover:bg-[#f2d58b] disabled:cursor-not-allowed disabled:opacity-40"
              data-testid="quick-creator-save-edit-btn"
            >
              保存修改
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-[11.5px] text-white/65">{plan ? "先用文字模型规划人设、归处和作息，确认后再制作入景。" : "当前无法规划人物，请重新进入世界。"}</p>
            <button type="button" data-testid="quick-creator-design"
              className="h-10 w-full rounded-xl bg-[#e8c77a] text-sm font-semibold text-[#14110b] hover:bg-[#f2d58b] disabled:opacity-40"
              disabled={isBusy || !plan || !(idea.trim() || name.trim() || characterSetting.trim() || appearance.trim())}
              onClick={() => {
                if (!plan) return;
                plan(wish, uploadedArt || reusedSelectedRef || reusedArtReferences[0]);
                onClose();
              }}>设计人物</button>
          </div>
        )}
      </footer>
    </aside>
  );
}
