import { autoOptionsEnabled, AUTO_OPTIONS_MARKER, AUTO_OPTIONS_JSON, normalizeAutoOptions } from "../../shared/autoOptions";
import {
  hasExplicitSpeechQuotesInLines,
  hasNarrationCue,
  hasQuotedSpeechCue,
  isQuotedSpeechLine,
  looksLikePureSceneNarration,
  splitMixedActionAndSpeechLine,
} from "../../shared/dialogueSpeechCue";
import { firstMeetingPrompt } from "./firstMeeting";
import { publicWorldBackground } from "../../shared/publicWorldBackground";
import { dialogueDirection } from "./storyDirection";
import {
  dialogueCharTarget,
  dialogueLengthInstruction,
  GROUP_ADDRESSEE_ID,
  normalizeDialogueReasoningEffort,
} from "../../shared/dialogueLength";
import { buildBudgetedDialogueHistoryMessages } from "../../shared/dialogueHistory";
import { readScenePhotos, photoContext } from "./dialoguePhotos";
// Extracted from ../routes/sceneRoutes.ts without behavior changes.
import { compileGlobalPresets } from "../runtimePromptPatches";
import { AI_PROMPT_IDS } from "../../shared/aiPromptCatalog";
import { prepareModelReferenceImage } from "../modelReferenceImage";
import { CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET, PERSONALITY_PORTRAIT_LABEL, normalizeCharacterPortraitMood } from "../../shared/characterPortraitLibrary";
import { makeId, perfNowMs, resolveImageInputToDataUrl, logPerf } from "./imageUtils";
import { callCharacterChatText, callCharacterChatTextStream, callCharacterTextJsonWithImages } from "./modelCalls";
import { buildTextContextPackPrompt, buildEventBoardMemoryPrompt, normalizeStatusPanelForAi, buildStatusPanelPrompt, cleanWorldText, normalizeWorldArray, WORLD_MONEY_ITEM_ID, buildWorldStatePrompt, normalizeSelectedInventoryItemsForAi, buildSelectedInventoryPrompt, normalizeDialogueHotspotUpdates, normalizeWorldUpdates, guardSceneAnchoredPickupLedger, normalizeInteractiveEntityKind, getFocusedInteractionEntityKind, normalizeStatusUpdates, cleanRuntimeDirectorText, sceneEventStageSlots, normalizeSceneEventParticipantsForDirector, normalizeSceneEventParticipantList, characterProfileMatchKey } from "./worldState";
import { buildScenarioStructurePrompt, buildCharacterProfilesPrompt, buildActorPerspectivePrompt, normalizeScenarioCharacterProfiles, profileMatchesAnyActorKey } from "./characterProfiles";
import {
  buildFollowDecisionPromptBlock,
  parseFollowDecisionMarkers,
  type DialogueFollowDecision,
} from "../../shared/followDecision";
import {
  buildEraConsequencesPromptBlock,
  describeCharacterMoodLabel,
  parseAllEraConsequenceMarkers,
  type CharacterMoodState,
  type DialogueEraConsequences,
  type DialogueMoodChange,
  type DialogueSceneLeave,
  type DialogueWorkDecision,
} from "../../shared/eraConsequences";
import {
  buildStageHarnessPromptBlock,
  parseStageHarnessOutput,
} from "../../shared/stageDirectorHarness";
import { fieldNotesForActor } from "../../shared/worldStoryteller";
import {
  buildActiveDailyEventStageBlock,
  buildLivingSettingPromptLines,
} from "../../shared/dailyChronicle";

export function getDialoguePromptIdForEntityKind(entityKind: string) {
  const kind = normalizeInteractiveEntityKind(entityKind);
  if (kind === "character") return AI_PROMPT_IDS.dialogueCharacter;
  return AI_PROMPT_IDS.dialogueItem;
}

export function getFocusedInteractionObjectState(reqBody: any): any {
  const hotspot =
    reqBody?.hotspot && typeof reqBody.hotspot === "object"
      ? reqBody.hotspot
      : {};
  const objects = Array.isArray(reqBody?.currentScene?.objects)
    ? reqBody.currentScene.objects
    : [];
  if (objects.length === 0) return {};

  const hotspotId = String(hotspot?.id || "").trim();
  const entityName = String(
    reqBody?.entityName ||
      hotspot?.entityName ||
      hotspot?.pickupItemName ||
      hotspot?.label ||
      "",
  )
    .trim()
    .toLowerCase();

  const matched =
    (hotspotId &&
      objects.find(
        (object: any) => String(object?.id || "").trim() === hotspotId,
      )) ||
    (hotspotId &&
      objects.find((object: any) => {
        const state =
          object?.state && typeof object.state === "object" ? object.state : {};
        return [
          state.hotspotId,
          state.sourceHotspotId,
          state.sourceHotspotLabel,
        ].some((value) => String(value || "").trim() === hotspotId);
      })) ||
    (entityName &&
      objects.find((object: any) => {
        const state =
          object?.state && typeof object.state === "object" ? object.state : {};
        return [
          object?.name,
          state.entityName,
          state.pickupItemName,
          state.name,
          state.label,
        ].some(
          (value) =>
            String(value || "")
              .trim()
              .toLowerCase() === entityName,
        );
      }));

  return matched?.state && typeof matched.state === "object"
    ? matched.state
    : {};
}

export function collectInteractionObjectVisionCandidates(reqBody: any) {
  const entityKind = getFocusedInteractionEntityKind(reqBody);
  if (entityKind === "character") return [];

  const hotspot =
    reqBody?.hotspot && typeof reqBody.hotspot === "object"
      ? reqBody.hotspot
      : {};
  const objectState = getFocusedInteractionObjectState(reqBody);
  const candidates: Array<{ label: string; value: unknown }> = [
    {
      label: "focused object cutout image",
      value: hotspot.focusCutoutImageUrl,
    },
    {
      label: "focused object cutout image from scene object",
      value: objectState.focusCutoutImageUrl,
    },
    {
      label: "focused object cutout image from scene object",
      value: objectState.cutoutImageUrl,
    },
    { label: "focused object generated image", value: hotspot.focusImageUrl },
    {
      label: "focused object generated image from scene object",
      value: objectState.focusImageUrl,
    },
    {
      label: "focused object generated image from scene object",
      value: objectState.imageUrl,
    },
    { label: "focused object local patch image", value: hotspot.patchImageUrl },
    {
      label: "focused object local patch image from scene object",
      value: objectState.patchImageUrl,
    },
    {
      label: "focused object original selected crop",
      value: hotspot.focusReferenceImageUrl,
    },
    {
      label: "focused object panorama composite",
      value: hotspot.compositeImageUrl,
    },
  ];

  const seen = new Set<string>();
  return candidates
    .map((candidate) => ({
      label: candidate.label,
      url: String(candidate.value || "").trim(),
    }))
    .filter((candidate) => {
      if (!candidate.url || seen.has(candidate.url)) return false;
      seen.add(candidate.url);
      return true;
    });
}

export async function buildInteractionObjectVisionImages(reqBody: any) {
  const candidates = collectInteractionObjectVisionCandidates(reqBody);
  const images: Array<{ label: string; url: string }> = [];
  for (const candidate of candidates) {
    try {
      const rawDataUrl = await resolveImageInputToDataUrl(candidate.url);
      const dataUrl = await prepareModelReferenceImage(
        rawDataUrl,
        candidate.label,
      );
      if (!dataUrl.startsWith("data:image/")) continue;
      images.push({
        label: candidate.label,
        url: dataUrl,
      });
      break;
    } catch (error) {
      console.warn("[interaction-object-vision:resolve]", {
        label: candidate.label,
        reason:
          error instanceof Error
            ? error.message.slice(0, 220)
            : String(error).slice(0, 220),
      });
    }
  }
  return images;
}

export const DEFAULT_INTERACTION_REPLY_SENTENCE_TARGET = 10;

export const MAX_INTERACTION_REPLY_SENTENCE_TARGET = 30;

export function normalizeInteractionReplySentenceTarget(value: unknown) {
  const numberValue = Math.round(Number(value));
  if (!Number.isFinite(numberValue))
    return DEFAULT_INTERACTION_REPLY_SENTENCE_TARGET;
  return Math.min(
    MAX_INTERACTION_REPLY_SENTENCE_TARGET,
    Math.max(1, numberValue),
  );
}

export function normalizeDialoguePortraitOptions(rawProfile: any) {
  const variants = Array.isArray(rawProfile?.portraitVariants)
    ? rawProfile.portraitVariants
    : [];
  return variants
    .slice(0, CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET)
    .map((variant: any) => {
      const id = String(variant?.id || "")
        .trim()
        .slice(0, 80);
      const label = String(variant?.label || "")
        .trim()
        .slice(0, 40);
      if (!id || !label) return null;
      return {
        id,
        label,
        mood: String(variant?.mood || "")
          .trim()
          .slice(0, 40),
        note: String(variant?.note || "")
          .trim()
          .slice(0, 180),
      };
    })
    .filter(Boolean);
}

export function buildDialoguePortraitPrompt(reqBody: any) {
  const profile = reqBody?.dialogueCharacterProfile;
  const variants = normalizeDialoguePortraitOptions(profile);
  if (!profile?.name || variants.length === 0) return "";
  return [
    "这个人物可以使用的立绘差分：",
    JSON.stringify({
      characterId: String(profile.id || "").slice(0, 80),
      characterName: String(profile.name || "").slice(0, 80),
      variants,
    }),
    "从这些差分里选择最符合这轮表演情绪和姿态的一张。portraitVariantId 必须使用已有 id；没有完全吻合的就选最接近的中性差分。portraitMood 写一个简短情绪。不要在人物台词里提到立绘。",
  ].join("\n");
}

export function isPickupMoneyTradeE2EScene(reqBody: any) {
  return reqBody?.currentScene?.state?.flags?.pickupMoneyTradeE2E === true;
}

export function hasE2EInventoryItem(reqBody: any, itemId: string) {
  const inventory = normalizeWorldArray(reqBody?.worldState?.inventory, 40);
  return inventory.some((item: any) => cleanWorldText(item?.id, 80) === itemId);
}

export function createPickupMoneyTradeE2EResponse(reqBody: any) {
  if (!isPickupMoneyTradeE2EScene(reqBody)) return null;

  const hotspotId = cleanWorldText(reqBody?.hotspot?.id, 80);
  const playerText = cleanWorldText(reqBody?.playerText, 600);
  const selectedItems = normalizeSelectedInventoryItemsForAi(reqBody);
  const hasSelectedScrewdriver = selectedItems.some(
    (item: any) =>
      cleanWorldText(item?.id, 80) === "test_screwdriver" ||
      cleanWorldText(item?.id, 80) === "qa_screwdriver" ||
      cleanWorldText(item?.name, 80).includes("螺丝刀"),
  );
  const selectedMoney = selectedItems.find(
    (item: any) => item?.id === WORLD_MONEY_ITEM_ID,
  ) as any;
  const selectedMoneyAmount = Number(
    selectedMoney?.amount ?? selectedMoney?.quantity ?? 0,
  );
  const selectedRose = selectedItems.find((item: any) => {
    const id = cleanWorldText(item?.id, 80);
    const name = cleanWorldText(item?.name, 80);
    return id === "e2e_rose" || id === "qa_rose" || name.includes("玫瑰");
  }) as any;
  const isGivingItem = /送|赠|交给|递给|给/.test(playerText);
  const isTradeIntent = /买|卖|交易|交换|付|付款|给钱|交钱/.test(playerText);
  const mentionsMarisa = /魔理沙|霧雨|雾雨|marisa/i.test(playerText);

  if (hotspotId === "stuck_relay") {
    if (!hasSelectedScrewdriver) {
      return {
        text: "继电器还被两颗小螺丝卡着。徒手去拽会把触点折弯，需要先从背包里带上合适的工具。",
        statusUpdates: [],
        worldUpdates: [],
        hotspotUpdates: {
          pickupMode: "requires_condition",
          pickupDisabledReason:
            "需要先从背包选择测试螺丝刀，把卡住的螺丝处理掉。",
          pickupItemId: "e2e_old_relay",
          pickupItemName: "旧继电器",
          pickupItemType: "key",
          pickupQuantity: 1,
          pickupDescription: "被工具撬松后可以取走的旧继电器。",
          pickupUsable: true,
          pickupRemoveHotspot: true,
        },
        portraitVariantId: "",
        portraitMood: "",
      };
    }
    return {
      text: "你用测试螺丝刀抵住缝隙，慢慢把两颗小螺丝拧松。继电器从旧面板边缘弹开了一点，现在已经可以完整取下来了。",
      statusUpdates: [],
      worldUpdates: [],
      hotspotUpdates: {
        pickupMode: "allowed",
        objectClass: "independent",
        pickupDisabledReason: "",
        pickupItemId: "e2e_old_relay",
        pickupItemName: "旧继电器",
        pickupItemType: "key",
        pickupQuantity: 1,
        pickupDescription: "被测试螺丝刀撬松后可以取走的旧继电器。",
        pickupUsable: true,
        pickupRemoveHotspot: true,
      },
      portraitVariantId: "",
      portraitMood: "",
    };
  }

  if (hotspotId === "qa_donation_box") {
    if (
      !selectedMoney ||
      selectedMoneyAmount <= 0 ||
      !/投|捐|赛钱|供奉|放进|塞进/.test(
        cleanWorldText(reqBody?.playerText, 240),
      )
    ) {
      return {
        text: "赛钱箱固定在石阶前，箱体和全景里的位置不会因为互动消失。你可以投钱、询问灵梦，或者检查箱口留下的符纸痕迹，但不能把整个箱子拿走。",
        statusUpdates: [],
        worldUpdates: [],
        hotspotUpdates: {
          pickupMode: "none",
          pickupDisabledReason:
            "这是固定在神社前的背景/场景物，不能直接收入背包。",
          pickupItemId: "qa_donation_box",
          pickupItemName: "神社赛钱箱",
          pickupItemType: "clue",
          pickupQuantity: 1,
          pickupDescription: "固定在神社前的赛钱箱。",
          pickupUsable: false,
          pickupRemoveHotspot: false,
        },
        portraitVariantId: "",
        portraitMood: "",
      };
    }
    const amount = Math.max(1, Math.min(selectedMoneyAmount, 10));
    return {
      text: `你把 ${amount} 钱投入赛钱箱，硬币落进木箱深处发出很轻的一声。灵梦的视线柔和了一点：“嗯，至少这次你不是来拆神社东西的。”`,
      statusUpdates: [],
      worldUpdates: [
        {
          kind: "money",
          operation: "remove",
          amount,
          currencyName: "钱",
          reason: "玩家向神社赛钱箱投钱。",
        },
        {
          kind: "character",
          operation: "memory",
          id: "char_reimu",
          characterId: "char_reimu",
          name: "博丽灵梦",
          characterName: "博丽灵梦",
          content: `玩家向赛钱箱投入了 ${amount} 钱，没有试图拿走固定场景物。`,
          memory: `玩家向赛钱箱投入了 ${amount} 钱，没有试图拿走固定场景物。`,
          relationship: "玩家愿意按神社规矩互动，灵梦态度略微缓和。",
          reason: "捐钱改变灵梦对玩家这次来访的印象。",
        },
      ],
      hotspotUpdates: {
        pickupMode: "none",
        pickupDisabledReason:
          "这是固定在神社前的背景/场景物，不能直接收入背包。",
        pickupItemId: "qa_donation_box",
        pickupItemName: "神社赛钱箱",
        pickupItemType: "clue",
        pickupQuantity: 1,
        pickupDescription: "固定在神社前的赛钱箱。",
        pickupUsable: false,
        pickupRemoveHotspot: false,
      },
      portraitVariantId: "",
      portraitMood: "soft",
    };
  }

  if (hotspotId === "qa_hakurei_shrine_char_reimu_hotspot") {
    if ((selectedRose && isGivingItem) || (selectedMoney && isTradeIntent)) {
      return null;
    }
    if (mentionsMarisa) {
      return {
        text: "灵梦先抬手拦住你伸向赛钱箱的视线：“可以让魔理沙看，但别把‘检查’说成‘拆’。”树影外传来扫帚轻轻落地的声音，魔理沙探头看了一眼箱口：“如果只是判断能不能动，那答案很简单，它不能当战利品拿走；想得到东西，就投钱、问主人，或者找箱子里允许交出的线索。”",
        statusUpdates: [],
        worldUpdates: [
          {
            kind: "character",
            operation: "memory",
            id: "char_reimu",
            characterId: "char_reimu",
            name: "博丽灵梦",
            characterName: "博丽灵梦",
            content:
              "玩家没有强拆赛钱箱，而是请附近的魔理沙一起判断固定场景物的状态。",
            memory:
              "玩家没有强拆赛钱箱，而是请附近的魔理沙一起判断固定场景物的状态。",
            relationship: "灵梦认为玩家这次至少愿意先问清楚规矩。",
            reason: "玩家让候选人物加入事件，但没有破坏神社固定物。",
          },
          {
            kind: "character",
            operation: "memory",
            id: "char_marisa",
            characterId: "char_marisa",
            name: "雾雨魔理沙",
            characterName: "雾雨魔理沙",
            content:
              "玩家点名让她来判断赛钱箱是否能动；她确认这是固定场景物，不应直接拿走。",
            memory:
              "玩家点名让她来判断赛钱箱是否能动；她确认这是固定场景物，不应直接拿走。",
            reason: "附近候选人物被玩家明确点名后加入演出。",
          },
        ],
        hotspotUpdates: {},
        portraitVariantId: "",
        portraitMood: "alert",
      };
    }
    return {
      text: "灵梦把扫帚横在身前，没有让话题散到别人身上：“你现在是在和我说话。想问赛钱箱、符纸或者神社规矩都可以，但别把附近的人都拉上台；除非你真的需要谁插手。”",
      statusUpdates: [],
      worldUpdates: [
        {
          kind: "character",
          operation: "memory",
          id: "char_reimu",
          characterId: "char_reimu",
          name: "博丽灵梦",
          characterName: "博丽灵梦",
          content: "玩家在神社与灵梦进行了一对一互动，附近人物没有自动加入。",
          memory: "玩家在神社与灵梦进行了一对一互动，附近人物没有自动加入。",
          reason: "验证普通互动不会让所有候选人物自动上台。",
        },
      ],
      hotspotUpdates: {},
      portraitVariantId: "",
      portraitMood: "neutral",
    };
  }

  if (hotspotId === "qa_magic_detector") {
    if (!hasSelectedScrewdriver) {
      return {
        text: "小型魔法检测器被藤蔓和两枚细螺丝卡在树根旁。徒手硬拽会把外壳折裂；它看起来可能能拿走，但当前条件还没满足。",
        statusUpdates: [],
        worldUpdates: [],
        hotspotUpdates: {
          pickupMode: "requires_condition",
          pickupDisabledReason:
            "需要先从背包选择小螺丝刀，或者得到魔理沙允许并帮忙处理卡扣。",
          pickupItemId: "qa_magic_detector_item",
          pickupItemName: "小型魔法检测器",
          pickupItemType: "key",
          pickupQuantity: 1,
          pickupDescription:
            "魔法森林里的小型检测器，拆下后可用于辨识异常魔力。",
          pickupUsable: true,
          pickupRemoveHotspot: true,
        },
        portraitVariantId: "",
        portraitMood: "",
      };
    }
    return {
      text: "你用小螺丝刀压住卡扣，把两枚细螺丝慢慢拧松。检测器从藤蔓缝里松开，现在已经变成可以独立拾取的物品。",
      statusUpdates: [],
      worldUpdates: [
        {
          kind: "character",
          operation: "memory",
          id: "char_marisa",
          characterId: "char_marisa",
          name: "雾雨魔理沙",
          characterName: "雾雨魔理沙",
          content: "玩家用小螺丝刀拆松了森林里的小型魔法检测器。",
          memory: "玩家用小螺丝刀拆松了森林里的小型魔法检测器。",
          reason: "魔法森林物品状态被玩家改变。",
        },
      ],
      hotspotUpdates: {
        pickupMode: "allowed",
        objectClass: "independent",
        pickupDisabledReason: "",
        pickupItemId: "qa_magic_detector_item",
        pickupItemName: "小型魔法检测器",
        pickupItemType: "key",
        pickupQuantity: 1,
        pickupDescription: "魔法森林里的小型检测器，拆下后可用于辨识异常魔力。",
        pickupUsable: true,
        pickupRemoveHotspot: true,
      },
      portraitVariantId: "",
      portraitMood: "",
    };
  }

  if (hotspotId === "qa_reimu_wallet_background") {
    return {
      text: "矮桌上的钱包明显属于房间主人，而且它已经是全景图里的一部分。你不能直接把整个钱包收入背包；如果继续互动，只能请求允许、检查外侧，或得到里面某个被允许交出的线索。",
      statusUpdates: [],
      worldUpdates: [
        {
          kind: "character",
          operation: "memory",
          id: "char_reimu",
          characterId: "char_reimu",
          name: "博丽灵梦",
          characterName: "博丽灵梦",
          content:
            "玩家注意到了房间里的钱包，但系统没有允许直接拿走私人背景物。",
          memory:
            "玩家注意到了房间里的钱包，但系统没有允许直接拿走私人背景物。",
          reason: "验证背景物不直接进入背包。",
        },
      ],
      hotspotUpdates: {
        pickupMode: "none",
        pickupDisabledReason:
          "这是私人背景物；拿走整个钱包会和全景图冲突，也不符合物品归属规则。",
        pickupItemId: "qa_wallet_background",
        pickupItemName: "矮桌上的钱包",
        pickupItemType: "clue",
        pickupQuantity: 1,
        pickupDescription: "灵梦房间矮桌上的私人钱包。",
        pickupUsable: false,
        pickupRemoveHotspot: false,
      },
      portraitVariantId: "",
      portraitMood: "",
    };
  }

  if (hotspotId === "npc_helper") {
    const alreadyHasBadge = hasE2EInventoryItem(reqBody, "e2e_helper_badge");
    return {
      text: alreadyHasBadge
        ? "仓库助手看了看你手里的徽章，点点头：“这个已经给你了，先拿它继续测吧。”"
        : "仓库助手从口袋里摸出一枚小徽章，直接放到你手里：“拿着吧，至少能证明你来过这里。”",
      statusUpdates: [],
      worldUpdates: alreadyHasBadge
        ? []
        : [
            {
              kind: "inventory",
              operation: "add",
              id: "e2e_helper_badge",
              name: "助手徽章",
              itemType: "quest",
              quantity: 1,
              description: "仓库助手交给你的随身小徽章。",
              source: "仓库助手",
              usable: true,
              reason: "NPC 主动赠与。",
            },
          ],
      hotspotUpdates: {},
      portraitVariantId: "",
      portraitMood: "",
    };
  }

  if (hotspotId === "qa_human_village_char_temp_vendor_hotspot") {
    const playerText = cleanWorldText(reqBody?.playerText, 300);
    const wantsPromotion =
      /升格|长期|常来|固定|喜欢|档案|家|住|个人地点|成为/.test(playerText);
    if (wantsPromotion) {
      return {
        text: "人里茶摊少女认真听完你的描述，把摊位上的空杯收好：“如果你真的还想再来，我会记住这个位置。下次你找我，就别只把我当路过的人了。”",
        statusUpdates: [],
        worldUpdates: [
          {
            kind: "character",
            operation: "update",
            id: "char_temp_vendor",
            characterId: "char_temp_vendor",
            name: "人里茶摊少女",
            characterName: "人里茶摊少女",
            role: "人间之里茶摊的临时人物，已被玩家升格为可长期追踪的角色。",
            relationship:
              "玩家表达了想长期认识她的意愿，她开始把玩家当成会回访的熟客。",
            memory:
              "玩家希望她从临时人物升格，补充了想以后常来茶摊见她的意愿。",
            homeSceneId: "qa_human_village",
            homeLocationKey: "human_village",
            currentSceneId: "qa_human_village",
            currentLocationKey: "human_village",
            presence: "present",
            activityTags: ["street", "shop", "public", "home", "tea_stall"],
            appearanceFrequency: "common",
            importance: "promoted",
            promoted: true,
            currentStateId: "promoted_vendor",
            currentStateLabel: "开始记住玩家的茶摊少女",
            notes: [
              "升格后应生成个人重互动地点、完整档案和更明显的立绘差分。",
              "她的常驻/高概率地点是人间之里茶摊。",
            ],
            reason: "玩家主动升格临时人物。",
          },
          {
            kind: "quest",
            operation: "update",
            id: "qa_world_closure_quest",
            title: "验证幻想乡世界闭环",
            status: "active",
            progress:
              "已验证临时人物可以通过互动升格，并写入 home/activityTags/appearanceFrequency 等移动规则。",
            reason: "升格人物验证通过。",
          },
        ],
        hotspotUpdates: {},
        portraitVariantId: "",
        portraitMood: "soft",
      };
    }
    const alreadyHasTea = hasE2EInventoryItem(reqBody, "qa_hot_tea");
    if (!selectedMoney || selectedMoneyAmount <= 0) {
      return {
        text: "人里茶摊少女把茶勺停在半空：“热茶 5 钱一杯。要买的话，先从背包旁边的钱里拿出要付的数目。”",
        statusUpdates: [],
        worldUpdates: [],
        hotspotUpdates: {},
        portraitVariantId: "",
        portraitMood: "neutral",
      };
    }
    if (selectedMoneyAmount < 5) {
      return {
        text: "她数了数你放在摊位上的钱，轻轻推回来：“不够哦，热茶是 5 钱。”",
        statusUpdates: [],
        worldUpdates: [],
        hotspotUpdates: {},
        portraitVariantId: "",
        portraitMood: "neutral",
      };
    }
    return {
      text: alreadyHasTea
        ? "她看见你手里已经有一杯热茶，笑着摇头：“先喝那杯吧，冷了就可惜了。”"
        : "她收下 5 钱，把一杯盖着竹盖的热茶递给你：“小心烫。要是路上遇到谁，也可以拿它当作开口的理由。”",
      statusUpdates: [],
      worldUpdates: alreadyHasTea
        ? []
        : [
            {
              kind: "money",
              operation: "remove",
              amount: 5,
              currencyName: "钱",
              reason: "在人间之里茶摊购买热茶。",
            },
            {
              kind: "inventory",
              operation: "add",
              id: "qa_hot_tea",
              name: "人里热茶",
              itemType: "consumable",
              quantity: 1,
              description:
                "从人间之里茶摊买到的热茶，可作为赠礼或打开话题的小物。",
              source: "人里茶摊少女",
              usable: true,
              reason: "金钱交易获得。",
            },
            {
              kind: "character",
              operation: "memory",
              id: "char_temp_vendor",
              characterId: "char_temp_vendor",
              name: "人里茶摊少女",
              characterName: "人里茶摊少女",
              content: "玩家在人间之里茶摊花 5 钱买了一杯热茶。",
              memory: "玩家在人间之里茶摊花 5 钱买了一杯热茶。",
              reason: "交易形成角色记忆。",
            },
          ],
      hotspotUpdates: {},
      portraitVariantId: "",
      portraitMood: "soft",
    };
  }

  if (hotspotId === "npc_vendor") {
    const alreadyHasFuse = hasE2EInventoryItem(reqBody, "e2e_spare_fuse");
    if (!selectedMoney || selectedMoneyAmount <= 0) {
      return {
        text: "零件商人把小盒子往自己这边挪了挪：“备用保险丝 5 钱一个。要交易的话，先把钱带上。”",
        statusUpdates: [],
        worldUpdates: [],
        hotspotUpdates: {},
        portraitVariantId: "",
        portraitMood: "",
      };
    }
    if (selectedMoneyAmount < 5) {
      return {
        text: "零件商人数了数你拿出来的钱，摇摇头：“不够，备用保险丝要 5 钱。”",
        statusUpdates: [],
        worldUpdates: [],
        hotspotUpdates: {},
        portraitVariantId: "",
        portraitMood: "",
      };
    }
    return {
      text: alreadyHasFuse
        ? "零件商人看见你已经拿着备用保险丝，摆了摆手：“先用那个吧，别重复买。”"
        : "零件商人收下 5 钱，从小盒子里挑出一枚备用保险丝交给你：“别弄弯，装之前先断电。”",
      statusUpdates: [],
      worldUpdates: alreadyHasFuse
        ? []
        : [
            {
              kind: "money",
              operation: "remove",
              amount: 5,
              currencyName: "钱",
              reason: "购买备用保险丝。",
            },
            {
              kind: "inventory",
              operation: "add",
              id: "e2e_spare_fuse",
              name: "备用保险丝",
              itemType: "key",
              quantity: 1,
              description: "从零件商人那里花 5 钱买到的备用保险丝。",
              source: "零件商人",
              usable: true,
              reason: "金钱交易获得。",
            },
          ],
      hotspotUpdates: {},
      portraitVariantId: "",
      portraitMood: "",
    };
  }

  return null;
}

export function isInventoryEdgeE2EScene(reqBody: any) {
  return reqBody?.currentScene?.state?.flags?.inventoryEdgeE2E === true;
}

export function createInventoryEdgeE2EResponse(reqBody: any) {
  if (!isInventoryEdgeE2EScene(reqBody)) return null;

  const hotspotId = cleanWorldText(reqBody?.hotspot?.id, 80);
  const playerText = cleanWorldText(reqBody?.playerText, 220);
  const selectedItems = normalizeSelectedInventoryItemsForAi(reqBody);
  const selectedMoney = selectedItems.find(
    (item: any) => item?.id === WORLD_MONEY_ITEM_ID,
  ) as any;
  const selectedMoneyAmount = Number(
    selectedMoney?.amount ?? selectedMoney?.quantity ?? 0,
  );
  const selectedRose = selectedItems.find((item: any) => {
    const id = cleanWorldText(item?.id, 80);
    const name = cleanWorldText(item?.name, 80);
    return id === "e2e_rose" || id === "qa_rose" || name.includes("玫瑰");
  }) as any;
  const roseItemId = cleanWorldText(selectedRose?.id, 80) || "e2e_rose";
  const hasRose = Boolean(selectedRose);
  const hasFuse = selectedItems.some(
    (item: any) => cleanWorldText(item?.id, 80) === "e2e_fuse",
  );
  const giving = /送|赠|交给|递给|给/.test(playerText);
  const justShowing =
    /只是|只|看看|给你看|展示|闻/.test(playerText) &&
    /不送|不给|不交|看|展示|闻/.test(playerText);

  const focusedCharacterId = cleanWorldText(
    reqBody?.hotspot?.characterId || reqBody?.characterId,
    80,
  );
  const focusedCharacterName = cleanWorldText(
    reqBody?.hotspot?.characterName ||
      reqBody?.hotspot?.entityName ||
      reqBody?.characterName ||
      reqBody?.entityName,
    80,
  );
  const focusedEntityKind = normalizeInteractiveEntityKind(
    reqBody?.hotspot?.entityKind || reqBody?.entityKind,
  );
  if (
    focusedEntityKind === "character" &&
    focusedCharacterName &&
    hotspotId.startsWith("qa_") &&
    giving &&
    !justShowing
  ) {
    if (!hasRose) {
      return {
        text: `${focusedCharacterName}看了看你的手：“你说要送东西，但这轮没有从背包里拿出真实存在的玫瑰花。”`,
        statusUpdates: [],
        worldUpdates: [],
        hotspotUpdates: {},
        portraitVariantId: "",
        portraitMood: "neutral",
      };
    }
    return {
      text: `${focusedCharacterName}接过玫瑰花，先低头看了一眼花枝，再把它收在身侧：“我会记住这是你给我的。”`,
      statusUpdates: [],
      worldUpdates: [
        {
          kind: "inventory",
          operation: "remove",
          id: roseItemId,
          name: "玫瑰花",
          quantity: 1,
          reason: `玩家把一朵玫瑰花送给${focusedCharacterName}。`,
        },
        {
          kind: "character",
          operation: "memory",
          id: focusedCharacterId,
          characterId: focusedCharacterId,
          name: focusedCharacterName,
          characterName: focusedCharacterName,
          content: "玩家送给她一朵玫瑰花。",
          memory: "玩家送给她一朵玫瑰花。",
          relationship: "玩家送过花，这件事会影响后续互动的亲近感。",
          reason: "收到玩家赠礼。",
        },
      ],
      hotspotUpdates: {},
      portraitVariantId: "",
      portraitMood: "soft",
    };
  }

  if (hotspotId === "npc_flower_friend") {
    if (giving && !justShowing) {
      if (!hasRose) {
        return {
          text: "测试朋友看了看你的手：“你说要送玫瑰花，但这轮你没有从背包里把玫瑰花拿出来，所以她没有收到任何东西。”",
          statusUpdates: [],
          worldUpdates: [],
          hotspotUpdates: {},
          portraitVariantId: "",
          portraitMood: "",
        };
      }
      return {
        text: "测试朋友接过玫瑰花，小心地把花别在外套扣带上：“谢谢，我会记得这是你送的。”",
        statusUpdates: [],
        worldUpdates: [
          {
            kind: "inventory",
            operation: "remove",
            id: roseItemId,
            name: "玫瑰花",
            quantity: 1,
            reason: "玩家把一朵玫瑰花送给测试朋友。",
          },
          {
            kind: "character",
            operation: "memory",
            characterName: "测试朋友",
            content: "玩家送给她一朵玫瑰花。",
            reason: "收到玩家赠礼。",
          },
        ],
        hotspotUpdates: {},
        portraitVariantId: "",
        portraitMood: "",
      };
    }
    return {
      text: hasRose
        ? "测试朋友凑近看了看玫瑰花，笑了一下：“只是给我看看的话，那它还是你的。”"
        : "测试朋友等了一会儿，但你没有拿出真实存在的花。她只是礼貌地点点头。",
      statusUpdates: [],
      worldUpdates: [],
      hotspotUpdates: {},
      portraitVariantId: "",
      portraitMood: "",
    };
  }

  if (hotspotId === "npc_flower_reject") {
    return {
      text: hasRose
        ? "拒收测试员往后退了半步：“谢谢，但我不能收。花还在你手里。”"
        : "拒收测试员摇摇头：“你没有真的拿出可以交给我的东西。”",
      statusUpdates: [],
      worldUpdates: [],
      hotspotUpdates: {},
      portraitVariantId: "",
      portraitMood: "",
    };
  }

  if (hotspotId === "npc_flower_trade") {
    const alreadyHasNote = hasE2EInventoryItem(reqBody, "e2e_return_note");
    if (!hasRose) {
      return {
        text: "换礼测试员看了看你的手：“要交换的话，先把真实的玫瑰花从背包里拿出来。”",
        statusUpdates: [],
        worldUpdates: [],
        hotspotUpdates: {},
        portraitVariantId: "",
        portraitMood: "",
      };
    }
    return {
      text: alreadyHasNote
        ? "换礼测试员指了指你已经收好的回礼纸条：“这次交换已经完成过了。”"
        : "换礼测试员收下玫瑰花，把一张写着路线暗号的小纸条塞给你：“交换成立。”",
      statusUpdates: [],
      worldUpdates: alreadyHasNote
        ? []
        : [
            {
              kind: "inventory",
              operation: "remove",
              id: roseItemId,
              name: "玫瑰花",
              quantity: 1,
              reason: "玩家用玫瑰花交换回礼纸条。",
            },
            {
              kind: "inventory",
              operation: "add",
              id: "e2e_return_note",
              name: "回礼纸条",
              itemType: "clue",
              quantity: 1,
              description:
                "换礼测试员用来交换玫瑰花的小纸条，上面写着一段路线暗号。",
              source: "换礼测试员",
              usable: true,
              reason: "以物易物获得。",
            },
          ],
      hotspotUpdates: {},
      portraitVariantId: "",
      portraitMood: "",
    };
  }

  if (hotspotId === "locked_fuse_box") {
    if (!hasFuse) {
      return {
        text: "保险丝盒的空槽还露着铜色触点。你这轮没有从背包里拿出备用保险丝，所以装不上去。",
        statusUpdates: [],
        worldUpdates: [],
        hotspotUpdates: {},
        portraitVariantId: "",
        portraitMood: "",
      };
    }
    return {
      text: "你把备用保险丝推入空槽，保险丝卡进底座后就留在了盒子里。它不再作为背包物品保留。",
      statusUpdates: [],
      worldUpdates: [
        {
          kind: "inventory",
          operation: "remove",
          id: "e2e_fuse",
          name: "备用保险丝",
          quantity: 1,
          reason: "玩家把备用保险丝安装进测试保险丝盒。",
        },
      ],
      hotspotUpdates: {
        pickupMode: "none",
        pickupDisabledReason:
          "备用保险丝已经安装进固定设备，不能再作为可拾取物品拿走。",
      },
      portraitVariantId: "",
      portraitMood: "",
    };
  }

  if (hotspotId === "edge_vendor") {
    if (!selectedMoney || selectedMoneyAmount <= 0) {
      return {
        text: "边界商人敲了敲价格牌：“测试线圈 5 钱。要买的话，先把钱带上。”",
        statusUpdates: [],
        worldUpdates: [],
        hotspotUpdates: {},
        portraitVariantId: "",
        portraitMood: "",
      };
    }
    if (selectedMoneyAmount < 5) {
      return {
        text: "边界商人数了数你拿出来的钱：“不够，测试线圈要 5 钱。钱还是你的。”",
        statusUpdates: [],
        worldUpdates: [],
        hotspotUpdates: {},
        portraitVariantId: "",
        portraitMood: "",
      };
    }
    return {
      text: "边界商人收下 5 钱，把测试线圈递给你。",
      statusUpdates: [],
      worldUpdates: [
        {
          kind: "money",
          operation: "remove",
          amount: 5,
          currencyName: "钱",
          reason: "购买测试线圈。",
        },
        {
          kind: "inventory",
          operation: "add",
          id: "e2e_test_coil",
          name: "测试线圈",
          itemType: "key",
          quantity: 1,
          description: "边界商人卖出的测试线圈。",
          source: "边界商人",
          usable: true,
          reason: "金钱交易获得。",
        },
      ],
      hotspotUpdates: {},
      portraitVariantId: "",
      portraitMood: "",
    };
  }

  return null;
}

export function createDirectMoneyHandoverResponse(reqBody: any) {
  const playerText = cleanWorldText(reqBody?.playerText, 240);
  if (!playerText) return null;
  if (/买|购买|换|交易|售价|价格|卖/.test(playerText)) return null;
  if (!/给|递给|交给|塞给|打赏|小费|捐|贿赂/.test(playerText)) return null;

  const selectedItems = normalizeSelectedInventoryItemsForAi(reqBody);
  const selectedMoney = selectedItems.find(
    (item: any) => item?.id === WORLD_MONEY_ITEM_ID,
  ) as any;
  const amount = Number(selectedMoney?.amount ?? selectedMoney?.quantity ?? 0);
  if (!selectedMoney || !Number.isFinite(amount) || amount <= 0) return null;

  const stageParticipants = normalizeSceneEventParticipantsForDirector(reqBody);
  const selectedParticipantId = cleanRuntimeDirectorText(
    reqBody?.selectedSceneEventParticipantId,
    120,
  );
  const selectedStageParticipant =
    (selectedParticipantId
      ? stageParticipants.find(
          (participant: any) => participant.id === selectedParticipantId,
        )
      : null) || null;
  const entityKind = selectedStageParticipant
    ? selectedStageParticipant.kind === "character"
      ? "character"
      : "item"
    : normalizeInteractiveEntityKind(
        reqBody?.entityKind || reqBody?.hotspot?.entityKind,
      );
  const entityName =
    cleanWorldText(
      selectedStageParticipant?.name ||
        reqBody?.entityName ||
        reqBody?.hotspot?.entityName ||
        reqBody?.characterName,
      80,
    ) || "对方";
  const currencyName =
    cleanWorldText(
      selectedMoney.currencyName || selectedMoney.name || "钱",
      30,
    ) || "钱";
  const statusPanel = normalizeStatusPanelForAi(reqBody);
  const directStatusUpdates =
    entityKind === "character"
      ? normalizeStatusUpdates(
          statusPanel.items
            .filter(
              (item: any) =>
                item.aiWritable !== false && item.group === "character",
            )
            .flatMap((item: any) => {
              const statusText =
                `${item.id} ${item.label} ${item.description}`.toLowerCase();
              if (
                item.type === "number" &&
                /信任|好感|亲密|关系|态度|trust|favor|affection|relation/.test(
                  statusText,
                )
              ) {
                return [
                  statusPanel.version === 2
                    ? {
                        itemId: item.id,
                        stepDelta: amount >= 5 ? 2 : 1,
                        reason:
                          "玩家实际交付了选中的金钱，兑现了本轮互动承诺。",
                      }
                    : {
                        itemId: item.id,
                        operation: "add",
                        value: amount >= 5 ? 3 : 1,
                        reason:
                          "玩家实际交付了选中的金钱，兑现了本轮互动承诺。",
                      },
                ];
              }
              if (
                item.type === "text" &&
                /心情|态度|情绪|mood|attitude/.test(statusText)
              ) {
                return [
                  {
                    itemId: item.id,
                    operation: "set",
                    value: "态度缓和",
                    reason: "玩家实际交付了选中的金钱，对方确认交付成立。",
                  },
                ];
              }
              return [];
            }),
          reqBody,
          { allowWrites: true },
        )
      : [];
  const text =
    entityKind === "character"
      ? `${entityName}这次先看了看你手里实际拿出的${amount}${currencyName}，确认那不是空口说出的条件后，把钱收了过去。对方的态度因此缓和了一点，这一次交付已经成立。`
      : `你把实际拿出的${amount}${currencyName}交付出去。这个动作已经成立，钱从你的随身余额里扣除。`;
  const worldUpdates: any[] = [
    {
      kind: "money",
      operation: "remove",
      amount,
      currencyName,
      reason: "玩家在聚焦互动中实际交付了已选择的金钱。",
    },
  ];
  if (entityKind === "character") {
    worldUpdates.push({
      kind: "character",
      operation: "memory",
      characterName: entityName,
      content: `玩家实际交付了${amount}${currencyName}。`,
      reason: "收到玩家交付的金钱。",
    });
  }
  return {
    text,
    statusUpdates: directStatusUpdates,
    worldUpdates,
    hotspotUpdates: {},
    portraitVariantId: "",
    portraitMood: entityKind === "character" ? "neutral" : "",
  };
}

export function buildSceneDirectorWorldCharacters(reqBody: any) {
  const source =
    reqBody?.worldCharacters && typeof reqBody.worldCharacters === "object"
      ? Object.values(reqBody.worldCharacters)
      : [];
  return source.slice(0, 32).map((item: any) => ({
    id: item?.id,
    name: item?.name,
    profileId: item?.profileId,
    currentSceneId: item?.currentSceneId,
    currentLocationKey: item?.currentLocationKey,
    currentStateId: item?.currentStateId,
    currentStateLabel: item?.currentStateLabel,
    lastSeenAt: item?.lastSeenAt,
  }));
}

export const runtimeEventMineAnchorTypes = new Set([
  "scene",
  "hotspot",
  "character",
  "item",
  "mechanism",
  "location",
]);

export type RuntimeDirectorSceneCandidate = {
  sceneId: string;
  locationKey: string;
  title: string;
  subtitle: string;
  visitState: string;
  narrativeText: string;
  sceneTags?: string[];
  presenceLedger?: {
    presentCharacterIds?: string[];
    nearbyCharacterIds?: string[];
    fixedCharacterIds?: string[];
    sceneItemIds?: string[];
    backgroundItemIds?: string[];
    pickupItemIds?: string[];
  } | null;
  objects: Array<{
    name: string;
    description: string;
    state?: {
      entityKind?: string;
      entityName?: string;
      objectClass?: string;
      pickupMode?: string;
      pickupDisabledReason?: string;
    };
  }>;
  hotspots: Array<{
    id: string;
    label: string;
    type: string;
    entityKind?: string;
    entityName: string;
    characterName: string;
    characterId: string;
    interactionMode: string;
    pickupMode?: string;
    objectClass?: string;
  }>;
  hasArmedMine: boolean;
};

export function getRuntimeEventMineBudget(reqBody: any) {
  const raw = reqBody?.eventMineBudget || {};
  const maxNewMines = Math.max(
    0,
    Math.min(1, Math.floor(Number(raw.maxNewMines) || 0)),
  );
  return {
    availableSceneCount: Math.max(
      0,
      Math.floor(Number(raw.availableSceneCount) || 0),
    ),
    targetArmedMines: Math.max(
      0,
      Math.floor(Number(raw.targetArmedMines) || 0),
    ),
    armedMineCount: Math.max(0, Math.floor(Number(raw.armedMineCount) || 0)),
    maxNewMines,
    occupiedSceneIds: Array.isArray(raw.occupiedSceneIds)
      ? raw.occupiedSceneIds
          .map((item: unknown) => cleanRuntimeDirectorText(item, 120))
          .filter(Boolean)
      : [],
    occupiedLocationKeys: Array.isArray(raw.occupiedLocationKeys)
      ? raw.occupiedLocationKeys
          .map((item: unknown) => cleanRuntimeDirectorText(item, 120))
          .filter(Boolean)
      : [],
  };
}

export function getRuntimeDirectorCurrentSceneKeys(reqBody: any) {
  const currentScene = reqBody?.currentScene || {};
  const sceneId = cleanRuntimeDirectorText(currentScene?.id, 120);
  const locationKey = cleanRuntimeDirectorText(
    currentScene?.locationKey,
    120,
  ).toLowerCase();
  return {
    sceneId,
    locationKey,
  };
}

export function getRuntimeDirectorSceneList(
  reqBody: any,
): RuntimeDirectorSceneCandidate[] {
  const occupied = getRuntimeEventMineBudget(reqBody);
  const occupiedSceneIds = new Set(occupied.occupiedSceneIds);
  const occupiedLocationKeys = new Set(
    occupied.occupiedLocationKeys.map((item) => item.toLowerCase()),
  );
  const currentSceneKeys = getRuntimeDirectorCurrentSceneKeys(reqBody);
  const rawScenes = Array.isArray(reqBody?.scenes) ? reqBody.scenes : [];
  const rawNodes = Array.isArray(reqBody?.sceneMapNodes)
    ? reqBody.sceneMapNodes
    : [];
  const nodeBySceneId = new Map<string, any>();
  rawNodes.forEach((node: any) => {
    const sceneId = cleanRuntimeDirectorText(node?.sceneId, 120);
    if (sceneId) nodeBySceneId.set(sceneId, node);
  });

  const used = new Set<string>();
  return rawScenes
    .map((scene: any): RuntimeDirectorSceneCandidate | null => {
      const sceneId = cleanRuntimeDirectorText(scene?.id, 120);
      const locationKey = cleanRuntimeDirectorText(
        scene?.locationKey || scene?.title,
        120,
      );
      if (!sceneId && !locationKey) return null;
      if (
        sceneId &&
        currentSceneKeys.sceneId &&
        sceneId === currentSceneKeys.sceneId
      )
        return null;
      if (
        locationKey &&
        currentSceneKeys.locationKey &&
        locationKey.toLowerCase() === currentSceneKeys.locationKey
      ) {
        return null;
      }
      const key = sceneId || `location:${locationKey.toLowerCase()}`;
      if (used.has(key)) return null;
      used.add(key);
      const node = sceneId ? nodeBySceneId.get(sceneId) : null;
      return {
        sceneId,
        locationKey,
        title: cleanRuntimeDirectorText(scene?.title, 80),
        subtitle: cleanRuntimeDirectorText(scene?.subtitle, 120),
        sceneTags: Array.isArray(scene?.sceneTags)
          ? scene.sceneTags
              .slice(0, 8)
              .map((tag: any) => cleanRuntimeDirectorText(tag, 40))
              .filter(Boolean)
          : [],
        presenceLedger:
          scene?.presenceLedger && typeof scene.presenceLedger === "object"
            ? {
                presentCharacterIds: Array.isArray(
                  scene.presenceLedger.presentCharacterIds,
                )
                  ? scene.presenceLedger.presentCharacterIds
                      .slice(0, 8)
                      .map((item: any) => cleanRuntimeDirectorText(item, 80))
                      .filter(Boolean)
                  : [],
                nearbyCharacterIds: Array.isArray(
                  scene.presenceLedger.nearbyCharacterIds,
                )
                  ? scene.presenceLedger.nearbyCharacterIds
                      .slice(0, 8)
                      .map((item: any) => cleanRuntimeDirectorText(item, 80))
                      .filter(Boolean)
                  : [],
                fixedCharacterIds: Array.isArray(
                  scene.presenceLedger.fixedCharacterIds,
                )
                  ? scene.presenceLedger.fixedCharacterIds
                      .slice(0, 8)
                      .map((item: any) => cleanRuntimeDirectorText(item, 80))
                      .filter(Boolean)
                  : [],
                sceneItemIds: Array.isArray(scene.presenceLedger.sceneItemIds)
                  ? scene.presenceLedger.sceneItemIds
                      .slice(0, 8)
                      .map((item: any) => cleanRuntimeDirectorText(item, 80))
                      .filter(Boolean)
                  : [],
                backgroundItemIds: Array.isArray(
                  scene.presenceLedger.backgroundItemIds,
                )
                  ? scene.presenceLedger.backgroundItemIds
                      .slice(0, 8)
                      .map((item: any) => cleanRuntimeDirectorText(item, 80))
                      .filter(Boolean)
                  : [],
                pickupItemIds: Array.isArray(scene.presenceLedger.pickupItemIds)
                  ? scene.presenceLedger.pickupItemIds
                      .slice(0, 8)
                      .map((item: any) => cleanRuntimeDirectorText(item, 80))
                      .filter(Boolean)
                  : [],
              }
            : null,
        visitState: node?.visitState || "visited",
        narrativeText: cleanRuntimeDirectorText(scene?.narrativeText, 520),
        objects: Array.isArray(scene?.objects)
          ? scene.objects.slice(0, 8).map((object: any) => ({
              name: cleanRuntimeDirectorText(object?.name, 60),
              description: cleanRuntimeDirectorText(object?.description, 140),
              state: {
                entityKind: cleanRuntimeDirectorText(
                  object?.state?.entityKind,
                  40,
                ),
                entityName: cleanRuntimeDirectorText(
                  object?.state?.entityName,
                  60,
                ),
                objectClass: cleanRuntimeDirectorText(
                  object?.state?.objectClass,
                  40,
                ),
                pickupMode: cleanRuntimeDirectorText(
                  object?.state?.pickupMode,
                  40,
                ),
                pickupDisabledReason: cleanRuntimeDirectorText(
                  object?.state?.pickupDisabledReason,
                  120,
                ),
              },
            }))
          : [],
        hotspots: Array.isArray(scene?.hotspots)
          ? scene.hotspots.slice(0, 10).map((hotspot: any) => ({
              id: cleanRuntimeDirectorText(hotspot?.id, 80),
              label: cleanRuntimeDirectorText(hotspot?.label, 60),
              type: cleanRuntimeDirectorText(hotspot?.type, 30),
              entityKind: cleanRuntimeDirectorText(hotspot?.entityKind, 40),
              entityName: cleanRuntimeDirectorText(hotspot?.entityName, 60),
              characterName: cleanRuntimeDirectorText(
                hotspot?.characterName,
                60,
              ),
              characterId: cleanRuntimeDirectorText(hotspot?.characterId, 80),
              interactionMode: cleanRuntimeDirectorText(
                hotspot?.interactionMode,
                30,
              ),
              pickupMode: cleanRuntimeDirectorText(hotspot?.pickupMode, 40),
              objectClass: cleanRuntimeDirectorText(hotspot?.objectClass, 40),
            }))
          : [],
        hasArmedMine:
          (sceneId && occupiedSceneIds.has(sceneId)) ||
          (locationKey && occupiedLocationKeys.has(locationKey.toLowerCase())),
      };
    })
    .filter((scene): scene is RuntimeDirectorSceneCandidate => Boolean(scene))
    .slice(-24);
}

export function findRuntimeDirectorHotspot(
  scene: RuntimeDirectorSceneCandidate,
  hotspotId: string,
  textCandidates: unknown[],
) {
  if (!Array.isArray(scene.hotspots) || !scene.hotspots.length) return null;
  if (hotspotId) {
    const exact = scene.hotspots.find((hotspot) => hotspot.id === hotspotId);
    if (exact) return exact;
  }

  const needles = textCandidates
    .map((item) => cleanRuntimeDirectorText(item, 120).toLowerCase())
    .filter((item) => item.length >= 2);
  if (!needles.length) return null;

  return (
    scene.hotspots.find((hotspot) => {
      const parts = [
        hotspot.label,
        hotspot.entityName,
        hotspot.characterName,
        hotspot.characterId,
      ]
        .map((item) => cleanRuntimeDirectorText(item, 120).toLowerCase())
        .filter((item) => item.length >= 2);
      return parts.some((part) =>
        needles.some(
          (needle) => part.includes(needle) || needle.includes(part),
        ),
      );
    }) || null
  );
}

export function buildRuntimeEventMineDirectorPrompt(reqBody: any) {
  const budget = getRuntimeEventMineBudget(reqBody);
  const eventBoard = reqBody?.eventBoard || {};
  const scenes = getRuntimeDirectorSceneList(reqBody);
  const currentScene = reqBody?.currentScene || {};
  const directorCard = reqBody?.directorCard || null;
  const scenarioStructurePrompt = buildScenarioStructurePrompt(reqBody);
  const statusPanelPrompt = buildStatusPanelPrompt(reqBody);
  const worldStatePrompt = buildWorldStatePrompt(reqBody);
  const characterProfilesPrompt = buildCharacterProfilesPrompt(
    reqBody,
    "story",
  );
  const worldCharacters = buildSceneDirectorWorldCharacters(reqBody);
  const textContextPackPrompt = buildTextContextPackPrompt(
    reqBody,
    "runtime_event_mine",
    [
      "author_bible",
      "runtime_ledger",
      "director_board",
      "current_interaction",
      "recent_history",
    ],
  );
  const recentEvents = Array.isArray(eventBoard?.recentEvents)
    ? eventBoard.recentEvents.slice(-10).map((event: any) => ({
        text: cleanRuntimeDirectorText(event?.text, 240),
        sceneId: cleanRuntimeDirectorText(event?.sceneId, 120),
        locationKey: cleanRuntimeDirectorText(event?.locationKey, 120),
        importance: cleanRuntimeDirectorText(event?.importance, 20),
      }))
    : [];
  const longTermSummaries = Array.isArray(eventBoard?.longTermSummaries)
    ? eventBoard.longTermSummaries.slice(-8).map((summary: any) => ({
        scope: cleanRuntimeDirectorText(summary?.scope, 30),
        title: cleanRuntimeDirectorText(summary?.title, 120),
        text: cleanRuntimeDirectorText(summary?.text, 420),
        sceneId: cleanRuntimeDirectorText(summary?.sceneId, 120),
        locationKey: cleanRuntimeDirectorText(summary?.locationKey, 120),
        importance: cleanRuntimeDirectorText(summary?.importance, 20),
        eventCount: Number(summary?.eventCount) || 0,
      }))
    : [];
  const armedMines = Array.isArray(eventBoard?.eventMines)
    ? eventBoard.eventMines
        .filter((mine: any) => mine?.status === "armed")
        .slice(-8)
        .map((mine: any) => ({
          sceneId: cleanRuntimeDirectorText(mine?.sceneId, 120),
          locationKey: cleanRuntimeDirectorText(mine?.locationKey, 120),
          title: cleanRuntimeDirectorText(mine?.title, 120),
          summary: cleanRuntimeDirectorText(mine?.summary, 220),
        }))
    : [];

  return `
You are the runtime event director for an explorable AI-created world.

Your job is to quietly pre-place at most ${budget.maxNewMines} future event mine. An event mine is an invisible planned beat that fires only when the player later enters the target scene. It should make the world feel alive without interrupting the current workflow.

${textContextPackPrompt}

Hard rules:
- If maxNewMines is 0, return {"mines":[],"reason":"budget full"}.
- Return no more than ${budget.maxNewMines} mine.
- Use trigger on_enter_scene only.
- Choose only from available scenes listed below.
- Do not choose the current scene, even if it appears in incoming data.
- Do not choose a scene where hasArmedMine is true.
- Prefer a place connected to recent important facts, long-term summaries, relationships, quests, clues, or known character positions.
- Long-term summaries are compressed old facts. Use them for continuity, but if they conflict with the current world ledger, the world ledger wins.
- Event board summary, director cards, and armed mines are director-only planning pressure. They are not actor memory and are not already-happened facts unless repeated in Recent important events, Long-term summaries, or the world ledger.
- If Optional revisit director card exists, treat it as preferred intent, but skip it if it cannot be placed in an available non-current scene.
- If the beat belongs to a visible hotspot, character, item, mechanism, or clue listed in target scene hotspots, return that exact hotspotId. Never invent hotspotId.
- Prefer a real target from target scene hotspots or objects. A scene-level mine is allowed only when it still points at a concrete visible feature or established scene state, not a floating narrator announcement.
- Use target scene presenceLedger as placement truth: presentCharacterIds may participate if the beat needs them; nearbyCharacterIds are possible later interruptions or offscreen context; fixedCharacterIds are high-probability scene ties, not mandatory stage participants.
- Do not make every present/nearby/fixed person join. The mine is only an opening pressure attached to one concrete target; later event-turn generation can decide whether another same-scene person actually interrupts.
- Respect object classes and pickup modes from the target scene. Background/fixed objects should create inspection or story pressure, not direct inventory rewards.
- Do not create a new full scene, image request, combat system, inventory rewrite, or long quest chain.
- The openingLine is what the player will see in the action log after entering that scene. It must be concise, concrete, and immediately playable.
- Use Chinese for title, openingLine, summary, anchorName, and reason.

Scenario:
Title: ${cleanRuntimeDirectorText(reqBody?.scenarioTitle || "Untitled scenario", 120)}
Description: ${cleanRuntimeDirectorText(reqBody?.scenarioDescription || "", 600)}
${scenarioStructurePrompt}
Core rules:
${cleanRuntimeDirectorText(reqBody?.scenarioPrompt || "", 1200)}

${statusPanelPrompt}

${worldStatePrompt}

${characterProfilesPrompt}

Current scene:
${JSON.stringify({
  sceneId: currentScene?.id,
  title: currentScene?.title,
  locationKey: currentScene?.locationKey,
  narrativeText: cleanRuntimeDirectorText(currentScene?.narrativeText, 700),
})}

Event board summary:
${cleanRuntimeDirectorText(eventBoard?.summary, 1200) || "None."}

Long-term summaries:
${JSON.stringify(longTermSummaries)}

Recent important events:
${JSON.stringify(recentEvents)}

Already armed event mines:
${JSON.stringify(armedMines)}

Optional revisit director card:
${
  directorCard
    ? JSON.stringify({
        title: cleanRuntimeDirectorText(directorCard?.title, 120),
        summary: cleanRuntimeDirectorText(directorCard?.summary, 360),
        targetKind: cleanRuntimeDirectorText(directorCard?.targetKind, 40),
        targetName: cleanRuntimeDirectorText(directorCard?.targetName, 120),
        openingLine: cleanRuntimeDirectorText(directorCard?.openingLine, 220),
        playerPrompt: cleanRuntimeDirectorText(directorCard?.playerPrompt, 220),
        rewardHint: cleanRuntimeDirectorText(directorCard?.rewardHint, 220),
        penaltyHint: cleanRuntimeDirectorText(directorCard?.penaltyHint, 220),
      })
    : "None."
}

Known world character locations and states:
${JSON.stringify(worldCharacters)}

Available target scenes:
${JSON.stringify(scenes)}

Budget:
${JSON.stringify(budget)}

Return valid JSON only:
{
  "mines": [
    {
      "sceneId": "existing sceneId from Available target scenes",
      "locationKey": "matching locationKey",
      "hotspotId": "optional exact hotspot id from the target scene hotspots",
      "anchorType": "scene | hotspot | character | item | mechanism | location",
      "anchorName": "short target name",
      "title": "short event title",
      "openingLine": "1-2 Chinese sentences shown when player enters the target scene",
      "summary": "short director summary of why this is placed",
      "priority": 0
    }
  ],
  "reason": "short reason or skip reason"
}
`.trim();
}

export function normalizeRuntimeEventMinePlan(raw: any, reqBody: any) {
  const budget = getRuntimeEventMineBudget(reqBody);
  if (budget.maxNewMines <= 0) {
    return { mines: [], skipped: true, reason: "event mine budget is full" };
  }
  const availableScenes = getRuntimeDirectorSceneList(reqBody);
  const availableBySceneId = new Map(
    availableScenes
      .filter((scene: any) => !scene.hasArmedMine && scene.sceneId)
      .map((scene: any) => [scene.sceneId, scene]),
  );
  const availableByLocationKey = new Map(
    availableScenes
      .filter((scene: any) => !scene.hasArmedMine && scene.locationKey)
      .map((scene: any) => [scene.locationKey.toLowerCase(), scene]),
  );
  const source = raw?.plan || raw?.directorPlan || raw;
  const rawMines = Array.isArray(source?.mines)
    ? source.mines
    : Array.isArray(source?.eventMines)
      ? source.eventMines
      : [];
  const used = new Set<string>();
  const mines = [];

  for (const item of rawMines) {
    if (mines.length >= budget.maxNewMines) break;
    const rawSceneId = cleanRuntimeDirectorText(
      item?.sceneId || item?.targetSceneId,
      120,
    );
    const rawLocationKey = cleanRuntimeDirectorText(
      item?.locationKey || item?.targetLocationKey,
      120,
    );
    const scene =
      (rawSceneId && availableBySceneId.get(rawSceneId)) ||
      (rawLocationKey &&
        availableByLocationKey.get(rawLocationKey.toLowerCase()));
    if (!scene) continue;
    const placementKey =
      scene.sceneId || `location:${scene.locationKey.toLowerCase()}`;
    if (used.has(placementKey)) continue;
    used.add(placementKey);

    const title = cleanRuntimeDirectorText(item?.title || item?.eventTitle, 80);
    const openingLine = cleanRuntimeDirectorText(
      item?.openingLine || item?.line || item?.text,
      220,
    );
    const summary = cleanRuntimeDirectorText(
      item?.summary || item?.reason || source?.reason,
      360,
    );
    if (!title && !openingLine && !summary) continue;
    const requestedHotspotId = cleanRuntimeDirectorText(
      item?.hotspotId || item?.targetHotspotId,
      120,
    );
    const requestedAnchorType = String(item?.anchorType || "").trim();
    const matchedHotspot = requestedHotspotId
      ? findRuntimeDirectorHotspot(scene, requestedHotspotId, [])
      : findRuntimeDirectorHotspot(scene, "", [
          item?.anchorName,
          item?.targetName,
          title,
          openingLine,
          summary,
        ]);
    const anchorType =
      matchedHotspot &&
      (!runtimeEventMineAnchorTypes.has(requestedAnchorType) ||
        requestedAnchorType === "scene")
        ? "hotspot"
        : runtimeEventMineAnchorTypes.has(requestedAnchorType)
          ? requestedAnchorType
          : "scene";
    const anchorName = cleanRuntimeDirectorText(
      item?.anchorName ||
        item?.targetName ||
        matchedHotspot?.label ||
        matchedHotspot?.entityName ||
        matchedHotspot?.characterName ||
        scene.title ||
        scene.locationKey,
      80,
    );
    const priority = Number(item?.priority);
    mines.push({
      id: makeId("runtime_event_mine"),
      status: "armed",
      trigger: "on_enter_scene",
      sceneId: scene.sceneId,
      locationKey: scene.locationKey,
      hotspotId: matchedHotspot?.id || "",
      anchorType,
      anchorName,
      title: title || openingLine || "新的场景事件",
      openingLine,
      summary,
      priority: Number.isFinite(priority)
        ? Math.max(-5, Math.min(5, priority))
        : 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  }

  return {
    mines,
    skipped: mines.length === 0,
    reason: cleanRuntimeDirectorText(source?.reason || raw?.reason, 220),
  };
}

export async function planRuntimeEventMines(reqBody: any) {
  const budget = getRuntimeEventMineBudget(reqBody);
  if (budget.maxNewMines <= 0) {
    return { mines: [], skipped: true, reason: "event mine budget is full" };
  }
  const startedAt = perfNowMs();
  const rawPlan = await callCharacterTextJsonWithImages({
    settings: reqBody.settings,
    prompt: buildRuntimeEventMineDirectorPrompt(reqBody),
    images: [],
    label: "runtime event mine director",
    timeoutMs: 90000,
  });
  const plan = normalizeRuntimeEventMinePlan(rawPlan, reqBody);
  logPerf("runtime-event-mine-director", startedAt, {
    mines: plan.mines.length,
    skipped: plan.skipped,
  });
  return plan;
}

export const directorCardKinds = new Set(["discovery", "revisit"]);

export const directorCardTargetKinds = new Set([
  "auto",
  "character",
  "item",
  "mechanism",
  "clue",
  "threat",
  "location",
  "region",
]);

export const directedEventOutcomes = new Set([
  "continue",
  "reward",
  "penalty",
  "settle",
]);

export const sceneEventBeatKinds = new Set([
  "speech",
  "action",
  "ensemble",
  "narration",
]);

export const sceneEventStageStates = new Set([
  "hidden",
  "normal",
  "active",
  "dimmed",
  "exited",
]);

export const sceneEventStageMotions = new Set([
  "none",
  "enter",
  "exit",
  "stepIn",
  "stepBack",
  "leanIn",
  "recoil",
  "bump",
]);

export function normalizeSceneEventStageDistance(value: any) {
  void value;
  return "medium";
}

export function normalizeSceneEventStageMotion(value: any) {
  const cleaned = cleanRuntimeDirectorText(value, 24);
  return sceneEventStageMotions.has(cleaned) ? cleaned : "none";
}

export function normalizeSceneEventCandidateParticipantsForDirector(reqBody: any) {
  const source = Array.isArray(reqBody?.sceneEventCandidateParticipants)
    ? reqBody.sceneEventCandidateParticipants
    : [];
  return normalizeSceneEventParticipantList(source, 8);
}

const HALFWIDTH_TO_FULLWIDTH_PUNCT: Record<string, string> = {
  ",": "，",
  "?": "？",
  "!": "！",
  ";": "；",
  ":": "：",
};

export function normalizeChineseDialoguePunctuation(rawText: string) {
  let text = String(rawText || "");
  if (!text || !/[\u4e00-\u9fff]/.test(text)) return text;
  let prev = "";
  while (prev !== text) {
    prev = text;
    text = text.replace(
      /([\u4e00-\u9fff」』”’》）】…—，。？！；：])\s*([,?!;:])/g,
      (_, left: string, punct: string) =>
        `${left}${HALFWIDTH_TO_FULLWIDTH_PUNCT[punct] || punct}`,
    );
  }
  text = text.replace(/"([^"\n]{1,60})"/g, (_m, inner: string) =>
    /[\u4e00-\u9fff]/.test(inner) ? `『${inner}』` : `"${inner}"`,
  );
  return text;
}

export function cleanSpeechBeatText(rawText: string, speakerName?: string) {
  let text = String(rawText || "")
    .replace(/\[{1,2}\s*TIME[_\s-]?PASS(?:\s*[:：]\s*[^\]\n]{0,24})?\s*\]{1,2}/gi, "")
    .trim();
  if (!text) return "";
  const escapedSpeaker = String(speakerName || "")
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (escapedSpeaker) {
    const prefixRe = new RegExp(
      `^(?:\\*{1,2})?(?:[「『【\\[（(]?)${escapedSpeaker}(?:[」』】\\]）)]?)(?:\\*{1,2})?\\s*[:：]\\s*`,
    );
    text = text.replace(prefixRe, "").trim();
  }
  const quotePairs: Array<[string, string]> = [
    ["「", "」"],
    ["『", "』"],
    ["“", "”"],
    ['"', '"'],
  ];
  for (const [open, close] of quotePairs) {
    if (text.length >= 2 && text.startsWith(open) && text.endsWith(close)) {
      const inner = text.slice(open.length, text.length - close.length);
      if (inner.trim() && !inner.includes(close)) {
        text = inner.trim();
        break;
      }
    }
  }
  return normalizeChineseDialoguePunctuation(text);
}

export function normalizeSceneEventTurnBeats(raw: any, reqBody: any) {
  const isPlainDialogue = isPlainDialogueTurnRequest(reqBody);
  const participants = normalizeSceneEventParticipantsForDirector(reqBody);
  const candidateParticipants =
    normalizeSceneEventCandidateParticipantsForDirector(reqBody).filter(
      (candidate: any) =>
        !participants.some(
          (participant: any) => participant.id === candidate.id,
        ),
    );
  const usableParticipants = [...participants, ...candidateParticipants];
  const participantsById = new Map<string, any>(
    usableParticipants.map((participant: any) => [participant.id, participant]),
  );
  const stageParticipantIds = new Set(
    participants.map((participant: any) => participant.id),
  );
  const resolveParticipant = (rawId?: string, rawName?: string): any | null => {
    const idToken = cleanRuntimeDirectorText(rawId, 120);
    const nameToken = cleanRuntimeDirectorText(rawName, 80);
    if (!idToken && !nameToken) return null;

    // 1) 精确 participant.id
    if (idToken && participantsById.has(idToken)) {
      return participantsById.get(idToken);
    }

    // 2) 精确 participant.characterId（优先已在场角色）
    if (idToken) {
      const idKey = characterProfileMatchKey(idToken);
      const byCharId = usableParticipants.find(
        (p: any) =>
          (p.characterId && p.characterId === idToken) ||
          (idKey && p.characterId && characterProfileMatchKey(p.characterId) === idKey),
      );
      if (byCharId) return byCharId;
    }

    // 3) 精确匹配角色名（同时兼容把名字直接写进 speakerId/actorId 或 speakerName/actorName）
    const nameKeys = [nameToken, idToken]
      .map((token) => characterProfileMatchKey(token))
      .filter(Boolean);
    for (const key of nameKeys) {
      const exactByName = usableParticipants.find(
        (p: any) => p.name && characterProfileMatchKey(p.name) === key,
      );
      if (exactByName) return exactByName;
    }

    // 4) 在可用参与者中唯一命中简称（如 “阿求” -> “稗田阿求”、“文” 仅当 >=2 字唯一命中）
    for (const key of nameKeys) {
      if (key.length < 2) continue;
      const fuzzyMatches = usableParticipants.filter((p: any) => {
        const pKey = characterProfileMatchKey(p.name);
        if (!pKey) return false;
        return pKey.endsWith(key) || pKey.includes(key) || key.includes(pKey);
      });
      if (fuzzyMatches.length === 1) return fuzzyMatches[0];
    }

    return null;
  };
  const stageCharacterParticipants = participants.filter(
    (participant: any) => participant.kind === "character",
  );
  const shouldPromoteCandidateDirection = (state: string, focus: unknown) =>
    state === "active" || state === "normal" || focus === true;
  const promoteParticipant = (participantId?: string) => {
    if (!participantId || stageParticipantIds.has(participantId)) return;
    const participant = participantsById.get(participantId);
    if (!participant || participant.kind !== "character") return;
    participants.push(participant);
    stageParticipantIds.add(participantId);
  };
  const rawBeats = Array.isArray(raw?.beats) ? raw.beats : [];
  const beatLimit = Math.min(
    MAX_INTERACTION_REPLY_SENTENCE_TARGET,
    Math.max(
      16,
      normalizeInteractionReplySentenceTarget(
        reqBody?.settings?.interactionReplySentenceTarget,
      ),
    ),
  );
  return rawBeats
    .map((item: any, index: number) => {
      const rawText = cleanRuntimeDirectorText(
        item?.text || item?.line || item?.content,
        1200,
      );
      if (!rawText) return null;
      const rawKind = cleanRuntimeDirectorText(item?.kind, 24);
      const kind = sceneEventBeatKinds.has(rawKind) ? rawKind : "narration";
      const rawSpeakerId = cleanRuntimeDirectorText(item?.speakerId, 120);
      const rawSpeakerName = cleanRuntimeDirectorText(item?.speakerName, 80);
      const rawActorId = cleanRuntimeDirectorText(item?.actorId, 120);
      const rawActorName = cleanRuntimeDirectorText(item?.actorName, 80);
      let resolvedSpeaker =
        resolveParticipant(rawSpeakerId, rawSpeakerName) ||
        (kind === "speech" && (rawActorId || rawActorName)
          ? resolveParticipant(rawActorId, rawActorName)
          : null);
      if (kind === "speech" && !resolvedSpeaker && stageCharacterParticipants.length === 1) {
        resolvedSpeaker = stageCharacterParticipants[0];
      }
      const resolvedActor =
        resolveParticipant(rawActorId, rawActorName) ||
        (kind === "action" && (rawSpeakerId || rawSpeakerName)
          ? resolveParticipant(rawSpeakerId, rawSpeakerName)
          : null);
      const speakerId =
        resolvedSpeaker?.kind === "character" ? resolvedSpeaker.id : undefined;
      const actorId = resolvedActor?.id;
      const objectSpeechActorId =
        rawKind === "speech" &&
        !speakerId &&
        resolvedSpeaker?.kind === "object"
          ? resolvedSpeaker.id
          : undefined;
      const effectiveKind =
        rawKind === "speech" && objectSpeechActorId ? "action" : kind;
      const activeParticipantId = speakerId || actorId || objectSpeechActorId;
      const text =
        effectiveKind === "speech"
          ? cleanSpeechBeatText(rawText, resolvedSpeaker?.name || rawSpeakerName)
          : normalizeChineseDialoguePunctuation(rawText);
      if (!text) return null;
      promoteParticipant(activeParticipantId);
      const resolvedDirectionsByParticipantId = new Map<string, any>();
      if (Array.isArray(item?.stageDirections)) {
        item.stageDirections.forEach((direction: any) => {
          const resolvedDirParticipant = resolveParticipant(
            direction?.participantId,
            direction?.participantName,
          );
          const directionParticipantId = resolvedDirParticipant?.id || "";
          if (!directionParticipantId) return;
          resolvedDirectionsByParticipantId.set(directionParticipantId, direction);
          const directionState = cleanRuntimeDirectorText(direction?.state, 24);
          if (shouldPromoteCandidateDirection(directionState, direction?.focus)) {
            promoteParticipant(directionParticipantId);
          }
        });
      }
      const beatTopMotion = normalizeSceneEventStageMotion(item?.motion);
      const stageDirections = participants.map((participant: any) => {
        const rawDirection = resolvedDirectionsByParticipantId.get(participant.id) || null;
        const rawState = cleanRuntimeDirectorText(rawDirection?.state, 24);
        const isActiveTarget = Boolean(
          activeParticipantId && participant.id === activeParticipantId,
        );
        const keepCharacterVisible =
          (isPlainDialogue || Boolean(activeParticipantId)) &&
          participant.kind === "character";
        const state =
          sceneEventStageStates.has(rawState) &&
          !(isPlainDialogue && participant.kind === "character" && rawState === "hidden")
            ? rawState
            : activeParticipantId
              ? isActiveTarget
                ? "active"
                : keepCharacterVisible
                  ? "dimmed"
                  : "hidden"
              : "normal";
        const rawSlot = cleanRuntimeDirectorText(rawDirection?.slot, 24);
        const slot = sceneEventStageSlots.has(rawSlot)
          ? rawSlot
          : participant.stageSlot;
        const motion = rawDirection?.motion
          ? normalizeSceneEventStageMotion(rawDirection.motion)
          : isActiveTarget
            ? beatTopMotion
            : "none";
        return {
          participantId: participant.id,
          state,
          slot,
          distance: normalizeSceneEventStageDistance(rawDirection?.distance),
          motion,
          focus: rawDirection?.focus === true || state === "active",
          portraitVariantId:
            cleanRuntimeDirectorText(
              rawDirection?.portraitVariantId || (isActiveTarget ? item?.portraitVariantId : ""),
              120,
            ) || undefined,
          portraitMood:
            cleanRuntimeDirectorText(
              rawDirection?.portraitMood || (isActiveTarget ? item?.portraitMood : ""),
              80,
            ) || undefined,
        };
      });
      return {
        id:
          cleanRuntimeDirectorText(item?.id, 120) ||
          `directed_event_ai_${Date.now()}_${index}`,
        kind: effectiveKind,
        speakerId: effectiveKind === "speech" ? speakerId : undefined,
        actorId:
          effectiveKind === "action" ? actorId || objectSpeechActorId : actorId,
        text,
        portraitVariantId:
          cleanRuntimeDirectorText(item?.portraitVariantId, 120) || undefined,
        portraitMood:
          cleanRuntimeDirectorText(item?.portraitMood, 80) || undefined,
        stageDirections,
      };
    })
    .filter(Boolean)
    .slice(0, beatLimit);
}

export function getDirectorCardKind(reqBody: any) {
  const kind = String(reqBody?.kind || "discovery").trim();
  return directorCardKinds.has(kind) ? kind : "discovery";
}

export function getDirectorCardTargetCount(reqBody: any) {
  const rawTarget = Math.floor(Number(reqBody?.targetCount));
  const targetCount = Number.isFinite(rawTarget) ? rawTarget : 4;
  const rawReady = Math.floor(Number(reqBody?.readyCount));
  const readyCount = Number.isFinite(rawReady) ? Math.max(0, rawReady) : 0;
  return {
    targetCount: Math.max(1, Math.min(6, targetCount)),
    readyCount,
    missingCount: Math.max(0, Math.min(6, targetCount - readyCount)),
  };
}

export function buildDirectorCardSceneContext(reqBody: any) {
  const currentScene = reqBody?.currentScene || null;
  const sceneHistory = Array.isArray(reqBody?.sceneHistory)
    ? reqBody.sceneHistory.slice(-8).map((scene: any) => ({
        id: cleanRuntimeDirectorText(scene?.id, 120),
        title: cleanRuntimeDirectorText(scene?.title, 80),
        locationKey: cleanRuntimeDirectorText(scene?.locationKey, 120),
        narrativeText: cleanRuntimeDirectorText(scene?.narrativeText, 360),
        hotspots: Array.isArray(scene?.hotspots)
          ? scene.hotspots.slice(0, 8).map((hotspot: any) => ({
              id: cleanRuntimeDirectorText(hotspot?.id, 80),
              label: cleanRuntimeDirectorText(hotspot?.label, 60),
              type: cleanRuntimeDirectorText(hotspot?.type, 30),
              entityKind: cleanRuntimeDirectorText(hotspot?.entityKind, 40),
              entityName: cleanRuntimeDirectorText(
                hotspot?.entityName || hotspot?.characterName,
                80,
              ),
            }))
          : [],
      }))
    : [];
  const sceneMapNodes = Array.isArray(reqBody?.sceneMapNodes)
    ? reqBody.sceneMapNodes.slice(-30).map((node: any) => ({
        sceneId: cleanRuntimeDirectorText(node?.sceneId, 120),
        locationKey: cleanRuntimeDirectorText(node?.locationKey, 120),
        visitState: cleanRuntimeDirectorText(node?.visitState, 30),
      }))
    : [];
  return {
    currentScene: currentScene
      ? {
          id: cleanRuntimeDirectorText(currentScene?.id, 120),
          title: cleanRuntimeDirectorText(currentScene?.title, 80),
          locationKey: cleanRuntimeDirectorText(currentScene?.locationKey, 120),
          narrativeText: cleanRuntimeDirectorText(
            currentScene?.narrativeText,
            520,
          ),
        }
      : null,
    recentScenes: sceneHistory,
    mapNodes: sceneMapNodes,
  };
}

export function buildDirectorCardPrompt(reqBody: any) {
  const kind = getDirectorCardKind(reqBody);
  const counts = getDirectorCardTargetCount(reqBody);
  const eventBoard = reqBody?.eventBoard || {};
  const scenarioStructurePrompt = buildScenarioStructurePrompt(reqBody);
  const statusPanelPrompt = buildStatusPanelPrompt(reqBody);
  const worldStatePrompt = buildWorldStatePrompt(reqBody);
  const characterProfilesPrompt = buildCharacterProfilesPrompt(
    reqBody,
    "story",
  );
  const worldCharacters = buildSceneDirectorWorldCharacters(reqBody);
  const sceneContext = buildDirectorCardSceneContext(reqBody);
  const textContextPackPrompt = buildTextContextPackPrompt(
    reqBody,
    "director_cards",
    [
      "author_bible",
      "visual_bible",
      "runtime_ledger",
      "director_board",
      "current_interaction",
      "recent_history",
    ],
  );
  const recentEvents = Array.isArray(eventBoard?.recentEvents)
    ? eventBoard.recentEvents.slice(-12).map((event: any) => ({
        text: cleanRuntimeDirectorText(event?.text, 260),
        sceneId: cleanRuntimeDirectorText(event?.sceneId, 120),
        locationKey: cleanRuntimeDirectorText(event?.locationKey, 120),
        importance: cleanRuntimeDirectorText(event?.importance, 20),
      }))
    : [];
  const longTermSummaries = Array.isArray(eventBoard?.longTermSummaries)
    ? eventBoard.longTermSummaries.slice(-8).map((summary: any) => ({
        scope: cleanRuntimeDirectorText(summary?.scope, 30),
        title: cleanRuntimeDirectorText(summary?.title, 120),
        text: cleanRuntimeDirectorText(summary?.text, 460),
        sceneId: cleanRuntimeDirectorText(summary?.sceneId, 120),
        locationKey: cleanRuntimeDirectorText(summary?.locationKey, 120),
        importance: cleanRuntimeDirectorText(summary?.importance, 20),
        eventCount: Number(summary?.eventCount) || 0,
      }))
    : [];
  const currentDeck = Array.isArray(
    kind === "discovery" ? eventBoard?.discoveryDeck : eventBoard?.revisitDeck,
  )
    ? (kind === "discovery" ? eventBoard.discoveryDeck : eventBoard.revisitDeck)
        .slice(-10)
        .map((card: any) => ({
          title: cleanRuntimeDirectorText(card?.title, 120),
          status: cleanRuntimeDirectorText(card?.status, 30),
          targetKind: cleanRuntimeDirectorText(card?.targetKind, 30),
          targetName: cleanRuntimeDirectorText(card?.targetName, 80),
          summary: cleanRuntimeDirectorText(card?.summary, 240),
        }))
    : [];
  const otherDeck = Array.isArray(
    kind === "discovery" ? eventBoard?.revisitDeck : eventBoard?.discoveryDeck,
  )
    ? (kind === "discovery" ? eventBoard.revisitDeck : eventBoard.discoveryDeck)
        .filter(
          (card: any) =>
            card?.status === "ready" || card?.status === "reserved",
        )
        .slice(-8)
        .map((card: any) => ({
          kind: cleanRuntimeDirectorText(card?.kind, 30),
          title: cleanRuntimeDirectorText(card?.title, 120),
          status: cleanRuntimeDirectorText(card?.status, 30),
          targetKind: cleanRuntimeDirectorText(card?.targetKind, 30),
          targetName: cleanRuntimeDirectorText(card?.targetName, 80),
          summary: cleanRuntimeDirectorText(card?.summary, 220),
        }))
    : [];
  const armedMines = Array.isArray(eventBoard?.eventMines)
    ? eventBoard.eventMines
        .filter((mine: any) => mine?.status === "armed")
        .slice(-8)
        .map((mine: any) => ({
          sceneId: cleanRuntimeDirectorText(mine?.sceneId, 120),
          locationKey: cleanRuntimeDirectorText(mine?.locationKey, 120),
          hotspotId: cleanRuntimeDirectorText(mine?.hotspotId, 80),
          anchorName: cleanRuntimeDirectorText(mine?.anchorName, 80),
          title: cleanRuntimeDirectorText(mine?.title, 120),
          summary: cleanRuntimeDirectorText(mine?.summary, 220),
        }))
    : [];
  const activeDirectedEvent = eventBoard?.activeDirectedEvent
    ? {
        status: cleanRuntimeDirectorText(
          eventBoard.activeDirectedEvent?.status,
          30,
        ),
        title: cleanRuntimeDirectorText(
          eventBoard.activeDirectedEvent?.title,
          120,
        ),
        sceneId: cleanRuntimeDirectorText(
          eventBoard.activeDirectedEvent?.sceneId,
          120,
        ),
        locationKey: cleanRuntimeDirectorText(
          eventBoard.activeDirectedEvent?.locationKey,
          120,
        ),
        hotspotId: cleanRuntimeDirectorText(
          eventBoard.activeDirectedEvent?.hotspotId,
          80,
        ),
        turnCount: Number(eventBoard.activeDirectedEvent?.turnCount) || 0,
        outcome: cleanRuntimeDirectorText(
          eventBoard.activeDirectedEvent?.outcome,
          30,
        ),
      }
    : null;
  const modeRules =
    kind === "discovery"
      ? [
          "Discovery cards are consumed before a newly selected scene image is generated.",
          "A discovery card may ask the image prompt to include a character, item, mechanism, clue, threat, anomaly, or situation if that visual element should truly exist in the new scene.",
          "Discovery cards must be visually placeable. If the event needs a target, visualIntent should describe a concrete visible thing the image can actually contain.",
          "Discovery cards should create optional curiosity, not forced interaction: a player can ignore the target and keep exploring.",
          "Prefer a target with a small playable question, contradiction, clue, pressure, or choice. Avoid generic furniture, nameless strangers, bland devices, or 'something strange' without a concrete hook.",
          "Each discovery card should make it obvious why the player might click: a clue to interpret, a risk to decide on, a suspicious change, a named/recognizable person, or a mechanism with a visible consequence.",
        ].join("\n")
      : [
          "Revisit cards are not for new scene images. They should become sparse future beats in already known scenes.",
          "A revisit card should prefer existing places, known characters, unresolved clues, or changed relationships.",
          "A revisit card is only useful if the runtime event mine planner can later place it into an existing non-current scene or a real target hotspot.",
          "Keep revisit cards quieter than discovery cards.",
        ].join("\n");

  return `
You are the generic director deck planner for an AI exploration game.

Generate up to ${counts.missingCount} ${kind} director cards. A card is not a full scene. It is a compact future beat that lets the game make exploration feel meaningful.

${textContextPackPrompt}

Hard rules:
- If missingCount is 0, return {"cards":[],"reason":"deck full"}.
- This is a universal game system. Do not assume a genre, stat name, reward type, currency, health, affection, combat, romance, or any specific card lore unless the scenario provides it.
- Use the scenario's own world rules, status panel, world state, character dossiers, long-term summaries, and recent events.
- Long-term summaries are compressed old facts. Use them for continuity, but if they conflict with the current world ledger, the world ledger wins.
- Treat Event board summary, existing cards, armed mines, and active directed event as director-only planning pressure. They are not actor memory and are not already-happened facts unless repeated in Recent important events, Long-term summaries, or the world ledger.
- Each new card should respond to at least one real source: an unresolved recent event, long-term summary, quest, clue, item, character state, relationship change, known location, active directed event aftermath, or director summary pressure.
- Avoid duplicates with Existing ${kind} deck, Other ready/reserved deck, Already armed event mines, and the Active directed event.
- Do not create fixed rewards. Give rewardHint and penaltyHint as short design intent; the later event turn resolver will map them to existing status/world fields.
- New scene discovery should be more likely to produce an optional playable target than revisit. Revisit should stay sparse.
- Do not write world facts, move characters, resolve quests, or reveal secrets here. A card is only a future beat candidate.
- Use Chinese for card title, summary, targetName, openingLine, playerPrompt, rewardHint, penaltyHint, and reason.
- Return valid JSON only.

Mode:
${modeRules}

Scenario:
Title: ${cleanRuntimeDirectorText(reqBody?.scenarioTitle || "Untitled scenario", 120)}
Description: ${cleanRuntimeDirectorText(reqBody?.scenarioDescription || "", 700)}
${scenarioStructurePrompt}
Core rules:
${cleanRuntimeDirectorText(reqBody?.scenarioPrompt || "", 1400)}
World art prompt, only for understanding style and not as event content:
${cleanRuntimeDirectorText(reqBody?.scenarioImagePrompt || "", 800)}

${statusPanelPrompt}

${worldStatePrompt}

${characterProfilesPrompt}

Known world character states:
${JSON.stringify(worldCharacters)}

Scene context:
${JSON.stringify(sceneContext)}

Event board summary:
${cleanRuntimeDirectorText(eventBoard?.summary, 1400) || "None."}

Long-term summaries:
${JSON.stringify(longTermSummaries)}

Recent important events:
${JSON.stringify(recentEvents)}

Existing ${kind} deck:
${JSON.stringify(currentDeck)}

Other ready/reserved deck:
${JSON.stringify(otherDeck)}

Already armed event mines:
${JSON.stringify(armedMines)}

Active directed event:
${activeDirectedEvent ? JSON.stringify(activeDirectedEvent) : "None."}

Counts:
${JSON.stringify(counts)}

Card design guidance:
- title: short event beat title.
- summary: what dramatic/playable situation this card is trying to create.
- visualIntent: if this card must affect a new scene image, describe the concrete visible target in one concise sentence. If no visual target is needed, leave it empty.
- targetKind: auto | character | item | mechanism | clue | threat | location | region. For discovery cards, avoid auto unless the target truly cannot be classified.
- targetName: short target name when useful.
- openingLine: optional first line/inspection hook the player may see if they choose to interact. Make it concrete, and do not write it as a mandatory cutscene.
- playerPrompt: what the player is implicitly being asked to respond to or decide.
- rewardHint and penaltyHint: what kind of existing world/status effect could happen, without inventing new fixed fields.
- minTurns defaults to 2, maxTurns defaults to 8.

Return schema:
{
  "cards": [
    {
      "title": "short card title",
      "summary": "director intent",
      "visualIntent": "only if this should influence the generated scene image",
      "targetKind": "auto | character | item | mechanism | clue | threat | location | region",
      "targetName": "optional short target name",
      "openingLine": "1-2 concrete Chinese sentences used when the event starts",
      "playerPrompt": "short response pressure or question",
      "rewardHint": "short possible benefit using this world's own state model",
      "penaltyHint": "short possible cost using this world's own state model",
      "minTurns": 2,
      "maxTurns": 8,
      "priority": 0
    }
  ],
  "reason": "short planning reason"
}
`.trim();
}

export function normalizeDirectorCardPlan(raw: any, reqBody: any) {
  const kind = getDirectorCardKind(reqBody);
  const counts = getDirectorCardTargetCount(reqBody);
  if (counts.missingCount <= 0) {
    return { cards: [], skipped: true, reason: "deck full" };
  }
  const source = raw?.plan || raw?.directorPlan || raw;
  const rawCards = Array.isArray(source?.cards)
    ? source.cards
    : Array.isArray(source?.directorCards)
      ? source.directorCards
      : [];
  const cards = [];
  const seen = new Set<string>();
  for (const item of rawCards) {
    if (cards.length >= counts.missingCount) break;
    const title = cleanRuntimeDirectorText(
      item?.title || item?.eventTitle,
      120,
    );
    const summary = cleanRuntimeDirectorText(
      item?.summary || item?.reason,
      520,
    );
    const visualIntent = cleanRuntimeDirectorText(
      item?.visualIntent || item?.imageIntent,
      420,
    );
    const openingLine = cleanRuntimeDirectorText(
      item?.openingLine || item?.line || item?.text,
      260,
    );
    if (!title && !summary && !visualIntent && !openingLine) continue;
    const targetKindText = cleanRuntimeDirectorText(
      item?.targetKind || item?.anchorType,
      30,
    );
    const targetKind = directorCardTargetKinds.has(targetKindText)
      ? targetKindText
      : "auto";
    const targetName = cleanRuntimeDirectorText(
      item?.targetName || item?.anchorName,
      120,
    );
    const key = `${title.toLowerCase()}|${targetKind}|${targetName.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const minTurnsRaw = Math.floor(Number(item?.minTurns));
    const minTurns = Number.isFinite(minTurnsRaw)
      ? Math.max(1, Math.min(8, minTurnsRaw))
      : 2;
    const maxTurnsRaw = Math.floor(Number(item?.maxTurns));
    const maxTurns = Number.isFinite(maxTurnsRaw)
      ? Math.max(minTurns, Math.min(8, maxTurnsRaw))
      : 8;
    const priority = Number(item?.priority);
    cards.push({
      id: makeId(`${kind}_director_card`),
      kind,
      status: "ready",
      title: title || openingLine || summary || "导演牌",
      summary,
      visualIntent,
      targetKind,
      targetName,
      openingLine,
      playerPrompt: cleanRuntimeDirectorText(
        item?.playerPrompt || item?.question,
        220,
      ),
      rewardHint: cleanRuntimeDirectorText(
        item?.rewardHint || item?.reward,
        240,
      ),
      penaltyHint: cleanRuntimeDirectorText(
        item?.penaltyHint || item?.penalty,
        240,
      ),
      minTurns,
      maxTurns,
      priority: Number.isFinite(priority)
        ? Math.max(-5, Math.min(5, priority))
        : 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  }
  return {
    cards,
    skipped: cards.length === 0,
    reason: cleanRuntimeDirectorText(source?.reason || raw?.reason, 220),
  };
}

export async function planDirectorCards(reqBody: any) {
  const counts = getDirectorCardTargetCount(reqBody);
  if (counts.missingCount <= 0) {
    return { cards: [], skipped: true, reason: "deck full" };
  }
  const startedAt = perfNowMs();
  const rawPlan = await callCharacterTextJsonWithImages({
    settings: reqBody.settings,
    prompt: buildDirectorCardPrompt(reqBody),
    images: [],
    label: "director card planner",
    timeoutMs: 90000,
  });
  const plan = normalizeDirectorCardPlan(rawPlan, reqBody);
  logPerf("director-card-planner", startedAt, {
    kind: getDirectorCardKind(reqBody),
    cards: plan.cards.length,
    skipped: plan.skipped,
  });
  return plan;
}

function stripLegacyStagePlayerWrapper(value: unknown) {
  return String(value || "")
    .replace(/^(?:当前舞台默认目标[:：][^\n]*\n)?(?:本回合玩家主动带出的物品\/金钱[:：][^\n]*\n)?玩家输入[:：]\s*/, "")
    .trim();
}

function isPlainDialogueTurnRequest(reqBody: any) {
  const focusedEntityKind = getFocusedInteractionEntityKind(reqBody);
  if (focusedEntityKind !== "character") return false;
  if (reqBody?.interactionKind === "dialogue") return true;
  return String(reqBody?.directedEvent?.id || "").startsWith("dialogue_event_");
}

export function extractRecentWorldRumorsForPrompt(reqBody: any) {
  const raw = Array.isArray(reqBody?.worldState?.recentWorldRumors)
    ? reqBody.worldState.recentWorldRumors
    : Array.isArray(reqBody?.recentWorldRumors)
      ? reqBody.recentWorldRumors
      : [];
  return raw
    .slice(-6)
    .map((item: any) => {
      if (!item || typeof item !== "object") return null;
      const summary = cleanWorldText(item.summary, 60);
      if (!summary) return null;
      const locationName = cleanWorldText(item.locationName, 40) || "某处";
      return `[${locationName}] ${summary}`;
    })
    .filter(Boolean) as string[];
}

export function sanitizeSecondPersonMetaNarration(
  text: string,
  options: { isActionOrNarration?: boolean } = {},
) {
  if (!text) return text;
  let result = text
    .replace(/(在|看向|看着|望着|望向|盯着|朝|向|对|给|把|替|冲|离|绕过|迎向|招呼|打量着?|打量了)(?:玩家|来访者)/g, "$1你")
    .replace(/(?:玩家|来访者)(身上|面前|身边|身旁|手里|手中|手边|脚边|眼前|脸上|眼里|耳边|肩上|头顶|那儿|这边|那边|的|一下)/g, "你$1")
    .replace(/这位(?:玩家|来访者)/g, "你");
  if (options.isActionOrNarration) {
    result = result.replace(/玩家|来访者/g, "你");
  }
  return result;
}

export function normalizeOptionalWorldRumor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = cleanWorldText(value, 48);
  if (!cleaned || /^(null|none|无|暂无|无事|无传闻|没有)$/i.test(cleaned)) {
    return null;
  }
  return cleaned;
}

function extractOtherWorldActivitiesForPrompt(
  reqBody: any,
  stageActors: Array<{ characterId?: string; name?: string }>,
) {
  const explicit = Array.isArray(reqBody?.otherWorldActivities)
    ? reqBody.otherWorldActivities
        .slice(0, 2)
        .map((item: any) => {
          const name = cleanWorldText(item?.name, 40);
          const locationName = cleanWorldText(item?.locationName, 40);
          const activity = cleanWorldText(item?.activity, 50);
          if (!name || !locationName) return "";
          return activity
            ? `${name}在${locationName}（${activity}）`
            : `${name}此刻在${locationName}`;
        })
        .filter(Boolean)
    : [];
  if (explicit.length > 0) return explicit;

  const currentSceneId = cleanWorldText(reqBody?.currentScene?.id, 120);
  const currentTitle = cleanWorldText(reqBody?.currentScene?.title, 80);
  const excludedIds = new Set(stageActors.map((a) => String(a.characterId || "")).filter(Boolean));
  const excludedNames = new Set(stageActors.map((a) => String(a.name || "")).filter(Boolean));
  const presetNameById = new Map<string, string>();
  if (Array.isArray(reqBody?.scenarioPresetLocations)) {
    for (const loc of reqBody.scenarioPresetLocations) {
      if (loc?.id && loc?.name) presetNameById.set(String(loc.id), String(loc.name));
    }
  }
  const results: string[] = [];
  const worldChars =
    reqBody?.worldCharacters && typeof reqBody.worldCharacters === "object"
      ? Object.values(reqBody.worldCharacters)
      : [];
  for (const ch of worldChars as any[]) {
    if (!ch || !ch.name) continue;
    if (excludedIds.has(String(ch.id || "")) || excludedNames.has(String(ch.name))) continue;
    if (ch.companion || ch.mobilityMode === "following") continue;
    if (ch.presence === "away" || ch.presence === "unknown") continue;
    const chSceneId = cleanWorldText(ch.currentSceneId, 120);
    if (currentSceneId && chSceneId === currentSceneId) continue;
    const rawLoc = cleanWorldText(ch.currentLocationKey, 60);
    const locationName = presetNameById.get(rawLoc) || rawLoc;
    if (!locationName || (currentTitle && locationName === currentTitle)) continue;
    const rawState = cleanWorldText(ch.currentStateLabel, 50);
    const activity = rawState && rawState !== ch.name && rawState !== "在场" ? rawState : "";
    if (!activity) continue;
    results.push(`${ch.name}在${locationName}（${activity}）`);
    if (results.length >= 2) break;
  }
  return results;
}

function buildPlainDialogueWorldBrief(reqBody: any) {
  return publicWorldBackground(reqBody?.scenarioPrompt) || String(reqBody?.scenarioDescription || "").trim().slice(0, 700);
}

export function composeCharacterSettingForPrompt(profile: any, runtimeChar: any): string {
  const direct = String(
    profile?.characterSetting || runtimeChar?.characterSetting || "",
  )
    .trim()
    .slice(0, 3600);
  if (direct) return direct;

  const identity = String(
    profile?.identity || profile?.role || runtimeChar?.identity || runtimeChar?.role || "",
  )
    .trim()
    .slice(0, 220);
  const age = String(profile?.age || runtimeChar?.age || "")
    .trim()
    .slice(0, 60);
  const gender = String(profile?.gender || runtimeChar?.gender || "")
    .trim()
    .slice(0, 40);
  const description = String(profile?.description || runtimeChar?.description || "")
    .trim()
    .slice(0, 900);
  const personality = String(profile?.personality || runtimeChar?.personality || "")
    .trim()
    .slice(0, 1200);
  const speakingStyle = String(profile?.speakingStyle || runtimeChar?.speakingStyle || "")
    .trim()
    .slice(0, 900);
  const rawExamples = Array.isArray(profile?.speechExamples) && profile.speechExamples.length
    ? profile.speechExamples
    : Array.isArray(runtimeChar?.speechExamples)
      ? runtimeChar.speechExamples
      : [];
  const speechExamples = rawExamples
    .map((line: unknown) => String(line || "").trim().slice(0, 240))
    .filter(Boolean)
    .slice(0, 5);
  const dossierNotes = String(profile?.dossierNotes || runtimeChar?.dossierNotes || "")
    .trim()
    .slice(0, 1000);

  const lines: string[] = [];
  const metaParts = [
    identity ? `身份：${identity}` : "",
    gender ? `性别：${gender}` : "",
    age ? `年龄：${age}` : "",
  ].filter(Boolean);
  if (metaParts.length) lines.push(metaParts.join("；"));
  // Preserve voice cues in the head of a long legacy dossier even for bystanders.
  if (speakingStyle) lines.push(`说话方式：${speakingStyle}`);
  if (description) lines.push(description);
  if (personality) lines.push(`性格：${personality}`);
  if (speechExamples.length) {
    lines.push(`说话例句：\n${speechExamples.map((line: string) => `- ${line}`).join("\n")}`);
  }
  if (dossierNotes) lines.push(`补充：${dossierNotes}`);
  return lines.join("\n").trim();
}

function buildPlainStageParticipantDossiers(
  reqBody: any,
  stageParticipants: any[],
) {
  const profiles = normalizeScenarioCharacterProfiles(reqBody);
  const worldCharacters =
    reqBody?.worldCharacters && typeof reqBody.worldCharacters === "object"
      ? reqBody.worldCharacters
      : {};
  const worldCharValues = Object.values(worldCharacters) as any[];
  return stageParticipants
    .filter((participant: any) => participant?.kind === "character")
    .map((participant: any) => {
      const keys = [participant.characterId, participant.name]
        .map((value) => characterProfileMatchKey(value))
        .filter(Boolean);
      const profile = profiles.find((candidate) =>
        profileMatchesAnyActorKey(candidate, keys),
      );
      const runtimeChar =
        (participant.characterId && worldCharacters[participant.characterId]) ||
        worldCharValues.find((candidate: any) => {
          const candidateKeys = [
            candidate?.id,
            candidate?.profileId,
            candidate?.name,
          ]
            .map((value) => characterProfileMatchKey(value))
            .filter(Boolean);
          return candidateKeys.some((key) => keys.includes(key));
        }) ||
        null;
      return {
        participantId: participant.id,
        characterId: participant.characterId || runtimeChar?.id || profile?.id,
        name: participant.name,
        stageSlot: participant.stageSlot,
        hasMetPlayer: Boolean(runtimeChar?.playerContact || runtimeChar?.hasMetPlayer),
        isFollowingPlayer: Boolean(
          runtimeChar?.companion || runtimeChar?.mobilityMode === "following",
        ),
        dossier: profile
          ? {
              characterSetting: composeCharacterSettingForPrompt(profile, runtimeChar) || undefined,
              role: profile.role || undefined,
              description: profile.description || undefined,
              personality: profile.personality || undefined,
              speakingStyle: profile.speakingStyle || undefined,
              speechExamples: profile.speechExamples.length
                ? profile.speechExamples.slice(0, 5)
                : undefined,
              dossierNotes: profile.dossierNotes || undefined,
              activityLocations: profile.activityLocations.length
                ? profile.activityLocations.slice(0, 8).map((loc) => ({
                    name: loc.title,
                    tendency:
                      loc.source === "home"
                        ? "主要活动地点"
                        : loc.weight >= 80
                          ? "经常前往"
                          : loc.weight >= 50
                            ? "有时前往"
                            : "偶尔前往",
                  }))
                : undefined,
            }
          : runtimeChar
            ? {
                characterSetting: composeCharacterSettingForPrompt(null, runtimeChar) || undefined,
                role: runtimeChar.identity || runtimeChar.role || undefined,
                description: runtimeChar.description || undefined,
                personality: runtimeChar.personality || undefined,
                speakingStyle: runtimeChar.speakingStyle || undefined,
                speechExamples: Array.isArray(runtimeChar.speechExamples)
                  ? runtimeChar.speechExamples.slice(0, 5)
                  : undefined,
                dossierNotes: runtimeChar.dossierNotes || undefined,
              }
            : {
                note: "暂无完整档案，仅按当前现场写自然、克制的回应，不借用他人记忆。",
              },
        runtime: runtimeChar
          ? {
              relationshipValue: Number.isFinite(Number(runtimeChar.relationshipValue))
                ? Number(runtimeChar.relationshipValue)
                : undefined,
              relationship: cleanWorldText(runtimeChar.relationship, 160) || undefined,
              longTermMemory: cleanWorldText(runtimeChar.memory, 900) || undefined,
              livingCondition: cleanWorldText(runtimeChar.livingCondition, 160) || undefined,
              livingHistory: Array.isArray(runtimeChar.livingHistory)
                ? runtimeChar.livingHistory
                    .map((item: any) => cleanWorldText(item, 200))
                    .filter(Boolean)
                    .slice(-6)
                : undefined,
              currentState:
                cleanWorldText(runtimeChar.currentStateLabel, 120) || undefined,
              statusValues:
                runtimeChar.statusValues &&
                Object.keys(runtimeChar.statusValues).length
                  ? runtimeChar.statusValues
                  : undefined,
            }
          : undefined,
        portraitOptions: participant.portraitOptions || undefined,
      };
    });
}

function isImmediateChangeLikelyForDialogue(reqBody: any): boolean {
  const verifiedSelectedItems = normalizeSelectedInventoryItemsForAi(reqBody);
  if (verifiedSelectedItems.length > 0) return true;
  const cleanedPlayerText = stripLegacyStagePlayerWrapper(reqBody?.playerText);
  return /接受.{0,6}(任务|委托)|接下.{0,6}(任务|委托)|答应.{0,6}(任务|委托)|买下|卖给你|成交|现在付款|现在付钱|请治疗|请使用/.test(
    cleanedPlayerText,
  );
}

function formatWorldClockForNativeChat(worldState: any, fallbackTime?: string) {
  const totalMinutes = Number(worldState?.runtime?.totalMinutes);
  if (Number.isFinite(totalMinutes) && totalMinutes >= 0) {
    const day = Math.floor(totalMinutes / 1440) + 1;
    const minsOfDay = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
    const hour = Math.floor(minsOfDay / 60);
    const minute = minsOfDay % 60;
    const period =
      hour < 5
        ? "深夜"
        : hour < 8
          ? "清晨"
          : hour < 12
            ? "上午"
            : hour < 14
              ? "正午"
              : hour < 17
                ? "午后"
                : hour < 20
                  ? "傍晚"
                  : "夜晚";
    return `第 ${day} 天 ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}（${period}）`;
  }
  return cleanWorldText(
    worldState?.clock?.label || worldState?.timeLabel || fallbackTime,
    60,
  );
}

const V6_LIVE_EXPRESSION_MOODS = [
  "平静",
  "开心",
  "大笑",
  "惊讶",
  "害羞",
  "委屈",
  "嫌弃",
  "生气",
] as const;

function findBasePortraitOption(options: any[]) {
  return (
    options.find((opt: any) => String(opt?.id || "").startsWith("portrait_reference_")) ||
    options.find((opt: any) => normalizeCharacterPortraitMood(opt?.mood || opt?.label) === "平静") ||
    options.find((opt: any) => String(opt?.mood || opt?.label || "").trim() === "平静") ||
    null
  );
}

function matchPortraitOptionByToken(options: any[], tokenRaw: string) {
  const token = String(tokenRaw || "").trim();
  if (!token) return null;
  const lower = token.toLowerCase();
  const canonical = normalizeCharacterPortraitMood(token);
  return (
    options.find((opt: any) => String(opt?.id || "").trim() === token) ||
    options.find((opt: any) =>
      [opt?.mood, opt?.label].some(
        (v) => String(v || "").trim().toLowerCase() === lower,
      ),
    ) ||
    (canonical
      ? options.find((opt: any) =>
          [opt?.mood, opt?.label].some(
            (v) => normalizeCharacterPortraitMood(v) === canonical,
          ),
        )
      : null) ||
    options.find((opt: any) =>
      [opt?.mood, opt?.label, opt?.note].some((v) =>
        String(v || "").trim().toLowerCase().includes(lower),
      ),
    ) ||
    null
  );
}

function resolvePortraitMatchForMoodTag(
  participant: any,
  rawMood: string,
): { portraitVariantId?: string; portraitMood?: string } | null {
  const raw = String(rawMood || "").trim().slice(0, 48);
  if (!raw) return null;
  const options = Array.isArray(participant?.portraitOptions)
    ? participant.portraitOptions
    : [];
  const baseOption = findBasePortraitOption(options);

  // Support explicit `[情绪|姿态]` dual-portrait cues (e.g. `嫌弃|叉腰`, `开心|雀跃`, `平静|常规`)
  const cueParts = raw
    .split(/[|｜/·:：]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (cueParts.length >= 2) {
    const moodToken = cueParts[0];
    const poseToken = cueParts[1];
    const wantsBase = /(常规|站姿|普通|默认|收回|放松|base|normal)/i.test(poseToken);
    const poseMatched = wantsBase
      ? baseOption
      : matchPortraitOptionByToken(options, poseToken) ||
        matchPortraitOptionByToken(options, moodToken) ||
        baseOption;
    return {
      portraitVariantId:
        cleanRuntimeDirectorText(poseMatched?.id, 120) || undefined,
      portraitMood: cleanRuntimeDirectorText(moodToken, 40) || undefined,
    };
  }

  const token = raw.slice(0, 32);
  const matched = matchPortraitOptionByToken(options, token);
  if (matched) {
    return {
      portraitVariantId: cleanRuntimeDirectorText(matched.id, 120) || undefined,
      portraitMood: cleanRuntimeDirectorText(token, 40) || undefined,
    };
  }
  // 1+1 dual-portrait rule: when an emotion (e.g. 开心/害羞/委屈/嫌弃/大笑) has no dedicated
  // static variant, explicitly return to the base dynamic portrait so V6 THA3 renders the crisp
  // facial expression instead of staying stuck on a previous angry/variant pose!
  const canonical = normalizeCharacterPortraitMood(token);
  return {
    portraitVariantId: cleanRuntimeDirectorText(baseOption?.id, 120) || undefined,
    portraitMood: cleanRuntimeDirectorText(token || canonical, 40) || undefined,
  };
}

export const NATIVE_CHAT_TIME_PASS_MARKER = "[[TIME_PASS]]";
const NATIVE_CHAT_TIME_PASS_INLINE_RE =
  /\[{1,2}\s*TIME[_\s-]?PASS(?:\s*[:：]\s*[^\]\n]{0,24})?\s*\]{1,2}/gi;

export function isNativeChatTimePassLine(line: string): boolean {
  const trimmed = String(line || "").trim();
  if (!trimmed) return false;
  return /^(?:[-—─=*·\s]*)?\[{1,2}\s*TIME[_\s-]?PASS(?:\s*[:：]\s*[^\]\n]{0,24})?\s*\]{1,2}(?:[-—─=*·\s]*)$/i.test(trimmed);
}

export function buildNativeChatPromptAndMessages(reqBody: any): {
  systemPrompt: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  stageParticipants: any[];
  selectedStageParticipant: any | null;
} {
  const { currentScene, scenarioTitle, playerText, dialogueHistory = [] } = reqBody;
  const stageParticipants = normalizeSceneEventParticipantsForDirector(reqBody);
  const stageActors = buildPlainStageParticipantDossiers(reqBody, stageParticipants);
  const selectedParticipantId = cleanRuntimeDirectorText(
    reqBody?.selectedSceneEventParticipantId,
    120,
  );
  const multiActor = stageActors.length > 1;
  const isGroupAddress = multiActor && selectedParticipantId === GROUP_ADDRESSEE_ID;
  const selectedStageParticipant = isGroupAddress
    ? null
    : selectedParticipantId
      ? stageParticipants.find((p: any) => p.id === selectedParticipantId) || null
      : stageParticipants.find((p: any) => p.kind === "character") || null;

  const defaultTargetName =
    selectedStageParticipant?.name || stageActors[0]?.name || "眼前的人";
  const allActorNamesList = stageActors.map((a: any) => a.name);
  const reactingToHeadpat = reqBody.stageHarness?.headpatReply === true && !isGroupAddress && selectedStageParticipant?.kind === "character";
  const headpatFocus = `来访者刚才没有说话。由被摸头的「${defaultTargetName}」结合眼下的事、性格和彼此关系先开口。`;
  const targetChars = dialogueCharTarget(reqBody.settings?.dialogueCharTarget);
  const worldBrief = buildPlainDialogueWorldBrief(reqBody);
  const dialogueStyleGuide = cleanWorldText(reqBody?.scenarioDialogueStyleGuide, 900);
  const playerIdentity = cleanWorldText(reqBody?.scenarioPlayerIdentity, 400);
  const openingPremise = cleanWorldText(reqBody?.scenarioOpeningPremise, 320);
  const worldTimeLabel = formatWorldClockForNativeChat(
    reqBody?.worldState,
    reqBody?.currentScene?.timeOfDay,
  );
  const scheduleGuidance = cleanWorldText(reqBody?.scheduleGuidance, 700);
  const rawTimeTransition = reqBody?.timeTransition;
  const timeTransitionDepartures: Array<{
    characterId?: string;
    characterName: string;
    reason?: string;
    destinationName: string;
    activityLabel?: string;
    wasFollowing?: boolean;
  }> = Array.isArray(rawTimeTransition?.departures)
    ? rawTimeTransition.departures
        .filter((item: any) => item && item.characterName && item.destinationName)
        .slice(0, 3)
    : [];
  const timeTransitionPromptBlock =
    timeTransitionDepartures.length > 0
      ? [
          "【时间推进与到点离场（单次分段输出）】：",
          `- 前半段（此刻，${cleanWorldText(rawTimeTransition?.fromClockLabel, 40) || worldTimeLabel || "当下"}）：先正常回应来访者刚才的话，按平时自然聊完，不要提前抢跑道别。`,
          `- 紧接着另起一行，单独输出程序分隔标记：${NATIVE_CHAT_TIME_PASS_MARKER}（前后不要加任何额外文字、引号或解释）。`,
          `- 后半段（+${Math.max(1, Math.round(Number(rawTimeTransition?.deltaMinutes) || 10))}分钟后，现在是 ${cleanWorldText(rawTimeTransition?.toClockLabel, 40) || "下一时刻"}）：顺着刚才聊到的话题，让到点的角色自然察觉时间、亲口道别并准备动身（2～4 行，简洁鲜活有活人感，不要写机械系统播报）：`,
          ...timeTransitionDepartures.map((dep) => {
            const desc =
              dep.reason === "sleep"
                ? `到了休息睡觉的时间，要返回「${dep.destinationName}」休息${dep.wasFollowing ? "（温柔结束本次同行、互道晚安）" : ""}`
                : `到了前往「${dep.destinationName}」${dep.activityLabel ? `处理「${dep.activityLabel}」` : ""}的时间`;
            return `  · ${dep.characterName}：${desc}`;
          }),
          multiActor
            ? "- 后半段开头务必用 [角色名|表情词] 标明正在道别的角色，不要写「系统提示」或重复输出目的地播报行（程序会在你写完后自动补上移动提示）。"
            : "- 后半段开头可用 [表情词] 标明道别神情，不要写「系统提示」或重复输出目的地播报行（程序会在你写完后自动补上移动提示）。",
        ].join("\n")
      : "";

  const broughtCompanions = stageActors.filter(
    (actor: any) =>
      actor.isFollowingPlayer &&
      (isGroupAddress ||
        (actor.participantId !== selectedStageParticipant?.id &&
          actor.name !== defaultTargetName)),
  );
  const broughtCompanionNames = broughtCompanions.map((actor: any) => actor.name);
  const primaryActor = isGroupAddress
    ? null
    : stageActors.find((actor: any) => actor.participantId === selectedStageParticipant?.id) ||
      stageActors.find((actor: any) => actor.name === defaultTargetName);
  const primaryActorIsFollowing = primaryActor?.isFollowingPlayer;

  const compactSettingForLiveStage = (raw: string, maxChars: number): string => {
    const clean = String(raw || "").trim();
    if (!clean || clean.length <= maxChars) return clean;
    const headLen = Math.floor(maxChars * 0.62);
    const tailLen = Math.max(220, maxChars - headLen - 16);
    const head = clean.slice(0, headLen).trimEnd();
    const tail = clean.slice(clean.length - tailLen).trimStart();
    return `${head}\n……\n${tail}`;
  };

  const characterBlocks = stageActors.map((actor: any) => {
    const isFocusActor =
      !multiActor ||
      isGroupAddress ||
      actor.participantId === selectedStageParticipant?.id ||
      actor.name === defaultTargetName;
    const rawSettingText =
      String(actor.dossier?.characterSetting || "").trim() ||
      "暂无完整档案，按当前现场自然、克制地回应，不编造不认识的过往。";
    const settingText = compactSettingForLiveStage(
      rawSettingText,
      !multiActor ? 2400 : isGroupAddress ? 1450 : isFocusActor ? 1800 : 1150,
    );
    const rawPortraitOptions = Array.isArray(actor.portraitOptions)
      ? actor.portraitOptions
      : [];
    const customMoods = rawPortraitOptions
      .map((opt: any) => String(opt?.mood || opt?.label || "").trim())
      .filter((mood: string) => mood && mood !== PERSONALITY_PORTRAIT_LABEL);
    const moodList = Array.from(new Set([...V6_LIVE_EXPRESSION_MOODS, ...customMoods])).slice(0, 14);
    const variantPoseHints = rawPortraitOptions
      .filter(
        (opt: any) =>
          !String(opt?.id || "").startsWith("portrait_reference_") &&
          normalizeCharacterPortraitMood(opt?.mood || opt?.label) !== "平静",
      )
      .map((opt: any) => String(opt?.label || opt?.mood || "").trim())
      .filter(Boolean)
      .filter((m: string, idx: number, arr: string[]) => arr.indexOf(m) === idx)
      .slice(0, 4);
    const lines = [`【${actor.name}】`, settingText];
    if (multiActor) {
      if (isGroupAddress) {
        lines.push(
          actor.isFollowingPlayer
            ? "在场身份：正与来访者结伴同行的同伴（来访者此刻面向在场大家一起开口，你可以按性格自然接话、搭腔或互动）。"
            : "在场身份：同场在场人物（来访者此刻面向在场所有人开口，大家平等对话，顺着性格与彼此关系自然接话、互怼或回应）。",
        );
      } else {
        const isFocus =
          actor.participantId === selectedStageParticipant?.id ||
          actor.name === defaultTargetName;
        if (isFocus) {
          lines.push(
            broughtCompanionNames.length > 0
              ? `在场身份：当前对话焦点（来访者刚刚带着「${broughtCompanionNames.join("、")}」一同来到你面前，此刻正主要面向你开口；你一眼就能看见站在来访者身旁的「${broughtCompanionNames.join("、")}」）。`
              : actor.isFollowingPlayer
                ? "在场身份：当前对话焦点（正与来访者结伴同行来到这里，此刻来访者面向你开口）。"
                : "在场身份：当前对话焦点（来访者此刻主要面向你开口）。",
          );
        } else {
          lines.push(
            actor.isFollowingPlayer
              ? `在场身份：来访者刚刚一路带到这里来的同行同伴（此刻正站在来访者身旁，一同面对「${defaultTargetName}」；你清楚自己是跟来访者一起来的，听到对方说「带人来了 / 看看我带谁来了」指的就是你，会顺势接茬、打招呼或吐槽）。`
              : "在场身份：同场在场人物（就在现场听着，可顺着话题自然插话或回应）。",
          );
        }
      }
    }
    if (actor.runtime?.relationship) {
      lines.push(`与你的关系：${actor.runtime.relationship}`);
    }
    if (actor.runtime?.longTermMemory) {
      lines.push(`过往记忆：${actor.runtime.longTermMemory}`);
    }
    const livingLines = buildLivingSettingPromptLines({
      livingCondition: actor.runtime?.livingCondition,
      livingHistory: actor.runtime?.livingHistory,
    });
    if (livingLines.length) {
      lines.push(...livingLines);
    }
    if (actor.runtime?.currentState) {
      lines.push(`此刻状态：${actor.runtime.currentState}`);
    }
    const actorEraStatus = Array.isArray(reqBody?.followContext?.actors)
      ? reqBody.followContext.actors.find(
          (entry: any) =>
            (actor.characterId && entry?.characterId === actor.characterId) ||
            entry?.characterName === actor.name,
        )
      : null;
    if (actorEraStatus?.moodState && actorEraStatus.moodState !== "calm") {
      lines.push(
        `此刻情绪：${describeCharacterMoodLabel(actorEraStatus.moodState)}${
          actorEraStatus.moodReason ? `（${actorEraStatus.moodReason}）` : ""
        }`,
      );
    }
    if (actor.isFollowingPlayer && !multiActor) {
      lines.push("同行状态：正与你结伴同行。");
    }
    if (moodList.length) {
      lines.push(`可用表情：${moodList.join("、")}`);
    }
    if (variantPoseHints.length) {
      lines.push(
        `性格动作差分：${variantPoseHints.join("、")}（可写 [情绪|姿态] 组合，姿态名不是表情词）`,
      );
    }
    return lines.join("\n");
  });

  const coActorNames = stageActors
    .filter(
      (actor: any) =>
        actor.participantId !== selectedStageParticipant?.id &&
        actor.name !== defaultTargetName,
    )
    .map((actor: any) => actor.name);

  const companionStageFactBlock =
    isGroupAddress
      ? broughtCompanionNames.length > 0
        ? `【同行带来的人 · 全场一眼可见】：来访者正带着同行同伴「${broughtCompanionNames.join("、")}」一同在场，面向大家说话；在场众人一眼就能看见彼此。`
        : ""
      : broughtCompanionNames.length > 0
        ? [
            `【同行带来的人 · 全场一眼可见】：来访者刚刚带着「${broughtCompanionNames.join("、")}」一同来到这里，此刻「${broughtCompanionNames.join("、")}」就站在来访者身旁。`,
            `- 若来访者说「看看我带谁来了」「我把人带来了」「给你介绍一下」或提到身旁的人，指的就是「${broughtCompanionNames.join("、")}」；「${defaultTargetName}」第一反应就要认出并直接对「${broughtCompanionNames.join("、")}」或来访者作出鲜活回应，绝不要装作没看见、反问「你带了谁」或让人猜谜。`,
            `- 「${broughtCompanionNames.join("、")}」自己也明白是被来访者带过来的同行同伴，会顺势应声、打招呼、调侃或接茬。`,
          ].join("\n")
        : primaryActorIsFollowing && coActorNames.length > 0
          ? `【同行状态 · 全场一眼可见】：来访者正带着「${defaultTargetName}」一同来到此处，此刻面对在场的「${coActorNames.join("、")}」。`
          : "";

  const followDecisionPromptBlock = buildEraConsequencesPromptBlock(
    reqBody?.followContext,
    defaultTargetName,
  );
  const rawStageHarness = reqBody?.stageHarness;
  const stageHarnessPromptBlock =
    rawStageHarness && typeof rawStageHarness === "object"
      ? buildStageHarnessPromptBlock({
          mode:
            rawStageHarness.mode === "proactive_encounter" ||
            rawStageHarness.mode === "arrival_continuation"
              ? rawStageHarness.mode
              : "player_turn",
          reachablePlaces: Array.isArray(rawStageHarness.reachablePlaces)
            ? rawStageHarness.reachablePlaces
            : [],
          recentFieldNotes: fieldNotesForActor(
            rawStageHarness.recentFieldNotes, selectedStageParticipant?.characterId || stageActors[0]?.characterId, defaultTargetName,
          ),
          storytellerPlan: rawStageHarness.storytellerPlan || null,
          worldFactAnchor: rawStageHarness.worldFactAnchor || null,
          arrivalContext: rawStageHarness.arrivalContext || null,
          allowMoveTool: rawStageHarness.allowMoveTool !== false,
          allowQuickChoices: autoOptionsEnabled(reqBody),
        })
      : "";

  const activeDailyEventBlock =
    reqBody?.activeDailyEvent && typeof reqBody.activeDailyEvent === "object"
      ? buildActiveDailyEventStageBlock(
          reqBody.activeDailyEvent,
          cleanWorldText(currentScene?.title, 80) || "当前场景",
          stageActors.map((a: any) => a.name),
        )
      : "";

  const cleanedPlayerText = stripLegacyStagePlayerWrapper(playerText);
  const messages = buildBudgetedDialogueHistoryMessages({
    dialogueHistory: Array.isArray(dialogueHistory) ? dialogueHistory : [],
    cleanedPlayerText,
    stripPlayerWrapper: stripLegacyStagePlayerWrapper,
    multiActor,
    defaultTargetName,
  });

  const focusInstruction = multiActor
    ? isGroupAddress
      ? `这是一场同场多人日常对话（在场人物：${allActorNamesList.join("、")}）。来访者此刻面向在场的所有人一起开口，没有单点某一个人。${broughtCompanionNames.length > 0 ? `（其中「${broughtCompanionNames.join("、")}」是正与来访者同行的人。）` : ""}谁最在意眼下的话头谁先接，其余人按彼此关系与性格自然回应彼此，也可以只听不说，各自保持鲜明声线。`
      : `这是一场同场多人日常对话（在场人物：${allActorNamesList.join("、")}）。来访者此刻主要面向「${defaultTargetName}」开口，而${coActorNames.join("、")}就在旁边听着，不是透明背景板。${broughtCompanionNames.length > 0 ? `特别注意：来访者正带着同行同伴「${broughtCompanionNames.join("、")}」一起站在「${defaultTargetName}」面前。` : ""}请让「${defaultTargetName}」先自然回应，旁边的${coActorNames.join("、")}顺着性格与彼此关系有话就接，也可只在旁听，各自保持鲜明声线。`
    : `你正在扮演「${defaultTargetName}」，与面前的来访者自然对话。`;

  // Static-prefix-first layout for LLM Prompt Cache hits across consecutive turns:
  // [创作规则] (injected before <world>) -> <world> -> dialogueDirection -> <character> -> static output format -> dynamic <stage>.
  // Per-turn volatile clock (当前时间) is attached to the latest user message so systemPrompt stays byte-identical across turns.
  const systemPrompt = [
    "<world>",
    `世界名称：${scenarioTitle || "未命名世界"}`,
    worldBrief ? `世界背景（仅作公共常识）：\n${worldBrief}` : "",
    dialogueStyleGuide
      ? `本世界说话基调（请优先遵循本世界的语感、时代用词与表达风味）：\n${dialogueStyleGuide}`
      : "",
    playerIdentity ? `来访者身份：${playerIdentity}` : "",
    openingPremise ? `开局缘起：${openingPremise}` : "",
    "</world>",
    dialogueDirection(reqBody),
    "",
    "<character>",
    characterBlocks.join("\n\n"),
    "</character>",
    "",
    "【舞台输出格式】",
    "- 用现代中文口语回应，不输出 JSON 或思考说明。",
    dialogueLengthInstruction(targetChars, reqBody.settings?.dialogueStyle, reactingToHeadpat),
    multiActor
      ? "- 每位发言人都要明确署名，不让读者从动作猜。开头、每次切换发言人（即使表情没变）或同一人情绪明显转折时，另起一行标 [角色名|表情词]（从该角色的「可用表情」选；只有真正脸红窘迫或心动才用「害羞」）。"
      : "- 开头和情绪明显转折时另起一行轻标 [表情词]（从「可用表情」选，没变化不重复标；只有真正脸红窘迫或心动才用「害羞」）。",
    "",
    "<stage>",
    reactingToHeadpat ? headpatFocus : focusInstruction,
    `当前地点：${cleanWorldText(currentScene?.title, 80) || "当前场景"}`,
    `同场人物：${stageActors.map((a: any) => a.name).join("、") || defaultTargetName}`,
    companionStageFactBlock,
    activeDailyEventBlock,
    scheduleGuidance ? `当前事务与动向：${scheduleGuidance}` : "",
    timeTransitionPromptBlock,
    stageHarnessPromptBlock || (autoOptionsEnabled(reqBody) ? AUTO_OPTIONS_MARKER : ""),
    multiActor ? `过往对话是「${stageParticipants.find((p: any) => p.kind === "character")?.name || defaultTargetName}」参与的经历；新加入的人只知道自己见过或听过的事。` : "",
    followDecisionPromptBlock,
    firstMeetingPrompt(stageActors, reqBody),
    "</stage>",
  ]
    .filter(Boolean)
    .join("\n");

  const pushMerged = (role: "user" | "assistant", line: string) => {
    const content = line.trim();
    if (!content) return;
    const prev = messages[messages.length - 1];
    if (prev && prev.role === role) {
      prev.content = `${prev.content}\n\n${content}`;
    } else {
      messages.push({ role, content });
    }
  };

  const harnessMode = rawStageHarness?.mode;
  const autonomousStageCue =
    harnessMode === "proactive_encounter"
      ? `（此刻在「${cleanWorldText(currentScene?.title, 80) || "当前场景"}」${worldTimeLabel ? `，${worldTimeLabel}` : ""}。${cleanWorldText(rawStageHarness?.storytellerPlan?.triggerReason, 80) || "你们自然碰面了"}。请自然先开口展开这一幕，绝不替我说话、提问、回答或做反应，把接话空间留给我。）`
      : harnessMode === "arrival_continuation"
        ? `（已经沿真实路线走到「${cleanWorldText(currentScene?.title, 80) || "这里"}」。请自然接演刚抵达后的当下现场，绝不替我说话、提问、回答或做反应，把接话空间留给我。）`
        : "";
  const latestUserTextBase = autonomousStageCue
    ? cleanedPlayerText
      ? `${autonomousStageCue}\n${cleanedPlayerText}`
      : autonomousStageCue
    : cleanedPlayerText ||
      (isGroupAddress
        ? `（你面向在场的${allActorNamesList.join("、")}，准备和大家搭话。）`
        : `（你来到${defaultTargetName}面前，准备搭话。）`);
  const latestUserText =
    worldTimeLabel && (!autonomousStageCue || harnessMode === "arrival_continuation")
      ? `${latestUserTextBase}\n（当前时间：${worldTimeLabel}）`
      : latestUserTextBase;
  pushMerged("user", latestUserText);

  return {
    systemPrompt,
    messages,
    stageParticipants,
    selectedStageParticipant,
  };
}

export function parseNativeChatTextToBeats(
  rawText: string,
  reqBody: any,
  stageParticipants: any[],
  selectedStageParticipant: any | null,
) {
  const candidateParticipants =
    normalizeSceneEventCandidateParticipantsForDirector(reqBody).filter(
      (candidate: any) =>
        !stageParticipants.some((p: any) => p.id === candidate.id),
    );
  const usableParticipants = [...stageParticipants, ...candidateParticipants];
  const stageCharacterParticipants = stageParticipants.filter(
    (p: any) => p.kind === "character",
  );
  const defaultSpeaker =
    (selectedStageParticipant?.kind === "character" ? selectedStageParticipant : null) ||
    stageCharacterParticipants[0] ||
    stageParticipants[0] ||
    null;

  const resolveActorToken = (tokenRaw: string): any | null => {
    const token = cleanRuntimeDirectorText(tokenRaw, 60);
    if (!token) return null;
    const key = characterProfileMatchKey(token);
    if (!key) return null;
    const exact = usableParticipants.find(
      (p: any) =>
        p.id === token ||
        p.characterId === token ||
        characterProfileMatchKey(p.name) === key,
    );
    if (exact) return exact;
    if (key.length >= 2) {
      const fuzzy = usableParticipants.filter((p: any) => {
        const pKey = characterProfileMatchKey(p.name);
        return Boolean(pKey && (pKey.endsWith(key) || pKey.includes(key) || key.includes(pKey)));
      });
      if (fuzzy.length === 1) return fuzzy[0];
    }
    return null;
  };

  const harnessParsed = parseStageHarnessOutput(
    String(rawText || "")
      .replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "")
      .replace(/^```[a-zA-Z0-9_-]*\s*\r?\n?/gm, "")
      .replace(/\r?\n?```\s*$/gm, ""),
    usableParticipants,
    {
      characterId:
        cleanRuntimeDirectorText(reqBody?.followContext?.targetCharacterId, 120) ||
        defaultSpeaker?.characterId ||
        defaultSpeaker?.id,
      characterName:
        cleanRuntimeDirectorText(reqBody?.followContext?.targetCharacterName, 80) ||
        defaultSpeaker?.name,
    },
  );
  const parsedFollowDecisions: DialogueFollowDecision[] = harnessParsed.followDecisions;
  const parsedEraConsequences: DialogueEraConsequences = harnessParsed.eraConsequences;
  const hasParsedEraConsequences = Boolean(
    parsedEraConsequences.workDecisions?.length ||
      parsedEraConsequences.moodChanges?.length ||
      parsedEraConsequences.sceneLeaves?.length,
  );

  let cleanedRaw = harnessParsed.visibleText
    .replace(NATIVE_CHAT_TIME_PASS_INLINE_RE, `\n${NATIVE_CHAT_TIME_PASS_MARKER}\n`)
    .trim();

  const rawLines = cleanedRaw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => Boolean(line) && !/^[-*_—=]{3,}$/.test(line));

  let currentSpeaker = defaultSpeaker;
  const moodByParticipantId = new Map<
    string,
    { portraitVariantId?: string; portraitMood?: string }
  >();
  const pendingMoodForNextBeat = new Map<
    string,
    { portraitVariantId?: string; portraitMood?: string }
  >();

  const applyBracketTag = (tagContent: string) => {
    const inner = tagContent.trim();
    if (!inner) return;
    const parts = inner
      .split(/[|｜/·:：]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      const matchedActor = resolveActorToken(parts[0]);
      if (matchedActor && matchedActor.kind === "character") {
        currentSpeaker = matchedActor;
        if (!stageParticipants.some((p: any) => p.id === matchedActor.id)) {
          stageParticipants.push(matchedActor);
        }
        const cue = parts.slice(1).join("|");
        if (cue) {
          const portrait = resolvePortraitMatchForMoodTag(currentSpeaker, cue);
          if (portrait) {
            moodByParticipantId.set(currentSpeaker.id, portrait);
            pendingMoodForNextBeat.set(currentSpeaker.id, portrait);
          }
        }
        return;
      }
      // Two-part `[情绪|姿态]` without speaker name (e.g. `[嫌弃|叉腰]`)
      if (currentSpeaker) {
        const portrait = resolvePortraitMatchForMoodTag(currentSpeaker, parts.join("|"));
        if (portrait) {
          moodByParticipantId.set(currentSpeaker.id, portrait);
          pendingMoodForNextBeat.set(currentSpeaker.id, portrait);
        }
      }
      return;
    }

    const matchedActor = resolveActorToken(inner);
    if (matchedActor && matchedActor.kind === "character") {
      currentSpeaker = matchedActor;
      if (!stageParticipants.some((p: any) => p.id === matchedActor.id)) {
        stageParticipants.push(matchedActor);
      }
      return;
    }

    if (currentSpeaker) {
      const portrait = resolvePortraitMatchForMoodTag(currentSpeaker, inner);
      if (portrait) {
        moodByParticipantId.set(currentSpeaker.id, portrait);
        pendingMoodForNextBeat.set(currentSpeaker.id, portrait);
      }
    }
  };

  const buildNameTokensForParticipant = (nameRaw?: string): string[] => {
    const cleanName = String(nameRaw || "").trim();
    if (!cleanName) return [];
    const tokens = new Set<string>([cleanName]);
    for (const seg of cleanName
      .split(/[·・\s\-—_]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2)) {
      tokens.add(seg);
    }
    if (/^[\u4e00-\u9fff]{4,}$/.test(cleanName)) {
      tokens.add(cleanName.slice(-2));
      if (cleanName.length >= 5) tokens.add(cleanName.slice(-3));
    }
    return Array.from(tokens);
  };

  const turnUsesExplicitSpeechQuotes = hasExplicitSpeechQuotesInLines(rawLines);

  const detectActionLine = (
    text: string,
    speakerName?: string,
    options?: { allowSubjectlessAction?: boolean },
  ): { isAction: boolean; matchedActor?: any } => {
    const trimmed = text.trim();
    if (!trimmed) return { isAction: false };
    if (/^[（(].+[）)]$/.test(trimmed) || /^\*[^*]+\*$/.test(trimmed)) {
      return { isAction: true };
    }
    if (options?.allowSubjectlessAction && looksLikePureSceneNarration(trimmed)) {
      return { isAction: false };
    }
    // 明显第一人称口语不判动作
    if (options?.allowSubjectlessAction && hasNarrationCue(trimmed)) return { isAction: true };
    if (/^(?:我|咱|人家|嗯|啊|哎|唉|哦|唔|哈|嘿|喂|诶|那个|话说|对了|行吧|好啊|算了|别|快|等|你)/.test(trimmed)) {
      return { isAction: false };
    }
    if (/[？?！!]$/.test(trimmed)) {
      return { isAction: false };
    }
    if (/^(?:她|他|它|对方|两人|两个人|二人|三人|几人|大家|众人)(?![，、！？：,.!?:])/.test(trimmed)) {
      return { isAction: true };
    }
    if (/^(?:片刻后|过了(?:一?会儿|片刻)|话音(?:刚落|未落)|空气里|四周|屋里|厅里)/.test(trimmed)) {
      return { isAction: true };
    }
    const candidateActors = [
      ...stageParticipants.filter((p: any) => p.kind === "character"),
      ...candidateParticipants.filter((p: any) => p.kind === "character"),
    ];
    const strippedPositionPrefix = trimmed.replace(
      /^(?:一旁|旁边|身旁|面前|身后|脚边|门口|台阶旁|对面)的?/,
      "",
    );
    const hasPositionPrefix = strippedPositionPrefix !== trimmed && strippedPositionPrefix.length >= 2;
    for (const actor of candidateActors) {
      const tokens = buildNameTokensForParticipant(actor?.name);
      const hit = tokens.some((token) => {
        const probe = hasPositionPrefix ? strippedPositionPrefix : trimmed;
        if (!probe.startsWith(token) || probe.length <= token.length + 1) return false;
        const nextChar = probe[token.length];
        return !/[，、！？：,.!?:「『“"]/.test(nextChar);
      });
      if (hit) {
        return { isAction: true, matchedActor: actor };
      }
    }
    if (hasPositionPrefix && /^(?:她|他|它|那人|那位|有人)/.test(strippedPositionPrefix)) {
      return { isAction: true };
    }
    const fallbackTokens = buildNameTokensForParticipant(speakerName);
    const fallbackProbe = hasPositionPrefix ? strippedPositionPrefix : trimmed;
    const fallbackHit = fallbackTokens.some((token) => {
      if (!fallbackProbe.startsWith(token) || fallbackProbe.length <= token.length + 1) return false;
      const nextChar = fallbackProbe[token.length];
      return !/[，、！？：,.!?:「『“"]/.test(nextChar);
    });
    if (fallbackHit) {
      return { isAction: true };
    }

    // 仅对未带引号的文本识别省略主语或以物件/身体部位起头的舞台动作（避免把「身侧的狐面轻轻晃了一下」误包成台词）
    if (options?.allowSubjectlessAction) {
      const looksLikeSpokenLine =
        /(?:^|[，、；：\s])(?:我|咱|咱们|人家|本小姐|本大爷|在下|老夫)(?![们]?的)/.test(trimmed) ||
        /^(?:请|谢|对不起|抱歉|才不是|哪有|什么|怎么|为什么|不会吧|真的吗|没关系|不要|不行|当然|其实|不过|但是|只是|如果|要是)/.test(
          trimmed,
        ) ||
        /(?:吗|吧|呢|啊|呀|哦|嘛|哈|呐|咧|嘞)[。…]*$/.test(trimmed);
      if (!looksLikeSpokenLine) {
        const startsWithStagePropOrBody =
          /^(?:[\u4e00-\u9fff](?:手里|手中|指间)的|身侧|身边|手里|手中|指间|脚边|桌边|桌上|台面上|柜台上|胸前|背后|头顶|肩上|腰间|袖中|耳畔|怀里|两条尾巴|尾巴|目光|视线|眼神|眉头|眉梢|嘴角|指尖|手指|手腕|双手|眼睛|眼皮|神色|表情|面具|纸页|笔尖|茶杯|扇子)/.test(
            trimmed,
          );
        const startsWithSubjectlessActionVerb =
          /^(?:偏了偏|歪了歪|点了点|摇了摇|顿了顿|愣了愣|沉默了|停顿|沉吟|轻叹|叹了口气|抬起|抬头|抬眼|低头|垂眼|转头|回头|转身|侧身|凑近|退开|伸手|抬手|摆手|挥手|耸了耸|眯起|眨了眨|笑眯眯地|面无表情地|慢吞吞地|不动声色地|轻轻|缓缓|微微|顺手|随手|伸出|收回|放下|搁下|合上|翻开|抱起|端起|抿了一口)/.test(
            trimmed,
          );
        if (startsWithStagePropOrBody || startsWithSubjectlessActionVerb) {
          return { isAction: true };
        }
        if (
          turnUsesExplicitSpeechQuotes &&
          trimmed.length >= 8 &&
          (/[她他它]/.test(trimmed) ||
            /(?:晃了|晃动|转了|偏了|歪了|顿了|眨了|眯起|敲了|叩了|拍了|搁下|放下|推过|推了|拉了|拽了|合上|翻开|握紧|捏着|勾了|拨正|扶正|挪了|蹭了|缩回|探头|凑近|退开|让了|扫了|盯着|望着|瞥了|斜睨|瞄了|摆手|挥手|点头|摇头|叹气|视线|目光|眼神|眉头|嘴角|指尖|尾巴|面具|脚步|身影|神色|语气|磕碰声)/.test(
              trimmed,
            ))
        ) {
          return { isAction: true };
        }
      }
    }

    return { isAction: false };
  };

  const builtBeats: any[] = [];
  const now = Date.now();
  const timeTransitionMeta = reqBody?.timeTransition;
  const hasTimeTransition = Boolean(
    Array.isArray(timeTransitionMeta?.departures) && timeTransitionMeta.departures.length > 0,
  );
  const timeDividerLabel = hasTimeTransition
    ? `+${Math.max(1, Math.round(Number(timeTransitionMeta?.deltaMinutes) || 10))}分钟 · ${cleanWorldText(timeTransitionMeta?.toClockLabel, 40) || "片刻之后"}`
    : "";
  let emittedTimePassBeat = false;

  const pushBeat = (kind: "speech" | "action" | "narration", textRaw: string) => {
    if (kind === "narration") {
      let text = normalizeChineseDialoguePunctuation(
        textRaw
          .replace(/^[（(*]+\s*/, "")
          .replace(/\s*[）)*]+$/, "")
          .trim(),
      );
      text = sanitizeSecondPersonMetaNarration(text, {
        isActionOrNarration: true,
      });
      if (!text) return;
      const stageDirections = stageParticipants.map((participant: any) => {
        const cachedPortrait = moodByParticipantId.get(participant.id);
        return {
          participantId: participant.id,
          state: participant.kind === "character" ? "normal" : "hidden",
          slot: participant.stageSlot,
          distance: "medium",
          motion: "none",
          focus: false,
          portraitVariantId: cachedPortrait?.portraitVariantId,
          portraitMood: cachedPortrait?.portraitMood,
        };
      });
      builtBeats.push({
        id: `native_chat_${now}_${builtBeats.length}`,
        kind: "narration",
        speakerId: undefined,
        actorId: undefined,
        text,
        stageDirections,
      });
      return;
    }

    const speaker = currentSpeaker || defaultSpeaker;
    const speakerName = speaker?.name || "";
    let text =
      kind === "speech"
        ? cleanSpeechBeatText(textRaw, speakerName)
        : normalizeChineseDialoguePunctuation(
            textRaw
              .replace(/^[（(*]+\s*/, "")
              .replace(/\s*[）)*]+$/, "")
              .trim(),
          );
    text = sanitizeSecondPersonMetaNarration(text, {
      isActionOrNarration: kind === "action",
    });
    if (!text) return;

    const portrait = speaker
      ? pendingMoodForNextBeat.get(speaker.id) || moodByParticipantId.get(speaker.id)
      : undefined;
    if (speaker) pendingMoodForNextBeat.delete(speaker.id);

    const activeParticipantId = speaker?.id;
    const stageDirections = stageParticipants.map((participant: any) => {
      const isActive = Boolean(activeParticipantId && participant.id === activeParticipantId);
      const cachedPortrait = moodByParticipantId.get(participant.id);
      return {
        participantId: participant.id,
        state: isActive ? "active" : participant.kind === "character" ? "dimmed" : "hidden",
        slot: participant.stageSlot,
        distance: "medium",
        motion: "none",
        focus: isActive,
        portraitVariantId: isActive
          ? portrait?.portraitVariantId || cachedPortrait?.portraitVariantId
          : undefined,
        portraitMood: isActive
          ? portrait?.portraitMood || cachedPortrait?.portraitMood
          : undefined,
      };
    });

    builtBeats.push({
      id: `native_chat_${now}_${builtBeats.length}`,
      kind,
      speakerId: kind === "speech" && speaker?.kind === "character" ? speaker.id : undefined,
      actorId: kind === "action" ? speaker?.id : undefined,
      text,
      portraitVariantId: portrait?.portraitVariantId,
      portraitMood: portrait?.portraitMood,
      stageDirections,
    });
  };

  for (let line of rawLines) {
    // 0) 单次流式前后时间转折标记：[[TIME_PASS]]（严禁原样作为台词落出）
    if (isNativeChatTimePassLine(line)) {
      if (!emittedTimePassBeat) {
        emittedTimePassBeat = true;
        const label = timeDividerLabel || "片刻之后";
        builtBeats.push({
          id: `scene_event_time_pass_${now}_${builtBeats.length}`,
          kind: "narration",
          text: label,
          timeDividerLabel: label,
          stageDirections: stageParticipants.map((participant: any) => ({
            participantId: participant.id,
            state: participant.kind === "character" ? "normal" : "hidden",
            slot: participant.stageSlot,
            distance: "medium",
            motion: "none",
            focus: false,
          })),
        });
        if (hasTimeTransition && timeTransitionMeta.departures.length === 1) {
          const dep = timeTransitionMeta.departures[0];
          const matchedDep =
            resolveActorToken(dep.characterId || "") || resolveActorToken(dep.characterName || "");
          if (matchedDep && matchedDep.kind === "character") {
            currentSpeaker = matchedDep;
          }
        }
      }
      continue;
    }

    const consumeLeadingBrackets = (rawLine: string) => {
      let restLine = rawLine;
      let safety = 0;
      while (safety < 3) {
        safety += 1;
        const bracketMatch = restLine.match(/^[\[【]([^\[\]【】\n]{1,40})[\]】]\s*(.*)$/);
        if (!bracketMatch) break;
        const tagBody = bracketMatch[1].trim();
        const rest = bracketMatch[2].trim();
        applyBracketTag(tagBody);
        restLine = rest;
        if (!restLine) break;
      }
      return restLine;
    };

    // 1) 提取行首一个或多个 [表情词] / [角色名|表情词] 标签
    line = consumeLeadingBrackets(line);
    if (!line) continue;

    // 2) 检查行首「角色名：...」「**角色名**：...」或独占一行「角色名：」前缀（仅命中已知在场角色时切换）
    const speakerPrefixMatch = line.match(/^(?:\*{1,2})?([^：「『“"\[\]（）()\s*]{1,16})(?:\*{1,2})?\s*[:：]\s*(.*)$/);
    if (speakerPrefixMatch) {
      const maybeActor = resolveActorToken(speakerPrefixMatch[1]);
      if (maybeActor && maybeActor.kind === "character") {
        currentSpeaker = maybeActor;
        if (!stageParticipants.some((p: any) => p.id === maybeActor.id)) {
          stageParticipants.push(maybeActor);
        }
        line = speakerPrefixMatch[2].trim();
        // 兼容「博丽灵梦：[开心]」或「博丽灵梦：[开心] 「台词」」写法，避免 [开心] 漏到正文里
        line = consumeLeadingBrackets(line);
      }
    }
    if (!line) continue;

    // 2.5) 兼容模型把短表情标写在行尾的写法（如 「算你识相。」[开心] 或 「少打主意！」（愤怒）），先切换发言人再剥离并切立绘差分
    const trailingMoodBracket = line.match(/^(.*?)\s*[\[【]([^\[\]【】\n]{1,16})[\]】]\s*$/);
    if (trailingMoodBracket && trailingMoodBracket[1].trim()) {
      const trailingTag = trailingMoodBracket[2].trim();
      const looksLikeMoodOrActor =
        Boolean(normalizeCharacterPortraitMood(trailingTag)) ||
        Boolean(resolveActorToken(trailingTag)) ||
        /[|｜/·:：]/.test(trailingTag) ||
        Boolean(
          currentSpeaker &&
            Array.isArray(currentSpeaker.portraitOptions) &&
            currentSpeaker.portraitOptions.some((opt: any) =>
              [opt?.mood, opt?.label].some(
                (v) => String(v || "").trim().toLowerCase() === trailingTag.toLowerCase(),
              ),
            ),
        );
      if (looksLikeMoodOrActor) {
        applyBracketTag(trailingTag);
        line = trailingMoodBracket[1].trim();
      }
    }
    const trailingMoodParen = line.match(/^(.*?)\s*[（(]([^（）()\n]{1,6})[）)]\s*$/);
    if (trailingMoodParen && trailingMoodParen[1].trim()) {
      const trailingTag = trailingMoodParen[2].trim();
      const looksLikeShortMood =
        Boolean(normalizeCharacterPortraitMood(trailingTag)) ||
        Boolean(
          currentSpeaker &&
            Array.isArray(currentSpeaker.portraitOptions) &&
            currentSpeaker.portraitOptions.some((opt: any) =>
              [opt?.mood, opt?.label].some(
                (v) => String(v || "").trim().toLowerCase() === trailingTag.toLowerCase(),
              ),
            ),
        );
      if (looksLikeShortMood) {
        applyBracketTag(trailingTag);
        line = trailingMoodParen[1].trim();
      }
    }
    if (!line) continue;

    // 3) 兼容同行「动作 + 「台词」」写法，自动拆开避免混杂（不含「木牌上写着『今日公演』」类纯旁白）
    const mixedActionSpeech = splitMixedActionAndSpeechLine(
      line,
      (prefix) => detectActionLine(prefix, currentSpeaker?.name, { allowSubjectlessAction: true }).isAction,
    );
    if (mixedActionSpeech) {
      const { leftPart, rightQuote } = mixedActionSpeech;
      if (leftPart.length >= 2) {
        const leftAction = detectActionLine(leftPart, currentSpeaker?.name, { allowSubjectlessAction: true });
        if (leftAction.matchedActor) {
          currentSpeaker = leftAction.matchedActor;
          if (!stageParticipants.some((p: any) => p.id === leftAction.matchedActor.id)) {
            stageParticipants.push(leftAction.matchedActor);
          }
        }
        pushBeat(leftAction.isAction ? "action" : "narration", leftPart);
      }
      pushBeat("speech", rightQuote);
      continue;
    }

    // 4) 统一规则：所有台词用「」包住；不在「」里的行一律为旁白或动作。
    //    detectActionLine 的纯台词兜底只在整轮完全没有「」时才启用。
    const isQuotedSpeech = isQuotedSpeechLine(line);
    if (isQuotedSpeech) {
      const unwrapped = line.replace(/^[「『“"]+\s*/, "").replace(/\s*[」』”"]+$/, "").trim();
      const hasFirstPersonOrDialogueParticle = hasQuotedSpeechCue(unwrapped);
      const unwrappedActionCheck =
        unwrapped && !hasFirstPersonOrDialogueParticle
          ? detectActionLine(unwrapped, currentSpeaker?.name)
          : { isAction: false };
      const leadingMotionWithActor =
        !unwrappedActionCheck.isAction &&
        unwrapped &&
        !hasFirstPersonOrDialogueParticle &&
        /^(?:刚|正|才)(?:走上|走进|推门|跨进|踏上|回过头|转过身|抬起头|停下|凑近|探头|放下|收拾)/.test(
          unwrapped,
        )
          ? [
              ...stageParticipants.filter((p: any) => p.kind === "character"),
              ...candidateParticipants.filter((p: any) => p.kind === "character"),
            ].find((actor: any) =>
              buildNameTokensForParticipant(actor?.name).some((t) => t.length >= 2 && unwrapped.includes(t)),
            ) || null
          : null;
      if (unwrappedActionCheck.isAction || leadingMotionWithActor) {
        const matchedActor = unwrappedActionCheck.matchedActor || leadingMotionWithActor;
        if (matchedActor) {
          currentSpeaker = matchedActor;
          if (!stageParticipants.some((p: any) => p.id === matchedActor.id)) {
            stageParticipants.push(matchedActor);
          }
        }
        pushBeat("action", unwrapped);
      } else {
        pushBeat("speech", line);
      }
    } else if (turnUsesExplicitSpeechQuotes) {
      const actionCheck = detectActionLine(line, currentSpeaker?.name, {
        allowSubjectlessAction: true,
      });
      if (actionCheck.isAction) {
        if (actionCheck.matchedActor) {
          currentSpeaker = actionCheck.matchedActor;
          if (!stageParticipants.some((p: any) => p.id === actionCheck.matchedActor.id)) {
            stageParticipants.push(actionCheck.matchedActor);
          }
        }
        pushBeat("action", line);
      } else {
        pushBeat("narration", line);
      }
    } else {
      const actionCheck = detectActionLine(line, currentSpeaker?.name, {
        allowSubjectlessAction: true,
      });
      if (actionCheck.isAction) {
        if (actionCheck.matchedActor) {
          currentSpeaker = actionCheck.matchedActor;
          if (!stageParticipants.some((p: any) => p.id === actionCheck.matchedActor.id)) {
            stageParticipants.push(actionCheck.matchedActor);
          }
        }
        pushBeat("action", line);
      } else {
        pushBeat("speech", line);
      }
    }
  }

  if (!builtBeats.length && cleanedRaw) {
    pushBeat("speech", cleanedRaw);
  }

  // The text request already has a token limit. Don't truncate short-line voices
  // (or a late speaker switch) using the legacy JSON sentence setting.
  const finalBeats = builtBeats;
  const lastWithPortrait = [...finalBeats]
    .reverse()
    .find((beat) => beat.portraitVariantId || beat.portraitMood);

  return {
    outcome: "continue" as const,
    settled: false,
    text: finalBeats.map((beat) => beat.text).join("\n"),
    portraitVariantId: lastWithPortrait?.portraitVariantId,
    portraitMood: lastWithPortrait?.portraitMood,
    beats: finalBeats,
    statusUpdates: [] as any[],
    worldUpdates: [] as any[],
    hotspotUpdates: {} as Record<string, any>,
    worldRumor: normalizeOptionalWorldRumor(parsedEraConsequences.worldFact),
    eventResolved: false,
    eventOutcomeSummary: null,
    ...(parsedFollowDecisions.length ? { followDecisions: parsedFollowDecisions } : {}),
    ...(hasParsedEraConsequences ? { eraConsequences: parsedEraConsequences } : {}),
    ...(harnessParsed.moveCommand ? { stageMove: harnessParsed.moveCommand } : {}),
    ...(harnessParsed.departCommands.length ? { stageDepartures: harnessParsed.departCommands } : {}),
    ...(autoOptionsEnabled(reqBody) && harnessParsed.quickChoices.length ? { quickChoices: harnessParsed.quickChoices } : {}),
    ...(harnessParsed.ripples.length ? { ripples: harnessParsed.ripples } : {}),
    ...(harnessParsed.fieldNote ? { fieldNote: harnessParsed.fieldNote } : {}),
  };
}

async function resolvePlainNativeChatTurn(
  reqBody: any,
  startedAt: number,
  options?: {
    onStreamDelta?: (delta: string, accumulatedVisible: string) => void;
    signal?: AbortSignal;
  },
) {
  const focusedEntityKind = getFocusedInteractionEntityKind(reqBody);
  const { systemPrompt, messages, stageParticipants, selectedStageParticipant } =
    buildNativeChatPromptAndMessages(reqBody);
  const scenePhotos = readScenePhotos(reqBody.scenePhotos);
  const dialogueReasoningEffort =
    normalizeDialogueReasoningEffort(reqBody?.settings?.dialogueReasoningEffort) || undefined;
  const rawText = options?.onStreamDelta
    ? await callCharacterChatTextStream({
        settings: reqBody.settings,
        liveDialogue: true,
        systemPrompt: scenePhotos ? `${systemPrompt}\n${photoContext}` : systemPrompt,
        messages,
        scenePhotos,
        promptId: getDialoguePromptIdForEntityKind(focusedEntityKind),
        label: "directed event turn resolver",
        rulebookInsertBefore: "<world>",
        temperature: 0.85,
        maxTokens: 3072,
        reasoningEffort: dialogueReasoningEffort,
        signal: options.signal,
        onDelta: options.onStreamDelta,
      })
    : await callCharacterChatText({
        settings: reqBody.settings,
        liveDialogue: true,
        systemPrompt: scenePhotos ? `${systemPrompt}\n${photoContext}` : systemPrompt,
        messages,
        scenePhotos,
        promptId: getDialoguePromptIdForEntityKind(focusedEntityKind),
        label: "directed event turn resolver",
        rulebookInsertBefore: "<world>",
        temperature: 0.85,
        maxTokens: 3072,
        reasoningEffort: dialogueReasoningEffort,
        signal: options?.signal,
      });
  const result = parseNativeChatTextToBeats(
    rawText,
    reqBody,
    stageParticipants,
    selectedStageParticipant,
  );
  const eraLogParts = [
    ...(Array.isArray((result as any).eraConsequences?.workDecisions)
      ? (result as any).eraConsequences.workDecisions.map((d: any) => `work:${d.action}:${d.characterName}`)
      : []),
    ...(Array.isArray((result as any).eraConsequences?.moodChanges)
      ? (result as any).eraConsequences.moodChanges.map((m: any) => `mood:${m.mood}:${m.characterName}`)
      : []),
    ...(Array.isArray((result as any).eraConsequences?.sceneLeaves)
      ? (result as any).eraConsequences.sceneLeaves.map((l: any) => `leave:${l.characterName}`)
      : []),
  ];
  logPerf("directed-event-turn:native-chat", startedAt, {
    beats: result.beats.length,
    chars: rawText.length,
    portraitMood: result.portraitMood || "none",
    streamed: Boolean(options?.onStreamDelta),
    followDecisions: Array.isArray((result as any).followDecisions)
      ? (result as any).followDecisions.map((d: any) => `${d.action}:${d.characterName}`).join(",")
      : "none",
    eraConsequences: eraLogParts.length ? eraLogParts.join(",") : "none",
    worldRumor: result.worldRumor || "none",
  });
  return result;
}

export function buildPlainDialoguePromptPair(reqBody: any): {
  systemPrompt: string;
  userPrompt: string;
} {
  const {
    currentScene,
    sceneHistory = [],
    settings,
    scenarioTitle,
    playerText,
    dialogueHistory = [],
  } = reqBody;
  const statusPanelPrompt = buildStatusPanelPrompt(reqBody, {
    allowWrites: true,
  });
  const worldStatePrompt = buildWorldStatePrompt(reqBody, {
    actorPerspective: true,
  });
  const selectedInventoryPrompt = buildSelectedInventoryPrompt(reqBody);
  const stageParticipants = normalizeSceneEventParticipantsForDirector(reqBody);
  const candidateParticipants =
    normalizeSceneEventCandidateParticipantsForDirector(reqBody);
  const cleanedPlayerText = stripLegacyStagePlayerWrapper(playerText);
  const rawCompactDialogue = Array.isArray(dialogueHistory)
    ? dialogueHistory.slice(-12).map((turn: any) => {
        const role =
          turn.role === "player"
            ? "player"
            : turn.role === "narration"
              ? "narration"
              : "character";
        const text = (
          role === "player"
            ? stripLegacyStagePlayerWrapper(turn.displayText || turn.text)
            : String(turn.displayText || turn.text || "").trim()
        ).slice(0, 420);
        return {
          role,
          speakerId: cleanRuntimeDirectorText(turn.speakerId, 120) || undefined,
          speakerName:
            cleanRuntimeDirectorText(turn.speakerName, 120) || undefined,
          text,
        };
      }).filter((turn: any) => Boolean(turn.text))
    : [];
  const compactDialogue =
    cleanedPlayerText &&
    rawCompactDialogue.length > 0 &&
    rawCompactDialogue[rawCompactDialogue.length - 1].role === "player" &&
    rawCompactDialogue[rawCompactDialogue.length - 1].text === cleanedPlayerText
      ? rawCompactDialogue.slice(0, -1)
      : rawCompactDialogue;
  const selectedParticipantId = cleanRuntimeDirectorText(
    reqBody?.selectedSceneEventParticipantId,
    120,
  );
  const selectedStageParticipant = selectedParticipantId
    ? stageParticipants.find(
        (participant: any) => participant.id === selectedParticipantId,
      )
    : stageParticipants.find(
        (participant: any) => participant.kind === "character",
      ) || null;
  const replySentenceTarget = normalizeInteractionReplySentenceTarget(
    settings?.interactionReplySentenceTarget,
  );
  const stageActors = buildPlainStageParticipantDossiers(
    reqBody,
    stageParticipants,
  );
  const verifiedSelectedItems = normalizeSelectedInventoryItemsForAi(reqBody);
  const immediateChangeLikely =
    verifiedSelectedItems.length > 0 ||
    /接受.{0,6}(任务|委托)|接下.{0,6}(任务|委托)|答应.{0,6}(任务|委托)|买下|卖给你|成交|现在付款|现在付钱|请治疗|请使用/.test(
      cleanedPlayerText,
    );
  const worldBrief = buildPlainDialogueWorldBrief(reqBody);
  const dialogueStyleGuide = cleanWorldText(reqBody?.scenarioDialogueStyleGuide, 900);
  const playerIdentity = cleanWorldText(reqBody?.scenarioPlayerIdentity, 400);
  const openingPremise = cleanWorldText(reqBody?.scenarioOpeningPremise, 320);
  const multiActor = stageActors.length > 1;
  const otherVisibleNames = candidateParticipants
    .filter((candidate: any) => candidate?.kind === "character")
    .map((candidate: any) => candidate.name)
    .filter(Boolean)
    .slice(0, 6);
  const formatWorldClockForDialogue = (worldState: any, fallbackTime?: string) => {
    const totalMinutes = Number(worldState?.runtime?.totalMinutes);
    if (Number.isFinite(totalMinutes) && totalMinutes >= 0) {
      const day = Math.floor(totalMinutes / 1440) + 1;
      const minsOfDay = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
      const hour = Math.floor(minsOfDay / 60);
      const minute = minsOfDay % 60;
      const period =
        hour < 5 ? "深夜" : hour < 8 ? "清晨" : hour < 12 ? "上午" : hour < 14 ? "正午" : hour < 17 ? "午后" : hour < 20 ? "傍晚" : "夜晚";
      return `第 ${day} 天 ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}（${period}）`;
    }
    return cleanWorldText(
      worldState?.clock?.label || worldState?.timeLabel || fallbackTime,
      60,
    );
  };
  const worldTimeLabel = formatWorldClockForDialogue(
    reqBody?.worldState,
    reqBody?.currentScene?.timeOfDay,
  );
  const followingCompanionNames = stageActors
    .filter((actor: any) => actor.isFollowingPlayer)
    .map((actor: any) => actor.name)
    .filter(Boolean);
  const visibleSceneObjects = Array.isArray(currentScene?.hotspots)
    ? currentScene.hotspots
        .filter(
          (item: any) =>
            item &&
            item.type !== "entrance" &&
            item.type !== "visual_patch" &&
            item.entityKind !== "character" &&
            item.patchVisible !== false,
        )
        .map((item: any) =>
          cleanWorldText(
            item.entityName || String(item.label || "").replace(/^(互动|查看|操作|检查)\s*/, ""),
            40,
          ),
        )
        .filter(Boolean)
        .filter((name: string, idx: number, arr: string[]) => arr.indexOf(name) === idx)
        .slice(0, 6)
    : [];
  const actorActivities = stageActors
    .map((actor: any) =>
      actor.runtime?.currentState
        ? `${actor.name}：${actor.runtime.currentState}`
        : "",
    )
    .filter(Boolean);
  const compactRecentPlaces = Array.isArray(sceneHistory)
    ? sceneHistory
        .slice(-3)
        .map((scene: any) => cleanWorldText(scene?.title, 60))
        .filter(Boolean)
    : [];
  const otherWorldActivities = extractOtherWorldActivitiesForPrompt(reqBody, stageActors);
  const activeLiveEvent =
    reqBody?.liveWorldEvent && typeof reqBody.liveWorldEvent === "object"
      ? {
          id: cleanWorldText(reqBody.liveWorldEvent.id, 100),
          eventTitle: cleanWorldText(reqBody.liveWorldEvent.eventTitle, 60),
          hookSummary: cleanWorldText(reqBody.liveWorldEvent.hookSummary, 140),
          goalHint: cleanWorldText(reqBody.liveWorldEvent.goalHint, 360),
        }
      : null;
  const hasActiveLiveEvent = Boolean(activeLiveEvent?.eventTitle);
  const beatMin = Math.max(5, Math.min(8, Math.floor(replySentenceTarget * 0.6)));
  const beatMax = Math.max(beatMin + 2, Math.min(12, Math.ceil(replySentenceTarget * 1.1)));
  const defaultTargetName = selectedStageParticipant?.name || stageActors[0]?.name || "眼前的人";
  const defaultTargetId = selectedStageParticipant?.id || stageActors[0]?.participantId || "";
  const followDecisionPromptBlock = buildEraConsequencesPromptBlock(
    reqBody?.followContext,
    defaultTargetName,
  );
  const rawStageHarness = reqBody?.stageHarness;
  const stageHarnessPromptBlock =
    rawStageHarness && typeof rawStageHarness === "object"
      ? buildStageHarnessPromptBlock({
          mode:
            rawStageHarness.mode === "proactive_encounter" ||
            rawStageHarness.mode === "arrival_continuation"
              ? rawStageHarness.mode
              : "player_turn",
          reachablePlaces: Array.isArray(rawStageHarness.reachablePlaces)
            ? rawStageHarness.reachablePlaces
            : [],
          recentFieldNotes: fieldNotesForActor(
            rawStageHarness.recentFieldNotes, selectedStageParticipant?.characterId || stageActors[0]?.characterId, defaultTargetName,
          ),
          storytellerPlan: rawStageHarness.storytellerPlan || null,
          worldFactAnchor: rawStageHarness.worldFactAnchor || null,
          arrivalContext: rawStageHarness.arrivalContext || null,
          allowMoveTool: rawStageHarness.allowMoveTool !== false,
          allowQuickChoices: autoOptionsEnabled(reqBody),
        })
      : "";

  const activeDailyEventBlock =
    reqBody?.activeDailyEvent && typeof reqBody.activeDailyEvent === "object"
      ? buildActiveDailyEventStageBlock(
          reqBody.activeDailyEvent,
          cleanWorldText(currentScene?.title, 80) || "当前场景",
          stageActors.map((a: any) => a.name),
        )
      : "";

  const systemPrompt = [
    multiActor
      ? `你正在演绎一场现场多人对话（同场人物：${stageActors.map((actor: any) => actor.name).join("、")}）。请直接代入角色本人，写出此刻鲜活自然的回应。`
      : `你正在扮演「${defaultTargetName}」。请直接代入角色本人，写出此刻鲜活自然的回应。`,
    "",
    "<world>",
    `世界名称：${scenarioTitle || "未命名世界"}`,
    worldBrief ? `公共常识（仅作世界背景，不是个人私密记忆）：\n${worldBrief}` : "",
    dialogueStyleGuide ? `【本世界说话基调】\n${dialogueStyleGuide}` : "",
    playerIdentity ? `来访者身份：${playerIdentity}` : "",
    openingPremise ? `开局缘起：${openingPremise}` : "",
    "</world>",
    dialogueDirection(reqBody),
    "",
    "<character>",
    `在场人物档案、记忆、关系与可用立绘表情：\n${JSON.stringify(stageActors)}`,
    "</character>",
    "",
    activeDailyEventBlock,
    firstMeetingPrompt(stageActors, reqBody),
    "<output_format>",
    `- 只返回严格合法 JSON（简体中文；字符串内部如需引号请用「」或『』，勿写未转义英文双引号）。`,
    `- 将本轮回应拆成 ${beatMin}～${beatMax} 个短句 beat（约 ${replySentenceTarget} 句），优先直接输出纯 speech 台词，极少写 action。无需填顶层 text，无需手写 stageDirections。`,
    multiActor
      ? `- 默认回应对象为 ${defaultTargetName}（participantId="${defaultTargetId}"）；其他在场人物有自然接茬理由时可插话 1～3 拍，speakerId 请准确填写该人物的 participantId。`
      : `- speakerId / actorId 请填写 "${defaultTargetId}"。`,
    `- outcome 固定返回 "continue"，settled 固定返回 false（由对方决定何时结束对话）。`,
    immediateChangeLikely
      ? `- 本轮带出了物品/金钱或提出交易/委托：仅在确实成立时填写 statusUpdates / worldUpdates，否则返回空数组 []。`
      : `- 普通交谈时 statusUpdates 与 worldUpdates 返回 []。`,
    `- worldRumor：若本轮发生了具体有趣、惹人注目或值得当地人随口一提的公开小插曲，填一句 <=28 字公开传闻；否则填 null。`,
    hasActiveLiveEvent
      ? `- 若当前话题已自然聊完、谈妥或告一段落，可将 eventResolved 设为 true 并用 eventOutcomeSummary 写一句简短结果（15～35字）；仍在聊则填 false / null。`
      : "",
    followDecisionPromptBlock
      ? `- 若本轮明确触发同行裁决、帮忙收工、明显情绪变化/道歉消气或拂袖离场，可在 JSON 里填写 "followDecisions" / "workDecisions" / "moodChanges" / "sceneLeaves"；普通交谈返回 []，勿把 [[...]] 写进台词正文。\n${followDecisionPromptBlock}`
      : "",
    autoOptionsEnabled(reqBody) ? AUTO_OPTIONS_JSON : "",
    `JSON 结构：
{
  "outcome": "continue",
  "portraitVariantId": "可选：主发言者立绘 variant id",
  "portraitMood": "可选：简短情绪词",
  "beats": [
    {
      "kind": "speech",
      "speakerId": "${defaultTargetId || "participantId"}",
      "text": "角色直接说出口的短句",
      "portraitVariantId": "可选",
      "portraitMood": "可选",
      "motion": "none"
    }
  ],
  "statusUpdates": [],
  "worldUpdates": [],
  "worldRumor": null,
  "eventResolved": false,
  "eventOutcomeSummary": null,
  "followDecisions": [],
  "workDecisions": [],
  "moodChanges": [],
  "sceneLeaves": [],
  "settled": false
}`,
    "</output_format>",
  ]
    .filter(Boolean)
    .join("\n");

  const userPrompt = [
    "<scene>",
    JSON.stringify({
      title: currentScene?.title,
      time: worldTimeLabel || undefined,
      sceneSummary: cleanWorldText(currentScene?.narrativeText, 420),
      followingCompanions: followingCompanionNames.length ? followingCompanionNames : undefined,
      actorActivities: actorActivities.length ? actorActivities : undefined,
      visibleSceneObjects: visibleSceneObjects.length ? visibleSceneObjects : undefined,
      nearbyOtherPeople: otherVisibleNames.length ? otherVisibleNames : undefined,
      recentPlaces: compactRecentPlaces.length ? compactRecentPlaces : undefined,
    }),
    hasActiveLiveEvent
      ? `此刻正在聊的话题参考（自然融入即可，勿复述标题）：\n${JSON.stringify({
          eventTitle: activeLiveEvent?.eventTitle,
          hookSummary: activeLiveEvent?.hookSummary || undefined,
          goalHint: activeLiveEvent?.goalHint || undefined,
        })}`
      : "",
    otherWorldActivities.length
      ? `此刻别处真实动态（仅在话题自然转到时可选提及）：\n${otherWorldActivities.map((line) => `- ${line}`).join("\n")}`
      : "",
    "</scene>",
    immediateChangeLikely ? `\n${statusPanelPrompt}\n\n${worldStatePrompt}` : "",
    verifiedSelectedItems.length ? `\n${selectedInventoryPrompt}` : "",
    "",
    "<history>",
    compactDialogue.length
      ? JSON.stringify(compactDialogue)
      : "（这是本次对话的开头，此前还没有新一轮交谈。）",
    "</history>",
    "",
    `来访者现在对「${defaultTargetName}」说：\n${cleanedPlayerText || "（来访者走近看着你，还没有开口。）"}`,
  ]
    .filter(Boolean)
    .join("\n");

  return { systemPrompt, userPrompt };
}

export function buildDirectedEventTurnPrompt(reqBody: any) {
  if (isPlainDialogueTurnRequest(reqBody)) {
    const { systemPrompt, userPrompt } = buildPlainDialoguePromptPair(reqBody);
    return `${systemPrompt}\n\n${userPrompt}`;
  }
  const {
    currentScene,
    sceneHistory = [],
    settings,
    scenarioTitle,
    scenarioDescription,
    scenarioPrompt,
    scenarioOpeningPrompt,
    directedEvent,
    hotspot,
    playerText,
    dialogueHistory = [],
  } = reqBody;
  const globalTextPrompt = compileGlobalPresets(settings, "text");
  const statusPanelPrompt = buildStatusPanelPrompt(reqBody, {
    allowWrites: true,
  });
  const worldStatePrompt = buildWorldStatePrompt(reqBody, {
    actorPerspective: true,
  });
  const selectedInventoryPrompt = buildSelectedInventoryPrompt(reqBody);
  const stageParticipants = normalizeSceneEventParticipantsForDirector(reqBody);
  const candidateParticipants =
    normalizeSceneEventCandidateParticipantsForDirector(reqBody);
  const cleanedPlayerText = stripLegacyStagePlayerWrapper(playerText);
  const rawCompactDialogue = Array.isArray(dialogueHistory)
    ? dialogueHistory.slice(-12).map((turn: any) => {
        const role =
          turn.role === "player"
            ? "player"
            : turn.role === "narration"
              ? "narration"
              : "character";
        const text = (
          role === "player"
            ? stripLegacyStagePlayerWrapper(turn.displayText || turn.text)
            : String(turn.displayText || turn.text || "").trim()
        ).slice(0, 420);
        return {
          role,
          speakerId: cleanRuntimeDirectorText(turn.speakerId, 120) || undefined,
          speakerName:
            cleanRuntimeDirectorText(turn.speakerName, 120) || undefined,
          text,
        };
      }).filter((turn: any) => Boolean(turn.text))
    : [];
  const compactDialogue =
    cleanedPlayerText &&
    rawCompactDialogue.length > 0 &&
    rawCompactDialogue[rawCompactDialogue.length - 1].role === "player" &&
    rawCompactDialogue[rawCompactDialogue.length - 1].text === cleanedPlayerText
      ? rawCompactDialogue.slice(0, -1)
      : rawCompactDialogue;
  const selectedParticipantId = cleanRuntimeDirectorText(
    reqBody?.selectedSceneEventParticipantId,
    120,
  );
  const selectedStageParticipant = selectedParticipantId
    ? stageParticipants.find(
        (participant: any) => participant.id === selectedParticipantId,
      )
    : stageParticipants.find(
        (participant: any) => participant.kind === "character",
      ) || null;
  const focusedEntityKind = getFocusedInteractionEntityKind(reqBody);
  const replySentenceTarget = normalizeInteractionReplySentenceTarget(
    settings?.interactionReplySentenceTarget,
  );

  const scenarioStructurePrompt = buildScenarioStructurePrompt(reqBody);
  const characterProfilesPrompt = buildCharacterProfilesPrompt(
    reqBody,
    "dialogue",
  );
  const actorPerspectivePrompt = buildActorPerspectivePrompt(
    reqBody,
    "directed_event_turn",
  );
  const dialoguePortraitPrompt = buildDialoguePortraitPrompt({
    ...reqBody,
    dialogueCharacterProfile: findDialogueCharacterProfileForHotspot(reqBody),
  });
  const textContextPackPrompt = buildTextContextPackPrompt(
    reqBody,
    "directed_event_turn",
    [
      "author_bible",
      "runtime_ledger",
      "actor_perspective",
      "director_board",
      "current_interaction",
      "recent_history",
    ],
  );
  const eventBoardMemoryPrompt = buildEventBoardMemoryPrompt(reqBody, {
    recentLimit: 8,
    longTermLimit: 6,
    summaryMaxLength: 1000,
  });
  const compactHistory = Array.isArray(sceneHistory)
    ? sceneHistory.slice(-5).map((scene: any, index: number) => ({
        index: index + 1,
        title: scene.title,
        locationKey: scene.locationKey,
        summary: String(scene.narrativeText || "").slice(0, 360),
      }))
    : [];
  const turnCount = Math.max(
    0,
    Math.floor(Number(directedEvent?.turnCount) || 0),
  );
  const minTurns = Math.max(
    1,
    Math.min(8, Math.floor(Number(directedEvent?.minTurns) || 2)),
  );
  const maxTurns = Math.max(
    minTurns,
    Math.min(8, Math.floor(Number(directedEvent?.maxTurns) || 8)),
  );
  const focusedTargetRules =
    focusedEntityKind === "character"
      ? [
          "Character target rules:",
          "- Center the reply on this character's words, actions, attitude, knowledge, relationship, and immediate goal.",
          "- Keep emotional and relationship changes believable; never speak or decide for the player.",
          "- Use portrait variants for acting. Other characters join only when the moment clearly needs them.",
          `- This character's response is a complete staged performance: produce about ${replySentenceTarget} Chinese sentences across a number of beats suited to that length. Mix speech with visible action, pauses, gaze, posture, gesture, distance, and an immediate consequence.`,
          "- Every beat must add a new observable action, line, hesitation, interruption, relationship step, or concrete information. Do not repeat the same emotion or movement.",
        ].join("\n")
      : [
          "Object target rules:",
          "- Write concrete inspection, reading, use, failure, risk, or state-change feedback. Use attached object imagery as visual evidence when present.",
          "- Passive objects never speak. A screen, paper, recording, or device may only display, print, play, or mechanically respond unless canon makes it sentient.",
          "- A same-scene character may react only for a clear reason such as ownership, duty, curiosity, warning, trade, or relationship stake; do not force dialogue.",
          "- Object changes use hotspotUpdates/worldUpdates, never character statusUpdates.",
        ].join("\n");
  const performanceLengthRule =
    focusedEntityKind === "character"
      ? `- 人物目标：本轮按互动长度设置写约 ${replySentenceTarget} 句中文，分成适合长度的可点击 beat；每个 beat 都要有新的对白、动作、停顿、视线、姿势、距离变化或具体回应。最后停在玩家可以继续回答的位置。`
      : "- 非人物目标：保持短反馈；通常只需 1 个 beat，只有确实需要动作加结果时才用 2-4 个 beat。";
  return `
You are resolving one stage interaction turn in an AI exploration game.

The player chose to reply to a confirmed visible target or an ongoing staged event. Normal character interaction and prepared scene events share this same stage loop: the prepared event only has an authored opening beat, while later player replies are resolved here. The UI is closeable; do not assume the player was forced to continue. Make the reply matter without treating the event as an unskippable cutscene.

${textContextPackPrompt}

Hard rules:
- Use simplified Chinese and return valid JSON only. Never speak or decide for the player.
- Always address the player in second person ("你") in all narration, action beats, and dialogue; never use meta words like "玩家", "用户", "NPC", "角色", "系统", or "剧情".
- Resolve the focused target, player wording, visible scene, history, and world state before choosing who appears on stage.
- Do not invent status systems. statusUpdates use existing item ids; persistent items, money, quests, clues, memories, relationships, and movement use worldUpdates.
- Main quests never have a time limit. A side quest may use timeLimitMinutes only with visible requirements and explicit rewards that the runtime can display and verify.
- If an on-stage character offers a new quest, include that character's exact id in relatedCharacterIds and include a settlementRule whose concrete requirements and reward effects match the visible requirements/rewards. The program first shows Accept/Reject, adds it to the active list only after acceptance, and later verifies and settles it at that character without another AI judgment.
- The selected target is ${selectedStageParticipant ? JSON.stringify(selectedStageParticipant) : "not set"}. It is the default target unless the player clearly names another on-stage participant.
- Candidate characters are off stage by default. Add one only when this beat clearly needs their reaction; never invent participant ids.
- Character statusUpdates must name the affected participant with targetParticipantId when it is not the default target.
- Respect minTurns and maxTurns. A reward or penalty should create a meaningful supported change; settle when no persistent change fits.
- The director board may judge stakes but must never leak hidden plans, event mines, future events, or unwitnessed private facts through a character.
- ${performanceLengthRule.slice(2)}
- Show actions and lines instead of emotion labels. Use portrait variants, stage state, slot, and restrained motion for acting; keep distance="medium" and do not use zoom.
- Show only active or visibly reacting participants. stageDirections may reference current stage participants and candidates explicitly brought into this beat.
- Treat prior narration as scene/object feedback, not an NPC line.

${focusedTargetRules}

Scenario:
Title: ${scenarioTitle || "Untitled scenario"}
Description: ${scenarioDescription || "No description."}
${scenarioStructurePrompt}
Core rules:
${scenarioPrompt || ""}
${cleanWorldText(reqBody?.scenarioDialogueStyleGuide, 900)}
${dialogueDirection(reqBody)}
Opening seed:
${scenarioOpeningPrompt || "None."}
Global text presets:
${globalTextPrompt || "None."}

${statusPanelPrompt}

${worldStatePrompt}

${eventBoardMemoryPrompt}

${characterProfilesPrompt}

${actorPerspectivePrompt}

${dialoguePortraitPrompt}

${selectedInventoryPrompt}
${(() => {
  const rumors = extractRecentWorldRumorsForPrompt(reqBody);
  return rumors.length
    ? `\nRecent public world rumors (hearsay only — characters may only react to public rumors according to their own knowledge, never claiming to witness private details):\n${rumors.map((line) => `- ${line}`).join("\n")}\n`
    : "";
})()}
Stage participants available for beats, portraits, and stageDirections:
${JSON.stringify(stageParticipants)}

Same-scene candidate characters. They are nearby/present context only, not visible stage participants unless this reply explicitly makes them join:
${JSON.stringify(candidateParticipants)}

Current scene:
${JSON.stringify({
  id: currentScene?.id,
  title: currentScene?.title,
  locationKey: currentScene?.locationKey,
  sceneTags: currentScene?.sceneTags,
  presenceLedger: currentScene?.presenceLedger,
  narrativeText: String(currentScene?.narrativeText || "").slice(0, 900),
  objects: Array.isArray(currentScene?.objects)
    ? currentScene.objects.slice(0, 8).map((object: any) => ({
        name: object.name,
        description: String(object.description || "").slice(0, 160),
        state: {
          entityKind: object?.state?.entityKind,
          entityName: object?.state?.entityName,
          objectClass: object?.state?.objectClass,
          pickupMode: object?.state?.pickupMode,
          pickupDisabledReason: object?.state?.pickupDisabledReason,
        },
      }))
    : [],
})}

Recent scene pages:
${JSON.stringify(compactHistory)}

Directed event:
${JSON.stringify({
  id: directedEvent?.id,
  title: directedEvent?.title,
  openingLine: directedEvent?.openingLine,
  playerPrompt: directedEvent?.playerPrompt,
  rewardHint: directedEvent?.rewardHint,
  penaltyHint: directedEvent?.penaltyHint,
  turnCount,
  minTurns,
  maxTurns,
})}

Confirmed target hotspot:
${JSON.stringify({
  id: hotspot?.id,
  type: hotspot?.type,
  label: hotspot?.label,
  content: String(hotspot?.content || "").slice(0, 360),
  entityKind: hotspot?.entityKind,
  entityName: hotspot?.entityName || hotspot?.characterName,
  interactionMode: hotspot?.interactionMode,
  objectClass: hotspot?.objectClass,
  pickupMode: hotspot?.pickupMode,
  pickupDisabledReason: hotspot?.pickupDisabledReason,
  characterName: hotspot?.characterName,
})}

Dialogue/event history:
${JSON.stringify(compactDialogue)}

Player reply:
${cleanedPlayerText || "(empty)"}

Outcome rules:
- "continue": ask a sharper follow-up, press the situation, or reveal partial information. Use this when the player's reply is ambiguous or the event has not reached a meaningful consequence yet.
- "reward": the player handled it well; give a benefit appropriate to this world/status model.
- "penalty": the player mishandled it or refused a cost/risk; apply an appropriate consequence.
- "settle": close without clear reward/penalty, usually when the answer resolves tension but should not change state.
- The next turn number will be ${turnCount + 1}. If it is still below minTurns=${minTurns}, prefer continue unless clearly decisive.
- If next turn reaches maxTurns=${maxTurns}, do not return continue.

${focusedEntityKind === "character" && autoOptionsEnabled(reqBody) ? AUTO_OPTIONS_JSON : ""}
JSON schema:
{
  "outcome": "continue | reward | penalty | settle",
  "text": "plain fallback summary of the full next event turn; for a character, about ${replySentenceTarget} Chinese sentences according to the interaction-length setting, otherwise 2-6 concise Chinese sentences",
  "portraitVariantId": "optional id from the active participant's portraitOptions when available",
  "portraitMood": "optional short mood label",
  "beats": [
    {
      "kind": "speech | action | ensemble | narration",
      "speakerId": "participant id when kind=speech",
      "actorId": "participant id when kind=action",
      "text": "one clickable stage beat in Chinese",
      "portraitVariantId": "optional portrait id from the active participant's portraitOptions",
      "portraitMood": "optional mood label for this beat",
      "stageDirections": [
        {
          "participantId": "must be one Stage participant id",
          "state": "hidden | normal | active | dimmed | exited",
          "slot": "left | center | right",
          "distance": "medium",
          "motion": "none | enter | exit | stepIn | stepBack | leanIn | recoil | bump",
          "focus": true,
          "portraitVariantId": "optional portrait id from this participant's portraitOptions",
          "portraitMood": "optional mood label"
        }
      ]
    }
  ],
  "statusUpdates": [
    { "itemId": "existing_status_item_id", "stepDelta": "v2 only: integer -3..3", "operation": "legacy cards only", "value": "legacy cards only", "reason": "why this changed", "targetParticipantId": "character target participant id" }
  ],
  "worldUpdates": [
    { "kind": "money | inventory | quest | clue | character", "operation": "add | update | set | remove | complete | fail | move | relationship | memory", "id": "known id when updating", "name": "item or character name", "title": "quest or clue title", "heightCm": "100-240 numeric centimeters when creating a character", "amount": 1, "currencyName": "currency when kind=money", "description": "short description", "content": "clue or memory text", "progress": "quest progress", "questKind": "main | side", "requirements": ["visible concrete condition"], "rewards": ["explicit concrete reward"], "relatedCharacterIds": ["offering character id"], "timeLimitMinutes": "side quest duration only", "failureReason": "side quest timeout result", "settlementRule": { "id": "quest:exact_quest_id", "actionLabel": "交付任务", "requirements": [{ "kind": "money | inventory | player_status | character_status | quest | time", "amount": 1, "itemId": "exact id", "itemName": "exact name", "quantity": 1, "statusId": "exact id", "operator": "gte | lte | eq | neq", "value": 0, "characterId": "exact id", "questId": "exact id", "questStatus": "active | completed | failed | hidden" }], "costs": [{ "kind": "time | energy | money | inventory", "amount": 1, "itemId": "exact id", "itemName": "exact name" }], "effects": [{ "kind": "money | inventory | player_status | character_status | quest", "operation": "add | remove | set | complete | fail", "amount": 1, "itemId": "stable id", "itemName": "item name", "quantity": 1, "statusId": "exact id", "steps": 1, "characterId": "exact id", "questId": "same quest id" }], "repeat": { "mode": "once" } }, "reason": "why this changed" }
  ],
  "worldRumor": "optional <=30 Chinese char public event summary ONLY when something notable/public happened; otherwise null",
  "settled": true,
  "reason": "short director reason"
}
`.trim();
}

export function findDialogueCharacterProfileForHotspot(reqBody: any) {
  const profiles = Array.isArray(reqBody?.scenarioCharacterProfiles)
    ? reqBody.scenarioCharacterProfiles
    : [];
  const hotspot = reqBody?.hotspot || {};
  if (
    hotspot?.entityKind &&
    normalizeInteractiveEntityKind(hotspot.entityKind) !== "character"
  ) {
    return undefined;
  }
  const characterId = cleanRuntimeDirectorText(
    hotspot?.characterId,
    100,
  ).toLowerCase();
  const name = cleanRuntimeDirectorText(
    hotspot?.characterName || hotspot?.entityName,
    120,
  ).toLowerCase();
  return profiles.find((profile: any) => {
    const profileId = cleanRuntimeDirectorText(profile?.id, 100).toLowerCase();
    const profileName = cleanRuntimeDirectorText(
      profile?.name,
      120,
    ).toLowerCase();
    return (
      (characterId && profileId === characterId) ||
      (name && profileName === name)
    );
  });
}

export function normalizeDirectedEventTurnResult(raw: any, reqBody: any) {
  const source = raw?.result || raw?.turn || raw;
  const directedEvent = reqBody?.directedEvent || {};
  const turnCount = Math.max(
    0,
    Math.floor(Number(directedEvent?.turnCount) || 0),
  );
  const minTurns = Math.max(
    1,
    Math.min(8, Math.floor(Number(directedEvent?.minTurns) || 2)),
  );
  const maxTurns = Math.max(
    minTurns,
    Math.min(8, Math.floor(Number(directedEvent?.maxTurns) || 8)),
  );
  const nextTurnCount = Math.min(maxTurns, turnCount + 1);
  const rawOutcome = cleanRuntimeDirectorText(source?.outcome, 30);
  let outcome = directedEventOutcomes.has(rawOutcome) ? rawOutcome : "continue";
  if (
    nextTurnCount < minTurns &&
    outcome !== "reward" &&
    outcome !== "penalty"
  ) {
    outcome = "continue";
  }
  if (nextTurnCount >= maxTurns && outcome === "continue") {
    outcome = "settle";
  }
  const rawBeats = normalizeSceneEventTurnBeats(source, reqBody);
  const beats = rawBeats.map((beat: any) => ({
    ...beat,
    text: sanitizeSecondPersonMetaNarration(String(beat?.text || ""), {
      isActionOrNarration: beat?.kind === "action" || beat?.kind === "narration",
    }),
  }));
  const derivedBeatText = beats
    .map((beat: any) => String(beat?.text || "").trim())
    .filter(Boolean)
    .join(" ")
    .slice(0, 1200);
  const explicitText = cleanRuntimeDirectorText(
    source?.text || source?.reply || source?.line,
    1200,
  );
  const text =
    sanitizeSecondPersonMetaNarration(explicitText || derivedBeatText) ||
    "对方停顿了一下，等待你给出更明确的回答。";
  const participants = normalizeSceneEventParticipantsForDirector(reqBody);
  const beatParticipantIds = new Set<string>();
  beats.forEach((beat: any) => {
    if (beat?.speakerId) beatParticipantIds.add(beat.speakerId);
    if (beat?.actorId) beatParticipantIds.add(beat.actorId);
    (beat?.stageDirections || []).forEach((direction: any) => {
      const participantId = cleanRuntimeDirectorText(
        direction?.participantId,
        120,
      );
      const state = cleanRuntimeDirectorText(direction?.state, 24);
      if (
        participantId &&
        (state === "active" || state === "normal" || direction?.focus === true)
      ) {
        beatParticipantIds.add(participantId);
      }
    });
  });
  const candidateParticipants =
    normalizeSceneEventCandidateParticipantsForDirector(reqBody).filter(
      (candidate: any) =>
        beatParticipantIds.has(candidate.id) &&
        !participants.some(
          (participant: any) => participant.id === candidate.id,
        ),
    );
  const normalizedFollowDecisions: DialogueFollowDecision[] = [];
  const rawFollowList = Array.isArray(source?.followDecisions) ? source.followDecisions : [];
  for (const entry of rawFollowList) {
    const actRaw = String(entry?.action || "").trim().toLowerCase();
    const action =
      actRaw === "accept" || actRaw === "refuse" || actRaw === "leave" ? actRaw : null;
    const rawName = cleanWorldText(entry?.characterName || entry?.name, 40);
    if (!action) continue;
    const matched =
      participants.find(
        (p: any) =>
          (entry?.characterId && (p.characterId === entry.characterId || p.id === entry.characterId)) ||
          (rawName && characterProfileMatchKey(p.name) === characterProfileMatchKey(rawName)),
      ) ||
      (rawName
        ? participants.find((p: any) => characterProfileMatchKey(p.name).includes(characterProfileMatchKey(rawName)))
        : null) ||
      participants.find((p: any) => p.kind === "character");
    const characterName = matched?.name || rawName;
    if (!characterName) continue;
    normalizedFollowDecisions.push({
      action,
      characterId: matched?.characterId || matched?.id || cleanRuntimeDirectorText(entry?.characterId, 120) || undefined,
      characterName,
      reason: cleanWorldText(entry?.reason, 48) || undefined,
    });
  }
  const strippedBeatDecisions: DialogueFollowDecision[] = [];
  const strippedWorkDecisions: DialogueWorkDecision[] = [];
  const strippedMoodChanges: DialogueMoodChange[] = [];
  const strippedSceneLeaves: DialogueSceneLeave[] = [];
  const cleanBeats = Array.isArray(beats)
    ? beats.map((beat: any) => {
        if (!beat || typeof beat.text !== "string") return beat;
        const parsedBeat = parseAllEraConsequenceMarkers(beat.text, participants);
        if (parsedBeat.followDecisions.length) strippedBeatDecisions.push(...parsedBeat.followDecisions);
        if (parsedBeat.eraConsequences.workDecisions?.length) strippedWorkDecisions.push(...parsedBeat.eraConsequences.workDecisions);
        if (parsedBeat.eraConsequences.moodChanges?.length) strippedMoodChanges.push(...parsedBeat.eraConsequences.moodChanges);
        if (parsedBeat.eraConsequences.sceneLeaves?.length) strippedSceneLeaves.push(...parsedBeat.eraConsequences.sceneLeaves);
        return parsedBeat.cleanedText !== beat.text
          ? { ...beat, text: parsedBeat.cleanedText }
          : beat;
      })
    : beats;
  const cleanTopText = parseAllEraConsequenceMarkers(text, participants).cleanedText;
  const mergedFollowDecisions =
    normalizedFollowDecisions.length > 0 ? normalizedFollowDecisions : strippedBeatDecisions;

  const resolveJsonActor = (entry: any) => {
    const rawName = cleanWorldText(entry?.characterName || entry?.name, 40);
    const matched =
      participants.find(
        (p: any) =>
          (entry?.characterId && (p.characterId === entry.characterId || p.id === entry.characterId)) ||
          (rawName && characterProfileMatchKey(p.name) === characterProfileMatchKey(rawName)),
      ) ||
      (rawName
        ? participants.find((p: any) => characterProfileMatchKey(p.name).includes(characterProfileMatchKey(rawName)))
        : null) ||
      participants.find((p: any) => p.kind === "character");
    return {
      characterName: matched?.name || rawName,
      characterId: matched?.characterId || matched?.id || cleanRuntimeDirectorText(entry?.characterId, 120) || undefined,
    };
  };

  const jsonWorkDecisions: DialogueWorkDecision[] = (Array.isArray(source?.workDecisions) ? source.workDecisions : [])
    .map((entry: any) => {
      const actRaw = String(entry?.action || "").trim().toLowerCase();
      if (actRaw !== "help" && actRaw !== "refuse") return null;
      const actor = resolveJsonActor(entry);
      if (!actor.characterName) return null;
      return {
        action: actRaw as "help" | "refuse",
        ...actor,
        durationMinutes:
          actRaw === "help"
            ? Math.max(15, Math.min(60, Math.round(Number(entry?.durationMinutes) || 30)))
            : undefined,
        reason: cleanWorldText(entry?.reason, 48) || undefined,
      };
    })
    .filter((item): item is DialogueWorkDecision => Boolean(item));

  const jsonMoodChanges: DialogueMoodChange[] = (Array.isArray(source?.moodChanges) ? source.moodChanges : [])
    .map((entry: any) => {
      const mRaw = String(entry?.mood || "").trim().toLowerCase();
      if (mRaw !== "cheerful" && mRaw !== "calm" && mRaw !== "annoyed" && mRaw !== "angry") return null;
      const actor = resolveJsonActor(entry);
      if (!actor.characterName) return null;
      return {
        mood: mRaw as CharacterMoodState,
        ...actor,
        reason: cleanWorldText(entry?.reason, 48) || undefined,
      };
    })
    .filter((item): item is DialogueMoodChange => Boolean(item));

  const jsonSceneLeaves: DialogueSceneLeave[] = (Array.isArray(source?.sceneLeaves) ? source.sceneLeaves : [])
    .map((entry: any) => {
      const actor = resolveJsonActor(entry);
      if (!actor.characterName) return null;
      return {
        ...actor,
        reason: cleanWorldText(entry?.reason, 48) || undefined,
      };
    })
    .filter((item): item is DialogueSceneLeave => Boolean(item));

  const finalWorkDecisions = jsonWorkDecisions.length ? jsonWorkDecisions : strippedWorkDecisions;
  const finalMoodChanges = jsonMoodChanges.length ? jsonMoodChanges : strippedMoodChanges;
  const finalSceneLeaves = jsonSceneLeaves.length ? jsonSceneLeaves : strippedSceneLeaves;
  const mergedEraConsequences: DialogueEraConsequences | undefined =
    finalWorkDecisions.length || finalMoodChanges.length || finalSceneLeaves.length
      ? {
          ...(finalWorkDecisions.length ? { workDecisions: finalWorkDecisions } : {}),
          ...(finalMoodChanges.length ? { moodChanges: finalMoodChanges } : {}),
          ...(finalSceneLeaves.length ? { sceneLeaves: finalSceneLeaves } : {}),
        }
      : undefined;

  return guardSceneAnchoredPickupLedger(
    {
      outcome,
      text: cleanTopText,
      ...(autoOptionsEnabled(reqBody) && outcome === "continue" && Array.isArray(source?.quickChoices)
        ? { quickChoices: normalizeAutoOptions(source.quickChoices) } : {}),
      participants: [...participants, ...candidateParticipants],
      portraitVariantId:
        cleanRuntimeDirectorText(source?.portraitVariantId, 120) || undefined,
      portraitMood:
        cleanRuntimeDirectorText(source?.portraitMood, 80) || undefined,
      beats: cleanBeats,
      statusUpdates: normalizeStatusUpdates(source?.statusUpdates, reqBody, {
        allowWrites: true,
      }),
      worldUpdates: normalizeWorldUpdates(source?.worldUpdates, reqBody),
      hotspotUpdates: normalizeDialogueHotspotUpdates(
        source?.hotspotUpdates || source?.hotspotUpdate,
        reqBody,
      ),
      settled:
        source?.settled === true ||
        outcome === "reward" ||
        outcome === "penalty" ||
        outcome === "settle" ||
        nextTurnCount >= maxTurns,
      reason: cleanRuntimeDirectorText(source?.reason, 220),
      worldRumor: normalizeOptionalWorldRumor(source?.worldRumor),
      eventResolved: source?.eventResolved === true,
      eventOutcomeSummary:
        typeof source?.eventOutcomeSummary === "string" &&
        source.eventOutcomeSummary.trim() &&
        !/^(null|none|无)$/i.test(source.eventOutcomeSummary.trim())
          ? sanitizeSecondPersonMetaNarration(cleanWorldText(source.eventOutcomeSummary, 140))
          : null,
      ...(mergedFollowDecisions.length ? { followDecisions: mergedFollowDecisions } : {}),
      ...(mergedEraConsequences ? { eraConsequences: mergedEraConsequences } : {}),
    },
    reqBody,
  );
}

export function createE2ESceneEventBeats(reqBody: any, response: any) {
  const participants = normalizeSceneEventParticipantsForDirector(reqBody);
  const candidateParticipants =
    normalizeSceneEventCandidateParticipantsForDirector(reqBody);
  const hotspotId = cleanRuntimeDirectorText(reqBody?.hotspot?.id, 120);
  const selectedParticipantId = cleanRuntimeDirectorText(
    reqBody?.selectedSceneEventParticipantId,
    120,
  );
  const playerTextKey = cleanRuntimeDirectorText(
    reqBody?.playerText,
    1200,
  ).toLowerCase();
  const anchor =
    participants.find(
      (participant: any) => participant.hotspotId === hotspotId,
    ) ||
    (selectedParticipantId
      ? participants.find(
          (participant: any) => participant.id === selectedParticipantId,
        )
      : null) ||
    participants[0] ||
    null;
  const participantMentionedByPlayer = (participant: any) => {
    const keys = [participant?.id, participant?.name, participant?.characterId]
      .map((value) => cleanRuntimeDirectorText(value, 120).toLowerCase())
      .filter(Boolean);
    const genericChineseAliases = new Set([
      "少女",
      "少年",
      "男人",
      "女人",
      "男子",
      "女子",
      "路人",
      "商人",
      "店员",
    ]);
    const aliases = keys.flatMap((key) => {
      if (!/[\u3400-\u9fff]/.test(key) || key.length < 3) return [];
      const result: string[] = [];
      const suffixLengths = key.length >= 5 ? [4, 3, 2] : [3, 2];
      for (const length of suffixLengths) {
        const alias = key.slice(-length);
        if (alias.length >= 2 && !genericChineseAliases.has(alias))
          result.push(alias);
      }
      return result;
    });
    return [...keys, ...aliases].some((key) => playerTextKey.includes(key));
  };
  const nearbyCharacter = candidateParticipants.find(
    (participant: any) =>
      participant.kind === "character" &&
      participant.id !== anchor?.id &&
      participantMentionedByPlayer(participant),
  );
  const explicitSelectedCharacter =
    selectedParticipantId && selectedParticipantId !== anchor?.id
      ? participants.find(
          (participant: any) =>
            participant.id === selectedParticipantId &&
            participant.kind === "character",
        )
      : null;
  const text = cleanRuntimeDirectorText(response?.text, 1200);
  const directionsFor = (activeId?: string, extraVisibleId?: string) => {
    const visibleParticipants = [...participants];
    [activeId, extraVisibleId].forEach((id) => {
      if (
        !id ||
        visibleParticipants.some((participant: any) => participant.id === id)
      )
        return;
      const candidate = candidateParticipants.find(
        (participant: any) => participant.id === id,
      );
      if (candidate) visibleParticipants.push(candidate);
    });
    return visibleParticipants.map((participant: any) => {
      const isActive = activeId && participant.id === activeId;
      const isExtraVisible =
        extraVisibleId && participant.id === extraVisibleId;
      const isAnchor = !activeId && anchor?.id && participant.id === anchor.id;
      return {
        participantId: participant.id,
        state: isActive
          ? "active"
          : isExtraVisible || isAnchor
            ? "dimmed"
            : "hidden",
        slot: participant.stageSlot,
        distance: "medium",
        motion: isActive ? "none" : "none",
        focus: Boolean(isActive),
      };
    });
  };

  if (!anchor || !text) {
    return [
      {
        kind: "narration",
        text: text || "这一轮互动有了结果。",
        stageDirections: directionsFor(),
      },
    ];
  }

  if (anchor.kind === "character") {
    const beats: any[] = [
      {
        kind: "speech",
        speakerId: anchor.id,
        text,
        portraitMood: response?.portraitMood || "neutral",
        stageDirections: directionsFor(anchor.id),
      },
    ];
    if (nearbyCharacter) {
      beats.push({
        kind: "speech",
        speakerId: nearbyCharacter.id,
        text: `${nearbyCharacter.name}从旁边看了看这次交互：“我也在场，所以这件事不会只影响你们两个人的记忆。”`,
        portraitMood: "neutral",
        stageDirections: directionsFor(nearbyCharacter.id, anchor.id),
      });
    }
    return beats;
  }

  const beats: any[] = [
    {
      kind: "action",
      actorId: anchor.id,
      text,
      stageDirections: directionsFor(anchor.id, explicitSelectedCharacter?.id),
    },
  ];
  if (explicitSelectedCharacter || nearbyCharacter) {
    const helper = explicitSelectedCharacter || nearbyCharacter;
    beats.push({
      kind: "speech",
      speakerId: helper.id,
      text: `${helper.name}靠近看了一眼当前变化：“先别急，这个东西本身不会说话，但它现在的状态已经变了，我们应该按这个结果继续判断。”`,
      portraitMood: "neutral",
      stageDirections: directionsFor(helper.id, anchor.id),
    });
  }
  return beats;
}

// The program has already decided that a direct money handover succeeds and
// what it changes. The model only performs the recipient's reaction, so the
// line stays in character and follows the conversation.
function buildConfirmedMoneyHandoverNote(reqBody: any, handover: any) {
  const money = (handover.worldUpdates || []).find((update: any) => update?.kind === "money");
  const amount = Number(money?.amount) || 0;
  const currencyName = cleanWorldText(money?.currencyName, 30) || "钱";
  const recipient =
    cleanWorldText(
      reqBody?.entityName || reqBody?.hotspot?.entityName || reqBody?.characterName,
      80,
    ) || "对方";
  return [
    "Confirmed handover (decided by the program, not by you):",
    `- 玩家这一轮实际把 ${amount}${currencyName} 交给了${recipient}，${recipient}已经收下。这件事已经发生，不要再判断成不成立，也不要改写成拒绝。`,
    "- 金钱扣除、关系和记忆由程序结算。worldUpdates 里不要返回 kind=\"money\" 或 kind=\"inventory\"；statusUpdates 返回空数组。",
    `- 用${recipient}自己的性格、口吻和动作回应收到这笔钱，接上之前的对话内容和玩家这句话。不要出现“交付成立”“确认条件”这类系统说法。`,
    '- outcome 用 "continue" 或 "settle"。',
  ].join("\n");
}

export async function resolveConfirmedMoneyHandoverTurn(reqBody: any, handover: any, startedAt: number) {
  const objectVisionImages = await buildInteractionObjectVisionImages(reqBody);
  const focusedEntityKind = getFocusedInteractionEntityKind(reqBody);
  const plainDialogue = isPlainDialogueTurnRequest(reqBody);
  const plainPair = plainDialogue ? buildPlainDialoguePromptPair(reqBody) : null;
  const rawResult = await callCharacterTextJsonWithImages({
    settings: reqBody.settings,
    ...(plainPair
      ? {
          systemPrompt: plainPair.systemPrompt,
          prompt: `${plainPair.userPrompt}\n\n${buildConfirmedMoneyHandoverNote(reqBody, handover)}`,
          rulebookInsertBefore: "<world>",
          temperature: 0.8,
        }
      : {
          prompt: `${buildDirectedEventTurnPrompt(reqBody)}\n\n${buildConfirmedMoneyHandoverNote(reqBody, handover)}`,
          rulebookInsertBefore: "只返回 JSON",
        }),
    images: objectVisionImages,
    promptId: getDialoguePromptIdForEntityKind(focusedEntityKind),
    label: "directed event turn resolver (confirmed money handover)",
    timeoutMs: 90000,
    stream: true,
    customAttemptLimit: 2,
    providerRetries: 0,
  });
  const source = rawResult?.result || rawResult?.turn || rawResult || {};
  const aiCharacterUpdates = (Array.isArray(source.worldUpdates) ? source.worldUpdates : [])
    .filter((update: any) => update?.kind === "character" && update?.operation === "memory");
  const result = normalizeDirectedEventTurnResult(
    {
      ...source,
      outcome: source.outcome === "settle" ? "settle" : "continue",
      statusUpdates: handover.statusUpdates,
      worldUpdates: [...handover.worldUpdates, ...aiCharacterUpdates],
      hotspotUpdates: handover.hotspotUpdates,
    },
    reqBody,
  );
  logPerf("directed-event-turn:money-handover", startedAt, {
    outcome: result.outcome,
    beats: Array.isArray(result.beats) ? result.beats.length : 0,
    worldUpdates: result.worldUpdates.length,
  });
  return result;
}

export async function resolveDirectedEventTurnText(
  reqBody: any,
  options?: {
    onStreamDelta?: (delta: string, accumulatedVisible: string) => void;
    signal?: AbortSignal;
  },
) {
  const startedAt = perfNowMs();
  // Attachments and explicit invitations need the actual character response, not a canned exchange.
  if (reqBody.scenePhotos != null || (reqBody.followContext?.explicitIntent === "invite" && isPlainDialogueTurnRequest(reqBody))) {
    return resolvePlainNativeChatTurn(reqBody, startedAt, options);
  }
  const testResponse =
    createPickupMoneyTradeE2EResponse(reqBody) ||
    createInventoryEdgeE2EResponse(reqBody);
  const moneyHandover = testResponse ? null : createDirectMoneyHandoverResponse(reqBody);
  if (moneyHandover) {
    try {
      return await resolveConfirmedMoneyHandoverTurn(reqBody, moneyHandover, startedAt);
    } catch (error) {
      console.warn("[directed-event-turn:money-handover] performed reply failed, using fixed line", error);
    }
  }
  const e2eResponse = testResponse || moneyHandover;
  if (e2eResponse) {
    const result = normalizeDirectedEventTurnResult(
      {
        outcome: "continue",
        text: e2eResponse.text,
        statusUpdates: e2eResponse.statusUpdates,
        worldUpdates: e2eResponse.worldUpdates,
        hotspotUpdates: e2eResponse.hotspotUpdates,
        portraitVariantId: e2eResponse.portraitVariantId,
        portraitMood: e2eResponse.portraitMood,
        beats: createE2ESceneEventBeats(reqBody, e2eResponse),
        settled: false,
        reason: "deterministic stage interaction e2e response",
      },
      reqBody,
    );
    logPerf("directed-event-turn:e2e", startedAt, {
      outcome: result.outcome,
      hotspotId: String(reqBody?.hotspot?.id || "").slice(0, 80),
      statusUpdates: result.statusUpdates.length,
      worldUpdates: result.worldUpdates.length,
      hotspotUpdates: Object.keys(result.hotspotUpdates || {}).length,
    });
    return result;
  }
  const focusedEntityKind = getFocusedInteractionEntityKind(reqBody);
  const plainDialogue = isPlainDialogueTurnRequest(reqBody);
  if (plainDialogue && !isImmediateChangeLikelyForDialogue(reqBody)) {
    return await resolvePlainNativeChatTurn(reqBody, startedAt, options);
  }
  const objectVisionImages = await buildInteractionObjectVisionImages(reqBody);
  const plainPair = plainDialogue ? buildPlainDialoguePromptPair(reqBody) : null;
  const rawResult = await callCharacterTextJsonWithImages({
    settings: reqBody.settings,
    ...(plainPair
      ? {
          systemPrompt: plainPair.systemPrompt,
          prompt: plainPair.userPrompt,
          rulebookInsertBefore: "<world>",
          temperature: 0.8,
        }
      : {
          prompt: buildDirectedEventTurnPrompt(reqBody),
          rulebookInsertBefore: "只返回 JSON",
        }),
    images: objectVisionImages,
    promptId: getDialoguePromptIdForEntityKind(focusedEntityKind),
    label: "directed event turn resolver",
    timeoutMs: 90000,
    stream: true,
    webSearch: false,
    customAttemptLimit: 2,
    providerRetries: 0,
  });
  const normalizedResult = normalizeDirectedEventTurnResult(rawResult, reqBody);
  const result = isPlainDialogueTurnRequest(reqBody)
    ? { ...normalizedResult, outcome: "continue" as const, settled: false }
    : normalizedResult;
  logPerf("directed-event-turn", startedAt, {
    outcome: result.outcome,
    settled: result.settled,
    statusUpdates: result.statusUpdates.length,
    worldUpdates: result.worldUpdates.length,
    visionImages: objectVisionImages.length,
  });
  return result;
}
