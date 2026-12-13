import { describe, expect, it } from "vitest";
import {
    chunkGrid,
    decodeExplored,
    emptyExplored,
    encodeExplored,
    isRevealed,
    isTileRevealed,
    revealAround,
} from "./exploredMap";

describe("exploredMap", () => {
    const grid = chunkGrid(200, 200);

    it("splits a 200-tile map into 50×50 chunks", () => {
        expect(grid).toEqual({ cols: 50, rows: 50 });
        expect(emptyExplored(grid).length).toBe(313);
    });

    it("reveals the chunks around the player once, and nothing far away", () => {
        const bits = emptyExplored(grid);
        const added = revealAround(bits, grid, 100, 100, 11);
        expect(added.length).toBeGreaterThan(0);
        expect(isTileRevealed(bits, grid, 100, 100)).toBe(true);
        expect(isTileRevealed(bits, grid, 108, 100)).toBe(true);
        expect(isTileRevealed(bits, grid, 120, 100)).toBe(false);
        expect(revealAround(bits, grid, 100, 100, 11)).toEqual([]);
    });

    it("clamps at the map edge", () => {
        const bits = emptyExplored(grid);
        const added = revealAround(bits, grid, 0, 0, 11);
        expect(added.every((i) => i >= 0 && i < grid.cols * grid.rows)).toBe(true);
        expect(isTileRevealed(bits, grid, -1, 0)).toBe(false);
    });

    it("round-trips through the save encoding", () => {
        const bits = emptyExplored(grid);
        revealAround(bits, grid, 40, 160);
        const copy = decodeExplored(encodeExplored(bits), grid);
        expect([...copy]).toEqual([...bits]);
        expect(encodeExplored(bits).length).toBeLessThan(450);
    });

    it("starts unexplored on missing, corrupt or wrong-sized data", () => {
        const empty = (bits: Uint8Array) => [...bits].every((b) => b === 0);
        expect(empty(decodeExplored(undefined, grid))).toBe(true);
        expect(empty(decodeExplored("%%%", grid))).toBe(true);
        expect(empty(decodeExplored(btoa("abc"), grid))).toBe(true);
        expect(isRevealed(decodeExplored(undefined, grid), 0)).toBe(false);
    });
});
