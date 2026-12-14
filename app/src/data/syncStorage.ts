import type { GraphEdge, GraphNode } from "../types";
import { dbDelete, dbGet, dbGetAll, dbPut, metaGet, metaSet } from "./idb";
import type { Revision } from "./boneyard/types";
import type { CloudConflict, CloudRecord } from "./sync-protocol";

const BASELINE_KEY = "cloud-baseline-v2";
const CONFLICT_KEY = "cloud-conflicts-v2";

export interface SyncStorageAdapter {
  getBaseline(): Promise<CloudRecord[]>;
  setBaseline(records: CloudRecord[]): Promise<void>;
  getConflicts(): Promise<CloudConflict[]>;
  setConflicts(conflicts: CloudConflict[]): Promise<void>;
  saveBackup(key: string, data: unknown): Promise<void>;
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

const idbSyncStorage: SyncStorageAdapter = {
  getBaseline: async () => (await metaGet<CloudRecord[]>(BASELINE_KEY)) ?? [],
  setBaseline: (records) => metaSet(BASELINE_KEY, records),
  getConflicts: async () => (await metaGet<CloudConflict[]>(CONFLICT_KEY)) ?? [],
  setConflicts: (conflicts) => metaSet(CONFLICT_KEY, conflicts),
  saveBackup: (key, data) => metaSet(key, data),
  getNodes: () => dbGetAll<GraphNode>("nodes"),
  getEdges: () => dbGetAll<GraphEdge>("edges"),
  getNodeOrEdge: async (kind, id) => (await dbGet<GraphNode | GraphEdge>(kind, id)) ?? null,
  putNodes: (nodes) => dbPut("nodes", nodes),
  putEdges: (edges) => dbPut("edges", edges),
  deleteNodes: (ids) => dbDelete("nodes", ids),
  deleteEdges: (ids) => dbDelete("edges", ids),
  getBoneyardRevisions: () => dbGetAll<Revision>("boneyard"),
  mergeBoneyardRevisions: async (revisions) => {
    await (await import("./boneyard/repository")).mergeRevisions(revisions);
  },
};

export class MemorySyncStorageAdapter implements SyncStorageAdapter {
  private nodes: Map<string, GraphNode>;
  private edges: Map<string, GraphEdge>;
  private baseline: CloudRecord[];
  private conflicts: CloudConflict[];
  private backups = new Map<string, unknown>();
  private revisions: Revision[];

  constructor(initial?: {
    nodes?: GraphNode[];
    edges?: GraphEdge[];
    baseline?: CloudRecord[];
    conflicts?: CloudConflict[];
    revisions?: Revision[];
  }) {
    this.nodes = new Map((initial?.nodes ?? []).map((n) => [n.id, n]));
    this.edges = new Map((initial?.edges ?? []).map((e) => [e.id, e]));
    this.baseline = [...(initial?.baseline ?? [])];
    this.conflicts = [...(initial?.conflicts ?? [])];
    this.revisions = [...(initial?.revisions ?? [])];
  }

  getBaseline = async () => [...this.baseline];
  setBaseline = async (records: CloudRecord[]) => void (this.baseline = [...records]);
  getConflicts = async () => [...this.conflicts];
  setConflicts = async (conflicts: CloudConflict[]) => void (this.conflicts = [...conflicts]);
  saveBackup = async (key: string, data: unknown) => void this.backups.set(key, data);
  getNodes = async () => [...this.nodes.values()];
  getEdges = async () => [...this.edges.values()];
  getNodeOrEdge = async (kind: "nodes" | "edges", id: string) =>
    (kind === "nodes" ? this.nodes.get(id) : this.edges.get(id)) ?? null;
  putNodes = async (nodes: GraphNode[]) => void nodes.forEach((n) => this.nodes.set(n.id, n));
  putEdges = async (edges: GraphEdge[]) => void edges.forEach((e) => this.edges.set(e.id, e));
  deleteNodes = async (ids: string[]) => void ids.forEach((id) => this.nodes.delete(id));
  deleteEdges = async (ids: string[]) => void ids.forEach((id) => this.edges.delete(id));
  getBoneyardRevisions = async () => [...this.revisions];
  mergeBoneyardRevisions = async (revisions: Revision[]) => void this.revisions.push(...revisions);
}

export const getSyncStorage = (): SyncStorageAdapter => idbSyncStorage;
