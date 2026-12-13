import { createClient, type Client, type InValue, type Transaction } from "@libsql/client";
import { getTursoClient, isTursoConfigured } from "./turso";
import { ACCOUNT_LIMIT, parseAccounts, type Account } from "./account-policy";

export class AccountRegistrationError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const T = "throughline_accounts";
const q = (ex: Client | Transaction, sql: string, args?: InValue[]) =>
  ex.execute(args ? { sql, args } : sql);

export async function withWriteTx<T>(client: Client, fn: (tx: Transaction) => Promise<T>) {
  const tx = await client.transaction("write");
  try {
    const result = await fn(tx);
    await (result instanceof Response && !result.ok ? tx.rollback() : tx.commit());
    return result;
  } catch (error) {
    await tx.rollback();
    throw error;
  } finally {
    tx.close();
  }
}

/** A write transaction serializes seat allocation, including concurrent sign-ups. */
export class AccountRegistry {
  constructor(
    private client: Client,
    private seeds: Account[] = [],
  ) {}

  private async insert(tx: Transaction, account: Account, fullMessage: string) {
    const count = Number((await q(tx, `SELECT COUNT(*) AS count FROM ${T}`)).rows[0]?.count);
    if (count >= ACCOUNT_LIMIT) throw new AccountRegistrationError(fullMessage, 409);
    await q(tx, `INSERT INTO ${T} (uid, email, username, created_at) VALUES (?, ?, ?, ?)`, [
      account.uid,
      account.email.toLowerCase(),
      account.username ?? null,
      Date.now(),
    ]);
  }

  async initialize(): Promise<void> {
    await q(
      this.client,
      `CREATE TABLE IF NOT EXISTS ${T} (uid TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, username TEXT UNIQUE COLLATE NOCASE, created_at INTEGER NOT NULL)`,
    );
    await withWriteTx(this.client, async (tx) => {
      for (const account of this.seeds) {
        const { rows } = await q(tx, `SELECT uid FROM ${T} WHERE uid = ?`, [account.uid]);
        if (!rows.length)
          await this.insert(tx, account, "This workspace already has five accounts.");
      }
    });
  }

  async find(login: string): Promise<Account | undefined> {
    await this.initialize();
    const key = login.trim().toLowerCase();
    const { rows } = await q(
      this.client,
      `SELECT uid, email, username FROM ${T} WHERE email = ? OR username = ?`,
      [key, key],
    );
    const row = rows[0];
    return row
      ? {
          uid: String(row.uid),
          email: String(row.email),
          username: row.username ? String(row.username) : undefined,
        }
      : undefined;
  }

  async member(uid: string, email: string): Promise<boolean> {
    await this.initialize();
    const { rows } = await q(this.client, `SELECT uid FROM ${T} WHERE uid = ? AND email = ?`, [
      uid,
      email.toLowerCase(),
    ]);
    return rows.length === 1;
  }

  async count(): Promise<number> {
    await this.initialize();
    const { rows } = await q(this.client, `SELECT COUNT(*) AS count FROM ${T}`);
    return Number(rows[0]?.count ?? 0);
  }

  async register(account: Account): Promise<void> {
    await this.initialize();
    await withWriteTx(this.client, async (tx) => {
      const { rows } = await q(
        tx,
        `SELECT uid FROM ${T} WHERE uid = ? OR email = ? OR username = ?`,
        [account.uid, account.email, account.username ?? null],
      );
      if (rows.length)
        throw new AccountRegistrationError(
          "An account with this email or username already exists. Sign in instead.",
          409,
        );
      await this.insert(
        tx,
        account,
        "All five account spaces are filled. Contact the workspace owner.",
      );
    });
  }
}

let localClient: Client | undefined;
export const registryConfigured = () =>
  isTursoConfigured() || process.env.NODE_ENV !== "production";

export function getAccountRegistry(): AccountRegistry | null {
  const client =
    getTursoClient() ??
    (process.env.NODE_ENV !== "production"
      ? (localClient ??= createClient({ url: "file:.throughline-accounts.db" }))
      : null);
  return client
    ? new AccountRegistry(client, parseAccounts(process.env.THROUGHLINE_ACCOUNTS))
    : null;
}
