import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CharacterAnimationPlayer } from "./CharacterAnimationPlayer";
import {
  DualCharacterAnimationStage,
  type DualStageZoneOverlay,
} from "./DualCharacterAnimationStage";
import {
  CHARACTER_RUNTIME,
  CHARACTER_RUNTIME_V6,
  DEFAULT_ANIMATION_SETTINGS,
  type CharacterAnimationBinding,
} from "../lib/characterAnimationAssets";
import type { ActorCapabilities } from "../lib/characterAnimation/renderer";
import type { TouchEventNotice } from "../lib/characterAnimation/touchInteractions";
import {
  buildDualPortraitPromptPreview,
  buildV6Binding,
  DEMO_DUAL_PROFILES,
  DEMO_DUAL_SCRIPTS,
  parseDualPortraitScript,
  V6_MOOD_LABELS,
  type DualPortraitBeat,
  type DualPortraitProfile,
  type DualPortraitSlot,
} from "../lib/characterAnimation/dualPortraitDirector";
import { loadSettings } from "../lib/storage";

type LabMode = "dual" | "single";

type SingleActor = {
  id: string;
  name: string;
  v5Time: string;
  v6Time: string;
};

const SINGLE_ACTORS: SingleActor[] = [
  { id: "2ac4b6c1ec9fb20f654b5ed23425ef25", name: "博丽灵梦", v5Time: "约 7.3s / 67次", v6Time: "约 6.6s / 68次（同速）" },
  { id: "7b8f5f3918ac21b583985f8ecbb26d61", name: "雾雨魔理沙", v5Time: "约 6.8s / 67次", v6Time: "约 6.0s / 68次（同速）" },
  { id: "5f166b43f417ccf6de7c535f637c291e", name: "本居小铃", v5Time: "约 7.0s / 67次", v6Time: "约 7.1s / 68次（同速）" },
];

const MOOD_PRESETS: Array<{ label: string; value: string | null; v6Only?: boolean }> = [
  { label: "平静", value: null },
  { label: "开心", value: "开心" },
  { label: "大笑", value: "大笑", v6Only: true },
  { label: "惊讶", value: "惊讶" },
  { label: "害羞", value: "害羞", v6Only: true },
  { label: "委屈", value: "委屈", v6Only: true },
  { label: "嫌弃", value: "嫌弃", v6Only: true },
  { label: "生气", value: "生气", v6Only: true },
];

const DEFAULT_LLM_PROMPTS: Record<string, string> = {
  reimu: "我今天没带香油钱，不过顺路给你带了一盒刚出炉的红豆羊羹。",
  marisa: "说起来，你书架后面那几本封面烫金的书，是不是从红魔馆「借」来的？",
  kosuzu: "我刚才在旧货摊淘到一本写满奇怪古文字的线装本，拿来给你看看。",
};

function buildDirectedLabPayload(
  profile: DualPortraitProfile,
  playerText: string,
  settings: ReturnType<typeof loadSettings>,
) {
  const charId = `lab_${profile.id}`;
  const sceneId = `lab_scene_${profile.id}`;
  const posePrompt = buildDualPortraitPromptPreview(profile);
  const autoMoods = (profile.variant.autoMoods || []).join("、");
  return {
    interactionKind: "dialogue",
    settings,
    scenarioTitle: "1+1 动态立绘实演测试",
    scenarioDescription: `角色正在${profile.sceneTitle}与玩家面对面闲聊。`,
    scenarioDialogueStyleGuide: [
      "请自然写出 4 到 5 行连贯回应（每行一句，有情绪起伏转折，体现角色鲜明活人性格，口语自然、不要客服腔、不要写旁白总结）。",
      posePrompt,
      `示例格式（直接按这种逐行输出，不要代码块、不要 JSON）：\n[平静] 第一句……\n[${profile.variant.autoMoods?.[0] || "生气"}] 第二句……\n[开心] 第三句……`,
    ].join("\n"),
    scenarioPrompt: `你正在扮演${profile.name}。${profile.personaBrief}`,
    currentScene: {
      id: sceneId,
      title: profile.sceneTitle,
      locationKey: sceneId,
      timeOfDay: "下午",
      narrativeText: `午后光线斜落在${profile.sceneTitle}，${profile.name}正在近处与你面对面说话。`,
      hotspots: [],
    },
    sceneHistory: [],
    statusValues: {},
    worldState: { timeOfDay: "下午", day: 1 },
    worldCharacters: {
      [charId]: {
        id: charId,
        name: profile.name,
        locationId: sceneId,
        locationTitle: profile.sceneTitle,
        moodState: "neutral",
        relationship: "熟识",
        relationshipValue: 35,
      },
    },
    scenarioCharacterProfiles: [
      {
        id: charId,
        name: profile.name,
        identity: profile.personaBrief,
        personality: profile.personaBrief,
        portraitVariants: [
          {
            id: `${profile.id}_base`,
            label: profile.base.label,
            mood: "平静",
            description: profile.base.summary,
          },
          {
            id: `${profile.id}_variant`,
            label: profile.variant.label,
            mood: autoMoods || "生气",
            description: profile.variant.summary,
          },
        ],
      },
    ],
    directedEvent: {
      id: `lab_evt_${profile.id}`,
      title: `与${profile.name}闲聊`,
      summary: `${profile.name}在${profile.sceneTitle}回应玩家的话。`,
      status: "active",
    },
    hotspot: {
      id: `lab_hs_${profile.id}`,
      type: "character",
      label: profile.name,
      entityKind: "character",
      entityName: profile.name,
      characterId: charId,
    },
    playerText,
    sceneEventParticipants: [
      {
        id: charId,
        kind: "character",
        name: profile.name,
        characterId: charId,
      },
    ],
    sceneEventCandidateParticipants: [],
    selectedSceneEventParticipantId: charId,
    dialogueHistory: [],
  };
}

export function CharacterTouchLab() {
  const [labMode, setLabMode] = useState<LabMode>("dual");

  // Shared stage controls
  const [profileId, setProfileId] = useState<string>(DEMO_DUAL_PROFILES[0].id);
  const [crop, setCrop] = useState<"full" | "face">("full");
  const [showZones, setShowZones] = useState(false);
  const [listening, setListening] = useState(false);
  const [notices, setNotices] = useState<TouchEventNotice[]>([]);
  const [overlay, setOverlay] = useState<DualStageZoneOverlay | null>(null);
  const listeningRef = useRef(listening);
  listeningRef.current = listening;

  // Single-mode (V5/V6 compare) states
  const [singleVersion, setSingleVersion] = useState<"v6" | "v5">("v6");
  const [singleMood, setSingleMood] = useState<string | null>(null);
  const [singleCaps, setSingleCaps] = useState<ActorCapabilities | null>(null);

  // Dual-mode (1+1 × LLM) states
  const profile = useMemo(
    () => DEMO_DUAL_PROFILES.find((p) => p.id === profileId) || DEMO_DUAL_PROFILES[0],
    [profileId],
  );
  const singleActor = useMemo(
    () => SINGLE_ACTORS.find((a) => a.id === profile.base.assetId) || SINGLE_ACTORS[0],
    [profile],
  );

  const [manualSlot, setManualSlot] = useState<DualPortraitSlot>("base");
  const [manualMood, setManualMood] = useState<string>("平静");
  const [manualOverride, setManualOverride] = useState(false);
  const [readySlots, setReadySlots] = useState({ base: false, variant: false });

  // Scripted & Live LLM playback state
  const [rawScript, setRawScript] = useState<string>(() => DEMO_DUAL_SCRIPTS[DEMO_DUAL_PROFILES[0].id][0].rawScript);
  const [activeScriptId, setActiveScriptId] = useState<string>(() => DEMO_DUAL_SCRIPTS[DEMO_DUAL_PROFILES[0].id][0].id);
  const [beatIndex, setBeatIndex] = useState<number>(0);
  const [autoPace, setAutoPace] = useState<boolean>(false);
  const [editingRaw, setEditingRaw] = useState<boolean>(false);
  const [showPromptRule, setShowPromptRule] = useState<boolean>(false);

  // Live LLM streaming state
  const [llmInput, setLlmInput] = useState<string>(() => DEFAULT_LLM_PROMPTS[DEMO_DUAL_PROFILES[0].id]);
  const [llmStreaming, setLlmStreaming] = useState<boolean>(false);
  const [llmWaitSeconds, setLlmWaitSeconds] = useState<number>(0);
  const [llmError, setLlmError] = useState<string>("");
  const [llmSourceLabel, setLlmSourceLabel] = useState<string>("内置剧本示例");
  const abortRef = useRef<AbortController | null>(null);

  const beats: DualPortraitBeat[] = useMemo(
    () => parseDualPortraitScript(rawScript, profile),
    [rawScript, profile],
  );

  const currentBeat = beats[Math.min(beatIndex, Math.max(0, beats.length - 1))] || null;
  const activeSlot: DualPortraitSlot = manualOverride ? manualSlot : (currentBeat?.slot ?? "base");
  const activeDualMood: string | null = manualOverride
    ? (manualMood === "平静" ? null : manualMood)
    : (currentBeat?.mood && currentBeat.mood !== "平静" ? currentBeat.mood : null);

  // Reset script & state cleanly when switching character
  const handleSelectProfile = useCallback((nextId: string) => {
    abortRef.current?.abort();
    setLlmStreaming(false);
    setLlmError("");
    setProfileId(nextId);
    setReadySlots({ base: false, variant: false });
    setManualOverride(false);
    setManualSlot("base");
    setManualMood("平静");
    setSingleMood(null);
    const firstScript = DEMO_DUAL_SCRIPTS[nextId]?.[0];
    if (firstScript) {
      setRawScript(firstScript.rawScript);
      setActiveScriptId(firstScript.id);
      setLlmSourceLabel(firstScript.title);
    }
    setLlmInput(DEFAULT_LLM_PROMPTS[nextId] || "");
    setBeatIndex(0);
    setAutoPace(false);
    setOverlay(null);
  }, []);

  // Auto-pace timer for beat-by-beat stage showcase
  useEffect(() => {
    if (labMode !== "dual" || !autoPace || beats.length <= 1) return;
    if (beatIndex >= beats.length - 1) {
      setAutoPace(false);
      return;
    }
    const textLen = currentBeat?.displayText.length || 18;
    const delayMs = Math.max(2200, Math.min(4400, 1400 + textLen * 62));
    const timer = window.setTimeout(() => {
      setBeatIndex((idx) => Math.min(beats.length - 1, idx + 1));
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [labMode, autoPace, beatIndex, beats.length, currentBeat?.displayText.length]);

  // Wait-seconds counter during live LLM generation
  useEffect(() => {
    if (!llmStreaming) {
      setLlmWaitSeconds(0);
      return;
    }
    const started = Date.now();
    const interval = window.setInterval(() => {
      setLlmWaitSeconds(Math.floor((Date.now() - started) / 1000));
    }, 500);
    return () => window.clearInterval(interval);
  }, [llmStreaming]);

  useEffect(() => () => abortRef.current?.abort(), []);

  // Bindings
  const dualBaseBinding = useMemo(
    () => buildV6Binding(profile.id, profile.base.assetId, "reference", CHARACTER_RUNTIME_V6, DEFAULT_ANIMATION_SETTINGS),
    [profile],
  );
  const dualVariantBinding = useMemo(
    () => buildV6Binding(profile.id, profile.variant.assetId, "variant", CHARACTER_RUNTIME_V6, DEFAULT_ANIMATION_SETTINGS),
    [profile],
  );

  const singleBinding: CharacterAnimationBinding = useMemo(() => {
    const base =
      singleVersion === "v6"
        ? `/generated-images/character-animations-v6/${singleActor.id}/`
        : `/generated-images/character-animations/${singleActor.id}/v5/${singleActor.id}/`;
    return {
      characterId: singleActor.id,
      portraitKind: "reference",
      portraitId: `${singleActor.id}_${singleVersion}`,
      source: `${base}source.webp`,
      runtimeVersion: singleVersion === "v6" ? CHARACTER_RUNTIME_V6 : CHARACTER_RUNTIME,
      report: `${base}report.json`,
      files: {
        "source.webp": `${base}source.webp`,
        "brows.webp": `${base}brows.webp`,
        "face.bin.gz": `${base}face.bin.gz`,
        "body.bin.gz": `${base}body.bin.gz`,
      },
      settings: { ...DEFAULT_ANIMATION_SETTINGS, mouthStrength: 0 },
    };
  }, [singleActor.id, singleVersion]);

  const handleTouchEvent = useCallback((notice: TouchEventNotice) => {
    setNotices((prev) => [notice, ...prev].slice(0, 6));
  }, []);

  const handleZoneFrame = useCallback((frame: DualStageZoneOverlay | null) => {
    setOverlay(frame);
  }, []);

  const handlePlayScript = useCallback((script: { id: string; title: string; rawScript: string }) => {
    abortRef.current?.abort();
    setLlmStreaming(false);
    setLlmError("");
    setManualOverride(false);
    setActiveScriptId(script.id);
    setRawScript(script.rawScript);
    setLlmSourceLabel(script.title);
    setBeatIndex(0);
    setAutoPace(true);
  }, []);

  const handleRunLiveLlm = useCallback(async () => {
    const promptText = llmInput.trim();
    if (!promptText) return;
    const settings = loadSettings();
    if (!settings?.textModel && !settings?.textApiKey) {
      setLlmError("尚未检测到已保存的文字模型设置，请先在主游戏右上角「设置」配好文字模型，或直接点上方「一键试演」体验。");
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLlmStreaming(true);
    setLlmError("");
    setManualOverride(false);
    setActiveScriptId("live-llm");
    setLlmSourceLabel(`实时 LLM（${settings.textModel || "当前文字模型"}）`);
    setBeatIndex(0);
    setAutoPace(false);

    try {
      const response = await fetch("/api/resolve-directed-event-turn-stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify(buildDirectedLabPayload(profile, promptText, settings)),
      });
      if (!response.ok || !response.body) {
        throw new Error(`模型接口返回 ${response.status}`);
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let firstBeatPlayed = false;
      let finalRawText = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          let msg: any;
          try {
            msg = JSON.parse(trimmed);
          } catch {
            continue;
          }
          if (msg.type === "error") {
            throw new Error(msg.error || "流式生成失败");
          }
          if (msg.type === "delta" && typeof msg.text === "string") {
            const completedLines = msg.text.split(/\r?\n/);
            // Only parse lines that already ended with newline so incomplete tags never flicker
            const stableText = completedLines.slice(0, -1).join("\n");
            if (stableText.trim()) {
              setRawScript(stableText);
              if (!firstBeatPlayed) {
                firstBeatPlayed = true;
                setBeatIndex(0);
                setAutoPace(true);
              }
            }
          }
          if (msg.type === "final" && msg.result) {
            const rawFromAudit = typeof msg.result?.audit?.rawText === "string" ? msg.result.audit.rawText : "";
            const beatsFromResult = Array.isArray(msg.result?.beats)
              ? msg.result.beats
                  .map((b: any) => {
                    const moodTag = b.portraitMood ? `[${b.portraitMood}] ` : "";
                    return `${moodTag}${String(b.text || "").trim()}`;
                  })
                  .filter(Boolean)
                  .join("\n")
              : "";
            finalRawText = (rawFromAudit.trim() && parseDualPortraitScript(rawFromAudit, profile).length > 0)
              ? rawFromAudit.trim()
              : (beatsFromResult || String(msg.result.text || "").trim());
          }
        }
      }

      if (finalRawText) {
        setRawScript(finalRawText);
        if (!firstBeatPlayed) {
          setBeatIndex(0);
        }
        setAutoPace(true);
      }
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        setLlmError(err?.message || "调用文字模型失败");
      }
    } finally {
      setLlmStreaming(false);
    }
  }, [llmInput, profile]);

  const activePoseName = activeSlot === "variant" ? profile.variant.label : profile.base.label;
  const activeMoodLabel = labMode === "dual" ? (activeDualMood || "平静") : (singleMood || "平静");

  return (
    <div
      className="flex h-screen w-screen overflow-hidden bg-[#12141a] text-[#ede8dd]"
      data-testid="character-touch-lab"
    >
      {/* Left Interactive Live Stage */}
      <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_50%_38%,#242936_0%,#151821_68%,#0f1118_100%)]">
        {/* Top Status Bar */}
        <div className="absolute left-5 top-4 z-30 flex flex-wrap items-center gap-2">
          <a
            href="/"
            className="rounded-lg border border-white/15 bg-black/45 px-3 py-1.5 text-xs text-[#e5dec9] transition hover:border-[#d8b46d]/60 hover:text-white"
          >
            返回游戏
          </a>
          <span
            className="rounded-lg border border-white/10 bg-black/50 px-3 py-1.5 text-xs text-[#e5d2a4]"
            data-testid="stage-status-pill"
          >
            {profile.name} ·{" "}
            {labMode === "dual"
              ? `底图：${activePoseName} · 表情：${activeMoodLabel}`
              : `${singleVersion === "v6" ? "V6 8档表情" : "V5 3档表情"} · ${activeMoodLabel}`}
          </span>
          {labMode === "dual" && (
            <span
              className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                activeSlot === "variant"
                  ? "border-[#e5b869]/50 bg-[#e5b869]/18 text-[#ffe6b0]"
                  : "border-white/10 bg-black/45 text-[#c8c3b8]"
              }`}
              data-testid="active-slot-badge"
            >
              {activeSlot === "variant" ? `2号性格差分（${profile.variant.label}）` : `1号常规人设（${profile.base.label}）`}
            </span>
          )}
          {overlay && overlay.blush > 0.05 && (
            <span className="rounded-lg border border-rose-300/30 bg-rose-950/55 px-2.5 py-1.5 text-xs text-rose-200">
              脸红 {Math.round(overlay.blush * 100)}%
            </span>
          )}
        </div>

        {/* Center Character Canvas */}
        <div
          className={`relative max-w-full ${
            labMode === "dual"
              ? "mb-24 h-[min(78vh,740px)] w-[min(78vh,740px)]"
              : "h-[min(86vh,780px)] w-[min(86vh,780px)]"
          }`}
        >
          {labMode === "dual" ? (
            <DualCharacterAnimationStage
              key={profile.id}
              baseBinding={dualBaseBinding}
              variantBinding={dualVariantBinding}
              activeSlot={activeSlot}
              liveMood={activeDualMood}
              cropOverride={crop}
              attitude="warm"
              headpatOnly={true}
              getListening={() => listeningRef.current}
              onTouchEvent={handleTouchEvent}
              onReadySlotsChange={setReadySlots}
              onZoneOverlayFrame={showZones ? handleZoneFrame : undefined}
            />
          ) : (
            <div key={`${singleActor.id}:${singleVersion}`} className="h-full w-full">
              <CharacterAnimationPlayer
                binding={singleBinding}
                presentation="canvas"
                transparentCanvas={true}
                cropOverride={crop}
                speaking={false}
                attitude="warm"
                headpatOnly={true}
                liveMood={singleMood}
                getListening={() => listeningRef.current}
                onTouchEvent={handleTouchEvent}
                onCapabilities={(caps) => setSingleCaps(caps)}
                onZoneOverlayFrame={showZones ? handleZoneFrame : undefined}
              />
            </div>
          )}

          {showZones && overlay && (
            <svg
              className="pointer-events-none absolute inset-0 z-30 h-full w-full"
              viewBox={`0 0 ${overlay.width} ${overlay.height}`}
              data-testid="touch-lab-zones-svg"
            >
              {overlay.zones.map((z) => (
                <g key={z.id}>
                  <ellipse
                    cx={z.cx}
                    cy={z.cy}
                    rx={z.rx}
                    ry={z.ry}
                    fill="#f5c46b"
                    fillOpacity={z.active ? 0.28 : 0.1}
                    stroke="#f5c46b"
                    strokeWidth={z.active ? 2.5 : 1.4}
                    strokeDasharray={z.active ? undefined : "5 4"}
                  />
                  <text
                    x={z.cx}
                    y={z.cy - z.ry - 5}
                    textAnchor="middle"
                    fontSize="12"
                    fill="#f5c46b"
                    fontWeight="600"
                  >
                    {z.label}
                  </text>
                </g>
              ))}
            </svg>
          )}
        </div>

        {/* Bottom Player-Facing Dialogue Bar (Dual Mode Only — zero hidden tags!) */}
        {labMode === "dual" ? (
          <div className="absolute bottom-4 left-1/2 z-30 w-[min(740px,92%)] -translate-x-1/2">
            <div
              onClick={() => {
                if (manualOverride) setManualOverride(false);
                else if (beatIndex < beats.length - 1) setBeatIndex((i) => i + 1);
                else setBeatIndex(0);
              }}
              data-testid="dual-stage-dialogue-box"
              className="cursor-pointer rounded-2xl border border-[#d8b46d]/25 bg-[#10131b]/88 px-5 py-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.45)] backdrop-blur-md transition hover:border-[#d8b46d]/45"
            >
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#f1d392]">{profile.name}</span>
                  <span className="rounded bg-white/8 px-2 py-0.5 text-[11px] text-[#cfc7b4]">
                    {manualOverride
                      ? `手动试看：${activePoseName} + ${activeMoodLabel}`
                      : currentBeat?.routeReason || "等待开演"}
                  </span>
                </div>
                <span className="text-[11px] text-[#9b968a]">
                  {beats.length > 0 ? `第 ${Math.min(beatIndex + 1, beats.length)} / ${beats.length} 拍` : "无台词"}
                </span>
              </div>

              <div
                className="min-h-[44px] text-[15px] leading-relaxed text-[#f5efe2]"
                data-testid="dual-stage-visible-line"
              >
                {llmStreaming && beats.length === 0
                  ? `正在等待文字模型吐字……（已等待 ${llmWaitSeconds} 秒）`
                  : currentBeat?.displayText || "点击右侧「一键试演」或输入一句话让 LLM 现场演一段。"}
              </div>

              <div
                className="mt-2.5 flex items-center justify-between border-t border-white/8 pt-2 text-xs"
                onClick={(e) => e.stopPropagation()}
              >
                <span className="text-[11px] text-[#8d897e]">
                  玩家视角：隐藏标签已剥离 · 头顶仍可直接按住摸头
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setManualOverride(false);
                      setAutoPace(false);
                      setBeatIndex((i) => Math.max(0, i - 1));
                    }}
                    disabled={beatIndex <= 0}
                    data-testid="beat-prev"
                    className="rounded-md border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[#dad4c6] transition hover:border-white/25 disabled:opacity-35"
                  >
                    上一拍
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setManualOverride(false);
                      setAutoPace(false);
                      setBeatIndex((i) => (i < beats.length - 1 ? i + 1 : 0));
                    }}
                    data-testid="beat-next"
                    className="rounded-md border border-[#d8b46d]/45 bg-[#d8b46d]/16 px-2.5 py-1 text-[#fff1d0] transition hover:bg-[#d8b46d]/25"
                  >
                    {beatIndex < beats.length - 1 ? "下一拍 ›" : "重头看"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setManualOverride(false);
                      if (!autoPace && beatIndex >= beats.length - 1) setBeatIndex(0);
                      setAutoPace((v) => !v);
                    }}
                    data-testid="beat-autopace"
                    className={`rounded-md border px-2.5 py-1 transition ${
                      autoPace
                        ? "border-emerald-400/50 bg-emerald-500/18 text-emerald-200"
                        : "border-white/12 bg-white/[0.04] text-[#dad4c6] hover:border-white/25"
                    }`}
                  >
                    {autoPace ? "暂停连播" : "自动连播"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="pointer-events-none absolute bottom-5 left-1/2 z-10 max-w-[92%] -translate-x-1/2 whitespace-nowrap rounded-full border border-white/12 bg-black/55 px-4 py-1.5 text-xs text-[#dfd8c8] backdrop-blur-md">
            直接在头顶按住左右轻抚即可摸头 · 右侧可实时切换 8 档 THA3 清晰表情
          </div>
        )}
      </div>

      {/* Right Control Deck */}
      <aside className="flex w-[430px] shrink-0 flex-col gap-3.5 overflow-y-auto border-l border-white/10 bg-[#171a22] p-4">
        {/* Top Mode Tabs */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-black/30 p-1">
          <button
            type="button"
            onClick={() => {
              setLabMode("dual");
              setCrop("full");
            }}
            data-testid="mode-dual"
            className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
              labMode === "dual"
                ? "bg-[#d8b46d]/22 text-[#fff2d4] shadow-sm"
                : "text-[#a9a499] hover:text-[#e6e0d2]"
            }`}
          >
            1+1 双底图 × LLM 演出
          </button>
          <button
            type="button"
            onClick={() => {
              setLabMode("single");
              setCrop("face");
            }}
            data-testid="mode-single"
            className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
              labMode === "single"
                ? "bg-[#d8b46d]/22 text-[#fff2d4] shadow-sm"
                : "text-[#a9a499] hover:text-[#e6e0d2]"
            }`}
          >
            单底图对照（V5 / V6）
          </button>
        </div>

        {/* Character Selector + Quick View Toggles */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#b5b0a4]">切换人物</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCrop((c) => (c === "full" ? "face" : "full"))}
                data-testid="toggle-crop"
                className="rounded-md border border-white/12 bg-white/[0.04] px-2 py-1 text-[11px] text-[#dcd6c8] hover:border-[#d8b46d]/50"
              >
                {crop === "face" ? "面部近景" : "全身视角"}
              </button>
              <button
                type="button"
                onClick={() => setShowZones((v) => !v)}
                data-testid="toggle-zones"
                className={`rounded-md border px-2 py-1 text-[11px] ${
                  showZones
                    ? "border-[#d8b46d] bg-[#d8b46d]/18 text-[#fff3d6]"
                    : "border-white/12 bg-white/[0.04] text-[#c7c2b6]"
                }`}
              >
                {showZones ? "摸头区：开" : "摸头区：关"}
              </button>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {DEMO_DUAL_PROFILES.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectProfile(item.id)}
                data-testid={`actor-${item.id}`}
                className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition ${
                  profile.id === item.id
                    ? "border-[#d8b46d] bg-[#d8b46d]/18 text-[#fff3d6]"
                    : "border-white/10 bg-white/[0.03] text-[#c7c2b6] hover:border-white/25"
                }`}
              >
                {item.name}
              </button>
            ))}
          </div>
        </section>

        {labMode === "dual" ? (
          <>
            {/* 1+1 Hot-Switch Base/Variant Cards */}
            <section className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#b5b0a4]">1+1 双动态底图（均跑新版 V6 · 0 闪烁热切）</span>
                <span className="text-[11px] text-[#8d897e]">
                  {readySlots.base && readySlots.variant ? "双图已预热" : "预热中…"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAutoPace(false);
                    setManualOverride(true);
                    setManualSlot("base");
                  }}
                  data-testid="slot-base"
                  className={`rounded-lg border p-2.5 text-left transition ${
                    activeSlot === "base"
                      ? "border-[#d8b46d] bg-[#d8b46d]/16 text-[#fff4d8]"
                      : "border-white/10 bg-white/[0.03] text-[#c7c2b6] hover:border-white/25"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">1 · {profile.base.label}</span>
                    {activeSlot === "base" && <span className="h-1.5 w-1.5 rounded-full bg-[#e8c373]" />}
                  </div>
                  <div className="mt-1 text-[11px] leading-snug opacity-80">{profile.base.summary}</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAutoPace(false);
                    setManualOverride(true);
                    setManualSlot("variant");
                  }}
                  data-testid="slot-variant"
                  className={`rounded-lg border p-2.5 text-left transition ${
                    activeSlot === "variant"
                      ? "border-[#d8b46d] bg-[#d8b46d]/16 text-[#fff4d8]"
                      : "border-white/10 bg-white/[0.03] text-[#c7c2b6] hover:border-white/25"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">2 · {profile.variant.label}</span>
                    {activeSlot === "variant" && <span className="h-1.5 w-1.5 rounded-full bg-[#e8c373]" />}
                  </div>
                  <div className="mt-1 text-[11px] leading-snug opacity-80">{profile.variant.summary}</div>
                </button>
              </div>
              {/* Quick 8-mood manual overlay */}
              <div className="grid grid-cols-4 gap-1">
                {V6_MOOD_LABELS.map((mood) => {
                  const selected = activeMoodLabel === mood;
                  return (
                    <button
                      key={mood}
                      type="button"
                      onClick={() => {
                        setAutoPace(false);
                        setManualOverride(true);
                        setManualMood(mood);
                      }}
                      data-testid={`dual-mood-${mood}`}
                      className={`rounded-md border px-1.5 py-1.5 text-[11px] transition ${
                        selected
                          ? "border-[#d8b46d] bg-[#d8b46d]/22 text-[#fff3d6]"
                          : "border-white/8 bg-white/[0.03] text-[#cfc9bc] hover:border-white/25"
                      }`}
                    >
                      {mood}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Instant 0-Cost Scripted Showcase */}
            <section className="space-y-2">
              <div className="text-xs font-medium text-[#b5b0a4]">一键多拍演出（0 费用秒看自动切底图 + 变表情）</div>
              <div className="space-y-1.5">
                {(DEMO_DUAL_SCRIPTS[profile.id] || []).map((script) => (
                  <button
                    key={script.id}
                    type="button"
                    onClick={() => handlePlayScript(script)}
                    data-testid={`play-script-${script.id}`}
                    className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition ${
                      activeScriptId === script.id && !manualOverride
                        ? "border-[#d8b46d] bg-[#d8b46d]/16 text-[#fff3d6]"
                        : "border-white/10 bg-white/[0.03] text-[#dad4c6] hover:border-white/25"
                    }`}
                  >
                    {script.title}
                  </button>
                ))}
              </div>
            </section>

            {/* Real Live LLM Test Box */}
            <section className="space-y-2 rounded-xl border border-white/10 bg-black/25 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#e5cfa0]">真 · LLM 现场试聊（复用你配好的文字模型）</span>
                <button
                  type="button"
                  onClick={() => setShowPromptRule((v) => !v)}
                  className="text-[11px] text-[#a7a194] underline-offset-2 hover:text-[#f0dfb4] hover:underline"
                >
                  {showPromptRule ? "收起规则" : "看发给 LLM 的3行规则"}
                </button>
              </div>
              {showPromptRule && (
                <pre className="whitespace-pre-wrap rounded-lg border border-white/8 bg-black/45 p-2 text-[11px] leading-relaxed text-[#cfc9bc]">
                  {buildDualPortraitPromptPreview(profile)}
                </pre>
              )}
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={llmInput}
                  onChange={(e) => setLlmInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !llmStreaming) void handleRunLiveLlm();
                  }}
                  placeholder={`随便对${profile.name}说一句话……`}
                  data-testid="live-llm-input"
                  className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/45 px-2.5 py-1.5 text-xs text-[#f4eee0] placeholder:text-[#78746a] focus:border-[#d8b46d]/60 focus:outline-none"
                />
                {llmStreaming ? (
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="shrink-0 rounded-lg border border-rose-400/40 bg-rose-950/50 px-3 py-1.5 text-xs text-rose-200"
                  >
                    停止 ({llmWaitSeconds}s)
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleRunLiveLlm()}
                    data-testid="live-llm-send"
                    className="shrink-0 rounded-lg border border-[#d8b46d]/50 bg-[#d8b46d]/20 px-3 py-1.5 text-xs font-medium text-[#fff2d4] hover:bg-[#d8b46d]/30"
                  >
                    现场演
                  </button>
                )}
              </div>
              {llmStreaming && llmWaitSeconds >= 25 && (
                <div className="flex items-center justify-between rounded-md border border-amber-400/30 bg-amber-950/35 px-2.5 py-1.5 text-[11px] text-amber-200">
                  <span>已等待 {llmWaitSeconds} 秒，模型思考较久或线路偏慢</span>
                  <button
                    type="button"
                    onClick={() => void handleRunLiveLlm()}
                    className="rounded border border-amber-300/40 px-2 py-0.5 text-amber-100 hover:bg-amber-400/20"
                  >
                    重试
                  </button>
                </div>
              )}
              {llmError && (
                <div className="rounded-md border border-rose-400/30 bg-rose-950/40 px-2.5 py-1.5 text-[11px] text-rose-200">
                  {llmError}
                </div>
              )}
            </section>

            {/* Behind-the-Scenes LLM Tag Inspector + Live Raw Editor */}
            <section className="flex min-h-[190px] flex-1 flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#b5b0a4]">
                  后台透视：{llmSourceLabel}
                </span>
                <button
                  type="button"
                  onClick={() => setEditingRaw((v) => !v)}
                  data-testid="toggle-edit-raw"
                  className="rounded border border-white/12 bg-white/[0.04] px-2 py-0.5 text-[11px] text-[#dfd8c8] hover:border-[#d8b46d]/50"
                >
                  {editingRaw ? "切回逐拍列表" : "改标签试演"}
                </button>
              </div>

              {editingRaw ? (
                <div className="flex flex-1 flex-col gap-2">
                  <textarea
                    value={rawScript}
                    onChange={(e) => setRawScript(e.target.value)}
                    data-testid="raw-script-editor"
                    rows={7}
                    className="w-full flex-1 resize-none rounded-lg border border-white/15 bg-black/45 p-2.5 font-mono text-[11px] leading-relaxed text-[#ebe5d6] focus:border-[#d8b46d]/60 focus:outline-none"
                    placeholder="[平静] ……&#10;[生气] ……&#10;[开心|叉腰] ……"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setEditingRaw(false);
                      setManualOverride(false);
                      setLlmSourceLabel("自定义标签脚本");
                      setBeatIndex(0);
                      setAutoPace(true);
                    }}
                    data-testid="apply-raw-script"
                    className="rounded-lg border border-[#d8b46d]/50 bg-[#d8b46d]/20 py-1.5 text-xs font-medium text-[#fff2d4] hover:bg-[#d8b46d]/30"
                  >
                    按上方标签从第 1 拍开演
                  </button>
                </div>
              ) : (
                <div className="flex-1 space-y-1.5 overflow-y-auto rounded-lg border border-white/8 bg-black/30 p-2">
                  {beats.map((b, idx) => {
                    const isCurrent = !manualOverride && idx === beatIndex;
                    return (
                      <button
                        key={`${idx}_${b.rawTag}`}
                        type="button"
                        onClick={() => {
                          setManualOverride(false);
                          setAutoPace(false);
                          setBeatIndex(idx);
                        }}
                        data-testid={`beat-row-${idx}`}
                        className={`w-full rounded-lg border px-2.5 py-2 text-left transition ${
                          isCurrent
                            ? "border-[#d8b46d]/70 bg-[#d8b46d]/14"
                            : "border-white/6 bg-white/[0.02] hover:border-white/20"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-mono text-[#f0cb7e]">{b.rawTag}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] ${
                              b.slot === "variant"
                                ? "bg-[#d8b46d]/22 text-[#ffe5a8]"
                                : "bg-white/8 text-[#c3beb2]"
                            }`}
                          >
                            {b.slot === "variant" ? `2·${b.poseLabel}` : `1·${b.poseLabel}`} + {b.mood}
                          </span>
                        </div>
                        <div className="mt-1 line-clamp-2 text-[11px] text-[#d9d3c5]">{b.displayText}</div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        ) : (
          <>
            {/* Single-Portrait V5 vs V6 Compare Tab */}
            <section className="space-y-2">
              <div className="text-xs font-medium text-[#b5b0a4]">算子版本对照（去掉 7 层嘴型后与 V5 同速）</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSingleVersion("v6")}
                  data-testid="switch-v6"
                  className={`rounded-lg border px-3 py-2 text-left transition ${
                    singleVersion === "v6"
                      ? "border-[#d8b46d] bg-[#d8b46d]/18 text-[#fff3d6]"
                      : "border-white/10 bg-white/[0.03] text-[#c7c2b6] hover:border-white/25"
                  }`}
                >
                  <div className="text-xs font-semibold">V6 清晰表情版</div>
                  <div className="mt-0.5 text-[11px] opacity-80">{singleActor.v6Time}</div>
                </button>
                <button
                  type="button"
                  onClick={() => setSingleVersion("v5")}
                  data-testid="switch-v5"
                  className={`rounded-lg border px-3 py-2 text-left transition ${
                    singleVersion === "v5"
                      ? "border-[#d8b46d] bg-[#d8b46d]/18 text-[#fff3d6]"
                      : "border-white/10 bg-white/[0.03] text-[#c7c2b6] hover:border-white/25"
                  }`}
                >
                  <div className="text-xs font-semibold">V5 现行版</div>
                  <div className="mt-0.5 text-[11px] opacity-80">{singleActor.v5Time}</div>
                </button>
              </div>
            </section>

            <section className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#b5b0a4]">8 档清晰表情</span>
                <span className="text-[11px] text-[#9b968a]">
                  {singleCaps?.v6 ? "V6 · 8 档" : "V5 · 3 档"}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {MOOD_PRESETS.map((m) => {
                  const selected = singleMood === m.value;
                  const disabledOnV5 = m.v6Only && singleVersion === "v5";
                  return (
                    <button
                      key={m.label}
                      type="button"
                      onClick={() => setSingleMood(m.value)}
                      data-testid={`mood-${m.label}`}
                      className={`rounded-lg border px-2 py-2 text-xs font-medium transition ${
                        selected
                          ? "border-[#d8b46d] bg-[#d8b46d]/22 text-[#fff3d6]"
                          : "border-white/10 bg-white/[0.04] text-[#dad4c6] hover:border-white/25"
                      } ${disabledOnV5 ? "opacity-45" : ""}`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setListening((v) => !v)}
                data-testid="toggle-listening"
                className={`rounded-lg border px-3 py-2 text-xs transition ${
                  listening
                    ? "border-[#d8b46d] bg-[#d8b46d]/18 text-[#fff3d6]"
                    : "border-white/10 bg-white/[0.03] text-[#c7c2b6]"
                }`}
              >
                {listening ? "打字聆听微反应：开" : "打字聆听微反应：关"}
              </button>
            </section>

            <section className="flex flex-1 flex-col gap-1.5">
              <div className="text-xs font-medium text-[#b5b0a4]">摸头轻记忆回执（下轮发话自动顺带给角色）</div>
              <div className="flex-1 space-y-1.5 rounded-lg border border-white/8 bg-black/30 p-2.5 text-xs">
                {notices.length === 0 ? (
                  <div className="text-[#7c786e]">在头顶按住摸头后，这里会显示传给下轮对话的轻触记忆。</div>
                ) : (
                  notices.map((n, idx) => (
                    <div key={`${n.timestamp}_${idx}`} className="rounded border border-white/8 bg-white/[0.03] px-2.5 py-1.5">
                      <div className="font-medium text-[#e9cb8b]">{n.label}</div>
                      <div className="mt-0.5 text-[11px] text-[#bdb7aa]">{n.summary}</div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </>
        )}
      </aside>
    </div>
  );
}
