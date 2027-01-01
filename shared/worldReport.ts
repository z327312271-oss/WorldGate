import type { Scenario, ScenarioCharacterRosterEntry, ScenarioMapRegion, ScenarioMapSpaceBlueprint, ScenarioWorldSourceMode } from "../src/types/game";
import type { CreatorPassage } from "./creatorConnectedScenes";
import type { CreatorRegionCatalog } from "./creatorRegionPlan";

export interface WorldReportContent {
  title: string;
  overview: string;
  worldRules: string;
  playerIdentity: string;
  worldSourceMode?: ScenarioWorldSourceMode;
  worldSourceName?: string;
  startingRegionId: string;
  startingSceneName: string;
  sceneStyle: string;
  characterStyle: string;
  mapStyle: string;
  illustrationPrompt: string;
  regions: ScenarioMapRegion[];
  mapSpaces: ScenarioMapSpaceBlueprint[];
  passages: CreatorPassage[];
  regionCatalog: CreatorRegionCatalog;
  characters: ScenarioCharacterRosterEntry[];
  notes: string[];
}

export interface WorldReport {
  version: 1;
  workflowVersion?: "staged-legacy-v1" | "auto-text-world-v1";
  revision: number;
  wish: string;
  referenceImage?: string;
  content?: WorldReportContent;
  illustration?: { image: string; input: string };
  textPlanReady?: boolean;
  messages: Array<{ role: "user" | "assistant"; text: string }>;
  status: "draft" | "building" | "paused" | "complete";
  approvedRevision?: number;
  error?: string;
}

export const createWorldReport = (): WorldReport => ({
  version: 1, workflowVersion: "staged-legacy-v1", revision: 0, wish: "", messages: [], status: "draft",
});

export function reportIllustrationInput(content: WorldReportContent) {
  return JSON.stringify([content.illustrationPrompt, content.sceneStyle]);
}

export function assertReportEditable(report: WorldReport) {
  if (report.approvedRevision !== undefined || report.status !== "draft") {
    throw new Error("这份报告已经确认制作，不能通过对话改写正在制作的世界。");
  }
}

/** Materialize the approved plan; later models elaborate these names, never re-plan the roster. */
export function scenarioFromWorldReport(source: Scenario, report: WorldReport): Scenario {
  const c = report.content;
  if (!c) throw new Error("请先生成世界报告。");
  return {
    ...source, title: c.title, description: c.overview, systemPrompt: c.worldRules,
    // A nonempty startingLocation makes legacy normalization invent placeholder scenes.
    playerIdentity: c.playerIdentity, startingLocation: "", seedLocations: [],
    imagePrompt: c.sceneStyle, characterArtGuide: c.characterStyle,
    characterArtStyle: { prompt: c.characterStyle },
    illustratedMapArtGuide: c.mapStyle,
    mapRegions: structuredClone(c.regions), mapSpaces: structuredClone(c.mapSpaces),
    creativeBrief: {
      ...source.creativeBrief, worldSourceMode: c.worldSourceMode, worldSourceName: c.worldSourceName,
      worldReport: report, creatorWorkflowVersion: 2, creatorDraft: true,
      wish: report.wish, planText: c.overview, sceneConceptPrompt: c.illustrationPrompt,
      worldSpaceStructure: c.regions.map(r => `${r.name}：${r.description}`).join("\n"),
      worldCharacterStructure: c.characters.map(p => `${p.name}：${p.role || ""}`).join("\n"),
      regionCount: c.regions.length, regionCountTarget: c.regions.length,
      characterCount: c.characters.length, characterRoster: structuredClone(c.characters),
      regionCatalog: structuredClone(c.regionCatalog), worldDesignPassages: structuredClone(c.passages),
      regionPlanInstruction: `采用已确认的区域和场景名单，不改名、不遗漏。出生区域：${c.startingRegionId}，出生地点：${c.startingSceneName}。`,
      worldDesignConnectedDraft: undefined, worldDesignConnectionDraft: undefined,
      worldDesignSceneLinks: undefined, worldDesignTarget: "scenes",
      worldDesign: { wish: report.wish, phase: "locations", planningMode: "connected" },
    },
  };
}

export function approveWorldReport(source: Scenario): Scenario {
  const report = source.creativeBrief?.worldReport;
  if (!report?.content) throw new Error("请先生成世界报告。");
  if (report.approvedRevision !== undefined) {
    if (report.approvedRevision !== report.revision) throw new Error("报告版本已变化，不能沿用旧确认。");
    return { ...source, creativeBrief: { ...source.creativeBrief,
      worldReport: { ...report, status: "building", error: undefined } } };
  }
  assertReportEditable(report);
  if (source.presetLocations?.length || source.openingScenes?.length || source.characterProfiles?.length) {
    throw new Error("已有制作成果的工程不能被新报告覆盖，请新建世界。");
  }
  return scenarioFromWorldReport(source, {
    ...report, approvedRevision: report.revision, status: "building", error: undefined,
  });
}

export function assertApprovedReport(scenario: Scenario) {
  const report = scenario.creativeBrief?.worldReport;
  if (!report?.content || report.approvedRevision !== report.revision) {
    throw new Error("当前报告尚未确认，不能开始批量制作。");
  }
  const c = report.content;
  const regionKey = (regions: ScenarioMapRegion[]) => JSON.stringify(regions.map(r =>
    [r.id, r.name, r.mapSpaceId, r.gridX, r.gridY, r.plannedSceneNames, [...(r.connectedRegionIds || [])].sort(), r.parentRegionId || ""]));
  if (regionKey(scenario.mapRegions || []) !== regionKey(c.regions)
    || JSON.stringify((scenario.creativeBrief?.characterRoster || []).map(p => [p.id, p.name]))
      !== JSON.stringify(c.characters.map(p => [p.id, p.name]))) {
    throw new Error("制作内容与已确认报告的区域或人物名单不一致，已停止后续请求。");
  }
}

export function applyReportStartingLocation(scenario: Scenario): Scenario {
  const c = scenario.creativeBrief?.worldReport?.content;
  if (!c) return scenario;
  const start = scenario.presetLocations?.find(l => l.regionId === c.startingRegionId && l.name === c.startingSceneName);
  if (!start) throw new Error("场景设计遗漏了报告中确认的出生地点，尚未开始制作图片。");
  return { ...scenario, startingLocation: start.name,
    presetLocations: scenario.presetLocations?.map(l => ({ ...l,
      role: l.id === start.id ? "start" : l.role === "start" ? "other" : l.role,
      openingPriority: l.id === start.id ? "core" : l.openingPriority === "core" ? "nearby" : l.openingPriority,
    })),
  };
}
