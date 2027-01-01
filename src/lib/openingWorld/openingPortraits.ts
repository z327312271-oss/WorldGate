import type { Scenario, WorldCharacterState } from "../../types/game";
import { isCreatorCharacterDesignConfirmed } from "../creatorCharacterApproval";
import { scenarioProfileArtReferences } from "../worldCharacters";

// Generated new games only. A saved player's outfit or an unconfirmed edit
// must never be replaced just because another reference is available.
export function syncReplacedOpeningPortraits(scenario: Scenario, characters: Record<string, WorldCharacterState> | undefined) {
  if (!characters) return characters;
  const profiles = new Map(scenario.characterProfiles?.map(profile => [profile.id, profile]));
  let result = characters;
  for (const [key, character] of Object.entries(characters)) {
    if (!character.profileId || character.source !== "character_state_package" || character.activePortraitVariantId
      || character.followPortrait || character.companion) continue;
    const profile = profiles.get(character.profileId);
    const from = character.artProfile;
    const to = profile?.artProfile;
    const oldId = from?.selectedReferenceId;
    if (!profile || !oldId || from.references?.length !== 1 || from.references[0].id !== oldId
      || from.confirmedReference?.image !== from.references[0].image || from.confirmedReference?.id !== oldId || !to?.selectedReferenceId
      || oldId === to.selectedReferenceId || !(to.updatedAt > from.updatedAt)
      || !isCreatorCharacterDesignConfirmed(profile) || profile.referenceImages?.some(ref => ref.id === oldId)) continue;
    const references = scenarioProfileArtReferences(profile, to.updatedAt);
    if (!references.some(ref => ref.id === to.selectedReferenceId && ref.image === to.confirmedReference?.image)) continue;
    if (result === characters) result = { ...characters };
    result[key] = { ...character, artProfile: {
      ...from, ...to, references, selectedReferenceId: to.selectedReferenceId, confirmedReference: to.confirmedReference,
    } };
  }
  return result;
}
