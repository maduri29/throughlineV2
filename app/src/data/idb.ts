import { workspaceDatabaseName } from "./account";

const VERSION = 3;
export type StoreName = "nodes" | "edges" | "meta" | "history" | "files" | "boneyard";

const STORES: [StoreName, string, string[]?][] = [
  ["boneyard", "id", ["entityId", "kind"]],
  ["nodes", "id"],
  ["edges", "id"],
  ["meta", "key"],
  ["history", "projectId"],
  ["files", "id"],
];
const STALE_ERRORS = new Set(["InvalidStateError", "TransactionInactiveError", "NotFoundError"]);
let dbp: Promise<IDBDatabase> | null = null;
const forget = () => {
  dbp = null;
};

function request(version?: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const name = workspaceDatabaseName();
    const req = version === undefined ? indexedDB.open(name) : indexedDB.open(name, version);
    req.onupgradeneeded = () => {
      for (const [store, keyPath, indexes] of STORES) {
        if (req.result.objectStoreNames.contains(store)) continue;
        const os = req.result.createObjectStore(store, { keyPath });
        for (const idx of indexes ?? []) os.createIndex(idx, idx);
      }
    };
    req.onblocked = () =>
      reject(
        new Error(
          "Story Lane is open in another tab running an older version. Close the other tabs and reload.",
        ),
      );
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        forget();
      };
      db.onclose = forget;
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
}

function open(): Promise<IDBDatabase> {
  return (dbp ??= request(VERSION).catch((err: unknown) => {
    forget();
    if (err instanceof DOMException && err.name === "VersionError") return request();
    throw err;
  }));
}

function execTx<T>(
  db: IDBDatabase,
  stores: StoreName | StoreName[],
  mode: IDBTransactionMode,
  fn: (tx: IDBTransaction) => IDBRequest | void,
  fallbackErr?: [string, string],
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(stores, mode);
    } catch (err) {
      return reject(err instanceof Error ? err : new Error(String(err)));
    }
    tx.onerror = () => reject(tx.error ?? (fallbackErr ? new Error(fallbackErr[0]) : tx.error));
    tx.onabort = () => reject(tx.error ?? (fallbackErr ? new Error(fallbackErr[1]) : tx.error));
    try {
      const req = fn(tx);
      tx.oncomplete = () => resolve(req?.result as T);
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}

async function run<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  fn: (os: IDBObjectStore) => IDBRequest | void,
): Promise<T> {
  const exec = async () => execTx<T>(await open(), store, mode, (tx) => fn(tx.objectStore(store)));
  try {
    return await exec();
  } catch (err) {
    if (!(err instanceof DOMException && STALE_ERRORS.has(err.name))) throw err;
    forget();
    return exec();
  }
}

export const dbGetAll = <T>(store: StoreName): Promise<T[]> =>
  run<T[]>(store, "readonly", (os) => os.getAll());

export const dbGetAllKeys = (store: StoreName): Promise<string[]> =>
  run<IDBValidKey[]>(store, "readonly", (os) => os.getAllKeys()).then((keys) => keys.map(String));

export const dbGet = <T>(store: StoreName, key: string): Promise<T | undefined> =>
  run<T | undefined>(store, "readonly", (os) => os.get(key));

export const dbPut = async (store: StoreName, records: unknown[]): Promise<void> => {
  if (records.length) await run(store, "readwrite", (os) => records.forEach((r) => os.put(r)));
};

export const dbDelete = async (store: StoreName, keys: string[]): Promise<void> => {
  if (keys.length) await run(store, "readwrite", (os) => keys.forEach((k) => os.delete(k)));
};

export async function dbTransaction(
  stores: StoreName[],
  enqueue: (tx: IDBTransaction) => void,
): Promise<void> {
  await execTx<void>(await open(), stores, "readwrite", enqueue, [
    "Could not save changes.",
    "Save was interrupted.",
  ]);
}

export const metaGet = async <T>(key: string): Promise<T | undefined> =>
  (await dbGet<{ key: string; value: unknown }>("meta", key))?.value as T | undefined;

export const metaSet = (key: string, value: unknown): Promise<void> =>
  dbPut("meta", [{ key, value }]);
