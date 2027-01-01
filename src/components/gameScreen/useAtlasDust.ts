import { useEffect, useRef, type RefObject } from "react";

export function useAtlasDust(canvasRef: RefObject<HTMLCanvasElement | null>, active: boolean, detail: boolean) {
  const pause = useRef<((value: boolean) => void) | null>(null);
  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let rafId: number | null = null;
    let paused = false;
    const dots: Array<{ x: number; y: number; vx: number; vy: number; r: number; a: number }> = [];
    const syncSize = () => {
      const parent = canvas.parentElement;
      const w = parent?.clientWidth || window.innerWidth;
      const h = parent?.clientHeight || window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(w * dpr)), height = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!dots.length) {
        for (let i = 0; i < 34; i++) {
          dots.push({
            x: Math.random() * w,
            y: Math.random() * h,
            vx: (Math.random() - 0.5) * 0.14,
            vy: -0.06 - Math.random() * 0.12,
            r: 0.7 + Math.random() * 1.25,
            a: 0.1 + Math.random() * 0.24,
          });
        }
      }
      return { w, h };
    };
    let size = syncSize();

    const draw = () => {
      ctx.clearRect(0, 0, size.w, size.h);
      for (const d of dots) {
        if (!reduced) {
          d.x += d.vx;
          d.y += d.vy;
          if (d.y < -10) d.y = size.h + 10;
          if (d.x < -10) d.x = size.w + 10;
          if (d.x > size.w + 10) d.x = -10;
        }
        ctx.fillStyle = `rgba(213, 180, 116, ${d.a})`;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!reduced) rafId = requestAnimationFrame(draw);
    };
    const ro = new ResizeObserver(() => {
      if (paused) return;
      size = syncSize();
      if (reduced) draw();
    });
    if (canvas.parentElement) ro.observe(canvas.parentElement);
    pause.current = (next) => {
      if (next === paused) return;
      paused = next;
      if (paused) {
        if (rafId !== null) cancelAnimationFrame(rafId);
        rafId = null;
      } else {
        size = syncSize();
        draw();
      }
    };
    draw();
    return () => {
      pause.current = null;
      ro.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [active, canvasRef]);

  useEffect(() => {
    if (!active) return;
    if (!detail) {
      pause.current?.(false);
      return;
    }
    // Keep drawing through the 300 ms opacity transition in index.css.
    const timer = window.setTimeout(() => pause.current?.(true), 320);
    return () => window.clearTimeout(timer);
  }, [active, detail]);
}
