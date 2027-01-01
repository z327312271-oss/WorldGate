import React from "react";
import { creatorInterviewWish, type CreatorInterview } from "../../../shared/creatorInterview";
import { CreatorPlanningDocument, PlanningText } from "./CreatorPlanningDocument";

export function creatorConfirmedPlanText(interview: CreatorInterview | undefined, hasWorldContents: boolean): string {
  if (interview?.phase !== "submitted" || hasWorldContents) return "";
  return interview.version === 2 ? interview.plan.trim() || interview.wish.trim() : creatorInterviewWish(interview);
}

export function CreatorConfirmedPlan({ plan, overview, busy, failed, onDiscuss }: {
  plan: string; overview: string; busy: boolean; failed: boolean; onDiscuss?: () => void;
}) {
  return <section aria-label="已确认的世界方案" className="mx-auto w-full max-w-4xl px-4 py-5 text-sm text-white/85 sm:px-6">
    <h3 className="font-serif text-lg">已确认的世界方案</h3>
    <p role="status" className={`mb-5 mt-2 leading-6 ${failed && !busy ? "text-amber-200" : "text-white/50"}`}>
      {busy ? "正在生成区域、场景和人物。"
        : failed ? "生成已停止，方案已保留。原因见上方任务详情，可从下方继续生成。"
          : "方案已保存，可以从下方继续生成文字世界。"}
    </p>
    {onDiscuss && <button type="button" disabled={busy} onClick={onDiscuss}
      className="mb-5 rounded-lg border border-white/20 px-4 py-2 text-sm text-white/80 enabled:hover:border-border-gold disabled:opacity-40">返回讨论</button>}
    <CreatorPlanningDocument text={plan} disabled />
    {overview.trim() ? <details className="mt-6 border-t border-white/10 pt-3">
      <summary className="cursor-pointer py-2 text-white/50 focus-visible:outline focus-visible:outline-border-gold">已生成的世界概览</summary>
      <div className="mt-3"><PlanningText text={overview} /></div>
    </details> : null}
  </section>;
}
