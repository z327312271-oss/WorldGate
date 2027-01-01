import type { GameSettings } from "../config/defaultSettings";
import type { Scenario } from "../types/game";
import type { CreatorPlanningSession } from "../../shared/creatorInterview";
import { DEFAULT_PANORAMA_IMAGE_SIZE } from "./settingsLogic";
import { ILLUSTRATED_MAP_TILE_SIZE } from "./worldExtensions";

export type SampleKind = "panorama" | "map";
export type SampleKeys = Record<SampleKind, string>;

// Only the digest of the drawing inputs is stored. Credentials are not inputs.
function fingerprint(inputs: unknown[]) {
  const text = JSON.stringify(inputs);
  let a = 2166136261, b = 16777619;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    a = Math.imul(a ^ ch, 16777619);
    b = Math.imul(b + ch, 2246822519);
  }
  return `${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
}

export function creatorSampleKeys(snapshot: CreatorPlanningSession, scenario: Scenario, settings: GameSettings): SampleKeys {
  const setup = snapshot.suggestion, sample = setup?.styleSample;
  if (!setup?.artGuide.trim() || !sample?.sceneContent.trim()) return { panorama: "", map: "" };
  const style = setup.artGuide.trim();
  const common = ["style-sample-v2", setup.worldTimeOfDay?.trim() || "", settings.imageApiType, settings.imageModel,
    settings.imageQuality, settings.imageBaseUrl, settings.runtimePromptPatches, Boolean((settings as any).disableImage2GlobalQualityPrompt)];
  return {
    panorama: fingerprint([...common, DEFAULT_PANORAMA_IMAGE_SIZE, style, sample.sceneContent.trim(), sample.sceneLighting.trim()]),
    map: fingerprint([...common, ILLUSTRATED_MAP_TILE_SIZE, scenario.illustratedMapArtGuide?.trim() || style,
      sample.regionName.trim(), (sample.mapContent || sample.sceneContent).trim()]),
  };
}
