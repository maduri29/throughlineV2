import { describe, expect, it, beforeEach, afterAll } from "bun:test";
import {
  getSyncKey,
  setSyncKey,
  getLastSyncedAt,
  executeSync,
  getSyncConflicts,
  resolveSyncConflicts,
} from "../src/data/sync";
import { MemorySyncStorageAdapter } from "../src/data/syncStorage";
import type { GraphNode } from "../src/types";
import type { CloudConflict, CloudRecord } from "../src/data/sync-protocol";

class LocalStorageMock {
  private store: Record<string, string> = {};
  getItem(key: string): string | null {
    return this.store[key] ?? null;
  }
  setItem(key: string, value: string): void {
    this.store[key] = value;
  }
  removeItem(key: string): void {
    delete this.store[key];
  }
  clear(): void {
    this.store = {};
  }
}

const mockStorage = new LocalStorageMock();

// Attach mock storage & window
// @ts-expect-error test mock
globalThis.localStorage = mockStorage;
// @ts-expect-error test mock
globalThis.window = globalThis;

describe("sync data helpers", () => {
  beforeEach(() => {
    mockStorage.clear();
  });

  afterAll(() => {
    // @ts-expect-error test cleanup
    delete globalThis.window;
  });

  it("handles syncKey getter and setter correctly", () => {
    expect(getSyncKey()).toBe("");

    setSyncKey("my-test-key");
    expect(getSyncKey()).toBe("my-test-key");

    // Setting empty string clears sync key and last synced timestamp
    mockStorage.setItem("throughline.last_synced_at", "123456");
    setSyncKey("   ");
    expect(getSyncKey()).toBe("");
    expect(getLastSyncedAt()).toBeNull();
  });

  it("retrieves last synced timestamp when present and valid", () => {
    expect(getLastSyncedAt()).toBeNull();

    mockStorage.setItem("throughline.last_synced_at", "1700000000000");
    expect(getLastSyncedAt()).toBe(1700000000000);

    mockStorage.setItem("throughline.last_synced_at", "invalid-number");
    expect(getLastSyncedAt()).toBeNull();
  });

  it("executeSync aborts gracefully when syncKey is not set", async () => {
    const res = await executeSync();
    expect(res.ok).toBe(false);
    expect(res.message).toContain("Set a Sync Key");
    expect(res.pulledNodes).toHaveLength(0);
    expect(res.pulledEdges).toHaveLength(0);
  });

  it("does not send a request or apply a response after a failed local save", async () => {
    setSyncKey("test-graph");
    const local: GraphNode = { id: "a", type: "scene", title: "Saved draft" };
    const remote: CloudRecord = {
      kind: "nodes",
      id: "a",
      version: 2,
      data: { ...local, title: "Remote" },
    };
    for (const firstSaveWorks of [false, true]) {
      const storage = new MemorySyncStorageAdapter({ nodes: [local] });
      let saves = 0;
      const requests: string[] = [];
      const result = await executeSync(
        async () => firstSaveWorks && ++saves === 1,
        storage,
        async (url) => {
          requests.push(url);
          return Response.json({ ok: true, protocol: 2, records: [remote] });
        },
      );
      expect(result.ok).toBe(false);
      expect(result.message).toContain("Could not save recent edits");
      expect(requests).toEqual(firstSaveWorks ? ["/api/sync"] : []);
      expect(await storage.getNodes()).toEqual([local]);
      expect(await storage.getBaseline()).toEqual([]);
    }
  });

  it("reconciles the current committed graph, preserving edits made before atomic apply", async () => {
    setSyncKey("test-graph");
    const node = (id: string, title: string): GraphNode => ({ id, title, type: "scene" });
    const a = node("a", "Sent");
    const b = node("b", "Will be tombstoned");
    const oldBaseline: CloudRecord[] = [
      { kind: "nodes", id: "a", version: 1, data: a },
      { kind: "nodes", id: "b", version: 1, data: b },
    ];
    const applying = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    class GatedSyncStorage extends MemorySyncStorageAdapter {
      override async applyCloudGraph(
        graph: Parameters<MemorySyncStorageAdapter["applyCloudGraph"]>[0],
      ) {
        applying.resolve();
        await release.promise;
        return super.applyCloudGraph(graph);
      }
    }
    const storage = new GatedSyncStorage({ nodes: [a, b], baseline: oldBaseline });
    const remote = node("a", "Remote");
    const resultPromise = executeSync(
      async () => true,
      storage,
      async (url) =>
        Response.json(
          url === "/api/sync"
            ? {
                ok: true,
                protocol: 2,
                records: [
                  { kind: "nodes", id: "a", version: 2, data: remote },
                  { kind: "nodes", id: "b", version: 2, data: null },
                ] satisfies CloudRecord[],
              }
            : { ok: true, boneyardProtocol: 1, revisions: [] },
        ),
    );
    await applying.promise;
    const updated = node("a", "Local edit just before apply");
    await storage.putNodes([updated]);
    release.resolve();

    const result = await resultPromise;
    expect(result.ok).toBe(false);
    expect(result.deleted).toBe(true);
    expect(result.pulledNodes).toEqual([]);
    expect(await storage.getNodes()).toEqual([updated]);
    expect(await storage.getConflicts()).toEqual([
      { kind: "nodes", id: "a", version: 2, data: remote, local: updated },
    ]);
    expect(await storage.getBaseline()).toEqual([
      oldBaseline[0],
      { kind: "nodes", id: "b", version: 2, data: null },
    ]);
  });

  it("reports remote graph changes even if the later Boneyard sync fails", async () => {
    setSyncKey("test-graph");
    const pulled: GraphNode = { id: "new", type: "scene", title: "Pulled" };
    const storage = new MemorySyncStorageAdapter();
    const result = await executeSync(
      async () => true,
      storage,
      async (url) =>
        url === "/api/sync"
          ? Response.json({
              ok: true,
              protocol: 2,
              records: [{ kind: "nodes", id: pulled.id, data: pulled, version: 1 }],
            })
          : Response.json({ ok: false }, { status: 503 }),
    );
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Writing synced");
    expect(result.pulledNodes).toEqual([pulled]);
    expect(await storage.getNodes()).toEqual([pulled]);
  });

  it("a delayed cloud response cannot roll the graph or its baseline back", async () => {
    const live: GraphNode = { id: "a", type: "scene", title: "Newest" };
    const latest: CloudRecord = { kind: "nodes", id: "a", version: 5, data: live };
    const storage = new MemorySyncStorageAdapter({ nodes: [live], baseline: [latest] });
    const result = await storage.applyCloudGraph({
      records: [{ ...latest, version: 3, data: null }],
      sentNodes: [live],
      sentEdges: [],
    });
    expect(result.deleted).toBe(false);
    expect(await storage.getNodes()).toEqual([live]);
    expect(await storage.getBaseline()).toEqual([latest]);
  });
});

describe("sync conflict resolution (MemorySyncStorageAdapter seam)", () => {
  it("retrieves recorded conflicts and attaches current local state", async () => {
    const localNode: GraphNode = {
      id: "node-1",
      type: "scene",
      title: "Local Title",
    };
    const cloudConflict: CloudConflict = {
      kind: "nodes",
      id: "node-1",
      version: 2,
      data: {
        id: "node-1",
        type: "scene",
        title: "Cloud Title",
      },
    };

    const storage = new MemorySyncStorageAdapter({
      nodes: [localNode],
      conflicts: [cloudConflict],
    });

    const conflicts = await getSyncConflicts(storage);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]!.id).toBe("node-1");
    expect((conflicts[0]!.local as GraphNode).title).toBe("Local Title");
    expect((conflicts[0]!.data as GraphNode).title).toBe("Cloud Title");
  });

  it("resolves conflicts favoring local state without mutating local nodes", async () => {
    const localNode: GraphNode = {
      id: "node-1",
      type: "scene",
      title: "Local Kept Title",
    };
    const cloudConflict: CloudConflict = {
      kind: "nodes",
      id: "node-1",
      version: 5,
      data: {
        id: "node-1",
        type: "scene",
        title: "Cloud Discarded Title",
      },
    };

    const storage = new MemorySyncStorageAdapter({
      nodes: [localNode],
      conflicts: [cloudConflict],
    });

    await resolveSyncConflicts("local", storage);

    // Local nodes untouched
    const nodes = await storage.getNodes();
    expect(nodes).toHaveLength(1);
    expect(nodes[0]!.title).toBe("Local Kept Title");

    // Conflicts cleared
    const remainingConflicts = await storage.getConflicts();
    expect(remainingConflicts).toHaveLength(0);

    // Baseline updated with the cloud version
    const baseline = await storage.getBaseline();
    expect(baseline).toHaveLength(1);
    expect(baseline[0]!.version).toBe(5);
  });

  it("resolves conflicts favoring cloud state by updating local nodes and clearing conflicts", async () => {
    const localNode: GraphNode = {
      id: "node-2",
      type: "scene",
      title: "Old Local Title",
    };
    const cloudConflict: CloudConflict = {
      kind: "nodes",
      id: "node-2",
      version: 3,
      data: {
        id: "node-2",
        type: "scene",
        title: "Accepted Cloud Title",
      },
    };

    const storage = new MemorySyncStorageAdapter({
      nodes: [localNode],
      conflicts: [cloudConflict],
    });

    await resolveSyncConflicts("cloud", storage);

    // Local node overwritten with cloud data
    const nodes = await storage.getNodes();
    expect(nodes).toHaveLength(1);
    expect(nodes[0]!.title).toBe("Accepted Cloud Title");

    // Conflicts cleared
    const remainingConflicts = await storage.getConflicts();
    expect(remainingConflicts).toHaveLength(0);
  });
});
