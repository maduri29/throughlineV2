import { describe, expect, it, beforeEach } from "bun:test";
import { GraphEngine, MemoryGraphStorageAdapter } from "../src/data/graphEngine";
import type { GraphEdge, GraphNode } from "../src/types";

describe("GraphEngine (Headless & Decoupled Persistence Seam)", () => {
  let memoryStorage: MemoryGraphStorageAdapter;
  let engine: GraphEngine;

  beforeEach(() => {
    memoryStorage = new MemoryGraphStorageAdapter();
    engine = new GraphEngine(memoryStorage);
  });

  it("boots from storage and isolates project scope", async () => {
    const project1: GraphNode = { id: "p1", type: "project", title: "Project Alpha" };
    const scene1: GraphNode = { id: "s1", type: "scene", title: "Scene 1", parentId: "p1" };
    const edge1: GraphEdge = { id: "e1", type: "contains", from: "p1", to: "s1" };

    const project2: GraphNode = { id: "p2", type: "project", title: "Project Beta" };
    const scene2: GraphNode = { id: "s2", type: "scene", title: "Scene 2", parentId: "p2" };

    await memoryStorage.putNodes([project1, scene1, project2, scene2]);
    await memoryStorage.putEdges([edge1]);
    await memoryStorage.setMeta("lastProjectId", "p1");

    await engine.boot();
    const state = engine.getState();

    expect(state.status).toBe("saved");
    expect(state.projectId).toBe("p1");
    expect(state.projects.length).toBe(2);
    // In p1 scope, s1 is visible, but s2 from p2 is excluded
    expect(state.nodes["s1"]).toBeDefined();
    expect(state.nodes["s2"]).toBeUndefined();
    expect(state.edges["e1"]).toBeDefined();
  });

  it("commits forward mutations, updates undo stack, and supports rollback", async () => {
    const project: GraphNode = { id: "p1", type: "project", title: "Project Alpha" };
    await memoryStorage.putNodes([project]);
    await memoryStorage.setMeta("lastProjectId", "p1");
    await engine.boot();

    expect(engine.getState().canUndo).toBe(false);

    const sceneId = engine.addScene("p1");
    expect(sceneId).toBeTruthy();

    let state = engine.getState();
    expect(state.nodes[sceneId]).toBeDefined();
    expect(state.canUndo).toBe(true);
    expect(state.canRedo).toBe(false);

    // Undo rollback
    engine.undo();
    state = engine.getState();
    expect(state.nodes[sceneId]).toBeUndefined();
    expect(state.canUndo).toBe(false);
    expect(state.canRedo).toBe(true);

    // Redo re-apply
    engine.redo();
    state = engine.getState();
    expect(state.nodes[sceneId]).toBeDefined();
    expect(state.canUndo).toBe(true);
    expect(state.canRedo).toBe(false);
  });

  it("flushes dirty mutations to storage adapter", async () => {
    const project: GraphNode = { id: "p1", type: "project", title: "Project Alpha" };
    await memoryStorage.putNodes([project]);
    await memoryStorage.setMeta("lastProjectId", "p1");
    await engine.boot();

    const sceneId = engine.addScene("p1");
    expect(await memoryStorage.getAllNodes()).toHaveLength(1); // Not flushed yet

    await engine.flush();

    const storedNodes = await memoryStorage.getAllNodes();
    expect(storedNodes).toHaveLength(2); // Project + new Scene
    expect(storedNodes.some((n) => n.id === sceneId)).toBe(true);
  });

  it("handles connections, node patches, and deletion cascades", async () => {
    const project: GraphNode = { id: "p1", type: "project", title: "Project Alpha" };
    await memoryStorage.putNodes([project]);
    await memoryStorage.setMeta("lastProjectId", "p1");
    await engine.boot();

    const charId = engine.addNodeOfType("character", "Hero");
    const sceneId = engine.addScene("p1");

    expect(engine.getState().nodes[charId]?.title).toBe("Hero");

    // Patch
    engine.patchNode(charId, { title: "Protagonist" });
    expect(engine.getState().nodes[charId]?.title).toBe("Protagonist");

    // Connect
    const connected = engine.connect(charId, sceneId, "appears_in");
    expect(connected).toBe(true);

    const edges = Object.values(engine.getState().edges);
    const featureEdge = edges.find((e) => e.type === "appears_in");
    expect(featureEdge).toBeDefined();

    // Delete selection
    engine.deleteNodes([charId]);
    expect(engine.getState().nodes[charId]).toBeUndefined();
    // Edge touching charId should cascade away
    expect(engine.getState().edges[featureEdge!.id]).toBeUndefined();

    // Undo deletion restores node and edge
    engine.undo();
    expect(engine.getState().nodes[charId]).toBeDefined();
    expect(engine.getState().edges[featureEdge!.id]).toBeDefined();
  });

  it("switches projects and isolates graph states cleanly", async () => {
    const project1: GraphNode = { id: "p1", type: "project", title: "Project Alpha" };
    const scene1: GraphNode = { id: "s1", type: "scene", title: "Scene 1", parentId: "p1" };

    const project2: GraphNode = { id: "p2", type: "project", title: "Project Beta" };
    const scene2: GraphNode = { id: "s2", type: "scene", title: "Scene 2", parentId: "p2" };

    await memoryStorage.putNodes([project1, scene1, project2, scene2]);
    await memoryStorage.setMeta("lastProjectId", "p1");
    await engine.boot();

    expect(engine.getState().projectId).toBe("p1");
    expect(engine.getState().nodes["s1"]).toBeDefined();

    await engine.switchProject("p2");
    expect(engine.getState().projectId).toBe("p2");
    expect(engine.getState().nodes["s1"]).toBeUndefined();
    expect(engine.getState().nodes["s2"]).toBeDefined();
  });

  it("deletes a project atomically via storage transaction", async () => {
    const project1: GraphNode = { id: "p1", type: "project", title: "Project Alpha" };
    const scene1: GraphNode = { id: "s1", type: "scene", title: "Scene 1", parentId: "p1" };
    await memoryStorage.putNodes([project1, scene1]);
    await memoryStorage.setMeta("lastProjectId", "p1");
    await engine.boot();

    await engine.deleteProject("p1");

    expect(engine.getState().projectId).toBeNull();
    expect(engine.getState().projects).toHaveLength(0);
    expect(await memoryStorage.getAllNodes()).toHaveLength(0);
  });
});

describe("connection editing and saving", () => {
  async function setup() {
    const storage = new MemoryGraphStorageAdapter();
    const engine = new GraphEngine(storage);
    await storage.putNodes([
      { id: "project", type: "project", title: "Demo" },
      { id: "first", type: "scene", title: "First", parentId: "project" },
      { id: "second", type: "scene", title: "Second", parentId: "project" },
    ]);
    await engine.boot();
    return { engine, storage };
  }

  it("adds and edits a labeled connection as single undoable operations", async () => {
    const { engine, storage } = await setup();
    expect(engine.connect("first", "second", "precedes", "  raises stakes  ")).toBe(true);
    const edge = Object.values(engine.getState().edges)[0]!;
    expect(edge.label).toBe("raises stakes");
    expect(engine.connect("first", "second", "precedes", "duplicate")).toBe(false);
    expect(engine.editConnection(edge.id, "appears_in", "illegal")).toBe(false);
    expect(engine.editConnection(edge.id, "foreshadows", "  night fall  ")).toBe(true);
    expect(engine.getState().edges[edge.id]).toEqual({
      ...edge,
      type: "foreshadows",
      label: "night fall",
    });
    engine.undo();
    expect(engine.getState().edges[edge.id]).toEqual(edge);
    engine.redo();
    expect(engine.getState().edges[edge.id]?.label).toBe("night fall");
    expect(engine.editConnection(edge.id, "foreshadows", " ")).toBe(true);
    expect(engine.getState().edges[edge.id]?.label).toBeUndefined();
    await engine.forceSave();
    const reloaded = new GraphEngine(storage);
    await reloaded.boot();
    expect(reloaded.getState().edges[edge.id]?.type).toBe("foreshadows");
    expect(reloaded.getState().edges[edge.id]?.label).toBeUndefined();
  });

  it("does not resurrect a saved link after undo; redo restores it", async () => {
    const { engine, storage } = await setup();
    engine.connect("first", "second", "parallels", "linked");
    await engine.forceSave();
    expect(await storage.getAllEdges()).toHaveLength(1);
    engine.undo();
    await engine.forceSave();
    expect(await storage.getAllEdges()).toHaveLength(0);
    engine.redo();
    await engine.forceSave();
    expect((await storage.getAllEdges())[0]?.label).toBe("linked");
  });
});

describe("one graph mutation path", () => {
  it("persists node and edge removal, undo restoration, and redo removal", async () => {
    const storage = new MemoryGraphStorageAdapter();
    const engine = new GraphEngine(storage);
    await storage.putNodes([
      { id: "p", type: "project", title: "Story", order: ["s"] },
      { id: "s", type: "scene", title: "Scene", parentId: "p" },
    ]);
    await storage.putEdges([{ id: "contains", type: "contains", from: "p", to: "s" }]);
    await engine.boot();
    engine.deleteNodes(["s"]);
    await engine.forceSave();
    expect(storage.nodes.has("s")).toBe(false);
    expect(storage.edges.has("contains")).toBe(false);
    expect(storage.nodes.get("p")?.order).toEqual([]);

    engine.undo();
    await engine.forceSave();
    expect(storage.nodes.get("s")?.parentId).toBe("p");
    expect(storage.edges.get("contains")?.to).toBe("s");
    expect(storage.nodes.get("p")?.order).toEqual(["s"]);

    engine.redo();
    await engine.forceSave();
    const reopened = new GraphEngine(storage);
    await reopened.boot();
    expect(reopened.getState().nodes.s).toBeUndefined();
    expect(reopened.getState().edges.contains).toBeUndefined();
  });

  it("keeps other shelf projects through edits, undo, and redo of the open project", async () => {
    const storage = new MemoryGraphStorageAdapter();
    const engine = new GraphEngine(storage);
    await storage.putNodes([
      { id: "a", type: "project", title: "A" },
      { id: "b", type: "project", title: "B" },
    ]);
    await engine.boot();
    engine.patchNode("a", { title: "Renamed" });
    expect(engine.getState().projects.map((p) => p.title)).toEqual(["Renamed", "B"]);
    engine.undo();
    expect(engine.getState().projects.map((p) => p.title)).toEqual(["A", "B"]);
    engine.redo();
    expect(engine.getState().projects.map((p) => p.title)).toEqual(["Renamed", "B"]);
    await engine.forceSave();
  });
});
