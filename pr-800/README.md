# PR #800 visual evidence (Entangle, #717)

Not part of the PR diff.

- Profile: Playwright `devices["Pixel 7 landscape"]` (viewport 863x360, DPR 2.625, isMobile, hasTouch), Chromium 1194 (`/opt/pw-browsers/chromium`).
- Before: base `107d690c103160a2f86b7501057cb15dab6463f2`. After: head `1653f3c4c329083febe7a99a84a6952ee92e20ca`.
- Repro (vite dev, settings `{ godMode: true, startLocation: "combat", starterItems: true }`): New Game, Cleric; temporary uncommitted `window.__store`/`window.__biome` hooks.
  After: dispatch `GOD_MODE_ASCEND` (Ranger = Druid), `READ_SCROLL` Entangle L1, equip to slot 5 (town-only action, area swapped briefly), player damaged to 400/800 HP to show the heal.
  Spawn 7 bandits near the player, press slot 5 (primes, reticle), touch-tap the pack centroid.
  Before: same scene, no Entangle available.
- Files: `before-01-pack.png`, `before-02-later.png` (pack mobs the player); `after-01-pack.png` (Entangle in slot 5), `after-02-primed.png`, `after-03-cast.png` (ring, root tufts, 20 hit numbers, 5 rooted), `after-04-roots-held.png` (roots held, heal tick), `entangle-cast.gif`.

Update (QA round 1): head 1653f3c4c329083febe7a99a84a6952ee92e20ca. New shots (Pixel 7 landscape, viewport 915x412, same ascended Druid Cleric+Ranger, town area):
- `before-03-abilities-picker.png` / `after-05-abilities-picker.png`: Abilities, Change slot 5 picker; after lists Entangle (card: Root, Damage, Healing preview rows, cost 40 mana, 12 s, range 300) after `READ_SCROLL`.
- `before-04-arcanum.png` / `after-06-arcanum.png`: Arcanum Merge tab scroll list (starter scrolls); after shows the Entangle scroll glyph first.
- Gameplay shots/GIF (863x360) were captured on the previous head a081897; the only later change is when each rooted enemy's root tuft disappears.
