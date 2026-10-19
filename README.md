# Ranger pet #81 evidence

Base: `9ebb6c24f1d2d58fd39aff1853e46ee95a478bb2`
Head: `16daa2093821e6ade3c6cea3ee8b0763e2fd93d6`
Profile: Playwright Pixel 7 landscape, 863×360 CSS pixels, touch/mobile, device scale factor 2.625. Screenshots exported at CSS resolution.

Reproduction: start Vite with VITE_PERF=1 for each revision on ports 8081/8082; create a fresh Ranger in combat with god mode and muted audio; attach the existing performance harness to the active Phaser game; prepare chase seed81 with no enemies; advance30 frames. Tap slot5 on head (empty on base), advance0.6s, walk90px south, advance1.5s, spawn/select a stationary baby-ghoul100px east/20px south (health set2000), tap Command on head, advance0.8s, then2.7s to observe buff expiry. Apply fatal damage to head pet and advance0.6s. Base follows identical player/enemy setup without the addition. GIFs show these62 frames at10fps. Open Abilities and select fifth slot; open Equipment/Scrolls with one L1 SummonBeast scroll added on head (absent on base).

Browser outcomes in results.json: Pet max health is2000 for a1000HP Ranger. Summon switches to alternate; Command targets the ghoul and changes AP16→18.4, interval0.9→0.765; expiry restores16/0.9 and releases timer; death clears pet and returns primary with original cooldown elapsed6.18s. No page errors on either revision.

The capture script uses React's current game reference and Vite module imports for fixture setup only; no test hooks are added to shipped source. Existing production-build equivalence scenarios passed all3 exact hashes and pixel comparisons; these use915×412 viewport.


## Command revision comparison

Revision before: `74e7117c58539821c043ba49e12a2fc1eaa98f8d`; after: `16daa2093821e6ade3c6cea3ee8b0763e2fd93d6`. Same Pixel7 landscape863×360CSS px, touch, seed81. `targeting.cjs` reproduces both versions on ports8085/8082. It creates two stationary high-health enemies, places pet50px behind Ranger, taps Command with no selected target, taps an enemy, redirects to the second enemy, primes then taps ground/player to disengage, and commands a target directly beyond Ranger. GIFs show fixed-step10fps captures of each stage with cooldown waiting ticks omitted. Before/after fixture inputs are identical; different positions result from the reported bug.

Before: no prime; Ranger moves336→392.7px on first target; retarget fails; floor/player leave pet attacking; pet remains24px behind Ranger; health400. After: primes despite nearby enemies; Ranger stays336,176 with no selected autoattack target; pet switches to second enemy; floor/player clear target and focus; pet advances151px ahead of stationary Ranger; health2000. No browser errors. Assertions recorded in revision-after-results.json. Other minions retain collision defaults; focused unit tests cover collider process filters for tagged/untagged summons.

QA correction: the combatant collision filter checks both callback participants because Arcade group-vs-sprite routing can supply `(player, minion)`. Tests verify tagged/ordinary minions in both orders. Final-head touch assertions pass.


## Live state, target retention and leash revision

Before: `59f1c67e2a8d11f0a791dcf30d5b7537940a1fdb`; after: `16daa2093821e6ade3c6cea3ee8b0763e2fd93d6`. Same Pixel7 landscape863×360CSS px, touch, seed81. `state-check.cjs` reproduces on8086/8087. Summon, open Abilities and select slot5, scroll card to bottom; close; two stationary high-health baby-ghouls hit the pet/player through the real Enemy.attack/player hit paths. Current-target collision eligibility is checked against both live callback argument orders, other enemy and player. Then clear the fixture, order a target400px east (visible but beyond leash), and advance80 fixed0.1s capture steps. Kill the pet and reopen Abilities.

Before: slot/card remain Summon Beast while HUD is Command; self-hit does not engage; target collisions disabled; distant order refused, no outbound chase. After: live Command name/icon/description,10energy,5s and Unlimited range; death restoresSummon; first attacker retained through other hits; currenttarget collides in both orders, non-target/player do not. Beast pursues the400px target, turns at its own300px leash, clears the order and follows back (return mode releases within150px, final trail distance~40px). Captures sample distance at0.1s, so peak recorded distance~298px; unit tests cover the300px boundary. No page errors.

Saving with live Command writes only the existing root game key, and saved slot5 staysSummonBeast; runtime alternate state is excluded. `state-after-results.json` records the live state and saved payload keys. State motion GIF shows the outbound/return segment at10fps.

Final-head correction: stuck recovery inside the leash preserves the current living defensive target and commanded focus; the distance teleport clears them. Three focused regressions cover these paths. Normal touch-flow captures are unchanged by this correction.

QA follow-up 16daa20 adds only adjacent runtime reducer tests (2/2 passed); shipped code and pictured results match cf79c71. Typecheck, lint, format and build pass again.
