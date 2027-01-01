export type DialogueAnimationRegistration = { scale: number; translateX: number; translateY: number };

export function dialogueAnimationFrame(
  registration: DialogueAnimationRegistration | null,
  sourceSize?: { width: number; height: number },
) {
  const fallback = { width: "100%", height: "100%" };
  if (!registration || !sourceSize || ![registration.scale, sourceSize.width, sourceSize.height]
    .every(value => Number.isFinite(value) && value > 0)) return fallback;
  const width = 512 / (registration.scale * sourceSize.width);
  const height = 512 / (registration.scale * sourceSize.height);
  const left = -registration.translateX / (registration.scale * sourceSize.width);
  const top = -registration.translateY / (registration.scale * sourceSize.height);
  if (![width, height].every(value => Number.isFinite(value) && value >= .01 && value <= 8)
    || ![left, top].every(value => Number.isFinite(value) && Math.abs(value) <= 8)) return fallback;
  return { position: "absolute" as const, width: `${width * 100}%`, height: `${height * 100}%`,
    left: `${left * 100}%`, top: `${top * 100}%` };
}

// 动画只画登记的 512 方框；立绘比方框高（全身像）时，方框以下要由静态图补上，否则脚会消失。
// 返回方框下沿占整张立绘高度的比例；方框已盖到底或数据无效时返回 null。
export function dialogueAnimationCoverageBottom(
  registration: DialogueAnimationRegistration | null | undefined,
  sourceSize?: { width: number; height: number },
) {
  const frame = dialogueAnimationFrame(registration || null, sourceSize);
  if (!("top" in frame)) return null;
  const bottom = (parseFloat(frame.top) + parseFloat(frame.height)) / 100;
  return Number.isFinite(bottom) && bottom > 0 && bottom < 0.995 ? bottom : null;
}
