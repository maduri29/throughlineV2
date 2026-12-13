import type { GraphEdge, GraphNode } from "../types";

export type CloudRecord = {
  kind: "nodes" | "edges";
  id: string;
  data: GraphNode | GraphEdge | null;
  version: number;
};
export type CloudChange = Omit<CloudRecord, "version"> & { baseVersion: number };
export type CloudConflict = CloudRecord & { local: GraphNode | GraphEdge | null };

export const recordKey = (record: Pick<CloudRecord, "kind" | "id">): string =>
  `${record.kind}:${record.id}`;

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, canonical(v)]),
    );
  }
  return value;
}

export const sameContent = (a: unknown, b: unknown): boolean =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

export function changedRecords(
  nodes: GraphNode[],
  edges: GraphEdge[],
  baseline: CloudRecord[],
): CloudChange[] {
  const prior = new Map(baseline.map((r) => [recordKey(r), r]));
  const changes: CloudChange[] = [];
  const check = (kind: "nodes" | "edges", items: (GraphNode | GraphEdge)[]) => {
    for (const data of items) {
      const key = `${kind}:${data.id}`;
      const base = prior.get(key);
      if (!base || !sameContent(base.data, data)) {
        changes.push({ kind, id: data.id, data, baseVersion: base?.version ?? 0 });
      }
      prior.delete(key);
    }
  };
  check("nodes", nodes);
  check("edges", edges);
  for (const r of prior.values()) {
    if (r.data !== null)
      changes.push({ kind: r.kind, id: r.id, data: null, baseVersion: r.version });
  }
  return changes;
}
