# Agentic Readiness Roadmap

Goal: make Phasercraft stable, fully typed, well-tested, and protected by CI so that
agentic feature development can proceed safely. This document is the source of truth
for the phased plan. Each phase has a tracking GitHub issue under the
[Reforge milestone](https://github.com/chriskinch/phasercraft/milestone/10)
(#306–#312 for original phases; Phases 5–8 need new issues when work starts); every PR
links to its phase issue and checks items off here.

Status legend: `[ ]` todo · `[~]` in progress · `[x]` done

---

## Decisions log (agreed 2026-06-17)

| Topic         | Decision                                                                                                                                                                                                                                                                                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phaser        | Stabilize and test on 3.90 first. Migrate to Phaser 4 as the final phase, validated by the test suite and the official v3→v4 migration guide/skill.                                                                                                                                                                                                           |
| Build tooling | Replace Next.js with Vite (Phase 5). Next.js is unused as a framework — static export only, no SSR/API routes/image optimisation. Vite removes the framework layer entirely.                                                                                                                                                                                  |
| Hosting       | All-in on Vercel — frontend and backend on one platform. Frontend (Phase 6): free hobby tier, Vite static build, no adapter needed; production on merge to `main`; previews gated by Ignored Build Step script checking GitHub API for `deploy-preview` label. GitHub Pages retired (#767).                                                                   |
| Backend       | Armory moves to Vercel (Phase 7): Lambda + DynamoDB → Vercel Functions + Vercel KV (Redis hash, `id` as field, JSON values). `generateItem` logic ports unchanged. Functions live in `/api/` in the monorepo. Gateway points at the new Vercel endpoint during transition. AWS infrastructure (Lambda, DynamoDB, IAM, Serverless Framework) retired entirely. |
| GraphQL       | Remove it (Phase 8). Apollo Client + `server/` gateway over-complicate the stack for a single data source. Phase 8 replaces them with `fetch()` calls to the Vercel Functions REST API and deletes the gateway. Apollo Client 4 upgrade (Phase 9) is eliminated as a result.                                                                                  |
| Prod shop     | While GraphQL is still in place (Phases 1–7), show a graceful "merchant unavailable" state when `VITE_GRAPHQL_URL` is unset.                                                                                                                                                                                                                                  |
| Dependencies  | Minor/patch updates immediately. Major upgrades (ESLint 10, TS 6) land as individual PRs after test coverage exists. Next 16 and Apollo Client 4 both eliminated by earlier phases.                                                                                                                                                                           |
| Test strategy | Full pyramid: unit + React component tests + Playwright E2E. Smoke E2E on every PR; full E2E nightly.                                                                                                                                                                                                                                                         |
| Coverage      | Enforced ratcheting threshold in CI (fails on regression below high-water mark; target ~80% on non-Phaser code).                                                                                                                                                                                                                                              |
| Node          | Node 24 LTS for local dev, CI, and Vercel (upgraded 2026-10-26).                                                                                                                                                                                                                                                                                              |
| Workflow      | Small focused PRs; the maintainer reviews every PR. Agents ask on behavior changes, decide on mechanics. See `AGENTS.md`.                                                                                                                                                                                                                                     |

### Decisions update (2026-06-21) — Phases 7–8 reworked (non-destructive)

Re-approach to de-risk the armory/GraphQL migration. The original Phase 7 (repoint
the gateway at Vercel) and Phase 8 (delete GraphQL) are replaced by an **additive,
verify-at-each-gate** sequence on fresh branches from `main`. Old infrastructure is
deleted **only after** the new path is proven.

| Topic                   | Decision                                                                                                                                                                                                                                                                                              |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sequencing              | Four small PRs, each branched from `main`, each merged before the next: (1) legacy contract tests, (2) new `/api/armory/*`, (3) frontend → REST swap, (4) teardown. Nothing old is removed until PRs 2 and 3 are verified.                                                                            |
| Data path               | The frontend will call the REST API **directly** with `fetch()` (Apollo removed from the data path), **not** by repointing the gateway. The `server/` gateway stays deployed-but-unused until the teardown PR, so each step is reversible.                                                            |
| API location            | New functions live under `api/armory/*` (the repo will host other APIs alongside it). Shared logic (`generateItem`, constants) is ported unchanged into `api/armory/_lib/`. The existing `services/armory/` is **not touched** until teardown.                                                        |
| Storage                 | Vercel KV (Redis) via a small swappable adapter: an in-memory implementation for local/standalone tests, the real Vercel KV binding in production (maintainer provisions it in the dashboard). No agent access to live infra.                                                                         |
| Sort / filter / derived | All move **client-side** into plain TS: sorting (already client-side via the Apollo cache), stat filtering (was in the gateway), and the `color`/`adjusted`/`formatted`/`abbreviation` display fields (were Apollo cache field policies in `src/lib/cache.ts`). The REST API stays a dumb CRUD store. |
| Parity definition       | "Identical" = response **schema/contract** match (mandatory & optional fields + types); values may differ since items are randomly generated. Captured once as a shared contract (`test/contract/armoryContract.ts`) and asserted against both old and new.                                           |
| Data migration          | None. The shop is randomly generated, transient stock — first deploy simply stocks fresh, so there is no DynamoDB → KV data copy.                                                                                                                                                                     |

---

## Phase 0 — Baseline (done, PR #305)

- [x] Vitest + jsdom configured, 16 baseline tests (helpers, gameReducer)
- [x] Prettier, `typecheck` script, simple-git-hooks + lint-staged pre-commit

## Phase 1 — CI quality gates

Do this first so every later PR is protected.

- [x] New `ci.yml` workflow on every PR: `typecheck`, `lint`, `format:check`, `test`, `build` (Node 24)
- [x] Make Pages deploy and Dependabot auto-merge depend on the quality job, not build alone
- [x] Pin Node 24: `.nvmrc`, `package.json#engines`, CI `node-version`
- [x] Batch minor/patch dependency updates for the main app; 0 `npm audit` vulnerabilities (postcss override pending Next 16)
- [ ] Maintainer action: enable branch protection on `main` requiring the CI checks

## Phase 2 — Stability fixes (known bugs)

Consult the pinned Phaser 3.90 docs (scene lifecycle, events, time) before each change.
Each bullet is one small PR unless trivially related.

- [x] `GameScene.ts:231` — replace raw `setTimeout` with a pause-aware, scene-owned timer cleaned up on shutdown
- [x] `HUD.js` — remove keyboard listeners on shutdown; guard `JSON.parse(localStorage.getItem(...))`
- [x] Introduce a typed, error-handled save/storage service wrapping all `localStorage` access (`HUD.js`, `Save.tsx`, `System.tsx`, `LoadScene.ts`) — with unit tests
- [x] `Resource.ts` — add cleanup; unsubscribe RxJS subscriptions on shutdown
- [x] `Gem.js`, `Trap.js`, `Spell.ts` — unregister event listeners on destroy/shutdown
- [x] `PhaserGame.tsx` — remove the `setTimeout(createGame, 100)` boot race (arcade `debug` kept on per maintainer decision)
- [x] Document the resulting lifecycle conventions in `AGENTS.md` (every entity cleans up on `SHUTDOWN`)

## Phase 3 — TypeScript completion (done)

- [x] Convert trivial JS loot classes: `Fine.js`, `Rare.js`, `Legendary.js`, `Gem.js` (#324; re-enabled gem loot)
- [x] Convert UI entities: `HUD.js`, `CombatText.js`, `StatusEffects.js`, `Banes.js`, `Boons.js` (#327)
- [x] Convert `Weapons/AreaEffect.js`, `Weapons/Trap.js`, `helpers/spawnStyle.js` (#326)
- [x] Convert `lib/cache.js` (typed field policies) (#325)
- [x] Replace scene-augmentation casts with an explicit typed scene interface (`GameSceneLike`, `src/types/scene.ts`) (#330)
- [x] Eliminate `any` across entities/spells/UI; add `@typescript-eslint` `no-explicit-any` (#331)
- [x] Tighten `tsconfig`: enable `strictPropertyInitialization` (#332). `noUncheckedIndexedAccess` evaluated and deferred — see backlog (#333)
- [x] Gate: 0 JS files in `src/`, `any` count = 0 (≤ 5 target met)

## Phase 4 — Test buildout (done)

- [x] Unit: Apollo cache field policies (`color`, `adjusted`, `formatted`, `abbreviation`) (#335) — note: become moot when Apollo is removed in Phase 8
- [x] Unit: `Item.ts` stat allocation/generation; `ui/operations/helpers.ts`; config factories (#337)
- [x] Unit (Phaser mocks): `Resource` regen/adjust flow; `Spell` cooldown/resource checks (#336)
- [x] Component (Testing Library): Inventory/Equipment drag-drop, Save slots, Armory loading/error states (#338; "merchant unavailable" state test deferred until that graceful-unset state is implemented)
- [x] Coverage: enable V8 coverage in Vitest, add ratcheting threshold to CI (#340; floor at the current high-water mark, ratchet upward toward ~80% non-Phaser)
- [x] Playwright: smoke pack on PR (game boots, character select, save/load roundtrip; wave-start deferred — canvas-only readout) + nightly full suite via scheduled workflow (#339)

## Phase 5 — Vite migration (issue TBD)

Next.js is unused as a framework here (static export, no SSR, no API routes, no image
optimisation). Removing it eliminates framework overhead, browser-compatibility webpack
hacks, and the pending Next 16 upgrade. Do this after Phase 4 so the test suite validates
the build switch, and before Phase 6 so Vercel gets a clean Vite static deploy.

Prerequisite (split out as its own PR, agreed 2026-06-17): the UI used `styled-jsx`
(`<style jsx>`) in 30 components — a Next.js-coupled feature with no automatic transform
under Vite + `@vitejs/plugin-react@6` (Rolldown/oxc dropped the `babel` option). Rather
than add a Babel toolchain, `styled-jsx` was removed in favour of **CSS Modules** (Vite
native, zero new deps): static rules in `*.module.css`, per-render values passed as CSS
custom properties via inline `style`, shared `pixel_*` mixins ported to `themes.module.css`.
Done on the current Next.js build first so visual parity is validated against a known-good
stack; the Vite switch below then carries no styling risk.

- [x] Remove `styled-jsx` → CSS Modules across all 30 UI components (prerequisite PR, #343)
- [x] Add `vite.config.ts`: carry over path aliases from `tsconfig.json` (incl. the `@components` multi-dir resolver shared with `vitest.config.ts`); set `base` from `VITE_BASE_URL` env var (empty for Vercel, `/phasercraft/` for GitHub Pages during transition). Node-builtin stubs proved unnecessary — no browser code imports `fs`/`path`/`crypto`; the one CJS `require("number-to-words")` in `Player.ts` was converted to an ESM import (the only build-time fix needed)
- [x] Add `index.html` entry point; move page title/meta out of Next.js Metadata API into plain `<meta>` tags
- [x] Replace `next/font/google` (VT323) with a `<link>` tag in `index.html`
- [x] Replace `next/dynamic({ ssr: false })` with `React.lazy()` + `Suspense` (Phaser is now its own lazy chunk)
- [x] Remove `'use client'` directives (meaningless in a static build)
- [x] Remove `src/app/` App Router scaffolding; flatten to a single `src/main.tsx` entry
- [x] Rename `NEXT_PUBLIC_GRAPHQL_URL` → `VITE_GRAPHQL_URL` (Apollo Client now reads `import.meta.env.VITE_GRAPHQL_URL`; only the ROADMAP referenced the old name — no CI secret used it)
- [x] Replace `eslint-config-next` with `eslint-plugin-react` + `eslint-plugin-react-hooks`; rewrite `eslint.config.mjs` (flat config) keeping the Phase 3 `no-explicit-any` ban
- [x] Update `dev`, `build` scripts in `package.json` to use the Vite CLI (`typecheck` stays `tsc --noEmit`); `static.yml` now sets `VITE_BASE_URL=/phasercraft/` instead of `DEPLOY=production`
- [x] Gate: all CI checks pass (`typecheck`, `lint`, `format:check`, `test`, `build`); app boots and plays identically

## Phase 6 — Vercel deployment (issue TBD)

Static deploy to Vercel replacing GitHub Pages. Vercel auto-detects Vite projects with
no adapter or framework config required. Do this after Phase 5 so the deploy is a clean
Vite static build.

The repo-side config is captured as code in `vercel.json` and documented in
`docs/vercel-deployment.md`; the remaining items are Vercel-dashboard actions only the
maintainer can do (account access).

- [x] **(maintainer)** Connect the GitHub repo to Vercel. Framework (`vite`), build command (`npm run build`) and output dir (`dist`) are pinned in `vercel.json`, so no dashboard overrides are needed.
- [x] **(maintainer)** Add `VITE_GRAPHQL_URL` env var in the Vercel dashboard — may be left **unset in Production** until Phase 7 (no public gateway yet → graceful "merchant unavailable"); set it once a reachable gateway exists.
- [x] **(maintainer)** Confirm production URL (`phasercraft.vercel.app`) is live and the game plays correctly
- [x] GitHub Pages workflow and `VITE_BASE_URL` transition shim stay in place during this phase; retired in #767

## Phase 7 — Armory migration to Vercel (non-destructive; issue TBD)

Stand up the new armory on Vercel **alongside** the legacy AWS one. Nothing old is
touched in this phase; the existing `services/armory/` and `server/` gateway keep
running. See the 2026-06-21 decisions update above.

### PR1 — Legacy contract baseline (pre-step) ✅ this PR

Characterise the legacy armory response shape so we have a verified yardstick before
building the replacement.

- [x] Shared structural contract `test/contract/armoryContract.ts` (dependency-free; mandatory/optional fields + types, strict on unexpected fields)
- [x] Recorded fixtures from the live legacy endpoint (`GET /items`, `GET /items/{id}`, `POST /items`, `DELETE /items/{id}`, `POST /createStore`); `POST /clearStore` documented from source (plain-text body, never called live — it is destructive)
- [x] CI-safe contract test validating the fixtures + validator self-checks; opt-in **read-only** live check gated on `ARMORY_LIVE_URL`
- [x] `vitest.config.ts` discovers `test/**` suites

### PR2 — New `/api/armory/*` on Vercel KV (gate: standalone verified)

- [x] Port `generateItem.ts` + constants into `api/armory/_lib/` (no logic changes)
- [x] KV adapter: in-memory implementation for tests/local, Vercel KV (Redis hash, field = `id`, value = JSON) in production
- [x] `api/armory/items/index.ts` (GET all; POST create one) and `api/armory/items/[id].ts` (GET by id; DELETE)
- [x] `api/armory/store/create.ts` (POST — batch-generate N) and `api/armory/store/clear.ts` (POST — clear)
- [x] Vitest unit tests for `generateItem` and every handler (in-memory KV); **contract parity test** asserting each handler satisfies `test/contract/armoryContract.ts`
- [x] Standalone harness proving generate → store → retrieve → delete locally (no live infra)
- [x] **(maintainer)** Create the Vercel KV store and bind it to the project
- [x] Gate: standalone CRUD + restock verified; contract parity green; legacy armory untouched; CI passes

## Phase 8 — Frontend → REST, then teardown (issue TBD)

### PR3 — Swap the frontend to the REST API (gate: merchant UI identical)

The gateway stays deployed-but-unused so this step is reversible. (Apollo deps,
`src/lib/cache.ts`, the GraphQL operations, and `server/` are left in place for PR4.)

- [x] Replace `useQuery`/`useMutation`/`ApolloProvider` with `fetch()` calls to `/api/armory/*` — `src/lib/armoryClient.ts` (typed REST client) + `src/ui/hooks/useArmory.ts` (data hook); `ApolloProvider` removed from `main.tsx`
- [x] Move sort + stat filter client-side into plain TS (`Armory.tsx`); port the `color` derived field into `armoryClient.ts`. `adjusted`/`formatted`/`abbreviation` were **unused by the merchant UI** (a parallel impl lives in the Phaser loot entity; `formatted` was even reading a nonexistent `converted` field → `NaN`), so they are dropped rather than ported
- [x] Add `VITE_ARMORY_URL` (`vite-env.d.ts`); unset or a failed fetch → graceful "merchant unavailable" state
- [x] Component tests for Armory against the fetch client (mock `fetch`): loading / loaded / unavailable
- [x] Gate: merchant UI buys/restocks/sorts/filters identically end-to-end (maintainer verify); local `typecheck`/`lint`/`test`/`build` green. Note: restock = `POST /store/clear` then `POST /store/create` (no single restock endpoint), mirroring the old `restockStore` resolver

### PR4 — Teardown (gate: only after PR2 + PR3 verified)

Split into two PRs (agreed 2026-06-22) for smaller, more reversible reviews:
PR4a removes the now-dead frontend Apollo/GraphQL code (safe — the live merchant
already runs on `fetch()` since PR3); PR4b removes the backend infra once the
merchant is verified end-to-end on Vercel.

PR4a — frontend Apollo/GraphQL removal:

- [x] Remove `@apollo/client` (and its transitive `graphql`), `src/lib/cache.ts` and its Phase-4 cache tests, the GraphQL operations (`src/ui/operations/{queries,mutations}/*`), and the `MockedProvider` wrapper from the test harness; drop the dead `VITE_GRAPHQL_URL` env type

PR4b — backend teardown:

- [x] Delete the `server/` gateway entirely (and its CI `server` job)
- [x] Retire `services/armory/` + `serverless.yml` (and its CI `armory` job); remove the `gateway`/`service:armory` npm scripts and the stale `server`/`services` tsconfig+vitest excludes; update `docs/vercel-deployment.md` (`VITE_GRAPHQL_URL` step → `VITE_ARMORY_URL`) and `AGENTS.md`/`README.md` architecture notes
- [x] Gate: no Apollo/GraphQL references remain; AWS references only survive as historical provenance in the recorded contract fixtures (`test/contract/*`), which are kept intentionally to guard the new API's response shape; merchant verified end-to-end on Vercel; CI passes
- [x] **(maintainer)** Delete any AWS secrets (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, etc.) from repo/Actions settings — none are referenced by any workflow, so this is cleanup only
- [x] **(maintainer)** Update branch-protection required checks on `main` to drop `server` and `armory` (now removed); keep `quality`

## Phase 9 — Major upgrades (one PR each, in order)

- [x] TypeScript 6
- [x] ESLint 10
- [x] React 19.2.x, react-tooltip 6, lint-staged 17, remaining majors

## Phase 10 — Phaser 4 migration (last, issue #312)

- [x] Read the official migration guide and v3→v4 migration skill before starting
- [x] Migrate; validate via full unit/component/E2E suite and manual play-through
- [x] Update `AGENTS.md` pinned docs version and lifecycle notes

## Phase 11 — PWA installability & offline play (issue TBD)

Make Phasercraft installable on Android and iPhone, launching full-screen in
landscape and behaving like a native app, with full offline play and silent
updates on refresh. Single focused PR.

- [x] Add `vite-plugin-pwa` (Workbox): web manifest (`display: fullscreen`,
      `orientation: landscape`, relative `start_url`/`scope` so both deploy bases
      resolve) + service worker precaching the app shell and all game assets
      (~4 MB) for full offline play; armory API left `NetworkOnly` (keeps its
      existing graceful-unavailable state) — `vite.config.ts`
- [x] `registerType: 'autoUpdate'` (skipWaiting + clientsClaim): a new build
      silently takes over on the next refresh, no prompt UI. Cache-Control headers
      on `sw.js`/manifest/`index.html` in `vercel.json` so updates are detected
- [x] Self-host the VT323 pixel font (vendored woff2 under `src/styles/`) so text
      renders offline; drop the Google Fonts `<link>`s from `index.html`
- [x] PWA + iOS meta tags and placeholder app icons (192/512/maskable +
      apple-touch-icon) generated from existing art via
      `scripts/generate-pwa-icons.mjs` — swap for real Phasercraft art later
- [x] Fix Phaser canvas sizing for standalone/landscape: `Scale.RESIZE` +
      `innerWidth/innerHeight` (replacing `outerWidth/outerHeight` + the
      `fullscreen` flag, which mis-measured a standalone PWA) + safe-area / `100dvh`
      CSS — `src/PhaserGame.tsx`, `src/styles/globals.css`
- [x] Verify: Lighthouse "Installable"; offline boot/play; build A→B refresh picks
      up the new build; Android "Add to Home Screen" full-screen; iOS Share-sheet
      install (manual; Safari does not enforce the orientation lock)
- [x] **(follow-up)** iOS apple splash screens (device-specific; deferred from this
      PR) and real square app icons

### Decisions update (2026-06-23) — PWA installability (Phase 11)

| Topic      | Decision                                                                                                                                                                                                               |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Offline    | Full offline play — Workbox precaches the shell + all game assets (~4 MB). First install costs that download on mobile data (accepted). The armory/merchant API stays `NetworkOnly` and keeps its graceful fallback.   |
| Updates    | Silent auto-update on refresh (`autoUpdate` + skipWaiting + clientsClaim); no update-prompt UI. A tab held open across a deploy keeps old JS until a full reload.                                                      |
| Install/UI | `display: fullscreen`, `orientation: landscape`, both Android + iPhone. iOS installs manually via the Share sheet (no `beforeinstallprompt`), ignores the orientation lock, and uses apple-meta tags; splash deferred. |
| Canvas     | Approved runtime change: `Scale.RESIZE` + `innerWidth/innerHeight` replaces `outerWidth/outerHeight` + `fullscreen` so a standalone landscape install fills the screen. Scenes still read full-window pixel coords.    |
| Font       | BoldPixels (YukiPixels, CC BY-SA 4.0) self-hosted (vendored woff2), replacing VT323 + the wayne-3d bitmap font — offline text renders.                                                                                 |
| Icons      | Placeholder icons generated from existing art; real Phasercraft square art is a follow-up.                                                                                                                             |

## Phase 12 — Spell system rework (casting, targeting, auto attack)

Mobile-first (tap, not click) rework of the cast flow, agreed with the
maintainer 2026-07-01. Architecture: a per-player `CastingController` state
machine (idle → primed → approaching → casting) owns priming, target
acquisition, range checks, wind-ups/channels and interrupts; `Spell` shrinks
to declarative metadata (`targetKind`, `castRange`, `castTime`,
`channelDuration`, `aoeRadius`, `projectile`) + `effect()` + VFX; the HUD
button extracts to `SpellButton` (stays Phaser-side); new `TargetReticle`,
`CastBar` and homing `Projectile` entities.

### Decisions update (2026-07-01) — Spell rework

| Topic        | Decision                                                                                                                                                                                                                                                                   |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cast flow    | Auto-target, tap-driven: button tap casts at the selected enemy (walking into range first) or primes; next tap on a valid target commits, floor/invalid taps clear the prime.                                                                                              |
| Ground       | Two-step tap-to-place with a radius reticle; any world tap (including on an enemy) is a placement.                                                                                                                                                                         |
| Out of range | Queue the cast: walk toward the target, cast on arrival; another action cancels the queue.                                                                                                                                                                                 |
| Auto attack  | Keep tap-to-select chase-and-swing (no auto-acquire); it pauses during wind-ups/channels.                                                                                                                                                                                  |
| Interrupts   | Moving, any damage reaching health (`player:hit`; fully shielded hits don't), or casting another spell. Channels are the exception: they ignore ranged attacks (only melee/other hits, movement, or another cast break them). Wind-ups charge resource on completion only. |
| Projectiles  | Homing (always hit; damage on impact): Fireball, Frostbolt, Multishot arrows, Ranger basic attack.                                                                                                                                                                         |
| HUD          | Spell buttons stay in Phaser (`SpellButton`), not the React overlay.                                                                                                                                                                                                       |
| Balance      | Initial numbers (castRange 200–300, Heal 1s wind-up, SiphonSoul/Invocation as 5s channels) are proposals to tune in review.                                                                                                                                                |

## Phase 13 — Town shops system (issue TBD)

The core game loop is: go out and hunt monsters, collect loot, return to town and
improve gear and spells, then take on a harder hunt. Town already has a working
`TownScene` with a Tiled `POI` layer, but the shop entry points are stubs
(`handleInteraction`'s `"shop"` case only `console.log`s). This epic builds the town
shops that close the loop: five buildings the player walks up to, each opening a shop
interface. Shops reuse the existing Armory React overlay pattern (the `UI.tsx` menu
registry + framed pixel-background container) rather than new Phaser scenes; a proper
pixel-art background or a full scene can come later without redoing the shop logic.

The five shops (POI names already present in the town map):

- **Armory** — the existing random-generated gear shop (`api/armory/*` + `Armory.tsx`),
  migrated from the in-game Navigation menu to open from its town POI.
- **Merchant** — sell gear and materials for coins; buy materials (parts).
- **Arcanum** — buy spells as scrolls (a new spell service, modeled on the armory).
- **Blacksmith** — craft new gear from recipes (materials + coins → a gear item).
- **Alchemist** — skeleton only for now; contents designed in a later step.

### Decisions update (2026-07-30) — Town shops

| Topic        | Decision                                                                                                                                                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Presentation | Shops are React overlays reusing the `UI.tsx` menu registry + Armory container, not Phaser scenes. Pixel-art background / promotion to a full scene deferred.                                                                         |
| Open trigger | Auto-open on approach: walking the player body onto a shop POI opens it once; it re-arms only after the player leaves the zone and returns. An open overlay pauses the town scene (existing HUD `showUi` behaviour).                  |
| Access       | Shops are POI-only. The Armory and Arcanum tabs are removed from the in-game Navigation; Character and Equipment stay menu-accessible.                                                                                                |
| Scope        | Five shops only. Inns (home / great hall) and storage (stash) are a later, separate epic.                                                                                                                                             |
| Merchant     | Sell gear and material stacks for coins; buy materials. Reuses existing `sellLoot`/`sellComponent`; adds a buy-materials action.                                                                                                      |
| Arcanum      | Spells sold as scroll items. Requires making spell ownership persistent (spells move out of hardcoded per-class arrays into the save). Staged across sub-steps; the save-format change is agreed with the maintainer before building. |
| Blacksmith   | Recipe-based crafting: recipe = required materials + coins → a `LootItem`. Needs a new `Recipe` type + recipe catalog + `craftItem` reducer.                                                                                          |
| Alchemist    | Deferred; skeleton (open/close) only in this epic's first step.                                                                                                                                                                       |

### Step 1 — Shop skeletons: open & close every shop (this PR)

- [ ] `TownScene`: replace the every-frame overlap trigger with enter/leave detection
      (`updateInteractions` in `update()`), so each POI fires once on approach and
      re-arms only after the player leaves the zone
- [ ] Wire `handleInteraction`'s `"shop"` case to open the matching overlay
      (`switchUi(poi)` + `toggleUi(poi)`, mirroring the working dungeon/biome-picker path)
- [ ] Register the five shop menus in `src/ui/UI.tsx` (`close: true`, POI-only) and add
      stub `Merchant`/`Blacksmith`/`Alchemist` templates alongside the existing `Armory`
      and `Arcanum` (Arcanum stays a stub for now)
- [ ] Remove the Armory & Arcanum tabs from `Navigation.tsx` (shops become POI-only);
      keep Character & Equipment
- [ ] Tests: shop POI → correct overlay dispatched; enter/leave single-fire guard; stub
      templates render

### Step 2 — Armory on its POI (verify migration)

- [ ] Confirm the full Armory (buy/sort/filter/restock) works end-to-end opened from the
      town POI; remove any now-dead menu path; component/e2e coverage

### Step 3 — Merchant shop

- [x] Sell inventory gear and material stacks for coins; buy materials (new `buyComponent`
      reducer: coins → shared `stackComponent` helper, guarded so coins can't go negative);
      Merchant template reuses the Equipment Gear/Parts sell controls + `ComponentsGrid.tsx`.
      Decisions: selling stays available in **both** Equipment and the Merchant (non-breaking);
      buy price = **3×** a part's `sellValue` (`COMPONENT_BUY_MULTIPLIER`, one tunable constant).
- [x] Shopfront overhaul: a **Buy/Sell** toggle beside the grey title (Buy default, yellow;
      Sell blue), each with its own **Gear/Parts** tabs (Parts default). Sell shows the
      player's inventory; Buy shows the shop's own stock as selectable icons with a
      quantity stepper. Parts tooltips carry a price + short flavour line from
      `COMPONENT_DEFS.description`. Merchant stock is **ephemeral run state** (reset in
      `loadGame`, like `travelRequest`): Parts re-roll on a wall-clock **10-minute**
      window (`merchantPartsBase`, random 0–`MERCHANT_MAX_STOCK`) with a live countdown —
      selling raises stock (can exceed the max) and buying lowers it, both forgotten on
      roll-over; Gear stock is exactly what the player sold this session (session-lived,
      not window-tied) and buys back at the **no-margin** sell refund (`round(cost/3)`).
      Balance note: Parts buy price still carries the existing 3× margin.

### Step 4 — Blacksmith crafting

Split into five PRs (one concern each); decisions below agreed with the maintainer
before build. The agreed **interface** design is
[`docs/specs/blacksmith-crafting-ui.md`](specs/blacksmith-crafting-ui.md) — that spec
is the source of truth for the screen; the table below covers the data model.

| Topic          | Decision                                                                                                                                                                                                    |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Crafted output | **Hand-authored fixed statline** per recipe, not armory-generated. The Blacksmith is the known-outcome counterpart to the Armory's gamble, and crafting stays working when `VITE_ARMORY_URL` is unset.      |
| Stat payoff    | A recipe's stats sit at the **top of its quality band's pool** (fine 25–50 → 50, rare 40–80 → 80, epic 65–130 → 130). Targeting a known item buys you the best roll of that tier.                           |
| Unlock model   | **Schematics.** `recipes: string[]` (known ids) in the save, seeded with `INITIAL_RECIPES`. Unlearnt recipes are **not shown at all** — finding them is the discovery (supersedes the earlier silhouettes). |
| Schematic drop | **Boss: guaranteed. All other mobs: 1%.** Rolled at drop against the known set (book coloured by recipe quality), weighted by the killed mob's level.                                                       |
| Mob level      | Per-mob `tier` integer in `enemies.json` (added in #598, named `tier` so it doesn't clash with the displayed `Lv`) — biome difficulty alone would weight every mob in a biome identically.                  |
| Schematic shop | Blacksmith also **sells** schematics on a **24h** rotating window (same wall-clock hash trick as the Merchant's parts). Price = **5×** the recipe's craft coin cost (`SCHEMATIC_PRICE_MULTIPLIER`).         |
| Balance        | Recipe input value ≈ **3–4×** the armory coin cost of the tier. All numbers placeholder — tune in review.                                                                                                   |

#### Step 4a — Crafting core (this PR)

- [x] `Recipe`/`RecipeResult` types + `RECIPES` catalog + `INITIAL_RECIPES` in
      `src/types/game.ts`, beside `COMPONENT_DEFS`
- [x] `recipes: string[]` save slice, defaulted in `loadGame` so pre-Blacksmith saves
      get the starters rather than being locked out of crafting
- [x] `craftItem` reducer — all-or-nothing guard on materials **and** coins, consumes
      across stacks smallest-first via `consumeComponent`, mints a `LootItem` with a
      fresh uuid per craft; `componentTotal`/`missingMaterials` shared with the UI
- [x] `Blacksmith.tsx` — the **forge line** per the UI spec: recipe card, four square
      rarity-tinted component slots with name + have/need, a "You will craft" card
      styled like `ItemTooltip`, and the four Craft button states
- [x] Recipe picker as a view inside the Blacksmith menu (not a new `UI.tsx` menu),
      listing **known recipes only**, with Ready/Missing status and Use recipe / Back
- [x] Craft success overlay: `role="status"`, a pixel hammer-on-anvil CSS animation
      with sparks and a `prefers-reduced-motion` fallback, Craft another / Done.
      The craft sound arrived in Step 4e
- [x] `bare` `LootIcon` variant so a rarity-tinted slot carries the outline instead of
      the icon doubling it
- [x] Stats go through `appliedStatValue` + `formatStatValue`, so units match the
      Character screen rather than printing raw pool values
- [x] Special slot **hidden** (Step 4d), not shown disabled
- [x] Catalog test: every recipe has `Object.keys(materials).length <= 4`
- [x] Tests: reducer (consume/guard/no-op/unlearnt/unknown-id/partial-stack drain),
      loadGame seeding, and the UI spec's test plan (button states, slot fill/clear,
      have/need colour, picker, overlay, special slot hidden)

#### Step 4b — Schematic drops

- [x] `schematic` loot type + `Schematic` entity (full `cleanup()` per the lifecycle
      rules); **explicit `case` in `Enemy.dropLoot()`** — its `default:` branch routes
      any unrecognised name to `Crafting`, so a schematic would silently mint a
      component without one
- [x] Mob level = species `tier` (#598); drop-table entries (miniboss 100 pinned,
      others 1, epic-rarity difficulty boost); `learnRecipe` action; all-recipes-known
      → a gem's worth of coins
- [x] Tier weighting (`src/lib/schematicDrops.ts`): per-recipe weight by quality —
      fine `7 − tier`, rare `3`, epic `tier` (tier clamped 1–6). Placeholder balance
- [x] Recipe rolled **at drop** (not pickup), so the book on the ground is coloured
      by the recipe's quality (green fine, blue rare, purple epic); nothing left to
      learn → a gem drops instead; a duplicate learnt before pickup pays a gem's worth

#### Step 4c — Schematic shop

- [x] Blacksmith buy view (from the recipe picker's **Schematics** button): **3**
      schematics per 24h window, hash-picked from the non-starter catalog and
      filtered to the unlearnt, books coloured by recipe quality. Buying learns the
      recipe permanently, so "already bought" is implicit — **no delta state to persist** (unlike the
      Merchant's `partsDelta`)

#### Step 4d — Special items (#481)

- [x] `SpecialItem` type + `SPECIAL_ITEMS` catalog (placeholder content: Void Pearl,
      Ember Core, Frost Shard, Troll Heart; sprites from `loot/misc`); owned
      `specials` save slice (id → count, **save-format change**), defaulted to `{}`
      in `loadGame`
- [x] Source: rare drop, the schematic odds — `special` loot entry at 1% on every
      mob, one guaranteed per boss (`promoteToBoss` pins it, unscaled); explicit
      `case` in `Enemy.dropLoot()`; `Special` world drop with `cleanup()`
- [x] `craftItem(recipeId, specialId?)`: all-or-nothing (must own it), consumed only on
      a successful craft; bonus merged into an existing stat or appended; the
      special's `cost` added to the item's; never changes rarity; one bonus stat each
- [x] Special slot + special picker in `Blacksmith.tsx`; bonus in the "You will
      craft" card and on the success overlay

#### Step 4e — Craft SFX (first audio in the game) (#482)

- [x] SFX service (`services/sfx.ts`) playable from React — routed through Phaser's global
      `game.sound` so it keeps working while the town scene is paused behind the overlay;
      one-shot plays self-destroy, nothing subscribed
- [x] Maintainer-supplied SFX in `public/audio/sfx/` (licence note beside them), preloaded
      in `LoadScene`: **power-up** on a successful craft; **coin** on picking up coins,
      gems and components; **explosion** on Fireball/Frostbolt impacts and ranged enemy
      bolts hitting the player; **hurt** on every auto-attack hit (player melee,
      Ranger arrow on impact, non-ranged enemies hitting the player).
      `jump.wav` committed, unused
- [x] `sfxVolume` 0–100 (default 70, 0 mutes) through the typed `settingsStorage`
      service, slider in Settings; the craft sound fires once on the hammer's impact
      frame (300 ms), also under reduced motion

### Step 5 — Arcanum spell shop (scrolls)

- [ ] New spell/scroll service modeled on `api/armory/*` + typed client + hook; scroll
      item model; buying a scroll → learning it grants a persistent, owned spell (spells
      move into Redux + the save). Save-format change agreed before build; intersects the
      Phase 12 casting system, so sequence carefully
- [ ] Arcanum template: browse/buy scrolls

### Step 6 — Alchemist

- [ ] Design and build the Alchemist contents (deferred; likely consumables/potions —
      agree scope when reached)

### Later — presentation

- [ ] Pixel-art shop backgrounds / graphics, final prices & interface polish; optionally
      promote shops from overlays to full Phaser scenes

## Phase 14 — Performance: 60fps on flagship mobile at 50 enemies (epic #502, done)

Gameplay `liveCap` stays 15; 50 enemies is the perf-harness load. Measured with a
`VITE_PERF=1` build only (`npm run perf`, `perf:equivalence`, on-device `?perf=<scenario>`).

- [x] L0 harness + frame-time matrix (#526), seeded equivalence net (#527), on-device run mode (#565)
- [x] L1 quick wins (#528–#532, PR #572), plus sparse biome tilemaps (heap 159.7 → 39.7 MB
      headless) and a Coin/Crafting collider leak fix
- [x] L2 health bars + selection ring without per-enemy Graphics (#533, PR #570); bitmap-font
      combat text, then no Arcade body per hit (#534, PRs #569, #574)
- [x] L4 close-out (#542): this entry. Harness counts colliders and loot; `&frames=36000` is a
      10-minute device run
- Dropped: #535, #536, #537, #538, #539, #540, #541 (sub-millisecond gains for days of work
  and replay-hash risk once the device was vsync-bound); reopen one only if a device trace
  points at it. #539 (Enemy restructure) is judged on co-op (#391) grounds, not perf.

Device result (maintainer's flagship phone, combat × 50, 1200 frames): frame p50/p95/p99
33.3/33.4/50 ms → 16.7/16.8/16.8 ms, 0 frames > 33 ms, CPU work p95 8.6 ms (about half the
budget), Graphics objects 180 → 4, heap 368 → 202 MB. Headless (CPU × 4) work p50 fell a
further 3–26 % with #572 and #574.

Not captured at close: iPhone Safari/PWA traces and a 10-minute sustained run. The perf
build at `perf/device` (Vercel preview) runs both; a regression there becomes a new
targeted story.

### Decisions update (2026-10-05) — Performance (Phase 14)

| Topic       | Decision                                                                                                                                                                                                                                                                                                                                        |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fidelity    | Every perf story passes the exact seeded replay hash and pixel-for-pixel equivalence screenshots. Goldens are recorded from the PR base at run time, not committed (2026-10-05: gameplay changes constantly), so gameplay PRs carry no golden upkeep; keep gameplay changes out of perf PRs.                                                    |
| Exceptions  | Combat text only needs to look the same at play speed (≤ 1 px kerning). In-game text moved to the bitByBit bitmap font (#569, goldens regenerated: Phaser `Text` drew `Math.random` per instance). #533 shifted 3–142 px of rotated VFX edges in headless screenshots; accepted. PRs with accepted visual change carry the `perf-visual` label. |
| AI throttle | The ~10 Hz staggered AI with tolerance-mode equivalence (#537) is not built: decisions cost < 0.2 ms at 50 enemies.                                                                                                                                                                                                                             |
| Distances   | No squared-distance swaps: `s < r*r` differs from `sqrt(s) < r` at the boundary for in-game radii, which breaks the exact hash.                                                                                                                                                                                                                 |
| Harness     | Perf hooks compile only into `VITE_PERF=1` builds. Seeded RNG, fixed-step replays, headless Chromium with a 4× CPU throttle. Report only, never gates: runs on the `perf` PR label and nightly on `main`. Headless renders on the CPU, so render wins are proved on device.                                                                     |
| Stop rule   | Stop at the target. Once the device is vsync-bound (16.7 ms frames, CPU about half used), further CPU work only adds headroom; reopen stories only on a device trace.                                                                                                                                                                           |

## Phase 15 — Enemy spawn overhaul (epic #592)

Reward wandering away from each biome's `player-start` and reward character progression.
Forward-cone off-screen spawning stays; mobs arrive in clustered configurations, scale with
distance × biome, and the area boss becomes an exploration-found **miniboss** (real boss mechanics
come later; until then an area never clears).

- [x] Rename boss → miniboss, no behavior change (#593, PR #602)
- [x] Exploration-driven miniboss replaces the kill-count trigger; HUD enemy text removed (#594)
- [x] Clustered spawn configurations: groups, pairs, packs (#595)
- [x] Distance × biome difficulty scaling + `Lv N` on health bars (#596)
- [x] Loot rarity tiers boosted by difficulty (#597)
- [x] Species `tier` + distance-weighted species picks (#598)
- [x] Distance-weighted pack odds + safe start pocket (#599)
- [x] Debug: miniboss % per cell override + overlay clusters/difficulty/exploration (#600)

Follow-up: monster-parts signature loot (#601, superseded by Phase 17 / #620).

### Decisions (2026-10-05) — Enemy spawn overhaul (Phase 15)

| Topic          | Decision                                                                                                                                                                                                                                                                                  |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Configurations | Small group 1–3 (equal odds, mixed) 70% · same-type pair 22% · pack 5–10 (mixed 70% / single 30%) 8%. Cluster radius 48 px × √count, wholly off screen.                                                                                                                                   |
| Pacing         | 1 config / 3 s. Live cap 15 → 25, overshoot allowed. Blocked members dropped after retrying centres. Despawn per mob, as today.                                                                                                                                                           |
| Miniboss       | Found by exploring, not waiting: the Nth new 512 px cell since the last miniboss (counted once; start cell never) rolls N × 1%, so certain by the 100th (~12 cells median). Count resets when one is rolled and stays 0 while it is up. Alone; respawns ahead on despawn. Loot as before. |
| Area clear     | Kill count removed. Miniboss death does not clear; the area-cleared hook stays dormant for the future boss.                                                                                                                                                                               |
| Difficulty     | `mult = biome × (1 + (3 − 1) × d / dMax)`; biome forest 1, desert 1.5, tundra 2 (range 1–6). Straight-line from `player-start`, fixed at spawn. Health + damage; healing unchanged; XP via health; coin value × mult.                                                                     |
| Readability    | `Lv N` on mob health bars, `N = round(mult × 5)`.                                                                                                                                                                                                                                         |
| Loot rarity    | Rate × `1 + (mult − 1) × k`: common 0, uncommon (gem/ichor) 0.5, rare (scroll) 1, epic (special) 2. Miniboss pinned rates unchanged.                                                                                                                                                      |
| Species        | New `tier` field (not `level`, to avoid clashing with `Lv`); weakest 2× likelier at start, strongest 3× at the far edge. Phase 13 "mob level" reads `tier`.                                                                                                                               |
| Extras         | Pack weight 8% → 20% with distance; no packs/miniboss within ~1500 px of `player-start`.                                                                                                                                                                                                  |

## Phase 16 — Ascension & spell schools (issue TBD)

Spec: [`docs/specs/ascension.md`](specs/ascension.md). Spells become school-gated; at level 50 a
town altar trial unlocks a second class → one of 15 ascended classes (sprite, resource, combo
schools). No new spells in this phase.

- [x] Spell schools: `school` on every spell replaces `classes`; school-gated learning; Occultist kit Fireball → Frostbolt; dormant spells
- [x] School badges on spells + schools on Character screen
- [x] Level cap 100
- [x] Ascended class sprites (15 + trial boss) baked from the KingBell pack
- [x] Ascension save state (`ascension` field), ascend/respec reducers, derived schools/resource/sprite (respec reducer lands with the Soul Prism step)
- [x] Altar of Ascension POI + trial arena + boss (PR6)
- [x] Soul Prism special item (miniboss-only 0.25% drop + Arcanum craft; not a Blacksmith modifier) (PR7a)
- [x] Soul Prism respec at the altar: 1000 coins + 1 Soul Prism, instant, no trial (step 7b; maintainer change 2026-10-15)

### Decisions (2026-10-10) — Ascension (Phase 16)

See the spec's decisions table. Headline: school-gated spells (cross-class intended), gate L50 /
cap 100, stats unchanged, resource fixed per ascended class, permanent with Soul Prism respec,
lost-school spells kept dormant, additive `ascension` save field.

## Phase 17 — Bestiary expansion (epic #620)

15 new enemies, 5 per existing biome, from `assets/source/` (fantasy\_ series + KingBell SET 2), each
distinct in stats, AI, ability, location and drops. Absorbs #601 (signature monster parts). Draft
roster with placeholder numbers lives in #620; each biome wave's numbers are reviewed before build.

- [ ] Foundations: art bake (#621), ability framework (#622), debug spawn picker (#623), player
      debuffs (#624), abilities — on-hit debuff (#625), aura (#626), death blast (#627),
      summon/split (#628), support (#629); monster parts (#630)
- [ ] Biome waves: forest (#631), desert (#632), tundra (#633)
- [ ] Sinks & UI: Blacksmith recipes (#634), specials (#635), bestiary (#636)

### Decisions (2026-10-10) — Bestiary expansion (Phase 17)

| Topic          | Decision                                                                                                                                                                                                               |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Art            | fantasy\_ + KingBell mixed; baked by script (like #617) to one normalised cell; optional per-mob `scale` for a few big mobs. Right-facing frames, `flipX` for left.                                                    |
| Roster         | Existing 7 mobs stay. New species join the 3 existing biome pools only, weighted by `tier` (#598).                                                                                                                     |
| Abilities      | Data-driven `abilities: [...]` in `enemies.json` + registry; cleanup per lifecycle rules. Kinds: summon/split, support (haste/shield/flee), death blast, aura, on-hit debuff, self-buff.                               |
| Summons        | No loot/XP from minions or split children; per-summoner cap; count to the area live cap.                                                                                                                               |
| Death blast    | Telegraphed fuse; damages player **and** enemies.                                                                                                                                                                      |
| Aura           | Constant tick while the player is in radius.                                                                                                                                                                           |
| Miniboss       | Ability mobs promotable; ability params scale with promotion.                                                                                                                                                          |
| Player debuffs | Poison, burn (DoT), slow, weaken.                                                                                                                                                                                      |
| Drops          | One signature part per new mob (15 `COMPONENT_DEFS`), rarity by tier so #597's boost applies; loot tables stay per-mob; parts hunt-only (Merchant doesn't sell them).                                                  |
| Sinks          | ~6–8 Blacksmith recipes using parts; 3 new specials (one per biome, 3% from that biome's summoner).                                                                                                                    |
| Bestiary       | `bestiary` save slice (species → kills, seen drops), defaulted `{}` in `loadGame` — **save-format change**. Unlock on first kill; drops revealed once looted.                                                          |
| Balance        | Agent proposes, maintainer reviews per wave.                                                                                                                                                                           |
| Part icons     | Any `assets/source/` art, but one family with the 16×16 crafting icons (same resolution/style); build new icons from source pieces where nothing fits.                                                                 |
| Debuff state   | Player debuffs Phaser-side on the shared `StatusEffects` base, one data-defined effect shape; Redux mirrors active debuffs for the HUD only. Keeps the later boons + banes, player + enemy unification (#639) a merge. |
| Miniboss scale | Aura + death-blast radius ×1.5; summon count +1, summon cap ×2.                                                                                                                                                        |

## Phase 18 — Scroll discovery (epic #1057)

Make finding spells a choice of where to hunt rather than a uniform roll. Each species
drops sealed scrolls of its own 1–2 schools; the Arcanum unseals one into a pick of 3
spells (4 from a miniboss), weighted towards spells you can use; and a counter
guarantees one of your schools after a run of off-class seals. Spec:
[scroll-discovery.md](specs/scroll-discovery.md) (approved 2026-12-06).

- [ ] Spec + roadmap (this phase)
- [ ] (#1058) Species `scroll_schools` + `rollSealSchool`/seal pity (pure, no runtime change)
- [ ] (#1059) `sealOffer` weighting (pure, no runtime change)
- [ ] (#1060) Save slices `sealedScrolls`/`sealOffers`/`sealPity` + reducers — **save-format change**
- [ ] (#1061) `SealedScroll` drop path (mobs + miniboss)
- [ ] (#1062) Arcanum Unseal tab, Scrolls tab, Merchant sell
- [ ] (#1063) Bestiary scroll schools
- [ ] (#1064) Tuning pass (drop simulation per class × biome)

## Deferred / backlog

- Coverage ratchet toward 80%+ on non-Phaser code
- Enable `noUncheckedIndexedAccess` (deferred from Phase 3; 29 sites needing deliberate guard/fallback decisions) (#333)
- `Healer.healTarget` 3s heal timer is not stored or removed: it still heals its target after the healer dies (found in #531)
- Lifecycle cleanup for `AreaEffect` overlap colliders and `StatusEffects`/`Banes` timers (pre-existing leaks surfaced during Phase 3) (#328)

## Resource design update (2026-10-27)

Phase 16 follow-up (#693): [ability resource balance](specs/resource-balance.md)
records mana rotation/reserve management, energy burst with zero ordinary cooldowns,
and rage aggression/generation. Includes implemented and pipeline ability budgets.

Completion audit for #693: [implementation status and remaining acceptance](epic-693-status.md).
