# HUD render order evidence

Profile: Playwright iPhone 13 Pro Max landscape, Chromium, 926 × 428 CSS pixels,
mobile and touch enabled, 3× device scale. Install banner dismissed in both views.
Screenshots exported at CSS resolution.

Base: `2cb1fe8f08f197122f82601e36e176967d675cb3`.
Source head: `618c72b0157bb35f2de5654ffdce41260ead060b` (evidence-only commit follows).

Reproduce on each checkout: start Vite, choose Start → first empty slot → Warrior,
then enter BiomeScene. Stop the spawn timer and spawn Coin, Gem, Crafting, Special,
Scroll and Schematic after the ability buttons, at the world point under slot 0.
Offset each drop 9 world pixels horizontally, stop their velocity and activation
timers, then render two frames. Both captures use the same seeded random stream
(seed 12345, LCG 1664525 / 1013904223) and default settings.
The capture harness exposes the game instance through a browser response override;
no production debugging hooks are added.

| Before (base)                      | After (source head)               |
| ---------------------------------- | --------------------------------- |
| ![Loot over abilities](before.png) | ![Abilities over loot](after.png) |

Runtime assertions against Phaser's sorted display list:
all six drops are above both HUD and ability button on the base, and below both
on the source head. Loot retains depth 10000; HUD/buttons move to depth 90000.
The adjacent regression test uses Phaser's actual display list sorter to cover
late-spawned loot/effects, ability icons, cooldown text and top-level UI banners.

Town: remain in TownScene after choosing Warrior; spawn the same six drops under
the inventory button after HUD creation. Town buttons are HUD container children,
so their effective scene depth is their parent's depth. Compare loot with the HUD.
Trial: start TrialScene with second class Mage, pause updates after initial layout,
then spawn the same drops under ability slot 0. Both pairs use the profile, seed,
settings and source SHAs above. No rendered source changed for these captures.

| View       | Before (base)                          | After (head)                         |
| ---------- | -------------------------------------- | ------------------------------------ |
| TownScene  | ![Before town](before-TownScene.png)   | ![After town](after-TownScene.png)   |
| TrialScene | ![Before trial](before-TrialScene.png) | ![After trial](after-TrialScene.png) |
