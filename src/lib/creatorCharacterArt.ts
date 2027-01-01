import { isAiGeneratedCharacterDesignReference } from "../../shared/characterDesignReferences";
import type { Scenario, ScenarioCharacterProfile, ScenarioCharacterReferenceImage, ScenarioCharacterPortraitVariant } from "../types/game";
import { getCharacterReferenceDisplayImage } from "./characterDossiers";

export function creatorCharacterResearch(scenario: Pick<Scenario, "creativeBrief"> | null | undefined, profile: ScenarioCharacterProfile) {
  const brief = scenario?.creativeBrief;
  const manual = profile.designReferenceImages?.some(ref => ref.image) || profile.referenceImages?.some(ref =>
    ref.image && ref.usage !== "style" && !isAiGeneratedCharacterDesignReference(ref));
  return {
    webResearch: brief?.allowWebSearch !== false && (profile.characterDesignWebResearch ?? (brief?.worldSourceMode === "fanwork" && !manual)),
    researchMode: profile.characterDesignResearchMode || "reference_only" as const,
  };
}

export function characterResearchReceipt(ref?: ScenarioCharacterReferenceImage) {
  if (ref?.researchImageCount) return ref.researchReused
    ? `已沿用上次核对过的 ${ref.researchImageCount} 张参考图，本次没有重新搜索。`
    : `已核对并使用 ${ref.researchImageCount} 张联网参考图`;
  if (!ref?.researchMode && !ref?.researchFallbackToTextOnly) return "";
  if (ref.researchDesignNotes) return "没有合适的网图，已采用核实的外观文字。";
  const last = ref.researchReferenceDiagnostics?.at(-1);
  return `${last?.url === "web_search" || last?.url === "review" ? last.reason : "没有确认合适的网图。"}已按人物档案和现有素材绘制。`;
}

export function getScenarioCharacterSelectedReferenceId(profile: ScenarioCharacterProfile) {
  const references = profile.referenceImages || [];
  const selectedId = profile.artProfile?.selectedReferenceId;
  if (selectedId && references.some((reference) => reference.id === selectedId)) {
    return selectedId;
  }
  return references[0]?.id || "";
}

export function getScenarioCharacterReferenceVariants(
  profile: ScenarioCharacterProfile,
  referenceId: string,
) {
  if (!referenceId) return [];
  const references = profile.referenceImages || [];
  const firstReferenceId = references[0]?.id;
  return (profile.portraitVariants || []).filter((variant) => {
    if (variant.sourceReferenceImageId) return variant.sourceReferenceImageId === referenceId;
    return referenceId === firstReferenceId;
  });
}

export function countScenarioCharacterReferenceVariants(
  profile: ScenarioCharacterProfile,
  referenceId: string,
) {
  return getScenarioCharacterReferenceVariants(profile, referenceId).length;
}

export function getScenarioCharacterPortraitActionGroups(
  variants: ScenarioCharacterPortraitVariant[],
) {
  const groups = new globalThis.Map<string, {
    id: string;
    label: string;
    actionRole?: string;
    statePairId?: string;
    variants: ScenarioCharacterPortraitVariant[];
  }>();
  variants.forEach((variant) => {
    const groupId = variant.statePairId || variant.actionGroupId || (variant.actionRole ? `role:${variant.actionRole}` : `legacy:${variant.id}`);
    const group = groups.get(groupId) || {
      id: groupId,
      label: variant.statePairId ? "状态组" : variant.actionLabel || (variant.actionRole === "default" ? "基础姿态" : "旧版差分"),
      actionRole: variant.actionRole,
      statePairId: variant.statePairId,
      variants: [],
    };
    group.variants.push(variant);
    groups.set(groupId, group);
  });
  return Array.from(groups.values())
    .sort((left, right) => Number(right.actionRole === "default") - Number(left.actionRole === "default"))
    .map((group) => ({
      ...group,
      label: group.statePairId
        ? group.variants.map((variant) => variant.mood || variant.label).filter(Boolean).join(" / ")
        : group.label,
      variants: [...group.variants].sort(
        (left, right) => Number(right.variantRole === "state") - Number(left.variantRole === "state"),
      ),
    }));
}

export type ScenarioCharacterPortraitActionGroup = ReturnType<
  typeof getScenarioCharacterPortraitActionGroups
>[number];

export function setScenarioCharacterSelectedReference(
  profile: ScenarioCharacterProfile,
  referenceId: string,
): ScenarioCharacterProfile {
  return {
    ...profile,
    artProfile: {
      ...(profile.artProfile || {}),
      selectedReferenceId: referenceId,
      visualPrompt: profile.artProfile?.visualPrompt || profile.visualPrompt || profile.appearanceRules,
      updatedAt: Date.now(),
    },
  };
}

export function updateScenarioCharacterReference(
  profile: ScenarioCharacterProfile,
  referenceId: string,
  updater: (reference: ScenarioCharacterReferenceImage) => ScenarioCharacterReferenceImage,
): ScenarioCharacterProfile {
  return {
    ...profile,
    referenceImages: (profile.referenceImages || []).map((reference) =>
      reference.id === referenceId ? updater(reference) : reference,
    ),
  };
}

export function removeScenarioCharacterDesignReference(
  profile: ScenarioCharacterProfile,
  referenceId: string,
): ScenarioCharacterProfile {
  return {
    ...profile,
    designReferenceImages: (profile.designReferenceImages || []).filter(
      (reference) => reference.id !== referenceId,
    ),
  };
}

export function removeScenarioCharacterPortraitVariant(
  profile: ScenarioCharacterProfile,
  variantId: string,
): ScenarioCharacterProfile {
  const artProfile = profile.artProfile
    ? {
        ...profile.artProfile,
        references: (profile.artProfile.references || []).map((reference) => ({
          ...reference,
          portraitVariants: (reference.portraitVariants || []).filter(
            (variant) => variant.id !== variantId,
          ),
        })),
        updatedAt: Date.now(),
      }
    : profile.artProfile;

  return {
    ...profile,
    portraitVariants: (profile.portraitVariants || []).filter(
      (variant) => variant.id !== variantId,
    ),
    artProfile,
  };
}

export function replaceScenarioCharacterPortraitVariants(
  profile: ScenarioCharacterProfile,
  replacedVariantIds: string[],
  variants: ScenarioCharacterPortraitVariant[],
): ScenarioCharacterProfile {
  const replaced = new Set(replacedVariantIds);
  const sourceReferenceImageId = variants[0]?.sourceReferenceImageId;
  const update = (current: ScenarioCharacterPortraitVariant[] = []) => [
    ...variants,
    ...current.filter((variant) => !replaced.has(variant.id)),
  ];
  return {
    ...profile,
    portraitVariants: update(profile.portraitVariants),
    artProfile: profile.artProfile
      ? {
          ...profile.artProfile,
          references: (profile.artProfile.references || []).map((reference) =>
            sourceReferenceImageId && reference.id === sourceReferenceImageId
              ? { ...reference, portraitVariants: update(reference.portraitVariants) }
              : reference,
          ),
          updatedAt: Date.now(),
        }
      : profile.artProfile,
  };
}

export function removeScenarioCharacterReference(
  profile: ScenarioCharacterProfile,
  referenceId: string,
): ScenarioCharacterProfile {
  const selectedReferenceId = getScenarioCharacterSelectedReferenceId(profile);
  const nextRefs = (profile.referenceImages || []).filter(
    (reference) => reference.id !== referenceId,
  );
  const isLegacyVariantReference = referenceId === (profile.referenceImages || [])[0]?.id;
  const artProfile = profile.artProfile
    ? {
        ...profile.artProfile,
        selectedReferenceId:
          profile.artProfile.selectedReferenceId === referenceId
            ? nextRefs[0]?.id || ""
            : profile.artProfile.selectedReferenceId,
        references: (profile.artProfile.references || []).filter(
          (reference) => reference.id !== referenceId,
        ),
        updatedAt: Date.now(),
      }
    : profile.artProfile;

  return setScenarioCharacterSelectedReference(
    {
      ...profile,
      referenceImages: nextRefs,
      portraitVariants: (profile.portraitVariants || []).filter(
        (variant) =>
          variant.sourceReferenceImageId !== referenceId &&
          !(isLegacyVariantReference && !variant.sourceReferenceImageId),
      ),
      artProfile,
    },
    selectedReferenceId === referenceId ? nextRefs[0]?.id || "" : selectedReferenceId,
  );
}

export function getScenarioCharacterAvatarImage(profile: ScenarioCharacterProfile) {
  const selectedReferenceId = getScenarioCharacterSelectedReferenceId(profile);
  const selectedReference = (profile.referenceImages || []).find(
    (reference) => reference.id === selectedReferenceId,
  );
  const selectedVariant = getScenarioCharacterReferenceVariants(profile, selectedReferenceId).find(
    (variant) => variant.cutoutImage || variant.image,
  );
  const fallbackReference = (profile.referenceImages || []).find(
    (reference) => reference.cutoutImage || reference.image,
  );
  const fallbackVariant = (profile.portraitVariants || []).find(
    (variant) => variant.cutoutImage || variant.image,
  );
  return (
    getCharacterReferenceDisplayImage(selectedVariant) ||
    getCharacterReferenceDisplayImage(selectedReference) ||
    getCharacterReferenceDisplayImage(fallbackVariant) ||
    getCharacterReferenceDisplayImage(fallbackReference)
  );
}
