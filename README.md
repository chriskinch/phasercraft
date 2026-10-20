# Arcanum ascension gate #696

Base: `56cd362772191c65861f94d6d751fb0ceb57deda`
Head: `f1cadb40a5416c27f59720b8930015138ff2863c`
Profile: Playwright Pixel 7 landscape, 863×360 CSS pixels, mobile touch, device scale factor 2.625. Screenshots exported at CSS resolution.

Fixture: production roster currently has no combo spells. Both revisions temporarily retag Fireball's school as Flare through the Vite module for comparison; no fixture metadata or test hooks ship. Same Warrior, town, four L1 Fireball scrolls, 1000 coins, three crafts' materials/specials. Capture script is included.

Reproduction: start each revision with Vite on ports8096/8097. New Game→Select→Warrior. Seed identical fixture through Redux loadGame; open Arcanum. Select Fireball on Merge tab: capture Trade enabled state and hint. Seed its known recipe; Craft→recipe card→Fireball: capture visible picker entry and badge. Use recipe: capture fully funded forge and action. Then seed valid Warden ascension (Warrior+Ranger, lacks Flare), Trade the scroll, select its recipe and Craft.

Before: preascension Trade and Craft enabled; picker says Ready. After: Trade disabled with “Ascend to trade combo-school recipes.”, picker and disabled forge show “Ascend to craft combo-school recipes.” Recipe and badge remain visible, preview selectable. Both revisions allow Warden to trade and craft despite lacking Flare: scroll count4→3→4, one recipe learnt, craft spends25coins and the required parts/special. No page errors. Before/after results JSON records actions and inventories.

Views: trade.png, picker.png, craft.png and ascended-craft.png. No new motion/animation. Baseline and head use identical scene fixtures and capture steps.
