// @vitest-environment node
import { describe, it, expect } from "vitest";
import { quadrantGrid } from "./quadrantCollision";
import { NE, NW, SE, SW } from "./shoreCollision";

describe("quadrantGrid", () => {
    it("blocks exactly the masked quadrants as half-tile cells", () => {
        // 2x1 tiles: a west wall (east half solid), then a top-right corner (SW).
        const grid = quadrantGrid(2, 1, [NE | SE, SW]);
        expect(grid).toMatchObject({ cols: 4, rows: 2 });
        const row = (y: number) => grid.cells.slice(y * 4, y * 4 + 4);
        expect(row(0)).toEqual([false, true, false, false]);
        expect(row(1)).toEqual([false, true, true, false]);
    });

    it("leaves unmasked tiles open", () => {
        expect(quadrantGrid(1, 1, [undefined]).cells).toEqual([false, false, false, false]);
        expect(quadrantGrid(1, 1, [NW | NE | SW | SE]).cells).toEqual([true, true, true, true]);
    });
});
