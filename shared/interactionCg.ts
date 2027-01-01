import type { DialogueTurn } from "../src/types/game";

export type CgMoment = { worthy: boolean; brief: string };

// Called inside the scene updater, so a previous CG finishing during the text request is retained.
export function appendObjectInteractionTurn(current: DialogueTurn[] = [], player: DialogueTurn | null, reply: DialogueTurn) {
  return [...current, ...(player ? [player] : []), reply];
}

export function parseCgMoment(value: unknown): CgMoment | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  if (typeof raw.worthy !== "boolean" || typeof raw.brief !== "string") return undefined;
  const brief = raw.brief.trim().slice(0, 1200);
  return brief ? { worthy: raw.worthy, brief } : undefined;
}

export function shouldAutoDrawInteractionCg(mode: string | undefined, moment?: CgMoment) {
  return (mode || "auto") === "auto" && moment?.worthy === true;
}

export function interactionCgErrorMessage(error: unknown) {
  const text = error instanceof Error ? error.message : String(error || "");
  if (/\b401\b/.test(text)) return "图片接口认证失败，请在设置 → 图像模型检查 Key，再点这里重试。";
  if (/\b403\b/.test(text)) return "图片接口拒绝了请求，请检查模型权限或账户额度，再点这里重试。";
  return text || "这一幕没画出来，请稍后重试。";
}

export function buildInteractionCgPrompt(brief: string, worldStyle: string, hasCharacter: boolean) {
  return [
    "画一张横构图的平面插图。",
    hasCharacter
      ? "图1是人物外观参考，图2是互动的物品。保留人物外观和物品的辨识特征，人物与物品的接触、遮挡和受光自然。"
      : "图1是互动的物品，保留物品的辨识特征。画面中不出现其他人物。",
    brief.trim(),
    worldStyle.trim(),
  ].filter(Boolean).join("\n\n");
}
