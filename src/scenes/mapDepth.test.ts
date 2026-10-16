import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { tileGroundDepth } from "@helpers/worldDepth";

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
    it("places every town foreground wall cap on the same base as the wall below", () => {
        const map = readMap("public/graphics/tilesets/town-tiled-project.tmj");
        const caps = map.layers.find((l) => l.name === "structure foreground")!;
        const structure = map.layers.find((l) => l.name === "structure")!;
        for (const [index, gid] of caps.data!.entries()) {
            if (!gid) continue;
            const rows = property(map, gid, "sortBase");
            expect(rows).toBeGreaterThan(0);
            const row = Math.floor(index / caps.width);
            const base = structure.data![index + Number(rows) * caps.width];
            // Arch overhangs can end over the opening rather than a post.
            if (base) expect(property(map, base, "sortBase") ?? 0).toBe(0);
            else expect([498, 513]).toContain(gid);
            expect(tileGroundDepth(row * 32, 32, Number(rows))).toBe((row + Number(rows) + 1) * 32);
        }
    });
    it("keeps horizontal bridge decks below feet and sorts the rails", () => {
        const map = readMap("public/graphics/tilesets/town-tiled-project.tmj");
        expect(property(map, 284, "ground")).toBe(true);
        expect(property(map, 260, "sortBase")).toBe(1);
        expect(property(map, 272, "sortBase")).toBe(0);
        expect(property(map, 296, "sortBase")).toBe(0);
    });
    it.each(["forest", "desert", "tundra"])(
        "gives every %s canopy an explicit base shared with the lower prop",
        (biome) => {
            const map = readMap(`public/graphics/tilesets/biomes/${biome}-map.tmj`);
            const tops = map.layers.find((l) => l.name === "structure props")!;
            const bases = map.layers.find((l) => l.name === "structure")!;
            for (const [index, gid] of tops.data!.entries()) {
                if (!gid) continue;
                const rows = property(map, gid, "sortBase");
                expect(rows).toBeGreaterThan(0);
                // Gate beams bridge an opening, so only resource props must have a base tile below.
                if (gid < 359)
                    expect(bases.data![index + Number(rows) * tops.width]).toBeGreaterThan(0);
            }
        }
    );
});
