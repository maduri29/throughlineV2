// Synthetic local-only test. A shortened browser viewport is not a physical keyboard.
import assert from "node:assert/strict";
import { chromium, type Page } from "playwright-core";

const base = process.env.TLN_URL ?? "http://127.0.0.1:4540";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
const browser = await chromium.launch({ channel: "msedge", headless: true });

const fault = (page: Page, mode: string) =>
  page.evaluate((mode) => {
    document.documentElement.dataset.captureFault = mode;
  }, mode);

try {
  for (const width of [320, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: 844 },
      hasTouch: true,
      isMobile: true,
      reducedMotion: "reduce",
    });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    try {
      await page.addInitScript(() => {
        const add = IDBObjectStore.prototype.add;
        IDBObjectStore.prototype.add = function (value, key) {
          const root = document.documentElement;
          if (this.name === "boneyard" && value?.kind === "idea") {
            if (root.dataset.captureFault === "write") {
              delete root.dataset.captureFault;
              throw new DOMException("Synthetic write failure", "QuotaExceededError");
            }
            if (root.dataset.captureFault === "readback") {
              root.dataset.captureFault = "blocked-read";
            }
          }
          return add.call(this, value, key);
        };
        const getAll = IDBObjectStore.prototype.getAll;
        IDBObjectStore.prototype.getAll = function (...args) {
          if (
            this.name === "boneyard" &&
            this.transaction.mode === "readonly" &&
            document.documentElement.dataset.captureFault === "blocked-read"
          )
            throw new DOMException("Synthetic refresh failure", "InvalidStateError");
          return getAll.apply(this, args);
        };
        const transaction = IDBDatabase.prototype.transaction;
        IDBDatabase.prototype.transaction = function (...args) {
          const tx = transaction.apply(this, args);
          if (
            args[1] === "readwrite" &&
            tx.objectStoreNames.contains("boneyard") &&
            document.documentElement.dataset.captureFault === "slow"
          ) {
            delete document.documentElement.dataset.captureFault;
            Object.defineProperty(tx, "oncomplete", {
              set(handler: (event: Event) => void) {
                tx.addEventListener("complete", (event) =>
                  setTimeout(() => handler.call(tx, event), 450),
                );
              },
            });
          }
          return tx;
        };
      });
      await page.route("**/api/auth/login", (route) =>
        route.fulfill({ json: { configured: false } }),
      );
      await page.goto(base + "/stories");
      await page.getByRole("button", { name: "Open local studio", exact: true }).click();
      await page.goto(base + "/boneyard");
      const composer = page.getByRole("textbox", { name: "New idea", exact: true });
      const keep = page.getByRole("button", { name: "Keep idea", exact: true });
      const text = "A phone note that must survive a failed save";
      await composer.tap();
      await composer.pressSequentially(text);
      await page.setViewportSize({ width, height: 335 });
      await page.waitForFunction(() => {
        const actions = document.querySelector(".by-capture__actions")!.getBoundingClientRect();
        return actions.top >= 0 && actions.bottom <= (window.visualViewport?.height ?? innerHeight);
      });
      await fault(page, "write");
      await keep.tap();
      await page.getByRole("alert").filter({ hasText: "Your draft is still here" }).waitFor();
      assert.equal(await composer.inputValue(), text);
      assert.equal(await composer.evaluate((element) => element === document.activeElement), true);
      await keep.tap();
      await page.getByRole("button", { name: text, exact: true }).waitFor({ state: "attached" });
      assert.equal(await page.getByRole("button", { name: text, exact: true }).count(), 1);
      assert.equal(await composer.inputValue(), "");

      await composer.fill("A committed capture");
      await fault(page, "slow");
      await keep.tap();
      await page.getByRole("button", { name: "Saving…", exact: true }).waitFor();
      await composer.fill("A new fragment typed while saving");
      await keep.waitFor();
      assert.equal(await composer.inputValue(), "A new fragment typed while saving");
      assert.equal(
        await page.getByRole("button", { name: "A committed capture", exact: true }).count(),
        1,
      );
      await page.reload();
      await composer.waitFor();
      assert.equal(await composer.inputValue(), "A new fragment typed while saving");

      await composer.fill("Committed even if the refresh fails");
      await fault(page, "readback");
      await keep.tap();
      await page.getByRole("alert").filter({ hasText: "Saved on this device" }).waitFor();
      assert.equal(await composer.inputValue(), "");
      await page.reload();
      await page
        .getByRole("button", { name: "Committed even if the refresh fails", exact: true })
        .waitFor();
      assert.equal(
        await page
          .getByRole("button", { name: "Committed even if the refresh fails", exact: true })
          .count(),
        1,
      );
      assert.deepEqual(errors, []);
      console.log(
        "PASS",
        width,
        "px: shortened viewport, one-tap retry, typing mid-save, committed refresh failure",
      );
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
