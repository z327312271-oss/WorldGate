import type {
  CharacterStateCandidatePlan,
  SceneSnapshot,
  WorldCharacterState,
} from "../types/game";

export const DEFERRED_CHARACTER_PACKAGE_MIN = 3;
export const DEFERRED_CHARACTER_PACKAGE_MAX = 4;

export interface DeferredCharacterPackageMember {
  characterId: string;
  character: WorldCharacterState;
}

const fallbackActions = [
  "沿路缓步行走",
  "停在一旁观察周围",
  "整理随身物品",
  "站在这里短暂休息",
];

function getPreparedCharacterIds(scene: SceneSnapshot) {
  return new Set(
    (scene.hotspots || [])
      .filter((hotspot) => hotspot.characterStatePackageId)
      .map((hotspot) => String(hotspot.characterId || "").trim())
      .filter(Boolean),
  );
}

export function selectDeferredCharacterPackageBatch(
  scene: SceneSnapshot,
  worldCharacters: Record<string, WorldCharacterState>,
) {
  const flags = scene.state?.flags;
  if (
    Number(flags?.runtimeRegionContractVersion || 0) < 6 ||
    flags?.runtimeRegionRole !== "bridge" ||
    flags?.runtimeRegionInitialCharacterPackage === true ||
    flags?.runtimeRegionDeferredCharacterPackage !== true
  ) {
    return [];
  }
  const preparedCharacterIds = getPreparedCharacterIds(scene);
  const seen = new Set<string>();
  const waiting = Object.entries(worldCharacters)
    .map(([recordId, character]) => ({
      characterId: String(recordId || character.id || "").trim(),
      character,
    }))
    .filter(({ characterId, character }) => {
      if (!characterId || seen.has(characterId)) return false;
      seen.add(characterId);
      return (
        character.currentSceneId === scene.id &&
        character.presence !== "away" &&
        !preparedCharacterIds.has(characterId) &&
        !preparedCharacterIds.has(String(character.id || "").trim())
      );
    })
    .sort(
      (a, b) =>
        (a.character.lastSeenAt || a.character.updatedAt || 0) -
          (b.character.lastSeenAt || b.character.updatedAt || 0) ||
        a.characterId.localeCompare(b.characterId),
    );

  return waiting.length < DEFERRED_CHARACTER_PACKAGE_MIN
    ? []
    : waiting.slice(0, DEFERRED_CHARACTER_PACKAGE_MAX);
}

export function buildDeferredCharacterStateCandidates(
  members: DeferredCharacterPackageMember[],
): CharacterStateCandidatePlan[] {
  return members.slice(0, DEFERRED_CHARACTER_PACKAGE_MAX).map(({ characterId, character }, index) => {
    const rawState = String(character.currentStateLabel || character.activityTags?.[0] || "").trim();
    const stateLabel =
      rawState && !/^(在场|present|unknown)$/i.test(rawState)
        ? rawState.slice(0, 28)
        : fallbackActions[index % fallbackActions.length];
    const actionText = `${character.name}正在${stateLabel}。`;
    const safeId = characterId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(-24) || String(index + 1);
    return {
      id: `deferred_${index + 1}_${safeId}`.slice(0, 40),
      entityKind: "character",
      entityName: character.name,
      interactionMode: "dialogue",
      characterId,
      characterName: character.name,
      stateLabel,
      visualDescription: actionText,
      dialogueContext: actionText,
      interactionContext: actionText,
      initialInteractionText: actionText,
      initiallyActive: true,
    };
  });
}
