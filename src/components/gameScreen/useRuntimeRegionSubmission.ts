import { type Dispatch, type SetStateAction } from "react";
import type { PanoramaViewState } from "../PanoramaViewer";
import { playUiSound } from "../../lib/uiFeedback";
import { type AvailableMapGridTarget } from "../../lib/worldExtensions";
import type { RegionActionPayload, MapPortalDirection, RuntimeRegionMapPlacement, VisualGenerationMode } from "../../types/game";
import { GameScreenProps } from "./GameScreen.types";
import { RegionDraft } from "./regionCapture";
import { RegionIntentMode } from "./regionPresentation";
import type { IllustratedRegionMapTile } from "../../types/game";

type Inputs = Pick<GameScreenProps, "isGenerating" | "handleRegionAction" | "currentImageUrl"> & {
  regionDraft: RegionDraft | null;
  isPlanningRegionInteraction: boolean;
  runtimeRegionExpansionMode: "normal" | "adjacent" | "child";
  currentSceneMapTile: IllustratedRegionMapTile | null;
  setRegionCaptureError: Dispatch<SetStateAction<string | null>>;
  selectedRuntimeRegionTarget: AvailableMapGridTarget | null;
  currentSceneMapSpaceId: string;
  runtimeRegionChildSpaceName: string;
  runtimeRegionPortalDirection: MapPortalDirection;
  runtimeRegionPortalLabel: string;
  runtimeRegionPortalVisibleFeature: string;
  pulseRegionIntent: (mode: RegionIntentMode) => void;
  visiblePatchCompositeUrl: GameScreenProps["currentImageUrl"];
  sceneDisplayImageUrl: GameScreenProps["currentImageUrl"];
  activeBaseImageUrl: string;
  activeImageId: string;
  readPanoramaPosition: () => PanoramaViewState;
  reviewMode: "joint" | "empty";
  runtimeRegionSize: 3 | 5 | 7;
  runtimeRegionLocationDescriptions: string[];
  stopRegionSelection: () => void;
  setRegionDraft: Dispatch<SetStateAction<RegionDraft | null>>;
  setRegionInput: Dispatch<SetStateAction<string>>;
  setSelectedRegionIntent: Dispatch<SetStateAction<RegionIntentMode | null>>;
  setStreamCollapsed: Dispatch<SetStateAction<boolean>>;
};

export function useRuntimeRegionSubmission({ reviewMode, regionDraft, isGenerating, isPlanningRegionInteraction, runtimeRegionExpansionMode, currentSceneMapTile, setRegionCaptureError, selectedRuntimeRegionTarget, currentSceneMapSpaceId, runtimeRegionChildSpaceName, runtimeRegionPortalDirection, runtimeRegionPortalLabel, runtimeRegionPortalVisibleFeature, pulseRegionIntent, handleRegionAction, visiblePatchCompositeUrl, sceneDisplayImageUrl, currentImageUrl, activeBaseImageUrl, activeImageId, readPanoramaPosition, runtimeRegionSize, runtimeRegionLocationDescriptions, stopRegionSelection, setRegionDraft, setRegionInput, setSelectedRegionIntent, setStreamCollapsed }: Inputs) {
  const submitRegionAction = (
    actionType: RegionActionPayload["actionType"],
    text: string,
    entrySceneMode?: VisualGenerationMode,
  ) => {
    if (!regionDraft || isGenerating || isPlanningRegionInteraction) return;
    const actionText = text.trim();
    if (!actionText) return;
    const isRuntimeRegionExpansion =
      actionType === "enter" && runtimeRegionExpansionMode !== "normal";
    if (isRuntimeRegionExpansion && !currentSceneMapTile) {
      setRegionCaptureError("当前场景还没有对应的绘卷图块，不能从这里创建完整新区。");
      return;
    }
    if (runtimeRegionExpansionMode === "adjacent" && !selectedRuntimeRegionTarget) {
      setRegionCaptureError("请先在真实绘卷上选择东、南、西、北的一处空地图格。");
      return;
    }
    const runtimeMapPlacement: RuntimeRegionMapPlacement | undefined = isRuntimeRegionExpansion && currentSceneMapTile
      ? runtimeRegionExpansionMode === "adjacent"
        ? {
            mode: "adjacent",
            sourceMapSpaceId: currentSceneMapSpaceId,
            sourceTileId: currentSceneMapTile.id,
            targetGridX: selectedRuntimeRegionTarget!.gridX,
            targetGridY: selectedRuntimeRegionTarget!.gridY,
          }
        : {
            mode: "child",
            sourceMapSpaceId: currentSceneMapSpaceId,
            sourceTileId: currentSceneMapTile.id,
            childSpaceName: runtimeRegionChildSpaceName.trim(),
            portalDirection: runtimeRegionPortalDirection,
            portalLabel: runtimeRegionPortalLabel.trim(),
            portalVisibleFeature: runtimeRegionPortalVisibleFeature.trim(),
          }
      : undefined;
    playUiSound("confirm");
    pulseRegionIntent(actionType as RegionIntentMode);
    void Promise.resolve(
      handleRegionAction({
        actionType,
        actionText,
        entrySceneMode: actionType === "enter" ? entrySceneMode || "natural_panorama" : undefined,
        regionImage: regionDraft.regionImage,
        fullImage: regionDraft.fullImage,
        markedImage: regionDraft.markedImage,
        visibleImageUrl: visiblePatchCompositeUrl || sceneDisplayImageUrl || currentImageUrl,
        activeImageUrl: activeBaseImageUrl,
        activeImageId,
        regionImageSize: regionDraft.regionImageSize,
        selection: regionDraft.selection,
        worldPosition: regionDraft.worldPosition,
        worldBounds: regionDraft.worldBounds,
        worldOutline: regionDraft.worldOutline,
        viewState: readPanoramaPosition(),
        runtimeRegionOptions:
          runtimeMapPlacement
            ? {
                size: runtimeRegionSize,
                reviewMode,
                newCharacterCount: 0,
                newCharacterDescription: "",
                locationDescriptions: Array.from(
                  { length: runtimeRegionSize },
                  (_, index) => runtimeRegionLocationDescriptions[index]?.trim() || "",
                ),
                reviewCharacterDesigns: false,
                fastProgressive: true,
                mapPlacement: runtimeMapPlacement,
              }
            : undefined,
      }),
    );
    stopRegionSelection();
    setRegionDraft(null);
    setRegionInput("");
    setSelectedRegionIntent(null);
    setStreamCollapsed(false);
  };

  return { submitRegionAction };
}
