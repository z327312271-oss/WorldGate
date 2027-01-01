import type { CreatorRegionPlanReview } from "../../../shared/creatorRegionPlan";
import type { ScenarioMapRegion } from "../../types/game";
import { safeResearchUrl } from "../../lib/creatorResearch";

const basisLabels = { source: "来源资料", user: "用户设定", design: "创作安排", unverified: "待核实" };
const fieldLabels = { identity: "区域身份", visualGuide: "场景风貌", connections: "连接关系" };

export function CreatorRegionEvidence({ review, regions }: {
  review: CreatorRegionPlanReview; regions: ScenarioMapRegion[];
}) {
  return (
    <details className="border-y border-white/10 py-3 text-xs text-white/65" data-testid="creator-region-evidence">
      <summary className="cursor-pointer">
        规划依据 · {review.status === "needs_review" ? "含待核实或游戏化安排" : "待验收"} · {review.sources.length} 个来源
      </summary>
      <div className="mt-3 max-h-80 space-y-3 overflow-y-auto break-words">
        <p className="text-amber-100/75">以下是最近一次生成记录；来源引用不等于全部事实已核实，手动修改后的内容需重新检查。</p>
        {review.notes.map((note, index) => <p key={index}>{note}</p>)}
        {!review.evidence.length && review.sources.map(source => {
          const url = safeResearchUrl(source.url);
          return url ? <a key={url} href={url} target="_blank" rel="noopener noreferrer"
            className="block text-sky-200 underline underline-offset-2">{source.title || new URL(url).hostname}</a> : null;
        })}
        {review.evidence.filter(row => regions.some(region => region.id === row.regionId)).map(row => (
          <div key={row.regionId} className="border-t border-white/10 pt-2">
            <p className="font-semibold text-white/90">{regions.find(region => region.id === row.regionId)?.name} · {basisLabels[row.basis]}</p>
            <p className="mt-1">{row.note}</p>
            <p className="mt-1 text-white/45">依据涉及：{row.supportedFields.map(field => fieldLabels[field]).join("、") || "未标明"}</p>
            {row.uncertainties.map((note, index) => <p key={index} className="mt-1 text-amber-100/80">{note}</p>)}
            {row.sourceUrls.map(url => {
              const safeUrl = safeResearchUrl(url);
              return safeUrl ? <a key={safeUrl} href={safeUrl} target="_blank" rel="noopener noreferrer"
                className="mt-1 block text-sky-200 underline underline-offset-2">
                {review.sources.find(source => source.url === url)?.title || new URL(safeUrl).hostname}
              </a> : null;
            })}
          </div>
        ))}
        {(Array.isArray(review.scenePlanningNotes) ? review.scenePlanningNotes : [])
          .filter(row => row && Array.isArray(row.notes) && row.notes.length
            && row.notes.every(note => typeof note === "string")
            && regions.some(region => region.id === row.regionId))
          .sort((a, b) => regions.findIndex(region => region.id === a.regionId) - regions.findIndex(region => region.id === b.regionId))
          .map(row => (
            <details key={row.regionId} className="border-t border-white/10 pt-2" data-testid="creator-region-scene-notes">
              <summary className="cursor-pointer text-white/80">
                {regions.find(region => region.id === row.regionId)?.name} · 场景设计备注
              </summary>
              {row.notes.map((note, index) => <p key={index} className="mt-1">{note}</p>)}
            </details>
          ))}
      </div>
    </details>
  );
}
