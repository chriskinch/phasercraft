import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { BIOMES, BIOME_IDS } from "./biomes";

interface MapData {
    tilesets: { name: string }[];
    layers: { name: string; objects?: { name: string }[] }[];
}

const readMap = (id: string): MapData =>
    JSON.parse(readFileSync(`public/graphics/tilesets/biomes/${id}-map.tmj`, "utf8"));

describe("shipped biome maps", () => {
    // BiomeScene throws on load if a tileset in the .tmj has no image key, so
    // a POI stamping a new sheet must be matched in biomes.ts (docs/map-poi.md).
    it.each(BIOME_IDS)("%s declares every tileset its .tmj uses", (id) => {
        expect(BIOMES[id].map.tilesets.map((set) => set.name)).toEqual(
            readMap(id).tilesets.map((set) => set.name)
        );
    });

    it("stamps the forest cave's dungeon entrance onto the POI layer", () => {
        const poi = readMap("forest").layers.find((layer) => layer.name === "POI");
        expect(poi?.objects?.map((object) => object.name)).toContain("dungeon-entrance");
    });
});
