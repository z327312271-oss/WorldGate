import type { Express } from "express";
import { creatorPlanningSearchPolicy } from "../../../shared/creatorSearchPolicy";
import { createHash } from "node:crypto";
import fs from "fs/promises";
import path from "path";
import { applyRuntimePromptPatches } from "../../runtimePromptPatches";
import { COORDINATED_CHARACTER_PLANNING, PROGRAM_CHARACTER_PLANNING, PERSON_ROSTER_CHARACTER_PLANNING, isProfileFirstPlanning, isCoordinatedCharacterPlanning, creatorRosterBudget } from "../../../shared/creatorCharacterPlanning";
import { buildUnlimitedPersonRosterPrompt, buildUnlimitedPersonRosterSchema, normalizeUnlimitedPersonRoster } from "../../creatorPersonRoster";
import { assertCandidatePlan, buildCharacterAllocationPrompt, normalizeCharacterAllocation } from "../../creatorCharacterAllocation";
import { runProfileAllocation } from "../../creatorProfileAllocation";
import { runProgramAllocation } from "../../creatorProgramAllocation";
import { groupCreatorRegions } from "../../../shared/creatorRegionRequests";
import type { ScenarioCharacterRosterDraft, ScenarioCharacterLocationDraft } from "../../../src/types/game";
import { MAX_WORLD_CHARACTER_COUNT, normalizeWorldCharacterCount } from "../../../src/lib/creativeWorldSize";
import { isCompleteCharacterDossier } from "../../../src/lib/characterDossiers";
import { normalizeCreatorCoreSchedule } from "../../../src/lib/characterSchedules";
import { isCreatorResearchRequest, recordCreatorKnowledge } from "../../creatorResearch";
import { extractCharacterKnowledge } from "../../creatorKnowledgeExtraction";
import { isTransientCreatorConnectionError } from "../../creatorConnectionExecution";
import { normalizeCharacterPortraitLibraryTarget } from "../../../shared/characterPortraitLibrary";
import { cleanText, hasUsableScenarioTextModel, generateScenarioJsonObject, generateScenarioJsonObjectWithAudit, createSafeId, normalizeCreativeNotes, normalizeCharacterRosterNotes, buildCharacterDossierPrompt, buildCompactCharacterRosterEvidence, buildCharacterRosterRegionalBatchPrompt, buildCharacterRosterGlobalSynthesisPrompt, type CharacterWorldLocationPlan, buildCharacterWorldLocationPlanPrompt, getCharacterWorldLocationCapacitySnapshot, buildCharacterCapacityRelocationPrompt, buildRegionCharacterConsolidationInput, buildRegionCharacterConsolidationPrompt } from "./scenarioUtils";



export function characterNameFallback(request: unknown, currentProfile: any) {
  const currentName = cleanText(currentProfile?.name, 80);
  if (currentName) return currentName;
  const firstPhrase = cleanText(request, 120)
    .split(/[，。；;：:\n]/)[0]
    ?.trim();
  return cleanText(firstPhrase, 24) || "新人物";
}


export function normalizeCharacterHeightCm(value: unknown, fallback: unknown = 170) {
  const number = Number(value);
  const fallbackNumber = Number(fallback);
  const effective = Number.isFinite(number)
    ? number
    : Number.isFinite(fallbackNumber)
      ? fallbackNumber
      : 170;
  return Math.round(Math.max(100, Math.min(240, effective)));
}


export function normalizeCharacterDossierStatusValues(raw: unknown, scenario: any) {
  const source =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const definitions = Array.isArray(scenario?.statusPanel?.items)
    ? scenario.statusPanel.items.filter(
        (item: any) => item?.group === "character" && item?.type === "number",
      )
    : [];
  return Object.fromEntries(
    definitions.map((item: any) => {
      const min = Number.isFinite(Number(item.min)) ? Number(item.min) : 0;
      const max = Number.isFinite(Number(item.max))
        ? Math.max(min, Number(item.max))
        : 100;
      const fallback = Number.isFinite(Number(item.initialValue))
        ? Number(item.initialValue)
        : min;
      const requested = Object.prototype.hasOwnProperty.call(source, item.id)
        ? Number(source[item.id])
        : fallback;
      const value = Number.isFinite(requested) ? requested : fallback;
      return [String(item.id), Math.max(min, Math.min(max, value))];
    }),
  );
}


export function normalizeCharacterDossierDraft(
  raw: any,
  request: unknown,
  currentProfile: any = {},
  scenario: any = {},
) {
  const cleanDossierText = (value: unknown, maxLength: number) =>
    cleanText(value, maxLength * 2)
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .trim()
      .slice(0, maxLength);
  const source =
    raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const sourceSpeechExamples =
    source.speechExamples ?? currentProfile?.speechExamples ?? [];
  const speechExamples = Array.isArray(sourceSpeechExamples)
    ? sourceSpeechExamples
        .map((item: unknown) => cleanDossierText(item, 320))
        .filter(Boolean)
        .slice(0, 8)
    : String(sourceSpeechExamples || "")
        .split(/\r?\n/)
        .map((item) => cleanDossierText(item, 320))
        .filter(Boolean)
        .slice(0, 8);
  const name =
    cleanText(source.name, 80) ||
    characterNameFallback(request, currentProfile);
  const rosterEntry = (
    Array.isArray(scenario?.creativeBrief?.characterRoster)
      ? scenario.creativeBrief.characterRoster
      : []
  ).find(
    (entry: any) =>
      cleanText(entry?.id, 120) === cleanText(currentProfile?.id, 120) ||
      cleanText(entry?.name, 80).toLocaleLowerCase() ===
        name.toLocaleLowerCase(),
  );
  const assignedLocationIds = [
    rosterEntry?.primaryLocationId,
    ...(Array.isArray(rosterEntry?.frequentLocationIds)
      ? rosterEntry.frequentLocationIds
      : []),
  ]
    .map((value) => cleanText(value, 120))
    .filter(Boolean);
  const allLocationIds = (
    Array.isArray(scenario?.presetLocations) ? scenario.presetLocations : []
  )
    .map((location: any) => cleanText(location?.id, 120))
    .filter(Boolean);
  const coreScheduleSource = currentProfile?.coreSchedule || [];
  return {
    id: cleanText(currentProfile?.id, 120) || `character_${Date.now()}`,
    name,
    aliases: cleanText(source.aliases ?? currentProfile?.aliases, 160),
    age: cleanText(source.age ?? currentProfile?.age, 80),
    gender: cleanText(source.gender ?? currentProfile?.gender, 80),
    heightCm: normalizeCharacterHeightCm(
      source.heightCm,
      currentProfile?.heightCm,
    ),
    identity: cleanText(
      source.identity ??
        source.role ??
        currentProfile?.identity ??
        currentProfile?.role,
      240,
    ),
    role: cleanText(
      source.role ??
        source.identity ??
        currentProfile?.role ??
        currentProfile?.identity,
      240,
    ),
    description: cleanDossierText(
      source.description ?? currentProfile?.description,
      1600,
    ),
    appearance: cleanDossierText(
      source.appearance ?? currentProfile?.appearance,
      1200,
    ),
    visualPrompt: cleanDossierText(
      source.visualPrompt ?? source.appearance ?? currentProfile?.visualPrompt,
      1200,
    ),
    personality: cleanDossierText(
      source.personality ?? currentProfile?.personality,
      1200,
    ),
    speakingStyle: cleanDossierText(
      source.speakingStyle ?? currentProfile?.speakingStyle,
      800,
    ),
    speechExamples,
    dossierNotes: cleanDossierText(
      source.dossierNotes ?? currentProfile?.dossierNotes,
      1200,
    ),
    presenceRules: cleanDossierText(
      source.presenceRules ?? currentProfile?.presenceRules,
      800,
    ),
    appearanceRules: cleanDossierText(
      source.appearanceRules ??
        source.appearance ??
        currentProfile?.appearanceRules,
      1200,
    ),
    mobilityMode:
      currentProfile?.mobilityMode === "fixed" ||
      currentProfile?.mobilityMode === "following" ||
      currentProfile?.mobilityMode === "mobile"
        ? currentProfile.mobilityMode
        : "mobile",
    importance: currentProfile?.importance || "promoted",
    statusValues: normalizeCharacterDossierStatusValues(
      source.statusValues ?? currentProfile?.statusValues,
      scenario,
    ),
    currentStateLabel: currentProfile?.currentStateLabel,
    activityLocations: currentProfile?.activityLocations,
    coreSchedule: normalizeCreatorCoreSchedule(
      coreScheduleSource,
      assignedLocationIds.length ? assignedLocationIds : allLocationIds,
    ),
    portraitStageSettings: currentProfile?.portraitStageSettings,
    artProfile: currentProfile?.artProfile,
    referenceImages: currentProfile?.referenceImages || [],
    portraitVariants: currentProfile?.portraitVariants || [],
    portraitVariantTargetCount: normalizeCharacterPortraitLibraryTarget(
      source.portraitVariantTargetCount ??
        currentProfile?.portraitVariantTargetCount,
    ),
  };
}


export function normalizeCharacterRosterResult(
  raw: any,
  regions: any[],
  currentProfiles: any[] = [],
  _minimum = 10,
  currentRoster: any[] = [],
  locations: any[] = [],
) {
  const rosterNameKey = (value: unknown) => {
    return cleanText(value, 80)
      .toLocaleLowerCase()
      .replace(/\s+/g, "")
      .replace(/[・•⋅]/g, "·");
  };
  const regionIds = new Set(
    regions.map((region) => cleanText(region?.id, 80)).filter(Boolean),
  );
  const locationIds = new Set(
    locations.map((location) => cleanText(location?.id, 80)).filter(Boolean),
  );
  const planningMetaByName = new Map<
    string,
    {
      scope?: "regional" | "world" | "regional_and_world";
      homeRegionId?: string;
      mobilityClass?: "regional_fixed" | "regional_mobile" | "world_mobile";
      mobilityReason?: string;
      sourceRegionIds: string[];
      supportingLocationIds: string[];
      selectionReason?: string;
    }
  >();
  const mergePlanningMeta = (
    name: string,
    next: {
      scope?: "regional" | "world" | "regional_and_world";
      homeRegionId?: string;
      mobilityClass?: "regional_fixed" | "regional_mobile" | "world_mobile";
      mobilityReason?: string;
      sourceRegionIds?: string[];
      supportingLocationIds?: string[];
      selectionReason?: string;
    },
  ) => {
    const key = rosterNameKey(name);
    if (!key) return;
    const previous = planningMetaByName.get(key) || {
      sourceRegionIds: [],
      supportingLocationIds: [],
    };
    const scope =
      previous.scope && next.scope && previous.scope !== next.scope
        ? "regional_and_world"
        : next.scope || previous.scope;
    planningMetaByName.set(key, {
      scope,
      homeRegionId: next.homeRegionId || previous.homeRegionId,
      mobilityClass: next.mobilityClass || previous.mobilityClass,
      mobilityReason: next.mobilityReason || previous.mobilityReason,
      sourceRegionIds: Array.from(
        new Set([...previous.sourceRegionIds, ...(next.sourceRegionIds || [])]),
      ).filter((id) => regionIds.has(id)),
      supportingLocationIds: Array.from(
        new Set([
          ...previous.supportingLocationIds,
          ...(next.supportingLocationIds || []),
        ]),
      ).filter((id) => !locationIds.size || locationIds.has(id)),
      selectionReason: next.selectionReason || previous.selectionReason,
    });
  };
  const regionalCharacterPlans = Array.isArray(raw?.regionalCharacterPlans)
    ? raw.regionalCharacterPlans.map((plan: any, index: number) => {
        const regionId = cleanText(plan?.regionId || plan?.id, 80);
        if (!regionIds.has(regionId)) {
          throw new Error(
            `区域人物审查引用了不存在的区域：${regionId || `第 ${index + 1} 项`}`,
          );
        }
        const source = Array.isArray(plan?.characters)
          ? plan.characters
          : Array.isArray(plan?.regionalCharacters)
            ? plan.regionalCharacters
            : [];
        const seenNames = new Set<string>();
        const characters = source.flatMap((entry: any) => {
          const name = cleanText(entry?.name, 80);
          const key = rosterNameKey(name);
          if (!name || seenNames.has(key)) return [];
          seenNames.add(key);
          const supportingLocationIds: string[] = Array.from(
            new Set<string>(
              (Array.isArray(entry?.supportingLocationIds)
                ? entry.supportingLocationIds
                : []
              )
                .map((value: unknown) => cleanText(value, 80))
                .filter(
                  (value): value is string =>
                    Boolean(value) &&
                    (!locationIds.size || locationIds.has(value)),
                ),
            ),
          );
          const role =
            cleanText(entry?.role || entry?.identity, 160) || undefined;
          const reason =
            cleanText(entry?.reason || entry?.selectionReason, 240) ||
            undefined;
          mergePlanningMeta(name, {
            sourceRegionIds: [regionId],
            supportingLocationIds,
            selectionReason: reason,
          });
          return [
            {
              name,
              role,
              reason,
              supportingLocationIds,
            },
          ];
        });
        return {
          regionId,
          characters,
          uncoveredNeeds: Array.isArray(plan?.uncoveredNeeds)
            ? plan.uncoveredNeeds
                .map((value: unknown) => cleanText(value, 220))
                .filter(Boolean)
                .slice(0, 6)
            : [],
        };
      })
    : [];
  const worldCharacterPlans = Array.isArray(raw?.worldCharacterPlans)
    ? raw.worldCharacterPlans.flatMap((entry: any) => {
        const name = cleanText(entry?.name, 80);
        if (!name) return [];
        const role =
          cleanText(entry?.role || entry?.identity, 160) || undefined;
        const reason =
          cleanText(entry?.reason || entry?.selectionReason, 240) || undefined;
        mergePlanningMeta(name, {
          selectionReason: reason,
        });
        return [
          {
            name,
            role,
            reason,
          },
        ];
      })
    : [];
  const completeProfiles = currentProfiles.filter(isCompleteCharacterDossier);
  const completedIds = new Set(
    completeProfiles
      .map((profile) => cleanText(profile?.id, 80))
      .filter(Boolean),
  );
  const completedNames = new Set(
    completeProfiles
      .map((profile) => rosterNameKey(profile?.name))
      .filter(Boolean),
  );
  const existingIdByName = new Map<string, string>();
  [...currentRoster, ...currentProfiles].forEach((entry) => {
    const id = cleanText(entry?.id, 80);
    const name = rosterNameKey(entry?.name);
    if (id && name && !existingIdByName.has(name))
      existingIdByName.set(name, id);
  });
  const usedIds = new Set<string>();
  const usedNames = new Set<string>();
  const source = Array.isArray(raw?.roster)
    ? raw.roster
    : Array.isArray(raw?.characters)
      ? raw.characters
      : [];
  const roster = source
    .flatMap((entry: any, index: number) => {
      const name = cleanText(entry?.name, 80);
      const nameKey = rosterNameKey(name);
      if (!name || usedNames.has(nameKey)) return [];
      usedNames.add(nameKey);
      const id = createSafeId(
        existingIdByName.get(nameKey) || entry?.id || name,
        "character",
        index,
        usedIds,
      );
      const existing = [...currentRoster, ...currentProfiles].find(
        (item: any) => rosterNameKey(item?.name) === nameKey,
      );
      const planningMeta = planningMetaByName.get(nameKey);
      const allSourceRegionIds = Array.from(
        new Set(
          [
            ...(Array.isArray(entry?.sourceRegionIds)
              ? entry.sourceRegionIds
              : []),
            ...(planningMeta?.sourceRegionIds || []),
            ...(Array.isArray(existing?.sourceRegionIds)
              ? existing.sourceRegionIds
              : []),
          ]
            .map((value) => cleanText(value, 80))
            .filter((value) => regionIds.has(value)),
        ),
      );
      const supportingLocationIds = Array.from(
        new Set(
          [
            ...(Array.isArray(entry?.supportingLocationIds)
              ? entry.supportingLocationIds
              : []),
            ...(planningMeta?.supportingLocationIds || []),
            ...(Array.isArray(existing?.supportingLocationIds)
              ? existing.supportingLocationIds
              : []),
          ]
            .map((value) => cleanText(value, 80))
            .filter((value) => !locationIds.size || locationIds.has(value)),
        ),
      );
      const selectionReason =
        cleanText(
          entry?.selectionReason ||
            planningMeta?.selectionReason ||
            existing?.selectionReason,
          240,
        ) || undefined;
      return [
        {
          id,
          name,
          role: cleanText(entry?.role || entry?.identity, 160) || undefined,
          sourceRegionIds: allSourceRegionIds.length
            ? allSourceRegionIds
            : undefined,
          supportingLocationIds: supportingLocationIds.length
            ? supportingLocationIds
            : undefined,
          selectionReason,
          profileStatus:
            completedIds.has(id) || completedNames.has(nameKey)
              ? "completed"
              : "planned",
        },
      ];
    })
    .slice(0, MAX_WORLD_CHARACTER_COUNT);
  return {
    roster,
    regionalCharacterPlans,
    worldCharacterPlans,
    notes: normalizeCharacterRosterNotes(raw?.notes, roster.length),
  };
}


export function validateRegionalCharacterCoverage(
  regionalCharacterPlans:
    Array<{ regionId?: unknown; characters?: unknown[] }> | undefined,
  regions: any[],
) {
  const normalizedRegions = Array.isArray(regions) ? regions : [];
  const expectedRegionIds = normalizedRegions
    .map((region) => cleanText(region?.id, 80))
    .filter(Boolean);
  if (
    !Array.isArray(regionalCharacterPlans) ||
    regionalCharacterPlans.length !== expectedRegionIds.length
  ) {
    throw new Error("人物名单缺少完整的区域人物审查结果。");
  }
  const regionalPlanIds = new Set(
    regionalCharacterPlans
      .map((plan) => cleanText(plan?.regionId, 80))
      .filter(Boolean),
  );
  if (
    regionalPlanIds.size !== expectedRegionIds.length ||
    expectedRegionIds.some((id) => !regionalPlanIds.has(id))
  ) {
    throw new Error("人物名单的区域人物审查包含重复区域或遗漏区域。");
  }
  return true;
}


export function validateRegionalRosterCoverage(
  roster: any[] | undefined,
  regions: any[],
) {
  const coveredRegionIds = new Set(
    (Array.isArray(roster) ? roster : [])
      .filter((entry) => cleanText(entry?.rosterScope, 40) !== "world")
      .map((entry) => cleanText(entry?.homeRegionId, 80))
      .filter(Boolean),
  );
  const missingRegions = (Array.isArray(regions) ? regions : [])
    .filter((region) => !coveredRegionIds.has(cleanText(region?.id, 80)))
    .map((region) => cleanText(region?.name, 120) || cleanText(region?.id, 80));
  if (missingRegions.length > 0) {
    throw new Error(
      `最终人物名单缺少以下区域的唯一归属人物：${missingRegions.join("、")}`,
    );
  }
  return true;
}


export function getCharacterRosterCompositionLimits(
  minimum: unknown,
  regions: any[],
) {
  const regionCount = Array.isArray(regions) ? regions.length : 0;
  const normalizedMinimum = normalizeWorldCharacterCount(minimum, regionCount);
  const maximumWorldCharacters = Math.max(
    1,
    Math.floor(normalizedMinimum * 0.25),
  );
  return {
    normalizedMinimum,
    maximumWorldCharacters,
    minimumRegionalCharacters: Math.max(
      regionCount,
      normalizedMinimum - maximumWorldCharacters,
    ),
  };
}


export function validateCharacterRosterComposition(
  roster: any[] | undefined,
  regions: any[],
  minimum: unknown,
) {
  const normalizedRoster = Array.isArray(roster) ? roster : [];
  const normalizedMinimum = normalizeWorldCharacterCount(
    minimum,
    regions.length,
  );
  if (normalizedRoster.length < normalizedMinimum) {
    throw new Error(
      `最终名单只有 ${normalizedRoster.length} 人，最低需要 ${normalizedMinimum} 人`,
    );
  }
  return true;
}


/**
 * Models occasionally echo the full region index even when a prompt assigns
 * them a smaller batch. Keep only the regions owned by this batch, merge
 * duplicate region entries, and leave the final all-region validation to the
 * caller.
 */
export function mergeCharacterRosterRegionalBatchPlans(
  plans:
    | Array<{
        regionId?: unknown;
        characters?: any[];
        uncoveredNeeds?: unknown[];
      }>
    | undefined,
  batchRegions: any[],
) {
  const expectedIds = new Set(
    (Array.isArray(batchRegions) ? batchRegions : [])
      .map((region) => cleanText(region?.id, 80))
      .filter(Boolean),
  );
  const merged = new Map<
    string,
    {
      regionId: string;
      characters: any[];
      uncoveredNeeds: string[];
    }
  >();
  for (const plan of Array.isArray(plans) ? plans : []) {
    const regionId = cleanText(plan?.regionId, 80);
    if (!expectedIds.has(regionId)) continue;
    const previous = merged.get(regionId) || {
      regionId,
      characters: [],
      uncoveredNeeds: [],
    };
    const seenNames = new Set(
      previous.characters
        .map((entry: any) => cleanText(entry?.name, 80).toLowerCase())
        .filter(Boolean),
    );
    for (const character of Array.isArray(plan?.characters)
      ? plan.characters
      : []) {
      const name = cleanText(character?.name, 80);
      const key = name.toLowerCase();
      if (!name || seenNames.has(key)) continue;
      seenNames.add(key);
      previous.characters.push(character);
    }
    previous.uncoveredNeeds = Array.from(
      new Set([
        ...previous.uncoveredNeeds,
        ...(Array.isArray(plan?.uncoveredNeeds)
          ? plan.uncoveredNeeds
              .map((value) => cleanText(value, 220))
              .filter(Boolean)
          : []),
      ]),
    ).slice(0, 6);
    merged.set(regionId, previous);
  }
  return Array.from(merged.values());
}


export function normalizeCharacterLocationPlanResult(
  raw: any,
  regions: any[],
  locations: any[],
  roster: any[],
  requiredLocationIds: string[] = [],
  maxSceneCharacters = 4,
) {
  const regionIds = new Set(
    regions.map((region) => cleanText(region?.id, 80)).filter(Boolean),
  );
  const locationRegionById = new Map(
    locations
      .map(
        (location) =>
          [
            cleanText(location?.id, 80),
            cleanText(location?.regionId, 80),
          ] as const,
      )
      .filter(
        ([locationId, regionId]) => locationId && regionIds.has(regionId),
      ),
  );
  const characterById = new Map<string, any>();
  const characterIdByName = new Map<string, string>();
  roster.forEach((entry) => {
    const id = cleanText(entry?.id, 80);
    const name = cleanText(entry?.name, 80);
    if (!id || !name) return;
    characterById.set(id, entry);
    characterIdByName.set(name.toLowerCase(), id);
  });
  const requiredLocationIdSet = new Set(
    requiredLocationIds.map((value) => cleanText(value, 80)).filter(Boolean),
  );
  const locationIdByIndex = locations
    .filter(
      (location) =>
        requiredLocationIdSet.size === 0 ||
        requiredLocationIdSet.has(cleanText(location?.id, 80)),
    )
    .map((location) => cleanText(location?.id, 80));
  const characterIdByIndex = roster.map((entry) => cleanText(entry?.id, 80));
  const compactGroupRows = Array.isArray(raw?.g) ? raw.g : [];
  const compactLocationIndexes = compactGroupRows
    .map((group: any) => Number(Array.isArray(group) ? group[0] : NaN))
    .filter((value: number) => Number.isInteger(value));
  const compactCharacterIndexes = compactGroupRows.flatMap((group: any) =>
    Array.isArray(group?.[1])
      ? group[1]
          .map((assignment: any) =>
            Number(Array.isArray(assignment) ? assignment[0] : NaN),
          )
          .filter((value: number) => Number.isInteger(value))
      : [],
  );
  const usesOneBasedLocationIndexes =
    compactLocationIndexes.length > 0 &&
    !compactLocationIndexes.includes(0) &&
    compactLocationIndexes.includes(locationIdByIndex.length) &&
    compactLocationIndexes.every(
      (value) => value >= 1 && value <= locationIdByIndex.length,
    );
  const usesOneBasedCharacterIndexes =
    compactCharacterIndexes.length > 0 &&
    !compactCharacterIndexes.includes(0) &&
    compactCharacterIndexes.includes(characterIdByIndex.length) &&
    compactCharacterIndexes.every(
      (value) => value >= 1 && value <= characterIdByIndex.length,
    );
  const resolveLocationReference = (value: unknown) => {
    const direct = cleanText(value, 80);
    if (locationRegionById.has(direct)) return direct;
    const index = Number(value);
    const normalizedIndex = usesOneBasedLocationIndexes ? index - 1 : index;
    return Number.isInteger(normalizedIndex) && normalizedIndex >= 0
      ? locationIdByIndex[normalizedIndex] || ""
      : direct;
  };
  const resolveCharacterReference = (value: unknown) => {
    const direct = cleanText(value, 80);
    if (characterById.has(direct)) return direct;
    const index = Number(value);
    const normalizedIndex = usesOneBasedCharacterIndexes ? index - 1 : index;
    if (
      Number.isInteger(normalizedIndex) &&
      normalizedIndex >= 0 &&
      characterIdByIndex[normalizedIndex]
    ) {
      return characterIdByIndex[normalizedIndex];
    }
    return characterIdByName.get(direct.toLowerCase()) || "";
  };

  const seenLocationIds = new Set<string>();
  const assignmentsByCharacterId = new Map<
    string,
    Array<{ locationId: string; weight: number }>
  >();
  const compactGroups = Array.isArray(raw?.g)
    ? raw.g.map((group: any) => ({
        locationId: Array.isArray(group)
          ? resolveLocationReference(group[0])
          : "",
        characters: Array.isArray(group?.[1])
          ? group[1].map((assignment: any) =>
              Array.isArray(assignment)
                ? { characterId: assignment[0], weight: assignment[1] }
                : assignment,
            )
          : [],
      }))
    : raw?.g && typeof raw.g === "object"
      ? Object.entries(raw.g).map(([locationId, assignments]) => ({
          locationId,
          characters: Array.isArray(assignments)
            ? assignments.map((assignment: any) =>
                Array.isArray(assignment)
                  ? { characterId: assignment[0], weight: assignment[1] }
                  : assignment,
              )
            : [],
        }))
      : [];
  const sourceGroups = Array.isArray(raw?.sceneGroups)
    ? raw.sceneGroups
    : compactGroups;
  const sceneGroups = sourceGroups.map((group: any, groupIndex: number) => {
    const locationId = resolveLocationReference(group?.locationId);
    if (!locationRegionById.has(locationId)) {
      throw new Error(
        `第 ${groupIndex + 1} 组引用了不存在的场景：${locationId || "空"}`,
      );
    }
    if (seenLocationIds.has(locationId)) {
      throw new Error(`场景 ${locationId} 被重复分组。`);
    }
    const rawCharacters = Array.isArray(group?.characters)
      ? group.characters
      : [];
    const usedCharacterIds = new Set<string>();
    const characters = rawCharacters.map((assignment: any) => {
      const rawReference =
        typeof assignment === "string" || typeof assignment === "number"
          ? assignment
          : (assignment?.characterId ?? assignment?.id);
      const rawId = cleanText(rawReference, 80);
      const characterId = resolveCharacterReference(rawReference);
      if (!characterId) {
        throw new Error(
          `场景 ${locationId} 引用了不存在的人物：${rawId || "空"}`,
        );
      }
      if (usedCharacterIds.has(characterId)) {
        throw new Error(`场景 ${locationId} 重复安排了人物 ${characterId}。`);
      }
      usedCharacterIds.add(characterId);
      return {
        characterId,
        weight: Math.max(
          1,
          Math.min(100, Math.round(Number(assignment?.weight) || 70)),
        ),
      };
    });
    if (characters.length < 1 || characters.length > maxSceneCharacters) {
      throw new Error(
        `场景 ${locationId} 有 ${characters.length} 位人物；每个已选场景允许 1 到 4 人。`,
      );
    }
    seenLocationIds.add(locationId);
    characters.forEach((assignment) => {
      assignmentsByCharacterId.set(assignment.characterId, [
        ...(assignmentsByCharacterId.get(assignment.characterId) || []),
        { locationId, weight: assignment.weight },
      ]);
    });
    return { locationId, characters };
  });

  const missingCharacters = Array.from(characterById.keys()).filter(
    (characterId) => !assignmentsByCharacterId.get(characterId)?.length,
  );
  if (missingCharacters.length > 0) {
    const missingNames = missingCharacters.map(
      (id) => cleanText(characterById.get(id)?.name, 80) || id,
    );
    throw new Error(`人物地点安排遗漏了：${missingNames.join("、")}`);
  }
  const invalidAssignmentCounts = Array.from(characterById.keys()).flatMap(
    (characterId) => {
      const count = assignmentsByCharacterId.get(characterId)?.length || 0;
      const character = characterById.get(characterId);
      return count >= 3 && count <= 12
        ? []
        : [
            `${cleanText(character?.name, 80) || characterId}（${count} 个，要求 3-12）`,
          ];
    },
  );
  if (invalidAssignmentCounts.length > 0) {
    throw new Error(
      `每位人物必须安排 3 到 12 个活动场景；当前不符合：${invalidAssignmentCounts.join("、")}`,
    );
  }
  if (sceneGroups.length === 0) {
    throw new Error("文字模型没有返回任何有效的人物场景分组。");
  }
  if (requiredLocationIds.length > 0) {
    const required = new Set(requiredLocationIds);
    const missingLocations = requiredLocationIds.filter(
      (locationId) => !seenLocationIds.has(locationId),
    );
    const unexpectedLocations = Array.from(seenLocationIds).filter(
      (locationId) => !required.has(locationId),
    );
    if (missingLocations.length > 0 || unexpectedLocations.length > 0) {
      throw new Error(
        [
          missingLocations.length > 0
            ? `遗漏已选场景：${missingLocations.join("、")}`
            : "",
          unexpectedLocations.length > 0
            ? `加入了未选场景：${unexpectedLocations.join("、")}`
            : "",
        ]
          .filter(Boolean)
          .join("；"),
      );
    }
  }

  const compactCharacterPlans = Array.isArray(raw?.s)
    ? raw.s.map((plan: any) => ({
        characterId: Array.isArray(plan) ? plan[0] : "",
        coreSchedule: Array.isArray(plan?.[1])
          ? plan[1].map((schedule: any) =>
              Array.isArray(schedule)
                ? {
                    id: schedule[0],
                    startMinute: schedule[1],
                    endMinute: schedule[2],
                    locationId: resolveLocationReference(schedule[3]),
                    activity: schedule[4],
                    kind: schedule[5],
                  }
                : schedule,
            )
          : [],
      }))
    : [];
  const rawCharacterPlans = Array.isArray(raw?.characterPlans)
    ? raw.characterPlans
    : compactCharacterPlans;
  const scheduleByCharacterId = new Map<
    string,
    ReturnType<typeof normalizeCreatorCoreSchedule>
  >();
  const seenPlanCharacterIds = new Set<string>();
  rawCharacterPlans.forEach((plan: any) => {
    const rawReference = plan?.characterId ?? plan?.id;
    const rawId = cleanText(rawReference, 80);
    const characterId = resolveCharacterReference(rawReference);
    if (!characterId)
      throw new Error(`核心作息引用了不存在的人物：${rawId || "空"}`);
    if (seenPlanCharacterIds.has(characterId))
      throw new Error(`人物 ${characterId} 的核心作息被重复返回。`);
    seenPlanCharacterIds.add(characterId);
    const allowedLocationIds = (
      assignmentsByCharacterId.get(characterId) || []
    ).map((item) => item.locationId);
    const rawSchedule = Array.isArray(plan?.coreSchedule)
      ? plan.coreSchedule
      : [];
    const coreSchedule = normalizeCreatorCoreSchedule(
      rawSchedule,
      allowedLocationIds,
    ).slice(0, 3);
    // Core schedules are optional decoration on top of the required g/c assignment.
    // Keep valid blocks, but do not discard an otherwise valid global placement
    // because the model emitted one malformed optional schedule item.
    scheduleByCharacterId.set(characterId, coreSchedule);
  });

  const nextRoster = roster.map((entry) => {
    const characterId = cleanText(entry?.id, 80);
    const assignments = [
      ...(assignmentsByCharacterId.get(characterId) || []),
    ].sort((left, right) => right.weight - left.weight);
    const primary = assignments[0];
    const frequent = assignments.slice(1);
    const primaryRegionId = primary
      ? locationRegionById.get(primary.locationId)
      : undefined;
    const {
      rosterScope: _rosterScope,
      homeRegionId: _homeRegionId,
      mobilityClass: _mobilityClass,
      mobilityReason: _mobilityReason,
      ...neutralEntry
    } = entry || {};
    return {
      ...neutralEntry,
      primaryLocationId: primary?.locationId,
      frequentLocationIds: frequent.map((item) => item.locationId),
      activityLocationWeights: Object.fromEntries(
        assignments.map((item) => [item.locationId, item.weight]),
      ),
      primaryRegionId,
      frequentRegionIds: Array.from(
        new Set(
          frequent
            .map((item) => locationRegionById.get(item.locationId) || "")
            .filter((regionId) => regionId && regionId !== primaryRegionId),
        ),
      ),
      coreSchedule: scheduleByCharacterId.get(characterId) || [],
    };
  });

  return {
    roster: nextRoster,
    sceneGroups,
    notes: normalizeCreativeNotes(raw?.notes ?? raw?.n),
  };
}


export function buildCharacterRosterPrompt(params: {
  title: unknown;
  description: unknown;
  worldSetting: unknown;
  planText: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  regions: any[];
  locations?: any[];
  characterCount: unknown;
  currentRoster: any[];
  currentProfiles: any[];
  revisionInstruction?: unknown;
}) {
  const minimum = normalizeWorldCharacterCount(
    params.characterCount,
    params.regions.length,
  );
  const locationRecordsByRegionId = new Map<string, any[]>();
  (Array.isArray(params.locations) ? params.locations : []).forEach(
    (location) => {
      const regionId = cleanText(location?.regionId, 80);
      const name = cleanText(location?.name, 100);
      if (!regionId || !name) return;
      const visualFacts =
        location?.visualFacts && typeof location.visualFacts === "object"
          ? location.visualFacts
          : {};
      const signals = [
        cleanText(location?.description, 80),
        cleanText(visualFacts?.spaceType, 80),
        cleanText(location?.interactionFocus, 80),
      ]
        .filter(Boolean)
        .slice(0, 2);
      locationRecordsByRegionId.set(regionId, [
        ...(locationRecordsByRegionId.get(regionId) || []),
        {
          id: cleanText(location?.id, 80),
          name,
          role: cleanText(location?.role, 40) || undefined,
          signals,
        },
      ]);
    },
  );
  const regions = params.regions.map((region) => {
    const id = cleanText(region?.id, 80);
    return {
      id,
      name: cleanText(region?.name, 100),
      description: cleanText(region?.description, 160),
      sceneFunctions: Array.isArray(region?.sceneFunctions)
        ? region.sceneFunctions
            .map((value: unknown) => cleanText(value, 90))
            .filter(Boolean)
            .slice(0, 4)
        : [],
      locations: locationRecordsByRegionId.get(id) || [],
    };
  });
  const revisionInstruction = cleanText(params.revisionInstruction, 2000);
  const isRosterRevision =
    revisionInstruction.length > 0 && params.currentRoster.length > 0;
  const worldOverview = String(
    params.planText || params.worldSetting || "",
  ).slice(0, 5000);
  return `
${
  isRosterRevision
    ? `请重新检查现有人物名单，让最终人数不少于 ${minimum} 人。没有被要求修改且仍适合这个世界的人物继续保留。`
    : `请为这个世界判断并整理一份不少于 ${minimum} 人的人物名单。每个人都要有名字和清楚的身份。`
}

这一步只决定“这个世界里有谁”，但必须先完成两层人物审查：区域人物审查和世界观人物审查。每个区域都必须单独检查一次；每个区域至少提出 1 名合理的区域人物，通常控制在 1 到 3 名，必要时可以因为区域规模或组织结构超过 3 名。这里的“区域人物”只是说明这个区域由谁代表、谁与它有稳定关系或谁会合理经过，不等于每个具体场景都要有人。最终活动地点仍然在另一轮统一安排。

请遵守：
- 人物必须属于这个世界，身份和人数构成要符合世界概览、区域内容和已经确认的具体地点；不是把所有区域平均凑成同样人数。
- ${minimum} 是创作者要求的最低人数，不是精确人数。你要根据这个世界的规模、题材、区域、场景和重要人物自行决定最终人数；可以超过最低人数，但不能超过 ${MAX_WORLD_CHARACTER_COUNT} 人，也不要无意义地堆满名单。
- 先逐个区域判断：这里至少要找到 1 名已经被地点、区域功能、组织、生态、职责或世界事实支持的人物；优先列出 1 到 3 名最贴合的人物，只有区域确实复杂时才增加。道路、荒野、河面、云海等不适合固定居住的区域，可以选择负责巡逻、引导、运输、采访、守望或经常经过的人物作为区域代表，不要把“没有固定住处”误判成“区域必须为空”。
- 再从整个世界判断：是否缺少必要的世界观人物、跨区域人物、规则维护者、信息流通者、重要组织代表或能够把多个区域联系起来的人物。世界观人物不要求有固定居所，但必须说明为什么整个世界需要他。
- 同一个人物可以同时属于区域人物和世界观人物，但最终名单只能保留一份，并标记为 regional_and_world。
- 如果人物的核心身份几乎完全依赖一个当前地图没有表现的地点，不要直接列入正常最终名单；除非他本来就是合理的跨区行动者，或者输出中明确标记为待补地点风险。不要让下一步把他硬塞进相似地点。
- 区域审查中引用的 supportingLocationIds 只能逐字复制当前已经确认的具体地点 id；它们只是选择依据，不是下一步的活动安排。
- 不要输出 primaryLocationId、frequentLocationIds、activityLocationWeights、sceneGroups、coreSchedule 或任何人物活动安排字段。
- 选择人物时优先考虑已经被当前地图表现的生活圈和具体地点，但不能只挑固定地点主人，也要检查世界整体是否缺少重要的跨区人物。
- 重要且本来就能跨区行动的人物，即使当前地图没有专属住处，也可以因为其世界地位、能力、职责和活动方式被选入；例如能够自由旅行、采访、经商、巡逻或以特殊能力到处出现的人。判断依据是人物本身，不是强行给他虚构住所。
- 同一个人物只能出现一次，不要因为他可能去多个地方就复制成第二个人物。
- 已有完整档案的人物默认保留，并保持原来的 id。只有创作者明确要求替换，或这个人的核心生活圈当前地图没有表现、而现有地点明显更适合另一位人物时，才可以把他移出本次名单；不要把旧人物改名伪装成新人物。
- 如果这是已有作品的同人，并且创作者要求遵守原作，只使用原作正式存在的人物。不要为了凑数量发明原创人物；原作人物不足时，在 notes 里直接说明。
- 联网核验工具始终可用，但不要求每次都搜索。遇到人物、地点、组织归属不确定，或需要检查某个区域是否遗漏重要人物时主动搜索；搜索只用于核对事实，不把资料全文写进 JSON。
- 不安排任务、出场顺序、事件发展或玩家将与谁发生什么。故事还没有开始。
${revisionInstruction ? `- 创作者本次人物设计要求：${revisionInstruction}` : ""}
${
  isRosterRevision
    ? `- 这次只修改人物名单，不改地图，也不在这次输出里安排人物分布。
- 最终人数必须不少于 ${minimum} 人；达到最低人数后，仍由你判断是否需要再加入少量真正重要且适合现有世界的人物。`
    : ""
}

下面的例子只解释身份写法，不要照搬题材：
- 正例：身份写“经营渡船的船主”，让人一眼知道这个人在世界里做什么。
- 反例：身份写“神秘而重要的人物，将在玩家抵达后揭开真相”。这既不具体，也提前安排了故事。

世界名称：${cleanText(params.title, 120) || "未命名世界"}
作品来源类型：${cleanText(params.worldSourceMode, 40) || "unspecified"}
所属作品或世界名称：${cleanText(params.worldSourceName, 160) || "无"}
世界简介：${cleanText(params.description, 800) || "无"}
世界概览：${worldOverview}
已经确定的区域与地点证据：${JSON.stringify(regions)}
现有人物名单：${JSON.stringify((params.currentRoster || []).map((entry: any) => ({ id: entry.id, name: entry.name, role: entry.role })))}
已有完整人物档案：${JSON.stringify((params.currentProfiles || []).map((profile: any) => ({ id: profile.id, name: profile.name, role: profile.role || profile.identity })))}

只返回合法 JSON，不要加 Markdown 或解释。必须返回每个区域一项 regionalCharacterPlans；每一项至少包含 1 名区域人物，通常为 1 到 3 名。区域人物可以在多个区域的审查中出现，但最终 roster 只能保留一份。然后返回 worldCharacterPlans，最后返回去重合并后的 roster：
{
  "regionalCharacterPlans": [
    {
      "regionId": "已经存在的区域 id",
      "characters": [
        {
          "name": "人物姓名",
          "role": "身份或职业",
          "reason": "为什么这个区域需要这个人物",
          "supportingLocationIds": ["已经存在的地点 id"]
        }
      ],
      "uncoveredNeeds": ["这个区域仍可能缺少的角色类型或设定核查项"]
    }
  ],
  "worldCharacterPlans": [
    {
      "name": "人物姓名",
      "role": "身份或职业",
      "reason": "为什么整个世界需要这个人物"
    }
  ],
  "roster": [
    {
      "id": "简短且唯一的 id",
      "name": "人物姓名",
      "role": "身份或职业",
      "rosterScope": "regional | world | regional_and_world",
      "sourceRegionIds": ["已经存在的区域 id"],
      "supportingLocationIds": ["已经存在的地点 id"],
      "selectionReason": "为什么最终名单需要这个人物"
    }
  ],
  "notes": ["最多 3 条需要创作者知道的说明"]
}
`;
}


export function buildCharacterRosterWorldNeedsPrompt(params: {
  title: unknown;
  description: unknown;
  worldSetting: unknown;
  planText: unknown;
  creatorWish?: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  worldSpaceStructure?: unknown;
  worldCharacterStructure?: unknown;
  regions: any[];
  locations?: any[];
  characterCount: unknown;
  currentRoster: any[];
  currentProfiles: any[];
  revisionInstruction?: unknown;
}) {
  const context = buildCompactCharacterRosterEvidence(params);
  return [
    "你正在补充统一人物名单。",
    "请从整个世界判断还缺少哪些正式人物、重要关系人物、规则维护者、组织代表或职责承担者。所有人物都属于同一张普通名单，不区分区域人物、世界人物、固定人物或流动人物。",
    "名单是玩家可以遇见并互动的独立人物，不把玩家本人再复制成一个NPC。原作主角若不是本卡玩家扮演的身份，仍可作为独立人物入选。",
    "不要把任何其他世界的固定人物或地点当成默认答案。若世界来源属于已有作品，只使用该作品正式存在的人物；原创世界只使用当前资料支持的人物身份。联网工具始终可用，只在事实不确定时核对。",
    `最终人物最低数量为 ${context.minimum}；当前名单不足时补充真正必要且尚未出现的人物，不要无意义堆满。最多返回 16 名候选。`,
    "这一阶段只返回候选姓名、身份和一句极短的必要性依据，不安排具体地点、权重、作息、任务、出场顺序或完整人物档案。",
    context.creatorWish
      ? `创作者原始世界愿望（其中与人物有关的要求同样适用，仅落实本阶段职责）：\n${context.creatorWish}`
      : "",
    context.revisionInstruction
      ? `创作者本次人物设计要求：${context.revisionInstruction}`
      : "",
    `世界名称：${context.title}`,
    `作品来源类型：${context.worldSourceMode}`,
    `所属作品或世界名称：${context.worldSourceName}`,
    `世界概览：${context.planText || context.description || "无"}`,
    `空间与地图层级概括：${context.worldSpaceStructure || "无"}`,
    `人物构成概括：${context.worldCharacterStructure || "无"}`,
    `全部区域与地点摘要：${JSON.stringify(context.regions)}`,
    `已经确认的区域人物简表：${JSON.stringify(context.currentRoster)}`,
    "只返回合法 JSON，不要加 Markdown 或解释：",
    JSON.stringify({
      worldCharacterPlans: [
        {
          name: "人物姓名",
          role: "身份或职业",
          reason: "简短必要性依据",
        },
      ],
      notes: ["最多 3 条简短说明"],
    }),
    "输出限制：最多 16 名 worldCharacterPlans；每个 reason 不超过 40 个字；不要返回人物分类、所属区域、活动地点或长篇资料。",
  ]
    .filter(Boolean)
    .join("\n\n");
}


export function buildCharacterRosterRequirementCoveragePrompt(params: {
  title: unknown;
  description: unknown;
  worldSetting: unknown;
  planText: unknown;
  creatorWish?: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  revisionInstruction?: unknown;
  currentRoster: any[];
}) {
  const creatorWish = String(params.creatorWish || "").trim();
  return [
    "你正在做人物名单的最后一次玩家要求覆盖审计。",
    "这不是重新设计名单。只检查创作者本次人物设计要求中是否明确点名并希望出现了某些具体人物，而当前名单遗漏了他们。",
    "不要把题材、组织、地区、人物类型或模糊偏好误当成人名；但创作者用‘比如’等列举方式明确写出并希望出现的具体人物，仍属于明确点名，不能仅因为它出现在例子里就忽略。不要因为你自己觉得某个人物重要就新增。",
    "不要把玩家自述的身份当作另一位可相遇的NPC补进名单；独立于玩家的原作主角不受这个限制。",
    "只有同时满足以下条件才返回：创作者确实明确点名并希望此人出现；此人尚未在当前名单中；此人属于当前世界或作品且不与已确认世界事实冲突。拿不准人物是否属于当前世界时可以联网核对。",
    "同一人物的简称、别名、称号和正式称呼视为同一个人。若当前名单已经用另一种可唯一识别的正式叫法包含该人物，不要再次返回。",
    "这一阶段只补姓名、身份和极短理由，不安排地点、权重、作息、任务或完整档案。没有遗漏时 missing 必须是空数组。",
    ...(creatorWish
      ? [`创作者原始世界愿望（其中明确点名的人物要求也属于本次覆盖检查）：\n${creatorWish}`]
      : []),
    `世界名称：${cleanText(params.title, 120) || "未命名世界"}`,
    `作品来源类型：${cleanText(params.worldSourceMode, 40) || "unspecified"}`,
    `所属作品或世界名称：${cleanText(params.worldSourceName, 160) || "无"}`,
    `世界简介：${cleanText(params.description, 800) || "无"}`,
    `世界概览：${String(params.planText || params.worldSetting || "").slice(0, 5000) || "无"}`,
    `创作者本次人物设计要求：${cleanText(params.revisionInstruction, 2000) || "无"}`,
    `当前已经确认的人物名单：${JSON.stringify(
      (params.currentRoster || []).map((entry) => ({
        name: cleanText(entry?.name, 80),
        role: cleanText(entry?.role || entry?.identity, 160),
      })),
    )}`,
    "只返回合法 JSON，不要 Markdown、解释或额外字段：",
    JSON.stringify({
      missing: [
        {
          name: "创作者明确点名但当前遗漏的正式、可唯一识别称呼",
          role: "身份或职业",
          reason: "为什么这是明确点名且符合当前世界",
        },
      ],
      conflicts: ["确实无法纳入的点名人物及事实冲突；没有则为空数组"],
    }),
    "missing 最多 16 人；每项 name、role、reason 都必须非空。",
  ].join("\n\n");
}


export function expandCharacterRosterSynthesisResult(raw: any) {
  if (!Array.isArray(raw?.r)) return raw;
  const regionalRoster = raw.r.map((entry: any) => {
    if (!Array.isArray(entry)) return entry;
    if (entry.length === 3) {
      return {
        name: cleanText(entry[0], 80),
        role: cleanText(entry[1], 160),
        selectionReason: cleanText(entry[2], 120) || undefined,
      };
    }
    if (entry.length >= 6) {
      const scopeCode = cleanText(entry[2], 4).toLowerCase();
      const mobilityCode = cleanText(entry[4], 4).toLowerCase();
      return {
        name: cleanText(entry[0], 80),
        role: cleanText(entry[1], 160),
        rosterScope:
          scopeCode === "w"
            ? "world"
            : scopeCode === "rw"
              ? "regional_and_world"
              : "regional",
        homeRegionId: cleanText(entry[3], 80) || undefined,
        mobilityClass:
          mobilityCode === "w"
            ? "world_mobile"
            : mobilityCode === "m"
              ? "regional_mobile"
              : "regional_fixed",
        selectionReason: cleanText(entry[5], 80) || undefined,
      };
    }
    const mobilityCode = cleanText(entry[3], 4).toLowerCase();
    return {
      name: cleanText(entry[1], 80),
      role: cleanText(entry[2], 160),
      rosterScope: "regional",
      homeRegionId: cleanText(entry[0], 80) || undefined,
      mobilityClass:
        mobilityCode === "m" ? "regional_mobile" : "regional_fixed",
      selectionReason: cleanText(entry[4], 80) || undefined,
    };
  });
  const worldRoster = Array.isArray(raw?.w)
    ? raw.w.map((entry: any) =>
        Array.isArray(entry)
          ? {
              name: cleanText(entry[0], 80),
              role: cleanText(entry[1], 160),
              selectionReason: cleanText(entry[2], 80) || undefined,
            }
          : entry,
      )
    : [];
  return {
    ...raw,
    roster: [...regionalRoster, ...worldRoster],
    notes: Array.isArray(raw?.n) ? raw.n : raw?.notes,
  };
}


export function buildCharacterRosterCoverageRepairPrompt(params: {
  title: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  revisionInstruction?: unknown;
  regions: any[];
  locations?: any[];
  regionalCharacterPlans: any[];
  currentRoster: any[];
  missingRegionIds: string[];
}) {
  const missing = new Set(params.missingRegionIds);
  const missingRegions = params.regions
    .filter((region) => missing.has(cleanText(region?.id, 80)))
    .map((region) => {
      const regionId = cleanText(region?.id, 80);
      return {
        id: regionId,
        name: cleanText(region?.name, 100),
        description: cleanText(region?.description, 180),
        locations: (params.locations || [])
          .filter((location) => cleanText(location?.regionId, 80) === regionId)
          .map((location) => ({
            id: cleanText(location?.id, 80),
            name: cleanText(location?.name, 100),
          })),
        candidates:
          (params.regionalCharacterPlans || []).find(
            (plan) => cleanText(plan?.regionId, 80) === regionId,
          )?.characters || [],
      };
    });
  return [
    "你正在修正人物名单全局去重后遗漏的区域。",
    "只为下列遗漏区域各补充至少 1 名唯一归属本区的区域人物。人物仍由你根据区域、地点、世界观和正式设定判断；不要修改或重复现有名单，也不要输出其他区域或世界人物。",
    "同一姓名不能在两个区域出现。若原候选已经被现有名单占用，就为当前区域选择另一名有地点、职能或世界事实支持的人物。",
    "这一阶段只补人物姓名、身份、流动类型和入选依据，不安排活动地点、权重、作息或档案。",
    params.revisionInstruction
      ? `创作者本次人物设计要求：${cleanText(params.revisionInstruction, 2000)}`
      : "",
    `世界名称：${cleanText(params.title, 120) || "未命名世界"}`,
    `作品来源类型：${cleanText(params.worldSourceMode, 40) || "unspecified"}`,
    `所属作品或世界名称：${cleanText(params.worldSourceName, 160) || "无"}`,
    `遗漏区域证据：${JSON.stringify(missingRegions)}`,
    `已经占用、禁止重复的人物姓名：${JSON.stringify(params.currentRoster.map((entry) => cleanText(entry?.name, 80)).filter(Boolean))}`,
    "只返回合法 JSON，不要 Markdown 或解释：",
    JSON.stringify({
      r: [
        [
          "遗漏区域 id",
          "人物姓名",
          "身份或职业",
          "f | m",
          "不超过 20 字的入选依据",
        ],
      ],
      w: [],
      n: [],
    }),
    "r 必须覆盖全部遗漏区域 id，每人恰好 5 项；f=regional_fixed，m=regional_mobile。",
  ]
    .filter(Boolean)
    .join("\n\n");
}


export async function generateCharacterRosterInBatches(params: {
  title: unknown;
  description: unknown;
  worldSetting: unknown;
  planText: unknown;
  creatorWish?: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  regions: any[];
  locations?: any[];
  characterCount: unknown;
  currentRoster: any[];
  currentProfiles: any[];
  worldSpaceStructure?: unknown;
  worldCharacterStructure?: unknown;
  revisionInstruction?: unknown;
  settings: any;
  rosterDraft?: ScenarioCharacterRosterDraft;
  onCheckpoint?: (draft: ScenarioCharacterRosterDraft) => void;
  characterPlanningVersion?: unknown;
  characterCountManual?: boolean;
  allowWebSearch?: boolean;
}) {
  const budget = isCoordinatedCharacterPlanning(params.characterPlanningVersion)
    ? creatorRosterBudget(params.characterCountManual ? Number(params.characterCount) : normalizeWorldCharacterCount(params.characterCount, params.regions.length), new Set((params.locations || []).map(location => location.id)).size, params.characterCountManual, params.characterPlanningVersion === PERSON_ROSTER_CHARACTER_PLANNING)
    : undefined;
  const checkpoints = new Map<string, ScenarioCharacterRosterDraft["regions"][number]>();
  const pending = params.regions.flatMap((region, regionIndex) => {
      const absoluteIndex = regionIndex;
      const regionId = cleanText(region?.id, 80);
      const prompt = buildCharacterRosterRegionalBatchPrompt({
          ...params,
          batchRegions: [region],
          batchIndex: absoluteIndex,
          batchCount: params.regions.length,
        });
      const label = `character roster regional ${cleanText(region?.name, 100) || absoluteIndex + 1} (${absoluteIndex + 1}/${params.regions.length})`;
      const inputHash = createHash("sha256").update(applyRuntimePromptPatches(params.settings, prompt, {
        target: "text", promptId: "character-roster-regional-batch", label,
      })).digest("hex");
      const cached = params.rosterDraft?.version === 1 && Array.isArray(params.rosterDraft.regions)
        ? params.rosterDraft.regions.find(entry => entry?.regionId === regionId && entry.inputHash === inputHash)
        : undefined;
      if (cached) {
        try {
          const checked = normalizeCharacterRosterResult(
            { regionalCharacterPlans: [cached.plan] }, params.regions,
            params.currentProfiles, 0, params.currentRoster, params.locations || [],
          ).regionalCharacterPlans;
          validateRegionalCharacterCoverage(checked, [region]);
          // A malformed or stale candidate must not become a reusable empty plan.
          if (JSON.stringify(checked[0]) === JSON.stringify(cached.plan)) {
            checkpoints.set(regionId, { regionId, inputHash, plan: checked[0] });
            return [];
          }
        } catch {
          // Recompute this region using the unchanged nomination request below.
        }
      }
      return [{ region, inputHash }];
  });
  const batches = groupCreatorRegions(pending);
  const settled = await Promise.allSettled(batches.map(async (batch, index) => {
      const batchRegions = batch.map(entry => entry.region);
      const prompt = buildCharacterRosterRegionalBatchPrompt({
        ...params, batchRegions, batchIndex: index, batchCount: batches.length,
      });
      const raw = await generateScenarioJsonObject(
        prompt,
        params.settings,
        `character roster regional batch ${index + 1}/${batches.length}`,
        {
          retries: 0,
          timeoutMs: 180000,
          maxCompletionTokens: 2200 * batch.length,
          reasoningEffort: "medium",
          promptId: "character-roster-regional-batch",
          streamOutput: true,
          webSearch: params.allowWebSearch !== false,
          ...(budget ? { activityTimeoutMs: 180000, retryDelayMs: 0 } : {}),
        },
      );
      if (!Array.isArray(raw?.regionalCharacterPlans)
        || raw.regionalCharacterPlans.some((row: any) => !batchRegions.some(region => region.id === row?.regionId))
        || new Set(raw.regionalCharacterPlans.map((row: any) => row.regionId)).size !== raw.regionalCharacterPlans.length) {
        throw new Error("本批人物候选包含未知或重复区域，未保存。");
      }
      const errors: string[] = [];
      for (const { region, inputHash } of batch) {
        try {
          const entry = raw.regionalCharacterPlans.find((row: any) => row.regionId === region.id);
          const normalized = normalizeCharacterRosterResult(
            { regionalCharacterPlans: entry ? [entry] : [] }, params.regions,
            params.currentProfiles, 0, params.currentRoster, params.locations || [],
          );
          const scopedPlans = mergeCharacterRosterRegionalBatchPlans(normalized.regionalCharacterPlans, [region]);
          validateRegionalCharacterCoverage(scopedPlans, [region]);
          checkpoints.set(region.id, { regionId: region.id, inputHash, plan: scopedPlans[0] });
        } catch (error) {
          errors.push(`${region.name}：${error instanceof Error ? error.message : String(error)}`);
        }
      }
      if (errors.length) throw new Error(errors.join("；"));
  }));
  params.onCheckpoint?.({
    version: 1,
    regions: params.regions.flatMap(region => {
      const entry = checkpoints.get(cleanText(region?.id, 80));
      return entry ? [entry] : [];
    }),
  });
  const failures = settled.flatMap((result, index) =>
    result.status === "rejected"
      ? [
          `${batches[index].map(entry => entry.region.name).join("、")}：${result.reason instanceof Error ? result.reason.message : String(result.reason)}`,
        ]
      : [],
  );
  if (failures.length > 0)
    throw new Error(`区域人物审查失败：${failures.join("；")}`);
  const regionalCharacterPlans = params.regions.map(region => checkpoints.get(region.id)!.plan);
  validateRegionalCharacterCoverage(regionalCharacterPlans, params.regions);

  const synthesisPrompt = buildCharacterRosterGlobalSynthesisPrompt({
    ...params,
    regionalCharacterPlans,
  });
  const requestSynthesis = (prompt: string, label: string) =>
    generateScenarioJsonObject(prompt, params.settings, label, {
      retries: 0,
      timeoutMs: 240000,
      maxCompletionTokens: 4000,
      reasoningEffort: "medium",
      promptId: "character-roster-global-synthesis",
      streamOutput: true,
      webSearch: params.allowWebSearch !== false,
      ...(budget ? { activityTimeoutMs: 180000, retryDelayMs: 0 } : {}),
    });
  const normalizeSynthesis = (raw: any) => {
    const expandedRaw = expandCharacterRosterSynthesisResult(raw);
    return normalizeCharacterRosterResult(
      { ...expandedRaw, regionalCharacterPlans },
      params.regions,
      params.currentProfiles,
      0,
      params.currentRoster,
      params.locations || [],
    );
  };
  const validateSynthesis = (roster: any[]) => {
    if (budget) {
      if (roster.length < budget.min || roster.length > budget.max) {
        throw new Error(`本轮名单应为 ${budget.min}–${budget.max} 人，实际 ${roster.length} 人；不自动删人或补到原最低人数。`);
      }
    } else validateCharacterRosterComposition(roster, params.regions, params.characterCount);
  };
  let synthesisRaw = await requestSynthesis(
    synthesisPrompt,
    "character roster global synthesis",
  );
  let normalized = normalizeSynthesis(synthesisRaw);
  for (let repairIndex = 0; repairIndex < 2; repairIndex += 1) {
    try {
      validateSynthesis(normalized.roster);
      return normalized;
    } catch (error) {
      const validationError =
        error instanceof Error ? error.message : String(error);
      synthesisRaw = await requestSynthesis(
        [
          synthesisPrompt,
          `上一版全局名单没有通过程序验收：${validationError}`,
          "请重新输出完整 r、n，不要返回局部补丁。r 是唯一的普通人物名单，每人恰好三项：可唯一识别的正式称呼、身份、入选依据。不要输出人物分类、所属区域或活动地点；同一人物不得以简称、称号和全名重复出现。",
          `上一版：${JSON.stringify(synthesisRaw)}`,
        ].join("\n\n"),
        `character roster global synthesis repair ${repairIndex + 1}`,
      );
      normalized = normalizeSynthesis(synthesisRaw);
    }
  }
  validateSynthesis(normalized.roster);
  return normalized;
}


export async function auditCharacterRosterRequirementCoverage(params: {
  title: unknown;
  description: unknown;
  worldSetting: unknown;
  planText: unknown;
  creatorWish?: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  revisionInstruction?: unknown;
  regions: any[];
  locations: any[];
  currentProfiles: any[];
  result: ReturnType<typeof normalizeCharacterRosterResult>;
  settings: any;
  allowWebSearch?: boolean;
}) {
  if (!cleanText(params.revisionInstruction, 2000)) return params.result;
  const raw = await generateScenarioJsonObject(
    buildCharacterRosterRequirementCoveragePrompt({
      ...params,
      currentRoster: params.result.roster,
    }),
    params.settings,
    "character roster player requirement coverage audit",
    {
      retries: 1,
      timeoutMs: 180000,
      maxCompletionTokens: 1800,
      reasoningEffort: "low",
      promptId: "character-roster-requirement-coverage",
      streamOutput: true,
      webSearch: params.allowWebSearch !== false,
    },
  );
  const missing = (Array.isArray(raw?.missing) ? raw.missing : [])
    .map((entry: any) => ({
      name: cleanText(entry?.name, 80),
      role: cleanText(entry?.role || entry?.identity, 160),
      selectionReason: cleanText(entry?.reason || entry?.selectionReason, 160),
    }))
    .filter((entry: any) => entry.name && entry.role && entry.selectionReason)
    .slice(0, 16);
  if (!missing.length) return params.result;

  const merged = normalizeCharacterRosterResult(
    {
      roster: [...missing, ...params.result.roster],
      regionalCharacterPlans: params.result.regionalCharacterPlans,
      worldCharacterPlans: params.result.worldCharacterPlans,
      notes: [
        ...(params.result.notes || []),
        ...(Array.isArray(raw?.conflicts) ? raw.conflicts : []),
      ],
    },
    params.regions,
    params.currentProfiles,
    0,
    params.result.roster,
    params.locations,
  );
  console.info("[creator-character-roster:requirement-coverage]", {
    requestedAdditions: missing.map((entry: any) => entry.name),
    beforeCount: params.result.roster.length,
    afterCount: merged.roster.length,
  });
  return merged;
}


export function getCharacterPresenceSceneCountRange(
  locationCount: number,
  characterCount: number,
) {
  const normalizedLocationCount = Math.max(
    0,
    Math.floor(Number(locationCount) || 0),
  );
  const normalizedCharacterCount = Math.max(
    0,
    Math.floor(Number(characterCount) || 0),
  );
  // Keep enough slots for different activity radii when most scenes use three characters.
  const minimumSceneCount = Math.min(
    normalizedLocationCount,
    Math.ceil((normalizedCharacterCount * 4) / 3),
  );
  const maximumSceneCount = Math.min(
    normalizedLocationCount,
    normalizedCharacterCount * 4,
  );
  return { minimumSceneCount, maximumSceneCount };
}


export type RegionalCharacterBasePlan = {
  regionId: string;
  coreLocationIds?: string[];
  groups: Array<{
    locationId: string;
    characters: Array<{ characterId: string; weight: number }>;
  }>;
  notes: string[];
};


export function buildRegionalCharacterBasePlanPrompt(params: {
  title: unknown;
  description: unknown;
  worldSetting: unknown;
  planText: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  regions: any[];
  locations: any[];
  roster: any[];
  batchRegions: any[];
  revisionInstruction?: unknown;
}) {
  const regionIds = new Set(
    params.batchRegions
      .map((region) => cleanText(region?.id, 80))
      .filter(Boolean),
  );
  const batchRegions = params.regions
    .filter((region) => regionIds.has(cleanText(region?.id, 80)))
    .map((region) => {
      const regionId = cleanText(region?.id, 80);
      const localLocations = params.locations
        .filter((location) => cleanText(location?.regionId, 80) === regionId)
        .map((location) => ({
          id: cleanText(location?.id, 80),
          name: cleanText(location?.name, 100),
          role: cleanText(location?.role, 50),
          description: cleanText(location?.description, 180),
        }));
      const localCharacters = params.roster
        .filter(
          (entry) =>
            cleanText(entry?.homeRegionId, 80) === regionId &&
            cleanText(entry?.rosterScope, 40) !== "world",
        )
        .map((entry, characterIndex) => ({
          characterIndex,
          id: cleanText(entry?.id, 80),
          name: cleanText(entry?.name, 80),
          role: cleanText(entry?.role, 160),
          rosterScope: cleanText(entry?.rosterScope, 40),
          homeRegionId: cleanText(entry?.homeRegionId, 80),
          mobilityClass: cleanText(entry?.mobilityClass, 40),
          mobilityReason: cleanText(entry?.mobilityReason, 180),
        }));
      return {
        id: regionId,
        name: cleanText(region?.name, 100),
        description: cleanText(region?.description, 240),
        sceneFunctions: Array.isArray(region?.sceneFunctions)
          ? region.sceneFunctions
              .map((value: unknown) => cleanText(value, 120))
              .filter(Boolean)
              .slice(0, 6)
          : [],
        localLocations,
        localCharacters,
      };
    });
  return [
    "你正在执行人物活动安排的区域基础阶段。",
    `本次只处理 ${batchRegions.length} 个指定区域；其他区域完全不可见，也不能引用。`,
    "区域人物已经在人物名单阶段绑定了唯一 homeRegionId。本阶段只安排这些区域人物在自己区域的基础活动地点，不安排世界人物，不允许跨区域。",
    "直接在 p 中逐人安排区域人物实际会出现的场景；p 中出现的场景就是已经确认需要有人物的正式场景，不要另写候选场景或空名单。",
    "每个区域人物在 p 中恰好选择 3 个不同的本区场景作为基础锚点。所有 p 地点的并集就是本区域唯一允许有人物的场景集合；后面的 f 和全局阶段都不能创造新场景。不能让同一人物在同一场景重复，也不要为了增加覆盖率选择没有人物实际活动依据的场景。",
    "完成 p 后，再用可选的 f 做一次同区互补：只把本区其他人物加入 p 已经建立的场景，让同一区域内确实会共同活动的人物尽可能自然重叠。f 不能引用 p 并集之外的地点，不能安排世界人物或跨区人物，也不要求每个场景凑满；基础人物与 f 合并后同一场景最多 3 人。",
    "输出前逐个检查 localCharacters：其中 characterIndex 是当前区域从 0 开始的本地序号，不是整张人物名单的全局序号；p 必须对每一个 characterIndex 恰好输出一行，每行恰好有 3 个不同地点，不能只安排区域里最有名的一两个人。",
    "优先安排人物的核心居所、工作地点、经营地点和长期职责地点。regional_fixed 应留在本区；regional_mobile 仍先建立本区基础活动，不在这里跨区。",
    "只返回合法 JSON，不要 Markdown，不要完整人物档案，不要写作息、任务或剧情。",
    `世界名称：${cleanText(params.title, 120) || "未命名世界"}`,
    `作品来源类型：${cleanText(params.worldSourceMode, 40) || "unspecified"}`,
    `所属作品或世界名称：${cleanText(params.worldSourceName, 160) || "无"}`,
    `世界概览：${String(params.planText || params.worldSetting || params.description || "无").slice(0, 3200)}`,
    params.revisionInstruction
      ? `创作者本次人物要求：${cleanText(params.revisionInstruction, 2000)}`
      : "",
    `本批区域与人物、地点：${JSON.stringify(batchRegions)}`,
    "输出结构：",
    JSON.stringify({
      regionalPlans: [
        {
          regionId: "区域 id",
          p: [
            [
              "本批人物的 characterIndex",
              [
                ["本区域地点 id", 90],
                ["本区域地点 id", 75],
                ["本区域地点 id", 60],
              ],
            ],
          ],
          f: [["p 已建立的本区域地点 id", [["本批人物的 characterIndex", 65]]]],
          notes: ["最多两条必要说明"],
        },
      ],
    }),
  ]
    .filter(Boolean)
    .join("\n\n");
}


export function buildRegionalCharacterBasePlanRepairPrompt(
  basePrompt: string,
  validationError: unknown,
) {
  return [
    basePrompt,
    `上一版没有通过当前区域的程序验收：${cleanText(validationError, 600) || "输出不完整"}`,
    "请只重排当前这一个区域并返回完整 regionalPlans，不要返回局部补丁。必须在 p 中逐一覆盖输入的所有 localCharacters：每个 characterIndex 恰好一行，每行恰好 3 个不同的本区地点。f 只能把本区人物补入 p 已建立的地点，合并后单场最多 3 人，不要求凑满。只能使用输入给出的 location id 和 characterIndex。",
  ].join("\n\n");
}


export function normalizeRegionalCharacterBasePlan(
  raw: any,
  region: any,
  locations: any[],
  roster: any[],
): RegionalCharacterBasePlan {
  const regionId = cleanText(region?.id, 80);
  const localLocations = locations.filter(
    (location) => cleanText(location?.regionId, 80) === regionId,
  );
  const locationById = new Map(
    localLocations.map((location) => [cleanText(location?.id, 80), location]),
  );
  const localCharacters = roster
    .filter(
      (entry) =>
        cleanText(entry?.homeRegionId, 80) === regionId &&
        cleanText(entry?.rosterScope, 40) !== "world",
    )
    .map((entry, characterIndex) => ({ entry, characterIndex }));
  if (localCharacters.length === 0) {
    throw new Error(
      `区域 ${cleanText(region?.name, 100) || regionId} 没有区域人物，无法建立本区基础安排。`,
    );
  }
  if (localLocations.length < 3) {
    throw new Error(
      `${cleanText(region?.name, 100) || regionId} 少于 3 个真实场景，无法满足区域人物至少 3 个活动地点。`,
    );
  }
  const localCharacterByIndex = new Map(
    localCharacters.map(({ entry, characterIndex }) => [characterIndex, entry]),
  );
  const personRows = Array.isArray(raw?.p)
    ? raw.p
    : Array.isArray(raw?.characterPlans)
      ? raw.characterPlans
      : [];
  const personAssignmentsByLocationId = new Map<
    string,
    Array<{ characterId: string; weight: number }>
  >();
  if (personRows.length > 0) {
    const seenCharacterIndexes = new Set<number>();
    personRows.forEach((row: any) => {
      const rawIndex = Array.isArray(row) ? row[0] : row?.characterIndex;
      const characterIndex = Number(rawIndex);
      const rawLocations = Array.isArray(row) ? row[1] : row?.locations;
      if (
        !Number.isInteger(characterIndex) ||
        !localCharacterByIndex.has(characterIndex) ||
        seenCharacterIndexes.has(characterIndex) ||
        !Array.isArray(rawLocations)
      )
        return;
      seenCharacterIndexes.add(characterIndex);
      const characterId = cleanText(
        localCharacterByIndex.get(characterIndex)?.id,
        80,
      );
      const seenForCharacter = new Set<string>();
      rawLocations.forEach((assignment: any) => {
        const rawLocationId = Array.isArray(assignment)
          ? assignment[0]
          : assignment?.locationId;
        const locationId = cleanText(rawLocationId, 80);
        if (!locationById.has(locationId) || seenForCharacter.has(locationId))
          return;
        seenForCharacter.add(locationId);
        const rawWeight = Array.isArray(assignment)
          ? assignment[1]
          : assignment?.weight;
        const weight = Math.max(
          1,
          Math.min(100, Math.round(Number(rawWeight) || 70)),
        );
        personAssignmentsByLocationId.set(locationId, [
          ...(personAssignmentsByLocationId.get(locationId) || []),
          { characterId, weight },
        ]);
      });
    });
  }
  const sourceGroups =
    personRows.length > 0
      ? localLocations
          .map((location) => {
            const locationId = cleanText(location?.id, 80);
            const characters =
              personAssignmentsByLocationId.get(locationId) || [];
            return characters.length > 0
              ? [
                  locationId,
                  characters.map((entry) => [entry.characterId, entry.weight]),
                ]
              : null;
          })
          .filter(Boolean)
      : Array.isArray(raw?.g)
        ? raw.g
        : Array.isArray(raw?.sceneGroups)
          ? raw.sceneGroups
          : [];
  const seenLocationIds = new Set<string>();
  const groups = sourceGroups
    .map((group: any) => {
      const rawLocationId = Array.isArray(group) ? group[0] : group?.locationId;
      const locationId = cleanText(rawLocationId, 80);
      const rawAssignments = Array.isArray(group)
        ? group[1]
        : group?.characters;
      if (
        !locationById.has(locationId) ||
        seenLocationIds.has(locationId) ||
        !Array.isArray(rawAssignments)
      )
        return null;
      const used = new Set<number>();
      const characters = rawAssignments.flatMap((assignment: any) => {
        const rawIndex = Array.isArray(assignment)
          ? assignment[0]
          : (assignment?.characterIndex ?? assignment?.characterId);
        const characterId =
          personRows.length > 0
            ? cleanText(rawIndex, 80)
            : cleanText(localCharacterByIndex.get(Number(rawIndex))?.id, 80);
        const characterIndex = localCharacters.find(
          ({ entry }) => cleanText(entry?.id, 80) === characterId,
        )?.characterIndex;
        if (
          !characterId ||
          !Number.isInteger(characterIndex) ||
          used.has(characterIndex!)
        )
          return [];
        used.add(characterIndex!);
        const weight = Math.max(
          1,
          Math.min(
            100,
            Math.round(
              Number(
                Array.isArray(assignment) ? assignment[1] : assignment?.weight,
              ) || 70,
            ),
          ),
        );
        return [
          {
            characterId,
            weight,
          },
        ];
      });
      if (characters.length > 3) {
        throw new Error(
          `${cleanText(locationById.get(locationId)?.name, 100) || locationId} 在区域基础阶段超过 3 人`,
        );
      }
      if (characters.length === 0) return null;
      seenLocationIds.add(locationId);
      return { locationId, characters };
    })
    .filter(Boolean) as RegionalCharacterBasePlan["groups"];
  const coreLocationIds =
    personRows.length > 0
      ? Array.from(personAssignmentsByLocationId.keys())
      : groups.map((group) => group.locationId);
  const baseCounts = new Map<string, number>();
  groups.forEach((group) =>
    group.characters.forEach((character) => {
      baseCounts.set(
        character.characterId,
        (baseCounts.get(character.characterId) || 0) + 1,
      );
    }),
  );
  const invalidCounts = localCharacters
    .map(({ entry }) => ({
      name: cleanText(entry?.name, 80),
      count: baseCounts.get(cleanText(entry?.id, 80)) || 0,
    }))
    .filter((entry) => entry.count !== 3)
    .map((entry) => `${entry.name}(${entry.count})`);
  if (invalidCounts.length > 0) {
    throw new Error(
      `${cleanText(region?.name, 100) || regionId} 的区域人物必须各有恰好 3 个本区基础场景：${invalidCounts.join("、")}`,
    );
  }
  const coreLocationIdSet = new Set(coreLocationIds);
  const groupByLocationId = new Map(
    groups.map((group) => [group.locationId, group]),
  );
  const complementRows = Array.isArray(raw?.f) ? raw.f : [];
  complementRows.forEach((row: any, rowIndex: number) => {
    const rawLocationId = Array.isArray(row) ? row[0] : row?.locationId;
    const locationId = cleanText(rawLocationId, 80);
    const rawAssignments = Array.isArray(row) ? row[1] : row?.characters;
    if (!coreLocationIdSet.has(locationId)) {
      throw new Error(
        `区域互补第 ${rowIndex + 1} 行引用了未由 p 建立的场景：${locationId || "空"}`,
      );
    }
    if (!Array.isArray(rawAssignments)) {
      throw new Error(`区域互补第 ${rowIndex + 1} 行没有返回人物数组。`);
    }
    const group = groupByLocationId.get(locationId);
    if (!group)
      throw new Error(`区域互补引用了不存在的基础场景：${locationId}`);
    const usedCharacterIds = new Set(
      group.characters.map((character) => character.characterId),
    );
    rawAssignments.forEach((assignment: any) => {
      const rawReference = Array.isArray(assignment)
        ? assignment[0]
        : (assignment?.characterIndex ?? assignment?.characterId);
      const directId = cleanText(rawReference, 80);
      const characterId =
        cleanText(localCharacterByIndex.get(Number(rawReference))?.id, 80) ||
        (localCharacters.some(
          ({ entry }) => cleanText(entry?.id, 80) === directId,
        )
          ? directId
          : "");
      if (!characterId) {
        throw new Error(
          `区域互补在 ${locationId} 引用了不存在的本区人物：${String(rawReference ?? "空")}`,
        );
      }
      if (usedCharacterIds.has(characterId)) return;
      if (group.characters.length >= 3) {
        throw new Error(
          `区域互补后 ${cleanText(locationById.get(locationId)?.name, 100) || locationId} 超过 3 人。`,
        );
      }
      usedCharacterIds.add(characterId);
      const rawWeight = Array.isArray(assignment)
        ? assignment[1]
        : assignment?.weight;
      group.characters.push({
        characterId,
        weight: Math.max(1, Math.min(100, Math.round(Number(rawWeight) || 65))),
      });
    });
  });
  const finalCounts = new Map<string, number>();
  groups.forEach((group) =>
    group.characters.forEach((character) => {
      finalCounts.set(
        character.characterId,
        (finalCounts.get(character.characterId) || 0) + 1,
      );
    }),
  );
  const overAssigned = localCharacters
    .map(({ entry }) => ({
      name: cleanText(entry?.name, 80),
      count: finalCounts.get(cleanText(entry?.id, 80)) || 0,
    }))
    .filter((entry) => entry.count > 12)
    .map((entry) => `${entry.name}(${entry.count})`);
  if (overAssigned.length > 0) {
    throw new Error(
      `区域互补后人物活动地点超过 12 个：${overAssigned.join("、")}`,
    );
  }
  return {
    regionId,
    coreLocationIds: Array.from(new Set(coreLocationIds)),
    groups,
    notes: Array.isArray(raw?.notes)
      ? raw.notes
          .map((value: unknown) => cleanText(value, 180))
          .filter((value): value is string => Boolean(value))
          .slice(0, 2)
      : [],
  };
}


export function buildCharacterLocationPlanPrompt(params: {
  title: unknown;
  description: unknown;
  worldSetting: unknown;
  planText: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  regions: any[];
  locations: any[];
  roster: any[];
  selectedLocationIds?: unknown[];
  revisionInstruction?: unknown;
}) {
  const regionNameById = new Map(
    params.regions.map((region) => [
      cleanText(region?.id, 80),
      cleanText(region?.name, 100),
    ]),
  );
  const locationNameById = new Map(
    params.locations.map((location) => [
      cleanText(location?.id, 80),
      cleanText(location?.name, 100),
    ]),
  );
  const regions = params.regions.map((region) => ({
    name: cleanText(region?.name, 100),
    description: cleanText(region?.description, 180),
  }));
  const selectedLocationIdSet = new Set(
    (Array.isArray(params.selectedLocationIds)
      ? params.selectedLocationIds
      : []
    )
      .map((value) => cleanText(value, 80))
      .filter(Boolean),
  );
  const locations = params.locations
    .filter(
      (location) =>
        selectedLocationIdSet.size === 0 ||
        selectedLocationIdSet.has(cleanText(location?.id, 80)),
    )
    .map((location, sceneIndex) => [
      sceneIndex,
      cleanText(location?.name, 100),
      regionNameById.get(cleanText(location?.regionId, 80)) || "",
      cleanText(location?.description, 140),
    ]);
  const roster = params.roster.map((entry, characterIndex) => [
    characterIndex,
    cleanText(entry?.name, 80),
    cleanText(entry?.role, 160),
    cleanText(entry?.rosterScope, 40),
    Array.isArray(entry?.sourceRegionIds)
      ? entry.sourceRegionIds
          .map(
            (value: unknown) => regionNameById.get(cleanText(value, 80)) || "",
          )
          .filter(Boolean)
          .slice(0, 8)
      : [],
    Array.isArray(entry?.supportingLocationIds)
      ? entry.supportingLocationIds
          .map(
            (value: unknown) =>
              locationNameById.get(cleanText(value, 80)) || "",
          )
          .filter(Boolean)
          .slice(0, 8)
      : [],
    cleanText(entry?.selectionReason, 140),
  ]);
  const worldOverview = String(
    params.planText || params.worldSetting || "",
  ).slice(0, 3500);
  const revisionInstruction = cleanText(params.revisionInstruction, 2000);
  const minimumAssignmentSlots = locations.length * 3;
  const maximumAssignmentSlots = locations.length * 4;
  return `
上一阶段已经从整个世界中选出了 ${locations.length} 个适合人物长期或反复活动的具体场景。现在一次性完成最终人物安排。人物身份、地图和入选场景都已经确定，不要增加、删除、改名人物，也不要新增、删除、替换场景。

请同时观察完整人物名单和全部入选场景，从全局直接排好每个场景有哪些人物。不要生成候选名单，不要把结果留给后续配平，也不要逐人物孤立安排。

请遵守：
- 下方每个入选场景必须恰好返回一次，不能遗漏，也不能加入名单之外的场景。
- 每个入选场景必须安排恰好 3 位人物；只有四个人确实会自然聚集时才可以 4 位。不能返回只有 1 人、2 人或超过 4 人的场景。
- 这就是创作者初始安排，不要另设补位人物，也不要要求后续再做补位修正。
- 先逐人判断当前地图里是否存在与其身份直接对应的固定居所、工作地点、经营场所或长期职责地点。只要存在，该地点必须列入此人的活动场景，而且通常应给最高权重，成为主要场景。
- A 阶段的 regional/world 分类和 supportingLocationIds 只是人物选择依据；现在把它们作为偏好参考，不把它们当成已经完成的活动安排。仍然必须依据真实地点描述和人物身份重新判断。
- 为了组成三人场景，可以把关系密切、经常拜访、共同工作或确有日常往来的人安排到上述核心地点；不能反过来把地点的主人搬去一个泛用场所，只为了凑满人数。
- 不要把“原作里偶尔可能到访”写成比固定居所或工作地点更高的偏好。当前地图没有某人的核心地点时，才从身份和正常往来中选择最合理的现有主要场景，并保持克制。
- 同一个人物可以出现在多个场景。每位人物必须安排 3 到 12 个不同地点，但绝不能给所有人同样多的地点，也不能机械地让所有人跨区。开始安排前，请先根据身份、职责、作品资料和生活方式，分别判断每个人的活动半径：
  - 固定驻守或隐居型：通常 3 到 4 个地点，主要留在自己的核心区域；没有明确职责或关系依据时不要跨区。
  - 区域生活型：通常 4 到 6 个地点，以核心区域为主，可以少量到相邻区域或关系密切者的地点。
  - 跨区活动型：通常 6 到 9 个地点。记者、商人、巡逻者、访客、旅行者和社交活跃者应自然覆盖多个区域。
  - 高机动巡游型：确实长期四处行动的人物可以有 8 到 12 个地点，但每个地点都必须有明确的职责、关系或日常往来依据。
- 3 到 12 是程序会验收的硬边界；边界之内的分层是生活方式参考。核心居所和工作地点的权重应明显高于偶尔到访处；固定驻守者可以在同一区域内拥有多个活动地点，高机动人物则应承担更多跨区覆盖，不能用“大家各有 3 到 4 个”来抹平差异。
- 当前共有 ${locations.length} 个入选场景，因此 g 最终会产生 ${minimumAssignmentSlots} 到 ${maximumAssignmentSlots} 个人物-场景名额。写 g 前先为每个人确定 3 到 12 之间的目标次数，并保证所有目标次数之和等于你实际写入 g 的名额总数；写完 g 后必须逐人重新计数。高机动人物也绝不能超过 12，固定驻守人物也绝不能少于 3。
- 人物可以跨区域活动，但跨区数量必须由人物身份和生活方式决定；故乡或工作区域是偏好，不是边界，固定驻守者不要被机械派去远方，高机动人物也不要被锁在单一区域。
- weight 为 1 到 100，表示自由时间去往该处的相对偏好，不是固定日程。一个人物权重最高的地点会成为主要场景，其余成为常去场景。
- 同时为每个人判断是否真的需要少量核心作息。核心作息第六格job表示必须履约，gravity表示可以放弃的时段偏好；留出通勤和空闲，不要把全天切成日程表，不要为了有内容而填写。大多数人物可以是空数组，每个人最多 3 段。
- 核心作息的 locationId 必须是这个人物已分配的 3 到 12 个地点之一。startMinute 和 endMinute 使用 0 到 1439 的分钟数，允许跨过午夜；没有依据时返回空数组。
- 核心作息只需要返回确实有职责或时段偏好的人物；没有核心作息的人物不要输出空项。
- sceneIndex 只能复制“已经确定的场景”每一行第一个数字；区域名称不是场景，绝不能填区域名称。想让人物出现在某个区域时，也必须选择该区域下面一个真实具体场景的 sceneIndex。
- characterIndex 只能复制“已经确认的人物名单”每一行第一个数字，不能用姓名或自创缩写代替。
- 不安排任务、剧情、出场顺序或玩家事件。故事还没有开始。
${revisionInstruction ? `- 创作者本次要求：${revisionInstruction}` : ""}

世界名称：${cleanText(params.title, 120) || "未命名世界"}
作品来源类型：${cleanText(params.worldSourceMode, 40) || "unspecified"}
所属作品或世界名称：${cleanText(params.worldSourceName, 160) || "无"}
世界简介：${cleanText(params.description, 800) || "无"}
世界概览：${worldOverview}
已经确定的区域：${JSON.stringify(regions)}
已经选定、必须全部安排人物的场景 [sceneIndex, 名称, 区域名, 简介]：${JSON.stringify(locations)}
已经确认的人物名单 [characterIndex, 姓名, 身份, 范围类型, 来源区域名, 支持地点名, 入选理由]：${JSON.stringify(roster)}

为缩短结果，只返回下面的紧凑合法 JSON，不要加 Markdown 或解释：
{
  "g": [[0, [[0, 100], [1, 75], [2, 55]]]],
  "c": [[0, 该人物在g中实际出现的次数]],
  "s": [
    ["仅有核心作息的人物id", [["作息id", 480, 600, "已分配场景id", "活动", "job或gravity"]]]
  ],
  "n": ["最多 3 条需要创作者知道的说明"]
}

g 必须逐一包含从 0 到 ${Math.max(0, locations.length - 1)} 的全部 sceneIndex；同一 sceneIndex 只能出现一次，每项恰好 3 人或合理的 4 人。c 必须逐一包含从 0 到 ${Math.max(0, roster.length - 1)} 的全部 characterIndex，并且次数必须是你对 g 重新统计后的真实值，全部位于 3 到 12。s 只放确实有核心作息的人物。
`;
}


export function buildCharacterPresenceLocationSelectionPrompt(params: {
  title: unknown;
  description: unknown;
  worldSetting: unknown;
  planText: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  regions: any[];
  locations: any[];
  roster: any[];
  revisionInstruction?: unknown;
}) {
  const regionNameById = new Map(
    params.regions.map((region) => [
      cleanText(region?.id, 80),
      cleanText(region?.name, 100),
    ]),
  );
  const regions = params.regions.map((region) => [
    cleanText(region?.id, 80),
    cleanText(region?.name, 100),
    cleanText(region?.description, 180),
  ]);
  const locations = params.locations.map((location) => [
    cleanText(location?.id, 80),
    cleanText(location?.name, 100),
    regionNameById.get(cleanText(location?.regionId, 80)) || "",
    cleanText(location?.description, 160),
  ]);
  const roster = params.roster.map((entry) => [
    cleanText(entry?.id, 80),
    cleanText(entry?.name, 80),
    cleanText(entry?.role, 140),
    cleanText(entry?.rosterScope, 40),
    Array.isArray(entry?.sourceRegionIds)
      ? entry.sourceRegionIds
          .map((value: unknown) => cleanText(value, 80))
          .filter(Boolean)
          .slice(0, 8)
      : [],
    Array.isArray(entry?.supportingLocationIds)
      ? entry.supportingLocationIds
          .map((value: unknown) => cleanText(value, 80))
          .filter(Boolean)
          .slice(0, 8)
      : [],
    cleanText(entry?.selectionReason, 160),
  ]);
  const revisionInstruction = cleanText(params.revisionInstruction, 2000);
  const { minimumSceneCount, maximumSceneCount } =
    getCharacterPresenceSceneCountRange(
      params.locations.length,
      params.roster.length,
    );
  return `
请从整个世界的全部真实场景中，选出适合安排人物长期生活、工作、社交、巡逻、拜访或反复偶遇的场景。此时只决定哪些场景适合有人物，不安排具体人物、权重或作息。

要求：
- 先从 100% 的世界地图整体判断合理的人物场景覆盖率，再选择具体场景；不同区域不需要平均分配。
- 居住、经营、组织活动、工作、社交和稳定巡逻地点通常适合有人；纯道路、荒野、危险过渡空间、只适合短暂停留或无法自然容纳三人的地点可以留空。
- 一个入选场景在下一阶段必须能够合理安排至少 3 位现有人物。不要选择只能解释一名人物存在、其余人只能被硬塞进去的私人地点。
- 必须照顾人物明确对应的居所、工作地点、经营场所与长期职责地点；也要保留适合跨区人物自然活动的公共场所。
- 最终每位人物会拥有 3 到 12 个地点、每个入选场景会有 3 到 4 人。按当前 ${params.roster.length} 位人物计算，入选数量必须位于 ${minimumSceneCount} 到 ${maximumSceneCount} 个场景之间；这个下限会为人物活动半径差异留下真实余量，不要按“所有场景都塞 4 人”的极限容量反推更少场景。具体选择仍由世界观与场景性质决定。
- 不新增、删除或改造地点，不安排人物、权重、作息、任务、剧情或玩家事件。
- locationId 必须逐字复制下方数据中的地点 id，不能使用区域 id 或名称。
${revisionInstruction ? `- 创作者本次要求：${revisionInstruction}` : ""}

世界名称：${cleanText(params.title, 120) || "未命名世界"}
作品来源类型：${cleanText(params.worldSourceMode, 40) || "unspecified"}
所属作品或世界名称：${cleanText(params.worldSourceName, 160) || "无"}
世界简介：${cleanText(params.description, 800) || "无"}
世界概览：${String(params.planText || params.worldSetting || "").slice(0, 3000)}
全部区域 [区域id, 名称, 简介]：${JSON.stringify(regions)}
全部真实场景 [地点id, 名称, 区域名, 简介]：${JSON.stringify(locations)}
完整人物名单 [人物id, 名称, 身份, 范围类型, 来源区域id, 支持地点id, 入选理由]：${JSON.stringify(roster)}

只返回下面的紧凑合法 JSON，不要 Markdown：
{
  "coveragePercent": 55,
  "locationIds": ["真实场景id"],
  "notes": ["最多 3 条选择说明"]
}

coveragePercent 是所选场景占全部真实场景的整数百分比。locationIds 只包含最终选中的真实场景 id，不要重复。
`;
}


export function normalizeCharacterPresenceLocationSelection(
  raw: any,
  locations: any[],
  roster: any[],
) {
  const locationIds = new Set(
    locations.map((location) => cleanText(location?.id, 80)).filter(Boolean),
  );
  const sourceIds = Array.isArray(raw?.locationIds)
    ? raw.locationIds
    : Array.isArray(raw?.l)
      ? raw.l
      : [];
  const selectedLocationIds: string[] = [];
  const seen = new Set<string>();
  sourceIds.forEach((value: unknown) => {
    const locationId = cleanText(value, 80);
    if (!locationId || seen.has(locationId)) return;
    if (!locationIds.has(locationId))
      throw new Error(
        `适合人物出现的地点名单引用了不存在的场景：${locationId}`,
      );
    seen.add(locationId);
    selectedLocationIds.push(locationId);
  });
  const { minimumSceneCount, maximumSceneCount } =
    getCharacterPresenceSceneCountRange(locations.length, roster.length);
  if (
    selectedLocationIds.length < minimumSceneCount ||
    selectedLocationIds.length > maximumSceneCount
  ) {
    throw new Error(
      `适合人物出现的地点必须为 ${minimumSceneCount} 到 ${maximumSceneCount} 个；当前为 ${selectedLocationIds.length} 个。`,
    );
  }
  return {
    selectedLocationIds,
    coveragePercent:
      locations.length > 0
        ? Math.round((selectedLocationIds.length / locations.length) * 100)
        : 0,
    notes: normalizeCreativeNotes(raw?.notes ?? raw?.n),
  };
}


export function buildCharacterGlobalReconciliationPrompt(params: {
  title: unknown;
  description: unknown;
  worldSetting: unknown;
  planText: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  regions: any[];
  locations: any[];
  roster: any[];
  selectedLocationIds: string[];
  regionalBasePlans: RegionalCharacterBasePlan[];
  revisionInstruction?: unknown;
}) {
  const regionNameById = new Map(
    params.regions.map((region) => [
      cleanText(region?.id, 80),
      cleanText(region?.name, 100),
    ]),
  );
  const selected = new Set(params.selectedLocationIds);
  const locations = params.locations
    .filter((location) => selected.has(cleanText(location?.id, 80)))
    .map((location, sceneIndex) => [
      sceneIndex,
      cleanText(location?.id, 80),
      cleanText(location?.name, 100),
      regionNameById.get(cleanText(location?.regionId, 80)) || "",
      cleanText(location?.description, 160),
    ]);
  const roster = params.roster.map((entry, characterIndex) => [
    characterIndex,
    cleanText(entry?.id, 80),
    cleanText(entry?.name, 80),
    cleanText(entry?.role, 160),
    cleanText(entry?.rosterScope, 40),
    cleanText(entry?.homeRegionId, 80),
    cleanText(entry?.mobilityClass, 40),
    cleanText(entry?.mobilityReason, 180),
    cleanText(entry?.selectionReason, 140),
  ]);
  const characterIndexById = new Map(
    params.roster.map((entry, characterIndex) => [
      cleanText(entry?.id, 80),
      characterIndex,
    ]),
  );
  const sceneIndexByLocationId = new Map(
    locations.map((entry) => [cleanText(entry?.[1], 80), Number(entry?.[0])]),
  );
  const base = params.regionalBasePlans.map((plan) => ({
    regionId: plan.regionId,
    groups: plan.groups.map((group) => [
      sceneIndexByLocationId.get(group.locationId),
      group.characters.map((assignment) => [
        characterIndexById.get(assignment.characterId),
        assignment.weight,
      ]),
    ]),
  }));
  const baseCharacterIndexesByScene = new Map<number, number[]>();
  params.regionalBasePlans.forEach((plan) =>
    plan.groups.forEach((group) => {
      const sceneIndex = sceneIndexByLocationId.get(group.locationId);
      if (!Number.isInteger(sceneIndex)) return;
      baseCharacterIndexesByScene.set(
        sceneIndex!,
        group.characters
          .map((assignment) => characterIndexById.get(assignment.characterId))
          .filter((characterIndex): characterIndex is number =>
            Number.isInteger(characterIndex),
          ),
      );
    }),
  );
  const sceneCapacity = locations.map((location) => {
    const sceneIndex = Number(location[0]);
    const occupiedCharacterIndexes =
      baseCharacterIndexesByScene.get(sceneIndex) || [];
    return [
      sceneIndex,
      occupiedCharacterIndexes,
      Math.max(0, 4 - occupiedCharacterIndexes.length),
    ];
  });
  return [
    "你正在执行人物活动安排的全局收口阶段。",
    "区域基础安排已经完成，其中实际出现人物的场景已经是最终有人场景，已有的人物与地点不可删除、替换或降权；现在只从全世界统一决定哪些世界人物和确实适合跨区的区域人物还应新增到这些既有场景。",
    "先逐个 world_mobile 世界人物判断其职责、关系和活动方式，再为他选择至少 3 个、最多 9 个真正合理的既有场景。不要为了填空把不合适的世界人物硬塞进去，也不要让世界人物垄断所有场景；如果一个人物实际上有明确唯一归属区域，也不能把 world_mobile 当成全地图通行证。",
    "然后判断哪些 regional_mobile 区域人物有真实的跨区域活动理由，可以离开 homeRegion；regional_fixed 不能离开 homeRegion。区域人物必须保留至少 3 个 homeRegion 内的活动场景，跨区只是额外机会。只有身份职责、稳定关系、交通路径或长期习惯能解释时才跨区，不能仅凭‘可能来访’把人物复制到多个无关区域。",
    "不再要求每个有人场景达到 3 人。合并后 1 人、2 人、3 人都正常，确实自然聚集时可以 4 人；宁可保留人数较少但合理的场景，也不要机械补满。不能删除或遗漏区域基础场景，不能新增场景，单场绝不能超过 4 人。",
    "每个人的最终活动场景必须不同；regional 人物 3 到 12 个，world 人物 3 到 9 个。权重 1 到 100，核心地点和固定职责地点权重最高。按人安排最多3段，作息第六格 job 表示必须履约，gravity 表示可以跳过的习惯。只引用本人最终去处，无依据返回空数组；保留通勤和不排班的时间。",
    "不要在多个无关区域反复复制同一组三个人；跨区域人物必须与具体场景存在可解释的活动关系。程序会把 a 与区域基础安排合并，再重新统计每个人的真实次数，不需要你另写统计表。",
    "a 只写确实有新增人物的场景，使用下面每行第一个数字作为 sceneIndex / characterIndex。标准输出从 0 开始；不要混用 0 起始和 1 起始，也不能使用姓名或 id 代替数字。没有新增人物的场景不要写入 a；如果全局阶段不需要新增任何人物，a 返回空数组。",
    "只返回合法 JSON，不要 Markdown、解释、人物完整档案、任务或剧情。",
    `世界名称：${cleanText(params.title, 120) || "未命名世界"}`,
    `所属作品或世界名称：${cleanText(params.worldSourceName, 160) || "无"}`,
    `世界概览：${String(params.planText || params.worldSetting || params.description || "无").slice(0, 3400)}`,
    params.revisionInstruction
      ? `创作者本次人物要求：${cleanText(params.revisionInstruction, 2000)}`
      : "",
    `已由区域人物实际确定的有人场景 [sceneIndex, locationId, 名称, 区域, 简介]：${JSON.stringify(locations)}`,
    `完整人物 [characterIndex, characterId, 姓名, 身份, 类别, homeRegionId, 流动性, 流动性依据, 入选理由]：${JSON.stringify(roster)}`,
    `不可修改的区域基础安排 [regionId, groups: [sceneIndex, [[characterIndex, weight]]]]：${JSON.stringify(base)}`,
    `逐场景新增限制 [sceneIndex, 已占用且禁止再次输出的 characterIndex, 最多还能新增人数]：${JSON.stringify(sceneCapacity)}`,
    "只返回以下紧凑 JSON：",
    JSON.stringify({
      a: [[0, []]],
      s: [
        [
          "character_id",
          [["schedule_id", 480, 600, "location_id", "固定职责", "job"]],
        ],
      ],
      n: ["最多三条说明"],
    }),
    `a 只能引用 sceneIndex 0 到 ${Math.max(0, locations.length - 1)}，每行不得重复基础人物，合并后单场最多 4 人。world_mobile 在合并后必须真实出现 3 到 9 次；regional 人物保留至少 3 个 homeRegion 场景且总数最多 12。`,
  ]
    .filter(Boolean)
    .join("\n\n");
}


export function mergeRegionalBasePlansWithGlobalAdditions(params: {
  raw: any;
  locations: any[];
  roster: any[];
  selectedLocationIds: string[];
  regionalBasePlans: RegionalCharacterBasePlan[];
}) {
  if (!Array.isArray(params.raw?.a)) {
    throw new Error("全局收口没有返回新增人物表 a。");
  }
  const selected = new Set(params.selectedLocationIds);
  const orderedLocationIds = params.locations
    .map((location) => cleanText(location?.id, 80))
    .filter((locationId) => selected.has(locationId));
  const additionsBySceneIndex = new Map<number, any[]>();
  const rawSceneIndexes = params.raw.a
    .map((row: any) => Number(Array.isArray(row) ? row[0] : NaN))
    .filter((sceneIndex: number) => Number.isInteger(sceneIndex));
  const usesOneBasedSceneIndexes =
    rawSceneIndexes.length > 0 &&
    !rawSceneIndexes.includes(0) &&
    rawSceneIndexes.includes(orderedLocationIds.length) &&
    rawSceneIndexes.every(
      (sceneIndex: number) =>
        sceneIndex >= 1 && sceneIndex <= orderedLocationIds.length,
    );
  params.raw.a.forEach((row: any, rowIndex: number) => {
    const rawSceneIndex = Number(Array.isArray(row) ? row[0] : NaN);
    const sceneIndex = usesOneBasedSceneIndexes
      ? rawSceneIndex - 1
      : rawSceneIndex;
    if (
      !Number.isInteger(sceneIndex) ||
      sceneIndex < 0 ||
      sceneIndex >= orderedLocationIds.length
    ) {
      throw new Error(
        `新增人物表第 ${rowIndex + 1} 行引用了不存在的 sceneIndex：${String(row?.[0] ?? "空")}`,
      );
    }
    if (additionsBySceneIndex.has(sceneIndex)) {
      throw new Error(`新增人物表重复返回了 sceneIndex ${sceneIndex}。`);
    }
    additionsBySceneIndex.set(
      sceneIndex,
      Array.isArray(row?.[1]) ? row[1] : [],
    );
  });
  const baseAssignmentsByLocationId = new Map<
    string,
    Array<[string, number]>
  >();
  params.regionalBasePlans.forEach((plan) =>
    plan.groups.forEach((group) => {
      baseAssignmentsByLocationId.set(
        group.locationId,
        group.characters.map((assignment) => [
          assignment.characterId,
          assignment.weight,
        ]),
      );
    }),
  );
  const rosterIdByName = new Map(
    params.roster
      .map(
        (entry) =>
          [
            cleanText(entry?.name, 80).toLowerCase(),
            cleanText(entry?.id, 80),
          ] as const,
      )
      .filter(([name, id]) => name && id),
  );
  const additionReference = (assignment: any) =>
    Array.isArray(assignment)
      ? assignment[0]
      : (assignment?.characterId ?? assignment?.id);
  const rawCharacterIndexes = params.raw.a.flatMap((row: any) =>
    Array.isArray(row?.[1])
      ? row[1].flatMap((assignment: any) => {
          const reference = additionReference(assignment);
          const normalized = String(reference ?? "").trim();
          if (!/^-?\d+$/.test(normalized)) return [];
          const value = Number(normalized);
          return Number.isInteger(value) ? [value] : [];
        })
      : [],
  );
  const canUseZeroBasedCharacterIndexes = rawCharacterIndexes.every(
    (value: number) => value >= 0 && value < params.roster.length,
  );
  const canUseOneBasedCharacterIndexes = rawCharacterIndexes.every(
    (value: number) => value >= 1 && value <= params.roster.length,
  );
  const resolveAdditionCharacterIdWithOffset = (
    assignment: any,
    oneBased: boolean,
  ) => {
    const reference = additionReference(assignment);
    const direct = cleanText(reference, 80);
    const byId = params.roster.find(
      (entry) => cleanText(entry?.id, 80) === direct,
    );
    if (byId) return cleanText(byId.id, 80);
    const index = Number(reference);
    const normalizedIndex = oneBased ? index - 1 : index;
    if (Number.isInteger(normalizedIndex) && normalizedIndex >= 0) {
      const byIndex = cleanText(params.roster[normalizedIndex]?.id, 80);
      if (byIndex) return byIndex;
    }
    return rosterIdByName.get(direct.toLowerCase()) || "";
  };
  const rosterById = new Map(
    params.roster
      .map((entry) => [cleanText(entry?.id, 80), entry] as const)
      .filter(([id]) => id),
  );
  const locationRegionById = new Map(
    params.locations.map(
      (location) =>
        [
          cleanText(location?.id, 80),
          cleanText(location?.regionId, 80),
        ] as const,
    ),
  );
  const scoreCharacterIndexOffset = (oneBased: boolean) => {
    const assignmentCounts = new Map<string, number>();
    let score = 0;
    orderedLocationIds.forEach((locationId, sceneIndex) => {
      const usedCharacterIds = new Set<string>();
      (baseAssignmentsByLocationId.get(locationId) || []).forEach(
        ([characterId]) => {
          usedCharacterIds.add(characterId);
          assignmentCounts.set(
            characterId,
            (assignmentCounts.get(characterId) || 0) + 1,
          );
        },
      );
      (additionsBySceneIndex.get(sceneIndex) || []).forEach((assignment) => {
        const characterId = resolveAdditionCharacterIdWithOffset(
          assignment,
          oneBased,
        );
        if (!characterId) {
          score += 100;
          return;
        }
        if (usedCharacterIds.has(characterId)) {
          score += 30;
          return;
        }
        const character = rosterById.get(characterId);
        const homeRegionId = cleanText(character?.homeRegionId, 80);
        if (
          character?.mobilityClass === "regional_fixed" &&
          homeRegionId &&
          locationRegionById.get(locationId) !== homeRegionId
        )
          score += 30;
        usedCharacterIds.add(characterId);
        assignmentCounts.set(
          characterId,
          (assignmentCounts.get(characterId) || 0) + 1,
        );
      });
      if (usedCharacterIds.size > 4) score += (usedCharacterIds.size - 4) * 40;
    });
    params.roster.forEach((character) => {
      const characterId = cleanText(character?.id, 80);
      const count = assignmentCounts.get(characterId) || 0;
      const maximum =
        character?.mobilityClass === "world_mobile" ||
        character?.rosterScope === "world"
          ? 9
          : 12;
      if (count < 3) score += (3 - count) * 12;
      if (count > maximum) score += (count - maximum) * 12;
    });
    return score;
  };
  const usesOneBasedCharacterIndexes =
    rawCharacterIndexes.length > 0 &&
    canUseOneBasedCharacterIndexes &&
    (!canUseZeroBasedCharacterIndexes ||
      scoreCharacterIndexOffset(true) < scoreCharacterIndexOffset(false));
  const resolveAdditionCharacterId = (assignment: any) =>
    resolveAdditionCharacterIdWithOffset(
      assignment,
      usesOneBasedCharacterIndexes,
    );
  return {
    ...params.raw,
    g: orderedLocationIds.map((locationId, sceneIndex) => {
      const baseAssignments = baseAssignmentsByLocationId.get(locationId) || [];
      const usedCharacterIds = new Set(
        baseAssignments.map(([characterId]) => characterId),
      );
      const additions = (additionsBySceneIndex.get(sceneIndex) || []).flatMap(
        (assignment) => {
          const characterId = resolveAdditionCharacterId(assignment);
          if (!characterId || usedCharacterIds.has(characterId)) return [];
          usedCharacterIds.add(characterId);
          const rawWeight = Array.isArray(assignment)
            ? assignment[1]
            : assignment?.weight;
          const weight = Math.max(
            1,
            Math.min(100, Math.round(Number(rawWeight) || 70)),
          );
          return [[characterId, weight]];
        },
      );
      return [sceneIndex, [...baseAssignments, ...additions]];
    }),
  };
}


export function buildCharacterGlobalReconciliationValidationHint(params: {
  raw: any;
  locations: any[];
  roster: any[];
  selectedLocationIds: string[];
  regionalBasePlans: RegionalCharacterBasePlan[];
}) {
  let expanded: any;
  try {
    expanded = mergeRegionalBasePlansWithGlobalAdditions(params);
  } catch (error) {
    return JSON.stringify({
      mergeError: error instanceof Error ? error.message : String(error),
    });
  }
  const selected = new Set(params.selectedLocationIds);
  const orderedLocations = params.locations.filter((location) =>
    selected.has(cleanText(location?.id, 80)),
  );
  const characterIndexById = new Map(
    params.roster.map((entry, characterIndex) => [
      cleanText(entry?.id, 80),
      characterIndex,
    ]),
  );
  const counts = new Map<string, number>();
  const sceneOccupancy = { one: 0, two: 0, three: 0, four: 0 };
  const overfilledScenes: any[] = [];
  (Array.isArray(expanded?.g) ? expanded.g : []).forEach((group: any) => {
    const sceneIndex = Number(Array.isArray(group) ? group[0] : NaN);
    const location = orderedLocations[sceneIndex];
    const assignments = Array.isArray(group?.[1]) ? group[1] : [];
    const currentCharacters = assignments.map((assignment: any) => {
      const characterId = cleanText(
        Array.isArray(assignment) ? assignment[0] : assignment?.characterId,
        80,
      );
      counts.set(characterId, (counts.get(characterId) || 0) + 1);
      const characterIndex = characterIndexById.get(characterId);
      return [
        characterIndex,
        cleanText(params.roster[characterIndex ?? -1]?.name, 80) || characterId,
      ];
    });
    const detail = [
      sceneIndex,
      cleanText(location?.id, 80),
      cleanText(location?.name, 100),
      currentCharacters,
      assignments.length,
    ];
    if (assignments.length === 1) sceneOccupancy.one += 1;
    if (assignments.length === 2) sceneOccupancy.two += 1;
    if (assignments.length === 3) sceneOccupancy.three += 1;
    if (assignments.length === 4) sceneOccupancy.four += 1;
    if (assignments.length > 4) overfilledScenes.push(detail);
  });
  const characterCountIssues = params.roster.flatMap(
    (entry, characterIndex) => {
      const characterId = cleanText(entry?.id, 80);
      const count = counts.get(characterId) || 0;
      const maximum =
        entry?.mobilityClass === "world_mobile" ||
        entry?.rosterScope === "world"
          ? 9
          : 12;
      return count >= 3 && count <= maximum
        ? []
        : [[characterIndex, cleanText(entry?.name, 80), count, 3, maximum]];
    },
  );
  return JSON.stringify({
    sceneOccupancy,
    overfilledScenes,
    characterCountIssues,
  });
}


export function extractRegionalCharacterBasePlanCandidates(result: any) {
  const isDirectGroupRow = (value: any) =>
    Array.isArray(value) &&
    value.length >= 2 &&
    (typeof value[0] === "string" || typeof value[0] === "number") &&
    Array.isArray(value[1]);
  const asPlans = (value: any): any[] => {
    if (Array.isArray(value)) {
      const isDirectGroupTable =
        value.length > 0 && value.every(isDirectGroupRow);
      if (isDirectGroupTable) return [{ g: value }];
      return value.flatMap((entry) => asPlans(entry));
    }
    if (!value || typeof value !== "object") return [];
    if (
      Object.prototype.hasOwnProperty.call(value, "regionId") ||
      Array.isArray(value.g) ||
      Array.isArray(value.p) ||
      Array.isArray(value.characterPlans) ||
      Array.isArray(value.sceneGroups)
    )
      return [value];
    const values = Object.values(value);
    if (values.length > 0 && values.every(isDirectGroupRow))
      return [{ g: values }];
    return values.flatMap((entry) => asPlans(entry));
  };
  const nested = [
    ...asPlans(result?.regionalPlans),
    ...asPlans(result?.regionalPlan),
    ...asPlans(result?.plans),
    ...asPlans(result?.plan),
  ];
  if (nested.length > 0) return nested;
  return asPlans(result);
}


export async function generateRegionalCharacterBasePlans(params: {
  title: unknown;
  description: unknown;
  worldSetting: unknown;
  planText: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  regions: any[];
  locations: any[];
  roster: any[];
  revisionInstruction?: unknown;
  settings: any;
  allowWebSearch?: boolean;
}) {
  const settled = await Promise.allSettled(
    params.regions.map(async (region, regionIndex) => {
      const absoluteIndex = regionIndex;
      const regionId = cleanText(region?.id, 80);
      const regionName =
        cleanText(region?.name, 100) || regionId || String(absoluteIndex + 1);
      const basePrompt = buildRegionalCharacterBasePlanPrompt({
        ...params,
        batchRegions: [region],
      });
      const requestPlan = async (prompt: string, suffix = "") => {
        for (
          let responseAttempt = 0;
          responseAttempt < 2;
          responseAttempt += 1
        ) {
          const result = await generateScenarioJsonObject(
            prompt,
            params.settings,
            `regional character base placement ${regionName} (${absoluteIndex + 1}/${params.regions.length})${suffix}${responseAttempt ? " response retry" : ""}`,
            {
              retries: 0,
              timeoutMs: 180000,
              maxCompletionTokens: 5000,
              reasoningEffort: "low",
              promptId: "character-regional-base-placement",
              streamOutput: true,
              webSearch: false,
            },
          );
          const rawPlans = extractRegionalCharacterBasePlanCandidates(result);
          const shapedPlans = rawPlans.filter(
            (plan: any) =>
              Array.isArray(plan?.p) ||
              Array.isArray(plan?.characterPlans) ||
              Array.isArray(plan?.g) ||
              Array.isArray(plan?.sceneGroups),
          );
          const rawPlan =
            rawPlans.find(
              (plan: any) => cleanText(plan?.regionId, 80) === regionId,
            ) ||
            rawPlans.find(
              (plan: any) => cleanText(plan?.regionId, 100) === regionName,
            ) ||
            shapedPlans[0] ||
            (rawPlans.length === 1 ? rawPlans[0] : undefined);
          if (rawPlan) {
            return normalizeRegionalCharacterBasePlan(
              { ...rawPlan, regionId },
              region,
              params.locations,
              params.roster,
            );
          }
          console.warn("[regional-character-base-plan:shape]", {
            regionId,
            responseAttempt,
            resultKeys:
              result && typeof result === "object" ? Object.keys(result) : [],
            providerError: cleanText(
              result?.error?.message || result?.error,
              400,
            ),
          });
        }
        throw new Error(`区域 ${regionName} 没有返回基础安排。`);
      };
      try {
        return await requestPlan(basePrompt);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        return requestPlan(
          buildRegionalCharacterBasePlanRepairPrompt(basePrompt, reason),
          " repair",
        );
      }
    }),
  );
  const failures = settled.flatMap((result, index) =>
    result.status === "rejected"
      ? [
          `${cleanText(params.regions[index]?.name, 100) || `第 ${index + 1} 个区域`}：${result.reason instanceof Error ? result.reason.message : String(result.reason)}`,
        ]
      : [],
  );
  if (failures.length > 0)
    throw new Error(`区域基础安排失败：${failures.join("；")}`);
  return settled.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  );
}


export type RegionCharacterConsolidation = {
  regionId: string;
  groups: Array<{
    locationId: string;
    characters: Array<{ characterId: string; weight: number }>;
  }>;
  notes: string[];
};


export function buildCharacterWorldLocationPlanBatchPrompt(params: {
  title: unknown;
  description: unknown;
  worldSetting: unknown;
  planText: unknown;
  creatorWish?: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  worldSpaceStructure?: unknown;
  worldCharacterStructure?: unknown;
  regions: any[];
  locations: any[];
  roster: any[];
  revisionInstruction?: unknown;
}) {
  const creatorWish = String(params.creatorWish || "").trim();
  const regionNameById = new Map(
    params.regions.map((region) => [
      cleanText(region?.id, 80),
      cleanText(region?.name, 100),
    ]),
  );
  const locations = params.locations.map((location) => [
    cleanText(location?.id, 80),
    cleanText(location?.name, 100),
    regionNameById.get(cleanText(location?.regionId, 80)) || "",
    cleanText(location?.description, 180),
  ]);
  const roster = params.roster.map((character) => ({
    id: cleanText(character?.id, 80),
    name: cleanText(character?.name, 80),
    role: cleanText(character?.role, 180),
    selectionReason: cleanText(character?.selectionReason, 240),
    sourceRegionIds: Array.isArray(character?.sourceRegionIds)
      ? character.sourceRegionIds
          .map((value: unknown) => cleanText(value, 80))
          .filter(Boolean)
      : [],
    supportingLocationIds: Array.isArray(character?.supportingLocationIds)
      ? character.supportingLocationIds
          .map((value: unknown) => cleanText(value, 80))
          .filter(Boolean)
      : [],
  }));
  return [
    "你正在同时处理一组人物，但必须把每个人物当作完全独立的视角分别判断。",
    "不要让人物互相协调、分摊地点、凑场景人数、平均覆盖地图或参考同批其他人物的选择。不要先设计全局人口分布，再把结果分给人物。",
    "对列表中的每一个人物，都根据他自己的身份、性格、职责、关系、能力和正常生活方式查看完整地图；跨区域活动如果符合该人物本身就可以选择。",
    "每个人物选择至少 3 个、最多 12 个不同场景。数量不是越多越好：不爱出门、职责固定或身体受限的人可以只有 3 到 5 个；经常旅行、巡查、采访、经商、处理事务或自由行动的人可以更多。",
    "只登记普通游戏运行中确实有合理机会遇到该人物的地方。仅在极端剧情、偶然事故或理论上勉强可能到达的地点不要登记。",
    "地点关系分为两种：a 表示不可在后续区域整理中替换的核心地点，例如居所、工作场所、经营地点、固定职责或强设定关系；f 表示同一区域内可以换到另一个同样合理场景的普通活动地点。",
    "权重 1 到 100。核心地点通常最高；正常往来使用中等权重；偶尔但合理的访问使用较低权重。不要为了覆盖地图而虚构关系。",
    "可以主动使用联网核验，但只在某一个人物的设定、地点关系或作品事实不确定时搜索；不要为了比较人物或覆盖地图而搜索。创作者本次人物要求是本次运行的个人偏好，不是其他世界也必须遵守的通用规则。",
    "作息最多3段，仅引用本人标为a的地点。必须履约用job，可放弃的习惯用gravity，留出通勤及不排班的时间；无依据就留空。",
    "只返回合法 JSON，不要 Markdown、完整人物档案、剧情或解释。必须为输入列表中的每个 characterId 恰好返回一份计划，不能遗漏、重复或新增人物。",
    creatorWish
      ? `创作者原始世界愿望（其中与人物有关的要求同样适用，仅落实本阶段职责）：\n${creatorWish}`
      : "",
    "世界名称：" + (cleanText(params.title, 120) || "未命名世界"),
    "作品来源类型：" + (cleanText(params.worldSourceMode, 40) || "unspecified"),
    "所属作品或世界名称：" + (cleanText(params.worldSourceName, 160) || "无"),
    "世界概览：" +
      String(
        params.planText || params.worldSetting || params.description || "无",
      ).slice(0, 3600),
    "空间与地图层级概括：" +
      (cleanText(params.worldSpaceStructure, 3000) || "无"),
    "人物构成概括：" +
      (cleanText(params.worldCharacterStructure, 3000) || "无"),
    cleanText(params.revisionInstruction, 2000)
      ? "创作者本次人物设计要求：" + cleanText(params.revisionInstruction, 2000)
      : "",
    "当前人物列表：" + JSON.stringify(roster),
    "完整场景 [locationId, 名称, 区域名, 简介]：" + JSON.stringify(locations),
    "输出结构：" +
      JSON.stringify({
        plans: [{
          characterId: "输入人物 id",
          p: [["location_id", 90, "a | f"]],
          s: [["schedule_id", 480, 600, "核心 location_id", "活动", "job或gravity"]],
          n: ["最多两条必要说明"],
        }],
      }),
  ]
    .filter(Boolean)
    .join("\n\n");
}


export function normalizeCharacterWorldLocationPlan(
  raw: any,
  character: any,
  locations: any[],
): CharacterWorldLocationPlan {
  const characterId = cleanText(character?.id, 80);
  const locationIds = new Set(
    locations.map((location) => cleanText(location?.id, 80)).filter(Boolean),
  );
  const resolveLocationReference = (value: unknown) => {
    const direct = typeof value === "string" ? value.trim() : "";
    if (locationIds.has(direct)) return direct;
    const index = typeof value === "number" || /^[1-9]\d*$/.test(direct) ? Number(value) : NaN;
    return Number.isInteger(index) && index >= 1 && index <= locations.length
      ? cleanText(locations[index - 1]?.id, 80)
      : direct;
  };
  const source = Array.isArray(raw?.p)
    ? raw.p
    : Array.isArray(raw?.assignments)
      ? raw.assignments
      : [];
  const seen = new Set<string>();
  const assignments = source.map((entry: any, index: number) => {
    const locationId = resolveLocationReference(
      Array.isArray(entry) ? entry[0] : entry?.locationId ?? entry?.id,
    );
    if (!locationIds.has(locationId)) {
      throw new Error(
        "第 " + (index + 1) + " 项引用了不存在的场景：" + (locationId || "空"),
      );
    }
    if (seen.has(locationId)) {
      throw new Error(
        "人物 " +
          cleanText(character?.name, 80) +
          " 重复选择了场景 " +
          locationId,
      );
    }
    seen.add(locationId);
    const rawAnchor = Array.isArray(entry) ? entry[2] : entry?.anchor;
    const anchorCode = cleanText(rawAnchor, 20).toLowerCase();
    return {
      locationId,
      weight: Math.max(
        1,
        Math.min(
          100,
          Math.round(
            Number(Array.isArray(entry) ? entry[1] : entry?.weight) || 70,
          ),
        ),
      ),
      anchor:
        rawAnchor === true ||
        rawAnchor === 1 ||
        ["a", "anchor", "core", "true", "1"].includes(anchorCode),
    };
  });
  if (assignments.length < 3 || assignments.length > 12) {
    throw new Error(
      "人物 " +
        (cleanText(character?.name, 80) || characterId) +
        " 选择了 " +
        assignments.length +
        " 个场景，要求 3 到 12 个",
    );
  }
  const anchorIds = assignments
    .filter((entry) => entry.anchor)
    .map((entry) => entry.locationId);
  const rawSchedules = Array.isArray(raw?.s)
    ? raw.s.map((entry: any) =>
        Array.isArray(entry)
          ? {
              id: entry[0],
              startMinute: entry[1],
              endMinute: entry[2],
              locationId: entry[3],
              activity: entry[4],
              kind: entry[5],
            }
          : entry,
      )
    : Array.isArray(raw?.coreSchedule)
      ? raw.coreSchedule
      : [];
  return {
    characterId,
    assignments,
    coreSchedule: normalizeCreatorCoreSchedule(rawSchedules.map((entry: any) => ({
      ...entry, locationId: resolveLocationReference(entry?.locationId),
    })), anchorIds).slice(
      0,
      3,
    ),
    notes: normalizeCreativeNotes(raw?.n ?? raw?.notes).slice(0, 2),
  };
}


export function normalizeCharacterWorldLocationPlanBatch(
  raw: any,
  roster: any[],
  locations: any[],
) {
  const source = raw?.plans ?? raw?.characterPlans ?? raw?.characters;
  const entries = Array.isArray(source)
    ? source
    : source && typeof source === "object"
      ? Object.entries(source).map(([characterId, value]) => ({
          ...(value && typeof value === "object" ? value : {}),
          characterId,
        }))
      : [];
  const byId = new Map<string, any>();
  entries.forEach((entry: any) => {
    const characterId = cleanText(
      entry?.characterId || entry?.id || entry?.character?.id,
      80,
    );
    if (!characterId || byId.has(characterId)) {
      throw new Error("批量人物输出包含空的或重复的 characterId：" + (characterId || "空"));
    }
    const nested = entry?.plan && typeof entry.plan === "object" ? entry.plan : entry;
    byId.set(characterId, nested);
  });
  if (entries.length !== roster.length) {
    throw new Error(
      "批量人物输出数量为 " + entries.length + "，要求 " + roster.length + " 人",
    );
  }
  return roster.map((character) => {
    const characterId = cleanText(character?.id, 80);
    const plan = byId.get(characterId);
    if (!plan) {
      throw new Error(
        "批量人物输出遗漏 characterId：" + (characterId || "空"),
      );
    }
    return normalizeCharacterWorldLocationPlan(plan, character, locations);
  });
}


export async function generateCharacterWorldLocationPlans(params: {
  title: unknown;
  description: unknown;
  worldSetting: unknown;
  planText: unknown;
  creatorWish?: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  worldSpaceStructure?: unknown;
  worldCharacterStructure?: unknown;
  regions: any[];
  locations: any[];
  mapSpaces?: any[];
  mapPortals?: any[];
  roster: any[];
  revisionInstruction?: unknown;
  settings: any;
  allowWebSearch?: boolean;
  locationDraft?: ScenarioCharacterLocationDraft;
  onCheckpoint?: (draft: ScenarioCharacterLocationDraft) => void;
  characterPlanningVersion?: unknown;
}) {
  const coordinated = params.characterPlanningVersion === COORDINATED_CHARACTER_PLANNING;
  const draftVersion = coordinated ? 2 : 1;
  const normalizePlan = (raw: any, character: any) => {
    const plan = normalizeCharacterWorldLocationPlan(raw, character, params.locations);
    return coordinated ? assertCandidatePlan(raw, plan, params.locations) : plan;
  };
  const checkpoints = new Map<string, ScenarioCharacterLocationDraft["characters"][number]>();
  // Bind compact indices to the full current world, including changes outside
  // prompt truncation. Never include settings or credentials in saved drafts.
  const worldInputHash = createHash("sha256").update(JSON.stringify({
    title: String(params.title || ""), description: String(params.description || ""),
    worldSetting: String(params.worldSetting || ""), planText: String(params.planText || ""),
    creatorWish: String(params.creatorWish || ""),
    worldSourceMode: String(params.worldSourceMode || "unspecified"), worldSourceName: String(params.worldSourceName || ""),
    worldSpaceStructure: String(params.worldSpaceStructure || ""),
    worldCharacterStructure: String(params.worldCharacterStructure || ""),
    regions: params.regions, locations: params.locations,
    mapSpaces: params.mapSpaces || [], mapPortals: params.mapPortals || [],
    revisionInstruction: String(params.revisionInstruction || ""), allowWebSearch: params.allowWebSearch !== false,
  })).digest("hex");
  const settled = await Promise.allSettled(
    params.roster.map(async (character, index) => {
      const absoluteIndex = index;
      const characterId = cleanText(character?.id, 80);
      const name = cleanText(character?.name, 80) || String(absoluteIndex + 1);
      const basePrompt = buildCharacterWorldLocationPlanPrompt({
        ...params,
        character,
      });
      const label = `character world location plan ${name} (${absoluteIndex + 1}/${params.roster.length})`;
      const inputHash = createHash("sha256").update(JSON.stringify([
        worldInputHash, character, applyRuntimePromptPatches(params.settings, basePrompt, {
          target: "text", promptId: "character-world-location-plan", label,
        }),
      ])).digest("hex");
      const cached = params.locationDraft?.version === draftVersion && Array.isArray(params.locationDraft.characters)
        ? params.locationDraft.characters.find(entry => entry?.characterId === characterId && entry.inputHash === inputHash)
        : undefined;
      if (cached) {
        try {
          const checked = normalizePlan(cached.plan, character);
          if (JSON.stringify(checked) === JSON.stringify(cached.plan)) {
            checkpoints.set(characterId, { characterId, inputHash, plan: checked });
            return checked;
          }
        } catch {
          // Recompute only this invalid/stale individual plan below.
        }
      }
      const request = (prompt: string, suffix = "") =>
        generateScenarioJsonObject(
          prompt,
          params.settings,
          label + suffix,
          {
            retries: 0,
            timeoutMs: 240000,
            maxCompletionTokens: 3000,
            reasoningEffort: "medium",
            promptId: "character-world-location-plan",
            streamOutput: true,
            webSearch: params.allowWebSearch !== false,
            ...(coordinated ? { activityTimeoutMs: 180000, retryDelayMs: 0 } : {}),
          },
        );
      let plan: CharacterWorldLocationPlan;
      let rawPlan: any;
      try {
        rawPlan = await request(basePrompt);
        plan = normalizePlan(rawPlan, character);
      } catch (error) {
        if (coordinated && isTransientCreatorConnectionError(error)) throw error;
        const reason = error instanceof Error ? error.message : String(error);
        if (coordinated && process.env.NODE_ENV !== "production") {
          console.warn("[character-candidate-validation]", {
            label, reason, raw: JSON.stringify(rawPlan)?.slice(0, 10000),
          });
        }
        plan = normalizePlan(
          await request(
            basePrompt +
              "\n\n上一版没有通过程序验收：" +
              reason +
              (coordinated && rawPlan ? "\n上一版完整候选：" + JSON.stringify(rawPlan)
                + "\n只修正上述具体问题，其他有效场景序号、人物关系和活动依据保留，不重写整个人的日常活动。无不可替代依据的作息应移除，不可反过来把f改成a；确有固定职责时才修正其引用。" : "") +
              "\n请重新输出完整 p、s、n。p 必须包含 3 到 12 个不同的表内场景序号（从1开始），s 也使用相同序号；不要拼接地点ID，不要输出人物分类或区域限制。",
            " repair",
          ),
          character,
        );
      }
      checkpoints.set(characterId, { characterId, inputHash, plan });
      return plan;
    }),
  );
  params.onCheckpoint?.({
    version: draftVersion,
    characters: params.roster.flatMap(character => {
      const entry = checkpoints.get(cleanText(character?.id, 80));
      return entry ? [entry] : [];
    }),
  });
  const failures = settled.flatMap((result, index) =>
    result.status === "rejected"
      ? [
          (cleanText(params.roster[index]?.name, 80) ||
            "第 " + (index + 1) + " 个人物") +
            "：" +
            (result.reason instanceof Error
              ? result.reason.message
              : String(result.reason)),
        ]
      : [],
  );
  if (failures.length > 0) {
    throw new Error("逐人物地点选择失败：" + failures.join("；"));
  }
  return settled.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  );
}


export async function generateCharacterWorldLocationPlansBatch(params: {
  title: unknown;
  description: unknown;
  worldSetting: unknown;
  planText: unknown;
  creatorWish?: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  worldSpaceStructure?: unknown;
  worldCharacterStructure?: unknown;
  regions: any[];
  locations: any[];
  roster: any[];
  revisionInstruction?: unknown;
  settings: any;
  allowWebSearch?: boolean;
}) {
  const raw = await generateScenarioJsonObject(
    buildCharacterWorldLocationPlanBatchPrompt(params),
    params.settings,
    "character world location plan batch (" + params.roster.length + " people)",
    {
      retries: 0,
      timeoutMs: 420000,
      maxCompletionTokens: 12000,
      reasoningEffort: "medium",
      promptId: "character-world-location-plan-batch-diagnostic",
      streamOutput: true,
      webSearch: params.allowWebSearch !== false,
    },
  );
  return normalizeCharacterWorldLocationPlanBatch(
    raw,
    params.roster,
    params.locations,
  );
}


export function normalizeCharacterWorldLocationPlanRegionCapacities(
  characterPlans: CharacterWorldLocationPlan[],
  regions: any[],
  locations: any[],
) {
  const regionIdByLocationId = new Map(
    locations.map(
      (location) =>
        [
          cleanText(location?.id, 80),
          cleanText(location?.regionId, 80),
        ] as const,
    ),
  );
  const locationCountByRegionId = new Map<string, number>();
  locations.forEach((location) => {
    const regionId = cleanText(location?.regionId, 80);
    if (!regionId) return;
    locationCountByRegionId.set(
      regionId,
      (locationCountByRegionId.get(regionId) || 0) + 1,
    );
  });
  const normalized = characterPlans.map((plan) => ({
    ...plan,
    assignments: plan.assignments.map((assignment) => ({ ...assignment })),
    coreSchedule: [...plan.coreSchedule],
    notes: [...plan.notes],
  }));
  const overflows = regions.flatMap((region) => {
    const regionId = cleanText(region?.id, 80);
    const capacity = (locationCountByRegionId.get(regionId) || 0) * 4;
    const assignmentCount = normalized.reduce(
      (total, plan) =>
        total +
        plan.assignments.filter(
          (assignment) =>
            regionIdByLocationId.get(assignment.locationId) === regionId,
        ).length,
      0,
    );
    return assignmentCount > capacity
      ? [
          {
            regionId,
            assignmentCount,
            capacity,
            overflow: assignmentCount - capacity,
          },
        ]
      : [];
  });

  if (overflows.length > 0) {
    throw new Error(
      "人物选点超过区域容量：" +
        overflows
          .map(
            (item) =>
              item.regionId +
              " 有 " +
              item.assignmentCount +
              " 个名额、容量 " +
              item.capacity +
              "，需要迁出 " +
              item.overflow +
              " 个非核心名额",
          )
          .join("；"),
    );
  }

  return normalized;
}


export function applyCharacterCapacityRelocations(
  raw: any,
  characterPlans: CharacterWorldLocationPlan[],
  regions: any[],
  locations: any[],
) {
  const snapshot = getCharacterWorldLocationCapacitySnapshot(
    characterPlans,
    regions,
    locations,
  );
  const overflowByRegionId = new Map(
    snapshot.stats
      .filter((stat) => stat.remaining < 0)
      .map((stat) => [stat.regionId, -stat.remaining]),
  );
  const next = characterPlans.map((plan) => ({
    ...plan,
    assignments: plan.assignments.map((assignment) => ({ ...assignment })),
    coreSchedule: [...plan.coreSchedule],
    notes: [...plan.notes],
  }));
  const rows = Array.isArray(raw?.m) ? raw.m : [];
  if (rows.length === 0) throw new Error("容量修正没有返回任何迁移动作");
  const requiredMoveCount = Array.from(overflowByRegionId.values()).reduce(
    (sum, count) => sum + count,
    0,
  );
  if (rows.length !== requiredMoveCount) {
    throw new Error(
      "容量修正必须恰好移动 " +
        requiredMoveCount +
        " 个名额，实际返回 " +
        rows.length +
        " 个",
    );
  }
  const seenSources = new Set<string>();
  rows.forEach((row: any, index: number) => {
    if (!Array.isArray(row) || row.length !== 4) {
      throw new Error(
        "容量修正第 " +
          (index + 1) +
          " 项必须恰好包含人物、原场景、目标场景和新权重",
      );
    }
    const characterIndex = Number(row[0]);
    const fromIndex = Number(row[1]);
    const toIndex = Number(row[2]);
    const weight = Math.round(Number(row[3]));
    if (!Number.isInteger(characterIndex) || !next[characterIndex]) {
      throw new Error(
        "容量修正第 " + (index + 1) + " 项引用了不存在的人物序号",
      );
    }
    if (
      !Number.isInteger(fromIndex) ||
      !locations[fromIndex] ||
      !Number.isInteger(toIndex) ||
      !locations[toIndex]
    ) {
      throw new Error(
        "容量修正第 " + (index + 1) + " 项引用了不存在的场景序号",
      );
    }
    if (!Number.isFinite(weight) || weight < 1 || weight > 100) {
      throw new Error(
        "容量修正第 " + (index + 1) + " 项的新权重必须是 1 到 100",
      );
    }
    const fromLocationId = cleanText(locations[fromIndex]?.id, 80);
    const toLocationId = cleanText(locations[toIndex]?.id, 80);
    const fromRegionId = cleanText(locations[fromIndex]?.regionId, 80);
    const toRegionId = cleanText(locations[toIndex]?.regionId, 80);
    if (!overflowByRegionId.has(fromRegionId)) {
      throw new Error("容量修正只能从真实溢出的区域迁出名额：" + fromRegionId);
    }
    if (!toRegionId || toRegionId === fromRegionId) {
      throw new Error("容量修正必须把名额迁往另一个有容量的区域");
    }
    const sourceKey = characterIndex + "\u0000" + fromLocationId;
    if (seenSources.has(sourceKey))
      throw new Error("容量修正重复移动了同一个人物名额");
    seenSources.add(sourceKey);
    const plan = next[characterIndex];
    const assignment = plan.assignments.find(
      (entry) => entry.locationId === fromLocationId,
    );
    if (!assignment || assignment.anchor) {
      throw new Error(
        "容量修正尝试移动不存在或已经锁定的核心名额：" + fromLocationId,
      );
    }
    if (plan.assignments.some((entry) => entry.locationId === toLocationId)) {
      throw new Error(
        `容量修正第 ${index + 1} 项让人物 ${plan.characterId} 在目标场景重复出现：${toLocationId}；该人物已选场景为 ` +
        plan.assignments.map((entry) => entry.locationId).join("、"),
      );
    }
    assignment.locationId = toLocationId;
    assignment.weight = weight;
  });
  return normalizeCharacterWorldLocationPlanRegionCapacities(
    next,
    regions,
    locations,
  );
}


export async function repairCharacterWorldLocationPlanRegionCapacities(params: {
  title: unknown;
  worldSetting: unknown;
  planText: unknown;
  creatorWish?: unknown;
  regions: any[];
  locations: any[];
  roster: any[];
  characterPlans: CharacterWorldLocationPlan[];
  settings: any;
  allowWebSearch?: boolean;
}) {
  const validRegionIds = new Set(
    params.regions.map(region => cleanText(region?.id, 80)).filter(Boolean),
  );
  const locationCount = new Set(params.locations
    .filter(location => validRegionIds.has(cleanText(location?.regionId, 80)))
    .map(location => cleanText(location?.id, 80)).filter(Boolean)).size;
  const assignmentCount = params.characterPlans.reduce(
    (sum, plan) => sum + plan.assignments.length, 0,
  );
  const totalCapacity = locationCount * 4;
  if (assignmentCount > totalCapacity) {
    throw Object.assign(new Error(
      `人物活动计划共有 ${assignmentCount} 个名额，有效区域内 ${locationCount} 个场景最多容纳 ${totalCapacity} 个，超出 ${assignmentCount - totalCapacity} 个；仅迁移地点无法解决。` +
      "请增加有意义的场景，或显式调整人物活动计划。本轮未调用容量修正模型，人物核心地点、普通名额、权重、次数和作息均未改动。",
    ), { code: "CHARACTER_TOTAL_CAPACITY_EXCEEDED" });
  }
  try {
    return normalizeCharacterWorldLocationPlanRegionCapacities(
      params.characterPlans,
      params.regions,
      params.locations,
    );
  } catch (capacityError) {
    const basePrompt = buildCharacterCapacityRelocationPrompt(params);
    let previousRaw: any = null;
    let previousError =
      capacityError instanceof Error
        ? capacityError.message
        : String(capacityError);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const prompt =
        attempt === 0
          ? basePrompt
          : [
              basePrompt,
              "上一版没有通过程序验收：" + previousError,
              "请返回完整 m、n，只修正这些错误；仍然不得删除人物名额或移动核心地点。",
              "上一版输出：" + JSON.stringify(previousRaw),
            ].join("\n\n");
      previousRaw = await generateScenarioJsonObject(
        prompt,
        params.settings,
        "character location capacity relocation" + (attempt ? " repair" : ""),
        {
          retries: 0,
          timeoutMs: 240000,
          maxCompletionTokens: 2600,
          reasoningEffort: "medium",
          promptId: "character-location-capacity-relocation",
          streamOutput: true,
          webSearch: params.allowWebSearch !== false,
        },
      );
      try {
        return applyCharacterCapacityRelocations(
          previousRaw,
          params.characterPlans,
          params.regions,
          params.locations,
        );
      } catch (error) {
        previousError = error instanceof Error ? error.message : String(error);
      }
    }
    throw new Error("人物地点容量修正失败：" + previousError);
  }
}


export function normalizeRegionCharacterConsolidation(
  raw: any,
  region: any,
  locations: any[],
  roster: any[],
  characterPlans: CharacterWorldLocationPlan[],
): RegionCharacterConsolidation {
  const input = buildRegionCharacterConsolidationInput({
    region,
    locations,
    roster,
    characterPlans,
  });
  const allowedLocationIds = new Set(
    input.regionLocations.map((location) => cleanText(location?.id, 80)),
  );
  const slotById = new Map(
    input.flexibleSlots.map((slot) => [slot.slotId, slot]),
  );
  const source = Array.isArray(raw?.m)
    ? raw.m
    : Array.isArray(raw?.moves)
      ? raw.moves
      : [];
  const issues: string[] = [];
  if (source.length !== input.flexibleSlots.length) {
    issues.push(
      "应返回 " +
        input.flexibleSlots.length +
        " 个可移动名额，实际返回 " +
        source.length +
        " 个",
    );
  }

  const assignmentsByLocation = new Map<
    string,
    Array<{ characterId: string; weight: number; sourceLabel: string }>
  >();
  const locationIdsByCharacter = new Map<string, Set<string>>();
  const addAssignment = (
    characterId: string,
    locationId: string,
    weight: number,
    sourceLabel: string,
  ) => {
    const characterLocations =
      locationIdsByCharacter.get(characterId) || new Set<string>();
    if (characterLocations.has(locationId)) {
      issues.push(
        "人物 " +
          characterId +
          " 在场景 " +
          locationId +
          " 出现重复（" +
          sourceLabel +
          "）",
      );
    } else {
      characterLocations.add(locationId);
      locationIdsByCharacter.set(characterId, characterLocations);
    }
    const locationAssignments = assignmentsByLocation.get(locationId) || [];
    assignmentsByLocation.set(locationId, [
      ...locationAssignments,
      { characterId, weight, sourceLabel },
    ]);
  };
  input.anchorAssignments.forEach((assignment) =>
    addAssignment(
      assignment.characterId,
      assignment.locationId,
      assignment.weight,
      "anchor",
    ),
  );
  const seenSlotIds = new Set<string>();
  source.forEach((entry: any, index: number) => {
    const slotId = cleanText(
      Array.isArray(entry) ? entry[0] : entry?.slotId || entry?.id,
      80,
    );
    const locationId = cleanText(
      Array.isArray(entry)
        ? entry[1]
        : entry?.targetLocationId || entry?.locationId,
      80,
    );
    const rawWeight = Array.isArray(entry)
      ? entry[2]
      : (entry?.newWeight ?? entry?.weight);
    const weight = Math.round(Number(rawWeight));
    const slot = slotById.get(slotId);
    if (!slot) {
      issues.push(
        "第 " + (index + 1) + " 项引用了不存在的 slotId：" + (slotId || "空"),
      );
      return;
    }
    if (seenSlotIds.has(slotId)) {
      issues.push("重复返回 slotId：" + slotId);
      return;
    }
    seenSlotIds.add(slotId);
    if (!allowedLocationIds.has(locationId)) {
      issues.push(
        "slotId " +
          slotId +
          " 引用了当前区域外或不存在的场景：" +
          (locationId || "空"),
      );
      return;
    }
    if (!Number.isFinite(weight) || weight < 1 || weight > 100) {
      issues.push("slotId " + slotId + " 的新权重必须是 1 到 100");
    }
    if (locationId === slot.originalLocationId && weight !== slot.weight) {
      issues.push(
        "slotId " + slotId + " 没有移动时必须保持原权重 " + slot.weight,
      );
    }
    addAssignment(
      slot.characterId,
      locationId,
      Number.isFinite(weight) && weight >= 1 && weight <= 100
        ? weight
        : slot.weight,
      slotId,
    );
  });
  const missingSlotIds = input.flexibleSlots
    .map((slot) => slot.slotId)
    .filter((slotId) => !seenSlotIds.has(slotId));
  if (missingSlotIds.length > 0) {
    issues.push("遗漏可移动名额：" + missingSlotIds.join("、"));
  }

  assignmentsByLocation.forEach((assignments, locationId) => {
    if (assignments.length <= 4) return;
    const anchorCount = assignments.filter(
      (assignment) => assignment.sourceLabel === "anchor",
    ).length;
    const flexibleCount = assignments.length - anchorCount;
    issues.push(
      "场景 " +
        locationId +
        " 组合后有 " +
        assignments.length +
        " 人（核心 " +
        anchorCount +
        "、普通 " +
        flexibleCount +
        "），最多 4 人；至少移走 " +
        (assignments.length - 4) +
        " 个普通名额",
    );
  });
  if (issues.length > 0) {
    throw new Error(
      "区域 " +
        input.regionId +
        " 验收发现 " +
        issues.length +
        " 个问题：" +
        issues.join("；"),
    );
  }

  const groups = input.regionLocations.flatMap((location) => {
    const locationId = cleanText(location?.id, 80);
    const characters = assignmentsByLocation.get(locationId) || [];
    return characters.length > 0 ? [{ locationId, characters }] : [];
  });
  if (input.characters.length > 0 && groups.length === 0) {
    throw new Error("区域整理没有返回任何人物场景");
  }
  return {
    regionId: input.regionId,
    groups,
    notes: normalizeCreativeNotes(raw?.n ?? raw?.notes).slice(0, 2),
  };
}


export function assertCharacterCoreLocationCapacity(params: {
  regions: any[];
  locations: any[];
  roster: any[];
  characterPlans: CharacterWorldLocationPlan[];
}) {
  const coreCapacityConflicts: string[] = [];
  const activeRegions = params.regions.filter((region) => {
    const input = buildRegionCharacterConsolidationInput({
      region,
      locations: params.locations,
      roster: params.roster,
      characterPlans: params.characterPlans,
    });
    input.sceneCapacities
      .filter((capacity) => capacity.lockedCount > 4)
      .forEach((capacity) => {
        const location = input.regionLocations.find(
          (entry) => cleanText(entry?.id, 80) === capacity.locationId,
        );
        const characters = input.characters
          .filter((character) => capacity.lockedCharacterIds.includes(character.id))
          .map((character) => `${character.name || character.id} (${character.id})`);
        coreCapacityConflicts.push(
          `区域 ${cleanText(region?.name, 100) || input.regionId} (${input.regionId}) / ` +
          `场景 ${cleanText(location?.name, 100) || capacity.locationId} (${capacity.locationId})：` +
          `${capacity.lockedCount} 名锁定核心人物：${characters.join("、")}`,
        );
      });
    return input.characters.length > 0;
  });
  if (coreCapacityConflicts.length > 0) {
    throw Object.assign(new Error(
      "区域人物整理无法开始：" + coreCapacityConflicts.join("；") +
      "。同场锁定核心最多 4 人，请先修改核心地点安排；普通名额搬迁无法解决，直接继续会重复失败。程序不会自动降核心或删除人物。",
    ), { code: "CHARACTER_CORE_CAPACITY_CONFLICT" });
  }
  return activeRegions;
}


export async function consolidateCharacterLocationPlansByRegion(params: {
  title: unknown;
  worldSetting: unknown;
  planText: unknown;
  creatorWish?: unknown;
  regions: any[];
  locations: any[];
  roster: any[];
  characterPlans: CharacterWorldLocationPlan[];
  revisionInstruction?: unknown;
  settings: any;
  allowWebSearch?: boolean;
}) {
  const activeRegions = assertCharacterCoreLocationCapacity(params);
  const settled = await Promise.allSettled(
    activeRegions.map(async (region, index) => {
      const absoluteIndex = index;
      const regionName =
        cleanText(region?.name, 100) || String(absoluteIndex + 1);
      const basePrompt = buildRegionCharacterConsolidationPrompt({
        ...params,
        region,
      });
      const request = (prompt: string, suffix = "") =>
        generateScenarioJsonObject(
          prompt,
          params.settings,
          "region character consolidation " +
            regionName +
            " (" +
            (absoluteIndex + 1) +
            "/" +
            activeRegions.length +
            ")" +
            suffix,
          {
            retries: 0,
            timeoutMs: 240000,
            maxCompletionTokens: 5000,
            reasoningEffort: "medium",
            promptId: "region-character-consolidation",
            streamOutput: true,
            webSearch: params.allowWebSearch !== false,
          },
        );
      let previousRaw: any = null;
      let previousError = "";
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const prompt =
          attempt === 0
            ? basePrompt
            : [
                basePrompt,
                "上一版没有通过程序验收。下面已经一次列出这一版能够发现的全部问题，请逐项修正：" +
                  previousError,
                "请重新输出当前区域完整的 m、n，不要返回局部补丁。每个 slotId 恰好一次；不得新增、删除或复制名额。",
                "重新核对场景容量表：每个场景收到的 flexible slot 数不得超过 remainingFlexibleCapacity；为 0 的场景不得收到 slot。",
                "上一版输出：" + JSON.stringify(previousRaw),
              ].join("\n\n");
        try {
          previousRaw = await request(prompt, attempt ? " repair" : "");
          return normalizeRegionCharacterConsolidation(
            previousRaw,
            region,
            params.locations,
            params.roster,
            params.characterPlans,
          );
        } catch (error) {
          previousError =
            error instanceof Error ? error.message : String(error);
        }
      }
      throw new Error(previousError || "区域模型没有返回可用结果");
    }),
  );
  const failures = settled.flatMap((result, index) =>
    result.status === "rejected"
      ? [
          (cleanText(activeRegions[index]?.name, 100) ||
            "第 " + (index + 1) + " 个区域") +
            "：" +
            (result.reason instanceof Error
              ? result.reason.message
              : String(result.reason)),
        ]
      : [],
  );
  if (failures.length > 0) {
    throw new Error("区域人物整理失败：" + failures.join("；"));
  }
  return settled.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  );
}


export async function generateCharacterLocationPlanGlobally(params: {
  title: unknown;
  description: unknown;
  worldSetting: unknown;
  planText: unknown;
  creatorWish?: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  worldSpaceStructure?: unknown;
  worldCharacterStructure?: unknown;
  regions: any[];
  locations: any[];
  mapSpaces?: any[];
  mapPortals?: any[];
  roster: any[];
  characterProfiles?: any[];
  revisionInstruction?: unknown;
  settings: any;
  allowWebSearch?: boolean;
  locationDraft?: ScenarioCharacterLocationDraft;
  onCheckpoint?: (draft: ScenarioCharacterLocationDraft) => void;
  characterPlanningVersion?: unknown;
  signal?: AbortSignal;
  traceProviderRequests?: boolean;
}) {
  if (params.characterPlanningVersion === PERSON_ROSTER_CHARACTER_PLANNING) {
    const input = { ...params, characterProfiles: params.characterProfiles || [] };
    const basePrompt = buildUnlimitedPersonRosterPrompt(input);
    const startedAt = Date.now();
    const schema = buildUnlimitedPersonRosterSchema(input);
    const diagnostic: Record<string, unknown> = { prompt: basePrompt, semanticAttempts: 0, responseFormat: "json_schema", schema };
    try {
      let lastReason = "";
      let lastRaw: unknown;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        diagnostic.semanticAttempts = attempt + 1;
        const prompt = attempt === 0
          ? basePrompt
          : [
              basePrompt,
              `上一次返回未通过格式校验：${lastReason}`,
              `请重新输出完整 JSON：people 必须是对象，且每个人物 id 对应的值必须是包含 3 至 12 个不同场景 id 的字符串数组（例如 ["${input.locations.slice(0, 3).map(l => l.id).join('","')}"]），绝不能返回单个字符串或少于 3 个地点。`,
              lastRaw !== undefined ? `上一次不合格返回：${JSON.stringify(lastRaw).slice(0, 4000)}` : "",
            ].filter(Boolean).join("\n\n");
        const audit = await generateScenarioJsonObjectWithAudit(
          prompt,
          params.settings,
          attempt === 0 ? "character person-first unlimited roster" : "character person-first unlimited roster retry",
          {
            retries: 0, transportAttempts: 3, timeoutMs: 360000, maxCompletionTokens: Math.min(24000, Math.max(6000, params.roster.length * 160)),
            reasoningEffort: "medium", promptId: "character-person-roster-v5",
            signal: params.signal, streamOutput: true, webSearch: false, jsonSchema: schema,
          },
        );
        Object.assign(diagnostic, { prompt: audit.prompt, raw: audit.parsed, rawText: audit.rawText, model: audit.model });
        try {
          const allocation = normalizeUnlimitedPersonRoster(audit.parsed, input);
          const result = normalizeCharacterLocationPlanResult(allocation, params.regions, params.locations, params.roster, [], Infinity);
          return {
            ...result, characterPlanningVersion: PERSON_ROSTER_CHARACTER_PLANNING,
            selectedLocationIds: allocation.sceneGroups.map(group => group.locationId),
            coveragePercent: Math.round(allocation.sceneGroups.length / params.locations.length * 100),
            allocationAudit: { profileIds: input.characterProfiles.map(profile => profile.id), attempts: attempt + 1, coverage: allocation.coverage },
          };
        } catch (validationError: any) {
          lastReason = validationError instanceof Error ? validationError.message : String(validationError);
          lastRaw = audit.parsed;
          if (attempt >= 1) throw validationError;
        }
      }
      throw new Error(lastReason || "角色去处规划未返回有效结果。");
    } catch (error: any) {
      Object.assign(diagnostic, { error: error?.message || String(error), ...(typeof error?.rawText === "string" ? { rawText: error.rawText } : {}) });
      throw error;
    } finally {
      if (process.env.NODE_ENV !== "production") {
        try {
          const directory = path.join(process.cwd(), "output", "diagnostics");
          await fs.mkdir(directory, { recursive: true });
          await fs.writeFile(path.join(directory, `creator-person-roster-${startedAt}.json`),
            JSON.stringify({ ...diagnostic, elapsedMs: Date.now() - startedAt }, null, 2));
        } catch (error) { console.warn("Could not save person roster diagnostic", error); }
      }
    }
  }
  if (isProfileFirstPlanning(params.characterPlanningVersion)) {
    const diagnosticStartedAt = Date.now();
    const programAllocation = params.characterPlanningVersion === PROGRAM_CHARACTER_PLANNING;
    const planned = await (programAllocation ? runProgramAllocation : runProfileAllocation)(
      { ...params, characterProfiles: params.characterProfiles || [] },
      (prompt, attempt) => generateScenarioJsonObject(
        prompt, params.settings, `${programAllocation ? "character global candidates program allocation" : "character profile-first global allocation"}${attempt ? ` feedback ${attempt}` : ""}`, {
          retries: 0, transportAttempts: 3, timeoutMs: 360000,
          maxCompletionTokens: Math.min(32000, Math.max(8000, params.roster.length * (programAllocation ? 550 : 450))),
          reasoningEffort: "medium", promptId: "character-global-first-allocation",
          signal: params.signal,
          streamOutput: true, webSearch: false,
        },
      ),
      params.traceProviderRequests && process.env.NODE_ENV !== "production"
        ? async (entry, attempt) => {
            const directory = path.join(process.cwd(), "output", "diagnostics");
            await fs.mkdir(directory, { recursive: true });
            await fs.writeFile(path.join(directory, `creator-${programAllocation ? "program" : "profile"}-allocation-${diagnosticStartedAt}-${attempt}.json`),
              JSON.stringify({ startedAt: diagnosticStartedAt, elapsedMs: Date.now() - diagnosticStartedAt, attempt, ...entry }, null, 2));
          }
        : undefined,
    );
    const allocationParams = { ...params, characterPlans: planned.plans };
    const allocation = normalizeCharacterAllocation({
      p: params.roster.map((person, index) => [
        `p${index + 1}:${person.name}`,
        planned.plans.find(plan => plan.characterId === person.id)!.assignments.map(choice => {
          const sceneIndex = params.locations.findIndex(place => place.id === choice.locationId);
          return `s${sceneIndex + 1}:${params.locations[sceneIndex].name}`;
        }),
      ]),
    }, allocationParams);
    const result = normalizeCharacterLocationPlanResult(allocation, params.regions, params.locations, params.roster);
    return {
      ...result, selectedLocationIds: allocation.sceneGroups.map(group => group.locationId),
      coveragePercent: Math.round(allocation.sceneGroups.length / params.locations.length * 100),
      characterWorldPlans: planned.plans, regionalConsolidationPlans: [],
      characterPlanningVersion: params.characterPlanningVersion,
      presenceRulesByCharacterId: planned.presenceRules,
      allocationAudit: { profileIds: params.characterProfiles!.map(profile => profile.id), attempts: planned.attempts },
    };
  }
  const individualPlans = await generateCharacterWorldLocationPlans(params);
  if (params.characterPlanningVersion === COORDINATED_CHARACTER_PLANNING) {
    const allocationParams = { ...params, characterPlans: individualPlans };
    const prompt = buildCharacterAllocationPrompt(allocationParams);
    const raw = await generateScenarioJsonObject(prompt, params.settings, "character global first allocation", {
      retries: 0, transportAttempts: 3, timeoutMs: 240000, maxCompletionTokens: 10000,
      reasoningEffort: "high", promptId: "character-global-first-allocation",
      streamOutput: true, webSearch: false,
    });
    let allocation: ReturnType<typeof normalizeCharacterAllocation>;
    try {
      allocation = normalizeCharacterAllocation(raw, allocationParams);
    } catch (error) {
      if (process.env.NODE_ENV !== "production") {
        console.warn("[character-allocation-validation]", JSON.stringify({
          error: error instanceof Error ? error.message : String(error), raw,
        }));
      }
      throw error;
    }
    const result = normalizeCharacterLocationPlanResult(allocation, params.regions, params.locations, params.roster);
    return {
      ...result,
      selectedLocationIds: allocation.sceneGroups.map(group => group.locationId),
      coveragePercent: Math.round(allocation.sceneGroups.length / params.locations.length * 100),
      characterWorldPlans: individualPlans,
      regionalConsolidationPlans: [],
      characterPlanningVersion: COORDINATED_CHARACTER_PLANNING,
    };
  }
  // Moving flexible slots cannot repair an overbooked locked scene.
  assertCharacterCoreLocationCapacity({ ...params, characterPlans: individualPlans });
  const characterPlans = await repairCharacterWorldLocationPlanRegionCapacities(
    {
      ...params,
      characterPlans: individualPlans,
    },
  );
  const regionalPlans = await consolidateCharacterLocationPlansByRegion({
    ...params,
    characterPlans,
  });
  const sceneGroups = regionalPlans.flatMap((plan) => plan.groups);
  const result = normalizeCharacterLocationPlanResult(
    {
      sceneGroups,
      characterPlans: characterPlans.map((plan) => ({
        characterId: plan.characterId,
        coreSchedule: plan.coreSchedule,
      })),
      notes: [
        ...characterPlans.flatMap((plan) => plan.notes),
        ...regionalPlans.flatMap((plan) => plan.notes),
      ].slice(0, 3),
    },
    params.regions,
    params.locations,
    params.roster,
  );
  const selectedLocationIds = sceneGroups.map((group) => group.locationId);
  return {
    ...result,
    selectedLocationIds,
    coveragePercent:
      params.locations.length > 0
        ? Math.round(
            (selectedLocationIds.length / params.locations.length) * 100,
          )
        : 0,
    characterWorldPlans: characterPlans,
    regionalConsolidationPlans: regionalPlans,
  };
}


export async function generateCharacterDossierPayload(params: {
  request: unknown;
  revision?: unknown;
  currentProfile?: any;
  activeScenario?: any;
  settings?: any;
  previewOnly?: boolean;
  promptOnly?: boolean;
  allowWebSearch?: boolean;
}) {
  const {
    request,
    revision,
    currentProfile,
    activeScenario,
    settings,
    previewOnly,
    promptOnly,
    allowWebSearch,
  } = params;
  const fallback = normalizeCharacterDossierDraft(
    currentProfile,
    request,
    currentProfile,
    activeScenario,
  );
  if (
    !cleanText(request, 2000) &&
    !cleanText(revision, 1600) &&
    !cleanText(currentProfile?.name, 80)
  ) {
    throw new Error("请先写下你希望创建的人物。");
  }
  const dossierSearch = creatorPlanningSearchPolicy(
    [cleanText(request, 2000), cleanText(revision, 1600)].join("\n"),
    allowWebSearch !== false && activeScenario?.creativeBrief?.allowWebSearch !== false,
  ) !== "off";
  const prompt = buildCharacterDossierPrompt({
    request,
    revision,
    currentProfile,
    scenario: activeScenario,
  });
  if (promptOnly === true && process.env.NODE_ENV !== "production") {
    const patchedPrompt = applyRuntimePromptPatches(settings, prompt, {
      target: "text",
      promptId: "character-dossier",
      label: "character dossier generation",
      rulebookInsertBefore: "只返回 JSON：",
    });
    return {
      profile: fallback,
      fallback: true,
      audit: {
        prompt: patchedPrompt,
        rawText: "",
        normalized: fallback,
        model: settings?.textModel || "not-called",
        provider: "not-called",
        status: "prompt-only",
      },
    };
  }
  if (!hasUsableScenarioTextModel(settings)) {
    return {
      profile: fallback,
      fallback: true,
      warning: "没有配置可用的文字模型，人物档案尚未生成。",
    };
  }
  const audit =
    previewOnly === true && process.env.NODE_ENV !== "production"
      ? await generateScenarioJsonObjectWithAudit(
          prompt,
          settings,
          "character dossier generation",
          {
            retries: 0,
            timeoutMs: 180000,
            maxCompletionTokens: 3600,
            reasoningEffort: "medium",
            promptId: "character-dossier",
            rulebookInsertBefore: "只返回 JSON：",
            streamOutput: true,
            webSearch: dossierSearch,
          },
        )
      : null;
  const generated = audit || await generateScenarioJsonObjectWithAudit(
    prompt,
    settings,
    "character dossier generation",
    {
      retries: 1,
      timeoutMs: 240000,
      ...(isProfileFirstPlanning(activeScenario?.creativeBrief?.characterPlanningVersion)
        ? { retries: 0, activityTimeoutMs: 180000, retryDelayMs: 0 } : {}),
      maxCompletionTokens: 3600,
      reasoningEffort: "medium",
      promptId: "character-dossier",
      rulebookInsertBefore: "只返回 JSON：",
      streamOutput: true,
      webSearch: dossierSearch,
    },
  );
  const parsed = generated.parsed;
  // The dossier's answer is design text; only a completed search with sources
  // may later be sorted into this character's facts.
  const dossierResearch = (generated as any).searchStatus === "completed" && (generated as any).sources?.length
    ? { text: String(generated.rawText || "").slice(0, 6000), sources: (generated as any).sources as Array<{ title: string; url: string }> }
    : undefined;
  const profile = normalizeCharacterDossierDraft(
    parsed,
    request,
    currentProfile,
    activeScenario,
  );
  return {
    profile,
    fallback: false,
    /** This dossier's own completed search, kept for knowledge extraction. */
    research: dossierResearch,
    ...(audit
      ? {
          audit: {
            prompt: audit.prompt,
            rawText: audit.rawText,
            normalized: profile,
            model: audit.model,
            provider: audit.provider,
            status: "success",
          },
        }
      : {}),
  };
}

export function registerGenerateCharacterDossierRoute(app: Express) {

  app.post("/api/generate-character-dossier", async (req, res) => {
    try {
      return res.json(await generateCharacterDossierPayload(req.body || {}));
    } catch (error: any) {
      console.error(
        "Character dossier generation failed:",
        error?.message || error,
      );
      if (
        req.body?.previewOnly === true &&
        process.env.NODE_ENV !== "production"
      ) {
        return res.status(500).json({
          error: error?.message || "Character dossier generation failed",
        });
      }
      const { request, currentProfile, activeScenario } = req.body || {};
      return res.json({
        profile: normalizeCharacterDossierDraft(
          currentProfile,
          request,
          currentProfile,
          activeScenario,
        ),
        fallback: true,
        warning: error?.message || "人物档案生成失败。",
      });
    }
  });
}

export function registerGenerateCharacterDossiersRoute(app: Express) {

  app.post("/api/generate-character-dossiers", async (req, res) => {
    const { requests, activeScenario, settings } = req.body || {};
    if (!Array.isArray(requests) || requests.length === 0) {
      return res.status(400).json({ error: "没有需要生成的人物档案。" });
    }
    if (requests.length > MAX_WORLD_CHARACTER_COUNT) {
      return res.status(400).json({
        error: `单次最多生成 ${MAX_WORLD_CHARACTER_COUNT} 份人物档案。`,
      });
    }
    const results = await Promise.all(
      requests.map(async (requestItem: any, index: number) => {
        try {
          return {
            index,
            ok: true,
            result: await generateCharacterDossierPayload({
              ...requestItem,
              allowWebSearch: req.body.allowWebSearch !== false && requestItem.allowWebSearch !== false,
              activeScenario,
              settings,
            }),
          };
        } catch (error) {
          return {
            index,
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          };
        }
      }),
    );

    // Sort each dossier's own completed search into that person's entries.
    // The dossier text is design output, so it is never extracted as fact.
    const researched = results.flatMap((row: any) => {
      const profile = row.ok && !row.result?.fallback ? row.result?.profile : undefined;
      const research = row.result?.research;
      const id = cleanText(requests[row.index]?.currentProfile?.id || profile?.id, 120);
      return profile && research?.text && id
        ? [{ id, name: cleanText(profile.name, 80), researchText: research.text, sources: research.sources }]
        : [];
    });
    // Extraction is grouped into small requests that run side by side.
    const groups: typeof researched[] = [];
    for (let offset = 0; offset < researched.length; offset += 8) groups.push(researched.slice(offset, offset + 8));
    const extracted = isCreatorResearchRequest() && hasUsableScenarioTextModel(settings)
      ? (await Promise.all(groups.map(group => extractCharacterKnowledge({
          characters: group,
          creatorWish: cleanText(activeScenario?.creativeBrief?.wish, 1800),
          generateJson: (prompt, label) => generateScenarioJsonObject(prompt, settings, label, {
            retries: 0, timeoutMs: 120000, transportAttempts: 2, maxCompletionTokens: 5000,
            reasoningEffort: "low", streamOutput: true, webSearch: false,
          }),
        }).catch(error => {
          console.warn("[creator-knowledge] character extraction failed:", error instanceof Error ? error.message : String(error));
          return [];
        })))).flat()
      : [];
    recordCreatorKnowledge(extracted);
    if (researched.length) console.log(`[creator-knowledge] character entries: ${extracted.length} from ${researched.length} researched dossiers`);
    // The per-dossier research text is only needed on the server.
    const publicResults = results.map((row: any) => row.result
      ? { ...row, result: { ...row.result, research: undefined } }
      : row);
    return res.json({ results: publicResults });
  });
}

export function registerGenerateCharacterRosterRoute(app: Express) {

  app.post("/api/generate-character-roster", async (req, res) => {
    const {
      title,
      description,
      worldSetting,
      planText,
      creatorWish,
      worldSourceMode,
      worldSourceName,
      worldSpaceStructure,
      worldCharacterStructure,
      regions,
      locations,
      characterCount,
      characterPlanningVersion,
      characterCountManual,
      currentRoster,
      currentProfiles,
      revisionInstruction,
      allowWebSearch,
      diagnosticStage,
      rosterDraft,
      settings,
    } = req.body || {};
    const normalizedRegions = Array.isArray(regions) ? regions : [];
    if (normalizedRegions.length === 0) {
      return res.status(400).json({ error: "请先完成区域规划。" });
    }
    if (!hasUsableScenarioTextModel(settings)) {
      return res.status(400).json({
        error: "当前没有配置可用的文字模型。请先在设置中检查文字模型。",
      });
    }
    let checkpoint: ScenarioCharacterRosterDraft = { version: 1, regions: [] };
    try {
      const rosterRequest = (extraInstruction = "") =>
        generateCharacterRosterInBatches({
          title,
          description,
          worldSetting,
          planText,
          creatorWish,
          worldSourceMode,
          worldSourceName,
          worldSpaceStructure,
          worldCharacterStructure,
          regions: normalizedRegions,
          locations: Array.isArray(locations) ? locations : [],
          characterCount,
          characterPlanningVersion,
          characterCountManual: characterCountManual === true,
          currentRoster: Array.isArray(currentRoster) ? currentRoster : [],
          currentProfiles: Array.isArray(currentProfiles)
            ? currentProfiles
            : [],
          revisionInstruction: [revisionInstruction, extraInstruction]
            .filter(Boolean)
            .join("\n\n"),
          settings,
          rosterDraft,
          allowWebSearch: allowWebSearch !== false,
          onCheckpoint: draft => { checkpoint = draft; },
        });
      const parsed: any = await rosterRequest();
      /*
       * Keep the public endpoint and normalized result unchanged. Internally A
       * now uses regional batches followed by one world-level synthesis so a
       * large world does not have to fit in one all-at-once prompt.
       */
      let result = normalizeCharacterRosterResult(
        parsed,
        normalizedRegions,
        Array.isArray(currentProfiles) ? currentProfiles : [],
        characterCount,
        Array.isArray(currentRoster) ? currentRoster : [],
        Array.isArray(locations) ? locations : [],
      );
      if (isCoordinatedCharacterPlanning(characterPlanningVersion)) {
        const budget = creatorRosterBudget(
          normalizeWorldCharacterCount(characterCount, normalizedRegions.length),
          new Set((Array.isArray(locations) ? locations : []).map((location: any) => location.id)).size,
          characterCountManual === true,
          characterPlanningVersion === PERSON_ROSTER_CHARACTER_PLANNING,
        );
        if (result.roster.length < budget.min || result.roster.length > budget.max) {
          throw new Error(`统一名单超出本轮 ${budget.min}–${budget.max} 人范围，未自动裁剪或补人。`);
        }
        validateRegionalCharacterCoverage(result.regionalCharacterPlans, normalizedRegions);
        if (result.roster.some(entry => !cleanText(entry.role, 160))) throw new Error("名单中有人物缺少身份。");
        return res.json({ ...result, characterPlanningVersion, rosterBudget: budget });
      }
      const minimumCount = normalizeWorldCharacterCount(
        characterCount,
        normalizedRegions.length,
      );
      const freshRosterByName = new Map(
        result.roster.map((entry) => [
          cleanText(entry?.name, 80)
            .toLocaleLowerCase()
            .replace(/\s+/g, "")
            .replace(/[・•⋅]/g, "·"),
          entry,
        ]),
      );
      if (result.roster.length < minimumCount) {
        const missingCount = minimumCount - result.roster.length;
        let supplementalRaw: any;
        try {
          supplementalRaw = await generateScenarioJsonObject(
            buildCharacterRosterWorldNeedsPrompt({
              title,
              description,
              worldSetting,
              planText,
              creatorWish,
              worldSourceMode,
              worldSourceName,
              worldSpaceStructure,
              worldCharacterStructure,
              regions: normalizedRegions,
              locations: Array.isArray(locations) ? locations : [],
              characterCount,
              currentRoster: result.roster,
              currentProfiles: Array.isArray(currentProfiles)
                ? currentProfiles
                : [],
              revisionInstruction: [
                revisionInstruction,
                `当前 fresh 名单去重后只有 ${result.roster.length} 人，最低需要 ${minimumCount} 人。只补充至少 ${missingCount} 名尚未出现、确实属于当前世界的世界观人物候选；不要重复当前名单，不要安排地点、权重或作息。`,
              ]
                .filter(Boolean)
                .join("\n\n"),
            }),
            settings,
            "character roster world needs supplemental repair",
            {
              retries: 1,
              timeoutMs: 180000,
              maxCompletionTokens: 2600,
              reasoningEffort: "low",
              promptId: "character-roster-world-needs",
              streamOutput: true,
              webSearch: allowWebSearch !== false,
            },
          );
          const supplementalEntries = Array.isArray(
            supplementalRaw?.worldCharacterPlans,
          )
            ? supplementalRaw.worldCharacterPlans
            : [];
          const supplementalResult = normalizeCharacterRosterResult(
            {
              worldCharacterPlans: supplementalEntries,
              roster: supplementalEntries,
            },
            normalizedRegions,
            Array.isArray(currentProfiles) ? currentProfiles : [],
            characterCount,
            [],
            Array.isArray(locations) ? locations : [],
          );
          supplementalResult.roster.forEach((entry) => {
            const key = cleanText(entry?.name, 80)
              .toLocaleLowerCase()
              .replace(/\s+/g, "")
              .replace(/[・•⋅]/g, "·");
            if (key && !freshRosterByName.has(key))
              freshRosterByName.set(key, entry);
          });
          result = {
            ...result,
            roster: Array.from(freshRosterByName.values()),
          };
        } catch (error) {
          console.warn(
            "Character roster supplemental repair failed:",
            error instanceof Error ? error.message : String(error),
          );
        }
      }
      result = await auditCharacterRosterRequirementCoverage({
        title,
        description,
        worldSetting,
        planText,
        creatorWish,
        worldSourceMode,
        worldSourceName,
        revisionInstruction,
        regions: normalizedRegions,
        locations: Array.isArray(locations) ? locations : [],
        currentProfiles: Array.isArray(currentProfiles) ? currentProfiles : [],
        result,
        settings,
        allowWebSearch: allowWebSearch !== false,
      });
      console.info("[creator-character-roster:normalized]", {
        rawRosterCount: Array.isArray((parsed as any)?.roster)
          ? (parsed as any).roster.length
          : Array.isArray((parsed as any)?.characters)
            ? (parsed as any).characters.length
            : 0,
        normalizedRosterCount: result.roster.length,
        droppedDuplicateCount: Math.max(
          0,
          (Array.isArray((parsed as any)?.roster)
            ? (parsed as any).roster.length
            : Array.isArray((parsed as any)?.characters)
              ? (parsed as any).characters.length
              : 0) - result.roster.length,
        ),
      });
      validateRegionalCharacterCoverage(
        result.regionalCharacterPlans,
        normalizedRegions,
      );
      if (result.roster.length === 0)
        throw new Error("文字模型没有返回可用人物名单。");
      if (result.roster.length < minimumCount) {
        throw new Error(
          `文字模型只返回了 ${result.roster.length} 人，但创作者要求至少 ${minimumCount} 人。`,
        );
      }
      if (result.roster.some((entry) => !cleanText(entry.role, 160))) {
        throw new Error("文字模型返回的人物名单中有缺少身份的人物。");
      }
      res.json(result);
    } catch (error: any) {
      console.error(
        "Character roster generation failed:",
        error?.message || error,
      );
      res.status(502).json({
        error: `人物名单生成失败：${cleanText(error?.message, 500) || "文字模型没有返回可用结果。"}`,
        rosterDraft: checkpoint,
      });
    }
  });
}

export function registerGenerateCharacterLocationPlanRoute(app: Express) {

  app.post("/api/generate-character-location-plan", async (req, res) => {
    const {
      title,
      description,
      worldSetting,
      planText,
      creatorWish,
      worldSourceMode,
      worldSourceName,
      worldSpaceStructure,
      worldCharacterStructure,
      regions,
      locations,
      mapSpaces,
      mapPortals,
      roster,
      characterProfiles,
      locationDraft,
      characterPlanningVersion,
      revisionInstruction,
      allowWebSearch,
      diagnosticStage,
      settings,
    } = req.body || {};
    const normalizedRegions = Array.isArray(regions) ? regions : [];
    const normalizedLocations = Array.isArray(locations) ? locations : [];
    const normalizedRoster = Array.isArray(roster) ? roster : [];
    if (normalizedRegions.length === 0 || normalizedLocations.length === 0) {
      return res.status(400).json({ error: "请先完成区域与具体场景规划。" });
    }
    if (normalizedRoster.length === 0) {
      return res.status(400).json({ error: "请先确定人物名单。" });
    }
    if (!hasUsableScenarioTextModel(settings)) {
      return res.status(400).json({
        error: "当前没有配置可用的文字模型。请先在设置中检查文字模型。",
      });
    }
    let checkpoint: ScenarioCharacterLocationDraft = {
      version: characterPlanningVersion === COORDINATED_CHARACTER_PLANNING ? 2 : 1, characters: [],
    };
    const allocationController = new AbortController();
    const cancelAllocation = () => {
      if (!res.writableEnded) allocationController.abort(new Error("人物安排请求已取消。"));
    };
    if (isProfileFirstPlanning(characterPlanningVersion)) res.on("close", cancelAllocation);
    try {
      if (
        diagnosticStage === "character-world-location-plans" &&
        process.env.NODE_ENV !== "production"
      ) {
        const characterPlans = await generateCharacterWorldLocationPlans({
          title,
          description,
          worldSetting,
          planText,
          creatorWish,
          worldSourceMode,
          worldSourceName,
          worldSpaceStructure,
          worldCharacterStructure,
          regions: normalizedRegions,
          locations: normalizedLocations,
          mapSpaces: Array.isArray(mapSpaces) ? mapSpaces : [],
          mapPortals: Array.isArray(mapPortals) ? mapPortals : [],
          roster: normalizedRoster,
          revisionInstruction,
          settings,
          allowWebSearch: allowWebSearch !== false,
          characterPlanningVersion,
          locationDraft,
          onCheckpoint: draft => { checkpoint = structuredClone(draft); },
        });
        return res.json({
          characterPlans,
          locationDraft: checkpoint,
          stage: diagnosticStage,
          webSearch: allowWebSearch !== false,
        });
      }
      if (
        diagnosticStage === "character-world-location-plan-batch" &&
        process.env.NODE_ENV !== "production"
      ) {
        const characterPlans = await generateCharacterWorldLocationPlansBatch({
          title,
          description,
          worldSetting,
          planText,
          creatorWish,
          worldSourceMode,
          worldSourceName,
          worldSpaceStructure,
          worldCharacterStructure,
          regions: normalizedRegions,
          locations: normalizedLocations,
          roster: normalizedRoster,
          revisionInstruction,
          settings,
          allowWebSearch: allowWebSearch !== false,
        });
        return res.json({
          characterPlans,
          stage: diagnosticStage,
          webSearch: allowWebSearch !== false,
          requestCount: 1,
        });
      }
      res.json(
        await generateCharacterLocationPlanGlobally({
          title,
          description,
          worldSetting,
          planText,
          creatorWish,
          worldSourceMode,
          worldSourceName,
          worldSpaceStructure,
          worldCharacterStructure,
          regions: normalizedRegions,
          locations: normalizedLocations,
          mapSpaces: Array.isArray(mapSpaces) ? mapSpaces : [],
          mapPortals: Array.isArray(mapPortals) ? mapPortals : [],
          roster: normalizedRoster,
          locationDraft,
          characterProfiles: Array.isArray(characterProfiles) ? characterProfiles : [],
          characterPlanningVersion,
          signal: allocationController.signal,
          traceProviderRequests: req.body?.traceProviderRequests === true,
          onCheckpoint: draft => { checkpoint = structuredClone(draft); },
          revisionInstruction,
          settings,
          allowWebSearch: allowWebSearch !== false,
        }),
      );
    } catch (error: any) {
      if (allocationController.signal.aborted && res.destroyed) return;
      console.error(
        "Character location plan generation failed:",
        error?.message || error,
      );
      res.status(502).json({
        locationDraft: checkpoint,
        ...(error?.code === "CHARACTER_CORE_CAPACITY_CONFLICT" ||
          error?.code === "CHARACTER_TOTAL_CAPACITY_EXCEEDED" ||
          error?.code === "CHARACTER_ALLOCATION_CONFLICT" ? { code: error.code } : {}),
        error: `人物地点安排失败：${cleanText(
          error?.message,
          error?.code === "CHARACTER_CORE_CAPACITY_CONFLICT" ? Infinity : 500,
        ) || "文字模型没有返回可用结果。"}`,
      });
    } finally {
      if (isProfileFirstPlanning(characterPlanningVersion)) res.off("close", cancelAllocation);
    }
  });
}
