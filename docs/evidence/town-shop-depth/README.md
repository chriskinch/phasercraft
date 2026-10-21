# Town shop depth

Profile: Playwright Pixel 7 landscape, Chromium, 915 × 412 CSS pixels, touch enabled,
device scale 2.625. Screenshots exported at CSS resolution. Warrior, level 1,
normal town settings. Camera follow stopped; scroll (200, 220). Player updates
and shop interactions disabled in the browser harness to hold identical poses.
No page errors in either capture.

Before: actual PR base `3f120d2c16fd92a2161c4f59ec35db10f09fb27d`, served from a
separate unchanged worktree. After: source commit
`18bca54`, served from the PR worktree. No depth overrides used in these captures.

Reproduction: start a Warrior in town, then place the player at each world
position below. The front positions are just south of the existing shop
collision footprint. At the rear positions, the canopy should still obscure the
lower part of the actor. Compare the same row before and after.

| View             | Player position | Before                                 | After                                |
| ---------------- | --------------- | -------------------------------------- | ------------------------------------ |
| Armory front     | (496, 411)      | ![Before](armory-front-before.png)     | ![After](armory-front-after.png)     |
| Armory behind    | (496, 292)      | ![Before](armory-behind-before.png)    | ![After](armory-behind-after.png)    |
| Alchemist front  | (720, 476)      | ![Before](alchemist-front-before.png)  | ![After](alchemist-front-after.png)  |
| Alchemist behind | (720, 355)      | ![Before](alchemist-behind-before.png) | ![After](alchemist-behind-after.png) |
| Arcanum front    | (880, 477)      | ![Before](arcanum-front-before.png)    | ![After](arcanum-front-after.png)    |
| Arcanum behind   | (880, 353)      | ![Before](arcanum-behind-before.png)   | ![After](arcanum-behind-after.png)   |

All five Armory pieces share world depth 435, all four Alchemist pieces share
500, and all four Arcanum pieces share 501. Regression tests load the actual town
map, including unnamed cloth, signs, and merchandise. Nearby standalone crates
retain their original depths.
