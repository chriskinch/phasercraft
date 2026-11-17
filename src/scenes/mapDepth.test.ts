// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { foregroundDepth } from "@helpers/foregroundDepth";

interface MapData {
    layers: { name: string; type: string; width: number; data?: number[] }[];
    tilesets: {
        firstgid: number;
        tilecount?: number;
        tiles?: { id: number; properties?: { name: string; value: number | boolean }[] }[];
    }[];
}
function readMap(path: string): MapData {
    return JSON.parse(readFileSync(path, "utf8"));
}
function property(map: MapData, gid: number, name: string) {
    const tileset = map.tilesets.findLast((set) => set.firstgid <= gid)!;
    return tileset.tiles
        ?.find((tile) => tile.id === gid - tileset.firstgid)
        ?.properties?.find((p) => p.name === name)?.value;
}

describe("shipped map depth anchors", () => {
    it("uses the authored foreground caps without promoting terrain or structure faces", () => {
        const map = readMap("public/graphics/tilesets/town-tiled-project.tmj");
        expect(map.layers.filter((l) => l.type === "tilelayer").map((l) => l.name)).toEqual([
            "terrain",
            "terrain props",
            "terrain flairs",
            "structure",
            "structure foreground",
        ]);
        const foreground = map.layers.find((l) => l.name === "structure foreground")!;
        const structure = map.layers.find((l) => l.name === "structure")!;
        for (const [index, gid] of foreground.data!.entries()) {
            if (gid) expect(structure.data![index]).toBe(gid);
        }
        // Baseline now comes from the author's collision layer, not tileset edits.
        expect(property(map, 459, "sortBase")).toBeUndefined();
    });
    it("sorts the reported wall at its authored collision footprint, before south-contact feet", () => {
        const map = JSON.parse(
            readFileSync("public/graphics/tilesets/town-tiled-project.tmj", "utf8")
        ) as {
            layers: {
                name: string;
                objects?: { x: number; y: number; width: number; height: number }[];
            }[];
        };
        const footprints = map.layers
            .find((l) => l.name === "collision map")!
            .objects!.map((o) => ({
                left: o.x,
                top: o.y,
                right: o.x + o.width,
                bottom: o.y + o.height,
            }));
        const depth =
            foregroundDepth({ left: 336, top: 400, right: 352, bottom: 416 }, footprints)! * 2;
        // All three top pieces of the adjacent arch share that footprint,
        // including its overhang just west of the supporting collision shape.
        for (const col of [19, 20, 21]) {
            expect(
                foregroundDepth(
                    { left: col * 16, top: 384, right: (col + 1) * 16, bottom: 400 },
                    footprints
                )! * 2
            ).toBe(855);
        }
        expect(depth).toBe(855);
        expect(855 + 8).toBeGreaterThan(depth);
        expect(832).toBeLessThan(depth);
    });
    it.each(["forest", "desert", "tundra"])(
        "gives every %s canopy an explicit base shared with the lower prop",
        (biome) => {
            const map = readMap(`public/graphics/tilesets/biomes/${biome}-map.tmj`);
            const tops = map.layers.find((l) => l.name === "structure props")!;
            const bases = map.layers.find((l) => l.name === "structure")!;
            for (const [index, gid] of tops.data!.entries()) {
                // POI sheets (appended from 539) are checked in biomeMaps.test.ts.
                if (!gid || gid >= 539) continue;
                const rows = property(map, gid, "sortBase");
                expect(rows).toBeGreaterThan(0);
                // Gate beams bridge an opening, so only resource props must have a base tile below.
                if (gid < 359)
                    expect(bases.data![index + Number(rows) * tops.width]).toBeGreaterThan(0);
            }
        }
    );
});
