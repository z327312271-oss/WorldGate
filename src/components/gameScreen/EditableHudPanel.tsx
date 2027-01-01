// Extracted from ../GameScreen.tsx without behavior changes.
import { useEffect, useCallback, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Move } from "lucide-react";
import { HudPanelId, HudPanelLayout, HudResizeHandle, HUD_RESIZE_HANDLES, getHudFrameBounds, clampHudLayout, resizeHudLayout, getHudPointerPosition } from "./hudLayout";

export function EditableHudPanel({
  id,
  label,
  layout,
  editMode,
  frameRef,
  className = "",
  children,
  onChange,
}: {
  id: HudPanelId;
  label: string;
  layout: HudPanelLayout;
  editMode: boolean;
  frameRef: { current: HTMLElement | null };
  className?: string;
  children: ReactNode;
  onChange: (id: HudPanelId, layout: HudPanelLayout) => void;
}) {
  const interactionRef = useRef<{
    pointerId: number;
    mode: "move" | HudResizeHandle;
    startPointer: { x: number; y: number };
    startLayout: HudPanelLayout;
    bounds: { width: number; height: number };
  } | null>(null);
  const [activeMode, setActiveMode] = useState<"move" | HudResizeHandle | null>(null);

  const applyPointerMove = useCallback(
    (pointerId: number, pointer: { clientX: number; clientY: number }) => {
      const interaction = interactionRef.current;
      if (!interaction || interaction.pointerId !== pointerId) return;
      const currentPointer = getHudPointerPosition(pointer, frameRef.current);
      const dx = currentPointer.x - interaction.startPointer.x;
      const dy = currentPointer.y - interaction.startPointer.y;
      const next =
        interaction.mode === "move"
          ? clampHudLayout(
              id,
              {
                ...interaction.startLayout,
                x: interaction.startLayout.x + dx,
                y: interaction.startLayout.y + dy,
              },
              interaction.bounds,
            )
          : resizeHudLayout(
              id,
              interaction.startLayout,
              interaction.mode,
              dx,
              dy,
              interaction.bounds,
            );
      onChange(id, next);
    },
    [frameRef, id, onChange],
  );

  const finishPointerInteraction = useCallback((pointerId: number) => {
    const interaction = interactionRef.current;
    if (!interaction || interaction.pointerId !== pointerId) return;
    interactionRef.current = null;
    setActiveMode(null);
  }, []);

  useEffect(() => {
    if (!activeMode) return;
    const handleWindowPointerMove = (event: globalThis.PointerEvent) => {
      const interaction = interactionRef.current;
      if (!interaction || interaction.pointerId !== event.pointerId) return;
      event.preventDefault();
      applyPointerMove(event.pointerId, event);
    };
    const handleWindowPointerEnd = (event: globalThis.PointerEvent) => {
      finishPointerInteraction(event.pointerId);
    };
    window.addEventListener("pointermove", handleWindowPointerMove, { passive: false });
    window.addEventListener("pointerup", handleWindowPointerEnd);
    window.addEventListener("pointercancel", handleWindowPointerEnd);
    return () => {
      window.removeEventListener("pointermove", handleWindowPointerMove);
      window.removeEventListener("pointerup", handleWindowPointerEnd);
      window.removeEventListener("pointercancel", handleWindowPointerEnd);
    };
  }, [activeMode, applyPointerMove, finishPointerInteraction]);

  const startInteraction = (
    event: PointerEvent<HTMLElement>,
    mode: "move" | HudResizeHandle,
  ) => {
    if (!editMode) return;
    event.preventDefault();
    event.stopPropagation();
    const element = event.currentTarget;
    element.setPointerCapture?.(event.pointerId);
    interactionRef.current = {
      pointerId: event.pointerId,
      mode,
      startPointer: getHudPointerPosition(event, frameRef.current),
      startLayout: layout,
      bounds: getHudFrameBounds(frameRef.current),
    };
    setActiveMode(mode);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!interactionRef.current || interactionRef.current.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    applyPointerMove(event.pointerId, event);
  };

  const finishInteraction = (event: PointerEvent<HTMLDivElement>) => {
    if (!interactionRef.current || interactionRef.current.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    finishPointerInteraction(event.pointerId);
  };

  return (
    <div
      data-testid={`hud-layout-panel-${id}`}
      data-layout-editing={editMode ? "true" : undefined}
      data-layout-active={activeMode || undefined}
      className={`wg-editable-hud-panel wg-editable-hud-panel-${id} ${editMode ? "is-editing" : ""} ${className}`}
      style={{
        left: `${layout.x}px`,
        top: `${layout.y}px`,
        width: `${layout.width}px`,
        height: `${layout.height}px`,
      }}
      onPointerMove={handlePointerMove}
      onPointerUp={finishInteraction}
      onPointerCancel={finishInteraction}
    >
      {editMode && (
        <>
          <button
            type="button"
            data-testid={`hud-layout-drag-${id}`}
            className="wg-hud-layout-drag-handle"
            title={`拖动${label}`}
            onPointerDown={(event) => startInteraction(event, "move")}
          >
            <Move className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
          {HUD_RESIZE_HANDLES.map((handle) => (
            <span
              key={handle}
              role="button"
              tabIndex={-1}
              aria-label={`调整${label}大小`}
              data-testid={`hud-layout-resize-${id}-${handle}`}
              className={`wg-hud-layout-resize-handle wg-hud-layout-resize-${handle}`}
              onPointerDown={(event) => startInteraction(event, handle)}
            />
          ))}
        </>
      )}
      {children}
    </div>
  );
}
