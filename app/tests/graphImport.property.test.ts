import { expect, test } from "bun:test";
import { buildEnvelope, envelopeToJson } from "../src/data/envelope";
import { GraphEngine, MemoryGraphStorageAdapter } from "../src/data/graphEngine";
import type { GraphNode } from "../src/types";

test("export/import relocates beat links to their copied scenes without altering beat details", async () => {
  for (let size = 1; size <= 16; size++) {
    const project: GraphNode = { id: "original", type: "project", title: "Original" };
    const scenes: GraphNode[] = Array.from({ length: size }, (_, i) => ({
      id: `old-${i}`,
      type: "scene",
      title: `Scene ${i}`,
      parentId: project.id,
    }));
    const reference: GraphNode = {
      id: "beats",
      type: "reference",
      title: "Beat sheet",
      parentId: project.id,
      beats: [
        ...scenes.map((_, i) => ({
          id: `beat-${i}`,
          name: `Beat ${i}`,
          done: i % 2 === 0,
          note: `Note ${i}`,
          sceneId: `old-${(i + 1) % size}`,
        })),
        { id: "unlinked", name: "Unlinked", done: false },
        { id: "legacy", name: "Legacy link", done: true, sceneId: "missing-scene" },
      ],
    };
    const originals = [project, ...scenes, reference];
    const storage = new MemoryGraphStorageAdapter();
    await storage.putNodes(originals);
    const engine = new GraphEngine(storage);
    await engine.boot();
    const oldGraph = engine.getState();
    const file = envelopeToJson(buildEnvelope(project, oldGraph.nodes, oldGraph.edges));
    expect(await engine.importProject(file)).toBeNull();

    const copiedNodes = Object.values(engine.getState().nodes);
    const copiedIds = new Map(copiedNodes.map((node) => [node.title, node.id]));
    const copiedBeats = copiedNodes.find((node) => node.title === reference.title)?.beats;
    const expected = reference.beats?.map((beat, i) => {
      if (i >= size) return beat;
      const target = copiedIds.get(`Scene ${(i + 1) % size}`);
      expect(target).toBeDefined();
      expect(target).not.toBe(beat.sceneId);
      return { ...beat, sceneId: target };
    });
    expect(copiedBeats).toEqual(expected);
    expect(storage.nodes.get(reference.id)?.beats).toEqual(reference.beats);
  }
});
