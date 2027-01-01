import type { RoundData } from "../types/game";

const fallbackOptions = [
  { id: "1", iconName: "Eye", label: "观察线索" },
  { id: "2", iconName: "Search", label: "检查细节" },
  { id: "3", iconName: "Footprints", label: "靠近光源" },
  { id: "4", iconName: "DoorOpen", label: "推开门扉" },
];

const validIcons = new Set([
  "DoorOpen",
  "Eye",
  "Footprints",
  "MessageCircle",
  "Search",
  "Shield",
  "Sword",
]);

const freeInputLabels = [
  "自由输入",
  "自由行动",
  "自定义输入",
  "free input",
  "custom input",
  "自定义行动",
  "输入行动",
  "自由选择",
  "自由探索",
];

const defaultWrongFeedback =
  "你试了试这个方向，但画面里的线索似乎指向另一处。";

export function normalizeChoiceGateRound(round: RoundData): RoundData {
  const options = (round.options || [])
    .filter((option) => {
      const label = option.label.trim();
      const lowerLabel = label.toLowerCase();
      return (
        option.iconName !== "PenLine" &&
        !freeInputLabels.some((text) => lowerLabel.includes(text.toLowerCase()))
      );
    })
    .slice(0, 4)
    .map((option, index) => ({
      id: option.id?.trim() || String(index + 1),
      iconName: validIcons.has(option.iconName) ? option.iconName : "Eye",
      label: option.label?.trim().slice(0, 12) || fallbackOptions[index].label,
    }));

  const usedIds = new Set<string>();
  for (const option of options) {
    let id = option.id;
    while (usedIds.has(id)) id = `${id}_${usedIds.size + 1}`;
    option.id = id;
    usedIds.add(id);
  }

  for (let index = options.length; index < 4; index++) {
    const fallback = fallbackOptions[index];
    let id = fallback.id;
    while (usedIds.has(id)) id = `${id}_${usedIds.size + 1}`;
    usedIds.add(id);
    options.push({ ...fallback, id });
  }

  const existingInteraction = round.interaction;
  const optionIds = new Set(options.map((option) => option.id));
  const correctOptionId =
    existingInteraction?.type === "choice_gate" &&
    optionIds.has(existingInteraction.correctOptionId)
      ? existingInteraction.correctOptionId
      : options[0].id;

  const wrongFeedback = { ...(existingInteraction?.wrongFeedback || {}) };
  for (const option of options) {
    if (option.id === correctOptionId) {
      delete wrongFeedback[option.id];
    } else if (
      typeof wrongFeedback[option.id] !== "string" ||
      !wrongFeedback[option.id].trim()
    ) {
      wrongFeedback[option.id] = defaultWrongFeedback;
    }
  }

  return {
    ...round,
    options,
    interaction: {
      type: "choice_gate",
      correctOptionId,
      visualHint:
        existingInteraction?.visualHint?.trim() ||
        `The correct action is hinted by environmental details pointing toward "${options.find((option) => option.id === correctOptionId)?.label}".`,
      wrongFeedback,
    },
  };
}
