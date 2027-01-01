import type { ScenarioCharacterProfile } from "../src/types/game";

export function isAiGeneratedCharacterDesignReference(ref?: { note?: string; prompt?: string }) {
  return String(ref?.note || "").trim().startsWith("AI 生成角色设计") || Boolean(String(ref?.prompt || "").trim());
}

// Send the selected person's drawing inputs only. Previous generations, animations,
// schedules and other characters can contain megabytes of unrelated media.
export function characterDesignInputs(profile: ScenarioCharacterProfile) {
  const { id, name, aliases, identity, role, characterSetting, appearance, visualPrompt, appearanceRules,
    characterDesignWebResearch, designReferenceImages, referenceImages } = profile;
  return {
    id, name, aliases, identity, role, characterSetting, appearance, visualPrompt, appearanceRules,
    characterDesignWebResearch,
    designReferenceImages: designReferenceImages?.slice(0, 3).map(({ id, image, note }) => ({ id, image, note })),
    referenceImages: referenceImages?.filter(ref => ref.image && !isAiGeneratedCharacterDesignReference(ref))
      .map(({ id, image, usage, note }) => ({ id, image, usage, note })),
  };
}
