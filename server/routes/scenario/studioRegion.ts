// RULES G27: 「生成区域」 in the creator studio. The player writes a loose
// idea; the text model tidies it into a region intro, scenes and the links
// between those scenes. Links to other regions are made later by 「生成连接」.
import type { Express } from "express";
import { creatorPlanningSearchPolicy } from "../../../shared/creatorSearchPolicy";
import { sceneReferenceContext } from "../../scene/sceneReferenceContext";
import { currentCreatorKnowledge, creatorResearchAllowsWebSearch } from "../../creatorResearch";
import { cleanText, hasUsableScenarioTextModel, generateScenarioJsonObjectWithAudit } from "./scenarioUtils";

const sceneSchema = {
  type: "object", additionalProperties: false,
  required: ["name", "description", "spaceType", "role", "lightMode", "fixedLight"],
  properties: {
    name: { type: "string" },
    description: { type: "string" },
    spaceType: { type: "string" },
    role: { type: "string", enum: ["home", "market", "transit", "safe", "danger", "service", "landmark", "other"] },
    lightMode: { type: "string", enum: ["world", "fixed"] },
    fixedLight: { type: "string" },
  },
};

export const studioRegionJsonSchema = {
  type: "object", additionalProperties: false,
  required: ["description", "lightMode", "fixedLight", "scenes", "links"],
  properties: {
    description: { type: "string" },
    lightMode: { type: "string", enum: ["world", "fixed"] },
    fixedLight: { type: "string" },
    scenes: { type: "array", items: sceneSchema },
    links: { type: "array", items: { type: "array", items: { type: "integer" } } },
  },
};

type RegionRequest = {
  mode: "generate" | "relocate";
  world: { title: string; sourceMode: string; sourceName: string; overview: string; setting: string };
  layer: { name: string; kind: string; relation: string };
  region: { name: string; idea: string; currentIntro: string };
  otherRegionNames: string[];
  currentScenes: Array<{ name: string; description: string; spaceType: string; role: string }>;
  fromLayerName: string;
};

const KIND_LABEL: Record<string, string> = {
  surface: "地表", upper: "上方的一层（天空、高处、楼上）", underground: "下方的一层（地底、地下室、楼下）",
  interior: "某处建筑或空间的内部", special: "特殊空间（异界、梦境等）",
};

export function buildStudioRegionPrompt(input: RegionRequest) {
  const source = input.world.sourceMode === "fanwork" && input.world.sourceName
    ? `这个世界取自作品《${input.world.sourceName}》，地名和设定按原作来。` : "这是一个原创世界。";
  const relocate = input.mode === "relocate";
  return `你在帮创作者搭一个可以探索的游戏世界。世界由区域组成，区域里有几个能走进去的场景。
${relocate ? `这个区域原来是按“${input.fromLayerName}”写的，现在被放到了“${input.layer.name}”。请按新位置改写它和它的场景里跟位置有关的部分：高度、四周看得见的景色、是不是室内、光从哪来。场景是什么、有什么、叫什么尽量不变。场景的数量和顺序必须和原来一样，原样返回原来的连接。` : `请把创作者写的想法整理成这个区域的正式介绍，再设计区域里的场景和场景之间怎么走。`}

世界：${input.world.title || "未命名"}。${source}
世界概况：${input.world.overview || "无"}
世界设定：${input.world.setting || "无"}
这个区域在：${input.layer.name}（${KIND_LABEL[input.layer.kind] || input.layer.kind}）
区域名：${input.region.name}
${relocate ? "" : `创作者的想法（原话，可能很随意）：${input.region.idea || "无"}`}
${input.region.currentIntro ? `${relocate ? "原来的区域介绍" : "创作者已经改过的区域介绍（以它为准）"}：${input.region.currentIntro}` : ""}
${input.currentScenes.length ? `${relocate ? "原来的场景" : "现有场景（可参考）"}：${JSON.stringify(input.currentScenes)}` : ""}
世界里已有的其他区域（不要重复它们的内容）：${input.otherRegionNames.join("、") || "无"}

要求：
- description：区域的正式介绍，两到四句。写这里是什么地方、什么样子、谁在这里、平常发生什么。不要照抄创作者的原话，不写“具体你安排”这类话，不写创作者、玩家、游戏、生成这些词。
- scenes：区域里能走进去的场景，通常 3 到 7 个，区域大就多、小就少；创作者想法里说了数量就照办，最多 9 个。名字短，像地名。
- 每个场景的 description 写一两句：这是什么场所、做什么用、有什么特点。只写场所本身，不写从哪里来、通向哪里、旁边是哪个区域。
- spaceType：普通人一听就懂的空间类型，写明室内或室外，例如“室外的石板广场”“室内的小书房”。
- role 从 home、market、transit、safe、danger、service、landmark、other 里选一个：路口、门口、通道选 transit，地标选 landmark，住处选 home。
- links：场景之间能直接走过去的组合，用场景在 scenes 里的序号（从 0 开始）两两配对，例如 [[0,1],[1,2]]。全部场景都要连通。路口、大厅这类公共空间连得多，卧室、仓库这类只连一处。一个场景最多连 3 个别的场景。
- lightMode（区域级与每个场景级）：判断这里的光跟不跟着世界 24 小时时间变化。室外以及有窗或能看见外界自然天光的室内（例如书店、茶室、走廊、大厅、落地窗公寓、玻璃温室）选 world；只有完全封闭的无窗室内（密室、地窖、无窗书库、服务器机房、地下金库）、地底/洞窟/地铁隧道/防空洞，或永远是同一种天色/没有地球式昼夜交替的地方（外太空/轨道空间站/飞船、深海观测站、月面、冥界、永夜——即使有舷窗或观景玻璃也算 fixed，不限于原作，原创世界同样适用）选 fixed。即使在 world 区域里，个别完全封闭的无窗房间或地下室也可单独标成 fixed。
- fixedLight（区域级与每个场景级）：当对应的 lightMode 是 fixed 时，一句话写这里一直是什么光、光从哪来，例如“地底照不到阳光，光来自岩壁上发光的苔藓，是幽幽的蓝绿色”；lightMode 是 world 时写空字符串。
只返回 JSON。`;
}

function cleanRequest(body: any): RegionRequest {
  const text = (value: unknown, max: number) => cleanText(value, max);
  const scenes = Array.isArray(body?.currentScenes) ? body.currentScenes.slice(0, 9) : [];
  return {
    mode: body?.mode === "relocate" ? "relocate" : "generate",
    world: {
      title: text(body?.world?.title, 120), sourceMode: text(body?.world?.sourceMode, 40),
      sourceName: text(body?.world?.sourceName, 160), overview: text(body?.world?.overview, 2400),
      setting: text(body?.world?.setting, 1600),
    },
    layer: { name: text(body?.layer?.name, 60) || "地表", kind: text(body?.layer?.kind, 20) || "surface", relation: text(body?.layer?.relation, 20) },
    region: { name: text(body?.region?.name, 80), idea: text(body?.region?.idea, 2000), currentIntro: text(body?.region?.currentIntro, 900) },
    otherRegionNames: (Array.isArray(body?.otherRegionNames) ? body.otherRegionNames : []).map((name: unknown) => text(name, 80)).filter(Boolean).slice(0, 80),
    currentScenes: scenes.map((scene: any) => ({
      name: text(scene?.name, 80), description: text(scene?.description, 600),
      spaceType: text(scene?.spaceType, 160), role: text(scene?.role, 20),
    })),
    fromLayerName: text(body?.fromLayerName, 60),
  };
}

export function checkStudioRegionResult(raw: any, request: RegionRequest) {
  const scenes = Array.isArray(raw?.scenes) ? raw.scenes : [];
  if (!cleanText(raw?.description, 900)) throw new Error("没有返回区域介绍");
  if (!scenes.length || scenes.length > 9) throw new Error(`场景数量 ${scenes.length} 不在 1 到 9 之间`);
  const names = scenes.map((scene: any) => cleanText(scene?.name, 80));
  if (names.some((name: string) => !name) || new Set(names).size !== names.length) throw new Error("场景名为空或重复");
  if (request.mode === "relocate" && scenes.length !== request.currentScenes.length) throw new Error("改写后场景数量变了");
  if (raw?.lightMode === "fixed" && !cleanText(raw?.fixedLight, 300)) throw new Error("固定光却没有写光从哪来");
  const links = (Array.isArray(raw?.links) ? raw.links : []).filter((pair: unknown) => Array.isArray(pair) && pair.length === 2
    && pair.every(index => Number.isInteger(index) && index >= 0 && index < scenes.length) && pair[0] !== pair[1]);
  return {
    description: cleanText(raw.description, 700),
    lightMode: raw.lightMode === "fixed" ? "fixed" as const : "world" as const,
    fixedLight: raw.lightMode === "fixed" ? cleanText(raw.fixedLight, 300) : "",
    scenes: scenes.map((scene: any) => {
      const sceneMode = scene?.lightMode === "fixed" ? "fixed" as const : "world" as const;
      const sceneFixedLight = sceneMode === "fixed" ? cleanText(scene?.fixedLight, 300) : "";
      return {
        name: cleanText(scene.name, 80), description: cleanText(scene.description, 600),
        spaceType: cleanText(scene.spaceType, 160), role: cleanText(scene.role, 20) || "other",
        ...(sceneMode === "fixed" && sceneFixedLight ? { lightMode: "fixed" as const, fixedLight: sceneFixedLight } : {}),
      };
    }),
    links: links as Array<[number, number]>,
  };
}

export function registerStudioRegionRoute(app: Express) {
  app.post("/api/creator-studio-region", studioRegionHandler(false));
}

// Both creation entries use the same validation, research and single repair budget.
export function studioRegionHandler(newLayer: boolean): import("express").RequestHandler {
  return async (req, res) => {
    const { settings } = req.body || {};
    const request = cleanRequest(req.body);
    if (!request.region.name || !hasUsableScenarioTextModel(settings)) {
      return res.status(400).json({ error: "请先写区域名，并确认文字模型可用。" });
    }
    if (request.mode === "generate" && !request.region.idea && !request.region.currentIntro) {
      return res.status(400).json({ error: "请先写一句这个区域大概是什么样。" });
    }
    if (request.mode === "relocate" && !request.currentScenes.length) {
      return res.status(400).json({ error: "这个区域还没有场景，直接生成区域就好。" });
    }
    const search = request.mode === "generate" && creatorPlanningSearchPolicy(
      request.region.idea, creatorResearchAllowsWebSearch(req.body.allowWebSearch),
    ) !== "off";
    const base = buildStudioRegionPrompt(request) + (newLayer ? "\n请顺带填写 layerName：如果设定足以概括整个新层，给一个简短名称，否则填空字符串。" : "");
    const context = sceneReferenceContext(currentCreatorKnowledge(), `${request.region.name} ${request.region.idea}`, search);
    let prompt = [base, context].filter(Boolean).join("\n");
    const jsonSchema = newLayer ? { ...studioRegionJsonSchema, required: [...studioRegionJsonSchema.required, "layerName"],
      properties: { ...studioRegionJsonSchema.properties, layerName: { type: "string" } } } : studioRegionJsonSchema;
    let lastError = "";
    try {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const audit = await generateScenarioJsonObjectWithAudit(prompt, settings, "creator studio region", {
          retries: 0, timeoutMs: 180000, transportAttempts: 2, maxCompletionTokens: 5000,
          reasoningEffort: "medium", promptId: "creator-studio-region", webSearch: search && attempt === 0, jsonSchema,
        });
        try {
          const region = checkStudioRegionResult(audit.parsed, request);
          return res.json({ region: newLayer ? { ...region, suggestedLayerName: cleanText(audit.parsed?.layerName, 60) } : region,
            attempts: attempt + 1 });
        } catch (error) {
          lastError = error instanceof Error ? error.message : String(error);
          prompt = `${base}\n上一稿：${JSON.stringify(audit.parsed).slice(0, 12000)}\n上一次的结果没有通过检查：${lastError}。请改正后重新返回完整 JSON。`;
        }
      }
      return res.status(422).json({ error: `生成的区域没有通过检查，未写入：${lastError}` });
    } catch (error: any) {
      return res.status(502).json({ error: `区域没有生成，原工程未改变：${cleanText(error?.message, 600)}` });
    }
  };
}
