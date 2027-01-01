import React, { useMemo, useState } from "react";
import { ChevronRight, Globe, MessageCircle } from "lucide-react";
import { parseCreatorPlanningDocument, planningPlaceSceneList, type PlanningBlock, type PlanningPlace } from "../../../shared/creatorPlanningDocument";
import type { CreatorPlanningResearch } from "../../../shared/creatorInterview";
import { CREATOR_RESEARCH_STATUS_LABELS, safeResearchUrl } from "../../lib/creatorResearch";

const emphasis = (text: string) => text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => part.startsWith("**")
  ? <strong key={index}>{part.slice(2, -2)}</strong> : part);
export function PlanningText({ text }: { text: string }) {
  return <div className="wp-prose">{text.split("\n").map((line, index) => {
    const heading = line.match(/^#{1,4}\s+(.+)$/), item = line.match(/^\s*(?:[-*]|\d+[.、])\s+(.+)$/);
    return heading ? <h3 key={index}>{emphasis(heading[1])}</h3>
      : item ? <p className="wp-list-line" key={index}><span aria-hidden="true">·</span>{emphasis(item[1])}</p>
        : line.trim() ? <p key={index}>{emphasis(line)}</p> : null;
  })}</div>;
}

type DirectoryProps = { focusPath?: string; disabled: boolean; onSelect?: (path: string) => void; showSceneListStatus?: boolean };
function Place({ node, focusPath, disabled, onSelect, showSceneListStatus }: DirectoryProps & { node: PlanningPlace }) {
  const [open, setOpen] = useState(true);
  const label = <><span className="wp-place-name">{node.name}</span><span className="wp-place-kind">{node.kind}</span></>;
  const sceneStatus = showSceneListStatus && node.kind !== "场景"
    ? <p className="wp-scene-list-status">{planningPlaceSceneList(node).label}</p> : null;
  const discuss = onSelect ? <button type="button" className="wp-place-discuss" aria-label={`讨论：${node.path}`}
    aria-pressed={focusPath === node.path} disabled={disabled} title={node.path}
    onClick={event => { event.preventDefault(); event.stopPropagation(); onSelect(node.path); }}>
    <MessageCircle size={13} /><span>讨论</span></button> : null;
  const detail = node.detail.trim() ? <div className="wp-place-detail">{emphasis(node.detail.replace(/^[｜|：:—\s]+/, ""))}</div> : null;
  return node.kind === "场景" && !node.children.some(child => child.type === "place")
    ? <div className="wp-place wp-place-scene" data-selected={focusPath === node.path}>
      <div className="wp-place-row">{label}{discuss}</div>{detail}<Blocks blocks={node.children} {...{ focusPath, disabled, onSelect, showSceneListStatus }} />
    </div>
    : <details className="wp-place" open={open} data-selected={focusPath === node.path}
      onToggle={event => setOpen(event.currentTarget.open)}>
      <summary><ChevronRight size={14} className="wp-place-chevron" />{label}{discuss}</summary>
      {detail}{sceneStatus}<div className="wp-place-children"><Blocks blocks={node.children} {...{ focusPath, disabled, onSelect, showSceneListStatus }} /></div>
    </details>;
}
function Blocks({ blocks, ...props }: DirectoryProps & { blocks: PlanningBlock[] }) {
  // Keep adjacent prose together so headings/paragraphs retain their spacing.
  const grouped: Array<PlanningBlock> = [];
  for (const block of blocks) {
    const last = grouped.at(-1);
    if (block.type === "text" && last?.type === "text") last.text += `\n${block.text}`;
    else grouped.push({ ...block });
  }
  return <>{grouped.map((block, index) => <React.Fragment key={block.type === "place" ? block.path : `text:${index}`}>
    {block.type === "place" ? <Place node={block} {...props} /> : <PlanningText text={block.text} />}
  </React.Fragment>)}</>;
}
export function CreatorPlanningDocument({ text, ...props }: DirectoryProps & { text: string }) {
  const blocks = useMemo(() => parseCreatorPlanningDocument(text), [text]);
  return <div className="wp-directory"><Blocks blocks={blocks} {...props} /></div>;
}

export function PlanningResearch({ research }: { research?: CreatorPlanningResearch }) {
  if (!research || research.status === "not_used" && !research.uncertainties.length && !research.unverifiedClaims.length) return null;
  const claims = [...research.facts, ...research.unverifiedClaims];
  return <details className="wp-research">
    <summary><Globe size={13} />{CREATOR_RESEARCH_STATUS_LABELS[research.status]}
      {!!research.sources.length && <span>· {research.sources.length} 个来源</span>}<ChevronRight size={13} /></summary>
    {research.status === "completed" && <p className="wp-research-note">以下为模型整理的资料摘要，可打开来源核对。</p>}
    {!!claims.length && <ul>{claims.map((claim, index) => <li key={index}>
      {"provenance" in claim && <span className="wp-research-unverified">待核实 · </span>}{claim.text}
      {safeResearchUrl(claim.sourceUrl) && <a href={safeResearchUrl(claim.sourceUrl)} target="_blank" rel="noopener noreferrer">出处 ↗</a>}
    </li>)}</ul>}
    {research.uncertainties.map((item, index) => <p key={index} className="wp-research-unverified">{item}</p>)}
    {!!research.sources.length && <ul className="wp-source-list">{research.sources.map(source => safeResearchUrl(source.url)
      ? <li key={source.url}><a href={safeResearchUrl(source.url)} target="_blank" rel="noopener noreferrer">{source.title || new URL(source.url).hostname} ↗</a></li> : null)}</ul>}
  </details>;
}
