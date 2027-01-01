import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export function CreatorToolDialog({ title, onClose, children }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return createPortal(
    <dialog ref={ref} aria-label={title}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
      className="m-auto max-h-[85dvh] w-[min(640px,calc(100%-24px))] overflow-hidden rounded-lg border border-white/15 bg-[#151619] p-0 text-white shadow-2xl backdrop:bg-black/60">
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-white/10 px-4">
          <h3 className="text-sm font-semibold">{title}</h3>
          <button type="button" onClick={onClose} aria-label={`关闭${title}`} title={`关闭${title}`}
            className="flex h-8 w-8 items-center justify-center rounded text-white/55 hover:bg-white/10 hover:text-white">
            <X size={16} />
          </button>
        </header>
        <div className="min-h-0 overflow-y-auto p-4">{children}</div>
      </div>
    </dialog>,
    document.body,
  );
}
