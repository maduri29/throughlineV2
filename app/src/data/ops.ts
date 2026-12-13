import { NODE_TYPES, type EdgeType, type GraphEdge, type GraphNode, type NodeType } from "../types";

export type Op =
  | { t: "addNode"; node: GraphNode }
  | { t: "patchNode"; id: string; patch: Partial<GraphNode>; prev: Partial<GraphNode> }
  | { t: "deleteNodes"; nodes: GraphNode[]; edges: GraphEdge[] }
  | { t: "addEdge"; edge: GraphEdge }
  | { t: "patchEdge"; id: string; patch: Partial<GraphEdge>; prev: Partial<GraphEdge> }
  | { t: "deleteEdge"; edge: GraphEdge };

export type HistoryEntry = { at: number; label: string; forward: Op[]; inverse: Op[] };
export type NodeMaps = { nodes: Record<string, GraphNode>; edges: Record<string, GraphEdge> };

export function applyBatch(m: NodeMaps, ops: Op[]): void {
  for (const op of ops) {
    if (op.t === "addNode") m.nodes[op.node.id] = op.node;
    else if (op.t === "patchNode") {
      const cur = m.nodes[op.id];
      if (cur) m.nodes[op.id] = { ...cur, ...op.patch };
    } else if (op.t === "deleteNodes") {
      for (const n of op.nodes) delete m.nodes[n.id];
      for (const e of op.edges) delete m.edges[e.id];
    } else if (op.t === "addEdge") m.edges[op.edge.id] = op.edge;
    else if (op.t === "patchEdge") {
      const cur = m.edges[op.id];
      if (cur) m.edges[op.id] = { ...cur, ...op.patch };
    } else delete m.edges[op.edge.id];
  }
}

export function invertBatch(forward: Op[]): Op[] {
  return [...forward].reverse().flatMap((op): Op[] => {
    if (op.t === "addNode") return [{ t: "deleteNodes", nodes: [op.node], edges: [] }];
    if (op.t === "patchNode")
      return [{ t: "patchNode", id: op.id, patch: op.prev, prev: op.patch }];
    if (op.t === "addEdge") return [{ t: "deleteEdge", edge: op.edge }];
    if (op.t === "patchEdge")
      return [{ t: "patchEdge", id: op.id, patch: op.prev, prev: op.patch }];
    if (op.t === "deleteEdge") return [{ t: "addEdge", edge: op.edge }];
    // Restore deleted nodes and all touching edges (undo data-loss guard).
    return [
      ...op.nodes.map((node): Op => ({ t: "addNode", node })),
      ...op.edges.map((edge): Op => ({ t: "addEdge", edge })),
    ];
  });
}

const ANY = new Set<NodeType>(NODE_TYPES);

export function legalEdgeTypes(a: NodeType, b: NodeType): EdgeType[] {
  if (a === "project" && b === "project") return [];
  const out: EdgeType[] = [];
  if ((a === "project" && (b === "episode" || b === "scene")) || (a === "episode" && b === "scene"))
    out.push("contains");
  if (a === "character" && b === "scene") out.push("appears_in");
  if (a === "scene" && b === "location") out.push("takes_place_at");
  if (a === "character" && b === "character") out.push("relates_to");
  if (a === "scene" && b === "scene") out.push("precedes", "flashback_of", "parallels");
  if ((a === "seed" || a === "scene") && b === "scene") out.push("foreshadows");
  if (a === "scene" && b === "scene") out.push("sets_up");
  if ((a === "character" || a === "scene") && b === "theme") out.push("embodies");
  if (a === "seed" && (b === "project" || b === "scene")) out.push("grew_into");
  if (a !== b && ANY.has(a) && ANY.has(b)) out.push("related_to");
  return out;
}

export const isLegal = (a: NodeType, b: NodeType, t: EdgeType): boolean =>
  legalEdgeTypes(a, b).includes(t);
