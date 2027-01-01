export function AutoOptionsToggle({ enabled, onChange }: {
  enabled: boolean;
  onChange: (enabled: boolean) => void;
}) {
  return (
    <button type="button" role="switch" aria-checked={enabled}
      title="每轮结束显示四条可编辑的回复，点选不会发送"
      onClick={(event) => { event.stopPropagation(); onChange(!enabled); }}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded px-1.5 py-0.5 text-[11.5px] transition hover:bg-white/[0.05] ${enabled ? "text-[#e4c37b]" : "text-[#d8d0c2]/65"}`}
    >
      <span aria-hidden="true" className={`relative h-3 w-5 rounded-full ${enabled ? "bg-[#e1c48e]/40" : "bg-white/15"}`}>
        <span className={`absolute top-0.5 size-2 rounded-full transition-transform ${enabled ? "left-0.5 translate-x-2 bg-[#f1d197]" : "left-0.5 bg-[#d8d0c2]/70"}`} />
      </span>
      自动选项
    </button>
  );
}
