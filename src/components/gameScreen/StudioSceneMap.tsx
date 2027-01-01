import { useLayoutEffect, useRef, type MutableRefObject } from "react";
import * as THREE from "three";
import "./studioSceneMap.css";

export type StudioMapScene = {
  id: string; name: string; regionId: string; neighborIds: string[];
  markerX?: number; markerY?: number;
  /** Drawn scenes can be entered; the pin shows it. */
  imageUrl?: string;
  /** Connector waiting for a neighbor region, e.g. "三途川". */
  waitingFor?: string;
};

// Use authored map pins when available. White models still show the route diagram.
export function StudioSceneMap({ scenes, regionName, center, size, camera, redraw, activeId, select }: {
  scenes: StudioMapScene[]; regionName: string; center: THREE.Vector3; size: number;
  camera: MutableRefObject<THREE.PerspectiveCamera | null>; redraw: MutableRefObject<(() => void) | null>;
  activeId?: string; select: (id: string) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const cols = Math.max(1, Math.ceil(Math.sqrt(scenes.length)));
  const rows = Math.ceil(scenes.length / cols);
  const indices = new Map(scenes.map((s, i) => [s.id, i]));
  const edges = new Map<string, [number, number]>();
  scenes.forEach((s, i) => s.neighborIds.forEach(id => {
    const j = indices.get(id);
    if (j === undefined || j === i) return;
    const a = Math.min(i, j), b = Math.max(i, j);
    edges.set(`${a}:${b}`, [a, b]);
  }));
  useLayoutEffect(() => {
    const layer = root.current!;
    const buttons = [...layer.querySelectorAll('button')];
    const lines = [...layer.querySelectorAll('line')];
    const points = scenes.map((s, i) => {
      const row = Math.floor(i / cols), count = Math.min(cols, scenes.length - row * cols);
      const col = row % 2 ? count - 1 - i % cols : i % cols;
      const x = s.markerX ?? (col + 0.5) / count, y = s.markerY ?? (row + 0.5) / rows;
      return center.clone().add(new THREE.Vector3((x - 0.5) * size, 0.09, (y - 0.5) * size));
    });
    const update = () => {
      if (!camera.current) return;
      const w = layer.clientWidth, h = layer.clientHeight;
      const placed: { x: number; y: number; width: number; height: number }[] = [];
      points.forEach((point, i) => {
        const p = point.clone().project(camera.current!);
        const x = (p.x + 1) * w / 2, y0 = (1 - p.y) * h / 2;
        const width = buttons[i].offsetWidth, height = buttons[i].offsetHeight;
        let y = y0;
        // Displace crowded labels just enough to keep both targets usable.
        for (let step = 1; placed.some(q => Math.abs(x-q.x) < (width+q.width)/2+4 && Math.abs(y-q.y) < (height+q.height)/2+3); step++) {
          y = y0 + (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (height + 4);
        }
        placed.push({ x, y, width, height });
        buttons[i].style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
      });
      lines.forEach(line => {
        const a = placed[Number(line.dataset.a)], b = placed[Number(line.dataset.b)];
        line.setAttribute('x1', String(a.x)); line.setAttribute('y1', String(a.y));
        line.setAttribute('x2', String(b.x)); line.setAttribute('y2', String(b.y));
      });
    };
    redraw.current = update; update();
    return () => { redraw.current = null; };
  }, [scenes, center, size, rows, cols, camera, redraw]);
  return <div ref={root} className="wg-studio-scene-map" role="group" aria-label={`${regionName}的场景路线`}>
    {!scenes.length && <span className="wg-studio-scene-empty">这个区域还没有场景</span>}
    <svg aria-hidden="true">{[...edges].map(([key, [a, b]]) => <line key={key} data-a={a} data-b={b} />)}</svg>
    {scenes.map(s => <button key={s.id} type="button" data-studio-scene={s.id} aria-pressed={s.id === activeId}
      data-state={s.imageUrl ? "drawn" : s.waitingFor ? "waiting" : "text"}
      title={s.imageUrl ? `${s.name} · 已画好，点开可以进入` : s.waitingFor ? `${s.name} · 等${s.waitingFor}画好` : `${s.name} · 只有文字`}
      onClick={event => { if (event.detail === 0) select(s.id); }}>{s.waitingFor && !s.imageUrl ? `⛓ ${s.name}` : s.name}</button>)}
  </div>;
}
