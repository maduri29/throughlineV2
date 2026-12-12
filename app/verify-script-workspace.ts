// Uses the local-studio High Water sample and a disposable browser profile.
// Start bun run next dev --hostname 127.0.0.1 --port 4529; then bun verify-script-workspace.ts.
import assert from "node:assert/strict";
import { chromium, type Page } from "playwright-core";

const base = process.env.TLN_URL ?? "http://127.0.0.1:4529";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(base).hostname));
const browser = await chromium.launch({ channel: "msedge", headless: true });
const out = process.env.TLN_PREVIEW_DIR;
let passed = 0;

function check(label: string, value: boolean) {
  assert.ok(value, label);
  console.log(`PASS ${label}`);
  passed++;
}

async function open(page: Page) {
  page.setDefaultTimeout(8500);
  await page
    .context()
    .route("**/api/auth/login", (route) => route.fulfill({ json: { configured: false } }));
  await page.goto(`${base}/stories`);
  await page.getByRole("button", { name: "Open local studio" }).click();
  await page.getByRole("button", { name: "Open the sample story" }).click();
  await page.getByRole("tab", { name: "Script", exact: true }).click();
  await page.locator(".cm-content").waitFor();
  if (out) await page.addStyleTag({ content: "nextjs-portal {display:none!important}" });
}

const fixture =
  "The floodlights flicker. Maya brings the airboat alongside the jetty." +
  "\n\n@మాయ" +
  "\nనీరు ఇంకా పెరుగుతోంది." +
  "\n\n/* private draft note */" +
  "\n\nA bell rings out across the water.";

try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
    reducedMotion: "reduce",
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page);
  const write = page.locator(".tln-script");
  const editor = write.locator(".cm-content");
  const reader = page.getByRole("region", { name: "Full draft" });
  const preview = page.getByRole("region", { name: "Formatted screenplay preview" });
  await preview.getByText(/No draft text yet/).waitFor();
  check(
    "unstarted scene preview excludes scaffold text",
    (await preview.innerText()).includes("No draft text yet"),
  );
  await write.getByRole("button", { name: "Start blank" }).click();
  await page.waitForFunction(
    () => document.querySelector(".cm-content")?.textContent?.trim() === "",
  );
  check(
    "Start blank clears the template and focuses the editor",
    await editor.evaluate((el) => document.activeElement === el),
  );
  await page.keyboard.insertText(fixture);
  await preview.getByText("A bell rings out across the water.").waitFor();
  check(
    "scene preview keeps Telugu dialogue and resumes after single-line comments",
    (await preview.innerText()).includes("నీరు ఇంకా పెరుగుతోంది.") &&
      !(await preview.innerText()).includes("private draft note"),
  );
  check(
    "script progress counts only started scenes",
    (await write.locator(".tln-script__draft-count").innerText()).includes("1/17"),
  );
  if (out) await page.screenshot({ path: `${out}/Script-desktop.png`, animations: "disabled" });

  await write.getByRole("button", { name: "Read draft" }).click();
  await reader.waitFor();
  const scenes = reader.locator("[data-draft-scene]");
  check(
    "full draft renders all scenes in order with outline gaps marked",
    (await scenes.count()) === 17 &&
      (await scenes.first().innerText()).includes("Storm tips") &&
      (await scenes.nth(1).innerText()).includes("Outline only"),
  );
  check(
    "full draft retains edits made just before switching",
    (await scenes.first().innerText()).includes("నీరు ఇంకా పెరుగుతోంది."),
  );
  if (out) await page.screenshot({ path: `${out}/Script-reader.png`, animations: "disabled" });
  const jump = reader.getByRole("combobox", { name: "Jump in full draft" });
  const thirdId = await scenes.nth(2).getAttribute("data-draft-scene");
  assert.ok(thirdId);
  await jump.selectOption(thirdId);
  check(
    "reader jump moves focus to the chosen scene",
    await scenes.nth(2).evaluate((el) => document.activeElement === el),
  );
  await scenes
    .nth(2)
    .getByRole("button", { name: /^Edit scene 3:/ })
    .click();
  await editor.waitFor();
  check(
    "Edit from the reader selects the exact scene",
    (await write.locator(".tln-slug-banner__title").innerText()).includes("Flare"),
  );

  await page.getByRole("tab", { name: "Timeline", exact: true }).click();
  const timelineEditor = page.getByRole("complementary", { name: "Scene editor" });
  await timelineEditor.waitFor();
  check(
    "the scene selected in Script stays selected in Timeline",
    (await timelineEditor.getByLabel("Scene title").inputValue()) === "Flare",
  );
  await page.getByRole("tab", { name: "Script", exact: true }).click();
  await editor.waitFor();
  const rail = write.getByRole("complementary", { name: "Script sequence and scenes" });
  const firstSequence = rail.getByRole("region", { name: "E1 · RISE" });
  await firstSequence.locator(".tln-script__ep-toggle-btn").click();
  check(
    "sequence can collapse while browsing",
    !(await firstSequence.locator(".tln-script__item").count()),
  );
  const sceneSearch = rail.getByRole("searchbox", { name: /search scene/i });
  await sceneSearch.fill("headcount");
  check(
    "rail search reveals matches inside a collapsed sequence without allowing reorder",
    (await firstSequence.locator(".tln-script__item").count()) === 1 &&
      (await firstSequence.getByRole("button", { name: "Move scene down" }).count()) === 0,
  );
  await sceneSearch.clear();
  await write.getByRole("button", { name: "Hide preview" }).click();
  check("desktop preview can be collapsed", !(await preview.isVisible()));
  await write.getByRole("button", { name: "Show preview" }).click();
  check("desktop preview can be restored", await preview.isVisible());
  await write.getByRole("button", { name: "Focus", exact: true }).click();
  check(
    "focus mode retains the writing editor and hides the draft controls",
    (await editor.isVisible()) &&
      !(await write.getByRole("button", { name: "Read draft" }).isVisible()),
  );
  await page.keyboard.press("Escape");
  check(
    "Escape exits focus mode",
    await write.getByRole("button", { name: "Focus", exact: true }).isVisible(),
  );
  await page.getByRole("link", { name: /^Saved on this device,/ }).waitFor();
  await page.reload();
  await page.getByRole("tab", { name: "Script", exact: true }).click();
  await preview.getByText("A bell rings out across the water.").waitFor();
  check(
    "normal autosave retains the script across reload",
    (await preview.innerText()).includes("నీరు ఇంకా పెరుగుతోంది."),
  );
  check("no browser runtime exceptions", errors.length === 0);

  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  await open(phone);
  const mobile = phone.locator(".tln-script");
  const mobileEditor = mobile.locator(".cm-content");
  await mobile.getByRole("button", { name: "Start blank" }).tap();
  await mobileEditor.focus();
  await phone.keyboard.insertText(fixture);
  await mobile.getByRole("button", { name: "Preview", exact: true }).tap();
  const mobilePreview = mobile.getByRole("region", { name: "Formatted screenplay preview" });
  await mobilePreview.getByText("నీరు ఇంకా పెరుగుతోంది.").waitFor();
  check("phone scene preview renders Telugu dialogue", await mobilePreview.isVisible());
  if (out) {
    await phone.getByRole("link", { name: /^Saved on this device,/ }).waitFor();
    await phone.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await phone.screenshot({ path: `${out}/Script-phone.png`, animations: "disabled" });
  }
  for (const width of [390, 320]) {
    await phone.setViewportSize({ width, height: 844 });
    await mobile.getByRole("button", { name: "Read draft" }).tap();
    await phone.getByRole("region", { name: "Full draft" }).waitFor();
    check(
      `reader fits and scrolls at ${width}px`,
      await phone.evaluate(() => {
        const reader = document.querySelector(".script-reader");
        return (
          !!reader &&
          reader.scrollHeight > reader.clientHeight &&
          reader.scrollWidth <= reader.clientWidth &&
          document.documentElement.scrollWidth <= innerWidth
        );
      }),
    );
    await mobile.getByRole("button", { name: "Back to writing" }).tap();
    await mobile.getByRole("button", { name: "Write", exact: true }).tap();
    check(
      `writer remains usable at ${width}px`,
      (await mobileEditor.isVisible()) &&
        (await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth)),
    );
  }
  console.log(`\n${passed} Script browser checks passed`);
} finally {
  await browser.close();
}
