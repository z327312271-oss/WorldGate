import type { WorldPortraitStageSettings } from "../../types/game";
import { getPortraitStageHeightScale, normalizePortraitStageSettings } from "./characterPortraits";

// A viewer preference, never a character attribute. Drop unrelated keys (including height).
export type PortraitGroup = Required<Omit<WorldPortraitStageSettings, "heightCm">>;
export const defaultPortraitGroup: PortraitGroup = { scale: 1, offsetX: 0, offsetY: 0 };

export function normalizePortraitGroup(value?: Partial<PortraitGroup>): PortraitGroup {
  const { scale, offsetX, offsetY } = normalizePortraitStageSettings(value);
  return { scale, offsetX, offsetY };
}

// The legacy single portrait / event renderer uses percentages instead of stage pixels.
export function withPortraitGroup(person: Required<WorldPortraitStageSettings>, group: PortraitGroup) {
  return {
    heightCm: person.heightCm,
    scale: person.scale * group.scale,
    offsetX: person.offsetX + group.offsetX,
    offsetY: person.offsetY + group.offsetY,
  };
}

export const PORTRAIT_VISIBLE = 0.68;
export const PORTRAIT_ASPECT = 0.55;

export function layoutPortraitGroup(
  people: readonly Required<WorldPortraitStageSettings>[], group: PortraitGroup,
  baseVisible: number, frameHeight: number,
) {
  // Cap the whole group, not each person: zoom must not make tall and short actors equal.
  const factors = people.map(p => Math.max(0.3, p.scale * getPortraitStageHeightScale(p.heightCm)));
  const reference = Math.min(baseVisible * group.scale, frameHeight * 0.9 / Math.max(0.3, ...factors));
  const figures = people.map((p, index) => {
    const visible = reference * factors[index];
    const figureHeight = visible / PORTRAIT_VISIBLE;
    const top = Math.min(frameHeight * 0.94, visible - p.offsetY * figureHeight / 100);
    return { visible, figureHeight, top };
  });
  // Use one physical distance even for different heights, widths and individual art trims.
  const unit = reference / PORTRAIT_VISIBLE / 100;
  const dx = group.offsetX * unit * PORTRAIT_ASPECT;
  const tops = figures.map(f => f.top);
  const dy = Math.max(Math.max(...tops) - frameHeight * 0.94,
    Math.min(group.offsetY * unit, Math.max(0, Math.min(...tops) - reference * 0.15)));
  return figures.map(({ visible, figureHeight, top }) => ({
    visible, figureHeight, shiftX: dx, shiftY: figureHeight - top + dy,
  }));
}
