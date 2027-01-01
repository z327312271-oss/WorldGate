import type { Scenario, ScenarioCharacterProfile, WorldCharacterArtReference, WorldCharacterState } from "../types/game";

// Only open the cross-world catalog when creating a character. The caller
// replaces this closure when the active world or the library snapshot changes.
export function quickCharacterCatalog(scenarios: readonly Scenario[], activeId?: string) {
  let entries: { scenarioId: string; scenarioTitle: string; profile: ScenarioCharacterProfile }[] | undefined;
  return () => {
    if (entries) return entries;
    const byName = new Map<
      string,
      { scenarioId: string; scenarioTitle: string; profile: ScenarioCharacterProfile; score: number }
    >();
    for (const scenario of scenarios) {
      if (scenario.id === activeId) continue;
      for (const profile of scenario.characterProfiles || []) {
        const name = String(profile?.name || "").trim();
        if (!name) continue;
        const refCount = (profile.referenceImages?.length || 0) + (profile.artProfile?.references?.length || 0);
        const variantCount = profile.portraitVariants?.length || 0;
        const settingLen = String(profile.characterSetting || profile.description || "").length;
        const score = refCount * 100 + variantCount * 20 + Math.min(settingLen, 500);
        const prev = byName.get(name);
        if (!prev || score > prev.score) {
          byName.set(name, {
            scenarioId: scenario.id,
            scenarioTitle: scenario.title || scenario.id,
            profile,
            score,
          });
        }
      }
    }
    entries = Array.from(byName.values())
      .sort((a, b) => b.score - a.score)
      .map(({ scenarioId, scenarioTitle, profile }) => ({ scenarioId, scenarioTitle, profile }));
    return entries;
  };
}

export function quickCharacterProfileIndex(
  profiles: readonly ScenarioCharacterProfile[],
  character: Pick<WorldCharacterState, "id" | "profileId" | "name">,
) {
  if (character.profileId) {
    const match = profiles.findIndex(profile => profile.id === character.profileId);
    if (match >= 0) return match;
  }
  const direct = profiles.findIndex(profile => profile.id === character.id);
  if (direct >= 0 || character.profileId || !character.name) return direct;
  // Older characters can lack profile ids. Only unambiguous names are safe.
  const named = profiles.findIndex(profile => profile.name === character.name);
  return named >= 0 && profiles.some((profile, i) => i !== named && profile.name === character.name) ? -1 : named;
}

// A synthesized calm state reuses the main portrait. Count it only once as artwork.
export function extraPortraitCount(references: readonly WorldCharacterArtReference[]) {
  return references.reduce((total, reference) => total + (reference.portraitVariants || []).filter(
    variant => variant.id !== `portrait_reference_${reference.id}_calm` ||
      variant.image !== reference.image || variant.cutoutImage !== reference.cutoutImage,
  ).length, 0);
}
