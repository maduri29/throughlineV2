# Story Lane

simplicity first: minimum code, any overengineering shows at a glance

- **Next:** follow [app/AGENTS.md](app/AGENTS.md) and the [Claude adapter](app/CLAUDE.md).
- **Graph:** [scopeToProject](app/src/data/scopes.ts) owns project boundaries; [planStoryCopy](app/src/data/storyCopies.ts) remaps IDs. [availableConnectionTypes](app/src/data/connections.ts) owns edge legality; containment changes are moves, not relationship edits.
- **Boneyard:** [clearIfUnchanged](app/src/views/boneyard/Draft.tsx) preserves text typed during saves. [Phone verification](app/verify-boneyard-phone.ts) emulates viewport shrink, not a native keyboard.
- **Design:** [Shot / Reverse Shot](design/branding/story-lane/README.md); [Impeccable](.agent/skills/impeccable/SKILL.md) for visual work.
- **Operations:** [Firebase/Vercel and revocation](docs/login-setup.md); [Turso migration and original-browser recovery](docs/cloud-storage.md).
- **Repo:** run `cd app && bun run check`. [newPlanningPaths and routerProblems](scripts/repo-guard.mjs) reject new tracked plan/archive paths and unlinked authored guides. [font-boundary.test.ts](app/tests/font-boundary.test.ts) checks bundled fonts and notices. Keep plans and PR summaries in issues/PRs, not in Git.
