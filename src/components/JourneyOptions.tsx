import { storyWorldBrief } from "../../shared/publicWorldBackground";
import { StoryPreferenceButton } from "./StoryPreferenceButton";
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type { Scenario } from "../types/game";
import type { GameSettings } from "../config/defaultSettings";
import { pickBestInitialOpeningScene } from "../lib/worldCardView";
import { configured } from "../lib/modelConnection";
import { generateJourney } from "../lib/api";
import { playUiSound } from "../lib/uiFeedback";
import { shuffled, type Journey, type Arrival } from "../../shared/journey";

export function arrivalCandidates(
  scenario: Scenario,
  identity: string,
): Arrival[] {
  const opening = pickBestInitialOpeningScene(scenario);
  if (!opening) return [];
  const scenes = new Map(
    [opening.scene, ...(opening.scenes || [])].map((s) => [s.id, s]),
  );
  const pairs: Arrival[] = [];
  for (const actor of Object.values(opening.worldCharacters || {})) {
    const place = scenes.get(actor.currentSceneId || "");
    if (
      !place?.title ||
      !actor.name ||
      !actor.id ||
      !place.imageVariants?.some((v) => v.url && !v.error)
    )
      continue;
    const profile = scenario.characterProfiles?.find(
      (p) => p.id === actor.profileId || p.name === actor.name,
    );
    pairs.push({
      sceneId: place.id,
      location: place.title,
      actorId: actor.id,
      name: actor.name,
      character: [
        profile?.identity,
        profile?.personality,
        profile?.speakingStyle,
        actor.description,
      ]
        .filter(Boolean)
        .join("；")
        .slice(0, 180),
    });
  }
  const matches = (a: Arrival) =>
    Number(identity.includes(a.name) || identity.includes(a.location));
  return shuffled(pairs, Math.random() * 4294967296)
    .sort((a, b) => matches(b) - matches(a))
    .slice(0, 32);
}

export function JourneyOptions({
  scenario,
  settings,
  enter,
  configure,
}: {
  scenario: Scenario;
  settings: GameSettings;
  enter: (j?: Journey, narratorPreference?: string) => void;
  configure: () => void;
}) {
  const [canGenerate] = useState(
    () => arrivalCandidates(scenario, "").length > 0,
  );
  const [mode, setMode] = useState<"custom" | "random" | "original">(
    canGenerate ? "custom" : "original",
  );
  const [preference, setPreference] = useState("");
  const [identity, setIdentity] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const work = useRef<AbortController | null>(null);
  useEffect(() => () => work.current?.abort(), []);
  const ready = configured(settings, "text");

  async function generate() {
    if (busy || mode === "original") return;
    const description = mode === "custom" ? identity.trim() : "";
    const choices = arrivalCandidates(scenario, description);
    // Let the game roll the encounter; otherwise the model tends to pick the same iconic place.
    const candidates = mode === "random" ? choices.slice(0, 1) : choices;
    if (!candidates.length) {
      setError("这个世界还没有可用的在场人物，请使用原版开局。");
      return;
    }
    const request = new AbortController();
    work.current = request;
    setError("");
    setBusy(true);
    try {
      const journey = await generateJourney(
        settings,
        scenario.title,
        storyWorldBrief(scenario, 900),
        description,
        candidates,
        request.signal, preference, scenario.dialogueStyleGuide,
      );
      if (!request.signal.aborted) enter(journey, preference);
    } catch {
      if (!request.signal.aborted)
        setError("没能写好开场。请检查文本模型，或保留输入再试一次。");
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }

  const original = mode === "original";

  return (
    <section className="text-sm">
      {canGenerate && (
        <div
          className="mt-7 flex items-center gap-7 border-b border-[#f3ede2]/12"
          role="group"
          aria-label="开场方式"
        >
          {(
            [
              ["custom", "自定义身份"],
              ["random", "随机身份"],
              ["original", "原版开场"],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              disabled={busy}
              aria-pressed={mode === m}
              onMouseEnter={() => playUiSound("hover")}
              onClick={() => {
                playUiSound("select");
                setMode(m);
                setError("");
              }}
              className="-mb-px border-b-[1.5px] border-transparent px-0.5 pb-3 text-[14px] tracking-[0.06em] text-[#f3ede2]/48 transition-colors duration-200 hover:text-[#f6eedc]/85 aria-pressed:border-[#e4c37b] aria-pressed:text-[#fbf6ec] disabled:opacity-50"
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="mt-7 min-h-[146px]">
        {mode === "custom" ? (
          <div className="wg-writing-plane">
            <textarea
              autoFocus
              rows={4}
              maxLength={500}
              disabled={busy}
              value={identity}
              onChange={(e) => {
                setIdentity(e.target.value);
                if (error) setError("");
              }}
              placeholder="比如，我是来送信的邮差。"
              aria-label="本局身份"
              className="block min-h-[122px] w-full resize-none border-0 border-b border-[#f3ede2]/12 bg-transparent pb-3 pt-0.5 text-[16.5px] leading-[1.85] text-[#fbf6ec] caret-[#e4c37b] outline-none transition-colors duration-200 placeholder:text-[#f3ede2]/30 focus:border-[#e4c37b]/48 disabled:opacity-60"
            />
          </div>
        ) : (
          <p className="border-l-2 border-[#e4c37b]/36 py-1.5 pl-5 text-[15px] leading-[1.85] text-[#f3ede2]/78">
            {original
              ? canGenerate
                ? "直接按这个世界的默认开场进入，不调用模型。"
                : "使用这个世界的默认开场。"
              : "不写身份，直接由模型为你随机生成本局的来历与开场。"}
          </p>
        )}
      </div>

      <StoryPreferenceButton value={preference} disabled={busy} onSave={setPreference} opening />

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-md border border-[#e8ae72]/28 bg-[#783e18]/20 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[#f6d5a3]"
        >
          {error}
        </p>
      )}

      <div className="mt-7 flex flex-wrap items-center justify-between gap-4">
        <span className="max-w-[340px] text-xs leading-relaxed text-[#d8d0c2]/52">
          {original
            ? ""
            : ready
              ? "使用文本模型，可能计费"
              : "需要文本模型（设置 → 文本模型）；未配也可先选原版开场"}
        </span>

        <button
          type="button"
          disabled={busy || (ready && mode === "custom" && !identity.trim())}
          onMouseEnter={() => playUiSound("hover")}
          onClick={() => {
            playUiSound("open");
            if (original) {
              enter(undefined, preference);
            } else if (ready) {
              void generate();
            } else {
              configure();
            }
          }}
          className="wg-btn-gold-glass h-[44px] px-6 text-[14px]"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin text-[#fff3d1]" />}
          <span>
            {original
              ? "进入世界"
              : busy
                ? "正在写第一幕…"
                : ready
                  ? "生成开场并进入"
                  : "配置文本模型"}
          </span>
        </button>
      </div>
    </section>
  );
}
