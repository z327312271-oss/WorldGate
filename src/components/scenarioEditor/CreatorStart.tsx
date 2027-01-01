import React from "react";
import { Check, Map, Mountain, Sparkles, Users } from "lucide-react";

const presets = [
  { regions: 5, people: 10 },
  { regions: 12, people: 24 },
  { regions: 20, people: 40 },
];
const ideas = [
  { label: "幻想乡", Icon: Sparkles, wish: "我想创造东方Project的幻想乡，从博丽神社开始，围绕熟悉的人物和地点还原他们的生活。" },
  { label: "巨构都市", Icon: Mountain, wish: "我想创造一座望不到尽头的巨构都市。居民生活在古老建筑之间，有热闹的城区、被遗忘的通道，以及还没有人到过的地方。" },
];

export function CreatorStart({ wish, wishInput, scaleInputs, regionCount, peopleCount, busy, error, onWish, onScale }: {
  wish: string;
  wishInput: React.ReactNode;
  scaleInputs: React.ReactNode;
  regionCount: string;
  peopleCount: string;
  busy: boolean;
  error?: string;
  onWish: (value: string) => void;
  onScale?: (regions: number, people: number) => void;
}) {
  const count = /^\d+$/.test(regionCount) && Number(regionCount) >= 1 && Number(regionCount) <= 99 ? Number(regionCount) : 0;
  return <div className="mx-auto w-full max-w-4xl px-4 py-5 sm:px-6 sm:py-8" data-testid="creator-start">
    <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr] lg:gap-10">
      <div className="min-w-0">
        <h3 className="mb-3 text-sm text-neutral-200">世界设定</h3>
        {!wish.trim() && <div className="mb-3 flex flex-wrap gap-2" aria-label="世界想法示例">
          {ideas.map(({ label, Icon, wish: example }) => <button type="button" key={label} disabled={busy}
            onClick={() => onWish(example)}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#d6bd82]/25 px-3 text-xs text-[#d6bd82] hover:bg-[#d6bd82]/10 focus-visible:outline-sky-300 disabled:opacity-40">
            <Icon size={14} aria-hidden="true" />{label}
          </button>)}
        </div>}
        {wishInput}
        <div className="mt-5" aria-label="选择世界规模">
          <p className="mb-2 text-sm text-neutral-200">生成规模</p>
          {onScale && <div className="grid grid-cols-3 gap-2">
            {presets.map(preset => {
              const selected = regionCount === String(preset.regions) && peopleCount === String(preset.people);
              return <button key={preset.regions} type="button" aria-pressed={selected} disabled={busy}
                aria-label={`${preset.regions} 个区域，${preset.people} 位人物`}
                onClick={() => onScale(preset.regions, preset.people)}
                className={`min-h-24 min-w-0 rounded-lg border px-2 py-3 text-left transition-colors focus-visible:outline-sky-300 disabled:opacity-40 ${selected ? "border-[#d6bd82]/70 bg-[#d6bd82]/10 text-[#f2efe7]" : "border-white/15 text-neutral-300 hover:border-white/35"}`}>
                <span aria-hidden="true" className="mb-2 flex h-4 items-end gap-0.5">
                  {Array.from({ length: Math.ceil(preset.regions / 4) }, (_, i) => <span key={i}
                    className={`w-2 rounded-sm ${selected ? "bg-[#d6bd82]" : "bg-neutral-500"}`} style={{ height: 5 + ((i * 7 + preset.regions) % 12) }} />)}
                  {selected && <Check size={13} className="ml-auto text-[#d6bd82]" />}
                </span>
                <span className="block text-sm">{preset.regions} 个区域</span>
                <span className="mt-1 block text-[11px] text-neutral-400">{preset.people} 位人物</span>
              </button>;
            })}
          </div>}
          <details open={Boolean(error) || !onScale || undefined} className="mt-2">
            <summary className="w-fit cursor-pointer py-2 text-xs text-neutral-400 focus-visible:outline-sky-300">自定数量</summary>
            {scaleInputs}
          </details>
        </div>
      </div>
      <div className="min-w-0 rounded-xl border border-white/10 bg-[#151a18] p-4 sm:p-5" aria-label="世界规模示意">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-2 text-[#d6bd82]"><Map size={15} aria-hidden="true" />规模示意</span>
          <span className="text-neutral-400">{count ? `${count} 个区域` : "未设置"}</span>
        </div>
        <div aria-hidden="true" className="mx-auto my-5 grid max-w-64 grid-cols-5 gap-1.5" style={{ transform: "perspective(500px) rotateX(24deg) rotateZ(-8deg)" }}>
          {Array.from({ length: Math.max(20, count) }, (_, i) => <span key={i}
            className={`aspect-[1.5] rounded-sm border transition-colors motion-reduce:transition-none ${i < count ? "border-[#d6bd82]/40 bg-[#d6bd82]/20 shadow-[0_3px_0_#292e24]" : "border-white/10 bg-white/[0.02]"}`} />)}
        </div>
        <p className="text-center text-xs text-neutral-500">每格代表一个区域，非实际布局</p>
        <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-xs text-neutral-300" aria-live="polite">
          <span className="inline-flex items-center gap-1.5"><Users size={14} aria-hidden="true" />{peopleCount || "待定"} 位人物</span>
        </div>
      </div>
    </div>
  </div>;
}
