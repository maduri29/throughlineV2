// Uses a disposable browser profile and local stubbed auth; no live services.
import assert from "node:assert/strict";
import { chromium, type Page } from "playwright-core";

const base = new URL(process.env.TLN_URL ?? "http://127.0.0.1:4562");
assert.ok(["127.0.0.1", "localhost"].includes(base.hostname));
const browser = await chromium.launch({ channel: "msedge", headless: true });
const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
const text = (p: Page, name: string) => p.getByRole("textbox", { name, exact: true });
const tab = (p: Page, name: string) => p.getByRole("tab", { name, exact: true });

async function localPage(width: number) {
  const context = await browser.newContext({
    viewport: { width, height: 844 },
    isMobile: width < 500,
    hasTouch: width < 500,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== base.origin) return route.abort();
    if (url.pathname === "/api/auth/login") return route.fulfill({ json: { configured: false } });
    if (url.pathname.startsWith("/api/")) return route.abort();
    return route.continue();
  });
  return context.newPage();
}

try {
  const phone = await localPage(390);
  await phone.goto(new URL("/research", base).href);
  await button(phone, "Open local studio").click();
  await text(phone, "New research item").fill("Rain reference");
  await text(phone, "Notes or source URL").fill("https://example.test/rain");
  await button(phone, "Add note").click();
  const card = phone.locator(".rs-card").filter({ has: button(phone, "Rain reference") });
  assert.equal(
    await card.getByRole("link", { name: "Open link" }).getAttribute("href"),
    "https://example.test/rain",
  );
  await phone.getByRole("button", { name: /^Links 1$/ }).click();
  assert(await card.isVisible());
  const search = (await phone.locator(".rs-search").boundingBox())!;
  assert.ok(search.height >= 44 && search.height <= 48 && search.x + search.width <= 390);

  await card.locator("input[type=file]").setInputFiles({
    name: "fixture.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("disposable file"),
  });
  const attachment = card.getByRole("button", { name: /fixture.txt/ });
  await attachment.waitFor();
  const remove = card.getByRole("button", { name: "Delete “Rain reference”" });
  let warning = "";
  phone.once("dialog", async (dialog) => {
    warning = dialog.message();
    await dialog.dismiss();
  });
  await remove.tap();
  assert.match(warning, /Rain reference.*attached files.*cannot be undone/i);
  assert(await attachment.isVisible());
  phone.once("dialog", (dialog) => dialog.accept());
  await remove.tap();
  await card.waitFor({ state: "detached" });
  await phone.reload();
  await text(phone, "New research item").waitFor();
  assert.equal(await card.count(), 0);
  console.log("PASS Research links, mobile search, and cancel/confirm with an attachment");

  await phone.goto(new URL("/stories", base).href);
  await button(phone, "Open the sample story").click();
  await tab(phone, "Script").click();
  await phone.waitForURL("**?view=script");
  await phone.reload();
  await phone.getByRole("tab", { name: "Script", selected: true }).waitFor();
  await tab(phone, "Timeline").click();
  await phone.waitForURL("**?view=timeline");
  await phone.goBack();
  await phone.getByRole("tab", { name: "Script", selected: true }).waitFor();
  await phone.goForward();
  await phone.getByRole("tab", { name: "Timeline", selected: true }).waitFor();
  console.log("PASS story tab survives reload and browser history");

  const trigger = phone.locator(".tln-story-bar").locator('[aria-label="Export script"]:visible');
  await trigger.focus();
  await phone.keyboard.press("Enter");
  const sheet = phone.getByRole("dialog", { name: "Save your script" });
  assert(await sheet.evaluate((e) => e.matches(":modal")));
  assert.equal(await sheet.evaluate((e) => getComputedStyle(e).animationName), "none");
  for (let i = 0; i < 8; i++) {
    await phone.keyboard.press("Tab");
    assert(
      await sheet.evaluate(
        (e) => e.contains(document.activeElement) || document.activeElement === document.body,
      ),
    );
  }
  await phone.keyboard.press("Escape");
  await sheet.waitFor({ state: "hidden" });
  await phone.waitForFunction(
    () => document.activeElement?.getAttribute("aria-label") === "Export script",
  );
  await trigger.tap();
  const opening = phone.waitForEvent("popup");
  await sheet.getByRole("button", { name: /^Print \/ Save as PDF/ }).tap();
  const print = await opening;
  await button(print, "Print…").waitFor();
  assert.deepEqual(
    await print.evaluate(() => [innerWidth, document.documentElement.scrollWidth]),
    [390, 390],
  );
  assert.equal(await print.locator(".tln-f-slug").count(), 17);
  assert.ok((await print.pdf({ preferCSSPageSize: true })).length > 10_000);
  await print.close();
  console.log(
    "PASS export keyboard containment, focus return, reduced motion, and responsive PDF preview",
  );

  await tab(phone, "Map").click();
  await text(phone, "Find on the map").fill("storm");
  const clear = button(phone, "Clear map search");
  const hit = await clear.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return (
      r.width >= 44 &&
      r.height >= 44 &&
      [r.left + 2, r.right - 2].every((x) =>
        [r.top + 2, r.bottom - 2].every((y) => e.contains(document.elementFromPoint(x, y))),
      )
    );
  });
  assert(hit);
  await clear.tap();
  assert.equal(await text(phone, "Find on the map").inputValue(), "");
  console.log("PASS Map clear target measures and hits at 44px");

  await tab(phone, "Characters").click();
  await phone.getByRole("button", { name: /^Maya / }).tap();
  const removeCharacter = button(phone, "Delete");
  for (const theme of ["dark", "light"] as const) {
    if ((await phone.locator("html").getAttribute("data-theme")) !== theme) {
      await button(phone, "Toggle theme").tap();
    }
    const ratio = await removeCharacter.evaluate((e) => {
      const style = getComputedStyle(e);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext("2d")!;
      const luminance = (color: string) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data, (n) => {
          const c = n / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const a = luminance(style.color),
        b = luminance(style.backgroundColor);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
    assert.ok(ratio >= 4.5, `Character Delete contrast in ${theme}: ${ratio.toFixed(2)}`);
    console.log(`PASS Character Delete contrast ${theme}: ${ratio.toFixed(2)}:1`);
  }
  await phone.context().close();
} finally {
  await browser.close();
}
