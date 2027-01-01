import type { Express } from "express";
import {
  extractChatCompletionText,
  fetchWithRetry,
  jsonHeaders,
  normalizeTokenStationModelAlias,
  resolveChatCompletionsUrl,
  resolveResponsesUrl,
  safeFetchJson,
} from "../providerUtils";
import { applyRuntimePromptPatches } from "../runtimePromptPatches";
import { prepareModelReferenceImage } from "../modelReferenceImage";

const MAX_IMAGE_DATA_URL_BYTES = 40 * 1024 * 1024;
const MAX_REFERENCE_DATA_URL_BYTES = 48 * 1024 * 1024;

type ScenarioImageReference = {
  image: string;
  useStyle: boolean;
  useElements: boolean;
  note?: string;
};

type GeneratedScenarioCard = {
  title: string;
  description: string;
  playerIdentity?: string;
  startingLocation?: string;
  seedLocations?: string[];
  mainObjective?: string;
  systemPrompt: string;
  imagePrompt: string;
};

function isImageDataUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\r\n]+$/i.test(value)
  );
}

function parseModelJson(rawText: string): any {
  const clean = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(clean);
  } catch {
    const start = clean.indexOf("{");
    const end = clean.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(clean.slice(start, end + 1));
    }
    throw new Error("Model did not return valid JSON.");
  }
}

function normalizeGeneratedCard(raw: any): GeneratedScenarioCard {
  const title = typeof raw?.title === "string" ? raw.title.trim() : "";
  const description =
    typeof raw?.description === "string" ? raw.description.trim() : "";
  const systemPrompt =
    typeof raw?.systemPrompt === "string" ? raw.systemPrompt.trim() : "";
  const imagePrompt =
    typeof raw?.imagePrompt === "string" ? raw.imagePrompt.trim() : "";
  const playerIdentity =
    typeof raw?.playerIdentity === "string" ? raw.playerIdentity.trim() : "";
  const startingLocation =
    typeof raw?.startingLocation === "string" ? raw.startingLocation.trim() : "";
  const seedLocations = Array.isArray(raw?.seedLocations)
    ? raw.seedLocations
        .map((item: unknown) => String(item || "").trim())
        .filter(Boolean)
        .slice(0, 12)
    : [];
  const mainObjective =
    typeof raw?.mainObjective === "string" ? raw.mainObjective.trim() : "";

  if (!title || !description || !systemPrompt || !imagePrompt) {
    throw new Error("Model response missed title, description, systemPrompt, or imagePrompt.");
  }

  return {
    title,
    description,
    playerIdentity,
    startingLocation,
    seedLocations,
    mainObjective,
    systemPrompt,
    imagePrompt,
  };
}

function looksLikeVisionUnsupported(error: unknown): boolean {
  const message = String(error instanceof Error ? error.message : error).toLowerCase();
  return (
    message.includes("image_url") ||
    message.includes("input_image") ||
    message.includes("vision") ||
    message.includes("multimodal") ||
    message.includes("unsupported") ||
    message.includes("does not support") ||
    message.includes("not support") ||
    message.includes("invalid content type")
  );
}

function normalizeReferences(image: unknown, references: unknown): ScenarioImageReference[] {
  if (Array.isArray(references)) {
    return references
      .map((reference: any) => ({
        image: reference?.image,
        useStyle: Boolean(reference?.useStyle),
        useElements: Boolean(reference?.useElements),
        note: typeof reference?.note === "string" ? reference.note.trim().slice(0, 500) : "",
      }))
      .filter(
        (reference) =>
          isImageDataUrl(reference.image) &&
          (reference.useStyle || reference.useElements),
      );
  }

  if (isImageDataUrl(image)) {
    return [{ image, useStyle: true, useElements: true, note: "" }];
  }

  return [];
}

function buildScenarioFromImagePrompt(parts: {
  title?: string;
  description?: string;
  references: ScenarioImageReference[];
}) {
  const referenceLines = parts.references
    .map((reference, index) => {
      const usage = [
        reference.useStyle ? "reference visual style only" : "",
        reference.useElements ? "reference concrete content elements only" : "",
      ]
        .filter(Boolean)
        .join("; ");
      return `Image ${index + 1}: ${usage || "no selected usage"}. User note: ${
        reference.note || "none"
      }`;
    })
    .join("\n");

  return `
You are generating a playable scenario/world card for an AI interactive story / explorable scene platform.

The user may upload multiple reference images. For each image, obey its selected usage:
- If an image is marked "reference visual style", extract ONLY style: linework, rendering method, color grading, lighting design, perspective, brush texture, finish level, composition density, anime/realistic/stylized degree, and overall visual taste. Do NOT copy concrete objects, places, props, characters, signs, costumes, or story content from style-only images.
- If an image is marked "reference concrete content elements", extract ONLY content elements: places, props, architecture, character archetypes, clothing, creatures, UI-readable signs, spatial layout, and story objects. Do NOT copy its rendering style unless it is also marked for style.
- If both are selected, use both, but keep the two layers mentally separate.
- Follow user notes for each image.

Reference image usage list:
${referenceLines}

User text input, optional:
- Title: ${parts.title || "not provided"}
- Description: ${parts.description || "not provided"}

Generate a complete playable card. This is not a single static character card. The card must support exploration, region selection, observe/enter/custom actions, reusable locations, and future scene generation.
Also generate the generic world-card game structure separately from the long systemPrompt:
- playerIdentity: who the player is, why they can act, and why they explore.
- startingLocation: a concrete first location suitable for the opening scene.
- seedLocations: reusable built-in location seeds that can anchor future generated scenes.
- mainObjective: the player's short-term motive and playable goal.

Keep the generated fields separated:
- playerIdentity, startingLocation, seedLocations, and mainObjective are structured card fields. Do not hide them only inside systemPrompt.
- systemPrompt is the playable world layer. It may use concrete elements only from images marked for element reference, then expand them into locations, conflicts, interaction rules, and exploration hooks.
- imagePrompt 只写图片的整体画风、光线、颜色和材料感，用一两句自然中文表达。不要写用途、故事、能力、数值或后续安排。

Output must be legal JSON only. No Markdown. No explanation:
{
  "title": "中文卡名，短而可识别",
  "description": "中文首页卡片简介，说明世界气质、玩家处境和可探索方向，80-160字",
  "playerIdentity": "中文，1-3句。玩家是谁、职业/处境/能力是什么，为什么会探索这个世界。",
  "startingLocation": "中文。具体开局地点，能直接作为第一张场景图的地点。",
  "seedLocations": ["中文地点种子 1", "中文地点种子 2", "中文地点种子 3", "中文地点种子 4", "中文地点种子 5"],
  "mainObjective": "中文，1-2句。玩家短期要达成什么，为什么要继续行动。",
  "systemPrompt": "中文，300-600字。作为互动叙事/可探索场景平台的世界、角色、实体和规则设定，不要写成单张静态角色卡，也不要默认成任何固定类型。这里可以吸收被标记为元素参考的图片内容，但不要把纯画风参考图里的具体物件写成世界设定。要包含玩家初始处境、可探索目标、潜在冲突、人物或势力关系、场景互动方式。",
  "imagePrompt": "中文，1-2句。用口语说清画风、光线、颜色和材料感。"
}
`;
}

export function registerScenarioImageRoutes(app: Express) {
  app.post("/api/generate-scenario-from-image", async (req, res) => {
    const { image, references, title, description, settings } = req.body || {};
    const normalizedReferences = normalizeReferences(image, references);

    if (normalizedReferences.length === 0) {
      return res.status(400).json({ error: "请至少上传一张有效图片。" });
    }

    const totalImageBytes = normalizedReferences.reduce(
      (total, reference) => total + Buffer.byteLength(reference.image, "utf8"),
      0,
    );
    if (
      normalizedReferences.some(
        (reference) => Buffer.byteLength(reference.image, "utf8") > MAX_IMAGE_DATA_URL_BYTES,
      ) ||
      totalImageBytes > MAX_REFERENCE_DATA_URL_BYTES
    ) {
      return res.status(413).json({
        error: "参考图过大。请单张控制在 12MB 左右以内，总量控制在 28MB 左右以内。",
      });
    }

    if (
      settings?.textApiType !== "custom" ||
      !settings?.textBaseUrl ||
      !settings?.textApiKey ||
      !settings?.textModel
    ) {
      return res.status(400).json({
        error: "请先在引擎与 API 设置里配置可用的文本模型，并确保该模型支持图片理解。",
      });
    }

    const modelReferences = await Promise.all(
      normalizedReferences.map(async (reference, index) => ({
        ...reference,
        image: await prepareModelReferenceImage(
          reference.image,
          `scenario image card reference ${index + 1}`,
        ),
      })),
    );

    const textModel =
      normalizeTokenStationModelAlias(settings.textBaseUrl, settings.textModel) ||
      settings.textModel;
    const prompt = applyRuntimePromptPatches(settings, buildScenarioFromImagePrompt({
      title: typeof title === "string" ? title : "",
      description: typeof description === "string" ? description : "",
      references: modelReferences,
    }), {
      target: "text",
      promptId: "world-card-creator",
      label: "scenario image card generation",
    });
    const chatImageParts = modelReferences.map((reference) => ({
      type: "image_url",
      image_url: { url: reference.image },
    }));
    const responseImageParts = modelReferences.map((reference) => ({
      type: "input_image",
      image_url: reference.image,
    }));

    try {
      const response = await fetchWithRetry(
        resolveChatCompletionsUrl(settings.textBaseUrl),
        {
          method: "POST",
          headers: jsonHeaders(settings.textApiKey),
          body: JSON.stringify({
            model: textModel,
            messages: [
              {
                role: "user",
                content: [{ type: "text", text: prompt }, ...chatImageParts],
              },
            ],
          }),
        },
        {
          label: "scenario image card generation",
          retries: 1,
          retryDelayMs: 1500,
          timeoutMs: 120000,
          retryStatuses: [429, 503],
        },
      );

      const data = await safeFetchJson(response, "scenario image card API");
      const rawText = extractChatCompletionText(data);
      const card = normalizeGeneratedCard(parseModelJson(rawText));
      return res.json(card);
    } catch (chatError) {
      try {
        const response = await fetchWithRetry(
          resolveResponsesUrl(settings.textBaseUrl),
          {
            method: "POST",
            headers: jsonHeaders(settings.textApiKey),
            body: JSON.stringify({
              model: textModel,
              input: [
                {
                  role: "user",
                  content: [{ type: "input_text", text: prompt }, ...responseImageParts],
                },
              ],
            }),
          },
          {
            label: "scenario image card responses generation",
            retries: 1,
            retryDelayMs: 1500,
            timeoutMs: 120000,
            retryStatuses: [429, 503],
          },
        );

        const data = await safeFetchJson(response, "scenario image card responses API");
        const rawText = extractChatCompletionText(data);
        const card = normalizeGeneratedCard(parseModelJson(rawText));
        return res.json(card);
      } catch (responsesError) {
        console.error("Scenario image card generation failed:", {
          chatError,
          responsesError,
        });
        if (
          looksLikeVisionUnsupported(chatError) ||
          looksLikeVisionUnsupported(responsesError) ||
          String(chatError).includes("400") ||
          String(responsesError).includes("400")
        ) {
          return res.status(400).json({
            error: "当前文本模型不支持图片理解，请在引擎与 API 设置中更换支持视觉输入的模型。",
          });
        }

        return res.status(502).json({
          error:
            responsesError instanceof Error
              ? responsesError.message
              : "图片生成角色/场景卡失败，请稍后重试。",
        });
      }
    }
  });
}
