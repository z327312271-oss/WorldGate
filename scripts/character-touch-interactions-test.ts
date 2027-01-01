import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  EMOTION_INDEX,
  composeTouchInteractionPose,
  createTouchEngineState,
  deriveCharacterZones,
  handleTouchPointerDown,
  handleTouchPointerMove,
  handleTouchPointerUp,
  hitTestZone,
  resolveCharacterTouchAttitude,
  resolveMoodEmotionTarget,
  triggerTouchGesture,
  type TouchAttitude,
  type TouchEventNotice,
} from "../src/lib/characterAnimation/touchInteractions";
import { neutral } from "../src/lib/characterAnimation/motion";
import {
  CHARACTER_RUNTIME,
  CHARACTER_RUNTIME_V6,
  validateAnimationReport,
} from "../src/lib/characterAnimationAssets";
import {
  DEMO_DUAL_PROFILES,
  parseDualPortraitBeatLine,
  parseDualPortraitScript,
} from "../src/lib/characterAnimation/dualPortraitDirector";
import {
  composePlayerMessageWithHeadpats,
  findPendingHeadpatForActor,
  formatHeadpatActionNote,
  formatHeadpatChipLabel,
  mergeRestoredPendingHeadpats,
  partitionPendingHeadpatsForParticipants,
  prunePendingHeadpatsForPresentCharacters,
  recordPendingHeadpat,
  removePendingHeadpat,
} from "../src/components/gameScreen/headpatContext";
import { StageHeadpatOverlay } from "../src/components/gameScreen/StageHeadpatOverlay";

function stepSeconds(
  state: ReturnType<typeof createTouchEngineState>,
  seconds: number,
  options: {
    attitude: TouchAttitude;
    liveMood?: string | null;
    listening?: boolean;
    onNotice?: (n: TouchEventNotice) => void;
  },
) {
  let result = composeTouchInteractionPose(neutral, state, { dt: 0, ...options });
  const steps = Math.max(1, Math.round(seconds / 0.02));
  for (let i = 0; i < steps; i++) {
    result = composeTouchInteractionPose(neutral, state, { dt: 0.02, ...options });
  }
  return result;
}

function main() {
  // 1. Auto-derived universal zones & GPU blush ellipses from headBox registration
  const reimuReg = {
    headBox: { x: 400, y: 120, width: 200, height: 240 },
    scale: 0.5,
    translateX: 6,
    translateY: 12,
  };
  const zones = deriveCharacterZones(reimuReg);
  assert.equal(hitTestZone([zones.crown.x, zones.crown.y], zones), "crown");
  assert.equal(hitTestZone([zones.cheekLeft.x, zones.cheekLeft.y], zones), "cheekLeft");
  assert.equal(hitTestZone([zones.cheekRight.x, zones.cheekRight.y], zones), "cheekRight");
  assert.equal(hitTestZone([zones.chin.x, zones.chin.y], zones), "chin");
  assert.equal(hitTestZone([zones.eyes.x, zones.eyes.y], zones), "eyes");
  assert.equal(hitTestZone([50, 50], zones), "none");
  assert.ok(zones.blush.left[0] < zones.blush.right[0], "left cheek blush is left of right cheek blush");

  // 2. Redesigned headpat: warm vs shy vs guarded branching
  const warmNotices: TouchEventNotice[] = [];
  const warmState = createTouchEngineState();
  const downWarm = handleTouchPointerDown(warmState, [zones.crown.x, zones.crown.y], zones, "warm");
  assert.equal(downWarm.captured, true);
  assert.equal(downWarm.zone, "crown");
  for (let i = 0; i < 40; i++) {
    const offset = Math.sin(i * 0.35) * 45;
    handleTouchPointerMove(warmState, [zones.crown.x + offset, zones.crown.y], zones, "warm", 0.02, (n) => warmNotices.push(n));
    composeTouchInteractionPose(neutral, warmState, { dt: 0.02, attitude: "warm", onNotice: (n) => warmNotices.push(n) });
  }
  const warmPose = composeTouchInteractionPose(neutral, warmState, { dt: 0.02, attitude: "warm" });
  assert.equal(warmPose.activeKind, "headpat");
  assert.equal(warmPose.pose.happyEyes, 1, "warm headpat snaps crisply to full 1.0 crescent happy eyes with zero ghosting");
  assert.ok(warmPose.pose.pitch > 0.15, "warm headpat gently dips head into palm");
  assert.ok(warmPose.blushStrength > 0.25, "warm headpat warms cheek blush");
  assert.ok(warmNotices.some((n) => n.kind === "headpat"), "warm headpat emits memory notice");

  const guardedState = createTouchEngineState();
  handleTouchPointerDown(guardedState, [zones.crown.x, zones.crown.y], zones, "guarded");
  const guardedPose = stepSeconds(guardedState, 0.5, { attitude: "guarded" });
  assert.equal(guardedPose.activeKind, "headpat");
  assert.ok(Math.abs(guardedPose.pose.yaw) > 0.35, "guarded headpat pulls head away");
  assert.ok((guardedPose.pose.happyEyes ?? 0) < 0.05, "guarded headpat never smiles with happy eyes");

  const shyState = createTouchEngineState();
  handleTouchPointerDown(shyState, [zones.crown.x, zones.crown.y], zones, "shy");
  const shyEarly = stepSeconds(shyState, 0.25, { attitude: "shy" });
  assert.equal(shyEarly.pose.emotionTo, EMOTION_INDEX.surprised, "shy headpat starts slightly startled");
  const shyLate = stepSeconds(shyState, 0.9, { attitude: "shy" });
  assert.equal(shyLate.pose.emotionTo, EMOTION_INDEX.shy, "shy headpat softens into shy blush");
  assert.equal(shyLate.pose.happyEyes, 0, "shy headpat keeps eyes sharp open with zero half-closed ghosting");
  assert.ok(shyLate.blushStrength > 0.45, "shy headpat builds clear blush");

  // 2b. headpatOnly mode ignores cheek/chin/gaze touches while preserving crown headpat
  const patOnlyState = createTouchEngineState();
  assert.equal(handleTouchPointerDown(patOnlyState, [zones.cheekRight.x, zones.cheekRight.y], zones, "warm", { headpatOnly: true }).captured, false);
  assert.equal(handleTouchPointerDown(patOnlyState, [zones.chin.x, zones.chin.y], zones, "warm", { headpatOnly: true }).captured, false);
  assert.equal(handleTouchPointerDown(patOnlyState, [zones.crown.x, zones.crown.y], zones, "warm", { headpatOnly: true }).captured, true);

  // 3. Cheek poke recoil & 3-poke upgrade into stubborn pout with sneaky eye peek
  const pokeState = createTouchEngineState();
  const pokeNotices: TouchEventNotice[] = [];
  for (let n = 0; n < 3; n++) {
    handleTouchPointerDown(pokeState, [zones.cheekRight.x, zones.cheekRight.y], zones, "warm");
    const up = handleTouchPointerUp(pokeState, [zones.cheekRight.x, zones.cheekRight.y], zones, "warm", (ev) => pokeNotices.push(ev));
    assert.equal(up.consumedClick, true, "cheek tap is consumed as poke");
    stepSeconds(pokeState, 0.2, { attitude: "warm" });
  }
  assert.ok(pokeNotices.some((n) => n.kind === "pout"), "3 rapid cheek pokes escalate to pout");
  const poutHold = stepSeconds(pokeState, 0.3, { attitude: "warm" });
  assert.equal(poutHold.activeKind, "pout");
  assert.ok(poutHold.pose.yaw < -0.45, "pout turns head away from poked right cheek");
  const poutPeek = stepSeconds(pokeState, 0.75, { attitude: "warm" });
  assert.ok(poutPeek.pose.yaw < -0.4, "head remains turned away during sneaky peek");
  assert.ok(poutPeek.pose.eyeX > 0.2, "eyes sneak sideways peek back toward player");

  // 4. Passive gaze dwell > 1.15s triggers shy look-away & blush
  const gazeState = createTouchEngineState();
  handleTouchPointerMove(gazeState, [zones.eyes.x + 12, zones.eyes.y], zones, "shy", 0.02);
  const gazeResult = stepSeconds(gazeState, 1.5, { attitude: "shy" });
  assert.equal(gazeResult.activeKind, "gaze");
  assert.ok(gazeResult.blushStrength > 0.25, "sustained gaze warms blush");

  // 5. Fast eye-swipe triggers instant startle reflex
  const startleState = createTouchEngineState();
  handleTouchPointerMove(startleState, [zones.eyes.x - 220, zones.eyes.y], zones, "warm", 0.02);
  composeTouchInteractionPose(neutral, startleState, { dt: 0.02, attitude: "warm" });
  handleTouchPointerMove(startleState, [zones.eyes.x, zones.eyes.y], zones, "warm", 0.02);
  const startlePose = stepSeconds(startleState, 0.08, { attitude: "warm" });
  assert.equal(startlePose.activeKind, "startle");
  assert.ok(startlePose.pose.blink > 0.6, "eye-swipe startle triggers protective blink");
  assert.ok(startlePose.pose.pitch < -0.15, "eye-swipe startle tilts head slightly back");

  // 6. Chin lift tilts head up while eyes look down to stay locked on player
  const chinState = createTouchEngineState();
  const chinDown = handleTouchPointerDown(chinState, [zones.chin.x, zones.chin.y], zones, "warm");
  assert.equal(chinDown.captured, true);
  handleTouchPointerMove(chinState, [zones.chin.x, zones.chin.y - 95], zones, "warm", 0.02);
  const chinPose = stepSeconds(chinState, 0.5, { attitude: "warm" });
  assert.equal(chinPose.activeKind, "chinLift");
  assert.ok(chinPose.pose.pitch < -0.35, "chin lift raises head pitch");
  assert.ok(chinPose.pose.eyeY > 0.25, "chin lift keeps eyes looking down at player");

  // 7. V6 curious tilt & single-eye wink & listening micro-reaction
  const tiltState = createTouchEngineState();
  triggerTouchGesture(tiltState, "curiousTilt", "warm", 1);
  const tiltPose = stepSeconds(tiltState, 0.35, { attitude: "warm" });
  assert.ok((tiltPose.pose.tilt ?? 0) > 0.5, "curiousTilt drives independent V6 head tilt");

  const winkState = createTouchEngineState();
  triggerTouchGesture(winkState, "wink", "warm", -1);
  const winkPose = stepSeconds(winkState, 0.15, { attitude: "warm" });
  assert.ok((winkPose.pose.winkLeft ?? 0) > 0.7, "wink drives left-eye single wink");

  const listenState = createTouchEngineState();
  const listenPose = stepSeconds(listenState, 0.6, { attitude: "warm", listening: true });
  assert.ok(listenPose.pose.eyeX > 0.12, "listening shifts gaze subtly toward dialogue input");

  // 8. Attitude & mood resolvers + V5/V6 animation manifest validator
  assert.equal(resolveCharacterTouchAttitude({ moodState: "angry" }), "guarded");
  assert.equal(resolveCharacterTouchAttitude({ relationshipValue: 65 }), "warm");
  assert.equal(resolveCharacterTouchAttitude({ relationshipValue: 10 }), "shy");
  assert.equal(resolveMoodEmotionTarget("大笑").emotion, EMOTION_INDEX.laugh);
  assert.equal(resolveMoodEmotionTarget("害羞脸红").emotion, EMOTION_INDEX.shy);
  assert.equal(resolveMoodEmotionTarget("委屈").emotion, EMOTION_INDEX.sad);
  assert.equal(resolveMoodEmotionTarget("嫌弃").emotion, EMOTION_INDEX.unimpressed);
  assert.equal(resolveMoodEmotionTarget("生气").emotion, EMOTION_INDEX.angry);
  assert.equal(resolveMoodEmotionTarget("开心").emotion, EMOTION_INDEX.happy);
  assert.equal(resolveMoodEmotionTarget("开心").happyEyesBase, 0, "happy mood never ghost-blends partial closed eyelids");

  const sha = "a".repeat(64);
  validateAnimationReport({
    version: CHARACTER_RUNTIME,
    face: { file: "face.bin.gz", size: 192, layers: 37, bytes: 1000, decodedBytes: 37 * 192 * 192 * 24, sha256: sha },
    body: { file: "body.bin.gz", size: 128, layers: 30, bytes: 1000, decodedBytes: 30 * 128 * 128 * 24, sha256: sha },
  });
  validateAnimationReport({
    version: CHARACTER_RUNTIME_V6,
    face: { file: "face.bin.gz", size: 192, layers: 36, bytes: 1000, decodedBytes: 36 * 192 * 192 * 24, sha256: sha },
    body: { file: "body.bin.gz", size: 128, layers: 32, bytes: 1000, decodedBytes: 32 * 128 * 128 * 24, sha256: sha },
  });
  assert.throws(() =>
    validateAnimationReport({
      version: CHARACTER_RUNTIME_V6,
      face: { file: "face.bin.gz", size: 192, layers: 37, bytes: 1000, decodedBytes: 37 * 192 * 192 * 24, sha256: sha },
      body: { file: "body.bin.gz", size: 128, layers: 30, bytes: 1000, decodedBytes: 30 * 128 * 128 * 24, sha256: sha },
    }),
  );

  // 9. 1+1 Dual-portrait hidden tag stripping & auto-routing across Reimu/Marisa/Kosuzu
  const reimu = DEMO_DUAL_PROFILES.find((p) => p.id === "reimu")!;
  const marisa = DEMO_DUAL_PROFILES.find((p) => p.id === "marisa")!;
  const kosuzu = DEMO_DUAL_PROFILES.find((p) => p.id === "kosuzu")!;

  const rCalm = parseDualPortraitBeatLine("[平静] 怎么又空手来蹭茶。", reimu, 0);
  assert.equal(rCalm?.slot, "base");
  assert.equal(rCalm?.mood, "平静");
  assert.equal(rCalm?.displayText, "怎么又空手来蹭茶。");

  const rAngry = parseDualPortraitBeatLine("[生气] 别踩散刚扫好的落叶！", reimu, 1);
  assert.equal(rAngry?.slot, "variant");
  assert.equal(rAngry?.mood, "生气");
  assert.equal(rAngry?.displayText, "别踩散刚扫好的落叶！");

  const rExplicit = parseDualPortraitBeatLine("灵梦：[嫌弃|叉腰] 真拿你没办法。", reimu, 2);
  assert.equal(rExplicit?.slot, "variant");
  assert.equal(rExplicit?.mood, "嫌弃");
  assert.equal(rExplicit?.displayText, "真拿你没办法。");

  const mParen = parseDualPortraitBeatLine("才不是顺手牵羊呢！（害羞）", marisa, 0);
  assert.equal(mParen?.slot, "variant");
  assert.equal(mParen?.mood, "害羞");
  assert.equal(mParen?.displayText, "才不是顺手牵羊呢！");

  // Narrative parentheticals without mood/pose keywords must NOT be stripped
  const narrativeBeat = parseDualPortraitBeatLine("[开心] 坐吧。（她顺手拎起茶壶）", reimu, 0);
  assert.equal(narrativeBeat?.displayText, "坐吧。（她顺手拎起茶壶）");
  assert.equal(narrativeBeat?.slot, "base");

  // 10. Multi-beat script parsing strips <think>/[[...]] and routes Kosuzu joy to variant
  const kScript = parseDualPortraitScript(
    "<think>内部思考</think>\n[平静] 欢迎光临。\n[大笑] 这本古书太棒啦！\n[[CHOICES:看看|告辞]]\n[委屈] 灵梦小姐不会骂我吧……",
    kosuzu,
  );
  assert.equal(kScript.length, 3);
  assert.equal(kScript[0].slot, "base");
  assert.equal(kScript[1].slot, "variant");
  assert.equal(kScript[1].mood, "大笑");
  assert.equal(kScript[2].slot, "base");
  assert.equal(kScript[2].mood, "委屈");

  // 11. WebGL faceShader uses exact Porter-Duff affine composeOver (no hardcoded uv.y eye mask)
  // and damps eyeX/eyeY alongside blink whenever eyes close (headpat happyEyes or laugh emotion)
  const rendererSrc = fs.readFileSync(
    path.join(process.cwd(), "src/lib/characterAnimation/renderer.ts"),
    "utf8",
  );
  assert.ok(rendererSrc.includes("Op composeOver("), "faceShader uses Porter-Duff affine composeOver");
  assert.ok(!rendererSrc.includes("eyeRegionMask"), "no hardcoded uv.y eyeRegionMask cutoff remains");
  assert.ok(rendererSrc.includes("effectiveEyeX") && rendererSrc.includes("effectiveEyeY"), "gaze is damped when eyes are closed");
  assert.ok(rendererSrc.includes("Math.max(happyEyes, laughEyeCloseWeight)"), "eyeCloseWeight covers both headpat and laugh");

  // 12. Optional static backdrop.webp layer passes validateAnimationReport & is wired in renderer.ts
  const v6WithBackdrop = validateAnimationReport({
    version: CHARACTER_RUNTIME_V6,
    backdrop: "backdrop.webp",
    runtimeFiles: ["source.webp", "backdrop.webp", "brows.webp", "face.bin.gz", "body.bin.gz"],
    face: { file: "face.bin.gz", size: 192, layers: 36, bytes: 1000, decodedBytes: 36 * 192 * 192 * 24, sha256: sha },
    body: { file: "body.bin.gz", size: 128, layers: 32, bytes: 1000, decodedBytes: 32 * 128 * 128 * 24, sha256: sha },
  });
  assert.ok(v6WithBackdrop.includes("backdrop.webp"), "validateAnimationReport accepts optional backdrop.webp");
  assert.ok(rendererSrc.includes("hasBackdrop") && rendererSrc.includes("linearImageGrad(backdrop,uv"), "bodyShader composites static backdrop behind animated character");
  assert.ok(
    rendererSrc.includes("textureGrad(") &&
      rendererSrc.includes("vec2 uvDx=dFdx(uv)*crop.z;") &&
      !rendererSrc.includes("linearImage("),
    "shaders use uniform-flow explicit textureGrad to prevent non-uniform mipmap seam boxes around the 192/512 face patch and outer canvas bounds",
  );

  // 13. Rapid consecutive headpats count cleanly (x1 -> x2 -> x3) & compose visible context
  const rapidState = createTouchEngineState();
  const rapidNotices: TouchEventNotice[] = [];
  for (let i = 0; i < 3; i++) {
    handleTouchPointerDown(rapidState, [zones.crown.x, zones.crown.y], zones, "warm", { headpatOnly: true });
    stepSeconds(rapidState, 0.06, { attitude: "warm", onNotice: (n) => rapidNotices.push(n) });
    handleTouchPointerUp(rapidState, [zones.crown.x, zones.crown.y], zones, "warm", (n) => rapidNotices.push(n), { headpatOnly: true });
    stepSeconds(rapidState, 0.24, { attitude: "warm", onNotice: (n) => rapidNotices.push(n) });
  }
  assert.equal(rapidNotices.filter((n) => n.kind === "headpat").length, 3, "3 consecutive headpats emit 3 notices");

  let pats = recordPendingHeadpat([], { characterId: "char_byakuren", characterName: "圣白莲" });
  pats = recordPendingHeadpat(pats, { characterId: "char_byakuren", characterName: "圣白莲" });
  pats = recordPendingHeadpat(pats, { characterId: "char_byakuren", characterName: "圣白莲" });
  assert.equal(pats.length, 1);
  assert.equal(pats[0].count, 3);
  assert.equal(formatHeadpatChipLabel(pats[0], { showName: false }), "摸头 ×3");
  assert.equal(formatHeadpatChipLabel(pats[0], { showName: true }), "摸圣白莲头 ×3");
  assert.equal(
    composePlayerMessageWithHeadpats("你都在干什么？", pats),
    "你都在干什么？\n（你摸了圣白莲 3 次头）",
  );
  assert.equal(composePlayerMessageWithHeadpats("", pats), "（你摸了圣白莲 3 次头）");

  const patsMulti = recordPendingHeadpat(pats, { characterId: "char_reimu", characterName: "博丽灵梦" });
  const split = partitionPendingHeadpatsForParticipants(patsMulti, [
    { id: "p_byakuren", characterId: "char_byakuren", name: "圣白莲", kind: "character" },
  ]);
  assert.equal(split.matched.length, 1);
  assert.equal(split.remaining.length, 1);
  assert.equal(formatHeadpatActionNote(patsMulti), "（你摸了圣白莲 3 次头，摸了博丽灵梦 1 次头）");
  const restored = mergeRestoredPendingHeadpats(split.remaining, split.matched);
  assert.equal(restored.find((e) => e.characterName === "圣白莲")?.count, 3);
  assert.equal(removePendingHeadpat(restored, restored[0].characterKey).length, 1);
  const pruned = prunePendingHeadpatsForPresentCharacters(
    patsMulti,
    new Set(["char_reimu"]),
    new Set(["博丽灵梦"]),
  );
  assert.deepEqual(pruned.map((e) => e.characterName), ["博丽灵梦"]);

  // 14. Beside-character Scheme C headpat UI: hidden at 0, shows frameless counter + "摸头 +1" pop, old composer strip removed
  assert.equal(
    findPendingHeadpatForActor(patsMulti, { id: "char_reimu", name: "博丽灵梦" })?.count,
    1,
    "findPendingHeadpatForActor matches by characterId",
  );
  assert.equal(
    findPendingHeadpatForActor(patsMulti, { id: "other_id", profileId: "char_byakuren", name: "未知" })?.count,
    3,
    "findPendingHeadpatForActor matches by profileId",
  );
  assert.equal(
    findPendingHeadpatForActor(patsMulti, { id: "x", name: "博丽灵梦" })?.count,
    1,
    "findPendingHeadpatForActor falls back to normalized name",
  );
  assert.equal(
    renderToStaticMarkup(
      React.createElement(StageHeadpatOverlay, {
        characterName: "博丽灵梦",
        count: 0,
        bursts: [],
      }),
    ),
    "",
    "StageHeadpatOverlay renders nothing when count is 0 and no bursts are active",
  );
  const activeMarkup = renderToStaticMarkup(
    React.createElement(StageHeadpatOverlay, {
      characterKey: "id:char_reimu",
      characterName: "博丽灵梦",
      count: 3,
      bursts: [
        {
          id: 1,
          characterKey: "id:char_reimu",
          characterId: "char_reimu",
          characterName: "博丽灵梦",
          sx: 6,
          dx: 12,
        },
      ],
      side: "right",
      onClear: () => {},
    }),
  );
  assert.ok(activeMarkup.includes("摸头 +1"), "active burst renders floating '摸头 +1'");
  assert.ok(activeMarkup.includes('data-testid="stage-headpat-counter"'), "active count renders beside-character counter");
  assert.ok(activeMarkup.includes(">3<"), "counter displays current count");
  assert.ok(activeMarkup.includes("清除对博丽灵梦的摸头记录"), "counter includes accessible clear button");
  const gameScreenSrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/GameScreen.tsx"),
    "utf8",
  );
  assert.ok(!gameScreenSrc.includes("dialogue-headpat-strip"), "old input-bar headpat pill strip is removed");
  assert.ok(gameScreenSrc.includes("<StageHeadpatOverlay"), "GameScreen mounts beside-character StageHeadpatOverlay");

  console.log("character-touch-interactions-test: ALL PASSED (14/14)");
}

main();
