// Synthetic local-only test. A shortened browser viewport is not a physical keyboard.
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import * as h from "./verify-harness";

const base = h.localBaseUrl();
const fault = (p: Page, m: string) =>
  p.evaluate((v) => {
    document.documentElement.dataset.captureFault = v;
  }, m);
await h.withBrowser(async (browser) => {
  for (const width of [320, 390]) {
    const view = { width, height: 844 };
    const page = await browser.newPage({
      viewport: view,
      hasTouch: true,
      isMobile: true,
      reducedMotion: "reduce",
    });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    try {
      await page.addInitScript(() => {
        const ds = () => document.documentElement.dataset;
        const { add, getAll } = IDBObjectStore.prototype;
        IDBObjectStore.prototype.add = function (v, k) {
          if (this.name === "boneyard" && v?.kind === "idea") {
            if (ds().captureFault === "write") {
              delete ds().captureFault;
              throw new DOMException("Synthetic write failure", "QuotaExceededError");
            }
            if (ds().captureFault === "readback") ds().captureFault = "blocked-read";
          }
          return add.call(this, v, k);
        };
        IDBObjectStore.prototype.getAll = function (...args) {
          if (
            this.name === "boneyard" &&
            this.transaction.mode === "readonly" &&
            ds().captureFault === "blocked-read"
          )
            throw new DOMException("Synthetic refresh failure", "InvalidStateError");
          return getAll.apply(this, args);
        };
        const origTx = IDBDatabase.prototype.transaction;
        IDBDatabase.prototype.transaction = function (...args) {
          const tx = origTx.apply(this, args);
          if (
            args[1] === "readwrite" &&
            tx.objectStoreNames.contains("boneyard") &&
            ds().captureFault === "slow"
          ) {
            delete ds().captureFault;
            const delay = (fn: (e: Event) => void) =>
              tx.addEventListener("complete", (e) => setTimeout(() => fn.call(tx, e), 450));
            Object.defineProperty(tx, "oncomplete", { set: delay });
          }
          return tx;
        };
      });
      await h.openLocalBoneyard(page, base);
      const composer = page.getByRole("textbox", { name: "New idea", exact: true });
      const keep = h.btn(page, "Keep idea");
      const val = () => composer.inputValue();
      const text = "A phone note that must survive a failed save";
      await composer.tap();
      await composer.pressSequentially(text);
      await page.setViewportSize({ width, height: 335 });
      await page.waitForFunction(() => {
        const a = document.querySelector(".by-capture__actions")!.getBoundingClientRect();
        return a.top >= 0 && a.bottom <= (window.visualViewport?.height ?? innerHeight);
      });
      await fault(page, "write");
      await keep.tap();
      await page.getByRole("alert").filter({ hasText: "Your draft is still here" }).waitFor();
      assert.equal(await val(), text);
      assert.equal(await composer.evaluate((el) => el === document.activeElement), true);
      await keep.tap();
      await h.btn(page, text).waitFor({ state: "attached" });
      assert.equal(await h.btn(page, text).count(), 1);
      assert.equal(await val(), "");
      await composer.fill("A committed capture");
      await fault(page, "slow");
      await keep.tap();
      await h.btn(page, "Saving…").waitFor();
      const midSave = "A new fragment typed while saving";
      await composer.fill(midSave);
      await keep.waitFor();
      assert.equal(await val(), midSave);
      assert.equal(await h.btn(page, "A committed capture").count(), 1);
      await page.reload();
      await composer.waitFor();
      assert.equal(await val(), midSave);
      const committed = "Committed even if the refresh fails";
      await composer.fill(committed);
      await fault(page, "readback");
      await keep.tap();
      await page.getByRole("alert").filter({ hasText: "Saved on this device" }).waitFor();
      assert.equal(await val(), "");
      await page.reload();
      await h.btn(page, committed).waitFor();
      assert.equal(await h.btn(page, committed).count(), 1);
      assert.deepEqual(errors, []);
      const msg =
        "px: shortened viewport, one-tap retry, typing mid-save, committed refresh failure";
      console.log("PASS", width, msg);
    } finally {
      await page.close();
    }
  }
});
