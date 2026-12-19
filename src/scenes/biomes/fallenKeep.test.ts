// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { BIOMES } from "./biomes";

// Fallen Keep (#1102, epic #1107): crumbling ruin at forest 105,90, 12x9, no pad.
const KEEP = { x: 105, y: 90, w: 12, h: 9 };
const TILE = 16;

interface Tileset {
    name: string;
    firstgid: number;
    tiles?: { id: number; properties?: { name: string; value: unknown }[] }[];
}
interface MapObject {
    name: string;
    x: number;
    y: number;
    properties?: { name: string; value: unknown }[];
}
interface MapData {
    width: number;
    tilesets: Tileset[];
    layers: { name: string; data?: number[]; objects?: MapObject[] }[];
}

const map: MapData = JSON.parse(
    readFileSync("public/graphics/tilesets/biomes/forest-map.tmj", "utf8")
);
const layer = (name: string) => map.layers.find((l) => l.name === name)!;
const inKeep = (o: MapObject) =>
    o.x >= KEEP.x * TILE &&
    o.x < (KEEP.x + KEEP.w) * TILE &&
    o.y >= KEEP.y * TILE &&
    o.y < (KEEP.y + KEEP.h) * TILE;
const prop = (o: MapObject, name: string) => o.properties?.find((p) => p.name === name)?.value;

describe("Fallen Keep POI", () => {
    const objects = layer("POI").objects!.filter(inKeep);

    it("anchors a bandit + thief pack", () => {
        const anchors = objects.filter((o) => o.name === "anchor");
        expect(anchors).toHaveLength(1);
        const [anchor] = anchors as [MapObject];
        expect(String(prop(anchor, "species")).split(",")).toEqual(["bandit", "thief"]);
        expect(prop(anchor, "count")).toBeGreaterThanOrEqual(3);
    });

    it("has a bonus chest spot", () => {
        expect(objects.filter((o) => o.name === "chest-spot")).toHaveLength(1);
    });

    it("lists bandits in the forest bestiary but never spawns them at random", () => {
        expect(BIOMES.forest.poiEnemies).toContain("bandit");
        expect(BIOMES.forest.enemies).not.toContain("bandit");
    });

    // The ruin's stone pieces live on the biome's own walls sheet, whose roles
    // the generator writes: every one stamped on a prop layer must have one.
    it("gives every ruin tile on a prop layer a depth role", () => {
        const walls = map.tilesets.find((s) => s.name === "forest_ [fencesAndWalls]")!;
        const next = Math.min(
            ...map.tilesets.filter((s) => s.firstgid > walls.firstgid).map((s) => s.firstgid)
        );
        const missing: number[] = [];
        let stamped = 0;
        for (const name of BIOMES.forest.map.propLayers) {
            const data = layer(name).data!;
            for (let y = KEEP.y; y < KEEP.y + KEEP.h; y++) {
                for (let x = KEEP.x; x < KEEP.x + KEEP.w; x++) {
                    const gid = (data[y * map.width + x] ?? 0) & 0x1fffffff;
                    if (gid < walls.firstgid || gid >= next) continue;
                    stamped++;
                    const id = gid - walls.firstgid;
                    const tile = walls.tiles?.find((t) => t.id === id);
                    if (!tile?.properties?.some((p) => ["collides", "sortBase"].includes(p.name)))
                        missing.push(id);
                }
            }
        }
        expect(stamped).toBeGreaterThan(10);
        expect(missing).toEqual([]);
    });
});
