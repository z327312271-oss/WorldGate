import assert from "node:assert/strict";
import { test } from "node:test";
import { dialogueCastForRequest, readDialogueStream } from "../src/lib/dialogueStream";
import { normalizeSceneEventParticipantList } from "../server/scene/worldState";
import { callCharacterChatTextStream } from "../server/scene/modelCalls";

const bytes = (s: string) => new TextEncoder().encode(s);
const delta = (text: string) => JSON.stringify({ type: "delta", text }) + "\r\n";
const final = JSON.stringify({ type: "final", result: { text: "正文", settled: false } });
const tick = () => new Promise(resolve => setImmediate(resolve));
function open() {
  let input!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(controller) { input = controller; } });
  const updates: string[] = [];
  const abort = new AbortController();
  const result = readDialogueStream(body, value => updates.push(value), abort.signal);
  return { input, updates, result, abort };
}

test("same director data without sending local portrait bytes", () => {
  const art = "data:image/png;base64," + "a".repeat(50000);
  const cast = [{ id: "p", name: "南屿", kind: "character" as const, characterId: "n", visualUrl: art,
    portraitOptions: [{id: "m", label: "笑", image: art, cutoutImage: art, mood: "开心", note: "微笑"}] }];
  const compact = dialogueCastForRequest(cast);
  assert.deepEqual(normalizeSceneEventParticipantList(cast), normalizeSceneEventParticipantList(compact));
  assert.ok(!JSON.stringify(compact).includes(art));
  assert.equal(cast[0].visualUrl, art);
});

test("immediate first text, split UTF-8, coalesced burst, final without newline", async () => {
  const { input, updates, result } = open();
  const first = bytes(delta("渡口"));
  input.enqueue(first.slice(0, -6));
  input.enqueue(first.slice(-6));
  await tick();
  assert.deepEqual(updates, ["渡口"]);
  input.enqueue(bytes(Array.from({ length: 300 }, (_, i) => delta("渡口" + i)).join("")));
  await tick();
  assert.deepEqual(updates, ["渡口", "渡口299"]);
  input.enqueue(bytes(delta("渡口299") + final));
  input.close();
  assert.deepEqual(await result, { text: "正文", settled: false });
  assert.equal(updates.length, 2);
});

test("final flushes even in hidden tabs; no stale callbacks after abort or failure", async () => {
  const old = [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame] as const;
  const frames = new Map<number, FrameRequestCallback>();
  globalThis.requestAnimationFrame = f => { frames.set(1, f); return 1; };
  globalThis.cancelAnimationFrame = id => { frames.delete(id); };
  try {
    for (const end of ["success", "error", "abort", "truncated"]) {
      const { input, updates, result, abort } = open();
      const text = "开".repeat(28);
      input.enqueue(bytes(delta(text)));
      input.enqueue(bytes(delta(text + "一")));
      input.enqueue(bytes(delta(text + "二")));
      await tick();
      assert.deepEqual(updates, [text]);
      assert.equal(frames.size, 1);
      if (end === "success") {
        input.enqueue(bytes(final + "\n"));
        assert.equal((await result).text, "正文");
        assert.deepEqual(updates, [text, text + "二"]);
      } else {
        if (end === "abort") abort.abort();
        if (end === "error") input.enqueue(bytes('{"type":"error","error":"中断"}\n'));
        input.close();
        await assert.rejects(result, /中断|aborted|提前结束/);
        assert.deepEqual(updates, [text]);
      }
      assert.equal(frames.size, 0);
    }
  } finally { [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame] = old; }
});

test("upstream [DONE] finishes the turn even when relay keeps sending heartbeats", async () => {
  const old = globalThis.fetch;
  let canceled = false;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(bytes('data: {"choices":[{"delta":{"content":"你好"}}]}\n\ndata: [DO'));
      c.enqueue(bytes('NE]\n\ndata: {"choices":[{"delta":{"content":"不能出现"}}]}\n\n'));
    },
    cancel() { canceled = true; },
  });
  globalThis.fetch = async () => new Response(body, {headers: {"Content-Type":"text/event-stream"}});
  try {
    const reply = await callCharacterChatTextStream({
      settings: {textApiType:"custom", textModel:"mock", textBaseUrl:"https://offline.invalid/v1", textApiKey:"fixture"},
      label:"test",systemPrompt:"",messages:[{role:"user",content:"你好"}],
    });
    assert.equal(reply,"你好");
    assert.equal(canceled,true);
  } finally { globalThis.fetch = old; }
});
