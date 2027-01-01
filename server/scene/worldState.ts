// Extracted from ../routes/sceneRoutes.ts without behavior changes.
import { normalizeGameplayRule } from "../../src/lib/gameplayRules";
import { CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET } from "../../shared/characterPortraitLibrary";

export const defaultTextContextLayers = [
  "author_bible",
  "visual_bible",
  "runtime_ledger",
  "actor_perspective",
  "director_board",
  "current_interaction",
  "recent_history",
  "image_evidence",
];

export function cleanTextContextLayer(value: unknown) {
  const text = String(value || "").trim();
  return defaultTextContextLayers.includes(text) ? text : "";
}

export function normalizeTextContextPack(
  reqBody: any,
  fallbackKind: string,
  fallbackLayers: string[],
) {
  const source =
    reqBody?.textContextPack && typeof reqBody.textContextPack === "object"
      ? reqBody.textContextPack
      : {};
  const readLayers = Array.isArray(source.readLayers)
    ? source.readLayers.map(cleanTextContextLayer).filter(Boolean)
    : fallbackLayers;
  const uniqueLayers = Array.from(
    new Set(readLayers.length ? readLayers : fallbackLayers),
  );
  return {
    version: 1,
    kind:
      String(source.kind || fallbackKind)
        .trim()
        .slice(0, 80) || fallbackKind,
    assembly: "local",
    vectorRecall: false,
    readLayers: uniqueLayers,
  };
}

export function buildTextContextPackPrompt(
  reqBody: any,
  fallbackKind: string,
  fallbackLayers: string[],
) {
  const pack = normalizeTextContextPack(reqBody, fallbackKind, fallbackLayers);
  return [
    "TextContextPack v1:",
    JSON.stringify(pack),
    "Context routing rules:",
    "- The pack is assembled locally before this request. It does not mean an extra foreground LLM call.",
    "- Vector/embedding recall is currently disabled. Use only the explicit context sections included in this prompt and image inputs.",
    "- author_bible means creator-authored scenario title, description, core rules, player role, objectives, map/location design, and character dossiers.",
    "- visual_bible means creator-authored image style, location design guide, character art guide, reference images, and scene image prompts.",
    "- runtime_ledger means status panel values, persistent worldState, worldCharacters, quests, clues, inventory, relationships, and memories.",
    "- actor_perspective means the current speaking/target entity may use only its own dossier, its runtime relationship/memory/location, the current visible scene, player-shared dialogue history, and public facts.",
    "- director_board means eventBoard summary, long-term summaries, director cards, event mines, active directed event, and recent important events.",
    "- current_interaction means the player's current action, selected region, hotspot, player text, or current scene for this request.",
    "- recent_history means compact scene history, dialogue history, or event history included below.",
    "- image_evidence means supplied crop, panorama, marked panorama, base image, or reference image inputs.",
    "- If layers conflict, author_bible sets canon, runtime_ledger sets already-happened facts, actor_perspective limits what an in-world actor may know or say, director_board suggests future pressure, and current_interaction decides the immediate response.",
  ].join("\n");
}

export function buildEventBoardMemoryPrompt(
  reqBody: any,
  options: {
    recentLimit?: number;
    longTermLimit?: number;
    summaryMaxLength?: number;
    includeActorWarning?: boolean;
  } = {},
) {
  const board = reqBody?.eventBoard || {};
  const summary = cleanRuntimeDirectorText(
    board?.summary,
    options.summaryMaxLength ?? 1000,
  );
  const recentEvents = Array.isArray(board?.recentEvents)
    ? board.recentEvents
        .slice(-(options.recentLimit ?? 8))
        .map((event: any) => ({
          text: cleanRuntimeDirectorText(event?.text, 260),
          sceneId: cleanRuntimeDirectorText(event?.sceneId, 120),
          locationKey: cleanRuntimeDirectorText(event?.locationKey, 120),
          importance: cleanRuntimeDirectorText(event?.importance, 20),
        }))
    : [];
  const longTermSummaries = Array.isArray(board?.longTermSummaries)
    ? board.longTermSummaries
        .slice(-(options.longTermLimit ?? 6))
        .map((item: any) => ({
          scope: cleanRuntimeDirectorText(item?.scope, 30),
          title: cleanRuntimeDirectorText(item?.title, 120),
          text: cleanRuntimeDirectorText(item?.text, 420),
          sceneId: cleanRuntimeDirectorText(item?.sceneId, 120),
          locationKey: cleanRuntimeDirectorText(item?.locationKey, 120),
          importance: cleanRuntimeDirectorText(item?.importance, 20),
          eventCount: Number(item?.eventCount) || 0,
        }))
    : [];

  if (!summary && recentEvents.length === 0 && longTermSummaries.length === 0) {
    return "";
  }

  return `
Runtime memory pack:
- This pack is compacted locally from eventBoard before the request. It is not an extra LLM call.
- Recent important events and long-term summaries are already-happened runtime memory.
- If this memory conflicts with statusValues, worldState, worldCharacters, the current scene, or the player's current input, those newer structured sources win.
- The event board summary is a compressed director/runtime summary, not an in-world actor's private memory.
${options.includeActorWarning === false ? "" : "- For character dialogue, obey actor_perspective: do not let a character reveal director-only summaries, hidden future pressure, or facts it could not know."}

Event board summary:
${summary || "None."}

Long-term summaries:
${JSON.stringify(longTermSummaries)}

Recent important events:
${JSON.stringify(recentEvents)}
`.trim();
}

export const statusPanelItemTypes = new Set([
  "number",
  "text",
  "list",
  "tags",
  "toggle",
]);

export const statusPanelItemGroups = new Set([
  "player",
  "character",
  "world",
  "quest",
  "custom",
]);

export const statusPanelOperations = new Set([
  "set",
  "add",
  "append",
  "remove",
  "toggle",
]);

export function normalizeStatusPanelForAi(reqBody: any) {
  const panel = reqBody?.scenarioStatusPanel;
  if (!panel || panel.enabled === false || !Array.isArray(panel.items)) {
    return { enabled: false, title: "状态栏", items: [] as any[] };
  }

  const values =
    reqBody?.statusValues && typeof reqBody.statusValues === "object"
      ? reqBody.statusValues
      : {};
  const usedIds = new Set<string>();
  const items = panel.items
    .map((item: any, index: number) => {
      const rawId = String(item?.id || "").trim();
      const label = String(item?.label || `状态 ${index + 1}`)
        .trim()
        .slice(0, 24);
      const id =
        rawId ||
        label.replace(/\s+/g, "_").slice(0, 32) ||
        `status_${index + 1}`;
      if (!id || usedIds.has(id)) return null;
      usedIds.add(id);
      const type = statusPanelItemTypes.has(item?.type) ? item.type : "text";
      const group = statusPanelItemGroups.has(item?.group)
        ? item.group
        : "player";
      if (group === "quest") return null;
      return {
        id,
        label,
        type,
        group,
        min:
          type === "number" && Number.isFinite(Number(item?.min))
            ? Number(item.min)
            : undefined,
        max:
          type === "number" && Number.isFinite(Number(item?.max))
            ? Number(item.max)
            : undefined,
        step:
          type === "number" && Number.isFinite(Number(item?.step))
            ? Math.max(0.01, Math.abs(Number(item.step)))
            : undefined,
        bands:
          type === "number" && Array.isArray(item?.bands)
            ? item.bands
                .map((band: any) => ({
                  min: Number(band?.min),
                  max: Number(band?.max),
                  label: String(band?.label || "")
                    .trim()
                    .slice(0, 24),
                  meaning:
                    String(band?.meaning || "")
                      .trim()
                      .slice(0, 160) || undefined,
                }))
                .filter(
                  (band: any) =>
                    Number.isFinite(band.min) &&
                    Number.isFinite(band.max) &&
                    band.label,
                )
                .slice(0, 12)
            : undefined,
        visible: item?.visible !== false,
        aiWritable: item?.aiWritable !== false,
        description: String(item?.description || "")
          .trim()
          .slice(0, 160),
        currentValue: Object.prototype.hasOwnProperty.call(values, id)
          ? values[id]
          : item?.initialValue,
      };
    })
    .filter(Boolean);

  return {
    version: panel.version === 2 ? 2 : undefined,
    enabled: items.length > 0,
    title:
      String(panel.title || "状态栏")
        .trim()
        .slice(0, 18) || "状态栏",
    items,
  };
}

export function buildStatusPanelPrompt(
  reqBody: any,
  options: { allowWrites?: boolean } = {},
) {
  const panel = normalizeStatusPanelForAi(reqBody);
  const writableItems = panel.items.filter(
    (item: any) => item.aiWritable !== false,
  );
  if (!options.allowWrites) {
    return [
      "Author-defined state (read only in this workflow):",
      JSON.stringify({ title: panel.title, items: panel.items }),
      "Do not return status changes from this workflow. Always return statusUpdates: [].",
    ].join("\n");
  }
  if (!panel.enabled || writableItems.length === 0) {
    return [
      "Status panel:",
      "No author-defined writable status fields are available.",
      'Always return "statusUpdates": [].',
    ].join("\n");
  }

  return [
    "Author-defined status panel:",
    JSON.stringify({
      title: panel.title,
      items: writableItems.map((item: any) => ({
        id: item.id,
        label: item.label,
        type: item.type,
        group: item.group,
        min: item.min,
        max: item.max,
        step: item.step,
        bands: item.bands,
        currentBand: item.bands?.find(
          (band: any) =>
            Number(item.currentValue) >= band.min &&
            Number(item.currentValue) <= band.max,
        ),
        description: item.description,
        currentValue: item.currentValue,
      })),
    }),
    "Status update rules:",
    "- You may update status only when the player's action or generated outcome clearly changes an existing field.",
    "- Use only itemId values from the list above. Never create, rename, delete, or suggest new status fields.",
    "- Respect each field's group: player means protagonist state, character means the currently focused character/NPC in a character interaction, world means location/world state, quest means goals/clues/progress.",
    "- For group=character, update only when this request is clearly about the focused character/NPC; do not treat it as a global value shared by all characters.",
    "- Keep updates small and literal. If nothing clearly changed, return an empty array.",
    panel.version === 2
      ? "- Version 2 numeric fields use only integer stepDelta from -3 to 3. Usually use -1 or 1; never send absolute values or operation/value."
      : '- Number fields support operation "set" or "add". Toggle fields support "set" or "toggle". Text fields support "set". List/tags fields support "set", "append", or "remove".',
  ].join("\n");
}

export function cleanWorldText(value: any, maxLength = 240) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, maxLength);
}

export function cleanWorldLongText(value: any, maxLength = 900) {
  return String(value || "")
    .trim()
    .slice(0, maxLength);
}

export function normalizeWorldArray(value: any, limit: number) {
  return Array.isArray(value) ? value.slice(0, limit) : [];
}

export const WORLD_MONEY_ITEM_ID = "__world_money__";

export function normalizeWorldMoneyForAi(source: any) {
  const rawMoney =
    source?.money && typeof source.money === "object"
      ? source.money
      : { amount: source?.money };
  const amount = Number(
    rawMoney?.amount ?? rawMoney?.quantity ?? rawMoney?.value,
  );
  return {
    id: WORLD_MONEY_ITEM_ID,
    amount: Number.isFinite(amount)
      ? Math.max(0, Math.min(999999, Math.floor(amount)))
      : 20,
    currencyName:
      cleanWorldText(rawMoney?.currencyName || rawMoney?.name || "钱", 30) ||
      "钱",
  };
}

export function normalizeWorldEntitiesForAi(
  source: any,
  options: {
    actorPerspective?: boolean;
    actorKeys?: string[];
    visibleSceneCharacterKeys?: Set<string>;
  } = {},
) {
  const registry =
    source?.entities && typeof source.entities === "object"
      ? source.entities
      : {};
  const rawCharacters =
    registry.characters && typeof registry.characters === "object"
      ? Object.values(registry.characters)
      : [];
  const rawItems =
    registry.items && typeof registry.items === "object"
      ? Object.values(registry.items)
      : [];

  const characters = rawCharacters
    .map((character: any) => {
      const keys = [
        character?.id,
        character?.profileId,
        character?.name,
        ...(Array.isArray(character?.aliases) ? character.aliases : []),
      ]
        .map((value) => characterProfileMatchKey(value))
        .filter(Boolean);
      const isActor = options.actorPerspective
        ? keys.some((key) => options.actorKeys?.includes(key))
        : true;
      const isVisibleHere = options.actorPerspective
        ? keys.some((key) => options.visibleSceneCharacterKeys?.has(key))
        : true;
      if (options.actorPerspective && !isActor && !isVisibleHere) return null;
      return {
        id: cleanWorldText(character?.id, 80),
        name: cleanWorldText(character?.name, 80),
        tier: cleanWorldText(character?.entityTier, 40),
        profileId: cleanWorldText(character?.profileId, 80),
        currentSceneId: cleanWorldText(character?.currentSceneId, 80),
        currentLocationKey: cleanWorldText(character?.currentLocationKey, 120),
        currentStateLabel: cleanWorldText(character?.currentStateLabel, 120),
        sourceHotspotId: cleanWorldText(character?.sourceHotspotId, 80),
        visualReady: Boolean(character?.visualReady),
      };
    })
    .filter((character: any) => character?.id && character?.name)
    .slice(0, options.actorPerspective ? 12 : 40);

  const items = rawItems
    .map((item: any) => ({
      id: cleanWorldText(item?.id, 80),
      name: cleanWorldText(item?.name, 80),
      kind: cleanWorldText(item?.entityKind, 40),
      scope: cleanWorldText(item?.scope, 40),
      itemType: cleanWorldText(item?.itemType, 40),
      quantity: Number.isFinite(Number(item?.quantity))
        ? Number(item.quantity)
        : undefined,
      sourceSceneId: cleanWorldText(item?.sourceSceneId, 80),
      sourceLocationKey: cleanWorldText(item?.sourceLocationKey, 120),
      sourceHotspotId: cleanWorldText(item?.sourceHotspotId, 80),
      pickupMode: cleanWorldText(item?.pickupMode, 40),
      ownerCharacterId: cleanWorldText(item?.ownerCharacterId, 80),
      visualReady: Boolean(item?.visualReady),
    }))
    .filter((item: any) => item.id && item.name)
    .slice(0, options.actorPerspective ? 40 : 80);

  return {
    characters,
    items,
  };
}

export function normalizeWorldStateForAi(
  reqBody: any,
  options: { actorPerspective?: boolean } = {},
) {
  const source =
    reqBody?.worldState && typeof reqBody.worldState === "object"
      ? reqBody.worldState
      : {};
  const actorKeys = options.actorPerspective
    ? getDialogueActorKeys(reqBody)
    : [];
  const visibleSceneCharacterKeys = options.actorPerspective
    ? getVisibleSceneCharacterKeys(reqBody)
    : new Set<string>();
  const rawCharacters =
    reqBody?.worldCharacters && typeof reqBody.worldCharacters === "object"
      ? Object.values(reqBody.worldCharacters)
      : [];
  const characters = rawCharacters
    .map((character: any) => {
      const isActor =
        options.actorPerspective &&
        worldCharacterMatchesActor(character, actorKeys);
      const characterKeys = [
        character?.id,
        character?.profileId,
        character?.name,
        character?.characterName,
      ]
        .map((value) => characterProfileMatchKey(value))
        .filter(Boolean);
      const isVisibleHere = options.actorPerspective
        ? characterKeys.some((key) => visibleSceneCharacterKeys.has(key))
        : true;
      if (options.actorPerspective && !isActor && !isVisibleHere) return null;
      return {
        id: cleanWorldText(character?.id, 80),
        name: cleanWorldText(character?.name, 80),
        currentLocationKey: cleanWorldText(character?.currentLocationKey, 120),
        currentStateLabel: cleanWorldText(character?.currentStateLabel, 120),
        relationship: isActor
          ? cleanWorldText(character?.relationship, 160)
          : "",
        memory: isActor ? cleanWorldText(character?.memory, 260) : "",
        statusValues:
          character?.statusValues && typeof character.statusValues === "object"
            ? character.statusValues
            : undefined,
        actorSelf: isActor || undefined,
        visibleInCurrentScene: isVisibleHere || undefined,
      };
    })
    .filter((character: any) => character?.name);
  const limitedCharacters = options.actorPerspective
    ? characters.slice(0, 12)
    : characters.slice(0, 30);
  return {
    money: normalizeWorldMoneyForAi(source),
    inventory: normalizeWorldArray(source.inventory, 30)
      .map((item: any) => ({
        id: cleanWorldText(item?.id, 80),
        definitionId: cleanWorldText(item?.definitionId, 80),
        name: cleanWorldText(item?.name || item?.title, 80),
        type: cleanWorldText(item?.type || item?.itemType || "common", 30),
        quantity: Number.isFinite(Number(item?.quantity))
          ? Number(item.quantity)
          : 1,
        description: cleanWorldText(item?.description, 220),
        equipped:
          Object.values(source.equipment || {}).includes(item?.id) || undefined,
      }))
      .filter((item: any) => item.name),
    equipment: Object.fromEntries(
      Object.entries(source.equipment || {})
        .map(([slotId, itemId]) => [
          cleanWorldText(slotId, 80),
          cleanWorldText(itemId, 80),
        ])
        .filter(([slotId, itemId]) => Boolean(slotId && itemId))
        .slice(0, 12),
    ),
    quests: normalizeWorldArray(source.quests, 30)
      .map((quest: any) => ({
        id: cleanWorldText(quest?.id, 80),
        title: cleanWorldText(quest?.title || quest?.name, 100),
        status: cleanWorldText(quest?.status || "active", 30),
        progress: cleanWorldText(quest?.progress, 260),
        description: cleanWorldText(quest?.description || quest?.content, 320),
      }))
      .filter((quest: any) => quest.title),
    clues: normalizeWorldArray(source.clues, 40)
      .map((clue: any) => ({
        id: cleanWorldText(clue?.id, 80),
        title: cleanWorldText(clue?.title || clue?.name, 100),
        content: cleanWorldText(clue?.content || clue?.description, 360),
        relatedQuestId: cleanWorldText(clue?.relatedQuestId, 80),
        importance: cleanWorldText(clue?.importance || "normal", 30),
      }))
      .filter((clue: any) => clue.title || clue.content),
    characters: limitedCharacters,
    entities: normalizeWorldEntitiesForAi(source, {
      actorPerspective: options.actorPerspective,
      actorKeys,
      visibleSceneCharacterKeys,
    }),
  };
}

export function buildWorldStatePrompt(
  reqBody: any,
  options: { actorPerspective?: boolean } = {},
) {
  const state = normalizeWorldStateForAi(reqBody, options);
  return [
    options.actorPerspective
      ? "Persistent world state filtered for actor perspective:"
      : "Persistent world state:",
    JSON.stringify(state),
    "World state update rules:",
    "- Return worldUpdates only when the player's action, inspection, movement, or dialogue clearly changes persistent facts.",
    '- Use kind="money" for spending, gaining, or setting the player\'s currency. Use operation="remove" for payment, operation="add" for receiving money, and operation="set" only when the exact balance is intentionally reset.',
    '- Use kind="inventory" for gaining, losing, using, or changing concrete items.',
    "- Equipment bindings and registered item mechanics are authoritative runtime facts. Do not rewrite equipment or directly imitate an item's numeric modifier through worldUpdates.",
    '- Use kind="quest" when a character proposes a new goal, or when an existing task changes progress, completes, or fails. A new character-proposed quest is only an offer until the player accepts it in the UI.',
    '- Use kind="clue" when the player discovers useful information that should remain visible in the clues panel. Do not add vague atmosphere as a clue.',
    '- Use kind="character" for NPC relationship, memory, role, companion status, or known location changes.',
    "- Persistent entities lists are stable registered people, items, and fixed interactables. Reuse existing entity/item/character ids when referring to known things instead of inventing duplicates.",
    "- A scene object, carried item, shop good, or NPC becomes registered only when it should be checked, called, moved, spent, picked up, rewarded, punished, remembered, or shown again later. Pure flavor can stay in prose.",
    "- Avoid duplicates. If an item, quest, clue, or character already exists, update it by id/title/name instead of adding a second copy.",
    "- For trading/payment: never let the player spend more money than worldState.money.amount. A successful purchase should usually return both a money remove update and an inventory add update.",
    '- If selected money is directly given, handed over, paid, tipped, bribed, or donated to the focused character/entity, decide whether it is accepted. If accepted or taken, return kind="money" operation="remove" for the accepted selected amount. If refused, failed, or merely shown, do not remove money.',
    '- If nothing persistent changed, return "worldUpdates": [].',
    options.actorPerspective
      ? "- Actor perspective is active: only actorSelf relationship/memory belongs to the current speaker. Other visible characters are scene-visible facts, not private memories."
      : "",
    options.actorPerspective
      ? "- Inventory, quests, and clues are runtime context for consequence checks. A character may mention them only when they are public, currently visible, already told by the player, or recorded in actorSelf memory/relationship."
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export const worldUpdateKinds = new Set([
  "money",
  "inventory",
  "quest",
  "clue",
  "character",
]);

export const worldUpdateOperations = new Set([
  "add",
  "update",
  "set",
  "remove",
  "complete",
  "fail",
  "move",
  "relationship",
  "memory",
]);

export const worldItemTypes = new Set([
  "common",
  "consumable",
  "equipment",
  "skill",
  "key",
  "quest",
  "clue",
]);

export const worldQuestStatuses = new Set(["active", "completed", "failed", "hidden"]);

export const worldClueImportance = new Set(["minor", "normal", "major"]);

export const worldCharacterImportance = new Set([
  "preset",
  "temporary",
  "promoted",
  "key",
]);

export const worldCharacterAppearanceFrequency = new Set([
  "common",
  "occasional",
  "rare",
]);

export function normalizeSelectedInventoryItemIdsForAi(reqBody: any) {
  const used = new Set<string>();
  return normalizeWorldArray(reqBody?.selectedInventoryItemIds, 12)
    .map((id: any) => cleanWorldText(id, 80))
    .filter((id: string) => {
      if (!id || used.has(id)) return false;
      used.add(id);
      return true;
    })
    .slice(0, 8);
}

export function normalizeSelectedInventoryItemsForAi(reqBody: any) {
  const selectedIds = normalizeSelectedInventoryItemIdsForAi(reqBody);
  if (selectedIds.length === 0) return [];
  const selectedIdSet = new Set(selectedIds);
  const selectedQuantityById = new Map<string, number>();
  normalizeWorldArray(reqBody?.selectedInventorySelections, 12).forEach(
    (selection: any) => {
      const id = cleanWorldText(selection?.id, 80);
      const quantity = Math.max(
        1,
        Math.floor(Number(selection?.quantity) || 1),
      );
      if (id && selectedIdSet.has(id)) selectedQuantityById.set(id, quantity);
    },
  );
  const source =
    reqBody?.worldState && typeof reqBody.worldState === "object"
      ? reqBody.worldState
      : {};
  const selectedMoney = selectedIdSet.has(WORLD_MONEY_ITEM_ID)
    ? (() => {
        const money = normalizeWorldMoneyForAi(source);
        const requestedAmount =
          selectedQuantityById.get(WORLD_MONEY_ITEM_ID) || 1;
        const amount = Math.min(money.amount, Math.max(1, requestedAmount));
        return money.amount > 0
          ? {
              id: WORLD_MONEY_ITEM_ID,
              name: money.currencyName,
              type: "money",
              quantity: amount,
              amount,
              availableAmount: money.amount,
              currencyName: money.currencyName,
              description: `玩家本次拿出的金钱数量；当前总余额为 ${money.amount}。`,
              usable: true,
            }
          : null;
      })()
    : null;
  const selectedInventory = normalizeWorldArray(source.inventory, 40)
    .map((item: any) => {
      const id = cleanWorldText(item?.id, 80);
      const quantity = Number.isFinite(Number(item?.quantity))
        ? Number(item.quantity)
        : 1;
      if (!id || !selectedIdSet.has(id) || quantity <= 0) return null;
      const selectedQuantity = Math.min(
        quantity,
        Math.max(1, selectedQuantityById.get(id) || 1),
      );
      const type = cleanWorldText(item?.type || item?.itemType || "common", 30);
      return {
        id,
        definitionId: cleanWorldText(item?.definitionId, 80),
        name: cleanWorldText(item?.name || item?.title, 80),
        type: worldItemTypes.has(type) ? type : "common",
        quantity: selectedQuantity,
        availableQuantity: quantity,
        description: cleanWorldText(item?.description, 220),
        usable: typeof item?.usable === "boolean" ? item.usable : undefined,
        equipped:
          Object.values(source.equipment || {}).includes(id) || undefined,
      };
    })
    .filter((item: any) => item?.id && item?.name)
    .slice(0, 8);
  return selectedMoney
    ? [selectedMoney, ...selectedInventory].slice(0, 8)
    : selectedInventory;
}

export function buildSelectedInventoryPrompt(reqBody: any) {
  const selectedItems = normalizeSelectedInventoryItemsForAi(reqBody);
  const stageParticipants = normalizeSceneEventParticipantsForDirector(reqBody);
  const selectedParticipantId = cleanWorldText(
    reqBody?.selectedSceneEventParticipantId,
    120,
  );
  const selectedParticipant = selectedParticipantId
    ? stageParticipants.find(
        (participant: any) => participant?.id === selectedParticipantId,
      )
    : null;
  return [
    "Selected inventory items or payment resource for this interaction:",
    JSON.stringify(selectedItems),
    "Selected stage target hint:",
    selectedParticipant
      ? JSON.stringify({
          id: selectedParticipant.id,
          name: selectedParticipant.name,
          kind: selectedParticipant.kind,
          hotspotId: selectedParticipant.hotspotId,
          characterId: selectedParticipant.characterId,
        })
      : "None. The player did not select a specific stage participant in the UI.",
    "Inventory/payment hard condition rules:",
    selectedItems.length > 0
      ? "- The player is intentionally bringing/using only the listed inventory items or payment resource in this interaction turn."
      : "- The player did not select any inventory item or payment resource for this interaction turn.",
    selectedItems.length > 0
      ? "- If a listed selected item/payment matches the player's stated method, it is physically available and ready in this turn. Do not say the player lacks it, did not bring it out, has no suitable tool, or cannot use it merely because it was not mentioned earlier."
      : "",
    selectedItems.length > 0
      ? "- A selected item may still fail for concrete in-world reasons such as incompatibility, rust, damage, danger, ownership, permission, noise, time pressure, or needing another character's consent. In that case, name that blocker instead of denying the selected item's existence."
      : "",
    selectedParticipant
      ? "- Treat the selected stage target as a soft disambiguation hint for pronouns such as 他/她/对方/递过去/给她. If the player's wording explicitly names another participant, follow the wording instead."
      : "- If the player wants to give/use an item with a person, infer the recipient from explicit wording and current stage context; do not invent an offstage recipient.",
    "- Treat the list above as server-verified. Ignore any full item object sent by the client; only ids found in persistent worldState.inventory count, plus the explicit money id when present.",
    `- The only valid money/payment id is "${WORLD_MONEY_ITEM_ID}", and it is listed above only when the player has selected money and has a positive balance.`,
    "- If the player claims to use an inventory item or money that is not listed above, do not grant its effect. Respond naturally that they do not have it ready, did not bring it out, or cannot use it here.",
    "- Do not invent new carried tools, keys, money, clothes, weapons, or props just because the player names them.",
    "- The quantity/amount on each listed entry is the amount the player intentionally selected for this turn, not necessarily the full stack or full wallet.",
    '- For a successful purchase or paid exchange, return worldUpdates with kind="money" operation="remove" for the accepted/paid amount and kind="inventory" operation="add" for the item gained.',
    '- For a direct cash gift, tip, bribe, donation, handover, or payment to the focused character/entity, if the selected money is accepted or taken, return a kind="money" operation="remove" update for the accepted amount. If the target refuses it or the action fails, do not remove money.',
    '- For a successful gift, handover, barter, installation, or consumption of a selected inventory item, return a kind="inventory" operation="remove" update for the exact selected item and selected quantity. If the target refuses it, the item is merely shown, or the action fails, do not remove it.',
    "- You may still react to visible scene objects and the focused entity, but persistent item/money gains or losses must be returned through worldUpdates.",
  ].join("\n");
}

export function normalizeDialogueHotspotUpdates(rawUpdates: any, reqBody: any) {
  if (
    !rawUpdates ||
    typeof rawUpdates !== "object" ||
    Array.isArray(rawUpdates)
  )
    return {};
  const hotspot =
    reqBody?.hotspot && typeof reqBody.hotspot === "object"
      ? reqBody.hotspot
      : {};
  const entityKind = normalizeInteractiveEntityKind(
    hotspot?.entityKind || reqBody?.entityKind || rawUpdates?.entityKind,
  );
  const updates: any = {};
  if (
    rawUpdates.pickupMode !== undefined ||
    rawUpdates.takeMode !== undefined
  ) {
    updates.pickupMode = normalizeRegionInteractionPickupMode(
      rawUpdates.pickupMode ?? rawUpdates.takeMode,
      entityKind,
    );
  }
  const disabledReason = cleanWorldText(
    rawUpdates.pickupDisabledReason ||
      rawUpdates.blockedReason ||
      rawUpdates.disabledReason ||
      rawUpdates.reason,
    160,
  );
  if (disabledReason || updates.pickupMode === "requires_condition") {
    updates.pickupDisabledReason =
      disabledReason ||
      cleanWorldText(hotspot?.pickupDisabledReason, 160) ||
      "还需要满足条件后才能拿走。";
  }
  if (updates.pickupMode === "allowed") {
    updates.pickupDisabledReason = "";
  }
  const itemName = cleanWorldText(
    rawUpdates.pickupItemName ||
      rawUpdates.itemName ||
      hotspot?.pickupItemName ||
      reqBody?.entityName,
    100,
  );
  if (itemName) updates.pickupItemName = itemName;
  const itemId = cleanWorldText(
    rawUpdates.pickupItemId || rawUpdates.itemId || hotspot?.pickupItemId,
    80,
  );
  if (itemId) updates.pickupItemId = itemId;
  const itemType = cleanWorldText(
    rawUpdates.pickupItemType || rawUpdates.itemType || rawUpdates.type,
    30,
  );
  if (worldItemTypes.has(itemType)) updates.pickupItemType = itemType;
  const quantity = Number(rawUpdates.pickupQuantity ?? rawUpdates.quantity);
  if (Number.isFinite(quantity)) {
    updates.pickupQuantity = Math.max(1, Math.min(99, Math.floor(quantity)));
  }
  const description = cleanWorldLongText(
    rawUpdates.pickupDescription || rawUpdates.description,
    500,
  );
  if (description) updates.pickupDescription = description;
  if (typeof rawUpdates.pickupUsable === "boolean")
    updates.pickupUsable = rawUpdates.pickupUsable;
  if (typeof rawUpdates.usable === "boolean")
    updates.pickupUsable = rawUpdates.usable;
  if (typeof rawUpdates.pickupRemoveHotspot === "boolean") {
    updates.pickupRemoveHotspot = rawUpdates.pickupRemoveHotspot;
  }
  const objectClass = cleanWorldText(
    rawUpdates.objectClass || rawUpdates.itemClass,
    40,
  );
  if (["background", "scene", "independent", "fixed"].includes(objectClass)) {
    updates.objectClass = objectClass;
  }
  if (
    updates.pickupMode === "allowed" &&
    updates.pickupItemId &&
    updates.pickupRemoveHotspot !== false
  ) {
    updates.objectClass = "independent";
  }
  return updates;
}

export function normalizeWorldStringList(value: any, limit = 12) {
  const source = Array.isArray(value)
    ? value
    : String(value || "").split(/[,\n、]/);
  const used = new Set<string>();
  return source
    .map((item: any) => cleanWorldText(item, 80))
    .filter(Boolean)
    .filter((item: string) => {
      const key = item.toLowerCase();
      if (used.has(key)) return false;
      used.add(key);
      return true;
    })
    .slice(0, limit);
}

export function normalizeQuestSettlementRule(update: any) {
  if (!update?.settlementRule || typeof update.settlementRule !== "object")
    return undefined;
  const questId = cleanWorldText(update.id, 80);
  const questTitle = cleanWorldText(update.title || update.name, 100);
  const source = update.settlementRule;
  const costs = Array.isArray(source.costs) ? [...source.costs] : [];
  if (!costs.some((cost: any) => cleanWorldText(cost?.kind, 30) === "time")) {
    costs.push({ kind: "time", amount: 15, label: "交付任务" });
  }
  if (!costs.some((cost: any) => cleanWorldText(cost?.kind, 30) === "energy")) {
    costs.push({ kind: "energy", amount: 10, label: "交付任务" });
  }
  const effects = Array.isArray(source.effects) ? [...source.effects] : [];
  const hasQuestCompletion = effects.some((effect: any) => {
    if (
      cleanWorldText(effect?.kind, 30) !== "quest" ||
      cleanWorldText(effect?.operation, 30) !== "complete"
    )
      return false;
    if (questId) return cleanWorldText(effect?.questId, 80) === questId;
    return (
      Boolean(questTitle) &&
      cleanWorldText(effect?.questTitle, 100) === questTitle
    );
  });
  if (!hasQuestCompletion && (questId || questTitle)) {
    effects.push({
      kind: "quest",
      operation: "complete",
      questId: questId || undefined,
      questTitle: questTitle || undefined,
      label: "完成任务",
    });
  }
  return (
    normalizeGameplayRule(
      {
        ...source,
        costs,
        effects,
        repeat: { mode: "once" },
      },
      `quest:${questId || questTitle || "offered"}`,
    ) || undefined
  );
}

export function normalizeWorldUpdates(rawUpdates: any, reqBody: any) {
  const currentScene = reqBody?.currentScene;
  const characterStatusDefinitions = Array.isArray(
    reqBody?.scenarioStatusPanel?.items,
  )
    ? reqBody.scenarioStatusPanel.items.filter(
        (item: any) => item?.group === "character" && item?.type === "number",
      )
    : [];
  return normalizeWorldArray(rawUpdates, 12)
    .map((update: any) => {
      if (!update || typeof update !== "object") return null;
      const kind = cleanWorldText(update.kind, 30);
      if (!worldUpdateKinds.has(kind)) return null;
      const operation = cleanWorldText(update.operation || update.action, 30);
      const normalizedOperation = worldUpdateOperations.has(operation)
        ? operation
        : "update";
      if (
        reqBody?.scenarioStatusPanel?.version === 2 &&
        kind === "character" &&
        normalizedOperation === "relationship"
      )
        return null;
      const quantity = Number(update.quantity);
      const amount = Number(update.amount ?? update.quantity ?? update.value);
      const itemType = cleanWorldText(update.itemType || update.type, 30);
      const status = cleanWorldText(update.status, 30);
      const questKind = cleanWorldText(update.questKind || update.kindType, 30);
      const deadlineMinutes = Number(update.deadlineMinutes);
      const timeLimitMinutes = Number(update.timeLimitMinutes);
      const importance = cleanWorldText(update.importance, 30);
      const relatedCharacterIds = normalizeWorldStringList(
        update.relatedCharacterIds,
        16,
      );
      if (kind === "quest" && relatedCharacterIds.length === 0) {
        const offeringCharacterId = cleanWorldText(
          reqBody?.hotspot?.characterId ||
            reqBody?.dialogueCharacterProfile?.id,
          80,
        );
        if (offeringCharacterId) relatedCharacterIds.push(offeringCharacterId);
      }
      return {
        kind,
        operation: normalizedOperation,
        id: cleanWorldText(update.id, 80),
        name: cleanWorldText(update.name, 100),
        title: cleanWorldText(update.title, 100),
        description: cleanWorldLongText(update.description, 700),
        content: cleanWorldLongText(update.content, 900),
        amount: Number.isFinite(amount)
          ? Math.max(0, Math.min(999999, Math.floor(amount)))
          : undefined,
        currencyName: cleanWorldText(update.currencyName, 30),
        quantity: Number.isFinite(quantity)
          ? Math.max(0, Math.min(999, Math.floor(quantity)))
          : undefined,
        itemType: worldItemTypes.has(itemType) ? itemType : undefined,
        usable: typeof update.usable === "boolean" ? update.usable : undefined,
        status: worldQuestStatuses.has(status) ? status : undefined,
        questKind:
          questKind === "main" || questKind === "side" ? questKind : undefined,
        progress: cleanWorldLongText(update.progress, 500),
        requirements: normalizeWorldStringList(update.requirements, 12),
        rewards: normalizeWorldStringList(update.rewards, 12),
        deadlineMinutes: Number.isFinite(deadlineMinutes)
          ? Math.max(1, Math.min(100_000_000, Math.round(deadlineMinutes)))
          : undefined,
        timeLimitMinutes: Number.isFinite(timeLimitMinutes)
          ? Math.max(1, Math.min(43_200, Math.round(timeLimitMinutes)))
          : undefined,
        failureReason: cleanWorldLongText(update.failureReason, 300),
        source: cleanWorldText(update.source || currentScene?.id, 120),
        importance:
          kind === "character"
            ? worldCharacterImportance.has(importance)
              ? importance
              : undefined
            : worldClueImportance.has(importance)
              ? importance
              : undefined,
        relatedQuestId: cleanWorldText(update.relatedQuestId, 80),
        relatedLocationKeys: normalizeWorldStringList(
          update.relatedLocationKeys,
          16,
        ),
        relatedCharacterIds,
        settlementRule:
          kind === "quest" ? normalizeQuestSettlementRule(update) : undefined,
        characterId: cleanWorldText(update.characterId, 80),
        characterName: cleanWorldText(update.characterName || update.name, 80),
        heightCm:
          kind === "character" && Number.isFinite(Number(update.heightCm))
            ? Math.round(clampNumber(Number(update.heightCm), 100, 240))
            : undefined,
        currentSceneId:
          update.currentSceneId === null
            ? null
            : cleanWorldText(update.currentSceneId, 80),
        currentLocationKey:
          update.currentLocationKey === null
            ? null
            : cleanWorldText(
                update.currentLocationKey || currentScene?.locationKey,
                120,
              ),
        presence: (() => {
          const value = cleanWorldText(update.presence, 30);
          return ["present", "nearby", "away", "unknown"].includes(value)
            ? value
            : undefined;
        })(),
        homeSceneId:
          update.homeSceneId === null
            ? null
            : cleanWorldText(update.homeSceneId, 80),
        homeLocationKey:
          update.homeLocationKey === null
            ? null
            : cleanWorldText(update.homeLocationKey, 120),
        activityTags: normalizeWorldStringList(update.activityTags, 10),
        appearanceFrequency: (() => {
          const value = cleanWorldText(update.appearanceFrequency, 30);
          return worldCharacterAppearanceFrequency.has(value)
            ? value
            : undefined;
        })(),
        promoted:
          typeof update.promoted === "boolean" ? update.promoted : undefined,
        currentStateId: cleanWorldText(update.currentStateId, 80),
        currentStateLabel: cleanWorldText(update.currentStateLabel, 100),
        relationship: cleanWorldText(update.relationship, 160),
        memory: cleanWorldLongText(update.memory, 600),
        role: cleanWorldText(update.role, 120),
        companion:
          typeof update.companion === "boolean" ? update.companion : undefined,
        notes: normalizeWorldStringList(update.notes, 12),
        statusValues:
          kind === "character"
            ? Object.fromEntries(
                characterStatusDefinitions.map((item: any) => {
                  const min = Number.isFinite(Number(item.min))
                    ? Number(item.min)
                    : 0;
                  const max = Number.isFinite(Number(item.max))
                    ? Math.max(min, Number(item.max))
                    : 100;
                  const fallback = Number.isFinite(Number(item.initialValue))
                    ? Number(item.initialValue)
                    : min;
                  const requested = Number(update?.statusValues?.[item.id]);
                  return [
                    item.id,
                    Math.max(
                      min,
                      Math.min(
                        max,
                        Number.isFinite(requested) ? requested : fallback,
                      ),
                    ),
                  ];
                }),
              )
            : undefined,
        reason: cleanWorldText(update.reason, 180),
      };
    })
    .filter(Boolean);
}

export function isSceneAnchoredPickupHotspot(hotspot: any) {
  if (!hotspot || typeof hotspot !== "object") return false;
  const pickupMode = cleanWorldText(hotspot.pickupMode, 30);
  const pickupItemId = cleanWorldText(hotspot.pickupItemId, 80);
  const pickupItemName = cleanWorldText(hotspot.pickupItemName, 100);
  return (
    (pickupMode === "requires_condition" || pickupMode === "allowed") &&
    Boolean(pickupItemId || pickupItemName)
  );
}

export function worldUpdateMatchesHotspotPickup(update: any, hotspot: any) {
  if (!update || update.kind !== "inventory" || update.operation !== "add")
    return false;
  const updateId = cleanWorldText(update.id, 80).toLowerCase();
  const updateName = cleanWorldText(
    update.name || update.title,
    100,
  ).toLowerCase();
  const pickupItemId = cleanWorldText(hotspot?.pickupItemId, 80).toLowerCase();
  const pickupItemName = cleanWorldText(
    hotspot?.pickupItemName,
    100,
  ).toLowerCase();
  return Boolean(
    (pickupItemId && updateId && updateId === pickupItemId) ||
    (pickupItemName && updateName && updateName === pickupItemName),
  );
}

export function buildAllowedPickupHotspotUpdatesFromInventoryAdd(
  update: any,
  hotspot: any,
) {
  const itemType = cleanWorldText(
    update?.itemType || update?.type || hotspot?.pickupItemType,
    30,
  );
  const quantity = Number(update?.quantity ?? hotspot?.pickupQuantity ?? 1);
  return {
    pickupMode: "allowed",
    pickupDisabledReason: "",
    pickupItemId:
      cleanWorldText(hotspot?.pickupItemId, 80) ||
      cleanWorldText(update?.id, 80),
    pickupItemName:
      cleanWorldText(hotspot?.pickupItemName, 100) ||
      cleanWorldText(update?.name || update?.title, 100),
    pickupItemType: worldItemTypes.has(itemType) ? itemType : "common",
    pickupQuantity: Number.isFinite(quantity)
      ? Math.max(1, Math.min(99, Math.floor(quantity)))
      : 1,
    pickupDescription:
      cleanWorldLongText(update?.description, 500) ||
      cleanWorldLongText(hotspot?.pickupDescription, 500),
    pickupUsable:
      typeof update?.usable === "boolean"
        ? update.usable
        : typeof hotspot?.pickupUsable === "boolean"
          ? hotspot.pickupUsable
          : true,
    pickupRemoveHotspot:
      typeof hotspot?.pickupRemoveHotspot === "boolean"
        ? hotspot.pickupRemoveHotspot
        : true,
  };
}

export function guardSceneAnchoredPickupLedger<
  T extends { worldUpdates?: any[]; hotspotUpdates?: any },
>(result: T, reqBody: any): T {
  const hotspot =
    reqBody?.hotspot && typeof reqBody.hotspot === "object"
      ? reqBody.hotspot
      : {};
  if (
    !isSceneAnchoredPickupHotspot(hotspot) ||
    !Array.isArray(result.worldUpdates)
  ) {
    return result;
  }

  const blockedPickupAdds: any[] = [];
  const safeWorldUpdates = result.worldUpdates.filter((update: any) => {
    const shouldBlock = worldUpdateMatchesHotspotPickup(update, hotspot);
    if (shouldBlock) blockedPickupAdds.push(update);
    return !shouldBlock;
  });
  if (blockedPickupAdds.length === 0) return result;

  const currentHotspotUpdates =
    result.hotspotUpdates && typeof result.hotspotUpdates === "object"
      ? result.hotspotUpdates
      : {};
  const pickupPatch = buildAllowedPickupHotspotUpdatesFromInventoryAdd(
    blockedPickupAdds[0],
    hotspot,
  );
  const normalizedCurrentMode = cleanWorldText(
    currentHotspotUpdates.pickupMode,
    30,
  );
  return {
    ...result,
    worldUpdates: safeWorldUpdates,
    hotspotUpdates: {
      ...pickupPatch,
      ...currentHotspotUpdates,
      pickupMode: normalizedCurrentMode === "none" ? "none" : "allowed",
      objectClass:
        normalizedCurrentMode === "none"
          ? currentHotspotUpdates.objectClass
          : "independent",
      pickupDisabledReason:
        normalizedCurrentMode === "none"
          ? currentHotspotUpdates.pickupDisabledReason ||
            cleanWorldText(hotspot?.pickupDisabledReason, 160)
          : "",
    },
  };
}

export function getDialogueActorKeys(reqBody: any) {
  const hotspot = reqBody?.hotspot || {};
  const stageCharacters = [
    ...(Array.isArray(reqBody?.sceneEventParticipants)
      ? reqBody.sceneEventParticipants
      : []),
    ...(Array.isArray(reqBody?.sceneEventCandidateParticipants)
      ? reqBody.sceneEventCandidateParticipants
      : []),
  ]
    .filter((participant: any) => participant?.kind === "character")
    .flatMap((participant: any) => [
      participant?.characterId,
      participant?.name,
    ]);
  return [
    reqBody?.characterName,
    reqBody?.entityName,
    reqBody?.dialogueCharacterProfile?.id,
    reqBody?.dialogueCharacterProfile?.name,
    hotspot?.characterId,
    hotspot?.characterName,
    hotspot?.entityName,
    hotspot?.label,
    ...stageCharacters,
  ]
    .map((value) => characterProfileMatchKey(value))
    .filter(Boolean);
}

export function worldCharacterMatchesActor(character: any, actorKeys: string[]) {
  if (actorKeys.length === 0) return false;
  const keys = [
    character?.id,
    character?.profileId,
    character?.name,
    character?.characterName,
  ]
    .map((value) => characterProfileMatchKey(value))
    .filter(Boolean);
  return actorKeys.some((actorKey) => keys.includes(actorKey));
}

export function getVisibleSceneCharacterKeys(reqBody: any) {
  const currentScene = reqBody?.currentScene || {};
  const sources = [
    reqBody?.hotspot,
    ...(Array.isArray(currentScene.hotspots) ? currentScene.hotspots : []),
    ...(Array.isArray(currentScene.objects) ? currentScene.objects : []),
  ].filter(Boolean);
  const keys = new Set<string>();
  sources.forEach((item: any) => {
    [
      item?.characterId,
      item?.profileId,
      item?.characterName,
      item?.entityName,
      item?.name,
      item?.label,
    ].forEach((value) => {
      const key = characterProfileMatchKey(value);
      if (key) keys.add(key);
    });
  });
  return keys;
}

export function characterProfileMatchKey(value: unknown) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
}

export const interactiveEntityKinds = new Set([
  "character",
  "item",
  "mechanism",
  "clue",
  "threat",
  "background",
]);

export function normalizeInteractiveEntityKind(value: unknown) {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  return interactiveEntityKinds.has(normalized) ? normalized : "character";
}

export function getFocusedInteractionEntityKind(reqBody: any) {
  const hotspot =
    reqBody?.hotspot && typeof reqBody.hotspot === "object"
      ? reqBody.hotspot
      : {};
  const explicitKind = String(
    reqBody?.entityKind || hotspot?.entityKind || "",
  ).trim();
  if (explicitKind) return normalizeInteractiveEntityKind(explicitKind);
  if (
    hotspot?.characterId ||
    hotspot?.characterName ||
    hotspot?.focusVisualKind === "character" ||
    hotspot?.focusDisplayMode === "dialogue-portrait" ||
    hotspot?.focusDisplayMode === "dialogue-bust"
  ) {
    return "character";
  }
  if (
    hotspot?.type === "note" ||
    hotspot?.objectClass ||
    hotspot?.pickupMode ||
    ["object", "paper", "screen", "device"].includes(hotspot?.focusVisualKind)
  ) {
    return "item";
  }
  return "character";
}

export function normalizeStatusValueForServer(value: any, type: string) {
  if (type === "number") {
    const number = Number(value);
    return Number.isFinite(number) ? number : undefined;
  }
  if (type === "toggle") {
    if (typeof value === "boolean") return value;
    if (typeof value === "string")
      return /^(true|yes|on|是|开启)$/i.test(value.trim());
    return Boolean(value);
  }
  if (type === "list" || type === "tags") {
    if (Array.isArray(value)) {
      return value
        .map((entry) => String(entry || "").trim())
        .filter(Boolean)
        .slice(0, 20);
    }
    const parts = String(value || "")
      .split(/[、,\n]/)
      .map((entry) => entry.trim())
      .filter(Boolean)
      .slice(0, 20);
    return parts;
  }
  return String(value ?? "")
    .trim()
    .slice(0, 120);
}

export function resolveKnownStatusCharacterTarget(update: any, reqBody: any) {
  if (getFocusedInteractionEntityKind(reqBody) !== "character") return null;
  const participants = normalizeSceneEventParticipantsForDirector(reqBody);
  const participantById = new Map(
    participants.map((participant: any) => [participant.id, participant]),
  );
  const rawParticipantId = cleanWorldText(update?.targetParticipantId, 120);
  const rawCharacterId = cleanWorldText(update?.targetCharacterId, 120);
  const rawCharacterName = cleanWorldText(update?.targetCharacterName, 80);
  const selectedParticipantId = cleanWorldText(
    reqBody?.selectedSceneEventParticipantId,
    120,
  );
  const requestedParticipant: any = rawParticipantId
    ? participantById.get(rawParticipantId)
    : selectedParticipantId
      ? participantById.get(selectedParticipantId)
      : undefined;
  if (rawParticipantId && !requestedParticipant) return null;
  if (requestedParticipant && requestedParticipant.kind !== "character")
    return null;

  const worldEntries = Object.entries(
    reqBody?.worldCharacters && typeof reqBody.worldCharacters === "object"
      ? reqBody.worldCharacters
      : {},
  ) as Array<[string, any]>;
  const hasExplicitTarget = Boolean(
    rawParticipantId || rawCharacterId || rawCharacterName,
  );
  const requestedKeys = (
    hasExplicitTarget
      ? [
          rawCharacterId,
          rawCharacterName,
          requestedParticipant?.characterId,
          requestedParticipant?.name,
        ]
      : [
          requestedParticipant?.characterId,
          requestedParticipant?.name,
          reqBody?.hotspot?.characterId,
          reqBody?.hotspot?.characterName,
          reqBody?.characterName,
          reqBody?.dialogueCharacterProfile?.id,
          reqBody?.dialogueCharacterProfile?.name,
        ]
  )
    .map((value) => characterProfileMatchKey(value))
    .filter(Boolean);
  const worldEntry = worldEntries.find(([id, character]) => {
    const knownKeys = [id, character?.id, character?.profileId, character?.name]
      .map((value) => characterProfileMatchKey(value))
      .filter(Boolean);
    return knownKeys.some((key) => requestedKeys.includes(key));
  });
  if (hasExplicitTarget && !worldEntry && !requestedParticipant) return null;

  const fallbackCharacterId = cleanWorldText(
    reqBody?.hotspot?.characterId || reqBody?.dialogueCharacterProfile?.id,
    120,
  );
  const fallbackCharacterName = cleanWorldText(
    reqBody?.hotspot?.characterName ||
      reqBody?.characterName ||
      reqBody?.dialogueCharacterProfile?.name,
    80,
  );
  const characterId =
    worldEntry?.[0] || requestedParticipant?.characterId || fallbackCharacterId;
  const characterName =
    worldEntry?.[1]?.name ||
    requestedParticipant?.name ||
    fallbackCharacterName;
  if (!characterId || !characterName) return null;
  return {
    participantId: requestedParticipant?.id || undefined,
    characterId,
    characterName,
  };
}

export function normalizeStatusUpdates(
  rawUpdates: any,
  reqBody: any,
  options: { allowWrites?: boolean } = {},
) {
  if (!options.allowWrites) return [];
  const panel = normalizeStatusPanelForAi(reqBody);
  const itemsById = new Map(
    panel.items
      .filter((item: any) => item.aiWritable !== false)
      .map((item: any) => [item.id, item]),
  );
  if (!itemsById.size || !Array.isArray(rawUpdates)) return [];

  const result = [];
  for (const update of rawUpdates.slice(0, 12)) {
    const itemId = String(update?.itemId || "").trim();
    const item = itemsById.get(itemId) as any;
    if (!item) continue;
    if (panel.version === 2) {
      if (item.type !== "number") continue;
      const stepDelta = Number(update?.stepDelta);
      if (
        !Number.isInteger(stepDelta) ||
        stepDelta === 0 ||
        Math.abs(stepDelta) > 3
      )
        continue;
      const target =
        item.group === "character"
          ? resolveKnownStatusCharacterTarget(update, reqBody)
          : null;
      if (item.group === "character" && !target) continue;
      if (
        item.group !== "character" &&
        (update?.targetParticipantId ||
          update?.targetCharacterId ||
          update?.targetCharacterName)
      )
        continue;
      result.push({
        itemId,
        operation: "add",
        stepDelta,
        reason: String(update?.reason || "")
          .trim()
          .slice(0, 100),
        targetParticipantId: target?.participantId,
        targetCharacterId: target?.characterId,
        targetCharacterName: target?.characterName,
      });
      continue;
    }
    const rawOperation = String(update?.operation || "set")
      .trim()
      .toLowerCase();
    let operation = statusPanelOperations.has(rawOperation)
      ? rawOperation
      : "set";
    if (item.type === "number" && !["set", "add"].includes(operation))
      operation = "set";
    if (item.type === "toggle" && !["set", "toggle"].includes(operation))
      operation = "set";
    if (item.type === "text") operation = "set";
    if (
      (item.type === "list" || item.type === "tags") &&
      !["set", "append", "remove"].includes(operation)
    ) {
      operation = "set";
    }
    const value =
      operation === "toggle"
        ? undefined
        : normalizeStatusValueForServer(update?.value, item.type);
    if (operation !== "toggle" && value === undefined) continue;
    const target =
      item.group === "character"
        ? resolveKnownStatusCharacterTarget(update, reqBody)
        : null;
    if (item.group === "character" && !target) continue;
    if (
      item.group !== "character" &&
      (update?.targetParticipantId ||
        update?.targetCharacterId ||
        update?.targetCharacterName)
    )
      continue;
    result.push({
      itemId,
      operation,
      value,
      reason: String(update?.reason || "")
        .trim()
        .slice(0, 100),
      targetParticipantId: target?.participantId,
      targetCharacterId: target?.characterId,
      targetCharacterName: target?.characterName,
    });
  }

  return result;
}

export const regionInteractionPickupModes = new Set([
  "none",
  "allowed",
  "requires_condition",
]);

export function normalizeRegionInteractionPickupMode(
  value: unknown,
  entityKind: string,
) {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  if (regionInteractionPickupModes.has(normalized)) return normalized;
  return "none";
}

export function clampNumber(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function cleanRuntimeDirectorText(value: unknown, maxLength: number) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, maxLength);
}

export const sceneEventStageSlots = new Set(["left", "center", "right"]);

export function normalizeSceneEventParticipantsForDirector(reqBody: any) {
  const source = Array.isArray(reqBody?.sceneEventParticipants)
    ? reqBody.sceneEventParticipants
    : [];
  return normalizeSceneEventParticipantList(source, 5);
}

export function normalizeSceneEventParticipantList(source: any[], limit = 5) {
  return source
    .map((participant: any) => {
      const id = cleanRuntimeDirectorText(participant?.id, 120);
      const name = cleanRuntimeDirectorText(participant?.name, 120);
      if (!id || !name) return null;
      const kind = ["character", "object", "system"].includes(participant?.kind)
        ? participant.kind
        : "character";
      const stageSlot = sceneEventStageSlots.has(participant?.stageSlot)
        ? participant.stageSlot
        : "center";
      return {
        id,
        name,
        kind,
        hotspotId:
          cleanRuntimeDirectorText(participant?.hotspotId, 120) || undefined,
        characterId:
          cleanRuntimeDirectorText(participant?.characterId, 120) || undefined,
        visualLabel:
          cleanRuntimeDirectorText(participant?.visualLabel, 120) || undefined,
        stageSlot,
        portraitMood:
          cleanRuntimeDirectorText(participant?.portraitMood, 80) || undefined,
        portraitOptions: Array.isArray(participant?.portraitOptions)
          ? participant.portraitOptions
              .map((option: any) => {
                const optionId = cleanRuntimeDirectorText(option?.id, 120);
                const label = cleanRuntimeDirectorText(option?.label, 80);
                if (!optionId || !label) return null;
                return {
                  id: optionId,
                  label,
                  mood: cleanRuntimeDirectorText(option?.mood, 80) || undefined,
                  note:
                    cleanRuntimeDirectorText(option?.note, 160) || undefined,
                };
              })
              .filter(Boolean)
              .slice(0, CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET)
          : [],
      };
    })
    .filter(Boolean)
    .slice(0, limit);
}
