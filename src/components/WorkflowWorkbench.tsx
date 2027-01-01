import { memo, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { createPortal } from "react-dom";
import {
  Brain,
  FileText,
  GitBranch,
  Image as ImageIcon,
  Link2,
  Loader2,
  MousePointer2,
  Plus,
  RefreshCcw,
  Save,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import {
  readProjectWorkflows,
  saveProjectWorkflows,
} from "../lib/api";
import type { GameSettings, RuntimePromptPatch } from "../config/defaultSettings";
import { AI_PROMPT_IDS, AUTHOR_PROMPT_CATALOG } from "../../shared/aiPromptCatalog";
import type {
  ProjectWorkflow,
  ProjectWorkflowKind,
  ProjectWorkflowDocument,
  WorkflowAiCall,
  WorkflowAiCallKind,
  WorkflowConnection,
  WorkflowStepNodeKind,
  WorkflowSyncStatus,
  WorkflowStep,
} from "../types/game";

type WorkflowWorkbenchProps = {
  open: boolean;
  onClose: () => void;
  settings: GameSettings;
  setSettings: Dispatch<SetStateAction<GameSettings>>;
};

const aiKindLabels: Record<WorkflowAiCallKind, string> = {
  text: "文字模型",
  image: "图片模型",
  system: "系统处理",
};

const aiKindStyles: Record<WorkflowAiCallKind, string> = {
  text: "border-sky-300/24 bg-sky-400/10 text-sky-50/86",
  image: "border-amber-200/28 bg-amber-400/12 text-amber-50/88",
  system: "border-emerald-200/22 bg-emerald-400/10 text-emerald-50/82",
};

const workflowKindLabels: Record<ProjectWorkflowKind, string> = {
  main: "主流程",
  subflow: "子流程",
  reference: "参考/旧流程",
  maintenance: "维护流程",
};

const workflowKindStyles: Record<ProjectWorkflowKind, string> = {
  main: "border-sky-200/18 bg-sky-400/8 text-sky-50/64",
  subflow: "border-fuchsia-200/22 bg-fuchsia-400/10 text-fuchsia-50/72",
  reference: "border-amber-200/18 bg-amber-400/8 text-amber-50/66",
  maintenance: "border-emerald-200/18 bg-emerald-400/8 text-emerald-50/64",
};

const syncStatusLabels: Record<WorkflowSyncStatus, string> = {
  synced: "已同步",
  needs_review: "需要检查",
};

const syncStatusStyles: Record<WorkflowSyncStatus, string> = {
  synced: "border-emerald-200/18 bg-emerald-400/8 text-emerald-50/64",
  needs_review: "border-amber-200/24 bg-amber-400/10 text-amber-50/76",
};

const NODE_WIDTH = 286;
const NODE_HEIGHT = 166;

type WorkflowPromptNode = {
  callIds: string[];
  promptId: string;
  target: "text" | "image";
  title: string;
  source: string;
  runtimeInputs: string;
  promptPreview: string;
};

const workflowPromptNodes: WorkflowPromptNode[] = [
  {
    callIds: ["free-text-llm"],
    promptId: AI_PROMPT_IDS.sceneStory,
    target: "text",
    title: "普通行动：剧情表现",
    source: "server/routes/sceneRoutes.ts -> buildScenePrompt()",
    runtimeInputs: "世界卡、当前场景、人物状态、历史记录、玩家本次行动。",
    promptPreview: "续写玩家行动后的场景，返回剧情、状态变化、行动选项，以及是否需要生成新画面。",
  },
  {
    callIds: ["light-scene-blueprint"],
    promptId: "light-scene-blueprint",
    target: "text",
    title: "框选新场景：蓝图规划",
    source: "server/routes/sceneRoutes.ts -> buildLightSceneBlueprintPrompt()",
    runtimeInputs: "玩家框选/标记图、当前场景、世界卡、地图上下文、历史事件。",
    promptPreview: "让文字模型判断新地点标题、固定人物/物件、场景画面、开场事件种子，并返回 JSON。",
  },
  {
    callIds: ["light-scene-panorama-image", "refresh-image-only-model", "preload-natural-panorama-image"],
    promptId: AI_PROMPT_IDS.sceneImage,
    target: "image",
    title: "场景全景图生成",
    source: "server/routes/sceneRoutes.ts -> compactSceneImagePrompt() / generateImage()",
    runtimeInputs: "当前 scene.imagePrompt、世界卡图片风格、人物画风、全局图片预设、必要时的过渡参考图。",
    promptPreview: "生成一张 360 全景图。第一人称站立视角，画面只显示眼前场景，并拼入地点要点和本次画面描述。",
  },
  {
    callIds: ["light-scene-registry"],
    promptId: "light-scene-registry",
    target: "text",
    title: "新场景：角色/拾取物登记",
    source: "server/routes/sceneRoutes.ts -> buildLightSceneRegistryPrompt()",
    runtimeInputs: "蓝图、目标场景、已有 worldCharacters、世界状态、世界卡角色档案。",
    promptPreview: "把蓝图转换成 persistent world records：固定人物、可拾取物、活动地点更新、在场/附近角色。",
  },
  {
    callIds: ["light-scene-director-event"],
    promptId: "light-scene-director-event",
    target: "text",
    title: "新场景：开场导演事件",
    source: "server/routes/sceneRoutes.ts -> buildLightSceneDirectorEventPrompt()",
    runtimeInputs: "蓝图、登记结果、目标场景、事件记忆、世界角色档案。",
    promptPreview: "为刚进入的新场景写一个可玩的开场事件，选择一个可见锚点，并返回 directorEvent JSON。",
  },
  {
    callIds: ["light-scene-hotspot-placement"],
    promptId: "light-scene-hotspot-placement",
    target: "text",
    title: "新场景：热点定位",
    source: "server/routes/sceneRoutes.ts -> buildLightSceneHotspotPlacementPrompt()",
    runtimeInputs: "新全景图、上一场景标记图、蓝图、登记结果、导演事件。",
    promptPreview: "在新全景图上放置返回点、固定人物、固定物、拾取物和区域热点，并返回像素 rect。",
  },
  {
    callIds: ["region-interaction-hotspot-planner", "plan-region-interaction-hotspot"],
    promptId: "plan-region-interaction-hotspot",
    target: "text",
    title: "框选互动：对象分类与热点规划",
    source: "server/routes/sceneRoutes.ts -> buildRegionInteractionHotspotPrompt()",
    runtimeInputs: "玩家框选区域截图、整张全景参考、玩家说明、当前场景、世界卡、已有热点。",
    promptPreview:
      "真实运行时只输出两类：character=人物，item=所有非人物对象。纸张、屏幕、机关、线索、危险物、背景固定物都归入 item，再用 interactionMode、focusVisualKind、focusDisplayMode 和 pickupMode 表达查看/使用/阅读/能否拾取。",
  },
  {
    callIds: ["preload-entry-vision"],
    promptId: "auto-preload-entry-suggestion",
    target: "text",
    title: "自动预加载：入口识别",
    source: "server/routes/sceneRoutes.ts -> buildPreloadEntrySuggestionPrompt()",
    runtimeInputs: "当前全景图、当前场景、地图上下文、世界卡。",
    promptPreview: "识别当前画面中最适合后台预加载的真实入口/可前往区域，并返回位置和理由。",
  },
  {
    callIds: ["preload-return-hotspot-placement"],
    promptId: "natural-panorama-return-hotspot-placement",
    target: "text",
    title: "预加载/自然全景：返回点定位",
    source: "server/routes/sceneRoutes.ts -> buildReturnHotspotPlacementPrompt()",
    runtimeInputs: "上一场景标记图、新场景全景图、进入动作和识别目标。",
    promptPreview: "在新场景中找出玩家最可能来时的空间连接，并返回一个返回热点点位/矩形。",
  },
  {
    callIds: ["enter-character-plan-llm", "refresh-package-plan-llm", "char-plan-llm"],
    promptId: "character-state-package-plan",
    target: "text",
    title: "互动对象状态包：规划",
    source: "server/routes/sceneRoutes.ts -> buildCharacterStatePlanPrompt()",
    runtimeInputs: "当前/过渡参考图、当前场景、世界角色、拾取物、事件记忆。",
    promptPreview: "规划哪些人物/物品/机关会成为可裁切的互动状态，返回候选、动作、互动语境和裁切意图。",
  },
  {
    callIds: ["char-scene-director-llm"],
    promptId: "scene-director-first-enter",
    target: "text",
    title: "互动对象状态包：场景导演",
    source: "server/routes/sceneRoutes.ts -> buildSceneDirectorPrompt()",
    runtimeInputs: "状态包规划、当前场景、世界状态、事件记忆。",
    promptPreview: "为首次进入或刷新后的场景安排可互动演出和事件锚点。",
  },
  {
    callIds: ["char-full-image", "refresh-package-image-model"],
    promptId: "character-package-full-state-image",
    target: "image",
    title: "互动对象状态包：全状态素材图",
    source: "server/routes/sceneRoutes.ts -> buildReverseFullStatePrompt() / buildTransitionFullStatePrompt()",
    runtimeInputs: "当前或过渡参考图、角色参考图、状态包规划。",
    promptPreview: "在一张素材图里自然画出所有候选互动对象/状态，供后续裁切成热点素材。",
  },
  {
    callIds: ["char-clean-image"],
    promptId: "character-package-clean-background-image",
    target: "image",
    title: "互动对象状态包：干净背景",
    source: "server/routes/sceneRoutes.ts -> buildReverseCleanBackgroundPrompt()",
    runtimeInputs: "全状态素材图。",
    promptPreview: "从全状态素材图中移除互动对象，生成可作为背景的干净版本。",
  },
  {
    callIds: ["char-crop-llm"],
    promptId: "interactive-entity-reverse-crop-audit",
    target: "text",
    title: "互动对象状态包：主体框选",
    source: "server/routes/sceneRoutes.ts -> buildReverseCharacterCropAuditPrompt()",
    runtimeInputs: "全状态素材图、状态包规划。",
    promptPreview: "让视觉文字模型框出每个互动主体的裁切矩形，并判断质量和初始交互文案。",
  },
  {
    callIds: ["char-return-placement-llm"],
    promptId: "interactive-entity-return-hotspot-placement",
    target: "text",
    title: "互动对象状态包：返回点定位",
    source: "server/routes/sceneRoutes.ts -> buildReturnHotspotPlacementPrompt()",
    runtimeInputs: "上一场景标记图、新场景全状态素材图、进入动作。",
    promptPreview: "在重互动素材图上识别返回上一场景的自然空间连接。",
  },
  {
    callIds: ["light-scene-character-art"],
    promptId: "generate-character-design-image",
    target: "image",
    title: "角色参考图生成",
    source: "server/routes/sceneRoutes.ts -> generateCharacterDesignImage()",
    runtimeInputs: "固定 NPC 的稳定外貌、世界卡图片风格、人物画风，以及全景人物裁图；不传当前场景状态与临时姿态。",
    promptPreview: "参考裁图只确认人物身份与稳定外貌；重新绘制精致自然、比例协调、面部细节清晰的完整人设图，不继承姿态、构图、光照、画面质量或环境。",
  },
  {
    callIds: ["light-scene-pickup-visual"],
    promptId: "generate-breach-visual-override",
    target: "image",
    title: "互动对象聚焦素材",
    source: "server/routes/sceneRoutes.ts -> generateBreachVisualOverride()",
    runtimeInputs: "热点/物品信息、当前场景、可能的全景图或裁切图参考。",
    promptPreview: "只画互动对象主体本身，不画外部场景，通常使用纯色底并保留主体完整边缘。",
  },
  {
    callIds: ["dialogue-text-llm", "generate-dialogue-line"],
    promptId: "generate-dialogue-line-character",
    target: "text",
    title: "互动回复：人物",
    source: "server/routes/sceneRoutes.ts -> buildDialoguePrompt()",
    runtimeInputs: "人物热点、角色档案、人物状态、当前场景、玩家输入、互动历史、状态栏、世界账本。",
    promptPreview:
      "真实命中 promptId=generate-dialogue-line-character。只在 entityKind=character 的热点上生效，用角色档案和状态写人物当下的回应、动作、态度变化，并可返回 portraitVariantId、statusUpdates、worldUpdates。",
  },
  {
    callIds: ["dialogue-text-llm", "generate-dialogue-line"],
    promptId: "generate-dialogue-line-item",
    target: "text",
    title: "互动回复：物品",
    source: "server/routes/sceneRoutes.ts -> buildDialoguePrompt()",
    runtimeInputs: "所有非人物热点、可选视觉证据、当前场景、玩家输入、互动历史、状态栏、世界账本。",
    promptPreview:
      "真实命中 promptId=generate-dialogue-line-item。所有非人物互动都会走这里：物品、纸张、屏幕、机关、线索、危险物、背景固定物。写查看、触摸、使用、调查或应对后的反馈，不能把非人物对象写成 NPC 说话。",
  },
];

function createLocalId(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function splitLines(value: string[] | undefined) {
  return (value || []).join("\n");
}

function toLines(value: string) {
  return value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
}

function createEmptyAiCall(): WorkflowAiCall {
  return {
    id: createLocalId("ai"),
    kind: "text",
    label: "新的 AI 调用",
    purpose: "",
    inputs: "",
    outputs: "",
    apiPath: "",
    notes: "",
  };
}

function createEmptyStep(index: number): WorkflowStep {
  return {
    id: createLocalId("step"),
    title: `新步骤 ${index + 1}`,
    nodeKind: "normal",
    syncStatus: "synced",
    syncNotes: "",
    syncTouchedFiles: [],
    playerAction: "",
    trigger: "",
    aiCalls: [],
    systemProcess: "",
    playerOutput: "",
    technicalDetails: {
      apiPaths: [],
      files: [],
      functions: [],
    },
    notes: "",
    position: {
      x: 80 + index * 320,
      y: 120,
    },
  };
}

function createEmptyWorkflow(index: number): ProjectWorkflow {
  const firstStep = createEmptyStep(0);
  return {
    id: createLocalId("workflow"),
    title: `新流程 ${index + 1}`,
    workflowKind: "main",
    syncStatus: "synced",
    syncNotes: "",
    status: "草稿",
    summary: "",
    playerEntry: "",
    trigger: "",
    finalPlayerOutput: "",
    hiddenFromPlayers: true,
    steps: [firstStep],
    connections: [],
    updatedAt: new Date().toISOString(),
  };
}

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold tracking-[0.12em] text-white/42">
        {label}
      </span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="h-9 w-full rounded-md border border-white/10 bg-black/28 px-3 text-[13px] text-white/82 outline-none transition focus:border-border-gold/42 placeholder:text-white/24"
      />
    </label>
  );
}

function TextArea({
  label,
  value,
  onChange,
  rows = 3,
  placeholder,
  readOnly = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  readOnly?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold tracking-[0.12em] text-white/42">
        {label}
      </span>
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={rows}
        readOnly={readOnly}
        placeholder={placeholder}
        className="w-full resize-y rounded-md border border-white/10 bg-black/28 px-3 py-2 text-[13px] leading-relaxed text-white/82 outline-none transition focus:border-border-gold/42 placeholder:text-white/24"
      />
    </label>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold tracking-[0.12em] text-white/42">
        {label}
      </span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 w-full rounded-md border border-white/10 bg-black/28 px-3 text-[13px] text-white/82 outline-none transition focus:border-border-gold/42"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function workflowPromptPatchId(promptId: string) {
  return `workflow_node_prompt_${promptId.replace(/[^a-z0-9_-]/gi, "_")}`;
}

function findWorkflowPromptNodes(call: WorkflowAiCall) {
  return workflowPromptNodes.filter((node) => node.callIds.includes(call.id));
}

function getWorkflowPromptPatch(settings: GameSettings, node: WorkflowPromptNode) {
  const patchId = workflowPromptPatchId(node.promptId);
  return (settings.runtimePromptPatches || []).find((patch) => patch.id === patchId) || null;
}

function PromptPatchPanel({
  node,
  patch,
  onUpdate,
  onDelete,
}: {
  node: WorkflowPromptNode;
  patch: RuntimePromptPatch | null;
  onUpdate: (patch: Partial<RuntimePromptPatch>) => void;
  onDelete: () => void;
}) {
  const enabled = patch?.enabled !== false;
  const mode = patch?.mode || "append";
  return (
    <div className="mt-3 space-y-2 rounded-md border border-border-gold/18 bg-black/24 p-3 text-white/76">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-border-gold">真实运行时提示词</div>
          <div className="mt-1 text-[11px] text-white/42">
            {node.promptId} · {node.target === "image" ? "图片模型" : "文字/视觉模型"}
          </div>
        </div>
        <label className="inline-flex items-center gap-2 text-[11px] text-white/58">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => onUpdate({ enabled: event.target.checked })}
            className="h-3.5 w-3.5 accent-[#d6b25e]"
          />
          启用
        </label>
      </div>
      <div className="rounded-md border border-white/8 bg-black/22 p-2 text-[11px] leading-relaxed text-white/52">
        <div>来源：{node.source}</div>
        <div className="mt-1">运行时输入：{node.runtimeInputs}</div>
      </div>
      <TextArea
        label="原始 prompt 骨架"
        value={node.promptPreview}
        onChange={() => undefined}
        rows={2}
        readOnly
      />
      <SelectField
        label="修改方式"
        value={mode}
        onChange={(value) => onUpdate({ mode: value === "replace" ? "replace" : "append" })}
        options={[
          { value: "append", label: "追加到原 prompt 后面（推荐）" },
          { value: "replace", label: "完全替换原 prompt（危险）" },
        ]}
      />
      <TextArea
        label="你的补充/替换内容"
        value={patch?.content || ""}
        onChange={(value) => onUpdate({ content: value })}
        rows={4}
        placeholder="例如：热点必须只放在真实可见物体上；不要把在场人物自动生成成屏幕中心悬浮热点。"
      />
      <div className="flex items-center justify-between gap-2 text-[11px] text-white/38">
        <span>会保存到本机设置 runtimePromptPatches，不写入流程文档。</span>
        {patch && (
          <button
            type="button"
            onClick={onDelete}
            className="rounded-md border border-white/10 px-2 py-1 text-white/52 hover:border-red-300/25 hover:text-red-200"
          >
            清空规则
          </button>
        )}
      </div>
    </div>
  );
}

const authorDirectorNodes = workflowPromptNodes.filter((node) =>
  AUTHOR_PROMPT_CATALOG.some((entry) => entry.promptId === node.promptId),
);

function AuthorDirectorCard({
  node,
  patch,
  onUpdate,
  onDelete,
}: {
  node: WorkflowPromptNode;
  patch: RuntimePromptPatch | null;
  onUpdate: (patch: Partial<RuntimePromptPatch>) => void;
  onDelete: () => void;
}) {
  const isImage = node.target === "image";
  const enabled = patch?.enabled !== false;
  const catalogEntry = AUTHOR_PROMPT_CATALOG.find((entry) => entry.promptId === node.promptId);
  return (
    <section className={`rounded-xl border p-4 ${isImage ? "border-amber-200/20 bg-amber-400/[0.06]" : "border-sky-200/20 bg-sky-400/[0.06]"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-white/90">
            {isImage ? <ImageIcon className="h-4 w-4 text-amber-200" /> : <Brain className="h-4 w-4 text-sky-200" />}
            {node.title}
          </div>
          <div className="mt-1 text-xs leading-relaxed text-white/48">
            {isImage ? "只有场景出现明显视觉变化时才会调用图片模型。" : "玩家输入行动后，文字模型通常会先执行这一步。"}
          </div>
        </div>
        <label className="inline-flex items-center gap-2 text-xs text-white/62">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => onUpdate({ enabled: event.target.checked })}
            className="h-4 w-4 accent-[#d6b25e]"
          />
          使用我的规则
        </label>
      </div>
      <div className="mt-3 rounded-lg border border-white/8 bg-black/18 px-3 py-2 text-xs leading-relaxed text-white/54">
        {isImage
          ? "控制画面构图、人物呈现、镜头、风格，以及什么变化值得生成新图。"
          : "控制文风、节奏、人物反应、描写重点，以及不要出现的写法。"}
      </div>
      <TextArea
        label="我的作者规则"
        value={patch?.content || ""}
        onChange={(content) => onUpdate({ content, mode: "append" })}
        rows={7}
        placeholder={isImage
          ? "例如：普通对话不要刷新画面。进入新地点或环境明显改变时才生成新图。画面优先表现关键人物、物件和空间关系。"
          : "例如：减少空泛心理描写，优先写角色动作、环境反馈和新的可互动内容。不要替玩家决定下一步行动。"}
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/40">
        <span>自动追加到系统规则后面，不会覆盖游戏需要的格式。</span>
        {patch && (
          <button type="button" onClick={onDelete} className="rounded-md border border-white/10 px-2 py-1 text-white/52 hover:border-red-300/25 hover:text-red-200">
            恢复默认
          </button>
        )}
      </div>
    </section>
  );
}

function buildGraphStats(workflow: ProjectWorkflow | null) {
  const incoming = new Map<string, number>();
  const outgoing = new Map<string, number>();
  for (const step of workflow?.steps || []) {
    incoming.set(step.id, 0);
    outgoing.set(step.id, 0);
  }
  for (const connection of workflow?.connections || []) {
    outgoing.set(connection.from, (outgoing.get(connection.from) || 0) + 1);
    incoming.set(connection.to, (incoming.get(connection.to) || 0) + 1);
  }
  return {
    incoming,
    outgoing,
    branchCount: [...outgoing.values()].filter((count) => count > 1).length,
    joinCount: [...incoming.values()].filter((count) => count > 1).length,
  };
}

function getConnectionPoints(from: WorkflowStep, to: WorkflowStep) {
  const fromCenterY = from.position.y + NODE_HEIGHT / 2;
  const toCenterY = to.position.y + NODE_HEIGHT / 2;
  const goesForward = to.position.x >= from.position.x;
  return {
    start: {
      x: from.position.x + (goesForward ? NODE_WIDTH : 0),
      y: fromCenterY,
    },
    end: {
      x: to.position.x + (goesForward ? 0 : NODE_WIDTH),
      y: toCenterY,
    },
  };
}

function getConnectionPath(from: WorkflowStep, to: WorkflowStep) {
  const { start, end } = getConnectionPoints(from, to);
  const direction = end.x >= start.x ? 1 : -1;
  const distance = Math.abs(end.x - start.x);
  const curve = Math.max(96, Math.min(240, distance * 0.46));
  return {
    start,
    end,
    label: {
      x: (start.x + end.x) / 2,
      y: (start.y + end.y) / 2,
    },
    d: `M ${start.x} ${start.y} C ${start.x + curve * direction} ${start.y} ${end.x - curve * direction} ${end.y} ${end.x} ${end.y}`,
  };
}

function getConnectionTone(label = "") {
  if (/失败|兜底|不可|跳过|无需|不需要/.test(label)) {
    return {
      stroke: "rgba(248,113,113,0.72)",
      label: "border-red-200/25 bg-red-500/14 text-red-50/78",
    };
  }
  if (/并行|同时|旁路|准备/.test(label)) {
    return {
      stroke: "rgba(125,211,252,0.72)",
      label: "border-sky-200/25 bg-sky-400/14 text-sky-50/78",
    };
  }
  if (/汇合|等待|合并|写入|完成|输出/.test(label)) {
    return {
      stroke: "rgba(110,231,183,0.70)",
      label: "border-emerald-200/24 bg-emerald-400/12 text-emerald-50/76",
    };
  }
  if (/备用|仅背景|旧流程|手动/.test(label)) {
    return {
      stroke: "rgba(251,191,36,0.78)",
      label: "border-amber-200/25 bg-amber-400/14 text-amber-50/80",
    };
  }
  return {
    stroke: "rgba(197,160,89,0.72)",
    label: "border-border-gold/24 bg-black/72 text-border-gold/82",
  };
}

function getStepRoleLabel(incoming: number, outgoing: number) {
  if (incoming === 0) return "开始";
  if (outgoing === 0) return "输出";
  if (outgoing > 1) return "分支";
  if (incoming > 1) return "汇合";
  return "步骤";
}

function getStepRoleStyle(incoming: number, outgoing: number) {
  if (incoming === 0) return "border-emerald-200/22 bg-emerald-400/10 text-emerald-50/76";
  if (outgoing === 0) return "border-violet-200/20 bg-violet-400/10 text-violet-50/76";
  if (outgoing > 1) return "border-sky-200/24 bg-sky-400/12 text-sky-50/80";
  if (incoming > 1) return "border-amber-200/26 bg-amber-400/12 text-amber-50/82";
  return "border-white/10 bg-white/[0.04] text-white/48";
}

function getPrimaryNodeStyle(step: WorkflowStep, selected: boolean) {
  if (selected) return "border-border-gold/65 bg-[#17140c]/96";
  if (step.nodeKind === "subflow" || step.subWorkflowId) {
    return "border-fuchsia-200/24 bg-[#171020]/95 hover:border-fuchsia-200/38";
  }
  if (step.aiCalls.some((call) => call.kind === "image")) {
    return "border-amber-200/18 bg-[#17130c]/95 hover:border-amber-200/32";
  }
  if (step.aiCalls.some((call) => call.kind === "text")) {
    return "border-sky-200/18 bg-[#0e1620]/95 hover:border-sky-200/32";
  }
  return "border-white/10 bg-[#11151a]/95 hover:border-border-gold/30";
}

function getWorkflowKind(workflow: ProjectWorkflow): ProjectWorkflowKind {
  return workflow.workflowKind || "main";
}

function getSyncStatus(value?: WorkflowSyncStatus): WorkflowSyncStatus {
  return value || "synced";
}

const WorkflowListItem = memo(function WorkflowListItem({
  workflow, selected, referenceCount, setSelectedWorkflowId, setSelectedStepId,
}: {
  workflow: ProjectWorkflow;
  selected: boolean;
  referenceCount: number;
  setSelectedWorkflowId: (id: string) => void;
  setSelectedStepId: (id: string | null) => void;
}) {
  const workflowKind = getWorkflowKind(workflow);
  const syncStatus = getSyncStatus(workflow.syncStatus);
  return (
    <button
      type="button"
      onClick={() => {
        setSelectedWorkflowId(workflow.id);
        setSelectedStepId(workflow.steps[0]?.id || null);
      }}
      className={`w-full rounded-lg border p-3 text-left transition ${
        selected
          ? "border-border-gold/42 bg-border-gold/12"
          : "border-white/8 bg-black/16 hover:border-white/18 hover:bg-white/[0.04]"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 text-sm font-semibold text-white/84">
          {workflow.title}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className={`rounded-full border px-1.5 py-0.5 text-[9px] ${workflowKindStyles[workflowKind]}`}>
            {workflowKindLabels[workflowKind]}
          </span>
          {workflow.hiddenFromPlayers && (
            <span className="rounded-full border border-red-200/16 bg-red-400/8 px-1.5 py-0.5 text-[9px] text-red-100/62">
              隐藏
            </span>
          )}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
        <span className="rounded-full border border-border-gold/16 bg-border-gold/8 px-2 py-0.5 text-border-gold/72">
          {workflow.status || "未标记"}
        </span>
        <span className={`rounded-full border px-2 py-0.5 ${syncStatusStyles[syncStatus]}`}>
          {syncStatusLabels[syncStatus]}
        </span>
        {referenceCount > 0 && (
          <span className="rounded-full border border-fuchsia-200/16 bg-fuchsia-400/8 px-2 py-0.5 text-fuchsia-50/62">
            被引用 {referenceCount}
          </span>
        )}
      </div>
      <div className="mt-2 line-clamp-3 text-[11px] leading-relaxed text-white/38">
        {workflow.summary || "未填写摘要"}
      </div>
    </button>
  );
});

export function WorkflowWorkbench({ open, onClose, settings, setSettings }: WorkflowWorkbenchProps) {
  const [document, setDocument] = useState<ProjectWorkflowDocument | null>(null);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string | null>(null);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [authorMode, setAuthorMode] = useState(true);
  const canvasScrollRef = useRef<HTMLDivElement | null>(null);
  const editorScrollRef = useRef<HTMLElement | null>(null);

  const selectedWorkflow = useMemo(
    () => document?.workflows.find((workflow) => workflow.id === selectedWorkflowId) || null,
    [document, selectedWorkflowId],
  );
  const selectedStep = useMemo(
    () => selectedWorkflow?.steps.find((step) => step.id === selectedStepId) || null,
    [selectedStepId, selectedWorkflow],
  );
  const selectedSubWorkflow = useMemo(
    () =>
      selectedStep?.subWorkflowId
        ? document?.workflows.find((workflow) => workflow.id === selectedStep.subWorkflowId) || null
        : null,
    [document, selectedStep],
  );
  const graphStats = useMemo(
    () => buildGraphStats(selectedWorkflow),
    [selectedWorkflow],
  );
  const workflowReferenceCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const workflow of document?.workflows || []) {
      for (const step of workflow.steps) {
        if (!step.subWorkflowId) continue;
        counts.set(step.subWorkflowId, (counts.get(step.subWorkflowId) || 0) + 1);
      }
    }
    return counts;
  }, [document]);
  const workflowOptions = useMemo(
    () =>
      (document?.workflows || []).map((workflow) => ({
        value: workflow.id,
        label: `${workflow.title}（${workflowKindLabels[getWorkflowKind(workflow)]}）`,
      })),
    [document],
  );

  const canvasSize = useMemo(() => {
    const steps = selectedWorkflow?.steps || [];
    return {
      width: Math.max(1280, ...steps.map((step) => step.position.x + NODE_WIDTH + 180)),
      height: Math.max(620, ...steps.map((step) => step.position.y + NODE_HEIGHT + 140)),
    };
  }, [selectedWorkflow]);

  const activeLoad = useRef(0);
  const load = async () => {
    const request = ++activeLoad.current;
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const data = await readProjectWorkflows();
      if (request !== activeLoad.current) return;
      setDocument(data);
      const firstWorkflow = data.workflows.find((workflow) => workflow.id === "free-text-action") || data.workflows[0] || null;
      setSelectedWorkflowId((current) =>
        current && data.workflows.some((workflow) => workflow.id === current)
          ? current
          : firstWorkflow?.id || null,
      );
      setSelectedStepId((current) => {
        const workflow =
          data.workflows.find((item) => item.id === selectedWorkflowId) || firstWorkflow;
        return current && workflow?.steps.some((step) => step.id === current)
          ? current
          : workflow?.steps[0]?.id || null;
      });
    } catch (err) {
      if (request === activeLoad.current) setError((err as Error).message || "读取流程失败");
    } finally {
      if (request === activeLoad.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (open) void load();
  }, [open]);

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const { body, documentElement } = window.document;
    const previousBodyOverflow = body.style.overflow;
    const previousRootOverflow = documentElement.style.overflow;
    body.style.overflow = "hidden";
    documentElement.style.overflow = "hidden";
    return () => {
      body.style.overflow = previousBodyOverflow;
      documentElement.style.overflow = previousRootOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    canvasScrollRef.current?.scrollTo({ top: 0, left: 0 });
    editorScrollRef.current?.scrollTo({ top: 0 });
  }, [open, selectedWorkflowId]);

  useEffect(() => {
    if (!open) return;
    editorScrollRef.current?.scrollTo({ top: 0 });
  }, [open, selectedStepId]);

  const replaceSelectedWorkflow = (nextWorkflow: ProjectWorkflow) => {
    setDocument((current) => {
      if (!current) return current;
      return {
        ...current,
        workflows: current.workflows.map((workflow) =>
          workflow.id === nextWorkflow.id ? nextWorkflow : workflow,
        ),
      };
    });
  };

  const updateSelectedWorkflow = (patch: Partial<ProjectWorkflow>) => {
    if (!selectedWorkflow) return;
    replaceSelectedWorkflow({
      ...selectedWorkflow,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  };

  const updateSelectedStep = (patch: Partial<WorkflowStep>) => {
    if (!selectedWorkflow || !selectedStep) return;
    replaceSelectedWorkflow({
      ...selectedWorkflow,
      updatedAt: new Date().toISOString(),
      steps: selectedWorkflow.steps.map((step) =>
        step.id === selectedStep.id ? { ...step, ...patch } : step,
      ),
    });
  };

  const getDefaultSubWorkflowId = () =>
    document?.workflows.find(
      (workflow) => workflow.id !== selectedWorkflow?.id && getWorkflowKind(workflow) === "subflow",
    )?.id ||
    document?.workflows.find((workflow) => workflow.id !== selectedWorkflow?.id)?.id ||
    "";

  const openWorkflow = (workflowId: string) => {
    const workflow = document?.workflows.find((item) => item.id === workflowId);
    if (!workflow) return;
    setSelectedWorkflowId(workflow.id);
    setSelectedStepId(workflow.steps[0]?.id || null);
  };

  const updateSelectedStepTechnical = (
    field: keyof WorkflowStep["technicalDetails"],
    value: string,
  ) => {
    if (!selectedStep) return;
    updateSelectedStep({
      technicalDetails: {
        ...selectedStep.technicalDetails,
        [field]: toLines(value),
      },
    });
  };

  const updateAiCall = (callId: string, patch: Partial<WorkflowAiCall>) => {
    if (!selectedStep) return;
    updateSelectedStep({
      aiCalls: selectedStep.aiCalls.map((call) =>
        call.id === callId ? { ...call, ...patch } : call,
      ),
    });
  };

  const updateWorkflowPromptPatch = (
    node: WorkflowPromptNode,
    patch: Partial<RuntimePromptPatch>,
  ) => {
    const id = workflowPromptPatchId(node.promptId);
    setSettings((current) => {
      const source = current.runtimePromptPatches || [];
      const existing = source.find((item) => item.id === id);
      const nextPatch: RuntimePromptPatch = {
        ...existing,
        ...patch,
        id,
        name: patch.name || existing?.name || node.title,
        target: node.target,
        mode: patch.mode || existing?.mode || "append",
        match: node.promptId,
        content: patch.content ?? existing?.content ?? "",
        enabled: patch.enabled ?? existing?.enabled ?? true,
      };
      return {
        ...current,
        runtimePromptPatches: existing
          ? source.map((item) => (item.id === id ? nextPatch : item))
          : [...source, nextPatch],
      };
    });
    setMessage("已更新运行时提示词规则");
  };

  const deleteWorkflowPromptPatch = (node: WorkflowPromptNode) => {
    const id = workflowPromptPatchId(node.promptId);
    setSettings((current) => ({
      ...current,
      runtimePromptPatches: (current.runtimePromptPatches || []).filter((patch) => patch.id !== id),
    }));
    setMessage("已清空这个节点的运行时提示词规则");
  };

  const addWorkflow = () => {
    setDocument((current) => {
      if (!current) return current;
      const next = createEmptyWorkflow(current.workflows.length);
      setSelectedWorkflowId(next.id);
      setSelectedStepId(next.steps[0]?.id || null);
      return {
        ...current,
        workflows: [...current.workflows, next],
      };
    });
  };

  const addStep = () => {
    if (!selectedWorkflow) return;
    const nextStep = createEmptyStep(selectedWorkflow.steps.length);
    replaceSelectedWorkflow({
      ...selectedWorkflow,
      updatedAt: new Date().toISOString(),
      steps: [...selectedWorkflow.steps, nextStep],
      connections:
        selectedWorkflow.steps.length > 0
          ? [
              ...selectedWorkflow.connections,
              {
                from: selectedWorkflow.steps[selectedWorkflow.steps.length - 1].id,
                to: nextStep.id,
                label: "下一步",
              },
            ]
          : selectedWorkflow.connections,
    });
    setSelectedStepId(nextStep.id);
  };

  const removeStep = () => {
    if (!selectedWorkflow || !selectedStep || selectedWorkflow.steps.length <= 1) return;
    const nextSteps = selectedWorkflow.steps.filter((step) => step.id !== selectedStep.id);
    replaceSelectedWorkflow({
      ...selectedWorkflow,
      updatedAt: new Date().toISOString(),
      steps: nextSteps,
      connections: selectedWorkflow.connections.filter(
        (connection) => connection.from !== selectedStep.id && connection.to !== selectedStep.id,
      ),
    });
    setSelectedStepId(nextSteps[0]?.id || null);
  };

  const updateConnection = (index: number, patch: Partial<WorkflowConnection>) => {
    if (!selectedWorkflow) return;
    replaceSelectedWorkflow({
      ...selectedWorkflow,
      updatedAt: new Date().toISOString(),
      connections: selectedWorkflow.connections.map((connection, currentIndex) =>
        currentIndex === index ? { ...connection, ...patch } : connection,
      ),
    });
  };

  const addConnection = () => {
    if (!selectedWorkflow || selectedWorkflow.steps.length < 2) return;
    replaceSelectedWorkflow({
      ...selectedWorkflow,
      updatedAt: new Date().toISOString(),
      connections: [
        ...selectedWorkflow.connections,
        {
          from: selectedWorkflow.steps[0].id,
          to: selectedWorkflow.steps[1].id,
          label: "连接",
        },
      ],
    });
  };

  const removeConnection = (index: number) => {
    if (!selectedWorkflow) return;
    replaceSelectedWorkflow({
      ...selectedWorkflow,
      updatedAt: new Date().toISOString(),
      connections: selectedWorkflow.connections.filter((_, currentIndex) => currentIndex !== index),
    });
  };

  const save = async () => {
    if (!document) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const saved = await saveProjectWorkflows(document);
      setDocument(saved);
      setMessage("已保存流程，并同步更新 AI_WORKFLOW_CONTEXT.md");
    } catch (err) {
      setError((err as Error).message || "保存流程失败");
    } finally {
      setSaving(false);
    }
  };

  if (!open || typeof window === "undefined") return null;

  return createPortal(
    <div className="wg-game-modal-overlay fixed inset-0 z-[70] h-[100dvh] overflow-hidden bg-black/76 p-3 text-white backdrop-blur-sm sm:p-5">
      <div className="mx-auto flex h-full min-h-0 w-full max-w-[1500px] flex-col overflow-hidden rounded-xl border border-white/12 bg-[#0b0d11] shadow-2xl">
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-base font-semibold text-white">
              <GitBranch className="h-5 w-5 text-border-gold" />
              流程工作台
              <span className="rounded-full border border-amber-200/20 bg-amber-400/10 px-2 py-0.5 text-[10px] font-normal text-amber-50/72">
                本地开发者可见
              </span>
            </div>
            <div className="mt-1 max-w-[760px] truncate text-xs text-white/42">
              按“玩家行为 -&gt; 触发条件 -&gt; AI/API -&gt; 系统处理 -&gt; 玩家输出”维护项目流程记忆。
            </div>
          </div>
          <div className="flex items-center gap-2">
            {message && <span className="hidden text-xs text-emerald-200/76 sm:inline">{message}</span>}
            {error && <span className="hidden max-w-[360px] truncate text-xs text-red-200/82 sm:inline">{error}</span>}
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading || saving}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-white/10 px-3 text-xs text-white/62 transition hover:border-border-gold/30 hover:text-border-gold disabled:opacity-45"
            >
              <RefreshCcw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              重新读取
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={loading || saving || !document}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-gold/32 bg-border-gold/12 px-3 text-xs font-semibold text-border-gold transition hover:bg-border-gold/18 disabled:opacity-45"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              保存
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-white/10 text-white/55 transition hover:border-white/25 hover:text-white"
              disabled={saving}
              title="关闭"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {loading && !document ? (
          <div className="flex flex-1 items-center justify-center text-sm text-white/52">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-border-gold" />
            正在读取流程文件
          </div>
        ) : !document ? (
          <div className="flex flex-1 items-center justify-center px-6 text-center text-sm text-red-100/78">
            {error || "流程文件暂时不可用。"}
          </div>
        ) : (
          <div inert={loading || saving} className={authorMode
            ? "grid min-h-0 flex-1 grid-cols-[260px_minmax(620px,1fr)] overflow-x-auto overflow-y-hidden lg:grid-cols-[280px_minmax(0,1fr)]"
            : "grid min-h-0 flex-1 grid-cols-[260px_minmax(520px,1fr)_340px] overflow-x-auto overflow-y-hidden lg:grid-cols-[280px_minmax(0,1fr)_390px]"}>
            <aside className="flex min-h-0 flex-col border-r border-white/10 bg-white/[0.025]">
              <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-3">
                <div className="text-xs font-semibold tracking-[0.16em] text-white/45">
                  流程列表
                </div>
                <button
                  type="button"
                  onClick={addWorkflow}
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-white/10 px-2 text-[11px] text-white/58 hover:border-border-gold/28 hover:text-border-gold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  新流程
                </button>
              </div>
              <div
                data-workflow-workbench-region="list"
                className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-3 pr-2"
              >
                <button
                  type="button"
                  onClick={() => {
                    const workflow = document.workflows.find((item) => item.id === "free-text-action");
                    if (!workflow) return;
                    setSelectedWorkflowId(workflow.id);
                    setSelectedStepId(workflow.steps[0]?.id || null);
                    setAuthorMode(true);
                  }}
                  className="mb-2 w-full rounded-lg border border-border-gold/32 bg-border-gold/10 p-3 text-left transition hover:bg-border-gold/16"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-border-gold">
                    <Brain className="h-4 w-4" />
                    普通行动提示词
                  </div>
                  <div className="mt-1 text-[11px] leading-relaxed text-white/48">
                    像维护酒馆提示词一样，直接调整剧情和画面表现。
                  </div>
                </button>
                {document.workflows.map((workflow) => (
                  <WorkflowListItem
                    key={workflow.id}
                    workflow={workflow}
                    selected={workflow.id === selectedWorkflow?.id}
                    referenceCount={workflowReferenceCounts.get(workflow.id) || 0}
                    setSelectedWorkflowId={setSelectedWorkflowId}
                    setSelectedStepId={setSelectedStepId}
                  />
                ))}
              </div>
            </aside>

            <main className="min-h-0 overflow-hidden border-r border-white/10">
              {selectedWorkflow ? (
                <div className="flex h-full flex-col">
                  <div className="shrink-0 border-b border-white/10 px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full border px-2 py-1 text-[10px] ${workflowKindStyles[getWorkflowKind(selectedWorkflow)]}`}>
                        {workflowKindLabels[getWorkflowKind(selectedWorkflow)]}
                      </span>
                      <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] text-white/48">
                        {selectedWorkflow.steps.length} 步
                      </span>
                      <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] text-white/48">
                        {selectedWorkflow.connections.length} 条连接
                      </span>
                      <span className="rounded-full border border-sky-200/14 bg-sky-400/8 px-2 py-1 text-[10px] text-sky-100/58">
                        {graphStats.branchCount} 个分支
                      </span>
                      <span className="rounded-full border border-amber-200/16 bg-amber-400/8 px-2 py-1 text-[10px] text-amber-100/62">
                        {graphStats.joinCount} 个汇合
                      </span>
                      <span className="rounded-full border border-sky-200/14 bg-sky-400/8 px-2 py-1 text-[10px] text-sky-100/58">
                        主视角：玩家行为
                      </span>
                      <span className={`rounded-full border px-2 py-1 text-[10px] ${syncStatusStyles[getSyncStatus(selectedWorkflow.syncStatus)]}`}>
                        {syncStatusLabels[getSyncStatus(selectedWorkflow.syncStatus)]}
                      </span>
                      {(workflowReferenceCounts.get(selectedWorkflow.id) || 0) > 0 && (
                        <span className="rounded-full border border-fuchsia-200/16 bg-fuchsia-400/8 px-2 py-1 text-[10px] text-fuchsia-50/62">
                          被其他流程引用 {workflowReferenceCounts.get(selectedWorkflow.id)}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 text-lg font-semibold text-white/90">
                      {selectedWorkflow.title}
                    </div>
                    <div className="mt-1 line-clamp-2 text-xs leading-relaxed text-white/42">
                      {selectedWorkflow.summary}
                    </div>
                    {selectedWorkflow.id === "free-text-action" && (
                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setAuthorMode(true)}
                          className={`rounded-md border px-3 py-1.5 text-xs transition ${authorMode ? "border-border-gold/42 bg-border-gold/14 text-border-gold" : "border-white/10 text-white/48 hover:text-white/72"}`}
                        >
                          简易编辑
                        </button>
                        <button
                          type="button"
                          onClick={() => setAuthorMode(false)}
                          className={`rounded-md border px-3 py-1.5 text-xs transition ${!authorMode ? "border-border-gold/42 bg-border-gold/14 text-border-gold" : "border-white/10 text-white/48 hover:text-white/72"}`}
                        >
                          完整流程
                        </button>
                      </div>
                    )}
                  </div>
                  {authorMode && selectedWorkflow.id === "free-text-action" ? (
                    <div className="min-h-0 flex-1 overflow-y-auto p-5">
                      <div className="mx-auto max-w-4xl space-y-4">
                        <section className="rounded-xl border border-white/10 bg-white/[0.025] p-4">
                          <div className="text-base font-semibold text-white/90">玩家输入一句行动后</div>
                          <div className="mt-3 grid gap-2 text-sm text-white/62 sm:grid-cols-3">
                            <div className="rounded-lg border border-sky-200/16 bg-sky-400/[0.06] p-3">1. 文字模型续写剧情</div>
                            <div className="rounded-lg border border-white/10 bg-black/18 p-3">2. 系统保存状态变化</div>
                            <div className="rounded-lg border border-amber-200/16 bg-amber-400/[0.06] p-3">3. 必要时生成新图</div>
                          </div>
                          <div className="mt-3 text-xs leading-relaxed text-white/44">
                            你只需要维护下面两张作者规则。游戏格式、状态字段和存档规则仍由系统保护。
                          </div>
                        </section>
                        {authorDirectorNodes.map((node) => (
                          <div key={node.promptId}>
                            <AuthorDirectorCard
                              node={node}
                              patch={getWorkflowPromptPatch(settings, node)}
                              onUpdate={(patch) => updateWorkflowPromptPatch(node, patch)}
                              onDelete={() => deleteWorkflowPromptPatch(node)}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                  <div
                    ref={canvasScrollRef}
                    data-workflow-workbench-region="canvas"
                    className="min-h-0 flex-1 overflow-auto overscroll-contain bg-[#07090d] bg-[linear-gradient(rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.04)_1px,transparent_1px)] bg-[size:28px_28px]"
                  >
                    <div
                      className="relative"
                      style={{ width: canvasSize.width, height: canvasSize.height }}
                    >
                      <div className="pointer-events-none absolute left-4 top-4 z-20 flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-black/72 px-3 py-2 text-[10px] text-white/58 shadow-xl backdrop-blur">
                        <span className="font-semibold text-white/76">节点连线视图</span>
                        <span className="rounded-full border border-emerald-200/18 bg-emerald-400/10 px-2 py-0.5 text-emerald-50/72">开始</span>
                        <span className="rounded-full border border-sky-200/18 bg-sky-400/10 px-2 py-0.5 text-sky-50/72">分支/并行</span>
                        <span className="rounded-full border border-amber-200/18 bg-amber-400/10 px-2 py-0.5 text-amber-50/72">汇合</span>
                        <span className="rounded-full border border-fuchsia-200/18 bg-fuchsia-400/10 px-2 py-0.5 text-fuchsia-50/72">子流程</span>
                        <span className="rounded-full border border-violet-200/16 bg-violet-400/10 px-2 py-0.5 text-violet-50/70">玩家输出</span>
                      </div>
                      <svg
                        className="absolute inset-0 h-full w-full overflow-visible"
                        width={canvasSize.width}
                        height={canvasSize.height}
                      >
                        <defs>
                          <marker
                            id="workflow-arrow"
                            markerWidth="12"
                            markerHeight="12"
                            refX="10"
                            refY="6"
                            orient="auto"
                            markerUnits="strokeWidth"
                          >
                            <path d="M 0 0 L 12 6 L 0 12 z" fill="rgba(197,160,89,0.92)" />
                          </marker>
                        </defs>
                        {selectedWorkflow.connections.map((connection, index) => {
                          const from = selectedWorkflow.steps.find((step) => step.id === connection.from);
                          const to = selectedWorkflow.steps.find((step) => step.id === connection.to);
                          if (!from || !to) return null;
                          const path = getConnectionPath(from, to);
                          const tone = getConnectionTone(connection.label);
                          return (
                            <g key={`${connection.from}-${connection.to}-${index}`}>
                              <path
                                d={path.d}
                                fill="none"
                                stroke={tone.stroke}
                                strokeLinecap="round"
                                strokeWidth="2.4"
                                markerEnd="url(#workflow-arrow)"
                              />
                              <circle cx={path.start.x} cy={path.start.y} r="3.5" fill={tone.stroke} />
                              <circle cx={path.end.x} cy={path.end.y} r="4.5" fill="rgba(255,255,255,0.85)" />
                              {connection.label && (
                                <foreignObject x={path.label.x - 86} y={path.label.y - 16} width="172" height="34">
                                  <div className={`truncate rounded-full border px-2 py-1 text-center text-[10px] shadow-lg backdrop-blur ${tone.label}`}>
                                    {connection.label}
                                  </div>
                                </foreignObject>
                              )}
                            </g>
                          );
                        })}
                      </svg>

                      {selectedWorkflow.steps.map((step, index) => {
                        const selected = step.id === selectedStep?.id;
                        const textCalls = step.aiCalls.filter((call) => call.kind === "text").length;
                        const imageCalls = step.aiCalls.filter((call) => call.kind === "image").length;
                        const systemCalls = step.aiCalls.filter((call) => call.kind === "system").length;
                        const incoming = graphStats.incoming.get(step.id) || 0;
                        const outgoing = graphStats.outgoing.get(step.id) || 0;
                        const roleLabel = getStepRoleLabel(incoming, outgoing);
                        const isSubflowNode = step.nodeKind === "subflow" || Boolean(step.subWorkflowId);
                        const referencedWorkflow = step.subWorkflowId
                          ? document.workflows.find((workflow) => workflow.id === step.subWorkflowId)
                          : null;
                        const stepSyncStatus = getSyncStatus(step.syncStatus);
                        return (
                          <button
                            key={step.id}
                            type="button"
                            onClick={() => setSelectedStepId(step.id)}
                            className={`absolute rounded-lg border p-3 text-left shadow-[0_18px_42px_rgba(0,0,0,0.42)] transition ${getPrimaryNodeStyle(step, selected)}`}
                            style={{
                              left: step.position.x,
                              top: step.position.y,
                              width: NODE_WIDTH,
                              minHeight: NODE_HEIGHT,
                            }}
                          >
                            <span className="absolute -left-1.5 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border border-white/30 bg-[#07090d]" />
                            <span className="absolute -right-1.5 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border border-white/30 bg-border-gold" />
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <span className="rounded-full border border-white/10 bg-black/30 px-2 py-0.5 font-mono text-[10px] text-white/50">
                                {index + 1}
                              </span>
                              <div className="flex flex-wrap justify-end gap-1">
                                {isSubflowNode && (
                                  <span className="rounded-full border border-fuchsia-200/22 bg-fuchsia-400/10 px-2 py-0.5 text-[10px] text-fuchsia-50/76">
                                    子流程
                                  </span>
                                )}
                                <span className={`rounded-full border px-2 py-0.5 text-[10px] ${getStepRoleStyle(incoming, outgoing)}`}>
                                  {roleLabel}
                                </span>
                              </div>
                            </div>
                            <div className="line-clamp-2 min-h-[38px] text-sm font-semibold leading-snug text-white/90">
                              {step.title}
                            </div>
                            {referencedWorkflow && (
                              <div className="mt-1 line-clamp-1 text-[10px] text-fuchsia-100/62">
                                引用：{referencedWorkflow.title}
                              </div>
                            )}
                            <div className="mt-2 line-clamp-2 min-h-[34px] text-[11px] leading-relaxed text-white/44">
                              {step.playerAction || step.systemProcess || "未填写步骤说明"}
                            </div>
                            <div className="mt-2 line-clamp-1 text-[10px] text-border-gold/58">
                              触发：{step.trigger || "未填写触发条件"}
                            </div>
                            <div className="mt-3 flex flex-wrap gap-1.5">
                              {textCalls > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-sky-300/20 bg-sky-400/10 px-2 py-0.5 text-[10px] text-sky-50/75">
                                  <Brain className="h-3 w-3" />
                                  文字 {textCalls}
                                </span>
                              )}
                              {imageCalls > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200/22 bg-amber-400/10 px-2 py-0.5 text-[10px] text-amber-50/78">
                                  <ImageIcon className="h-3 w-3" />
                                  图片 {imageCalls}
                                </span>
                              )}
                              {systemCalls > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200/16 bg-emerald-400/8 px-2 py-0.5 text-[10px] text-emerald-50/62">
                                  <Settings2 className="h-3 w-3" />
                                  系统 {systemCalls}
                                </span>
                              )}
                              {step.aiCalls.length === 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200/16 bg-emerald-400/8 px-2 py-0.5 text-[10px] text-emerald-50/58">
                                  <Settings2 className="h-3 w-3" />
                                  系统处理
                                </span>
                              )}
                              {outgoing > 1 && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-sky-200/18 bg-sky-400/10 px-2 py-0.5 text-[10px] text-sky-50/68">
                                  {outgoing} 路
                                </span>
                              )}
                              {incoming > 1 && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200/18 bg-amber-400/10 px-2 py-0.5 text-[10px] text-amber-50/72">
                                  汇合 {incoming}
                                </span>
                              )}
                              {stepSyncStatus === "needs_review" && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200/22 bg-amber-400/10 px-2 py-0.5 text-[10px] text-amber-50/76">
                                  需检查
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  )}
                </div>
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-white/42">
                  请选择一个流程。
                </div>
              )}
            </main>

            {!authorMode && <aside
              ref={editorScrollRef}
              data-workflow-workbench-region="editor"
              className="min-h-0 overflow-y-auto overscroll-contain bg-[#0f1217] p-4"
            >
              {selectedWorkflow ? (
                <div className="space-y-5">
                  <section className="space-y-3 rounded-lg border border-white/10 bg-white/[0.025] p-3">
                    <div className="flex items-center gap-2 text-sm font-semibold text-white/82">
                      <FileText className="h-4 w-4 text-border-gold" />
                      流程说明
                    </div>
                    <Field
                      label="流程标题"
                      value={selectedWorkflow.title}
                      onChange={(value) => updateSelectedWorkflow({ title: value })}
                    />
                    <SelectField
                      label="流程类型"
                      value={getWorkflowKind(selectedWorkflow)}
                      onChange={(value) =>
                        updateSelectedWorkflow({ workflowKind: value as ProjectWorkflowKind })
                      }
                      options={[
                        { value: "main", label: "主流程：玩家行为触发的一整条大流程" },
                        { value: "subflow", label: "子流程：可被其他流程当作一个节点引用" },
                        { value: "reference", label: "参考/旧流程：用于对比或历史保留" },
                        { value: "maintenance", label: "维护流程：开发、检查、上线、工作台规则" },
                      ]}
                    />
                    <Field
                      label="状态"
                      value={selectedWorkflow.status}
                      onChange={(value) => updateSelectedWorkflow({ status: value })}
                    />
                    <SelectField
                      label="同步状态"
                      value={getSyncStatus(selectedWorkflow.syncStatus)}
                      onChange={(value) =>
                        updateSelectedWorkflow({ syncStatus: value as WorkflowSyncStatus })
                      }
                      options={[
                        { value: "synced", label: "已同步：说明与当前代码理解一致" },
                        { value: "needs_review", label: "需要检查：代码或流程可能刚改过" },
                      ]}
                    />
                    <TextArea
                      label="一句话摘要"
                      value={selectedWorkflow.summary}
                      onChange={(value) => updateSelectedWorkflow({ summary: value })}
                      rows={3}
                    />
                    <TextArea
                      label="玩家从哪里触发"
                      value={selectedWorkflow.playerEntry}
                      onChange={(value) => updateSelectedWorkflow({ playerEntry: value })}
                      rows={3}
                    />
                    <TextArea
                      label="触发条件"
                      value={selectedWorkflow.trigger}
                      onChange={(value) => updateSelectedWorkflow({ trigger: value })}
                      rows={3}
                    />
                    <TextArea
                      label="玩家最终看到什么"
                      value={selectedWorkflow.finalPlayerOutput}
                      onChange={(value) => updateSelectedWorkflow({ finalPlayerOutput: value })}
                      rows={3}
                    />
                    <TextArea
                      label="同步备注"
                      value={selectedWorkflow.syncNotes || ""}
                      onChange={(value) => updateSelectedWorkflow({ syncNotes: value })}
                      rows={2}
                      placeholder="例如：如果以后改了框选进入/互动对象状态包，需要同步检查这里。"
                    />
                    <label className="flex items-center gap-2 rounded-md border border-white/8 bg-black/20 px-3 py-2 text-xs text-white/60">
                      <input
                        type="checkbox"
                        checked={selectedWorkflow.hiddenFromPlayers}
                        onChange={(event) =>
                          updateSelectedWorkflow({ hiddenFromPlayers: event.target.checked })
                        }
                        className="h-4 w-4 accent-border-gold"
                      />
                      未来公开给玩家时隐藏这个流程
                    </label>
                  </section>

                  <section className="space-y-3 rounded-lg border border-white/10 bg-white/[0.025] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold text-white/82">
                        <MousePointer2 className="h-4 w-4 text-border-gold" />
                        步骤编辑
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={addStep}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-white/10 px-2 text-[11px] text-white/58 hover:border-border-gold/28 hover:text-border-gold"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          加步骤
                        </button>
                        <button
                          type="button"
                          onClick={removeStep}
                          disabled={!selectedStep || selectedWorkflow.steps.length <= 1}
                          className="inline-flex h-8 items-center justify-center rounded-md border border-white/10 px-2 text-white/45 hover:border-red-300/25 hover:text-red-200 disabled:opacity-35"
                          title="删除当前步骤"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {selectedStep ? (
                      <>
                        <Field
                          label="步骤标题"
                          value={selectedStep.title}
                          onChange={(value) => updateSelectedStep({ title: value })}
                        />
                        <SelectField
                          label="节点类型"
                          value={selectedStep.nodeKind || (selectedStep.subWorkflowId ? "subflow" : "normal")}
                          onChange={(value) => {
                            const nodeKind = value as WorkflowStepNodeKind;
                            updateSelectedStep({
                              nodeKind,
                              subWorkflowId:
                                nodeKind === "subflow"
                                  ? selectedStep.subWorkflowId || getDefaultSubWorkflowId()
                                  : "",
                            });
                          }}
                          options={[
                            { value: "normal", label: "普通步骤：只描述当前这一步" },
                            { value: "subflow", label: "子流程节点：这一块引用另一条可复用流程" },
                          ]}
                        />
                        {(selectedStep.nodeKind === "subflow" || selectedStep.subWorkflowId) && (
                          <div className="space-y-2 rounded-md border border-fuchsia-200/14 bg-fuchsia-400/6 p-2.5">
                            <SelectField
                              label="引用哪个子流程"
                              value={selectedStep.subWorkflowId || ""}
                              onChange={(value) => updateSelectedStep({ subWorkflowId: value })}
                              options={[
                                { value: "", label: "暂不引用" },
                                ...workflowOptions.filter((option) => option.value !== selectedWorkflow.id),
                              ]}
                            />
                            {selectedSubWorkflow ? (
                              <button
                                type="button"
                                onClick={() => openWorkflow(selectedSubWorkflow.id)}
                                className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-fuchsia-200/22 bg-fuchsia-400/10 px-2 text-[11px] text-fuchsia-50/78 hover:bg-fuchsia-400/16"
                              >
                                <Link2 className="h-3.5 w-3.5" />
                                打开子流程：{selectedSubWorkflow.title}
                              </button>
                            ) : (
                              <div className="rounded-md border border-amber-200/16 bg-amber-400/8 px-2 py-2 text-[11px] leading-relaxed text-amber-50/66">
                                这个节点被标记为子流程，但还没有选择要引用的流程。
                              </div>
                            )}
                          </div>
                        )}
                        <SelectField
                          label="同步状态"
                          value={getSyncStatus(selectedStep.syncStatus)}
                          onChange={(value) =>
                            updateSelectedStep({ syncStatus: value as WorkflowSyncStatus })
                          }
                          options={[
                            { value: "synced", label: "已同步：这一步与当前代码理解一致" },
                            { value: "needs_review", label: "需要检查：这一步可能刚被代码改动影响" },
                          ]}
                        />
                        <TextArea
                          label="玩家行为"
                          value={selectedStep.playerAction}
                          onChange={(value) => updateSelectedStep({ playerAction: value })}
                          rows={3}
                        />
                        <TextArea
                          label="触发条件"
                          value={selectedStep.trigger}
                          onChange={(value) => updateSelectedStep({ trigger: value })}
                          rows={2}
                        />
                        <TextArea
                          label="系统处理"
                          value={selectedStep.systemProcess}
                          onChange={(value) => updateSelectedStep({ systemProcess: value })}
                          rows={3}
                        />
                        <TextArea
                          label="玩家输出"
                          value={selectedStep.playerOutput}
                          onChange={(value) => updateSelectedStep({ playerOutput: value })}
                          rows={3}
                        />
                        <TextArea
                          label="注意事项"
                          value={selectedStep.notes || ""}
                          onChange={(value) => updateSelectedStep({ notes: value })}
                          rows={2}
                        />
                        <TextArea
                          label="同步备注"
                          value={selectedStep.syncNotes || ""}
                          onChange={(value) => updateSelectedStep({ syncNotes: value })}
                          rows={2}
                          placeholder="例如：这里引用互动对象状态包，改子流程会影响框选进入和刷新场景。"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <Field
                            label="节点 X"
                            value={String(selectedStep.position.x)}
                            onChange={(value) =>
                              updateSelectedStep({
                                position: {
                                  ...selectedStep.position,
                                  x: Number(value) || 0,
                                },
                              })
                            }
                          />
                          <Field
                            label="节点 Y"
                            value={String(selectedStep.position.y)}
                            onChange={(value) =>
                              updateSelectedStep({
                                position: {
                                  ...selectedStep.position,
                                  y: Number(value) || 0,
                                },
                              })
                            }
                          />
                        </div>
                      </>
                    ) : (
                      <div className="rounded-md border border-white/8 bg-black/20 px-3 py-4 text-center text-xs text-white/42">
                        请选择一个步骤节点。
                      </div>
                    )}
                  </section>

                  {selectedStep && (
                    <>
                      <section className="space-y-3 rounded-lg border border-white/10 bg-white/[0.025] p-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-sm font-semibold text-white/82">
                            <Brain className="h-4 w-4 text-sky-200" />
                            AI / API 调用
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              updateSelectedStep({
                                aiCalls: [...selectedStep.aiCalls, createEmptyAiCall()],
                              })
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-white/10 px-2 text-[11px] text-white/58 hover:border-sky-200/30 hover:text-sky-100"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            加调用
                          </button>
                        </div>
                        {selectedStep.aiCalls.length === 0 ? (
                          <div className="rounded-md border border-emerald-200/12 bg-emerald-400/7 px-3 py-3 text-xs leading-relaxed text-emerald-50/58">
                            这个步骤没有 AI 调用，主要是前端或系统处理。
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {selectedStep.aiCalls.map((call) => {
                              const promptNodes = findWorkflowPromptNodes(call);
                              return (
                              <div
                                key={call.id}
                                className={`space-y-2 rounded-lg border p-3 ${aiKindStyles[call.kind] ?? aiKindStyles.system}`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <select
                                    value={call.kind}
                                    onChange={(event) =>
                                      updateAiCall(call.id, {
                                        kind: event.target.value as WorkflowAiCallKind,
                                      })
                                    }
                                    className="h-8 rounded-md border border-white/10 bg-black/40 px-2 text-xs text-white/80 outline-none"
                                  >
                                    {!aiKindLabels[call.kind] && <option value={call.kind}>{call.kind}</option>}
                                    <option value="text">文字模型</option>
                                    <option value="image">图片模型</option>
                                    <option value="system">系统处理</option>
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateSelectedStep({
                                        aiCalls: selectedStep.aiCalls.filter((item) => item.id !== call.id),
                                      })
                                    }
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-black/22 text-white/48 hover:border-red-300/25 hover:text-red-200"
                                    title="删除调用"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                                <Field
                                  label={`${aiKindLabels[call.kind] ?? "调用"}名称`}
                                  value={call.label}
                                  onChange={(value) => updateAiCall(call.id, { label: value })}
                                />
                                <TextArea
                                  label="调用目的"
                                  value={call.purpose}
                                  onChange={(value) => updateAiCall(call.id, { purpose: value })}
                                  rows={2}
                                />
                                <TextArea
                                  label="输入了什么"
                                  value={call.inputs}
                                  onChange={(value) => updateAiCall(call.id, { inputs: value })}
                                  rows={2}
                                />
                                <TextArea
                                  label="输出了什么"
                                  value={call.outputs}
                                  onChange={(value) => updateAiCall(call.id, { outputs: value })}
                                  rows={2}
                                />
                                <Field
                                  label="接口路径"
                                  value={call.apiPath || ""}
                                  onChange={(value) => updateAiCall(call.id, { apiPath: value })}
                                  placeholder="/api/..."
                                />
                                <TextArea
                                  label="备注"
                                  value={call.notes || ""}
                                  onChange={(value) => updateAiCall(call.id, { notes: value })}
                                  rows={2}
                                />
                                {promptNodes.map((promptNode) => (
                                  <div key={promptNode.promptId}>
                                    <PromptPatchPanel
                                      node={promptNode}
                                      patch={getWorkflowPromptPatch(settings, promptNode)}
                                      onUpdate={(patch) => updateWorkflowPromptPatch(promptNode, patch)}
                                      onDelete={() => deleteWorkflowPromptPatch(promptNode)}
                                    />
                                  </div>
                                ))}
                              </div>
                              );
                            })}
                          </div>
                        )}
                      </section>

                      <section className="space-y-3 rounded-lg border border-white/10 bg-white/[0.025] p-3">
                        <div className="flex items-center gap-2 text-sm font-semibold text-white/82">
                          <Settings2 className="h-4 w-4 text-border-gold" />
                          技术细节
                        </div>
                        <TextArea
                          label="接口路径，一行一个"
                          value={splitLines(selectedStep.technicalDetails.apiPaths)}
                          onChange={(value) => updateSelectedStepTechnical("apiPaths", value)}
                          rows={2}
                        />
                        <TextArea
                          label="相关文件，一行一个"
                          value={splitLines(selectedStep.technicalDetails.files)}
                          onChange={(value) => updateSelectedStepTechnical("files", value)}
                          rows={3}
                        />
                        <TextArea
                          label="函数/命令，一行一个"
                          value={splitLines(selectedStep.technicalDetails.functions)}
                          onChange={(value) => updateSelectedStepTechnical("functions", value)}
                          rows={3}
                        />
                        <TextArea
                          label="同步关联文件，一行一个"
                          value={splitLines(selectedStep.syncTouchedFiles)}
                          onChange={(value) => updateSelectedStep({ syncTouchedFiles: toLines(value) })}
                          rows={2}
                          placeholder="这些文件改动后，AI 应该回头检查这个节点。"
                        />
                      </section>
                    </>
                  )}

                  <section className="space-y-3 rounded-lg border border-white/10 bg-white/[0.025] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold text-white/82">
                        <Link2 className="h-4 w-4 text-border-gold" />
                        节点连接
                      </div>
                      <button
                        type="button"
                        onClick={addConnection}
                        disabled={selectedWorkflow.steps.length < 2}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-white/10 px-2 text-[11px] text-white/58 hover:border-border-gold/28 hover:text-border-gold disabled:opacity-35"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        加连接
                      </button>
                    </div>
                    {selectedWorkflow.connections.length === 0 ? (
                      <div className="rounded-md border border-white/8 bg-black/20 px-3 py-3 text-xs text-white/38">
                        还没有连接线。
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {selectedWorkflow.connections.map((connection, index) => (
                          <div
                            key={`${connection.from}-${connection.to}-${index}`}
                            className="rounded-md border border-white/8 bg-black/20 p-2"
                          >
                            <div className="grid grid-cols-[1fr_1fr_32px] gap-1.5">
                              <select
                                value={connection.from}
                                onChange={(event) => updateConnection(index, { from: event.target.value })}
                                className="h-8 min-w-0 rounded-md border border-white/10 bg-black/36 px-2 text-[11px] text-white/70 outline-none"
                              >
                                {selectedWorkflow.steps.map((step) => (
                                  <option key={step.id} value={step.id}>
                                    {step.title}
                                  </option>
                                ))}
                              </select>
                              <select
                                value={connection.to}
                                onChange={(event) => updateConnection(index, { to: event.target.value })}
                                className="h-8 min-w-0 rounded-md border border-white/10 bg-black/36 px-2 text-[11px] text-white/70 outline-none"
                              >
                                {selectedWorkflow.steps.map((step) => (
                                  <option key={step.id} value={step.id}>
                                    {step.title}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => removeConnection(index)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-white/42 hover:border-red-300/25 hover:text-red-200"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <Field
                              label="连接说明"
                              value={connection.label || ""}
                              onChange={(value) => updateConnection(index, { label: value })}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              ) : (
                <div className="rounded-lg border border-white/10 bg-white/[0.025] p-4 text-sm text-white/42">
                  没有选中的流程。
                </div>
              )}
            </aside>}
          </div>
        )}

        {(message || error) && (
          <div className="border-t border-white/10 px-4 py-2 text-xs lg:hidden">
            {message && <span className="text-emerald-200/76">{message}</span>}
            {error && <span className="text-red-200/82">{error}</span>}
          </div>
        )}
      </div>
    </div>,
    window.document.body,
  );
}
