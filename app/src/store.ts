import { create } from "zustand";
import { isLocalStudio } from "./data/account";
import { requestDurableStorage, type Durability } from "./data/durability";
import { GraphEngine, type GraphEngineState } from "./data/graphEngine";
import { executeSync } from "./data/sync";

const FORWARDED = [
  "addNode",
  "patchNode",
  "connect",
  "editConnection",
  "deleteEdge",
  "setOrder",
  "moveScene",
  "createProject",
  "addReference",
  "patchReference",
  "deleteReference",
  "exportProject",
  "importProject",
  "undo",
  "redo",
  "forceSave",
] as const;

type State = GraphEngineState & {
  selection: string[];
  durability: Durability | null;
  syncStatus: "idle" | "syncing" | "synced" | "error";
  syncMessage: string | null;
};

type Actions = Omit<
  GraphEngine,
  "getState" | "isMutatingShelf" | "subscribe" | "flush" | "commit" | "reloadScoped"
> & {
  select: (ids: string[]) => void;
  deleteSelection: () => void;
  syncNow: () => Promise<void>;
};

const graphEngine = new GraphEngine();
const forwarded = Object.fromEntries(
  FORWARDED.map((k) => [k, (graphEngine[k] as (...args: never[]) => unknown).bind(graphEngine)]),
) as Pick<GraphEngine, (typeof FORWARDED)[number]>;

export const useGraphStore = create<State & Actions>()((set, get) => {
  graphEngine.subscribe(set);
  const selectCreated = (id: string) => {
    if (id) set({ selection: [id] });
    return id;
  };
  const clearAfter = <T>(res: T): T => {
    set({ selection: [] });
    return res;
  };
  const ifNotSyncing = <T>(fn: () => Promise<T>): Promise<T> =>
    get().syncStatus === "syncing"
      ? Promise.reject(new Error("Cloud sync is in progress. Try again in a moment."))
      : fn();

  return {
    ...graphEngine.getState(),
    ...forwarded,
    durability: null,
    selection: [],
    syncStatus: "idle",
    syncMessage: null,

    boot: async () => {
      void requestDurableStorage().then((durability) => set({ durability }));
      clearAfter(await graphEngine.boot());
    },
    select: (selection) => set({ selection }),
    addNodeOfType: (type, title) => selectCreated(graphEngine.addNodeOfType(type, title)),
    addScene: (parentId, opts) => selectCreated(graphEngine.addScene(parentId, opts)),
    deleteSelection: () => clearAfter(graphEngine.deleteNodes(get().selection)),
    deleteNodes: (ids) => {
      graphEngine.deleteNodes(ids);
      set({ selection: get().selection.filter((id) => !ids.includes(id)) });
    },
    importFountain: (text) => clearAfter(graphEngine.importFountain(text)),
    switchProject: async (id) => clearAfter(await graphEngine.switchProject(id)),
    openSample: async () => clearAfter(await graphEngine.openSample()),
    deleteProject: async (id) => {
      if (graphEngine.isMutatingShelf() || get().syncStatus === "syncing") {
        throw new Error("Cloud sync is in progress. Try deleting again in a moment.");
      }
      clearAfter(await graphEngine.deleteProject(id));
      void get().syncNow();
    },
    renameProject: (id, title) => ifNotSyncing(() => graphEngine.renameProject(id, title)),
    duplicateProject: (id, title) => ifNotSyncing(() => graphEngine.duplicateProject(id, title)),
    syncNow: async () => {
      if (isLocalStudio() || graphEngine.isMutatingShelf() || get().syncStatus === "syncing")
        return;
      set({ syncStatus: "syncing", syncMessage: null });
      const res = await executeSync(() => graphEngine.forceSave());
      if (res.deleted || res.pulledNodes.length > 0 || res.pulledEdges.length > 0) {
        await graphEngine.reloadScoped();
      }
      set({ syncStatus: res.ok ? "synced" : "error", syncMessage: res.message });
    },
  };
});
