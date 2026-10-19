# Ranger pet #81 evidence

Base: `9ebb6c24f1d2d58fd39aff1853e46ee95a478bb2`
Head: `74e7117c58539821c043ba49e12a2fc1eaa98f8d`
Profile: Playwright Pixel 7 landscape, 863×360 CSS pixels, touch/mobile, device scale factor 2.625. Screenshots exported at CSS resolution.

Reproduction: start Vite with VITE_PERF=1 for each revision on ports 8081/8082; create a fresh Ranger in combat with god mode and muted audio; attach the existing performance harness to the active Phaser game; prepare chase seed81 with no enemies; advance30 frames. Tap slot5 on head (empty on base), advance0.6s, walk90px south, advance1.5s, spawn/select a stationary baby-ghoul100px east/20px south (health set2000), tap Command on head, advance0.8s, then2.7s to observe buff expiry. Apply fatal damage to head pet and advance0.6s. Base follows identical player/enemy setup without the addition. GIFs show these62 frames at10fps. Open Abilities and select fifth slot; open Equipment/Scrolls with one L1 SummonBeast scroll added on head (absent on base).

Browser outcomes in results.json: Summon switches to alternate; Command targets the ghoul and changes AP16→18.4, interval0.9→0.765; expiry restores16/0.9 and releases timer; death clears pet and returns primary with original cooldown elapsed6.18s. No page errors on either revision.

The capture script uses React's current game reference and Vite module imports for fixture setup only; no test hooks are added to shipped source. Existing production-build equivalence scenarios passed all3 exact hashes and pixel comparisons; these use915×412 viewport.
