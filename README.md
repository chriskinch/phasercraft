# Granite Sigil #712 evidence

Base: `9130324` (owned-slow prerequisite). Head:`ea2de5a7d3635a1423d9e8a264bae8f7ab602144`.
Pixel7 landscape863×360 CSS px,touch,DPR2.625. Browser Chromium via Playwright. Vite baseline8117/head8115,VITE_PERF=1.

Reproduction: run capture.cjs before / after / energy and scrolls.cjs. Start→Select first slot→Mage (Energy usesRanger); god-mode ascension Wizard/Hunter, seeded712 enemy-free chase scene,player336176,base defence20/speed100/MP100/critical0. Disable attack/approach only in fixture; resource regeneration paused. Learn/equip Granite through Redux, allow two frames for HUD hit regions, tap real spell button. Record31frames at20fps. Touch floor and verify85movement, cleanse to100while defence120remains, expire naturally. Re-equip to test hostile40% slow60→85fallback, remove sigil while other owned slow/boon remain. LearnL2/L3 and inspect real Abilities. Scrolls capture opens actual Equipment→Scrolls with AimedShot and GraniteL1–L3. Shutdown checks timers/rune/slow cleanup. Scripts and JSON include all assertions.

Stone rune fades/scales over450ms; no player tint. Captions are diagnostic overlays, not product text. Before shows same scene with no Granite; motion GIFs are20fps nearest-pixel captures.

Checks: 218 files, 2,935 tests passed, 2 skipped; typecheck/lint/format/build and476focused tests pass. Final mobile outcomes: Mana and Energy class checks passed, including real touch casting/movement, level scaling, independent slow overlap, cleanse, natural expiry, unrelated-effect preservation and shutdown; no page errors.

Arcanum: run arcanum.cjs against the same baseline/head. Fixture currentArea is town, with 100 coins and exactly 10 scrap / 6 bone / 2 troll hide / 1 troll heart. Open the real Arcanum overlay; on head, tap the Granite L1 scroll then Trade, Craft, select Granite in the recipe picker and Use recipe. Capture paired Trade/picker/forge views. Tap Craft and verify 60 coins spent, special removed, and one L1 scroll returned. Base shows the same Wizard inventory without Granite. All checks passed; no page errors.

Main integration only: current head and captured head `166a8e8dc0e49db3e2b75fe0285e4bf2b16f2623` have the identical Git tree `deef84ce4e9040983f22219fa0b735d8e67d93b7`; current main base and captured prerequisite `93e5ac3d2247c596363ce40943f6fdce66b2da5f` likewise have the identical tree `7eb63cab470a3bd933fbf5ed1495f1f50a8e8406`. Existing checks and captures cover the exact unchanged source.
