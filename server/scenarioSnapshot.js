import { assertProjectLibrary } from "../shared/scenarioLibraryFormat.js";

export function parseScenarioSnapshot(text) {
  const library = JSON.parse(text);
  assertProjectLibrary(library);
  const encoder = new TextEncoder();
  return {
    updatedAt: library.updatedAt,
    cards: library.scenarios.map(card => ({
      id: card.id,
      // Each card owns its ArrayBuffer, including small cards. A pooled Buffer
      // could copy unrelated bytes or prevent transfer to the main thread.
      bytes: encoder.encode(JSON.stringify(card)),
    })),
  };
}
