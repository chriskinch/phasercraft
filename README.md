# Independently owned slow sources — #763

Base: `18d337cc978338cca094ab831cafd3ddbd4c53a2`
Head: `93e5ac3d2247c596363ce40943f6fdce66b2da5f`

Profile: Playwright Pixel 7 landscape, 863×360 CSS pixels, DPR2.625, mobile/touch Chromium. Both runs use seed763, Mage, same position/settings, fixed60Hz simulation. New Start -> Select -> Mage flow. Scripts use workspace Playwright/Chromium paths. Run baseline Vite8114 and feature8116, then `node capture.cjs before` and `node capture.cjs after`.

No new production caller, art, copy or motion is added in this prerequisite. The paired legacy screenshots are byte-identical (SHA256 `60ca0bc211cc805ef56606e0577ada0bfafe5d23eb977dbc7c77a0bbd643238e`), verifying the existing rendered slow state remains unchanged. The future spell is implemented separately in #712.

## Fixture

Existing perf harness starts an enemy-free scene. Player(336,176), base speed100 and defence20. A diagnostic, existing Boons zone grants100defence for8seconds on both sides to prove slow cleansing does not remove an independent boon. Feature additionally calls the new source API with an8second15%slow; both sides apply the existing3second40%slow. Captions are test overlays. The defence boon is a fixture, not the unreleased Granite spell.

A real floor touch starts movement. `legacy.png`: speed60, exactly one SLOW indicator, defence120 on both sides. At3.2seconds, `fallback.png`: legacy baseline expires to100; feature falls back to the surviving owned slow at85. Real touch movement and published stat preview match those values. `cleanse.png`: clearing slow restores100 while defence120 remains, and all slow HUD entries disappear.

## Additional feature assertions

Same-owner refresh and a separate25%owner coexist; after the old short deadline, strongest25%still applies. Removing that owner reveals15%. A new hostile40%slow wins, then expires independently to15%. Cleansing and advancing past all prior deadlines never resurrects any slow. Scene shutdown removes sources, HUD metadata and published modifiers. No page errors.

Results are in before/after/results.json. Source unit regressions also cover flat/percentage crossings, HUD duration selection, legacy replacement and DoT timing, stale callback guards, other bane preservation, cleanup and raw-stat movement refresh.

Validation: typecheck, lint, format:check, build; 217 test files, 2,907 passed, 2 skipped. Expanded focused:243tests/17files. Existing legacy-only empty-modifier movement-refresh omission is preserved; this prerequisite does not silently fix it.
