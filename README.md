# Shatter #711 mobile verification

Base: `3f120d2c16fd92a2161c4f59ec35db10f09fb27d`
Head: `fa25899d3f385a397926d8524c5de7ae13808732`

Profile: Playwright Pixel 7 landscape, 863×360 CSS pixels, DPR 2.625, mobile/touch Chromium. CSS-resolution screenshots, same seed 711, Wizard, MP100/crit0, settings and positions on both revisions. Captions are diagnostic test overlays.

## Reproduce

Run base Vite on 8112 and feature on 8113. Execute `node capture.cjs before`, `node capture.cjs after`, `node runtime-extra.cjs after`, and `node scrolls.cjs`. The supplemental long expiry check advances in ten-frame batches, yielding to the browser between batches so render work can drain. Scripts use workspace Playwright/Chromium paths; adjust these for another machine. New Mage, god-mode combat start, existing godModeAscend('Mage') -> Wizard. Read/equip and level changes use Redux actions. Existing perf harness advances the real Phaser scene deterministically at 60Hz. Enemy AI and player auto-attack/approach are disabled to isolate the spell; player(336,176), target(521,176), enemy health10000. Regeneration paused. Damage observed through health.adjustValue, the spell's actual inherited Frostbolt-style damage path.

## Views

`cast.gif`: 31 frames at30fps, from actual HUD touch through homing flight, impact and effect. `flight.png`: frame7 (.233s), no damage yet; `impact.png`: frame16 (.533s),135 magic damage and all slows consumed. Baseline equivalent has same slowed target and empty slot, no Shatter. `abilities.png` shows same Abilities tab, with L3 Shatter on head (162 base damage,70% control bonus,45 Mana,1s cooldown,250px range).

`scrolls.png`: actual Equipment -> Scrolls, unselected stacks. Both sides contain reference Piercing Bolt L1-L3; head adds Shatter L1-L3. Native45px glyph in56px tiles; all visible within mobile viewport. See scrolls-results.json for frame keys and bounds.

## Runtime assertions

- Real HUD touch immediately launches a400px/s homing projectile and spends45Mana; no damage before impact.
- At100MP, L1 plain90 and controlled135; L2 controlled194.4; L3 controlled275.4. Cost and cooldown fixed.
- Slow, stun or both give one bonus. All tagged slow sources removed; stun preserved. Root tag preserved, interactions deferred to#698.
- Slow expiring before arrival yields plain damage; a slow added during flight grants bonus at impact.
- Real Frostbolt applied twice: Shatter clears both the speed reduction and blue tint; pending old callbacks cannot wipe a later replacement tint.
- Moving target still hit; dead target receives no damage and projectile despawns.
- No-target HUD tap primes; real enemy tap commits.
- Scene shutdown leaves no projectile. No browser page errors.

Per-frame/scenario results: before/after/results.json and after/runtime-extra.json. Scripts and selected raw screenshots retained. Clips made with ffmpeg palettegen/paletteuse, no smoothing.

Known preexisting Frostbolt normal expiry uses mutable this.target; preserved outside early consumption. Root/frozen reactions remain deferred to#698. No original icon art changes.
