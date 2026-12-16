# AGENTS.md

Phasercraft: browser action RPG — Phaser 4.2 canvas + React 19/Redux UI, Vite static
build on Vercel; armory API in `api/armory/` (Vercel Functions + KV). Node 24.

## Read first, when relevant

- Phased work: relevant sections of [docs/ROADMAP.md](docs/ROADMAP.md); link PRs to the phase issue.
- Branches, worktrees, ports: [docs/agent-workflow.md](docs/agent-workflow.md).
- Phaser APIs: [official docs](https://docs.phaser.io), never from memory; lifecycle code:
  [docs/phaser-lifecycle.md](docs/phaser-lifecycle.md).
- Creatures/abilities: [docs/gameplay-conventions.md](docs/gameplay-conventions.md).
- Map POIs/biome maps: [docs/map-poi.md](docs/map-poi.md); never hand-edit `*-map.tmj`.
- Perf work: [docs/performance.md](docs/performance.md).

## Replies

Extremely concise; no preamble, recaps or selling. Lead with what the maintainer must
do or decide; questions last.

## Workflow

- One concern per PR, from a worktree off `origin/main`. Never push to `main`.
  Dependency majors get their own PR.
- **Ask on behavior, decide on mechanics.** Ask first before changing runtime
  behavior, balance, save format or public APIs. Suspected gameplay bugs: preserve
  and flag.
- Open PRs as drafts; fill the PR template. The `pre-push` hook runs typecheck,
  lint and tests affected since `origin/main`; never bypass it. `format:check` and
  `build` must also pass locally before marking ready.
- Once ready and CI is green, run [docs/qa-review.md](docs/qa-review.md) with a
  fresh reviewer (skip for docs/tests-only PRs). Request maintainer review only
  after `Verdict: APPROVE`; merge only per its Step 5b, never on red/pending checks.
- `e2e/acceptance/` is the maintainer's executable spec: never edit it or add the
  `spec-approved` label; build PRs make its tests pass. Propose spec changes in chat.
- Watch your PR's events until merged/closed. Never poll (no sleep loops or timers);
  if you can't subscribe, report state once.
- Orientation questions: `graphify query|path|explain` before grepping
  (`graphify update .` if stale; never commit `graphify-out/`).

## Code

- No `@ts-ignore`/`@ts-expect-error` without a comment and issue link.
- Phaser entities release listeners, timers, subscriptions and colliders in an
  idempotent `cleanup()` on destroy/shutdown; use `scene.time`, not `setTimeout`.
- `localStorage` only via the typed save service. Redux owns shared state; Phaser
  reads via `mapStateToData`, writes via actions.
- UI: atomic design; keep path aliases in `tsconfig.json` and `vitest.config.ts` in sync.
- Tests next to code (`foo.test.ts`); mock Phaser at the entity seam.
- Test and screenshot on flagship mobile, **landscape**. Screenshots are your internal
  check: share before/after in the session; PRs need not embed them.
