# Verdict #710 mobile evidence

Base: `8f35b515d7f0199dc6d1bb07bc361807ac6c3e51`  
Head: `65c1fb5d10b6bd9f1cd7457d3b01d69e54eee8d8`

Profile: Playwright Pixel 7 landscape, 863×360 CSS pixels, DPR 2.625, mobile/touch, Chromium /usr/bin/chromium. Screenshots exported at CSS resolution. Same base/head scene, seed 710, viewport, character, positions and settings.

## Fixture and reproduction

Use the base checkout on port 8110 and feature checkout on port 8111 with Vite. Both have the same node_modules/lockfile. `capture.cjs before` and `capture.cjs after` start a new Warrior, enable god-mode combat start with muted audio, and ascend through the existing godModeAscend('Cleric') action to Paladin. The existing Paladin resource is Mana, so the approved tier charges 60 Mana. No class-resource definition is changed by the PR.

The existing perf harness freezes and advances the real Phaser game at 60Hz with seed 710. Player(336,176), target(481,176), enemy health 10000, Magic Power 100, critical chance 0. Automatic player attacks and enemy AI are disabled in this fixture to isolate Verdict. All learn/equip/level transitions use actual Redux actions. Baseline has the same empty active slot; feature learns Verdict via addScroll/readScroll. Test captions are diagnostic overlays, not product UI.

`cast.gif` is the matching 41-frame (20fps,2.05s) sequence on each side, captured through real HUD touch input. `windup.png` is 0.4s into the cast, `impact.png` is 0.8s. On the base, Verdict does not exist and the target is unchanged. The feature shows the actual new HUD icon and gold hammer/ring VFX. `abilities.png` shows the existing Abilities tab: equivalent empty base slot and current level 3 Verdict details.

## Runtime assertions

- Real touch HUD press starts 0.75s wind-up; no hit or resource charge at 0.4s.
- At impact: 250 noncritical magic damage at 100 MP, 60 Mana spent, 1s normal stun; graphic/tween cleaned after completion.
- Boss stun is active before 0.5s and expired after 0.5s; normal stun remains until 1s.
- A generic GameObject carrying kind='weaken' produces 325 damage (+30%), demonstrating no named spell dependency. Existing Enfeeble semantic-tag/expiry behavior is covered by source tests.
- Level3 via real scroll learning produces 450 damage and 1.5s stun; cost and 6s cooldown stay fixed.
- A real floor touch during wind-up cancels without damage/cost/cooldown.
- No-target HUD touch primes; a subsequent real enemy touch commits the cast.
- Actual level 3 Abilities card shows damage 450, stun 1.5s, cost 60 Mana, cooldown 6s, range 300; it fits mobile landscape.
- No page errors in either capture. Per-frame and scenario results in before/after/results.json.

Commands: `node capture.cjs before` / `node capture.cjs after`. Script records original workspace paths and requires Playwright/Chromium. For clips, ffmpeg framerate 20 with palettegen/paletteuse(dither=none), looping. `smoke.cjs` records the earlier real-button smoke (its initial stat update was additive; final capture uses exact setStats).

Source checks: typecheck, lint, format:check, build; 211 test files, 2,828 passed, 2 skipped. Focused 268 tests pass; deterministic scroll atlas snapshot updated for the three new Verdict glyph frames and generator equivalence passes. No icon source/atlas changes in this spell PR.


## Scroll glyph presentation

`scrolls.cjs` captures the actual Equipment → Scrolls view on the same Pixel 7 landscape profile, source base/head, seed, Paladin, position and controlled MP100/crit0 stats. Both views contain one Piercing Bolt scroll at each of L1–L3. The feature additionally contains one Verdict scroll at each level; all stacks are unselected. The 45px atlas sprites render at native size in the existing 56px tiles. All six head tiles fit the viewport; baseline has the three reference tiles only. Frame keys, tile bounds and source SHA are recorded in before/after/scrolls-results.json. No page errors. Run `node scrolls.cjs` with the same two Vite servers to reproduce. This supplements the cast and Abilities evidence; no source change was needed.
