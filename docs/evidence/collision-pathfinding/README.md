# Collision pathfinding evidence

Profile: Playwright Pixel 7 / Chromium, landscape, 915 × 412 CSS pixels,
touch enabled, device scale 2.625. Warrior in TownScene, God mode and debug
on, sound off. Camera scroll (45, 130), follow stopped.

Base: `6130c41`. After: source commit linked in the PR.

Place the player at world (340, 350), tap screen (510, 220), which resolves
to world (555, 350). The base stops at the building. The updated player
follows the cyan route around the collision geometry, reaches the destination,
then idles and removes the path. Shop interactions are disabled in the browser
harness to let the movement finish without an overlay pausing the scene.

| Before                                | After                               |
| ------------------------------------- | ----------------------------------- |
| ![Before](before.png)                 | ![After](after.png)                 |
| ![Before arrival](before-arrival.png) | ![After arrival](after-arrival.png) |

Motion: [Before](before.webm) · [After](after.webm).

Also verified: requesting world (460, 390) from (340, 350) stops on the original
ray at the first collision, within 0.1px, with idle animation and an empty path.
No page errors in either capture.

Additional affected views use the same Pixel 7 landscape profile and settings.
Spawn loops, combat, and shop interactions are disabled in the browser harness
so that each actor completes one explicit move without interruption.

| View                    | Before                           | After                          | Motion                                                            |
| ----------------------- | -------------------------------- | ------------------------------ | ----------------------------------------------------------------- |
| Town enemy              | ![Before](town-enemy-before.png) | ![After](town-enemy-after.png) | [Before](town-enemy-before.webm) · [After](town-enemy-after.webm) |
| Forest player and enemy | ![Before](biome-before.png)      | ![After](biome-after.png)      | [Before](biome-before.webm) · [After](biome-after.webm)           |
| Trial player and enemy  | ![Before](trial-before.png)      | ![After](trial-after.png)      | [Before](trial-before.webm) · [After](trial-after.webm)           |

Town enemy: player (90, 220); baby ghoul (340, 260), target (555, 350);
camera scroll (45, 130). Existing static colliders also cover the test enemy.

Forest: player (336, 176), target (586, 176); baby ghoul (336, 256), target
(586, 256); camera scroll (176, 76).

Trial: Warrior/Mage trial, boss removed; player (200, 260), target (450, 260);
baby ghoul (200, 340), target (600, 340); camera scroll (0, 100).

Both updated actors reach their targets within 0.1px and idle. Base enemies
continue past the requested destinations. All six scene captures report no page errors.
