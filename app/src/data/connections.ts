import type { EdgeType, GraphEdge, GraphNode } from "../types";
import { legalEdgeTypes } from "./ops";

const UNDIRECTED = new Set<EdgeType>(["related_to", "relates_to", "parallels"]);

const peerOf = (edge: GraphEdge, id: string): string | null =>
  edge.from === id ? edge.to : edge.to === id && UNDIRECTED.has(edge.type) ? edge.from : null;

export function connectionTypeLabel(type: EdgeType): string {
  return type[0]?.toUpperCase() + type.slice(1).replaceAll("_", " ");
}

export function availableConnectionTypes(
  nodes: Record<string, GraphNode>,
  edges: Record<string, GraphEdge>,
  from: string,
  to: string,
  editing?: GraphEdge,
): EdgeType[] {
  const source = nodes[from];
  const target = nodes[to];
  if (!source || !target || from === to) return [];
  const used = new Set(
    Object.values(edges)
      .filter((e) => e.id !== editing?.id && peerOf(e, from) === to)
      .map((e) => e.type),
  );
  // Containment ownership lives in parentId/order; changing it is a move, not a relationship edit.
  return legalEdgeTypes(source.type, target.type).filter(
    (t) => !used.has(t) && (!editing || (t === "contains") === (editing.type === "contains")),
  );
}

export function connectionTargets(
  nodes: Record<string, GraphNode>,
  edges: Record<string, GraphEdge>,
  sourceId: string,
): { targetId: string; types: EdgeType[] }[] {
  const source = nodes[sourceId];
  if (!source) return [];
  const used = new Map<string, Set<EdgeType>>();
  for (const e of Object.values(edges)) {
    const tid = peerOf(e, sourceId);
    if (!tid) continue;
    const set = used.get(tid) ?? new Set<EdgeType>();
    used.set(tid, set.add(e.type));
  }
  return Object.values(nodes)
    .filter((n) => n.id !== sourceId)
    .map((n) => ({
      targetId: n.id,
      types: legalEdgeTypes(source.type, n.type).filter((t) => !used.get(n.id)?.has(t)),
    }))
    .filter((c) => c.types.length > 0)
    .sort((a, b) => (nodes[a.targetId]?.title ?? "").localeCompare(nodes[b.targetId]?.title ?? ""));
}
