import { useMapRelief, setMapRelief, qualityNames, setDisplayQuality, useDisplayQuality, type DisplayQuality } from "../lib/displayQuality";

export function DisplayQualitySettings() {
  const { choice, tier, persisted, profile } = useDisplayQuality();
  const relief = useMapRelief();
  return <fieldset className="min-w-0 rounded-lg border border-[#f3ede2]/10 bg-[#080a0f]/65 p-3.5" aria-label="画面与性能">
    <div className="text-xs font-medium text-[#f4ece0]/88">画面与性能</div>
    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {(Object.keys(qualityNames) as DisplayQuality[]).map(id => <button type="button" key={id}
        aria-pressed={choice === id} onClick={() => setDisplayQuality(id)}
        className={`rounded-md border px-2 py-2 text-xs transition-colors ${choice === id
          ? "border-[#e1c48e]/50 bg-[#e1c48e]/15 text-[#fff3d1]"
          : "border-[#f3ede2]/10 text-[#d8d0c2]/80 hover:bg-white/5"}`}>
        {qualityNames[id]}
      </button>)}
    </div>
    <p aria-live="polite" className="mt-2 text-[11px] leading-relaxed text-[#d8d0c2]/75">
      {choice === "auto" ? `当前：${qualityNames[tier]}。持续卡顿时自动降低画质。` : ""}
      动态立绘最高 {profile.fps} 帧/秒。只调整本机显示和缓存，不影响原图或 AI 生图质量。
      {!persisted && "无法保存设置，本次有效。"}
    </p>
    <label className="mt-3 flex cursor-pointer items-center justify-between gap-4 border-t border-[#f3ede2]/10 pt-3">
      <span>
        <span className="block text-xs font-medium text-[#f4ece0]/88">浮雕地图</span>
        <span className="mt-1 block text-[11px] leading-relaxed text-[#d8d0c2]/75">
          关闭后地形变平，减少显卡负担。仍可查看人物和事件、搜索地点和传送。
          {!relief.persisted && "无法保存设置，本次有效。"}
        </span>
      </span>
      <span className="relative inline-flex shrink-0">
        <input type="checkbox" role="switch" aria-label="浮雕地图" className="peer sr-only"
          checked={relief.enabled} onChange={event => setMapRelief(event.target.checked)} />
        <span className="h-5 w-9 rounded-full bg-white/20 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform after:content-[''] peer-checked:bg-border-gold peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-[#e1c48e]" />
      </span>
    </label>
  </fieldset>;
}
