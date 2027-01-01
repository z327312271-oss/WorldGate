import type { Express } from "express";
import JSZip from "jszip";
import {
  appendImage2GlobalQualityPrompt,
  buildPromptImageRequest,
  describeNetworkError,
  fetchProviderRequest,
  resolveImageQuality,
  extractChatCompletionText,
  jsonHeaders,
  normalizeTokenStationModelAlias,
  resolveChatCompletionsUrl,
} from "../providerUtils";
import { prepareModelReferenceImage } from "../modelReferenceImage";

function summarizeApiError(text: string): string {
  try {
    const data = JSON.parse(text);
    return data?.error?.message || data?.message || data?.error || text;
  } catch {
    return text || "Unknown upstream error";
  }
}

function hasGeneratedImage(data: any): boolean {
  if (data?.url || data?.b64_json) return true;
  if (Array.isArray(data?.data) && data.data.some((item: any) => item?.url || item?.b64_json)) {
    return true;
  }
  if (Array.isArray(data?.images) && data.images.some((item: any) => item?.url || item?.b64_json)) {
    return true;
  }
  return Boolean(
    Array.isArray(data?.output) &&
      data.output.some(
        (item: any) =>
          (item?.type === "image_generation_call" && typeof item.result === "string" && item.result) ||
          item?.content?.some((part: any) => part?.b64_json || part?.image_url?.url),
      ),
  );
}

export function registerLatencyRoutes(app: Express) {
  app.post("/api/test-vision", async (req, res) => {
    const {
      textBaseUrl,
      textApiKey,
      textModel,
      imageDataUrl,
    } = req.body || {};
    const startedAt = Date.now();
    const result: any = {
      status: "pending",
      latencyMs: 0,
      error: null,
      recognizedText: "",
      imageBytes: 0,
    };

    try {
      if (!textBaseUrl || !textApiKey || !textModel) {
        throw new Error("请先填写完整的文字 API 地址、Key 和模型名称。");
      }
      const dataUrl = String(imageDataUrl || "").trim();
      const match = dataUrl.match(/^data:image\/[^;]+;base64,(.+)$/);
      if (!match) throw new Error("图片识别测试需要 data:image 的 base64 图片。");
      const imageBytes = Buffer.byteLength(match[1], "base64");
      if (imageBytes < 16) throw new Error("图片识别测试收到的图片为空或损坏。");
      if (imageBytes > 48 * 1024 * 1024) {
        throw new Error("图片识别测试原图超过 48MB，无法在本地请求限制内处理。");
      }
      result.imageBytes = imageBytes;
      const modelDataUrl = await prepareModelReferenceImage(dataUrl, "latency vision test");
      result.modelImageBytes = Buffer.byteLength(
        modelDataUrl.match(/^data:[^;]+;base64,(.+)$/)?.[1] || "",
        "base64",
      );

      const model = normalizeTokenStationModelAlias(textBaseUrl, textModel) || textModel;
      const visionUrl = resolveChatCompletionsUrl(textBaseUrl);
      let response: Response;
      try {
        response = await fetchProviderRequest(visionUrl, {
          method: "POST",
          headers: jsonHeaders(textApiKey),
          body: JSON.stringify({
            model,
            messages: [
              {
                role: "user",
                content: [
                  {
                    type: "text",
                    text: "请识别这张测试图片。只回复一句话，说明画面中间是什么颜色的几何图形；不要猜测图片之外的内容。",
                  },
                  { type: "image_url", image_url: { url: modelDataUrl } },
                ],
              },
            ],
            max_tokens: 40,
          }),
          signal: AbortSignal.timeout(90000),
        });
      } catch (networkErr: any) {
        throw new Error(describeNetworkError(visionUrl, networkErr));
      }
      const text = await response.text();
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${summarizeApiError(text).slice(0, 300)}`);
      }
      const data = JSON.parse(text);
      const recognizedText = extractChatCompletionText(data).trim();
      if (!recognizedText) throw new Error("文字接口返回成功，但没有返回图片识别内容。");
      result.status = "ok";
      result.recognizedText = recognizedText.slice(0, 500);
    } catch (error: any) {
      result.status = "error";
      result.error = error?.message || "Unknown vision test error";
    } finally {
      result.latencyMs = Date.now() - startedAt;
    }

    res.json(result);
  });

  app.post("/api/test-latency", async (req, res) => {
    const {
      textBaseUrl,
      textApiKey,
      textModel,
      imageBaseUrl,
      imageApiKey,
      imageModel,
      imageSize,
      imageQuality,
      imageApiType,
      naiBaseUrl,
      naiApiKey,
      naiModel,
      imageWidth,
      imageHeight,
      imageSampler,
      imageSteps,
      imageCfg,
      imageNegativePrompt,
    } = req.body || {};
    const results: any = {
      text: { status: "pending", latencyMs: 0, error: null },
      image: {
        status: "pending",
        latencyMs: 0,
        error: null,
        requestedSize:
          imageApiType === "novelai"
            ? `${Number(imageWidth) || 1216}x${Number(imageHeight) || 640}`
            : imageSize || "1024x1024",
      },
    };

    const target = req.body?.target;
    if (target !== undefined && target !== "text" && target !== "image") {
      res.status(400).json({ error: "请选择文字或图像测试。" }); return;
    }
    if (target === "image") delete results.text;
    else {
      const textStart = Date.now();
      try {
        if (!textBaseUrl || !textApiKey || !textModel) {
          throw new Error("请先填写完整的文字 API 地址、Key 和模型名称。");
        }
        const textUrl = resolveChatCompletionsUrl(textBaseUrl);
        const textModelName = normalizeTokenStationModelAlias(textBaseUrl, textModel) || textModel;
        const sendTextProbe = async (useMaxCompletionTokens = false) => {
          try {
            return await fetchProviderRequest(textUrl, {
              method: "POST",
              headers: jsonHeaders(textApiKey),
              body: JSON.stringify({
                model: textModelName,
                messages: [{ role: "user", content: "Reply with OK." }],
                ...(useMaxCompletionTokens
                  ? { max_completion_tokens: 256 }
                  : { max_tokens: 256 }),
              }),
              signal: AbortSignal.timeout(30000),
            });
          } catch (networkErr: any) {
            throw new Error(describeNetworkError(textUrl, networkErr));
          }
        };
        let response = await sendTextProbe(false);
        let text = await response.text();
        if (
          response.status === 400 &&
          /max_completion_tokens|max_tokens/i.test(text)
        ) {
          response = await sendTextProbe(true);
          text = await response.text();
        }
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${summarizeApiError(text).slice(0, 300)}`);
        }
        const data = JSON.parse(text);
        if (!extractChatCompletionText(data)?.trim()) throw new Error("文字模型没有返回正文。");
        results.text.status = "ok";
      } catch (error: any) {
        results.text.status = "error";
        results.text.error = error?.message || "Unknown text test error";
      } finally {
        results.text.latencyMs = Date.now() - textStart;
      }
    }
    if (target === "text") return res.json({ text: results.text });
    const imageStart = Date.now();
    try {
      if (imageApiType === "novelai") {
        if (!naiBaseUrl || !naiApiKey || !naiModel) {
          throw new Error("请先填写完整的 NovelAI 地址、Key 和模型名称。");
        }
        const width = Number(imageWidth) || 1216;
        const height = Number(imageHeight) || 640;
        let response: Response;
        try {
          response = await fetchProviderRequest(naiBaseUrl, {
            method: "POST",
            headers: jsonHeaders(naiApiKey),
            body: JSON.stringify({
              input: appendImage2GlobalQualityPrompt(
                naiModel,
                "A single green apple on a plain light background, API connectivity test.",
              ),
              model: naiModel,
              action: "generate",
              parameters: {
                width,
                height,
                scale: Number(imageCfg) || 5,
                sampler: imageSampler || "k_euler",
                steps: Number(imageSteps) || 28,
                n_samples: 1,
                negative_prompt: imageNegativePrompt || "",
                seed: 1,
              },
            }),
            signal: AbortSignal.timeout(120000),
          });
        } catch (networkErr: any) {
          throw new Error(describeNetworkError(naiBaseUrl, networkErr));
        }
        if (!response.ok) {
          const errorText = await response.text().catch(() => "");
          throw new Error(
            `HTTP ${response.status}: ${summarizeApiError(errorText).slice(0, 300)}`,
          );
        }
        const buffer = Buffer.from(await response.arrayBuffer());
        if (buffer[0] === 0x50 && buffer[1] === 0x4b) {
          const zip = await JSZip.loadAsync(buffer);
          if (!Object.keys(zip.files).some((file) => /\.png$/i.test(file))) {
            throw new Error("NovelAI 返回了 ZIP，但其中没有 PNG 图片。");
          }
        } else if (
          buffer.length < 8 ||
          buffer[0] !== 0x89 ||
          buffer[1] !== 0x50 ||
          buffer[2] !== 0x4e ||
          buffer[3] !== 0x47
        ) {
          throw new Error("NovelAI 返回成功，但响应里没有可读取的 PNG 图片。");
        }
        results.image.status = "ok";
        return res.json(results);
      }

      if (!imageBaseUrl || !imageApiKey || !imageModel) {
        throw new Error("请先填写完整的图片 API 地址、Key 和模型名称。");
      }
      const targetModel =
        normalizeTokenStationModelAlias(imageBaseUrl, imageModel) || imageModel;
      const size = imageSize || "1024x1024";
      const prompt = appendImage2GlobalQualityPrompt(
        targetModel,
        "A single green apple on a plain light background, API connectivity test.",
      );
      const promptRequest = buildPromptImageRequest(imageBaseUrl, imageApiKey, {
        model: targetModel,
        prompt,
        n: 1,
        size,
        quality: resolveImageQuality({ imageQuality }),
      });
      // Connectivity must probe the same base image route used by scene
      // generation. Contextual scene work adds references through
      // /images/edits; it does not make /responses an image endpoint.
      let response: Response;
      try {
        response = await fetchProviderRequest(promptRequest.url, {
          ...promptRequest.init,
          signal: AbortSignal.timeout(120000),
        });
      } catch (networkErr: any) {
        throw new Error(describeNetworkError(promptRequest.url, networkErr));
      }
      const text = await response.text();
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${summarizeApiError(text).slice(0, 300)}`);
      }
      const data = JSON.parse(text);
      if (!hasGeneratedImage(data)) {
        throw new Error("图片 API 返回成功，但响应里没有可读取的图片。");
      }
      results.image.status = "ok";
    } catch (error: any) {
      results.image.status = "error";
      results.image.error = error?.message || "Unknown image test error";
    } finally {
      results.image.latencyMs = Date.now() - imageStart;
    }

    res.json(results);
  });
}
