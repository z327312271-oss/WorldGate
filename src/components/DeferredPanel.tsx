import { Suspense, useEffect, useState, type ReactNode } from "react";

// Defer the import until first use, then keep local edits, selection and
// exit animations alive for the lifetime of this screen.
export function DeferredPanel({ open, children }: { open: boolean; children: ReactNode }) {
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (open) setOpened(true);
  }, [open]);
  if (!open && !opened) return null;
  return <Suspense fallback={open ? (
    <div role="status" className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 text-sm text-white/70">
      正在加载…
    </div>
  ) : null}>{children}</Suspense>;
}
