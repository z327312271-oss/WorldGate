/** A view of the approved text, never a second map or a separate editable plan. */
export type PlanningBlock = { type: "text"; text: string } | PlanningPlace;
export type PlanningPlace = {
  type: "place"; name: string; kind: "区域" | "子区域" | "场景";
  detail: string; path: string; line: number; children: PlanningBlock[];
};

/** Count only this region's own scenes; a child region has its own list. */
export function planningPlaceSceneList(node: PlanningPlace) {
  const scenes = node.children.filter((child): child is PlanningPlace => child.type === "place" && child.kind === "场景");
  const partial = /场景名单[：:\s]*(?:待补充|待展开)|先列几个|(?:其他|其余|剩下|剩余).{0,20}(?:再补|待补|未展开|后续展开)|还缺.{0,20}(?:场景|地点)|(?:场景|房间).{0,8}(?:尚未|还没)展开/.test(node.detail);
  return { scenes, label: !scenes.length ? "场景待展开"
    : `已列 ${scenes.length} 处 · ${partial ? "仍待补充" : "名单待确认"}` };
}

export function parseCreatorPlanningDocument(text: string): PlanningBlock[] {
  const blocks: PlanningBlock[] = [];
  const stack: Array<{ depth: number; node: PlanningPlace }> = [];
  const paths = new Map<string, number>();
  let section = "";
  text.split("\n").forEach((line, index) => {
    const heading = line.match(/^#{1,4}\s+(.+)$/);
    // Headings can label places as well as sections. Strip only the Markdown
    // marker for matching; keep indentation for nesting and prose verbatim.
    const placeLine = line.replace(/^(\s*)#{1,6}\s+/, "$1");
    // Only explicit, single-place lines form the directory. Prose and proposed
    // connections remain verbatim, including formats we do not understand.
    const leading = placeLine.match(/^([\s│┃|├└─━]*(?:(?:[-*+]|\d+[.、])\s+)?)\*{0,2}【(区域|子区域|场景)】\*{0,2}\s*(.+?)([｜|：:].*)?$/);
    const trailing = !leading && placeLine.match(/^([\s│┃|├└─━]*(?:(?:[-*+]|\d+[.、])\s+)?)([^【】]+?)【(区域|子区域|场景)】(.*)$/);
    // Explicit tree branches may contain punctuation in names; ordinary prose is not a place.
    const trailingPlace = trailing && (!/[。；;，,：:！？!?]/.test(trailing[2]) || /[├└]/.test(trailing[1]));
    const place = leading ? [leading[1], leading[3], leading[2], leading[4] || ""] : trailingPlace ? trailing.slice(1) : null;
    if (place && (line.match(/【(?:区域|子区域|场景)】/g) || []).length === 1) {
      const [prefix, rawName, kind, detail] = place;
      const depth = prefix.replace(/\t/g, "  ").length;
      while (stack.length && stack.at(-1)!.depth >= depth) stack.pop();
      const name = rawName.replace(/^\*\*|\*\*$/g, "").trim();
      const basePath = [section, ...stack.map(item => item.node.name), name].filter(Boolean).join(" / ");
      const occurrence = (paths.get(basePath) || 0) + 1;
      paths.set(basePath, occurrence);
      const node: PlanningPlace = { type: "place", name, kind: kind as PlanningPlace["kind"],
        detail: detail.replace(/^\*\*/, ""), path: basePath + (occurrence > 1 ? `（第${occurrence}处）` : ""),
        line: index, children: [] };
      (stack.at(-1)?.node.children || blocks).push(node);
      stack.push({ depth, node });
      return;
    }
    if (heading) section = heading[1].replace(/\*\*/g, "");
    if (line.trim()) stack.length = 0;
    (stack.at(-1)?.node.children || blocks).push({ type: "text", text: line });
  });
  return blocks;
}

/**
 * RULES G40: a 【区域】 that lists no scenes of its own and only holds other
 * regions is a heading named after the world (e.g. "幻想乡"), not a place to build.
 * It is not counted, drawn or required in the catalog; its regions stand alone.
 */
export function isPlanningWrapper(place: PlanningPlace) {
  const kids = place.children.filter((child): child is PlanningPlace => child.type === "place");
  return place.kind === "区域" && !kids.some(k => k.kind === "场景") && kids.some(k => k.kind !== "场景");
}

/** The nearest enclosing real region (wrappers skipped) of a place, if any. */
export function planningPlaceOwner(places: PlanningPlace[], place: PlanningPlace) {
  return places.filter(p => p.kind !== "场景" && !isPlanningWrapper(p) && place.path.startsWith(`${p.path} / `)).at(-1);
}

export function creatorPlanningPlaces(text: string): PlanningPlace[] {
  const places: PlanningPlace[] = [];
  const visit = (blocks: PlanningBlock[]) => {
    for (const block of blocks) if (block.type === "place") { places.push(block); visit(block.children); }
  };
  visit(parseCreatorPlanningDocument(text));
  return places;
}
