import type { GameSettings } from "../config/defaultSettings";
import {
  generateCharacterPortraitVariantBatches,
  generateCharacterPortraitVariants,
  planCharacterPortraitLibrary,
} from "../lib/api";
import {
  getCharacterPortraitLibraryImageCallCount,
  PERSONALITY_PORTRAIT_LABEL,
  normalizeCharacterPortraitMood,
  normalizeCharacterPortraitLibraryTarget,
} from "../../shared/characterPortraitLibrary";
import type { CharacterPortraitWorldContext } from "../../shared/characterPortraitLibrary";
import { resolvePortraitBackgroundColorHex } from "../../shared/portraitBackgroundColor";
import type {
  CharacterPortraitActionPlan,
  CharacterPortraitStatePlan,
  ScenarioCharacterPortraitVariant,
  ScenarioCharacterProfile,
  ScenarioCharacterReferenceImage,
} from "../types/game";

type PortraitLibraryReference = Pick<
  ScenarioCharacterReferenceImage,
  "id" | "image" | "cutoutImage" | "cutoutMeta" | "prompt" | "note" | "createdAt"
>;

type PortraitVariantBatchRequest = Parameters<
  typeof generateCharacterPortraitVariantBatches
>[0]["requests"][number];

export type CharacterPortraitLibraryProgress = {
  completedCalls: number;
  totalCalls: number;
  message: string;
};

export type CharacterPortraitLibraryResult = {
  libraryId: string;
  targetCount: number;
  states: CharacterPortraitStatePlan[];
  variants: ScenarioCharacterPortraitVariant[];
  failures: string[];
};

export type CharacterPortraitStatePairRegenerationResult = {
  variants: ScenarioCharacterPortraitVariant[];
  replacedVariantIds: string[];
};

export type CharacterPortraitActionGroupRegenerationResult = {
  variants: ScenarioCharacterPortraitVariant[];
  replacedVariantIds: string[];
};

async function runPortraitVariantBatchWithRetry(params: {
  settings: GameSettings;
  tasks: Array<{
    id: string;
    failureLabel: string;
    buildRequest: () => PortraitVariantBatchRequest;
    applyResult: (variants: ScenarioCharacterPortraitVariant[]) => void;
  }>;
  stageLabel: string;
  onRetry?: (message: string) => void;
}) {
  let pending = [...params.tasks];
  const errors = new Map<string, string>();

  for (let attempt = 1; attempt <= 2 && pending.length; attempt += 1) {
    if (attempt > 1) await new Promise((resolve) => setTimeout(resolve, 5000));
    if (attempt > 1) {
      params.onRetry?.(`${params.stageLabel}有 ${pending.length} 项未完成，正在第 ${attempt}/2 次补发。`);
    }
    const succeeded = new Set<string>();
    const tasksById = new Map(pending.map((task) => [task.id, task]));
    try {
      await generateCharacterPortraitVariantBatches({
        settings: params.settings,
        requests: pending.map((task) => task.buildRequest()),
        onResult: (event) => {
          const task = tasksById.get(event.profileId);
          if (!task || succeeded.has(task.id)) return;
          if (!event.ok || !event.result) {
            errors.set(task.id, event.error || "图片模型没有返回立绘结果。");
            return;
          }
          try {
            task.applyResult(event.result.variants);
            succeeded.add(task.id);
            errors.delete(task.id);
          } catch (error) {
            errors.set(task.id, error instanceof Error ? error.message : String(error));
          }
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      pending.forEach((task) => {
        if (!succeeded.has(task.id)) errors.set(task.id, message);
      });
    }
    pending = pending.filter((task) => !succeeded.has(task.id));
  }

  return pending.map((task) => `${task.failureLabel}：${errors.get(task.id) || "生成失败"}`);
}

function makeLibraryId(characterId: string) {
  const suffix = globalThis.crypto?.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  return `portrait_library_${characterId || "character"}_${suffix}`;
}

function withSelectedReference(
  profile: ScenarioCharacterProfile,
  reference: PortraitLibraryReference,
) {
  const references = [...(profile.referenceImages || [])];
  const index = references.findIndex((item) => item.id === reference.id);
  const normalizedReference: ScenarioCharacterReferenceImage = {
    ...reference,
    image: reference.image,
    cutoutMeta: reference.cutoutMeta
      ? {
          ...reference.cutoutMeta,
          ...(resolvePortraitBackgroundColorHex(reference.cutoutMeta)
            ? { fixedBackgroundColor: resolvePortraitBackgroundColorHex(reference.cutoutMeta) }
            : {}),
        }
      : reference.cutoutMeta,
    usage: "identity",
  };
  if (index >= 0) references[index] = { ...references[index], ...normalizedReference };
  else references.unshift(normalizedReference);
  return {
    ...profile,
    referenceImages: references,
    artProfile: {
      ...(profile.artProfile || {}),
      selectedReferenceId: reference.id,
    },
  };
}

function scopeVariant(
  variant: ScenarioCharacterPortraitVariant,
  params: {
    libraryId: string;
    referenceId: string;
    action: CharacterPortraitActionPlan;
    variantRole: "base" | "expression";
    label: string;
    mood: string;
    note: string;
  },
): ScenarioCharacterPortraitVariant {
  return {
    ...variant,
    id: variant.id || `${params.libraryId}_${params.action.id}_${params.variantRole}_${Date.now()}`,
    label: params.label,
    mood: params.mood,
    sourceReferenceImageId: params.referenceId,
    portraitLibraryId: params.libraryId,
    actionGroupId: `${params.libraryId}:${params.action.id}`,
    actionRole: params.action.role,
    actionLabel: params.action.label,
    variantRole: params.variantRole,
    note: params.note,
    createdAt: variant.createdAt || Date.now(),
  } satisfies ScenarioCharacterPortraitVariant;
}

function sourceReferenceFromVariant(
  libraryId: string,
  variant: ScenarioCharacterPortraitVariant,
): PortraitLibraryReference {
  return {
    id: `${libraryId}_${variant.id}_source`,
    image: variant.image,
    cutoutImage: variant.cutoutImage,
    cutoutMeta: variant.cutoutMeta,
    note: variant.note,
  };
}

function migrateExistingPortraitStates(
  profile: ScenarioCharacterProfile,
  referenceId: string,
): ScenarioCharacterPortraitVariant[] {
  const firstReferenceId = profile.referenceImages?.[0]?.id;
  const seenMoods = new Set<string>();
  const candidates = (profile.portraitVariants || [])
    .filter((variant) => {
      const matchesReference = variant.sourceReferenceImageId
        ? variant.sourceReferenceImageId === referenceId
        : referenceId === firstReferenceId;
      return matchesReference && (variant.variantRole === "state" || variant.variantRole === "base");
    })
    .sort((left, right) => Number(left.createdAt || 0) - Number(right.createdAt || 0));

  return candidates.flatMap((variant, index) => {
    const mood = normalizeCharacterPortraitMood(variant.mood || variant.label);
    if (!mood || mood === "平静" || seenMoods.has(mood)) return [];
    seenMoods.add(mood);
    return [{
      ...variant,
      label: mood,
      mood,
      stateKey: mood,
      statePairId: variant.statePairId || `legacy-state-pair-${Math.floor(index / 2) + 1}`,
      variantRole: "state" as const,
      actionGroupId: undefined,
      actionRole: undefined,
      actionLabel: undefined,
      note: mood,
      sourceReferenceImageId: referenceId,
    }];
  });
}

function scopeStateVariant(
  variant: ScenarioCharacterPortraitVariant,
  params: {
    libraryId: string;
    referenceId: string;
    pairId: string;
    state: CharacterPortraitStatePlan;
  },
): ScenarioCharacterPortraitVariant {
  return {
    ...variant,
    label: params.state.label,
    mood: params.state.mood,
    sourceReferenceImageId: params.referenceId,
    portraitLibraryId: params.libraryId,
    statePairId: params.pairId,
    stateKey: params.state.mood,
    variantRole: "state",
    actionGroupId: undefined,
    actionRole: undefined,
    actionLabel: undefined,
    note: params.state.mood,
    createdAt: variant.createdAt || Date.now(),
  };
}

const portraitActionFallbackExpressions: Record<"active" | "reactive", CharacterPortraitActionPlan["expressions"]> = {
  active: [
    { label: "惊讶", mood: "惊讶", note: "眉毛高高抬起，双眼明显睁大，嘴巴张开" },
    { label: "害羞", mood: "害羞", note: "眉毛内收，双眼半闭躲闪，嘴巴紧张地抿起" },
    { label: "期待", mood: "期待", note: "眉毛高抬，双眼明显睁亮，嘴巴张开笑" },
    { label: "得意", mood: "得意", note: "一侧眉毛明显抬起，双眼直视，嘴巴扬起笃定笑容" },
  ],
  reactive: [
    { label: "害怕", mood: "害怕", note: "眉毛高抬并内收，双眼明显睁大，嘴巴紧张地张开" },
    { label: "坚定", mood: "坚定", note: "眉毛明显压低，双眼直视，嘴巴紧紧抿住" },
    { label: "疑惑", mood: "疑惑", note: "两侧眉毛高低明显不同，双眼半眯，嘴巴张开成疑问神情" },
    { label: "不满", mood: "不满", note: "眉头明显皱紧，双眼半眯，嘴巴向一侧下压" },
  ],
};

function buildActionPlanFromVariants(
  variants: ScenarioCharacterPortraitVariant[],
  options: { allowMissingExpressions?: boolean } = {},
): CharacterPortraitActionPlan {
  const first = variants[0];
  if (!first?.portraitLibraryId || !first.actionGroupId || !first.actionRole) {
    throw new Error("这个动作组缺少立绘库分组信息，不能局部重做。");
  }
  const base = variants.find((variant) => variant.variantRole === "base");
  const actionLabel = first.actionLabel || base?.label || "基础姿态";
  const expressions = variants.filter((variant) => variant.variantRole === "expression").slice(0, 4);
  if (expressions.length !== 4 && !options.allowMissingExpressions) {
    throw new Error("这个动作组没有完整的四张表情，不能局部重做。");
  }
  const actionId = first.actionGroupId.startsWith(`${first.portraitLibraryId}:`)
    ? first.actionGroupId.slice(first.portraitLibraryId.length + 1)
    : first.actionRole;
  const fallbackExpressions = first.actionRole === "reactive"
    ? portraitActionFallbackExpressions.reactive
    : portraitActionFallbackExpressions.active;
  return {
    id: actionId,
    role: first.actionRole,
    label: actionLabel,
    actionNote: base?.note || "保持当前动作母图的完整身体动作",
    baseMood: base?.mood || "平静",
    expressions: expressions.length === 4
      ? expressions.map((variant) => ({
          label: variant.label?.startsWith(`${actionLabel} · `)
            ? variant.label.slice(actionLabel.length + 3)
            : variant.label || variant.mood || "表情",
          mood: variant.mood || variant.label || "表情",
          note: variant.note || variant.mood || variant.label || "面部表情明显变化",
        }))
      : fallbackExpressions.map((expression) => ({ ...expression })),
  };
}

export async function regenerateCharacterPortraitActionGroup(params: {
  settings: GameSettings;
  characterProfile: ScenarioCharacterProfile;
  reference: PortraitLibraryReference;
  variants: ScenarioCharacterPortraitVariant[];
  mode: "expressions" | "whole";
  stageHeightCm?: number;
  onProgress?: (progress: CharacterPortraitLibraryProgress) => void;
}): Promise<CharacterPortraitActionGroupRegenerationResult> {
  const action = buildActionPlanFromVariants(params.variants, {
    allowMissingExpressions: params.mode === "whole",
  });
  const first = params.variants[0];
  if (!first?.portraitLibraryId) throw new Error("这个动作组缺少立绘库编号，不能局部重做。");
  const libraryId = first.portraitLibraryId;
  const base = params.variants.find((variant) => variant.variantRole === "base");
  if (params.mode === "whole" && (!base || action.role === "default")) {
    throw new Error("基础姿态没有独立动作母图，只能重做本组表情。");
  }
  const keyColorHex = resolvePortraitBackgroundColorHex(params.reference.cutoutMeta)
    || resolvePortraitBackgroundColorHex(base?.cutoutMeta)
    || resolvePortraitBackgroundColorHex(first.cutoutMeta);
  const totalCalls = params.mode === "whole" ? 2 : 1;
  let completedCalls = 0;
  const report = (message: string) => {
    params.onProgress?.({ completedCalls, totalCalls, message });
  };

  let nextBase = base;
  if (params.mode === "whole") {
    report(`正在重做“${action.label}”动作母图...`);
    const result = await generateCharacterPortraitVariants({
      settings: params.settings,
      characterProfile: withSelectedReference(params.characterProfile, params.reference),
      referenceImageId: params.reference.id,
      stageHeightCm: params.stageHeightCm,
      variantCount: 1,
      variantRequest: `${action.label}：${action.actionNote}`,
      variantMode: "library_action",
      libraryAction: action,
      keyColorHex,
    });
    const generatedBase = result.variants[0];
    if (!generatedBase) throw new Error("动作母图没有返回结果。");
    nextBase = scopeVariant(generatedBase, {
      libraryId,
      referenceId: params.reference.id,
      action,
      variantRole: "base",
      label: action.label,
      mood: action.baseMood,
      note: action.actionNote,
    });
    completedCalls += 1;
    report(`动作母图已完成，正在重做“${action.label}”四张表情...`);
  } else {
    report(`正在重做“${action.label}”四张表情...`);
  }

  const source = nextBase ? sourceReferenceFromVariant(libraryId, nextBase) : params.reference;
  const expressionResult = await generateCharacterPortraitVariants({
    settings: params.settings,
    characterProfile: withSelectedReference(params.characterProfile, source),
    referenceImageId: source.id,
    stageHeightCm: params.stageHeightCm,
    variantCount: 1,
    variantRequest: `${action.label}：${action.actionNote}`,
    variantMode: "library_expression_sheet",
    stageSheetCount: 4,
    libraryAction: action,
    sourceImageUrl: source.image,
    identityReferenceImageUrl: params.reference.image,
    sourceBackgroundColorHex: resolvePortraitBackgroundColorHex(source.cutoutMeta) || keyColorHex,
    identityReferenceBackgroundColorHex: resolvePortraitBackgroundColorHex(params.reference.cutoutMeta),
    keyColorHex,
  });
  const usableExpressionVariants = expressionResult.variants.filter(
    (variant): variant is ScenarioCharacterPortraitVariant => Boolean(variant),
  );
  const expressions = usableExpressionVariants.slice(0, 4).map((variant, index) => {
    const expression = action.expressions[index];
    return scopeVariant(variant, {
      libraryId,
      referenceId: params.reference.id,
      action,
      variantRole: "expression",
      label: `${action.label} · ${expression?.label || variant.label}`,
      mood: expression?.mood || variant.mood || expression?.label || variant.label,
      note: expression?.note || variant.note || action.actionNote,
    });
  });
  if (expressions.length !== 4) throw new Error("表情表没有拆出四张立绘。");
  completedCalls += 1;
  report(`“${action.label}”已重做完成。`);
  return {
    variants: params.mode === "whole" && nextBase ? [nextBase, ...expressions] : expressions,
    replacedVariantIds: params.variants
      .filter((variant) => params.mode === "whole" || variant.variantRole === "expression")
      .map((variant) => variant.id),
  };
}

export async function generateCharacterPortraitLibrary(params: {
  settings: GameSettings;
  characterProfile: ScenarioCharacterProfile;
  reference: PortraitLibraryReference;
  targetCount?: number;
  stageHeightCm?: number;
  instruction?: string;
  worldContext?: CharacterPortraitWorldContext;
  onProgress?: (progress: CharacterPortraitLibraryProgress) => void;
  onVariants?: (
    variants: ScenarioCharacterPortraitVariant[],
    options: { resetGeneratedLibrary: boolean },
  ) => void;
}): Promise<CharacterPortraitLibraryResult> {
  const targetCount = normalizeCharacterPortraitLibraryTarget(params.targetCount);
  const profile = withSelectedReference(params.characterProfile, params.reference);
  const retainedVariants = migrateExistingPortraitStates(profile, params.reference.id);
  const missingCount = Math.max(0, targetCount - retainedVariants.length);
  const plannedGenerationCount = missingCount;
  const freeVariant = targetCount === 1 && !params.instruction?.trim();
  const totalCalls = getCharacterPortraitLibraryImageCallCount(plannedGenerationCount);
  const libraryId = makeLibraryId(params.characterProfile.id);
  const failures: string[] = [];
  const variants: ScenarioCharacterPortraitVariant[] = [...retainedVariants];

  params.onVariants?.(retainedVariants, { resetGeneratedLibrary: true });
  params.onProgress?.({
    completedCalls: 0,
    totalCalls: missingCount ? totalCalls : 0,
    message: missingCount && freeVariant ? "正在根据人物设定和人设图生成差分..." : missingCount
      ? `已有 ${retainedVariants.length}/${targetCount} 张差分，正在规划缺少的 ${plannedGenerationCount} 张状态...`
      : `当前已有 ${retainedVariants.length} 张差分，不需要补充。`,
  });

  if (!missingCount) {
    return { libraryId, targetCount, states: [], variants, failures };
  }

  const plan = freeVariant ? {
    states: [{ id: "personality", label: PERSONALITY_PORTRAIT_LABEL, mood: PERSONALITY_PORTRAIT_LABEL }],
  } : await planCharacterPortraitLibrary({
    settings: params.settings,
    characterProfile: profile,
    referenceImageId: params.reference.id,
    stageHeightCm: params.stageHeightCm,
    instruction: params.instruction,
    targetCount,
    worldContext: params.worldContext,
    existingStates: retainedVariants.map((variant) => ({
      label: variant.label,
      mood: variant.mood,
    })),
  });
  const states = plan.states.slice(0, plannedGenerationCount);
  if (states.length !== plannedGenerationCount) {
    throw new Error(`人物差分库规划只返回了 ${states.length} 个状态，需要 ${plannedGenerationCount} 个。`);
  }

  let completedCalls = 0;
  const keyColorHex = resolvePortraitBackgroundColorHex(params.reference.cutoutMeta);

  const appendVariants = (nextVariants: ScenarioCharacterPortraitVariant[]) => {
    if (!nextVariants.length) return;
    variants.push(...nextVariants);
    params.onVariants?.(nextVariants, { resetGeneratedLibrary: false });
  };

  const completeCall = (message: string) => {
    completedCalls += 1;
    params.onProgress?.({ completedCalls, totalCalls, message });
  };

  const stateFailures = await runPortraitVariantBatchWithRetry({
    settings: params.settings,
    stageLabel: "状态立绘",
    onRetry: (message) => params.onProgress?.({ completedCalls, totalCalls, message }),
    tasks: states.map((state, index) => {
      const taskId = `${libraryId}:state:${index}`;
      return {
        id: taskId,
        failureLabel: `“${state.mood}”立绘`,
        buildRequest: () => ({
          profileId: taskId,
          characterProfile: profile,
          referenceImageId: params.reference.id,
          stageHeightCm: params.stageHeightCm,
          variantCount: 1,
          variantRequest: state.label,
          variantMode: "library_state",
          libraryStates: [state],
          keyColorHex,
        }),
        applyResult: (resultVariants) => {
          if (resultVariants.length !== 1 || !resultVariants[0]?.image)
            throw new Error(`“${state.mood}”没有返回一张完整立绘。`);
          appendVariants([scopeStateVariant(resultVariants[0], {
            libraryId, referenceId: params.reference.id, pairId: taskId, state,
          })]);
          completeCall(`已完成“${state.mood}”立绘。`);
        },
      };
    }),
  });
  failures.push(...stateFailures);

  params.onProgress?.({
    completedCalls,
    totalCalls,
    message: failures.length
      ? `已保存 ${variants.length}/${targetCount} 张立绘，${failures.length} 张需要重试。`
      : `当前人设已有 ${variants.length} 张状态差分；加上平静人设图共 ${variants.length + 1} 张可调用立绘。`,
  });

  return { libraryId, targetCount, states, variants, failures };
}

export async function regenerateCharacterPortraitStatePair(params: {
  settings: GameSettings;
  characterProfile: ScenarioCharacterProfile;
  reference: PortraitLibraryReference;
  variants: ScenarioCharacterPortraitVariant[];
  stageHeightCm?: number;
  onProgress?: (progress: CharacterPortraitLibraryProgress) => void;
}): Promise<CharacterPortraitStatePairRegenerationResult> {
  const current = params.variants;
  if (current.length < 1 || current.length > 2) throw new Error("请选择一张立绘或一个旧双状态组。");
  const states = current.map((variant, index) => {
    const mood = normalizeCharacterPortraitMood(variant.mood || variant.label);
    if (!mood || mood === "平静") throw new Error("这个状态组缺少有效的通用情绪标签。");
    return { id: `state-${index + 1}`, label: mood, mood };
  });
  params.onProgress?.({ completedCalls: 0, totalCalls: states.length, message: `正在重做 ${states.map((state) => state.mood).join(" / ")}...` });
  const results = await Promise.all(states.map(async (state) => {
    const result = await generateCharacterPortraitVariants({
      settings: params.settings,
      characterProfile: withSelectedReference(params.characterProfile, params.reference),
      referenceImageId: params.reference.id,
      stageHeightCm: params.stageHeightCm,
      variantCount: 1,
      variantRequest: state.mood,
      variantMode: "library_state",
      libraryStates: [state],
      keyColorHex: resolvePortraitBackgroundColorHex(params.reference.cutoutMeta),
    });
    if (result.variants.length !== 1 || !result.variants[0]?.image)
      throw new Error(`“${state.mood}”没有返回一张完整立绘。`);
    return result.variants[0];
  }));
  const libraryId = current[0].portraitLibraryId || makeLibraryId(params.characterProfile.id);
  const pairId = current[0].statePairId || `${libraryId}:state-pair-redo`;
  const variants = results.map((variant, index) => scopeStateVariant(variant, {
    libraryId,
    referenceId: params.reference.id,
    pairId,
    state: states[index],
  }));
  params.onProgress?.({ completedCalls: states.length, totalCalls: states.length, message: "立绘已重做完成。" });
  return { variants, replacedVariantIds: current.map((variant) => variant.id) };
}
