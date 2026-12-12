// Local browser regression: test user entry points, never a real account.
import assert from "node:assert/strict";
import { chromium, type Page } from "playwright-core";

const base = process.env.TLN_URL ?? "http://127.0.0.1:4542";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(base).hostname));
const browser = await chromium.launch({ channel: "msedge", headless: true });

async function openMap(page: Page) {
  await page
    .context()
    .route("**/api/auth/login", (route) => route.fulfill({ json: { configured: false } }));
  await page.goto(base + "/stories");
  await page.getByRole("button", { name: "Open local studio", exact: true }).click();
  await page.getByRole("button", { name: "Open the sample story" }).click({ timeout: 20_000 });
  await page.getByRole("tab", { name: "Map", exact: true }).click();
}

async function openStormDetails(page: Page) {
  await page.getByRole("button", { name: "Story index", exact: true }).click();
  await page.getByRole("button", { name: "Storm tips", exact: true }).click();
  await page.getByRole("button", { name: "Edit details", exact: true }).click();
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await openMap(page);
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  const from = page.locator(".react-flow__node").filter({ hasText: "Storm tips" });
  const to = page
    .locator(".react-flow__node")
    .filter({ has: page.getByText("Flare", { exact: true }) });
  await from.locator(".react-flow__handle.source").dragTo(to.locator(".react-flow__handle.target"));
  const picker = page.getByRole("dialog", { name: "Connect story elements" });
  await picker.waitFor();
  assert.equal(await picker.locator('option[value="precedes"]').count(), 0);
  await picker.getByLabel("Connection type").selectOption("foreshadows");
  await picker.getByLabel("Relationship label (optional)").fill("The warning shot");
  await picker.getByRole("button", { name: "Link", exact: true }).click();
  await picker.waitFor({ state: "hidden" });
  console.log("PASS Canvas drag creates a labeled connection and omits duplicate types");

  await from.click();
  await from.press("Enter");
  await page.waitForFunction(() => document.activeElement?.id === "tln-inspector-title");
  await openStormDetails(page);
  const row = page.locator(".tln-inspector__connection").filter({ hasText: "The warning shot" });
  await row.waitFor();
  assert.match((await row.textContent()) ?? "", /Storm tips.*→.*Flare/);
  await row.getByRole("button", { name: /Edit connection/ }).press("Enter");
  const editor = page.locator(".tln-inspector__connection form");
  await editor.getByLabel("Connection type").selectOption("sets_up");
  await editor.getByLabel("Relationship label (optional)").fill("The second warning");
  await editor.getByLabel("Relationship label (optional)").press("Enter");
  const newRow = page
    .locator(".tln-inspector__connection")
    .filter({ hasText: "The second warning" });
  await newRow.getByText("Sets up", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await row.getByText("Foreshadows", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await newRow.getByText("Sets up", { exact: true }).waitFor();
  await page.getByRole("link", { name: /^Saved on this device,/ }).waitFor();
  await page.reload();
  await openStormDetails(page);
  await newRow.getByText("Sets up", { exact: true }).waitFor();
  console.log(
    "PASS Keyboard editor preserves direction, type and label through Undo, Redo and reload",
  );

  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await openMap(phone);
  await openStormDetails(phone);
  await phone.getByRole("button", { name: "+ Add connection", exact: true }).tap();
  const add = phone.locator("form.tln-conncadd");
  await add.getByLabel("Target node").selectOption({ label: "Headcount (scene)" });
  await add.getByLabel("Connection type").selectOption("precedes");
  await add.getByLabel("Relationship label (optional)").fill("Count the boats");
  await add.getByRole("button", { name: "Link", exact: true }).tap();
  const phoneRow = phone
    .locator(".tln-inspector__connection")
    .filter({ hasText: "Count the boats" });
  await phoneRow.getByRole("button", { name: /Edit connection/ }).tap();
  const phoneEditor = phone.locator(".tln-inspector__connection form");
  await phoneEditor.getByLabel("Relationship label (optional)").clear();
  await phoneEditor.getByRole("button", { name: "Save connection", exact: true }).tap();
  await phoneEditor.waitFor({ state: "hidden" });
  assert.equal(await phoneRow.count(), 0);
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log(
    "PASS Phone-width touch forms add and clear a label without horizontal page overflow",
  );
} finally {
  await browser.close();
}
