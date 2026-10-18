# PR #736 visual evidence (minion system, #731)

Not part of the PR diff. Captured 2026-10-18.

- Profile: Playwright `devices["Pixel 7 landscape"]` (viewport 863×360, DPR 2.625, isMobile, hasTouch), Chromium 1194 (`/opt/pw-browsers/chromium`).
- Before: base `6130c41`. After: head `bf2796280e9ea2d4bd14aef589fe0d07bf5fdd44`.
- Repro: `npx vite` dev server; settings `{ godMode: true, startLocation: "combat" }`; New Game → slot → Warrior.
  After only: a temporary, uncommitted `window.__biome = this` line in `BiomeScene.create()`, then
  `__biome.allies.summon({ source, key: "skeleton", cap, duration, sprite_scale: 2, stats: { attack_power: 30, health_max: 400, speed: 140, attack_speed: 1, range: 35 } }, at)`.
  - `before-after.png`: same start view; after has 2 unlimited minions.
  - `minion-trailing.gif`: player walks right then down-left (touch drag); minions trail.
  - `minion-death.gif`: a 1.5 s minion expires, then an unlimited one is killed (`hit(99999)`): both play `skeleton-death` while fading over 1 s, then are destroyed.
