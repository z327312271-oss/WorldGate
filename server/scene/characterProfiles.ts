// Extracted from ../routes/sceneRoutes.ts without behavior changes.
import { IMAGE_STYLE_REFERENCE_INPUTS_ENABLED } from "../../src/lib/imagePromptRules";
import { cleanWorldText, normalizeWorldArray, getDialogueActorKeys, characterProfileMatchKey, getFocusedInteractionEntityKind, clampNumber } from "./worldState";

export function normalizeScenarioSeedLocations(reqBody: any) {
  const source = Array.isArray(reqBody?.scenarioSeedLocations)
    ? reqBody.scenarioSeedLocations
    : String(reqBody?.scenarioSeedLocations || "").split(/\r?\n/);
  const used = new Set<string>();
  return source
    .map((item: any) => String(item || "").trim())
    .filter(Boolean)
    .filter((item: string) => {
      const key = item.toLowerCase();
      if (used.has(key)) return false;
      used.add(key);
      return true;
    })
    .slice(0, 30);
}

export function normalizeScenarioPresetLocations(reqBody: any) {
  const source = Array.isArray(reqBody?.scenarioPresetLocations)
    ? reqBody.scenarioPresetLocations
    : [];
  const used = new Set<string>();
  return source
    .map((item: any, index: number) => {
      const fromText = typeof item === "string";
      const name = String(fromText ? item : item?.name || "")
        .trim()
        .slice(0, 80);
      if (!name) return null;
      const rawId = String(fromText ? "" : item?.id || "").trim();
      const id = rawId || `preset_location_${index + 1}`;
      const key = id.toLowerCase();
      if (used.has(key)) return null;
      used.add(key);
      const x = Number(fromText ? 0 : item?.x);
      const y = Number(fromText ? 0 : item?.y);
      const z = Number(fromText ? 0 : item?.z);
      const connections = Array.isArray(item?.connections)
        ? item.connections
            .map((connection: any) =>
              String(connection || "")
                .trim()
                .slice(0, 80),
            )
            .filter(Boolean)
            .slice(0, 8)
        : [];
      return {
        id: id.slice(0, 80),
        name,
        description: String(fromText ? "" : item?.description || "")
          .trim()
          .slice(0, 240),
        role: String(fromText ? "other" : item?.role || "other")
          .trim()
          .slice(0, 40),
        x: Number.isFinite(x) ? Math.max(-8, Math.min(8, x)) : 0,
        y: Number.isFinite(y) ? Math.max(-8, Math.min(8, y)) : 0,
        z: Number.isFinite(z) ? Number(z.toFixed(2)) : 0,
        floorLabel: String(fromText ? "" : item?.floorLabel || "")
          .trim()
          .slice(0, 80),
        connections,
        openingMode: [
          "auto",
          "natural_panorama",
          "state_package",
          "seed_only",
        ].includes(String(fromText ? "" : item?.openingMode || "").trim())
          ? String(item.openingMode).trim()
          : undefined,
        openingPriority: ["core", "nearby", "optional"].includes(
          String(fromText ? "" : item?.openingPriority || "").trim(),
        )
          ? String(item.openingPriority).trim()
          : undefined,
        interactionFocus: String(fromText ? "" : item?.interactionFocus || "")
          .trim()
          .slice(0, 240),
        navigationHint: String(fromText ? "" : item?.navigationHint || "")
          .trim()
          .slice(0, 240),
      };
    })
    .filter(Boolean)
    .slice(0, 30);
}

export function buildScenarioStructurePrompt(reqBody: any) {
  const playerIdentity = String(reqBody?.scenarioPlayerIdentity || "")
    .trim()
    .slice(0, 800);
  const startingLocation = String(reqBody?.scenarioStartingLocation || "")
    .trim()
    .slice(0, 500);
  const mainObjective = String(reqBody?.scenarioMainObjective || "")
    .trim()
    .slice(0, 800);
  const economyGuide = String(reqBody?.scenarioEconomyGuide || "")
    .trim()
    .slice(0, 3000);
  const locationDesignGuide = String(reqBody?.scenarioLocationDesignGuide || "")
    .trim()
    .slice(0, 1600);
  const seedLocations = normalizeScenarioSeedLocations(reqBody);
  const presetLocations = normalizeScenarioPresetLocations(reqBody);
  const equipmentSlots = normalizeWorldArray(
    reqBody?.scenarioEquipmentSlots,
    12,
  )
    .map((slot: any) => ({
      id: cleanWorldText(slot?.id, 80),
      label: cleanWorldText(slot?.label, 40),
      description: cleanWorldText(slot?.description, 180),
    }))
    .filter((slot: any) => slot.id && slot.label);
  const itemDefinitions = normalizeWorldArray(
    reqBody?.scenarioItemDefinitions,
    40,
  )
    .map((item: any) => ({
      id: cleanWorldText(item?.id, 80),
      name: cleanWorldText(item?.name, 80),
      type: cleanWorldText(item?.type || "common", 30),
      description: cleanWorldText(item?.description, 260),
      usable: item?.usable === true || undefined,
      consumeOnUse: item?.consumeOnUse === true || undefined,
      equipSlotId: cleanWorldText(item?.equipSlotId, 80),
    }))
    .filter((item: any) => item.id && item.name);

  if (
    !playerIdentity &&
    !startingLocation &&
    !mainObjective &&
    !economyGuide &&
    !locationDesignGuide &&
    seedLocations.length === 0 &&
    presetLocations.length === 0 &&
    equipmentSlots.length === 0 &&
    itemDefinitions.length === 0
  ) {
    return "World card structure: none.";
  }

  return [
    "World card structure:",
    JSON.stringify({
      playerIdentity: playerIdentity || undefined,
      startingLocation: startingLocation || undefined,
      seedLocations,
      presetLocations,
      mainObjective: mainObjective || undefined,
      economyGuide: economyGuide || undefined,
      locationDesignGuide: locationDesignGuide || undefined,
      equipmentSlots,
      itemDefinitions,
    }),
    "World card structure rules:",
    "- Treat playerIdentity as the durable player role and ability/permission context. Keep narration and available actions consistent with it.",
    "- If this is the opening scene, strongly anchor it at startingLocation when provided.",
    "- Treat seedLocations as reusable location seeds and known places in this card. Use them for continuity, map names, destination hints, and future generated locations when they fit the player's action.",
    "- Treat presetLocations as author-defined known map anchors. Use their names, roles, descriptions, and connections for continuity, destination hints, return routes, and locationKey/title choices when they fit the player's action.",
    "- For presetLocations, x/y/z/floorLabel describe the author's 3D map blueprint. z is a free spatial height coordinate, not a fixed floor enum or literal floor count. Use floorLabel for the in-world layer name when it matters.",
    "- For presetLocations, openingMode/openingPriority/interactionFocus/navigationHint are authoring intent for the opening world package. Respect them when choosing whether a location should behave like a navigation panorama or a concrete interactive state-package scene.",
    "- Treat locationDesignGuide as the author's global location design bible. Use it to diversify names, local visual details, route affordances, everyday traces, interaction subjects, repeated motifs, and forbidden repetitions across all newly generated locations.",
    "- Treat mainObjective as the player's current high-level motive. Do not end every scene by restating it, but keep generated options, clues, and status updates oriented toward it.",
    "- Treat economyGuide as scale guidance for wages and ordinary prices. It never settles a transaction: every generated price, payment, or reward must still be persisted as a concrete numeric money rule or world update.",
    "- equipmentSlots and itemDefinitions are the author-approved mechanical catalog. When a registered item appears, is picked up, or is awarded, reuse its exact id, name, and type. Unlisted story props remain narrative-only.",
    "- Item use and equipment modifiers are settled deterministically by the game. Do not invent extra numeric effects, durability, crafting, item sets, or NPC equipment in prose or worldUpdates.",
  ].join("\n");
}

export type NormalizedCharacterReferenceImage = {
  id: string;
  image: string;
  usage: string;
  note: string;
};

export type NormalizedCharacterProfile = {
  id: string;
  name: string;
  aliases: string;
  heightCm: number;
  role: string;
  description: string;
  characterSetting?: string;
  appearWhen: string;
  avoidWhen: string;
  hardRules: string;
  softRules: string;
  requiredStateTags: string;
  blockedStateTags: string;
  appearance: string;
  visualPrompt: string;
  personality: string;
  speakingStyle: string;
  speechExamples: string[];
  dossierNotes: string;
  presenceRules: string;
  activityLocations: Array<{
    title: string;
    weight: number;
    source: string;
  }>;
  appearanceRules: string;
  selectedReferenceId: string;
  referenceImages: NormalizedCharacterReferenceImage[];
};

export function normalizeCharacterProfileId(value: unknown, fallback: string) {
  const text = String(value || "").trim();
  const normalized = text
    .replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5]+/g, "_")
    .slice(0, 48);
  return normalized || fallback;
}

export function normalizeScenarioCharacterProfiles(
  reqBody: any,
): NormalizedCharacterProfile[] {
  const scenarioSource = Array.isArray(reqBody?.scenarioCharacterProfiles)
    ? reqBody.scenarioCharacterProfiles
    : [];
  const focusedProfile =
    reqBody?.dialogueCharacterProfile &&
    typeof reqBody.dialogueCharacterProfile === "object"
      ? reqBody.dialogueCharacterProfile
      : null;
  const focusedKeys = focusedProfile
    ? [focusedProfile.id, focusedProfile.name]
        .map((value) => characterProfileMatchKey(value))
        .filter(Boolean)
    : [];
  const source = focusedProfile
    ? [
        focusedProfile,
        ...scenarioSource.filter((profile: any) => {
          const keys = [profile?.id, profile?.name]
            .map((value) => characterProfileMatchKey(value))
            .filter(Boolean);
          return !keys.some((key) => focusedKeys.includes(key));
        }),
      ]
    : scenarioSource;
  return source
    .slice(0, 24)
    .map((profile: any, index: number) => {
      const name = String(profile?.name || "")
        .trim()
        .slice(0, 40);
      if (!name) return null;
      const id = normalizeCharacterProfileId(
        profile?.id,
        `character_${index + 1}`,
      );
      const referenceImages = Array.isArray(profile?.referenceImages)
        ? profile.referenceImages
            .filter(
              (ref: any) =>
                IMAGE_STYLE_REFERENCE_INPUTS_ENABLED ||
                String(ref?.usage || "")
                  .trim()
                  .toLowerCase() !== "style",
            )
            .slice(0, 4)
            .map((ref: any, refIndex: number) => {
              const image = String(ref?.image || ref?.cutoutImage || "").trim();
              if (!image) return null;
              return {
                id: normalizeCharacterProfileId(
                  ref?.id,
                  `${id}_ref_${refIndex + 1}`,
                ),
                image,
                usage:
                  String(ref?.usage || "identity")
                    .trim()
                    .slice(0, 24) || "identity",
                note: String(ref?.note || "")
                  .trim()
                  .slice(0, 160),
              };
            })
            .filter(Boolean)
        : [];
      return {
        id,
        name,
        aliases: String(profile?.aliases || "")
          .trim()
          .slice(0, 160),
        heightCm: Math.round(
          clampNumber(
            Number(
              profile?.heightCm ?? profile?.portraitStageSettings?.heightCm,
            ) || 170,
            100,
            240,
          ),
        ),
        role: String(profile?.role || "")
          .trim()
          .slice(0, 180),
        description: String(profile?.description || "")
          .trim()
          .slice(0, 600),
        characterSetting: String(profile?.characterSetting || "")
          .trim()
          .slice(0, 4000),
        appearWhen: String(profile?.appearWhen || "")
          .trim()
          .slice(0, 420),
        avoidWhen: String(profile?.avoidWhen || "")
          .trim()
          .slice(0, 420),
        hardRules: String(profile?.hardRules || "")
          .trim()
          .slice(0, 420),
        softRules: String(profile?.softRules || "")
          .trim()
          .slice(0, 420),
        requiredStateTags: String(profile?.requiredStateTags || "")
          .trim()
          .slice(0, 260),
        blockedStateTags: String(profile?.blockedStateTags || "")
          .trim()
          .slice(0, 260),
        appearance: String(profile?.appearance || "")
          .trim()
          .slice(0, 600),
        visualPrompt: String(profile?.visualPrompt || "")
          .trim()
          .slice(0, 700),
        personality: String(profile?.personality || "")
          .trim()
          .slice(0, 1600),
        speakingStyle: String(profile?.speakingStyle || "")
          .trim()
          .slice(0, 1200),
        speechExamples: (Array.isArray(profile?.speechExamples)
          ? profile.speechExamples
          : []
        )
          .map((line: unknown) =>
            String(line || "")
              .trim()
              .slice(0, 360),
          )
          .filter(Boolean)
          .slice(0, 8),
        dossierNotes: String(profile?.dossierNotes || "")
          .trim()
          .slice(0, 1600),
        presenceRules: String(profile?.presenceRules || "")
          .trim()
          .slice(0, 360),
        activityLocations: (Array.isArray(profile?.activityLocations)
          ? profile.activityLocations
          : []
        )
          .map((location: any) => ({
            title: String(location?.title || "")
              .trim()
              .slice(0, 120),
            weight: Math.round(
              clampNumber(Number(location?.weight) || 1, 1, 1000),
            ),
            source: String(location?.source || "scene")
              .trim()
              .slice(0, 24),
          }))
          .filter((location: any) => location.title)
          .slice(0, 16),
        appearanceRules: String(profile?.appearanceRules || "")
          .trim()
          .slice(0, 420),
        selectedReferenceId: normalizeCharacterProfileId(
          profile?.artProfile?.selectedReferenceId ||
            profile?.selectedReferenceId,
          "",
        ),
        referenceImages,
      } as NormalizedCharacterProfile;
    })
    .filter(Boolean) as NormalizedCharacterProfile[];
}

export function getProfileAliasKeys(profile: NormalizedCharacterProfile) {
  return String(profile.aliases || "")
    .split(/[，,、/|；;\n]/)
    .map((alias) => characterProfileMatchKey(alias))
    .filter(Boolean);
}

export function profileMatchesAnyActorKey(
  profile: NormalizedCharacterProfile,
  actorKeys: string[],
) {
  if (actorKeys.length === 0) return false;
  const profileKeys = [
    characterProfileMatchKey(profile.id),
    characterProfileMatchKey(profile.name),
    ...getProfileAliasKeys(profile),
  ].filter(Boolean);
  return actorKeys.some((actorKey) => profileKeys.includes(actorKey));
}

export function buildCharacterProfilesPrompt(
  reqBody: any,
  mode: "story" | "dialogue" | "region" | "character_package" = "story",
) {
  const profiles = normalizeScenarioCharacterProfiles(reqBody);
  if (profiles.length === 0) {
    return "Character dossiers: none.";
  }

  const actorKeys = mode === "dialogue" ? getDialogueActorKeys(reqBody) : [];
  const actorProfiles =
    mode === "dialogue"
      ? profiles.filter((profile) =>
          profileMatchesAnyActorKey(profile, actorKeys),
        )
      : profiles;
  const backgroundProfiles =
    mode === "dialogue"
      ? profiles.filter(
          (profile) => !profileMatchesAnyActorKey(profile, actorKeys),
        )
      : [];
  const promptProfiles =
    mode === "dialogue"
      ? actorProfiles.length
        ? actorProfiles
        : []
      : profiles;
  if (mode === "dialogue" && promptProfiles.length === 0) {
    return [
      "没有找到眼前这个人物的档案。",
      "不要借用其他人物的性格、记忆、关系或说话方式；只根据当前现场写保守、有限的回应。",
    ].join("\n");
  }

  const compactProfiles = promptProfiles.map((profile) => ({
    characterId: profile.id,
    name: profile.name,
    aliases: profile.aliases,
    heightCm: profile.heightCm,
    role: profile.role,
    description: profile.description,
    appearWhen: profile.appearWhen,
    avoidWhen: profile.avoidWhen,
    hardRules: profile.hardRules,
    softRules: profile.softRules,
    requiredStateTags: profile.requiredStateTags,
    blockedStateTags: profile.blockedStateTags,
    appearance: profile.appearance,
    personality: profile.personality,
    speakingStyle: profile.speakingStyle,
    speechExamples: profile.speechExamples,
    dossierNotes: profile.dossierNotes,
    presenceRules: profile.presenceRules,
    activityLocations: profile.activityLocations.length
      ? profile.activityLocations.map((location) => ({
          name: location.title,
          tendency:
            location.source === "home"
              ? "主要活动地点"
              : location.weight >= 80
                ? "经常前往"
                : location.weight >= 50
                  ? "有时前往"
                  : "偶尔前往",
        }))
      : undefined,
    appearanceRules: profile.appearanceRules,
    referenceImages: profile.referenceImages.map((ref) => ({
      id: ref.id,
      usage: ref.usage,
      note: ref.note,
    })),
  }));

  const compactBackgroundProfiles = backgroundProfiles
    .slice(0, 18)
    .map((profile) => ({
      characterId: profile.id,
      name: profile.name,
      aliases: profile.aliases,
      role: profile.role,
      publicDescription: profile.description,
    }));

  const modeRule =
    mode === "character_package"
      ? "- When planning a dossier character, set characterId exactly to the dossier characterId. Use generic characters only when no dossier character fits."
      : mode === "dialogue"
        ? "- Detailed dossiers are limited to the focused and stage-relevant characters. Each speaker may use only their own dossier as self/role canon."
        : "- Use dossiers as durable canon for plot, scene arrangement, character reactions, options, and imagePrompt details. Do not force every dossier character to appear.";

  if (mode === "dialogue") {
    return [
      "这个人物的长期档案：",
      JSON.stringify(compactProfiles),
      compactBackgroundProfiles.length
        ? "其他人物的公开姓名索引，仅用于辨认名字：\n" +
          JSON.stringify(compactBackgroundProfiles)
        : "",
      "把档案当作演员理解人物的依据，不要在回答中复述字段或性格标签，也不要照抄情境例句。",
      "其他人物的公开索引不是当前人物的记忆；只有档案、当前关系、亲历事实、现场或对话历史提供了依据时，他才能谈到那些人。",
      "presenceRules 说明人物为什么适合在某类地方出现。activityLocations 是这个人物自己知道的平常活动范围；玩家问他通常在哪里、常去哪里或可以去哪里找他时，可以依据名称和主要、经常、有时、偶尔的倾向自然回答。不要说出数值权重、内部 id、提示词或系统安排，也不要把可能活动的地方说成当前一定身处、固定职责或必定出现。appearance 和 appearanceRules 只保证同一个人的外貌一致，不需要在普通回答中描述。",
    ]
      .filter(Boolean)
      .join("\n");
  }

  return [
    "Character dossiers:",
    JSON.stringify(compactProfiles),
    "Character dossier rules:",
    modeRule,
    "- Respect presenceRules: if a dossier says the character should not appear in this context, do not summon them.",
    "- Treat appearWhen and avoidWhen as creator-authored appearance guidance. Use hardRules as strong constraints. softRules may be used for mentions, traces, distant appearances, or indirect presence.",
    "- requiredStateTags and blockedStateTags are machine-checkable state markers; do not ignore them when planning dossier characters.",
    "- Respect appearanceRules and appearance when describing or asking image models to draw the character.",
    "- Dossier reference image ids are not player-facing. They are only anchors for model routing and visual consistency.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildActorPerspectivePrompt(
  reqBody: any,
  mode: "dialogue" | "directed_event_turn",
) {
  const actorName = String(
    reqBody?.hotspot?.entityName ||
      reqBody?.hotspot?.characterName ||
      reqBody?.entityName ||
      reqBody?.characterName ||
      "当前互动对象",
  ).trim();
  if (getFocusedInteractionEntityKind(reqBody) !== "character") {
    return [
      "Stage character perspective:",
      "- A character joining this object interaction may use only their own dossier, memory, relationship, visible facts, and what the player said.",
      "- Do not reveal hidden plans, another character's private memory, or unwitnessed events.",
    ].join("\n");
  }
  const isDirectedEvent = mode === "directed_event_turn";
  if (!isDirectedEvent) {
    return [
      "眼前的人是" + (actorName || "当前互动对象") + "。",
      "他可以使用自己的档案、自己的关系和记忆、当前现场能看见的事实、玩家曾经当面告诉他的事，以及这个世界的公共常识。",
      "如果资料没有说明他知道某件事，就按不知道处理。他不能读取其他人的私密记忆、幕后安排、未来计划，也不能知道自己没有目击且没人告诉他的异地事件。",
      "档案中明确存在的旧关系要保留；没有依据时，不要擅自把两个人写成熟人，可以表现为不确定、听过传闻或第一次见面。",
    ].join("\n");
  }
  return [
    "Actor perspective gate v1:",
    `- Current actor/target: ${actorName || "当前互动对象"}.`,
    "- Default stance: if the prompt does not prove this actor knows a fact, treat it as unknown to the actor.",
    "- The actor may use: its own detailed dossier, its own runtime relationship/memory/location, facts visible in the current scene/hotspot, what the player told it in dialogue history, and public world-card facts.",
    "- The actor must not use: hidden director cards, event mines, future plans, private memories of other characters, offscreen events the actor did not witness, or player actions in other places unless those were communicated or recorded as public facts.",
    "- Character dossiers for other people are author canon for consistency, not this actor's personal memory.",
    "- If an existing canon relationship is explicit in the actor dossier or runtime relationship/memory, follow it. Otherwise do not invent familiarity; use uncertainty, distance, rumor, or first-meeting behavior.",
    isDirectedEvent
      ? "- Directed-event judge may read director_board to resolve stakes, but any quoted target speech or inner reaction must still obey this actor perspective gate."
      : "- This is an ordinary interaction. Do not act as a narrator who knows the director board.",
  ].join("\n");
}
