import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildNativeChatPromptAndMessages, getDialoguePromptIdForEntityKind } from "../server/scene/director";
import { buildProactiveGreetingPrompt } from "../server/scene/proactiveGreeting";
import { applyRuntimePromptPatches } from "../server/runtimePromptPatches";
import { getAiRulebookPatchId } from "../shared/aiContentRules";
import { DIALOGUE_STYLES, type DialogueStyle } from "../shared/dialogueLength";
import { DialogueStyleControl } from "../src/components/DialogueStyleControl";
import { loadSettings, saveSettings, SETTINGS_STORAGE_KEY } from "../src/lib/storage";

const actor = { id: "a", name: "小雪", characterSetting: "说话很轻。" };
const person = { ...actor, characterId: actor.id, kind: "character", stageSlot: "center" };
function prompt(settings: Record<string, unknown>, overrides = {}) {
  const { systemPrompt } = buildNativeChatPromptAndMessages({
    settings, scenarioTitle: "小镇", interactionKind: "dialogue", currentScene: { id: "s", title: "广场" },
    sceneEventParticipants: [person], worldCharacters: { a: actor }, stageHarness: { mode: "player_turn" }, ...overrides,
  });
  return applyRuntimePromptPatches(settings, systemPrompt, {
    target: "text", promptId: getDialoguePromptIdForEntityKind("character"), liveDialogue: true, rulebookInsertBefore: "<world>",
  });
}

const expected = { conversation: /台词能听出的情绪/, minimal: /不铺景、不写旁白/, narrative: /穿插在对话里/ };
for (const dialogueStyle of Object.keys(DIALOGUE_STYLES) as DialogueStyle[]) {
  test(`${dialogueStyle}：初见、招呼、群聊、字数覆盖和摸头例外`, () => {
    const settings = { dialogueStyle };
    const greeting = buildProactiveGreetingPrompt({
      settings, encounterKind: "stationed", scenarioTitle: "小镇", sceneId: "s", locationName: "广场", character: actor,
    }).systemPrompt;
    const group = prompt(settings, { selectedSceneEventParticipantId: "__all__",
      sceneEventParticipants: [person, { ...person, id: "b", characterId: "b", name: "小夏" }] });
    assert.match(group, /每次切换发言人/);
    assert.match(prompt(settings), /主动用第一人称介绍自己/);
    for (const text of [prompt(settings), group, greeting]) {
      assert.match(text, expected[dialogueStyle]);
      assert.match(text, /绝不替来访者说话/);
      assert.doesNotMatch(text, /第一次到某处可以多写|周围发生的事.*补足|可以自然用一两句旁白/);
      if (dialogueStyle === "minimal") assert.doesNotMatch(text, /至少 400 字/);
      else assert.match(text, /至少 400 字/);
    }
    const custom = prompt({ ...settings, dialogueCharTarget: 85, runtimePromptPatches: [
      { id: getAiRulebookPatchId("world-writing"), mode: "append", content: "保留方言" },
    ] });
    assert.match(custom, /至少 85 字/);
    assert.match(custom, /保留方言/);
    assert.doesNotMatch(custom, /周围发生的事.*补足/);
    const pat = prompt({ ...settings, dialogueCharTarget: 85 }, { stageHarness: { mode: "player_turn", headpatReply: true } });
    assert.match(pat, /一两句话也可以/);
    assert.doesNotMatch(pat, /至少 (85|400) 字/);
    const html = renderToStaticMarkup(createElement(DialogueStyleControl, { value: dialogueStyle, target: 85, onChange: () => {} }));
    assert.ok(html.includes("85 字起。"));
    assert.equal(html.match(/aria-pressed="true"/g)?.length, 1);
    assert.ok(html.includes(DIALOGUE_STYLES[dialogueStyle].hint));
  });
}

test("旧配置及无效值回落到对话为主，切换后重读不丢失选择和字数", () => {
  assert.equal(prompt({}), prompt({ dialogueStyle: "conversation" }));
  assert.equal(prompt({ dialogueStyle: "bad input" }), prompt({}));
  const records = new Map<string, string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, value: string) => records.set(key, value),
  } });
  try {
    records.set(SETTINGS_STORAGE_KEY, JSON.stringify({ dialogueCharTarget: 85 }));
    const old = loadSettings();
    assert.equal(old.dialogueStyle, "conversation");
    assert.ok(saveSettings({ ...old, dialogueStyle: "minimal" }));
    assert.equal(loadSettings().dialogueStyle, "minimal");
    assert.equal(loadSettings().dialogueCharTarget, 85);
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
