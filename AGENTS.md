# AGENTS.md — Shared working agreement and project conventions

Phasercraft is a browser action RPG: Phaser 4.2 game canvas + React 19/Redux UI overlay,
built with Vite (`dist/`, hosted on Vercel). The armory uses Vercel Functions
(`api/armory/`) + Vercel KV (Redis), called directly through a typed `fetch` REST
client (no GraphQL/Apollo).
Node 24 LTS is required for local dev, CI and Vercel (`.nvmrc`, `engines.node`).
Tests use Vitest, Testing Library and Playwright.

## Required reading by task

Read the linked guide **before** the applicable work; each is part of this agreement.

- Phased work: relevant sections of [docs/ROADMAP.md](docs/ROADMAP.md); link PRs to the phase issue.
- Worktrees, branch names, ports: [docs/agent-workflow.md](docs/agent-workflow.md).
- Scenes, timers, events, physics, game objects: [Phaser docs](https://docs.phaser.io) —
  never code Phaser APIs from memory; lifecycle code: [docs/phaser-lifecycle.md](docs/phaser-lifecycle.md).
- Creatures or abilities: [docs/gameplay-conventions.md](docs/gameplay-conventions.md).
- Map POIs or biome maps: [docs/map-poi.md](docs/map-poi.md); never hand-edit
  `public/graphics/tilesets/biomes/*-map.tmj`.
- Perf work or harness: [docs/performance.md](docs/performance.md).
- QA gate: [docs/qa-review.md](docs/qa-review.md).

## Commands

- `npm run dev` — dev server on :8080
- `npm run armory:smoke` — local armory CRUD smoke
- `npm run typecheck` · `npm run lint` · `npm test` · `npm run format:check`
- `npm run build` — static export; CI runs all five checks above

## Reply style

- Extremely concise; sacrifice grammar for concision.
- No preamble, recaps, restating the question, selling the work, or unactionable info.
- Lead with what the maintainer must do or decide. Questions last, on their own line.

## Workflow

- Small, focused PRs: one concern per branch, from an isolated worktree off
  `origin/main`. Never push to `main`. Dependency majors get their own PR.
- **Ask on behavior, decide on mechanics.** Runtime behavior, game balance,
  save-data format or public APIs: ask the maintainer first. Naming, file layout,
  test structure, type modeling: decide, note it in the PR description. Suspected
  gameplay bugs: preserve behavior and flag. Otherwise open PRs without asking.
- Open agent PRs as drafts (CI skips drafts). Local `typecheck`, `lint`, `test`
  and `build` must pass before marking ready and before every later push.
- PR body follows `.github/pull_request_template.md`: `Requested:` quotes the
  maintainer's words verbatim (QA treats only that as asked-for); link an issue or
  write `Scope:`; `Changed`/`Risk`/`Tests` one line each, no narrative. PR comments:
  one or two lines.
- Once ready and CI is green, run the QA gate (`/qa-review <PR>` where supported)
  with a fresh reviewer given only the procedure and PR number. Fix every
  `REQUEST_CHANGES` finding and rerun; request maintainer review only after
  `Verdict: APPROVE`. The maintainer merges unless QA says `Auto-merge: ELIGIBLE`;
  then follow qa-review Step 5b. Never merge on red or pending checks.
- Subscribe to every agent PR you open (`subscribe_pr_activity`) until merged or
  closed; fix small, clear review/CI items, ask on ambiguous ones.
- **Never poll** (no sleep loops, timers or scheduled wake-ups). Wait on event
  subscriptions or one command that blocks until done; else report state once and
  say what you'd need to watch it.
- Parallel read-only subagents for exploration/review; one writer per branch.
- **Graphify:** for orientation questions, run `graphify query "<q>"` /
  `path "<A>" "<B>"` / `explain "<concept>"` before grepping or reading whole files
  (grepping exact strings you'll edit is fine). Run `graphify update .` if
  `graphify-out/` is missing or stale (install: `uv tool install graphifyy`).
  `graphify-out/` is gitignored; never commit it.

## Code conventions

- TypeScript throughout `src/`. No new `any`: type the seam properly or ask.
  `@ts-ignore`/`@ts-expect-error` need an explanatory comment and issue reference.
- **Lifecycle discipline:** Phaser entities must release listeners, timers, store
  subscriptions and physics colliders in idempotent `cleanup()`, wired to the
  applicable destroy/shutdown paths. Use pause-aware `scene.time`, never raw
  `setTimeout`/`setInterval`. Details: [docs/phaser-lifecycle.md](docs/phaser-lifecycle.md).
- All `localStorage` access goes through the typed save/storage service; never
  call `JSON.parse(localStorage.getItem(...))` directly.
- Redux owns game state shared with React. Phaser reads through `mapStateToData`
  (RxJS) and writes through dispatched actions.
- UI uses atomic design (`atoms/molecules/organisms/templates`). Keep path aliases
  in `tsconfig.json` and `vitest.config.ts` synchronized.
- Tests live next to code (`foo.test.ts`), with Vitest globals. Prefer pure logic;
  mock Phaser objects at the entity seam, not deep engine internals.

## Mobile and visual evidence

- Test features and take screenshots on a flagship mobile device in **landscape**
  (real device or emulation with touch); record the profile. Larger formats later.
- Appearance changes: fill the PR template's Visual evidence section (Before/After,
  GitHub attachments only, never committed). Nonvisual PRs: **Not applicable** + why.
