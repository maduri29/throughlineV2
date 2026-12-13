import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import type { Browser, BrowserContextOptions as CtxOpts, Locator, Page } from "playwright-core";

export type Scope = Page | Locator;
export type Check = (name: string, ok: boolean, detail?: string) => void;
export const baseUrl = (fb = "http://localhost:4517") => process.env.TLN_URL ?? fb;
export function localBaseUrl(fb = "http://127.0.0.1:4540"): string {
  const base = baseUrl(fb);
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
  return base;
}
export function createChecker(soft = false) {
  const stats = { passed: 0, failed: 0 };
  const check: Check = (name, ok, detail = "") => {
    const msg = detail ? `${name}  ${detail}` : name;
    if (!ok && !soft) throw new Error(`FAIL ${msg}`);
    stats[ok ? "passed" : "failed"]++;
    console.log(`${soft ? (ok ? "  PASS  " : "  FAIL  ") : "PASS "}${msg}`);
  };
  return { check, stats };
}
export async function withBrowser<T>(fn: (b: Browser) => Promise<T>): Promise<T> {
  const b = await chromium.launch({ channel: "msedge", headless: true });
  try {
    return await fn(b);
  } finally {
    await b.close();
  }
}
export function withPage<T>(
  fn: (page: Page, browser: Browser, errors: string[]) => Promise<T>,
  { timeout, ...opts }: CtxOpts & { timeout?: number } = {
    viewport: { width: 1440, height: 1000 },
  },
): Promise<T> {
  return withBrowser(async (browser) => {
    const page = await browser.newPage(opts);
    if (timeout) page.setDefaultTimeout(timeout);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    return fn(page, browser, errors);
  });
}
export const btn = (s: Scope, name: string | RegExp, exact = true) =>
  s.getByRole("button", typeof name === "string" ? { name, exact } : { name });
export const tab = (s: Scope, name: string) => s.getByRole("tab", { name, exact: true });
export const lbl = (s: Scope, name: string, exact = true) => s.getByLabel(name, { exact });
export const countIs = async (l: Locator, n: number) => (await l.count()) === n;
export const hasText = (l: Locator, s: string) => l.innerText().then((t) => t.includes(s));
export const valIs = (l: Locator, v: string) => l.inputValue().then((s) => s === v);
export const fitsWidth = (p: Page) =>
  p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
export const go = async (p: Page, url: string, wait?: Locator | string) => {
  await p.goto(url);
  if (wait) await (typeof wait === "string" ? p.waitForSelector(wait) : wait.waitFor());
};
export const checkWidths = async (p: Page, ws: number[], h: number, tag: string, c: Check) => {
  for (const width of ws) {
    await p.setViewportSize({ width, height: h });
    c(`${tag} fits ${width}px`, await fitsWidth(p));
  }
};
export async function openLocalBoneyard(page: Page, base: string): Promise<void> {
  await page.route("**/api/auth/login", (r) => r.fulfill({ json: { configured: false } }));
  await page.goto(`${base}/stories`);
  await btn(page, "Open local studio").click();
  await page.goto(`${base}/boneyard`);
}
