import { execFileSync } from "node:child_process";
import { posix } from "node:path";
import { pathToFileURL } from "node:url";

const planningFolder = /^(?:\.?wayfinder|(?:.*[-_. ])?(?:plans?|planning|archives?)(?:[-_. ].*)?)$/i;

export function isPlanningPath(path) {
  return path.split("/").slice(0, -1).some((segment) => planningFolder.test(segment));
}

function gitList(args, cwd) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).split("\0").filter(Boolean);
}

export function newPlanningPaths(base, head = "HEAD", cwd) {
  // Treat a rename as delete + add: moving an existing file into a plan folder is a new path.
  return gitList(["diff", "--name-only", "-z", "--diff-filter=A", "--no-renames", base, head, "--"], cwd)
    .filter(isPlanningPath);
}

export function authoredGuide(path) {
  if (isPlanningPath(path)) return false;
  return /^docs\/.*\.md$/i.test(path) ||
    /^(?:app\/(?:AGENTS|CLAUDE)\.md|design\/branding\/story-lane\/README\.md|\.agent\/skills\/impeccable\/SKILL\.md)$/.test(path);
}

export function routerProblems(markdown, tracked) {
  const links = new Set(
    [...markdown.matchAll(/\]\(([^)\s]+)\)/g)]
      .map((m) => m[1])
      .filter((href) => !/^(?:[a-z]+:|#|\/)/i.test(href))
      .map((href) => posix.normalize(href.split("#", 1)[0])),
  );
  const missing = [...links].filter((file) => !tracked.has(file)).map((file) => "Broken AGENTS.md link: " + file);
  const unlinked = [...tracked].filter(authoredGuide).filter((file) => !links.has(file))
    .map((file) => "Missing AGENTS.md link: " + file);
  return [...missing, ...unlinked].sort();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [base, head = "HEAD"] = process.argv.slice(2);
  if (!base || !/^[0-9a-f]{40}$/i.test(base)) {
    console.error("Usage: node scripts/repo-guard.mjs <base SHA> [head]");
    process.exit(2);
  }

  const tracked = new Set(gitList(["ls-tree", "--name-only", "-r", "-z", head]));
  const router = execFileSync("git", ["show", head + ":AGENTS.md"], { encoding: "utf8" });
  const errors = [
    ...newPlanningPaths(base, head).map((p) => "New plan/archive path: " + p),
    ...routerProblems(router, tracked),
  ];
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  } else {
    console.log("PASS: no new tracked plans/archives; authored guidance is linked.");
  }
}
