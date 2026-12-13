import * as h from "./verify-harness";

const base = h.baseUrl();
const { check: c, stats } = h.createChecker();

await h.withPage(
  async (page) => {
    await page.goto(`${base}/stories`);
    await h.btn(page, "Open the sample story", false).click();
    await page.locator(".tln-workspace").waitFor();
    const dock = page.locator(".tln-dock");
    for (const width of [320, 390, 600]) {
      await page.setViewportSize({ width, height: 844 });
      for (const name of ["Map", "Timeline", "Characters", "Script"]) {
        await h.tab(page, name).click();
        if (name === "Script") await page.locator(".cm-editor").waitFor();
        c(`${name} fits ${width}px`, await h.fitsWidth(page));
        const lens = page.locator(".tln-workspace__lens");
        const tall = await lens.evaluate((el) => el.getBoundingClientRect().height >= 250);
        c(`${name} keeps usable content height at ${width}px`, tall);
        if (name === "Map" || name === "Timeline") {
          c(`details start collapsed in ${name}`, !(await dock.isVisible()));
          await h.btn(page, "Scene & connection details", false).click();
          await dock.waitFor({ state: "visible" });
          c(`details open in ${name}`, await dock.isVisible());
          await h.btn(page, "Close details", false).click();
          await dock.waitFor({ state: "hidden" });
        }
      }
      const edit = page.locator(".tln-script__edit");
      const fullW = await edit.evaluate(
        (el) => el.getBoundingClientRect().width >= innerWidth - 24,
      );
      c(`script editor is full-width at ${width}px`, fullW);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    const item = page.locator(".tln-script__item").nth(1);
    await item.click();
    const active = await item.evaluate((el) => el.classList.contains("tln-script__item--on"));
    c("scene strip supports touch selection", active);
    await page.getByTitle("All stories", { exact: true }).click();
    for (const name of ["Boneyard", "Research", "Stories"]) {
      await h.btn(page, name).click();
      await page.waitForURL(`**/${name.toLowerCase()}`);
      await page.locator(".tln-library").waitFor();
      c(`${name} fits a phone`, await h.fitsWidth(page));
    }
    await h.btn(page, "Cloud sync", false).click();
    const dlg = page.locator(".tln-dialog");
    const dlgFits = await dlg.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth;
    });
    c("sync dialog fits a phone", dlgFits);
    await h.btn(page, "Close dialog", false).click();
    await page.locator(".tln-storycard").first().click();
    await page.setViewportSize({ width: 1440, height: 900 });
    await h.tab(page, "Map").click();
    c("desktop retains visible inspector", await dock.isVisible());
    const mobBar = await page.locator(".tln-mobile-details-bar").isVisible();
    c("desktop hides mobile details control", !mobBar);
    console.log(`${stats.passed} mobile checks passed`);
  },
  { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
);
