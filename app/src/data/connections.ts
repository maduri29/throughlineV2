// Connection-candidates derivation (pure, unit-tested): for a selected node,
// which existing nodes can it legally link to, and through which edge types.
// Backs the Inspector's "add connection" picker; the store's connect() remains
// the single mutation path (legality re-checked at commit).
import type { EdgeType, GraphEdge, GraphNode } from "../types";
import { legalEdgeTypes } from "./ops";

// These verbs describe a pair, even though each stored edge keeps its order.
const UNDIRECTED = new Set<EdgeType>(["related_to", "relates_to", "parallels"]);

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
  const used = new Set<EdgeType>();
  for (const edge of Object.values(edges)) {
    if (edge.id === editing?.id) continue;
    if (
      (edge.from === from && edge.to === to) ||
      (edge.from === to && edge.to === from && UNDIRECTED.has(edge.type))
    ) {
      used.add(edge.type);
    }
  }
  return legalEdgeTypes(source.type, target.type).filter(
    (type) =>
      !used.has(type) &&
      // Structural ownership also lives in parentId and order. Changing it
      // is a move, not a relationship edit.
      (!editing || (type === "contains") === (editing.type === "contains")),
  );
}

export type ConnectionCandidate = {
  targetId: string;
  /** Every legal edge type for this pair (non-empty by construction). */
  types: EdgeType[];
};

export function connectionTargets(
  nodes: Record<string, GraphNode>,
  edges: Record<string, GraphEdge>,
  sourceId: string,
): ConnectionCandidate[] {
  const source = nodes[sourceId];
  if (!source) return [];

  // Pre-index existing edge types from sourceId by target in one O(E) pass.
  const existingTypesByTarget = new Map<string, Set<EdgeType>>();
  for (const e of Object.values(edges)) {
    const targetId =
      e.from === sourceId ? e.to : e.to === sourceId && UNDIRECTED.has(e.type) ? e.from : null;
    if (targetId === null) continue;
    let existing = existingTypesByTarget.get(targetId);
    if (!existing) {
      existing = new Set<EdgeType>();
      existingTypesByTarget.set(targetId, existing);
    }
    existing.add(e.type);
  }

  const out: ConnectionCandidate[] = [];
  for (const n of Object.values(nodes)) {
    if (n.id === sourceId) continue;
    const types = legalEdgeTypes(source.type, n.type);
    if (types.length === 0) continue;
    const existing = existingTypesByTarget.get(n.id);
    const remaining = existing ? types.filter((t) => !existing.has(t)) : types;
    if (remaining.length > 0) out.push({ targetId: n.id, types: remaining });
  }
  return out.sort((a, b) => {
    const an = nodes[a.targetId]?.title ?? "";
    const bn = nodes[b.targetId]?.title ?? "";
    return an.localeCompare(bn);
  });
}
