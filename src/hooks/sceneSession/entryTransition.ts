import type { EntryTransitionPlan } from "../../lib/api";
import type { RegionActionPayload, SceneSnapshot, SpaceTopology, VisualGenerationMode } from "../../types/game";
import { getRegionCenter, inferMapPlacementFromAction } from "./mapCoordinates";

const ENTRY_TRANSITION_PLAN_READY_WAIT_MS = 1500;

export function getEntryTransitionPlanTitle(plan?: EntryTransitionPlan | null) {
  const title = String(plan?.title || plan?.label || "")
    .replace(/^前往\s*/, "")
    .trim()
    .slice(0, 24);
  if (!title || isGenericEntryTitle(title)) {
    return "";
  }
  return title;
}

export function isGenericEntryTitle(title?: string | null) {
  const cleaned = String(title || "")
    .replace(/^前往\s*/, "")
    .trim();
  return !cleaned || /^(新地点|继续深入|前方|里面|入口|未知地点|可进入处|某处|下一地点)$/.test(cleaned);
}

export function normalizeFallbackPlaceName(text: string) {
  const cleaned = text
    .replace(/[“”"']/g, "")
    .replace(/^(我|我们|玩家|主角)?\s*(想要|打算|准备|试着|尝试|选择)?\s*/g, "")
    .replace(/^(走向|走进|进入|前往|去往|去|靠近|沿着|通过|穿过|抵达|来到)\s*/g, "")
    .replace(/[，。,.!?！？；;：:、]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/(继续|看看|探索|查看|观察|走一走|走过去)$/g, "")
    .trim();
  const candidates = [
    cleaned.match(/(?:尽头|深处|背后|里面|前方|旁边|附近|上方|下方|后面|对面)(?:是不是)?(?:有|藏着|通向|出现|露出)?(?:一座|一个|一间|一处|一道|一片|几座|几块|几根)?([^，。,.!?！？；;：:\s]{2,14})/)?.[1],
    cleaned.match(/(?:有|藏着|通向|出现|露出)(?:一座|一个|一间|一处|一道|一片|几座|几块|几根)?([^，。,.!?！？；;：:\s]{2,14})/)?.[1],
    cleaned.match(/(?:被|由)[^，。,.!?！？；;：:\s]{1,12}(?:遮住|盖住|封住|挡住)的([^，。,.!?！？；;：:\s]{2,14})/)?.[1],
  ]
    .map((value) => String(value || "").replace(/^(无人看守的|破旧的)/, "").trim())
    .filter(Boolean);
  const best = candidates.find((value) => !/^(是不是|哪里|什么|如何|怎么|可以|是否)/.test(value));
  return (best || cleaned.replace(/\s+/g, "")).slice(0, 14);
}

export function createFallbackEntryTransitionPlan({
  scene,
  sourceScene,
  regionAction,
}: {
  scene: SceneSnapshot;
  sourceScene?: SceneSnapshot | null;
  regionAction?: RegionActionPayload;
}): EntryTransitionPlan | null {
  if (!regionAction) return null;
  const actionName = normalizeFallbackPlaceName(regionAction.actionText || "");
  const regionContext = describeFastEntryRegion(regionAction);
  const sourceTitle = sourceScene?.title || scene.parentSceneId || "当前位置";
  const fallbackTitle =
    actionName.slice(0, 14) ||
    `${regionContext.directionLabel}通路`.replace(/\s+/g, "").slice(0, 14) ||
    "临近空间";
  if (isGenericEntryTitle(fallbackTitle)) return null;
  return {
    title: fallbackTitle,
    label: `前往 ${fallbackTitle}`,
    actionText: regionAction.actionText,
    recognizedTarget: actionName || `${regionContext.directionLabel}的框选区域`,
    targetDescription: `从“${sourceTitle}”的${regionContext.directionLabel}方向进入的地点。`,
    spaceTopology:
      scene.explorationPlan?.spaceTopology ||
      inferSpaceTopology({
        actionText: regionAction.actionText,
        sourceScene,
        regionAction,
        entrySceneMode: scene.explorationPlan?.visualGenerationMode,
      }),
    mapPlacement: inferMapPlacementFromAction(regionAction),
    reason: "轻量命名模型不可用时的本地兜底命名。",
    confidence: 0.35,
  };
}

export function applyEntryTransitionPlanToScene(
  scene: SceneSnapshot,
  plan: EntryTransitionPlan,
): SceneSnapshot {
  const title = getEntryTransitionPlanTitle(plan);
  if (!title) return scene;
  const targetDescription = String(plan.targetDescription || "").trim();
  const recognizedTarget = String(plan.recognizedTarget || plan.label || title).trim();
  const existingObjects = scene.objects || [];
  const nextLocationDesignBrief = scene.explorationPlan?.locationDesignBrief || "";
  const entryPlanObject = {
    id: "entry_transition_plan",
    name: title,
    description: targetDescription || recognizedTarget || `通往“${title}”的入口。`,
    state: {
      lightweightEntryPlan: true,
      recognizedTarget,
      reason: plan.reason || "",
      confidence: plan.confidence,
      spaceTopology: plan.spaceTopology || scene.explorationPlan?.spaceTopology || "unknown",
      mapPlacement: plan.mapPlacement || null,
    },
  };
  return {
    ...scene,
    title,
    state: {
      ...(scene.state || {}),
      location: title,
    },
    explorationPlan: scene.explorationPlan
      ? {
          ...scene.explorationPlan,
          spaceTopology: plan.spaceTopology || scene.explorationPlan.spaceTopology,
          mapPlacement: plan.mapPlacement || scene.explorationPlan.mapPlacement,
          locationDesignBrief: nextLocationDesignBrief,
        }
      : scene.explorationPlan,
    objects: [
      ...existingObjects.filter((object) => object.id !== entryPlanObject.id),
      entryPlanObject,
    ],
  };
}

export async function waitForEntryTransitionPlan(
  promise: Promise<EntryTransitionPlan | null>,
  timeoutMs = ENTRY_TRANSITION_PLAN_READY_WAIT_MS,
) {
  let timeoutId: number | undefined;
  const timeout = new Promise<{ plan: null; timedOut: true }>((resolve) => {
    timeoutId = window.setTimeout(() => resolve({ plan: null, timedOut: true }), timeoutMs);
  });
  return Promise.race([
    promise.then((plan) => ({ plan, timedOut: false as const })),
    timeout,
  ]).finally(() => {
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId);
    }
  });
}

export function inferSpaceTopology({
  actionText,
  sourceScene,
  regionAction,
  entrySceneMode,
}: {
  actionText: string;
  sourceScene?: SceneSnapshot | null;
  regionAction?: RegionActionPayload | null;
  entrySceneMode?: VisualGenerationMode;
}): SpaceTopology {
  const action = String(actionText || regionAction?.actionText || "").toLowerCase();
  const fullText = [
    action,
    regionAction ? describeFastEntryRegion(regionAction).directionLabel : "",
    sourceScene?.title,
    sourceScene?.subtitle,
    sourceScene?.locationKey,
    sourceScene?.narrativeText,
    sourceScene?.imagePrompt,
  ]
    .filter(Boolean)
    .join("\n")
    .toLowerCase();
  const enclosedPattern =
    /房间|房门|门内|室内|屋内|屋子|卧室|客厅|办公室|商店|店铺|小店|舱室|船舱|车厢|牢房|密室|储藏|仓库|库房|柜|room|chamber|shop|store|cabin|cell|office|interior|closet|warehouse/;
  const passagePattern =
    /走廊|过道|通道|甬道|长廊|楼梯|台阶|阶梯|坡道|电梯|梯井|桥|隧道|管道|门廊|corridor|hallway|passage|tunnel|stairs|stairwell|elevator|bridge|duct|shaft/;
  const hubPattern =
    /广场|枢纽|交叉|岔路|大厅|门厅|中庭|站台|车站|码头|集散|plaza|square|intersection|crossroad|junction|hub|station|terminal|lobby|atrium/;
  const openPattern =
    /室外|户外|街|道路|街区|庭院|院子|平台|露台|屋顶|荒野|森林|河岸|外环|open|outdoor|street|road|courtyard|platform|terrace|rooftop|field|exterior/;

  if (enclosedPattern.test(action)) return "enclosed";
  if (passagePattern.test(action)) return "passage";
  if (hubPattern.test(action)) return "hub";
  if (openPattern.test(action)) return "open_area";
  if (passagePattern.test(fullText)) return "passage";
  if (hubPattern.test(fullText)) return "hub";
  if (openPattern.test(fullText)) return "open_area";
  if (enclosedPattern.test(fullText)) return "enclosed";
  return "unknown";
}

export function describeFastEntryRegion(regionAction: RegionActionPayload) {
  const center = getRegionCenter(regionAction.selection);
  const horizontal =
    center.x < 0.38 ? "左侧" : center.x > 0.62 ? "右侧" : "正前方";
  const vertical =
    center.y < 0.34 ? "偏上" : center.y > 0.66 ? "偏下" : "";
  const directionLabel = `${horizontal}${vertical}`;
  const keySuffix = [
    directionLabel,
    Math.round(center.x * 100),
    Math.round(center.y * 100),
    Math.round((center.width || 0) * 100),
    Math.round((center.height || 0) * 100),
  ]
    .join("_")
    .replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const yawText =
    regionAction.worldPosition && Number.isFinite(regionAction.worldPosition.yaw)
      ? ` panorama yaw ${(regionAction.worldPosition.yaw * 180 / Math.PI).toFixed(1)} degrees`
      : "";
  const pitchText =
    regionAction.worldPosition && Number.isFinite(regionAction.worldPosition.pitch)
      ? `, pitch ${(regionAction.worldPosition.pitch * 180 / Math.PI).toFixed(1)} degrees`
      : "";
  const promptLine = [
    `Selected region: ${directionLabel} of the current viewport.`,
    `Normalized viewport center ${center.x.toFixed(2)}, ${center.y.toFixed(2)}; size ${(center.width || 0).toFixed(2)} x ${(center.height || 0).toFixed(2)}.`,
    yawText ? `World direction:${yawText}${pitchText}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return {
    directionLabel,
    keySuffix,
    promptLine,
  };
}
