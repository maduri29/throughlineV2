import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import * as h from "./verify-harness";

const base = h.localBaseUrl();
const { check: c, stats } = h.createChecker();
const waitSel = (p: Page, sel: string, n: number) =>
  p.waitForFunction(([s, k]) => document.querySelectorAll(s).length === k, [sel, n] as const);
const toggleCol = async (p: Page, name: string, want: boolean) => {
  await h.lbl(p, name).click();
  await p.waitForFunction(
    ([l, w]) => {
      const labels = [...document.querySelectorAll(".by-detail label")];
      return labels.some(
        (el) => el.textContent?.trim() === l && Boolean(el.querySelector("input")?.checked) === w,
      );
    },
    [name, want] as const,
  );
};
await h.withPage(
  async (page, browser, errors) => {
    await h.openLocalBoneyard(page, base);
    const newIdea = h.lbl(page, "New idea");
    const ideaBody = h.lbl(page, "Idea body");
    const keep = h.btn(page, "Keep idea");
    const cards = page.locator(".by-card");
    const thoughts = page.locator(".by-thought");
    await newIdea.fill("A lighthouse remembers\nevery ship it has lost.");
    await page.reload();
    await newIdea.waitFor();
    c("capture draft survives reload", (await newIdea.inputValue()).includes("every ship"));
    await keep.click();
    await cards.waitFor();
    c("multiline capture creates one idea", await h.countIs(cards, 1));
    c("saved capture clears composer", await h.valIs(newIdea, ""));
    const radio = "A radio that broadcasts tomorrow";
    await newIdea.fill(radio);
    await keep.click();
    await waitSel(page, ".by-card", 2);
    await page.locator(".by-collections > summary").click();
    for (const [idx, title] of ["Coastal mysteries", "Unreliable memories"].entries()) {
      await h.lbl(page, "New collection name", false).fill(title);
      await h.btn(page, "Create collection").click();
      await waitSel(page, ".by-collection-editor", idx + 1);
    }
    await h.btn(cards.filter({ hasText: "A lighthouse remembers" }), "Explore idea", false).click();
    await ideaBody.waitFor();
    const ideaUrl = page.url();
    await h.lbl(page, "Add a thought").fill("Maybe the keeper cannot swim.");
    await h.btn(page, "Add thought").click();
    await thoughts.waitFor();
    c("follow-up is separate from core text", !(await ideaBody.inputValue()).includes("keeper"));
    await toggleCol(page, "Coastal mysteries", true);
    await toggleCol(page, "Unreliable memories", true);
    await toggleCol(page, "Coastal mysteries", false);
    const stillMember = await h.lbl(page, "Unreliable memories").isChecked();
    c("membership removal leaves other collection intact", stillMember);
    await h.lbl(page, "Connect another idea", false).selectOption({ label: radio });
    await h.lbl(page, "Connection reason", false).fill("Both remember events out of order.");
    await h.btn(page, "Connect ideas").click();
    await h.btn(page, radio).last().waitFor();
    await h.btn(page, "Back to ideas").click();
    await h.lbl(page, "Search ideas").fill("cannot swim");
    await waitSel(page, ".by-card", 1);
    c("search finds follow-up content", await h.hasText(page.locator(".by-match"), "keeper"));
    await h.lbl(page, "Search ideas").fill("");
    await h.go(page, ideaUrl, ideaBody);
    c("detail route and thought survive reload", await h.countIs(thoughts, 1));
    await ideaBody.fill("The lighthouse remembers every ship. The keeper remembers none.");
    await h.btn(page, "Save idea").click();
    await page.waitForFunction(() =>
      [...document.querySelectorAll(".by-card__summary")].some((el) =>
        el.textContent?.includes("keeper remembers"),
      ),
    );
    await page.locator(".by-revisions > summary").click();
    const revOk = await h.hasText(page.locator(".by-revisions"), "every ship it has lost");
    c("original capture is preserved", revOk);
    await h.btn(page, "Evolve idea").click();
    await h.lbl(page, "Evolution title", false).fill("The Last Light");
    for (const b of ["Confirm evolution", "Keep exploring"]) await h.btn(page, b).click();
    c("evolution keeps source idea", await h.countIs(ideaBody, 1));
    await h.btn(page, "Open story").click();
    await page.locator(".by-origins > summary").click();
    const origOk = await h.hasText(page.locator(".by-origins"), "keeper remembers");
    c("story retains source snapshot and backlink", origOk);
    await h.btn(page, "Explore source idea").click();
    await ideaBody.waitFor();
    for (const b of ["Move to trash", "Restore to ideas"]) await h.btn(page, b).click();
    await h.btn(page.locator(".by-detail"), "Set aside").waitFor();
    c("trash is recoverable", await h.countIs(thoughts, 1));
    const dlEv = page.waitForEvent("download");
    await h.btn(page, "Back up ideas").click();
    const dl = await dlEv;
    c("Boneyard backup downloads", dl.suggestedFilename().startsWith("story-lane-boneyard-"));
    await h.checkWidths(page, [320, 390, 768], 844, "detail", c);
    await page.setViewportSize({ width: 390, height: 844 });
    await h.btn(page, "Back to ideas").click();
    await newIdea.waitFor({ state: "visible" });
    c("phone feed has capture", await newIdea.isVisible());
    const restoreCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const r = await restoreCtx.newPage();
    await h.openLocalBoneyard(r, base);
    const rIdea = h.lbl(r, "New idea");
    const rKeep = h.btn(r, "Keep idea");
    const rCards = r.locator(".by-card");
    await rIdea.waitFor();
    const backupPath = await dl.path();
    assert.ok(backupPath);
    await h.lbl(r, "Import ideas backup", false).setInputFiles(backupPath);
    await waitSel(r, ".by-card", 2);
    c("backup restores ideas onto another device", await h.countIs(rCards, 2));
    await h.btn(rCards.filter({ hasText: "keeper remembers" }), "Explore idea").click();
    await h.lbl(r, "Idea body").waitFor();
    const hasRestored =
      (await h.countIs(r.locator(".by-thought"), 1)) &&
      (await h.hasText(r.locator(".by-detail"), "The Last Light"));
    c("backup restores thoughts and destination history", hasRestored);
    await h.btn(r, "Back to ideas").click();
    await rIdea.waitFor({ state: "visible" });
    await r.evaluate(() => {
      const orig = IDBDatabase.prototype.transaction;
      const restore = () => {
        IDBDatabase.prototype.transaction = orig;
      };
      Object.defineProperty(window, "__restoreTx", { configurable: true, value: restore });
      IDBDatabase.prototype.transaction = function (
        ...args: Parameters<IDBDatabase["transaction"]>
      ) {
        if (args[1] === "readwrite")
          throw new DOMException("Simulated storage failure", "QuotaExceededError");
        return orig.apply(this, args);
      };
    });
    const draft = "Keep this even if the save fails";
    await rIdea.fill(draft);
    await rKeep.click();
    await r.getByRole("alert").filter({ hasText: "Your draft is still here." }).waitFor();
    c("failed persistence preserves capture text", await h.valIs(rIdea, draft));
    await r.evaluate(() => (Reflect.get(window, "__restoreTx") as () => void)());
    await rKeep.click();
    await waitSel(r, ".by-card", 3);
    c("save retry creates exactly one idea", await h.countIs(rCards, 3));
    await restoreCtx.close();
    c("no runtime errors", errors.length === 0);
    console.log(`${stats.passed} Boneyard workflow checks passed`);
  },
  { viewport: { width: 1440, height: 1000 }, acceptDownloads: true },
);
