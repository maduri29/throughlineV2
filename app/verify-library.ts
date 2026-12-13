import * as h from "./verify-harness";

const base = h.baseUrl();
const { check: c, stats } = h.createChecker();

await h.withPage(async (page, _browser, errors) => {
  await h.go(page, `${base}/stories`, ".tln-library__welcome");
  const newBtn = h.btn(page, "New story");
  const titleIn = h.lbl(page, "New story title", false);
  const searchIn = h.lbl(page, "Search stories", false);
  const theme = () => page.locator("html").getAttribute("data-theme");
  const setW = (width: number) => page.setViewportSize({ width, height: 1000 });
  c("dark workspace is the default", (await theme()) === "dark");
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
    await page.locator(".tln-workspace").waitFor();
    await page.getByTitle("All stories", { exact: true }).click();
    await page.locator(".tln-library__toolbar").waitFor();
  }
  const cards = page.locator(".tln-storycard");
  c("created stories remain in the library", await h.countIs(cards, 2));
  await searchIn.fill("zebra");
  c("search filters stories", await h.countIs(cards, 1));
  await searchIn.fill("no such title");
  await page.getByRole("heading", { name: "No stories found" }).waitFor();
  const noWelcome = await h.countIs(page.locator(".tln-library__welcome"), 0);
  c("search distinguishes no results from an empty library", noWelcome);
  await h.btn(page, "Clear search").last().click();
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
  c("theme preference survives reload", (await theme()) === "light");
  await h.btn(page, "Toggle theme", false).click();
  await h.checkWidths(page, [768, 390], 1000, "populated library", c);
  await setW(1440);
  await cards.first().click();
  await page.locator(".tln-workspace").waitFor();
  for (const name of ["Timeline", "Characters", "Script", "Map"]) {
    await h.tab(page, name).click();
    const sel = (await h.tab(page, name).getAttribute("aria-selected")) === "true";
    c(`${name} navigation works`, sel);
  }
  c("no browser runtime errors", errors.length === 0);
  console.log(`${stats.passed} library checks passed`);
});
