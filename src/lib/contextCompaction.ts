import {
  deriveTextContextBudget,
  estimateTextTokens,
  type TextContextBudgetSettings,
} from "./contextBudget";
import type {
  Scenario,
  ScenarioCreatorSession,
  SharedContextMessage,
  SharedContextProfile,
} from "../types/game";

export const CONTEXT_COMPACTION_PROFILES: Record<
  SharedContextProfile,
  { label: string; instruction: string }
> = {
  story: {
    label: "剧情连续性摘要",
    instruction:
      "保留已经发生的事件、人物关系变化、承诺与冲突、已知线索、未解决事项、角色当前处境和继续剧情必须知道的因果。不要把推测写成事实，不要新增事件。",
  },
  creator: {
    label: "创作决定摘要",
    instruction:
      "保留创作者已经确认的决定、明确否定的方案、世界与人物约束、当前成品的关键内容、尚未解决的问题，以及这些决定影响创作向导的哪一步。不要替创作者补设定，也不要把讨论中的提议写成已经确认。",
  },
};

export interface ContextCompactionPlan {
  profile: SharedContextProfile;
  messagesToCompact: SharedContextMessage[];
  recentMessages: SharedContextMessage[];
  existingSummary: string;
  summaryTargetTokens: number;
  totalTokens: number;
}

function cleanMessage(value: unknown, index: number): SharedContextMessage | null {
  if (!value || typeof value !== "object") return null;
  const source = value as Partial<SharedContextMessage>;
  const content = String(source.content || "").trim();
  if (!content) return null;
  const role = source.role === "assistant" ? "assistant" : "user";
  const createdAt = Number.isFinite(Number(source.createdAt))
    ? Number(source.createdAt)
    : Date.now() + index;
  const step = Number(source.step);
  return {
    id: String(source.id || `creator_message_${createdAt}_${index}`),
    role,
    content: content.slice(0, 24000),
    createdAt,
    step: Number.isFinite(step) ? Math.max(1, Math.min(5, Math.round(step))) : undefined,
    kind:
      source.kind === "action" || source.kind === "result" ? source.kind : "chat",
  };
}

export function normalizeCreatorSession(value: unknown): ScenarioCreatorSession {
  const source = value && typeof value === "object"
    ? value as Partial<ScenarioCreatorSession>
    : {};
  const messages = (Array.isArray(source.messages) ? source.messages : [])
    .map(cleanMessage)
    .filter(Boolean) as SharedContextMessage[];
  const summaryContent = String(source.summary?.content || "").trim();
  const updatedAt = Number.isFinite(Number(source.updatedAt))
    ? Number(source.updatedAt)
    : Date.now();
  return {
    version: 1,
    messages,
    summary: summaryContent
      ? {
          profile: source.summary?.profile === "story" ? "story" : "creator",
          content: summaryContent.slice(0, 48000),
          throughMessageId: source.summary?.throughMessageId,
          createdAt: Number(source.summary?.createdAt) || updatedAt,
        }
      : undefined,
    updatedAt,
  };
}

export function createSharedContextMessage(
  role: SharedContextMessage["role"],
  content: string,
  options: Pick<SharedContextMessage, "step" | "kind"> = {},
): SharedContextMessage {
  const createdAt = Date.now();
  return {
    id: `creator_message_${createdAt}_${Math.random().toString(36).slice(2, 8)}`,
    role,
    content: String(content || "").trim().slice(0, 24000),
    createdAt,
    step: options.step,
    kind: options.kind || "chat",
  };
}

export function appendCreatorSessionMessage(
  session: unknown,
  message: SharedContextMessage,
): ScenarioCreatorSession {
  const current = normalizeCreatorSession(session);
  return {
    ...current,
    messages: [...current.messages, message],
    updatedAt: Date.now(),
  };
}

export function mergeCreatorSessionIntoScenario(
  savedScenario: Scenario | null | undefined,
  editedScenario: Scenario | null | undefined,
  nextSession: ScenarioCreatorSession,
  fallbackRegionCount: number,
): Scenario | null {
  const base = editedScenario || savedScenario;
  if (!base) return null;
  return {
    ...(savedScenario || base),
    ...base,
    creativeBrief: {
      ...(savedScenario?.creativeBrief || {}),
      ...(editedScenario?.creativeBrief || {}),
      regionCount:
        editedScenario?.creativeBrief?.regionCount ??
        savedScenario?.creativeBrief?.regionCount ??
        fallbackRegionCount,
      creatorWorkflowVersion: 2,
      creatorSession: normalizeCreatorSession(nextSession),
      updatedAt: Date.now(),
    },
  };
}

export function planContextCompaction(
  profile: SharedContextProfile,
  sessionValue: unknown,
  settings?: TextContextBudgetSettings | null,
): ContextCompactionPlan | null {
  const session = normalizeCreatorSession(sessionValue);
  const budget = deriveTextContextBudget(settings);
  const existingSummary = session.summary?.content || "";
  const totalTokens = estimateTextTokens({ existingSummary, messages: session.messages });
  if (totalTokens < budget.summaryTriggerTokens || session.messages.length < 6) return null;

  let recentTokens = 0;
  let splitIndex = session.messages.length;
  while (splitIndex > 0) {
    const nextTokens = estimateTextTokens(session.messages[splitIndex - 1]);
    if (
      splitIndex < session.messages.length - 3 &&
      recentTokens + nextTokens > budget.recentRawKeepTokens
    ) break;
    recentTokens += nextTokens;
    splitIndex -= 1;
  }
  if (splitIndex <= 0) return null;

  return {
    profile,
    messagesToCompact: session.messages.slice(0, splitIndex),
    recentMessages: session.messages.slice(splitIndex),
    existingSummary,
    summaryTargetTokens: budget.summaryTargetTokens,
    totalTokens,
  };
}

export function buildContextCompactionPrompt(plan: ContextCompactionPlan) {
  const profile = CONTEXT_COMPACTION_PROFILES[plan.profile];
  return [
    `请把下面较早的内容整理成“${profile.label}”。`,
    profile.instruction,
    `摘要最多约 ${plan.summaryTargetTokens} token。使用简洁中文分点记录，宁可省略重复措辞，也不要丢失会影响后续判断的已确认事实。`,
    plan.existingSummary
      ? `上一次摘要：\n${plan.existingSummary}`
      : "这是第一次整理，没有旧摘要。",
    `需要整理的较早内容：\n${plan.messagesToCompact
      .map((message) => `${message.kind === "result" ? "系统执行结果" : message.role === "user" ? "创作者" : "AI"}：${message.content}`)
      .join("\n")}`,
    '只返回合法 JSON：{"summary":"整理后的完整摘要"}',
  ].join("\n\n");
}

export function applyContextCompaction(
  sessionValue: unknown,
  plan: ContextCompactionPlan,
  summary: string,
): ScenarioCreatorSession {
  const session = normalizeCreatorSession(sessionValue);
  const throughMessageId = plan.messagesToCompact.at(-1)?.id;
  return {
    version: 1,
    messages: plan.recentMessages,
    summary: {
      profile: plan.profile,
      content: String(summary || "").trim().slice(0, 48000),
      throughMessageId,
      createdAt: Date.now(),
    },
    updatedAt: Date.now(),
  };
}

export function formatSharedContextForPrompt(sessionValue: unknown) {
  const session = normalizeCreatorSession(sessionValue);
  if (!session.summary?.content && session.messages.length === 0) return "";
  const parts = [
    session.summary?.content
      ? `较早对话的整理摘要：\n${session.summary.content}`
      : "",
    session.messages.length
      ? `最近的连续对话：\n${session.messages
          .map((message) => `${message.kind === "result" ? "系统执行结果" : message.role === "user" ? "创作者" : "AI"}：${message.content}`)
          .join("\n")}`
      : "",
  ].filter(Boolean);
  return `你和创作者一直在同一段对话里工作。下面这些决定和讨论对当前工作仍然有效；讨论中的建议不等于已经确认的设定。\n\n${parts.join("\n\n")}`;
}
