import { AlertCircle, CheckCircle2, CircleHelp, LoaderCircle, Play, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { builtInScenarios } from "../data/defaultScenarios";
import {
  generateCharacterDossier,
  generateDialogueLine,
  previewCreativeWorldPlan,
  previewRuntimeRegionPlan,
  type CharacterDossierDraftResult,
  type CreativeWorldPlanResult,
  type DialogueLineResult,
  type RuntimeRegionPlanPreview,
} from "../lib/api";
import { buildRuntimeRegionSceneImagePrompt, type RuntimeRegionPlanV6 } from "../lib/runtimeRegionPlan";
import { loadScenarios, loadSettings } from "../lib/storage";

const DEFAULT_WISH =
  "我想做一个巨大的古代机械建筑世界。玩家从维护员住处开始生活，逐渐认识住在这里的人，探索不同的机械区域，世界要有日常生活，也要让人感觉自己身处远超人类尺度的建筑里。先做一个能真正游玩的第一版。";

const DEFAULT_REGION_IDEA = "进入当前地点边缘后，继续走进一个新的区域。";
const DEFAULT_REGION_CHARACTER = "一位与这里的日常生活有关的新人物。";
const DEFAULT_CHARACTER_IDEA = "一位修理旧钟表的师傅。他不愿意当面接受别人的照顾，但会记住别人对他的好，也会找不显眼的机会还回去。";
const DEFAULT_PLAYER_LINE = "我上次放在这里的那块旧怀表，你还记得吗？";

function makeRegionPreviewSource(scenario: (typeof builtInScenarios)[number]) {
  const location = scenario.startingLocation || "当前世界的起始地点";
  return {
    id: "creative_world_plan_audit_source",
    title: location,
    subtitle: "文字规划审计入口",
    locationKey: "creative_world_plan_audit_source",
    narrativeText: "玩家站在当前地点边缘，准备进入新区域。",
    segments: [],
    state: { location, time: "上午" },
    objects: [],
    options: [],
    imagePrompt: "",
    imageVariants: [],
    createdAt: Date.now(),
  };
}

function makeCharacterPreviewScene(scenario: (typeof builtInScenarios)[number]) {
  return {
    id: "character_dossier_audit_scene",
    title: "修表铺",
    subtitle: "人物互动文字预演",
    locationKey: "character_dossier_audit_scene",
    narrativeText: "午后的修表铺里很安静，柜台后能听见细小的齿轮声。",
    segments: [],
    state: { location: "修表铺", time: "下午" },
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

function JsonBlock({ value }: { value: unknown }) {
  return (
    <pre className="mt-3 max-h-[38rem] overflow-auto whitespace-pre-wrap break-words bg-black/35 p-4 font-mono text-xs leading-6 text-white/70">
      {typeof value === "string" ? value : JSON.stringify(value, null, 2)}
    </pre>
  );
}

type ReviewState = "有证据" | "需要你判断" | "本次未覆盖";

type ReviewItem = {
  title: string;
  state: ReviewState;
  evidence: string;
};

function reviewStateClass(state: ReviewState) {
  if (state === "有证据") return "border-emerald-300/25 bg-emerald-300/[0.07] text-emerald-100";
  if (state === "需要你判断") return "border-amber-200/25 bg-amber-200/[0.07] text-amber-100";
  return "border-white/15 bg-white/[0.035] text-white/45";
}

function ReviewChecklist({ result }: { result: CreativeWorldPlanResult }) {
  const audit = result.audit;
  if (!audit) return null;
  const prompt = audit.prompt;
  const raw = audit.rawText;
  const hasWorldContext = /世界设定|世界背景|人物关系|认知边界/.test(prompt);
  const hasStaticBoundary = /不替玩家预写故事|故事由玩家进入游戏后发生/.test(prompt);
  const hasConcreteLife = /日常|生活|居民|住处|邻居/.test(`${prompt}\n${raw}`);
  const hasOriginalName = /环脊群落|第九居住脊/.test(`${prompt}\n${raw}`);
  const hasPlannedStory = /玩家(?:调查|站队|必须|需要).*|随后由|第一幕|任务链|选择后果/.test(raw);
  const hasProductionNotes = /第一版建议|优先体验|首批开放|后续章节|制作顺序/.test(raw);
  const hasCharacterMaterial = /主要人物|人物关系|说话|日常/.test(raw);
  const items: ReviewItem[] = [
    {
      title: "世界身份有没有被正确理解",
      state: hasWorldContext && hasConcreteLife ? "需要你判断" : "本次未覆盖",
      evidence: hasWorldContext
        ? "提示里确实带入了世界设定、生活方式和美术方向；接下来要看模型有没有把它们整理成你认可的世界，而不是只复述设定。"
        : "这次没有把世界背景交给模型。",
    },
    {
      title: "有没有替玩家预写故事",
      state: hasStaticBoundary && !hasPlannedStory ? "有证据" : "需要你判断",
      evidence: hasPlannedStory ? "原始结果中仍出现了调查、站队、随后揭晓、任务链或选择后果，需要逐句检查。" : "没有发现调查、站队、随后揭晓、任务链或选择后果。",
    },
    {
      title: "人物是否写成可表演的档案",
      state: hasCharacterMaterial ? "需要你判断" : "本次未覆盖",
      evidence: hasCharacterMaterial ? "结果已经包含人物、说话方式、日常和关系；还需要人工判断是否像角色卡，而不是人物剧情简介。" : "结果没有形成可检查的人物资料。",
    },
    {
      title: "原创名词有没有直接泄漏给图片模型",
      state: hasOriginalName ? "需要你判断" : "有证据",
      evidence: hasOriginalName
        ? "原创名词出现在文字模型上下文中是正常的；但本次没有调用 Image2，所以还没有验证它是否被翻译成普通画师能画的语言。"
        : "当前完整上下文里没有发现项目原创专名。",
    },
    {
      title: "正文有没有混入制作计划",
      state: hasProductionNotes ? "需要你判断" : "有证据",
      evidence: hasProductionNotes ? "仍发现第一版、优先体验、首批开放、后续章节或制作顺序等产品规划语言。" : "没有发现第一版范围、首批开放或制作顺序。区域数由独立 JSON 字段返回。",
    },
    {
      title: "人物是否和地点、世界生活有关",
      state: hasConcreteLife ? "需要你判断" : "本次未覆盖",
      evidence: hasConcreteLife
        ? "结果里出现了居民生活、邻里和日常互动，但还没有形成‘人物 + 具体地点 + 正在做什么’的场景安排。"
        : "当前结果没有人物与地点的生活安排。",
    },
    {
      title: "图片提示是否像人对画师说话",
      state: "本次未覆盖",
      evidence: "这次只调用文字企划模型，没有 Image2 图片提示；不能用世界企划正文代替图片提示验收。",
    },
    {
      title: "正文有没有解释后台和后续调用",
      state: /后续调用|系统使用|进入游戏后发生/.test(raw) ? "需要你判断" : "有证据",
      evidence: /后续调用|系统使用|进入游戏后发生/.test(raw)
        ? "结果仍在解释故事何时生成或这张卡怎样被系统使用；这些说明不属于世界内资料。"
        : "没有发现调用过程、系统用途或后台流程说明。",
    },
  ];

  return (
    <article className="border border-amber-200/20 bg-amber-200/[0.035] p-5 sm:p-7">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="text-xs uppercase text-amber-200/70">共同审核总表</p>
          <h2 className="mt-2 font-serif text-2xl">先一次看全，再逐句看全文</h2>
        </div>
        <p className="text-xs text-white/35">这是程序预审，不替你决定文字是否好</p>
      </div>
      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        {items.map((item) => (
          <div key={item.title} className="border border-white/10 bg-black/15 p-4">
            <div className="flex items-start gap-3">
              {item.state === "有证据" ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-200" /> : <CircleHelp size={16} className="mt-0.5 shrink-0 text-amber-200" />}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm text-white/90">{item.title}</h3>
                  <span className={`border px-1.5 py-0.5 text-[10px] ${reviewStateClass(item.state)}`}>{item.state}</span>
                </div>
                <p className="mt-2 text-xs leading-6 text-white/55">{item.evidence}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-5 border-t border-white/10 pt-4 text-sm leading-7 text-white/65">
        <span className="text-amber-100/85">本次审核结论：</span>
        这一次只验收静态世界卡正文。重点是世界、玩家身份、人物、关系、地点和认知边界是否像真实世界书；五场景连接和 Image2 画师语言仍由各自的独立调用验收。
      </div>
    </article>
  );
}

function RuntimeRegionReview({ preview }: { preview: RuntimeRegionPlanPreview }) {
  const audit = preview.audit;
  const plan = preview.plan as RuntimeRegionPlanV6;
  const scenes = Array.isArray(plan?.scenes) ? plan.scenes : [];
  const hasFiveScenes = scenes.length === 5;
  const mainScenes = scenes.filter((scene) => scene.role === "main");
  const bridgeScenes = scenes.filter((scene) => scene.role === "bridge");
  const hasDistinctNames = new Set(scenes.map((scene) => scene.name.trim()).filter(Boolean)).size === scenes.length;
  const hasImagePrompts = scenes.every((scene) => scene.imagePrompt.trim().length > 0);
  const hasProgramLeak = scenes.some((scene) => /热点|坐标|存档|UI|程序|路线用途|sceneIndex|mapPosition/i.test(`${scene.imagePrompt}\n${scene.description}`));
  const hasCharacterPlan = plan.characters.length > 0 && plan.characters.every((character) => character.actions.length > 0);
  const checks = [
    ["五个场景是否完整", hasFiveScenes, `当前返回 ${scenes.length} 个场景。`],
    ["A/C/E 主场景与 B/D 连接场景是否分开", mainScenes.length === 3 && bridgeScenes.length === 2, `主场景 ${mainScenes.length} 个，连接场景 ${bridgeScenes.length} 个。`],
    ["五个地点是否有独立名称", hasDistinctNames, hasDistinctNames ? "名称没有重复。" : "发现重复或空名称。"],
    ["地点提示是否已写出可检查的图片句", hasImagePrompts, hasImagePrompts ? "每个场景都有图片句。" : "至少一个场景没有图片句。"],
    ["图片句是否混入程序用途或 UI 合同", !hasProgramLeak, hasProgramLeak ? "发现需要人工检查的内部词语。" : "未发现这些内部词语。"],
    ["人物是否有地点与动作安排", hasCharacterPlan, hasCharacterPlan ? `返回 ${plan.characters.length} 个人物，均有动作。` : "人物或动作安排不完整。"],
  ] as const;

  return (
    <section className="space-y-6 border-t border-white/10 pt-8">
      <div className="border border-amber-200/20 bg-amber-200/[0.035] p-5 sm:p-7">
        <p className="text-xs uppercase text-amber-200/70">五场景共同审核</p>
        <h2 className="mt-2 font-serif text-2xl">一次看完 A/B/C/D/E、人物和真实提示词</h2>
        <div className="mt-5 grid gap-3 lg:grid-cols-2">
          {checks.map(([title, passed, evidence]) => (
            <div key={title} className={`border p-4 ${passed ? "border-emerald-300/25 bg-emerald-300/[0.07]" : "border-amber-200/25 bg-amber-200/[0.07]"}`}>
              <div className="flex items-start gap-3">
                {passed ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-200" /> : <CircleHelp size={16} className="mt-0.5 shrink-0 text-amber-200" />}
                <div><h3 className="text-sm text-white/90">{title}</h3><p className="mt-2 text-xs leading-6 text-white/55">{evidence}</p></div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {audit && (
        <>
          <article className="border border-white/10 bg-white/[0.02] p-5 sm:p-7">
            <h2 className="font-serif text-2xl">五场景：最终发送给文字模型的完整 prompt</h2>
            <p className="mt-2 text-xs text-white/35">参考图：{audit.inputImages.length ? audit.inputImages.map((image) => image.label).join("、") : "无"}</p>
            <JsonBlock value={audit.prompt} />
          </article>
          <article className="border border-white/10 bg-white/[0.02] p-5 sm:p-7">
            <h2 className="font-serif text-2xl">五场景：模型原始 JSON</h2>
            <JsonBlock value={audit.rawText} />
          </article>
        </>
      )}

      <article className="border border-white/10 bg-white/[0.02] p-5 sm:p-7">
        <h2 className="font-serif text-2xl">五场景：程序规范化后的可玩规划</h2>
        <div className="mt-5 space-y-4">
          {scenes.map((scene) => (
            <div key={scene.id} className="border border-white/10 bg-black/15 p-4">
              <div className="flex flex-wrap items-baseline gap-3"><span className="font-mono text-amber-200">{sceneLetter(scene.index)}</span><h3 className="text-lg text-white">{scene.name}</h3><span className="text-xs text-white/35">{scene.role === "main" ? "主场景" : "连接场景"}</span></div>
              <p className="mt-2 text-sm leading-6 text-white/65">{scene.description}</p>
              <p className="mt-3 text-sm leading-6 text-white/85"><span className="text-white/35">模型图片句：</span>{scene.imagePrompt}</p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-emerald-100/80"><span className="text-white/35">程序组装后的连接图句：</span>{buildRuntimeRegionSceneImagePrompt(scene, scenes)}</p>
            </div>
          ))}
        </div>
      </article>

      <article className="border border-white/10 bg-white/[0.02] p-5 sm:p-7">
        <h2 className="font-serif text-2xl">人物与地点安排</h2>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {plan.characters.map((character) => (
            <div key={character.characterId} className="border border-white/10 bg-black/15 p-4">
              <h3 className="text-lg text-white">{character.profile?.name || character.characterId}</h3>
              {character.profile?.visualPrompt && <p className="mt-2 text-sm leading-6 text-white/65">人物设计句：{character.profile.visualPrompt}</p>}
              <ul className="mt-3 space-y-2 text-sm leading-6 text-white/65">
                {character.actions.map((action) => <li key={action.id}><span className="text-white/90">{scenes.find((scene) => scene.id === action.sceneId)?.name || action.sceneId}：{action.stateLabel}</span><br />{action.visualDescription}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </article>
    </section>
  );
}

export function CreativeWorldPlanAuditPreview() {
  const scenarios = useMemo(
    () => loadScenarios(builtInScenarios, { persistMigrations: false }),
    [],
  );
  const defaultScenario = scenarios[0];
  const [scenarioId, setScenarioId] = useState(defaultScenario.id);
  const [wish, setWish] = useState(DEFAULT_WISH);
  const [result, setResult] = useState<CreativeWorldPlanResult | null>(null);
  const [regionIdea, setRegionIdea] = useState(DEFAULT_REGION_IDEA);
  const [regionCharacter, setRegionCharacter] = useState(DEFAULT_REGION_CHARACTER);
  const [regionLocations, setRegionLocations] = useState(() => Array(5).fill(""));
  const [regionPreview, setRegionPreview] = useState<RuntimeRegionPlanPreview | null>(null);
  const [characterIdea, setCharacterIdea] = useState(DEFAULT_CHARACTER_IDEA);
  const [playerLine, setPlayerLine] = useState(DEFAULT_PLAYER_LINE);
  const [characterPreview, setCharacterPreview] = useState<{
    dossier: CharacterDossierDraftResult;
    dialogue: DialogueLineResult;
  } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const run = async () => {
    if (loading || !wish.trim()) return;
    const scenario = scenarios.find((item) => item.id === scenarioId) || defaultScenario;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const next = await previewCreativeWorldPlan({
        scenario,
        settings: loadSettings(),
        wish: wish.trim(),
      });
      setResult(next);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  };

  const runRegion = async () => {
    if (loading || !regionIdea.trim()) return;
    const scenario = scenarios.find((item) => item.id === scenarioId) || defaultScenario;
    setLoading(true);
    setError("");
    setRegionPreview(null);
    try {
      const next = await previewRuntimeRegionPlan({
        regionId: `creative_world_plan_audit_region_${Date.now()}`,
        entryActionText: regionIdea.trim(),
        currentScene: makeRegionPreviewSource(scenario) as any,
        sceneHistory: [],
        settings: loadSettings(),
        activeScenario: scenario,
        runtimeRegionOptions: {
          size: 5,
          newCharacterCount: 1,
          newCharacterDescription: regionCharacter.trim(),
          locationDescriptions: regionLocations,
          reviewCharacterDesigns: false,
        },
        mapContext: {
          mapSpaceId: "creative_world_plan_audit_space",
          sourceMapSpaceId: "creative_world_plan_audit_space",
          placementMode: "adjacent",
          targetGridX: 0,
          targetGridY: -1,
          entrySide: "bottom",
          neighbors: [],
        },
      });
      setRegionPreview(next);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  };

  const runCharacter = async () => {
    if (loading || !characterIdea.trim() || !playerLine.trim()) return;
    const scenario = scenarios.find((item) => item.id === scenarioId) || defaultScenario;
    const settings = loadSettings();
    setLoading(true);
    setError("");
    setCharacterPreview(null);
    try {
      const dossier = await generateCharacterDossier({
        settings,
        activeScenario: scenario,
        request: characterIdea.trim(),
        currentProfile: {},
        previewOnly: true,
      });
      const characterName = dossier.profile.name;
      const dialogue = await generateDialogueLine({
        currentScene: makeCharacterPreviewScene(scenario) as any,
        sceneHistory: [],
        settings,
        activeScenario: scenario,
        characterName,
        entityKind: "character",
        entityName: characterName,
        interactionMode: "dialogue",
        playerText: playerLine.trim(),
        dialogueHistory: [],
        characterProfile: dossier.profile,
        previewOnly: true,
      });
      setCharacterPreview({ dossier, dialogue });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  };

  const previewCharacterPrompts = async () => {
    if (loading || !characterIdea.trim() || !playerLine.trim()) return;
    const scenario = scenarios.find((item) => item.id === scenarioId) || defaultScenario;
    const settings = loadSettings();
    setLoading(true);
    setError("");
    setCharacterPreview(null);
    try {
      const dossier = await generateCharacterDossier({
        settings,
        activeScenario: scenario,
        request: characterIdea.trim(),
        currentProfile: {},
        promptOnly: true,
      });
      const previewProfile = {
        ...dossier.profile,
        name: "钟表匠",
        identity: dossier.profile.identity || "修理旧钟表的师傅",
        personality: dossier.profile.personality || characterIdea.trim(),
        speakingStyle: dossier.profile.speakingStyle || "根据关系和现场自然回答，不使用固定口癖。",
        speechExamples: dossier.profile.speechExamples?.length
          ? dossier.profile.speechExamples
          : ["情境：玩家问起一件旧物。表现：他先确认物品细节，再决定愿意说到哪里。"],
        dossierNotes: dossier.profile.dossierNotes || "不知道自己没有亲历或被告知的事；不要把克制演成冷漠。",
      };
      const dialogue = await generateDialogueLine({
        currentScene: makeCharacterPreviewScene(scenario) as any,
        sceneHistory: [],
        settings,
        activeScenario: scenario,
        characterName: previewProfile.name,
        entityKind: "character",
        entityName: previewProfile.name,
        interactionMode: "dialogue",
        playerText: playerLine.trim(),
        dialogueHistory: [],
        characterProfile: previewProfile,
        promptOnly: true,
      });
      setCharacterPreview({ dossier: { ...dossier, profile: previewProfile }, dialogue });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#0a0b0d] px-5 py-8 text-white sm:px-8 lg:px-12">
      <div className="mx-auto max-w-7xl">
        <header className="border-b border-white/10 pb-6">
          <p className="text-xs font-medium uppercase text-amber-200/70">开发只读预演</p>
          <h1 className="mt-2 font-serif text-3xl">一句话生成世界：真实文字调用</h1>
          <p className="mt-3 max-w-4xl text-sm leading-7 text-white/55">
            这页只调用一次文字模型，不调用 Image2、不生成图片、不写入世界或存档。结果按“玩家输入 → 最终发送全文 → 模型原文 → 程序整理结果”展示。
          </p>
        </header>

        <section className="mt-6 border border-white/10 bg-white/[0.02] p-5 sm:p-7">
          <label className="block text-sm text-white/55">
            作为当前世界卡背景使用的已有世界
            <select value={scenarioId} onChange={(event) => setScenarioId(event.target.value)} className="mt-2 w-full border border-white/15 bg-[#131519] px-3 py-2.5 text-white outline-none focus:border-amber-200/50">
              {scenarios.map((scenario) => <option key={scenario.id} value={scenario.id}>{scenario.title}</option>)}
            </select>
          </label>
          <label className="mt-5 block text-sm text-white/55">
            玩家 / 创作者说的话
            <textarea value={wish} onChange={(event) => setWish(event.target.value)} rows={5} className="mt-2 w-full resize-y border border-white/15 bg-[#131519] px-3 py-3 text-sm leading-6 text-white outline-none focus:border-amber-200/50" />
          </label>
          <div className="mt-8 border-t border-white/10 pt-5">
            <p className="text-xs uppercase text-amber-200/70">五场景新区文字预演（独立调用）</p>
            <label className="mt-3 block text-sm text-white/55">玩家进入边缘时说的话<textarea value={regionIdea} onChange={(event) => setRegionIdea(event.target.value)} rows={2} className="mt-2 w-full resize-y border border-white/15 bg-[#131519] px-3 py-2.5 text-sm leading-6 text-white outline-none focus:border-amber-200/50" /></label>
            <label className="mt-3 block text-sm text-white/55">新人物想法<input value={regionCharacter} onChange={(event) => setRegionCharacter(event.target.value)} className="mt-2 w-full border border-white/15 bg-[#131519] px-3 py-2.5 text-sm text-white outline-none focus:border-amber-200/50" /></label>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {regionLocations.map((value, index) => <label key={index} className="text-xs text-white/45">{sceneLetter(index)} 地点想法<input value={value} onChange={(event) => setRegionLocations((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} className="mt-1 w-full border border-white/15 bg-[#131519] px-2 py-2 text-sm text-white outline-none focus:border-amber-200/50" /></label>)}
            </div>
            <button type="button" onClick={runRegion} disabled={loading || !regionIdea.trim()} className="mt-4 inline-flex h-10 items-center gap-2 border border-emerald-200/40 bg-emerald-100 px-4 text-sm font-medium text-black disabled:cursor-not-allowed disabled:opacity-40">
              {loading ? <LoaderCircle size={16} className="animate-spin" /> : <Play size={16} />}
              {loading ? "正在调用五场景" : "调用一次五场景新区规划"}
            </button>
          </div>
          <div className="mt-8 border-t border-white/10 pt-5">
            <p className="text-xs uppercase text-sky-200/70">人物档案与互动预演（两次独立文字调用）</p>
            <p className="mt-2 text-xs leading-6 text-white/40">先让人物设定师整理档案，再把同一份档案交给互动模型表演。不会保存人物，也不会修改世界。</p>
            <label className="mt-3 block text-sm text-white/55">人物想法<textarea value={characterIdea} onChange={(event) => setCharacterIdea(event.target.value)} rows={3} className="mt-2 w-full resize-y border border-white/15 bg-[#131519] px-3 py-2.5 text-sm leading-6 text-white outline-none focus:border-sky-200/50" /></label>
            <label className="mt-3 block text-sm text-white/55">玩家对他说的话<input value={playerLine} onChange={(event) => setPlayerLine(event.target.value)} className="mt-2 w-full border border-white/15 bg-[#131519] px-3 py-2.5 text-sm text-white outline-none focus:border-sky-200/50" /></label>
            <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={previewCharacterPrompts} disabled={loading || !characterIdea.trim() || !playerLine.trim()} className="inline-flex h-10 items-center gap-2 border border-white/20 px-4 text-sm font-medium text-white/75 disabled:cursor-not-allowed disabled:opacity-40">
              <CircleHelp size={16} />
              只看两份最终提示词
            </button>
            <button type="button" onClick={runCharacter} disabled={loading || !characterIdea.trim() || !playerLine.trim()} className="inline-flex h-10 items-center gap-2 border border-sky-200/40 bg-sky-100 px-4 text-sm font-medium text-black disabled:cursor-not-allowed disabled:opacity-40">
              {loading ? <LoaderCircle size={16} className="animate-spin" /> : <Play size={16} />}
              {loading ? "正在生成档案与互动" : "生成一次人物档案，再表演一轮"}
            </button>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" onClick={run} disabled={loading || !wish.trim()} className="inline-flex h-10 items-center gap-2 border border-amber-200/40 bg-amber-100 px-4 text-sm font-medium text-black disabled:cursor-not-allowed disabled:opacity-40">
              {loading ? <LoaderCircle size={16} className="animate-spin" /> : <Play size={16} />}
              {loading ? "正在调用（只调用一次）" : "调用一次并查看全文"}
            </button>
            <button type="button" onClick={() => { setWish(DEFAULT_WISH); setResult(null); setError(""); }} disabled={loading} title="重置测试输入" className="inline-flex h-10 w-10 items-center justify-center border border-white/15 text-white/55 hover:text-white disabled:opacity-40">
              <RotateCcw size={16} />
            </button>
            <span className="text-xs text-white/35">不会自动重试；供应商或 Key 出错会直接显示。</span>
          </div>
        </section>

        {error && <div className="mt-6 flex items-start gap-3 border border-red-300/20 bg-red-300/[0.06] p-4 text-sm leading-6 text-red-100"><AlertCircle size={18} className="mt-0.5 shrink-0" />{error}</div>}

        {result?.audit && (
          <section className="mt-8 space-y-6">
            <div className="border border-emerald-300/20 bg-emerald-300/[0.04] p-5">
              <p className="text-xs uppercase text-emerald-200/70">调用状态</p>
              <p className="mt-2 text-sm text-white/75">{result.audit.provider} · {result.audit.model} · {result.audit.status}</p>
            </div>
            <ReviewChecklist result={result} />
            <article className="border border-white/10 bg-white/[0.02] p-5 sm:p-7">
              <h2 className="font-serif text-2xl">1. 最终实际发送给文字模型的完整 prompt</h2>
              <p className="mt-2 text-xs leading-5 text-white/35">这里已经包含正式调用会追加的规则补丁；这是这次最重要的检查对象。</p>
              <JsonBlock value={result.audit.prompt} />
            </article>
            <article className="border border-white/10 bg-white/[0.02] p-5 sm:p-7">
              <h2 className="font-serif text-2xl">2. 文字模型真实原始返回</h2>
              <JsonBlock value={result.audit.rawText} />
            </article>
            <article className="border border-white/10 bg-white/[0.02] p-5 sm:p-7">
              <h2 className="font-serif text-2xl">3. 程序整理后交给下一步的结果</h2>
              <JsonBlock value={result.audit.normalized} />
            </article>
          </section>
        )}

        {regionPreview && <RuntimeRegionReview preview={regionPreview} />}

        {characterPreview && (
          <section className="mt-8 space-y-6 border-t border-white/10 pt-8">
            <div className="border border-sky-200/20 bg-sky-200/[0.035] p-5 sm:p-7">
              <p className="text-xs uppercase text-sky-200/70">人物联合审计</p>
              <h2 className="mt-2 font-serif text-2xl">从一句人物想法，到真实的一轮表演</h2>
              <p className="mt-3 text-sm leading-7 text-white/55">档案：{characterPreview.dossier.audit?.provider || "unknown"} · {characterPreview.dossier.audit?.model || "unknown"}。互动：{characterPreview.dialogue.audit?.provider || "unknown"} · {characterPreview.dialogue.audit?.model || "unknown"}。</p>
            </div>
            <article className="border border-white/10 bg-white/[0.02] p-5 sm:p-7">
              <h2 className="font-serif text-2xl">1. 人物设定师收到的完整提示词</h2>
              <JsonBlock value={characterPreview.dossier.audit?.prompt || "开发审计全文未返回"} />
            </article>
            <article className="border border-white/10 bg-white/[0.02] p-5 sm:p-7">
              <h2 className="font-serif text-2xl">2. 人物设定师的原始返回</h2>
              <JsonBlock value={characterPreview.dossier.audit?.rawText || characterPreview.dossier.profile} />
            </article>
            <article className="border border-white/10 bg-white/[0.02] p-5 sm:p-7">
              <h2 className="font-serif text-2xl">3. 程序真正保存和交给互动的档案</h2>
              <JsonBlock value={characterPreview.dossier.profile} />
            </article>
            <article className="border border-white/10 bg-white/[0.02] p-5 sm:p-7">
              <h2 className="font-serif text-2xl">4. 互动模型收到的完整提示词</h2>
              <JsonBlock value={characterPreview.dialogue.audit?.prompt || "开发审计全文未返回"} />
            </article>
            <article className="border border-white/10 bg-white/[0.02] p-5 sm:p-7">
              <h2 className="font-serif text-2xl">5. 互动模型的原始返回</h2>
              <JsonBlock value={characterPreview.dialogue.audit?.rawText || characterPreview.dialogue} />
            </article>
            <article className="border border-white/10 bg-white/[0.02] p-5 sm:p-7">
              <h2 className="font-serif text-2xl">6. 玩家最终看到的人物表演</h2>
              <p className="mt-4 whitespace-pre-wrap text-base leading-8 text-white/85">{characterPreview.dialogue.text}</p>
              <JsonBlock value={{
                portraitVariantId: characterPreview.dialogue.portraitVariantId,
                portraitMood: characterPreview.dialogue.portraitMood,
                statusUpdates: characterPreview.dialogue.statusUpdates,
                worldUpdates: characterPreview.dialogue.worldUpdates,
              }} />
            </article>
          </section>
        )}

        {result && !result.audit && (
          <div className="mt-8 border border-amber-200/20 bg-amber-200/[0.04] p-5 text-sm leading-7 text-amber-100/80">这次返回的是正式结果，但服务端没有附带审计全文。请确认当前页面运行在开发环境。</div>
        )}
      </div>
    </main>
  );
}
