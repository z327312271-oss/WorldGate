import { useState } from "react";
import { writeWorldSave } from "../../lib/api";
import type { GeneratedWorldShareMode } from "../../lib/generatedWorldShare";
import {
  createWorldGatePackage,
  formatPackageBytes,
  triggerBlobDownload,
} from "../../lib/worldGatePackage";
import type { GameScreenProps } from "./GameScreen.types";

type WorldShareInputs = Pick<GameScreenProps, "currentScene" | "sceneHistory" | "saveCurrentWorld" | "activeScenario">;

export function useWorldShare({ currentScene, sceneHistory, saveCurrentWorld, activeScenario }: WorldShareInputs) {
  const [worldShareDialogOpen, setWorldShareDialogOpen] = useState(false);
  const [isSharingWorld, setIsSharingWorld] = useState(false);
  const [worldShareProgress, setWorldShareProgress] = useState<string | null>(null);
  const [worldShareError, setWorldShareError] = useState<string | null>(null);
  const [worldShareNotice, setWorldShareNotice] = useState<string | null>(null);

  const handleShareCurrentWorld = async (shareMode: GeneratedWorldShareMode) => {
    setIsSharingWorld(true);
    setWorldShareError(null);
    setWorldShareNotice(null);
    setWorldShareProgress("正在保存当前场景状态…");
    try {
      const save = await saveCurrentWorld({
        scenesById: {
          ...Object.fromEntries(sceneHistory.map((scene) => [scene.id, scene])),
          [currentScene.id]: currentScene,
        },
      });
      if (!save) {
        throw new Error("当前还没有可导出的世界。");
      }
      const exported = await createWorldGatePackage({
        scenario: activeScenario,
        save,
        shareMode,
        onProgress: (message) => setWorldShareProgress(message),
      });
      triggerBlobDownload(exported.blob, exported.fileName);
      const skippedHint = exported.skippedAssets > 0 ? `（跳过 ${exported.skippedAssets} 份失效素材）` : "";
      setWorldShareNotice(
        `已导出 ${exported.fileName}（${formatPackageBytes(exported.byteLength)}，含 ${exported.manifest.assets.length} 份素材）${skippedHint}`,
      );
    } catch (error) {
      console.error("Failed to export current world:", error);
      setWorldShareError((error as Error).message || "导出当前世界失败。");
    } finally {
      setIsSharingWorld(false);
      setWorldShareProgress(null);
    }
  };

  const handlePublishCurrentWorld = async () => {
    setIsSharingWorld(true);
    setWorldShareError(null);
    setWorldShareNotice(null);
    setWorldShareProgress("正在发布到公共世界…");
    try {
      const save = await saveCurrentWorld({
        scenesById: {
          ...Object.fromEntries(sceneHistory.map((scene) => [scene.id, scene])),
          [currentScene.id]: currentScene,
        },
      });
      if (!save) throw new Error("当前还没有可发布的世界。");
      const published = await writeWorldSave({
        name: save.name,
        scenarioId: save.scenarioId,
        scenarioTitle: save.scenarioTitle,
        session: save.session,
        thumbnailUrl: save.thumbnailUrl,
        storage: "server",
        publish: true,
      });
      setWorldShareNotice(`已发布到公共世界：${published.name}`);
    } catch (error) {
      console.error("Failed to publish current world:", error);
      setWorldShareError((error as Error).message || "发布公共世界失败。");
    } finally {
      setIsSharingWorld(false);
      setWorldShareProgress(null);
    }
  };

  return {
    worldShareDialogOpen,
    setWorldShareDialogOpen,
    isSharingWorld,
    setIsSharingWorld,
    worldShareProgress,
    worldShareError,
    setWorldShareError,
    worldShareNotice,
    setWorldShareNotice,
    handleShareCurrentWorld,
    handlePublishCurrentWorld,
  };
}
