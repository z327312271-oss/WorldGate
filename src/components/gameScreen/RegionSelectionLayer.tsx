import { Lasso, RectangleHorizontal } from "lucide-react";
import { buildObjectInteractionRegionGuide } from "../../lib/objectInteractionEntry";
import type { RegionRect } from "../../lib/regionLasso";

type Tool = "rect" | "lasso";
export function RegionTools({ tool, choose, name, locked }: {
  tool: Tool | null; choose: (next: Tool) => void; name?: string | null; locked: boolean;
}) {
  const guide = tool === null ? "拖动画面转头，选工具后圈选" : tool === "lasso"
    ? (name ? '圈出想和「' + name + '」互动的景物，松手闭合' : '沿轮廓拖动，松手自动闭合')
    : buildObjectInteractionRegionGuide(name).split(' · ')[0];
  return <div className="absolute inset-x-12 top-[72px] z-10 flex justify-center pointer-events-none">
    <div className="wg-region-guide pointer-events-auto flex max-w-full cursor-default items-center gap-1 rounded-full border border-border-gold/45 bg-[#0a0c12]/90 p-1 text-xs text-amber-100 shadow-lg backdrop-blur-md"
      role="group" aria-label="框选方式" onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
      {(["rect", "lasso"] as const).map(value => {
        const Icon = value === "rect" ? RectangleHorizontal : Lasso;
        return <button key={value} type="button" aria-pressed={tool === value} onClick={() => choose(value)}
          className={"flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 transition-colors " +
            (tool === value ? "bg-[#eed298] text-[#231b10]" : "text-white/85 hover:bg-white/10")}>
          <Icon size={16} aria-hidden />{value === "rect" ? "矩形" : "自由套索"}
        </button>;
      })}
      {!locked && <span className="hidden max-w-[42vw] truncate border-l border-white/20 px-3 md:block">{guide}</span>}
    </div>
  </div>;
}

export function LassoPreview({ rect, locked }: { rect: RegionRect; locked: boolean }) {
  const points = rect.outline!;
  const path = 'M' + points.map(p => p.x + ',' + p.y).join('L');
  const start = points[0];
  return <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
    <path d={path + 'Z'} fill="#edbf5b" fillOpacity="0.17" fillRule="evenodd" stroke="#fff0b5" strokeWidth="1.5"
      strokeLinejoin="round" strokeDasharray={locked ? undefined : '5 4'} />
    {!locked && <><path d={path} fill="none" stroke="#ffd780" strokeWidth="2" strokeLinejoin="round" />
      <circle cx={start.x} cy={start.y} r="3" fill="#fff0b5" /></>}
  </svg>;
}
