# Ascended spell icon batch #697

Base: `4033ae4b847c050777ebb86294d929f1e756f4ce`
Head: `340a050e768f8eded084b15df8865311796c7155`
Profile: Playwright Pixel 7 landscape, 863×360 CSS pixels, mobile/touch, device scale factor 2.625. Screenshots exported at CSS resolution.

The review sheet is a temporary asset preview, not a shipped game screen. The first row contains seven existing references. The remaining three rows contain the 21 planned spells in #697's table order. HUD icons render at 48px (the game’s 32px texture ×1.5). Scrolls render at 45px using the existing pure glyph/scroll compositor, with no gameplay registry additions. Before uses the baseline atlas and placeholders for the absent planned frames; After draws the committed head atlas. Identical labels, layout, viewport and settings. Touch buttons switch HUD/L1/L2/L3. All 28 labels fit; footer visible; no overflow or page errors.

Artwork was generated against the existing icon reference strip, normalized to the exact DB16 palette and 16×16 logical pixels enlarged nearest-neighbour to 32×32. Opaque colours are DB16, alpha is binary, every 2×2 block is uniform. Source PNGs are checked into assets/atlas/icons. The 21 new frame names run icon_0037_second-dawn through icon_0057_doom in issue-table order.

Integration copies the original 1204×32 RGBA rows unchanged into a 1876×32 canvas and appends the 21 new 32px frames. All 38 legacy frame objects, coordinates and pixels are identical; total 59 unique bounded frames. Both TexturePacker input lists include the new files. Legacy source PNGs differ from their packed atlas, so this batch appends rather than repacking the old art.

`scrolls:build` was run and existing scrolls.png, scrolls.json and scroll-drop.png remain byte-identical. Per #697's explicit per-spell wiring rule, each spell PR will add its SPELL_ICON_NAMES entry. The 63 new L1/L2/L3 glyphs here are review previews; no SpellType or SPELL_DEFS entry is introduced by this art batch.

Reproduction: serve this directory with a local static server; open preview.html?mode=before or mode=after in the recorded device profile. Use HUD/ScrollL1/L2/L3 buttons. capture.cjs records matching views and checks dimensions, expected 7/28 canvases, 21/0 missing frames, all 28 labels, footer bounds, no horizontal/vertical overflow and no page errors. The included tooling documents atlas integration and verification; run it against a matching base/head checkout with the generated sources.

Maintainer sheet approval remains part of review. The agent's preview check establishes technical/art readiness.

Run `python3 -m http.server 8117 --bind 127.0.0.1` from this directory. For scripted recapture, install Playwright in a separate tooling directory and expose it through NODE_PATH, then run `node capture.cjs`; Chromium is expected at /usr/bin/chromium. Verification scripts document their workspace paths and require a matching source checkout and Sharp/tsx dependencies.
