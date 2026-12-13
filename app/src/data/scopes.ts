import type { GraphEdge, GraphNode } from "../types";

export const CONTAINER_TYPES = new Set(["project", "episode", "scene"]);

const pushToMap = <T>(map: Map<string, T[]>, key: string, value: T): void => {
  void (map.get(key)?.push(value) ?? map.set(key, [value]));
};

/**
 * Scope to a project's parent-chain subtree plus edge-reachable unowned entities.
 * Nodes structurally claimed by another project never leak across boundaries.
 */
export function scopeToProject(
  nodes: Record<string, GraphNode>,
  edges: Record<string, GraphEdge>,
  projectId: string,
): { nodes: Record<string, GraphNode>; edges: Record<string, GraphEdge> } {
  const nodeList = Object.values(nodes);
  const edgeList = Object.values(edges);
  const childrenByParent = new Map<string, string[]>();
  const stack: string[] = [];
  for (const n of nodeList) {
    if (n.parentId) pushToMap(childrenByParent, n.parentId, n.id);
    if (n.type === "project" && n.id !== projectId) stack.push(n.id);
  }

  const claimed = new Set<string>();
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (claimed.has(cur)) continue;
    claimed.add(cur);
    stack.push(...(childrenByParent.get(cur) ?? []));
  }

  const edgesByNode = new Map<string, GraphEdge[]>();
  for (const e of edgeList) {
    pushToMap(edgesByNode, e.from, e);
    pushToMap(edgesByNode, e.to, e);
  }

  const keep = new Set<string>([projectId]);
  const queue = [projectId];
  const enqueue = (id: string) => {
    if (!keep.has(id)) {
      keep.add(id);
      queue.push(id);
    }
  };
  const isFree = (type: string) => !CONTAINER_TYPES.has(type);

  for (let head = 0; head < queue.length; head++) {
    const curId = queue[head]!;
    for (const kid of childrenByParent.get(curId) ?? []) enqueue(kid);
    const kept = nodes[curId];
    if (!kept) continue;
    for (const e of edgesByNode.get(curId) ?? []) {
      const candId = e.from === curId ? e.to : e.from;
      const cand = nodes[candId];
      if (!cand || keep.has(candId) || claimed.has(candId)) continue;
      if (
        (isFree(cand.type) && (kept.type === "scene" || isFree(kept.type))) ||
        (e.type === "flashback_of" &&
          kept.type === "scene" &&
          cand.type === "scene" &&
          !cand.parentId)
      ) {
        enqueue(candId);
      }
    }
  }

  return {
    nodes: Object.fromEntries(nodeList.filter((n) => keep.has(n.id)).map((n) => [n.id, n])),
    edges: Object.fromEntries(
      edgeList.filter((e) => keep.has(e.from) && keep.has(e.to)).map((e) => [e.id, e]),
    ),
  };
}
