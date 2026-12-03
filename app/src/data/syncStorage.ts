import type { GraphEdge, GraphNode } from "../types";
import { dbDelete, dbGet, dbGetAll, dbPut, dbTransaction, metaGet, metaSet } from "./idb";
import type { Revision } from "./boneyard/types";
import { recordKey, sameContent, type CloudConflict, type CloudRecord } from "./sync-protocol";

const BASELINE_KEY = "cloud-baseline-v2";
const CONFLICT_KEY = "cloud-conflicts-v2";

type RemoteGraph = {
  records: CloudRecord[];
  sentNodes: GraphNode[];
  sentEdges: GraphEdge[];
};

type AppliedGraph = {
  pulledNodes: GraphNode[];
  pulledEdges: GraphEdge[];
  deleted: boolean;
  conflicts: CloudConflict[];
};

function planPull(
  { records, sentNodes, sentEdges }: RemoteGraph,
  nodes: GraphNode[],
  edges: GraphEdge[],
  baseline: CloudRecord[],
  priorConflicts: CloudConflict[],
) {
  const index = (ns: GraphNode[], es: GraphEdge[]) =>
    new Map<string, GraphNode | GraphEdge>([
      ...ns.map((node) => [`nodes:${node.id}`, node] as const),
      ...es.map((edge) => [`edges:${edge.id}`, edge] as const),
    ]);
  const sent = index(sentNodes, sentEdges);
  const live = index(nodes, edges);
  const nextBaseline = new Map(baseline.map((record) => [recordKey(record), record]));
  const unresolved = new Map(priorConflicts.map((record) => [recordKey(record), record]));
  const changes: CloudRecord[] = [];
  const result: AppliedGraph = { pulledNodes: [], pulledEdges: [], deleted: false, conflicts: [] };

  for (const record of records) {
    const key = recordKey(record);
    if (
      Math.max(nextBaseline.get(key)?.version ?? 0, unresolved.get(key)?.version ?? 0) >
      record.version
    ) {
      continue;
    }
    unresolved.delete(key);
    const before = sent.get(key) ?? null;
    const current = live.get(key) ?? null;
    const localChanged = !sameContent(before, current);
    const matchesCloud = sameContent(current, record.data);
    if (localChanged && !sameContent(before, record.data)) {
      unresolved.set(key, { ...record, local: current });
      continue;
    }
    nextBaseline.set(key, record);
    if (localChanged || matchesCloud) continue;

    changes.push(record);
    if (record.data === null) result.deleted = true;
    else if (record.kind === "nodes") result.pulledNodes.push(record.data as GraphNode);
    else result.pulledEdges.push(record.data as GraphEdge);
  }

  result.conflicts = [...unresolved.values()];
  return { changes, baseline: [...nextBaseline.values()], result };
}

/**
 * Storage seam (Feathers/Ousterhout) decoupling cloud-sync reconciliation
 * from browser IndexedDB primitives.
 */
export interface SyncStorageAdapter {
  getBaseline(): Promise<CloudRecord[]>;
  setBaseline(records: CloudRecord[]): Promise<void>;
  getConflicts(): Promise<CloudConflict[]>;
  setConflicts(conflicts: CloudConflict[]): Promise<void>;
  saveBackup(key: string, data: unknown): Promise<void>;
  applyCloudGraph(graph: RemoteGraph): Promise<AppliedGraph>;
  getNodes(): Promise<GraphNode[]>;
  getEdges(): Promise<GraphEdge[]>;
  getNodeOrEdge(kind: "nodes" | "edges", id: string): Promise<GraphNode | GraphEdge | null>;
  putNodes(nodes: GraphNode[]): Promise<void>;
  putEdges(edges: GraphEdge[]): Promise<void>;
  deleteNodes(ids: string[]): Promise<void>;
  deleteEdges(ids: string[]): Promise<void>;
  getBoneyardRevisions(): Promise<Revision[]>;
  mergeBoneyardRevisions(revisions: Revision[]): Promise<void>;
}

class IdbSyncStorageAdapter implements SyncStorageAdapter {
  async getBaseline(): Promise<CloudRecord[]> {
    return (await metaGet<CloudRecord[]>(BASELINE_KEY)) ?? [];
  }

  async setBaseline(records: CloudRecord[]): Promise<void> {
    await metaSet(BASELINE_KEY, records);
  }

  async getConflicts(): Promise<CloudConflict[]> {
    return (await metaGet<CloudConflict[]>(CONFLICT_KEY)) ?? [];
  }

  async setConflicts(conflicts: CloudConflict[]): Promise<void> {
    await metaSet(CONFLICT_KEY, conflicts);
  }

  async saveBackup(key: string, data: unknown): Promise<void> {
    await metaSet(key, data);
  }

  async applyCloudGraph(graph: RemoteGraph): Promise<AppliedGraph> {
    let result: AppliedGraph | undefined;
    let planningError: unknown;
    try {
      // A readwrite transaction excludes graph writes by this or another tab
      // between the comparison and the puts/deletes.
      await dbTransaction(["nodes", "edges", "meta"], (tx) => {
        const meta = tx.objectStore("meta");
        const nodes = tx.objectStore("nodes").getAll();
        const edges = tx.objectStore("edges").getAll();
        const baseline = meta.get(BASELINE_KEY);
        const conflicts = meta.get(CONFLICT_KEY);
        let remaining = 4;
        const applyOnceReady = () => {
          if (--remaining > 0) return;
          try {
            const plan = planPull(
              graph,
              nodes.result,
              edges.result,
              baseline.result?.value ?? [],
              conflicts.result?.value ?? [],
            );
            for (const record of plan.changes) {
              const store = tx.objectStore(record.kind);
              if (record.data === null) store.delete(record.id);
              else store.put(record.data);
            }
            meta.put({ key: BASELINE_KEY, value: plan.baseline });
            meta.put({ key: CONFLICT_KEY, value: plan.result.conflicts });
            result = plan.result;
          } catch (error) {
            planningError = error;
            tx.abort();
          }
        };
        nodes.onsuccess =
          edges.onsuccess =
          baseline.onsuccess =
          conflicts.onsuccess =
            applyOnceReady;
      });
    } catch (error) {
      throw planningError ?? error;
    }
    if (!result) throw new Error("Cloud changes were not applied.");
    return result;
  }

  async getNodes(): Promise<GraphNode[]> {
    return dbGetAll<GraphNode>("nodes");
  }

  async getEdges(): Promise<GraphEdge[]> {
    return dbGetAll<GraphEdge>("edges");
  }

  async getNodeOrEdge(kind: "nodes" | "edges", id: string): Promise<GraphNode | GraphEdge | null> {
    const res = await dbGet<GraphNode | GraphEdge>(kind, id);
    return res ?? null;
  }

  async putNodes(nodes: GraphNode[]): Promise<void> {
    if (nodes.length > 0) await dbPut("nodes", nodes);
  }

  async putEdges(edges: GraphEdge[]): Promise<void> {
    if (edges.length > 0) await dbPut("edges", edges);
  }

  async deleteNodes(ids: string[]): Promise<void> {
    if (ids.length > 0) await dbDelete("nodes", ids);
  }

  async deleteEdges(ids: string[]): Promise<void> {
    if (ids.length > 0) await dbDelete("edges", ids);
  }

  async getBoneyardRevisions(): Promise<Revision[]> {
    return dbGetAll<Revision>("boneyard");
  }

  async mergeBoneyardRevisions(revisions: Revision[]): Promise<void> {
    const { mergeRevisions } = await import("./boneyard/repository");
    await mergeRevisions(revisions);
  }
}

export class MemorySyncStorageAdapter implements SyncStorageAdapter {
  private nodes = new Map<string, GraphNode>();
  private edges = new Map<string, GraphEdge>();
  private baseline: CloudRecord[] = [];
  private conflicts: CloudConflict[] = [];
  private backups = new Map<string, unknown>();
  private revisions: Revision[] = [];

  constructor(initial?: {
    nodes?: GraphNode[];
    edges?: GraphEdge[];
    baseline?: CloudRecord[];
    conflicts?: CloudConflict[];
    revisions?: Revision[];
  }) {
    if (initial?.nodes) {
      for (const n of initial.nodes) this.nodes.set(n.id, n);
    }
    if (initial?.edges) {
      for (const e of initial.edges) this.edges.set(e.id, e);
    }
    if (initial?.baseline) {
      this.baseline = [...initial.baseline];
    }
    if (initial?.conflicts) {
      this.conflicts = [...initial.conflicts];
    }
    if (initial?.revisions) {
      this.revisions = [...initial.revisions];
    }
  }

  async getBaseline(): Promise<CloudRecord[]> {
    return [...this.baseline];
  }

  async setBaseline(records: CloudRecord[]): Promise<void> {
    this.baseline = [...records];
  }

  async getConflicts(): Promise<CloudConflict[]> {
    return [...this.conflicts];
  }

  async setConflicts(conflicts: CloudConflict[]): Promise<void> {
    this.conflicts = [...conflicts];
  }

  async saveBackup(key: string, data: unknown): Promise<void> {
    this.backups.set(key, data);
  }

  async applyCloudGraph(graph: RemoteGraph): Promise<AppliedGraph> {
    const plan = planPull(
      graph,
      [...this.nodes.values()],
      [...this.edges.values()],
      this.baseline,
      this.conflicts,
    );
    for (const record of plan.changes) {
      if (record.kind === "nodes") {
        if (record.data === null) this.nodes.delete(record.id);
        else this.nodes.set(record.id, record.data as GraphNode);
      } else if (record.data === null) {
        this.edges.delete(record.id);
      } else {
        this.edges.set(record.id, record.data as GraphEdge);
      }
    }
    this.baseline = plan.baseline;
    this.conflicts = plan.result.conflicts;
    return plan.result;
  }

  async getNodes(): Promise<GraphNode[]> {
    return [...this.nodes.values()];
  }

  async getEdges(): Promise<GraphEdge[]> {
    return [...this.edges.values()];
  }

  async getNodeOrEdge(kind: "nodes" | "edges", id: string): Promise<GraphNode | GraphEdge | null> {
    if (kind === "nodes") return this.nodes.get(id) ?? null;
    return this.edges.get(id) ?? null;
  }

  async putNodes(nodes: GraphNode[]): Promise<void> {
    for (const n of nodes) this.nodes.set(n.id, n);
  }

  async putEdges(edges: GraphEdge[]): Promise<void> {
    for (const e of edges) this.edges.set(e.id, e);
  }

  async deleteNodes(ids: string[]): Promise<void> {
    for (const id of ids) this.nodes.delete(id);
  }

  async deleteEdges(ids: string[]): Promise<void> {
    for (const id of ids) this.edges.delete(id);
  }

  async getBoneyardRevisions(): Promise<Revision[]> {
    return [...this.revisions];
  }

  async mergeBoneyardRevisions(revisions: Revision[]): Promise<void> {
    this.revisions.push(...revisions);
  }
}

let activeSyncStorage: SyncStorageAdapter = new IdbSyncStorageAdapter();

export function getSyncStorage(): SyncStorageAdapter {
  return activeSyncStorage;
}
