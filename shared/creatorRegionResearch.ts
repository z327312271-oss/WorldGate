import type { CreatorResearchStatus } from "../src/lib/creatorResearch";

export type RegionResearchResult = {
  text: string;
  sources: Array<{ title: string; url: string }>;
  usedWebSearch: boolean;
  searchStatus: CreatorResearchStatus;
  searchCalls: Array<{ status: string; action: string; query?: string; url?: string }>;
};

export type RegionResearchCheckpoint = {
  inputKey: string;
  searches: Array<{ query?: string; url?: string; sources: Array<{ title: string; url: string }> }>;
  summaries: string[];
  partialText?: string;
  completedResult?: RegionResearchResult;
  layout?: RegionResearchCheckpoint;
};

export type RegionResearchEvent =
  | { type: "progress"; message: string }
  | { type: "checkpoint"; checkpoint: RegionResearchCheckpoint };
