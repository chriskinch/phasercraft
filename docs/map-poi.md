# Map POIs — hand-authored areas in generated biomes

Biome maps are generated (`scripts/generate-biome-maps.mjs`, `npm run maps:biomes`), so
hand edits to `public/graphics/tilesets/biomes/*-map.tmj` are overwritten. Points of
interest (POIs: cave entrances, shrines, camps…) are authored as small standalone
`.tmj` files and **stamped** into the generated map. This is the pattern for every POI.

First POI: the forest cave entrance, the way into the forest's first dungeon and its
boss (`assets/maps/poi/forest-cave-entrance.tmj`).

## Decisions (2026-10-17)

| Topic       | Decision                                                                                                                                                                                                                                         |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Integration | Generator stamps the POI `.tmj` into the biome map. Edit the POI in Tiled → `npm run maps:biomes`. No runtime pasting.                                                                                                                           |
| Isolation   | Stamping is a post-pass with its own rng (`seed ^ 0x9015`): adding/editing a POI changes only its pad, trail and tiles. The rest of the biome stays byte-identical.                                                                              |
| Pad         | Soil clearing `POI_MARGIN` (2) tiles wider than the POI on every side (10×10 → 14×14), corners rounded (`POI_PAD_RADIUS` 2). Soil is the biome's path tile, so the grass edge is the path autotile. Water dried 2 corners beyond. Props cleared. |
| Trail       | Every POI gets a trail from its pad's south edge, pulled toward the map centre, stopping where it joins an existing path.                                                                                                                        |
| Size        | Any size; the forest cave is 10×10.                                                                                                                                                                                                              |
| Placement   | Explicit top-left tile `x, y` in the biome's `pois` table. Forest cave at 178,176: the far corner from `player-start`, where distance scaling makes mobs toughest.                                                                               |
| Spawns      | No change: the pad is ordinary walkable land.                                                                                                                                                                                                    |
| Behaviour   | POI zones are authored now and wired when their feature lands. `dungeon-entrance` is inert; the arch mouth collides.                                                                                                                             |
| Boss        | The dungeon boss is separate from the exploration miniboss (Phase 15). It lives only in the dungeon; killing it fires the dormant area-cleared hook.                                                                                             |
| Scope       | One POI per PR. Desert/tundra POIs come later, following this doc.                                                                                                                                                                               |

## Organic POIs (`pad: false`, 2026-12-13)

Forest POIs (standing stones, ruins, fairy ring…) sit on the biome's own ground, with no
cleared pad or trail (epic #1107). Mark one with `pad: false` in the biome's `pois`
table:

```js
pois: [{ file: "assets/maps/poi/forest-standing-stones.tmj", x: 140, y: 55, pad: false }];
```

- **No pad, no trail, no water changes.** Grass, paths and water stay as generated;
  only cells the POI paints overwrite them. Place it on dry land.
- **Props cleared under the footprint only**, plus the other half of any tree or
  boulder split across its edge, so no half trees. Ground decoration under the footprint
  goes too.
- **Isolation holds:** nothing outside the footprint (and those split props) changes, and
  padded POIs' pads and trails stay byte-identical (`scripts/generateBiomeMaps.test.ts`).
- Author on grass: paint the base with the biome's ground or leave it empty; skip the soil
  fill from step 2 of the checklist. Ground decals go on `terrain props` (on `structure`
  where a path crosses, see Gotchas).

## Anatomy of a POI `.tmj`

`assets/maps/poi/<biome>-<name>.tmj`. Not served; the generator reads it.

- **Tile layers** use the biome layer names: `terrain`, `terrain props`, `paths`,
  `structure`, `structure props`. Each non-empty cell overwrites the biome tile at that
  spot. Empty cells leave the biome (pad soil) showing. Unknown layer names fail the
  generator.
- **Object layers** use biome object-layer names (`POI`, `spawn`, `collision map`).
  Objects are copied with their position offset and a fresh id. Name POI zones in
  kebab-case (`dungeon-entrance`) and put extra data in custom properties
  (`dungeon: "forest-cave"`).
- **Tilesets.** Biome sheets (e.g. `forestPath_`) can be embedded but must keep the
  biome's tileset name; they map onto the biome's own sheet. New sheets are **external
  `.tsj`** files next to their image in `public/graphics/tilesets/<pack>/`. They carry the
  tile properties, so every POI using a sheet shares one definition. The generator
  embeds them (Phaser can't read external tilesets), appending each new sheet once with
  a fresh firstgid.

### Chests (`POI` layer)

- `chest`: a chest placed every run. Custom prop `size`: `small` (default) or `large`.
  The object's top-left is the top-left of the chest's **base** row; the lid draws one
  tile above. Small is 1 tile wide, large 2. Art: the biome's `[resources]` sheet
  (small 61/73 → open 62/74; large 63–64/75–76 → open 65–66/77–78).
- `chest-spot`: a bonus small chest, rolled per run. Custom prop `chance` (float,
  default `0.25`).
- In game: the base row blocks the player and enemies (hidden solid tiles, not a body:
  Arcade never separates two immovable bodies, and the player's is immovable); standing
  within a tile shows the **Open** button;
  opening is once per run (opened chests stay open until the area is left). Loot spills
  through the kill drop pipeline (`src/entities/Loot/dropLoot.ts`), rolled as a random
  creature of the biome at the chest's distance difficulty: small = that creature's
  table ×5 with coins worth ×3 plus one guaranteed scroll, passive, schematic or special;
  large = its miniboss's ×2 (two of each one-off, 2% Soul Prism). Tuned by `CHEST_LOOT` in
  `src/lib/chestLoot.ts`.

### Anchor packs (#1096)

An `anchor` object (point or rectangle) on the POI's `POI` layer spawns a fixed pack
around its centre just before the POI could come into view (player within the spawn
director's off-screen radius + `radius`), so the player never sees it spawn. Members
despawn when left behind like any regular but never count towards the live cap; a
despawned member respawns on the next approach. Killed members stay dead for the run
(area entry). Custom properties:

| Property        | Type   | Effect                                                                                   |
| --------------- | ------ | ---------------------------------------------------------------------------------------- |
| `species`       | string | Comma-separated ids; members cycle through them (`count` 4 of `a,b`: a b a b).           |
| `count`         | int    | Pack size, 1 or more.                                                                    |
| `radius`        | float  | How far the POI reaches from the anchor, in tiles; the pack keeps within it. Default 10. |
| `minibossBoost` | float  | 0-1 chance the first member comes on as a miniboss. Default 0.                           |
| `leader`        | string | Optional extra member (e.g. `fairy-queen`).                                              |
| `leaderChance`  | float  | 0-1 chance per run the leader joins. Default 0.                                          |

Anchor species must belong to the biome (`biomeSpecies`). New POI-only species go in
`poiEnemies`, never the `enemies` pool; a pool species (fairies, fungants) may still fill
or lead a pack (`biomeMaps.test.ts`).
The scene emits `anchor:cleared` with the anchor once its last member dies.

### Tile properties (on the `.tsj`)

| Property          | Effect                                                                                                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `collides: true`  | Blocks the player, on `terrain`/`structure` only. Arcade collides against the **whole** tile.                                                                                                                 |
| `sortBase: N`     | The tile sorts N map rows lower, at its prop's bottom row (see `docs/world-depth.md`). It is fixed per tile id, so use it only for pieces that always sit N rows above their base (mushroom caps, rock tops). |
| `solidCorners: N` | Edge tiles whose outline crosses the cell (cliff walls): blocks only the masked half-tile quadrants (NW=1, NE=2, SW=4, SE=8) on a hidden layer, like shorelines. Use instead of `collides`.                   |
| `ground: true`    | Flat walkable art on a prop layer; never drawn over characters.                                                                                                                                               |
| `animation`       | Tiled tile animation. Runs on the tile layer and on depth-sorted overlays.                                                                                                                                    |

## Gotchas

- **Erase, don't paint blanks.** Transparent cells of a sheet painted over a tile still
  stamp a tile with no depth role (the test fails). Use Tiled's eraser.
- New cliff edge pieces need a `solidCorners` mask in `cave_ [cliff].tsj`: mark the
  quadrants the outline and the solid side cover. Give them `ground: true` too: the
  art is opaque, so once a character can step into the open half it must draw over it. Lip and face fill tiles keep `collides`.

- **`terrain props` draws _under_ `paths`.** On a soil pad, ground decals (skulls)
  must go on `structure` without `collides`.
- Every tile on a prop layer (`structure`, `structure props`) needs a depth role:
  `collides`, `sortBase` or `ground: true`. Flat walkable art there (stone apron, skulls)
  without `ground` sorts as a standing prop and draws over feet. `biomeMaps.test.ts`
  enforces this.
- **Small mushrooms are walk-over ground** (Chris, 2026-12-18): never `collides`, and
  always drawn behind characters. `caveObjects_` 17–20, 28–31, 41–42, 52–53 carry
  `ground: true`; on other sheets put them on `terrain props` or give them `ground`.
  Large mushrooms (cap + stalk) stay standing props.
- Standing props: put the base on `structure` (with `collides`) and the upper piece on
  `structure props` with `sortBase`.
- The fantasy cave arch is 3 wide, so it can't be exactly centred in an even-width POI.
  The forest cave's arch sits half a tile right of centre (cols 4–6).
- Cliff pieces (`cave_ [cliff]`) line up row for row with the arch block: plateau
  top-edge row (47–49), side row (93–95), lip (323–325), face (369–371), face bottom
  (415–417). The arch (338–340 / 384–386 / 430–432) replaces three columns of the
  lip/face/bottom rows.
- `caveStructures_ [fountainPortalBridge]` bridge pieces with rails carry water pixels.
  The rail-less deck (321 over 339) makes a clean stone apron.

## Adding a POI: checklist

1. **Art.** Pick sheets from `assets/source/`. Copy the needed PNGs to
   `public/graphics/tilesets/<pack>/` and write a `.tsj` per sheet with
   `collides`/`sortBase`/`animation`. Reuse existing `.tsj` files where they exist.
2. **Author** `assets/maps/poi/<biome>-<name>.tmj` in Tiled, using the layer and
   object-layer names above. Paint the base with the biome's soil (`<biome>Path_` 28) so
   it previews as it will look in game.
3. **Place.** Add `{ file, x, y }` to the biome's `pois` in
   `scripts/generate-biome-maps.mjs` (`pad: false` for an organic POI). Keep the pad
   (POI + 2; just the POI with `pad: false`) at least 8 tiles from the map edge and clear
   of the entrance block.
4. **Runtime.** Add each new tileset `{ name, image }` to the biome's `biomeMap(…)`
   call in `src/scenes/biomes/biomes.ts`, and load the image under that key in
   `LoadScene.loadBiomeTilesets`. `biomeMaps.test.ts` fails if the `.tmj` and
   `biomes.ts` disagree.
5. **Generate:** `npm run maps:biomes <biome>`. Diff the `.tmj`: changes must stay
   inside the pad and trail (the footprint with `pad: false`).
6. **Verify** in game on mobile landscape (God mode → Start location **Cave** drops you at
   the forest cave's `dungeon-entrance`; `findPoiStart` works for any POI zone name): collision, depth sorting behind/in front of
   props, animation. Describe the visual change in the PR (PR template Visual evidence section); screenshots optional.

## Forest cave entrance (reference)

10×10 at forest tile 178,176. Plateau ridge across rows 0–4 with the stone arch at
cols 4–6, rows 2–4. Stone apron rows 5–6. Lit braziers (`caveObjects_` 112, animated
112–115) at cols 3 and 7. Brown and orange mushrooms (23/12, 24/13). Big rock (35–36 /
46–47), small rocks (48, 49). Skulls on `skulls_`, made by padding the 6×6
`_0087_skull.png` into four 16px variants. The `dungeon-entrance` zone covers 3×1
tiles on the apron's top row.

## Later

- **Dungeon interior:** its own map/scene, entered from `dungeon-entrance`. Plan it
  separately.
- Wire `dungeon-entrance` (walk-in transition, as `town-exit` does), then make the
  mouth walkable.
- Boss in the dungeon; its death fires the area-cleared hook.
- POIs for desert and tundra: palette-matched art per biome.
