import type { DialogueTimeTransitionDeparture } from "../types/game";

export function formatDepartureNotice({ characterName, destinationName, arrived }:
  Pick<DialogueTimeTransitionDeparture, "characterName" | "destinationName" | "arrived">) {
  if (!destinationName) return `${characterName}离开了。`;
  return `${characterName}离开了，${arrived ? "已到达" : "正在前往"}「${destinationName}」。`;
}
