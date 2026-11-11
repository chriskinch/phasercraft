# POI editor & generator

A local tool for making map POIs: generate one from annotated tilesets, edit it tile by
tile, author tile animations and watch a live preview. It replaces Tiled for POI work
but keeps Tiled's file formats, so the stamping pipeline in
[map-poi.md](map-poi.md) is unchanged. Tracking issue: #871.

Reference POI and test fixture: `assets/maps/poi/forest-cave-entrance.tmj` (10×10).

## Decisions (2026-11-11)

| Topic        | Decision                                                                                                                                                                                 |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Form         | Local Vite app in `tools/poi-editor/`: own `package.json`, React + Canvas 2D, no Phaser. `npm run poi` starts it. A dev-server middleware reads and writes repo files.                   |
| Coupling     | Generic core + swappable **project profile**. Phasercraft's layer names, tile properties and validation live in the profile. The tool may move to its own repo later.                    |
| Format       | Tiled-native `.tmj`/`.tsj`. Files still open in Tiled; `generate-biome-maps.mjs` consumes them unchanged.                                                                                |
| Generation   | Seeded recipes that compose **prefabs**. Deterministic. No AI, no example-learning.                                                                                                      |
| Recipes      | Built-in archetypes as JSON, driven by sliders (size, seed, symmetry, density, tag filters). First archetype: `entrance`, modelled on the forest cave. No visual recipe editor.          |
| Tile meaning | Auto-detect prefabs from the sheet's pixels, then confirm/rename/tag by hand. Stretchable sets (cliffs) are manual.                                                                      |
| First art    | Annotate every biome pack: cave, forest, desert, tundra, swamp, taiga.                                                                                                                   |
| Editing      | Paint, erase, pick, fill, select, undo/redo, single-tile swap, prefab-aware swap, tile property editor, object layers.                                                                   |
| Animation    | Frame timeline + preview, strip auto-fill, multi-tile block animation, sprite-strip PNG import. Output is Tiled's tile `animation` on the `.tsj`.                                        |
| Preview      | Live, animated, in biome context (soil pad, grass edge, trail). Not playable.                                                                                                            |
| Pad logic    | Export the pad/trail/path-autotile helpers from `scripts/generate-biome-maps.mjs` (no behaviour change; regenerated maps byte-identical). The Phasercraft profile imports them.          |
| Build order  | Editor first, then properties + animation, prefabs, generator, objects + context preview.                                                                                                |
| Out of scope | Placement in the `pois` table, running `maps:biomes`, runtime wiring (`biomes.ts`, `LoadScene`): stay manual per [map-poi.md](map-poi.md). Also: playable walk-test, AI prompt layer.    |
| Not the game | The tool is desktop-only and never ships in the game build. The mobile-landscape and Visual evidence rules apply to game changes only; tool PRs attach a desktop screenshot of the tool. |

## Architecture

```
tools/poi-editor/
  src/core/      pure TS, no DOM: Tiled IO, map model, commands/undo, prefabs,
                 detection, generator, animation, validation
  src/profile/   Profile interface + phasercraft.ts
  src/server/    Vite plugin: file API (list/read/write under the profile's roots)
  src/ui/        React panels + canvases
  recipes/       archetype JSON
```

- `core` has no React, DOM or Phasercraft imports and carries the tests. Everything
  project-specific goes through `Profile`.
- npm workspace (`"workspaces": ["tools/*"]`): one `npm ci`; the root `typecheck`,
  `lint`, `test` and `format:check` cover the tool, so CI gates it. It is not part of
  `vite build` or the Vercel output.
- The file API only touches paths under the profile's roots and never deletes.

### Profile

| Member               | Phasercraft value                                                                                                                  |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `roots`              | POIs `assets/maps/poi/`, tilesets `public/graphics/tilesets/`, prefabs `assets/maps/prefabs/`, source art `assets/source/`         |
| `tileLayers`         | `terrain`, `terrain props`, `paths`, `structure`, `structure props`                                                                |
| `objectLayers`       | `POI`, `spawn`, `collision map`                                                                                                    |
| `tileProperties`     | `collides` (bool), `sortBase` (int), `solidCorners` (NW=1 NE=2 SW=4 SE=8 mask), `ground` (bool), each with an overlay              |
| `validate`           | The rules in [map-poi.md](map-poi.md) and `biomeMaps.test.ts`: depth role on prop layers, known layer names, no blank painted tile |
| `drawOrder`          | Ground layers, then row-sorted structure/props honouring `sortBase` and `ground`                                                   |
| `context(map,biome)` | Surrounding grass, pad and trail from the exported generator helpers                                                               |
| `readOnlyTileset`    | Biome sheets (`<biome>_`, `<biome>Path_`): their properties are written by the generator, so the tool shows but never edits them   |

### Files

| Data                                  | Where                                             | Notes                                                                                |
| ------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------ |
| POI                                   | `assets/maps/poi/<biome>-<name>.tmj`              | As today. Save is byte-stable: loading and saving an untouched file changes nothing. |
| Recipe, seed, params used to generate | Map-level custom `properties` in the `.tmj`       | Tiled preserves them; the generator ignores them. Lets a POI be re-rolled later.     |
| Tile properties, animations           | The sheet's `.tsj`                                | As today.                                                                            |
| Prefabs                               | `assets/maps/prefabs/<tileset name>.prefabs.json` | Sidecar, not served. Tiled drops unknown `.tsj` keys, so prefabs can't live there.   |
| Recipes                               | `tools/poi-editor/recipes/<archetype>.json`       | Generic: they name tags, never tile ids.                                             |

## Prefabs

A prefab is a named, tagged group of tiles that belong together.

| Kind      | Example                 | Shape                                                                                                                |
| --------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `fixed`   | Brazier, big rock, arch | Cells `{dx, dy, layer, tile}`; base on `structure`, upper piece on `structure props`.                                |
| `stretch` | Cliff ridge             | Per row: left cap, repeatable middle, right cap. Named insert slots let a `fixed` prefab (the arch) replace columns. |
| `decal`   | Skulls, soil variants   | Single flat tiles for a ground layer.                                                                                |

- **Auto-detect:** tiles whose non-transparent pixels touch across a tile edge join one
  group; each group is proposed as a `fixed` prefab. The layer split is guessed from tile
  properties (`collides` → `structure`, `sortBase` → `structure props`, `ground` →
  decal). Groups already placed in existing `.tmj` files seed the first proposals.
- **Confirm:** rename, tag (`rock`, `light`, `mushroom`, `backdrop`, biome…), fix the
  footprint, merge or split. `stretch` sets are defined by hand.
- **Instances are not stored.** The editor finds prefabs in a map by matching tiles
  against the library, so prefab-aware swap also works on hand-made maps.

## Generator

`generate(recipe, params, library, seed)` → tile layers + objects. Pure and seeded: the
same inputs always give the same POI.

A recipe lists zones (relative rectangles: backdrop, focal, apron, flanks, field, clear
lane) and slots (zone, tags, count, mirror or not, required or optional). Passes:

1. Backdrop (`stretch` prefab across the top).
2. Focal anchor (arch, shrine, tent) and its ground apron.
3. Flanking slots, mirrored when symmetry is on.
4. Scatter in clusters with minimum spacing; the clear lane stays empty.
5. Ground decals.
6. Objects (e.g. the `dungeon-entrance` zone at the focal prefab's door).
7. Validate with the profile, plus reachability: a walkable route from the south edge to
   every zone. Failing candidates are discarded.

UI: archetype, size, seed, sliders; a gallery of candidate seeds; lock tiles or prefabs
and re-roll the rest. An accepted candidate is an ordinary map, edited like any other.

Archetypes: `entrance` first, then `shrine`, `camp`, `ruin`, `grove`.

## Editor

- **Layers:** the profile's tile and object layers, with visibility, lock and opacity.
- **Tools:** brush (tile, multi-tile stamp, prefab), eraser, picker, rectangle fill,
  select/move, resize map, undo/redo.
- **Swap:** click a tile → pick a replacement from its tileset or tag group. Click a
  prefab → swap the whole thing for another with the same tag and footprint.
- **Tileset panel:** sheet view, property overlays, quadrant toggles for
  `solidCorners`, animated-tile badges. Import a sheet from source art (copies the PNG,
  creates the `.tsj`).
- **Objects:** rectangles and points, snapped to the grid, with name and custom
  properties.
- **Validation panel:** the profile's rules, live. Painting a fully transparent tile is
  blocked (the "erase, don't paint blanks" gotcha).

## Animation

- **Timeline:** click frames on the sheet, reorder, set per-frame or uniform duration,
  looping preview.
- **Strip auto-fill:** first frame + count + stride (columns/rows between frames).
- **Block animation:** select a multi-tile block and a frame offset; every tile gets a
  synced animation.
- **Strip import:** slice a separate strip PNG and append its frames as new rows at the
  bottom of a sheet (existing tile ids never move), or make a new sheet. Biome sheets
  are never appended to.

## Milestones

One PR per item unless noted. Each links #871.

| #   | Milestone               | Contents                                                                                                                                                   | Gate                                                                                   |
| --- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| M0  | Plan                    | This doc + ROADMAP phase.                                                                                                                                  | Maintainer approves.                                                                   |
| M1a | Scaffold + viewer       | Workspace, file API, Tiled IO, profile, layer rendering, animated preview pane.                                                                            | Forest cave round-trips byte-identically; renders like the game.                       |
| M1b | Tile editing            | Tools, layers panel, single-tile swap, undo/redo, new/resize POI, validation panel.                                                                        | Forest cave can be rebuilt from blank in the tool; output passes `biomeMaps.test.ts`.  |
| M2a | Tile properties         | Property editor + overlays, `.tsj` write, sheet import.                                                                                                    | Existing cave `.tsj` files round-trip byte-identically.                                |
| M2b | Animation               | Timeline, auto-fill, block animation, strip import.                                                                                                        | Brazier animation rebuilt in the tool equals the committed one.                        |
| M3a | Prefabs                 | Model, sidecar IO, auto-detect, confirm UI, `stretch` sets, prefab brush, prefab swap.                                                                     | Every prefab in the forest cave is detected or definable.                              |
| M3b | Annotation              | Sidecars per pack, one data-only PR each: cave, forest, desert, tundra, swamp, taiga. Agent commits auto-detected proposals; maintainer fixes them in-app. | —                                                                                      |
| M4a | Generator               | Core, `entrance` archetype, gallery, lock + re-roll.                                                                                                       | Every candidate passes validation; maintainer judges variants on par with forest cave. |
| M4b | Archetypes              | `shrine`, `camp`, `ruin`, `grove`.                                                                                                                         | As M4a.                                                                                |
| M5a | Object layers           | Draw/edit zones, points, properties.                                                                                                                       | `dungeon-entrance` zone round-trips.                                                   |
| M5b | Generator helper export | Refactor only: export pad/trail/autotile helpers from `generate-biome-maps.mjs`.                                                                           | `npm run maps:biomes` output byte-identical for all biomes.                            |
| M5c | Biome-context preview   | Profile `context`, biome selector.                                                                                                                         | Preview of the forest cave matches the stamped map around 278,276.                     |

## Later

- Placement + regenerate from the app; automate the runtime wiring step.
- Playable walk-test (real Phaser scene).
- AI prompt layer driving the generator; visual recipe editor.
- Extract to its own repo: `core`, `ui`, `server` move as-is; `profile/phasercraft.ts`
  and the prefab sidecars stay here.
