# World depth

Town, biome and trial characters sort at the visible model's bottom centre in
world coordinates (`sortCharacter`). This includes the model's origin, local
position, sprite scale and parent/container scale. HUD, weapon and effect bounds
are excluded. Town object sprites use the same ground-contact rule.

Orthogonal map layers containing standing props use `WorldPropDepth`. Ground
layers stay below characters. The renderer pools sprites for tiles near visible
models (including town objects), retaining the tile's atlas frame, scale, flip,
rotation, offset, tint, alpha and animation. It suppresses the original tile while
its sprite is in use and restores it when no longer needed or on shutdown.
Unchanged tile windows skip rebuilding the pool; animated frames still advance.

Map authoring rules:

- A single-tile prop defaults to the bottom of its actual artwork dimensions,
  even when that artwork spans several map cells.
- Every piece of a multi-tile prop carries an integer `sortBase`: the number of
  map rows below this piece to the prop's bottom row. A three-row prop uses
  `2`, `1`, `0` from top to bottom. All pieces then sort at the same world Y.
- Walkable surfaces embedded in prop layers, such as bridge decks, carry
  `ground: true`. Rails and walls retain their own ground anchors.
- Include new standing-prop layers in the scene's depth-layer list. Do not raise
  a whole tile layer above characters.
- After changing tiles or layer transforms at runtime, call the renderer's
  `invalidate()` so it recalculates tile extents and overlap windows.

Town uses the hand-authored layer order unchanged: terrain, terrain props,
terrain flairs and structure faces remain below actors. Only layers named
`*foreground` contribute occluding tiles. Those caps sort on the nearby footprint
in the authored `collision map`, so a character touching the south side of a wall
stays in front even when its artwork extends below the collider. The town map and
its source `.tmj` require no added tileset properties.

Biome properties come from `scripts/generate-biome-maps.mjs`; regenerate with
`npm run maps:biomes` after editing them. `mapDepth.test.ts` checks shipped wall,
bridge and canopy anchors.
