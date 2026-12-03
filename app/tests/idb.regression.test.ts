import { afterEach, beforeEach, expect, test } from "bun:test";
import { dbGetAll, dbTransaction } from "../src/data/idb";

type FakeOpen = {
  version: number | undefined;
  result?: FakeDb;
  error?: DOMException;
  onblocked?: () => void;
  onerror?: () => void;
  onsuccess?: () => void;
};
type FakeDb = {
  onclose?: () => void;
  onversionchange?: () => void;
  closes: number;
  close(): void;
  transaction(): FakeTx;
};
type FakeTx = {
  oncomplete?: () => void;
  onabort?: () => void;
  error?: DOMException;
  abort(): void;
  objectStore(): { getAll(): { result: string[] } };
};

const requests: FakeOpen[] = [];
const connections: FakeDb[] = [];
const originalIdb = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");

beforeEach(() => {
  Object.defineProperty(globalThis, "indexedDB", {
    configurable: true,
    value: {
      open(_name: string, version?: number) {
        const request = { version };
        requests.push(request);
        return request;
      },
    },
  });
});

afterEach(() => {
  for (const db of connections) db.onclose?.();
  requests.length = 0;
  connections.length = 0;
  if (originalIdb) Object.defineProperty(globalThis, "indexedDB", originalIdb);
  else Reflect.deleteProperty(globalThis, "indexedDB");
});

function completeOpen(request: FakeOpen, data: string[] = [], shouldFailBegin = () => false) {
  const db: FakeDb = {
    closes: 0,
    close() {
      this.closes += 1;
    },
    transaction() {
      if (shouldFailBegin()) throw new DOMException("stale", "InvalidStateError");
      let aborted = false;
      const tx: FakeTx = {
        abort() {
          aborted = true;
          queueMicrotask(() => tx.onabort?.());
        },
        objectStore() {
          return { getAll: () => ({ result: data }) };
        },
      };
      setTimeout(() => {
        if (!aborted) tx.oncomplete?.();
      });
      return tx;
    },
  };
  connections.push(db);
  request.result = db;
  request.onsuccess?.();
  return db;
}

async function drain() {
  for (let step = 0; step < 15; step++) await Promise.resolve();
}

test("blocked open rejects promptly and closes a connection opened after rejection", async () => {
  const blocked = dbGetAll("nodes");
  requests[0]!.onblocked?.();
  await expect(blocked).rejects.toThrow("another tab");
  const fresh = dbGetAll("nodes");
  const wanted = completeOpen(requests[1]!, ["fresh"]);
  const late = completeOpen(requests[0]!, ["late"]);
  expect(await fresh).toEqual(["fresh"]);
  expect(late.closes).toBe(1);
  expect(late.onclose).toBeUndefined();
  expect(wanted.closes).toBe(0);
});

test("concurrent readers share the latest-version fallback while it is pending", async () => {
  const first = dbGetAll("nodes");
  const older = requests[0]!;
  older.error = new DOMException("higher version", "VersionError");
  older.onerror?.();
  await drain();
  const second = dbGetAll("nodes");
  const versions = requests.map((request) => request.version);
  for (const request of requests.slice(1)) completeOpen(request, ["newer database"]);
  expect(await Promise.all([first, second])).toEqual([["newer database"], ["newer database"]]);
  expect(versions).toEqual([3, undefined]);
});

test("a stale handle is retried at transaction begin only, without replaying callbacks", async () => {
  let stale = false;
  const first = dbGetAll("nodes");
  const old = completeOpen(requests[0]!, [], () => stale);
  await first;
  stale = true;
  let callbacks = 0;
  const transaction = dbTransaction(["nodes", "edges"], () => {
    callbacks++;
  });
  // Capture rejection before yielding so the historical failure is a test assertion.
  const result = transaction.then(
    () => null,
    (error: unknown) => error,
  );
  await drain();
  expect(requests).toHaveLength(2);
  const fresh = completeOpen(requests[1]!, ["fresh"]);
  expect(await result).toBeNull();
  expect(callbacks).toBe(1);
  // A late close from the old handle must not invalidate the replacement.
  old.onclose?.();
  expect(await dbGetAll("nodes")).toEqual(["fresh"]);
  expect(requests).toHaveLength(2);
  expect(fresh.closes).toBe(0);
  const expected = new DOMException("callback failed", "InvalidStateError");
  await expect(
    dbTransaction(["nodes"], () => {
      callbacks++;
      throw expected;
    }),
  ).rejects.toBe(expected);
  expect(callbacks).toBe(2);
  expect(requests).toHaveLength(2);
});
