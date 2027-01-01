import type { CSSProperties } from "react";
import { X } from "lucide-react";

export type HeadpatBurst = {
  id: number;
  characterKey: string;
  characterId?: string;
  characterName: string;
  sx: number;
  dx: number;
};

type StageHeadpatOverlayProps = {
  characterKey?: string;
  characterName: string;
  count: number;
  bursts: ReadonlyArray<HeadpatBurst>;
  side?: "left" | "right";
  topPercent?: number;
  leftPercent?: number;
  disabled?: boolean;
  onClear?: (characterKey: string) => void;
};

/**
 * Scheme C (极简悬墨流光): frameless floating "摸头 +1" feedback and beside-character
 * headpat counter. Renders nothing when count === 0 and no active "+1" bursts exist,
 * and never shakes or distorts the character portrait itself.
 */
export function StageHeadpatOverlay({
  characterKey,
  characterName,
  count,
  bursts,
  side = "right",
  topPercent = 12,
  leftPercent,
  disabled = false,
  onClear,
}: StageHeadpatOverlayProps) {
  if (count <= 0 && bursts.length === 0) return null;

  const anchorStyle: CSSProperties = {
    top: `${topPercent}%`,
    left: `${leftPercent ?? (side === "left" ? 24 : 71)}%`,
  };

  return (
    <div
      className="wg-stage-headpat-anchor"
      data-side={side}
      style={anchorStyle}
      aria-live="polite"
    >
      <div className="wg-stage-headpat-pops" aria-hidden="true">
        {bursts.map((burst) => {
          const sx = side === "left" ? -Math.abs(burst.sx) - 56 : Math.abs(burst.sx);
          const dx = side === "left" ? -Math.abs(burst.dx) : Math.abs(burst.dx);
          return (
            <div
              key={burst.id}
              className="wg-headpat-pop"
              style={
                {
                  "--wg-hp-sx": `${sx.toFixed(1)}px`,
                  "--wg-hp-dx": `${dx.toFixed(1)}px`,
                } as CSSProperties
              }
            >
              摸头 +1
            </div>
          );
        })}
      </div>

      {count > 0 && (
        <div className="wg-stage-headpat-mount" data-side={side}>
          <div
            className="wg-headpat-counter"
            data-side={side}
            data-testid="stage-headpat-counter"
            data-headpat-character={characterName}
            data-headpat-count={count}
            onClick={(event) => event.stopPropagation()}
          >
            <span className="wg-headpat-counter-label">摸头</span>
            <span key={count} className="wg-headpat-counter-num">
              {count}
            </span>
            <span key={`r-${count}`} className="wg-headpat-counter-ripple" aria-hidden="true" />
            {characterKey && onClear && (
              <button
                type="button"
                disabled={disabled}
                aria-label={`清除对${characterName}的摸头记录`}
                title="清除摸头记录"
                onClick={(event) => {
                  event.stopPropagation();
                  onClear(characterKey);
                }}
                className="wg-headpat-counter-clear"
              >
                <X size={11} />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
