import * as h from "./verify-harness";
const base = h.localBaseUrl();
const { check } = h.createChecker();
await h.withPage(async (page, _, errors) => {
  const requests: string[] = [],
    plays: number[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/sfx/")) requests.push(r.url());
  });
  await page.exposeFunction("recordCue", (duration: number) => plays.push(duration));
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args);
      void (
        window as Window & typeof globalThis & { recordCue: (duration: number) => Promise<void> }
      ).recordCue(this.buffer?.duration ?? 0);
    };
  });
  const toggle = h.btn(page, "Sound effects");
  const waitCue = async (n: number) => {
    for (let i = 0; i < 30 && plays.length < n; i++) await page.waitForTimeout(50);
  };
  await page.goto(base + "/stories");
  await h.btn(page, "Open local studio").click();
  await toggle.waitFor();
  check(
    "silent by default",
    (await toggle.getAttribute("aria-pressed")) === "false" && !requests.length,
  );
  await toggle.click();
  await waitCue(1);
  check("clip preview", plays.length === 1 && Number(plays[0]) < 0.06);
  await page.reload();
  await toggle.waitFor();
  check(
    "preference persists silently",
    (await toggle.getAttribute("aria-pressed")) === "true" && requests.length === 1,
  );
  await h.btn(page, "New story").click();
  await h.lbl(page, "New story title", false).fill("The Wave");
  await h.btn(page, "Create").click();
  await page.getByTitle("All stories", { exact: true }).click();
  await h.btn(page, "Continue writing").click();
  await page.waitForURL("**/stories/*?view=script");
  await waitCue(2);
  check("paper on explicit script open", plays.length === 2 && Number(plays[1]) > 0.45);
  await page.goto(base + "/boneyard");
  await h.lbl(page, "New idea").fill("A secret");
  check("navigation and typing stay silent", requests.length === 2 && plays.length === 2);
  await h.btn(page, "Keep idea").click();
  await page.locator(".by-card").waitFor();
  await waitCue(3);
  check("clip after capture", plays.length === 3 && Number(plays[2]) < 0.06);
  await page.goto(base + "/stories");
  await toggle.click();
  await page.reload();
  await h.btn(page, "Continue writing").click();
  await page.waitForURL("**/stories/*?view=script");
  check("muted after reload", plays.length === 3 && requests.length === 3);
  check("no runtime errors", errors.length === 0);
});
