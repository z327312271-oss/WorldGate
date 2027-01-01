import { appendWorldRumor, normalizeWorldRumors } from "../src/lib/worldState";
import { storyWorldBrief } from "../shared/publicWorldBackground";
import { GROUP_ADDRESSEE_ID } from "../shared/dialogueLength";
import assert from "node:assert/strict";
import {
  AWAKE_DURATION_MINUTES,
  DEFAULT_DAILY_MAP_EVENT_COUNT,
  NARRATOR_PRESETS, applyStoryPreferences, eventForSpeakers,
  buildActiveDailyEventStageBlock,
  buildLivingSettingPromptLines,
  computeCharacterAwakeOverlap,
  computeNextAutoSleepMinutes,
  computeSleepSettlementAdvance,
  createInitialDailyChronicleState,
  formatAwakeWindowLabel,
  formatSleepWindowLabel,
  normalizeDailyChronicleState,
  normalizeDailyMapEventCount,
  type DailyWorldEvent,
} from "../shared/dailyChronicle";
import {
  advanceDoorstepChase,
  applyDailyEvolutionsToCharacters,
  buildDailyMapLiveEvents,
  buildNightlyStoryContext,
  parseDailyEventOpeningToBeats,
  nightlyReplyText,
  recordDailyDialogueTurn,
  stampPlannedDailyEventTimings,
} from "../src/lib/dailyChronicleRuntime";
import {
  buildSettleDayPrompts,
  buildPlanDayPrompts,
  formatChronicleStreamPreview,
  parsePlannedDailyEvents,
  nightlySettlementError,
  parseSettledDayOutput,
} from "../server/scene/dailyChronicle";
import type { SceneMapEdge, SceneSnapshot, WorldCharacterState } from "../src/types/game";

function makeScene(id: string, title: string): SceneSnapshot {
  return {
    id,
    title,
    locationKey: title,
    narrativeText: `${title}的日常景色`,
    segments: [],
    hotspots: [],
    objects: [],
    imageVariants: [{ id: `img_${id}`, url: `/img/${id}.jpg`, label: title, createdAt: 1 }],
    activeImageId: `img_${id}`,
    createdAt: 1,
  } as unknown as SceneSnapshot;
}

function makeChar(
  id: string,
  name: string,
  homeSceneId: string,
  extra?: Partial<WorldCharacterState>,
): WorldCharacterState {
  return {
    id,
    name,
    homeSceneId,
    currentSceneId: homeSceneId,
    presence: "present",
    mobilityMode: "mobile",
    autoMove: true,
    updatedAt: 1,
    ...extra,
  } as WorldCharacterState;
}

async function runTests() {
  let passed = 0;
  const check = (name: string, fn: () => void) => {
    fn();
    passed += 1;
    console.log(`PASS [${passed}] ${name}`);
  };

  check("1. 8-hour sleep schedule & 16-hour awake window math (daytime + nocturnal wrap-around)", () => {
    assert.equal(formatSleepWindowLabel(23), "23:00–07:00");
    assert.equal(formatAwakeWindowLabel(23), "07:00–23:00");
    assert.equal(formatSleepWindowLabel(8), "08:00–16:00");
    assert.equal(formatAwakeWindowLabel(8), "16:00–次日 08:00");

    // Daytime player starting at 08:00 (480) sleeps at 23:00 (1380)
    const nextSleepDay = computeNextAutoSleepMinutes(8 * 60, 23);
    assert.equal(nextSleepDay, 23 * 60);

    // Reaching 23:00 and sleeping 8h wakes at Day 2 07:00 (1440 + 420 = 1860), next sleep = 1860 + 960 = Day 2 23:00
    const advDay = computeSleepSettlementAdvance(23 * 60, 23);
    assert.equal(advDay.deltaMinutes, 8 * 60);
    assert.equal(advDay.wakeTotalMinutes, 1440 + 7 * 60);
    assert.equal(advDay.nextAutoSleepAtMinutes, advDay.wakeTotalMinutes + AWAKE_DURATION_MINUTES);

    // Switching to nocturnal 08:00–16:00 from 23:00 wakes at Day 2 16:00, next auto-sleep at Day 3 08:00
    const advNight = computeSleepSettlementAdvance(23 * 60, 8);
    assert.equal(advNight.wakeHour, 16);
    assert.equal(advNight.wakeTotalMinutes % 1440, 16 * 60);
    assert.equal(advNight.nextAutoSleepAtMinutes % 1440, 8 * 60);
    assert.equal(advNight.nextAutoSleepAtMinutes - advNight.wakeTotalMinutes, 16 * 60);
  });

  check("2. Routine × awake-window overlap protects sunlight-averse nocturnal characters (Remilia case)", () => {
    // Player sleeps 19:00–03:00 (awake purely 03:00–19:00 daytime/dawn)
    const dayStart = 3 * 60;
    const dayEnd = 19 * 60;
    const remilia = computeCharacterAwakeOverlap(
      {
        id: "remilia",
        name: "蕾米莉亚",
        activeStartMinute: 20 * 60,
        activeEndMinute: 4 * 60,
        settingText: "红魔馆的吸血鬼大小姐，怕阳光，只在夜里出门活动。",
      },
      dayStart,
      dayEnd,
    );
    assert.equal(remilia.sunlightRestricted, true);
    assert.equal(remilia.canDoorstepVisit, false, "Vampire must NOT chase outdoors during daytime-only overlap");
    assert.equal(remilia.activeDuringPlayerSleep, true, "Active while daytime player sleeps -> storybook night teaser");

    // Player switches to nocturnal schedule (sleeps 08:00–16:00, awake 16:00–next 08:00)
    const remiliaNight = computeCharacterAwakeOverlap(
      {
        id: "remilia",
        name: "蕾米莉亚",
        activeStartMinute: 20 * 60,
        activeEndMinute: 4 * 60,
        settingText: "红魔馆的吸血鬼大小姐，怕阳光，只在夜里出门活动。",
      },
      16 * 60,
      16 * 60 + 16 * 60,
    );
    assert.equal(remiliaNight.canDoorstepVisit, true, "Nocturnal player DOES overlap with Remilia at night");
    assert.ok(remiliaNight.overlapMinutes >= 480);
  });

  check("3. Server parser enforces cast whitelist & blocks ineligible doorstep character", () => {
    const raw = `
<think>思考一下今天排什么戏</think>
<event>
<delivery>doorstep</delivery>
<title>正午的邀约</title>
<place>红魔馆大厅</place>
<actors>蕾米莉亚、不存在的路人</actors>
<teaser>红魔馆那边传出了风声。</teaser>
<premise>蕾米莉亚在屋里盘算晚宴。</premise>
<opening>
蕾米莉亚摇着茶杯。
「来得正好。」
</opening>
</event>
<event>
<delivery>map</delivery>
<title>合不上的旧书</title>
<place>铃奈庵</place>
<actors>本居小铃</actors>
<teaser>铃奈庵柜台后传出纸页翻飞的响动。</teaser>
<premise>小铃好奇翻开一本奇怪古籍，压不住书页。</premise>
<opening>
本居小铃双手死死按着一本发抖的线装书。
「呜哇——别往那边看，快帮我把镇纸递过来！」
</opening>
</event>`;

    const chars = [
      { id: "remilia", name: "蕾米莉亚", homeSceneId: "sdm", canDoorstepVisit: false, canAppearInMapEvent: true },
      { id: "kosuzu", name: "本居小铃", homeSceneId: "suzunaan", canDoorstepVisit: true, canAppearInMapEvent: true },
    ];
    const scenes = [
      { id: "sdm", title: "红魔馆大厅" },
      { id: "suzunaan", title: "铃奈庵" },
    ];
    const events = parsePlannedDailyEvents(raw, 1, chars, scenes);
    assert.equal(events.length, 2);
    // Remilia had canDoorstepVisit: false -> downgraded to map!
    assert.equal(events[0].delivery, "map");
    assert.deepEqual(events[0].actorNames, ["蕾米莉亚"], "Hallucinated actor must be stripped");
    assert.equal(events[1].delivery, "map");
    assert.equal(events[1].sceneId, "suzunaan");
  });

  check("4. Real map-chase doorstep engine walks edges & guarantees half-day catch-up", () => {
    const scenesById: Record<string, SceneSnapshot> = {
      s1: makeScene("s1", "博丽神社"),
      s2: makeScene("s2", "神社参道"),
      s3: makeScene("s3", "村中街道"),
      s4: makeScene("s4", "人间之里广场"),
      s5: makeScene("s5", "铃奈庵"),
      s6: makeScene("s6", "巫女卧室"),
    };
    const edges: SceneMapEdge[] = [
      { id: "e1", fromSceneId: "s1", toSceneId: "s2", createdAt: 1 },
      { id: "e2", fromSceneId: "s2", toSceneId: "s3", createdAt: 1 },
      { id: "e3", fromSceneId: "s3", toSceneId: "s4", createdAt: 1 },
      { id: "e4", fromSceneId: "s4", toSceneId: "s5", createdAt: 1 },
      { id: "e5", fromSceneId: "s1", toSceneId: "s6", createdAt: 1 },
    ];
    let chars: Record<string, WorldCharacterState> = {
      marisa: makeChar("marisa", "雾雨魔理沙", "s1", { currentSceneId: "s1" }),
    };
    const baseDc = createInitialDailyChronicleState(8 * 60, 23);
    const doorstepEvent: DailyWorldEvent = {
      id: "ev_door_1",
      dayNumber: 1,
      delivery: "doorstep",
      title: "借个胆子",
      sceneId: "s1",
      locationName: "博丽神社",
      actorIds: ["marisa"],
      actorNames: ["雾雨魔理沙"],
      teaser: "魔理沙四处找你",
      premise: "魔理沙想拉你去偷看神社后院",
      openingProse: "魔理沙一把拍上你肩膀。\n「可算找着你了！」",
      status: "scheduled",
      chaserCharacterId: "marisa",
      chaserCharacterName: "雾雨魔理沙",
      transcript: [],
    };
    const overlaps = {
      marisa: computeCharacterAwakeOverlap(
        { id: "marisa", name: "雾雨魔理沙", activeStartMinute: 6 * 60, activeEndMinute: 23 * 60 },
        8 * 60,
        23 * 60,
      ),
    };
    let dc = {
      ...baseDc,
      todayEvents: stampPlannedDailyEventTimings({
        events: [doorstepEvent],
        overlaps,
        dayStartMinutes: 8 * 60,
        nextAutoSleepAtMinutes: 23 * 60,
      }),
    };

    // At 08:15 (after chaseStart 08:10), Marisa walks 1 hop from s1 -> s2 toward player at s5
    const step1 = advanceDoorstepChase({
      dailyChronicle: dc,
      worldCharacters: chars,
      scenesById,
      sceneMapEdges: edges,
      playerSceneId: "s5",
      currentTotalMinutes: 8 * 60 + 15,
    });
    dc = step1.dailyChronicle;
    chars = step1.worldCharacters;
    assert.equal(step1.caughtEvent, null);
    assert.equal(chars.marisa.currentSceneId, "s2", "Should walk 1 real hop s1 -> s2");
    assert.equal(dc.todayEvents[0].status, "chasing");

    // If player hides in private bedroom s6, Marisa does not barge into private bedroom
    const stepPrivate = advanceDoorstepChase({
      dailyChronicle: dc,
      worldCharacters: chars,
      scenesById,
      sceneMapEdges: edges,
      playerSceneId: "s6",
      currentTotalMinutes: 14 * 60 + 30,
    });
    assert.equal(stepPrivate.caughtEvent, null, "Must respect private bedroom");

    // At half-day guarantee (08:10 + 6h = 14:10 -> test at 14:20) in walkable scene s5 -> guaranteed catch!
    const stepCatch = advanceDoorstepChase({
      dailyChronicle: dc,
      worldCharacters: chars,
      scenesById,
      sceneMapEdges: edges,
      playerSceneId: "s5",
      currentTotalMinutes: 14 * 60 + 20,
    });
    assert.ok(stepCatch.caughtEvent, "Must guarantee catch-up within half a day");
    assert.equal(stepCatch.worldCharacters.marisa.currentSceneId, "s5");
    assert.equal(stepCatch.caughtEvent?.status, "active");
  });

  check("5. Independent map event persists transcript when leaving to fetch backup + live map badges", () => {
    const scenesById: Record<string, SceneSnapshot> = {
      suzunaan: makeScene("suzunaan", "铃奈庵"),
    };
    const dc0 = createInitialDailyChronicleState(9 * 60, 23);
    const mapEv: DailyWorldEvent = {
      id: "ev_map_1",
      dayNumber: 1,
      delivery: "map",
      title: "合不上的旧书",
      sceneId: "suzunaan",
      locationName: "铃奈庵",
      actorIds: ["kosuzu"],
      actorNames: ["本居小铃"],
      teaser: "铃奈庵传出纸页翻飞的响动",
      premise: "小铃翻开一本妖魔书按不住",
      openingProse: "本居小铃死死按着发抖的书。\n「快帮我按住这一角！」",
      status: "active",
      transcript: [],
    };
    const dc1 = { ...dc0, todayEvents: [mapEv] };
    const mapLive = buildDailyMapLiveEvents(dc1, scenesById);
    assert.equal(mapLive.length, 1);
    assert.equal(mapLive[0].eventTitle, "合不上的旧书");

    // Turn 1: player tells Kosuzu to hold on while they go fetch Reimu
    const dc2 = recordDailyDialogueTurn({
      dailyChronicle: dc1,
      currentTotalMinutes: 9 * 60 + 10,
      sceneId: "suzunaan",
      sceneTitle: "铃奈庵",
      characterIds: ["kosuzu"],
      characterNames: ["本居小铃"],
      playerText: "你先按住别松手，我去博丽神社把灵梦叫过来！",
      aiText: "本居小铃咬牙点头：「好、好，你快去快回！」",
      activeDailyEventId: mapEv.id,
    });
    assert.equal(dc2.todayEvents[0].status, "engaged");
    assert.equal(dc2.todayEvents[0].transcript.length, 1);

    // Player returns with Reimu -> stage prompt block reflects prior progress + Reimu's arrival
    const stageBlock = buildActiveDailyEventStageBlock(
      dc2.todayEvents[0],
      "铃奈庵",
      ["本居小铃", "博丽灵梦"],
    );
    assert.ok(stageBlock.includes("你先按住别松手"));
    assert.ok(stageBlock.includes("博丽灵梦"));
    assert.ok(stageBlock.includes("带到了这个正在进行的现场"));

    // Casual talk outside events is also captured for nightly settlement
    const dc3 = recordDailyDialogueTurn({
      dailyChronicle: dc2,
      currentTotalMinutes: 11 * 60,
      sceneId: "shrine",
      sceneTitle: "博丽神社",
      characterIds: ["reimu"],
      characterNames: ["博丽灵梦"],
      playerText: "我吹个牛，我看字迹一眼就知道谁写的。",
      aiText: "博丽灵梦眯起眼：「哦？那改天我真得考考你。」",
    });
    assert.equal(dc3.todayCasualTalks.length, 1);
    assert.equal(dc3.todayCasualTalks[0].characterNames[0], "博丽灵梦");
  });

  check("Speaker attribution does not replace longer replies; context overflow is explicit", () => {
    const turn = {
      text: "谁？\n我。",
      participants: [{ id: "a", name: "甲", kind: "character" as const }, { id: "b", name: "乙", kind: "character" as const }],
      beats: [{ id: "1", kind: "speech" as const, speakerId: "a", text: "谁？" }, { id: "2", kind: "speech" as const, speakerId: "b", text: "我。" }],
    };
    assert.equal(nightlyReplyText(turn), "甲：谁？\n乙：我。");
    assert.equal(nightlyReplyText({ ...turn, participants: [] }, turn.participants), "甲：谁？\n乙：我。");
    turn.text += "\n还有我。";
    assert.equal(nightlyReplyText(turn), turn.text);
    assert.match(nightlySettlementError(new Error("context_length_exceeded")), /没有删减原文/);
    assert.equal(nightlySettlementError(new Error("网络断开")), "网络断开");
  });

  check("Multiple witnesses to the same exchange publish one rumor; another turn can publish independently", () => {
    const fact = { locationName: "街口", summary: "有人摆了个摊", sourceTurnId: "player-1" };
    const state = appendWorldRumor({} as Parameters<typeof appendWorldRumor>[0], fact);
    const saved = { ...state, recentWorldRumors: normalizeWorldRumors(JSON.parse(JSON.stringify(state.recentWorldRumors))) };
    assert.equal(appendWorldRumor(saved, { ...fact, summary: "街角冒出了新摊位" }), saved);
    assert.equal(appendWorldRumor(saved, { ...fact, sourceTurnId: "player-2", summary: "摊位关了" }).recentWorldRumors?.length, 2);
  });

  check("Nightly budget shortens unrelated profiles only, not the day or the save", () => {
    const people = Object.fromEntries(["甲君", "乙君", "丙君", "丁君", "戊君"].map(name => [name,
      makeChar(name, name, "room", { identity: "住民", characterSetting: name + "设定".repeat(200), livingHistory: ["昨日的约定"] })]));
    const day = createInitialDailyChronicleState(480);
    day.focusCharacterIds = ["丙君"];
    day.todayCasualTalks = [{ id: "c", characterIds: ["甲君"], characterNames: ["甲君"], sceneTitle: "屋里",
      turns: [{ atMinutes: 480, sceneTitle: "屋里", playerText: "乙君还好吗？", aiExcerpt: "她在外面等你。"}] }];
    people["丁君"].livingCondition = "有伤在身";
    const full = buildNightlyStoryContext(day, people, {}, [], 100000);
    const slim = buildNightlyStoryContext(day, people, {}, [], 1);
    assert.deepEqual(slim.casualTalks, full.casualTalks);
    assert.deepEqual(slim.characters.slice(0,4), full.characters.slice(0,4));
    assert.deepEqual(slim.characters[4], { ...full.characters[4], settingText: "住民" });
    assert.equal(people["戊君"].characterSetting, full.characters[4].settingText);
  });

  check("Nightly prompt preserves the full day across save/reload; example stays narrator-only", () => {
    const people = Object.fromEntries(Array.from({ length: 85 }, (_, i) => [
      `p${i}`, makeChar(`p${i}`, `来客${i}`, "shop"),
    ]));
    const setting = "长篇设定".repeat(120) + "原来是裁缝";
    people.p84.characterSetting = setting;
    people.p84.livingHistory = ["旧约", "二", "三", "四"];
    people.p84.routineProfile = { rules: [
      { id: "r", startMinute: 600, endMinute: 720, sceneId: "shop", activity: "量衣", kind: "job" },
    ] };
    const openingProse = "开场".repeat(400) + "最后一粒纽扣";
    const event: DailyWorldEvent = {
      id: "sew", dayNumber: 1, delivery: "map", sceneId: "shop", locationName: "裁缝铺",
      title: "缝衣", actorIds: ["p84"], actorNames: ["来客84"], teaser: "裁缝开门了",
      premise: "旧衣", openingProse, status: "active", transcript: [],
    };
    let day = createInitialDailyChronicleState(480, 23);
    day.todayEvents = [event, { ...event, id: "missed", sceneId: "pier", openingProse: openingProse + "没去" }];
    const player = "说".repeat(620) + "原来如此";
    const reply = "答".repeat(1450) + "\n下一行仍在";
    for (let i = 0; i < 30; i++) {
      for (const inShop of [true, false]) {
        day = recordDailyDialogueTurn({
          dailyChronicle: day, currentTotalMinutes: 600 + i, sceneId: inShop ? "shop" : "street",
          sceneTitle: inShop ? "裁缝铺" : `街角${i}`, characterIds: ["p84"], characterNames: ["来客84"],
          playerText: i === 0 ? player : `第${i}次发问`, aiText: i === 0 ? reply : `第${i}次作答`,
        });
      }
    }
    for (let i = 0; i < 13; i++) {
      day = recordDailyDialogueTurn({
        dailyChronicle: day, currentTotalMinutes: 700 + i, sceneId: "street", sceneTitle: "街角",
        characterIds: [`p${i}`], characterNames: [`来客${i}`], playerText: "", aiText: `招呼${i}`,
      });
    }
    const saved = normalizeDailyChronicleState(JSON.parse(JSON.stringify(day)), 800);
    const body = buildNightlyStoryContext(saved, people, { shop: makeScene("shop", "裁缝铺") });
    const { characters, userPrompt, systemPrompt } = buildSettleDayPrompts(body);
    assert.equal(characters.length, 85);
    assert.equal(body.casualTalks.length, 14);
    for (const text of [player, reply, openingProse, "第29次作答"]) {
      assert.equal(userPrompt.split(text).length - 1, 2, `expect both records: ${text.slice(-12)}`);
    }
    for (const text of [setting, "旧约", "10:00–12:00 裁缝铺 量衣", "10:29 街角29", "招呼12"]) {
      assert.ok(userPrompt.includes(text), text);
    }
    assert.ok(!systemPrompt.includes("你刚刚把扫帚放好的时间吧"));
    const light = NARRATOR_PRESETS.find(p => p.id === "everyday_alive")!.text;
    assert.ok(!buildSettleDayPrompts({ ...body, narratorPreference: light }).systemPrompt.includes("博丽灵梦"));
    const cast = ["博丽灵梦", "雾雨魔理沙", "伊吹萃香"].map(name => ({ name, id: name }));
    assert.ok(buildSettleDayPrompts({ characters: cast, narratorPreference: light }).systemPrompt.includes("你刚刚把扫帚放好的时间吧"));
    assert.ok(!buildSettleDayPrompts({ characters: cast }).systemPrompt.includes("你刚刚把扫帚放好的时间吧"));
    assert.ok(!userPrompt.includes("博丽灵梦"));
    assert.match(systemPrompt, /正上方另起一行写说话人的完整原名/);
    assert.match(systemPrompt, /角色自己的猜测或反问不是玩家陈述/);
    const plan = buildPlanDayPrompts({ characters: body.characters });
    assert.match(plan.systemPrompt, /至少 400 字/);
    assert.match(plan.systemPrompt, /上一行单独写说话人原名/);
    assert.ok(!plan.systemPrompt.includes("你刚刚把扫帚放好的时间吧"));
    assert.equal(plan.characters.length, 18);
    const encounter = buildPlanDayPrompts({characters:cast.map((c,i)=>({...c,hasMetPlayer:i===0}))});
    assert.match(encounter.userPrompt,/已与来访者见过面/);
    assert.match(encounter.userPrompt,/尚未与来访者交谈/);
    assert.match(encounter.systemPrompt,/只在直接向来访者搭话时/);
  });

  check("Default follows the world; save and event preferences survive independently and reset", () => {
    const day = createInitialDailyChronicleState(480);
    assert.equal(day.narratorPreference, "");
    const worldBrief = storyWorldBrief({ description: "高塔", systemPrompt: "【公共常识】在塔底生活。【图片生成】背景调亮。" }, 900);
    assert.equal(worldBrief, "高塔\n【公共常识】在塔底生活。");
    const options = { dialogueStyleGuide: "克制严肃的工业科幻", worldBrief };
    for (const build of [buildSettleDayPrompts, buildPlanDayPrompts]) {
      const base = build(options);
      assert.match(base.userPrompt, /克制严肃的工业科幻/);
      assert.match(base.userPrompt, /在塔底生活/);
      assert.doesNotMatch(base.systemPrompt + base.userPrompt, /轻小说|博丽灵梦|歪念头|翻车|幕后偏好|互相拆台|小算盘/);
      assert.match(build({ ...options, narratorPreference: "追查设备故障" }).userPrompt, /追查设备故障/);
    }
    const ev: DailyWorldEvent = { id: "event1", dayNumber: 1, title: "停电", actorIds: ["a"], actorNames: ["周"],
      locationName: "车间", delivery: "map", sceneId: "s", status: "engaged", transcript: [], openingProse: "灯灭了", premise: "灯坏了", teaser: "停电" };
    day.todayEvents = [ev, { ...ev, id: "other", sceneId: "p", status: "missed" }];
    const changes = applyStoryPreferences(day, { narratorPreference: "调查事故", eventPreference: { id: "event1", text: "先等人来" } });
    assert.equal(day.todayEvents[0].storyPreference, undefined);
    const saved = normalizeDailyChronicleState(JSON.parse(JSON.stringify({ ...day, ...changes })), 490);
    assert.equal(saved.narratorPreference, "调查事故");
    assert.equal(saved.todayEvents[0].storyPreference, "先等人来");
    assert.equal(saved.todayEvents[1].storyPreference, undefined);
    assert.equal(eventForSpeakers(saved.todayEvents[0], [{ id: "b" }]), undefined);
    assert.equal(eventForSpeakers(saved.todayEvents[0], [{ id: "p", characterId: "a" }])?.storyPreference, "先等人来");
    const crowd = [{id: "p1", characterId: "a", name: "周"}, {id: "p2", characterId: "b", name: "周"}];
    assert.equal(eventForSpeakers(ev, crowd, "p2"), undefined);
    assert.equal(eventForSpeakers(ev, crowd, GROUP_ADDRESSEE_ID), ev);
    assert.equal(eventForSpeakers(ev, crowd, "p1"), ev);
    assert.equal(recordDailyDialogueTurn({ dailyChronicle: saved, currentTotalMinutes: 500, sceneId: "s", sceneTitle: "车间",
      characterIds: ["a", "b"], characterNames: ["周"], playerText: "等等", aiText: "好", activeDailyEventId: null }).todayCasualTalks.length, 1);
    const chat = (id: string) => recordDailyDialogueTurn({ dailyChronicle: saved, currentTotalMinutes: 500, sceneId: "s", sceneTitle: "车间",
      characterIds: [id], characterNames: [id], playerText: "等等", aiText: "好", activeDailyEventId: ev.id });
    assert.equal(chat("b").todayCasualTalks.length, 1);
    const context = buildNightlyStoryContext(chat("a"), {}, {});
    assert.equal(buildSettleDayPrompts(context).userPrompt.split("先等人来").length, 2);
    const reset = applyStoryPreferences(saved, { narratorPreference: "", eventPreference: {id: ev.id, text: ""} });
    assert.equal(reset.narratorPreference, "");
    assert.equal(reset.todayEvents[0].storyPreference, undefined);
  });

  check("6. Nightly Storybook parser + living character evolution writeback + opening prose beats", () => {
    const rawNight = `
<entry>
<kind>unattended_event</kind>
<title>铃奈庵的惊魂傍晚</title>
<place>铃奈庵</place>
<actors>本居小铃、博丽灵梦</actors>
<story>你今天没去铃奈庵。小铃到底没忍住翻开了那本古书，书里窜出的小妖险些闹翻货架，好在灵梦傍晚路过顺手镇住，只是小铃护书时擦伤了手腕。</story>
<highlight>小铃手腕受了轻伤，缠着纱布却还惦记那本书的下落</highlight>
</entry>
<evolution>
<who>本居小铃</who>
<condition>手腕擦伤缠着纱布，说话时下意识护着右手</condition>
<impression>吃了一次小亏，表面乖乖听灵梦叮嘱，心里却更想知道那本书的来历</impression>
</evolution>
<evolution>
<who>博丽灵梦</who>
<condition>无</condition>
<impression>觉得你嘴上没正形，关键时刻倒还算靠得住</impression>
</evolution>`;

    const charsMeta = [
      { id: "kosuzu", name: "本居小铃" },
      { id: "reimu", name: "博丽灵梦" },
    ];
    const parsed = parseSettledDayOutput(rawNight, 1, charsMeta);
    assert.equal(parsed.entries.length, 1);
    assert.equal(parsed.entries[0].participationLabel, "你未参与");
    assert.equal(parsed.evolutions.length, 2);

    const worldChars: Record<string, WorldCharacterState> = {
      kosuzu: makeChar("kosuzu", "本居小铃", "suzunaan"),
      reimu: makeChar("reimu", "博丽灵梦", "shrine", { livingCondition: "旧伤" }),
    };
    const evolved = applyDailyEvolutionsToCharacters({
      worldCharacters: worldChars,
      evolutions: parsed.evolutions,
      dayNumber: 1,
    });
    assert.equal(evolved.kosuzu.livingCondition, "手腕擦伤缠着纱布，说话时下意识护着右手");
    assert.equal(evolved.kosuzu.livingHistory?.length, 1);
    assert.equal(evolved.reimu.livingCondition, undefined, "'无' must clear prior short-term condition");
    assert.ok(evolved.reimu.livingHistory?.[0].includes("关键时刻倒还算靠得住"));

    const promptLines = buildLivingSettingPromptLines(evolved.kosuzu);
    assert.ok(promptLines.some((l) => l.includes("手腕擦伤")));
    assert.ok(promptLines.some((l) => l.includes("吃了一次小亏")));

    // Normalization round-trip preserves pendingAutoSleep when clock >= nextAutoSleepAtMinutes
    const roundTripped = normalizeDailyChronicleState(
      { ...createInitialDailyChronicleState(8 * 60, 23), dayNumber: 2 },
      23 * 60 + 5,
    );
    assert.equal(roundTripped.pendingAutoSleep, true);

    // Opening prose splits action and speech cleanly
    const beats = parseDailyEventOpeningToBeats(
      {
        id: "ev_b",
        dayNumber: 1,
        delivery: "map",
        title: "试演",
        sceneId: "suzunaan",
        locationName: "铃奈庵",
        actorIds: ["kosuzu"],
        actorNames: ["本居小铃"],
        teaser: "",
        premise: "",
        openingProse: "本居小铃一把拽住你的袖口。\n「嘘，别出声，你快看柜台后面！」",
        status: "active",
        transcript: [],
      },
      evolved,
    );
    assert.equal(beats.length, 2);
    assert.equal(beats[0].kind, "action");
    assert.equal(beats[1].kind, "speech");
    assert.equal(beats[1].speakerName, "本居小铃");

    // Standalone era/light-novel speaker label lines & short aliases ("爱丽丝·玛格特罗伊德：" / "灵梦") attribute cleanly
    const multiChars: Record<string, WorldCharacterState> = {
      ...evolved,
      alice: makeChar("alice", "爱丽丝·玛格特罗伊德", "mansion"),
    };
    const multiBeats = parseDailyEventOpeningToBeats(
      {
        id: "ev_multi_speaker",
        dayNumber: 2,
        delivery: "map",
        title: "人偶微笑",
        sceneId: "shrine",
        locationName: "博丽神社前庭",
        actorIds: ["reimu", "alice"],
        actorNames: ["博丽灵梦", "爱丽丝·玛格特罗伊德"],
        teaser: "",
        premise: "",
        openingProse:
          "博丽神社石阶前气氛有些微妙。\n爱丽丝·玛格特罗伊德：\n「我连夜把嘴角调高了两毫米！」\n灵梦哼了一声，抱着扫帚翻了个白眼。\n「还是像冷笑嘛。」",
        status: "active",
        transcript: [],
      },
      multiChars,
    );
    assert.equal(multiBeats.length, 4);
    assert.equal(multiBeats[1].kind, "speech");
    assert.equal(multiBeats[1].speakerName, "爱丽丝·玛格特罗伊德");
    assert.equal(multiBeats[2].speakerName, "博丽灵梦");
    assert.equal(multiBeats[3].kind, "speech");
    assert.equal(multiBeats[3].speakerName, "博丽灵梦");
  });

  check("7. Parser salvages unclosed trailing <event>/<opening> tags from thinking models", () => {
    const truncated = `<think>先想好今天的事</think>
<event>
<delivery>map</delivery>
<title>漏水的水槽</title>
<place>铃奈庵</place>
<actors>本居小铃</actors>
<teaser>店门口多出一滩水。</teaser>
<premise>小铃搬水桶时打翻了。</premise>
<opening>
小铃提着湿漉漉的拖把抬头看你。
「别踩进来，先帮我递块抹布！」`;
    const salvaged = parsePlannedDailyEvents(
      truncated,
      2,
      [{ id: "kosuzu", name: "本居小铃", homeSceneId: "suzunaan", canDoorstepVisit: true }],
      [{ id: "suzunaan", title: "铃奈庵" }],
    );
    assert.equal(salvaged.length, 1);
    assert.equal(salvaged[0].title, "漏水的水槽");
    assert.ok(salvaged[0].openingProse.includes("先帮我递块抹布"));
  });

  check("8. Title-less era/light-novel camera-cut parser, streaming preview & normalization persistence", () => {
    // Early chunk with only <think> and opening <entry><kind> must stay empty (never flash "engaged_event")
    assert.equal(
      formatChronicleStreamPreview("<think>先构思</think>\n<entry><kind>engaged_ev"),
      "",
    );
    // Title-less camera-cut <entry> mid-stream with unclosed </story> must render clean "## 地点 · 人物" + short lines with ZERO tag leaks
    const midStream = `<think>草稿思考</think>
<entry>
<kind>unattended_event</kind>
<place>博丽神社</place>
<actors>博丽灵梦</actors>
<story>下午灵梦回到缘侧，发现留着晚上吃的仙贝只剩一个空盘子。

博丽灵梦：
「那可是我自己都舍不得吃的仙贝！」

灵梦抄起御币，一边擦一边露出不善的笑。</sto`;
    const preview1 = formatChronicleStreamPreview(midStream);
    assert.ok(preview1.includes("## 博丽神社 · 博丽灵梦"), `Expected clean camera-cut header: ${preview1}`);
    assert.ok(!preview1.includes("【"), "Camera-cut preview must NOT add pretentious 【】 titles");
    assert.ok(preview1.includes("那可是我自己都舍不得吃的仙贝！"));
    assert.ok(!preview1.includes("<"), `Must never leak XML angle brackets: ${preview1}`);
    assert.ok(!preview1.includes("unattended_event"), "Must never leak kind enum");
    assert.ok(!preview1.includes("草稿思考"), "Must never leak think block");

    const fullMultiCut = `${midStream}ry></entry>
<entry>
<kind>unattended_event</kind>
<place>三月精的家</place>
<actors>桑尼、露娜、斯塔</actors>
<story>另一头，三只妖精把顺来的仙贝全摊在了树洞桌子上。

桑尼：
「哈哈哈哈你看到那个巫女气急败坏的样子了吗？」

露娜嘴里塞得鼓鼓囊囊的。

露娜：
「没想到灵梦家里的东西还蛮好吃的嘛……」</story>
</entry>
<evolution>
<who>博丽灵梦</who>
<condition>正憋着一肚子火找偷吃仙贝的妖精</condition>
<impression>发誓明天一定要把顺走零食的家伙揪出来</impression>
</evolution>`;
    const preview2 = formatChronicleStreamPreview(fullMultiCut);
    assert.ok(preview2.includes("## 三月精的家 · 桑尼、露娜、斯塔"));
    assert.ok(!preview2.includes("憋着一肚子火"), "Must hide <evolution> metadata during live story streaming");
    assert.ok(!preview2.includes("<"), "Must remain completely free of raw XML tags");

    // Title-less multi-cut entries parse cleanly (title === "")
    const parsedCuts = parseSettledDayOutput(fullMultiCut, 2, [
      { id: "reimu", name: "博丽灵梦" },
    ]);
    assert.equal(parsedCuts.entries.length, 2, "Both title-less cross-location cuts must parse");
    assert.equal(parsedCuts.entries[0].title, "");
    assert.equal(parsedCuts.entries[0].locationName, "博丽神社");
    assert.equal(parsedCuts.entries[1].locationName, "三月精的家");
    assert.deepEqual(parsedCuts.entries[1].actorNames, ["桑尼", "露娜", "斯塔"]);

    // Space-separated Chinese actors in <actors> ("林夏 周明") must all match instead of collapsing to the first actor
    const spaceActorSample = `<entry>
<kind>unattended_event</kind>
<place>坡道商业街</place>
<actors>林夏 周明</actors>
<story>周明咬了一口面包，脸瞬间变绿了。</story>
</entry>`;
    const parsedSpaceActors = parseSettledDayOutput(spaceActorSample, 1, [
      { id: "linxia", name: "林夏" },
      { id: "zhouming", name: "周明" },
    ]);
    assert.deepEqual(parsedSpaceActors.entries[0].actorNames, ["林夏", "周明"]);

    // Title-less 2000+ char entry survives normalization intact without being dropped for empty title
    const longStory = "博丽灵梦盯着空盘子看了一会儿，转手把御币立在柱子边。\n\n".repeat(75);
    assert.ok(longStory.length > 2000);
    const normalized = normalizeDailyChronicleState(
      {
        ...createInitialDailyChronicleState(9 * 60, 23),
        chapters: [
          {
            dayNumber: 1,
            cycleLabel: "第 1 天 · 07:00–23:00",
            entries: [
              {
                id: "s_long",
                title: "",
                locationName: "博丽神社",
                actorIds: [],
                actorNames: ["博丽灵梦"],
                kind: "engaged_event",
                participationLabel: "你参与了",
                story: longStory,
                highlights: [],
              },
            ],
            evolutions: [],
            focusNextDayIds: [],
            focusNextDayNames: [],
            narratorPreferenceUsed: "自然日常",
            settledAtMinutes: 23 * 60,
          },
        ],
      },
      24 * 60,
    );
    assert.equal(normalized.chapters.length, 1, "Title-less chapter entry must survive normalization");
    assert.ok(
      normalized.chapters[0].entries[0].story.length >= 2000,
      "2000+ char chapter story must survive normalization without truncation",
    );
  });

  check("9. Configurable daily map event count defaults to 3, supports 0..5, and keeps doorstep + full map events", () => {
    assert.equal(DEFAULT_DAILY_MAP_EVENT_COUNT, 3);
    assert.equal(normalizeDailyMapEventCount(undefined), 3);
    assert.equal(normalizeDailyMapEventCount(""), 3);
    assert.equal(normalizeDailyMapEventCount(-2), 0);
    assert.equal(normalizeDailyMapEventCount(0), 0);
    assert.equal(normalizeDailyMapEventCount(4), 4);
    assert.equal(normalizeDailyMapEventCount(99), 5);

    const chars = [
      { id: "reimu", name: "博丽灵梦", homeSceneId: "s1", canDoorstepVisit: true, canAppearInMapEvent: true },
      { id: "marisa", name: "雾雨魔理沙", homeSceneId: "s2", canDoorstepVisit: true, canAppearInMapEvent: true },
      { id: "kosuzu", name: "本居小铃", homeSceneId: "s3", canDoorstepVisit: true, canAppearInMapEvent: true },
      { id: "aya", name: "射命丸文", homeSceneId: "s4", canDoorstepVisit: true, canAppearInMapEvent: true },
      { id: "kokoro", name: "秦心", homeSceneId: "s5", canDoorstepVisit: true, canAppearInMapEvent: true },
    ];
    const scenes = [
      { id: "s1", title: "神社前庭" },
      { id: "s2", title: "雾雨魔法店" },
      { id: "s3", title: "铃奈庵" },
      { id: "s4", title: "天狗之里" },
      { id: "s5", title: "龙神广场" },
    ];

    const defaultPlan = buildPlanDayPrompts({ dayNumber: 1, characters: chars, scenes });
    assert.equal(defaultPlan.mapEventCount, 3);
    assert.match(defaultPlan.systemPrompt, /安排 3 件大地图事件/);
    assert.match(defaultPlan.userPrompt, /必须包含 3 个不同地点的 map 事件/);

    const custom5Plan = buildPlanDayPrompts({ dayNumber: 2, mapEventCount: 5, characters: chars, scenes });
    assert.equal(custom5Plan.mapEventCount, 5);
    assert.match(custom5Plan.userPrompt, /必须包含 5 个不同地点的 map 事件/);

    const clampedPlan = buildPlanDayPrompts({
      dayNumber: 1,
      mapEventCount: 5,
      characters: chars,
      scenes: scenes.slice(0, 2),
    });
    assert.equal(clampedPlan.mapEventCount, 2, "Map event count should clamp to available scenes");

    const zeroPlan = buildPlanDayPrompts({ dayNumber: 1, mapEventCount: 0, characters: chars, scenes });
    assert.equal(zeroPlan.mapEventCount, 0);

    const makeBlock = (delivery: "doorstep" | "map", title: string, place: string, actor: string) => `
<event>
<delivery>${delivery}</delivery>
<title>${title}</title>
<place>${place}</place>
<actors>${actor}</actors>
<teaser>${actor}在${place}有了新动静。</teaser>
<premise>${actor}在${place}处理自己的事情。</premise>
<opening>
${actor}站在${place}门口回头看了你一眼。
「正好碰上你了。」
</opening>
</event>`;

    const rawOneDoorstepFourMap = [
      makeBlock("doorstep", "来找你帮忙", "神社前庭", "博丽灵梦"),
      makeBlock("map", "店门口的怪箱子", "雾雨魔法店", "雾雨魔理沙"),
      makeBlock("map", "散落的旧借书单", "铃奈庵", "本居小铃"),
      makeBlock("map", "风里吹来的号外", "天狗之里", "射命丸文"),
      makeBlock("map", "广场石像前的面具", "龙神广场", "秦心"),
    ].join("\n");

    const parsedDefault = parsePlannedDailyEvents(rawOneDoorstepFourMap, 1, chars, scenes);
    assert.equal(parsedDefault.filter((e) => e.delivery === "doorstep").length, 1);
    assert.equal(parsedDefault.filter((e) => e.delivery === "map").length, 3, "Default 3 must keep all 3 map events alongside 1 doorstep");
    assert.equal(parsedDefault.length, 4);

    const parsedFour = parsePlannedDailyEvents(rawOneDoorstepFourMap, 1, chars, scenes, 4);
    assert.equal(parsedFour.filter((e) => e.delivery === "map").length, 4);
    assert.equal(parsedFour.length, 5);

    const parsedOne = parsePlannedDailyEvents(rawOneDoorstepFourMap, 1, chars, scenes, 1);
    assert.equal(parsedOne.filter((e) => e.delivery === "map").length, 1);
    assert.equal(parsedOne.length, 2);

    assert.equal(parsePlannedDailyEvents(rawOneDoorstepFourMap, 1, chars, scenes, 0).length, 0);

    // State normalizer must preserve up to 1 doorstep + 5 map (= 6 events) without clipping
    const normalizedSix = normalizeDailyChronicleState(
      {
        ...createInitialDailyChronicleState(8 * 60, 23),
        todayEvents: [
          ...parsedFour,
          { ...parsedFour[1], id: "extra_6", sceneId: "s6", locationName: "后山巨树" },
        ],
      },
      8 * 60,
    );
    assert.equal(normalizedSix.todayEvents.length, 6);
  });

  console.log(`\nALL ${passed}/${passed} daily chronicle tests passed.`);
}

void runTests();
