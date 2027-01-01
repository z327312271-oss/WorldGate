import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Map, X } from "lucide-react";

type CharacterActivityPlaceComposerProps = {
  open: boolean;
  characterName: string;
  mode: "blueprint" | "generate";
  loading?: boolean;
  onClose: () => void;
  onConfirm: (instruction: string) => void | Promise<void>;
};

export function CharacterActivityPlaceComposer({
  open,
  characterName,
  mode,
  loading = false,
  onClose,
  onConfirm,
}: CharacterActivityPlaceComposerProps) {
  const [instruction, setInstruction] = useState("");

  useEffect(() => {
    if (!open) return;
    setInstruction("");
  }, [characterName, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !loading) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [loading, onClose, open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[250] flex items-center justify-center bg-black/74 p-3 backdrop-blur-sm">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="character-activity-place-title"
        className="w-full max-w-lg overflow-hidden rounded-lg border border-border-gold/28 bg-[#0b0d10] shadow-[0_24px_80px_rgba(0,0,0,0.72)]"
        data-testid="character-activity-place-composer"
      >
        <header className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-3">
          <div className="min-w-0">
            <h2 id="character-activity-place-title" className="flex items-center gap-2 text-sm font-semibold text-white/88">
              <Map className="h-4 w-4 text-border-gold" />
              {mode === "blueprint" ? "建立人物专属地点" : "生成人物专属地点"}
            </h2>
            <p className="mt-1 text-[11px] leading-relaxed text-white/40">
              这里会成为“{characterName}”的主要活动地点，并使用只包含该人物的重互动演出。
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={loading} className="p-2 text-white/45 hover:text-white disabled:opacity-35" title="关闭">
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="p-4">
          <label className="grid gap-1 text-[11px] text-white/48">
            你希望这个地点是什么样
            <textarea
              value={instruction}
              onChange={(event) => setInstruction(event.target.value)}
              className="min-h-[120px] resize-y rounded-md border border-white/10 bg-black/35 px-3 py-2 text-[12px] leading-relaxed text-white outline-none placeholder:text-white/25 focus:border-border-gold/45"
              placeholder="例如：她长期工作的旧车站维修间，地方不大，能看到拆开的设备、值夜留下的生活痕迹和通往站台的门。"
              data-testid="character-activity-place-instruction"
              autoFocus
            />
          </label>
          <p className="mt-2 text-[11px] leading-relaxed text-white/32">
            留空也可以，系统会根据人物身份、性格和现有设定设计地点。
          </p>
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-white/10 px-4 py-3">
          <button type="button" onClick={onClose} disabled={loading} className="h-9 px-3 text-[12px] text-white/52 hover:text-white disabled:opacity-35">
            取消
          </button>
          <button
            type="button"
            onClick={() => void onConfirm(instruction.trim())}
            disabled={loading}
            className="inline-flex h-9 items-center gap-2 rounded-md bg-border-gold px-4 text-[12px] font-semibold text-black hover:bg-[#f0d28a] disabled:opacity-40"
            data-testid="character-activity-place-confirm"
          >
            <Map className="h-4 w-4" />
            {loading ? "正在生成..." : mode === "blueprint" ? "加入世界地图" : "开始生成"}
          </button>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
