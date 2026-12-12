// Run against an isolated dev server: bun run next dev --hostname 127.0.0.1 --port 4529.
// In another terminal: bun verify-timeline.ts. Uses installed Microsoft Edge.
import assert from "node:assert/strict";
import { chromium, type Page } from "playwright-core";

const base = process.env.TLN_URL ?? "http://127.0.0.1:4529";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(base).hostname), "Use a local dev server");
const browser = await chromium.launch({ channel: "msedge", headless: true });
const title = "Timeline fixture: the witness returns";
const second = "Timeline fixture: the harbor closes";
let passed = 0;

function check(name: string, result: boolean) {
  assert.ok(result, name);
  console.log(`PASS ${name}`);
  passed++;
}

async function openSample(page: Page) {
  // Never use a live account or the user's normal browser profile.
  await page
    .context()
    .route("**/api/auth/login", (route) => route.fulfill({ json: { configured: false } }));
  await page.goto(`${base}/stories`);
  await page.getByRole("button", { name: "Open local studio" }).click();
  await page.getByRole("button", { name: "Open the sample story" }).click();
  await page.getByRole("tab", { name: "Timeline", exact: true }).click();
  await page.getByRole("region", { name: "Sequence board", exact: true }).waitFor();
}

try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(7000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openSample(page);
  const board = page.getByRole("region", { name: "Sequence board", exact: true });
  const editor = board.getByRole("complementary", { name: "Scene editor" });
  const scriptOrder = board.getByRole("button", { name: "Screenplay order" });
  const chronology = board.getByRole("button", { name: "Story chronology" });

  check("opens in screenplay order", (await scriptOrder.getAttribute("aria-pressed")) === "true");
  if (process.env.TLN_PREVIEW_DIR)
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  if (process.env.TLN_PREVIEW_DIR)
    await page.screenshot({
      animations: "disabled",
      path: `${process.env.TLN_PREVIEW_DIR}/Timeline-desktop.png`,
    });
  const index = board.getByRole("complementary", { name: "Timeline index" });
  await index.getByRole("button", { name: /E3 · BREACH/ }).click();
  check(
    "index jumps to the selected sequence",
    await board
      .getByRole("region", { name: "E3 · BREACH", exact: true })
      .evaluate((el) => el === document.activeElement),
  );
  await chronology.click();
  const dayHeadings = await board.locator(".sb-day h3").allTextContents();
  const firstDay = dayHeadings[0];
  check("demo chronology begins with a flashback day", Boolean(firstDay?.startsWith("Day −")));
  const numbers = dayHeadings
    .filter((day) => day !== "Unscheduled")
    .map((day) => Number(day.slice(4).replace("−", "-")));
  check(
    "chronology is numerically sorted",
    numbers.every((v, i) => i === 0 || v > numbers[i - 1]!),
  );
  await scriptOrder.click();

  const createSequence = async (name: string) => {
    await board.getByRole("button", { name: "+ New sequence", exact: true }).click();
    await board.getByLabel("New sequence name").fill(name);
    await board.getByRole("button", { name: "Add sequence", exact: true }).click();
    const lane = board.getByRole("region", { name, exact: true });
    await lane.waitFor();
    return lane;
  };
  const lane = await createSequence("Test rushes");
  const otherLane = await createSequence("Test pickups");
  const add = async (name: string) => {
    await lane.getByRole("button", { name: "+ Add scene", exact: true }).click();
    await editor.getByLabel("Scene title").fill(name);
    await editor.getByLabel("Scene title").press("Tab");
  };
  await add(title);
  await editor
    .getByLabel(`Outline for ${title}`)
    .fill("The witness comes back with a torn photograph.");
  await editor.getByLabel("Story day", { exact: true }).fill("-12");
  await editor.getByLabel("Time of day").selectOption("Dawn");
  await editor.getByLabel("Mark for another pass").check();
  await editor.getByRole("button", { name: "Save scene" }).click();
  await add(second);
  await editor.getByRole("button", { name: "Save scene" }).click();
  const cards = () => lane.locator(".sequence-board__title").allTextContents();
  check(
    "new scenes append to the chosen sequence",
    JSON.stringify(await cards()) === JSON.stringify([title, second]),
  );
  const grip = (name: string) =>
    lane
      .locator(".sequence-board__card")
      .filter({ has: page.getByRole("button", { name, exact: true }) })
      .locator(".sequence-board__number");
  const source = await grip(second).boundingBox();
  const target = await grip(title).boundingBox();
  assert.ok(source && target);
  await page.mouse.move(source.x + 9, source.y + 9);
  await page.mouse.down();
  await page.mouse.up();
  check(
    "clicking the grip does not move the scene",
    JSON.stringify(await cards()) === JSON.stringify([title, second]),
  );
  await page.mouse.move(source.x + 9, source.y + 9);
  await page.mouse.down();
  await page.mouse.move(target.x + 9, target.y + 9, { steps: 9 });
  await page.mouse.up();
  check(
    "dragging a grip moves the scene before the target",
    JSON.stringify(await cards()) === JSON.stringify([second, title]),
  );
  await lane.getByRole("button", { name: second, exact: true }).click();
  await editor.getByRole("button", { name: `Move ${second} later` }).click();
  check(
    "button reorder works without dragging",
    JSON.stringify(await cards()) === JSON.stringify([title, second]),
  );
  await editor.getByLabel(`Sequence for ${second}`).selectOption({ label: "Test pickups" });
  check(
    "scene can move to another sequence",
    await otherLane.getByRole("button", { name: second, exact: true }).isVisible(),
  );
  await editor.getByRole("button", { name: "Close scene editor" }).click();
  const laneOptions = lane.getByLabel("Options for Test rushes");
  await laneOptions.click();
  check(
    "a populated sequence cannot be deleted",
    await lane.getByRole("button", { name: "Move scenes out to delete" }).isDisabled(),
  );
  await laneOptions.click();

  await board.getByLabel("Filter by sequence").selectOption({ label: "Test rushes" });
  await board.getByLabel("Filter by draft status").selectOption("review");
  await board.getByLabel("Find a scene").fill("torn photograph");
  check(
    "search combines with sequence and review filters",
    (await board.locator(".sb-scene").count()) === 1,
  );
  check(
    "drag is disabled while a subset is shown",
    (await board.locator('[data-draggable="true"]').count()) === 0,
  );
  await board.getByLabel("Find a scene").fill("no possible match");
  await board.getByRole("button", { name: "Show all scenes" }).click();
  check(
    "reset clears search and both filters",
    (await board.getByLabel("Find a scene").inputValue()) === "" &&
      (await board.getByLabel("Filter by sequence").inputValue()) === "all" &&
      (await board.getByLabel("Filter by draft status").inputValue()) === "all",
  );
  await chronology.click();
  const early = board.getByRole("region", { name: "Day −12", exact: true });
  const earlyCard = early.getByRole("button", { name: title, exact: true });
  check("saved day puts a scene into chronology", await earlyCard.isVisible());
  check("time of day appears in chronology", (await earlyCard.innerText()).includes("Dawn"));
  check(
    "an unassigned scene stays in Unscheduled",
    await board
      .getByRole("region", { name: "Unscheduled", exact: true })
      .getByRole("button", { name: second, exact: true })
      .isVisible(),
  );
  if (process.env.TLN_PREVIEW_DIR)
    await page.screenshot({
      animations: "disabled",
      path: `${process.env.TLN_PREVIEW_DIR}/Timeline-chronology.png`,
    });
  await earlyCard.click();
  await editor.getByLabel("Story day", { exact: true }).fill("0");
  await editor.getByRole("button", { name: "Save scene" }).click();
  await board
    .getByRole("region", { name: "Day 0", exact: true })
    .getByRole("button", { name: title, exact: true })
    .waitFor();
  await page.getByRole("link", { name: /^Saved on this device,/ }).waitFor();
  await page.reload();
  await page.getByRole("tab", { name: "Timeline", exact: true }).click();
  await chronology.click();
  check(
    "Day 0 and scene edits survive reload",
    (
      await board
        .getByRole("region", { name: "Day 0", exact: true })
        .getByRole("button", { name: title, exact: true })
        .innerText()
    ).includes("torn photograph"),
  );
  await board
    .getByRole("region", { name: "Day 0", exact: true })
    .getByRole("button", { name: title, exact: true })
    .click();
  await editor.getByRole("button", { name: "Open script ↗" }).click();
  await page.locator(".cm-editor").waitFor();
  check(
    "the selected Timeline scene opens in Script",
    await page
      .locator(".tln-script__item--on")
      .innerText()
      .then((value) => value.includes(title)),
  );
  check("no browser runtime exceptions", errors.length === 0);

  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  phone.setDefaultTimeout(7000);
  await openSample(phone);
  const mobileBoard = phone.getByRole("region", { name: "Sequence board", exact: true });
  await phone.getByRole("button", { name: "Toggle theme" }).click();
  await phone.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  if (process.env.TLN_PREVIEW_DIR) {
    await phone.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  }
  if (process.env.TLN_PREVIEW_DIR)
    await phone.screenshot({
      animations: "disabled",
      path: `${process.env.TLN_PREVIEW_DIR}/Timeline-phone.png`,
    });
  check(
    "dark filters retain the dropdown cue",
    await mobileBoard
      .getByLabel("Filter by sequence")
      .evaluate((el) => getComputedStyle(el).backgroundImage.startsWith("url(")),
  );
  for (const width of [390, 320]) {
    await phone.setViewportSize({ width, height: 844 });
    const fits = () =>
      mobileBoard.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth,
      );
    check(`board fits at ${width}px`, await fits());
    const first = mobileBoard.locator(".sb-scene").first();
    await first.tap();
    const mobileEditor = mobileBoard.getByRole("complementary", { name: "Scene editor" });
    check(
      `phone editor fits and has visible actions at ${width}px`,
      (await fits()) &&
        (await mobileEditor.getByRole("button", { name: "Save scene" }).isVisible()),
    );
    check(
      `phone editor hides the covered board controls at ${width}px`,
      (await mobileBoard.getByRole("button", { name: "Screenplay order" }).count()) === 0,
    );
    await mobileEditor.getByRole("button", { name: "Close scene editor" }).tap();
    await first.waitFor();
  }
  console.log(`\n${passed} Timeline browser checks passed`);
} finally {
  await browser.close();
}
