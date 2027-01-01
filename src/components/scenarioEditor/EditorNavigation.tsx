import { memo } from "react";
import { BookOpen, ChevronDown, Compass, ImageIcon, LayoutDashboard, Map, MapPinned, SlidersHorizontal, Users } from "lucide-react";

export const creatorSections = [
  {
    id: "guide",
    title: "创作向导",
    description: "世界设定、区域与人物。",
    icon: LayoutDashboard,
    editorSectionIds: [],
  },
  {
    id: "basic",
    title: "基础信息",
    description: "名称、核心概念和世界卡封面。",
    icon: BookOpen,
    editorSectionIds: ["basic"],
  },
  {
    id: "entry",
    title: "玩家与开局",
    description: "玩家身份、目标、第一幕舞台与推荐开局。",
    icon: Compass,
    editorSectionIds: ["entry", "opening-stage", "generated-openings"],
  },
  {
    id: "world",
    title: "世界与地点",
    description: "世界规则和地点设计原则。",
    icon: MapPinned,
    editorSectionIds: ["world", "location-design", "dialogue-style"],
  },
  {
    id: "visual",
    title: "视觉风格",
    description: "整体画风、参考图与图片生成规则。",
    icon: ImageIcon,
    editorSectionIds: ["visual", "image-rules"],
  },
  {
    id: "characters",
    title: "人物",
    description: "人物档案、角色设计与立绘差分。",
    icon: Users,
    editorSectionIds: ["characters"],
  },
  {
    id: "map",
    title: "地图与地点",
    description: "区域结构、地点蓝图和空间连接。",
    icon: Map,
    editorSectionIds: ["map"],
  },
  {
    id: "status",
    title: "状态与演出",
    description: "状态栏、初始物品与世界反馈。",
    icon: SlidersHorizontal,
    editorSectionIds: ["status"],
  },
] as const;

export type CreatorSectionId = (typeof creatorSections)[number]["id"];

type NavigationProps = {
  selectedCreatorSectionId: CreatorSectionId;
  selectCreatorSection: (id: CreatorSectionId) => void;
  hasPlan: boolean;
  hasTitle: boolean;
  hasPrompt: boolean;
  openings: number;
  references: number;
  profiles: number;
  locations: number;
  statusItems: number | null;
};

// A keystroke usually leaves every navigation label unchanged.
export const EditorNavigation = memo(function EditorNavigation({
  selectedCreatorSectionId, selectCreatorSection, hasPlan, hasTitle, hasPrompt,
  openings, references, profiles, locations, statusItems,
}: NavigationProps) {
  const status: Record<CreatorSectionId, string> = {
    guide: hasPlan ? "已有设定" : "待开始",
    basic: hasTitle ? "已填写" : "待填写",
    entry: openings ? `${openings} 个开局` : "待设计",
    world: hasPrompt ? "已填写" : "待填写",
    visual: references ? `${references} 张参考` : "待设置",
    characters: `${profiles} 人`,
    map: `${locations} 地点`,
    status: statusItems === null ? "未启用" : `${statusItems} 项`,
  };
  return (
    <>
      <div className="border-b border-white/10 bg-black/12 p-3 md:hidden">
        <label htmlFor="creator-section" className="sr-only">选择创作分类</label>
        <div className="relative">
          <select
            id="creator-section"
            value={selectedCreatorSectionId}
            onChange={(event) => selectCreatorSection(event.target.value as CreatorSectionId)}
            className="h-11 w-full appearance-none rounded border border-border-gold/24 bg-[#17171b] px-3 pr-10 text-sm font-medium text-white outline-none transition focus:border-border-gold/50"
          >
            {creatorSections.map((section) => (
              <option key={section.id} value={section.id}>{section.title}</option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-border-gold/70" />
        </div>
      </div>

      <nav className="hidden space-y-1 overflow-y-auto border-r border-white/10 bg-black/12 p-3 md:block">
        {creatorSections.map((section) => {
          const Icon = section.icon;
          const active = section.id === selectedCreatorSectionId;
          return (
            <button
              key={section.id}
              type="button"
              onClick={() => selectCreatorSection(section.id)}
              className={`flex w-full items-center gap-3 rounded px-3 py-3 text-left transition ${
                active
                  ? "bg-border-gold/12 text-white ring-1 ring-inset ring-border-gold/28"
                  : "text-white/60 hover:bg-white/5 hover:text-white/88"
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? "text-border-gold" : "text-white/38"}`} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{section.title}</span>
                <span className="mt-0.5 block truncate text-[10px] text-white/32">
                  {status[section.id]}
                </span>
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
});
