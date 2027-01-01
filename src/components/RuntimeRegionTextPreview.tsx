import { AlertCircle, LoaderCircle, Play, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { builtInScenarios } from "../data/defaultScenarios";
import {
  getProviderRequestTrace,
  previewRuntimeRegionPlan,
  type RuntimeRegionPlanPreview,
} from "../lib/api";
import {
  buildRuntimeRegionSceneImagePrompt,
  type RuntimeRegionPlanV6,
} from "../lib/runtimeRegionPlan";
import { loadScenarios, loadSettings } from "../lib/storage";
import type { SceneSnapshot } from "../types/game";

const DEFAULT_IDEA = "进入博丽神社后山。";
const DEFAULT_CHARACTER = "一位住在神社后山、与这里的日常生活有自然关系的新人物。";

function makeSourceScene(): SceneSnapshot {
  return {
    id: "runtime_region_text_preview_source",
    title: "博丽神社",
    subtitle: "文字规划预演入口",
    locationKey: "hakurei_shrine_text_preview",
    narrativeText: "玩家站在博丽神社边缘，准备进入后山。",
    segments: [],
    state: { location: "博丽神社", time: "上午" },
    objects: [],
    options: [],
    imagePrompt: "",
    imageVariants: [],
    createdAt: Date.now(),
  };
}

function sceneLetter(index: number) {
  return String.fromCharCode(65 + index);
}

function ResultView({ preview }: { preview: RuntimeRegionPlanPreview }) {
  const plan = preview.plan as RuntimeRegionPlanV6;
  const sceneNameById = new Map(plan.scenes.map((scene) => [scene.id, scene.name]));
  const traces = getProviderRequestTrace(preview);

  return (
    <section className="space-y-8">
      <header className="border-b border-white/10 pb-5">
        <p className="text-xs font-medium uppercase text-emerald-300/80">文字规划完成</p>
        <h2 className="mt-2 font-serif text-3xl text-white">{plan.name}</h2>
        <p className="mt-3 max-w-4xl text-sm leading-7 text-white/65">{plan.description}</p>
        <p className="mt-2 max-w-4xl text-sm leading-7 text-white/45">{plan.visualGuide}</p>
        {traces.length > 0 && (
          <p className="mt-3 text-xs text-white/35">
            {traces.map((trace) => `${trace.model} · ${trace.status}`).join(" · " )}
          </p>
        )}
      </header>

      <div className="space-y-4">
        {plan.scenes.map((scene) => (
          <article key={scene.id} className="border border-white/10 bg-white/[0.025] p-5">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-mono text-sm text-amber-200">{sceneLetter(scene.index)}</span>
              <h3 className="font-serif text-xl text-white">{scene.name}</h3>
              <span className="text-xs text-white/35">{scene.role === "main" ? "主场景" : "连接场景"}</span>
            </div>
            <p className="mt-3 text-sm leading-7 text-white/65">{scene.description}</p>
            <dl className="mt-4 grid gap-4 lg:grid-cols-2">
              <div>
                <dt className="text-xs text-white/35">规划模型写的图片句</dt>
                <dd className="mt-1 whitespace-pre-wrap text-sm leading-6 text-white/80">{scene.imagePrompt}</dd>
              </div>
              <div>
                <dt className="text-xs text-white/35">程序组装的场景核心句</dt>
                <dd className="mt-1 whitespace-pre-wrap text-sm leading-6 text-emerald-100/85">
                  {buildRuntimeRegionSceneImagePrompt(scene, plan.scenes)}
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-xs leading-5 text-white/30">正式生图还会附上世界卡画风、无人场景要求和统一可见内容边界；入口场景会带玩家框选的参考图，连接场景会带左右两张真实场景图。</p>
            <p className="mt-4 text-xs text-white/30">地图地标：{scene.mapLandmark} · 坐标 {scene.mapX.toFixed(2)}, {scene.mapY.toFixed(2)}</p>
          </article>
        ))}
      </div>

      <section>
        <h2 className="font-serif text-2xl text-white">人物安排</h2>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {plan.characters.map((character) => (
            <article key={character.characterId} className="border border-white/10 bg-white/[0.025] p-5">
              <div className="flex items-baseline gap-3">
                <h3 className="font-serif text-xl text-white">{character.characterName}</h3>
                <span className="text-xs text-white/35">{character.source === "new" ? "新人物" : "现有人物"}</span>
              </div>
              {character.profile && (
                <div className="mt-3 space-y-2 text-sm leading-6 text-white/60">
                  <p>{character.profile.identity}</p>
                  <p>性格：{character.profile.personality}</p>
                  <p>外观：{character.profile.appearance}</p>
                  <p>人物设计句：{character.profile.visualPrompt}</p>
                </div>
              )}
              <p className="mt-4 text-xs text-white/35">
                活动地点：{character.activityLocations.map((location) => location.title || sceneNameById.get(location.sceneId) || location.sceneId).join("、")}
              </p>
              <ul className="mt-4 space-y-3">
                {character.actions.map((action) => (
                  <li key={action.id} className="border-l border-amber-200/30 pl-3 text-sm leading-6 text-white/65">
                    <span className="text-white/90">{sceneNameById.get(action.sceneId)} · {action.stateLabel}</span>
                    <br />{action.visualDescription}
                    <br /><span className="text-white/40">开场回应：{action.initialInteractionText}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <details className="border-t border-white/10 pt-4 text-sm text-white/55">
        <summary className="cursor-pointer select-none text-white/70">查看文字模型原始 JSON</summary>
        <pre className="mt-4 max-h-[42rem] overflow-auto whitespace-pre-wrap bg-black/30 p-4 text-xs leading-6">
          {JSON.stringify(preview.rawPlan, null, 2)}
        </pre>
      </details>
    </section>
  );
}

export function RuntimeRegionTextPreview() {
  const scenarios = useMemo(
    () => loadScenarios(builtInScenarios, { persistMigrations: false }),
    [],
  );
  const defaultScenario = scenarios.find((scenario) => scenario.id === "touhou_fantasy_night") || scenarios[0];
  const [scenarioId, setScenarioId] = useState(defaultScenario.id);
  const [entryIdea, setEntryIdea] = useState(DEFAULT_IDEA);
  const [newCharacterCount, setNewCharacterCount] = useState(1);
  const [newCharacterDescription, setNewCharacterDescription] = useState(DEFAULT_CHARACTER);
  const [locationDescriptions, setLocationDescriptions] = useState(() => Array(5).fill("") as string[]);
  const [preview, setPreview] = useState<RuntimeRegionPlanPreview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const run = async () => {
    if (loading) return;
    const scenario = scenarios.find((item) => item.id === scenarioId) || defaultScenario;
    setLoading(true);
    setError("");
    setPreview(null);
    try {
      const result = await previewRuntimeRegionPlan({
        regionId: `runtime_region_text_preview_${Date.now()}`,
        entryActionText: entryIdea.trim(),
        currentScene: makeSourceScene(),
        sceneHistory: [],
        settings: loadSettings(),
        activeScenario: scenario,
        runtimeRegionOptions: {
          size: 5,
          newCharacterCount,
          newCharacterDescription: newCharacterDescription.trim(),
          locationDescriptions,
          reviewCharacterDesigns: false,
        },
        mapContext: {
          mapSpaceId: "runtime_region_text_preview_space",
          sourceMapSpaceId: "runtime_region_text_preview_space",
          placementMode: "adjacent",
          targetGridX: 0,
          targetGridY: -1,
          entrySide: "bottom",
          neighbors: [],
        },
      });
      if (result.plan.version !== 6) throw new Error("文字规划没有返回 V6 五场景方案。");
      setPreview(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    setEntryIdea(DEFAULT_IDEA);
    setNewCharacterCount(1);
    setNewCharacterDescription(DEFAULT_CHARACTER);
    setLocationDescriptions(Array(5).fill(""));
    setPreview(null);
    setError("");
  };

  return (
    <main className="min-h-screen bg-[#0a0b0d] px-5 py-8 text-white sm:px-8 lg:px-12">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <p className="text-xs font-medium uppercase text-amber-200/70">开发预演</p>
            <h1 className="mt-2 font-serif text-3xl">新区文字规划</h1>
          </div>
          <p className="text-sm text-white/40">只调用文字模型，不生成图片，不写入存档。</p>
        </header>

        <section className="grid gap-5 border-b border-white/10 py-6 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-4">
            <label className="block text-sm text-white/55">
              世界卡
              <select value={scenarioId} onChange={(event) => setScenarioId(event.target.value)} className="mt-2 w-full border border-white/15 bg-[#131519] px-3 py-2.5 text-white outline-none focus:border-amber-200/50">
                {scenarios.map((scenario) => <option key={scenario.id} value={scenario.id}>{scenario.title}</option>)}
              </select>
            </label>
            <label className="block text-sm text-white/55">
              玩家对入口说的话
              <textarea value={entryIdea} onChange={(event) => setEntryIdea(event.target.value)} rows={2} className="mt-2 w-full resize-y border border-white/15 bg-[#131519] px-3 py-2.5 text-white outline-none focus:border-amber-200/50" />
            </label>
            <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
              <label className="block text-sm text-white/55">
                新人物数量
                <input type="number" min={0} max={4} value={newCharacterCount} onChange={(event) => setNewCharacterCount(Math.max(0, Math.min(4, Number(event.target.value) || 0)))} className="mt-2 w-full border border-white/15 bg-[#131519] px-3 py-2.5 text-white outline-none focus:border-amber-200/50" />
              </label>
              <label className="block text-sm text-white/55">
                新人物想法
                <input value={newCharacterDescription} onChange={(event) => setNewCharacterDescription(event.target.value)} className="mt-2 w-full border border-white/15 bg-[#131519] px-3 py-2.5 text-white outline-none focus:border-amber-200/50" />
              </label>
            </div>
          </div>
          <div>
            <p className="text-sm text-white/55">地点想法（留空由规划模型设计）</p>
            <div className="mt-2 grid gap-2">
              {locationDescriptions.map((value, index) => (
                <label key={index} className="grid grid-cols-[1.75rem_1fr] items-center gap-2">
                  <span className="font-mono text-xs text-white/35">{sceneLetter(index)}</span>
                  <input value={value} placeholder="留空" onChange={(event) => setLocationDescriptions((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} className="w-full border border-white/15 bg-[#131519] px-3 py-2 text-sm text-white outline-none placeholder:text-white/20 focus:border-amber-200/50" />
                </label>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-3 lg:col-span-2">
            <button type="button" onClick={run} disabled={loading || !entryIdea.trim()} className="inline-flex h-10 items-center gap-2 border border-amber-200/40 bg-amber-100 px-4 text-sm font-medium text-black disabled:cursor-not-allowed disabled:opacity-40">
              {loading ? <LoaderCircle size={16} className="animate-spin" /> : <Play size={16} />}
              {loading ? "正在规划" : "只生成文字规划"}
            </button>
            <button type="button" onClick={reset} disabled={loading} title="重置测试输入" className="inline-flex h-10 w-10 items-center justify-center border border-white/15 text-white/55 hover:text-white disabled:opacity-40">
              <RotateCcw size={16} />
            </button>
          </div>
        </section>

        {error && (
          <div className="my-6 flex items-start gap-3 border border-red-300/20 bg-red-300/[0.06] p-4 text-sm leading-6 text-red-100">
            <AlertCircle size={18} className="mt-0.5 shrink-0" />{error}
          </div>
        )}
        {preview && <div className="py-8"><ResultView preview={preview} /></div>}
      </div>
    </main>
  );
}
