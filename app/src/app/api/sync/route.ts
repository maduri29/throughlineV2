import { ensureTursoSchema, getTursoClient, isTursoConfigured } from "../../../lib/turso";
import { withWriteTx } from "../../../lib/account-registry";
import { jsonError, noStore, readSyncBody, requireIdentity } from "../../../lib/auth-server";
import {
  type CloudChange,
  type CloudRecord,
  recordKey,
  sameContent,
} from "../../../data/sync-protocol";

const KINDS = ["nodes", "edges"] as const;
const fail = (error: string, status: number, extra?: Record<string, unknown>) =>
  jsonError(error, status, { ok: false, ...extra });

const isValidChange = (r: CloudChange) =>
  Boolean(
    r &&
    (r.kind === "nodes" || r.kind === "edges") &&
    typeof r.id === "string" &&
    r.id &&
    Number.isSafeInteger(r.baseVersion) &&
    r.baseVersion >= 0 &&
    (r.data === null ||
      (r.data &&
        typeof r.data === "object" &&
        r.data.id === r.id &&
        typeof r.data.type === "string")),
  );

const parseChanges = (body: Record<string, unknown>): CloudChange[] | null => {
  if (body.protocol === 2) return body.changes as CloudChange[];
  if (
    (body.pushNodes !== undefined && !Array.isArray(body.pushNodes)) ||
    (body.pushEdges !== undefined && !Array.isArray(body.pushEdges))
  )
    return null;
  const legacy = (kind: "nodes" | "edges", list: unknown) =>
    ((list as CloudRecord["data"][] | undefined) ?? []).map((data) => ({
      kind,
      id: data?.id as string,
      data,
      baseVersion: 0,
    }));
  return [...legacy("nodes", body.pushNodes), ...legacy("edges", body.pushEdges)];
};

export async function GET(req: Request) {
  const identity = await requireIdentity(req);
  if (identity instanceof Response) return identity;
  const down = (reason: string, status = 200) =>
    Response.json({ configured: false, provider: "Turso", reason }, { status });
  if (!isTursoConfigured()) return down("Cloud storage has not been connected.");
  try {
    await getTursoClient()!.execute("SELECT 1");
    return noStore({ configured: true, provider: "Turso", protocol: 2 });
  } catch {
    return down("Cloud storage could not be reached. Your local work is safe.", 503);
  }
}

export async function POST(req: Request) {
  const identity = await requireIdentity(req);
  if (identity instanceof Response) return identity;
  const client = getTursoClient();
  if (!client)
    return fail("Cloud storage has not been connected. Your work remains on this device.", 503);
  let body: Record<string, unknown>;
  try {
    const parsed = await readSyncBody(req, { ok: false });
    if (parsed instanceof Response) return parsed;
    if (!parsed || typeof parsed !== "object") throw new Error();
    body = parsed as Record<string, unknown>;
  } catch {
    return fail("Invalid sync request.", 400);
  }
  const changes = parseChanges(body);
  if (changes === null) return fail("Invalid sync request.", 400);
  if (
    !Array.isArray(changes) ||
    !changes.every(isValidChange) ||
    new Set(changes.map(recordKey)).size !== changes.length
  )
    return fail("Invalid sync changes.", 400);
  try {
    await ensureTursoSchema(client);
    return await withWriteTx(client, async (tx) => {
      const existing = new Map<string, CloudRecord>();
      for (const kind of KINDS) {
        const { rows } = await tx.execute({
          sql: `SELECT id, type, data, updated_at FROM account_sync_${kind} WHERE sync_key = ?`,
          args: [identity.syncKey],
        });
        for (const row of rows) {
          const rec: CloudRecord = {
            kind,
            id: String(row.id),
            data: row.type === "__deleted" ? null : JSON.parse(String(row.data)),
            version: Number(row.updated_at),
          };
          existing.set(recordKey(rec), rec);
        }
      }
      const conflicts = changes.flatMap((c) => {
        const remote = existing.get(recordKey(c));
        return (remote?.version ?? 0) !== c.baseVersion &&
          !sameContent(remote?.data ?? null, c.data)
          ? [{ ...(remote ?? { kind: c.kind, id: c.id, data: null, version: 0 }), local: c.data }]
          : [];
      });
      if (conflicts.length)
        return fail(
          "Another device changed this work. Both versions are preserved. Resolve the differences in your profile.",
          409,
          { protocol: 2, conflicts },
        );
      for (const c of changes) {
        const old = existing.get(recordKey(c));
        if (old && sameContent(old.data, c.data)) continue;
        const rec: CloudRecord = {
          kind: c.kind,
          id: c.id,
          data: c.data,
          version: (old?.version ?? 0) + 1,
        };
        await tx.execute({
          sql: `INSERT OR REPLACE INTO account_sync_${c.kind} (id, sync_key, type, data, updated_at) VALUES (?, ?, ?, ?, ?)`,
          args: [
            rec.id,
            identity.syncKey,
            rec.data?.type ?? "__deleted",
            JSON.stringify(rec.data),
            rec.version,
          ],
        });
        existing.set(recordKey(rec), rec);
      }
      const merged = [...existing.values()];
      const pull = (k: "nodes" | "edges") =>
        merged.filter((r) => r.kind === k && r.data !== null).map((r) => r.data);
      return Response.json({
        ok: true,
        protocol: 2,
        syncedAt: Date.now(),
        records: merged,
        pulledNodes: pull("nodes"),
        pulledEdges: pull("edges"),
      });
    });
  } catch {
    return fail("Cloud sync could not complete. Your local work is safe. Try again.", 503);
  }
}
