import assert from "node:assert/strict";

import type { Locator, Page } from "playwright-core";
import { openWorkspaceFixture } from "./workspace-browser-fixture";

const { browser, page } = await openWorkspaceFixture();
let passed = 0;
const failures: string[] = [];

function check(name: string, result: boolean) {
  if (result) {
    console.log("PASS " + name);
    passed++;
  } else {
    console.log("FAIL " + name);
    failures.push(name);
  }
}

async function fits(locator: Locator) {
  return locator.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.left >= -1 && rect.right <= innerWidth + 1;
  });
}

async function viewportFits(page: Page, width: number) {
  return page.evaluate(
    (expected) =>
      innerWidth === expected &&
      document.documentElement.scrollWidth <= expected &&
      document.body.scrollWidth <= expected,
    width,
  );
}

try {
  await page.getByRole("button", { name: "Open the sample story" }).tap();
  await page.getByRole("tab", { name: "Script", exact: true }).tap();
  const editor = page.locator(".cm-editor");
  await editor.waitFor();

  const nav = page.getByRole("navigation", { name: "Script mobile navigation" });
  const rail = page.locator(".tln-script__rail");
  const preview = page.locator(".tln-script__preview");
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await nav.getByRole("button", { name: /^Scenes/ }).tap();
    const items = rail.locator(".tln-script__item");
    await items.nth(1).waitFor();
    const first = await items.first().boundingBox();
    const second = await items.nth(1).boundingBox();
    check(
      "scenes rail stacks rows at " + width + "px",
      Boolean(first && second && second.y >= first.y + first.height - 1),
    );
    check("scenes rail hides editor at " + width + "px", !(await editor.isVisible()));
    check(
      "scenes rail fits viewport at " + width + "px",
      (await viewportFits(page, width)) &&
        (await fits(rail)) &&
        (await fits(rail.locator(".tln-script__ep-pills"))),
    );
    check(
      "active lens tab fits at " + width + "px",
      await fits(page.getByRole("tab", { name: "Script", exact: true })),
    );
    const title = await items.nth(1).locator(".tln-script__ttl").textContent();
    assert.ok(title);
    await items.nth(1).tap();
    await editor.waitFor();
    check(
      "touch selection opens the chosen scene at " + width + "px",
      (await page.locator(".tln-slug-banner__title").textContent()) === title,
    );
    const toolbar = page.locator(".tln-script__toolbar");
    check(
      "editor and toolbar controls fit viewport at " + width + "px",
      (await viewportFits(page, width)) &&
        (await fits(editor)) &&
        (await fits(toolbar.locator(".tln-script__scene-nav"))) &&
        (await fits(toolbar.locator(".tln-script__tool-actions"))),
    );
    const jump = toolbar.getByTitle("Jump to scene or episode");
    await jump.tap();
    const jumpDialog = toolbar.getByRole("dialog", { name: "Jump to scene" });
    await jumpDialog.waitFor();
    check("scene jump dialog fits at " + width + "px", await fits(jumpDialog));
    await jumpDialog.getByRole("textbox", { name: "Search scene to jump to" }).press("Escape");
    await jumpDialog.waitFor({ state: "hidden" });

    await nav.getByRole("button", { name: "Preview", exact: true }).tap();
    await preview.waitFor();
    check(
      "preview is separate from writing at " + width + "px",
      (await viewportFits(page, width)) && (await fits(preview)) && !(await editor.isVisible()),
    );
    await nav.getByRole("button", { name: "Write", exact: true }).tap();

    await editor.waitFor();
    await page.locator(".tln-script__toolbar summary[aria-label='Export script']").tap();
    const downloads = page
      .locator(".tln-script__toolbar")
      .getByRole("menu")
      .filter({ has: page.getByRole("button", { name: "Close download menu" }) });
    await downloads.waitFor();
    check(
      "download sheet fits at " + width + "px",
      (await viewportFits(page, width)) && (await fits(downloads)),
    );
    await downloads.getByRole("button", { name: "Close download menu" }).tap();
    await downloads.waitFor({ state: "hidden" });

    await page.getByRole("button", { name: "Screenplay typography and Telugu fonts" }).tap();
    const typography = page.getByRole("dialog", { name: "Script Typography" });
    await typography.waitFor();
    check(
      "typography sheet fits at " + width + "px",
      (await viewportFits(page, width)) && (await fits(typography)),
    );
    await typography.getByRole("button", { name: "Close typography menu" }).tap();
    await typography.waitFor({ state: "hidden" });
  }

  await page.setViewportSize({ width: 320, height: 844 });
  await page.getByRole("button", { name: "Edit scene title and heading", exact: true }).tap();
  const title = page.getByRole("textbox", { name: "Scene Title", exact: true });
  const heading = page.getByRole("textbox", { name: "Scene Heading", exact: true });
  check(
    "heading editor fields fit at 320px",
    (await viewportFits(page, 320)) && (await fits(title)) && (await fits(heading)),
  );
  const renamed = "Touch Test Outline";
  await title.fill(renamed);
  await heading.fill("INTERIOR COURTYARD - PLATFORM 2");
  const presets = page.getByRole("group", { name: "Heading quick presets" });
  await presets.getByRole("button", { name: "EXT.", exact: true }).tap();
  await presets.getByRole("button", { name: "NIGHT", exact: true }).tap();
  const expectedSlug = "EXT. INTERIOR COURTYARD - PLATFORM 2 - NIGHT";
  check(
    "touch presets preserve the location and outline title",
    (await heading.inputValue()) === expectedSlug && (await title.inputValue()) === renamed,
  );
  await page.getByRole("button", { name: "Save changes", exact: true }).tap();
  await heading.waitFor({ state: "hidden" });
  check(
    "saving updates the distinct title and graph-linked slug",
    (await page.locator(".tln-slug-banner__title").textContent()) === renamed &&
      (await page.locator(".tln-slug-banner__slug").textContent()) === expectedSlug,
  );
  await nav.getByRole("button", { name: /^Scenes/ }).tap();
  const selected = rail.locator(".tln-script__item[aria-current=true]");
  check(
    "scene rail preview reflects stored title and location",
    (await selected.locator(".tln-script__ttl").textContent()) === renamed &&
      (await selected.locator(".tln-script__item-slug-preview").textContent()) === expectedSlug,
  );

  await page.setViewportSize({ width: 1100, height: 844 });
  check(
    "desktop keeps the rail and editor side by side",
    (await rail.isVisible()) && (await editor.isVisible()) && !(await nav.isVisible()),
  );
  console.log(passed + " Script browser regression checks passed");
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
}
