import assert from "node:assert/strict";
import {
  buildMultiCharacterScheduleGuidance,
  computeMidChatParticipantSync,
  parseLiveMultiSpeakerStream,
  parseLiveStreamCompletedBeats,
  reconcileLiveStreamBeatsWithFinal,
} from "../src/lib/multiCharacterDialogue";
import {
  filterPortraitVariantsForSelectedReference,
  getScenarioCharacterReferenceCalmPortrait,
  getSelectedScenarioCharacterReference,
  isStaleOrBrokenFollowPortrait,
} from "../src/lib/worldCharacters";
import { getSelectedCharacterArtReference } from "../src/lib/characterDossiers";
import {
  buildNativeChatPromptAndMessages,
  parseNativeChatTextToBeats,
} from "../server/scene/director";
import type {
  ScenarioCharacterProfile,
  SceneEventParticipant,
  SceneSnapshot,
  WorldCharacterState,
} from "../src/types/game";

// 1. Live SSE multi-speaker stream parsing (handles [角色名|表情词], short names, and mid-token trailing tags)
{
  const stream = [
    "<think>内部思考不该漏出</think>",
    "[博丽灵梦|无奈]",
    "「真是的，刚扫干净的台阶又被风吹满落叶了。」",
    "「你来得倒是巧，顺手帮我把扫帚递过来吧。」",
    "[魔理沙|得意]",
    "「哈哈，灵梦你这神社平时哪有香客，扫那么勤快干嘛！」",
    "「不过既然我跟着过来了，顺便讨杯热茶喝总行吧？」",
    "[博丽灵梦", // incomplete trailing bracket mid-stream should stay hidden
  ].join("\n");

  const groups = parseLiveMultiSpeakerStream(stream, "博丽灵梦", ["博丽灵梦", "雾雨魔理沙"]);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].speakerName, "博丽灵梦");
  assert.equal(groups[0].mood, "无奈");
  assert.equal(groups[0].lines.length, 2);
  assert.equal(groups[1].speakerName, "雾雨魔理沙");
  assert.equal(groups[1].mood, "得意");
  assert.equal(groups[1].lines.length, 2);
  assert.ok(!groups.some((g) => g.lines.some((l) => l.includes("内部思考") || l.includes("[博丽灵梦"))));
}

// 2. Mid-conversation arrival & departure participant sync (max 3, prioritizes followers, never drops anchor)
{
  const makeP = (id: string, name: string): SceneEventParticipant => ({
    id: `p_${id}`,
    kind: "character",
    characterId: id,
    name,
    stageSlot: "left",
  });
  const current = [makeP("reimu", "博丽灵梦")];
  const sync1 = computeMidChatParticipantSync({
    currentParticipants: current,
    presentCharacterIds: ["reimu", "akyuu", "kosuzu"],
    followingCharacterIds: ["marisa"],
    maxCharacters: 3,
  });
  assert.deepEqual(sync1.removedParticipantIds, []);
  // Follower marisa must be prioritized first, then akyuu fills slot 3
  assert.deepEqual(sync1.addedCharacterIds, ["marisa", "akyuu"]);

  // If akyuu leaves while marisa is following and reimu is anchor: only akyuu is removed
  const sync2 = computeMidChatParticipantSync({
    currentParticipants: [makeP("reimu", "博丽灵梦"), makeP("marisa", "雾雨魔理沙"), makeP("akyuu", "稗田阿求")],
    presentCharacterIds: ["reimu"],
    followingCharacterIds: ["marisa"],
    maxCharacters: 3,
  });
  assert.deepEqual(sync2.removedParticipantIds, ["p_akyuu"]);
  assert.deepEqual(sync2.addedCharacterIds, []);
}

// 3. Multi-character schedule, companion, and just-arrived guidance builder
{
  const scenesById: Record<string, SceneSnapshot> = {
    shrine_yard: { id: "shrine_yard", title: "博丽神社前庭" } as SceneSnapshot,
  };
  const worldCharacters: Record<string, WorldCharacterState> = {
    reimu: {
      id: "reimu",
      name: "博丽灵梦",
      currentSceneId: "shrine_yard",
      homeSceneId: "shrine_yard",
      routineProfile: {
        companionCharacterIds: ["marisa"],
        rules: [
          {
            id: "reimu_sweep",
            kind: "job",
            startMinute: 7 * 60,
            endMinute: 11 * 60,
            sceneId: "shrine_yard",
            locationName: "博丽神社前庭",
            activity: "清扫前庭落叶与整理赛钱箱",
          },
        ],
      },
    } as WorldCharacterState,
    marisa: {
      id: "marisa",
      name: "雾雨魔理沙",
      currentSceneId: "shrine_yard",
      companion: true,
      mobilityMode: "following",
      routineProfile: {
        companionCharacterIds: ["reimu"],
      },
    } as WorldCharacterState,
    kosuzu: {
      id: "kosuzu",
      name: "本居小铃",
      currentSceneId: "shrine_yard",
    } as WorldCharacterState,
  };
  const participants: SceneEventParticipant[] = [
    { id: "p_reimu", kind: "character", characterId: "reimu", name: "博丽灵梦", stageSlot: "left" },
    { id: "p_marisa", kind: "character", characterId: "marisa", name: "雾雨魔理沙", stageSlot: "right" },
    { id: "p_kosuzu", kind: "character", characterId: "kosuzu", name: "本居小铃", stageSlot: "center" },
  ];

  const guidance = buildMultiCharacterScheduleGuidance({
    participants,
    primaryCharacterId: "reimu",
    worldCharacters,
    totalMinutes: 9 * 60 + 30,
    sceneMapEdges: [],
    scenesById,
    justArrivedCharacterIds: ["kosuzu"],
  });
  assert.match(guidance, /清扫前庭落叶/);
  assert.match(guidance, /同行带来的人：来访者刚刚带着「雾雨魔理沙」/);
  assert.match(guidance, /刚刚来到此地：本居小铃/);
  assert.match(guidance, /彼此熟识/);
}

// 4. Native multi-character prompt & beat parser end-to-end (explicit companion-brought fact + era micro-actions)
{
  const reqBody = {
    scenarioTitle: "幻想乡·晴日物语",
    currentScene: { title: "博丽神社前庭" },
    worldState: { runtime: { totalMinutes: 10 * 60 + 15 } },
    selectedSceneEventParticipantId: "p_reimu",
    scheduleGuidance: "同行带来的人：来访者刚刚带着「雾雨魔理沙」一同来到此处。角色熟识：博丽灵梦与雾雨魔理沙彼此熟识。",
    sceneEventParticipants: [
      {
        id: "p_reimu",
        kind: "character",
        characterId: "reimu",
        name: "博丽灵梦",
        stageSlot: "left",
        portraitOptions: [
          { id: "r_calm", label: "平静", mood: "平静" },
          { id: "r_sigh", label: "无奈", mood: "无奈" },
        ],
      },
      {
        id: "p_marisa",
        kind: "character",
        characterId: "marisa",
        name: "雾雨魔理沙",
        stageSlot: "right",
        portraitOptions: [
          { id: "m_grin", label: "得意", mood: "得意" },
          { id: "m_smile", label: "微笑", mood: "微笑" },
        ],
      },
    ],
    worldCharacters: {
      reimu: { id: "reimu", name: "博丽灵梦", characterSetting: "博丽神社的巫女，直率怕麻烦。" },
      marisa: { id: "marisa", name: "雾雨魔理沙", companion: true, characterSetting: "爽朗爱凑热闹的魔法使。" },
    },
    playerText: "你看看我带谁来了",
  };

  const built = buildNativeChatPromptAndMessages(reqBody);
  assert.match(built.systemPrompt, /同场多人日常对话/);
  assert.match(built.systemPrompt, /不是透明背景板/);
  assert.match(built.systemPrompt, /雾雨魔理沙/);
  assert.match(built.systemPrompt, /同行带来的人 · 全场一眼可见/);
  assert.match(built.systemPrompt, /看看我带谁来了/);
  assert.match(built.systemPrompt, /来访者刚刚一路带到这里来的同行同伴/);
  assert.match(built.systemPrompt, /\[角色名\|表情词\]/);

  const parsed = parseNativeChatTextToBeats(
    [
      "灵梦斜着眼把你和旁边的魔理沙来回扫了一遍。",
      "[博丽灵梦|无奈]",
      "「怎么又是顺路，顺路到我这儿来白喝茶的吧？」",
      "魔理沙笑嘻嘻地往你肩上一靠。",
      "[魔理沙|得意]",
      "「别这么小气嘛灵梦，好不容易大晴天大家一起聚聚！」",
      "[博丽灵梦|平静]",
      "「行了行了，走廊边自己找地方坐，我去烧壶水。」",
    ].join("\n"),
    reqBody,
    built.stageParticipants,
    built.selectedStageParticipant,
  );

  assert.equal(parsed.beats.length, 5);
  assert.equal(parsed.beats[0].kind, "action");
  assert.equal(parsed.beats[0].actorId, "p_reimu");
  assert.equal(parsed.beats[1].speakerId, "p_reimu");
  assert.equal(parsed.beats[1].portraitVariantId, "r_sigh");
  // Multi-character micro-action starting with short name "魔理沙" switches attribution cleanly
  assert.equal(parsed.beats[2].kind, "action");
  assert.equal(parsed.beats[2].actorId, "p_marisa");
  assert.equal(parsed.beats[3].speakerId, "p_marisa");
  assert.equal(parsed.beats[3].portraitVariantId, "m_grin");
  assert.equal(parsed.beats[4].speakerId, "p_reimu");
  // Non-speaking co-speaker stays "dimmed" (visible on stage), never "hidden"!
  const marisaDirOnBeat1 = parsed.beats[1].stageDirections.find((d: any) => d.participantId === "p_marisa");
  const reimuDirOnBeat3 = parsed.beats[3].stageDirections.find((d: any) => d.participantId === "p_reimu");
  assert.equal(marisaDirOnBeat1?.state, "dimmed");
  assert.equal(reimuDirOnBeat3?.state, "dimmed");
}

// 5. Selected-reference portrait selection never leaks unselected broken referenceImages[0]
{
  const profile: ScenarioCharacterProfile = {
    id: "marisa_prof",
    name: "雾雨魔理沙",
    referenceImages: [
      {
        id: "ref_broken_two992",
        image: "/generated-images/broken.png",
        cutoutImage: "/generated-images/broken_cutout.png",
        cutoutMeta: { subjectCoverage: 0.0559, cleanup: { keptArea: 351674, removedArea: 391147, components: 3360 } },
      },
      {
        id: "ref_good_4ytfga",
        image: "/generated-images/good.png",
        cutoutImage: "/generated-images/good_cutout.png",
        cutoutMeta: { subjectCoverage: 0.36, cleanup: { keptArea: 2200000, removedArea: 500, components: 12 } },
      },
    ],
    artProfile: {
      selectedReferenceId: "ref_good_4ytfga",
      confirmedReference: { id: "ref_good_4ytfga", image: "/generated-images/good.png" },
      references: [],
    },
    portraitVariants: [
      {
        id: "portrait_reference_ref_broken_two992_calm",
        label: "平静",
        mood: "平静",
        image: "/generated-images/broken.png",
        cutoutImage: "/generated-images/broken_cutout.png",
        sourceReferenceImageId: "ref_broken_two992",
      },
      {
        id: "portrait_good_happy",
        label: "开心",
        mood: "开心",
        image: "/generated-images/good_happy.png",
        cutoutImage: "/generated-images/good_happy_cutout.png",
        sourceReferenceImageId: "ref_good_4ytfga",
      },
    ],
  } as ScenarioCharacterProfile;

  const selectedRef = getSelectedScenarioCharacterReference(profile);
  assert.equal(selectedRef?.id, "ref_good_4ytfga");
  assert.equal(selectedRef?.cutoutImage, "/generated-images/good_cutout.png");

  const calm = getScenarioCharacterReferenceCalmPortrait(profile);
  assert.equal(calm?.sourceReferenceImageId, "ref_good_4ytfga");
  assert.equal(calm?.cutoutImage, "/generated-images/good_cutout.png");

  const scopedVariants = filterPortraitVariantsForSelectedReference(
    profile.portraitVariants,
    selectedRef?.id,
  );
  assert.equal(scopedVariants.length, 1);
  assert.equal(scopedVariants[0].id, "portrait_good_happy");

  // Even if a legacy localStorage save corrupted character.artProfile.selectedReferenceId to ref_broken_two992,
  // both getSelectedScenarioCharacterReference and getSelectedCharacterArtReference self-heal to ref_good_4ytfga!
  const staleSavedChar = {
    id: "marisa_wc",
    name: "雾雨魔理沙",
    artProfile: {
      selectedReferenceId: "ref_broken_two992",
      references: [
        {
          id: "ref_broken_two992",
          image: "/generated-images/broken.png",
          cutoutImage: "/generated-images/broken_cutout.png",
          cutoutMeta: { subjectCoverage: 0.0559, cleanup: { keptArea: 351674, removedArea: 391147, components: 3360 } },
        },
        {
          id: "ref_good_4ytfga",
          image: "/generated-images/good.png",
          cutoutImage: "/generated-images/good_cutout.png",
          cutoutMeta: { subjectCoverage: 0.36, cleanup: { keptArea: 2200000, removedArea: 500, components: 12 } },
        },
      ],
    },
  } as unknown as WorldCharacterState;
  assert.equal(getSelectedScenarioCharacterReference(profile, staleSavedChar)?.id, "ref_good_4ytfga");
  assert.equal(getSelectedCharacterArtReference(staleSavedChar)?.id, "ref_good_4ytfga");

  // Even when a legacy localStorage copy stripped `cutoutMeta` from `character.artProfile.references[0]`
  // and left `confirmedReference` pointing to the broken ref, cross-checking profile's `cutoutMeta`
  // still bypasses the broken cutout and returns `ref_good_4ytfga`!
  const strippedLegacyChar = {
    id: "marisa_wc_stripped",
    name: "雾雨魔理沙",
    activePortraitVariantId: "portrait_reference_ref_good_4ytfga_calm",
    artProfile: {
      selectedReferenceId: "ref_broken_two992",
      confirmedReference: { id: "ref_broken_two992", image: "/generated-images/broken.png" },
      references: [
        {
          id: "ref_broken_two992",
          image: "/generated-images/broken.png",
          cutoutImage: "/generated-images/broken_cutout.png",
        },
        {
          id: "ref_good_4ytfga",
          image: "/generated-images/good.png",
          cutoutImage: "/generated-images/good_cutout.png",
        },
      ],
    },
  } as unknown as WorldCharacterState;
  assert.equal(getSelectedScenarioCharacterReference(profile, strippedLegacyChar)?.id, "ref_good_4ytfga");

  // Poisoned followPortrait created by legacy QuickCharacterCreatorDrawer reuse
  // (pairs broken referenceImages[0] URL with healthy selectedReferenceId) must be rejected!
  assert.equal(
    isStaleOrBrokenFollowPortrait(
      { src: "/generated-images/broken_cutout.png", portraitId: "ref_good_4ytfga", label: "雾雨魔理沙" },
      profile,
      strippedLegacyChar,
    ),
    true,
  );
  assert.equal(
    isStaleOrBrokenFollowPortrait(
      { src: "/generated-images/good_cutout.png", portraitId: "ref_good_4ytfga", label: "雾雨魔理沙" },
      profile,
      strippedLegacyChar,
    ),
    false,
  );
}

// 6. Option A incremental live-stream beat queueing & trailing mood tag stripping (zero raw wall, portrait diff per beat)
{
  const participants: SceneEventParticipant[] = [
    {
      id: "p_reimu",
      kind: "character",
      characterId: "reimu",
      name: "博丽灵梦",
      stageSlot: "left",
      portraitOptions: [
        { id: "r_calm", label: "平静", mood: "平静" },
        { id: "r_happy", label: "开心", mood: "开心" },
        { id: "r_angry", label: "生气", mood: "生气" },
        { id: "r_sigh", label: "无奈", mood: "无奈" },
      ],
    },
    {
      id: "p_marisa",
      kind: "character",
      characterId: "marisa",
      name: "雾雨魔理沙",
      stageSlot: "right",
      portraitOptions: [
        { id: "m_grin", label: "得意", mood: "得意" },
        { id: "m_surprised", label: "惊讶", mood: "惊讶" },
      ],
    },
  ];

  // Mid-stream chunk: 2 completed lines + 1 incomplete trailing line (no newline yet)
  const chunk1 = [
    "[博丽灵梦|开心]",
    "灵梦笑着把茶杯往桌沿推了推。",
    "「今天倒稀奇，你居然没先问茶钱。」",
    "[魔理沙|得意] 「哈哈，我顺路", // incomplete trailing line must be withheld!
  ].join("\n");

  const live1 = parseLiveStreamCompletedBeats({
    rawText: chunk1,
    participants,
    defaultParticipantId: "p_reimu",
    turnIdPrefix: "turn_test_1",
  });
  assert.equal(live1.beats.length, 2);
  assert.equal(live1.beats[0].id, "turn_test_1_b_0");
  assert.equal(live1.beats[0].kind, "action");
  assert.equal(live1.beats[0].portraitVariantId, "r_happy");
  assert.equal(live1.beats[0].preRevealed, false);
  assert.equal(live1.beats[1].id, "turn_test_1_b_1");
  assert.equal(live1.beats[1].kind, "speech");
  assert.equal(live1.beats[1].speakerId, "p_reimu");
  assert.equal(live1.beats[1].portraitVariantId, "r_happy");
  assert.equal(live1.beats[1].stageDirections?.find((d) => d.participantId === "p_reimu")?.state, "active");
  assert.equal(live1.beats[1].stageDirections?.find((d) => d.participantId === "p_marisa")?.state, "dimmed");

  // Later chunk: Marisa completes line + Reimu shifts mood via trailing (愤怒) and [无奈] + hidden [[MOVE:...]] stripped
  const chunk2 = [
    "[博丽灵梦|开心]",
    "灵梦笑着把茶杯往桌沿推了推。",
    "「今天倒稀奇，你居然没先问茶钱。」",
    "[魔理沙|得意]",
    "「哈哈，我顺路过来蹭杯茶喝！」",
    "博丽灵梦：「少打我茶叶的主意！」（愤怒）",
    "「算了，去走廊边坐着吧。」[无奈]",
    "[[CHOICES:去走廊喝茶|先逛逛院子]]",
    "<summary>灵梦与魔理沙在神社前庭斗嘴</summary>",
    "",
  ].join("\n");

  const live2 = parseLiveStreamCompletedBeats({
    rawText: chunk2,
    participants,
    defaultParticipantId: "p_reimu",
    turnIdPrefix: "turn_test_1",
  });
  assert.equal(live2.beats.length, 5);
  // First 2 beat IDs stay identical so active beat never resets/flickers
  assert.equal(live2.beats[0].id, "turn_test_1_b_0");
  assert.equal(live2.beats[1].id, "turn_test_1_b_1");
  assert.equal(live2.beats[2].speakerId, "p_marisa");
  assert.equal(live2.beats[2].portraitVariantId, "m_grin");
  assert.equal(live2.beats[2].stageDirections?.find((d) => d.participantId === "p_marisa")?.state, "active");
  assert.equal(live2.beats[2].stageDirections?.find((d) => d.participantId === "p_reimu")?.state, "dimmed");
  // Trailing （愤怒） maps to canonical 生气 -> r_angry and is completely stripped from text!
  assert.equal(live2.beats[3].speakerId, "p_reimu");
  assert.equal(live2.beats[3].portraitVariantId, "r_angry");
  assert.equal(live2.beats[3].text, "少打我茶叶的主意！");
  // Trailing [无奈] maps to r_sigh and is completely stripped from text!
  assert.equal(live2.beats[4].portraitVariantId, "r_sigh");
  assert.equal(live2.beats[4].text, "算了，去走廊边坐着吧。");
  assert.ok(!live2.beats.some((b) => b.text.includes("[[") || b.text.includes("<summary") || b.text.includes("愤怒") || b.text.includes("无奈")));

  // Server parser handles trailing [无奈] and （愤怒） identically
  const serverParsed = parseNativeChatTextToBeats(
    chunk2,
    { sceneEventParticipants: participants, selectedSceneEventParticipantId: "p_reimu" },
    participants as any,
    participants[0] as any,
  );
  assert.equal(serverParsed.beats.length, 5);
  assert.equal(serverParsed.beats[3].portraitVariantId, "r_angry");
  assert.equal(serverParsed.beats[3].text, "少打我茶叶的主意！");
  assert.equal(serverParsed.beats[4].portraitVariantId, "r_sigh");
  assert.equal(serverParsed.beats[4].text, "算了，去走廊边坐着吧。");
}

// 7. Reconciling live-stream beats with authoritative server beats (zero replay, zero flicker, respects revealAll)
{
  const finalAiBeats = [
    { id: "srv_0", kind: "action" as const, text: "第一拍动作", portraitVariantId: "r_happy", preRevealed: false },
    { id: "srv_1", kind: "speech" as const, text: "第二拍正在打字的台词", portraitVariantId: "r_happy", preRevealed: false },
    { id: "srv_2", kind: "speech" as const, text: "第三拍切愤怒表情", portraitVariantId: "r_angry", preRevealed: false },
    { id: "srv_3", kind: "narration" as const, text: "系统提示", preRevealed: true },
  ];

  // Case A: Player is midway through beat 1 (global index 3, baseBeatOffset 2)
  const recA = reconcileLiveStreamBeatsWithFinal({
    baseBeatOffset: 2,
    liveBeatIds: ["live_0", "live_1", "live_2"],
    finalAiBeats,
    currentBeatIndex: 3,
    revealedTextLength: 5,
    revealAllRequested: false,
  });
  assert.equal(recA.nextBeatIndex, 3);
  assert.equal(recA.nextRevealedLength, null);
  assert.equal(recA.committedBeats[0].id, "live_0");
  assert.equal(recA.committedBeats[0].preRevealed, true); // already finished, never replays
  assert.equal(recA.committedBeats[1].id, "live_1");
  assert.equal(recA.committedBeats[1].preRevealed, false); // keeps typing from char 5 without resetting
  assert.equal(recA.committedBeats[2].preRevealed, false); // upcoming beat plays with portrait diff

  // Case B: No live beats mounted yet (e.g. non-streaming / fast 1-line) -> starts at Beat 1, NEVER jumps to end!
  const recB = reconcileLiveStreamBeatsWithFinal({
    baseBeatOffset: 2,
    liveBeatIds: [],
    finalAiBeats,
    currentBeatIndex: 1,
    revealedTextLength: 0,
    revealAllRequested: false,
  });
  assert.equal(recB.nextBeatIndex, 2);
  assert.equal(recB.nextRevealedLength, 0);
  assert.equal(recB.committedBeats[0].preRevealed, false);

  // Case C: Player clicked 全部展开 -> jumps straight to last beat with all beats preRevealed
  const recC = reconcileLiveStreamBeatsWithFinal({
    baseBeatOffset: 2,
    liveBeatIds: ["live_0", "live_1"],
    finalAiBeats,
    currentBeatIndex: 3,
    revealedTextLength: 5,
    revealAllRequested: true,
  });
  assert.equal(recC.nextBeatIndex, 5);
  assert.equal(recC.nextRevealedLength, finalAiBeats[3].text.length);
  assert.ok(recC.committedBeats.every((b) => b.preRevealed === true));
}

// 8. 1+1 Dual-portrait routing: unmatched V6 mood returns to base portrait, `[情绪|姿态]` selects pose + V6 mood
{
  const dualParticipants: SceneEventParticipant[] = [
    {
      id: "p_reimu_dual",
      kind: "character",
      name: "博丽灵梦",
      characterId: "reimu",
      portraitOptions: [
        { id: "portrait_reference_ref1_calm", label: "平静", mood: "平静", image: "/base.png" },
        { id: "v_akimbo", label: "叉腰", mood: "生气", image: "/akimbo.png" },
      ],
    },
  ];
  const rawDual = [
    "[生气] 别踩散刚扫好的落叶！",
    "[开心] 算了，带了点心就进来坐吧。",
    "[嫌弃|叉腰] 下次别再空手蹭茶了。",
    "[博丽灵梦|害羞|常规] ……谢、谢谢啦。",
  ].join("\n") + "\n";

  const clientParsed = parseLiveStreamCompletedBeats({
    rawText: rawDual,
    participants: dualParticipants,
    defaultParticipantId: "p_reimu_dual",
    turnIdPrefix: "dual_live",
  });
  assert.equal(clientParsed.beats.length, 4);
  assert.equal(clientParsed.beats[0].portraitVariantId, "v_akimbo");
  assert.equal(clientParsed.beats[0].portraitMood, "生气");
  // Unmatched V6 mood `开心` must explicitly return to base portrait instead of staying stuck on `v_akimbo`!
  assert.equal(clientParsed.beats[1].portraitVariantId, "portrait_reference_ref1_calm");
  assert.equal(clientParsed.beats[1].portraitMood, "开心");
  // Explicit `[嫌弃|叉腰]` selects `v_akimbo` while preserving `嫌弃` for V6 THA3 facial expression!
  assert.equal(clientParsed.beats[2].portraitVariantId, "v_akimbo");
  assert.equal(clientParsed.beats[2].portraitMood, "嫌弃");
  // 3-part `[博丽灵梦|害羞|常规]` explicitly returns to base portrait with `害羞`!
  assert.equal(clientParsed.beats[3].portraitVariantId, "portrait_reference_ref1_calm");
  assert.equal(clientParsed.beats[3].portraitMood, "害羞");

  const serverDual = parseNativeChatTextToBeats(
    rawDual,
    { sceneEventParticipants: dualParticipants, selectedSceneEventParticipantId: "p_reimu_dual" },
    dualParticipants as any,
    dualParticipants[0] as any,
  );
  assert.equal(serverDual.beats.length, 4);
  assert.equal(serverDual.beats[0].portraitVariantId, "v_akimbo");
  assert.equal(serverDual.beats[1].portraitVariantId, "portrait_reference_ref1_calm");
  assert.equal(serverDual.beats[1].portraitMood, "开心");
  assert.equal(serverDual.beats[2].portraitVariantId, "v_akimbo");
  assert.equal(serverDual.beats[2].portraitMood, "嫌弃");
  assert.equal(serverDual.beats[3].portraitVariantId, "portrait_reference_ref1_calm");
  assert.equal(serverDual.beats[3].portraitMood, "害羞");
}

// 9. Unquoted prop/body-part & subjectless stage directions parse as action (never wrapped into speech) on both server & live stream
{
  const kokoroParticipants: SceneEventParticipant[] = [
    { id: "p_kokoro", kind: "character", characterId: "kokoro", name: "秦心", stageSlot: "left" },
    { id: "p_aya", kind: "character", characterId: "aya", name: "射命丸文", stageSlot: "right" },
  ];
  const sampleText = [
    "[秦心|平静]",
    "「没有沾东西。」",
    "[秦心|惊讶]",
    "身侧的狐面随着她的动作轻轻晃了一下，发出细微的木头磕碰声。",
    "「不过大半夜摸进天狗之里，运气倒是出奇地好。」",
    "[射命丸文|开心]",
    "手里的笔在指间转了个圈，笑眯眯地把小本子合上一半。",
    "顿了顿，视线转向你，语气依然没什么起伏。",
    "「这标题我先记下了。」",
  ].join("\n") + "\n";

  const serverParsed = parseNativeChatTextToBeats(
    sampleText,
    { sceneEventParticipants: kokoroParticipants, selectedSceneEventParticipantId: "p_kokoro" },
    kokoroParticipants as any,
    kokoroParticipants[0] as any,
  );
  assert.equal(serverParsed.beats.length, 6);
  assert.equal(serverParsed.beats[0].kind, "speech");
  assert.equal(serverParsed.beats[1].kind, "action");
  assert.ok(!serverParsed.beats[1].text.startsWith("「"));
  assert.equal(serverParsed.beats[2].kind, "speech");
  assert.equal(serverParsed.beats[3].kind, "action");
  assert.equal(serverParsed.beats[4].kind, "action");
  assert.equal(serverParsed.beats[5].kind, "speech");

  const streamParsed = parseLiveStreamCompletedBeats({
    rawText: sampleText,
    participants: kokoroParticipants,
    defaultParticipantId: "p_kokoro",
    turnIdPrefix: "action_fix",
  });
  assert.deepEqual(
    streamParsed.beats.map((b) => b.kind),
    ["speech", "action", "speech", "action", "action", "speech"],
  );

  // Genuine unquoted spoken line without stage-direction cues must stay speech
  const plainUnquoted = "[秦心|平静]\n没有沾脏东西。\n";
  const unquotedServer = parseNativeChatTextToBeats(
    plainUnquoted,
    { sceneEventParticipants: kokoroParticipants, selectedSceneEventParticipantId: "p_kokoro" },
    kokoroParticipants as any,
    kokoroParticipants[0] as any,
  );
  assert.equal(unquotedServer.beats.length, 1);
  assert.equal(unquotedServer.beats[0].kind, "speech");
}

console.log("multi-character-dialogue-test: ALL PASSED (9/9)");
