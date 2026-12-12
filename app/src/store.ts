import { isLocalStudio } from "./data/account";
// Story Lane state: normalized in-memory maps over IndexedDB (ADR-0001) with a
// full persisted undo/redo op-log (ADR-0003) and hybrid autosave (ADR-0004).
// Persistence and graph mutation engine are encapsulated in headless GraphEngine.
import { create } from "zustand";
import { requestDurableStorage, type Durability } from "./data/durability";
import { executeSync } from "./data/sync";
import { GraphEngine, type GraphEngineState } from "./data/graphEngine";

type State = GraphEngineState & {
  selection: string[];
  durability: Durability | null;
  syncStatus: "idle" | "syncing" | "synced" | "error";
  syncMessage: string | null;
};

type Actions = Pick<
  GraphEngine,
  | "boot"
  | "addNode"
  | "addNodeOfType"
  | "patchNode"
  | "deleteNodes"
  | "connect"
  | "editConnection"
  | "deleteEdge"
  | "setOrder"
  | "moveScene"
  | "addScene"
  | "importFountain"
  | "switchProject"
  | "deleteProject"
  | "renameProject"
  | "duplicateProject"
  | "createProject"
  | "addReference"
  | "patchReference"
  | "deleteReference"
  | "openSample"
  | "exportProject"
  | "importProject"
  | "undo"
  | "redo"
  | "forceSave"
> & {
  select: (ids: string[]) => void;
  deleteSelection: () => void;
  syncNow: () => Promise<void>;
};

const graphEngine = new GraphEngine();

export const useGraphStore = create<State & Actions>()((set, get) => {
  graphEngine.subscribe(set);
  return {
    ...graphEngine.getState(),
    durability: null,
    selection: [],
    syncStatus: "idle",
    syncMessage: null,

    boot: async () => {
      void requestDurableStorage().then((d) => set({ durability: d }));
      await graphEngine.boot();
      set({ selection: [] });
    },

    select: (ids) => set({ selection: ids }),

    addNode: (partial) => graphEngine.addNode(partial),

    addNodeOfType: (type, title) => {
      const id = graphEngine.addNodeOfType(type, title);
      if (id) set({ selection: [id] });
      return id;
    },

    patchNode: (id, patch) => graphEngine.patchNode(id, patch),

    deleteSelection: () => {
      graphEngine.deleteNodes(get().selection);
      set({ selection: [] });
    },

    deleteNodes: (ids) => {
      graphEngine.deleteNodes(ids);
      const remaining = get().selection.filter((id) => !ids.includes(id));
      set({ selection: remaining });
    },

    connect: (from, to, type, label) => graphEngine.connect(from, to, type, label),

    editConnection: (id, type, label) => graphEngine.editConnection(id, type, label),

    deleteEdge: (id) => graphEngine.deleteEdge(id),

    setOrder: (containerId, order) => graphEngine.setOrder(containerId, order),

    moveScene: (sceneId, containerId, beforeId) =>
      graphEngine.moveScene(sceneId, containerId, beforeId),

    addScene: (parentId, opts) => {
      const id = graphEngine.addScene(parentId, opts);
      if (id) set({ selection: [id] });
      return id;
    },

    importFountain: (text) => {
      const count = graphEngine.importFountain(text);
      set({ selection: [] });
      return count;
    },

    switchProject: async (id) => {
      await graphEngine.switchProject(id);
      set({ selection: [] });
    },

    deleteProject: async (id) => {
      if (graphEngine.isMutatingShelf() || get().syncStatus === "syncing") {
        throw new Error("Cloud sync is in progress. Try deleting again in a moment.");
      }
      await graphEngine.deleteProject(id);
      set({ selection: [] });
      void get().syncNow();
    },

    renameProject: async (id, title) => {
      if (get().syncStatus === "syncing")
        throw new Error("Cloud sync is in progress. Try again in a moment.");
      await graphEngine.renameProject(id, title);
    },

    duplicateProject: async (id, title) => {
      if (get().syncStatus === "syncing")
        throw new Error("Cloud sync is in progress. Try again in a moment.");
      return graphEngine.duplicateProject(id, title);
    },

    createProject: (title) => graphEngine.createProject(title),

    addReference: (title, projectId, extra) => graphEngine.addReference(title, projectId, extra),

    patchReference: (id, patch) => graphEngine.patchReference(id, patch),

    deleteReference: (id) => graphEngine.deleteReference(id),

    openSample: async () => {
      const id = await graphEngine.openSample();
      set({ selection: [] });
      return id;
    },

    exportProject: () => graphEngine.exportProject(),

    importProject: (text) => graphEngine.importProject(text),

    undo: () => graphEngine.undo(),

    redo: () => graphEngine.redo(),

    forceSave: () => graphEngine.forceSave(),

    syncNow: async () => {
      if (isLocalStudio()) return;
      if (graphEngine.isMutatingShelf() || get().syncStatus === "syncing") return;
      set({ syncStatus: "syncing", syncMessage: null });
      const res = await executeSync(() => graphEngine.forceSave());
      if (res.deleted || res.pulledNodes.length > 0 || res.pulledEdges.length > 0) {
        await graphEngine.reloadScoped();
      }
      set({
        syncStatus: res.ok ? "synced" : "error",
        syncMessage: res.message,
      });
    },
  };
});
