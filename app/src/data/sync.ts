import type { GraphEdge, GraphNode } from "../types";
import { parseRevisions } from "./boneyard/validation";
import { accountStorageKey, getWorkspaceAccount, isLocalStudio } from "./account";
import { authenticatedFetch } from "../lib/auth-client";
import { getSyncStorage, type SyncStorageAdapter } from "./syncStorage";
import {
  changedRecords,
  recordKey,
  sameContent,
  type CloudConflict,
  type CloudRecord,
} from "./sync-protocol";

const SYNC_KEY_STORAGE = "throughline.sync_key";
const LAST_SYNCED_STORAGE = "throughline.last_synced_at";

type SyncResult = {
  ok: boolean;
  message: string;
  pulledNodes: GraphNode[];
  pulledEdges: GraphEdge[];
  deleted?: boolean;
};

const fail = (message: string, extra?: Partial<SyncResult>): SyncResult => ({
  ok: false,
  message,
  pulledNodes: [],
  pulledEdges: [],
  ...extra,
});

const postJson = (url: string, body: unknown) =>
  authenticatedFetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const indexGraph = (nodes: GraphNode[], edges: GraphEdge[]) =>
  new Map<string, GraphNode | GraphEdge>([
    ...nodes.map((n) => [`nodes:${n.id}`, n] as const),
    ...edges.map((e) => [`edges:${e.id}`, e] as const),
  ]);

async function applyRecordWrites(storage: SyncStorageAdapter, records: CloudRecord[]) {
  const putNodes: GraphNode[] = [];
  const putEdges: GraphEdge[] = [];
  const delNodes: string[] = [];
  const delEdges: string[] = [];
  for (const r of records) {
    if (r.data === null) (r.kind === "nodes" ? delNodes : delEdges).push(r.id);
    else if (r.kind === "nodes") putNodes.push(r.data as GraphNode);
    else putEdges.push(r.data as GraphEdge);
  }
  await Promise.all([
    storage.putNodes(putNodes),
    storage.putEdges(putEdges),
    storage.deleteNodes(delNodes),
    storage.deleteEdges(delEdges),
  ]);
}

export async function getSyncConflicts(
  storage: SyncStorageAdapter = getSyncStorage(),
): Promise<CloudConflict[]> {
  return Promise.all(
    (await storage.getConflicts()).map(async (r) => ({
      ...r,
      local: await storage.getNodeOrEdge(r.kind, r.id),
    })),
  );
}

export async function resolveSyncConflicts(
  choice: "local" | "cloud",
  storage: SyncStorageAdapter = getSyncStorage(),
): Promise<void> {
  const [conflicts, baseline] = await Promise.all([
    getSyncConflicts(storage),
    storage.getBaseline(),
  ]);
  const records = new Map(baseline.map((r) => [recordKey(r), r]));
  await storage.saveBackup(`cloud-conflict-backup-${Date.now()}`, conflicts);
  for (const { kind, id, data, version } of conflicts)
    records.set(`${kind}:${id}`, { kind, id, data, version });
  if (choice === "cloud") await applyRecordWrites(storage, conflicts);
  await Promise.all([storage.setBaseline([...records.values()]), storage.setConflicts([])]);
}

function getSyncKey(): string {
  if (isLocalStudio()) return "";
  const uid = getWorkspaceAccount();
  return uid
    ? `user:${uid}`
    : typeof window === "undefined"
      ? ""
      : (localStorage.getItem(SYNC_KEY_STORAGE) ?? "");
}

export function getLastSyncedAt(): number | null {
  if (typeof window === "undefined") return null;
  const num = Number(localStorage.getItem(accountStorageKey(LAST_SYNCED_STORAGE)) ?? Number.NaN);
  return Number.isFinite(num) ? num : null;
}

export async function checkTursoConfigured(): Promise<boolean> {
  try {
    const res = await authenticatedFetch("/api/sync");
    return res.ok && ((await res.json()) as { configured?: boolean }).configured === true;
  } catch {
    return false;
  }
}

async function postSyncWithRetry(changes: unknown): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await postJson("/api/sync", { protocol: 2, changes });
    } catch (err) {
      if (attempt >= 2) throw err;
      await new Promise((r) => setTimeout(r, 100 * 2 ** attempt));
    }
  }
}

export async function executeSync(
  beforeApply?: () => Promise<void>,
  storage: SyncStorageAdapter = getSyncStorage(),
): Promise<SyncResult> {
  try {
    const syncKey = getSyncKey();
    if (!syncKey) return fail("Set a Sync Key to enable cloud sync.");

    const [localNodes, localEdges, baseline] = await Promise.all([
      storage.getNodes(),
      storage.getEdges(),
      storage.getBaseline(),
    ]);
    const res = await postSyncWithRetry(changedRecords(localNodes, localEdges, baseline));
    const data = (await res.json()) as {
      ok: boolean;
      protocol?: number;
      error?: string;
      syncedAt?: number;
      records?: CloudRecord[];
      conflicts?: CloudConflict[];
    };

    if (res.status === 409 && data.conflicts) await storage.setConflicts(data.conflicts);
    if (!res.ok || !data.ok || data.protocol !== 2 || !Array.isArray(data.records))
      return fail(data.error ?? "The server needs the latest sync update.");

    const sent = indexGraph(localNodes, localEdges);
    if (beforeApply) await beforeApply();
    const live = indexGraph(...(await Promise.all([storage.getNodes(), storage.getEdges()])));

    const pulledNodes: GraphNode[] = [];
    const pulledEdges: GraphEdge[] = [];
    const conflicts: CloudConflict[] = [];
    const toApply: CloudRecord[] = [];
    const nextBaseline = new Map(baseline.map((r) => [recordKey(r), r]));
    let deleted = false;

    for (const record of data.records) {
      const key = recordKey(record);
      const before = sent.get(key) ?? null;
      const current = live.get(key) ?? null;
      if (!sameContent(before, current) && !sameContent(before, record.data)) {
        conflicts.push({ ...record, local: current });
        continue;
      }
      nextBaseline.set(key, record);
      if (!sameContent(before, current) || sameContent(current, record.data)) continue;

      toApply.push(record);
      if (record.data === null) deleted = true;
      else if (record.kind === "nodes") pulledNodes.push(record.data as GraphNode);
      else pulledEdges.push(record.data as GraphEdge);
    }

    await Promise.all([
      applyRecordWrites(storage, toApply),
      storage.setBaseline([...nextBaseline.values()]),
      storage.setConflicts(conflicts),
    ]);

    try {
      const ideaRes = await postJson("/api/boneyard-sync", {
        syncKey,
        revisions: await storage.getBoneyardRevisions(),
      });
      const ideaData = (await ideaRes.json()) as {
        ok?: boolean;
        boneyardProtocol?: number;
        revisions?: unknown;
      };
      if (!ideaRes.ok || !ideaData.ok || ideaData.boneyardProtocol !== 1) throw new Error();
      await storage.mergeBoneyardRevisions(parseRevisions(ideaData.revisions));
    } catch {
      return fail(
        "Writing synced, but Boneyard sync could not complete. Your local ideas are preserved. Try again.",
        { pulledNodes, pulledEdges, deleted },
      );
    }

    if (data.syncedAt)
      localStorage.setItem(accountStorageKey(LAST_SYNCED_STORAGE), String(data.syncedAt));
    return {
      ok: conflicts.length === 0,
      deleted,
      message: conflicts.length
        ? "Edits changed during sync. Both versions are preserved; resolve them in your profile."
        : pulledNodes.length || pulledEdges.length
          ? `Synced: received ${pulledNodes.length} update(s) from cloud.`
          : "In sync with cloud.",
      pulledNodes,
      pulledEdges,
    };
  } catch (err) {
    return fail(`Network/sync error: ${String(err)}`);
  }
}
