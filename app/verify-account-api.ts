/** Route integration assertions with synthetic identities and an in-memory SQL database. */
import { mock } from "bun:test";
import { createClient } from "@libsql/client";
import { createChecker } from "./verify-harness";

const sql = createClient({ url: "file::memory:" });
const realTurso = await import("./src/lib/turso");
const tursoMock = {
  getTursoClient: () => sql,
  isTursoConfigured: () => true,
  ensureTursoSchema: realTurso.ensureTursoSchema,
};
mock.module("./src/lib/turso", () => tursoMock);
const user = (uid: string, email = `${uid}@example.com`) => ({ uid, email });
const verifyIdToken = async (tok: string) => {
  if (tok === "imposter") return user("different-uid", "alice@example.com");
  if (["alice", "bob", "outsider"].includes(tok) || tok.startsWith("new-")) return user(tok);
  throw new Error("Invalid token");
};
mock.module("firebase-admin/auth", () => ({ getAuth: () => ({ verifyIdToken }) }));
const invite = "fixture-invitation-code";
process.env.NEXT_PUBLIC_FIREBASE_API_KEY = "test-client-key";
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = "test-project";
process.env.THROUGHLINE_INVITE_CODE = invite;
const seeded = ["alice", "bob"].map((u) => ({ username: u, ...user(u) }));
process.env.THROUGHLINE_ACCOUNTS = JSON.stringify(seeded);
const graph = await import("./src/app/api/sync/route");
const ideas = await import("./src/app/api/boneyard-sync/route");
const login = await import("./src/app/api/auth/login/route");
const access = await import("./src/app/api/auth/access/route");
const invites = await import("./src/app/api/auth/invitations/route");
const registration = await import("./src/app/api/auth/register/route");
const { check: c, stats } = createChecker();
const req = (tok?: string, body?: unknown) => {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (tok) headers.Authorization = `Bearer ${tok}`;
  const init: RequestInit = { method: body === undefined ? "GET" : "POST", headers };
  if (body !== undefined) init.body = JSON.stringify(body);
  return new Request("http://localhost/api/sync", init);
};
const is = async (name: string, p: Promise<Response>, code: number) =>
  c(name, (await p).status === code);
const j = (p: Promise<Response>) => p.then((r) => r.json());
const v2 = (tok: string, changes: unknown[] = []) => graph.POST(req(tok, { protocol: 2, changes }));
const reg = (tok: string, username: string, inviteCode = invite) =>
  registration.POST(req(tok, { username, inviteCode }));
type Rec = { kind: string; id: string; data: any; version: number };
const nodeRec = (d: { records: Rec[] }) => d.records.find((r) => r.kind === "nodes")!;
const ideaVal = { id: "same-idea-id", body: "Private idea", original: "Private idea", tags: [] };
const ideaMeta = { pinned: false, disposition: "active", createdAt: 123, updatedAt: 123 };
const revBase = {
  id: "same-revision-id",
  entityId: "same-idea-id",
  kind: "idea",
  parents: [],
  at: 123,
};
const ideaRev = (title: string) => ({ ...revBase, value: { ...ideaVal, ...ideaMeta, title } });
try {
  await is("anonymous invitation access denied", invites.GET(req()), 401);
  const nonOwner = await invites.GET(req("bob"));
  const noD = await nonOwner.json();
  const nonOwnerOk = nonOwner.status === 200 && noD.owner === false && !("code" in noD);
  c("non-owner cannot see invitation secret", nonOwnerOk);
  await is("unregistered invitation access denied", invites.GET(req("outsider")), 403);
  const ownerInv = await invites.GET(req("alice"));
  const inv = await ownerInv.json();
  const invOk =
    ownerInv.status === 200 && inv.code === invite && inv.remaining === 3 && inv.limit === 5;
  c("owner can view code and remaining seats", invOk);
  const noStore = ownerInv.headers.get("Cache-Control") === "no-store";
  c("invitation secret response cannot be cached", noStore);
  await is("anonymous graph read denied", graph.GET(req()), 401);
  await is("anonymous graph write denied", graph.POST(req(undefined, {})), 401);
  await is("anonymous Boneyard write denied", ideas.POST(req(undefined, {})), 401);
  await is("forged identity denied", access.GET(req("forged")), 401);
  await is("uninvited identity denied", access.GET(req("outsider")), 403);
  await is("same email with a different UID denied", access.GET(req("imposter")), 403);
  const alias = await login.POST(req(undefined, { login: " ALICE " }));
  const aliasOk = alias.ok && (await alias.json()).email === "alice@example.com";
  c("username resolves to provisioned email", aliasOk);
  await is("unknown username denied", login.POST(req(undefined, { login: "stranger" })), 403);
  for (const tok of ["alice", "bob"]) {
    const pushNodes = [{ id: "same-node-id", type: "project", title: `${tok}'s story` }];
    const edge = { id: "same-edge-id", type: "relationship", from: "one", to: "two", label: tok };
    const syncKey = tok === "alice" ? "user:bob" : "user:alice";
    const saved = await graph.POST(req(tok, { syncKey, pushNodes, pushEdges: [edge] }));
    c(`${tok} can save private graph`, saved.ok);
  }
  for (const tok of ["alice", "bob"]) {
    const g = await j(graph.POST(req(tok, { syncKey: "user:someone-else", lastSyncedAt: 0 })));
    const okNode = g.pulledNodes.length === 1 && g.pulledNodes[0].title === `${tok}'s story`;
    const okEdge = g.pulledEdges.length === 1 && g.pulledEdges[0].label === tok;
    c(`${tok} receives only their own story with a colliding ID`, okNode);
    c(`${tok} receives only their own edge with a colliding ID`, okEdge);
    const revBody = { syncKey: "user:someone-else", revisions: [ideaRev(tok)] };
    c(`${tok} can save a private Boneyard revision`, (await ideas.POST(req(tok, revBody))).ok);
  }
  for (const tok of ["alice", "bob"]) {
    const b = await j(ideas.POST(req(tok, { syncKey: "user:someone-else", revisions: [] })));
    const okBy = b.revisions.length === 1 && b.revisions[0].value.title === tok;
    c(`${tok} receives only their own Boneyard`, okBy);
  }
  const orig = nodeRec(await j(v2("alice")));
  const newer = { ...orig.data, title: "Newer cloud edit" };
  const upd = { kind: "nodes", id: orig.id, data: newer, baseVersion: orig.version };
  const fresh = await v2("alice", [upd]);
  c("version-aware edit succeeds from its original cloud version", fresh.ok);
  const updated = nodeRec(await fresh.json());
  const stale = await v2("alice", [{ ...upd, data: { ...orig.data, title: "Stale device edit" } }]);
  const cf = (await stale.json()).conflicts[0];
  const cfTitles = cf.data.title === "Newer cloud edit" && cf.local.title === "Stale device edit";
  c("stale device cannot overwrite newer cloud writing", stale.status === 409 && cfTitles);
  c("unchanged retry is idempotent", (await v2("alice", [upd])).ok);
  const badKind = v2("alice", [{ ...upd, kind: "injected_table" }]);
  await is("sync rejects malformed record kinds", badKind, 400);
  const delChange = { kind: "nodes", id: orig.id, data: null, baseVersion: updated.version };
  const delRes = await v2("alice", [delChange]);
  const tomb = nodeRec(await delRes.json());
  c("deletion is retained as a cloud tombstone", delRes.ok && tomb.data === null);
  await is("older device cannot resurrect a deleted story", v2("alice", [upd]), 409);
  const bobTitle = nodeRec(await j(v2("bob"))).data.title;
  c("other user's colliding story remains intact after deletion", bobTitle === "bob's story");
  const restore = await v2("alice", [{ ...upd, baseVersion: tomb.version }]);
  c("explicit conflict resolution can restore a story with the latest version", restore.ok);
  const before = nodeRec(await restore.json());
  const extraData = { id: "must-not-save", type: "project", title: "Uncommitted" };
  const cfChange = { ...upd, baseVersion: 0, data: { ...orig.data, title: "Conflict" } };
  const extraChange = { kind: "nodes", id: "must-not-save", data: extraData, baseVersion: 0 };
  const atomic = await v2("alice", [cfChange, extraChange]);
  const after = await j(v2("alice"));
  const noExtra = !after.records.some((r: Rec) => r.id === "must-not-save");
  const rolledBack = atomic.status === 409 && noExtra && nodeRec(after).version === before.version;
  c("conflicting graph upload rolls back its whole transaction", rolledBack);
  const wrongInvite = reg("outsider", "new-user", "wrong");
  await is("registration rejects a wrong invitation code", wrongInvite, 403);
  await is("registration rejects forged Firebase identity", reg("forged", "new-user"), 401);
  for (const tok of ["outsider", "new-four", "new-five"]) {
    await is(`${tok} can create their own account`, reg(tok, tok), 201);
    c(`${tok} can access their own private workspace`, (await access.GET(req(tok))).ok);
  }
  await is("sixth account is rejected by server", reg("new-six", "new-six"), 409);
  await is("duplicate account is rejected", reg("outsider", "outsider"), 409);
  const regLogin = await j(login.POST(req(undefined, { login: "new-four" })));
  c("registered username can be used for login", regLogin.email === "new-four@example.com");
  const raceSql = createClient({ url: "file::memory:" });
  try {
    const { AccountRegistry } = await import("./src/lib/account-registry");
    const registry = new AccountRegistry(raceSql);
    const add = (u: string) => registry.register({ username: u, ...user(u) });
    for (let i = 0; i < 4; i++) await add(`seed-${i}`);
    const attempts = await Promise.allSettled([add("race-one"), add("race-two")]);
    const wonOne = attempts.filter((i) => i.status === "fulfilled").length === 1;
    c("concurrent signups cannot exceed five accounts", (await registry.count()) === 5 && wonOne);
  } finally {
    raceSql.close();
  }
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY = "";
  await is("missing account setup fails closed", graph.GET(req("alice")), 503);
  const n = stats.passed;
  console.log(`${n}/${n} account API assertions passed (Firebase verification mocked; SQL real).`);
} finally {
  sql.close();
}
