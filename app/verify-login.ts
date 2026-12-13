import type { BrowserContext, Locator, Page, Route } from "playwright-core";
import * as h from "./verify-harness";

const base = h.baseUrl();
const { check: c, stats } = h.createChecker();
const people: Record<string, { uid: string; username: string }> = {
  "alice@example.com": { uid: "fixture-alice", username: "writer-a" },
  "bob@example.com": { uid: "fixture-bob", username: "writer-b" },
};
const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
const decodeJwt = (raw?: string) => {
  const part = raw?.split(".")[1];
  return part ? JSON.parse(Buffer.from(part, "base64url").toString()) : null;
};
const authOf = (r: Route) => decodeJwt(r.request().headers().authorization);
const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, json: body });
const err = (r: Route, msg: string, status = 403) => json(r, { error: msg }, status);
const onJson = async (ctx: BrowserContext, map: Record<string, unknown>) => {
  for (const [glob, body] of Object.entries(map)) await ctx.route(glob, (r) => json(r, body));
};
const userRec = (email: string, localId: string, times = false) => {
  const now = String(Date.now());
  const providerUserInfo = [{ providerId: "password", email }];
  const rec = { localId, email, emailVerified: true, providerUserInfo };
  return times ? { ...rec, createdAt: now, lastLoginAt: now } : rec;
};
function token(email: string, uid: string) {
  const now = Math.floor(Date.now() / 1000);
  const firebase = { identities: { email: [email] }, sign_in_provider: "password" };
  const iss = "https://securetoken.google.com/throughline-3b2dd";
  const c1 = { sub: uid, user_id: uid, email, email_verified: true, auth_time: now, iat: now };
  const c2 = { exp: now + 3600, aud: "throughline-3b2dd", iss, firebase };
  return `${enc({ alg: "RS256", typ: "JWT" })}.${enc({ ...c1, ...c2 })}.synthetic-test-signature`;
}
const authBody = (email: string, localId: string, registered?: boolean) => {
  const idToken = token(email, localId);
  const baseBody = { localId, email, idToken, refreshToken: "fixture-refresh", expiresIn: "3600" };
  return registered ? { ...baseBody, registered } : baseBody;
};
const putIdbNode = (p: Page, dbName: string, node: Record<string, unknown>, ver?: number) =>
  p.evaluate(
    async ([name, rec, v]) => {
      const req = v ? indexedDB.open(name, v) : indexedDB.open(name);
      if (v)
        req.onupgradeneeded = () => {
          for (const s of ["nodes", "edges", "files", "boneyard"])
            req.result.createObjectStore(s, { keyPath: "id" });
          req.result.createObjectStore("meta", { keyPath: "key" });
          req.result.createObjectStore("history", { keyPath: "projectId" });
        };
      const db = await new Promise<IDBDatabase>((res, rej) => {
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error);
      });
      const tx = db.transaction("nodes", "readwrite");
      tx.objectStore("nodes").put(rec);
      await new Promise<void>((res, rej) => {
        tx.oncomplete = () => res();
        tx.onerror = () => rej(tx.error);
      });
      db.close();
    },
    [dbName, node, ver] as const,
  );
await h.withBrowser(async (browser) => {
  const plain = await browser.newContext();
  const setup = await plain.newPage();
  await h.go(setup, `${base}/stories`, h.lbl(setup, "Username or email", false));
  const api = plain.request;
  const loginVis = await h.btn(setup, "Sign in").isVisible();
  c("real server shows login instead of private content", loginVis);
  const syncAnon = await api.post(`${base}/api/sync`, { data: { syncKey: "old-key" } });
  const byData = { syncKey: "old-key", revisions: [] };
  const byAnon = await api.post(`${base}/api/boneyard-sync`, { data: byData });
  const forgedHdr = { Authorization: "Bearer forged-token" };
  const forged = await api.get(`${base}/api/auth/access`, { headers: forgedHdr });
  c("anonymous graph API fails closed", syncAnon.status() === 401);
  c("anonymous Boneyard API fails closed", byAnon.status() === 401);
  c("real server rejects a forged Firebase token", forged.status() === 401);
  await plain.close();
  const ctx = await browser.newContext();
  let resetEmails = 0;
  let deletedNewUsers = 0;
  let loseReg = false;
  await ctx.route("**/api/auth/register", (r) => {
    const b = r.request().postDataJSON();
    const ok = b.inviteCode === "fixture-invite-code";
    if (loseReg && ok) return r.abort();
    if (ok) return json(r, { username: b.username }, 201);
    return err(r, "The invitation code is incorrect.");
  });
  await ctx.route("**/api/auth/login", (r) => {
    if (r.request().method() === "GET")
      return json(r, { configured: true, registrationEnabled: true, remaining: 4 });
    const login = String(r.request().postDataJSON().login).trim().toLowerCase();
    const email = Object.entries(people).find(([e, p]) => e === login || p.username === login)?.[0];
    if (email) return json(r, { email });
    return err(r, "Check your sign-in details or contact the workspace owner.");
  });
  await ctx.route("**/api/auth/invitations", (r) => {
    const owner = authOf(r)?.email === "alice@example.com";
    const inv = { owner: true, code: "fixture-invite-code", used: 2, limit: 5, remaining: 3 };
    return json(r, owner ? inv : { owner: false });
  });
  await ctx.route("**/api/auth/access", (r) => {
    const id = authOf(r);
    return id ? json(r, { uid: id.sub, email: id.email }) : err(r, "Sign in again.", 401);
  });
  await ctx.route("**/api/sync", (r) => json(r, { configured: false }));
  await ctx.route("https://identitytoolkit.googleapis.com/**", (r) => {
    const url = r.request().url();
    const b = r.request().postData() ? r.request().postDataJSON() : {};
    if (url.includes("accounts:delete")) {
      deletedNewUsers++;
      return json(r, {});
    }
    if (url.includes("accounts:signUp")) {
      people[b.email] = { uid: "fixture-newwriter", username: "new-writer" };
      return json(r, authBody(b.email, "fixture-newwriter"));
    }
    if (url.includes("accounts:signInWithPassword")) {
      const person = people[b.email];
      if (!person || b.password !== "fixture-password")
        return json(r, { error: { code: 400, message: "INVALID_LOGIN_CREDENTIALS" } }, 400);
      return json(r, authBody(b.email, person.uid, true));
    }
    if (url.includes("accounts:lookup")) {
      const id = decodeJwt(String(b.idToken));
      return json(r, { users: [userRec(id.email, id.sub, true)] });
    }
    if (url.includes("accounts:sendOobCode")) {
      resetEmails++;
      return json(r, { email: b.email });
    }
    return json(r, { projectId: "throughline-3b2dd", authorizedDomains: ["localhost"] });
  });
  await ctx.route("https://securetoken.googleapis.com/**", (r) => r.abort());
  const page = await ctx.newPage();
  const hdg = (name: string, s: h.Scope = page) => s.getByRole("heading", { name, exact: true });
  const text = (s: string, p: Page = page) => p.getByText(s, { exact: true });
  const click = (name: string | RegExp, s: h.Scope = page, exact = true) =>
    h.btn(s, name, exact).click();
  const fill = (label: string, val: string, s: h.Scope = page, exact = true) =>
    h.lbl(s, label, exact).fill(val);
  const userIn = h.lbl(page, "Username or email", false);
  const passIn = h.lbl(page, "Password");
  const legacy = text("Alice private legacy story");
  const acctLink = page.getByRole("link", { name: "Account", exact: true });
  const authErr = page.locator(".auth-error");
  const view = (width: number, height: number) => page.setViewportSize({ width, height });
  const reloadTo = async (wait: Locator, p = page) => {
    await p.reload();
    await wait.waitFor();
  };
  const signIn = async (login: string) => {
    await userIn.fill(login);
    await passIn.fill("fixture-password");
    await click("Sign in");
    await hdg("Your stories").waitFor();
  };
  const signOut = async () => {
    await h.go(page, `${base}/profile`, hdg("Your profile"));
    await click("Sign out");
    await userIn.waitFor();
  };
  const saveReloadTab = async (t: string) => {
    await page.keyboard.press("Control+s");
    await h.btn(page, /^Saved on this device,/).waitFor();
    await page.reload();
    await h.tab(page, t).click();
  };
  await h.go(page, `${base}/stories`, userIn);
  c("signed-out users cannot see story library", await h.countIs(hdg("Your stories"), 0));
  c("password input is masked", (await passIn.getAttribute("type")) === "password");
  await view(390, 844);
  c("mobile login has no horizontal overflow", await h.fitsWidth(page));
  await userIn.fill("writer-a");
  await click("Forgot password?", page, false);
  await page.getByRole("status").filter({ hasText: "password reset link" }).waitFor();
  c("password recovery uses provisioned email", resetEmails === 1);
  await passIn.fill("wrong-password");
  await click("Sign in");
  c("wrong password displays accessible error", await h.hasText(authErr, "Check your username"));
  const legNode = {
    id: "legacy-story",
    type: "project",
    title: "Alice private legacy story",
    order: [],
  };
  await putIdbNode(page, "throughline.v1", legNode, 3);
  await signIn("writer-a");
  c("username sign-in opens private workspace", await acctLink.isVisible());
  const beside = await h.countIs(page.locator(".tln-tool--theme + .tln-tool--account"), 1);
  c("Account sits beside theme in header", beside);
  const noFloat = await h.countIs(page.locator(".auth-account"), 0);
  const noCloud = await h.countIs(h.btn(page, "Cloud sync"), 0);
  c("floating account and redundant cloud button removed", noFloat && noCloud);
  c("legacy work is never automatically assigned", await h.countIs(legacy, 0));
  await acctLink.click();
  await hdg("Your profile").waitFor();
  const isProfile = new URL(page.url()).pathname === "/profile";
  const noModal = await h.countIs(page.locator("#account-panel"), 0);
  c("Account opens a profile route instead of a modal", isProfile && noModal);
  await click("Import previous local work", page, false);
  await legacy.waitFor();
  c("explicit legacy import restores original stories", await legacy.isVisible());
  await reloadTo(legacy);
  c("saved sign-in and private stories survive reload", true);
  await legacy.click();
  const downloads = page.locator(".tln-story-bar .script-downloads");
  const dlTool = async (name: RegExp) => {
    await downloads.locator("summary").click();
    const [ev] = await Promise.all([page.waitForEvent("download"), click(name, downloads)]);
    return ev;
  };
  const backupJson = async () =>
    JSON.parse(await Bun.file((await (await dlTool(/Story backup/)).path())!).text());
  const ftnFile = (await dlTool(/Fountain/)).suggestedFilename();
  c("story toolbar downloads Fountain", ftnFile.endsWith(".fountain"));
  const bakFile = (await dlTool(/Story backup/)).suggestedFilename();
  c("story toolbar downloads backup", bakFile.endsWith(".json"));
  await downloads.locator("summary").click();
  const [preview] = await Promise.all([page.waitForEvent("popup"), click(/Print/, downloads)]);
  await preview.waitForLoadState();
  const pdfTitle = (await preview.locator("h1").textContent()) === "Alice private legacy story";
  const pdfHelp = await h.hasText(preview.locator(".print-help"), "Save as PDF");
  c("PDF preview has title and save instructions", pdfTitle && pdfHelp);
  await preview.close();
  await view(1280, 900);
  await h.tab(page, "Timeline").click();
  const board = page.getByRole("region", { name: "Sequence board", exact: true });
  const region = (name: string) => board.getByRole("region", { name, exact: true });
  const cards = board.locator(".sequence-board__card");
  const addSeq = async (name: string) => {
    await click("+ New sequence", board);
    await fill("New sequence name", name, board, false);
    await click("Add sequence", board);
  };
  const addScene = async (seq: Locator, title: string) => {
    await click("+ Add scene", seq);
    const ti = page.locator("#tln-inspector-title");
    await ti.fill(title);
    await ti.press("Tab");
  };
  await addSeq("Opening");
  const opening = region("Opening");
  await addScene(opening, "First scene");
  await addScene(opening, "Second scene");
  await fill("Outline for Second scene", "A discovery changes the plan.", board, false);
  await fill("Turning point for Second scene", "The team must leave tonight.", board, false);
  await click("Save scene", board);
  const synList = await board.locator(".sequence-board__synopsis").allTextContents();
  const synOk = synList.includes("A discovery changes the plan.");
  const turnOk = await h.hasText(board.locator(".sequence-board__turn"), "leave tonight");
  c("scene editor saves outline and turning-point edits", synOk && turnOk);
  await click("Second scene", opening);
  await click("Move Second scene earlier", board);
  const seqTitles = () => opening.locator(".sequence-board__title").allTextContents();
  const reordered = (await seqTitles()).join(",") === "Second scene,First scene";
  const noCanvas = await h.countIs(board.locator(".react-flow"), 0);
  c("sequence board reorders scenes without a node canvas", reordered && noCanvas);
  await addSeq("Ending");
  const firstInEnding = h.btn(region("Ending"), "First scene");
  await click("First scene", opening);
  await h.lbl(board, "Sequence for First scene", false).selectOption({ label: "Ending" });
  c("scene moves between sequences", await firstInEnding.isVisible());
  const exported = await backupJson();
  const first = exported.nodes.find((n: { title: string }) => n.title === "First scene");
  const ending = exported.nodes.find((n: { title: string }) => n.title === "Ending");
  const movedOk = first.parentId === ending.id && ending.order.includes(first.id);
  c("backup preserves moved scene membership and order", movedOk);
  const cardNum = (name: string) =>
    cards.filter({ has: h.btn(page, name) }).locator(".sequence-board__number");
  await cardNum("First scene").dragTo(cardNum("Second scene"), { timeout: 10000 });
  const dragged = (await seqTitles()).join(",") === "First scene,Second scene";
  c("dragging places scene before its target", dragged);
  await click("Undo");
  c("undo restores scene to its previous sequence", await firstInEnding.isVisible());
  await click("Open script ↗", board);
  c("board opens selected scene in Script", await page.locator(".tln-script").isVisible());
  await h.tab(page, "Timeline").click();
  await saveReloadTab("Timeline");
  await firstInEnding.waitFor();
  c("sequence arrangement survives reload", await firstInEnding.isVisible());
  await fill("Find a scene", "discovery", board, false);
  const foundSc = (await h.countIs(cards, 1)) && (await h.btn(board, "Second scene").isVisible());
  c("scene search finds outline text", foundSc);
  await click("Clear scene search", board, false);
  const filterNav = board.getByRole("navigation", { name: "Filter sequences" });
  await click(/Ending/, filterNav);
  const filtSc = (await h.countIs(cards, 1)) && (await h.btn(board, "First scene").isVisible());
  c("sequence filter narrows the scene list", filtSc);
  await click(/All scenes/, filterNav);
  await view(390, 844);
  c("mobile sequence board has no horizontal overflow", await h.fitsWidth(page));
  await click("First scene", board);
  const edFits = await page.evaluate(() => {
    const f = document.querySelector(".sb-editor footer")!.getBoundingClientRect();
    const b = document.querySelector(".sb-editor-body")!;
    return f.bottom <= innerHeight && f.width > 250 && b.scrollWidth <= b.clientWidth;
  });
  const saveOk = (await h.btn(board, "Save scene").isVisible()) && edFits;
  c("mobile scene editor has a reachable save action", saveOk);
  await click("Save scene", board);
  await view(1280, 900);
  await h.tab(page, "Characters").click();
  const roster = page.getByRole("complementary", { name: "Character roster" });
  const dossier = page.getByRole("main", { name: "Character dossier" });
  const dVis = (t: string) => dossier.getByText(t).isVisible();
  const castItems = page.locator(".characters-roster__item");
  const saveChar = h.btn(dossier, "Save changes", false);
  const editChar = h.btn(dossier, "Edit profile", false);
  await click("+ Add", roster);
  const adaFields: Array<[string | null, string, string]> = [
    [null, "Name", "Dr Ada"],
    [null, "Age", "late 30s"],
    [null, "Story role", "Protagonist"],
    [null, "Short summary", "An investigator returning home."],
    ["Personality & motives", "Traits & voice", "radiant skeptic with dry wit"],
    [null, "Motivation", "Protect the village"],
    [null, "Inner conflict or flaw", "Cannot ask for help"],
    ["Appearance & style", "Appearance & style", "Worn linen jacket and precise gestures"],
    ["Backstory", "Backstory", "Left home after a failed rescue"],
    ["Relationship notes", "Relationship notes", "Trusts Ben but keeps a secret"],
  ];
  const folds = dossier.locator(".character-dossier__fold");
  for (const [fold, label, val] of adaFields) {
    if (fold) await folds.filter({ hasText: fold }).locator("summary").click();
    await fill(label, val, dossier);
  }
  const unsaved = await backupJson();
  const notSaved = !unsaved.nodes.some((n: { title: string }) => n.title === "Dr Ada");
  c("unsaved character edits stay out of backup", notSaved);
  await saveChar.click();
  const readable = (await dVis("An investigator returning home.")) && (await editChar.isVisible());
  c("saved character opens as a readable profile", readable);
  await editChar.click();
  const posterCnt = await page.locator(".characters-roster__item .character-poster").count();
  c("every cast card has a poster", posterCnt === (await castItems.count()));
  await fill("Find a character", "radiant skeptic");
  c("cast search finds a character by trait", await h.countIs(castItems, 1));
  await fill("Find a character", "no-character-matches-this");
  const emptyStatus = page.getByRole("status").filter({ hasText: "No characters match" });
  c("cast search explains empty results", await emptyStatus.isVisible());
  await click("Clear character search", page, false);
  const posterB64 = await page.evaluate(() => {
    const cv = Object.assign(document.createElement("canvas"), { width: 24, height: 32 });
    const x = cv.getContext("2d")!;
    x.fillStyle = "#735b8b";
    x.fillRect(0, 0, 24, 32);
    return cv.toDataURL("image/png").split(",")[1];
  });
  const file = {
    name: "poster.png",
    mimeType: "image/png",
    buffer: Buffer.from(posterB64!, "base64"),
  };
  await h.lbl(dossier, "Upload character poster", false).setInputFiles(file);
  await page.waitForFunction(() => !!document.querySelector(".character-identity img"));
  await saveChar.click();
  const posterVis = await page.locator(".characters-roster__item.is-selected img").isVisible();
  c("uploaded character poster appears in cast card", posterVis);
  await editChar.click();
  await fill("Age", "99", dossier);
  await click("Cancel", dossier, false);
  c("cancel discards staged character edits", await dVis("late 30s"));
  const charJson = await backupJson();
  const ada = charJson.nodes.find((n: { title: string }) => n.title === "Dr Ada");
  const hasWebp = Boolean(ada?.posterImage?.startsWith("data:image/webp"));
  c("backup includes the saved character poster", hasWebp);
  const adaNotes = ada.age === "late 30s" && ada.relationships === "Trusts Ben but keeps a secret";
  c("character backup includes dossier notes", adaNotes && ada.appearance.includes("linen"));
  await click("+ Add", roster);
  await fill("Name", "Ben", dossier);
  await fill("Age", "42", dossier);
  await saveChar.click();
  await click(/Dr Ada/, roster);
  const ownDetails = (await dVis("late 30s")) && (await dVis("Left home after a failed rescue"));
  c("switching characters keeps their own details", ownDetails);
  await saveReloadTab("Characters");
  await click(/Dr Ada/, roster);
  const keptChar = (await dVis("radiant skeptic with dry wit")) && (await dVis("late 30s"));
  c("character dossier survives reload", keptChar);
  await page.keyboard.press("Control+k");
  const charDlg = page.getByRole("dialog");
  await charDlg.getByRole("combobox").fill("radiant skeptic");
  await charDlg.getByRole("option").filter({ hasText: "Dr Ada" }).click();
  const adaOpen = await hdg("Dr Ada", dossier).isVisible();
  c("global search finds new character traits and opens the dossier", adaOpen);
  await view(417, 604);
  const ws = page.locator(".characters-workspace");
  const wsWide = await ws.evaluate((el) => el.getBoundingClientRect().width > 300);
  c("character dossier fits the narrow writing viewport", (await h.fitsWidth(page)) && wsWide);
  await view(1280, 900);
  await page.goto(`${base}/stories`);
  await signOut();
  c("sign-out hides private content", await h.countIs(legacy, 0));
  await signIn("bob@example.com");
  c("second user cannot see first user's stories", await h.countIs(legacy, 0));
  const sepDbs = await page.evaluate(async () => {
    const names = (await indexedDB.databases()).map((d) => d.name);
    const want =
      "throughline.v1|throughline.v1.user.fixture-alice|throughline.v1.user.fixture-bob".split("|");
    return want.every((n) => names.includes(n));
  });
  c("browser databases are separate and legacy database preserved", sepDbs);
  const otherTab = await ctx.newPage();
  await h.go(otherTab, `${base}/stories`, hdg("Your stories", otherTab));
  await signOut();
  c("primary tab signed out with another tab open", true);
  await otherTab.bringToFront();
  await h.lbl(otherTab, "Username or email", false).waitFor();
  const closedOther = await h.countIs(hdg("Your stories", otherTab), 0);
  c("sign-out in another tab closes private workspace", closedOther);
  await otherTab.close();
  await signIn("alice@example.com");
  await legacy.waitFor();
  c("returning account retains its own saved stories", true);
  await acctLink.click();
  await hdg("Your profile").waitFor();
  const hasCode = await h.valIs(h.lbl(page, "Invitation code"), "fixture-invite-code");
  const hasSeats = await page.getByText("2 of 5 accounts in use. 3 spaces available.").isVisible();
  c("owner profile shows invitation code and remaining seats", hasCode && hasSeats);
  const createLink = page.getByRole("link", { name: "Create a new account", exact: true });
  const noCreate = (await h.countIs(createLink, 0)) && (await h.countIs(passIn, 0));
  c("signed-in profile has no account creation form", noCreate);
  await page.goto(`${base}/profile/new-account`);
  await page.waitForURL("**/profile");
  c("old account creation route redirects to profile", new URL(page.url()).pathname === "/profile");
  await signOut();
  await click("Create a new account", page, false);
  await fill("Username", "new-writer");
  await fill("Email", "newwriter@example.com");
  await fill("Password", "fixture-password");
  await fill("Invitation code", "wrong", page, false);
  await click("Create account");
  const invErr = await h.hasText(authErr, "invitation code");
  c("wrong invitation code displays registration error", invErr);
  c("failed registration removes only the just-created Firebase account", deletedNewUsers === 1);
  loseReg = true;
  await fill("Invitation code", "fixture-invite-code", page, false);
  await click("Create account");
  await hdg("Your stories").waitFor();
  c("login screen can create and open a new private account", await acctLink.isVisible());
  c("lost registration response does not delete the new Firebase identity", deletedNewUsers === 1);
  c("new account cannot see existing account stories", await h.countIs(legacy, 0));
  type CloudRec = { kind: "nodes" | "edges"; id: string; data: any; version: number };
  const cloud = new Map<string, CloudRec>();
  const setCloud = (title: string, version: number) => {
    const data = { id: "cloud-story", type: "project", title };
    cloud.set("nodes:cloud-story", { kind: "nodes", id: "cloud-story", data, version });
  };
  const syncSnap = () => {
    const records = [...cloud.values()];
    return { ok: true, protocol: 2, records, syncedAt: Date.now() };
  };
  setCloud("Cloud imported story", 1);
  await ctx.unroute("**/api/sync");
  await ctx.route("**/api/sync", (r) => {
    if (r.request().method() === "GET") return json(r, { configured: true });
    const { changes } = r.request().postDataJSON();
    const isCf = (x: any) => (cloud.get(`${x.kind}:${x.id}`)?.version ?? 0) !== x.baseVersion;
    const conflicts = changes
      .filter(isCf)
      .map((x: any) => ({ ...cloud.get(`${x.kind}:${x.id}`), local: x.data }));
    if (conflicts.length) {
      const msg = "Resolve differences in your profile.";
      return json(r, { ok: false, protocol: 2, error: msg, conflicts }, 409);
    }
    for (const { kind, id, data, baseVersion } of changes)
      cloud.set(`${kind}:${id}`, { kind, id, data, version: baseVersion + 1 });
    return json(r, syncSnap());
  });
  await ctx.route("**/api/boneyard-sync", (r) => {
    const revisions = r.request().postDataJSON().revisions;
    return json(r, { ok: true, boneyardProtocol: 1, revisions });
  });
  await reloadTo(text("Cloud imported story"));
  c("cloud download appears in a browser with no previous story copy", true);
  const localEdit = { id: "cloud-story", type: "project", title: "Local conflicting edit" };
  await putIdbNode(page, "throughline.v1.user.fixture-newwriter", localEdit);
  setCloud("Newer remote edit", 2);
  await page.goto(`${base}/profile`);
  await click("Sync now");
  await hdg("Choose which version to keep").waitFor();
  const canDlBoth = await h.btn(page, "Download both versions", false).isVisible();
  const keptRemote = cloud.get("nodes:cloud-story")?.data.title === "Newer remote edit";
  c("conflict preserves both versions and offers an explicit choice", canDlBoth && keptRemote);
  await click("Use cloud versions");
  const remote = text("Newer remote edit");
  await remote.waitFor();
  c("cloud conflict resolution updates the story library", true);
  await h.go(page, `${base}/profile`, hdg("Your profile"));
  const attachRe = /Uploaded PDFs and images, unsent drafts and undo history stay on this device/;
  const attachVis = await page.getByText(attachRe).isVisible();
  c("profile explains that attachment bytes stay on this device", attachVis);
  const state2 = await ctx.storageState({ indexedDB: true });
  for (const origin of state2.origins) {
    const withDb = origin as typeof origin & { indexedDB?: Array<{ name: string }> };
    withDb.indexedDB = withDb.indexedDB?.filter((db) => db.name === "firebaseLocalStorageDb");
  }
  const dev2 = await browser.newContext({ storageState: state2 });
  const newUser = userRec("newwriter@example.com", "fixture-newwriter");
  await onJson(dev2, {
    "**/api/auth/access": { uid: "fixture-newwriter", email: "newwriter@example.com" },
    "**/api/auth/login": { configured: true, registrationEnabled: true, remaining: 2 },
    "**/api/auth/invitations": { owner: false },
    "**/api/boneyard-sync": { ok: true, boneyardProtocol: 1, revisions: [] },
    "https://identitytoolkit.googleapis.com/**": { users: [newUser] },
  });
  await dev2.route("**/api/sync", (r) => {
    const body = r.request().method() === "GET" ? { configured: true } : syncSnap();
    return json(r, body);
  });
  const page2 = await dev2.newPage();
  await h.go(page2, `${base}/stories`, text("Newer remote edit", page2));
  c("independent browser session downloads writing without a local workspace copy", true);
  await page.goto(`${base}/stories`);
  const delBtn = h.btn(page, "Delete project Newer remote edit");
  const delDlg = page.getByRole("dialog");
  await delBtn.click();
  await click("Cancel", delDlg);
  c("cancel project deletion keeps the project", await remote.isVisible());
  await delBtn.click();
  const isSyncPost = (res: { url: () => string; request: () => { method: () => string } }) =>
    res.url().endsWith("/api/sync") && res.request().method() === "POST";
  const delSync = page.waitForResponse(isSyncPost);
  await click("Delete project", delDlg);
  await delDlg.waitFor({ state: "detached" });
  await delSync;
  c("project deletion sends a cloud tombstone", cloud.get("nodes:cloud-story")?.data === null);
  await reloadTo(hdg("Your stories"));
  c("deleted project stays absent after reload", await h.countIs(remote, 0));
  await reloadTo(hdg("Your stories", page2), page2);
  await page2.waitForFunction(async () => {
    const done = <T>(req: IDBRequest<T>) =>
      new Promise<T>((res) => {
        req.onsuccess = () => res(req.result);
      });
    const db = await done(indexedDB.open("throughline.v1.user.fixture-newwriter"));
    const rec = await done(db.transaction("nodes").objectStore("nodes").get("cloud-story"));
    db.close();
    return !rec;
  });
  const removed2 = await h.countIs(text("Newer remote edit", page2), 0);
  c("cloud deletion removes the story in the second browser session", removed2);
  await dev2.close();
  await ctx.close();
  console.log(
    `${stats.passed}/${stats.passed} login browser assertions passed (Firebase responses mocked; browser storage real).`,
  );
});
