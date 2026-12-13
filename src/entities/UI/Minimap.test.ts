import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Tilemaps } from "phaser";
import store from "@store";
import { setExplored } from "@store/gameReducer";
import { chunkGrid, decodeExplored, emptyExplored, isTileRevealed } from "@/lib/exploredMap";
import Minimap, { readPois } from "./Minimap";

// Minimap is tested at the entity seam: a constructor-free instance with the
// fields the constructor would set, and fake texture/graphics/timer objects.

const COLS = 40;
const ROWS = 40;

function fakeGraphics() {
    const g: Record<string, ReturnType<typeof vi.fn>> = {};
    for (const name of [
        "clear",
        "lineStyle",
        "fillStyle",
        "strokeRect",
        "fillCircle",
        "strokeCircle",
        "fillTriangle",
        "strokeTriangle",
    ]) {
        g[name] = vi.fn(() => g);
    }
    return g;
}

function makeMinimap(pois: { x: number; y: number; town: boolean }[] = []) {
    const minimap = Object.create(Minimap.prototype) as Minimap;
    const grid = chunkGrid(COLS, ROWS);
    const markers = fakeGraphics();
    const canvas = { putData: vi.fn(), refresh: vi.fn() };
    const timer = { remove: vi.fn() };
    const textures = { exists: vi.fn(() => true), remove: vi.fn() };
    Object.assign(minimap, {
        biome: "forest",
        cols: COLS,
        rows: ROWS,
        tile_px: 32,
        px: 2,
        grid,
        bits: emptyExplored(grid),
        terrain: new Uint32Array(COLS * ROWS).fill(0x336633),
        texture_key: "minimap-forest",
        canvas,
        image_data: { data: new Uint8ClampedArray(COLS * ROWS * 4) },
        markers,
        pois,
        dirty: false,
        flush_timer: timer,
        heading: 0,
        last_tile: "",
        cleaned: false,
        scene: { textures },
        destroy: vi.fn(),
    });
    return { minimap, markers, canvas, timer, textures };
}

const view = (x: number, y: number) => ({
    x,
    y,
    velocity: { x: 0, y: 0 },
    view: { x: x - 400, y: y - 200, width: 800, height: 400 },
});

describe("Minimap", () => {
    beforeEach(() => {
        vi.restoreAllMocks();
    });

    it("reveals around the player, repaints and marks the save dirty", () => {
        const { minimap, canvas } = makeMinimap();
        minimap.update(view(20 * 32, 20 * 32));
        const bits = (minimap as unknown as { bits: Uint8Array }).bits;
        expect(isTileRevealed(bits, chunkGrid(COLS, ROWS), 20, 20)).toBe(true);
        expect(isTileRevealed(bits, chunkGrid(COLS, ROWS), 0, 0)).toBe(false);
        expect(canvas.putData).toHaveBeenCalledTimes(1);
        expect(canvas.refresh).toHaveBeenCalledTimes(1);

        // Same tile again: nothing new to paint.
        minimap.update(view(20 * 32 + 4, 20 * 32));
        expect(canvas.putData).toHaveBeenCalledTimes(1);
    });

    it("always shows the town entrance; other POIs only once revealed", () => {
        const pois = [
            { x: 2, y: 1, town: true },
            { x: 35, y: 35, town: false },
        ];
        const { minimap, markers } = makeMinimap(pois);
        minimap.update(view(2 * 32, 4 * 32));
        expect(markers.fillCircle).toHaveBeenCalledTimes(1);

        markers.fillCircle!.mockClear();
        minimap.update(view(35 * 32, 35 * 32));
        expect(markers.fillCircle).toHaveBeenCalledTimes(2);
    });

    it("flushes reveals to the store only when something changed", () => {
        const dispatch = vi.spyOn(store, "dispatch");
        const { minimap } = makeMinimap();
        minimap.flush();
        expect(dispatch).not.toHaveBeenCalled();

        minimap.update(view(100, 100));
        minimap.flush();
        expect(dispatch).toHaveBeenCalledTimes(1);
        const action = dispatch.mock.calls[0]![0] as ReturnType<typeof setExplored>;
        expect(action.type).toBe(setExplored.type);
        const saved = decodeExplored(action.payload.data, chunkGrid(COLS, ROWS));
        expect(isTileRevealed(saved, chunkGrid(COLS, ROWS), 3, 3)).toBe(true);

        minimap.flush();
        expect(dispatch).toHaveBeenCalledTimes(1);
    });

    it("cleanup saves, releases the timer and texture, and is idempotent", () => {
        const dispatch = vi.spyOn(store, "dispatch");
        const { minimap, timer, textures } = makeMinimap();
        minimap.update(view(100, 100));

        minimap.cleanup();
        minimap.cleanup();

        expect(dispatch).toHaveBeenCalledTimes(1);
        expect(timer.remove).toHaveBeenCalledTimes(1);
        expect(textures.remove).toHaveBeenCalledTimes(1);
        expect(textures.remove).toHaveBeenCalledWith("minimap-forest");
        // Updates after cleanup are ignored.
        expect(() => minimap.update(view(500, 500))).not.toThrow();
    });
});

describe("readPois", () => {
    it("centres each zone in tiles and flags the town entrance", () => {
        const map = {
            tileWidth: 16,
            tileHeight: 16,
            getObjectLayer: () => ({
                objects: [
                    { name: "town-exit", x: 128, y: 0, width: 80, height: 48 },
                    { name: "dungeon-entrance", x: 2912, y: 2896, width: 48, height: 16 },
                ],
            }),
        } as unknown as Tilemaps.Tilemap;
        expect(readPois(map)).toEqual([
            { x: 10.5, y: 1.5, town: true },
            { x: 183.5, y: 181.5, town: false },
        ]);
    });

    it("is empty without a POI layer", () => {
        const map = { getObjectLayer: () => null } as unknown as Tilemaps.Tilemap;
        expect(readPois(map)).toEqual([]);
    });
});
