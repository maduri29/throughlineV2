import { chromium, type Browser, type Locator, type Page } from "playwright-core";
import * as h from "./verify-harness";

const BASE = h.baseUrl();
const { check: c, stats } = h.createChecker(true);
const dom = { waitUntil: "domcontentloaded" as const };
const lineStyle = (page: Page, cls: string) =>
  page.evaluate((sel) => {
    const el = document.querySelector(`.tln-script__ta .${sel}`);
    if (!el) return null;
    const { color, fontWeight: weight, fontStyle: style } = getComputedStyle(el);
    return { color, weight, style };
  }, cls);
const up = await fetch(BASE)
  .then((r) => r.ok)
  .catch(() => false);
if (!up) {
  console.error(`\n  dev server not reachable at ${BASE}\n  start it with:  bun run dev\n`);
  process.exit(2);
}
console.log(`\nthroughline UI verification  (edge headless, ${BASE})\n`);
let browser: Browser | undefined;
try {
  browser = await chromium.launch({ channel: "msedge", headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(20_000);
  const hops: string[] = [];
  page.on("framenavigated", (f) => {
    if (f === page.mainFrame()) hops.push(new URL(f.url()).pathname);
  });
  const cards = page.locator(".tln-storycard:not(.tln-storycard--new)");
  const path = () => new URL(page.url()).pathname;
  const cnt = (sel: string) => page.locator(sel).count();
  const w = (sel: string) => page.waitForSelector(sel);
  const clickW = async (loc: Locator, sel: string) => {
    await loc.click();
    await w(sel);
  };
  const hist = async (p: Promise<unknown>, sel: string) => {
    await p;
    await w(sel);
  };
  const nav = async (label: string, url: RegExp, sel?: string) => {
    await h.btn(page, label).click();
    await page.waitForURL(url);
    if (sel) await w(sel);
  };
  const backHome = async () => {
    await page.locator(".tln-brand").click();
    await page.waitForURL(/\/stories$/);
  };
  const addIdea = async (t: string) => {
    await h.lbl(page, "New idea", false).fill(t);
    await h.btn(page, "Keep idea", false).click();
  };
  const counts = (qs: string) =>
    page.evaluate((s) => s.split("|").map((q) => document.querySelectorAll(q).length), qs);
  await page.goto(BASE, dom);
  await page.waitForURL(/\/stories/);
  await w(".tln-library");
  c("a cold load lands on the shelf", path() === "/stories", page.url());
  await page.waitForTimeout(2000);
  const noGate = hops.every((x) => !x.includes("signin"));
  c("nothing redirects to a sign-in screen", noGate, hops.join(" → "));
  const seeded = await cards.count();
  c("no story is seeded on first run", seeded === 0, `${seeded} cards`);
  const qs =
    ".tln-lens-tab|.tln-tool:not(.tln-tool--theme)|.tln-status|.tln-brand|.tln-header .tln-logo|.tln-library__welcome";
  const [lenses, tools, status, brand, logo, empty] = await counts(qs);
  const noCtrl = lenses === 0 && tools === 0 && status === 0;
  const shelfInfo = `lenses=${lenses} tools=${tools} status=${status}`;
  c("the Library header carries no story controls", noCtrl, shelfInfo);
  c("the brand is still there", brand === 1 && logo === 1, `brand=${brand} logo=${logo}`);
  const emptyInfo = `${empty} empty-state marks`;
  c("an empty shelf says so rather than showing an empty grid", empty === 1, emptyInfo);
  const sampleBtn = h.btn(page, "Open the sample story", false);
  c("the sample is offered, not imposed", (await sampleBtn.count()) === 1);
  await clickW(sampleBtn, ".tln-lens-tab");
  await clickW(page.locator(".tln-brand"), ".tln-library");
  await clickW(cards.first(), ".tln-workspace");
  const inLib = await cnt(".tln-library");
  c("opening a story leaves the Library", inLib === 0, `${inLib} library panes`);
  const storyUrl = page.url();
  c("each story is its own sub-route", /\/stories\/[^/]+$/.test(path()), path());
  await hist(page.reload(dom), ".tln-workspace");
  const sameUrl = page.url() === storyUrl;
  const reopened = sameUrl && (await cnt(".tln-library")) === 0;
  const rInfo = sameUrl ? "same url, workspace" : page.url();
  c("reloading a story URL reopens that story", reopened, rInfo);
  await hist(page.goBack(dom), ".tln-library");
  c("back returns to the Library", path() === "/stories", page.url());
  await hist(page.goForward(dom), ".tln-workspace");
  const [sLens, sTools] = await counts(".tln-lens-tab|.tln-tool:not(.tln-tool--theme)");
  const local = (await page.locator(".tln-status__part").first().textContent()) ?? "";
  const hdrInfo = `lenses=${sLens} tools=${sTools}`;
  c("a story header carries the story controls", sLens === 4 && sTools === 3, hdrInfo);
  const localOk = ["this device", "Saving", "Loading"].some((s) => local.includes(s));
  c("the local indicator claims only this device", localOk, local.trim());
  await clickW(h.tab(page, "Script"), ".tln-script__ta .cm-editor");
  const editors = await cnt(".tln-script__ta .cm-editor");
  c("script pane mounts CodeMirror", editors === 1, `${editors} .cm-editor`);
  const textareas = await cnt(".tln-script__ta textarea");
  c("old <textarea> is gone", textareas === 0, `${textareas} textarea`);
  c("line-number gutter renders", (await cnt(".tln-script__ta .cm-gutters")) === 1);
  const cue = await lineStyle(page, "tln-cm-cue");
  const cueOk = cue !== null && cue.weight === "700" && cue.color !== "rgb(35, 43, 66)";
  const cueTxt = cue ? `${cue.color} w=${cue.weight}` : "no cue line";
  c("character cue is coloured + bold", cueOk, cueTxt);
  const paren = await lineStyle(page, "tln-cm-paren");
  const parenOk = paren !== null && paren.style === "italic";
  c("parenthetical is italic", parenOk, paren?.style ?? "none");
  const dlg = await lineStyle(page, "tln-cm-dlg");
  c("dialogue has its own colour rule", dlg !== null, dlg?.color ?? "no rule");
  const [previewCue, tokens] = await page.evaluate(() => {
    const el = document.querySelector(".tln-script__preview .tln-f-cue");
    const root = getComputedStyle(document.documentElement);
    const vals = "--scene|--character|--location|--theme|--episode"
      .split("|")
      .map((t) => root.getPropertyValue(t).trim());
    return [el ? getComputedStyle(el).color : null, vals] as const;
  });
  const cueInfo = `preview=${previewCue ?? "none"} editor=${cue?.color ?? "none"}`;
  const cueMatch = previewCue !== null && cue !== null && previewCue === cue.color;
  c("preview cue colour matches editor cue", cueMatch, cueInfo);
  const tokOk = tokens.every((t) => t.length > 0);
  c("Prism palette tokens defined", tokOk, tokens.join(" "));
  await clickW(h.tab(page, "Map"), ".tln-card--pill");
  const pills = await page.evaluate(() =>
    [...document.querySelectorAll(".tln-card--pill")].map((p) => [
      [...p.classList].find((k) => k.startsWith("tln-card--t-")) ?? "",
      getComputedStyle(p.querySelector(".tln-card__title") as Element).color,
    ]),
  );
  const pillInfo = `${pills.length} pills, ${new Set(pills.map((p) => p[1])).size} distinct colours`;
  c(
    "map pills are colour-coded by type",
    pills.length > 0 && pills.every((p) => p[0] !== ""),
    pillInfo,
  );
  await page.setViewportSize({ width: 900, height: 800 });
  await page.waitForTimeout(400);
  const [ovBody, ovH] = await page.evaluate(() => {
    const body = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    return [
      body,
      Math.round(document.querySelector(".tln-header")?.getBoundingClientRect().height ?? 0),
    ] as const;
  });
  const ovOk = ovBody <= 0 && ovH < 132;
  const ovInfo = `overflow=${ovBody}px height=${ovH}px`;
  c("the header wraps into at most two rows without horizontal overflow", ovOk, ovInfo);
  await page.setViewportSize({ width: 1440, height: 900 });
  await backHome();
  await nav("Boneyard", /\/boneyard/, ".by-capture textarea");
  c("the boneyard has its own URL", path() === "/boneyard", page.url());
  await addIdea("A lighthouse keeper who never sleeps");
  await w(".by-card");
  const kept = await cnt(".by-card");
  c("an idea can be kept in one gesture", kept === 1, `${kept} seeds`);
  for (const b of ["Explore idea", "Evolve idea", "Confirm evolution"])
    await h.btn(page, b, false).click();
  await h.btn(page.locator(".by-evolve"), "Open story", false).click();
  await page.waitForURL(/\/stories\//);
  c("growing an idea opens the new story", /\/stories\/[^/]+$/.test(path()), path());
  await backHome();
  await nav("Boneyard", /\/boneyard/, ".by-card");
  const survived = await cnt(".by-card");
  c("the idea survives being grown", survived === 1, `${survived} seeds`);
  await page.evaluate(
    () =>
      new Promise<void>((res) => {
        const r = indexedDB.open("throughline.v1", 99);
        r.onsuccess = () => {
          r.result.close();
          res();
        };
        r.onerror = r.onblocked = () => res();
      }),
  );
  await page.waitForTimeout(1200);
  const before = await cnt(".by-card");
  await addIdea("written after the connection died");
  await page.waitForTimeout(2000);
  const after = await cnt(".by-card");
  const grew = after === before + 1;
  c("writes survive the connection closing underneath", grew, `${before} → ${after}`);
  await nav("Research", /\/research/, ".tln-sheets");
  c("research has its own URL", path() === "/research", page.url());
  await nav("Stories", /\/stories$/);
  const shelfBefore = await cards.count();
  await nav("Research", /\/research/, ".tln-sheets");
  await h.btn(page, "Save the Cat").click();
  await Promise.all([w(".tln-seed"), w(".tln-beatlist")]);
  const rows = await cnt(".tln-beat");
  const firstName = await page.locator(".tln-beat__name").first().inputValue();
  const beatOk = rows === 15 && firstName === "Opening Image";
  const beatInfo = `${rows} rows, first="${firstName}"`;
  c("a beat sheet arrives as tickable rows, not a paragraph", beatOk, beatInfo);
  await page.locator('.tln-beat input[type="checkbox"]').first().click({ force: true });
  await page.waitForTimeout(900);
  const prog = (await page.locator(".tln-beats__count").textContent()) ?? "";
  c("ticking a beat moves progress", prog.includes("1 of 15"), prog.trim());
  await h.btn(page, "Edit as text", false).click();
  const raw = await page.locator(".tln-beats__raw").inputValue();
  const rawOk = raw.startsWith("- [x] Opening Image");
  c("the text view shows the ticked state", rawOk, raw.slice(0, 26));
  await clickW(h.btn(page, "Done editing", false), ".tln-beatlist");
  const afterRound = await cnt(".tln-beat");
  c("a text round trip loses no beats", afterRound === rows, `${rows} → ${afterRound}`);
  await hist(page.reload(dom), ".tln-sheets");
  await clickW(page.locator(".tln-seed__title").first(), ".tln-beatlist");
  const persisted = (await page.locator(".tln-beats__count").textContent()) ?? "";
  c("a ticked beat survives a reload", persisted.includes("1 of 15"), persisted.trim());
  const scope = page.locator(".tln-ref__scope").first();
  const scopeVal = await scope.inputValue();
  c("a sheet lands on a story, not adrift", scopeVal !== "", scopeVal || "shared");
  await h.lbl(page, "Which story").selectOption("all");
  await page.waitForTimeout(600);
  if ((await scope.locator("option").filter({ hasText: "HIGH WATER" }).count()) > 0) {
    await scope.selectOption({ label: "HIGH WATER" });
    await page.waitForTimeout(900);
  }
  const sceneOpts = await page.locator(".tln-beat__scene").first().locator("option").count();
  c("beats can point at scenes of that story", sceneOpts > 1, `${sceneOpts} options`);
  await scope.selectOption("");
  await page.waitForTimeout(900);
  const sharedVal = await scope.inputValue();
  c("a sheet can be moved back to shared", sharedVal === "", sharedVal || "shared");
  await nav("Stories", /\/stories$/);
  const shelfAfter = await cards.count();
  const shelfDiff = `${shelfBefore} before, ${shelfAfter} after`;
  c("a beat sheet creates no story of its own", shelfAfter === shelfBefore, shelfDiff);
  const out = await page.evaluate(() => {
    const entries = performance.getEntriesByType("resource");
    return entries.filter((e) => !e.name.startsWith(location.origin)).length;
  });
  c("the app makes no third-party requests", out === 0, `${out} external requests`);
} catch (err) {
  c("run completed without error", false, String(err).slice(0, 160));
} finally {
  await browser?.close();
}
console.log(`\n${stats.passed} passed, ${stats.failed} failed\n`);
process.exit(stats.failed === 0 ? 0 : 1);
