import { AUTO_OPTIONS_MARKER, normalizeAutoOptions } from "./autoOptions";
/**
 * Free-Form Stage Director Harness (world-agnostic, positive-framing, double-layer stream stripped).
 *
 * Extends the existing Era consequence protocol (`shared/eraConsequences.ts`) with:
 * 1. Real-map stage relocation: `[[MOVE:真实地点名|同行角色1,同行角色2]]`
 *    (strictly validated against real map scenes & reachable routes — never trusts hallucinated names).
 * 2. Real-map NPC departure: `[[DEPART:角色名|真实地点名|简短原因]]`
 *    (when a character naturally says goodbye to head somewhere, actually moves them there so
 *    world state and dialogue never contradict!).
 * 3. Player drafts: `[[CHOICES:回复一|回复二|回复三|回复四]]`
 *    (ONLY on genuine action forks — omitted in normal banter).
 * 4. Causal aftermath ripples: `[[RIPPLE:类型|相关人名|35字以内后续事实]]`
 * 5. High-density hidden field notes: `<summary>...</summary>`
 *    (stripped from player view; persisted across scene moves & future reunions).
 */

import {
  parseAllEraConsequenceMarkers,
  stripEraConsequenceMarkersForStream,
  type DialogueEraConsequences,
} from "./eraConsequences";
import type { DialogueFollowDecision } from "./followDecision";
import type {
  StageFieldNote,
  StorytellerReachablePlace,
  StorytellerRippleKind,
  StorytellerTriggerPlan,
} from "./worldStoryteller";

export interface StageMoveCommand {
  destinationName: string;
  companionNames: string[];
  raw: string;
}

export interface StageValidatedMove {
  destinationSceneId: string;
  destinationTitle: string;
  routeSceneIds: string[];
  companionIds: string[];
  companionNames: string[];
}

export interface StageDepartCommand {
  characterName: string;
  destinationName: string;
  reason?: string;
}

export interface StageValidatedDeparture {
  characterId: string;
  characterName: string;
  destinationSceneId: string;
  destinationTitle: string;
  reason?: string;
}

export interface StageRippleEmission {
  kind: StorytellerRippleKind;
  actorNames: string[];
  summary: string;
}

export interface StageWorldFactAnchor {
  presentActorNames: string[];
  otherKnownLocations: Array<{
    actorName: string;
    sceneTitle: string;
    activity?: string;
  }>;
  recentVisitedEmptyScenes?: string[];
  recentLocalMovements?: string[];
}

export interface ParsedStageHarnessTurn {
  visibleText: string;
  followDecisions: DialogueFollowDecision[];
  eraConsequences: DialogueEraConsequences;
  moveCommand: StageMoveCommand | null;
  departCommands: StageDepartCommand[];
  quickChoices: string[];
  ripples: StageRippleEmission[];
  fieldNote: Omit<
    StageFieldNote,
    "turnId" | "sceneId" | "sceneTitle" | "clockLabel" | "presentNames" | "totalMinutes"
  > | null;
}

const MOVE_MARKER_RE = /\[{1,2}\s*MOVE\s*[:：]\s*([^\]\n]+?)\s*\]{1,2}/gi;
const DEPART_MARKER_RE = /\[{1,2}\s*DEPART\s*[:：]\s*([^\]\n]+?)\s*\]{1,2}/gi;
const CHOICES_MARKER_RE = /\[{1,2}\s*CHOICES?\s*[:：]\s*([^\]\n]+?)\s*\]{1,2}/gi;
const RIPPLE_MARKER_RE = /\[{1,2}\s*RIPPLE\s*[:：]\s*([^\]\n]+?)\s*\]{1,2}/gi;

const SUMMARY_BLOCK_RE = /<\s*summary\b[^>]*>([\s\S]*?)<\s*\/\s*summary\s*>/gi;
const SUMMARY_OPEN_OR_TRAILING_RE = /<\s*summary\b[^>]*>[\s\S]*$/i;

const PARTIAL_HARNESS_TRAILING_RE =
  /(?:^|\r?\n)\s*(?:(?:\[{1,2}\s*(?:(?:M(?:O(?:V(?:E(?:\s*[:：][^\]\n]*)?)?)?)?)|(?:D(?:E(?:P(?:A(?:R(?:T(?:\s*[:：][^\]\n]*)?)?)?)?)?)?)|(?:C(?:H(?:O(?:I(?:C(?:E(?:S?(?:\s*[:：][^\]\n]*)?)?)?)?)?)?)?)|(?:R(?:I(?:P(?:P(?:L(?:E(?:\s*[:：][^\]\n]*)?)?)?)?)?)?))\s*\]?)|(?:<\s*(?:s(?:u(?:m(?:m(?:a(?:r(?:y(?:\s*>)?)?)?)?)?)?)?)?))$/i;

const VALID_RIPPLE_KINDS = new Set<StorytellerRippleKind>([
  "declined_outing",
  "helped_work",
  "promise",
  "friction",
  "shared_moment",
  "left_scene",
]);

function normalizeNameKey(raw: string | null | undefined): string {
  return String(raw || "")
    .trim()
    .replace(/[\s·・\-—_*'"“”‘’「」『』（）()\[\]【】]+/g, "")
    .toLowerCase();
}

/**
 * Real-time streaming sanitizer: hides all `[[...]]` stage markers AND `<summary>...</summary>`
 * blocks (including partial opening tags at the tail of an in-flight chunk) with zero leaks.
 */
export function stripStageHarnessMarkersForStream(rawText: string): string {
  if (!rawText) return "";
  let text = String(rawText);
  text = text.replace(SUMMARY_BLOCK_RE, "").replace(SUMMARY_OPEN_OR_TRAILING_RE, "");
  text = text
    .replace(MOVE_MARKER_RE, "")
    .replace(DEPART_MARKER_RE, "")
    .replace(CHOICES_MARKER_RE, "")
    .replace(/\[{1,2}\s*CHOICES?\s*[:：][^\n]*/gi, "")
    .replace(RIPPLE_MARKER_RE, "");
  text = stripEraConsequenceMarkersForStream(text);
  text = text.replace(PARTIAL_HARNESS_TRAILING_RE, "");
  text = text.replace(
    /(?:<\s*(?:\/?\s*s(?:u(?:m(?:m(?:a(?:r(?:y)?)?)?)?)?)?)?|\[\[[A-Z_:：|｜\s]{0,18})$/i,
    "",
  );
  return text.replace(/[ \t]+\r?\n/g, "\n").replace(/\n{3,}/g, "\n\n").trimEnd();
}

function parseFieldNoteContent(rawBlock: string) {
  const cleaned = String(rawBlock || "").trim();
  if (!cleaned) return null;
  const pickField = (pattern: RegExp) => {
    const match = cleaned.match(pattern);
    return match ? String(match[1] || "").trim().slice(0, 180) : "";
  };
  const spaceAndCast = pickField(/(?:时空与在场|时空|时间地点)\s*[:：]\s*([^\n]+)/);
  const deedsAndPromises = pickField(/(?:实事与承诺|动作与承诺|本轮实事|实事)\s*[:：]\s*([^\n]+)/);
  const stateAndItems = pickField(/(?:状态与物品|道具与状态|状态)\s*[:：]\s*([^\n]+)/);
  const freezeAndHooks = pickField(/(?:定格与伏笔|结尾定格|伏笔|定格)\s*[:：]\s*([^\n]+)/);

  return {
    rawSummary: cleaned.slice(0, 700),
    spaceAndCast: spaceAndCast || cleaned.split("\n")[0]?.trim().slice(0, 180) || "",
    deedsAndPromises,
    stateAndItems,
    freezeAndHooks,
  };
}

/**
 * Parse a completed Stage Director turn: separates clean visible prose from
 * all stage tool commands (`MOVE`, `DEPART`, `CHOICES`, `RIPPLE`, existing era markers)
 * and the hidden `<summary>` field-note card.
 */
export function parseStageHarnessOutput(
  rawText: string,
  knownActors: ReadonlyArray<{ characterId?: string; id?: string; name: string }>,
  fallbackTarget?: { characterId?: string; characterName?: string } | null,
): ParsedStageHarnessTurn {
  let working = String(rawText || "");

  // Remove draft rows before interpreting any executable stage markers or notes.
  const drafts: string[] = [];
  working = working.replace(CHOICES_MARKER_RE, (_full, body: string) => {
    drafts.push(...body.split(/[|｜]/));
    return "";
  }).replace(/\[{1,2}\s*CHOICES?\s*[:：][^\n]*/gi, "");
  const quickChoices = normalizeAutoOptions(drafts);

  // 1) Extract <summary>...</summary>
  let fieldNote: ParsedStageHarnessTurn["fieldNote"] = null;
  working = working.replace(SUMMARY_BLOCK_RE, (_full, inner: string) => {
    const parsed = parseFieldNoteContent(inner);
    if (parsed) fieldNote = parsed;
    return "";
  });
  const unclosedSummary = working.match(/<\s*summary\b[^>]*>([\s\S]*)$/i);
  if (unclosedSummary) {
    if (!fieldNote) fieldNote = parseFieldNoteContent(unclosedSummary[1]);
    working = working.slice(0, unclosedSummary.index);
  }

  // 2) Extract [[MOVE:地点名|同行人1,同行人2]]
  let moveCommand: StageMoveCommand | null = null;
  working = working.replace(MOVE_MARKER_RE, (full, body: string) => {
    const parts = String(body || "")
      .split(/[|｜]/)
      .map((p) => p.trim())
      .filter(Boolean);
    const destinationName = parts[0] || "";
    if (destinationName && !/^(none|null|无|原地)$/i.test(destinationName)) {
      const companionNames = parts
        .slice(1)
        .flatMap((seg) => seg.split(/[,，、]/))
        .map((s) => s.trim())
        .filter((s) => s && !/^(none|null|无|独自|一人)$/i.test(s));
      moveCommand = {
        destinationName: destinationName.slice(0, 60),
        companionNames,
        raw: full,
      };
    }
    return "";
  });

  // 3) Extract [[DEPART:角色名|地点名|简短原因]]
  const departCommands: StageDepartCommand[] = [];
  working = working.replace(DEPART_MARKER_RE, (_full, body: string) => {
    const parts = String(body || "")
      .split(/[|｜]/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      const characterName = parts[0].slice(0, 32);
      const destinationName = parts[1].slice(0, 60);
      const reason = parts.slice(2).join(" · ").trim().slice(0, 48) || undefined;
      if (characterName && destinationName && !/^(none|null|无|原地)$/i.test(destinationName)) {
        departCommands.push({ characterName, destinationName, reason });
      }
    }
    return "";
  });

  // 4) Extract [[RIPPLE:类型|相关人1,相关人2|事实]]
  const ripples: StageRippleEmission[] = [];
  working = working.replace(RIPPLE_MARKER_RE, (_full, body: string) => {
    const parts = String(body || "")
      .split(/[|｜]/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      let kind: StorytellerRippleKind = "shared_moment";
      let actorPart = "";
      let summaryPart = "";
      const firstLower = parts[0].toLowerCase() as StorytellerRippleKind;
      if (VALID_RIPPLE_KINDS.has(firstLower)) {
        kind = firstLower;
        actorPart = parts.length >= 3 ? parts[1] : "";
        summaryPart = parts.length >= 3 ? parts.slice(2).join("：") : parts[1];
      } else {
        actorPart = parts[0];
        summaryPart = parts.slice(1).join("：");
      }
      const actorNames = actorPart
        .split(/[,，、]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const summary = summaryPart.trim().slice(0, 80);
      if (summary) {
        ripples.push({ kind, actorNames, summary });
      }
    }
    return "";
  });

  // 5) Delegate existing Era consequence markers
  const eraParsed = parseAllEraConsequenceMarkers(working, knownActors, fallbackTarget);
  const visibleText = eraParsed.cleanedText
    .replace(PARTIAL_HARNESS_TRAILING_RE, "")
    .replace(/[ \t]+\r?\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return {
    visibleText,
    followDecisions: eraParsed.followDecisions,
    eraConsequences: eraParsed.eraConsequences,
    moveCommand,
    departCommands,
    quickChoices,
    ripples,
    fieldNote,
  };
}

function matchSceneByName(
  destinationName: string,
  scenes: ReadonlyArray<{ id: string; title: string; isPrivateBedroom?: boolean }>,
) {
  const targetKey = normalizeNameKey(destinationName);
  if (!targetKey) return null;
  const exact = scenes.find(
    (s) => normalizeNameKey(s.title) === targetKey || normalizeNameKey(s.id) === targetKey,
  );
  if (exact) return exact;
  if (targetKey.length >= 2) {
    const fuzzy = scenes.filter((s) => {
      const k = normalizeNameKey(s.title);
      return Boolean(k && (k.includes(targetKey) || targetKey.includes(k)));
    });
    if (fuzzy.length === 1) return fuzzy[0];
  }
  return null;
}

function matchActorByName<T extends { id: string; name: string }>(
  rawName: string,
  knownActors: ReadonlyArray<T>,
): T | null {
  const key = normalizeNameKey(rawName);
  if (!key) return null;
  const exact = knownActors.find((a) => normalizeNameKey(a.name) === key);
  if (exact) return exact;
  if (key.length >= 2) {
    const fuzzy = knownActors.filter((a) => {
      const aKey = normalizeNameKey(a.name);
      return Boolean(aKey && (aKey.endsWith(key) || aKey.includes(key) || key.includes(aKey)));
    });
    if (fuzzy.length === 1) return fuzzy[0];
  }
  return null;
}

/**
 * Validate a model-emitted `[[MOVE:...]]` against the real scene graph.
 */
export function validateStageMoveCommand(params: {
  moveCommand: StageMoveCommand | null;
  currentSceneId: string;
  scenes: ReadonlyArray<{ id: string; title: string; isPrivateBedroom?: boolean }>;
  findRoute: (fromId: string, toId: string) => string[];
  knownActors: ReadonlyArray<{ id: string; name: string; currentSceneId?: string | null }>;
}): StageValidatedMove | null {
  const { moveCommand, currentSceneId, scenes, findRoute, knownActors } = params;
  if (!moveCommand?.destinationName) return null;

  const matchedScene = matchSceneByName(moveCommand.destinationName, scenes);
  if (!matchedScene || matchedScene.id === currentSceneId) return null;

  const route = findRoute(currentSceneId, matchedScene.id);
  if (!Array.isArray(route) || route.length < 2 || route.length > 7) {
    return null;
  }

  const companionIds: string[] = [];
  const companionNames: string[] = [];
  for (const rawName of moveCommand.companionNames) {
    const actor = matchActorByName(rawName, knownActors);
    if (
      actor &&
      (!actor.currentSceneId || actor.currentSceneId === currentSceneId) &&
      !companionIds.includes(actor.id)
    ) {
      companionIds.push(actor.id);
      companionNames.push(actor.name);
    }
  }

  return {
    destinationSceneId: matchedScene.id,
    destinationTitle: matchedScene.title,
    routeSceneIds: route,
    companionIds,
    companionNames,
  };
}

/**
 * Validate model-emitted `[[DEPART:角色名|地点名|原因]]` so normal NPC departures
 * actually move the character on the real map (preventing "said she left, still standing here"
 * or "went to Shrine Path, not actually there").
 */
export function validateStageDepartCommands(params: {
  departCommands: ReadonlyArray<StageDepartCommand>;
  currentSceneId: string;
  scenes: ReadonlyArray<{ id: string; title: string; isPrivateBedroom?: boolean }>;
  findRoute: (fromId: string, toId: string) => string[];
  knownActors: ReadonlyArray<{ id: string; name: string; currentSceneId?: string | null }>;
}): StageValidatedDeparture[] {
  const { departCommands, currentSceneId, scenes, findRoute, knownActors } = params;
  const out: StageValidatedDeparture[] = [];
  const seen = new Set<string>();
  for (const cmd of departCommands) {
    const actor = matchActorByName(cmd.characterName, knownActors);
    if (!actor || seen.has(actor.id)) continue;
    if (actor.currentSceneId && actor.currentSceneId !== currentSceneId) continue;
    const dest = matchSceneByName(cmd.destinationName, scenes);
    if (!dest || dest.id === currentSceneId) continue;
    const route = findRoute(currentSceneId, dest.id);
    if (!Array.isArray(route) || route.length < 2 || route.length > 6) continue;
    seen.add(actor.id);
    out.push({
      characterId: actor.id,
      characterName: actor.name,
      destinationSceneId: dest.id,
      destinationTitle: dest.title,
      reason: cmd.reason,
    });
  }
  return out;
}

/**
 * Format recent high-density <summary> field notes cleanly for injection into <stage>.
 */
export function formatFieldNotesForPrompt(
  fieldNotes: ReadonlyArray<StageFieldNote>,
  limit = 6,
): string {
  const recent = fieldNotes.slice(-limit);
  if (recent.length === 0) return "";
  const blocks = recent.map((note, idx) => {
    const lines = [
      `[${idx + 1}] ${note.clockLabel}｜${note.sceneTitle}｜在场：${note.presentNames.join("、") || "现场人物"}`,
    ];
    if (note.deedsAndPromises) lines.push(`  实事与承诺：${note.deedsAndPromises}`);
    if (note.stateAndItems) lines.push(`  状态与物品：${note.stateAndItems}`);
    if (note.freezeAndHooks) lines.push(`  定格与伏笔：${note.freezeAndHooks}`);
    if (!note.deedsAndPromises && !note.freezeAndHooks && note.rawSummary) {
      lines.push(`  ${note.rawSummary.replace(/\n+/g, " / ").slice(0, 220)}`);
    }
    return lines.join("\n");
  });
  return `【当事人在场的过往片段（按在场人区分见闻，后续以实际对话为准）】：\n${blocks.join("\n")}`;
}

/**
 * Format grounded world-reality facts so characters never hallucinate crowds in an empty room
 * or contradict where other characters actually are right now.
 */
export function formatWorldFactAnchorForPrompt(anchor?: StageWorldFactAnchor | null): string {
  if (!anchor) return "";
  const lines: string[] = [
    "【此刻现场与世界现实（客观事实锚点；角色只按自己的合理见闻说话，不虚构与现实相悖的人群或行踪）】：",
    anchor.presentActorNames.length <= 1
      ? `- 眼下此处只有「${anchor.presentActorNames[0] || "在场者"}」和你，周围并无围观群众或排队路人。`
      : `- 眼下此处只有「${anchor.presentActorNames.join("、")}」和你，周围并无其他围观路人。`,
  ];
  if (anchor.otherKnownLocations.length > 0) {
    const locSummary = anchor.otherKnownLocations
      .slice(0, 6)
      .map((x) => `${x.actorName}此刻在「${x.sceneTitle}」${x.activity ? `（${x.activity}）` : ""}`)
      .join("；");
    lines.push(
      `- 其他人物此刻真实位置（仅作防穿帮校验；若角色没亲眼见过，可直说不知道或只提自己真知道的事，切勿胡猜相反去向）：${locSummary}`,
    );
  }
  if (anchor.recentVisitedEmptyScenes?.length) {
    lines.push(
      `- 「你」刚刚经过的这几处此刻清静无人：${anchor.recentVisitedEmptyScenes.slice(0, 4).join("、")}（别说那边此刻正闹哄哄聚着人）。`,
    );
  }
  if (anchor.recentLocalMovements?.length) {
    lines.push(
      `- 刚才此处发生过的真实进出动向：${anchor.recentLocalMovements.slice(0, 3).join("；")}。`,
    );
  }
  return lines.join("\n");
}

/**
 * Build the concise, positive-framing Stage Director Harness prompt block injected into <stage>.
 */
export function buildStageHarnessPromptBlock(params: {
  mode: "proactive_encounter" | "arrival_continuation" | "player_turn";
  reachablePlaces: StorytellerReachablePlace[];
  recentFieldNotes: StageFieldNote[];
  storytellerPlan?: StorytellerTriggerPlan | null;
  worldFactAnchor?: StageWorldFactAnchor | null;
  arrivalContext?: {
    fromSceneTitle: string;
    routeTitles: string[];
    companionNames: string[];
    newlyMetLocalNames: string[];
  } | null;
  allowMoveTool?: boolean;
  allowQuickChoices?: boolean;
}): string {
  const {
    mode,
    reachablePlaces,
    recentFieldNotes,
    storytellerPlan,
    worldFactAnchor,
    arrivalContext,
    allowMoveTool = true,
    allowQuickChoices = true,
  } = params;

  const sections: string[] = [];

  // 1. Grounded world reality anchor (anti-hallucination & spatial coherence; living-character craft lives once in AI_CONTENT_RULES without duplication)
  const anchorBlock = formatWorldFactAnchorForPrompt(mode === "proactive_encounter" && worldFactAnchor
    ? { ...worldFactAnchor, otherKnownLocations: [], recentVisitedEmptyScenes: [] }
    : worldFactAnchor);
  if (anchorBlock) {
    sections.push(anchorBlock);
  }

  // 3. Mode-specific live situation seed
  if (mode === "proactive_encounter" && storytellerPlan && !storytellerPlan.featuredRumor &&
      (!storytellerPlan.featuredRipple || storytellerPlan.featuredRipple.actorNames?.includes(storytellerPlan.leadActorName))) {
    sections.push(storytellerPlan.directorSeed);
  } else if (mode === "arrival_continuation" && arrivalContext) {
    const walkRoute =
      arrivalContext.routeTitles.length > 2
        ? `（沿途经过：${arrivalContext.routeTitles.slice(1, -1).join(" → ")}）`
        : "";
    const companionsText = arrivalContext.companionNames.length
      ? `同行抵达：${arrivalContext.companionNames.join("、")}`
      : "你独自抵达此处";
    const localsText = arrivalContext.newlyMetLocalNames.length
      ? `此处本来就在场的人物：${arrivalContext.newlyMetLocalNames.join("、")}（此刻一眼可见，请自然带入现场互动，按彼此真实关系反应）。`
      : "此处眼下没有其他熟人在场。";
    sections.push(
      [
        `【刚刚抵达新地点】你从「${arrivalContext.fromSceneTitle}」出发${walkRoute}，已经走到了当前地点。${companionsText}。`,
        `- ${localsText}`,
        "- 用一两句轻松交代刚走到的气息或途中顺口聊完的一点余音，立刻把镜头切进眼下这个现场；留出让「你」随时开口的余地。",
      ].join("\n"),
    );
  }

  // 4. Recent high-density field notes (6 turns to prevent cross-scene clue amnesia!)
  const notesBlock = formatFieldNotesForPrompt(recentFieldNotes, 6);
  if (notesBlock) {
    sections.push(notesBlock);
  }

  // 5. Real reachable map geography — ONLY expose on outings, arrival, or active player turns
  //    (hiding it during local_encounter / ensemble_vignette openings naturally stops the model
  //    from reflexively inventing errands to adjacent rooms!)
  const shouldExposePlaces =
    reachablePlaces.length > 0 &&
    (mode === "player_turn" ||
      mode === "arrival_continuation" ||
      storytellerPlan?.kind === "outing_invite" ||
      storytellerPlan?.kind === "cause_visit");

  if (shouldExposePlaces) {
    const placeLines = reachablePlaces.slice(0, 6).map((p) => {
      const dist = p.hops === 1 ? "相邻" : `${p.hops}步可达`;
      const brief = p.brief ? `（${p.brief.slice(0, 26)}）` : "";
      return `  · ${p.title}［${dist}］${brief}`;
    });
    sections.push(
      [
        "【真实可达地点（仅在剧情自然谈到去别处、或某人告别前往某地时从中选用真实地名）】：",
        ...placeLines,
      ].join("\n"),
    );
  }

  // 6. Lightweight tail tools + mandatory hidden <summary>
  const toolLines = [
    "【轻量舞台尾标与幕后场记（全部写在所有正文台词之后，程序会自动隐藏，绝不写进台词里）】：",
  ];
  if (allowMoveTool && shouldExposePlaces) {
    toolLines.push(
      "- 一起换场：只有当「你」在这一轮明确答应一起去某地、或提出立刻前往且对方同意动身时，才附一行 `[[MOVE:真实地点名|同行角色1,同行角色2]]`（直接写最终要去的真实目标地点名，不必停在半路门口），正文停在动身那一刻。",
    );
  }
  if (shouldExposePlaces) {
    toolLines.push(
      "- 角色独自去某地：如果某位在场角色在这一轮说完道别、真的动身独自前往列表里的某个真实地点（例如被婉拒同行后自己先去办事），务必附一行 `[[DEPART:角色名|真实地点名|12字内原因]]`，让程序真的把她移动到那里。",
    );
  }
  if (allowQuickChoices) toolLines.push(`- ${AUTO_OPTIONS_MARKER}`);
  toolLines.push(
    "- 因果余波：如果这一轮有人独自去办某事、立下具体约定、或与来访者有了值得记住的共同经历，可附一行 `[[RIPPLE:类型|相关人名|35字以内后续事实]]`（类型：declined_outing / promise / friction / shared_moment / left_scene）。",
  );
  toolLines.push(
    [
      "- 高密度场记（每轮必写，放在最后）：用 `<summary>...</summary>` 客观记下 4 行具体硬事实：",
      "  <summary>",
      "  时空与在场：时间｜地点｜在场人名",
      "  实事与承诺：本轮实际动作、说定的事或明确的拒绝",
      "  状态与物品：情绪变化、同行状态、提及或递出的具体物件",
      "  定格与伏笔：此刻停在哪一瞬间，后面还悬着什么话头或去向",
      "  </summary>",
    ].join("\n"),
  );
  sections.push(toolLines.join("\n"));

  return sections.join("\n\n");
}
