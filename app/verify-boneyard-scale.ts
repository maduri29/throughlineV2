// Run against an isolated local dev server; no real account or writing is loaded.
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import type { Revision } from "./src/data/boneyard/types";
import * as h from "./verify-harness";

const base = h.localBaseUrl();
const now = 1_700_000_000_000;
const body =
  "A long kept fragment about a witness, a lighthouse and a rehearsal after dusk. ".repeat(4);
const tBase = "A witness returns at low tide with a letter no one can read. ".repeat(4);
const rev = (entityId: string, kind: Revision["kind"], at: number, value: Revision["value"]) =>
  ({ id: `${entityId}-rev`, entityId, kind, at, parents: [], value }) as Revision;
const col = { id: "scale-collection", title: "All scale ideas", description: "", deleted: false };
const revisions: Revision[] = [rev(col.id, "collection", now, col)];
for (let i = 0; i < 1000; i++) {
  const id = `scale-idea-${String(i).padStart(4, "0")}`;
  const mid = `member:scale-collection:${id}`;
  const tags = [i % 2 ? "late rehearsal" : "quiet harbor"];
  const baseIdea = {
    body,
    original: body,
    createdAt: now,
    disposition: "active" as const,
    pinned: false,
  };
  const idea = { ...baseIdea, id, title: `Synthetic ${id}`, tags, updatedAt: now + i };
  const mem = { id: mid, ideaId: id, collectionId: col.id, deleted: false };
  revisions.push(rev(id, "idea", now + i, idea), rev(mid, "membership", now, mem));
  for (let j = 0; j < 10; j++) {
    const tid = `${id}-entry-${j}`;
    const tail = i === 178 && j === 9 ? "porcelain parachute" : "a story fragment";
    const at = now + j;
    const t = {
      id: tid,
      ideaId: id,
      createdAt: at,
      updatedAt: at,
      deleted: false,
      body: tBase + tail,
    };
    revisions.push(rev(tid, "thought", at, t));
  }
}
async function measure(page: Page, term: string, expected: string, content?: string) {
  const reading = page.evaluate(
    ([exp, txt]) =>
      new Promise<number>((resolve, reject) => {
        const box = document.querySelector<HTMLInputElement>('input[aria-label="Search ideas"]')!;
        const list = document.querySelector<HTMLElement>(".by-list")!;
        const status = list.querySelector<HTMLElement>('[role="status"]')!;
        let start = 0;
        let done = false;
        const begin = () => {
          start = performance.now();
        };
        const timer = setTimeout(() => {
          obs.disconnect();
          box.removeEventListener("input", begin);
          reject(new Error(`Result did not render: ${exp}`));
        }, 5000);
        const obs = new MutationObserver(() => {
          const ok =
            !done &&
            start &&
            status.textContent?.trim() === exp &&
            (!txt || list.textContent?.includes(txt));
          if (!ok) return;
          done = true;
          clearTimeout(timer);
          obs.disconnect();
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve(performance.now() - start)),
          );
        });
        box.addEventListener("input", begin, { passive: true, capture: true, once: true });
        obs.observe(list, { childList: true, characterData: true, subtree: true });
      }),
    [expected, content] as const,
  );
  await h.lbl(page, "Search ideas").fill(term);
  return reading;
}
await h.withPage(
  async (page) => {
    await h.openLocalBoneyard(page, base);
    await h.lbl(page, "New idea").waitFor();
    const payload = JSON.stringify({ format: "throughline-boneyard", version: 1, revisions });
    const file = {
      name: "boneyard-synthetic-scale.json",
      mimeType: "application/json",
      buffer: Buffer.from(payload),
    };
    await h.lbl(page, "Import ideas backup", false).setInputFiles(file);
    const badge = page.locator(".by-list [role=status]").filter({ hasText: /^1000 ideas$/ });
    await badge.waitFor({ timeout: 30000 });
    const cards = page.locator(".by-card");
    assert.equal(await cards.count(), 50);
    await h.btn(page, /Show more ideas/).click();
    assert.equal(await cards.count(), 100);
    const groups: Array<[string, string, string?]> = [
      ["porcelain parachute", "1 idea", "In a thought:"],
      ["quiet harbor", "500 ideas"],
      ["no such text: zero", "0 ideas"],
      ["", "1000 ideas"],
    ];
    const results: number[] = [];
    for (const inCol of [false, true]) {
      if (inCol) await h.lbl(page, "Filter by collection", false).selectOption(col.id);
      for (let cycle = 0; cycle < 6; cycle++)
        for (const [term, count, text] of groups) {
          const ms = await measure(page, term, count, text);
          if (cycle > 0) results.push(ms);
        }
    }
    assert.equal(await cards.count(), 50, "filter resets to the first page");
    const order = [...results].sort((a, b) => a - b);
    const pctl = (p: number) => order[Math.ceil(p * order.length) - 1]!;
    await h.lbl(page, "Filter by collection", false).selectOption("");
    const capture = h.lbl(page, "New idea");
    const sentence =
      "A synthetic capture survives rapid typing while the full idea collection is loaded.";
    await capture.pressSequentially(sentence);
    assert.equal(await capture.inputValue(), sentence);
    await h.btn(page, "Keep idea").click();
    await h.btn(page, sentence).waitFor();
    assert.equal(await h.btn(page, sentence).count(), 1);
    console.log("PASS exact capture keystrokes, saved once at scale");
    const [p50, p95, max] = [pctl(0.5), pctl(0.95), order.at(-1)];
    const stats = { ideas: 1000, entries: 10000, samples: order.length, p50, p95, max };
    console.log(JSON.stringify(stats));
    assert.ok(p95 < 100, "95th percentile search interaction should be under 100 ms");
  },
  { viewport: { width: 1440, height: 960 }, reducedMotion: "reduce" },
);
