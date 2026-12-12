// Uses only the High Water sample in a disposable local-studio browser profile.
// In a second shell: bun run next dev --hostname 127.0.0.1 --port 4529
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = process.env.TLN_URL ?? "http://127.0.0.1:4529";
const origin = new URL(base);
assert.ok(["127.0.0.1", "localhost"].includes(origin.hostname));
const browser = await chromium.launch({ channel: "msedge", headless: true });
const teluguCue = "మీనా";
const teluguDialogue = "నువ్వు వచ్చావా?";
const comment = "only-the-writer-should-see-this";
const afterComment = "The ferry lights come on.";
let passed = 0;
function check(name: string, condition: boolean) {
  assert.ok(condition, name);
  console.log(`PASS ${name}`);
  passed++;
}

try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 960 },
    acceptDownloads: true,
  });
  const thirdPartyFonts: string[] = [];
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin.origin && url.pathname === "/api/auth/login") {
      await route.fulfill({ json: { configured: false } });
    } else if (url.origin !== origin.origin) {
      if (url.hostname.startsWith("fonts.")) thirdPartyFonts.push(url.href);
      await route.abort();
    } else await route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(`${base}/stories`);
  await page.getByRole("button", { name: "Open local studio" }).click();
  await page.getByRole("button", { name: "Open the sample story" }).click();
  await page.getByRole("tab", { name: "Script", exact: true }).click();

  const editor = page.locator(".cm-content[contenteditable='true']");
  await editor.waitFor();
  await editor.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(
    `The boat drifts out.\n\n@${teluguCue}\n${teluguDialogue}\n\n/* ${comment} */\n\n${afterComment}`,
  );

  const downloads = page.locator(".tln-story-bar .script-downloads");
  await downloads.locator("summary").click();
  const fountainPromise = page.waitForEvent("download");
  await downloads.getByRole("menuitem", { name: /Fountain/ }).click();
  const fountain = await fountainPromise;
  const localFile = await fountain.path();
  assert.ok(localFile);
  const source = await Bun.file(localFile).text();
  check(
    "editable Fountain preserves Telugu and the private note",
    source.includes(`@${teluguCue}\n${teluguDialogue}`) && source.includes(`/* ${comment} */`),
  );

  await downloads.locator("summary").click();
  const printPromise = page.waitForEvent("popup");
  await downloads.getByRole("menuitem", { name: /Print/ }).click();
  const print = await printPromise;
  await print.waitForLoadState("load");
  await print.getByRole("button", { name: "Print…", exact: true }).waitFor();
  check(
    "print is available only once the preview is ready",
    await print.getByRole("button", { name: "Print…", exact: true }).isEnabled(),
  );
  check(
    "Telugu cue and dialogue are formatted separately",
    (await print.locator(".tln-f-cue").getByText(teluguCue, { exact: true }).count()) === 1 &&
      (await print.locator(".tln-f-dlg").getByText(teluguDialogue, { exact: true }).count()) === 1,
  );
  const printable = await print.locator("main").innerText();
  check(
    "print removes the private comment without trimming later scenes",
    !printable.includes(comment) &&
      printable.includes(afterComment) &&
      (await print.locator(".tln-f-slug").count()) === 17,
  );
  const cssUrl = await print.locator("link[rel='stylesheet']").getAttribute("href");
  check(
    "print uses a first-party stylesheet, not a font service",
    cssUrl === `${origin.origin}/fonts/screenplay.css` && thirdPartyFonts.length === 0,
  );

  const cdp = await context.newCDPSession(print);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", {
    nodeId: root.nodeId,
    selector: ".tln-f-dlg",
  });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  check(
    "print actually renders Telugu using the bundled Noto font",
    fonts.some(
      (font) =>
        font.familyName.includes("Noto Sans Telugu") && font.isCustomFont && font.glyphCount > 0,
    ),
  );
  const pdf = await print.pdf({ preferCSSPageSize: true, tagged: true });
  check(
    "browser produces a PDF from the reading copy",
    pdf.length > 10_000 && pdf.subarray(0, 5).toString() === "%PDF-",
  );
  if (process.env.TLN_PRINT_PREVIEW_DIR) {
    await Bun.write(`${process.env.TLN_PRINT_PREVIEW_DIR}/Telugu-print-check.pdf`, pdf);
  }
  console.log(`\n${passed} screenplay export checks passed`);
} finally {
  await browser.close();
}
