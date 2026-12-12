import { describe, expect, it } from "bun:test";
import { scriptSequence } from "../src/data/fountain";
import { GraphEngine, MemoryGraphStorageAdapter } from "../src/data/graphEngine";
import { projectDeletionIds } from "../src/data/library";
import { MAX_STORY_TITLE, planStoryCopy, suggestedCopyTitle } from "../src/data/storyCopies";
import type { GraphEdge, GraphNode } from "../src/types";

const source: GraphNode = {
  id: "p1",
  type: "project",
  title: "Origin",
  author: "Film Team",
  order: ["s2", "ep"],
  ideaSources: [{ id: "boneyard-origin", title: "Spark", body: "Inspiration" }],
};
const nodes: GraphNode[] = [
  source,
  { id: "p2", type: "project", title: "Other" },
  { id: "ep", type: "episode", parentId: "p1", title: "Opening", order: ["s1"] },
  { id: "s1", type: "scene", parentId: "ep", title: "Scene 1", fountain: "First page.\n" },
  { id: "s2", type: "scene", parentId: "p1", title: "Intro", pos: { x: 40, y: 100 } },
  {
    id: "fb",
    type: "scene",
    title: "Memory",
    storyTime: { storyDay: -1, tod: "Day", eraLabel: null },
  },
  { id: "s3", type: "scene", parentId: "ep", title: "Scene 2" },
  { id: "c", type: "character", title: "Protagonist" },
  { id: "foreign", type: "character", parentId: "p2", title: "Foreign" },
  {
    id: "ref",
    type: "reference",
    parentId: "p1",
    title: "Notes",
    attachments: [
      { id: "here", name: "local.pdf", mime: "application/pdf", size: 3 },
      { id: "gone", name: "missing.pdf", mime: "application/pdf", size: 9 },
    ],
    beats: [
      { id: "b1", name: "S1 linked", done: true, sceneId: "s1" },
      { id: "b2", name: "Legacy invalid link", done: false, sceneId: "ghost" },
    ],
  },
  { id: "standalone", type: "seed", title: "Unrelated idea" },
];
const edges: GraphEdge[] = [
  { id: "e1", type: "contains", from: "p1", to: "ep" },
  { id: "e2", type: "contains", from: "ep", to: "s1" },
  { id: "e3", type: "flashback_of", from: "fb", to: "s1" },
  { id: "e4", type: "appears_in", from: "c", to: "s1" },
  { id: "e5", type: "appears_in", from: "foreign", to: "s1" },
];
const map = <T extends { id: string }>(values: T[]) =>
  Object.fromEntries(values.map((value) => [value.id, value]));

describe("Shelf story actions", () => {
  it("suggests a bounded title without shadowing a prior copy", () => {
    expect(
      suggestedCopyTitle("Origin", [
        ...nodes,
        { id: "c1", type: "project", title: " ORIGIN (COPY) " },
        { id: "c2", type: "project", title: "Origin (copy 2)" },
      ]),
    ).toBe("Origin (copy 3)");
    expect(suggestedCopyTitle("x".repeat(MAX_STORY_TITLE * 2), []).length).toBe(MAX_STORY_TITLE);
  });

  it("clones the scoped graph with fresh IDs and preserves screenplay order and embedded notes", () => {
    let seq = 0;
    const snapshot = structuredClone({ nodes, edges });
    const copy = planStoryCopy(nodes, edges, source.id, "  Independent  ", () => `new:${++seq}`);
    expect(copy.project.title).toBe("Independent");
    expect(copy.project.author).toBe(source.author);
    expect(copy.project.ideaSources).toEqual(source.ideaSources);
    expect(copy.nodes.map(({ title }) => title)).not.toContain("Other");
    expect(copy.nodes.map(({ title }) => title)).not.toContain("Foreign");
    expect(copy.nodes.map(({ title }) => title)).not.toContain("Unrelated idea");
    expect(copy.nodes.every(({ id }) => id.startsWith("new:"))).toBe(true);
    expect(
      copy.edges.every(({ id, from, to }) => [id, from, to].every((x) => x.startsWith("new:"))),
    ).toBe(true);
    const ref = copy.nodes.find(({ title }) => title === "Notes")!;
    const scene = copy.nodes.find(({ title }) => title === "Scene 1")!;
    expect(ref.beats?.[0]).toEqual({
      id: expect.stringContaining("new:"),
      name: "S1 linked",
      done: true,
      sceneId: scene.id,
    });
    expect(ref.beats?.[1]?.sceneId).toBeUndefined();
    expect(ref.attachments?.map(({ id }) => id)).toEqual(
      copy.fileCopies.map(({ destination }) => destination),
    );
    expect(copy.fileCopies.map(({ source }) => source)).toEqual(["here", "gone"]);
    expect(
      scriptSequence(copy.project, map(copy.nodes), map(copy.edges)).map(
        ({ scene }) => scene.title,
      ),
    ).toEqual(scriptSequence(source, map(nodes), map(edges)).map(({ scene }) => scene.title));
    expect(projectDeletionIds(copy.nodes, copy.project.id).size).toBe(copy.nodes.length);
    expect({ nodes, edges }).toEqual(snapshot);
  });

  it("renames current and inactive roots without changing shelf membership or resurrecting a deleted root", async () => {
    const storage = new MemoryGraphStorageAdapter();
    await storage.putNodes(nodes);
    const engine = new GraphEngine(storage);
    await engine.boot();
    await engine.renameProject("p2", "Outside renamed");
    await engine.renameProject("p1", "Inside renamed");
    expect(engine.getState().projectId).toBe("p1");
    expect(engine.getState().nodes["p1"]?.title).toBe("Inside renamed");
    expect(engine.getState().projects.map(({ title }) => title)).toEqual([
      "Inside renamed",
      "Outside renamed",
    ]);
    expect(storage.nodes.get("p1")?.author).toBe("Film Team");
    await storage.deleteNodes(["p2"]);
    await expect(engine.renameProject("p2", "Resurrect")).rejects.toThrow("no longer");
    expect(storage.nodes.has("p2")).toBe(false);
  });

  it("copies local bytes under fresh keys, reports missing bytes, and does not switch or duplicate history", async () => {
    const storage = new MemoryGraphStorageAdapter();
    await storage.putNodes(nodes);
    await storage.putEdges(edges);
    const originalBytes = new Blob(["PDF"]);
    storage.files.set("here", originalBytes);
    storage.history.set("p1", {
      entries: [{ at: 1, label: "Existing edit", forward: [], inverse: [] }],
      redo: [],
    });
    const engine = new GraphEngine(storage);
    await engine.boot();
    const result = await engine.duplicateProject("p1", "Copy with files");
    expect(result.missingFiles).toBe(1);
    expect(engine.getState().projectId).toBe("p1");
    expect(engine.getState().canUndo).toBe(true);
    expect(storage.history.has(result.id)).toBe(false);
    expect(storage.meta.get("lastProjectId")).toBe("p1");
    expect(storage.nodes.get("p1")).toEqual(source);
    const ref = engine.getState().references.find((record) => record.parentId === result.id)!;
    const copiedFileKey = ref.attachments![0]!.id;
    expect(copiedFileKey).not.toBe("here");
    expect(await storage.files.get(copiedFileKey)?.text()).toBe("PDF");
    expect(storage.files.has(ref.attachments![1]!.id)).toBe(false);
    storage.files.delete(copiedFileKey);
    expect(storage.files.get("here")).toBe(originalBytes);
    await engine.switchProject(result.id);
    expect(engine.getState().canUndo).toBe(false);
  });

  it("does not publish a copy if its atomic storage transaction rejects", async () => {
    const storage = new MemoryGraphStorageAdapter();
    await storage.putNodes(nodes);
    storage.putStoryCopy = async () => {
      throw new Error("Out of storage.");
    };
    const engine = new GraphEngine(storage);
    await engine.boot();
    await expect(engine.duplicateProject("p1", "No copy")).rejects.toThrow("Out of storage.");
    expect(engine.getState().projects.map(({ title }) => title)).toEqual(["Origin", "Other"]);
    expect(storage.nodes.size).toBe(nodes.length);
  });
});
