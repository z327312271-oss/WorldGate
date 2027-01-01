import type { CSSProperties } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Compass,
  type LucideIcon,
} from "lucide-react";
import type {
  DialogueBubbleSettings,
  DialogueBubbleSide,
  SceneHotspot,
} from "../../types/game";

export type FixedDialogueBubbleSide = Exclude<DialogueBubbleSide, "auto">;

export const dialogueBubbleSideOptions = [
  { value: "auto", label: "自动", title: "自动位置", Icon: Compass },
  { value: "top", label: "上", title: "尖角向上", Icon: ArrowUp },
  { value: "right", label: "右", title: "尖角向右", Icon: ArrowRight },
  { value: "bottom", label: "下", title: "尖角向下", Icon: ArrowDown },
  { value: "left", label: "左", title: "尖角向左", Icon: ArrowLeft },
] satisfies Array<{
  value: DialogueBubbleSide;
  label: string;
  title: string;
  Icon: LucideIcon;
}>;

const dialogueBubbleDefaults: Required<DialogueBubbleSettings> = {
  tailSide: "auto",
  width: 380,
  opacity: 76,
  offsetX: 0,
  offsetY: 0,
};

function clampNumber(value: number | undefined, min: number, max: number, fallback: number) {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue)) return fallback;
  return Math.min(max, Math.max(min, numberValue));
}

function isDialogueBubbleSide(value: unknown): value is DialogueBubbleSide {
  return ["auto", "top", "right", "bottom", "left"].includes(String(value));
}

export function getDialogueBubbleSettings(
  hotspot: SceneHotspot,
): Required<DialogueBubbleSettings> {
  const settings = hotspot.dialogueSettings || {};
  return {
    tailSide: isDialogueBubbleSide(settings.tailSide)
      ? settings.tailSide
      : dialogueBubbleDefaults.tailSide,
    width: Math.round(
      clampNumber(settings.width, 300, 560, dialogueBubbleDefaults.width),
    ),
    opacity: Math.round(
      clampNumber(settings.opacity, 0, 96, dialogueBubbleDefaults.opacity),
    ),
    offsetX: Math.round(
      clampNumber(settings.offsetX, -420, 420, dialogueBubbleDefaults.offsetX),
    ),
    offsetY: Math.round(
      clampNumber(settings.offsetY, -320, 320, dialogueBubbleDefaults.offsetY),
    ),
  };
}

function getAutoDialogueBubbleSide({
  anchorX,
  anchorY,
  width,
  height,
  viewportWidth,
  viewportHeight,
  gap,
  margin,
}: {
  anchorX: number;
  anchorY: number;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
  gap: number;
  margin: number;
}): FixedDialogueBubbleSide {
  const canPlaceLeft = anchorX - width - gap > margin;
  const canPlaceRight = anchorX + width + gap < viewportWidth - margin;
  const canPlaceTop = anchorY - height - gap > margin;
  const canPlaceBottom = anchorY + height + gap < viewportHeight - margin;

  if (anchorX > viewportWidth * 0.55 && canPlaceLeft) return "right";
  if (anchorX < viewportWidth * 0.45 && canPlaceRight) return "left";
  if (anchorY > viewportHeight * 0.52 && canPlaceTop) return "bottom";
  if (canPlaceBottom) return "top";
  if (canPlaceTop) return "bottom";
  return anchorX > viewportWidth / 2 ? "right" : "left";
}

export function getDialogueBubblePlacement({
  preferredSide,
  anchorX,
  anchorY,
  width,
  height,
  viewportWidth,
  viewportHeight,
}: {
  preferredSide: DialogueBubbleSide;
  anchorX: number;
  anchorY: number;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
}) {
  const gap = 22;
  const margin = 12;
  const tailSide =
    preferredSide === "auto"
      ? getAutoDialogueBubbleSide({
          anchorX,
          anchorY,
          width,
          height,
          viewportWidth,
          viewportHeight,
          gap,
          margin,
        })
      : preferredSide;

  const clampX = (value: number) =>
    Math.min(viewportWidth - width - margin, Math.max(margin, value));
  const clampY = (value: number) =>
    Math.min(viewportHeight - height - margin, Math.max(margin, value));

  let left = clampX(anchorX - width / 2);
  let top = clampY(anchorY + gap);
  if (tailSide === "top") {
    left = clampX(anchorX - width / 2);
    top = clampY(anchorY + gap);
  } else if (tailSide === "bottom") {
    left = clampX(anchorX - width / 2);
    top = clampY(anchorY - height - gap);
  } else if (tailSide === "left") {
    left = clampX(anchorX + gap);
    top = clampY(anchorY - height * 0.42);
  } else if (tailSide === "right") {
    left = clampX(anchorX - width - gap);
    top = clampY(anchorY - height * 0.42);
  }

  return {
    left,
    top,
    tailX: Math.min(width - 22, Math.max(22, anchorX - left)),
    tailY: Math.min(height - 30, Math.max(30, anchorY - top)),
    tailSide,
  };
}

export function getDialogueTailClipPath(side: FixedDialogueBubbleSide) {
  if (side === "right") return "polygon(0 0, 100% 50%, 0 100%)";
  if (side === "left") return "polygon(100% 0, 0 50%, 100% 100%)";
  if (side === "top") return "polygon(0 100%, 50% 0, 100% 100%)";
  return "polygon(0 0, 50% 100%, 100% 0)";
}

export function getDialogueTailWrapperClass(side: FixedDialogueBubbleSide) {
  if (side === "right") return "right-[-13px] h-[18px] w-[14px] -translate-y-1/2";
  if (side === "left") return "left-[-13px] h-[18px] w-[14px] -translate-y-1/2";
  if (side === "top") return "top-[-13px] h-[14px] w-[18px] -translate-x-1/2";
  return "bottom-[-13px] h-[14px] w-[18px] -translate-x-1/2";
}

export function getDialogueTailInnerStyle(side: FixedDialogueBubbleSide): CSSProperties {
  if (side === "right") return { left: 0, top: 2, width: 11, height: 14 };
  if (side === "left") return { right: 0, top: 2, width: 11, height: 14 };
  if (side === "top") return { left: 2, bottom: 0, width: 14, height: 11 };
  return { left: 2, top: 0, width: 14, height: 11 };
}
