import type { CreatorPlanningSession } from "./creatorInterview";

// Creating an empty draft on Home does not require the planning schemas.
export function newCreatorInterview(): CreatorPlanningSession {
  return { version: 2, phase: "wish", wish: "", draft: "", messages: [], plan: "", planEdited: false, quickReplies: [], allowWebSearch: false };
}
