# PR #736 visual evidence (minion system, #731)

Not part of the PR diff. Captured 2026-10-18.

- Profile: Playwright `devices["Pixel 7 landscape"]` (viewport 863×360, DPR 2.625, isMobile, hasTouch), Chromium 1194 (`/opt/pw-browsers/chromium`).
- Before: base `6130c41`. After: `before-after.png` and `minion-trailing.gif` from head `6a326c555ff49e8920144c2155957d64c14f8d56` (sprite-width spacing); `minion-death.gif` from `2f0d1e4af4db4eb4d2ef629e1d4bf18b94c6b3f5` (death animation, 0.5 s hold, 1 s fade).
- Repro: `npx vite` dev server; settings `{ godMode: true, startLocation: "combat" }`; New Game → slot → Warrior.
  After only: a temporary, uncommitted `window.__biome = this` line in `BiomeScene.create()`, then
  `__biome.allies.summon({ source, key: "skeleton", cap, duration, sprite_scale: 2, stats: { attack_power: 30, health_max: 400, speed: 140, attack_speed: 1, range: 35 } }, at)`.
  - `before-after.png`: same start view; after has 2 unlimited minions.
  - `minion-trailing.gif`: player walks right then down-left (touch drag); minions trail.
  - `minion-death.gif`: a 1.5 s minion expires, then an unlimited one is killed (`hit(99999)`): both play `skeleton-death` to its end, hold the last frame 0.5 s, fade over 1 s, then are destroyed.
