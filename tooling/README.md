# #697 integration procedure

The legacy atlas contains 38 frames in 1204×32 pixels, including irregular widths and a blank frame. Several legacy source PNGs differ from the atlas; rebuilding them would change existing visuals. Preserve the committed atlas as the baseline.

1. Baseline atlas, scrolls and TexturePacker project are saved in `../before/`.
2. Root supplies 21 approved 32×32 PNGs, named `icon_0037_second-dawn.png` through `icon_0057_doom.png` in issue-table order.
3. Run `node /workspace/ascended697-art/tooling/pc697-integrate.mjs <source-directory>` from the repository. It decodes baseline RGBA, copies each row unchanged into a wider image and appends the source images at x=1204+i×32. The shared deterministic PNG encoder writes 1876×32. Existing JSON frame objects remain untouched; new frames and metadata size are appended. Both explicit TPS input lists gain each source path. Original source PNGs are copied into `assets/atlas/icons/`.
4. Run `npm run scrolls:build`, then `node /workspace/ascended697-art/tooling/pc697-verify.mjs`. Verification requires all 38 original frame objects and their full RGBA area to match, all 21 appended frames to equal their sources, dimensions/uniqueness/TPS membership, and all existing scroll outputs to remain byte-identical.
5. Run `node /workspace/ascended697-art/tooling/preview-glyphs.mjs` against the final candidate PNGs in `../icons/`. Pure `extractGlyph` → `prepareGlyph` → `composeScrollCells` → `blitCells` generates 63 future scroll previews under `../preview/`; it changes no game registry or committed scroll atlas.
6. Run `node /workspace/ascended697-art/tooling/verify-art.cjs` to check the DB16 palette, binary alpha, exact dimensions and 2×2 blocks. Run typecheck, lint, format check, full tests (`--maxWorkers=4`), build. Commit the assets only after root accepts the art.

Issue #697 explicitly assigns `SPELL_ICON_NAMES` registration and scroll rebuilding to each later spell PR. No SpellType, SPELL_DEFS, mapping or live scroll additions belong to this asset batch. The acceptance criterion that the maintainer approves the sheet remains a human review gate; root review here is technical/art readiness only.
