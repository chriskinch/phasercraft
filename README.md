# Shatter #711 — instant cast mobile verification

Base: `704a7da3d64267b5d21e6066ae824a8e136e5606`
Head: `73a023daa82269252bbb56286abc701527b471b4`

Profile: Playwright Pixel 7 landscape, 863×360 CSS pixels, DPR2.625, mobile/touch Chromium. Same seed711, Wizard, MP100/crit0, settings and positions on both revisions. Diagnostic captions are test overlays.

## Reproduce

Run base Vite on8112 and feature on8113. Run `node capture.cjs before`, `node capture.cjs after`, `node scrolls.cjs`. Scripts use workspace Playwright/Chromium paths. New Mage, god-mode combat start, godModeAscend('Mage') -> Wizard. Learning/equipping/level changes use Redux actions. Perf harness advances the real Phaser game at60Hz, yielding in ten-frame batches. Enemy AI and player auto-attack/approach disabled only in the fixture. Player(336,176), enemy(521,176), health10000, MP100, crit0, regen paused. Damage observed through health.adjustValue.

## Views

`instant.png` is the first simulation frame after actual HUD touch: immediate135damage,45Mana spent,slow consumed,zero projectiles. `impact.png` shows the continuing ice burst at .533s. `cast.gif` is a31-frame30fps sequence showing the effect appearing directly on the target without travel. Baseline has the equivalent empty slot and unchanged slowed enemy. `abilities.png` shows the actual Abilities tab, with L3 Shatter on head:162base damage,70%control bonus,45Mana,1sCD,250range.

`scrolls.png`: actual Equipment -> Scrolls. Both contain Piercing Bolt L1–L3 references; head adds Shatter L1–L3. Native45px glyphs in56px tiles, all within the mobile viewport. Atlas/icon artwork is unchanged by the instant-cast adjustment.

## Assertions

- Real HUD touch deals135magic damage in the first simulation frame, consumes all slows, restores speed100, spends45Mana, creates no projectile.
- Plain L1 damage90; slow or stun135; both and multiple slow sources still135, stun retained. Expired slow before casting gives90.
- L2 controlled194.4; L3 controlled275.4; cooldown1s and cost45Mana stay fixed. Root effect preserved; root/frozen interactions deferred#698.
- No-target HUD tap primes; real enemy touch immediately hits and places the ice VFX at the enemy coordinates, with no projectile.
- Actual Abilities and Scrolls views fit mobile landscape. No page errors.

Results in before/after/results.json and scrolls-results.json. Source checks: typecheck,lint,format:check,build,215 test files, 2,870 passed and 2 skipped.

Known preexisting Frostbolt ordinary expiry uses mutable this.target; behavior preserved. Source tests retain slow-consumption timer cleanup coverage. No new spell timers, listeners or colliders added for instant casting; existing lifecycle cleanup retained.
