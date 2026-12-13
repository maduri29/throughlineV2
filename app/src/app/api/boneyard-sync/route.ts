import { getTursoClient } from "../../../lib/turso";
import { parseRevisions, validateHistory } from "../../../data/boneyard/validation";
import { withWriteTx } from "../../../lib/account-registry";
import { jsonError, readSyncBody, requireIdentity } from "../../../lib/auth-server";

const T = "account_sync_boneyard";

export async function POST(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const client = getTursoClient();
  if (!client) return jsonError("Cloud sync is not configured.", 503);
  try {
    const body = await readSyncBody(request);
    if (body instanceof Response) return body;
    if (!body || typeof body !== "object" || !("revisions" in body))
      return jsonError("Invalid Boneyard sync request.", 400);
    const revisions = parseRevisions(body.revisions);
    const key = identity.syncKey;
    await client.execute(
      `CREATE TABLE IF NOT EXISTS ${T} (sync_key TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (sync_key, id))`,
    );
    return await withWriteTx(client, async (tx) => {
      const { rows } = await tx.execute({
        sql: `SELECT id, data FROM ${T} WHERE sync_key = ?`,
        args: [key],
      });
      const existing = new Map(rows.map((r) => [String(r.id), String(r.data)]));
      for (const revision of revisions) {
        const encoded = JSON.stringify(revision);
        const prior = existing.get(revision.id);
        if (prior && prior !== encoded)
          return jsonError(
            "A revision ID has conflicting content. Export a backup before retrying.",
            409,
          );
        if (!prior)
          await tx.execute({
            sql: `INSERT INTO ${T} (sync_key, id, data) VALUES (?, ?, ?)`,
            args: [key, revision.id, encoded],
          });
        existing.set(revision.id, encoded);
      }
      const merged = parseRevisions([...existing.values()].map((v) => JSON.parse(v)));
      validateHistory(merged);
      return Response.json({ ok: true, boneyardProtocol: 1, revisions: merged });
    });
  } catch (error) {
    return jsonError(
      error instanceof SyntaxError
        ? "Invalid JSON."
        : "Boneyard sync could not complete. Your local ideas are still available.",
      400,
    );
  }
}
