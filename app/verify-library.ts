import * as h from "./verify-harness";

const base = h.baseUrl();
const { check: c, stats } = h.createChecker();

await h.withPage(async (page, _browser, errors) => {
  await page.goto(`${base}/stories`);
  const localStudio = h.btn(page, "Open local studio");
  const welcome = page.locator(".tln-library__welcome");
  await localStudio.or(welcome).first().waitFor({ state: "visible" });
  if (await localStudio.isVisible()) await localStudio.click();
  await welcome.waitFor();
  const newBtn = h.btn(page, "New story");
  const titleIn = h.lbl(page, "New story title", false);
  const searchIn = h.lbl(page, "Search stories", false);
  const theme = () => page.locator("html").getAttribute("data-theme");
  const setW = (width: number) => page.setViewportSize({ width, height: 1000 });
  c("light workspace is the default", (await theme()) === "light");
  c("empty state has one clear creation action", await h.countIs(newBtn, 1));
  await h.checkWidths(page, [1440, 768, 390], 1000, "empty library", c);
  await newBtn.click();
  await titleIn.fill("A working title");
  await titleIn.press("Escape");
  c("cancel restores keyboard focus", await newBtn.evaluate((el) => el === document.activeElement));
  await setW(1440);
  for (const title of ["Zebra Crossing", "Afterlight"]) {
    await newBtn.click();
    await titleIn.fill(title);
    await h.btn(page, "Create").click();
    await h.tab(page, "Map").waitFor();
    await page.getByTitle("All stories", { exact: true }).click();
    await page.locator(".tln-library__toolbar").waitFor();
  }
  const cards = page.locator(".tln-storycard");
  c("created stories remain in the library", await h.countIs(cards, 2));
  await h.btn(page, "Continue writing").click();
  await page.waitForURL("**/stories/*?view=script");
  c(
    "continue writing opens Script directly",
    (await h.tab(page, "Script").getAttribute("aria-selected")) === "true",
  );
  await page.getByTitle("All stories", { exact: true }).click();
  await page.locator(".tln-library__toolbar").waitFor();
  await h.btn(page, "Next story").click();
  await h.btn(page, "Open script").click();
  await page.waitForURL("**/stories/*?view=script");
  c(
    "browsing opens the featured story's script",
    await h.hasText(h.lbl(page, "Current story"), "Zebra Crossing"),
  );
  await page.getByTitle("All stories", { exact: true }).click();
  await page.locator(".tln-library__toolbar").waitFor();
  await searchIn.fill("zebra");
  c("search filters stories", await h.countIs(cards, 1));
  c(
    "search shows the matching count",
    await h.hasText(page.getByRole("heading", { name: "Search results 1" }), "1"),
  );
  await searchIn.press("Escape");
  c("Escape clears the search", (await h.valIs(searchIn, "")) && (await h.countIs(cards, 2)));
  await searchIn.fill("no such title");
  await page.getByRole("heading", { name: "No stories found" }).waitFor();
  const noWelcome = await h.countIs(page.locator(".tln-library__welcome"), 0);
  c("search distinguishes no results from an empty library", noWelcome);
  await h.btn(page, "Clear search").last().click();
  c(
    "clearing results restores search focus",
    await searchIn.evaluate((el) => el === document.activeElement),
  );
  await h.lbl(page, "Sort stories", false).selectOption("title");
  const first = await page.locator(".tln-storycard__title").first().innerText();
  c("title sort works", first === "Afterlight");
  const bad = {
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from("not json"),
  };
  await h.lbl(page, "Import backup file", false).setInputFiles(bad);
  await page.getByRole("alert").filter({ hasText: "Could not import backup" }).waitFor();
  c("invalid import reports an error and preserves stories", await h.countIs(cards, 2));
  await h.btn(page, "Toggle theme", false).click();
  await page.reload();
  await page.locator(".tln-library__grid").waitFor();
  c("theme preference survives reload", (await theme()) === "dark");
  await h.btn(page, "Toggle theme", false).click();
  await h.checkWidths(page, [768, 390], 1000, "populated library", c);
  await setW(1440);
  await cards.first().click();
  await h.tab(page, "Map").waitFor();
  c(
    "story cards still open Map for non-movie stories",
    (await h.tab(page, "Map").getAttribute("aria-selected")) === "true",
  );
  for (const name of ["Timeline", "Characters", "Script", "Map"]) {
    await h.tab(page, name).click();
    const sel = (await h.tab(page, name).getAttribute("aria-selected")) === "true";
    c(`${name} navigation works`, sel);
  }
  c("no browser runtime errors", errors.length === 0);
  console.log(`${stats.passed} library checks passed`);
});
