import type { Scenario, ScenarioCharacterProfile, ScenarioCharacterRosterEntry } from "../src/types/game";
import type { GameSettings } from "../src/config/defaultSettings";
import * as api from "../src/lib/api";
import { normalizeStyleReferenceImages } from "../src/lib/scenarioDefaults";
import { applyDeepWorldOverview, creatorWorldContextText, hasAuthoredCreatorLocations, refreshCreatorWorldContext } from "../shared/creatorWorldOverview";
export { applyDeepWorldOverview } from "../shared/creatorWorldOverview";
import { normalizeMapRegions } from "../src/lib/presetLocationBlueprint";
import { deriveScenarioLocationFieldsFromBlueprint, normalizePresetLocationBlueprint } from "../src/lib/presetLocationBlueprint";
import { normalizeScenarioMapSpaces, normalizeScenarioMapPortals } from "../src/lib/illustratedMapBlueprint";
import { isCompleteCharacterDossier } from "../src/lib/characterDossiers";
import { creatorCharacterAssignmentsReady } from "../src/lib/creatorBuildReadiness";
import { validateCreatorLocationGraph } from "../src/lib/creatorWorldPlan";
import {
  mergeTopologyRegion, completeTopologyLocations, mergeCreatorRegionalScenes,
  mergeCreatorRegionalPlanningNotes, mergeCreatorRegionPlanReview, collectCreatorRegionalSceneLinks,
  ensureSingleStartLocationForWizard,
} from "../src/lib/creatorRegionalScenePlanning";
import { groupCreatorRegions } from "../shared/creatorRegionRequests";
import { assertTopologyMatches, isProgramTopology } from "../shared/creatorTopologyFirst";
import { buildCreatorRegionPlanInput, creatorRegionPlanInputHash } from "../shared/creatorRegionPlan";
import { isProfileFirstPlanning, PERSON_ROSTER_CHARACTER_PLANNING, recommendCreatorCharacterCount } from "../shared/creatorCharacterPlanning";
import { buildCreatorDossierRequest, mergeRosterCoreSchedulesIntoProfiles } from "../shared/creatorDossierRequests";
import { normalizeCharacterPortraitLibraryTarget } from "../shared/characterPortraitLibrary";
import { BALANCED_TOPOLOGY } from "../shared/creatorTopologyFirst";
import { connectedSceneInputKey } from "../shared/creatorConnectedScenes";
import { creatorBriefRegionIds } from "../shared/creatorStudioLayout";

export const DEEP_TEXT_STAGES = [
  "world-overview", "region-catalog", "region-layout", "scene-topology",
  "regional-scenes", "connections", "scene-visual-briefs", "character-roster",
  "character-dossiers", "character-placements", "scene-style", "character-style",
] as const;
export type DeepTextStage = typeof DEEP_TEXT_STAGES[number];
export type WorldAccess = {
  get: () => Scenario;
  update: (change: (latest: Scenario) => Scenario) => void;
  step: <T>(id: string, work: () => Promise<T>) => Promise<T>;
};
const findProfile = (entry: ScenarioCharacterRosterEntry, profiles: ScenarioCharacterProfile[]) =>
  profiles.find(p => p.id === entry.id || p.name.trim().toLocaleLowerCase() === entry.name.trim().toLocaleLowerCase());

function graphIssues(s: Scenario) {
  return validateCreatorLocationGraph(s.mapRegions || [], s.presetLocations || [], s.mapPortals || []);
}

function normalizeConnectionReferences(s: Scenario): Scenario {
  const locations = s.presetLocations || [];
  const byId = new Map(locations.map(location => [location.id, location]));
  const byName = new Map(locations.map(location => [location.name.trim(), location.id]));
  const normalize = (value: unknown) => {
    if (typeof value !== "string") return "";
    if (byId.has(value)) return value;
    if (byName.has(value.trim())) return byName.get(value.trim())!;
    return value;
  };
  const next = locations.map(location => ({
    ...location,
    connections: [...new Set((location.connections || []).map(normalize)
      .filter(id => id !== location.id && byId.has(id)))],
  }));
  return { ...s, presetLocations: next };
}

/** RULES G30: worlds started from the one-idea chat generate scenes only. */
export const deepScenesOnly = (s: Scenario) => Boolean(s.creativeBrief?.creatorInterview);

export function deepTextIssues(s: Scenario, styleExamples = true) {
  const issues: string[] = [];
  if (!s.creativeBrief?.planText?.trim()) issues.push("世界概览未完成");
  if (!s.mapRegions?.length) issues.push("区域未完成");
  if (!s.presetLocations?.length) issues.push("场景未完成");
  if (s.creativeBrief?.worldDesign?.phase !== "complete") issues.push("连接未完成");
  issues.push(...graphIssues(s));
  // RULES G62: with 「先画起点区域」 only the start region needs briefs now; the rest are written when drawn.
  const briefRegions = creatorBriefRegionIds(s);
  for (const p of s.presetLocations || []) if (!p.imagePromptHint?.trim() && (!briefRegions || briefRegions.has(p.regionId || "")))
    issues.push(`${p.name}缺少作画说明`);
  // RULES G30: a world started from one idea builds scenes first; characters
  // come in a later flow, so their absence is not an unfinished text world.
  const scenesOnly = deepScenesOnly(s);
  if (!scenesOnly && !creatorCharacterAssignmentsReady(s)) issues.push("人物最终地点未满足原规则");
  for (const c of scenesOnly ? [] : s.creativeBrief?.characterRoster || []) {
    if (!isCompleteCharacterDossier(findProfile(c, s.characterProfiles || []))) issues.push(`${c.name}缺少完整档案`);
  }
  if (styleExamples && !s.creativeBrief?.sceneStyleReferenceImage?.image) issues.push("缺少场景画风实例");
  if (styleExamples && !scenesOnly && !s.creativeBrief?.characterStyleReferenceImage?.image) issues.push("缺少人物画风实例");
  return issues;
}

// Original API clients are deliberately reused, including their prompt builders,
// research streaming, validators and partial-result errors.
/**
 * RULES G30: when the content review says a scene's drawing description
 * contradicts the real connections, rewrite that description once with the
 * review reason, instead of only showing the player an error. Connections are
 * never changed here. Returns the scene ids that received a new description.
 */
export async function rewriteReviewedVisualBriefs(
  access: WorldAccess,
  settings: GameSettings,
  issues: Array<{ sceneId?: string; characterId?: string; message: string }>,
) {
  const { get, update, step } = access;
  const source = get();
  const byId = new Map((source.presetLocations || []).map(p => [p.id, p]));
  const reasons = new Map<string, string[]>();
  for (const issue of issues) {
    if (!issue.sceneId || issue.characterId || !byId.get(issue.sceneId)?.imagePromptHint?.trim()) continue;
    reasons.set(issue.sceneId, [...(reasons.get(issue.sceneId) || []), issue.message]);
  }
  if (!reasons.size) return [] as string[];
  const targets = [...reasons.keys()].map(id => byId.get(id)!);
  const regions = (source.mapRegions || []).filter(r => targets.some(p => p.regionId === r.id));
  const fixed: string[] = [];
  await Promise.allSettled(groupCreatorRegions(regions).map(batch => step(`scene-visual-briefs:review-fix:${batch.map(r => r.id).join(",")}`, async () => {
    const requestSource = get();
    const locations = targets.filter(p => batch.some(r => r.id === p.regionId));
    const r = await api.generateLocationVisualBriefs({
      scenario: requestSource,
      settings,
      targetRegion: batch[0],
      targetRegions: batch,
      locations,
      generationInstruction: [
        creatorWorldContextText(requestSource, "visual", batch.map(region => region.id)),
        ["[上一稿被打回的原因]", ...locations.map(p => `${p.name}：${reasons.get(p.id)!.join("；")}`)].join("\n"),
      ].join("\n\n"),
      acceptPartial: true,
    });
    const next = new Map(r.briefs.map(b => [b.id, b.imagePromptHint]));
    update(s => refreshCreatorWorldContext({ ...s, presetLocations: s.presetLocations?.map(p => next.has(p.id)
      ? { ...p, imagePromptHint: next.get(p.id), previousImagePromptHint: undefined } : p) }));
    fixed.push(...next.keys());
  })));
  return fixed;
}

export async function runDeepTextWorkflow(access: WorldAccess, settings: GameSettings, styleExamples = true) {
  const { get, update, step } = access;
  const settle = async (tasks: Promise<unknown>[]) => {
    const results = await Promise.allSettled(tasks);
    const errors = results.flatMap(r => r.status === "rejected" ? [r.reason instanceof Error ? r.reason.message : String(r.reason)] : []);
    if (errors.length) throw new Error(errors.join("\n"));
  };
  const saveLocations = (locations: Scenario["presetLocations"], extra: Partial<Scenario> = {}) =>
    update(s => ({ ...s, ...extra, presetLocations: locations,
      ...deriveScenarioLocationFieldsFromBlueprint(locations || [], s) }));
  const instruction = () => get().creativeBrief?.regionPlanInstruction || "";
  if (!get().creativeBrief?.planText?.trim()) await step("world-overview", async () => {
    const s = get();
    const result = await api.generateCreativeWorldPlan({ scenario: s, settings, wish: s.creativeBrief!.wish!,
      gameplayLoops: s.creativeBrief?.gameplayLoops, selectedGameplayLoopId: s.creativeBrief?.selectedGameplayLoopId,
      recommendRegionCount: true });
    update(latest => applyDeepWorldOverview(latest, result));
  });

  if (!hasAuthoredCreatorLocations(get())) {
    update(s => ({ ...s, mapRegions: [], presetLocations: [], mapSpaces: [], mapPortals: [] }));
  }

  const style = async (kind: "scene" | "character") => {
    const s = get();
    if (kind === "scene" ? s.creativeBrief?.sceneStyleReferenceImage?.image : s.creativeBrief?.characterStyleReferenceImage?.image) return;
    await step(`${kind}-style`, async () => {
      const result = await api.generateCreatorConceptImage({ settings, activeScenario: s, kind: `${kind}-style-reference` });
      update(latest => {
        if (kind === "scene") {
          const refs = latest.styleReferenceImages || [];
          const retained = refs.length >= 12 ? [refs[0], ...refs.slice(-10)] : refs;
          const next = normalizeStyleReferenceImages([...retained, result.image]);
          return { ...latest, styleReferenceImages: next, referenceImage: next[0] || "",
            creativeBrief: { ...latest.creativeBrief,
              sceneStyleReferenceImage: refs.length ? latest.creativeBrief?.sceneStyleReferenceImage || { image: next[0] } : result } };
        }
        const refs = latest.characterArtStyle?.referenceImages || [];
        const retained = refs.length >= 12 ? [refs[0], ...refs.slice(-10)] : refs;
        const reference = { id: `world_character_style_${Date.now()}`, image: result.image, prompt: result.prompt,
          note: "AI 生成人物画风参考", usage: "style" as const, createdAt: result.createdAt || Date.now() };
        return { ...latest, characterArtStyle: { ...latest.characterArtStyle,
          prompt: latest.characterArtGuide || latest.characterArtStyle?.prompt,
          referenceImages: [...retained, reference] },
          creativeBrief: { ...latest.creativeBrief, characterStyleReferenceImage: refs.length
            ? latest.creativeBrief?.characterStyleReferenceImage || { image: refs[0].image, prompt: refs[0].prompt, createdAt: refs[0].createdAt }
            : result } };
      });
    });
  };

  const world = async () => {
    // Large deep-agent worlds use the same bounded connected planner as the
    // creator UI: one small research/identity pass, parallel scene-name
    // batches, then a single layout pass. The legacy catalog request can
    // spend its entire 300s budget waiting for one oversized JSON response.
    // Keep this recovery branch before the legacy catalog call so an already
    // exhausted catalog request is never replayed.
    const targetRegionCount = get().creativeBrief?.regionCountTarget;
    if (Number.isInteger(targetRegionCount) && targetRegionCount! >= 10
      && (!get().mapRegions?.length
        || (get().creativeBrief?.worldDesign?.planningMode === "connected"
          && get().creativeBrief?.worldDesign?.phase !== "complete"))) {
      if (!get().mapRegions?.length) {
        await step("region-catalog", async () => {
          const source = get();
          const planningScenario: Scenario = {
            ...source,
            creativeBrief: { ...source.creativeBrief, connectionPlanningVersion: BALANCED_TOPOLOGY },
          };
          const result = await api.generateConnectedRegionPlan(
            planningScenario,
            settings,
            source.creativeBrief?.regionPlanInstruction || instruction(),
            event => {
              if (event.type === "checkpoint") {
                update(s => ({ ...s, creativeBrief: {
                  ...s.creativeBrief, regionResearchCheckpoint: event.checkpoint,
                } }));
              }
            },
          );
          const regions = normalizeMapRegions(result.regions || []);
          if (!regions.length || regions.length !== targetRegionCount) {
            throw new Error(`并行区域规划数量不符合要求：${regions.length}/${targetRegionCount}。`);
          }
          update(s => refreshCreatorWorldContext({
            ...s,
            mapRegions: regions,
            mapSpaces: normalizeScenarioMapSpaces(result.mapSpaces),
            mapPortals: [],
            creativeBrief: {
              ...s.creativeBrief,
              connectionPlanningVersion: BALANCED_TOPOLOGY,
              creatorWorkflowVersion: 2,
              regionCount: regions.length,
              regionCatalog: result.regionCatalog,
              regionResearchCheckpoint: undefined,
              regionPlanReview: result.planningReview,
              worldDesignPassages: result.passages,
              worldDesignConnectedDraft: undefined,
              worldDesignConnectionDraft: undefined,
              worldDesignSceneLinks: undefined,
              worldDesign: {
                wish: s.creativeBrief?.wish || "",
                phase: "locations",
                planningMode: "connected",
              },
            },
          }));
        });
      }

      await step("regional-scenes", async () => {
        const source = get();
        const draftInput = api.buildConnectedSceneInput({
          ...source,
          creativeBrief: { ...source.creativeBrief, worldDesignConnectedDraft: undefined },
        });
        const inputKey = connectedSceneInputKey(draftInput);
        const failures: string[] = [];
        const applyEvent = (event: any) => {
          if (event.type === "failed") {
            failures.push(`${event.regionId}: ${event.error}`);
            return;
          }
          if (event.type === "region") {
            update(s => {
              const plans = [
                ...(s.creativeBrief?.worldDesignConnectedDraft?.plans || [])
                  .filter(plan => plan.regionId !== event.plan.regionId),
                event.plan,
              ];
              const locations = [
                ...(s.presetLocations || []).filter(location => location.regionId !== event.plan.regionId),
                ...event.plan.locations,
              ].sort((a, b) =>
                (s.mapRegions || []).findIndex(region => region.id === a.regionId)
                - (s.mapRegions || []).findIndex(region => region.id === b.regionId));
              return refreshCreatorWorldContext({
                ...s,
                presetLocations: locations,
                ...deriveScenarioLocationFieldsFromBlueprint(locations, s),
                creativeBrief: {
                  ...s.creativeBrief,
                  worldDesignConnectedDraft: { inputKey, plans },
                  worldDesign: {
                    ...s.creativeBrief?.worldDesign,
                    wish: s.creativeBrief?.wish || "",
                    phase: "locations",
                    planningMode: "connected",
                  },
                },
              });
            });
            return;
          }
          if (event.type === "complete") {
            update(s => {
              const locations = ensureSingleStartLocationForWizard(event.locations || []);
              const portals = normalizeScenarioMapPortals(
                event.mapPortals,
                s.mapSpaces || [],
                locations,
              );
              const issues = validateCreatorLocationGraph(s.mapRegions || [], locations, portals);
              if (issues.length) throw new Error(issues.join("\n"));
              return refreshCreatorWorldContext({
                ...s,
                presetLocations: locations,
                mapPortals: portals,
                ...deriveScenarioLocationFieldsFromBlueprint(locations, s),
                creativeBrief: {
                  ...s.creativeBrief,
                  worldDesignConnectedDraft: undefined,
                  worldDesignConnectionDraft: undefined,
                  worldDesignSceneLinks: collectCreatorRegionalSceneLinks(locations, portals),
                  worldDesign: {
                    ...s.creativeBrief?.worldDesign,
                    wish: s.creativeBrief?.wish || "",
                    phase: "complete",
                    planningMode: "connected",
                  },
                },
              });
            });
          }
        };
        try {
          await api.generateConnectedWorldScenes(get(), settings, applyEvent);
        } catch (error) {
          // A large connected request can finish most regions while a few
          // regions time out. Reuse the saved draft and ask only for the
          // missing regions through the existing diagnostic path, then let a
          // cached full pass assemble the world without new model calls.
          const missingRegionIds = (get().mapRegions || [])
            .filter(region => !(get().presetLocations || []).some(location => location.regionId === region.id))
            .map(region => region.id);
           if (!missingRegionIds.length) throw error;
           await api.generateConnectedWorldScenes(get(), settings, applyEvent, missingRegionIds, "medium");
           // The initial connected pass may have reported transport timeouts for
           // regions that the diagnostic retry just completed. Those reports are
           // no longer final failures and must not poison the recovered run.
           failures.length = 0;
           await api.generateConnectedWorldScenes(get(), settings, applyEvent);
        }
        if (failures.length) throw new Error(failures.join("\n"));
        const completed = get();
        if (completed.creativeBrief?.worldDesign?.phase !== "complete") {
          throw new Error("并行场景规划未收到完整世界结果。");
        }
      });
      // Connected planning completes the graph, not the rest of the text world.
      await settle([briefs(), characters()]);
      return;
    }

    if (!get().mapRegions?.length) {
      const inputHash = await creatorRegionPlanInputHash(buildCreatorRegionPlanInput(get(), instruction()));
      if (get().creativeBrief?.regionCatalog?.inputHash !== inputHash || get().creativeBrief?.regionCatalog?.completedAt) {
        await step("region-catalog", async () => {
          const catalog = await api.generateMapRegionCatalog({ scenario: get(), settings, creatorBrief: instruction(),
            onEvent: event => {
              if (event.type === "checkpoint") update(s => ({ ...s, creativeBrief: {
                ...s.creativeBrief, regionResearchCheckpoint: event.checkpoint } }));
            } });
          if (catalog.inputHash !== inputHash) throw new Error("区域目录与原输入不一致。");
          update(s => ({ ...s, creativeBrief: { ...s.creativeBrief, regionCatalog: catalog, regionResearchCheckpoint: undefined } }));
        });
      }
      await step("region-layout", async () => {
        let r;
        try { r = await api.generateMapRegionPlan({ scenario: get(), settings, creatorBrief: instruction(),
          regionCatalog: get().creativeBrief?.regionCatalog }); }
        catch (error: any) {
          if (error.regionCatalog?.inputHash === inputHash) update(s => ({ ...s,
            creativeBrief: { ...s.creativeBrief, regionCatalog: error.regionCatalog } }));
          throw error;
        }
        const regions = normalizeMapRegions(r.regions || []);
        const target = get().creativeBrief?.regionCountTarget;
        if (!regions.length || target && regions.length !== target) throw new Error(`区域数量不符合要求：${regions.length}/${target || "非空"}。`);
        update(s => refreshCreatorWorldContext({ ...s, mapRegions: regions, mapSpaces: normalizeScenarioMapSpaces(r.mapSpaces),
          ...(r.locations?.length ? { presetLocations: ensureSingleStartLocationForWizard(r.locations),
            ...deriveScenarioLocationFieldsFromBlueprint(ensureSingleStartLocationForWizard(r.locations), s) } : {}),
          creativeBrief: { ...s.creativeBrief, creatorDraft: true, creatorWorkflowVersion: 2, regionCount: regions.length,
            regionCatalog: r.regionCatalog || { ...s.creativeBrief!.regionCatalog!, completedAt: Date.now() },
            regionPlanReview: mergeCreatorRegionPlanReview(s.creativeBrief?.regionPlanReview, r.planningReview),
            worldDesignSceneLinks: r.sceneLinks, worldDesign: { wish: s.creativeBrief?.wish || "",
              planningMode: r.locations?.length ? undefined : "regional", phase: "locations" } } }));
      });
    }
    if (isProgramTopology(get().creativeBrief?.connectionPlanningVersion)) {
      if (!get().creativeBrief?.worldDesignTopology && !get().presetLocations?.length) await step("scene-topology", async () => {
        const topology = await api.prepareCreatorTopology(get());
        update(s => ({ ...s, creativeBrief: { ...s.creativeBrief, worldDesignTopology: topology } }));
      });
      // Older deep-agent runs could have generated and persisted regional
      // scenes before the program-topology marker was introduced. In that
      // case the authored scenes are the source of truth: continue through
      // the normal connection repair step instead of attempting a silent
      // migration to a newly generated topology.
      if (get().creativeBrief?.worldDesignTopology) {
        assertTopologyMatches(get().creativeBrief!.worldDesignTopology!, get().mapRegions!);
      }
    }
    const source = get(), topology = source.creativeBrief?.worldDesignTopology;
    const regions = source.mapRegions!;
    const missing = regions.filter(r => !source.presetLocations?.some(p => p.regionId === r.id));
    if (topology) for (const r of regions) {
      const count = source.presetLocations?.filter(p => p.regionId === r.id).length || 0;
      if (count && count !== topology.locations.filter(p => p.regionId === r.id).length) throw new Error(`${r.name}场景与固定结构不一致。`);
    }
    const fillBatch = async (requestedBatch: typeof missing) => {
      // A sibling batch may have completed while this one was waiting. Never
      // resend a region that already has accepted scenes.
      const current = get();
      const batch = requestedBatch.filter(region =>
        !(current.presetLocations || []).some(location => location.regionId === region.id));
      if (!batch.length) return;
      await step(`regional-scenes:${batch.map(r => r.id).join(",")}`, async () => {
        const requestSource = get();
        const result = await api.expandMapRegionLocations({
          scenario: requestSource,
          settings,
          creatorBrief: [instruction(), creatorWorldContextText(requestSource, "scene", batch.map(region => region.id))]
            .filter(Boolean).join("\n\n"),
          targetRegion: batch[0],
          ...(topology ? { targetRegions: batch } : {}),
          automaticSceneCount: true,
          allowWebSearch: requestSource.creativeBrief?.allowWebSearch !== false,
        });
        const rows = topology ? result.regionalResults : [{ regionId: batch[0].id, locations: result.locations, notes: result.notes, error: undefined }];
        if (!rows || rows.length !== batch.length || new Set(rows.map(r => r.regionId)).size !== batch.length
          || rows.some(r => !batch.some(b => b.id === r.regionId))) throw new Error("区域批次返回重复或未知编号。");
        const failures: string[] = [];
        for (const row of rows) {
          if (row.error) { failures.push(`${row.regionId}: ${row.error}`); continue; }
          update(s => {
            const merged = topology ? mergeTopologyRegion(topology, s.presetLocations || [], row.locations || [], row.regionId)
              : mergeCreatorRegionalScenes(s.presetLocations || [], row.locations || [], row.regionId);
            const locations = ensureSingleStartLocationForWizard(merged.sort((a, b) =>
              regions.findIndex(r => r.id === a.regionId) - regions.findIndex(r => r.id === b.regionId)));
            return refreshCreatorWorldContext({ ...s, presetLocations: locations, ...deriveScenarioLocationFieldsFromBlueprint(locations, s),
              mapRegions: s.mapRegions!.map(r => r.id === row.regionId ? { ...r,
                plannedLocationCount: locations.filter(p => p.regionId === r.id).length } : r),
              creativeBrief: { ...s.creativeBrief, regionPlanReview: mergeCreatorRegionalPlanningNotes(
                s.creativeBrief?.regionPlanReview, row.regionId, row.notes || []) } });
          });
        }
        if (failures.length) throw new Error(failures.join("\n"));
      });
    };
    const preferParallelSingleRegions = deepScenesOnly(get()) && missing.length <= 4;
    const grouped = topology && get().creativeBrief?.creatorSceneBatchMode !== "single" && !preferParallelSingleRegions
      ? groupCreatorRegions(missing) : missing.map(region => [region]);
    const initialResults = await Promise.allSettled(grouped.map(batch => fillBatch(batch)));
    const failedGrouped = initialResults
      .map((result, index) => result.status === "rejected" && grouped[index].length > 1 ? grouped[index] : [])
      .filter(batch => batch.length);
    const remainingErrors = initialResults.flatMap((result, index) =>
      result.status === "rejected" && grouped[index].length === 1
        ? [result.reason instanceof Error ? result.reason.message : String(result.reason)] : []);
    if (failedGrouped.length) {
      // The first multi-region transport/content failure changes the strategy
      // for this job. The marker is persisted before singleton recovery so a
      // restart cannot reconstruct the same oversized request.
      update(s => ({ ...s, creativeBrief: { ...s.creativeBrief, creatorSceneBatchMode: "single" } }));
      const singles = failedGrouped.flatMap(batch => batch);
      const fallbackResults = await Promise.allSettled(singles.map(region => fillBatch([region])));
      remainingErrors.push(...fallbackResults.flatMap(result =>
        result.status === "rejected"
          ? [result.reason instanceof Error ? result.reason.message : String(result.reason)] : []));
    }
    if (remainingErrors.length) throw new Error(remainingErrors.join("\n"));
    if ((get().creativeBrief?.creatorSceneBatchMode || "") === "single") {
      update(s => ({ ...s, creativeBrief: { ...s.creativeBrief, creatorSceneBatchMode: undefined } }));
    }
    if (get().creativeBrief?.worldDesign?.phase !== "complete" || graphIssues(get()).length) {
      await step("connections", async () => {
        const s = normalizeConnectionReferences(get());
        if (JSON.stringify(s.presetLocations) !== JSON.stringify(get().presetLocations)) update(() => s);
        const previousConnectionError = s.creativeBrief?.worldDesignConnectionDraft?.error || "";
        const connectionInstruction = previousConnectionError
          ? `${instruction()}\n\n上一轮连接校验失败，请只修复以下问题并重新输出，不要改区域或场景名单：\n${previousConnectionError}`
          : instruction();
        const r = topology ? { locations: completeTopologyLocations(topology, s.presetLocations || []),
          mapSpaces: s.mapSpaces, mapPortals: topology.mapPortals } : await api.generateMapBlueprintDraft({
          scenario: s, settings, creatorBrief: connectionInstruction, connectionOnly: true, structureOnly: true,
          regionalScenePlanning: s.creativeBrief?.worldDesign?.planningMode === "regional" });
        const locations = ensureSingleStartLocationForWizard(r.locations || []);
        const spaces = normalizeScenarioMapSpaces(r.mapSpaces || s.mapSpaces);
        const portals = normalizeScenarioMapPortals(r.mapPortals, spaces, locations);
        const issues = validateCreatorLocationGraph(s.mapRegions || [], locations, portals);
        if (issues.length) {
          update(latest => ({ ...latest, creativeBrief: { ...latest.creativeBrief,
            worldDesignConnectionDraft: { error: issues.join("\n"), savedAt: Date.now() } as any } }));
          throw new Error(issues.join("\n"));
        }
        saveLocations(locations, { mapSpaces: spaces, mapPortals: portals });
        update(latest => refreshCreatorWorldContext({ ...latest, creativeBrief: { ...latest.creativeBrief, worldDesignConnectionDraft: undefined,
          worldDesignSceneLinks: collectCreatorRegionalSceneLinks(locations, portals),
          worldDesign: { ...latest.creativeBrief?.worldDesign, wish: latest.creativeBrief?.wish || "", phase: "complete" } } }));
      });
    }
    await settle([briefs(), characters()]);
  };

  const briefs = async () => {
    const source = get();
    const briefRegions = creatorBriefRegionIds(source);
    const missing = (source.presetLocations || []).filter(p => !p.imagePromptHint?.trim()
      && (!briefRegions || briefRegions.has(p.regionId || "")));
    const regions = (source.mapRegions || []).filter(r => missing.some(p => p.regionId === r.id));
    await settle(groupCreatorRegions(regions).map(batch => step(`scene-visual-briefs:${batch.map(r => r.id).join(",")}`, async () => {
      const requestSource = get();
      const r = await api.generateLocationVisualBriefs({
        scenario: requestSource,
        settings,
        targetRegion: batch[0],
        targetRegions: batch,
        locations: missing.filter(p => batch.some(r => r.id === p.regionId)),
        generationInstruction: creatorWorldContextText(requestSource, "visual", batch.map(region => region.id)),
        acceptPartial: true,
      });
      const byId = new Map(r.briefs.map(b => [b.id, b.imagePromptHint]));
      update(s => refreshCreatorWorldContext({ ...s, presetLocations: s.presetLocations?.map(p => byId.has(p.id)
        ? { ...p, imagePromptHint: byId.get(p.id), previousImagePromptHint: undefined } : p) }));
      if (r.failures?.length) throw new Error(r.failures.map(f => f.error).join("\n"));
    })));
  };

  const characters = async () => {
    if (deepScenesOnly(get())) return;
    if (!get().creativeBrief?.characterPlanningVersion && !get().creativeBrief?.characterRoster?.length && !get().characterProfiles?.length) {
      update(s => ({ ...s, creativeBrief: { ...s.creativeBrief, characterPlanningVersion: PERSON_ROSTER_CHARACTER_PLANNING,
        characterCount: s.creativeBrief?.characterCountManual ? s.creativeBrief.characterCount
          : recommendCreatorCharacterCount(s.presetLocations!.length) } }));
    }
    const authorInstruction = [
      get().creativeBrief?.characterTextDraft?.instruction || get().creativeBrief?.characterDesignInstruction || "",
      creatorWorldContextText(get(), "characters"),
    ].filter(Boolean).join("\n\n");
    const saveDraft = (fields: Record<string, unknown>) => update(s => ({ ...s, creativeBrief: { ...s.creativeBrief,
      characterTextDraft: { ...s.creativeBrief?.characterTextDraft, instruction: authorInstruction, ...fields } } }));
    if (!get().creativeBrief?.characterRoster?.length) await step("character-roster", async () => {
      let r;
      try { r = await api.generateCharacterRoster({ scenario: get(), settings, regions: get().mapRegions || [],
        characterCount: get().creativeBrief?.characterCount || 1, currentRoster: [], revisionInstruction: authorInstruction,
        rosterDraft: get().creativeBrief?.characterTextDraft?.rosterDraft, allowWebSearch: get().creativeBrief?.allowWebSearch !== false }); }
      catch (error) {
        if (error instanceof api.CharacterRosterGenerationError && error.rosterDraft) saveDraft({ rosterDraft: error.rosterDraft });
        throw error;
      }
      if (!r.roster?.length) throw new Error("人物名单为空。");
      // For an automatic character count, the roster is the authoritative
      // result. The planning model may recommend a nearby count (for example
      // 10) and then return a valid roster of 9; keeping the recommendation
      // would make the persisted project look incomplete even though every
      // returned character has been processed. Manual counts remain a hard
      // contract and are never changed here.
      update(s => refreshCreatorWorldContext({ ...s, creativeBrief: { ...s.creativeBrief,
        characterRoster: r.roster,
        characterCount: s.creativeBrief?.characterCountManual ? s.creativeBrief.characterCount : r.roster.length,
      } }));
      saveDraft({ rosterDraft: undefined });
    });
    const profileFirst = isProfileFirstPlanning(get().creativeBrief?.characterPlanningVersion);
    const placements = async () => {
      if (creatorCharacterAssignmentsReady(get())) return;
      await step("character-placements", async () => {
        let r;
        try { r = await api.generateCharacterLocationPlan({ scenario: get(), settings, regions: get().mapRegions || [],
          locations: get().presetLocations || [], roster: get().creativeBrief?.characterRoster || [],
          revisionInstruction: authorInstruction, locationDraft: get().creativeBrief?.characterTextDraft?.locationDraft }); }
        catch (error) {
          if (error instanceof api.CharacterLocationPlanGenerationError && error.locationDraft) saveDraft({ locationDraft: error.locationDraft });
          throw error;
        }
        if (!creatorCharacterAssignmentsReady({ ...get(), creativeBrief: { ...get().creativeBrief, characterRoster: r.roster } })) {
          throw new Error("人物安排未满足原始活动规则，未保存为最终结果。");
        }
        update(s => refreshCreatorWorldContext({ ...s, creativeBrief: { ...s.creativeBrief, characterRoster: r.roster },
          characterProfiles: (s.characterProfiles || []).map(p => ({ ...p,
            presenceRules: profileFirst ? r.presenceRulesByCharacterId?.[p.id] || p.presenceRules : p.presenceRules,
            coreSchedule: r.roster.find(e => e.id === p.id)?.coreSchedule || p.coreSchedule || [] })) }));
        saveDraft({ locationDraft: undefined });
      });
    };
    if (!profileFirst) await placements();
    update(s => ({ ...s, characterProfiles: mergeRosterCoreSchedulesIntoProfiles(s.creativeBrief!.characterRoster!, s.characterProfiles || []) }));
    const source = get(), roster = source.creativeBrief!.characterRoster!;
    const targets = roster.filter(e => !isCompleteCharacterDossier(findProfile(e, source.characterProfiles || [])));
    // Each original dossier call is independent, so successful profiles survive a sibling failure.
    await settle(targets.map(entry => step(`character-dossiers:${entry.id}`, async () => {
      const previous = findProfile(entry, source.characterProfiles || []);
      const r = await api.generateCharacterDossier({ settings, activeScenario: source,
        ...buildCreatorDossierRequest(entry, previous, profileFirst, authorInstruction),
        allowWebSearch: source.creativeBrief?.allowWebSearch !== false });
      if (r.fallback || !isCompleteCharacterDossier(r.profile)) throw new Error(`${entry.name}档案不完整。`);
      const profile: ScenarioCharacterProfile = { ...r.profile, id: entry.id, name: r.profile.name || entry.name,
        designReferenceImages: previous?.designReferenceImages || r.profile.designReferenceImages || [],
        referenceImages: previous?.referenceImages || r.profile.referenceImages || [],
        portraitVariants: previous?.portraitVariants || r.profile.portraitVariants || [],
        artProfile: previous?.artProfile || r.profile.artProfile,
        portraitVariantTargetCount: normalizeCharacterPortraitLibraryTarget(previous?.portraitVariantTargetCount || r.profile.portraitVariantTargetCount),
        coreSchedule: entry.coreSchedule || previous?.coreSchedule || [], mobilityMode: "mobile" };
      update(s => refreshCreatorWorldContext({ ...s, characterProfiles: [...(s.characterProfiles || []).filter(p => p.id !== entry.id), profile] }));
    })));
    if (profileFirst) await placements();
    update(s => refreshCreatorWorldContext({ ...s, characterProfiles: mergeRosterCoreSchedulesIntoProfiles(s.creativeBrief!.characterRoster!, s.characterProfiles || []),
      creativeBrief: { ...s.creativeBrief, characterTextDraft: undefined } }));
  };
  await settle([world(), ...(styleExamples ? [style("scene"), ...(deepScenesOnly(get()) ? [] : [style("character")])] : [])]);
  const issues = deepTextIssues(get(), styleExamples);
  if (issues.length) throw new Error(issues.join("\n"));
}
