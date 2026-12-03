// Normalized IndexedDB access for ADR-0001 (build-phase adapter that replaces the
// scaffold's idb-keyval blob). Five object stores, one database.
// Keep the original storage namespace: the Story Lane rename must preserve existing work.
import { workspaceDatabaseName } from "./account";
const VERSION = 3;

export type StoreName = "nodes" | "edges" | "meta" | "history" | "files" | "boneyard";

let dbp: Promise<IDBDatabase> | null = null;

function createStores(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains("boneyard")) {
    const ideas = db.createObjectStore("boneyard", { keyPath: "id" });
    ideas.createIndex("entityId", "entityId");
    ideas.createIndex("kind", "kind");
  }
  if (!db.objectStoreNames.contains("nodes")) db.createObjectStore("nodes", { keyPath: "id" });
  if (!db.objectStoreNames.contains("edges")) db.createObjectStore("edges", { keyPath: "id" });
  if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "key" });
  if (!db.objectStoreNames.contains("history"))
    db.createObjectStore("history", { keyPath: "projectId" });
  // v2: attachment bytes. Separate store because they are large, opaque and
  // deliberately excluded from the exported/synced graph (data/files.ts).
  if (!db.objectStoreNames.contains("files")) db.createObjectStore("files", { keyPath: "id" });
}

function watch(db: IDBDatabase, forget: () => void): IDBDatabase {
  // Both paths must clear the cache. Closing without forgetting is what turned a
  // recoverable event into a permanently dead app.
  db.onversionchange = () => {
    db.close();
    forget();
  };
  db.onclose = forget;
  return db;
}

/** Open at the requested version, or at whatever exists when unspecified. */
function request(version: number | undefined): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const name = workspaceDatabaseName();
    const req = version === undefined ? indexedDB.open(name) : indexedDB.open(name, version);
    req.onupgradeneeded = () => createStores(req.result);
    // An upgrade cannot proceed while another tab holds the old version open,
    // and the default is to wait forever in silence — the app never finishes
    // loading, with nothing on screen to explain why.
    let blocked = false;
    req.onblocked = () => {
      blocked = true;
      reject(
        new Error(
          "Story Lane is open in another tab running an older version. Close the other tabs and reload.",
        ),
      );
    };
    req.onsuccess = () => {
      if (blocked) req.result.close();
      else resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  });
}

function open(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  const opening = request(VERSION)
    .catch((err: unknown) => {
      // Reopen a newer database at its current version without discarding the
      // shared pending promise: concurrent callers must share the fallback.
      if (err instanceof DOMException && err.name === "VersionError") return request(undefined);
      throw err;
    })
    .then(
      (db) => watch(db, forget),
      (err: unknown) => {
        forget();
        throw err;
      },
    );
  function forget(): void {
    if (dbp === opening) dbp = null;
  }
  dbp = opening;
  return opening;
}

/** Retry only if a stale handle fails to BEGIN the transaction. */
async function withTransaction<T>(
  stores: StoreName | StoreName[],
  mode: IDBTransactionMode,
  use: (tx: IDBTransaction) => Promise<T>,
): Promise<T> {
  const opening = open();
  const db = await opening;
  let tx: IDBTransaction;
  try {
    tx = db.transaction(stores, mode);
  } catch (err) {
    if (
      !(err instanceof DOMException) ||
      (err.name !== "InvalidStateError" && err.name !== "NotFoundError")
    ) {
      throw err;
    }
    // Only retire the handle this call actually used; concurrent retries share
    // a replacement. Closing a handle allows its active transactions to finish.
    if (dbp === opening) {
      dbp = null;
      db.close();
    }
    tx = (await open()).transaction(stores, mode);
  }
  // Enqueue synchronously after starting the transaction, never in a later task.
  return use(tx);
}

function run<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  fn: (os: IDBObjectStore) => IDBRequest | void,
): Promise<T> {
  return withTransaction(
    store,
    mode,
    (tx) =>
      new Promise<T>((resolve, reject) => {
        const req = fn(tx.objectStore(store));
        tx.oncomplete = () => resolve(req?.result as T);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      }),
  );
}

export function dbGetAll<T>(store: StoreName): Promise<T[]> {
  return run<T[]>(store, "readonly", (os) => os.getAll());
}

export function dbGet<T>(store: StoreName, key: string): Promise<T | undefined> {
  return run<T | undefined>(store, "readonly", (os) => os.get(key));
}

export async function dbPut(store: StoreName, records: unknown[]): Promise<void> {
  if (records.length === 0) return;
  await run(store, "readwrite", (os) => {
    for (const r of records) os.put(r);
  });
}

export async function dbDelete(store: StoreName, keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await run(store, "readwrite", (os) => {
    for (const k of keys) os.delete(k);
  });
}

/** Commit related records together; callers enqueue requests synchronously. */
export function dbTransaction(
  stores: StoreName[],
  enqueue: (tx: IDBTransaction) => void,
): Promise<void> {
  return withTransaction(
    stores,
    "readwrite",
    (tx) =>
      new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("Could not save changes."));
        tx.onabort = () => reject(tx.error ?? new Error("Save was interrupted."));
        try {
          enqueue(tx);
        } catch (error) {
          tx.abort();
          reject(error);
        }
      }),
  );
}

type MetaRec = { key: string; value: unknown };

export async function metaGet<T>(key: string): Promise<T | undefined> {
  const rec = await dbGet<MetaRec>("meta", key);
  return rec?.value as T | undefined;
}

export async function metaSet(key: string, value: unknown): Promise<void> {
  await dbPut("meta", [{ key, value }]);
}
