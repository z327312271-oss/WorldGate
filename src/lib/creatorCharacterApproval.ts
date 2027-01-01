import type { ScenarioCharacterProfile } from "../types/game";

export function isCreatorCharacterDesignConfirmed(profile: ScenarioCharacterProfile, referenceId = profile.artProfile?.selectedReferenceId) {
  const reference = profile.referenceImages?.find(item => item.id === referenceId);
  const confirmation = profile.artProfile?.confirmedReference;
  return Boolean(reference?.image && confirmation?.id === referenceId && confirmation.image === reference.image);
}

export function confirmCreatorCharacterDesign(profile: ScenarioCharacterProfile, referenceId: string): ScenarioCharacterProfile {
  const reference = profile.referenceImages?.find(item => item.id === referenceId && item.image);
  if (!reference) throw new Error("这张人设图尚未生成完成。");
  return { ...profile, artProfile: { ...profile.artProfile, selectedReferenceId: referenceId,
    confirmedReference: { id: referenceId, image: reference.image }, updatedAt: Date.now() } };
}
