import { demoGraph } from "../demo";
import type { EdgeType, GraphEdge, GraphNode, NodeType } from "../types";
import { availableConnectionTypes } from "./connections";
import { buildEnvelope, downloadEnvelope, parseEnvelope } from "./envelope";
import { deleteFile } from "./files";
import { splitSceneChunks } from "./fountain";
import { dbDelete, dbGet, dbGetAll, dbPut, dbTransaction, metaGet, metaSet } from "./idb";
import { projectDeletionIds } from "./library";
import { applyBatch, invertBatch, type HistoryEntry, type NodeMaps, type Op } from "./ops";
import { scopeToProject } from "./scopes";
import {
  cleanStoryTitle,
  planStoryCopy,
  type StoryCopyPlan,
  type StoryCopyResult,
} from "./storyCopies";
import { uuidv7 } from "./uuid";

type SaveStatus = "booting" | "saved" | "saving" | "dirty" | "error";
type HistoryRecord = { entries: HistoryEntry[]; redo: HistoryEntry[] };

export interface GraphEngineState {
  status: SaveStatus;
  projects: GraphNode[];
  projectId: string | null;
  nodes: Record<string, GraphNode>;
  edges: Record<string, GraphEdge>;
  canUndo: boolean;
  canRedo: boolean;
  bootError: string | null;
  seeds: GraphNode[];
  references: GraphNode[];
}

const defaultIdbStorageAdapter = {
  getAllNodes: (): Promise<GraphNode[]> => dbGetAll<GraphNode>("nodes"),
  getAllEdges: (): Promise<GraphEdge[]> => dbGetAll<GraphEdge>("edges"),
  putNodes: (nodes: GraphNode[]): Promise<void> => dbPut("nodes", nodes),
  putEdges: (edges: GraphEdge[]): Promise<void> => dbPut("edges", edges),
  deleteNodes: (ids: string[]): Promise<void> => dbDelete("nodes", ids),
  deleteEdges: (ids: string[]): Promise<void> => dbDelete("edges", ids),
  getHistory: (projectId: string): Promise<HistoryRecord | null> =>
    dbGet<HistoryRecord & { projectId: string }>("history", projectId)
      .then((m) => (m ? { entries: m.entries, redo: m.redo } : null))
      .catch(() => null),
  putHistory: (projectId: string, entries: HistoryEntry[], redo: HistoryEntry[]): Promise<void> =>
    dbPut("history", [{ projectId, entries, redo }]),
  getMeta: async <T>(key: string): Promise<T | null> => ((await metaGet(key)) as T) ?? null,
  setMeta: <T>(key: string, value: T): Promise<void> => metaSet(key, value),
  deleteProjectTransaction: async (nodeIds: string[], edgeIds: string[], projectId: string) => {
    await dbTransaction(["nodes", "edges", "history", "meta"], (tx) => {
      for (const id of nodeIds) tx.objectStore("nodes").delete(id);
      for (const id of edgeIds) tx.objectStore("edges").delete(id);
      tx.objectStore("history").delete(projectId);
      tx.objectStore("meta").put({ key: "lastProjectId", value: null });
    });
  },
  renameProject: async (id: string, title: string): Promise<GraphNode | null> => {
    let updated: GraphNode | null = null;
    await dbTransaction(["nodes"], (tx) => {
      const store = tx.objectStore("nodes");
      store.get(id).onsuccess = (ev) => {
        const cur = (ev.target as IDBRequest<GraphNode | undefined>).result;
        if (cur?.type === "project") store.put((updated = { ...cur, title }));
      };
    });
    return updated;
  },
  putStoryCopy: async ({ nodes, edges, fileCopies }: StoryCopyPlan): Promise<number> => {
    let missing = 0;
    await dbTransaction(
      fileCopies.length ? ["nodes", "edges", "files"] : ["nodes", "edges"],
      (tx) => {
        for (const n of nodes) tx.objectStore("nodes").add(n);
        for (const e of edges) tx.objectStore("edges").add(e);
        if (!fileCopies.length) return;
        const files = tx.objectStore("files");
        for (const { source, destination } of fileCopies) {
          files.get(source).onsuccess = (ev) => {
            const res = (ev.target as IDBRequest<{ id: string; blob: Blob } | undefined>).result;
            if (res?.blob instanceof Blob) files.add({ id: destination, blob: res.blob });
            else missing++;
          };
        }
      },
    );
    return missing;
  },
};

type GraphStorageAdapter = typeof defaultIdbStorageAdapter;

export class MemoryGraphStorageAdapter implements GraphStorageAdapter {
  nodes = new Map<string, GraphNode>();
  edges = new Map<string, GraphEdge>();
  files = new Map<string, Blob>();
  meta = new Map<string, unknown>();
  history = new Map<string, HistoryRecord>();

  getAllNodes = async () => [...this.nodes.values()];
  getAllEdges = async () => [...this.edges.values()];
  putNodes = async (nodes: GraphNode[]) => void nodes.forEach((n) => this.nodes.set(n.id, n));
  putEdges = async (edges: GraphEdge[]) => void edges.forEach((e) => this.edges.set(e.id, e));
  deleteNodes = async (ids: string[]) => void ids.forEach((id) => this.nodes.delete(id));
  deleteEdges = async (ids: string[]) => void ids.forEach((id) => this.edges.delete(id));
  getHistory = async (id: string) => this.history.get(id) ?? null;
  putHistory = async (id: string, entries: HistoryEntry[], redo: HistoryEntry[]) =>
    void this.history.set(id, { entries, redo });
  getMeta = async <T>(key: string) => (this.meta.get(key) as T) ?? null;
  setMeta = async <T>(key: string, value: T) => void this.meta.set(key, value);

  async deleteProjectTransaction(nodeIds: string[], edgeIds: string[], projectId: string) {
    for (const id of nodeIds) this.nodes.delete(id);
    for (const id of edgeIds) this.edges.delete(id);
    this.history.delete(projectId);
    this.meta.set("lastProjectId", null);
  }
  async renameProject(id: string, title: string): Promise<GraphNode | null> {
    const cur = this.nodes.get(id);
    if (cur?.type !== "project") return null;
    const updated = { ...cur, title };
    this.nodes.set(id, updated);
    return updated;
  }
  async putStoryCopy({ nodes, edges, fileCopies }: StoryCopyPlan): Promise<number> {
    if (
      nodes.some(({ id }) => this.nodes.has(id)) ||
      edges.some(({ id }) => this.edges.has(id)) ||
      fileCopies.some(({ destination }) => this.files.has(destination))
    ) {
      throw new Error("A copied record already exists.");
    }
    for (const n of nodes) this.nodes.set(n.id, n);
    for (const e of edges) this.edges.set(e.id, e);
    let missing = 0;
    for (const { source, destination } of fileCopies) {
      const file = this.files.get(source);
      if (file) this.files.set(destination, file);
      else missing++;
    }
    return missing;
  }
}

const HISTORY_CAP = 200;
const FLUSH_MS = 800;
const EMPTY_SCOPED = {
  nodes: {} as Record<string, GraphNode>,
  edges: {} as Record<string, GraphEdge>,
  projectId: null as string | null,
  canUndo: false,
  canRedo: false,
  status: "saved" as SaveStatus,
};
const toRecord = <T extends { id: string }>(items: T[]): Record<string, T> =>
  Object.fromEntries(items.map((item) => [item.id, item]));
const containsEdge = (from: string, to: string): GraphEdge => ({
  id: uuidv7(),
  type: "contains",
  from,
  to,
});
const nodePatch = (cur: GraphNode, patch: Partial<GraphNode>): Op => {
  const prev: Partial<GraphNode> = {};
  for (const k of Object.keys(patch) as (keyof GraphNode)[]) prev[k] = cur[k] as never;
  return { t: "patchNode", id: cur.id, patch, prev };
};
const appendChildOps = (parent: GraphNode, node: GraphNode): Op[] => [
  { t: "addNode", node },
  { t: "addEdge", edge: containsEdge(parent.id, node.id) },
  nodePatch(parent, { order: [...(parent.order ?? []), node.id] }),
];

function collectIds(ops: Op[]) {
  const nodes = new Set<string>();
  const edges = new Set<string>();
  for (const op of ops) {
    if (op.t === "addNode") nodes.add(op.node.id);
    else if (op.t === "patchNode") nodes.add(op.id);
    else if (op.t === "patchEdge") edges.add(op.id);
    else if (op.t === "addEdge" || op.t === "deleteEdge") edges.add(op.edge.id);
    else if (op.t === "deleteNodes") {
      for (const n of op.nodes) nodes.add(n.id);
      for (const e of op.edges) edges.add(e.id);
    } else throw new Error("Unknown graph operation: " + (op satisfies never));
  }
  return { nodes, edges };
}

function stageWrites(
  ids: Set<string>,
  records: Record<string, GraphNode | GraphEdge>,
  dirty: Set<string>,
  dead: Set<string>,
): void {
  for (const id of ids) {
    const live = Boolean(records[id]);
    (live ? dirty : dead).add(id);
    (live ? dead : dirty).delete(id);
  }
}

export class GraphEngine {
  private state: GraphEngineState = {
    ...EMPTY_SCOPED,
    status: "booting",
    projects: [],
    bootError: null,
    seeds: [],
    references: [],
  };
  private listeners = new Set<(state: GraphEngineState) => void>();
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private mutatingShelf = false;
  private dirty = { nodes: new Set<string>(), edges: new Set<string>() };
  private dead = { nodes: new Set<string>(), edges: new Set<string>() };
  private timers: Partial<Record<"flush" | "history", ReturnType<typeof setTimeout>>> = {};

  constructor(private storage: GraphStorageAdapter = defaultIdbStorageAdapter) {}

  public getState = (): GraphEngineState => this.state;
  public isMutatingShelf = (): boolean => this.mutatingShelf;
  public subscribe(listener: (state: GraphEngineState) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private emit(partial: Partial<GraphEngineState>): void {
    this.state = { ...this.state, ...partial };
    for (const listener of this.listeners) listener(this.state);
  }
  private debounce(key: "flush" | "history", ms: number, fn: () => void): void {
    clearTimeout(this.timers[key]);
    this.timers[key] = setTimeout(() => {
      delete this.timers[key];
      fn();
    }, ms);
  }
  private async loadStorage() {
    const [nodesArr, edgesArr] = await Promise.all([
      this.storage.getAllNodes(),
      this.storage.getAllEdges(),
    ]);
    return { nodesArr, edgesArr, allNodes: toRecord(nodesArr), allEdges: toRecord(edgesArr) };
  }
  private async loadHistory(projectId: string): Promise<void> {
    this.undoStack = [];
    this.redoStack = [];
    try {
      const mine = await this.storage.getHistory(projectId);
      if (mine) {
        this.undoStack = mine.entries.slice(-HISTORY_CAP);
        this.redoStack = mine.redo.slice(-HISTORY_CAP);
      }
    } catch {
      /* corrupt history tail is discarded per ADR-0003 */
    }
  }
  private async openProject(
    projectId: string | null,
    allNodes: Record<string, GraphNode>,
    allEdges: Record<string, GraphEdge>,
  ) {
    if (projectId) {
      await this.storage.setMeta("lastProjectId", projectId);
      await this.loadHistory(projectId);
    }
    const scoped = projectId
      ? scopeToProject(allNodes, allEdges, projectId)
      : { nodes: {}, edges: {} };
    return {
      ...scoped,
      projectId,
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      status: "saved" as const,
    };
  }

  public async flush(): Promise<void> {
    const sets = [this.dirty.nodes, this.dirty.edges, this.dead.nodes, this.dead.edges];
    if (this.state.status === "booting" || !sets.some((s) => s.size)) return;
    this.emit({ status: "saving" });
    try {
      const pick = <T>(ids: Set<string>, map: Record<string, T>) =>
        [...ids].map((id) => map[id]).filter((x): x is T => Boolean(x));
      await this.storage.putNodes(pick(this.dirty.nodes, this.state.nodes));
      await this.storage.putEdges(pick(this.dirty.edges, this.state.edges));
      await this.storage.deleteNodes([...this.dead.nodes]);
      await this.storage.deleteEdges([...this.dead.edges]);
      for (const s of sets) s.clear();
      this.emit({ status: "saved" });
    } catch {
      this.emit({ status: "error" });
    }
  }
  public async forceSave(): Promise<void> {
    clearTimeout(this.timers.flush);
    delete this.timers.flush;
    await this.flush();
  }

  private applyChange(ops: Op[]): void {
    const cur = this.state;
    const ids = collectIds(ops);
    const maps: NodeMaps = {
      nodes: ids.nodes.size ? { ...cur.nodes } : cur.nodes,
      edges: ids.edges.size ? { ...cur.edges } : cur.edges,
    };
    applyBatch(maps, ops);
    stageWrites(ids.nodes, maps.nodes, this.dirty.nodes, this.dead.nodes);
    stageWrites(ids.edges, maps.edges, this.dirty.edges, this.dead.edges);
    let projects = cur.projects;
    if (
      [...ids.nodes].some(
        (id) => cur.nodes[id]?.type === "project" || maps.nodes[id]?.type === "project",
      )
    ) {
      const shelf = new Map(projects.map((p) => [p.id, p]));
      for (const id of ids.nodes) {
        const node = maps.nodes[id];
        if (node?.type === "project") shelf.set(id, node);
        else shelf.delete(id);
      }
      projects = [...shelf.values()];
    }
    if (cur.projectId) {
      const pid = cur.projectId;
      this.debounce(
        "history",
        400,
        () => void this.storage.putHistory(pid, [...this.undoStack], [...this.redoStack]),
      );
    }
    this.debounce("flush", FLUSH_MS, () => void this.flush());
    this.emit({
      ...maps,
      projects,
      status: "dirty",
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
    });
  }

  public commit(label: string, forward: Op[]): void {
    this.undoStack.push({ at: Date.now(), label, forward, inverse: invertBatch(forward) });
    if (this.undoStack.length > HISTORY_CAP) this.undoStack.shift();
    this.redoStack = [];
    this.applyChange(forward);
  }

  public async boot(): Promise<void> {
    this.emit({ status: "booting" });
    try {
      const { nodesArr, allNodes, allEdges } = await this.loadStorage();
      const projects = nodesArr.filter((n) => n.type === "project");
      const lastId = await this.storage.getMeta<string>("lastProjectId");
      const project = projects.find((p) => p.id === lastId) ?? projects[0] ?? null;
      this.emit({
        ...(await this.openProject(project?.id ?? null, allNodes, allEdges)),
        projects,
        seeds: nodesArr.filter((n) => n.type === "seed" && !n.parentId),
        references: nodesArr.filter((n) => n.type === "reference"),
      });
    } catch (err) {
      this.emit({ status: "error", bootError: String(err) });
    }
  }

  public async switchProject(id: string): Promise<void> {
    if (this.state.projectId === id) return;
    await this.forceSave();
    try {
      const { allNodes, allEdges } = await this.loadStorage();
      this.emit(await this.openProject(id, allNodes, allEdges));
    } catch {
      this.emit({ status: "error" });
    }
  }

  private async runShelfEdit<T>(
    operation: () => Promise<T>,
    opts?: { busyError?: string; saveError?: string; allowUnsaved?: boolean },
  ): Promise<T> {
    if (this.mutatingShelf)
      throw new Error(opts?.busyError ?? "Another story action is in progress.");
    this.mutatingShelf = true;
    try {
      await this.forceSave();
      if (opts?.allowUnsaved ? this.state.status === "error" : this.state.status !== "saved") {
        throw new Error(
          opts?.saveError ?? "Could not save current edits. Retry saving before changing a story.",
        );
      }
      return await operation();
    } finally {
      this.mutatingShelf = false;
    }
  }

  public async renameProject(id: string, requestedTitle: string): Promise<void> {
    const title = cleanStoryTitle(requestedTitle);
    await this.runShelfEdit(async () => {
      const updated = await this.storage.renameProject(id, title);
      if (!updated) throw new Error("This story is no longer on the shelf.");
      const { projects, projectId, nodes } = this.state;
      this.emit({
        projects: projects.map((p) => (p.id === id ? updated : p)),
        nodes: projectId === id && nodes[id] ? { ...nodes, [id]: { ...nodes[id], title } } : nodes,
      });
    });
  }

  public async duplicateProject(id: string, title: string): Promise<StoryCopyResult> {
    return this.runShelfEdit(async () => {
      const { nodesArr, edgesArr } = await this.loadStorage();
      const plan = planStoryCopy(nodesArr, edgesArr, id, title);
      const missingFiles = await this.storage.putStoryCopy(plan);
      this.emit({
        projects: [...this.state.projects, plan.project],
        references: [...this.state.references, ...plan.nodes.filter((n) => n.type === "reference")],
      });
      return { id: plan.project.id, missingFiles };
    });
  }

  public async deleteProject(id: string): Promise<void> {
    await this.runShelfEdit(
      async () => {
        const { nodesArr, edgesArr } = await this.loadStorage();
        const ids = projectDeletionIds(nodesArr, id);
        if (!ids.size) return;
        const edgeIds = edgesArr.filter((e) => ids.has(e.from) || ids.has(e.to)).map((e) => e.id);
        await this.storage.deleteProjectTransaction([...ids], edgeIds, id);
        const active = this.state.projectId === id;
        if (active) {
          this.undoStack = [];
          this.redoStack = [];
        }
        const deadEdges = new Set(edgeIds);
        const edges = Object.fromEntries(
          Object.entries(this.state.edges).filter(([k]) => !deadEdges.has(k)),
        );
        this.emit({
          ...(active ? EMPTY_SCOPED : { edges }),
          projects: this.state.projects.filter((p) => p.id !== id),
          references: this.state.references.filter((r) => !ids.has(r.id)),
        });
      },
      {
        busyError: "Project deletion is already in progress.",
        saveError: "Could not save current edits. Retry saving before deleting.",
        allowUnsaved: true,
      },
    );
  }

  public async reloadScoped(): Promise<void> {
    const { nodesArr, allNodes, allEdges } = await this.loadStorage();
    const curId = this.state.projectId;
    this.emit({
      ...(curId ? scopeToProject(allNodes, allEdges, curId) : { nodes: {}, edges: {} }),
      projects: nodesArr.filter((n) => n.type === "project"),
      seeds: nodesArr.filter((n) => n.type === "seed" && !n.parentId),
    });
  }

  public async createProject(title: string, movie?: { author: string }): Promise<string> {
    const node: GraphNode = { id: uuidv7(), type: "project", title };
    if (movie) {
      node.format = "movie";
      if (movie.author.trim()) node.author = movie.author.trim();
      const scene: GraphNode = {
        id: uuidv7(),
        type: "scene",
        parentId: node.id,
        title: "Opening scene",
        storyTime: { storyDay: null, tod: "Day", eraLabel: null },
      };
      node.order = [scene.id];
      // Write the entire starting graph in one transaction.
      await this.storage.putStoryCopy({
        project: node,
        nodes: [node, scene],
        edges: [containsEdge(node.id, scene.id)],
        fileCopies: [],
      });
    } else await this.storage.putNodes([node]);
    this.emit({ projects: [...this.state.projects, node] });
    await this.switchProject(node.id);
    return node.id;
  }

  public async openSample(): Promise<string | null> {
    const seeded = demoGraph();
    await this.storage.putNodes(seeded.nodes);
    await this.storage.putEdges(seeded.edges);
    const added = seeded.nodes.filter((n) => n.type === "project");
    this.emit({ projects: [...this.state.projects, ...added] });
    if (added[0]) await this.switchProject(added[0].id);
    return added[0]?.id ?? null;
  }

  public exportProject(): void {
    const { projectId, nodes, edges } = this.state;
    const project = projectId ? nodes[projectId] : undefined;
    if (project) downloadEnvelope(buildEnvelope(project, nodes, edges));
  }

  public async importProject(text: string): Promise<string | null> {
    const parsed = parseEnvelope(text);
    if (!parsed.ok) return parsed.error;
    const { project, nodes, edges } = parsed.envelope;
    const newId = uuidv7();
    const remap = new Map([
      [project.id, newId],
      ...nodes.map((n): [string, string] => [n.id, uuidv7()]),
    ]);
    const mapNode = (n: GraphNode, isRoot: boolean): GraphNode => ({
      ...n,
      id: remap.get(n.id)!,
      ...(!isRoot && n.parentId ? { parentId: remap.get(n.parentId) ?? newId } : {}),
      ...(n.order
        ? { order: n.order.map((id) => remap.get(id)).filter((x): x is string => Boolean(x)) }
        : {}),
    });
    const container = mapNode(project, true);
    try {
      await this.storage.putNodes([container, ...nodes.map((n) => mapNode(n, false))]);
      await this.storage.putEdges(
        edges.map((e) => ({ ...e, id: uuidv7(), from: remap.get(e.from)!, to: remap.get(e.to)! })),
      );
    } catch {
      return "Could not write the imported project to local storage.";
    }
    this.emit({ projects: [...this.state.projects, container] });
    await this.switchProject(newId);
    return null;
  }

  public async addReference(
    title: string,
    projectId: string | null,
    extra?: Partial<GraphNode>,
  ): Promise<string> {
    const node: GraphNode = {
      ...extra,
      id: uuidv7(),
      type: "reference",
      title,
      ...(projectId ? { parentId: projectId } : {}),
    };
    try {
      await this.storage.putNodes([node]);
    } catch (err) {
      throw new Error(`Could not save to this browser's storage — ${String(err)}`);
    }
    this.emit({ references: [...this.state.references, node] });
    return node.id;
  }
  public async patchReference(id: string, patch: Partial<GraphNode>): Promise<void> {
    const cur = this.state.references.find((r) => r.id === id);
    if (!cur) return;
    const next: GraphNode = { ...cur, ...patch, id: cur.id, type: "reference" };
    await this.storage.putNodes([next]);
    this.emit({ references: this.state.references.map((r) => (r.id === id ? next : r)) });
  }
  public async deleteReference(id: string): Promise<void> {
    const cur = this.state.references.find((r) => r.id === id);
    for (const a of cur?.attachments ?? []) await deleteFile(a.id);
    await this.storage.deleteNodes([id]);
    this.emit({ references: this.state.references.filter((r) => r.id !== id) });
  }

  public addNode(partial: Pick<GraphNode, "type" | "title"> & Partial<GraphNode>): string {
    const node: GraphNode = { ...partial, id: partial.id ?? uuidv7() };
    this.commit(`Add ${partial.type} “${partial.title}”`, [{ t: "addNode", node }]);
    return node.id;
  }
  public addNodeOfType(type: Exclude<NodeType, "project">, requestedTitle?: string): string {
    const { projectId, nodes } = this.state;
    const title = requestedTitle?.trim() || `New ${type}`;
    const project = projectId ? nodes[projectId] : undefined;
    if (type === "episode") {
      if (!project) return "";
      const node: GraphNode = { id: uuidv7(), type, title, parentId: project.id };
      this.commit("Add episode", appendChildOps(project, node));
      return node.id;
    }
    const owned = type === "character" || type === "location" || type === "theme";
    const node: GraphNode = {
      id: uuidv7(),
      type,
      title,
      synopsis: "",
      ...(owned && project ? { parentId: project.id } : {}),
    };
    this.commit(`Add ${type}`, [{ t: "addNode", node }]);
    return node.id;
  }
  public importFountain(text: string): number {
    const { projectId, nodes } = this.state;
    const project = projectId ? nodes[projectId] : undefined;
    const chunks = project?.type === "project" ? splitSceneChunks(text) : [];
    if (!project || !chunks.length) return 0;
    const newIds: string[] = [];
    const forward: Op[] = chunks.flatMap((c): Op[] => {
      const node: GraphNode = {
        id: uuidv7(),
        type: "scene",
        title: c.location ? (c.tod ? `${c.location} - ${c.tod}` : c.location) : "Imported scene",
        parentId: project.id,
        synopsis: "",
        storyTime: { storyDay: null, tod: c.tod, eraLabel: null },
        fountain: c.body,
        intExt: c.intExt,
      };
      newIds.push(node.id);
      return [
        { t: "addNode", node },
        { t: "addEdge", edge: containsEdge(project.id, node.id) },
      ];
    });
    forward.push(nodePatch(project, { order: [...(project.order ?? []), ...newIds] }));
    this.commit(`Import ${chunks.length} scenes`, forward);
    return chunks.length;
  }
  public patchNode(id: string, patch: Partial<GraphNode>): void {
    const cur = this.state.nodes[id];
    if (cur) this.commit("Edit", [nodePatch(cur, patch)]);
  }
  public deleteNodes(ids: string[]): void {
    const { nodes, edges } = this.state;
    const doomed = ids.map((id) => nodes[id]).filter((n): n is GraphNode => Boolean(n));
    if (!doomed.length) return;
    const doomedIds = new Set(doomed.map((n) => n.id));
    const parentIds = new Set(doomed.map((n) => n.parentId).filter((p): p is string => Boolean(p)));
    const forward: Op[] = [...parentIds].flatMap((pid) => {
      const p = nodes[pid];
      return p?.order ? [nodePatch(p, { order: p.order.filter((x) => !doomedIds.has(x)) })] : [];
    });
    const touching = Object.values(edges).filter(
      (e) => doomedIds.has(e.from) || doomedIds.has(e.to),
    );
    forward.push({ t: "deleteNodes", nodes: doomed, edges: touching });
    this.commit(doomed.length > 1 ? `Delete ${doomed.length} nodes` : "Delete", forward);
  }
  public connect(from: string, to: string, type: EdgeType, label?: string): boolean {
    const { nodes, edges } = this.state;
    if (!availableConnectionTypes(nodes, edges, from, to).includes(type)) return false;
    const clean = label?.trim();
    const edge: GraphEdge = { id: uuidv7(), type, from, to, ...(clean ? { label: clean } : {}) };
    this.commit(`Connect ${type}`, [{ t: "addEdge", edge }]);
    return true;
  }
  public editConnection(id: string, type: EdgeType, label: string): boolean {
    const { nodes, edges } = this.state;
    const edge = edges[id];
    if (!edge || !availableConnectionTypes(nodes, edges, edge.from, edge.to, edge).includes(type))
      return false;
    const nextLabel = label.trim() || undefined;
    if (edge.type === type && edge.label === nextLabel) return true;
    this.commit("Edit connection", [
      {
        t: "patchEdge",
        id,
        patch: { type, label: nextLabel },
        prev: { type: edge.type, label: edge.label },
      },
    ]);
    return true;
  }
  public deleteEdge(id: string): void {
    const edge = this.state.edges[id];
    if (edge) this.commit("Remove connection", [{ t: "deleteEdge", edge }]);
  }
  public setOrder(containerId: string, order: string[]): void {
    const cur = this.state.nodes[containerId];
    if (cur) this.commit("Reorder scenes", [nodePatch(cur, { order })]);
  }
  public moveScene(sceneId: string, containerId: string, beforeId?: string): void {
    const { nodes, edges, projectId } = this.state;
    const scene = nodes[sceneId];
    const target = nodes[containerId];
    if (
      scene?.type !== "scene" ||
      (target?.type !== "project" && target?.type !== "episode") ||
      beforeId === sceneId ||
      (containerId !== projectId && target.parentId !== projectId)
    )
      return;
    const ops: Op[] = Object.values(nodes)
      .filter((c) => c.id !== containerId && c.order?.includes(sceneId))
      .map((c) => nodePatch(c, { order: c.order!.filter((id) => id !== sceneId) }));
    const order = (target.order ?? []).filter((id) => id !== sceneId);
    const idx = beforeId ? order.indexOf(beforeId) : -1;
    order.splice(idx < 0 ? order.length : idx, 0, sceneId);
    ops.push(nodePatch(target, { order }));
    if (scene.parentId !== containerId) {
      ops.push(
        nodePatch(scene, { parentId: containerId }),
        ...Object.values(edges)
          .filter((e) => e.type === "contains" && e.to === sceneId)
          .map((edge): Op => ({ t: "deleteEdge", edge })),
        { t: "addEdge", edge: containsEdge(containerId, sceneId) },
      );
    }
    this.commit("Move scene", ops);
  }
  public addScene(parentId: string, opts?: { flashback?: boolean }): string {
    const parent = this.state.nodes[parentId];
    if (!parent) return "";
    const fb = opts?.flashback === true;
    const node: GraphNode = {
      id: uuidv7(),
      type: "scene",
      title: fb ? "New flashback" : "New scene",
      parentId,
      synopsis: "",
      storyTime: { storyDay: fb ? -1 : null, tod: fb ? "Night" : null, eraLabel: null },
    };
    this.commit(fb ? "Add flashback" : "Add scene", appendChildOps(parent, node));
    return node.id;
  }

  private stepHistory(from: HistoryEntry[], to: HistoryEntry[], dir: "forward" | "inverse"): void {
    const entry = from.pop();
    if (!entry) return;
    to.push(entry);
    this.applyChange(entry[dir]);
  }
  public undo = (): void => this.stepHistory(this.undoStack, this.redoStack, "inverse");
  public redo = (): void => this.stepHistory(this.redoStack, this.undoStack, "forward");
}
