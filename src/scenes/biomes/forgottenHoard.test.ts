// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { readChests } from "@/lib/chestLoot";

interface MapObject {
    name: string;
    x: number;
    y: number;
    properties?: { name: string; value: unknown }[];
}

const forest = JSON.parse(
    readFileSync("public/graphics/tilesets/biomes/forest-map.tmj", "utf8")
) as { layers: { name: string; objects?: MapObject[] }[] };
const poi = forest.layers.find((layer) => layer.name === "POI")?.objects ?? [];

// Forgotten Hoard (#1106): stamped at forest tile 120,130 with pad: false.
const inHoard = (o: MapObject) =>
    o.x >= 120 * 16 && o.x < 131 * 16 && o.y >= 130 * 16 && o.y < 139 * 16;

describe("Forgotten Hoard POI", () => {
    const objects = poi.filter(inHoard);

    it("places one large chest every run, wedged in at the hoard's centre", () => {
        const chests = readChests(objects, 1, () => 1).filter((c) => c.size === "large");
        expect(chests).toHaveLength(1);
        expect(chests[0]).toMatchObject({ x: 125 * 16, y: 134 * 16 });
    });

    it("has a bonus chest spot and no ambush anchor", () => {
        // Every POI also carries its `landmark` footprint (quest board #1165).
        expect(objects.map((o) => o.name).sort()).toEqual(["chest", "chest-spot", "landmark"]);
    });
});
