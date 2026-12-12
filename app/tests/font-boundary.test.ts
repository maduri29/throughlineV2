import { describe, expect, it } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";

const app = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, app), "utf8");

describe("same-origin screenplay fonts", () => {
  it("only loads bundled fonts from the root layout and screenplay stylesheet", () => {
    const layout = read("src/app/layout.tsx");
    const stylesheet = read("public/fonts/screenplay.css");
    expect(layout).toContain('href="/fonts/screenplay.css"');
    expect(layout).not.toMatch(/fonts\.(?:googleapis|gstatic)\.com/);
    expect(stylesheet).not.toMatch(/@import\b/i);
    const urls = [...stylesheet.matchAll(/url\(\s*([^)]*?)\s*\)/gi)].map((match) =>
      match[1]!.replace(/^(['"])(.*)\1$/, "$2"),
    );
    const fontFiles = readdirSync(new URL("public/fonts/screenplay/", app)).filter((file) =>
      file.endsWith(".woff2"),
    );
    expect(fontFiles.length).toBeGreaterThan(0);
    expect([...new Set(urls)].sort()).toEqual(
      fontFiles.map((file) => "/fonts/screenplay/" + file).sort(),
    );
  });

  it("ships an original SIL Open Font License notice alongside every bundled family", () => {
    const fonts = new URL("public/fonts/screenplay/", app);
    for (const file of readdirSync(fonts).filter((name) => name.endsWith(".woff2"))) {
      const [, family] = /^([a-z]+)-[0-9a-f]+\.woff2$/.exec(file) ?? [];
      expect(family).toBeDefined();
      expect(statSync(new URL(file, fonts)).size).toBeGreaterThan(0);
      const notice = readFileSync(new URL(family + "-OFL.txt", fonts), "utf8");
      expect(notice).toMatch(/SIL OPEN FONT LICENSE/i);
      expect(notice).toMatch(/Copyright/i);
    }
  });
});
