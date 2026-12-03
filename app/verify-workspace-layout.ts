import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { Locator } from "playwright-core";
import { openWorkspaceFixture } from "./workspace-browser-fixture";

const out = process.env.TLN_SHOTS;
if (out) await mkdir(out, { recursive: true });
const { browser, page } = await openWorkspaceFixture();
let passed = 0;

function check(condition: boolean, label: string) {
  assert.ok(condition, label);
  passed++;
  console.log("PASS " + label);
}
async function snap(name: string) {
  if (out) {
    await page.screenshot({
      path: join(out, name + ".png"),
      animations: "disabled",
      style: "nextjs-portal{display:none}",
    });
  }
}
async function fits(locator: Locator) {
  return locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.left >= -1 && r.right <= innerWidth + 1;
  });
}
async function bounds(width: number) {
  return page.evaluate((w) => document.documentElement.scrollWidth <= w && innerWidth === w, width);
}
async function navigate(name: string) {
  await page
    .getByRole("navigation", { name: "Sections" })
    .getByRole("button", { name, exact: true })
    .tap();
}
async function selectLens(name: string, selector: string) {
  await page.getByRole("tab", { name, exact: true }).tap();
  await page.locator(selector).waitFor();
}
async function goToLibrary() {
  await page.getByTitle("All stories", { exact: true }).first().tap();
  await page.getByRole("heading", { name: "Your stories", exact: true }).waitFor();
}

try {
  const create = page.getByRole("button", { name: "New story", exact: true });
  const sample = page.getByRole("button", { name: "Open the sample story", exact: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await sample.waitFor();
  check(await fits(create), "empty library keeps New story in view");
  await snap("01-library-empty");
  // The first Tab lands on a visible skip link in a newly loaded workspace.
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to workspace" });
  check(
    await skip.evaluate((el) => document.activeElement === el),
    "keyboard can skip to workspace",
  );
  await page.keyboard.press("Enter");
  check(
    await page.locator("#workspace-main").evaluate((el) => document.activeElement === el),
    "skip link places focus on the workspace",
  );
  await create.tap();
  const workingTitle = page.getByRole("textbox", { name: "New story title" });
  await workingTitle.waitFor();
  check(
    await workingTitle.evaluate((el) => document.activeElement === el),
    "creation focuses its working-title input",
  );
  await workingTitle.press("Escape");
  await workingTitle.waitFor({ state: "hidden" });
  check(
    await create.evaluate((el) => document.activeElement === el),
    "cancel restores New story focus",
  );

  await sample.tap();
  await page.locator(".tln-flow").waitFor();
  await snap("02-map");
  const filters = page.getByRole("group", { name: "Map filters" });
  const scenes = filters.getByRole("button", { name: "Scene", exact: true });
  await scenes.tap();
  check(
    (await scenes.getAttribute("aria-pressed")) === "false",
    "map filter exposes its off state",
  );
  await scenes.tap();
  const add = filters.getByTitle("Add entity");
  await add.tap();
  check(
    (await filters.getByRole("button", { name: "Location", exact: true }).last().isVisible()) &&
      (await add.getAttribute("aria-expanded")) === "true",
    "map Add menu remains available",
  );
  await add.tap();

  await selectLens("Timeline", ".sequence-board");
  const findScene = page.getByRole("textbox", { name: "Find a scene" });
  await findScene.fill("Radio Silence");
  await page.locator(".sequence-board__card").first().waitFor();
  check(
    (await page.locator(".sequence-board__card").count()) === 1,
    "Timeline search finds the actual scene",
  );
  await findScene.fill("");
  await snap("03-timeline");
  await selectLens("Characters", ".characters-workspace");
  await page.getByRole("textbox", { name: "Find a character" }).fill("Maya");
  const maya = page
    .getByRole("complementary", { name: "Character roster" })
    .getByRole("button", { name: /Maya/ })
    .first();
  await maya.tap();
  check(
    (await page
      .locator(".character-dossier")
      .getByRole("heading", { name: "Maya", exact: true })
      .count()) === 1,
    "selecting a character opens her existing dossier",
  );
  await snap("04-characters");
  await selectLens("Script", ".cm-editor");
  check(
    !(await page.locator(".tln-script__rail").getByText("New flashback", { exact: true }).count()),
    "Map toolbar interaction does not create an unintended scene",
  );

  const availableFonts = await page.evaluate(async () => {
    const probes = [
      ['700 24px "Space Grotesk"', "High Water"],
      ['600 16px "Manrope"', "Scene heading"],
      ['400 16px "Noto Sans Telugu"', "తెలుగు"],
      ['700 16px "Noto Serif Telugu"', "తెలుగు"],
      ['400 16px "Mandali"', "తెలుగు"],
      ['400 16px "Ramabhadra"', "తెలుగు"],
      ['400 16px "Suranna"', "తెలుగు"],
      ['italic 700 16px "Courier Prime"', "FADE IN:"],
    ] as const;
    return Promise.all(
      probes.map(async ([spec, sample]) => {
        const faces = await document.fonts.load(spec, sample);
        return faces.length > 0 && faces.every((face) => face.status === "loaded");
      }),
    );
  });
  check(
    availableFonts.every(Boolean),
    "all geometric and screenplay font families load in the network-isolated browser",
  );
  const scriptDownloads = page.locator(".tln-script__toolbar .script-downloads");
  await scriptDownloads.locator("summary").tap();
  const [print] = await Promise.all([
    page.waitForEvent("popup"),
    scriptDownloads.getByRole("menuitem", { name: /Print.*PDF/ }).tap(),
  ]);
  try {
    await print.locator(".title-page h1").waitFor();
    check(
      (await print.locator(".title-page h1").textContent()) === "HIGH WATER",
      "PDF preview still opens with the real project title",
    );
  } finally {
    await print.close();
  }
  await snap("05-script");
  const toggle = page.getByRole("button", { name: "Toggle theme" });
  const priorTheme = await page.locator(".tln-app").getAttribute("data-theme");
  await toggle.tap();
  check(
    (await page.locator(".tln-app").getAttribute("data-theme")) !== priorTheme,
    "theme switch updates the actual workspace",
  );
  await snap("06-script-light");
  await toggle.tap();

  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await selectLens("Map", ".tln-flow");
    check(
      await page
        .locator(width <= 900 ? ".tln-header__project" : ".tln-story-bar__title")
        .evaluate((el) => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth + 2),
      "Sample project title is readable at " + width,
    );

    check(
      (await bounds(width)) && (await fits(filters)) && (await fits(add)),
      "Map controls fit at " + width,
    );
    await selectLens("Timeline", ".sequence-board");
    check((await bounds(width)) && (await fits(findScene)), "Timeline search fits at " + width);
    await selectLens("Characters", ".characters-workspace");
    check(
      (await bounds(width)) &&
        (await fits(page.getByRole("textbox", { name: "Find a character" }))),
      "Characters filters fit at " + width,
    );
    await selectLens("Script", ".cm-editor");
    check(
      (await bounds(width)) &&
        (await fits(page.locator(".cm-editor"))) &&
        (await fits(page.getByRole("tab", { name: "Script", exact: true }))),
      "Script can be used at " + width,
    );
    if (width === 390) {
      const mobileExport = page.locator(".tln-story-bar summary[aria-label='Export script']");
      check(
        await mobileExport.evaluate((element) => {
          const target = element.getBoundingClientRect();
          return target.width >= 44 && target.height >= 44;
        }),
        "mobile Export script retains its name and a 44px target",
      );
      await snap("11-script-390");
    }
  }

  await goToLibrary();
  const current = page.getByRole("region", { name: "Current project" });
  await current.waitFor();
  check(
    await current
      .getByRole("button", { name: /High Water/i })
      .first()
      .isVisible(),
    "returning to Stories shows the actual current project",
  );
  const frame = current.locator(".tln-storycard__frame");
  const shelfCard = current.getByRole("button", { name: /High Water.*17 scenes/i });
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    check((await bounds(width)) && (await fits(frame)), "Projection fits at " + width);
    check(
      await frame.evaluate((el) => {
        const style = getComputedStyle(el.querySelector(".tln-storycard__projection")!);
        return style.transform === "none" && style.transitionDuration === "0s";
      }),
      "Projection is static with touch at " + width,
    );
    if (width === 390) await snap("13-projection-mobile");
  }
  check((await shelfCard.count()) === 1, "Projection preserves a single accessible scene count");
  await snap("07-story-library");
  await toggle.tap();
  await snap("14-projection-light");
  await toggle.tap();
  const deleteProject = current.getByRole("button", { name: "Delete project High Water" });
  await deleteProject.tap();
  const deleteDialog = page.getByRole("dialog", { name: /Delete.*High Water/i });
  await deleteDialog.getByRole("button", { name: "Cancel" }).tap();
  await deleteDialog.waitFor({ state: "hidden" });
  check(await shelfCard.isVisible(), "Projection leaves delete confirmation and cancel accessible");
  await shelfCard.tap();
  await page.locator(".tln-flow, .cm-editor").first().waitFor();
  await goToLibrary();
  await shelfCard.waitFor();
  check(await shelfCard.isVisible(), "Projection keeps its project navigation path");
  const search = page.getByRole("textbox", { name: "Search stories" });
  await search.fill("nonexistent");
  await page.getByRole("heading", { name: "No stories found" }).waitFor();
  check((await current.count()) === 0, "catalog search doesn't show an irrelevant current project");
  await search.fill("");
  await page.getByRole("button", { name: "Quick search" }).tap();
  const palette = page.getByRole("dialog", { name: "Quick search and commands" });
  await palette.waitFor();
  check(await fits(palette), "keyboard command palette stays on screen");
  await palette.getByRole("combobox").press("Escape");
  await palette.waitFor({ state: "hidden" });
  await page.setViewportSize({ width: 390, height: 844 });
  check(
    (await bounds(390)) && (await fits(create)) && (await fits(search)),
    "Stories actions fit at 390",
  );
  await snap("10-library-390");
  await page.setViewportSize({ width: 1440, height: 900 });

  await navigate("Boneyard");
  await page.getByRole("heading", { name: "Boneyard", exact: true }).waitFor();
  const idea = page.getByRole("textbox", { name: "New idea" });
  await idea.fill("A quiet test idea in this disposable fixture.");
  check(
    await page.getByRole("button", { name: "Keep idea" }).isEnabled(),
    "Boneyard capture action still responds to draft text",
  );
  await idea.fill("");
  await snap("08-boneyard");
  await navigate("Research");
  await page.getByRole("heading", { name: "Research", exact: true }).waitFor();
  const shelf = page.getByRole("tab", { name: /Shelf/ });
  await shelf.tap();
  check((await shelf.getAttribute("aria-selected")) === "true", "Research shelf still opens");
  await page.getByRole("tab", { name: /My research/ }).tap();
  check(
    await fits(page.getByRole("combobox", { name: "Which story" })),
    "research scope filter stays accessible",
  );
  await snap("09-research");
  await page.getByRole("link", { name: "Account", exact: true }).tap();
  await page.locator(".profile-card").waitFor();
  check(
    await page.getByRole("button", { name: "Sign out" }).isVisible(),
    "authenticated profile actions remain reachable",
  );
  await snap("12-profile");

  const desktop = await openWorkspaceFixture(undefined, { touch: false });
  try {
    await desktop.page.setViewportSize({ width: 1440, height: 900 });
    await desktop.page.getByRole("button", { name: "Open the sample story" }).click();
    await desktop.page.locator(".tln-flow").waitFor();
    await desktop.page.getByTitle("All stories", { exact: true }).first().click();
    const projection = desktop.page.locator(".tln-storycard__projection");
    const story = desktop.page.getByRole("button", { name: /High Water.*17 scenes/i });
    await story.waitFor();
    await desktop.page.evaluate(() => document.fonts.ready);
    const cardGeometry = () =>
      story.evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return [x + scrollX, y + scrollY, width, height];
      });
    await story.scrollIntoViewIfNeeded();
    const before = await cardGeometry();
    check(
      await projection.evaluate((el) => {
        const duration = getComputedStyle(el).transitionDuration;
        return matchMedia("(hover: hover) and (pointer: fine)").matches && duration === "0.53s";
      }),
      "Projection motion is enabled for desktop fine pointers",
    );
    await story.hover();
    await desktop.page.waitForFunction(
      () =>
        getComputedStyle(document.querySelector(".tln-storycard__projection")!).transform !==
        "none",
    );
    check(
      (await cardGeometry()).every(
        (coord, index) => Math.abs(coord - (before[index] ?? Number.NaN)) < 0.5,
      ),
      "Hover moves the artwork without shifting the project card",
    );
    await desktop.page.emulateMedia({ reducedMotion: "reduce" });
    check(
      await projection.evaluate((el) => {
        const style = getComputedStyle(el);
        return style.transform === "none" && style.transitionDuration === "0s";
      }),
      "Reduced motion keeps the full composition stationary during hover",
    );
  } finally {
    await desktop.browser.close();
  }
  console.log(passed + " workspace layout checks passed");
} finally {
  await browser.close();
}
