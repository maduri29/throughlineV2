import assert from "node:assert/strict";
import type { Locator, Page } from "playwright-core";
import * as h from "./verify-harness";

const base = h.baseUrl();
const { check: c, stats } = h.createChecker();
const isFocused = (loc: Locator) => loc.evaluate((el) => el === document.activeElement);
const quickJump = async (p: Page, query: string) => {
  await h.btn(p, "Quick search").click();
  const box = p.getByRole("dialog", { name: "Quick search" }).getByRole("combobox");
  await box.fill(query);
  await box.press("Enter");
};
await h.withPage(
  async (page, browser, errors) => {
    await h.go(page, `${base}/stories`, ".tln-library__welcome");
    const trigger = h.btn(page, "Quick search");
    const dialog = page.getByRole("dialog", { name: "Quick search" });
    const search = dialog.getByRole("combobox");
    const opts = page.getByRole("option");
    const waitTitle = (t: string) =>
      page.locator(".tln-story-bar__title").filter({ hasText: t }).waitFor();
    await trigger.click();
    await dialog.waitFor();
    c("search opens and focuses its input", await isFocused(search));
    c("empty library offers three useful destinations", await h.countIs(opts, 3));
    await search.press("Tab");
    await page.keyboard.press("Tab");
    const inModal = await dialog.evaluate((el) => el.contains(document.activeElement));
    c("keyboard focus stays in the modal", inModal);
    await page.keyboard.press("Escape");
    c("Escape closes and restores focus", await isFocused(trigger));
    await page.keyboard.press("Control+k");
    await search.fill("boneyard");
    await search.press("Enter");
    await page.waitForURL("**/boneyard");
    c("quick search navigates to Boneyard", new URL(page.url()).pathname === "/boneyard");
    await quickJump(page, "research");
    await page.waitForURL("**/research");
    c("quick search navigates to Research", new URL(page.url()).pathname === "/research");
    await quickJump(page, "library");
    await page.waitForURL("**/stories");
    const urls: string[] = [];
    for (const title of ["Afterlight", "Zebra Crossing"]) {
      await h.btn(page, "New story").click();
      const input = h.lbl(page, "New story title", false);
      await input.pressSequentially("Temporary");
      await input.press("Control+z");
      c(`text undo remains native while naming ${title}`, await h.valIs(input, ""));
      await input.fill(title);
      await h.btn(page, "Create").click();
      await page.locator(".tln-workspace").waitFor();
      urls.push(page.url());
      if (title === "Afterlight") await page.getByTitle("All stories", { exact: true }).click();
    }
    await trigger.click();
    await search.fill("afterlight");
    const mark = await dialog.locator("mark").innerText();
    c("search highlights matching titles", mark === "Afterlight");
    await search.press("Enter");
    await page.waitForURL(urls[0]!);
    await waitTitle("Afterlight");
    c("story switching updates both URL and loaded story", page.url() === urls[0]);
    await page.reload();
    await waitTitle("Afterlight");
    c("search-selected story survives refresh", page.url() === urls[0]);
    await page.goBack();
    await waitTitle("Zebra Crossing");
    c("Back restores the previous story", page.url() === urls[1]);
    await page.getByTitle("All stories", { exact: true }).click();
    await quickJump(page, "zebra");
    await page.waitForURL(urls[1]!);
    const wsVis = await page.locator(".tln-workspace").isVisible();
    c("current story can also be opened from the library", wsVis);
    await trigger.click();
    await search.fill("zz-no-such-result");
    const clearBtn = h.btn(page, "Clear search");
    c("no matches has a useful recovery action", await clearBtn.isVisible());
    await search.press("ArrowDown");
    await search.press("Enter");
    c("Enter with no matches keeps search open", await dialog.isVisible());
    await clearBtn.click();
    const cleared = (await opts.count()) > 0 && (await isFocused(search));
    c("clearing restores results and input focus", cleared);
    await search.press("ArrowUp");
    const lastSel = (await opts.last().getAttribute("aria-selected")) === "true";
    c("keyboard navigation wraps to the last result", lastSel);
    await search.press("ArrowDown");
    const firstSel = (await opts.first().getAttribute("aria-selected")) === "true";
    c("keyboard navigation wraps to the first result", firstSel);
    for (const width of [1440, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const fits = await dialog.evaluate((el) => {
        const { left, right, bottom } = el.getBoundingClientRect();
        return (
          left >= 0 &&
          right <= innerWidth &&
          bottom <= innerHeight &&
          el.scrollWidth <= el.clientWidth
        );
      });
      c(`search fits ${width}px`, fits);
    }
    await page.setViewportSize({ width: 390, height: 400 });
    const kbFits = await dialog.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight);
    c("search fits a reduced viewport with a keyboard", kbFits);
    await search.press("ArrowUp");
    const scrolled = await page.getByRole("option", { selected: true }).evaluate((el) => {
      const r = el.getBoundingClientRect();
      const l = el.closest('[role="listbox"]')!.getBoundingClientRect();
      return r.top >= l.top && r.bottom <= l.bottom;
    });
    c("active results scroll into view", scrolled);
    await h.btn(page, "Close quick search", false).click();
    await h.btn(page, "Toggle theme", false).click();
    await trigger.click();
    const isLight = await dialog.evaluate((el) => getComputedStyle(el).colorScheme === "light");
    c("dialog inherits the light theme", isLight);
    await page.mouse.click(2, 2);
    c("backdrop closes search", await h.countIs(dialog, 0));
    const s = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    s.setDefaultTimeout(15_000);
    s.on("pageerror", (e) => errors.push(e.message));
    await s.goto(`${base}/stories`);
    await h.btn(s, "Open the sample story", false).click();
    await s.locator(".tln-workspace").waitFor();
    const sDlg = s.getByRole("dialog", { name: "Quick search" });
    const sBox = sDlg.getByRole("combobox");
    const sOpts = sDlg.getByRole("option");
    const insp = s.locator("#tln-inspector-title");
    const dossier = s.getByRole("main", { name: "Character dossier" });
    const h2 = s.locator(".character-dossier__header h2");
    await h.btn(s, "Quick search").click();
    await sBox.fill("scene");
    c("search includes scenes from the current story", (await sOpts.count()) > 0);
    const sceneTitle = await sOpts.first().locator(".tln-palette__label").innerText();
    await sBox.press("Enter");
    await insp.waitFor();
    c("choosing a scene selects its inspector", await h.valIs(insp, sceneTitle));
    const cardId = await s.evaluate(() => {
      const nodes = [...document.querySelectorAll(".react-flow__node.selectable")];
      const hit = nodes.find((el) => {
        const { left, top, right, bottom } = el.getBoundingClientRect();
        return (
          el.querySelector(".tln-card") &&
          left > 10 &&
          top > 200 &&
          right < innerWidth - 370 &&
          bottom < innerHeight - 20
        );
      });
      return hit?.getAttribute("data-id");
    });
    assert.ok(cardId, "sample has a visible map card");
    const card = s.locator(`.react-flow__node[data-id="${cardId}"]`);
    const cardTitle = await card.locator(".tln-card__title").innerText();
    await card.click();
    c("map clicks still update selection after a search jump", await h.valIs(insp, cardTitle));
    await h.btn(s, "Quick search").click();
    await sBox.fill("charters");
    await sBox.press("Tab");
    await s.keyboard.press("Tab");
    c("Tab in search preserves the selected scene behind it", await h.valIs(insp, cardTitle));
    await sOpts.filter({ hasText: "Maya" }).waitFor();
    c("search also finds character backstory text", await h.countIs(sOpts, 1));
    const charTitle = await sOpts.locator(".tln-palette__label").innerText();
    await sBox.press("Enter");
    await dossier.waitFor();
    c("choosing a character opens its details", (await h2.innerText()) === charTitle);
    await s.locator(".characters-roster__item").filter({ hasNotText: charTitle }).first().click();
    const switched = (await h2.innerText()) !== charTitle;
    c("a search-selected character can switch to another profile", switched);
    await quickJump(s, "charters");
    await dossier.waitFor();
    c("search can reopen the same character", (await h2.innerText()) === charTitle);
    await s.setViewportSize({ width: 390, height: 844 });
    await quickJump(s, sceneTitle);
    await insp.waitFor();
    c("scene search opens details on a phone", await h.valIs(insp, sceneTitle));
    c("no browser runtime errors", errors.length === 0);
    console.log(`${stats.passed} search checks passed`);
  },
  { viewport: { width: 1440, height: 1000 }, timeout: 15_000 },
);
