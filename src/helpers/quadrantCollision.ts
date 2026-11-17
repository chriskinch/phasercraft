import { NE, NW, SE, SW, type ShoreGrid } from "./shoreCollision";

// Cliff edges (docs/map-poi.md) draw their outline part-way across a tile, so a
// whole-tile collider stops the player well short of the art. Each edge tile
// carries a `solidCorners` mask (NW=1, NE=2, SW=4, SE=8, as for shorelines) of
// the quadrants inside the outline, and BiomeScene blocks those with a hidden
// grid of half-tile cells aligned to the tiles. Unlike shorelines there is no
// offset: the cliff outlines sit near the tile midlines.

const QUADRANTS = [
    [NW, NE],
    [SW, SE],
] as const;

/**
 * Lays a `width * height` map of quadrant masks (row-major; 0/undefined for
 * none) out as a `2width * 2height` grid of blocked half-tile cells.
 */
export function quadrantGrid(
    width: number,
    height: number,
    masks: ReadonlyArray<number | undefined>
): ShoreGrid {
    const cols = width * 2;
    const rows = height * 2;
    const cells = new Array<boolean>(cols * rows).fill(false);
    for (let cy = 0; cy < rows; cy++) {
        for (let cx = 0; cx < cols; cx++) {
            const mask = masks[(cy >> 1) * width + (cx >> 1)];
            if (mask) cells[cy * cols + cx] = (mask & QUADRANTS[cy & 1]![cx & 1]!) !== 0;
        }
    }
    return { cols, rows, cells };
}
