# AGENTS.md — Shared working agreement and project conventions

Phasercraft is a browser action RPG: Phaser 4 game canvas + React/Redux UI overlay,
built with Vite (static export to Vercel). The armory item service runs as Vercel Functions (`api/armory/`) backed
by Vercel KV (Redis); the frontend talks to it directly over a typed `fetch` REST
client.

The phased improvement plan and decisions log live in `docs/ROADMAP.md`. Read it
before starting work; link PRs to the relevant phase issue.

## Versions and docs

- **Phaser 4.2** (migrated from 3.90 in Phase 10). Before changing anything that
  touches scenes, timers, events, physics, or game objects, consult the official docs
  at https://docs.phaser.io — do not code Phaser APIs from memory. For v3→v4 migration
  reference: https://github.com/phaserjs/phaser/blob/master/changelog/v4/4.0/MIGRATION-GUIDE.md
- **Node 24 LTS** for local dev, CI (`.nvmrc`), and Vercel builds/Functions
  (`package.json#engines.node`).
- Main app: Vite (static export, `dist/`), React 19, Redux Toolkit, Vitest + Testing
  Library, Playwright (Phase 4+). Armory data flows through a typed `fetch` REST client
  to `api/armory/*` (no GraphQL/Apollo).

## Commands

- `npm run dev` — dev server on :8080 · `npm run armory:smoke` — local armory CRUD smoke
- `npm run typecheck` · `npm run lint` · `npm test` · `npm run format:check`
- `npm run build` — static export (CI runs all five)
- `npm run perf` — perf harness: `VITE_PERF=1` build + Playwright frame-time matrix → `perf-results/`;
  `npm run perf:compare -- base.json head.json` (#526). Report only; CI runs it on the `perf` PR label + nightly
- `npm run perf:equivalence` — seeded fixed-step replays vs goldens recorded from the base (#527). Not
  committed: CI (`ci.yml` `smoke` job, every PR; advisory `equivalence` status) records them on the PR base; locally run
  `PERF_EQUIVALENCE=update` on the base ref first.
  Perf stories must pass unchanged; keep gameplay changes out of perf PRs

## Reply style

- Extremely concise; sacrifice grammar for concision.
- No preamble, recaps, restating the question, selling the work, or unactionable info.
- Lead with what the maintainer must do or decide. Questions last, on their own line.

## Workflow rules

- **Branch names** follow Conventional Commits types in kebab-case:
  `<type>/<short-description>` — e.g. `feat/player-shield`, `fix/loot-cleanup`,
  `chore/update-deps`, `docs/roadmap-phase-3`. Keep the description to 2–4 words.
  Valid types: `feat`, `fix`, `refactor`, `test`, `chore`, `docs`, `perf`, `ci`.
- **Small, focused PRs**: one concern per PR, from a feature branch. Never push to
  `main` directly. The maintainer reviews and merges every PR **except** agent PRs whose
  latest `[QA]` review says `Auto-merge: ELIGIBLE` (see QA gate): the authoring agent
  merges (squash) only once every check run on the reviewed head has succeeded — not
  just required ones; enable auto-merge only if branch protection requires them all. Any
  push after that QA review, or any maintainer comment/chat request on the PR, cancels
  eligibility until the QA review runs again. Never merge on red or pending checks.
- **`Requested:` in agent PR bodies**: quote the maintainer's own words that asked for
  the change (verbatim, from chat or issue). QA treats only these as asked-for; values,
  visuals or behavior not in the quote are agent choices and block auto-merge.
- **Open PRs without asking when you're confident** nothing needs the maintainer's
  input: routine mechanical work may go straight to a PR. This does not relax the next
  bullet — behavior/balance/save-format/public-API changes still require asking first.
- **Open agent-authored PRs as drafts**, then mark them ready: CI skips drafts, so
  open the PR as a draft, push, run local `typecheck`/`lint`/`test`/`build`, and only
  when they pass mark it ready for review → CI runs once. Fix-up pushes after that
  still run CI. Run the QA gate once CI on the ready PR is green.
- **Ask on behavior, decide on mechanics.** Anything that changes runtime behavior,
  game balance, save-data format, or public APIs: stop and ask the maintainer first.
  Pure mechanics (naming, file layout, test structure, type modeling): decide,
  document the choice in the PR description.
- If existing code looks like a bug, preserve behavior and flag it — don't silently
  "fix" gameplay.
- Every PR: `typecheck`, `lint`, `test`, and `build` must pass locally before it is
  marked ready for review (and before every push after that).
  PR descriptions: bare minimum — what changed, risk, test evidence, one line each
  where possible. No narrative, no recap of the diff. PR comments and replies: same,
  one or two lines.
- Agent teams: use parallel read-only subagents for exploration, audits, and review;
  keep a single writer per branch/PR to avoid conflicting edits. Parallel writers each
  get their own worktree + branch (see below).
- **Model routing:** issues labelled `model:opus` (shared systems, cross-cutting
  changes) are implemented by the `systems-implementer` agent (Opus) and QA-reviewed on
  Opus; all other issues go to `spell-implementer` (Sonnet). Agent files live in
  `.claude/agents/`. Label new issues when they are created; when unsure, label
  `model:opus`.
- **Worktrees:** use an isolated Git worktree branched from `origin/main`. Keep
  temporary checkouts outside the repository or in a gitignored directory:
    - Make required local environment files available in the worktree and run
      `graphify update .` before querying. If `node_modules` is shared with the main
      checkout, a branch that changes `package.json`/lockfile must replace that
      symlink with its own `npm ci` installation to avoid rewriting shared deps.
    - Rename the auto `worktree-<name>` branch to `<type>/<desc>` before pushing
      (`git branch -m`).
    - Ports collide across worktrees: Vite dev falls back from :8080 to the next free
      port (read its log); e2e/perf reuse any server already on :3000/:3100 locally and
      would test another worktree's build — set a unique `PLAYWRIGHT_PORT` / `PERF_PORT`.
- **QA gate (agent-authored PRs only):** once the PR is marked ready and its CI is
  green, every agent must run the independent review procedure in `docs/qa-review.md`
  for the PR number (via `/qa-review` where supported) before the PR is ready for the
  maintainer. The QA agent operates with minimal context — its scope contract (the
  linked issue, or a `Scope:` section in the PR body when there is no issue) plus the
  PR's source changes, with generated artifacts (`graphify-out/`, lockfiles, `dist/`)
  excluded. Because agent PRs are authored under the maintainer's own account, GitHub
  forbids a formal APPROVE/REQUEST_CHANGES on them, so the gate posts its verdict as a
  `COMMENT`-event review whose body starts `[QA] PR #N reviewed…` and carries an
  explicit `Verdict: APPROVE` or `Verdict: REQUEST_CHANGES`. If the verdict is
  REQUEST_CHANGES: address every finding, push fixes, then run the QA review again.
  Only request maintainer review after the QA verdict is APPROVE. The review also
  carries `Auto-merge: ELIGIBLE (Tier A|B)` or `NEEDS MAINTAINER — reason`; only
  `ELIGIBLE` PRs may be auto-merged (rules in `docs/qa-review.md` Step 5b). Do not pass the QA
  agent conversation history or broader codebase context — this keeps it honest and
  scope-focused.
- **Watch every PR you open (agent-authored PRs only):** the moment you open a PR,
  subscribe to its activity (`subscribe_pr_activity`) and keep monitoring it for review
  comments and CI status until it is merged or closed. Address actionable review/CI
  events as they arrive (fix when confident and small; ask the maintainer when
  ambiguous or architecturally significant). This is an action only the agent can take,
  so it cannot be a settings hook.
- **Never use time-based polling.** No `while true` + `sleep` loops, no repeating
  timers, no scheduled wake-ups to re-check state — not for PR activity, CI, deploys,
  background jobs, or anything else. Wait only on event-driven subscriptions
  (`subscribe_pr_activity`) or on a single command that blocks until its condition is
  true and then exits. If neither is available, do not improvise a poll loop: report the
  current state once, hand it back, and say what you would need to watch it properly.
- Dependency majors are individual PRs, never bundled with feature work.

## Code conventions

- TypeScript everywhere in `src/` (Phase 3 removes the last JS files). No new `any` —
  type the seam properly or ask. No `@ts-ignore`/`@ts-expect-error` without a comment
  explaining why and an issue reference.
- **Lifecycle discipline (the historical source of bugs here):** every Phaser entity
  that registers event listeners, timers, store subscriptions, or physics colliders
  must release them when it goes away. Conventions established in Phase 2:
    - **Give the entity a `cleanup()` method** that releases everything it registered, and
      make it **idempotent** — the destroy and shutdown paths below can both fire for the
      same entity.
    - **Wire `cleanup()` to the right lifecycle event.** For entities destroyed during play
      (loot, traps, projectiles), register it on the object's own destroy event:
      `this.once(GameObjects.Events.DESTROY, this.cleanup, this)`. Phaser does **not**
      destroy GameObjects on scene `SHUTDOWN` (a shut-down scene may reactivate), so
      entities that outlive a wave/run must _also_ be cleaned on `SHUTDOWN` — either
      self-subscribe (`scene.events.once(Scenes.Events.SHUTDOWN, this.cleanup, this)`) or
      have the owner propagate it: `Player.cleanup()` calls `health/resource/shield.cleanup()`,
      and a scene's `shutdown()` calls `player.cleanup()` / `UI.cleanup()`.
    - **Only _external_ listeners need manual removal.** `destroy()` emits `DESTROY` then
      calls `removeAllListeners()`, so an entity's own `this.on(...)` listeners are cleaned
      automatically; listeners added to _other_ emitters (`scene.events`,
      `scene.input.keyboard`, `player.resource`, a `button`) are not — `off()` them in
      `cleanup()` with the same `(event, fn, context)` you registered.
    - **Timers:** use `scene.time` (pause-aware) instead of raw `setTimeout`/`setInterval`;
      store the `TimerEvent` and `.remove()` it in `cleanup()`.
    - **Store subscriptions:** `mapStateToData` (RxJS) returns an unsubscribe function —
      store it and call it in `cleanup()`.
    - **Physics colliders:** store the `Collider` returned by `scene.physics.add.collider(...)`
      and `scene.physics.world.removeCollider(...)` it in `cleanup()` (stale colliders are
      guarded no-ops in Arcade but accumulate within a run).
    - Mock entities at this seam in tests: build a constructor-free fake with
      `Object.create(Entity.prototype)`, stub the emitters/timers, and assert `cleanup()`
      releases them (see the HUD/Resource/Spell lifecycle tests).
- **New creature = size by sprite only.** A creature looks bigger by drawing its
  sprite larger (`sprite_scale`, grown up from its feet), never by `scale`, which
  grows its body, hitbox, health bar and level label too — those stay the same for
  every creature. Bestiary art defaults to `BESTIARY_SPRITE_SCALE` (2×,
  `src/config/creatureSize.ts`); set `sprite_scale` in `enemies.json` only to
  override it, and say so in the issue. `creatureSize.test.ts` enforces this; check
  it on the mobile-landscape screenshot.
- **Ability resource balance:** follow [docs/specs/resource-balance.md](docs/specs/resource-balance.md).
  Every new ability/alternate defines `energyCooldown`: zero except slows, roots,
  stuns and energy generation; weaken/displacement alone are exempt. Preserve
  existing stacking/refresh and health payments. Snare Trap uses 7s universally;
  Summon Beast's Command retains 5s for every resource.
- **New ability = define its level scaling.** Part of the spec for adding any ability:
  list its scalable aspects in `SPELL_ASPECTS` (wire non-`power` ones in the spell's
  `applyLevel()`) and give it a `scaling` entry in `SPELL_DEFS` (`src/types/game.ts`) —
  which aspects scale with level (L1–L3) and by what curve. `scaling` is required and a
  test fails if it is empty. The curve per aspect is a balance call: ask the maintainer.
- **New ability = define its Arcanum recipe.** Also give it a `SPELL_RECIPES` entry
  (`src/types/game.ts`): components, coins and its one mandatory special item. A test
  fails if any spell lacks one. Values are a balance call: ask the maintainer.
- **New map POI = follow `docs/map-poi.md`.** Biome maps are generated, so never hand-edit
  `public/graphics/tilesets/biomes/*-map.tmj`. Author the POI as its own `.tmj` in
  `assets/maps/poi/` and have the generator stamp it (soil pad, trail, tiles, objects).
- All `localStorage` access goes through the typed save/storage service (Phase 2);
  never call `JSON.parse(localStorage.getItem(...))` directly.
- Redux is the single source of truth for game state shared with the React UI; the
  Phaser side reads it via `mapStateToData` (RxJS) and writes via dispatched actions.
- UI components follow atomic design (`atoms/molecules/organisms/templates`); path
  aliases (`@entities/...`, `@store`, etc.) are defined in `tsconfig.json` and
  `vitest.config.ts` — keep them in sync.
- Tests live next to the code (`foo.test.ts`), Vitest globals enabled. Prefer testing
  pure logic; mock Phaser objects at the entity seam, not deep engine internals.
- **Mobile-first testing:** all feature testing, especially UI changes, must include
  checks on a flagship mobile device in **landscape orientation**. Use a real device
  or a matching browser device-emulation profile with mobile viewport and touch
  input; record the device/profile used. Prioritize layout, readability, touch
  controls, and completing the affected flow on that device. Defer tablet, desktop,
  and other larger-format design and testing to a single dedicated pass much later.
- **Screenshots and visual previews:** default to a flagship mobile device in
  **landscape orientation** for all screenshots and visual evidence captured or
  shared with the maintainer, unless the maintainer explicitly requests otherwise.

- **Visual changes require PR evidence:** any PR changing the game's appearance
  (UI, text, layout, sprites, maps, effects, camera, or animation) must embed labeled
  **Before** (PR base) and **After** (current PR head) screenshots side by side in
  the PR body before review. Capture each affected view in the same scene/game state
  with the same device/profile, viewport, and settings; record the profile, viewport,
  reproduction steps, and base/head commit SHAs. Use flagship mobile landscape unless
  the maintainer explicitly requests otherwise. For new visuals, show the equivalent
  base view without the addition. Include before/after clips for motion or animation
  changes as well. Refresh evidence after pushes that affect the pictured result.
  Keep PR evidence only on the PR: upload screenshots, clips, and result files as
  GitHub attachments and put reproduction notes in the PR body. Never commit PR
  evidence to the repository. An expiring CI artifact link alone is insufficient.
  Nonvisual PRs mark visual evidence **Not applicable** and briefly explain why.
  QA requests changes when
  required evidence is missing, stale, or does not show comparable affected views.

## graphify (codebase knowledge graph)

Agents use a local knowledge graph at `graphify-out/graph.json` (+
`GRAPH_REPORT.md`) built by [Graphify](https://github.com/safishamsi/graphify) —
community structure, hub nodes, and cross-file relationships for the whole codebase.
The shared graph commands below apply to every agent. Additional instructions live
in `.claude/skills/graphify/SKILL.md`; any agent can read that file even without
skill auto-discovery. Install the CLI with `uv tool install graphifyy` if missing.

Rules:

- For orientation questions (architecture, "what calls X", "how do A and B relate"),
  query the graph before grepping or reading whole files: `graphify query "<question>"`,
  `graphify path "<A>" "<B>"`, `graphify explain "<concept>"`. These return a scoped
  subgraph, usually far smaller than raw grep/read output. Grepping for exact strings
  you already intend to edit is fine.
- Read `graphify-out/GRAPH_REPORT.md` only for broad architecture review or when
  query/path/explain don't surface enough context.
- `graphify-out/` is gitignored and **never committed** (Graphify's default; committing
  it put thousands of generated lines in every PR diff). If `graph.json` is missing or
  stale, run `graphify update .` (AST-only, fast, no API cost) before querying.
- Optional: `graphify hook install` once per clone rebuilds the graph on commit and
  branch switch; run `graphify update .` after `git pull`.
