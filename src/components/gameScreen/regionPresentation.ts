// Extracted from ../GameScreen.tsx without behavior changes.
import { Code2, Layers, Sparkles, WandSparkles } from "lucide-react";
import type { SceneImageVariant, SceneSnapshot, MapPortalDirection, VisualGenerationMode, WorldExtensionKind } from "../../types/game";

export type RegionIntentMode = "inspect" | "alter" | "enter" | "dialogue";

export const mapPortalDirectionOptions: Array<{
  direction: MapPortalDirection;
  label: string;
  portalLabel: string;
  visibleFeature: string;
}> = [
  { direction: "down", label: "向下", portalLabel: "向下探索", visibleFeature: "向下延伸的石阶或楼梯" },
  { direction: "up", label: "向上", portalLabel: "向上探索", visibleFeature: "向上延伸的楼梯或升降结构" },
  { direction: "inward", label: "向内", portalLabel: "进入内层", visibleFeature: "通向内部的门、洞口或走廊" },
  { direction: "special", label: "特殊", portalLabel: "穿过特殊通路", visibleFeature: "画面中可见的传送门或特殊通路" },
];

export const regionIntentMeta: Record<
  RegionIntentMode,
  {
    label: string;
    shortLabel: string;
    description: string;
    placeholder: string;
    defaultAction: string;
  }
> = {
  inspect: {
    label: "互动调查",
    shortLabel: "互动",
    description: "创建可互动对象，记录它能被怎么处理。",
    placeholder: "例如：看看留言板上写了什么 / 翻开抽屉",
    defaultAction: "互动",
  },
  alter: {
    label: "改变此处",
    shortLabel: "改变",
    description: "生成局部画面变化，并留下可显示/隐藏的热点。",
    placeholder: "例如：我打开窗户 / 在柱子上贴一张灵符",
    defaultAction: "改变此处",
  },
  enter: {
    label: "前往这里",
    shortLabel: "前往",
    description: "生成新场景和地图连接。",
    placeholder: "例如：我走进这扇门 / 靠近那条小路",
    defaultAction: "前往这里",
  },
  dialogue: {
    label: "互动景物 / 对象",
    shortLabel: "互动",
    description: "和在场角色一起互动眼前物品或机关（精彩瞬间出插图），或点人开聊。",
    placeholder: "例如：凑近仔细看看 / 一起翻看眼前物件 / 和这个人聊聊",
    defaultAction: "互动",
  },
};

export const sceneGenerationModeMeta: Record<
  VisualGenerationMode,
  {
    label: string;
    shortLabel: string;
    description: string;
  }
> = {
  natural_panorama: {
    label: "轻互动",
    shortLabel: "轻",
    description: "生成全景后登记事件、物品和人物互动点。",
  },
  state_package: {
    label: "重互动",
    shortLabel: "重",
    description: "显式创建的人物专属或重互动场景会在交给玩家前完成全状态图、空场景和人物贴片。",
  },
};

export const breachExtensionKindMeta: Record<
  WorldExtensionKind,
  {
    label: string;
    surfaceLabel: string;
    description: string;
    icon: typeof Sparkles;
  }
> = {
  mini_app: {
    label: "小程序",
    surfaceLabel: "可打开功能",
    description: "存档内生成的小工具或可互动应用。",
    icon: Code2,
  },
  panel: {
    label: "面板",
    surfaceLabel: "信息面板",
    description: "把世界里的状态、关系或记录整理成可查看的面板。",
    icon: Layers,
  },
  rule: {
    label: "规则",
    surfaceLabel: "世界规则",
    description: "影响当前存档运行方式的规则或判定。",
    icon: Sparkles,
  },
  visual_override: {
    label: "视觉",
    surfaceLabel: "视觉改造",
    description: "替换物品、机关或线索图，只在当前存档生效。人物立绘请在人物档案里管理。",
    icon: WandSparkles,
  },
};

export function getSceneImageVersionLabel(
  scene: SceneSnapshot,
  image: SceneImageVariant | undefined,
  index: number,
  total: number,
) {
  const customName = image?.versionName?.trim();
  if (customName) return customName;
  const baseTitle = scene.title?.trim() || scene.state?.location?.trim() || "场景";
  return total > 1 ? `${baseTitle} ${index + 1}` : baseTitle;
}
