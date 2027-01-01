import type { Scenario } from "../types/game";
import { animationPortraits, isSupportedCharacterRuntime } from "./characterAnimationAssets";
import { normalizeCharacterPortraitLibraryTarget } from "../../shared/characterPortraitLibrary";
import { isCreatorCharacterDesignConfirmed } from "./creatorCharacterApproval";
import { prepareCreatorPortraitAnimation } from "./creatorProjectAssets";
import { hasCreatorImageUrl } from "./creatorBuildReadiness";
import type { GameSettings } from "../config/defaultSettings";

export function creatorPortraitAnimationTargets(scenario: Scenario, characterIds: string[]) {
  const portraits = animationPortraits(scenario);
  return (scenario.characterProfiles || []).filter(profile =>
    characterIds.includes(profile.id) && isCreatorCharacterDesignConfirmed(profile),
  ).flatMap(profile => {
    const referenceId = profile.artProfile!.selectedReferenceId!;
    const variantIds = new Set([...new Set((profile.portraitVariants || []).filter(variant =>
      variant.id?.trim() && hasCreatorImageUrl(variant.image) && (variant.sourceReferenceImageId === referenceId
        || !variant.sourceReferenceImageId && referenceId === profile.referenceImages?.[0]?.id),
    ).map(variant => variant.id))].slice(0, normalizeCharacterPortraitLibraryTarget(profile.portraitVariantTargetCount)));
    return portraits.filter(portrait => portrait.characterId === profile.id && hasCreatorImageUrl(portrait.source) &&
      (portrait.portraitKind === "reference" ? portrait.portraitId === referenceId : variantIds.has(portrait.portraitId)))
      .map(portrait => ({ ...portrait, referenceId }));
  });
}

export function isCreatorPortraitAnimationReady(scenario: Scenario, target: ReturnType<typeof creatorPortraitAnimationTargets>[number]) {
  const matches = (scenario.characterAnimations || []).filter(binding => binding.characterId === target.characterId
    && binding.portraitId === target.portraitId && binding.portraitKind === target.portraitKind && binding.source === target.source);
  return matches.length === 1 && isSupportedCharacterRuntime(matches[0].runtimeVersion) && hasCreatorImageUrl(matches[0].report)
    && ["source.webp", "brows.webp", "face.bin.gz", "body.bin.gz"].every(name => hasCreatorImageUrl(matches[0].files?.[name]));
}

// Building targets for each row separately enumerates the entire portrait
// library once per character. Count only confirmed, complete bindings in one pass.
export function readyAnimationCounts(scenario: Scenario, characterIds: string[]) {
  const counts = new Map<string, number>();
  if (!scenario.characterAnimations?.length) return counts;
  for (const target of creatorPortraitAnimationTargets(scenario, characterIds)) {
    if (!isCreatorPortraitAnimationReady(scenario, target)) continue;
    counts.set(target.characterId, (counts.get(target.characterId) || 0) + 1);
  }
  return counts;
}

// Remote image requests stay concurrent. Only the local GPU work is serialized.
export function createCreatorPortraitAnimationBatch(options: {
  scenarioId: string;
  characterIds: string[];
  settings: GameSettings;
  signal: AbortSignal;
  current: () => Scenario;
  save: (scenario: Scenario) => Promise<void>;
  progress: (message: string) => void;
  prepare?: typeof prepareCreatorPortraitAnimation;
}) {
  let tail = Promise.resolve();
  let completed = 0;
  let stopped = false;
  const seen = new Set<string>();
  const failures: string[] = [];
  const key = (target: ReturnType<typeof creatorPortraitAnimationTargets>[number]) =>
    JSON.stringify([target.characterId, target.referenceId, target.portraitKind, target.portraitId, target.source]);
  return {
    enqueue(scenario: Scenario) {
      if (options.signal.aborted || scenario.id !== options.scenarioId) return;
      for (const target of creatorPortraitAnimationTargets(scenario, options.characterIds)) {
        const targetKey = key(target);
        if (seen.has(targetKey)) continue;
        seen.add(targetKey);
        tail = tail.then(async () => {
          if (stopped) return;
          const current = () => {
            options.signal.throwIfAborted();
            const latest = options.current();
            if (latest.id !== options.scenarioId ||
              !creatorPortraitAnimationTargets(latest, options.characterIds).some(item => key(item) === targetKey)) {
              throw new Error("人物或人设版本已变化，本张旧动画不再写入。");
            }
            return latest;
          };
          const latest = current();
          if (!isCreatorPortraitAnimationReady(latest, target)) {
            if (!options.prepare && !import.meta.env.DEV) throw new Error("动画制作仅在本机开发环境可用。");
            const result = await (options.prepare || prepareCreatorPortraitAnimation)(
              target, options.settings, options.signal, current,
              stage => options.progress(`${target.label}：${stage} · 动态 ${completed}/${seen.size}`),
            );
            if (!result.binding) {
              failures.push(`${target.label}：${result.error || "本张动态未完成。"}`);
              return;
            }
            const fresh = current();
            const previous = fresh.characterAnimations?.find(binding => binding.characterId === target.characterId
              && binding.portraitId === target.portraitId && binding.portraitKind === target.portraitKind && binding.source === target.source);
            await options.save({ ...fresh, characterAnimations: [
              ...(fresh.characterAnimations || []).filter(binding => !(binding.characterId === target.characterId
                && binding.portraitId === target.portraitId && binding.portraitKind === target.portraitKind)),
              { ...result.binding, settings: { ...result.binding.settings, ...previous?.settings } },
            ] });
            current();
          }
          completed++;
          options.progress(`动态已保存 ${completed}/${seen.size}`);
        }).catch(error => {
          stopped = true;
          failures.push(`${target.label}：${error instanceof Error ? error.message : String(error)}`);
        });
      }
    },
    async finish() {
      await tail;
      options.progress(failures.length
        ? `动态待补，已保存 ${completed}/${seen.size}：${failures.join("；")}`
        : `动态已完成 ${completed}/${seen.size}`);
      return failures;
    },
  };
}
