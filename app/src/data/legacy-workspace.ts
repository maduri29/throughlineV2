import { dbGetAll, dbTransaction, type StoreName } from "./idb";
import { getWorkspaceAccount } from "./account";

const STORES: StoreName[] = ["nodes", "edges", "meta", "history", "files", "boneyard"];
const CONTENT_STORES: StoreName[] = ["nodes", "edges", "boneyard", "files"];

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Copy deliberately into an empty account; never assign legacy work automatically. */
export async function importLegacyWorkspace(): Promise<void> {
  if (!getWorkspaceAccount()) throw new Error("Sign in before importing local work.");
  const databases = await indexedDB.databases();
  if (!databases.some((db) => db.name === "throughline.v1"))
    throw new Error("There is no previous local workspace on this device.");

  const legacy = await reqPromise(indexedDB.open("throughline.v1"));
  const contents = new Map<StoreName, Record<string, unknown>[]>();
  try {
    for (const store of STORES) {
      contents.set(
        store,
        legacy.objectStoreNames.contains(store)
          ? await reqPromise(legacy.transaction(store).objectStore(store).getAll())
          : [],
      );
    }
  } finally {
    legacy.close();
  }

  if (!contents.get("nodes")?.length && !contents.get("boneyard")?.length)
    throw new Error("There are no stories or ideas in the previous local workspace.");
  for (const store of CONTENT_STORES) {
    if ((await dbGetAll(store)).length)
      throw new Error(
        "Import previous work into an empty account. Export your current work first.",
      );
  }

  await dbTransaction(STORES, (tx) => {
    let pending = CONTENT_STORES.length;
    for (const name of CONTENT_STORES) {
      const req = tx.objectStore(name).count();
      req.onsuccess = () => {
        if (req.result > 0) return tx.abort();
        if (--pending !== 0) return;
        for (const store of STORES)
          for (const rec of contents.get(store) ?? []) tx.objectStore(store).put(rec);
      };
    }
  });
}
