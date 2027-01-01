import type { Express } from "express";
import { createHash } from "node:crypto";
import {
  authHeaders,
  describeNetworkError,
  fetchProviderRequest,
  normalizeEndpoint,
  resolveModelsFallbackUrl,
  resolveModelsUrl,
} from "../providerUtils";

function modelIdFromEntry(entry: any): string | null {
  if (typeof entry === "string") return entry;
  if (!entry || typeof entry !== "object") return null;

  const id =
    entry.id ||
    entry.name ||
    entry.model ||
    entry.title ||
    entry.display_name ||
    entry.displayName;

  return typeof id === "string" && id.trim() ? id.trim() : null;
}

function extractModelIds(data: any): string[] {
  const candidates = Array.isArray(data)
    ? data
    : Array.isArray(data?.data)
      ? data.data
      : Array.isArray(data?.models)
        ? data.models
        : Array.isArray(data?.model)
          ? data.model
          : [];

  return Array.from(
    new Set(candidates.map(modelIdFromEntry).filter(Boolean) as string[]),
  );
}

function imageModelIdsFrom(modelIds: string[], baseUrl: string): string[] {
  const imageModels = modelIds.filter((id) => /(^|[-_])image($|[-_.0-9])/i.test(id));
  const usableModels = imageModels.length > 0 ? imageModels : modelIds;

  if (
    baseUrl.toLowerCase().includes("tokenstation.top") &&
    usableModels.includes("gpt-image-2") &&
    !usableModels.includes("image2")
  ) {
    return ["image2", ...usableModels];
  }

  return usableModels;
}

const NOVELAI_IMAGE_MODELS = [
  "nai-diffusion-3",
  "nai-diffusion-4-5-full",
  "nai-diffusion-4-full",
  "nai-diffusion-furry",
  "safe-diffusion",
];

const NOVELAI_SAMPLERS = [
  "k_euler",
  "k_euler_ancestral",
  "k_dpmpp_2s_ancestral",
  "k_dpmpp_2m_sde",
  "ddim",
];

async function fetchModelsResponse(
  modelsUrl: string,
  baseUrl: string,
  headers: Record<string, string>,
): Promise<Response> {
  const requestHeaders = { Accept: "application/json", ...headers };
  let firstError: any = null;
  let response: Response | null = null;

  try {
    response = await fetchProviderRequest(modelsUrl, {
      headers: requestHeaders,
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    firstError = error;
  }

  if (!response || !response.ok) {
    const fallbackUrl = resolveModelsFallbackUrl(modelsUrl, baseUrl);
    if (fallbackUrl && fallbackUrl !== modelsUrl) {
      try {
        const fallbackResponse = await fetchProviderRequest(fallbackUrl, {
          headers: requestHeaders,
          signal: AbortSignal.timeout(20_000),
        });
        if (fallbackResponse && (fallbackResponse.ok || !response)) {
          response = fallbackResponse;
        }
      } catch (error) {
        if (!response) {
          if (firstError) {
            throw new Error(describeNetworkError(modelsUrl, firstError));
          }
          throw new Error(describeNetworkError(fallbackUrl, error));
        }
      }
    }
  }

  if (!response) {
    throw new Error(describeNetworkError(modelsUrl, firstError));
  }

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Failed to fetch models: ${response.status} ${text}`);
  }

  return response;
}

export function registerDiscoveryRoutes(app: Express) {
  app.post("/api/fetch-models", async (req, res) => {
    try {
      const { baseUrl, apiKey } = req.body || {};
      if (!baseUrl) throw new Error("Base URL is required");

      const targetUrl = resolveModelsUrl(baseUrl);
      const headers = authHeaders(apiKey);
      if (process.env.NODE_ENV === "development") {
        const key = new Headers(headers).get("authorization")?.replace(/^Bearer\s+/i, "") || "";
        console.info("[provider:model-discovery]", {
          host: new URL(targetUrl).host,
          keyFingerprint: key ? createHash("sha256").update(key).digest("hex").slice(0, 12) : null,
        });
      }
      const response = await fetchModelsResponse(
        targetUrl,
        baseUrl,
        headers,
      );

      let data: any = [];
      try {
        data = await response.json();
      } catch (e: any) {
        console.warn("Failed to parse fetch-models JSON:", e.message);
      }

      const modelIds = extractModelIds(data);
      res.json({
        data: modelIds.map((id) => ({ id })),
        models: modelIds,
        raw: data,
      });
    } catch (error: any) {
      console.error("Fetch models error:", error);
      res
        .status(500)
        .json({ error: error?.message || "Internal server error" });
    }
  });

  app.post("/api/fetch-image-options", async (req, res) => {
    try {
      const { baseUrl, apiKey, isNai } = req.body || {};
      if (!baseUrl) throw new Error("Base URL is required");

      if (isNai) {
        return res.json({
          models: NOVELAI_IMAGE_MODELS,
          samplers: NOVELAI_SAMPLERS,
          source: "known-novelai-options",
        });
      }

      const headers = authHeaders(apiKey);
      const modelsUrl = resolveModelsUrl(baseUrl);
      const modelsResp = await fetchModelsResponse(modelsUrl, baseUrl, headers);

      let models = [];
      try {
        const data = await modelsResp.json();
        models = imageModelIdsFrom(extractModelIds(data), baseUrl);
      } catch (parseError: any) {
        console.warn("Failed to parse models JSON:", parseError.message);
      }

      let samplers = [];
      try {
        const normalizedBase = normalizeEndpoint(baseUrl);
        const sdUrlOrigin = normalizedBase.includes("/api/")
          ? normalizedBase.split("/api/")[0]
          : new URL(normalizedBase).origin;
        const samplersUrl = `${sdUrlOrigin}/sdapi/v1/samplers`;
        const samplersResp = await fetchProviderRequest(samplersUrl, {
          headers,
          signal: AbortSignal.timeout(10_000),
        }).catch(() => null);
        if (samplersResp && samplersResp.ok) {
          const contentType = samplersResp.headers.get("content-type");
          if (contentType && contentType.includes("application/json")) {
            try {
              const data = await samplersResp.json();
              if (Array.isArray(data)) {
                samplers = data.map((s: any) => s.name);
              }
            } catch (e: any) {
              console.warn("Failed to parse samplers JSON:", e.message);
            }
          }
        }
      } catch (e) {}

      res.json({ models, samplers });
    } catch (error: any) {
      console.error("Fetch image options error:", error);
      res
        .status(500)
        .json({ error: error?.message || "Internal server error" });
    }
  });

}
