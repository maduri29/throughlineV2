import type { SequenceItem } from "../../data/fountain";
import type { GraphEdge, GraphNode } from "../../types";

export type DraftFilter = "all" | "outline" | "drafted" | "review";

export const draftStatus = (scene: GraphNode): Exclude<DraftFilter, "all"> =>
  scene.needsWork ? "review" : scene.fountain?.trim() ? "drafted" : "outline";

export const matchesDraft = (scene: GraphNode, status: DraftFilter) =>
  status === "all"
    ? true
    : status === "review"
      ? Boolean(scene.needsWork)
      : Boolean(scene.fountain?.trim()) === (status === "drafted");

export function timelineLocations(
  nodes: Record<string, GraphNode>,
  edges: Record<string, GraphEdge>,
) {
  const result = new Map<string, string>();
  for (const e of Object.values(edges))
    if (e.type === "takes_place_at" && !result.has(e.from))
      result.set(e.from, nodes[e.to]?.title ?? "");
  return result;
}

export function chronologyBuckets(items: SequenceItem[]) {
  const buckets = new Map<number | null, SequenceItem[]>();
  for (const item of items) {
    const v = item.scene.storyTime?.storyDay;
    const day = typeof v === "number" && Number.isFinite(v) ? v : null;
    const list = buckets.get(day);
    if (list) list.push(item);
    else buckets.set(day, [item]);
  }
  return [...buckets.entries()].sort(([a], [b]) =>
    a === b ? 0 : a === null ? 1 : b === null ? -1 : a - b,
  );
}

export const storyDayLabel = (day: number | null | undefined) =>
  day == null ? "Unscheduled" : `Day ${String(day).replace(/^-/, "−")}`;

export const sceneCountLabel = (count: number) => `${count} ${count === 1 ? "scene" : "scenes"}`;
