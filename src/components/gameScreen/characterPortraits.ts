import { gameplayBasePortrait } from "../../lib/displayRepairs";
import {
  filterPortraitVariantsForSelectedReference,
  findWorldCharacterEntryForHotspot,
  getScenarioCharacterReferenceCalmPortrait,
  getSelectedScenarioCharacterReference,
  getWorldCharacterHeightScale,
} from "../../lib/worldCharacters";
import { getCharacterKeyForHotspot, getSelectedCharacterPortraitVariants } from "../../lib/characterDossiers";
import { CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET, normalizeCharacterPortraitMood } from "../../../shared/characterPortraitLibrary";
import type { Scenario, ScenarioCharacterProfile, ScenarioCharacterPortraitVariant, SceneHotspot, SceneEventParticipant, WorldCharacterState, WorldExtensions, WorldPortraitStageSettings, DialogueTurn } from "../../types/game";

export type SceneEventPortraitOption = NonNullable<SceneEventParticipant["portraitOptions"]>[number];

export function buildDialoguePages(history: DialogueTurn[]) {
  type DialoguePage = {
    id: string;
    characterText: string;
    responseRole: Exclude<DialogueTurn["role"], "player">;
    playerText?: string;
    createdAt: number;
    portraitVariantId?: string;
    portraitMood?: string;
  };

  return history
    .map((turn, index) => {
      if (turn.role === "player") return null;
      const playerTurn = history
        .slice(0, index)
        .reverse()
        .find((item) => item.role === "player");
      const page: DialoguePage = {
        id: turn.id,
        characterText: turn.text,
        responseRole: turn.role,
        playerText: playerTurn?.text,
        createdAt: turn.createdAt,
        portraitVariantId: turn.portraitVariantId,
        portraitMood: turn.portraitMood,
      };
      return page;
    })
    .filter((page): page is DialoguePage => Boolean(page));
}

export type DialoguePageView = ReturnType<typeof buildDialoguePages>[number];

export type PortraitLibraryDraft = {
  label: string;
  mood?: string;
  note: string;
};

export type DossierImagePreviewTarget = {
  src: string;
  label: string;
  note?: string;
} | null;

export const defaultPortraitLibraryDrafts: PortraitLibraryDraft[] = [
  { label: "平静", mood: "平静", note: "自然站姿，情绪稳定，适合普通对话" },
  { label: "开心", mood: "开心", note: "放松微笑，语气明亮，适合友好回应" },
  { label: "认真", mood: "认真", note: "目光专注，姿态收拢，适合说明关键信息" },
  { label: "害羞", mood: "害羞", note: "略微回避视线，动作拘谨，适合暧昧或被夸奖" },
  { label: "惊讶", mood: "惊讶", note: "睁大眼睛，动作停顿，适合突然事件" },
  { label: "警惕", mood: "警惕", note: "身体微侧，注意周围，适合危险或怀疑" },
  { label: "困惑", mood: "困惑", note: "轻微歪头或皱眉，适合不理解现状" },
  { label: "生气", mood: "生气", note: "表情压低，姿态强硬，适合冲突" },
  { label: "担心", mood: "担心", note: "眉眼紧张，手部收紧，适合关心或不安" },
  { label: "行动", mood: "行动", note: "身体准备移动，手部有动作，适合推动事件" },
];

export function getPortraitLibraryDraftText(count = 10) {
  return defaultPortraitLibraryDrafts
    .slice(0, Math.max(1, Math.min(20, count)))
    .map((draft) => `${draft.label}：${draft.note}`)
    .join("\n");
}

export function parsePortraitLibraryDrafts(text: string, count = 10): PortraitLibraryDraft[] {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const parsed = lines.map((line, index) => {
    const [rawLabel, ...rest] = line.split(/[：:]/);
    const hasLabel = rest.length > 0 && rawLabel.trim().length <= 18;
    const label = (hasLabel ? rawLabel : `差分 ${index + 1}`).trim() || `差分 ${index + 1}`;
    const note = (hasLabel ? rest.join("：") : line).trim() || label;
    return {
      label: label.slice(0, 28),
      mood: label.slice(0, 28),
      note: note.slice(0, 120),
    };
  });
  if (parsed.length) return parsed.slice(0, 20);
  return defaultPortraitLibraryDrafts.slice(0, Math.max(1, Math.min(20, count)));
}

export function formatPortraitLibraryRequest(drafts: PortraitLibraryDraft[]) {
  return drafts.map((draft) => `${draft.label}：${draft.note}`).join("\n");
}

export function readImageFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("读取图片失败"));
    reader.readAsDataURL(file);
  });
}

export function getPortraitLibraryCharacterKey(
  profile: ScenarioCharacterProfile | undefined,
  hotspot: SceneHotspot,
  worldCharacters?: Record<string, WorldCharacterState>,
) {
  const dossierKey = getCharacterKeyForHotspot(hotspot, worldCharacters);
  return characterProfileMatchKey(
    dossierKey ||
      profile?.id ||
      hotspot.characterId ||
      profile?.name ||
      hotspot.characterName ||
      hotspot.entityName ||
      hotspot.id,
  );
}

export const defaultPortraitStageSettings: Required<WorldPortraitStageSettings> = {
  heightCm: 170,
  scale: 1,
  offsetX: 0,
  offsetY: 0,
};

export const PORTRAIT_STAGE_HEIGHT_MIN = 100;

export const PORTRAIT_STAGE_HEIGHT_MAX = 240;

export const PORTRAIT_STAGE_SCALE_MIN = 0.45;

export const PORTRAIT_STAGE_SCALE_MAX = 2.2;

export const PORTRAIT_STAGE_OFFSET_X_MIN = -40;

export const PORTRAIT_STAGE_OFFSET_X_MAX = 40;

export const PORTRAIT_STAGE_OFFSET_Y_MIN = -80;

export const PORTRAIT_STAGE_OFFSET_Y_MAX = 80;

export function getPortraitStageHeightScale(heightCm: number) {
  return getWorldCharacterHeightScale(heightCm);
}

export function getPortraitStageFitScale(
  settings: Required<WorldPortraitStageSettings>,
  baseScale = 1,
  upwardPercent = 0,
) {
  const totalScale = Math.max(
    0.01,
    baseScale * settings.scale * getPortraitStageHeightScale(settings.heightCm),
  );
  const offsetRisk = Math.max(0, -settings.offsetY) / 100;
  const safeVisibleRatio = clampPortraitStageNumber(
    0.96 + Math.max(0, upwardPercent) / 100 - offsetRisk * 0.28,
    0.82,
    1.36,
    0.96,
  );
  return Math.min(1, safeVisibleRatio / totalScale);
}

export function clampPortraitStageNumber(
  value: number | undefined,
  min: number,
  max: number,
  fallback: number,
) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}

export function normalizePortraitStageSettings(
  settings?: WorldPortraitStageSettings,
): Required<WorldPortraitStageSettings> {
  return {
    heightCm: clampPortraitStageNumber(
      settings?.heightCm,
      PORTRAIT_STAGE_HEIGHT_MIN,
      PORTRAIT_STAGE_HEIGHT_MAX,
      defaultPortraitStageSettings.heightCm,
    ),
    scale: clampPortraitStageNumber(
      settings?.scale,
      PORTRAIT_STAGE_SCALE_MIN,
      PORTRAIT_STAGE_SCALE_MAX,
      defaultPortraitStageSettings.scale,
    ),
    offsetX: clampPortraitStageNumber(
      settings?.offsetX,
      PORTRAIT_STAGE_OFFSET_X_MIN,
      PORTRAIT_STAGE_OFFSET_X_MAX,
      defaultPortraitStageSettings.offsetX,
    ),
    offsetY: clampPortraitStageNumber(
      settings?.offsetY,
      PORTRAIT_STAGE_OFFSET_Y_MIN,
      PORTRAIT_STAGE_OFFSET_Y_MAX,
      defaultPortraitStageSettings.offsetY,
    ),
  };
}

export function getPortraitStageSettingsCharacterKey(
  character: Pick<WorldCharacterState, "id" | "name" | "profileId"> | null | undefined,
) {
  return characterProfileMatchKey(character?.id || character?.profileId || character?.name || "");
}

export function getPortraitStageSettingsLookupKeys(
  character: Pick<WorldCharacterState, "id" | "name" | "profileId"> | null | undefined,
) {
  const rawKeys = [character?.id, character?.profileId, character?.name]
    .map((value) => String(value || "").trim())
    .filter(Boolean);
  const normalizedKeys = rawKeys.map((value) => characterProfileMatchKey(value)).filter(Boolean);
  return Array.from(new Set([...normalizedKeys, ...rawKeys]));
}

export function getPortraitStageSettingsForCharacterFromRecord(
  record: Record<string, WorldPortraitStageSettings> | undefined,
  character: Pick<WorldCharacterState, "id" | "name" | "profileId" | "heightCm"> | null | undefined,
) {
  const keys = getPortraitStageSettingsLookupKeys(character);
  const matchedKey = keys.find((key) => Boolean(record?.[key]));
  const legacySettings = matchedKey ? record?.[matchedKey] : undefined;
  return normalizePortraitStageSettings({
    ...(legacySettings || {}),
    heightCm: character?.heightCm ?? legacySettings?.heightCm,
  });
}

export function inferPortraitMoodFromText(text: string) {
  const value = String(text || "");
  const rules: Array<[RegExp, string]> = [
    [/害羞|脸红|不好意思|羞|暧昧|告白|低着头/, "害羞"],
    [/开心|高兴|笑|愉快|轻松|谢谢|感谢/, "开心"],
    [/惊讶|震惊|吓|突然|愣住|睁大/, "惊讶"],
    [/生气|愤怒|恼火|不满|吵|质问/, "生气"],
    [/担心|害怕|焦急|紧张|不安|危险|小心/, "担心"],
    [/警惕|怀疑|戒备|盯着|压低声音|风险/, "警惕"],
    [/困惑|疑惑|不解|为什么|怎么会|歪头/, "困惑"],
    [/认真|严肃|说明|解释|线索|调查|确认|记录|问事|参拜|打听/, "认真"],
    [/行动|走|拉|推|拿|递|按|打开|检查|靠近|工具箱|拿走|供奉箱|赛钱箱/, "行动"],
  ];
  return rules.find(([pattern]) => pattern.test(value))?.[1];
}

export function characterProfileMatchKey(value: unknown) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s"'“”‘’《》<>【】[\]（）()]+/g, "");
}

export function getCharacterProfileAliasKeys(profile: ScenarioCharacterProfile) {
  return String(profile.aliases || "")
    .split(/[，,、/|；;\n]/)
    .map((alias) => characterProfileMatchKey(alias))
    .filter(Boolean);
}

export function findScenarioCharacterProfileForHotspot(
  scenario: Scenario,
  hotspot: SceneHotspot,
): ScenarioCharacterProfile | undefined {
  if (hotspot.entityKind && hotspot.entityKind !== "character") return undefined;
  const profiles = scenario.characterProfiles || [];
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

export function getDialoguePortraitVariants(
  profile: ScenarioCharacterProfile | undefined,
  hotspot: SceneHotspot,
  _worldExtensions?: WorldExtensions,
  worldCharacters?: Record<string, WorldCharacterState>,
): ScenarioCharacterPortraitVariant[] {
  const characterKey = getCharacterKeyForHotspot(hotspot, worldCharacters);
  const dossierCharacter = characterKey ? worldCharacters?.[characterKey] : undefined;
  const dossierVariants = characterKey
    ? getSelectedCharacterPortraitVariants(dossierCharacter)
    : [];
  if (dossierVariants.length > 0) return dossierVariants;

  const selectedRef = getSelectedScenarioCharacterReference(profile, dossierCharacter);
  const baseVariants = filterPortraitVariantsForSelectedReference(
    profile?.portraitVariants,
    selectedRef?.id,
  ).map((variant) => ({
    ...variant,
    note: variant.cutoutImage ? variant.note || "已抠图立绘" : variant.note,
  }));
  const calm = getScenarioCharacterReferenceCalmPortrait(profile, selectedRef?.id, dossierCharacter);
  return calm ? [calm, ...baseVariants.filter((variant) => variant.id !== calm.id)] : baseVariants;
}

export function buildSceneEventPortraitOptions(
  variants: ScenarioCharacterPortraitVariant[],
): SceneEventParticipant["portraitOptions"] {
  return variants
    .filter((variant) => Boolean(variant.id))
    .slice(0, CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET)
    .map((variant) => ({
      id: variant.id,
      label: (variant.label || variant.mood || "立绘").slice(0, 40),
      mood: variant.mood?.slice(0, 40),
      image: variant.image,
      cutoutImage: variant.cutoutImage,
      note: variant.note?.slice(0, 120),
    }));
}

export function optionToPortraitVariant(
  option: SceneEventPortraitOption,
): ScenarioCharacterPortraitVariant | null {
  const id = String(option?.id || "").trim();
  const image = String(option?.image || option?.cutoutImage || "").trim();
  if (!id || !image) return null;
  return {
    id,
    label: String(option.label || option.mood || "立绘").slice(0, 40),
    mood: option.mood?.slice(0, 40),
    image,
    cutoutImage: option.cutoutImage,
    note: option.note?.slice(0, 120),
  };
}

export function getParticipantPortraitOptionVariants(
  participant: SceneEventParticipant,
): ScenarioCharacterPortraitVariant[] {
  return (participant.portraitOptions || [])
    .map(optionToPortraitVariant)
    .filter((variant): variant is ScenarioCharacterPortraitVariant => Boolean(variant));
}

export function getPortraitMoodMatchKeys(value: unknown) {
  const key = characterProfileMatchKey(value);
  if (!key) return [];
  const aliases: Record<string, string[]> = {
    害羞: ["shy", "soft", "bashful", "blush"],
    开心: ["happy", "smile", "soft", "grin"],
    惊讶: ["surprised", "surprise", "alert"],
    生气: ["angry", "annoyed", "mad"],
    担心: ["worried", "worry", "nervous"],
    警惕: ["alert", "guard", "defensive", "watch"],
    困惑: ["confused", "thinking", "think"],
    认真: ["focused", "focus", "serious", "thinking"],
    行动: ["action", "alert", "trade", "use"],
    交易: ["trade", "grin"],
    微笑: ["smile", "soft", "happy"],
  };
  return [key, ...(aliases[key] || []).map((item) => characterProfileMatchKey(item)).filter(Boolean)];
}

export function resolveDialoguePortraitVariant(
  profile: ScenarioCharacterProfile | undefined,
  hotspot: SceneHotspot,
  page: DialoguePageView | null,
  worldExtensions?: WorldExtensions,
  worldCharacters?: Record<string, WorldCharacterState>,
): ScenarioCharacterPortraitVariant | null {
  const characterEntry = findWorldCharacterEntryForHotspot(hotspot, worldCharacters);
  const base = gameplayBasePortrait(profile, characterEntry?.[1]);
  if (base) return base;
  const variants = getDialoguePortraitVariants(profile, hotspot, worldExtensions, worldCharacters);
  if (!variants.length) return null;
  const preferredId =
    page?.portraitVariantId ||
    characterEntry?.[1]?.activePortraitVariantId ||
    hotspot.activePortraitVariantId;
  const preferredMood =
    page?.portraitMood ||
    characterEntry?.[1]?.activePortraitMood ||
    hotspot.activePortraitMood;
  const canonicalMood = normalizeCharacterPortraitMood(preferredMood);
  return (
    variants.find((variant) => variant.id === preferredId) ||
    (canonicalMood
      ? variants.find((variant) =>
          [variant.mood, variant.label].some((value) => normalizeCharacterPortraitMood(value) === canonicalMood),
        )
      : null) ||
    variants.find((variant) => characterProfileMatchKey(variant.mood) === characterProfileMatchKey(preferredMood)) ||
    variants.find((variant) =>
      [variant.mood, variant.label].some((value) => normalizeCharacterPortraitMood(value) === "平静"),
    ) ||
    variants[0] ||
    null
  );
}

export function resolvePortraitVariantFromMoodOrId(
  variants: ScenarioCharacterPortraitVariant[],
  options: { id?: string; mood?: string; text?: string },
): ScenarioCharacterPortraitVariant | null {
  if (!variants.length) return null;
  const id = String(options.id || "").trim();
  if (id) {
    const byId = variants.find((variant) => variant.id === id);
    if (byId) return byId;
  }

  const moodKeys = getPortraitMoodMatchKeys(options.mood || inferPortraitMoodFromText(options.text || ""));
  const canonicalMood = normalizeCharacterPortraitMood(options.mood || inferPortraitMoodFromText(options.text || ""));
  if (canonicalMood) {
    const byCanonicalMood = variants.find((variant) =>
      [variant.mood, variant.label].some((value) => normalizeCharacterPortraitMood(value) === canonicalMood),
    );
    if (byCanonicalMood) return byCanonicalMood;
  }
  if (moodKeys.length) {
    const byMood = variants.find((variant) => {
      const keys = [variant.mood, variant.label, variant.note]
        .map((value) => characterProfileMatchKey(value))
        .filter(Boolean);
      return keys.some((key) =>
        moodKeys.some((moodKey) => key === moodKey || key.includes(moodKey) || moodKey.includes(key)),
      );
    });
    if (byMood) return byMood;
  }

  return null;
}
