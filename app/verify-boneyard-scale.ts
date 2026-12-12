// Run against an isolated local dev server; no real account or writing is loaded.
import assert from "node:assert/strict";
import { chromium, type Page } from "playwright-core";
import type { Revision } from "./src/data/boneyard/types";

const base = process.env.TLN_URL ?? "http://127.0.0.1:4540";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
const revisions: Revision[] = [];
const now = 1_700_000_000_000;
const seed = (index: number) => "scale-idea-" + String(index).padStart(4, "0");

revisions.push({
  id: "scale-collection-rev",
  entityId: "scale-collection",
  kind: "collection",
  at: now,
  parents: [],
  value: { id: "scale-collection", title: "All scale ideas", description: "", deleted: false },
});
for (let i = 0; i < 1000; i++) {
  const ideaId = seed(i);
  const body =
    "A long kept fragment about a witness, a lighthouse and a rehearsal after dusk. ".repeat(4);
  revisions.push({
    id: ideaId + "-rev",
    entityId: ideaId,
    kind: "idea",
    at: now + i,
    parents: [],
    value: {
      id: ideaId,
      title: "Synthetic " + ideaId,
      body,
      original: body,
      tags: [i % 2 ? "late rehearsal" : "quiet harbor"],
      createdAt: now,
      updatedAt: now + i,
      disposition: "active",
      pinned: false,
    },
  });
  const memberId = "member:scale-collection:" + ideaId;
  revisions.push({
    id: memberId + "-rev",
    entityId: memberId,
    kind: "membership",
    at: now,
    parents: [],
    value: { id: memberId, ideaId, collectionId: "scale-collection", deleted: false },
  });
  for (let j = 0; j < 10; j++) {
    const thoughtId = ideaId + "-entry-" + j;
    revisions.push({
      id: thoughtId + "-rev",
      entityId: thoughtId,
      kind: "thought",
      at: now + j,
      parents: [],
      value: {
        id: thoughtId,
        ideaId,
        createdAt: now + j,
        updatedAt: now + j,
        deleted: false,
        body:
          "A witness returns at low tide with a letter no one can read. ".repeat(4) +
          (i === 178 && j === 9 ? "porcelain parachute" : "a story fragment"),
      },
    });
  }
}

async function measure(page: Page, term: string, expected: string, content?: string) {
  const search = page.getByLabel("Search ideas", { exact: true });
  const reading = page.evaluate(
    ({ expected, content }) =>
      new Promise<number>((resolve, reject) => {
        const box = document.querySelector<HTMLInputElement>('input[aria-label="Search ideas"]')!;
        const list = document.querySelector<HTMLElement>(".by-list")!;
        const status = list.querySelector<HTMLElement>('[role="status"]')!;
        let start = 0;
        let done = false;
        const timeout = setTimeout(() => {
          obs.disconnect();
          box.removeEventListener("input", begin);
          reject(new Error("Result did not render: " + expected));
        }, 5000);
        const begin = () => {
          start = performance.now();
        };
        const obs = new MutationObserver(() => {
          if (
            done ||
            !start ||
            status.textContent?.trim() !== expected ||
            (content && !list.textContent?.includes(content))
          )
            return;
          done = true;
          clearTimeout(timeout);
          obs.disconnect();
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve(performance.now() - start)),
          );
        });
        box.addEventListener("input", begin, { passive: true, capture: true, once: true });
        obs.observe(list, { childList: true, characterData: true, subtree: true });
      }),
    { expected, content },
  );
  await search.fill(term);
  return reading;
}

const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
    reducedMotion: "reduce",
  });
  await page.route("**/api/auth/login", (route) => route.fulfill({ json: { configured: false } }));
  await page.goto(base + "/stories");
  await page.getByRole("button", { name: "Open local studio", exact: true }).click();
  await page.goto(base + "/boneyard");
  await page.getByLabel("New idea", { exact: true }).waitFor();
  await page.getByLabel("Import ideas backup").setInputFiles({
    name: "boneyard-synthetic-scale.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ format: "throughline-boneyard", version: 1, revisions })),
  });
  await page
    .locator(".by-list [role=status]")
    .filter({ hasText: /^1000 ideas$/ })
    .waitFor({ timeout: 30000 });
  assert.equal(await page.locator(".by-card").count(), 50);
  await page.getByRole("button", { name: /Show more ideas/ }).click();
  assert.equal(await page.locator(".by-card").count(), 100);
  const groups = [
    { term: "porcelain parachute", count: "1 idea", text: "In a thought:" },
    { term: "quiet harbor", count: "500 ideas" },
    { term: "no such text: zero", count: "0 ideas" },
    { term: "", count: "1000 ideas" },
  ];
  const results: number[] = [];
  for (const inCollection of [false, true]) {
    if (inCollection)
      await page.getByLabel("Filter by collection").selectOption("scale-collection");
    for (let cycle = 0; cycle < 6; cycle++) {
      for (const { term, count, text } of groups) {
        const ms = await measure(page, term, count, text);
        if (cycle > 0) results.push(ms);
      }
    }
  }
  assert.equal(await page.locator(".by-card").count(), 50, "filter resets to the first page");
  const order = [...results].sort((a, b) => a - b);
  const percentile = (p: number) => order[Math.ceil(p * order.length) - 1]!;
  await page.getByLabel("Filter by collection").selectOption("");
  const capture = page.getByLabel("New idea", { exact: true });
  const sentence =
    "A synthetic capture survives rapid typing while the full idea collection is loaded.";
  await capture.pressSequentially(sentence);
  assert.equal(await capture.inputValue(), sentence);
  await page.getByRole("button", { name: "Keep idea", exact: true }).click();
  await page.getByRole("button", { name: sentence, exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: sentence, exact: true }).count(), 1);
  console.log("PASS exact capture keystrokes, saved once at scale");
  console.log(
    JSON.stringify({
      ideas: 1000,
      entries: 10000,
      samples: order.length,
      p50: percentile(0.5),
      p95: percentile(0.95),
      max: order.at(-1),
    }),
  );
  assert.ok(percentile(0.95) < 100, "95th percentile search interaction should be under 100 ms");
} finally {
  await browser.close();
}
