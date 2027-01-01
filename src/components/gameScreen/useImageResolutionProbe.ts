import { useState } from "react";
import { testImageResolution } from "../../lib/api";
import { GameScreenProps } from "./GameScreen.types";
import { ImageResolutionProbeSample } from "./characterCapacity";

type Inputs = Pick<GameScreenProps, "settings">;

export function useImageResolutionProbe({ settings }: Inputs) {
  const [imageResolutionProbeSamples, setImageResolutionProbeSamples] = useState<
    ImageResolutionProbeSample[]
  >([]);

  const [imageResolutionProbeRunning, setImageResolutionProbeRunning] = useState(false);

  const [imageResolutionProbeMessage, setImageResolutionProbeMessage] = useState(
    "尚未测试供应商的原生分辨率。",
  );

  const runImageResolutionProbe = async (sizes: string[]) => {
    const samples = sizes.map((requestedSize, index) => ({
      id: `resolution_${requestedSize}_${Date.now()}_${index}`,
      requestedSize,
      status: "queued" as const,
    }));
    setImageResolutionProbeSamples(samples);
    setImageResolutionProbeRunning(true);
    setImageResolutionProbeMessage(
      `正在逐档测试 ${sizes.join("、")}；保存的是供应商原始返回图，不做机械拉伸。`,
    );
    let completed = 0;
    let exactMatches = 0;
    try {
      for (const sample of samples) {
        setImageResolutionProbeSamples((current) =>
          current.map((item) =>
            item.id === sample.id ? { ...item, status: "running" } : item,
          ),
        );
        try {
          const result = await testImageResolution(settings, sample.requestedSize);
          completed += 1;
          if (result.exactMatch) exactMatches += 1;
          setImageResolutionProbeSamples((current) =>
            current.map((item) =>
              item.id === sample.id ? { ...item, status: "complete", result } : item,
            ),
          );
        } catch (error) {
          setImageResolutionProbeSamples((current) =>
            current.map((item) =>
              item.id === sample.id
                ? {
                    ...item,
                    status: "error",
                    error: error instanceof Error ? error.message : String(error),
                  }
                : item,
            ),
          );
        }
      }
      setImageResolutionProbeMessage(
        `首轮结束：${completed}/${sizes.length} 个请求返回图片，其中 ${exactMatches} 个原生尺寸完全匹配。`,
      );
    } finally {
      setImageResolutionProbeRunning(false);
    }
  };

  const startImageResolutionProbe = () => {
    void runImageResolutionProbe([
      "2560x1280",
      "3072x1536",
      "3840x1920",
      "4096x2048",
    ]);
  };

  const repeatHighestNativeResolution = () => {
    void runImageResolutionProbe(["3840x1920", "3840x1920"]);
  };

  return { imageResolutionProbeSamples, imageResolutionProbeRunning, imageResolutionProbeMessage, runImageResolutionProbe, startImageResolutionProbe, repeatHighestNativeResolution };
}
