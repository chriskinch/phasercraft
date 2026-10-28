# Equipment ascended portrait

- Profile: Playwright Pixel 7 landscape, Chromium, touch enabled; viewport 863 × 360 CSS px, device scale factor 2.625.
- Base: `d8e2527864b4a9f31d5daa23da23eda435219117`.
- Source head: `e57da14fd3dd338e07f0a765072917c2df7b127a` (subsequent evidence-only commit does not alter the pictured result).
- Reproduction: boot the app; seed the live Redux store via `loadGame` with a Cleric, `ascension: { class: "priest", second: "Cleric" }`, `showUi: true`, `menu: "equipment"`, and `showHUD: false`. All other state uses fresh defaults in both checkouts. Wait for fonts and portrait decoding, then capture the viewport.
- Before: equipment incorrectly uses `UI/player/cleric.gif`.
- After: equipment uses `UI/player/priest.gif`, matching Character's selection rule.
- Verified both actual portrait source URLs and image decoding in the mobile browser. Portrait placement, stats, equipment slots, inventory filters, and Sell remain visible.

| Before                | After               |
| --------------------- | ------------------- |
| ![Before](before.png) | ![After](after.png) |
