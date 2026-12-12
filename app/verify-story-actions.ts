// Disposable local-studio fixture; never connects to a live account.
// bun run next dev --hostname 127.0.0.1 --port 4541; then bun verify-story-actions.ts
import assert from "node:assert/strict";
import { chromium, type Page } from "playwright-core";

const base = process.env.TLN_URL ?? "http://127.0.0.1:4541";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(base).hostname));
const browser = await chromium.launch({ channel: "msedge", headless: true });
let passed = 0;
const check = (name: string, result: boolean) => {
  assert.ok(result, name);
  console.log(`PASS ${name}`);
  passed++;
};

async function loadShelf(page: Page) {
  await page.goto(`${base}/stories`);
  await page.locator(".tln-library").waitFor();
}

try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page
    .context()
    .route("**/api/auth/login", (route) => route.fulfill({ json: { configured: false } }));
  await page.goto(`${base}/stories`);
  await page.getByRole("button", { name: "Open local studio" }).click();
  await page.getByRole("button", { name: "Open the sample story" }).click();
  await page.locator(".tln-workspace").first().waitFor();
  const sourceUrl = page.url();
  const sourceId = decodeURIComponent(new URL(sourceUrl).pathname.split("/").at(-1)!);
  await page.evaluate(async (id) => {
    const open = indexedDB.open("throughline.v1.studio");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction(["nodes", "files"], "readwrite");
    const request = tx.objectStore("nodes").getAll();
    request.onsuccess = () => {
      const scene = request.result.find(
        (node) => node.type === "scene" && node.title === "Manifest",
      );
      if (!scene) {
        tx.abort();
        return;
      }
      tx.objectStore("nodes").add({
        id: "fixture-reference",
        type: "reference",
        title: "Continuity note",
        parentId: id,
        beats: [{ id: "fixture-beat", name: "Reveal", done: true, sceneId: scene.id }],
        attachments: [
          { id: "fixture-present", name: "continuity.txt", mime: "text/plain", size: 3 },
          { id: "fixture-elsewhere", name: "off-device.txt", mime: "text/plain", size: 12 },
        ],
      });
      tx.objectStore("files").add({
        id: "fixture-present",
        blob: new Blob(["yes"], { type: "text/plain" }),
      });
    };
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
    db.close();
  }, sourceId);
  await loadShelf(page);
  const shelf = page.locator(".tln-library");
  const original = shelf.getByRole("button", { name: "Rename story HIGH WATER", exact: true });
  await original.focus();
  await page.keyboard.press("Enter");
  const rename = page.getByRole("dialog", { name: "Rename story", exact: true });
  const title = rename.getByRole("textbox", { name: "Story title" });
  check(
    "rename opens from keyboard and focuses title",
    await title.evaluate((el) => el === document.activeElement),
  );
  await title.fill("");
  check(
    "blank rename is disabled",
    await rename.getByRole("button", { name: "Rename", exact: true }).isDisabled(),
  );
  await page.keyboard.press("Escape");
  await rename.waitFor({ state: "hidden" });
  await page.waitForFunction(() =>
    document.activeElement?.getAttribute("aria-label")?.startsWith("Rename story "),
  );
  check(
    "Escape leaves the source title unchanged and restores card focus",
    await original.isVisible(),
  );

  await shelf.getByRole("textbox", { name: "Search stories" }).fill("HIGH WATER");
  await original.click();
  await title.fill("  Rising Water  ");
  await title.press("Enter");
  await rename.waitFor({ state: "hidden" });
  await shelf.getByRole("button", { name: "Rename story Rising Water", exact: true }).waitFor();
  check(
    "shelf rename trims the title and clears the previous search",
    (await shelf.getByRole("textbox", { name: "Search stories" }).inputValue()) === "",
  );
  check(
    "rename preserves the last-opened card",
    await shelf.getByRole("heading", { name: "Rising Water", exact: true }).isVisible(),
  );

  await shelf.getByRole("button", { name: "Duplicate story Rising Water", exact: true }).click();
  const copyDialog = page.getByRole("dialog", { name: "Duplicate story", exact: true });
  const copyTitle = copyDialog.getByRole("textbox", { name: "Title of the copy" });
  check(
    "duplicate proposes a clearly different title",
    (await copyTitle.inputValue()) === "Rising Water (copy)",
  );
  await copyDialog.getByRole("button", { name: "Duplicate", exact: true }).click();
  await copyDialog.waitFor({ state: "hidden" });
  await shelf.getByRole("status").filter({ hasText: "was not on this device" }).waitFor();
  check(
    "missing attachment bytes are disclosed",
    await shelf.getByRole("status").filter({ hasText: "retains its name only" }).isVisible(),
  );
  check(
    "duplication keeps source and copy on the shelf",
    (await shelf.locator(".tln-storycard").count()) === 2,
  );
  check(
    "copy does not replace the last-opened story",
    await shelf.getByRole("heading", { name: "Rising Water", exact: true }).isVisible(),
  );
  await shelf.getByRole("button", { name: "Duplicate story Rising Water", exact: true }).click();
  check(
    "repeating duplicate proposes a numbered title",
    (await copyTitle.inputValue()) === "Rising Water (copy 2)",
  );
  await copyDialog.getByRole("button", { name: "Cancel", exact: true }).click();

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 840 });
    await shelf.getByRole("button", { name: "Duplicate story Rising Water", exact: true }).click();
    check(
      `shelf and duplicate dialog fit at ${width}px`,
      await copyDialog.evaluate((el) => {
        const bounds = el.getBoundingClientRect();
        return (
          bounds.left >= 0 &&
          bounds.right <= innerWidth &&
          document.documentElement.scrollWidth <= innerWidth
        );
      }),
    );
    await copyDialog.getByRole("button", { name: "Cancel", exact: true }).click();
  }

  await page.setViewportSize({ width: 1440, height: 1000 });
  await shelf.getByRole("button", { name: "List view" }).click();
  await shelf
    .getByRole("button", { name: "Duplicate story Rising Water (copy)", exact: true })
    .waitFor();
  check(
    "duplicate action is reachable in list mode",
    (await shelf.locator(".tln-library__grid--list .tln-storycard-actions").count()) === 2,
  );
  await shelf
    .locator(".tln-storycard")
    .filter({ has: page.getByText("Rising Water (copy)", { exact: true }) })
    .click();
  await page.locator(".tln-workspace").first().waitFor();
  const copyId = decodeURIComponent(new URL(page.url()).pathname.split("/").at(-1)!);
  check("copy opens at its own address", copyId !== sourceId);
  await page.getByRole("tab", { name: "Script", exact: true }).click();
  await page.locator(".cm-editor").waitFor();
  check(
    "copy exposes source screenplay scenes",
    (await page.locator(".tln-script__item").count()) > 5,
  );

  const persisted = await page.evaluate(
    async ({ sourceId, copyId }) => {
      const request = indexedDB.open("throughline.v1.studio");
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      function read(store: string) {
        const req = db.transaction(store).objectStore(store).getAll();
        return new Promise<any[]>((resolve, reject) => {
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
      }
      const [nodes, history, files] = await Promise.all([
        read("nodes"),
        read("history"),
        read("files"),
      ]);
      db.close();
      const ref = nodes.find(
        (record) => record.parentId === copyId && record.title === "Continuity note",
      );
      const original = nodes.find((record) => record.id === "fixture-reference");
      const beatScene = nodes.find((record) => record.id === ref?.beats[0]?.sceneId);
      const present = files.find((record) => record.id === ref?.attachments[0]?.id);
      const missing = files.find((record) => record.id === ref?.attachments[1]?.id);
      return {
        root: nodes.find((record) => record.id === sourceId)?.title,
        inheritedHistory: history.some((entry) => entry.projectId === copyId),
        remapped:
          !!ref &&
          !!original &&
          ref.id !== original.id &&
          ref.beats[0]?.id !== original.beats[0]?.id &&
          beatScene?.title === "Manifest" &&
          ref.beats[0]?.sceneId !== original.beats[0]?.sceneId,
        localFile:
          present &&
          (await present.blob.text()) === "yes" &&
          ref?.attachments[0]?.id !== "fixture-present",
        missingFile: !missing && ref?.attachments[1]?.name === "off-device.txt",
      };
    },
    { sourceId, copyId },
  );
  check("original keeps its ID and renamed title", persisted.root === "Rising Water");
  check(
    "beat reference and local file are independently copied",
    persisted.remapped && persisted.localFile && persisted.missingFile,
  );
  check(
    "copy has no inherited history or runtime errors",
    !persisted.inheritedHistory && errors.length === 0,
  );
  await loadShelf(page);
  check("both shelf entries survive reload", (await shelf.locator(".tln-storycard").count()) === 2);
  console.log(`${passed} story shelf checks passed`);
} finally {
  await browser.close();
}
