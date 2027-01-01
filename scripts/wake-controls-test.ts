import assert from "node:assert/strict";
import test from "node:test";
import { storyModelLabel } from "../src/lib/modelConnection";
import { callCharacterChatText, callCharacterChatTextStream } from "../server/scene/modelCalls";
import { requestDailyChroniclePlanDay } from "../src/lib/api";

const request = {
  settings: { textApiType: "custom", textBaseUrl: "https://example.invalid/v1", textApiKey: "fixture", textModel: "demo" },
  messages: [{ role: "user" as const, content: "排日" }], systemPrompt: "", label: "daily-chronicle:plan-day:2",
};

test("排日请求、响应体和对话流不设游戏计时器，漫长等待后仍接受同次结果", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_url: unknown, init: RequestInit) => {
    calls++;
    t.mock.timers.tick(600_000);
    assert.equal(init.signal?.aborted, false);
    if (calls === 1) return Response.json({ dayNumber: 2, events: [] });
    return new Response(new ReadableStream({
      async pull(c) {
        await Promise.resolve();
        t.mock.timers.tick(600_000);
        c.enqueue(new TextEncoder().encode(JSON.stringify({ choices: [{ message: { content: "完成" } }] })));
        c.close();
      },
    }), { headers: { "Content-Type": "application/json" } });
  });
  const payload = { settings: {}, dayNumber: 2 } as Parameters<typeof requestDailyChroniclePlanDay>[0];
  assert.equal((await requestDailyChroniclePlanDay(payload, new AbortController().signal)).dayNumber, 2);
  assert.equal(await callCharacterChatText(request), "完成");
  assert.equal(await callCharacterChatTextStream(request), "完成");
  assert.equal(calls, 3);
});

test("故事书只显示模型与域名，不回显路径、查询参数、用户信息或误填的密钥", () => {
  const config = { textApiType: "custom", textModel: "example/flash-4", textBaseUrl: "https://demo:pass@example.org/private?token=hidden" };
  assert.equal(storyModelLabel(config), "example/flash-4 · example.org");
  assert.equal(storyModelLabel({ ...config, textModel: "sk-example" }), "example.org");
  assert.equal(storyModelLabel({ ...config, textBaseUrl: "invalid" }), "example/flash-4");
});

test("明确的 HTTP 错误立即结束，不等错误正文、不重试或改参数重发", { timeout: 3000 }, async (t) => {
  for (const status of [400, 404, 422, 429, 502, 503]) {
    let cancelled = 0;
    const mocked = t.mock.method(globalThis, "fetch", async () => new Response(
      new ReadableStream({ cancel() { cancelled++; } }), { status },
    ));
    for (const send of [callCharacterChatText, callCharacterChatTextStream]) {
      await assert.rejects(send(request), new RegExp(String(status)));
    }
    assert.equal(mocked.mock.callCount(), 2);
    assert.equal(cancelled, 2);
    mocked.mock.restore();
  }
});

test("流内错误不能当作成功，空流不能触发第二次计费请求", async (t) => {
  const mocked = t.mock.method(globalThis, "fetch", async () => new Response(
    'data: {"choices":[{"delta":{"content":"还未结束"}}]}\n\ndata: {"error":{"code":502}}\n\n',
  ));
  await assert.rejects(callCharacterChatTextStream(request), /502/);
  mocked.mock.mockImplementation(async () => new Response("data: [DONE]\n\n"));
  await assert.rejects(callCharacterChatTextStream(request), /没有返回内容/);
  assert.equal(mocked.mock.callCount(), 2);
});

test("排日已收到响应头时仍能取消，下一次请求不复用上次信号", async (t) => {
  const controller = new AbortController();
  const payload = { settings: {}, dayNumber: 2 } as Parameters<typeof requestDailyChroniclePlanDay>[0];
  let count = 0;
  t.mock.method(globalThis, "fetch", async (_url: unknown, init: RequestInit) => {
    assert.equal(Boolean(init.signal?.aborted), false);
    if (++count > 1) return Response.json({ dayNumber: 2, events: [] });
    return { ok: true, json: () => new Promise((_, reject) => {
      init.signal!.addEventListener("abort", () => reject(init.signal!.reason));
      controller.abort();
    }) };
  });
  await assert.rejects(requestDailyChroniclePlanDay(payload, controller.signal), { name: "AbortError" });
  assert.equal((await requestDailyChroniclePlanDay(payload)).dayNumber, 2);
  assert.equal(count, 2);
});
