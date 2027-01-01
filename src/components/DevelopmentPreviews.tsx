import { lazy, type ComponentType } from "react";

// Only the selected development route should load its preview and assets.
export const developmentPreviews: Record<string, ComponentType> = import.meta.env.DEV ? {
  "/character-animation": lazy(() =>
    import("./CharacterAnimationStudio").then(m => ({ default: m.CharacterAnimationStudio })),
  ),
  "/character-touch-lab": lazy(() =>
    import("./CharacterTouchLab").then(m => ({ default: m.CharacterTouchLab })),
  ),
  "/runtime-region-text-preview": lazy(() =>
    import("./RuntimeRegionTextPreview").then(m => ({ default: m.RuntimeRegionTextPreview })),
  ),
  "/ai-call-audit": lazy(() =>
    import("./AiCallAuditPreview").then(m => ({ default: m.AiCallAuditPreview })),
  ),
  "/creative-world-plan-audit": lazy(() =>
    import("./CreativeWorldPlanAuditPreview").then(m => ({ default: m.CreativeWorldPlanAuditPreview })),
  ),
  "/panorama-provider-ab": lazy(() =>
    import("./PanoramaProviderAbViewer").then(m => ({ default: m.PanoramaProviderAbViewer })),
  ),
  "/panorama-resolution-ab": lazy(() =>
    import("./PanoramaResolutionAbViewer").then(m => ({ default: m.PanoramaResolutionAbViewer })),
  ),
  "/character-presence-reverse-360": lazy(() =>
    import("./CharacterPresenceReverse360Preview").then(m => ({ default: m.CharacterPresenceReverse360Preview })),
  ),
  "/character-mask-llm-360": lazy(() =>
    import("./CharacterMaskLlm360Preview").then(m => ({ default: m.CharacterMaskLlm360Preview })),
  ),
  "/character-simple-state-360": lazy(() =>
    import("./CharacterSimpleState360Preview").then(m => ({ default: m.CharacterSimpleState360Preview })),
  ),
  "/shrine-scene-aware-multi-360": lazy(() =>
    import("./ShrineSceneAwareMulti360Preview").then(m => ({ default: m.ShrineSceneAwareMulti360Preview })),
  ),
  "/five-region-action-guide-360": lazy(() =>
    import("./FiveRegionActionGuide360Preview").then(m => ({ default: m.FiveRegionActionGuide360Preview })),
  ),
  "/gpt-image-25-panorama": lazy(() =>
    import("./GptImage25PanoramaPreview").then(m => ({ default: m.GptImage25PanoramaPreview })),
  ),
  "/gpt-image-25-shrine-panorama": lazy(() =>
    import("./GptImage25ShrinePanoramaPreview").then(m => ({ default: m.GptImage25ShrinePanoramaPreview })),
  ),
  "/panorama-prompt-repair": lazy(() =>
    import("./PanoramaPromptRepairPreview").then(m => ({ default: m.PanoramaPromptRepairPreview })),
  ),
  "/gpt-image-25-shrine-repaired-panorama": lazy(() =>
    import("./GptImage25ShrineRepairedPanoramaPreview").then(m => ({ default: m.GptImage25ShrineRepairedPanoramaPreview })),
  ),
  "/gpt-image-25-shrine-strict-legacy-panorama": lazy(() =>
    import("./GptImage25StrictLegacyPanoramaPreview").then(m => ({ default: m.GptImage25StrictLegacyPanoramaPreview })),
  ),
  "/gpt-image-25-shrine-region-fifth-step-360": lazy(() =>
    import("./GptImage25ShrineRegionFifthStep360Preview").then(m => ({ default: m.GptImage25ShrineRegionFifthStep360Preview })),
  ),
  "/gpt-image-25-minimal-panorama": lazy(() =>
    import("./GptImage25MinimalPanoramaPreview").then(m => ({ default: m.GptImage25MinimalPanoramaPreview })),
  ),
  "/tokenstation-shrine-formal-model-ab": lazy(() =>
    import("./TokenStationShrineFormalModelAbPreview").then(m => ({ default: m.TokenStationShrineFormalModelAbPreview })),
  ),
  "/tokenstation-panorama-repeat-ab": lazy(() =>
    import("./TokenStationPanoramaRepeatAbPreview").then(m => ({ default: m.TokenStationPanoramaRepeatAbPreview })),
  ),
  "/ahri-flare-panorama-comparison": lazy(() =>
    import("./AhriFlarePanoramaComparisonPreview").then(m => ({ default: m.AhriFlarePanoramaComparisonPreview })),
  ),
  "/video-recording": lazy(() =>
    import("./VideoRecordingWorkbench").then(m => ({ default: m.VideoRecordingWorkbench })),
  ),
} : {};
