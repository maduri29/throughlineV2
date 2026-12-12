// Uses only a fresh local-studio browser profile and the High Water sample.
// Start bun run next dev --hostname 127.0.0.1 --port 4529; then bun verify-characters.ts.
import assert from "node:assert/strict";
import { chromium, type Page } from "playwright-core";

const base = process.env.TLN_URL ?? "http://127.0.0.1:4529";
const preview = process.env.TLN_PREVIEW_DIR;
assert.ok(["127.0.0.1", "localhost"].includes(new URL(base).hostname));
const browser = await chromium.launch({ channel: "msedge", headless: true });
let checks = 0;
const check = (name: string, result: boolean) => {
  assert.ok(result, name);
  console.log(`PASS ${name}`);
  checks++;
};
async function open(page: Page) {
  page.setDefaultTimeout(9500);
  await page
    .context()
    .route("**/api/auth/login", (route) => route.fulfill({ json: { configured: false } }));
  await page.goto(`${base}/stories`);
  await page.getByRole("button", { name: "Open local studio" }).click();
  await page.getByRole("button", { name: "Open the sample story" }).click();
  await page.getByRole("tab", { name: "Characters", exact: true }).click();
  await page.locator(".characters-roster").waitFor();
  if (preview) await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}
async function shot(page: Page, name: string) {
  if (!preview) return;
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await page.screenshot({ path: `${preview}/${name}.png`, animations: "disabled" });
}
try {
  const desktop = await browser.newPage({
    viewport: { width: 1440, height: 960 },
    reducedMotion: "reduce",
  });
  const errors: string[] = [];
  desktop.on("pageerror", (error) => errors.push(error.message));
  await open(desktop);
  const roster = desktop.getByRole("complementary", { name: "Character roster" });
  const dossier = desktop.getByRole("main", { name: "Character dossier" });
  const entries = roster.locator(".characters-roster__item");
  const role = roster.getByLabel("Filter cast by role");
  const appearance = roster.getByLabel("Filter cast by appearance");
  const search = roster.getByRole("textbox", { name: "Find a character" });
  check("cast displays all sample profiles", (await entries.count()) === 4);
  await roster.getByRole("button", { name: /^Maya / }).click();
  await dossier.getByRole("heading", { name: "Maya", exact: true }).waitFor();
  await shot(desktop, "Characters-desktop");
  await role.selectOption({ label: "Protagonist" });
  check(
    "role filter shows only the protagonist",
    (await entries.count()) === 1 && (await entries.first().innerText()).includes("Maya"),
  );
  await search.fill("impossible search");
  await roster.getByRole("status").getByText("No characters match", { exact: false }).waitFor();
  await roster.getByRole("button", { name: "Clear cast filters" }).click();
  check(
    "clear removes search and filters together",
    (await entries.count()) === 4 &&
      (await search.inputValue()) === "" &&
      (await role.inputValue()) === "all",
  );
  await roster.getByLabel("Sort cast").selectOption("scenes");
  check(
    "sort by scenes puts a linked profile first",
    (await entries
      .first()
      .getByText(/[1-9]\d* scenes?/)
      .count()) > 0,
  );
  await dossier.getByRole("button", { name: "Story links", exact: true }).click();
  const sceneLinks = dossier.getByRole("region", { name: "Story context" });
  await sceneLinks.waitFor();
  check(
    "story context shows linked scenes",
    await sceneLinks.getByRole("button", { name: "Manifest", exact: true }).isVisible(),
  );
  await shot(desktop, "Characters-story-links");
  await sceneLinks.getByRole("button", { name: "Manifest", exact: true }).click();
  await desktop.locator(".cm-editor").waitFor();
  check(
    "linked scene opens the selected script scene",
    (await desktop.locator(".tln-script__item--on").innerText()).includes("Manifest"),
  );
  await desktop.getByRole("tab", { name: "Characters", exact: true }).click();
  await roster.getByRole("button", { name: "+ Add", exact: true }).click();
  await dossier.getByRole("textbox", { name: "Name", exact: true }).fill("Abandoned profile");
  await dossier.getByRole("button", { name: "Cancel", exact: true }).click();
  check("canceling a new profile leaves no placeholder", (await entries.count()) === 4);
  await roster.getByRole("button", { name: "+ Add", exact: true }).click();
  check(
    "cannot save a blank profile",
    await dossier.getByRole("button", { name: "Save changes" }).isDisabled(),
  );
  await dossier.getByRole("textbox", { name: "Name", exact: true }).fill("  Noor  ");
  await dossier.getByLabel("Story role", { exact: true }).fill("Foil");
  await dossier
    .getByRole("textbox", { name: "Short summary", exact: true })
    .fill("Mechanical diver on night watch.");
  await dossier.getByRole("button", { name: "Save changes" }).click();
  await dossier.getByRole("heading", { name: "Noor", exact: true }).waitFor();
  await appearance.selectOption("unlinked");
  check(
    "unlinked cast filter includes the new profile",
    await roster.getByRole("button", { name: /^Noor / }).isVisible(),
  );
  await dossier.getByRole("button", { name: "Story links", exact: true }).click();
  await sceneLinks.getByRole("button", { name: "+ Link appearance", exact: true }).click();
  const pick = sceneLinks.getByLabel("Scene appearance", { exact: true });
  const stormTips = await pick.getByRole("option", { name: /Storm tips/ }).getAttribute("value");
  assert.ok(stormTips);
  await pick.selectOption(stormTips);
  await sceneLinks.getByRole("button", { name: "Link scene", exact: true }).click();
  await sceneLinks.getByRole("status").getByText("Linked Storm tips.", { exact: true }).waitFor();
  check(
    "linking a scene removes the profile from the unlinked filter",
    (await roster.getByRole("button", { name: /^Noor / }).count()) === 0,
  );
  await appearance.selectOption("linked");
  await roster.getByRole("button", { name: /^Noor / }).waitFor();
  await sceneLinks.getByRole("button", { name: "+ Link appearance", exact: true }).click();
  check(
    "appearance picker excludes already-linked scenes",
    (await sceneLinks.getByRole("option", { name: /Storm tips/ }).count()) === 0,
  );
  await desktop.getByRole("link", { name: /^Saved on this device,/ }).waitFor();
  await desktop.reload();
  await desktop.getByRole("tab", { name: "Characters", exact: true }).click();
  await roster.getByRole("button", { name: /^Noor / }).click();
  await dossier.getByRole("button", { name: "Story links", exact: true }).click();
  check(
    "saved profile and appearance survive reload",
    await sceneLinks.getByRole("button", { name: "Storm tips", exact: true }).isVisible(),
  );
  check("no browser runtime exceptions", !errors.length);

  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  await open(phone);
  await phone.getByRole("button", { name: "Toggle theme" }).click();
  await phone.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  const phoneRoster = phone.getByRole("complementary", { name: "Character roster" });
  const phoneDossier = phone.getByRole("main", { name: "Character dossier" });
  check(
    "phone opens a full-width roster first",
    (await phoneRoster.isVisible()) && !(await phoneDossier.isVisible()),
  );
  await shot(phone, "Characters-phone-cast");
  await phoneRoster.getByRole("button", { name: /^Maya / }).tap();
  await phoneDossier.getByRole("heading", { name: "Maya", exact: true }).waitFor();
  check("phone replaces the roster with the dossier", !(await phoneRoster.isVisible()));
  await shot(phone, "Characters-phone-profile");
  await phone.setViewportSize({ width: 320, height: 700 });
  check(
    "phone dossier fits at 320px",
    await phoneDossier.evaluate(
      (el) =>
        el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await phoneDossier.getByRole("button", { name: "Back to cast", exact: true }).tap();
  check(
    "back returns to a fitting roster at 320px",
    await phoneRoster.evaluate((el) => !!el.clientWidth && el.scrollWidth <= el.clientWidth),
  );
  console.log(`${checks} Characters browser checks passed`);
} finally {
  await browser.close();
}
