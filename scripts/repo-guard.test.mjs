import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { isPlanningPath, newPlanningPaths, routerProblems } from "./repo-guard.mjs";

test("blocks plan/archive directory variants, not product files using those words", () => {
  for (const p of ["plans/a.md", "docs/ARCHIVE/x.txt", "notes/project-plans/a.md", ".wayfinder/ticket.md"])
    assert.equal(isPlanningPath(p), true, p);
  for (const p of ["app/src/plan.ts", "docs/archive-policy.md", "docs/airplane/notes.md", "README.md"])
    assert.equal(isPlanningPath(p), false, p);
});

test("detects real Git additions including moves, but permits legacy edits and deletes", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "storylane-repo-guard-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  function git(...args) {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  }
  function write(path, text) {
    const file = join(cwd, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  git("init", "-q");
  git("config", "user.email", "ci@example.invalid");
  git("config", "user.name", "Repository guard test");
  write("plans/old.md", "Old");
  write("archive/delete.md", "Remove");
  write("scratch.md", "Move");
  git("add", ".");
  git("commit", "-qm", "baseline");
  const base = git("rev-parse", "HEAD");
  write("plans/old.md", "Existing edit");
  rmSync(join(cwd, "archive/delete.md"));
  mkdirSync(join(cwd, "docs/ARCHIVE"), { recursive: true });
  renameSync(join(cwd, "scratch.md"), join(cwd, "docs/ARCHIVE/moved.md"));
  write("plans/new file.txt", "New");
  write("app/src/plan.ts", "Safe");
  git("add", "-A");
  git("commit", "-qm", "candidate");
  assert.deepEqual(newPlanningPaths(base, "HEAD", cwd), ["docs/ARCHIVE/moved.md", "plans/new file.txt"]);
});

test("requires links to active guidance and flags broken paths, not external or archived links", () => {
  const tracked = new Set(["app/AGENTS.md", "docs/ops.md", "docs/archive/old.md"]);
  assert.deepEqual(routerProblems("[Next](app/AGENTS.md) [Gone](docs/gone.md)", tracked), [
    "Broken AGENTS.md link: docs/gone.md",
    "Missing AGENTS.md link: docs/ops.md",
  ]);
  assert.deepEqual(routerProblems("[Next](./app/AGENTS.md) [Ops](docs/ops.md#setup) [Git](https://github.com)", tracked), []);
});
