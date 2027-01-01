import type { ScenarioCharacterProfile, ScenarioCharacterRosterEntry, ScenarioPresetLocation } from "../types/game";
import { normalizeCharacterPortraitLibraryTarget } from "../../shared/characterPortraitLibrary";
import { getCharacterReferenceDisplayImage, isCompleteCharacterDossier } from "./characterDossiers";
import { getScenarioCharacterSelectedReferenceId, getScenarioCharacterReferenceVariants } from "./creatorCharacterArt";
import { isCreatorCharacterDesignConfirmed } from "./creatorCharacterApproval";
import { hasCreatorImageUrl } from "./creatorBuildReadiness";

export function creatorCharacterResults({ profiles, roster, locations, rosterProfiles, portraitVariantCountByProfile, animationCounts }: {
  profiles: ScenarioCharacterProfile[];
  roster: ScenarioCharacterRosterEntry[];
  locations: ScenarioPresetLocation[];
  rosterProfiles: (ScenarioCharacterProfile | undefined)[];
  portraitVariantCountByProfile: Record<string, number>;
  animationCounts?: ReadonlyMap<string, number>;
}) {
  const names = new Map<string, string>();
  for (const { id, name } of locations) {
    if (!names.has(id)) names.set(id, name);
  }
  function locationNames(entry?: ScenarioCharacterRosterEntry) {
    const ids = new Set([entry?.primaryLocationId, ...(entry?.frequentLocationIds || [])]);
    return Array.from(ids).flatMap(id => id !== undefined && names.has(id) ? [names.get(id)!] : []);
  }

  return profiles.map(profile => {
    const selectedId = getScenarioCharacterSelectedReferenceId(profile);
    const reference = profile.referenceImages?.find(image => image.id === selectedId);
    const entry = roster.find(item => item.id === profile.id || item.name === profile.name);
    const dossierReady = isCompleteCharacterDossier(profile);
    return {
      id: profile.id, name: profile.name,
      role: profile.role || entry?.role,
      imageUrl: reference ? getCharacterReferenceDisplayImage(reference) : undefined,
      selectedReferenceId: selectedId,
      confirmed: isCreatorCharacterDesignConfirmed(profile),
      references: (profile.referenceImages || []).filter(reference => hasCreatorImageUrl(reference.image))
        .map(reference => ({ id: reference.id, imageUrl: getCharacterReferenceDisplayImage(reference) })),
      variantCount: new Set(getScenarioCharacterReferenceVariants(profile, selectedId).filter(variant => hasCreatorImageUrl(variant.image)).map(variant => variant.id)).size,
      variantTarget: normalizeCharacterPortraitLibraryTarget(portraitVariantCountByProfile[profile.id] || profile.portraitVariantTargetCount),
      animationCount: animationCounts?.get(profile.id) || 0,
      ready: dossierReady && Boolean(reference?.image || reference?.cutoutImage),
      dossierReady,
      editable: true,
      locationNames: locationNames(entry),
    };
  }).concat(roster.filter((_, i) => !rosterProfiles[i]).map(entry => ({
    id: entry.id, name: entry.name, role: entry.role, imageUrl: undefined,
    selectedReferenceId: undefined, confirmed: false, references: [], variantCount: 0, variantTarget: 2, animationCount: 0,
    ready: false, dossierReady: false, editable: false,
    locationNames: locationNames(entry),
  })));
}
