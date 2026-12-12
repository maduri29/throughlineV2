// Uses a disposable local-studio browser profile and the High Water sample.
// Start bun run next dev --hostname 127.0.0.1 --port 4529; then bun verify-map.ts.
import assert from "node:assert/strict";
import { chromium, type Page } from "playwright-core";

const base = process.env.TLN_URL ?? "http://127.0.0.1:4529";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(base).hostname));
const browser = await chromium.launch({ channel: "msedge", headless: true });
const dir = process.env.TLN_PREVIEW_DIR;
let passed = 0;
function check(label: string, result: boolean) {
  assert.ok(result, label);
  console.log(`PASS ${label}`);
  passed++;
}
async function open(page: Page) {
  page.setDefaultTimeout(8000);
  await page
    .context()
    .route("**/api/auth/login", (route) => route.fulfill({ json: { configured: false } }));
  await page.goto(`${base}/stories`);
  await page.getByRole("button", { name: "Open local studio" }).click();
  await page.getByRole("button", { name: "Open the sample story" }).click();
  await page.getByRole("tab", { name: "Map", exact: true }).click();
  await page.getByRole("region", { name: "Story Map", exact: true }).waitFor();
  if (dir) await page.addStyleTag({ content: "nextjs-portal {display:none!important}" });
}

try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
    reducedMotion: "reduce",
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page);
  const map = page.getByRole("region", { name: "Story Map", exact: true });
  const canvas = map.locator(".map-canvas");
  const viewport = canvas.locator(".react-flow__viewport");
  const legend = map.getByRole("group", { name: "Map categories" });
  const search = map.getByRole("textbox", { name: "Find on the map" });
  const edges = canvas.locator(".react-flow__edge");
  const getNode = (name: string) =>
    canvas.locator(".react-flow__node").filter({ has: page.getByText(name, { exact: true }) });
  await getNode("Storm tips").waitFor();
  check(
    "desktop starts on the canvas",
    (await map
      .getByRole("button", { name: "Canvas", exact: true })
      .getAttribute("aria-pressed")) === "true",
  );
  check("flashback is represented once on the canvas", (await getNode("Solo run").count()) === 1);
  const initial = await edges.count();
  check("default canvas shows non-structure links", initial > 0);
  if (dir) {
    await map.getByRole("button", { name: "Fit", exact: true }).click();
    await page.screenshot({ path: `${dir}/Map-desktop.png`, animations: "disabled" });
  }
  const structureLinks = map.getByRole("button", { name: "Structure links" });
  await structureLinks.click();
  await page.waitForFunction(
    (before) => document.querySelectorAll(".react-flow__edge").length > before,
    initial,
  );
  check("structure link toggle reveals containment links", (await edges.count()) > initial);
  await structureLinks.click();
  await page.waitForFunction(
    (before) => document.querySelectorAll(".react-flow__edge").length === before,
    initial,
  );
  await search.focus();
  await page.keyboard.press("Tab");
  check(
    "Tab navigates from search to Add without a focus trap",
    await map
      .getByRole("button", { name: "Add", exact: true })
      .evaluate((el) => el === document.activeElement),
  );
  await search.fill("storm tips");
  const index = map.getByRole("region", { name: "Story index", exact: true });
  await index.waitFor();
  check(
    "search opens the index with one matching item",
    (await index.locator(".map-index__item").count()) === 1,
  );
  await index.getByRole("button", { name: "Storm tips", exact: true }).click();
  await index.getByRole("button", { name: "Show on canvas" }).click();
  await canvas.waitFor();
  const node = getNode("Storm tips");
  await node.waitFor();
  await page.waitForFunction(() => {
    const card = document.querySelector(".react-flow__node.selected .tln-card");
    const canvas = document.querySelector(".tln-flow");
    if (!card || !canvas) return false;
    const a = card.getBoundingClientRect(),
      b = canvas.getBoundingClientRect();
    return a.width > 130 && Math.abs((a.left + a.right - b.left - b.right) / 2) < 18;
  });
  check(
    "Show on canvas selects and centers the matching scene",
    await node.evaluate((element) => element.classList.contains("selected")),
  );
  const centered = await viewport.getAttribute("style");
  await map.getByRole("button", { name: "Selected links" }).click();
  await canvas.locator(".tln-map-node--context").first().waitFor();
  await page.waitForFunction(
    (before) => document.querySelectorAll(".react-flow__edge").length < before,
    initial,
  );
  check(
    "Selected links isolates the scene’s relationships",
    (await edges.count()) < initial && (await canvas.locator(".tln-map-node--context").count()) > 0,
  );
  await map.getByRole("button", { name: "Fit", exact: true }).click();
  await page.waitForFunction(
    (before) => document.querySelector(".react-flow__viewport")?.getAttribute("style") !== before,
    centered,
  );
  check("Fit frames the selected neighborhood", true);
  if (dir) await page.screenshot({ path: `${dir}/Map-focused.png`, animations: "disabled" });
  await map.getByRole("button", { name: "Selected links" }).click();
  await legend.getByRole("button", { name: /^Flashback/ }).click();
  check(
    "category filters remove flashbacks from the canvas",
    (await getNode("Solo run").count()) === 0,
  );
  await map.getByRole("button", { name: "Show all", exact: true }).click();
  await getNode("Solo run").waitFor();
  const beforeOverview = await viewport.getAttribute("style");
  await map.getByRole("button", { name: "Fit", exact: true }).click();
  await page.waitForFunction(
    (before) => document.querySelector(".react-flow__viewport")?.getAttribute("style") !== before,
    beforeOverview,
  );
  await page.waitForFunction(() => {
    const node = document.querySelector(
      '.react-flow__node[aria-label="Storm tips"] .react-flow__handle.source',
    );
    const target = document.querySelector(
      '.react-flow__node[aria-label="Flare"] .react-flow__handle.target',
    );
    if (!node || !target) return false;
    return [node, target].every((el) => {
      const b = el.getBoundingClientRect();
      return b.width > 0 && document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) === el;
    });
  });
  const origin = await getNode("Storm tips").locator(".react-flow__handle.source").boundingBox();
  const destination = await getNode("Flare").locator(".react-flow__handle.target").boundingBox();
  assert.ok(origin && destination);
  const linksBeforeCancel = await edges.count();
  await page.mouse.move(origin.x + origin.width / 2, origin.y + origin.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    destination.x + destination.width / 2,
    destination.y + destination.height / 2,
    { steps: 10 },
  );
  await page.mouse.up();
  const picker = map.getByRole("dialog", { name: "Connect story elements" });
  await picker.waitFor();
  const bounds = await picker.boundingBox();
  check(
    "drag-to-connect opens an in-bounds picker",
    !!bounds &&
      bounds.x >= 0 &&
      bounds.y >= 0 &&
      bounds.x + bounds.width <= 1440 &&
      bounds.y + bounds.height <= 960,
  );
  await page.keyboard.press("Escape");
  await picker.waitFor({ state: "hidden" });
  check("Escape cancels without adding a link", (await edges.count()) === linksBeforeCancel);
  await search.fill("not a story element");
  await index.getByRole("button", { name: "Reset map search and filters" }).click();
  check(
    "reset clears a stale search",
    (await search.inputValue()) === "" && (await index.locator(".map-index__item").count()) > 2,
  );
  await index.getByRole("button", { name: "Storm tips", exact: true }).click();
  await index.getByRole("button", { name: "Open script" }).click();
  await page.locator(".cm-editor").waitFor();
  check(
    "scene action opens the corresponding Script scene",
    (await page.locator(".tln-script__item--on").innerText()).includes("Storm tips"),
  );
  await page.getByRole("tab", { name: "Map", exact: true }).click();
  await search.fill("storm tips");
  await map.getByRole("button", { name: "Add", exact: true }).click();
  await map
    .locator(".tln-addmenu__list")
    .getByRole("button", { name: "Scene", exact: true })
    .click();
  const editor = page.locator(".tln-dock");
  await index.getByRole("button", { name: "New scene", exact: true }).waitFor();
  check(
    "Add Scene creates a visible, selected scene and clears the search",
    (await search.inputValue()) === "" &&
      (await index
        .getByRole("button", { name: "New scene", exact: true })
        .getAttribute("aria-expanded")) === "true" &&
      (await editor.isVisible()),
  );
  await index.getByRole("button", { name: "Show on canvas" }).click();
  await getNode("New scene").waitFor();
  check(
    "new scenes appear in the graph as well as the index",
    (await getNode("New scene").count()) === 1,
  );
  await page.getByRole("link", { name: /^Saved on this device,/ }).waitFor();
  await page.reload();
  await page.getByRole("tab", { name: "Map", exact: true }).click();
  check(
    "the new scene survives reload",
    await getNode("New scene")
      .waitFor()
      .then(() => true),
  );
  check("no browser runtime exceptions", errors.length === 0);

  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  await open(phone);
  const phoneMap = phone.getByRole("region", { name: "Story Map", exact: true });
  const phoneIndex = phoneMap.getByRole("region", { name: "Story index", exact: true });
  check("phone opens the touch-friendly index", await phoneIndex.isVisible());
  await phone.getByRole("button", { name: "Toggle theme" }).click();
  await phone.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  await phoneIndex.getByRole("button", { name: "Storm tips", exact: true }).tap();
  await phoneIndex.getByRole("button", { name: "Show on canvas" }).waitFor();
  await phone.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  if (dir) await phone.screenshot({ path: `${dir}/Map-phone.png`, animations: "disabled" });
  await phoneIndex.getByRole("button", { name: "Edit details" }).tap();
  check(
    "phone can open the existing inspector from a result",
    await phone.locator(".tln-dock--open").isVisible(),
  );
  await phone.getByRole("button", { name: "Close details", exact: true }).tap();
  await phoneIndex.getByRole("button", { name: "Show on canvas" }).tap();
  await phoneMap.locator(".map-canvas:not(.is-hidden)").waitFor();
  for (const width of [390, 320]) {
    await phone.setViewportSize({ width, height: 844 });
    check(
      `canvas and controls fit at ${width}px`,
      await phoneMap.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await phone.setViewportSize({ width: 390, height: 844 });
  await phoneMap.getByRole("button", { name: "Center", exact: true }).tap();
  if (dir) await phone.screenshot({ path: `${dir}/Map-phone-canvas.png`, animations: "disabled" });
  console.log(`\n${passed} Map browser checks passed`);
} finally {
  await browser.close();
}
