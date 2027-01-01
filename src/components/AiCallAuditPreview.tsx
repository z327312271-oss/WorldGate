import { ClipboardList, Eye, Filter, Layers3, ShieldAlert } from "lucide-react";
import { useMemo, useState } from "react";

type AuditStatus = "已按调用接入" | "部分接入" | "尚未单独接入";
type AuditTarget = "玩家" | "程序" | "图片模型" | "创作者" | "下游模型";

type CallAudit = {
  id: string;
  title: string;
  group: string;
  trigger: string;
  center: string;
  targets: AuditTarget[];
  canCombine: string[];
  mustNotDo: string[];
  promptId: string;
  status: AuditStatus;
  source: string[];
  risk: string;
  next: string;
};

const CALL_AUDITS: CallAudit[] = [
  {
    id: "world-plan",
    title: "一句话整理世界企划",
    group: "创建世界",
    trigger: "创作者输入一句愿望，要求模型先整理出可读企划案。",
    center: "把创作者真正想做的世界和玩法说清楚，先给人检查。",
    targets: ["创作者"],
    canCombine: ["世界魅力", "玩家视角", "核心人物", "区域方向", "候选玩法闭环"],
    mustNotDo: ["不要输出数据库字段", "不要直接生成图片", "不要把示例题材写成通用规则"],
    promptId: "world-card-creator / creative-plan",
    status: "部分接入",
    source: ["server/routes/scenarioRoutes.ts:1618", "src/components/ScenarioEditorModal.tsx:2241"],
    risk: "当前一次企划案要求过多，容易先填玩法、经济和状态，挤压场景与人物设计。",
    next: "先保留可读企划，再增加大众共识/原创设定和地点视点检查。",
  },
  {
    id: "world-structure",
    title: "已确认企划转保存结构",
    group: "创建世界",
    trigger: "创作者确认企划案并要求应用到世界。",
    center: "把已经确认的内容整理成程序能保存、能运行的第一版结构。",
    targets: ["程序"],
    canCombine: ["世界字段", "人物档案", "区域和地点结构", "开局结构"],
    mustNotDo: ["不要擅自增加玩法", "不要把内部字段写进图片提示", "不要覆盖创作者未要求修改的部分"],
    promptId: "world-card-creator / apply-creative-plan",
    status: "部分接入",
    source: ["server/routes/scenarioRoutes.ts:1717", "server/routes/scenarioRoutes.ts:2177"],
    risk: "保存结构字段很多，当前容易把完整游戏功能一次塞进第一版。",
    next: "把场景、人物和可玩最小闭环列为第一阶段，其余功能后置。",
  },
  {
    id: "initial-region",
    title: "初始世界区域规划",
    group: "创建世界",
    trigger: "世界企划确认后，需要把世界拆成多个大区域。",
    center: "决定哪些区域值得存在、彼此有什么区别，以及第一版先做什么。",
    targets: ["程序", "下游模型"],
    canCombine: ["区域身份", "区域关系", "地点数量建议", "世界气质的可见依据"],
    mustNotDo: ["不要直接生成具体图片", "不要把地图坐标当成场景美术要求", "不要把原创地名当成公共视觉共识"],
    promptId: "map-creator",
    status: "尚未单独接入",
    source: ["server/routes/scenarioRoutes.ts:2398"],
    risk: "目前主要是宽泛地图规划提示，尚未使用同一套公共共识/原创设定判断。",
    next: "先让区域规划输出可读区域身份，再交给地点设计调用。",
  },
  {
    id: "runtime-region",
    title: "游玩中五场景新区规划",
    group: "游玩扩展",
    trigger: "玩家框选入口，填写奇数地点数量、地点想法和人物想法。",
    center: "一次设计完整的新区域：A/C/E 主场景、B/D 连接场景、人物安排和地图位置。",
    targets: ["程序", "下游模型"],
    canCombine: ["区域构思", "五个地点", "人物安排", "二维位置", "连接关系"],
    mustNotDo: ["不要把程序合同写进 imagePrompt", "不要设计当前已取消的固定功能物", "不要把连接场景写成路线说明书"],
    promptId: "plan-runtime-region",
    status: "部分接入",
    source: ["server/routes/sceneRoutes.ts:15398", "src/lib/runtimeRegionPlan.ts:147"],
    risk: "地点设计和大量程序字段仍在一个长提示里；世界视觉依据、空间视点和原创专名规则还不够明确。",
    next: "先继续用预演页测试文字，确认后再修改正式合同。",
  },
  {
    id: "enter-judgment",
    title: "玩家框选进入判定",
    group: "游玩扩展",
    trigger: "玩家框选全景区域并选择进入。",
    center: "判断选区是否能成为一个与当前画面相连的新空间。",
    targets: ["程序", "下游模型"],
    canCombine: ["选区识别", "可达性判断", "空间类型", "是否需要新场景"],
    mustNotDo: ["不要继续写完整剧情", "不要凭关键词创造地点", "不要把玩家未做的行动当成已经发生"],
    promptId: "resolve-region-action",
    status: "已按调用接入",
    source: ["server/routes/sceneRoutes.ts:5904", "server/routes/sceneRoutes.ts:3529"],
    risk: "提示中仍同时包含视觉判断、剧情反馈和探索分支，需继续检查输出边界。",
    next: "保留一次调用，但明确程序判断和下游场景句是两种交付物。",
  },
  {
    id: "scene-image",
    title: "当前场景图片生成",
    group: "图片",
    trigger: "系统准备生成一张空场景或场景更新图。",
    center: "只告诉画师当前要画的空间和这次必须控制的可见内容。",
    targets: ["图片模型"],
    canCombine: ["地点", "必要的可见特征", "视点/构图", "画风", "真实参考图关系"],
    mustNotDo: ["不要发送内部名词", "不要发送地图/UI/存档用途", "不要让补充句改变当前空间和视点"],
    promptId: "generate-runtime-region-scene-image / generate-scene-image",
    status: "部分接入",
    source: ["server/routes/sceneRoutes.ts:18229", "docs/IMAGE_PROMPT_RULES.md"],
    risk: "统一边界已接入，但世界视觉依据和视点无歧义规则尚未完整进入正式拼接。",
    next: "先只读审计最终完整文字，再做最小 A/B/C 图片实验。",
  },
  {
    id: "character-dialogue",
    title: "玩家与人物互动",
    group: "游玩互动",
    trigger: "玩家点击人物并输入一句话或一个行动。",
    center: "让当前人物依据自己的身份、知识和关系回应玩家。",
    targets: ["玩家"],
    canCombine: ["理解玩家本轮输入", "人物回应", "当前动作", "少量现场反馈"],
    mustNotDo: ["不要替玩家决定", "不要让不在场人物突然参与", "不要读取人物不可能知道的幕后事实"],
    promptId: "generate-dialogue-line-character",
    status: "已按调用接入",
    source: ["server/routes/sceneRoutes.ts:5778", "shared/aiContentRules.ts:89"],
    risk: "规则映射已经存在，仍需单独检查人物回复是否被舞台事件或全局规则污染。",
    next: "做一次真实关闭前后的输入/输出审计，不生成素材。",
  },
  {
    id: "character-package-plan",
    title: "人物状态包规划",
    group: "人物美术",
    trigger: "系统为一个场景准备同场人物状态。",
    center: "规划一张母图里人物各自做什么，并为程序提供可定位的候选区域。",
    targets: ["程序", "图片模型"],
    canCombine: ["人物动作", "动作关系", "人物不遮挡", "候选矩形"],
    mustNotDo: ["不要把裁切流程写给图片模型", "不要让人物动作重做场景设计", "不要安排当前规则未启用的固定物"],
    promptId: "character-state-package-plan",
    status: "部分接入",
    source: ["server/routes/sceneRoutes.ts:9418", "workflows/project-workflows.json:character-state-package"],
    risk: "同一调用既负责候选动作又负责像素矩形，需明确哪些字段只给程序。",
    next: "保留母图、多人物、多动作和后处理链；只简化交给图片模型的那句动作要求。",
  },
  {
    id: "scene-hotspot",
    title: "场景热点与位置识别",
    group: "视觉识别",
    trigger: "场景图片生成后，系统识别可进入、可互动或可返回的位置。",
    center: "只根据真实图片报告看得见的对象、入口和位置。",
    targets: ["程序"],
    canCombine: ["对象识别", "位置估计", "类型分类", "置信度"],
    mustNotDo: ["不要编造图片中没有的对象", "不要把路线用途当作视觉事实", "不要替玩家决定剧情意义"],
    promptId: "plan-region-interaction-hotspot / place-opening-hotspots",
    status: "已按调用接入",
    source: ["server/routes/sceneRoutes.ts:4362", "server/routes/sceneRoutes.ts:13771"],
    risk: "识别结果会被程序消费，需继续检查世界私有名词是否被误当成视觉识别答案。",
    next: "后续把它和地图 UI 点位审计分开，不让识别员承担美术设计。",
  },
];

const GROUPS = ["全部", ...Array.from(new Set(CALL_AUDITS.map((item) => item.group)))];

function statusClass(status: AuditStatus) {
  if (status === "已按调用接入") return "border-emerald-300/25 bg-emerald-300/10 text-emerald-100";
  if (status === "部分接入") return "border-amber-200/25 bg-amber-200/10 text-amber-100";
  return "border-red-300/25 bg-red-300/10 text-red-100";
}

export function AiCallAuditPreview() {
  const [group, setGroup] = useState("全部");
  const [selectedId, setSelectedId] = useState(CALL_AUDITS[0].id);
  const filtered = useMemo(
    () => (group === "全部" ? CALL_AUDITS : CALL_AUDITS.filter((item) => item.group === group)),
    [group],
  );
  const selected = filtered.find((item) => item.id === selectedId) || filtered[0] || CALL_AUDITS[0];

  return (
    <main className="min-h-screen bg-[#0a0b0d] px-5 py-8 text-white sm:px-8 lg:px-12">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-wrap items-end justify-between gap-5 border-b border-white/10 pb-6">
          <div>
            <p className="text-xs font-medium uppercase text-amber-200/70">开发只读审计</p>
            <h1 className="mt-2 font-serif text-3xl">AI 调用与提示边界</h1>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-white/55">
              按真实调用查看中心任务、输出接收者和规则缺口。此页不调用文字模型或图片模型，不写入世界和存档。
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-white/40">
            <ShieldAlert size={15} /> 当前只做审计，不修改正式生成链
          </div>
        </header>

        <section className="mt-6 grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <aside className="border border-white/10 bg-white/[0.02] p-3">
            <div className="flex items-center gap-2 px-2 pb-3 text-xs text-white/40">
              <Filter size={14} /> 调用分类
            </div>
            <div className="mb-3 flex flex-wrap gap-1.5 px-1">
              {GROUPS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setGroup(item)}
                  className={`border px-2 py-1 text-[11px] ${group === item ? "border-amber-200/50 bg-amber-100 text-black" : "border-white/10 text-white/50 hover:text-white"}`}
                >
                  {item}
                </button>
              ))}
            </div>
            <nav className="space-y-1">
              {filtered.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`w-full border px-3 py-3 text-left transition ${selected.id === item.id ? "border-amber-200/35 bg-amber-100/[0.08]" : "border-transparent hover:border-white/10 hover:bg-white/[0.03]"}`}
                >
                  <span className="block text-sm text-white/85">{item.title}</span>
                  <span className="mt-1 block text-[11px] text-white/35">{item.promptId}</span>
                  <span className={`mt-2 inline-flex border px-1.5 py-0.5 text-[10px] ${statusClass(item.status)}`}>{item.status}</span>
                </button>
              ))}
            </nav>
          </aside>

          <section className="min-w-0 border border-white/10 bg-white/[0.02] p-5 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
              <div>
                <p className="text-xs uppercase text-amber-200/60">{selected.group}</p>
                <h2 className="mt-2 font-serif text-2xl text-white">{selected.title}</h2>
              </div>
              <span className={`border px-2 py-1 text-xs ${statusClass(selected.status)}`}>{selected.status}</span>
            </div>

            <div className="mt-6 grid gap-5 md:grid-cols-2">
              <div>
                <p className="text-xs text-white/35">触发</p>
                <p className="mt-2 text-sm leading-6 text-white/75">{selected.trigger}</p>
              </div>
              <div>
                <p className="text-xs text-white/35">中心任务</p>
                <p className="mt-2 text-sm leading-6 text-emerald-100/85">{selected.center}</p>
              </div>
            </div>

            <div className="mt-7 grid gap-5 md:grid-cols-2">
              <div>
                <p className="text-xs text-white/35">结果交给谁</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {selected.targets.map((target) => <span key={target} className="border border-white/15 px-2 py-1 text-xs text-white/65">{target}</span>)}
                </div>
              </div>
              <div>
                <p className="text-xs text-white/35">当前 promptId / 来源</p>
                <p className="mt-2 font-mono text-xs leading-6 text-white/60">{selected.promptId}</p>
                {selected.source.map((source) => <p key={source} className="font-mono text-[11px] leading-5 text-white/35">{source}</p>)}
              </div>
            </div>

            <div className="mt-7 grid gap-5 md:grid-cols-2">
              <div className="border-l border-emerald-300/30 pl-4">
                <p className="flex items-center gap-2 text-xs text-emerald-200/70"><Layers3 size={14} />可以一起输出</p>
                <ul className="mt-3 space-y-2 text-sm leading-6 text-white/65">{selected.canCombine.map((item) => <li key={item}>· {item}</li>)}</ul>
              </div>
              <div className="border-l border-red-300/30 pl-4">
                <p className="flex items-center gap-2 text-xs text-red-200/70"><ShieldAlert size={14} />不能顺手做</p>
                <ul className="mt-3 space-y-2 text-sm leading-6 text-white/65">{selected.mustNotDo.map((item) => <li key={item}>· {item}</li>)}</ul>
              </div>
            </div>

            <div className="mt-7 border-t border-white/10 pt-5">
              <p className="text-xs text-white/35">当前审计发现</p>
              <p className="mt-2 text-sm leading-7 text-amber-100/80">{selected.risk}</p>
              <p className="mt-4 text-xs text-white/35">建议的下一步</p>
              <p className="mt-2 text-sm leading-7 text-white/65">{selected.next}</p>
            </div>
          </section>
        </section>

        <footer className="mt-6 flex flex-wrap items-center gap-3 border-t border-white/10 pt-5 text-xs text-white/35">
          <ClipboardList size={15} />
          <span>这是当前代码的审计快照，不代表已经修改规则。</span>
          <span className="ml-auto inline-flex items-center gap-1"><Eye size={14} />下一步先由你检查调用边界</span>
        </footer>
      </div>
    </main>
  );
}
