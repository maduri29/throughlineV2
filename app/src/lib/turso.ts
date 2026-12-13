import { createClient, type Client } from "@libsql/client";

let clientInstance: Client | null = null;
let initialized = false;

export const isTursoConfigured = () =>
  Boolean(process.env.TURSO_DATABASE_URL && process.env.TURSO_AUTH_TOKEN);

export function getTursoClient(): Client | null {
  if (!isTursoConfigured()) return null;
  return (clientInstance ??= createClient({
    url: process.env.TURSO_DATABASE_URL!,
    authToken: process.env.TURSO_AUTH_TOKEN!,
  }));
}

export async function ensureTursoSchema(client: Client): Promise<void> {
  if (initialized) return;
  await client.batch(
    ["nodes", "edges"].flatMap((kind) => [
      `CREATE TABLE IF NOT EXISTS account_sync_${kind} (id TEXT NOT NULL, sync_key TEXT NOT NULL, type TEXT NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (sync_key, id));`,
      `CREATE INDEX IF NOT EXISTS idx_account_sync_${kind}_key ON account_sync_${kind} (sync_key, updated_at);`,
    ]),
  );
  initialized = true;
}
