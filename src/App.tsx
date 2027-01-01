import { CreationReviews, ResidentPlanner } from "./components/CreationReviews";
import { withResidentAnimations } from "./lib/residentProduction";
import { readTabView, rememberTabView } from "./lib/viewPreferences";
import { developmentPreviews } from "./components/DevelopmentPreviews";
import { useState, useEffect, useRef, useCallback, useMemo, lazy, Suspense, type ComponentProps } from "react";
import { HomeScreen } from "./components/HomeScreen";
import { LoadingScreen } from "./components/LoadingScreen";
import { DeferredPanel } from "./components/DeferredPanel";
import { duplicateWorldSave } from "./lib/api";
import { isAutoOpeningScene } from "./lib/scenarioDefaults";
import { pickBestInitialOpeningScene } from "./lib/worldCardView";
import { builtInScenarios } from "./data/defaultScenarios";
import {
  loadScenarios,
  loadScenariosFromLocalProjectLibrary,
  mergeScenarioLibraries,
  saveScenarios,
} from "./lib/storage";
import { quickCharacterCatalog, quickCharacterProfileIndex } from "./lib/quickCharacterProfiles";
import { worldCharacterToScenarioProfile } from "./lib/worldCharacters";
import { useFullscreen } from "./hooks/useFullscreen";
import { useLoaderTexts } from "./hooks/useLoaderTexts";
import { useScenarioEditor } from "./hooks/useScenarioEditor";
import { useSceneSession } from "./hooks/useSceneSession";
import { useSettingsPanel } from "./hooks/useSettingsPanel";
import type { Scenario, WorldSaveData, WorldCharacterState, WorldPortraitStageSettings } from "./types/game";

const PresetsModal = lazy(() => import("./components/PresetsModal").then(m => ({ default: m.PresetsModal })));
const SettingsModal = lazy(() => import("./components/SettingsModal").then(m => ({ default: m.SettingsModal })));
const loadEditor = () => import("./components/ScenarioEditorModal");
const loadGameScreen = () => import("./components/GameScreen");
const preloadGameScreen = () => {
  void loadGameScreen().catch((error) => {
    console.warn("游戏画面预加载失败，将在进入时重试：", error);
  });
};

// Keep imports off the home screen. When the game code is ready, mount the
// panorama immediately without waiting for Suspense to reveal a new screen.
type GameModule = Awaited<ReturnType<typeof loadGameScreen>>;
function GameScreen(props: ComponentProps<GameModule["GameScreen"]>) {
  const [game, setGame] = useState<GameModule | null>(null);
  useEffect(() => {
    let active = true;
    loadGameScreen().then(module => { if (active) setGame(module); }, error => {
      if (active) setGame(() => { throw error; });
    });
    return () => { active = false; };
  }, []);
  if (!game) return (
    <div className="wg-shell-bg flex min-h-screen items-center justify-center bg-bg-dark text-sm text-border-gold" role="status" aria-live="polite">
      正在准备场景画面…
    </div>
  );
  return <game.GameScreen {...props} />;
}

const ScenarioEditorModal = lazy(() => loadEditor().then(module => ({default: module.ScenarioEditorModal})));
const ExpeditionDemo = import.meta.env.DEV ? lazy(() => import("./expedition/ExpeditionDemo")) : null;
const SELECTED_SCENARIO_STORAGE_KEY = "avgSelectedScenarioId";

const HingedBoxExperiment = import.meta.env.DEV ? lazy(() =>
  import("./components/HingedBoxExperiment").then((module) => ({ default: module.HingedBoxExperiment })),
) : null;
const CharacterModuleExperiment = import.meta.env.DEV ? lazy(() =>
  import("./components/CharacterModuleExperiment").then((module) => ({ default: module.CharacterModuleExperiment })),
) : null;
const PanoramaFactorialPreview = import.meta.env.DEV ? lazy(() =>
  import("./components/PanoramaFactorialPreview").then((module) => ({ default: module.PanoramaFactorialPreview })),
) : null;
const loadCreationWorkspace = () => import("./components/WorldCreationWorkspace");
const WorldCreationWorkspace = lazy(() =>
  loadCreationWorkspace().then((module) => ({ default: module.WorldCreationWorkspace })),
);
function characterDossierLookupKey(value: unknown) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s"'“”‘’《》<>【】[\]（）()]+/g, "");
}

function getCharacterPortraitStageSettings(
  record: Record<string, WorldPortraitStageSettings> | undefined,
  character: Pick<WorldCharacterState, "id" | "name" | "profileId">,
) {
  if (!record) return undefined;
  const rawKeys = [character.id, character.profileId, character.name]
    .map((value) => String(value || "").trim())
    .filter(Boolean);
  const keys = Array.from(
    new Set([
      ...rawKeys.map(characterDossierLookupKey).filter(Boolean),
      ...rawKeys,
    ]),
  );
  return keys.map((key) => record[key]).find(Boolean);
}

// --- Component ---
export default function App() {
  return (
    <Suspense fallback={<div className="wg-shell-bg flex min-h-screen items-center justify-center bg-bg-dark text-sm text-border-gold" role="status">正在加载…</div>}>
      <AppRoute />
    </Suspense>
  );
}

function AppRoute() {
  if (import.meta.env.DEV && window.location.pathname === "/expedition-demo") {
    return <Suspense fallback={<div style={{ padding: 32, color: "#e1bb7a", background: "#111b1e", minHeight: "100vh" }}>正在打开城镇远行…</div>}><ExpeditionDemo /></Suspense>;
  }
  const Preview = developmentPreviews[window.location.pathname];
  if (Preview) return <Preview />;
  const panoramaFactorialSampleId = new URLSearchParams(window.location.search).get(
    "factorialPanorama",
  );
  if (PanoramaFactorialPreview && panoramaFactorialSampleId) {
    return <PanoramaFactorialPreview requestedId={panoramaFactorialSampleId} />;
  }
  const experiment = new URLSearchParams(window.location.search).get("experiment");
  if (HingedBoxExperiment && experiment === "hinged-box") {
    return <HingedBoxExperiment />;
  }
  if (CharacterModuleExperiment && experiment === "character-modules") {
    return <CharacterModuleExperiment />;
  }

  return <GameApp />;
}

function GameApp() {
  const [isCompletingScenario, setIsCompletingScenario] = useState(false);
  const { isFullscreen, toggleFullscreen } = useFullscreen();

  const [scenarios, setScenarios] = useState<Scenario[]>(() =>
    loadScenarios(builtInScenarios, { persistMigrations: false }),
  );
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(
    () => readTabView(SELECTED_SCENARIO_STORAGE_KEY) || builtInScenarios[0].id,
  );

  const scenarioEditor = useScenarioEditor({
    scenarios,
  });
  const { viewingScenario, setViewingScenario } = scenarioEditor;
  const recordingScenarioId = import.meta.env.DEV
    ? new URLSearchParams(window.location.search).get("recordingScenario")
    : null;
  const openedRecordingScenarioRef = useRef<string | null>(null);
  const libraryLoadRef = useRef<ReturnType<typeof loadScenariosFromLocalProjectLibrary> | null>(null);
  const [scenarioLibraryReady, setScenarioLibraryReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    libraryLoadRef.current ??= loadScenariosFromLocalProjectLibrary(builtInScenarios);
    void libraryLoadRef.current
      .then((diskScenarios) => {
        if (cancelled) return;
        if (diskScenarios?.length) {
          setScenarios((current) => mergeScenarioLibraries(current, diskScenarios, scenarios));
          return;
        }
        if (diskScenarios === null) saveScenarios(scenarios);
      })
      .catch((error) => {
        console.warn("Could not load the local project library:", error);
      })
      .finally(() => {
        if (cancelled) return;
        // Strict Mode shares the in-flight read. Once mounted, the state owns
        // the current cards and the initial result must not pin replaced ones.
        libraryLoadRef.current = null;
        setScenarioLibraryReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!recordingScenarioId || openedRecordingScenarioRef.current === recordingScenarioId) return;
    const scenario = scenarios.find((item) => item.id === recordingScenarioId);
    if (!scenario) return;
    // The URL opens a project once; subsequent navigation belongs to the player.
    openedRecordingScenarioRef.current = recordingScenarioId;
    setSelectedScenarioId(scenario.id);
    setViewingScenario(scenario);
  }, [recordingScenarioId, scenarios, setViewingScenario, viewingScenario?.id]);

  useEffect(() => {
    rememberTabView(SELECTED_SCENARIO_STORAGE_KEY, selectedScenarioId);
  }, [selectedScenarioId]);

  const {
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
  } = useSettingsPanel();
  const gameSession = useSceneSession({
    scenarios,
    selectedScenarioId,
    settings,
    setSelectedScenarioId,
  });
  const displayedScenario = useMemo(() => gameSession.activeScenario &&
    withResidentAnimations(gameSession.activeScenario, gameSession.worldCharacters),
    [gameSession.activeScenario, gameSession.worldCharacters]);
  const [creationMode, setCreationMode] = useState(() => readTabView("worldCreationMode") === "1");
  const loadInMode = async (save: WorldSaveData, create = false) => {
    if (create) {
      void loadCreationWorkspace().catch((error) => console.warn("创造模式预加载失败：", error));
    } else {
      preloadGameScreen();
    }
    await gameSession.loadWorldSave(save);
    rememberTabView("worldCreationMode", create ? "1" : "0");
    setCreationMode(create);
  };
  const leaveWorld = () => {
    rememberTabView("worldCreationMode", null);
    setCreationMode(false);
    gameSession.goHome();
  };
  const { getLoaderTexts } = useLoaderTexts(
    scenarios, selectedScenarioId, settings, gameSession.gameState !== "home",
  );
  const startInitialWorld = useCallback(
    (scenario: Scenario, journey?: import("../shared/journey").Journey, narratorPreference?: string) => {
      preloadGameScreen();
      rememberTabView("worldCreationMode", null);
      setCreationMode(false);
      setSelectedScenarioId(scenario.id);
      const opening = pickBestInitialOpeningScene(scenario);
      if (opening) {
        gameSession.startOpeningScene(scenario, opening.id, { preferStartingLocation: true, journey, narratorPreference });
        return;
      }
      void gameSession.handleAction("START_INITIAL_ROUND", true, scenario);
    },
    [gameSession.handleAction, gameSession.startOpeningScene],
  );
  const loadWorldSaveFromUrl = gameSession.loadWorldSave;
  const urlLoadedSaveIdRef = useRef<string | null>(null);

  useEffect(() => {
    const saveId = new URLSearchParams(window.location.search).get("loadSave");
    if (!scenarioLibraryReady || !saveId || urlLoadedSaveIdRef.current === saveId) return;

    let cancelled = false;
    preloadGameScreen();
    duplicateWorldSave(saveId, undefined, "server")
      .then((save) => {
        if (cancelled) return;
        return loadWorldSaveFromUrl(save).then(() => {
          urlLoadedSaveIdRef.current = saveId;
          const currentUrl = new URL(window.location.href);
          if (currentUrl.searchParams.get("loadSave") === saveId) {
            currentUrl.searchParams.delete("loadSave");
            if (currentUrl.searchParams.get("openMap") === "1") {
              gameSession.setSceneMapOpen(true);
              currentUrl.searchParams.delete("openMap");
            }
            window.history.replaceState(
              window.history.state,
              "",
              `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`,
            );
          }
        });
      })
      .catch((error) => {
        console.error("Failed to load world save from URL:", error);
      });

    return () => {
      cancelled = true;
    };
  }, [gameSession.setSceneMapOpen, loadWorldSaveFromUrl, scenarioLibraryReady]);

  const [settingsTab, setSettingsTab] = useState<"text" | "image" | "interface">("interface");
  const settingsModal = (
    <DeferredPanel open={settingsOpen}>
      <SettingsModal
        initialSection={settingsTab}
        settings={settings}
        settingsOpen={settingsOpen}
        setSettings={setSettings}
        isFetchingModels={isFetchingModels}
        availableModels={availableModels}
        fetchModels={fetchModels}
        isFetchingImageOptions={isFetchingImageOptions}
        availableImageModels={availableImageModels}
        availableImageSamplers={availableImageSamplers}
        latencyResults={latencyResults}
        latencyTesting={latencyTesting}
        runSpeedTest={runSpeedTest}
        visionResult={visionResult}
        visionTesting={visionTesting}
        runVisionTest={runVisionTest}
        fetchImageOptions={fetchImageOptions}
        closeSettings={closeSettings}
      />
    </DeferredPanel>
  );

  const openSettings = (tab: "interface" | "text" | "image" = "interface") => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };

  const presetsModal = (
    <DeferredPanel open={presetsOpen}>
      <PresetsModal
        presetsOpen={presetsOpen}
        setPresetsOpen={setPresetsOpen}
        settings={settings}
        setSettings={setSettings}
      />
    </DeferredPanel>
  );

  const getReusableCharacterProfiles = useMemo(
    () => quickCharacterCatalog(scenarios, gameSession.activeScenario?.id),
    [scenarios, gameSession.activeScenario?.id],
  );

  const writeCharacterDossierToScenario = useCallback(
    (character: WorldCharacterState) => {
      setScenarios((current) => {
        const updated = current.map((scenario) => {
          if (scenario.id !== gameSession.activeScenario?.id) return scenario;
          const existingProfiles = scenario.characterProfiles || [];
          const existingIndex = quickCharacterProfileIndex(existingProfiles, character);
          const existing =
            existingIndex >= 0 ? existingProfiles[existingIndex] : undefined;
          const portraitStageSettings = getCharacterPortraitStageSettings(
            gameSession.worldExtensions?.portraitStageSettingsByCharacterKey,
            character,
          );
          const nextProfile = worldCharacterToScenarioProfile(character, existing, {
            portraitStageSettings,
          });
          const nextProfiles =
            existingIndex >= 0
              ? existingProfiles.map((profile, index) =>
                  index === existingIndex ? nextProfile : profile,
                )
              : [...existingProfiles, nextProfile];
          return {
            ...scenario,
            characterProfiles: nextProfiles,
          };
        });
        saveScenarios(updated, gameSession.activeScenario?.id);
        return updated;
      });
    },
    [
      gameSession.activeScenario?.id,
      gameSession.worldExtensions?.portraitStageSettingsByCharacterKey,
    ],
  );

  const loadingEditor = (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 text-sm text-white/70" role="status">
      正在打开创作台…
    </div>
  );
  const scenarioEditorModal = !viewingScenario ? null : !scenarioEditor.editorFieldsReady ? loadingEditor : (
    <Suspense fallback={loadingEditor}>
      <ScenarioEditorModal
        onOpenSettings={() => setSettingsOpen(true)}
        viewingScenario={viewingScenario}
        latestScenariosRef={scenarioEditor.latestScenariosRef}
        editingProjectIdRef={scenarioEditor.editingProjectIdRef}
        setViewingScenario={setViewingScenario}
        scenarios={scenarios}
        setScenarios={setScenarios}
        selectedScenarioId={selectedScenarioId}
        setSelectedScenarioId={setSelectedScenarioId}
        editCreativeWish={scenarioEditor.editCreativeWish}
        setEditCreativeWish={scenarioEditor.setEditCreativeWish}
        editWorldSourceMode={scenarioEditor.editWorldSourceMode}
        setEditWorldSourceMode={scenarioEditor.setEditWorldSourceMode}
        editWorldSourceName={scenarioEditor.editWorldSourceName}
        setEditWorldSourceName={scenarioEditor.setEditWorldSourceName}
        editWorldSpaceStructure={scenarioEditor.editWorldSpaceStructure}
        setEditWorldSpaceStructure={scenarioEditor.setEditWorldSpaceStructure}
        editWorldCharacterStructure={scenarioEditor.editWorldCharacterStructure}
        setEditWorldCharacterStructure={scenarioEditor.setEditWorldCharacterStructure}
        editRegionCount={scenarioEditor.editRegionCount}
        setEditRegionCount={scenarioEditor.setEditRegionCount}
        editCharacterCount={scenarioEditor.editCharacterCount}
        setEditCharacterCount={scenarioEditor.setEditCharacterCount}
        editCharacterRoster={scenarioEditor.editCharacterRoster}
        setEditCharacterRoster={scenarioEditor.setEditCharacterRoster}
        editCreativePlanText={scenarioEditor.editCreativePlanText}
        setEditCreativePlanText={scenarioEditor.setEditCreativePlanText}
        editCreativeRevision={scenarioEditor.editCreativeRevision}
        setEditCreativeRevision={scenarioEditor.setEditCreativeRevision}
        editGameplayLoops={scenarioEditor.editGameplayLoops}
        setEditGameplayLoops={scenarioEditor.setEditGameplayLoops}
        editSelectedGameplayLoopId={scenarioEditor.editSelectedGameplayLoopId}
        setEditSelectedGameplayLoopId={scenarioEditor.setEditSelectedGameplayLoopId}
        editTitle={scenarioEditor.editTitle}
        setEditTitle={scenarioEditor.setEditTitle}
        editDesc={scenarioEditor.editDesc}
        setEditDesc={scenarioEditor.setEditDesc}
        editPlayerIdentity={scenarioEditor.editPlayerIdentity}
        setEditPlayerIdentity={scenarioEditor.setEditPlayerIdentity}
        editStartingLocation={scenarioEditor.editStartingLocation}
        setEditStartingLocation={scenarioEditor.setEditStartingLocation}
        editSeedLocationsText={scenarioEditor.editSeedLocationsText}
        setEditSeedLocationsText={scenarioEditor.setEditSeedLocationsText}
        editMapRegions={scenarioEditor.editMapRegions}
        setEditMapRegions={scenarioEditor.setEditMapRegions}
        editPresetLocations={scenarioEditor.editPresetLocations}
        setEditPresetLocations={scenarioEditor.setEditPresetLocations}
        editMainObjective={scenarioEditor.editMainObjective}
        setEditMainObjective={scenarioEditor.setEditMainObjective}
        editEconomyGuide={scenarioEditor.editEconomyGuide}
        setEditEconomyGuide={scenarioEditor.setEditEconomyGuide}
        editCurrencyName={scenarioEditor.editCurrencyName}
        setEditCurrencyName={scenarioEditor.setEditCurrencyName}
        editStartingMoney={scenarioEditor.editStartingMoney}
        setEditStartingMoney={scenarioEditor.setEditStartingMoney}
        editLocationDesignGuide={scenarioEditor.editLocationDesignGuide}
        setEditLocationDesignGuide={scenarioEditor.setEditLocationDesignGuide}
        editDialogueStyleGuide={scenarioEditor.editDialogueStyleGuide}
        setEditDialogueStyleGuide={scenarioEditor.setEditDialogueStyleGuide}
        editPrompt={scenarioEditor.editPrompt}
        setEditPrompt={scenarioEditor.setEditPrompt}
        editImage={scenarioEditor.editImage}
        setEditImage={scenarioEditor.setEditImage}
        editImagePrompt={scenarioEditor.editImagePrompt}
        setEditImagePrompt={scenarioEditor.setEditImagePrompt}
        editIllustratedMapArtGuide={scenarioEditor.editIllustratedMapArtGuide}
        editIllustratedMapArtReferenceImage={scenarioEditor.editIllustratedMapArtReferenceImage}
        setEditIllustratedMapArtReferenceImage={scenarioEditor.setEditIllustratedMapArtReferenceImage}
        setEditIllustratedMapArtGuide={scenarioEditor.setEditIllustratedMapArtGuide}
        editIllustratedMapStyleReferenceImage={scenarioEditor.editIllustratedMapStyleReferenceImage}
        setEditIllustratedMapStyleReferenceImage={scenarioEditor.setEditIllustratedMapStyleReferenceImage}
        editCharacterArtGuide={scenarioEditor.editCharacterArtGuide}
        setEditCharacterArtGuide={scenarioEditor.setEditCharacterArtGuide}
        editSceneConceptPrompt={scenarioEditor.editSceneConceptPrompt}
        setEditSceneConceptPrompt={scenarioEditor.setEditSceneConceptPrompt}
        editCharacterConceptPrompt={scenarioEditor.editCharacterConceptPrompt}
        setEditCharacterConceptPrompt={scenarioEditor.setEditCharacterConceptPrompt}
        editSceneStyleReferenceImage={scenarioEditor.editSceneStyleReferenceImage}
        setEditSceneStyleReferenceImage={scenarioEditor.setEditSceneStyleReferenceImage}
        editCharacterStyleReferenceImage={scenarioEditor.editCharacterStyleReferenceImage}
        setEditCharacterStyleReferenceImage={scenarioEditor.setEditCharacterStyleReferenceImage}
        editSceneConceptImage={scenarioEditor.editSceneConceptImage}
        setEditSceneConceptImage={scenarioEditor.setEditSceneConceptImage}
        editCharacterConceptImage={scenarioEditor.editCharacterConceptImage}
        setEditCharacterConceptImage={scenarioEditor.setEditCharacterConceptImage}
        editCharacterArtStyleReferences={scenarioEditor.editCharacterArtStyleReferences}
        setEditCharacterArtStyleReferences={scenarioEditor.setEditCharacterArtStyleReferences}
        editStyleReferenceImages={scenarioEditor.editStyleReferenceImages}
        setEditStyleReferenceImages={scenarioEditor.setEditStyleReferenceImages}
        editCharacterProfiles={scenarioEditor.editCharacterProfiles}
        setEditCharacterProfiles={scenarioEditor.setEditCharacterProfiles}
        editParagraphCount={scenarioEditor.editParagraphCount}
        editOpening={scenarioEditor.editOpening}
        editOpeningSceneBlueprint={scenarioEditor.editOpeningSceneBlueprint}
        setEditOpeningSceneBlueprint={scenarioEditor.setEditOpeningSceneBlueprint}
        editOpeningFirstMomentEvent={scenarioEditor.editOpeningFirstMomentEvent}
        setEditOpeningFirstMomentEvent={scenarioEditor.setEditOpeningFirstMomentEvent}
        editCustomRound={scenarioEditor.editCustomRound}
        editStatusPanel={scenarioEditor.editStatusPanel}
        setEditStatusPanel={scenarioEditor.setEditStatusPanel}
        editEquipmentSlots={scenarioEditor.editEquipmentSlots}
        setEditEquipmentSlots={scenarioEditor.setEditEquipmentSlots}
        editItemDefinitions={scenarioEditor.editItemDefinitions}
        setEditItemDefinitions={scenarioEditor.setEditItemDefinitions}
        editInitialInventoryText={scenarioEditor.editInitialInventoryText}
        setEditInitialInventoryText={scenarioEditor.setEditInitialInventoryText}
        editInitialQuestsText={scenarioEditor.editInitialQuestsText}
        setEditInitialQuestsText={scenarioEditor.setEditInitialQuestsText}
        editInitialCluesText={scenarioEditor.editInitialCluesText}
        setEditInitialCluesText={scenarioEditor.setEditInitialCluesText}
        isCompletingScenario={isCompletingScenario}
        setIsCompletingScenario={setIsCompletingScenario}
        saveScenarios={saveScenarios}
        handleAction={gameSession.handleAction}
        preloadGameScreen={preloadGameScreen}
        startOpeningScene={gameSession.startOpeningScene}
        settings={settings}
      />
    </Suspense>
  );

  if (recordingScenarioId || gameSession.gameState === "home") {
    return (
      <HomeScreen
        preloadGameScreen={preloadGameScreen}
        preloadEditor={loadEditor}
        scenarios={scenarios}
        setScenarios={setScenarios}
        selectedScenarioId={selectedScenarioId}
        setSelectedScenarioId={setSelectedScenarioId}
        setViewingScenario={setViewingScenario}
        isFullscreen={isFullscreen}
        toggleFullscreen={toggleFullscreen}
        settingsOpen={settingsOpen}
        hideGuide={Boolean(recordingScenarioId || viewingScenario || presetsOpen)}
        openSettings={() => openSettings()}
        openPresets={() => setPresetsOpen(true)}
        saveScenarios={saveScenarios}
        loadWorldSave={save => loadInMode(save)}
        editWorldSave={save => loadInMode(save, true)}
        configureModel={openSettings}
        startInitialWorld={startInitialWorld}
        scenarioEditorModal={scenarioEditorModal}
        settingsModal={settingsModal}
        presetsModal={presetsModal}
        settings={settings}
        setSettings={setSettings}
      />
    );
  }

  if (gameSession.gameState === "generating_intro" || !gameSession.currentScene) {
    return (
      <>
        <LoadingScreen
          error={gameSession.sceneGenerationError}
          isRetrying={gameSession.isGenerating}
          onRetry={gameSession.retryInitialScene}
          onHome={gameSession.goHome}
          onOpenSettings={() => openSettings()}
        />
        {settingsModal}
      </>
    );
  }

  const creatorPreviewSession =
    import.meta.env.DEV &&
    new URLSearchParams(window.location.search).get("creatorScenePreview") === "1";

  if (creationMode) return <>
    <WorldCreationWorkspace session={gameSession} onExit={leaveWorld} />
    <CreationReviews desk={gameSession.reviewDesk} />
  </>;

  return (
    <>
    <ResidentPlanner.Provider value={gameSession.startResidentDesign}>
    <GameScreen
      currentScene={gameSession.currentScene}
      currentSegmentIndex={gameSession.currentSegmentIndex}
      inputValue={gameSession.inputValue}
      setInputValue={gameSession.setInputValue}
      isGenerating={gameSession.isGenerating}
      generationPhase={gameSession.generationPhase}
      backgroundTasks={gameSession.backgroundTasks}
      addBackgroundTask={gameSession.addBackgroundTask}
      updateBackgroundTask={gameSession.updateBackgroundTask}
      focusBackgroundTask={gameSession.focusBackgroundTask}
      dismissBackgroundTask={gameSession.dismissBackgroundTask}
      isImageRefreshing={gameSession.isImageRefreshing}
      imageRefreshError={gameSession.imageRefreshError}
      choiceFeedback={gameSession.choiceFeedback}
      setChoiceFeedback={gameSession.setChoiceFeedback}
      storyLog={gameSession.storyLog}
      sceneHistory={gameSession.sceneHistory}
      scenesById={gameSession.scenesById}
      currentSceneId={gameSession.currentSceneId}
      sceneMapNodes={gameSession.sceneMapNodes}
      sceneMapEdges={gameSession.sceneMapEdges}
      sceneMapOpen={gameSession.sceneMapOpen}
      setSceneMapOpen={gameSession.setSceneMapOpen}
      logOpen={gameSession.logOpen}
      setLogOpen={gameSession.setLogOpen}
      actionPanelOpen={gameSession.actionPanelOpen}
      setActionPanelOpen={gameSession.setActionPanelOpen}
      currentImageUrl={gameSession.currentImageUrl}
      isFullscreen={isFullscreen}
      toggleFullscreen={toggleFullscreen}
      settings={settings}
      settingsOpen={settingsOpen}
      setSettings={setSettings}
      openSettings={openSettings}
      goHome={leaveWorld}
      settingsModal={settingsModal}
      getLoaderTexts={getLoaderTexts}
      handleAction={gameSession.handleAction}
      createCharacterActivityPlace={gameSession.createCharacterActivityPlace}
      handleOptionAction={gameSession.handleOptionAction}
      handleRegionAction={gameSession.handleRegionAction}
      generateCharacterStatePackage={gameSession.generateCharacterStatePackageForCurrentScene}
      placeCreationCharacter={gameSession.placeCreationCharacter}
      addDialogueHotspot={gameSession.addDialogueHotspot}
      sendDialogueHotspotMessage={gameSession.sendDialogueHotspotMessage}
      requestInteractionCg={gameSession.requestInteractionCg}
      finishDialogueHotspotInteraction={gameSession.finishDialogueHotspotInteraction}
      resolveSceneEventTurn={gameSession.resolveSceneEventTurn}
      activateHotspot={gameSession.activateHotspot}
      activateWorldCharacterHotspotState={gameSession.activateWorldCharacterHotspotState}
      revisitScene={gameSession.revisitScene}
      refreshSceneVersion={gameSession.refreshSceneVersion}
      setActiveImage={gameSession.setActiveImage}
      renameImageVariant={gameSession.renameImageVariant}
      updateHotspot={gameSession.updateHotspot}
      deleteHotspot={gameSession.deleteHotspot}
      pickUpHotspot={gameSession.pickUpHotspot}
      performInventoryItemAction={gameSession.performInventoryItemAction}
      transferSharedStorageItem={gameSession.transferSharedStorageItem}
      performGameplayRuleAction={gameSession.performGameplayRuleAction}
      restAtCurrentScene={gameSession.restAtCurrentScene}
      passWorldTime={gameSession.passWorldTime}
      promoteWorldCharacter={gameSession.promoteWorldCharacter}
      updateWorldCharacterDossier={gameSession.updateWorldCharacterDossier}
      setCharacterFollowingPlayer={gameSession.setCharacterFollowingPlayer}
      activeWorldSaveId={gameSession.activeWorldSaveId}
      activeWorldSaveName={gameSession.activeWorldSaveName}
      lastWorldSavedAt={gameSession.lastWorldSavedAt}
      worldSaveStatus={gameSession.worldSaveStatus}
      saveCurrentWorld={gameSession.saveCurrentWorld}
      activeScenario={displayedScenario}
      statusValues={gameSession.statusValues}
      statusLog={gameSession.statusLog}
      worldCharacters={gameSession.worldCharacters}
      worldState={gameSession.worldState}
      commitInvitation={gameSession.commitInvitation}
      mergeLiveWorldEvents={gameSession.mergeLiveWorldEvents}
      setLiveWorldEventStatus={gameSession.setLiveWorldEventStatus}
      markOpeningScenePlayed={gameSession.markOpeningScenePlayed}
      pendingQuestOffer={gameSession.pendingQuestOffer}
      acceptPendingQuestOffer={gameSession.acceptPendingQuestOffer}
      rejectPendingQuestOffer={gameSession.rejectPendingQuestOffer}
      worldExtensions={gameSession.worldExtensions}
      updateWorldExtensions={gameSession.updateWorldExtensions}
      eventBoard={gameSession.eventBoard}
      activeDirectedEvent={gameSession.eventBoard.activeDirectedEvent || null}
      runtimeEventPerformanceCue={gameSession.runtimeEventPerformanceCue}
      startRuntimeEventMine={gameSession.startRuntimeEventMine}
      consumeRuntimeEventPerformanceCue={gameSession.consumeRuntimeEventPerformanceCue}
      recentSceneMovements={gameSession.recentSceneMovements}
      dismissSceneMovement={gameSession.dismissSceneMovement}
      ambientWorldPulse={gameSession.ambientWorldPulse}
      dismissAmbientWorldPulse={gameSession.dismissAmbientWorldPulse}
      evaluateAndCommitStorytellerEncounter={gameSession.evaluateAndCommitStorytellerEncounter}
      pullNearbyWandererForWait={gameSession.pullNearbyWandererForWait}
      prepareStageMoveCompanions={gameSession.prepareStageMoveCompanions}
      updateDailyChronicleSettings={gameSession.updateDailyChronicleSettings}
      markDailyEventEngaged={gameSession.markDailyEventEngaged}
      planDailyChronicleDay={gameSession.planDailyChronicleDay}
      settleDailyChronicleDay={gameSession.settleDailyChronicleDay}
      completeDailySleepAndWake={gameSession.completeDailySleepAndWake}
      reviewDesk={gameSession.reviewDesk}
      writeCharacterDossierToScenario={writeCharacterDossierToScenario}
      getReusableCharacterProfiles={getReusableCharacterProfiles}
      onOpenCreatorStudio={() => {
        const matched =
          scenarios.find((item) => item.id === selectedScenarioId) ||
          scenarios.find((item) => item.id === gameSession.activeScenario.id) ||
          gameSession.activeScenario;
        setViewingScenario(matched);
      }}
      creatorPreviewSession={creatorPreviewSession}
      onExitCreatorPreview={() => {
        const scenario = scenarios.find((item) => item.id === selectedScenarioId)
          || gameSession.activeScenario;
        const url = new URL(window.location.href);
        url.searchParams.delete("creatorScenePreview");
        window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
        gameSession.goHome();
        setViewingScenario(scenario);
      }}
    />
    </ResidentPlanner.Provider>
    {scenarioEditorModal}
    </>
  );
}
