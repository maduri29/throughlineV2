import { describe, expect, test } from "bun:test";
import { GraphEngine, MemoryGraphStorageAdapter } from "../src/data/graphEngine";
import type { GraphNode } from "../src/types";

const project = (id: string): GraphNode => ({ id, type: "project", title: id });
const scene = (id: string, parentId: string): GraphNode => ({
  id,
  parentId,
  type: "scene",
  title: id,
});

async function open<T extends MemoryGraphStorageAdapter>(storage: T) {
  await storage.putNodes([project("a"), project("b"), scene("s", "a")]);
  await storage.putEdges([{ id: "contains", from: "a", to: "s", type: "contains" }]);
  const engine = new GraphEngine(storage);
  await engine.boot();
  return engine;
}

class GatedStorage extends MemoryGraphStorageAdapter {
  gate?: { started: () => void; proceed: Promise<void> };
  failNext = false;

  override async putNodes(nodes: GraphNode[]): Promise<void> {
    const gate = this.gate;
    if (gate) {
      this.gate = undefined;
      gate.started();
      await gate.proceed;
    }
    if (this.failNext) {
      this.failNext = false;
      throw new Error("simulated failed write");
    }
    await super.putNodes(nodes);
  }

  blockNextNodeWrite() {
    const start = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    this.gate = { started: start.resolve, proceed: release.promise };
    return { started: start.promise, release: release.resolve };
  }
}

describe("graph persistence properties", () => {
  // Enumerate short mutation sequences and exercise a persistence boundary after
  // every action, so undo/redo use the same records that reached storage.
  test("stored graph agrees with the live graph after each edit, undo, and redo", async () => {
    const actions = [
      (e: GraphEngine) => e.deleteNodes(["s"]),
      (e: GraphEngine) => e.deleteEdge("contains"),
      (e: GraphEngine) => e.addScene("a"),
      (e: GraphEngine) => e.undo(),
      (e: GraphEngine) => e.redo(),
    ];
    const examine = async (sequence: number[]) => {
      const storage = new MemoryGraphStorageAdapter();
      const engine = await open(storage);
      for (const action of sequence) {
        actions[action]?.(engine);
        await engine.forceSave();
        const expected = engine.getState();
        const reopened = new GraphEngine(storage);
        await reopened.boot();
        expect({
          sequence,
          nodes: reopened.getState().nodes,
          edges: reopened.getState().edges,
        }).toEqual({ sequence, nodes: expected.nodes, edges: expected.edges });
      }
    };

    for (let i = 0; i < actions.length; i++) {
      for (let j = 0; j < actions.length; j++) {
        for (let k = 0; k < actions.length; k++) await examine([i, j, k]);
      }
    }
  });

  test("edits made during a write survive save; unsuccessful batches can be retried", async () => {
    for (const fail of [false, true]) {
      const storage = new GatedStorage();
      const engine = await open(storage);
      engine.patchNode("s", { title: "first" });
      const gate = storage.blockNextNodeWrite();
      const saving = engine.forceSave();
      await gate.started;
      engine.patchNode("s", { title: "second" });
      storage.failNext = fail;
      gate.release();
      await saving;

      if (fail) expect(engine.getState().status).toBe("error");
      else expect(storage.nodes.get("s")?.title).toBe("second");
      await engine.forceSave();
      expect(engine.getState().status).toBe("saved");
      expect(storage.nodes.get("s")?.title).toBe("second");
    }
  });

  test("overlapping explicit saves cannot finish out of order", async () => {
    const storage = new GatedStorage();
    const engine = await open(storage);
    engine.patchNode("s", { title: "first" });
    const gate = storage.blockNextNodeWrite();
    const first = engine.forceSave();
    await gate.started;
    engine.patchNode("s", { title: "second" });
    const second = engine.forceSave();
    gate.release();
    await Promise.all([first, second]);
    expect(storage.nodes.get("s")?.title).toBe("second");
    expect(engine.getState().status).toBe("saved");
  });

  test("moving a persisted scene leaves exactly one containment edge after reload", async () => {
    const storage = new MemoryGraphStorageAdapter();
    const engine = await open(storage);
    const episodeId = engine.addNodeOfType("episode", "Second act");
    for (const target of [episodeId, "a", episodeId]) {
      engine.moveScene("s", target);
      await engine.forceSave();
      const reopened = new GraphEngine(storage);
      await reopened.boot();
      expect(reopened.getState().nodes["s"]?.parentId).toBe(target);
      const contains = Object.values(reopened.getState().edges).filter(
        (edge) => edge.type === "contains" && edge.to === "s",
      );
      expect(contains.map((edge) => edge.from)).toEqual([target]);
    }
  });

  test("a switched project retains its own persisted undo and redo stacks", async () => {
    const storage = new MemoryGraphStorageAdapter();
    const engine = await open(storage);
    engine.patchNode("s", { title: "project A edit" });
    engine.undo();
    await engine.switchProject("b");
    engine.patchNode("b", { title: "project B edit" });
    await engine.switchProject("a");

    expect(engine.getState().canUndo).toBe(false);
    expect(engine.getState().canRedo).toBe(true);
    engine.redo();
    await engine.forceSave();
    expect(storage.nodes.get("s")?.title).toBe("project A edit");
    expect(storage.history.get("b")?.entries.map((entry) => entry.label)).toEqual(["Edit"]);
  });

  test("an edit or undo during project deletion cannot recreate deleted records", async () => {
    const started = Promise.withResolvers<void>();
    const teardown = Promise.withResolvers<void>();
    class DeletionStorage extends MemoryGraphStorageAdapter {
      override async deleteProjectTransaction(ids: string[], edges: string[], id: string) {
        started.resolve();
        await teardown.promise;
        await super.deleteProjectTransaction(ids, edges, id);
      }
    }
    const storage = new DeletionStorage();
    const engine = await open(storage);
    engine.patchNode("a", { title: "save this first" });
    const deletion = engine.deleteProject("a");
    await started.promise;
    engine.patchNode("a", { title: "late edit" });
    const addedScene = engine.addScene("a");
    engine.undo();
    engine.redo();
    teardown.resolve();
    await deletion;
    await engine.forceSave();
    expect(storage.nodes.has("a")).toBe(false);
    expect(storage.nodes.has("s")).toBe(false);
    expect(storage.nodes.has(addedScene)).toBe(false);
    expect(storage.history.has("a")).toBe(false);
    expect(storage.edges.size).toBe(0);
    expect(storage.nodes.has("b")).toBe(true);
  });

  test("reloading pulled records cannot roll back a local edit made during the read", async () => {
    const read = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    class ReloadStorage extends MemoryGraphStorageAdapter {
      block = false;

      override async getAllNodes() {
        const snapshot = await super.getAllNodes();
        if (this.block) {
          this.block = false;
          read.resolve();
          await release.promise;
        }
        return snapshot;
      }
    }
    const storage = new ReloadStorage();
    const engine = await open(storage);
    await storage.putNodes([scene("pulled", "a")]);
    storage.block = true;
    const reloading = engine.reloadScoped();
    await read.promise;
    engine.patchNode("s", { title: "edited during reload" });
    release.resolve();
    await reloading;
    expect(engine.getState().nodes["s"]?.title).toBe("edited during reload");
    expect(engine.getState().nodes["pulled"]).toBeDefined();
    await engine.forceSave();
  });

  test("failed save prevents switching away from unsaved edits", async () => {
    const storage = new GatedStorage();
    const engine = await open(storage);
    engine.patchNode("s", { title: "unsaved" });
    storage.failNext = true;
    await engine.switchProject("b");
    expect(engine.getState().projectId).toBe("a");
    expect(engine.getState().nodes["s"]?.title).toBe("unsaved");
    await engine.switchProject("b");
    expect(engine.getState().projectId).toBe("b");
    expect(storage.nodes.get("s")?.title).toBe("unsaved");
  });
});
