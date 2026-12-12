// Run on an isolated local dev server with Microsoft Edge installed.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = process.env.TLN_URL ?? "http://127.0.0.1:4529";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(base).hostname));

const browser = await chromium.launch({ channel: "msedge", headless: true });
const tabs = ["Map", "Timeline", "Characters", "Script"];
let checks = 0;

try {
  for (const [width, theme] of [
    [320, "light"],
    [390, "light"],
    [768, "light"],
    [1024, "light"],
    [1280, "light"],
    [1440, "light"],
    [390, "dark"],
    [1440, "dark"],
  ] as const) {
    const page = await browser.newPage({
      viewport: { width, height: width < 500 ? 844 : 940 },
      reducedMotion: "reduce",
      hasTouch: width < 500,
      isMobile: width < 500,
    });
    try {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript((theme) => localStorage.setItem("throughline:theme", theme), theme);
      await page.route("**/api/auth/login", (route) =>
        route.fulfill({ json: { configured: false } }),
      );
      await page.goto(base + "/stories");
      await page.getByRole("button", { name: "Open local studio" }).click();
      await page.getByRole("button", { name: "Open the sample story" }).click();
      await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
      const tabList = page.getByRole("tablist", { name: "Story lenses" });
      const map = tabList.getByRole("tab", { name: "Map", exact: true });
      await map.click();
      await map.focus();
      await page.keyboard.press("End");
      const script = tabList.getByRole("tab", { name: "Script", exact: true });
      assert.equal(await script.getAttribute("aria-selected"), "true");
      assert.equal(await script.evaluate((node) => node === document.activeElement), true);
      assert.equal(await script.evaluate((node) => getComputedStyle(node).outlineStyle), "solid");
      for (const title of tabs) {
        await tabList.getByRole("tab", { name: title, exact: true }).click();
        const mast = page.locator(".lens-masthead");
        await mast.getByRole("heading", { name: title, exact: true }).waitFor();
        const layout = await page.evaluate(() => {
          const mast = document.querySelector(".lens-masthead")!;
          const bounds = mast.getBoundingClientRect();
          const tabs = document.querySelector(".tln-lens-tabs")!;
          const lastTab = tabs.lastElementChild!.getBoundingClientRect();
          const tabBounds = tabs.getBoundingClientRect();
          const active = tabs.querySelector('[aria-selected="true"]')!.getBoundingClientRect();
          const title = document.querySelector(".tln-story-bar__title")!.getBoundingClientRect();
          return {
            mastBounds: [bounds.left, bounds.right, mast.scrollWidth, mast.clientWidth, innerWidth],
            children: Array.from(mast.children, (el) => [
              el.className,
              el.getBoundingClientRect().left,
              el.getBoundingClientRect().right,
            ]),
            masterFits:
              bounds.left >= -1 &&
              bounds.right <= innerWidth + 1 &&
              mast.scrollWidth <= mast.clientWidth + 1,
            tabsFit: lastTab.right <= tabBounds.right + 1,
            desktopRow:
              Math.abs(title.top + title.height / 2 - (active.top + active.height / 2)) < 2,
            theme: document.documentElement.dataset.theme,
            documentFits: document.documentElement.scrollWidth <= innerWidth + 1,
          };
        });
        assert.equal(layout.theme, theme);
        assert.ok(
          layout.masterFits && layout.tabsFit && layout.documentFits,
          JSON.stringify({ width, title, ...layout }),
        );
        assert.equal(layout.desktopRow, width >= 1280);
        if (title === "Script" && width >= 1280) {
          const editorMatchesTheme = await page.locator(".cm-gutters").evaluate((gutter) => {
            const probe = document.createElement("span");
            probe.style.backgroundColor = "var(--panel)";
            gutter.append(probe);
            const matches =
              getComputedStyle(gutter).backgroundColor === getComputedStyle(probe).backgroundColor;
            probe.remove();
            return matches;
          });
          assert.ok(editorMatchesTheme, "Editor gutter matches the workspace theme");
        }
        checks++;
        if (process.env.TLN_PREVIEW_DIR && (width === 390 || width === 1440)) {
          await page.screenshot({
            animations: "disabled",
            path: process.env.TLN_PREVIEW_DIR + "/" + title + "-" + theme + "-" + width + ".png",
          });
        }
      }
      assert.deepEqual(errors, []);
      console.log("PASS", width, theme, "four lenses, fitting tabs, keyboard focus and shell");
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
console.log(checks + " responsive lens checks passed");
