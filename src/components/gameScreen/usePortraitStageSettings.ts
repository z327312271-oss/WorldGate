import { normalizeWorldCharacterHeightCm } from "../../lib/worldCharacters";
import type { WorldPortraitStageSettings } from "../../types/game";
import { GameScreenProps } from "./GameScreen.types";
import { normalizePortraitStageSettings, getPortraitStageSettingsLookupKeys, characterProfileMatchKey } from "./characterPortraits";

type Inputs = Pick<GameScreenProps, "worldCharacters" | "updateWorldCharacterDossier" | "updateWorldExtensions">;

export function usePortraitStageSettings({ worldCharacters, updateWorldCharacterDossier, updateWorldExtensions }: Inputs) {
  const updatePortraitStageSettingsForCharacter = (
    characterKey: string,
    patch: Partial<WorldPortraitStageSettings>,
  ) => {
    if (!characterKey) return;
    const normalizedCharacterKey = characterProfileMatchKey(characterKey) || characterKey;
    const normalizedPatch =
      patch.heightCm === undefined
        ? patch
        : {
            ...patch,
            heightCm: normalizeWorldCharacterHeightCm(patch.heightCm),
          };
    if (normalizedPatch.heightCm !== undefined) {
      const matchingCharacter = Object.entries(worldCharacters).find(([id, character]) =>
        getPortraitStageSettingsLookupKeys({ ...character, id }).some(
          (key) => (characterProfileMatchKey(key) || key) === normalizedCharacterKey,
        ),
      );
      if (matchingCharacter) {
        updateWorldCharacterDossier(matchingCharacter[0], (current) => ({
          ...(current || matchingCharacter[1]),
          heightCm: normalizedPatch.heightCm,
        }));
      }
    }
    updateWorldExtensions((current) => {
      const currentSettings = normalizePortraitStageSettings(
        current.portraitStageSettingsByCharacterKey?.[normalizedCharacterKey] ||
          current.portraitStageSettingsByCharacterKey?.[characterKey],
      );
      return {
        ...current,
        portraitStageSettingsByCharacterKey: {
          ...(current.portraitStageSettingsByCharacterKey || {}),
          [normalizedCharacterKey]: normalizePortraitStageSettings({
            ...currentSettings,
            ...normalizedPatch,
          }),
        },
      };
    });
  };

  const resetPortraitStageSettingsForCharacter = (characterKey: string) => {
    if (!characterKey) return;
    const normalizedCharacterKey = characterProfileMatchKey(characterKey) || characterKey;
    updateWorldExtensions((current) => {
      const next = { ...(current.portraitStageSettingsByCharacterKey || {}) };
      delete next[characterKey];
      delete next[normalizedCharacterKey];
      return {
        ...current,
        portraitStageSettingsByCharacterKey: next,
      };
    });
  };

  return { updatePortraitStageSettingsForCharacter, resetPortraitStageSettingsForCharacter };
}
