// RULES T22 (2026-11-24): every region says whether its light follows the
// world time. Worlds planned before this (or by the background planner) have
// no answer yet, so one text call decides it for all such regions at once.
import type { Express } from "express";
import { cleanText, hasUsableScenarioTextModel, generateScenarioJsonObjectWithAudit } from "./scenarioUtils";

type LightingRequest = {
  world: { title: string; sourceName: string; overview: string; timeOfDay: string };
  regions: Array<{ id: string; name: string; layerName: string; description: string }>;
};

export const regionLightingJsonSchema = {
  type: "object", additionalProperties: false, required: ["regions"],
  properties: {
    regions: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["id", "lightMode", "fixedLight"],
        properties: {
          id: { type: "string" },
          lightMode: { type: "string", enum: ["world", "fixed"] },
          fixedLight: { type: "string" },
        },
      },
    },
  },
};

export function cleanRegionLightingRequest(body: any): LightingRequest {
  const text = (value: unknown, max: number) => cleanText(value, max);
  return {
    world: {
      title: text(body?.world?.title, 120), sourceName: text(body?.world?.sourceName, 160),
      overview: text(body?.world?.overview, 1600), timeOfDay: text(body?.world?.timeOfDay, 40),
    },
    regions: (Array.isArray(body?.regions) ? body.regions : []).slice(0, 80).map((region: any) => ({
      id: text(region?.id, 80), name: text(region?.name, 80),
      layerName: text(region?.layerName, 60), description: text(region?.description, 300),
    })).filter((region: { id: string; name: string }) => region.id && region.name),
  };
}

export function buildRegionLightingPrompt(request: LightingRequest) {
  return `下面是一个世界里的区域。为每个区域判断：这里的光跟不跟着世界的时间变。

世界：${request.world.title || "未命名"}${request.world.sourceName ? `（《${request.world.sourceName}》）` : ""}
世界简介：${request.world.overview || "无"}
世界现在的时刻：${request.world.timeOfDay || "未指定"}

- lightMode：只要那里看得见自然天空或能透过门窗看到外界地球式天光（地表、高空、有窗或敞开门的普通室内），就选 world，哪怕是和神灵、异界有关的地方。只有完全封闭的无窗空间（密室、地窖、机房、地铁隧道、防空洞）、地底/地狱/洞窟，或永远是同一种天色/没有地球式昼夜交替的地方（永远是夜晚/血月、外太空/轨道空间站/宇宙飞船、深海观测站、月面、冥界——即使带有舷窗或观景玻璃，窗外也没有地球昼夜，不限于原作，原创世界同样适用）才选 fixed。是原作里的地方时，按原作里大家印象中的样子判断。
- fixedLight：lightMode 是 fixed 时，一句话写这里一直是什么光、光从哪来，例如“地底照不到阳光，光来自街上的灯笼和岩壁上发光的苔藓”。lightMode 是 world 时写空字符串。

区域：
${JSON.stringify(request.regions)}

每个区域返回一项，id 原样保留。只返回 JSON。`;
}

export function checkRegionLightingResult(raw: any, request: LightingRequest) {
  const { accepted, problems } = sortRegionLightingResult(raw, request);
  if (problems.length) throw new Error(problems[0]);
  return accepted;
}

// Keeps what passed and names what did not, so a retry only asks for the rest.
export function sortRegionLightingResult(raw: any, request: LightingRequest) {
  const byId = new Map((Array.isArray(raw?.regions) ? raw.regions : []).map((item: any) => [cleanText(item?.id, 80), item]));
  const accepted: Array<{ id: string; lightMode: "world" | "fixed"; fixedLight: string }> = [];
  const problems: string[] = [];
  for (const region of request.regions) {
    const item: any = byId.get(region.id);
    if (!item) { problems.push(`区域“${region.name}”没有返回光照`); continue; }
    const fixedLight = cleanText(item.fixedLight, 300);
    if (item.lightMode === "fixed" && !fixedLight) { problems.push(`区域“${region.name}”是固定光却没写光从哪来`); continue; }
    accepted.push(item.lightMode === "fixed"
      ? { id: region.id, lightMode: "fixed" as const, fixedLight }
      : { id: region.id, lightMode: "world" as const, fixedLight: "" });
  }
  return { accepted, problems };
}

export function registerRegionLightingRoute(app: Express) {
  app.post("/api/creator-region-lighting", async (req, res) => {
    const { settings } = req.body || {};
    const request = cleanRegionLightingRequest(req.body);
    if (!request.regions.length || !hasUsableScenarioTextModel(settings)) {
      return res.status(400).json({ error: "没有需要判断光照的区域，或文字模型不可用。" });
    }
    const done = new Map<string, { id: string; lightMode: "world" | "fixed"; fixedLight: string }>();
    let pending = request;
    let prompt = buildRegionLightingPrompt(pending);
    let problems: string[] = [];
    try {
      for (let attempt = 0; attempt < 3 && pending.regions.length; attempt += 1) {
        const audit = await generateScenarioJsonObjectWithAudit(prompt, settings, "creator region lighting", {
          retries: 0, timeoutMs: 120000, transportAttempts: 2, maxCompletionTokens: 6000,
          reasoningEffort: "low", promptId: "creator-region-lighting", webSearch: false,
          jsonSchema: regionLightingJsonSchema,
        });
        const sorted = sortRegionLightingResult(audit.parsed, pending);
        sorted.accepted.forEach(item => done.set(item.id, item));
        problems = sorted.problems;
        pending = { ...request, regions: request.regions.filter(region => !done.has(region.id)) };
        prompt = `${buildRegionLightingPrompt(pending)}${problems.length ? `\n\n上一次的结果没有通过检查：${problems.slice(0, 4).join("；")}。` : ""}`;
      }
      if (pending.regions.length) return res.status(422).json({ error: `区域光照没有通过检查：${problems[0] || "有区域没返回"}` });
      return res.json({ regions: request.regions.map(region => done.get(region.id)) });
    } catch (error: any) {
      return res.status(502).json({ error: `区域光照没有判断出来：${cleanText(error?.message, 600)}` });
    }
  });
}
