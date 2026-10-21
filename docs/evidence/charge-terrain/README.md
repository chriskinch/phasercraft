# Warrior Charge terrain collision

Profile: Playwright Chromium, Pixel 7 landscape, touch enabled, 863 × 360 CSS
pixels, device scale 2.625. TownScene, level 1 Warrior, sound off, debug off.
Camera follow stopped; scroll (13.5, 600). Same scene and settings in both captures.

Base Charge: `2cb1fe8f08f197122f82601e36e176967d675cb3`.
Updated source: `87c41977ede53b3be9ff088f961bc078c47dc986`.
Evidence-only commits leave the pictured source unchanged.

Reproduction: place the player at world (415, 862) and a stationary baby ghoul at
(485, 792), on opposite sides of the cemetery wall corner. Select the enemy and
cast Charge with 100 rage. Capture the first terrain interruption (updated) or
Charge impact (base), then resume through the first normal attack. The browser
harness loads the base Charge module for Before; all other scene code is shared.
The controlled enemy has 10,000 health, does not move, and counts hits without
losing health. The harness uses the live Phaser tween, player movement, physics,
pathfinding, selection ring, and auto-attack. It suppresses shop overlays and the
town's delayed collision-idle callback so the isolated chase can finish.

| View         | Before                                | After                               |
| ------------ | ------------------------------------- | ----------------------------------- |
| Start        | ![Before start](before-start.png)     | ![After start](after-start.png)     |
| Dash contact | ![Before contact](before-contact.png) | ![After contact](after-contact.png) |
| First attack | ![Before attack](before-arrival.png)  | ![After attack](after-arrival.png)  |

Motion: [Before](before.webm) · [After](after.webm).

Before: Charge reaches (463.787, 813.213), overlapping the cemetery wall, and
applies its hit. After: the terrain sweep stops at (445.499, 831.501), before the
wall, with the enemy selected and no Charge hit. Normal pathfinding then follows
the wall corner to attack range and starts auto-attacking. Both casts spend 15
rage once; neither refunds it. Both captures report zero page errors. Raw results:
[Before](before.json) · [After](after.json).

A separate Pixel 7 landscape check verified that auto-selection skips the blocked
enemy for a farther enemy with a clear terrain path. It also seeded an existing
movement route before the interrupted cast and verified that the next route starts
from the clipped physics position, retains selection, and reaches auto-attack range.
