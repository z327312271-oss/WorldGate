import { createHash } from "node:crypto";
import { ILLUSTRATED_MAP_TILE_SIZE } from "../../src/lib/worldExtensions";
import { DEFAULT_PANORAMA_IMAGE_SIZE } from "../../src/lib/settingsLogic";
import { assembleCreatorPanoramaPrompt, composeCreatorVisualBrief } from "../../shared/creatorPanoramaPrompt";
import { buildRuntimeMapImagePrompt } from "./runtimeMap";
import { generatePromptOnlyImage } from "./modelCalls";

/**
 * RULES G33 (2026-11-05): before building, the player sees the style as one
 * panorama and one map tile. Both use the production prompt builders, so the
 * sample shows what the real images will look like.
 */
export function buildCreatorStyleSamplePrompt(reqBody: any) {
  const kind = String(reqBody?.kind || "");
  const style = String(reqBody?.activeScenario?.imagePrompt || "").trim();
  const sample = reqBody?.styleSample || {};
  const content = String(sample.content || "").trim();
  if (!style || !content) throw new Error("缺少画风或示意场景内容。");
  if (kind === "panorama-style-sample") {
    return assembleCreatorPanoramaPrompt({
      brief: composeCreatorVisualBrief(content, String(sample.lighting || "").trim()),
      worldStyle: style,
    });
  }
  return buildRuntimeMapImagePrompt(
    { name: String(sample.regionName || "").trim(), mapPrompt: String(sample.mapContent || content).trim() },
    [], [], String(reqBody?.activeScenario?.illustratedMapArtGuide || style).trim(),
  );
}

type Sample = { image: string; prompt: string; createdAt: number };
const pending = new Map<string, Promise<Sample>>();

// A refresh or second tab can join the same paid drawing. No completed images,
// provider credentials or failed promises are kept in this map.
export async function generateCreatorStyleSample(reqBody: any, draw = generatePromptOnlyImage): Promise<Sample> {
  const { kind, settings = {}, projectId } = reqBody;
  const prompt = buildCreatorStyleSamplePrompt(reqBody);
  const panorama = kind === "panorama-style-sample";
  const size = panorama ? DEFAULT_PANORAMA_IMAGE_SIZE : `${ILLUSTRATED_MAP_TILE_SIZE}x${ILLUSTRATED_MAP_TILE_SIZE}`;
  const key = createHash("sha256").update(JSON.stringify([projectId, kind, prompt, size,
    settings.imageApiType, settings.imageBaseUrl, settings.imageModel, settings.imageQuality,
    settings.imageApiKey, settings.disableImage2GlobalQualityPrompt, settings.runtimePromptPatches])).digest("hex");
  const existing = pending.get(key);
  if (existing) return existing;
  const task = draw({
    settings, prompt, size, singleRequestTimeoutMs: 300_000,
    prefix: panorama ? "panorama_style_sample" : "map_style_sample",
    label: panorama ? "creator-panorama-style-sample" : "creator-map-style-sample",
    promptId: "generate-creator-concept-image",
  }).then(generated => ({ image: generated.url, prompt: generated.prompt, createdAt: Date.now() }));
  pending.set(key, task);
  try { return await task; } finally { pending.delete(key); }
}
