# AGENTS.md — Shared working agreement and project conventions

Phasercraft is a browser action RPG: Phaser 4.2 game canvas + React 19/Redux UI overlay,
built with Vite (`dist/`, hosted on Vercel). The armory uses Vercel Functions
(`api/armory/`) + Vercel KV (Redis), called directly through a typed `fetch` REST
client (no GraphQL/Apollo).
Node 24 LTS is required for local dev, CI and Vercel (`.nvmrc`, `engines.node`).
Tests use Vitest, Testing Library and Playwright.

## Required reading by task

Read the linked instructions **before** the applicable work; these are required
parts of this agreement. Read relevant sections of the roadmap for the task,
rather than the entire historical plan.

| Before…                                                  | Read…                                                                                                                                                                |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Planning or implementing phased work                     | [Roadmap and decisions](docs/ROADMAP.md); link PRs to the relevant phase issue                                                                                       |
| Preparing a branch or PR                                 | [Agent workflow](docs/agent-workflow.md)                                                                                                                             |
| Changing scenes, timers, events, physics or game objects | [Official Phaser docs](https://docs.phaser.io); never code Phaser APIs from memory. For lifecycle changes, also read [cleanup conventions](docs/phaser-lifecycle.md) |
| Adding or changing creatures or abilities                | [Gameplay conventions](docs/gameplay-conventions.md) and the linked resource balance spec                                                                            |
| Adding map POIs or changing generated biome maps         | [Map authoring](docs/map-poi.md); never hand-edit `public/graphics/tilesets/biomes/*-map.tmj`. Author POIs in `assets/maps/poi/` and stamp them with the generator   |
| Performance work or running its harness                  | [Performance guide](docs/performance.md)                                                                                                                             |
| Codebase orientation or relationship queries             | [Graphify rules](docs/agent-workflow.md#graphify-codebase-knowledge-graph)                                                                                           |
| Creating or routing implementation issues                | [Model routing](.claude/README.md)                                                                                                                                   |
| Changing game appearance or preparing visual PR evidence | [Visual evidence checklist](docs/qa-review.md#visual-evidence-check)                                                                                                 |
| Independent QA after a ready PR's CI passes              | [QA procedure](docs/qa-review.md)                                                                                                                                    |

## Commands

- `npm run dev` — dev server on :8080
- `npm run armory:smoke` — local armory CRUD smoke
- `npm run typecheck` · `npm run lint` · `npm test` · `npm run format:check`
- `npm run build` — static export; CI runs all five checks above

## Reply style

- Extremely concise; sacrifice grammar for concision.
- No preamble, recaps, restating the question, selling the work, or unactionable info.
- Lead with what the maintainer must do or decide. Questions last, on their own line.

## Workflow safeguards

- Small, focused PRs: one concern per feature branch. Use an isolated worktree from
  `origin/main` and `<type>/<short-description>` branch names per the workflow guide.
  Never push directly to `main`.
- **Ask on behavior, decide on mechanics.** Changes to runtime behavior, game
  balance, save-data format or public APIs require asking the maintainer first.
  Decide naming, file layout, test structure and type modeling; document mechanical
  choices in the PR description. Preserve suspected gameplay bugs and flag them.
- Open agent PRs as drafts. Local `typecheck`, `lint`, `test` and `build` must pass
  before marking ready, and before every subsequent push. Include the maintainer's
  verbatim `Requested:` quote and a linked issue or `Scope:` section in the PR body.
- Agent PRs require independent QA after ready CI is green. Resolve findings and
  obtain `Verdict: APPROVE` before requesting maintainer review. Follow the QA
  procedure's context restrictions and merge eligibility rules.
- The maintainer reviews and merges unless the latest `[QA]` review explicitly says
  `Auto-merge: ELIGIBLE`. The authoring agent may then squash-merge only after all
  checks on that reviewed head succeed. A later push or maintainer comment/chat
  request cancels eligibility until QA runs again. Never merge on red/pending checks.
- Subscribe to every agent PR immediately and monitor until merged or closed, per
  the workflow guide. **Never use time-based polling** for PRs, CI, deploys or jobs:
  use event subscriptions or one command that blocks until its condition is true.
  If neither is available, report the current state once and the missing capability.
- Agent teams use parallel read-only subagents for exploration, audits and review.
  Keep one writer per branch/PR; parallel writers need separate worktrees/branches.
- Dependency majors get individual PRs, never bundled with feature work.

## Code conventions

- TypeScript throughout `src/`. No new `any`: type the seam properly or ask.
  `@ts-ignore`/`@ts-expect-error` need an explanatory comment and issue reference.
- **Lifecycle discipline:** Phaser entities must release listeners, timers, store
  subscriptions and physics colliders in idempotent `cleanup()`, wired to the
  applicable destroy/shutdown paths. Use pause-aware `scene.time`, never raw
  `setTimeout`/`setInterval`. Follow the linked lifecycle guide for implementation.
- All `localStorage` access goes through the typed save/storage service; never
  call `JSON.parse(localStorage.getItem(...))` directly.
- Redux owns game state shared with React. Phaser reads through `mapStateToData`
  (RxJS) and writes through dispatched actions.
- UI uses atomic design (`atoms/molecules/organisms/templates`). Keep path aliases
  in `tsconfig.json` and `vitest.config.ts` synchronized.
- Tests live next to code (`foo.test.ts`), with Vitest globals. Prefer pure logic;
  mock Phaser objects at the entity seam, not deep engine internals.

## Mobile and visual evidence

- All feature testing, especially UI changes, must check a flagship mobile device
  in **landscape**, using a real device or matching browser emulation with mobile
  viewport and touch input. Record the device/profile; prioritize layout,
  readability, touch controls and completing the affected flow. Defer tablet,
  desktop and other larger-format testing/design to a dedicated later pass.
- Screenshots and visual previews shared with the maintainer default to flagship
  mobile landscape unless the maintainer explicitly requests otherwise.
- Appearance changes require comparable, labeled **Before/After** evidence in the
  PR body before review; follow the linked visual checklist and PR template.
  Keep screenshots, clips and result files as GitHub attachments on the PR, with
  reproduction notes in its body. Never commit PR evidence. Nonvisual PRs mark
  visual evidence **Not applicable** and briefly explain why.
