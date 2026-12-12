import type { SequenceItem } from "../../data/fountain";
import type { GraphEdge, GraphNode } from "../../types";

export type DraftFilter = "all" | "outline" | "drafted" | "review";

export function draftStatus(scene: GraphNode): Exclude<DraftFilter, "all"> {
  return scene.needsWork ? "review" : scene.fountain?.trim() ? "drafted" : "outline";
}

export function matchesDraft(scene: GraphNode, status: DraftFilter) {
  if (status === "all") return true;
  if (status === "review") return Boolean(scene.needsWork);
  const hasDraft = Boolean(scene.fountain?.trim());
  return status === "drafted" ? hasDraft : !hasDraft;
}

export function timelineLocations(
  nodes: Record<string, GraphNode>,
  edges: Record<string, GraphEdge>,
) {
  const result = new Map<string, string>();
  for (const edge of Object.values(edges)) {
    if (edge.type === "takes_place_at" && !result.has(edge.from)) {
      result.set(edge.from, nodes[edge.to]?.title ?? "");
    }
  }
  return result;
}

/** Within a story day use screenplay order; relative cues like “later” are not clock times. */
export function chronologyBuckets(items: SequenceItem[]) {
  const buckets = new Map<number | null, SequenceItem[]>();
  for (const item of items) {
    const value = item.scene.storyTime?.storyDay;
    const day = typeof value === "number" && Number.isFinite(value) ? value : null;
    const bucket = buckets.get(day);
    if (bucket) bucket.push(item);
    else buckets.set(day, [item]);
  }
  return [...buckets.entries()].sort(([a], [b]) =>
    a === b ? 0 : a === null ? 1 : b === null ? -1 : a - b,
  );
}

export function storyDayLabel(day: number | null | undefined) {
  return day == null ? "Unscheduled" : `Day ${String(day).replace(/^-/, "−")}`;
}

export function sceneCountLabel(count: number) {
  return `${count} ${count === 1 ? "scene" : "scenes"}`;
}
