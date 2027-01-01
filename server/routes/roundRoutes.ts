import type { Express } from "express";
import JSZip from "jszip";
import sharp from "sharp";
import { getAi } from "../ai";
import {
  resolveImageQuality,
  authHeaders,
  appendImage2GlobalQualityPrompt,
  buildPromptImageRequest,
  fetchProviderRequest,
  fetchWithRetry,
  extractChatCompletionText,
  jsonHeaders,
  normalizeTokenStationModelAlias,
  resolveChatCompletionsUrl,
  resolveImageEditsUrl,
  resolveResponsesUrl,
  safeFetchJson,
} from "../providerUtils";
import { applyRuntimePromptPatches } from "../runtimePromptPatches";
import { prepareModelReferenceImage } from "../modelReferenceImage";
import { IMAGE_STYLE_REFERENCE_INPUTS_ENABLED } from "../../src/lib/imagePromptRules";
import { DEFAULT_IMAGE_MODEL } from "../../src/config/defaultSettings";

const fallbackVisualHint =
  "The correct action is suggested by a clear environmental clue in the final image: light, scratches, footprints, object placement, or a character gaze points toward the right choice.";

const validOptionIcons = new Set([
  "DoorOpen",
  "Eye",
  "Footprints",
  "MessageCircle",
  "Search",
  "Shield",
  "Sword",
]);

const enforcedChoiceGateOptionFallbacks = [
  { iconName: "Eye", label: "观察线索" },
  { iconName: "Search", label: "检查细节" },
  { iconName: "Footprints", label: "追踪痕迹" },
  { iconName: "DoorOpen", label: "推开门扉" },
];

async function encodeOpaqueJpegDataUrl(buffer: Buffer) {
  const jpeg = await sharp(buffer)
    .removeAlpha()
    .jpeg({ quality: 95, chromaSubsampling: "4:4:4" })
    .toBuffer();
  return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
}

async function ensureOpaqueJpegDataUrl(dataUrl: string) {
  const match = String(dataUrl || "").match(/^data:image\/[^;]+;base64,(.+)$/i);
  if (!match) return dataUrl;
  return encodeOpaqueJpegDataUrl(Buffer.from(match[1], "base64"));
}

const enforcedChoiceGateFreeInputLabels = [
  "自由输入",
  "自由行动",
  "自定义输入",
  "自由描述",
  "free input",
  "custom input",
];

const enforcedChoiceGateWrongFeedback =
  "你试了试这个方向，但画面里的线索似乎指向另一处。";

const enforcedChoiceGateSchemaExample = `,
  "interaction": {
    "type": "choice_gate",
    "correctOptionId": "2",
    "visualHint": "The final image hints at the correct action through a blue reflection under the left door and fresh wet footprints leading toward it.",
    "wrongFeedback": {
      "1": "你靠近那里，只听见空洞的回声。线索似乎不在这边。",
      "3": "这个动作让空气轻轻震动了一下，但没有触发任何变化。",
      "4": "你试了试，发现它更像是干扰视线的假象。"
    }
  }`;

const enforcedChoiceGatePromptRules = `

【互动推进模式硬性规则】
- options 必须恰好 4 个，全部是短中文行动标签，每个 label 控制在 2-8 个汉字。
- 4 个 options 里只能有 1 个真正推进剧情的正确选项，其 id 必须写入 interaction.correctOptionId。
- 不要把“自由输入”“自由行动”“自定义输入”作为这 4 个主选项之一；自由输入由前端作为高级 fallback 保留。
- 必须输出 interaction，type 固定为 "choice_gate"。
- interaction.visualHint 是给图片模型使用的隐藏视觉线索，不要在正文里直接告诉玩家答案。
- interaction.wrongFeedback 必须给每个错误选项各写一句短反馈。反馈只表示试探失败，不生成新剧情，不推进主线。
- imagePrompts 必须把 visualHint 自然藏进画面细节里，例如门缝光线、脚印、反光、物品摆放、角色视线、线缆走向、墙面痕迹或空间方向。
- 最后一张图片必须最清晰地包含 visualHint 对应的视觉提示，但不能出现文字标签、箭头、UI、字幕或直接答案。
`;

type ImageReference = {
  url: string;
  summary: string;
};

function collectScenarioReferenceImages(reqBody: any, includeCharacterRef = true) {
  if (!IMAGE_STYLE_REFERENCE_INPUTS_ENABLED) return [];
  const refs = [
    ...(Array.isArray(reqBody?.scenarioRefImages) ? reqBody.scenarioRefImages : []),
    reqBody?.scenarioRefImage,
    includeCharacterRef ? reqBody?.scenarioCharRefImage : undefined,
  ];
  const used = new Set<string>();
  return refs
    .map((ref) => String(ref || "").trim())
    .filter(Boolean)
    .filter((ref) => {
      const key = ref.toLowerCase();
      if (used.has(key)) return false;
      used.add(key);
      return true;
    })
    .slice(0, 4);
}

function collectRecentImageReferences(gameHistory: any[], fallbackUrl?: string): ImageReference[] {
  const refs: ImageReference[] = [];

  if (Array.isArray(gameHistory)) {
    for (let r = gameHistory.length - 1; r >= 0 && refs.length < 3; r--) {
      const historicalRound = gameHistory[r];
      const images = Array.isArray(historicalRound?.images)
        ? historicalRound.images.filter(Boolean)
        : [];
      if (images.length === 0) continue;

      const summary = Array.isArray(historicalRound?.segments)
        ? historicalRound.segments
            .map((segment: any) => segment?.text)
            .filter(Boolean)
            .join(" ")
            .slice(0, 500)
        : "";

      refs.push({
        url: images[images.length - 1],
        summary: summary || historicalRound?.title || `Previous round ${r + 1}`,
      });
    }
  }

  if (refs.length === 0 && fallbackUrl) {
    refs.push({
      url: fallbackUrl,
      summary: "Previous scene image.",
    });
  }

  return refs.reverse();
}

function firstString(...values: any[]) {
  return values.find((value) => typeof value === "string" && value.trim());
}

function extractImageCandidateFromContent(content: any): { url?: string; b64?: string } | null {
  if (!content) return null;

  if (typeof content === "string") {
    const dataUrlMatch = content.match(/data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/);
    if (dataUrlMatch?.[0]) return { url: dataUrlMatch[0] };

    const markdownUrlMatch = content.match(/!\[[^\]]*]\((https?:\/\/[^\s)]+)\)/);
    if (markdownUrlMatch?.[1]) return { url: markdownUrlMatch[1] };

    const httpUrlMatch = content.match(/https?:\/\/[^\s)"']+/);
    if (httpUrlMatch?.[0]) return { url: httpUrlMatch[0] };

    return null;
  }

  if (Array.isArray(content)) {
    for (const part of content) {
      const directUrl = firstString(
        part?.image_url?.url,
        part?.image_url,
        part?.url,
        part?.source?.url,
      );
      if (directUrl) return { url: directUrl };

      const directB64 = firstString(
        part?.b64_json,
        part?.image?.b64_json,
        part?.source?.b64_json,
        part?.data,
      );
      if (directB64) return { b64: directB64 };

      const nested = extractImageCandidateFromContent(part?.text || part?.content);
      if (nested) return nested;
    }
  }

  return null;
}

function extractImageCandidate(data: any): { url?: string; b64?: string } | null {
  const dataItem = Array.isArray(data?.data) ? data.data[0] : null;
  if (dataItem?.b64_json) return { b64: dataItem.b64_json };
  if (dataItem?.url) return { url: dataItem.url };

  if (Array.isArray(data?.output)) {
    for (const item of data.output) {
      if (item?.type === "image_generation_call" && typeof item.result === "string") {
        return { b64: item.result };
      }

      const nested = extractImageCandidateFromContent(item?.content || item?.result || item);
      if (nested) return nested;
    }
  }

  const message = data?.choices?.[0]?.message;
  const image = Array.isArray(message?.images) ? message.images[0] : null;
  if (image?.b64_json) return { b64: image.b64_json };
  if (image?.url) return { url: image.url };

  return extractImageCandidateFromContent(message?.content);
}

async function candidateToDataUrl(candidate: { url?: string; b64?: string }): Promise<string> {
  if (candidate.b64) return encodeOpaqueJpegDataUrl(Buffer.from(candidate.b64, "base64"));
  if (!candidate.url) throw new Error("Image response did not include url or b64_json");
  if (candidate.url.startsWith("data:image/")) return ensureOpaqueJpegDataUrl(candidate.url);

  try {
    const imgResp = await fetchProviderRequest(candidate.url);
    if (!imgResp.ok) return candidate.url;
    const imgBuffer = await imgResp.arrayBuffer();
    return encodeOpaqueJpegDataUrl(Buffer.from(imgBuffer));
  } catch {
    return candidate.url;
  }
}

function summarizeApiError(data: any): string {
  const detail =
    data?.error?.message ||
    data?.message ||
    (typeof data?.error === "string" ? data.error : "");

  const text = detail || JSON.stringify(data);
  return text.length > 500 ? `${text.slice(0, 500)}...` : text;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error("Reference image must be a data URL.");
  }

  return new Blob([Buffer.from(match[2], "base64")], { type: match[1] });
}

function normalizeChoiceGateRound(nextRound: any) {
  const rawOptions = Array.isArray(nextRound.options) ? nextRound.options : [];
  const normalizedOptions = rawOptions
    .filter((option: any) => {
      const label = typeof option?.label === "string" ? option.label.trim() : "";
      const lowerLabel = label.toLowerCase();
      return (
        option?.iconName !== "PenLine" &&
        !lowerLabel.includes("free input") &&
        !lowerLabel.includes("custom input") &&
        !enforcedChoiceGateFreeInputLabels.some((text) =>
          lowerLabel.includes(text.toLowerCase()) || label.includes(text),
        ) &&
        !label.includes("自由输入") &&
        !label.includes("自由行动")
      );
    })
    .slice(0, 4)
    .map((option: any, index: number) => ({
      id:
        typeof option?.id === "string" && option.id.trim()
          ? option.id.trim()
          : String(index + 1),
      iconName: validOptionIcons.has(option?.iconName) ? option.iconName : "Eye",
      label:
        typeof option?.label === "string" && option.label.trim()
          ? option.label.trim().slice(0, 12)
          : enforcedChoiceGateOptionFallbacks[index].label,
    }));

  const usedIds = new Set<string>();
  for (const option of normalizedOptions) {
    let id = option.id;
    while (usedIds.has(id)) id = `${id}_${usedIds.size + 1}`;
    option.id = id;
    usedIds.add(id);
  }

  for (let index = normalizedOptions.length; index < 4; index++) {
    const fallback = enforcedChoiceGateOptionFallbacks[index];
    let id = String(index + 1);
    while (usedIds.has(id)) id = `${id}_${usedIds.size + 1}`;
    usedIds.add(id);
    normalizedOptions.push({
      id,
      iconName: fallback.iconName,
      label: fallback.label,
    });
  }

  nextRound.options = normalizedOptions;

  const optionIds = new Set(normalizedOptions.map((option: any) => option.id));
  const existingInteraction = nextRound.interaction;
  const correctOptionId =
    existingInteraction?.type === "choice_gate" &&
    optionIds.has(existingInteraction.correctOptionId)
      ? existingInteraction.correctOptionId
      : normalizedOptions[0].id;

  const wrongFeedback =
    existingInteraction?.wrongFeedback &&
    typeof existingInteraction.wrongFeedback === "object"
      ? { ...existingInteraction.wrongFeedback }
      : {};

  for (const option of normalizedOptions) {
    if (option.id === correctOptionId) {
      delete wrongFeedback[option.id];
    } else if (
      typeof wrongFeedback[option.id] !== "string" ||
      !wrongFeedback[option.id].trim()
    ) {
      wrongFeedback[option.id] = enforcedChoiceGateWrongFeedback;
    }
  }

  nextRound.interaction = {
    type: "choice_gate",
    correctOptionId,
    visualHint:
      typeof existingInteraction?.visualHint === "string" &&
      existingInteraction.visualHint.trim()
        ? existingInteraction.visualHint.trim()
        : `${fallbackVisualHint} The clue should point toward "${normalizedOptions.find((option: any) => option.id === correctOptionId)?.label}".`,
    wrongFeedback,
  };

  if (!Array.isArray(nextRound.imagePrompts)) {
    nextRound.imagePrompts = [];
  }

  if (nextRound.imagePrompts.length === 0) {
    nextRound.imagePrompts = [
      "画出当前场景。",
    ];
  }

  if (nextRound.imagePrompts.length > 0) {
    const finalIndex = nextRound.imagePrompts.length - 1;
    nextRound.imagePrompts[finalIndex] = [
      nextRound.imagePrompts[finalIndex],
      `画面里清楚但自然地出现这条线索，不要写出答案：${nextRound.interaction.visualHint}`,
    ]
      .filter(Boolean)
      .join(". ");
  }
}

export function registerRoundRoutes(app: Express) {
  app.post("/api/generate-round", async (req, res) => {
    try {
      const {
        action,
        currentContext,
        gameHistory = [],
        settings,
        scenarioPrompt,
        scenarioOpeningPrompt,
        scenarioImagePrompt,
        scenarioRefImages,
        scenarioRefImage,
        scenarioCharRefImage,
        paragraphCount = "3",
        imageCount = "2",
        imagePosition = "interleaved",
        puzzleModeEnabled = false,
        gameSeed = 0,
      } = req.body || {};
      const normalizedImageCount = Math.max(1, Number(imageCount) || 1);
      const rawScenarioReferenceImages = collectScenarioReferenceImages({
        scenarioRefImages,
        scenarioRefImage,
        scenarioCharRefImage,
      });
      const scenarioReferenceImages = await Promise.all(
        rawScenarioReferenceImages.map((image, index) =>
          image.startsWith("data:image")
            ? prepareModelReferenceImage(image, `legacy round scenario reference ${index + 1}`)
            : image,
        ),
      );

      let globalTextPrmoptText = "";
      let globalImagePromptText = "";

      if (settings?.globalPresets && Array.isArray(settings.globalPresets)) {
        const enabledPresets = settings.globalPresets.filter(
          (p: any) => p.enabled,
        );

        const enabledTextPresets = enabledPresets.filter(
          (p: any) => !p.type || p.type === "text",
        );
        if (enabledTextPresets.length > 0) {
          const compiledText = enabledTextPresets
            .map((p: any) => `[${p.name || "预设"}]:\n${p.content}`)
            .join("\n\n");
          globalTextPrmoptText = `\n【全局剧情预设（必须严格遵守）】:\n${compiledText}\n`;
        }

        const enabledImagePresets = enabledPresets.filter(
          (p: any) => p.type === "image",
        );
        if (enabledImagePresets.length > 0) {
          globalImagePromptText = enabledImagePresets
            .map((p: any) => p.content)
            .filter(Boolean)
            .join(", ");
        }
      }

      let backstoryContext = "";
      if (Array.isArray(gameHistory) && gameHistory.length > 0) {
        backstoryContext = "\n【往期剧情与画面历史清单（关键参考，用于画面和故事续写）】:\n" + gameHistory.map((round: any, idx: number) => {
          const segs = (round.segments || []).map((s: any, sIdx: number) => {
            const imgRef = s.imageIndex !== undefined ? ` (对应生成画面 ${s.imageIndex + 1})` : "";
            return `  段落 ${sIdx + 1}: ${s.text}${imgRef}`;
          }).join("\n");
          return `[游戏历史回合 ${idx + 1} - ${round.title || "场景"}]` + (round.subtitle ? ` (${round.subtitle})` : "") + `:\n${segs}`;
        }).join("\n\n") + "\n";
      }

      let imagePositionInstruction = "";
      if (imagePosition === "top") {
        imagePositionInstruction =
          "请将所有 imageIndex 集中设置在最前面的几段上，使得玩家在阅读一开始就能看到新图片。";
      } else if (imagePosition === "bottom") {
        imagePositionInstruction =
          "请将所有 imageIndex 集中设置在最后几段，使得玩家在阅读到结尾高潮时看到新图片。";
      } else if (imagePosition === "random") {
        imagePositionInstruction = "请将 imageIndex 完全随机分配在各个段落中。";
      } else {
        imagePositionInstruction =
          "请在剧情发生激动人心的转折、极具戏剧性或视觉上非常震撼的惊艳时刻（例如：新角色登场、巨大的怪物出现、发现绚丽的秘密房间、战斗的爆发点）的段落上，添加图片切换。千万不要在平淡无奇的说明、日常对话或无聊的过渡段落去切换图片，请在最有趣、最引人入胜的段落展示新画面！";
      }

      const optionInstruction = puzzleModeEnabled
        ? "提供恰好4个供玩家选择的后续行动选项。选项的中文标签（label）必须**非常简短、精炼**，不要写成长句，控制在2-6个字。4个选项中必须只有1个是真正能推进剧情的正确选项，其余3个是会得到轻量反馈但不会推进剧情的错误选项。"
        : "提供3-4个供玩家选择的后续行动选项。选项的中文标签（label）必须**非常简短、精炼**，不要写成长句，控制在2-6个字（比如：“推开石门”、“反击”、“询问来历”）。最后一个选项必须是“自由输入”，图标为“PenLine”。";

      const puzzleModeInstruction = puzzleModeEnabled
        ? `
【线索互动模式】
- 本回合必须包含 interaction 字段，type 固定为 "choice_gate"。
- correctOptionId 必须精确匹配 options 里唯一正确选项的 id。
- visualHint 是给图片模型使用的隐藏视觉线索，不要直接写进剧情文本，也不要告诉玩家答案。
- wrongFeedback 必须为每个错误选项 id 提供一句简短反馈，语气像轻微试探失败，不要生成新剧情，不要让故事推进。
- imagePrompts 必须把 visualHint 对应的画面细节自然藏进场景里，例如门缝光线、物品摆放、角色视线、墙面痕迹、空间方向等，但不要出现文字标签或直接答案。
- 最后一张图片必须最清楚地包含 visualHint 对应的视觉提示，让玩家能通过看图判断 4 个选项中哪一个更可靠。`
        : "";

      const puzzleSchemaExample = puzzleModeEnabled
        ? `,
  "interaction": {
    "type": "choice_gate",
    "correctOptionId": "2",
    "visualHint": "The correct path is hinted by a faint blue light under the left stone door and dust marks leading toward it.",
    "wrongFeedback": {
      "1": "你靠近那里，却只听见空洞的回声。线索似乎不在这边。",
      "3": "这个动作让空气轻轻震动了一下，但没有触发任何变化。",
      "4": "你试了试，发现它更像是干扰视线的假象。"
    }
  }`
        : "";

      let generationPrompt = "";
      if (action === "START_INITIAL_ROUND") {
        generationPrompt = `
我们正在开始一个新剧本/角色。
【当前选择的剧本】：
${scenarioPrompt || "请根据当前角色卡创建一个原创中文互动叙事开局。"}

【开局引导文本（仅作生成参考，不要原样当成完整回合）】：
${scenarioOpeningPrompt?.trim() || "无"}

请生成第一回合的开局剧情包。

【系统全局设定与要求】：
${globalTextPrmoptText}
        `;
      } else {
        generationPrompt = `
【剧本设定】：
${scenarioPrompt || "请根据当前角色卡创建一个原创中文互动叙事。"}

当前剧情上下文（近期发生的事情）：
${currentContext || "故事刚刚开始，等待玩家行动推动。"}
${backstoryContext}
玩家当前的行动是：“${action}”

请根据玩家的行动，生成下一回合的完整剧情包。
图片提示词只写当前画面里能看到的场景、人物、物品、动作、光线和画风。不要写用途、故事解释、能力、数值、原因或后续安排。

【系统全局设定与要求】：
${globalTextPrmoptText}
        `;
      }

      const SCHEMA_PROMPT = `
==== 格式要求与技术约束 ====
1. 剧情文本必须严格包含 ${paragraphCount} 个段落（segments）。
2. 为这一个回合设计约 ${imageCount} 个相关画面，每个 imagePrompt 用一两句简短自然的中文描述当前可见画面。
3. 请在适合切换图片的段落上添加 imageIndex 属性（值为 0 到 N-1）。例如，第1段设置 imageIndex: 0，发生场景变化时设置 imageIndex: 1，后续段落就会一直显示这张图，直到遇到下一个拥有 imageIndex 的段落。${imagePositionInstruction}
4. ${puzzleModeEnabled ? "提供恰好 4 个主选项。每个选项必须是 2-8 个汉字的短行动标签；只有 1 个正确选项能推进剧情；其余 3 个错误选项只显示轻量反馈，不推进剧情。不要把自由输入作为这 4 个主选项之一。" : optionInstruction}
5. 最后一个段落如果包含悬念或是对玩家的行动询问、环境暗示，必须**极其简短（1到2句话即可）**，不要长篇大论，给玩家留下想象和行动的空间。
${puzzleModeInstruction}

非常重要：无论发生什么，你的整个回复必须是一个合法的JSON对象（可以使用markdown的 \`\`\`json 包裹）。不要包含任何其他说明文字！
JSON的结构如下：
{
  "title": "当前地点的名称",
  "subtitle": "副标题或当前目标",
  "imagePrompts": [ "提示词1", "提示词2", "提示词3" ],
  "segments": [
    { "text": "第一段文本...", "imageIndex": 0 },
    { "text": "第二段文本..." },
    { "text": "第三段文本...", "imageIndex": 1 }
  ],
  "options": [
    { "id": "1", "iconName": "Eye", "label": "观察" }
  ]${puzzleSchemaExample}
}
注意：
- imagePrompts 数组目标生成 ${imageCount} 个图片提示词。
- segments 数组需要包含 ${paragraphCount} 个对象（段落）。可以根据剧本内容在给定的数量范围内浮动（如果是范围的话）。
- 当设置了 imageIndex 时，代表从这个段落开始画面切换为对应的图片（0到N-1）。没有设置的段落会继承前一个段落的图片。第一段必须设置 imageIndex: 0。
`;
      if (puzzleModeEnabled) {
        generationPrompt += enforcedChoiceGatePromptRules;
        generationPrompt += `\n互动推进模式 JSON 补充字段示例：\n${enforcedChoiceGateSchemaExample}\n`;
      }
      generationPrompt += SCHEMA_PROMPT;
      generationPrompt = applyRuntimePromptPatches(settings, generationPrompt, {
        target: "text",
        promptId: "generate-round",
        label: "legacy round text generation",
      });

      let nextRoundString = "{}";

      if (
        settings?.textApiType === "custom" &&
        settings.textBaseUrl &&
        settings.textApiKey
      ) {
        let customContent: any = generationPrompt;
        const imageRefs: any[] = [];
        
        for (const ref of scenarioReferenceImages) {
          if (!ref.startsWith("data:image")) continue;
          imageRefs.push({
            type: "image_url",
            image_url: { url: ref },
          });
        }
        
        if (imageRefs.length > 0) {
          customContent = [
            { type: "text", text: generationPrompt + "\n\n附带图片只用于保持已有画风和人物外貌，不要复述或扩写图片内容。" },
            ...imageRefs
          ];
        }

        const targetTextUrl = resolveChatCompletionsUrl(settings.textBaseUrl);
        const targetTextModel =
          normalizeTokenStationModelAlias(settings.textBaseUrl, settings.textModel) ||
          "gpt-5.6-sol";

        let resp: any, data: any;
        resp = await fetchWithRetry(
          targetTextUrl,
          {
            method: "POST",
            headers: jsonHeaders(settings.textApiKey),
            body: JSON.stringify({
              model: targetTextModel,
              messages: [{ role: "user", content: customContent }],
            }),
          },
          { label: "text generation" },
        );

        data = await safeFetchJson(resp, "自定义文本大模型 API");
        if (!resp.ok) {
          const errDetail = data?.error?.message || (typeof data?.error === "string" ? data.error : JSON.stringify(data));
          throw new Error(`Custom Text API Error: ${resp.status} - ${errDetail}`);
        }
        nextRoundString = extractChatCompletionText(data);
      } else {
        const geminiParts: any[] = [{ text: generationPrompt }];
        
        const addInlineData = (dataStr: string) => {
          if (dataStr && dataStr.startsWith("data:image")) {
            const [meta, base64] = dataStr.split(",");
            const mimeType = meta.split(":")[1].split(";")[0];
            geminiParts.push({ inlineData: { data: base64, mimeType } });
          }
        };
        
        for (const ref of scenarioReferenceImages) {
          addInlineData(ref);
        }

        if (geminiParts.length > 1) {
            geminiParts[0].text += "\n\n附带图片只用于保持已有画风和人物外貌，不要复述或扩写图片内容。";
        }

        const response = await getAi().models.generateContent({
          model: "gemini-3.5-flash",
          contents: geminiParts,
          config: {
            responseMimeType: "application/json",
          },
        });
        nextRoundString = response.text || "{}";
      }

      let nextRound: any = null;
      try {
        const cleanJsonStr = nextRoundString
          .replace(/^```[a-z]*\s*/i, "")
          .replace(/\s*```$/i, "")
          .trim();
        nextRound = JSON.parse(cleanJsonStr);
      } catch (e) {
        // Fallback robust json extractor
        const startIdx = nextRoundString.indexOf("{");
        const endIdx = nextRoundString.lastIndexOf("}");
        if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
          const candidate = nextRoundString.substring(startIdx, endIdx + 1);
          try {
            nextRound = JSON.parse(candidate);
          } catch (innerErr) {
            console.error("JSON extracted candidate parsing failure: ", candidate);
          }
        }
      }

      if (!nextRound) {
        throw new Error("模型生成的剧本JSON存在语法错误阻碍解析，正在使用备用方案。");
      }

      if (!Array.isArray(nextRound.options)) {
        nextRound.options = [];
      }

      if (!puzzleModeEnabled) {
        delete nextRound.interaction;
      }

      if (puzzleModeEnabled) {
        normalizeChoiceGateRound(nextRound);
      }

      const imagePromptsCopy = [...(nextRound.imagePrompts || [])];
      while (imagePromptsCopy.length < normalizedImageCount) {
        const fallbackPrompt =
          imagePromptsCopy[imagePromptsCopy.length - 1] ||
          "画出当前场景。";
        imagePromptsCopy.push(fallbackPrompt);
      }
      imagePromptsCopy.length = normalizedImageCount;

      if (puzzleModeEnabled && nextRound.interaction?.visualHint) {
        const finalIndex = imagePromptsCopy.length - 1;
        imagePromptsCopy[finalIndex] = [
          imagePromptsCopy[finalIndex],
          `画面里自然地出现这条线索，不要写出答案：${nextRound.interaction.visualHint}`,
        ]
          .filter(Boolean)
          .join(". ");
      }
      // Keep image placeholders aligned with the prompts that will actually be generated.
      nextRound.images = Array(imagePromptsCopy.length).fill("");
      delete nextRound.imagePrompts;

      res.setHeader("Content-Type", "application/x-ndjson");
      res.write(JSON.stringify({ type: "text", nextRound }) + "\n");

      // Generate images concurrently
      const baseSeedVal = Number(gameSeed) || Math.floor(Math.random() * 2000000000) + 1;
      const images: string[] = [];
      const imagePromises = imagePromptsCopy.map(
        async (prompt: string, i: number) => {
          try {
            const imageSeed = baseSeedVal + i;
            // 从历史中获取上一张成功生成的场景图片作为视觉参考
            let lastImageUrl = "";
            if (Array.isArray(gameHistory) && gameHistory.length > 0) {
              for (let r = gameHistory.length - 1; r >= 0; r--) {
                const pastRound = gameHistory[r];
                if (pastRound.images && pastRound.images.length > 0) {
                  lastImageUrl = pastRound.images[pastRound.images.length - 1];
                  break;
                }
              }
            }

            let finalPrompt = [
              settings?.enablePanorama !== false ? "生成一张第一人称 360 全景图。" : "生成一张场景图。",
              prompt,
              scenarioImagePrompt,
              globalImagePromptText,
            ]
              .filter(Boolean)
              .join("\n");

            if (nextRound.interaction?.visualHint) {
              finalPrompt += `\n画面里自然地出现这条线索，不要写出答案：${nextRound.interaction.visualHint}`;
            }

            if (
              settings?.imageApiType === "novelai" &&
              (settings.naiBaseUrl || settings.imageBaseUrl)
            ) {
              const baseUrl = settings.naiBaseUrl || settings.imageBaseUrl;

              const refImages = [];
              const refInfo = [];
              const refStrength = [];

              for (const ref of collectScenarioReferenceImages({
                scenarioRefImages,
                scenarioRefImage,
              }, false)) {
                if (!ref.startsWith("data:image")) continue;
                refImages.push(ref.split(",")[1]);
                refInfo.push(1.0);
                refStrength.push(0.6); // 降低风格图的强度，确保有影响但不过分
              }

              const imageSeed = baseSeedVal + i;
              const naiPayload: any = {
                input: appendImage2GlobalQualityPrompt(settings.naiModel, finalPrompt),
                model: settings.naiModel || "nai-diffusion-4-5-full",
                action: "generate",
                parameters: {
                  width: Number(settings.imageWidth) || 1216,
                  height: Number(settings.imageHeight) || 640,
                  scale: Number(settings.imageCfg) || 10,
                  sampler: settings.imageSampler || "k_euler",
                  steps: Number(settings.imageSteps) || 28,
                  n_samples: 1,
                  negative_prompt: settings.imageNegativePrompt || "",
                  seed: imageSeed,
                },
              };

              if (refImages.length > 0) {
                naiPayload.parameters.reference_image_multiple = refImages;
                naiPayload.parameters.reference_information_extracted_multiple = refInfo;
                naiPayload.parameters.reference_strength_multiple = refStrength;
              }

              const apiKey = settings.naiApiKey || settings.imageApiKey;
              const resp = await fetchProviderRequest(baseUrl, {
                method: "POST",
                headers: jsonHeaders(apiKey),
                body: JSON.stringify(naiPayload),
              });

              if (!resp.ok) {
                const errText = await resp.text();
                console.error("NAI Error:", errText);
                throw new Error(`NAI API Error: ${resp.status} ${errText}`);
              }

              const arrayBuffer = await resp.arrayBuffer();
              const buffer = Buffer.from(arrayBuffer);

              let isZip = false;
              if (buffer.length > 4 && buffer[0] === 0x50 && buffer[1] === 0x4b)
                isZip = true;

              if (isZip) {
                const zip = await JSZip.loadAsync(buffer);
                const files = Object.keys(zip.files);
                const firstImage = files.find((f) => f.endsWith(".png"));
                if (firstImage) {
                  const pngData = await zip.file(firstImage)!.async("base64");
                  return encodeOpaqueJpegDataUrl(Buffer.from(pngData, "base64"));
                } else {
                  throw new Error("No png found in NAI ZIP");
                }
              } else {
                // If it's a direct image instead of zip
                return encodeOpaqueJpegDataUrl(buffer);
              }
            } else if (
              settings?.imageApiType === "custom" &&
              settings.imageBaseUrl &&
              settings.imageApiKey
            ) {
              const useContextualImageMode =
                settings.imageGenerationMode === "contextual";
              const targetImageModel =
                normalizeTokenStationModelAlias(
                  settings.imageBaseUrl,
                  settings.imageModel,
                ) || DEFAULT_IMAGE_MODEL;

              let data;
              // 判断是否是通过 chat/completions 接口来生成图片的第三方中转服务
              if (useContextualImageMode) {
                const rawImageReferences = collectRecentImageReferences(
                  gameHistory,
                  lastImageUrl,
                );
                const imageReferences = await Promise.all(
                  rawImageReferences.map(async (reference, index) => ({
                    ...reference,
                    url: reference.url.startsWith("data:image")
                      ? await prepareModelReferenceImage(
                          reference.url,
                          `legacy round recent reference ${index + 1}`,
                        )
                      : reference.url,
                  })),
                );

                const promptContent: any[] = [
                  {
                    type: "text",
                    text: finalPrompt || prompt,
                  },
                ];

                const contextualBasePrompt = applyRuntimePromptPatches(
                  settings,
                  promptContent[0].text,
                  {
                    target: "image",
                    promptId: "generate-round",
                    label: "legacy round contextual image",
                  },
                );
                const contextualPrompt = appendImage2GlobalQualityPrompt(
                  targetImageModel,
                  contextualBasePrompt,
                );
                const contextualFailures: string[] = [];
                const responseContent: any[] = [
                  { type: "input_text", text: contextualPrompt },
                ];

                for (const ref of imageReferences) {
                  responseContent.push({
                    type: "input_image",
                    image_url: ref.url,
                  });
                }

                const responsesPayload = {
                  model: targetImageModel,
                  input: [
                    {
                      role: "user",
                      content: responseContent,
                    },
                  ],
                  tools: [
                    {
                      type: "image_generation",
                      size: settings.imageSize || "3840x1920",
                    },
                  ],
                };

                try {
                  const responsesEndpoint = resolveResponsesUrl(settings.imageBaseUrl);
                  const resp = await fetchWithRetry(
                    responsesEndpoint,
                    {
                      method: "POST",
                      headers: jsonHeaders(settings.imageApiKey),
                      body: JSON.stringify(responsesPayload),
                    },
                    {
                      label: "contextual image generation",
                      retries: 0,
                      timeoutMs: 300000,
                    },
                  );

                  const responsesData = await safeFetchJson(
                    resp,
                    "contextual image Responses API",
                  );

                  if (resp.ok) {
                    const candidate = extractImageCandidate(responsesData);
                    if (candidate) {
                      return candidateToDataUrl(candidate);
                    }
                    contextualFailures.push(
                      "Responses API returned no image payload.",
                    );
                    console.warn(
                      "Contextual Responses API returned no image, trying chat/completions contextual image generation.",
                    );
                  } else {
                    contextualFailures.push(
                      `Responses API HTTP ${resp.status}: ${summarizeApiError(responsesData)}`,
                    );
                    console.warn(
                      `Contextual Responses API failed: HTTP ${resp.status} - ${summarizeApiError(responsesData)}. Trying chat/completions contextual image generation.`,
                    );
                  }
                } catch (contextualError: any) {
                  contextualFailures.push(
                    `Responses API request failed: ${contextualError?.message || contextualError}`,
                  );
                  console.warn(
                    `Contextual Responses API failed before image extraction: ${contextualError?.message || contextualError}. Trying chat/completions contextual image generation.`,
                  );
                }

                try {
                  const chatEndpoint = resolveChatCompletionsUrl(settings.imageBaseUrl);
                  const chatContent: any[] = [
                    {
                      type: "text",
                      text: contextualPrompt,
                    },
                  ];

                  for (const ref of imageReferences) {
                    chatContent.push({
                      type: "image_url",
                      image_url: { url: ref.url },
                    });
                  }

                  const chatPayload: any = {
                    model: targetImageModel,
                    messages: [
                      {
                        role: "user",
                        content: chatContent,
                      },
                    ],
                  };

                  if (settings.imageSize) {
                    chatPayload.size = settings.imageSize;
                  }

                  const chatResp = await fetchWithRetry(
                    chatEndpoint,
                    {
                      method: "POST",
                      headers: jsonHeaders(settings.imageApiKey),
                      body: JSON.stringify(chatPayload),
                    },
                    {
                      label: "contextual chat image generation",
                      retries: 0,
                      timeoutMs: 300000,
                    },
                  );

                  const chatData = await safeFetchJson(
                    chatResp,
                    "contextual image Chat Completions API",
                  );

                  if (chatResp.ok) {
                    const candidate = extractImageCandidate(chatData);
                    if (candidate) {
                      return candidateToDataUrl(candidate);
                    }
                    contextualFailures.push(
                      "Chat Completions API returned no image payload.",
                    );
                    console.warn(
                      "Contextual Chat Completions API returned no image.",
                    );
                  } else {
                    contextualFailures.push(
                      `Chat Completions API HTTP ${chatResp.status}: ${summarizeApiError(chatData)}`,
                    );
                    console.warn(
                      `Contextual Chat Completions API failed: HTTP ${chatResp.status} - ${summarizeApiError(chatData)}.`,
                    );
                  }
                } catch (chatContextualError: any) {
                  contextualFailures.push(
                    `Chat Completions API request failed: ${chatContextualError?.message || chatContextualError}`,
                  );
                  console.warn(
                    `Contextual Chat Completions API failed before image extraction: ${chatContextualError?.message || chatContextualError}.`,
                  );
                }

                const editableReference = imageReferences.find((ref) =>
                  ref.url?.startsWith("data:image"),
                );
                if (editableReference) {
                  try {
                    const editsEndpoint = resolveImageEditsUrl(settings.imageBaseUrl);
                    const form = new FormData();
                    form.set("model", targetImageModel);
                    form.set("prompt", contextualPrompt);
                    form.set("size", settings.imageSize || "3840x1920");
                    const editQuality = resolveImageQuality(settings);
                    if (editQuality) form.set("quality", editQuality);
                    form.set(
                      "image",
                      dataUrlToBlob(editableReference.url),
                      "reference.png",
                    );

                    const editsResp = await fetchWithRetry(
                      editsEndpoint,
                      {
                        method: "POST",
                        headers: authHeaders(settings.imageApiKey),
                        body: form,
                      },
                      {
                        label: "contextual image edits generation",
                        retries: 0,
                        timeoutMs: 300000,
                      },
                    );

                    const editsData = await safeFetchJson(
                      editsResp,
                      "contextual image Edits API",
                    );

                    if (editsResp.ok) {
                      const candidate = extractImageCandidate(editsData);
                      if (candidate) {
                        return candidateToDataUrl(candidate);
                      }
                      contextualFailures.push(
                        "Images Edits API returned no image payload.",
                      );
                      console.warn(
                        "Contextual Images Edits API returned no image.",
                      );
                    } else {
                      contextualFailures.push(
                        `Images Edits API HTTP ${editsResp.status}: ${summarizeApiError(editsData)}`,
                      );
                      console.warn(
                        `Contextual Images Edits API failed: HTTP ${editsResp.status} - ${summarizeApiError(editsData)}.`,
                      );
                    }
                  } catch (editsContextualError: any) {
                    contextualFailures.push(
                      `Images Edits API request failed: ${editsContextualError?.message || editsContextualError}`,
                    );
                    console.warn(
                      `Contextual Images Edits API failed before image extraction: ${editsContextualError?.message || editsContextualError}.`,
                    );
                  }
                } else if (imageReferences.length > 0) {
                  contextualFailures.push(
                    "Images Edits API skipped because recent reference images were not data URLs.",
                  );
                }

                console.warn(
                  `Contextual image generation failed; falling back to prompt image generation. Details: ${contextualFailures.join(" | ") || "no detailed upstream error"}`,
                );

                const fallbackPayload: any = {
                  model: targetImageModel,
                  prompt: appendImage2GlobalQualityPrompt(targetImageModel, contextualPrompt),
                  n: 1,
                  seed: imageSeed,
                };

                if (settings.imageSize) {
                  fallbackPayload.size = settings.imageSize;
                }
                const fallbackQuality = resolveImageQuality(settings);
                if (fallbackQuality) fallbackPayload.quality = fallbackQuality;

                const fallbackRequest = buildPromptImageRequest(
                  settings.imageBaseUrl,
                  settings.imageApiKey,
                  fallbackPayload,
                );
                const fallbackResp = await fetchWithRetry(
                  fallbackRequest.url,
                  fallbackRequest.init,
                  { label: "contextual image prompt fallback" },
                );
                const fallbackData = await safeFetchJson(
                  fallbackResp,
                  "contextual image prompt fallback API",
                );

                if (!fallbackResp.ok) {
                  const errDetail =
                    fallbackData?.error?.message ||
                    (typeof fallbackData?.error === "string"
                      ? fallbackData.error
                      : JSON.stringify(fallbackData));
                  throw new Error(
                    `Contextual image generation failed and prompt fallback also failed: HTTP ${fallbackResp.status} - ${errDetail}`,
                  );
                }

                if (fallbackData?.data?.[0]?.b64_json) {
                  return encodeOpaqueJpegDataUrl(Buffer.from(fallbackData.data[0].b64_json, "base64"));
                }
                if (fallbackData?.data?.[0]?.url) {
                  const imgResp = await fetchProviderRequest(fallbackData.data[0].url);
                  const imgBuffer = await imgResp.arrayBuffer();
                  return encodeOpaqueJpegDataUrl(Buffer.from(imgBuffer));
                }

                throw new Error(
                  `Contextual image prompt fallback returned invalid format: ${JSON.stringify(fallbackData)}`,
                );
              } else {
                const imageSeed = baseSeedVal + i;
                const patchedImagePrompt = applyRuntimePromptPatches(
                  settings,
                  finalPrompt,
                  {
                    target: "image",
                    promptId: "generate-round",
                    label: "legacy round image generation",
                  },
                );
                const imagePrompt = appendImage2GlobalQualityPrompt(
                  targetImageModel,
                  patchedImagePrompt,
                );
                const payload: any = {
                  model: targetImageModel,
                  prompt: imagePrompt,
                  n: 1,
                  seed: imageSeed,
                };
                
                if (settings.imageSize) {
                  payload.size = settings.imageSize;
                }
                const promptQuality = resolveImageQuality(settings);
                if (promptQuality) payload.quality = promptQuality;

                let data;
                const promptRequest = buildPromptImageRequest(
                  settings.imageBaseUrl,
                  settings.imageApiKey,
                  payload,
                );
                const resp = await fetchWithRetry(
                  promptRequest.url,
                  promptRequest.init,
                  { label: "image generation" },
                );

                data = await safeFetchJson(resp, "自定义生图 API");
                if (!resp.ok) {
                  let errDetail = data?.error?.message || (typeof data?.error === "string" ? data.error : JSON.stringify(data));
                  const errMsg = `Custom Image API Error: HTTP ${resp.status} - ${errDetail}\nURL: ${promptRequest.url}`;
                  console.warn(errMsg);
                  throw new Error(errMsg);
                }
                
                if (data?.data?.[0]?.b64_json) {
                  return encodeOpaqueJpegDataUrl(Buffer.from(data.data[0].b64_json, "base64"));
                } else if (data?.data?.[0]?.url) {
                  const imgUrl = data.data[0].url;
                  const imgResp = await fetchProviderRequest(imgUrl);
                  const imgBuffer = await imgResp.arrayBuffer();
                  return encodeOpaqueJpegDataUrl(Buffer.from(imgBuffer));
                } else {
                  throw new Error(`Custom Image API returned invalid format: ${JSON.stringify(data)}`);
                }
              }
            } else {
              const imgResponse = await getAi().models.generateImages({
                model: "imagen-3.0-generate-002",
                prompt: appendImage2GlobalQualityPrompt(undefined, finalPrompt),
                config: {
                  aspectRatio: "16:9",
                  numberOfImages: 1,
                  outputMimeType: "image/jpeg",
                },
              });

              if (
                imgResponse.generatedImages &&
                imgResponse.generatedImages.length > 0
              ) {
                const base64String =
                  imgResponse.generatedImages[0].image.imageBytes;
                return encodeOpaqueJpegDataUrl(Buffer.from(base64String, "base64"));
              }
            }
          } catch (e: any) {
            console.warn("Image gen error:", e.message);
            // 生成一段携带错误信息的 SVG 图片
            let errorMsg = e.message || "Unknown Error";
            // 简单处理，截断并替换转义字符防止破坏 SVG 结构
            errorMsg = errorMsg
              .replace(/</g, "&lt;")
              .replace(/>/g, "&gt;")
              .replace(/"/g, "&quot;")
              .replace(/'/g, "&apos;");
            
            // 可以只取第一行或者截断前 100 个字符
            if (errorMsg.length > 100) errorMsg = errorMsg.substring(0, 100) + "...";
            
            const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
              <rect width="1080" height="1920" fill="#222"/>
              <text x="50%" y="45%" font-size="40" fill="#f55" font-family="sans-serif" text-anchor="middle" dominant-baseline="middle">图片生成失败</text>
              <text x="50%" y="50%" font-size="24" fill="#aaa" font-family="sans-serif" text-anchor="middle" dominant-baseline="middle">${errorMsg}</text>
            </svg>`;
            return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
          }
          return "https://picsum.photos/seed/fallback/1080/1920"; // Fallback URL
        },
      );

      const streamImagePromises = imagePromises.map(async (p, i) => {
        const url = await p;
        res.write(JSON.stringify({ type: "image", index: i, url }) + "\n");
        return url;
      });

      const generatedImages = await Promise.all(streamImagePromises);
      nextRound.images = generatedImages;

      // We don't send imagePrompts back to the client, we send the generated images.
      delete nextRound.imagePrompts;

      res.end();
    } catch (error: any) {
      console.error("API Error:", error);
      if (res.headersSent) {
        res.write(JSON.stringify({ type: "error", message: error?.message || "Internal server error" }) + "\n");
        res.end();
      } else {
        res.status(500).json({ error: error?.message || "Internal server error" });
      }
    }
  });
}
