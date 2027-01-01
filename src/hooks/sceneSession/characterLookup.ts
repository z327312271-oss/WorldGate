import type { Scenario, ScenarioCharacterProfile, SceneHotspot, WorldCharacterState } from "../../types/game";
import { normalizeInteractiveEntityKind } from "./interactionTargets";

export function characterProfileMatchKey(value: unknown) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s"'“”‘’《》<>【】[\]（）()]+/g, "");
}

export function findWorldCharacterRecordId(
  characters: Record<string, WorldCharacterState>,
  requestedId: string | null | undefined,
  name: string | null | undefined,
) {
  const cleanId = String(requestedId || "").trim();
  if (cleanId && characters[cleanId]) return cleanId;
  const nameKey = characterProfileMatchKey(name);
  const entry = Object.entries(characters).find(
    ([id, character]) =>
      Boolean(cleanId && (id === cleanId || character.profileId === cleanId)) ||
      Boolean(nameKey && characterProfileMatchKey(character.name) === nameKey),
  );
  return entry?.[0] || null;
}

function getCharacterProfileAliasKeys(profile: ScenarioCharacterProfile) {
  return String(profile.aliases || "")
    .split(/[，,、/|；;\n]/)
    .map((alias) => characterProfileMatchKey(alias))
    .filter(Boolean);
}

export function findScenarioCharacterProfile(
  scenario: Scenario | null | undefined,
  hotspot: SceneHotspot,
): ScenarioCharacterProfile | undefined {
  if (hotspot.entityKind && normalizeInteractiveEntityKind(hotspot.entityKind) !== "character") {
    return undefined;
  }
  const profiles = scenario?.characterProfiles || [];
  if (!profiles.length) return undefined;

  const hotspotCharacterId = characterProfileMatchKey(hotspot.characterId);
  if (hotspotCharacterId) {
    const byId = profiles.find(
      (profile) => characterProfileMatchKey(profile.id) === hotspotCharacterId,
    );
    if (byId) return byId;
  }

  const candidateNames = [
    hotspot.characterName,
    hotspot.entityName,
    hotspot.label?.replace(/^(互动|对话|查看|操作|应对)\s*/, ""),
  ]
    .map((name) => characterProfileMatchKey(name))
    .filter(Boolean);

  return profiles.find((profile) => {
    const keys = [
      characterProfileMatchKey(profile.id),
      characterProfileMatchKey(profile.name),
      ...getCharacterProfileAliasKeys(profile),
    ].filter(Boolean);
    return candidateNames.some((nameKey) =>
      keys.some((profileKey) => profileKey === nameKey),
    );
  });
}
