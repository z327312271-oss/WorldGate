import type { ScenarioItemDefinition, WorldState } from "../types/game";
import { normalizeWorldState } from "./worldState";

function createInitialWorldStateId(label: string, prefix: string, index: number) {
  const base =
    String(label || prefix)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_\-\u4e00-\u9fa5]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 42) || `${prefix}_${index + 1}`;
  return base.startsWith(`${prefix}_`) ? base : `${prefix}_${base}`;
}

function splitWorldStateLine(line: string) {
  return line
    .split(/[｜|]/)
    .map((part) => part.trim());
}

export function formatPlayerEntryText(playerIdentity: string, mainObjective: string) {
  return [playerIdentity, mainObjective]
    .map((part) => String(part || "").trim())
    .filter(Boolean)
    .join("\n\n");
}

export function parsePlayerEntryText(value: string) {
  const sections = String(value || "")
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean);
  return {
    playerIdentity: sections[0] || "",
    mainObjective: sections.slice(1).join("\n\n"),
  };
}

export function buildInitialWorldState(
  inventoryText: string,
  questsText: string,
  cluesText: string,
  currencyName: string,
  startingMoney: number,
): Partial<WorldState> {
  const now = Date.now();
  const inventory = inventoryText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const [name, type = "common", quantity = "1", description = "", definitionId = ""] = splitWorldStateLine(line);
      if (!name) return null;
      return {
        id: createInitialWorldStateId(name, "item", index),
        name,
        definitionId: definitionId || undefined,
        type,
        quantity: Number(quantity) || 1,
        description,
        updatedAt: now,
      };
    })
    .filter(Boolean);
  const quests = questsText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const [title, progress = "", description = ""] = splitWorldStateLine(line);
      if (!title) return null;
      return {
        id: createInitialWorldStateId(title, "quest", index),
        title,
        status: "active",
        progress,
        description,
        updatedAt: now,
      };
    })
    .filter(Boolean);
  const clues = cluesText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const [title, content = ""] = splitWorldStateLine(line);
      if (!title && !content) return null;
      return {
        id: createInitialWorldStateId(title || content, "clue", index),
        title: title || content.slice(0, 24) || "线索",
        content,
        importance: "normal",
        discoveredAt: now,
      };
    })
    .filter(Boolean);

  return normalizeWorldState({
    money: {
      amount: Math.max(0, Math.min(999_999, Math.floor(Number(startingMoney) || 0))),
      currencyName: currencyName.trim() || "钱",
      updatedAt: now,
    },
    inventory,
    quests,
    clues,
  });
}

export function formatInventoryEditorText(value: Partial<WorldState> | undefined) {
  return normalizeWorldState(value).inventory
    .map((item) =>
      [
        item.name,
        item.type || "common",
        item.quantity || 1,
        item.description || "",
        item.definitionId || "",
      ].join("|"),
    )
    .join("\n");
}

export type InitialInventoryEditorRow = {
  name: string;
  type: string;
  quantity: number;
  description: string;
  definitionId: string;
};

export function parseInitialInventoryEditorRows(value: string): InitialInventoryEditorRow[] {
  return String(value || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, type = "common", quantity = "1", description = "", definitionId = ""] =
        splitWorldStateLine(line);
      return {
        name,
        type,
        quantity: Math.max(1, Math.min(999, Math.round(Number(quantity) || 1))),
        description,
        definitionId,
      };
    })
    .filter((item) => Boolean(item.name));
}

export function formatInitialInventoryEditorRows(rows: InitialInventoryEditorRow[]) {
  return rows
    .map((item) => [
      item.name,
      item.type || "common",
      item.quantity || 1,
      item.description || "",
      item.definitionId || "",
    ].join("|"))
    .join("\n");
}

export function findInitialInventoryEditorRow(
  rows: InitialInventoryEditorRow[],
  definition: ScenarioItemDefinition,
) {
  return rows.find((item) =>
    item.definitionId === definition.id ||
    (!item.definitionId && item.name === definition.name),
  );
}

export function formatQuestsEditorText(value: Partial<WorldState> | undefined) {
  return normalizeWorldState(value).quests
    .map((quest) => [quest.title, quest.progress || "", quest.description || ""].join("|"))
    .join("\n");
}

export function formatCluesEditorText(value: Partial<WorldState> | undefined) {
  return normalizeWorldState(value).clues
    .map((clue) => [clue.title, clue.content].join("|"))
    .join("\n");
}
