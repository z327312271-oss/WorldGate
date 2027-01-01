import { displayRatio, sampleDisplayFrame, watchQuality } from "../lib/displayQuality";
import { useEffect, useRef } from "react";
import { Viewer, type ClickData } from "@photo-sphere-viewer/core";
import "@photo-sphere-viewer/core/index.css";
import { InlinePanoramaAdapter } from "../lib/InlinePanoramaAdapter";

type SurfaceProps = {
  src: string;
  minFov: number;
  maxFov: number;
  defaultYaw?: number;
  defaultPitch?: number;
  defaultZoomLvl: number;
  onReady: (viewer: Viewer) => void;
  onDispose: (viewer: Viewer) => void;
  onClick: (data: ClickData) => void;
  onPositionChange: (pitch: number, yaw: number) => void;
  onZoomChange: () => void;
};

// One viewer per mounted surface. The parent switches images with setPanorama.
// The installed React wrapper keeps global listeners even after its div is gone.
export function PanoramaSurface(props: SurfaceProps) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    const events = new AbortController();
    const { signal } = events;
    let active: Viewer | undefined;
    // Avoid starting a second file load on the same tick as a StrictMode teardown.
    queueMicrotask(() => {
      if (signal.aborted) return;
      const viewer = active = new Viewer({
        container: host.current!,
        adapter: InlinePanoramaAdapter,
        panorama: props.src,
        size: { height: "100%", width: "100%" },
        navbar: false,
        lang: { twoFingers: "", ctrlZoom: "", loading: "" },
        loadingTxt: "",
        minFov: props.minFov,
        maxFov: props.maxFov,
        defaultYaw: props.defaultYaw ?? 0,
        defaultPitch: props.defaultPitch ?? 0,
        defaultZoomLvl: props.defaultZoomLvl,
        zoomSpeed: 0.36,
        moveSpeed: 0.72,
        moveInertia: 0.92,
        rendererParameters: { preserveDrawingBuffer: false },
        touchmoveTwoFingers: false,
        keyboard: "fullscreen",
      });
      // Use the viewer's public renderer hook. Leave projection, input and CSS size alone.
      viewer.renderer.setCustomRenderer(renderer => {
        const resize = () => {
          renderer.setPixelRatio(displayRatio());
          viewer.needsUpdate();
        };
        resize();
        signal.addEventListener("abort", watchQuality(resize), { once: true });
        return renderer;
      });
      // Observe the next rAF after an actual redraw. An idle viewer or a slow
      // stream of mouse events shouldn't look like a slow graphics card.
      let painted = false;
      viewer.addEventListener("render", () => { painted = true; }, { signal });
      viewer.addEventListener("before-render", ({ timestamp, elapsed }) => {
        if (painted) sampleDisplayFrame(timestamp, elapsed);
        painted = false;
      }, { signal });
      viewer.addEventListener("ready", () => latest.current.onReady(viewer), { signal, once: true });
      viewer.addEventListener("click", event => latest.current.onClick(event.data), { signal });
      viewer.addEventListener("position-updated", ({ position }) => {
        latest.current.onPositionChange(position.pitch, position.yaw);
      }, { signal });
      viewer.addEventListener("zoom-updated", () => latest.current.onZoomChange(), { signal });
    });
    return () => {
      events.abort();
      if (!active) return;
      latest.current.onDispose(active);
      active.destroy();
    };
  }, []);
  return <div ref={host} className="view-container" />;
}
