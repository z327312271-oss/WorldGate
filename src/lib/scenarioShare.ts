import type { Scenario } from "../types/game";
import { normalizeScenarioLocationVisualFacts } from "../../shared/locationVisualFacts";
import { previousLocationImagePrompt } from "../../shared/locationImagePrompt";
import { prepareScenarioForPlayOrSave } from "./scenarioDefaults";
import { normalizeOpeningFirstMomentEvent } from "./openingFirstMoment";
import { MAX_PRESET_LOCATIONS, normalizeMapRegions } from "./presetLocationBlueprint";
import { downloadJsonFile, sanitizeShareFileName } from "./shareFiles";
import { normalizeWorldState } from "./worldState";

export const WORLD_CARD_FORMAT = "world-gate.world-card";
export const WORLD_CARD_VERSION = 1;

const SINGLE_IMAGE_POSITION: Scenario["imagePosition"] = "interleaved";

export type WorldCardPackage = {
  format: typeof WORLD_CARD_FORMAT;
  version: typeof WORLD_CARD_VERSION;
  exportedAt: string;
  scenario: Scenario;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function normalizeParagraphCount(value: unknown, fallback = "4") {
  const text = String(value || "").trim();
  const numbers = text.match(/\d+/g)?.map(Number).filter(Number.isFinite) || [];
  if (numbers.length === 0) return fallback;
  if (numbers.length >= 2) {
    const low = Math.min(numbers[0], numbers[1]);
    const high = Math.max(numbers[0], numbers[1]);
    return `${Math.max(1, Math.min(6, low))}-${Math.max(1, Math.min(6, high))}`;
  }
  return String(Math.max(1, Math.min(6, numbers[0])));
}

function createImportedScenarioId() {
  return `imported_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeTextList(value: unknown) {
  const source = Array.isArray(value)
    ? value
    : String(value || "").split(/\r?\n/);
  const used = new Set<string>();
  return source
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .filter((item) => {
      const key = item.toLowerCase();
      if (used.has(key)) return false;
      used.add(key);
      return true;
    })
    .slice(0, 30);
}

function normalizeOpeningMode(value: unknown) {
  const mode = String(value || "").trim();
  return mode === "auto" ||
    mode === "natural_panorama" ||
    mode === "state_package" ||
    mode === "seed_only"
    ? mode
    : undefined;
}

function normalizeOpeningPriority(value: unknown) {
  const priority = String(value || "").trim();
  return priority === "core" || priority === "nearby" || priority === "optional"
    ? priority
    : undefined;
}

function normalizeCoordinate(value: unknown, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Number(numeric.toFixed(2)) : fallback;
}

function normalizePresetLocations(value: unknown): NonNullable<Scenario["presetLocations"]> {
  const source = Array.isArray(value) ? value : [];
  const used = new Set<string>();
  return source
    .map((item, index) => {
      const fromText = typeof item === "string";
      if (!fromText && !isRecord(item)) return null;
      const record = item as Record<string, unknown>;
      const name = String(fromText ? item : record.name || "").trim();
      if (!name) return null;
      const rawId = String(fromText ? "" : record.id || "").trim();
      const id = rawId || `preset_location_${index + 1}`;
      const key = id.toLowerCase();
      if (used.has(key)) return null;
      used.add(key);
      const angle = (index / Math.max(1, source.length)) * Math.PI * 2 - Math.PI / 2;
      const radius = 1.7 + Math.floor(index / 8) * 0.72;
      const x = Number(fromText ? Math.cos(angle) * radius : record.x);
      const y = Number(fromText ? Math.sin(angle) * radius : record.y);
      return {
        id,
        name,
        description: String(fromText ? "" : record.description || "").trim(),
        role: (String(fromText ? "other" : record.role || "other").trim() ||
          "other") as NonNullable<Scenario["presetLocations"]>[number]["role"],
        regionId: String(fromText ? "" : record.regionId || "")
          .trim()
          .slice(0, 80),
        x: Number.isFinite(x) ? Number(x.toFixed(2)) : 0,
        y: Number.isFinite(y) ? Number(y.toFixed(2)) : 0,
        z: normalizeCoordinate(fromText ? 0 : record.z),
        floorLabel: String(fromText ? "" : record.floorLabel || "")
          .trim()
          .slice(0, 80),
        connections: normalizeTextList(fromText ? [] : record.connections),
        openingMode: normalizeOpeningMode(fromText ? undefined : record.openingMode),
        openingPriority: normalizeOpeningPriority(fromText ? undefined : record.openingPriority),
        connectionRole: ["leaf", "ordinary", "hub"].includes(
          String(fromText ? "" : record.connectionRole || "").trim(),
        )
          ? String(record.connectionRole).trim() as NonNullable<Scenario["presetLocations"]>[number]["connectionRole"]
          : undefined,
        interactionFocus: String(fromText ? "" : record.interactionFocus || "")
          .trim()
          .slice(0, 500),
        navigationHint: String(fromText ? "" : record.navigationHint || "")
          .trim()
          .slice(0, 500),
        imagePromptHint: String(fromText ? "" : record.imagePromptHint || "").trim(),
        previousImagePromptHint: fromText ? undefined : previousLocationImagePrompt(record),
        visualFacts: normalizeScenarioLocationVisualFacts(fromText ? undefined : record.visualFacts),
        characterProfileId: String(fromText ? "" : record.characterProfileId || "")
          .trim()
          .slice(0, 80),
        markerX: Math.max(0.08, Math.min(0.92, normalizeCoordinate(fromText ? 0.5 : record.markerX, 0.5))),
        markerY: Math.max(0.12, Math.min(0.88, normalizeCoordinate(fromText ? 0.5 : record.markerY, 0.5))),
        generationMode:
          String(fromText ? "" : record.generationMode || "").trim() === "connector"
            ? "connector"
            : "text",
        connectionCandidateRegionIds: Array.isArray(record.connectionCandidateRegionIds)
          ? record.connectionCandidateRegionIds
              .map((value) => String(value || "").trim().slice(0, 80))
              .filter(Boolean)
              .slice(0, 4)
          : undefined,
      };
    })
    .filter(Boolean)
    .slice(0, MAX_PRESET_LOCATIONS) as NonNullable<Scenario["presetLocations"]>;
}

function normalizeOpeningScenes(value: unknown): NonNullable<Scenario["openingScenes"]> {
  const source = Array.isArray(value) ? value : [];
  const used = new Set<string>();
  return source
    .map((item, index) => {
      if (!isRecord(item) || !isRecord(item.scene)) return null;
      const title = String(item.title || item.scene.title || "").trim();
      const rawId = String(item.id || "").trim();
      const id = rawId || `opening_scene_${index + 1}`;
      const key = id.toLowerCase();
      if (!title || used.has(key)) return null;
      used.add(key);
      return {
        ...item,
        id,
        title,
        description: String(item.description || "").trim(),
        scene: item.scene as unknown as NonNullable<Scenario["openingScenes"]>[number]["scene"],
        scenes: Array.isArray(item.scenes)
          ? (item.scenes as unknown as NonNullable<Scenario["openingScenes"]>[number]["scenes"])
          : undefined,
        mapNodes: Array.isArray(item.mapNodes) ? item.mapNodes : undefined,
        mapEdges: Array.isArray(item.mapEdges) ? item.mapEdges : undefined,
        statusValues: isRecord(item.statusValues) ? item.statusValues : undefined,
        worldCharacters: isRecord(item.worldCharacters) ? item.worldCharacters : undefined,
        worldState: isRecord(item.worldState) ? normalizeWorldState(item.worldState) : undefined,
      } as unknown as NonNullable<Scenario["openingScenes"]>[number];
    })
    .filter(Boolean)
    .slice(0, 99) as NonNullable<Scenario["openingScenes"]>;
}

export function normalizeScenarioForShare(scenario: Scenario): Scenario {
  const next = cloneJson(scenario);
  delete next.isBuiltin;
  return prepareScenarioForPlayOrSave({
    ...next,
    playerIdentity: String(next.playerIdentity || "").trim(),
    startingLocation: String(next.startingLocation || "").trim(),
    seedLocations: normalizeTextList(next.seedLocations),
    mapRegions: normalizeMapRegions(next.mapRegions),
    presetLocations: normalizePresetLocations(next.presetLocations),
    openingScenes: normalizeOpeningScenes(next.openingScenes),
    openingFirstMomentEvent: normalizeOpeningFirstMomentEvent(
      next.openingFirstMomentEvent,
    ),
    mainObjective: String(next.mainObjective || "").trim(),
    locationDesignGuide: String(next.locationDesignGuide || "").trim(),
    characterArtGuide: String(next.characterArtGuide || "").trim(),
    initialWorldState: normalizeWorldState(next.initialWorldState),
    paragraphCount: normalizeParagraphCount(next.paragraphCount),
    imageCount: "1",
    imagePosition: SINGLE_IMAGE_POSITION,
    puzzleModeEnabled: false,
  });
}

export function createWorldCardPackage(scenario: Scenario): WorldCardPackage {
  return {
    format: WORLD_CARD_FORMAT,
    version: WORLD_CARD_VERSION,
    exportedAt: new Date().toISOString(),
    scenario: normalizeScenarioForShare(scenario),
  };
}

export function downloadWorldCard(scenario: Scenario) {
  const title = sanitizeShareFileName(scenario.title, "world-card");
  downloadJsonFile(createWorldCardPackage(scenario), `${title}.worldcard.json`);
}

export async function downloadCreatorProject(scenario: Scenario) {
  const title = sanitizeShareFileName(scenario.title, "creator-project");
  const { packageCreatorProjectFile, downloadCreatorProjectFile } = await import("./creatorProjectAssets");
  // A downloaded file leaves this computer: carry compressed copies, not masters.
  const archive = await packageCreatorProjectFile(scenario, undefined, undefined, { deliveryCopies: true });
  await downloadCreatorProjectFile(archive, `${title}.worldproject`);
  return "";
}

export function normalizeImportedScenario(input: unknown): Scenario {
  const packageRecord = isRecord(input) ? input : null;
  const source =
    packageRecord?.format === WORLD_CARD_FORMAT && isRecord(packageRecord.scenario)
      ? packageRecord.scenario
      : packageRecord;

  if (!isRecord(source)) {
    throw new Error("这个文件不是可导入的世界卡。");
  }

  const title = String(source.title || "").trim();
  const description = String(source.description || "").trim();
  const systemPrompt = String(source.systemPrompt || "").trim();
  const isCreatorDraft = isRecord(source.creativeBrief) && source.creativeBrief.creatorDraft === true;
  if (!title) {
    throw new Error("这个世界卡缺少标题。");
  }
  if (!systemPrompt && !description && !isCreatorDraft) {
    throw new Error("这个世界卡缺少世界设定。");
  }

  const scenario = cloneJson(source) as Partial<Scenario>;
  return prepareScenarioForPlayOrSave({
    ...scenario,
    id: createImportedScenarioId(),
    title,
    description,
    playerIdentity: String(scenario.playerIdentity || "").trim(),
    startingLocation: String(scenario.startingLocation || "").trim(),
    seedLocations: normalizeTextList(scenario.seedLocations),
    mapRegions: normalizeMapRegions(scenario.mapRegions),
    presetLocations: normalizePresetLocations(scenario.presetLocations),
    openingScenes: normalizeOpeningScenes(scenario.openingScenes),
    openingFirstMomentEvent: normalizeOpeningFirstMomentEvent(
      scenario.openingFirstMomentEvent,
    ),
    mainObjective: String(scenario.mainObjective || "").trim(),
    locationDesignGuide: String(scenario.locationDesignGuide || "").trim(),
    characterArtGuide: String(scenario.characterArtGuide || "").trim(),
    initialWorldState: normalizeWorldState(scenario.initialWorldState),
    systemPrompt: systemPrompt || description,
    isBuiltin: false,
    paragraphCount: normalizeParagraphCount(scenario.paragraphCount),
    imageCount: "1",
    imagePosition: SINGLE_IMAGE_POSITION,
    puzzleModeEnabled: false,
  } as Scenario);
}
