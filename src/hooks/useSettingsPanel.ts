import { useEffect, useRef, useState } from "react";
import type { GameSettings } from "../config/defaultSettings";
import {
  fetchImageOptions as fetchImageOptionsFromApi,
  fetchTextModels,
  testLatency,
  testVisionRecognition,
} from "../lib/api";
import {
  loadSettings,
  saveSettings as persistSettings,
} from "../lib/storage";

export function useSettingsPanel() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [isFetchingModels, setIsFetchingModels] = useState(false);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [isFetchingImageOptions, setIsFetchingImageOptions] = useState(false);
  const [availableImageModels, setAvailableImageModels] = useState<string[]>(
    [],
  );
  const [availableImageSamplers, setAvailableImageSamplers] = useState<
    string[]
  >([]);
  const [latencyTesting, setLatencyTesting] = useState(false);
  const [latencyResults, setLatencyResults] = useState<Record<string, unknown>>({});
  const revision = useRef({ text: 0, image: 0, tests: 0 });
  const [visionTesting, setVisionTesting] = useState(false);
  const [visionResult, setVisionResult] = useState<unknown>(null);

  // Loading already migrates existing settings. Never replace an unreadable
  // record with defaults just because the settings panel mounted.
  const previous = useRef(settings);
  const warned = useRef(false);
  useEffect(() => {
    if (previous.current === settings) return;
    const old = previous.current;
    const text = old.textApiKey !== settings.textApiKey || old.textBaseUrl !== settings.textBaseUrl;
    const image = old.imageApiKey !== settings.imageApiKey || old.imageBaseUrl !== settings.imageBaseUrl ||
      old.naiBaseUrl !== settings.naiBaseUrl || old.naiApiKey !== settings.naiApiKey || old.imageApiType !== settings.imageApiType;
    if (text) { ++revision.current.text; setAvailableModels([]); }
    if (image) { ++revision.current.image; setAvailableImageModels([]); setAvailableImageSamplers([]); }
    const resetText = text || old.textModel !== settings.textModel;
    const resetImage = image || old.imageModel !== settings.imageModel || old.naiModel !== settings.naiModel ||
      old.imageSize !== settings.imageSize || old.imageQuality !== settings.imageQuality ||
      old.imageWidth !== settings.imageWidth || old.imageHeight !== settings.imageHeight ||
      old.imageSampler !== settings.imageSampler || old.imageSteps !== settings.imageSteps ||
      old.imageCfg !== settings.imageCfg || old.imageNegativePrompt !== settings.imageNegativePrompt;
    if (resetText || resetImage) {
      ++revision.current.tests;
      setLatencyResults(results => ({ text: resetText ? undefined : results.text, image: resetImage ? undefined : results.image }));
      if (resetText) setVisionResult(null);
    }
    previous.current = settings;
    const saved = persistSettings(settings);
    if (!saved && !warned.current) alert("本机无法保存设置。本次修改只在当前窗口生效。");
    warned.current = !saved;
  }, [settings]);

  const closeSettings = () => {
    setSettingsOpen(false);
  };

  const runSpeedTest = async (target: "text"|"image") => {
    const version = revision.current.tests;
    setLatencyTesting(true);
    setLatencyResults(old => ({ ...old, [target]: undefined }));
    try {
      const data = await testLatency(settings, target);
      if (version === revision.current.tests) setLatencyResults(old => ({ ...old, [target]: data[target] }));
    } catch (err) {
      alert("测速接口失败: " + (err as Error).message);
    } finally {
      setLatencyTesting(false);
    }
  };

  const runVisionTest = async () => {
    const version = revision.current.tests;
    setVisionTesting(true);
    setVisionResult(null);
    try {
      const data = await testVisionRecognition(settings);
      if (version === revision.current.tests) setVisionResult(data);
    } catch (err) {
      console.error(err);
      if (version === revision.current.tests) setVisionResult({
        status: "error",
        error: (err as Error).message,
      });
    } finally {
      setVisionTesting(false);
    }
  };

  const fetchModels = async () => {
    if (!settings.textBaseUrl) return;
    setIsFetchingModels(true);
    try {
      const version = revision.current.text;
      const models = await fetchTextModels(settings);
      if (version !== revision.current.text) return;
      setAvailableModels(models);
    } catch (err) {
      console.error(err);
      alert("连接/获取模型失败: " + (err as Error).message);
    } finally {
      setIsFetchingModels(false);
    }
  };

  const fetchImageOptions = async () => {
    const isNovelAi = settings.imageApiType === "novelai";
    const baseUrl = isNovelAi ? settings.naiBaseUrl : settings.imageBaseUrl;

    if (!baseUrl) {
      alert("请输入服务站点地址");
      return;
    }

    setIsFetchingImageOptions(true);
    try {
      const version = revision.current.image;
      const data = await fetchImageOptionsFromApi(settings);
      if (version !== revision.current.image) return;

      if (data.models && data.models.length > 0) {
        setAvailableImageModels(data.models);
      } else {
        alert("未获取到模型列表，可以继续手动填写模型名称。");
      }

      if (data.samplers && data.samplers.length > 0) {
        setAvailableImageSamplers(data.samplers);
      }
    } catch (err) {
      console.error(err);
      alert("连接失败: " + (err as Error).message);
    } finally {
      setIsFetchingImageOptions(false);
    }
  };

  return {
    settingsOpen,
    setSettingsOpen,
    presetsOpen,
    setPresetsOpen,
    settings,
    setSettings,
    isFetchingModels,
    availableModels,
    fetchModels,
    isFetchingImageOptions,
    availableImageModels,
    availableImageSamplers,
    latencyResults,
    latencyTesting,
    runSpeedTest,
    visionResult,
    visionTesting,
    runVisionTest,
    fetchImageOptions,
    closeSettings,
  };
}
