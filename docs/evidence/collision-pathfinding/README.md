# Collision pathfinding evidence

Profile: Playwright Pixel 7 / Chromium, landscape, 915 × 412 CSS pixels,
touch enabled, device scale 2.625. Warrior in TownScene, God mode and debug
on, sound off. Camera scroll (45, 130), follow stopped.

Base: `97004c3`. After: source commit linked in the PR.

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
