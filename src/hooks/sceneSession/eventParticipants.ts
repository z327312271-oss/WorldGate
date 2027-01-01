import type {
  ActionResolution,
  Scenario,
  SceneEventParticipant,
  SceneHotspot,
  SceneSnapshot,
  WorldCharacterState,
} from "../../types/game";
import { characterProfileMatchKey, findScenarioCharacterProfile } from "./characterLookup";
import { createWorldCharacterId, findWorldCharacterEntryForHotspot } from "../../lib/worldCharacters";

type SceneEventStatusTarget = {
  participantId?: string;
  characterId?: string | null;
  characterName?: string | null;
};

function participantMatchesHotspot(
  participant: SceneEventParticipant,
  hotspot: SceneHotspot,
) {
  if (participant.hotspotId && participant.hotspotId === hotspot.id) return true;

  const participantCharacterKey = characterProfileMatchKey(participant.characterId);
  const participantNameKey = characterProfileMatchKey(participant.name);
  const hotspotKeys = [
    hotspot.characterId,
    hotspot.characterName,
    hotspot.entityName,
    hotspot.label?.replace(/^(互动|对话|查看|操作|应对)\s*/, ""),
  ]
    .map((value) => characterProfileMatchKey(value))
    .filter(Boolean);

  return hotspotKeys.some(
    (key) =>
      key === participantCharacterKey ||
      key === participantNameKey ||
      (participantNameKey && key.includes(participantNameKey)) ||
      (participantNameKey && participantNameKey.includes(key)),
  );
}

export function resolveSceneEventParticipantHotspot(
  scene: SceneSnapshot,
  participant?: SceneEventParticipant | null,
) {
  if (!participant) return null;
  const hotspots = scene.hotspots || [];
  if (participant.hotspotId) {
    const exact = hotspots.find((hotspot) => hotspot.id === participant.hotspotId);
    if (exact) return exact;
  }
  return hotspots.find((hotspot) => participantMatchesHotspot(participant, hotspot)) || null;
}

function resolveSceneEventStatusTarget({
  scene,
  scenario,
  participants,
  update,
  worldCharacters,
  fallback,
}: {
  scene: SceneSnapshot;
  scenario: Scenario | null | undefined;
  participants?: SceneEventParticipant[];
  update: ActionResolution["statusUpdates"][number];
  worldCharacters: Record<string, WorldCharacterState>;
  fallback: SceneEventStatusTarget;
}): SceneEventStatusTarget {
  const participantKey = characterProfileMatchKey(update.targetParticipantId);
  const characterIdKey = characterProfileMatchKey(update.targetCharacterId);
  const characterNameKey = characterProfileMatchKey(update.targetCharacterName);
  const participant =
    (participants || []).find((item) => {
      if (participantKey && characterProfileMatchKey(item.id) === participantKey) return true;
      if (characterIdKey && characterProfileMatchKey(item.characterId) === characterIdKey) return true;
      if (characterNameKey && characterProfileMatchKey(item.name) === characterNameKey) return true;
      return false;
    }) || null;
  if (!participant || participant.kind !== "character") {
    return {
      participantId: update.targetParticipantId || fallback.participantId,
      characterId: update.targetCharacterId || fallback.characterId,
      characterName: update.targetCharacterName || fallback.characterName,
    };
  }

  const participantHotspot = resolveSceneEventParticipantHotspot(scene, participant);
  const profile = participantHotspot
    ? findScenarioCharacterProfile(scenario, participantHotspot)
    : undefined;
  const name =
    update.targetCharacterName ||
    participant.name ||
    participantHotspot?.characterName ||
    participantHotspot?.entityName ||
    profile?.name ||
    fallback.characterName ||
    "角色";
  const characterEntry = participantHotspot
    ? findWorldCharacterEntryForHotspot(participantHotspot, worldCharacters)
    : null;
  return {
    participantId: participant.id,
    characterId:
      update.targetCharacterId ||
      characterEntry?.[0] ||
      participant.characterId ||
      participantHotspot?.characterId ||
      profile?.id ||
      createWorldCharacterId(name),
    characterName: name,
  };
}

export function resolveSceneEventStatusUpdateTargets({
  scene,
  scenario,
  participants,
  updates,
  worldCharacters,
  fallback,
}: {
  scene: SceneSnapshot;
  scenario: Scenario | null | undefined;
  participants?: SceneEventParticipant[];
  updates: ActionResolution["statusUpdates"] | null | undefined;
  worldCharacters: Record<string, WorldCharacterState>;
  fallback: SceneEventStatusTarget;
}): ActionResolution["statusUpdates"] {
  if (!updates?.length) return [];
  return updates.map((update) => {
    if (!update.targetParticipantId && !update.targetCharacterId && !update.targetCharacterName) {
      return update;
    }
    const target = resolveSceneEventStatusTarget({
      scene,
      scenario,
      participants,
      update,
      worldCharacters,
      fallback,
    });
    return {
      ...update,
      targetParticipantId: target.participantId || update.targetParticipantId,
      targetCharacterId: target.characterId || update.targetCharacterId,
      targetCharacterName: target.characterName || update.targetCharacterName,
    };
  });
}
