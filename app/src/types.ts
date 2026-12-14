export const NODE_TYPES = [
  "seed",
  "project",
  "episode",
  "scene",
  "character",
  "location",
  "theme",
  "reference",
] as const;
export type NodeType = (typeof NODE_TYPES)[number];

export const TODS = [
  "Dawn",
  "Day",
  "Dusk",
  "Night",
  "Continuous",
  "Later",
  "Moments Later",
] as const;
export type Tod = (typeof TODS)[number];

export type StoryTime = { storyDay: number | null; tod: Tod | null; eraLabel: string | null };

export const EDGE_TYPES = [
  "contains",
  "appears_in",
  "takes_place_at",
  "relates_to",
  "precedes",
  "flashback_of",
  "parallels",
  "sets_up",
  "foreshadows",
  "embodies",
  "grew_into",
  "related_to",
] as const;
export type EdgeType = (typeof EDGE_TYPES)[number];

export const CHAR_ROLE_SUGGESTIONS = ["Protagonist", "Antagonist", "Supporting", "Minor"] as const;

export type GraphNode = {
  id: string;
  type: NodeType;
  title: string;
  sparkType?: "premise" | "character" | "location" | "scene" | "dialogue" | "twist";
  synopsis?: string;
  turningPoint?: string;
  needsWork?: boolean;
  storyTime?: StoryTime;
  parentId?: string;
  order?: string[];
  pos?: { x: number; y: number } | null;
  fountain?: string;
  intExt?: "INT." | "EXT." | "EST." | "INT./EXT.";
  format?: "movie";
  author?: string;
  contact?: string;
  role?: string;
  backstory?: string;
  age?: string;
  traits?: string;
  motivation?: string;
  conflict?: string;
  appearance?: string;
  posterImage?: string;
  relationships?: string;
  url?: string;
  /** Metadata only; file bytes live in the IndexedDB `files` store so sync stays small. */
  attachments?: Attachment[];
  beats?: Beat[];
  ideaSources?: { id: string; title: string; body: string }[];
};

export type Beat = { id: string; name: string; done: boolean; note?: string; sceneId?: string };

export type Attachment = { id: string; name: string; mime: string; size: number };

export type GraphEdge = { id: string; type: EdgeType; from: string; to: string; label?: string };
