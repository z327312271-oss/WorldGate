import { useEffect, useMemo, useRef, useState } from "react";
import { generateCharacterStatePackage as requestCharacterStatePackage } from "../../lib/api";
import type { Scenario, SceneSnapshot } from "../../types/game";
import { GameScreenProps } from "./GameScreen.types";
import { CharacterCapacityTestSample, CHARACTER_CAPACITY_PREVIEW_STORAGE_KEY, CHARACTER_CAPACITY_3840_PREVIEW_URL, readStoredCharacterCapacityPreview, CHARACTER_LAYERING_QA_FULL_STATE_URL, CHARACTER_LAYERING_QA_CLEAN_BACKGROUND_URL, CHARACTER_CAPACITY_ACTIONS, makeCharacterCapacitySamples, loadCharacterCapacityReference } from "./characterCapacity";

type Inputs = Pick<GameScreenProps, "currentScene" | "activeScenario" | "settings" | "statusValues" | "worldCharacters">;

export function useCharacterCapacityPreview({ currentScene, activeScenario, settings, statusValues, worldCharacters }: Inputs) {
  const characterCapacityTestEnabled =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("capacityTest") === "1";

  const characterCapacityPanoramaQueryEnabled =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("panorama3840") === "1";

  const characterCapacityLatestPreviewEnabled =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("latestPreview") === "1";

  const [characterCapacitySamples, setCharacterCapacitySamples] = useState<
    CharacterCapacityTestSample[]
  >(() => {
    if (characterCapacityLatestPreviewEnabled) return [];
    const stored = readStoredCharacterCapacityPreview();
    return stored ? [stored] : [];
  });

  const [characterCapacityRunning, setCharacterCapacityRunning] = useState(false);

  const [characterCapacityPreviewSampleId, setCharacterCapacityPreviewSampleId] = useState<string | null>(() =>
    characterCapacityPanoramaQueryEnabled && !characterCapacityLatestPreviewEnabled
      ? readStoredCharacterCapacityPreview()?.id || null
      : null,
  );

  const [characterCapacityPreviewCandidateId, setCharacterCapacityPreviewCandidateId] = useState<string | null>(() =>
    characterCapacityPanoramaQueryEnabled && !characterCapacityLatestPreviewEnabled
      ? readStoredCharacterCapacityPreview()?.result?.candidates.find(
          (candidate) => candidate.patchImageUrl && candidate.patchTextureRect,
        )?.id || null
      : null,
  );

  const [characterCapacityMessage, setCharacterCapacityMessage] = useState(
    "尚未开始。第一轮将生成 2／3／4 状态各 3 张。",
  );

  const characterCapacityPreviewSample = useMemo(
    () =>
      characterCapacityPreviewSampleId
        ? characterCapacitySamples.find(
            (sample) => sample.id === characterCapacityPreviewSampleId && sample.result,
          ) || null
        : null,
    [characterCapacityPreviewSampleId, characterCapacitySamples],
  );

  useEffect(() => {
    const latestCompleted = [...characterCapacitySamples]
      .reverse()
      .find((sample) => sample.status === "complete" && sample.result?.cleanBackgroundImage?.url);
    if (!latestCompleted || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        CHARACTER_CAPACITY_PREVIEW_STORAGE_KEY,
        JSON.stringify(latestCompleted),
      );
    } catch {
      // The experiment remains usable even when browser storage is unavailable.
    }
  }, [characterCapacitySamples]);

  useEffect(() => {
    if (!characterCapacityPanoramaQueryEnabled || characterCapacityPreviewSampleId) return;
    void fetch(CHARACTER_CAPACITY_3840_PREVIEW_URL)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<CharacterCapacityTestSample>;
      })
      .then((sample) => {
        if (!sample?.result?.cleanBackgroundImage?.url) return;
        setCharacterCapacitySamples([sample]);
        setCharacterCapacityPreviewSampleId(sample.id);
        setCharacterCapacityPreviewCandidateId(
          sample.result.candidates.find(
            (candidate) => candidate.patchImageUrl && candidate.patchTextureRect,
          )?.id || null,
        );
      })
      .catch(() => undefined);
  }, [characterCapacityPanoramaQueryEnabled, characterCapacityPreviewSampleId]);

  const characterCapacityReferenceRef = useRef("");

  const runCharacterCapacitySamples = async (
    samples: CharacterCapacityTestSample[],
    options: {
      reuseExistingLayerMaterials?: boolean;
      reuseFullStateImageUrl?: string;
      reuseCleanBackgroundImageUrl?: string;
      imageSize?: string;
    } = {},
  ) => {
    if (characterCapacityRunning || samples.length === 0) return;
    setCharacterCapacityRunning(true);
    let completed = 0;
    let failed = 0;
    try {
      const referenceDataUrl =
        characterCapacityReferenceRef.current || (await loadCharacterCapacityReference());
      characterCapacityReferenceRef.current = referenceDataUrl;

      for (const sample of samples) {
        const startedAt = Date.now();
        const comparisonLabel =
          sample.comparisonMode === "full_and_clean"
            ? "B 双图对照"
            : sample.comparisonMode === "full_only"
              ? "A 单图并行"
              : `${sample.stateCount} 状态`;
        setCharacterCapacityMessage(
          `正在处理 ${comparisonLabel}（${completed + failed + 1}/${samples.length}）`,
        );
        setCharacterCapacitySamples((current) =>
          current.map((item) =>
            item.id === sample.id
              ? { ...item, status: "running", error: undefined, result: undefined }
              : item,
          ),
        );

        const actionText =
          "我推开右侧纸拉门，进入博丽神社内部；里面的博丽灵梦正在处理神社里的日常事务。";
        const testScene: SceneSnapshot = {
          ...currentScene,
          id: `scene_character_capacity_${sample.stateCount}_${sample.sampleNumber}_${Date.now()}`,
          title: "博丽神社内部",
          subtitle: sample.comparisonMode
            ? `${comparisonLabel}裁切实验`
            : `${sample.stateCount} 状态容量实验`,
          locationKey: "博丽神社内部",
          narrativeText:
            "推开纸拉门后，博丽神社内部的和室展现在眼前。木地板、榻榻米、矮桌、符纸与御币保持整洁，右侧纸拉门是返回侧廊的来路。",
          state: {
            ...currentScene.state,
            location: "博丽神社内部",
            flags: {
              ...(currentScene.state?.flags || {}),
              characterCapacityTest: true,
              characterCapacityStateCount: sample.stateCount,
              characterCapacitySampleNumber: sample.sampleNumber,
            },
          },
          imagePrompt:
            "博丽神社内部的传统日式和室，一张连续的第一人称 360 度等距柱状全景图。可辨认的右侧纸拉门是返回神社侧廊的来路；室内有木地板、榻榻米、矮桌、御币、少量整齐符纸和生活痕迹。空间层次清楚，光线自然，画面干净，不要无意义的碎屑、假纹理、噪点、文字、水印、拼贴或分格。除动作计划要求的临时博丽灵梦状态外，不出现其他人物。",
          imagePrompts: [],
          imageVariants: [],
          activeImageId: undefined,
          createdByAction: actionText,
          createdAt: Date.now(),
          needsNewImage: true,
          explorationPlan: {
            role: "content_room",
            interactionDensity: "full",
            visualGenerationMode: "state_package",
            spaceTopology: "enclosed",
            reason: "固定控制变量的人物状态容量实验",
            navigationFocus: ["返回博丽神社侧廊的右侧纸拉门"],
            inSceneInteractionFocus: ["博丽灵梦的可复用日常动作状态"],
            ambientLifeGuidance: "安静、有人实际生活和工作的神社室内，不是空展厅。",
            locationDesignBrief:
              "保持为同一个博丽神社内部和室：木地板、榻榻米、矮桌、御币、符纸和纸拉门构成稳定背景。每个临时人物状态必须彼此分开，且不能共享阴影或道具。",
            avoidRepetitionGuidance: "不要把人物排成队、不要做角色选择界面、不要画分格线。",
            sourceSceneAnchor: "博丽神社侧廊右侧纸拉门",
          },
        };
        const testScenario: Scenario = {
          ...activeScenario,
          title: "博丽神社人物状态容量实验",
          description:
            "幻想乡博丽神社内部的控制变量实验。只比较同一位博丽灵梦在同一张状态素材全景里的动作数量。",
          imagePrompt:
            "东方幻想乡日常氛围的高质量二次元场景美术；人物造型稳定，博丽灵梦始终是黑色长发、大红蝴蝶结、红白巫女服。全景构图清晰自然，拒绝假细节、假纹理、脏乱噪点和无意义装饰。",
        };

        try {
          const result = await requestCharacterStatePackage({
            currentScene: testScene,
            sceneHistory: [],
            settings: options.imageSize ? { ...settings, imageSize: options.imageSize } : settings,
            activeScenario: testScenario,
            statusValues,
            worldCharacters,
            requiredCharacterStates: CHARACTER_CAPACITY_ACTIONS.slice(0, sample.stateCount),
            gameSeed: 2026072300 + sample.stateCount * 10 + sample.sampleNumber,
            directorEventType: "first_enter_scene",
            transitionReferenceImage: {
              dataUrl: referenceDataUrl,
              kind: "marked_panorama",
              purpose: "transition",
              actionText,
              sourceSceneId: "scene_1781283667226_87sw8k",
              sourceSceneTitle: "博丽神社侧廊",
              sourceImageId: "image_1781283711506_go5fls",
              sourceImageDepth: 0,
              recognizedTarget: "通往博丽神社内部的右侧纸拉门",
              referenceMode: "image",
            },
            freshSceneFromTransition: true,
            reuseExistingLayerMaterials: options.reuseExistingLayerMaterials,
            reuseFullStateImageUrl: options.reuseExistingLayerMaterials
              ? options.reuseFullStateImageUrl || CHARACTER_LAYERING_QA_FULL_STATE_URL
              : undefined,
            reuseCleanBackgroundImageUrl: options.reuseExistingLayerMaterials
              ? options.reuseCleanBackgroundImageUrl || CHARACTER_LAYERING_QA_CLEAN_BACKGROUND_URL
              : undefined,
            cropComparisonMode: sample.comparisonMode,
          });
          completed += 1;
          setCharacterCapacitySamples((current) =>
            current.map((item) =>
              item.id === sample.id
                ? {
                    ...item,
                    status: "complete",
                    result,
                    durationMs: Date.now() - startedAt,
                  }
                : item,
            ),
          );
        } catch (error) {
          failed += 1;
          setCharacterCapacitySamples((current) =>
            current.map((item) =>
              item.id === sample.id
                ? {
                    ...item,
                    status: "error",
                    error: error instanceof Error ? error.message : String(error),
                    durationMs: Date.now() - startedAt,
                  }
                : item,
            ),
          );
        }
      }
      setCharacterCapacityMessage(
        `本轮结束：完成 ${completed} 张，失败 ${failed} 张。请先看完整全景，再看独立贴片。`,
      );
    } catch (error) {
      setCharacterCapacityMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setCharacterCapacityRunning(false);
    }
  };

  const startCharacterCapacityTest = () => {
    const samples = makeCharacterCapacitySamples();
    setCharacterCapacitySamples(samples);
    void runCharacterCapacitySamples(samples);
  };

  const startSingleCharacterLayeringQa = () => {
    const sample: CharacterCapacityTestSample = {
      id: "capacity_3_qa",
      stateCount: 3,
      sampleNumber: 1,
      status: "queued",
      verdict: "pending",
    };
    setCharacterCapacitySamples([sample]);
    void runCharacterCapacitySamples([sample], { imageSize: "3840x1920" });
  };

  const recutExistingCharacterLayeringQa = () => {
    const sample: CharacterCapacityTestSample = {
      id: "capacity_4_recut",
      stateCount: 4,
      sampleNumber: 1,
      status: "queued",
      verdict: "pending",
    };
    setCharacterCapacitySamples([sample]);
    void runCharacterCapacitySamples([sample], { reuseExistingLayerMaterials: true });
  };

  const recutLatest3840CharacterLayeringQa = () => {
    const sample: CharacterCapacityTestSample = {
      id: "capacity_3_3840_recut",
      stateCount: 3,
      sampleNumber: 1,
      status: "queued",
      verdict: "pending",
    };
    setCharacterCapacitySamples([sample]);
    void runCharacterCapacitySamples([sample], {
      reuseExistingLayerMaterials: true,
      reuseFullStateImageUrl:
        "/generated-images/character_state_full_1784944913221_2979e0af9523b213.png",
      reuseCleanBackgroundImageUrl:
        "/generated-images/character_state_clean_background_1784945037376_8bb9f120e5aa9d06.png",
      imageSize: "3840x1920",
    });
  };

  const startCharacterCropAbTest = () => {
    const samples: CharacterCapacityTestSample[] = [
      {
        id: "crop_ab_full_only",
        stateCount: 4,
        sampleNumber: 1,
        comparisonMode: "full_only",
        status: "queued",
        verdict: "pending",
      },
      {
        id: "crop_ab_full_and_clean",
        stateCount: 4,
        sampleNumber: 2,
        comparisonMode: "full_and_clean",
        status: "queued",
        verdict: "pending",
      },
    ];
    setCharacterCapacitySamples(samples);
    void runCharacterCapacitySamples(samples, { reuseExistingLayerMaterials: true });
  };

  const extendCharacterCapacityGroup = (stateCount: 2 | 3 | 4) => {
    const existing = new Set(
      characterCapacitySamples
        .filter((sample) => sample.stateCount === stateCount)
        .map((sample) => sample.sampleNumber),
    );
    const samples = [1, 2, 3, 4, 5]
      .filter((sampleNumber) => !existing.has(sampleNumber))
      .map((sampleNumber) => ({
        id: `capacity_${stateCount}_${sampleNumber}`,
        stateCount,
        sampleNumber,
        status: "queued" as const,
        verdict: "pending" as const,
      }));
    if (!samples.length) return;
    setCharacterCapacitySamples((current) => [...current, ...samples]);
    void runCharacterCapacitySamples(samples);
  };

  const setCharacterCapacityVerdict = (
    sampleId: string,
    verdict: CharacterCapacityTestSample["verdict"],
  ) => {
    setCharacterCapacitySamples((current) =>
      current.map((sample) => (sample.id === sampleId ? { ...sample, verdict } : sample)),
    );
  };

  return { characterCapacityTestEnabled, characterCapacityPanoramaQueryEnabled, characterCapacitySamples, characterCapacityRunning, setCharacterCapacityPreviewSampleId, characterCapacityPreviewCandidateId, setCharacterCapacityPreviewCandidateId, characterCapacityMessage, characterCapacityPreviewSample, startCharacterCapacityTest, startSingleCharacterLayeringQa, recutExistingCharacterLayeringQa, recutLatest3840CharacterLayeringQa, startCharacterCropAbTest, extendCharacterCapacityGroup, setCharacterCapacityVerdict };
}
