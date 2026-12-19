// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { BIOMES, BIOME_IDS, biomeSpecies } from "./biomes";
import enemyTypes from "@config/enemies";
import { readAnchors } from "./anchorPacks";

interface MapData {
    tilesets: {
        name: string;
        firstgid: number;
        tiles?: { id: number; properties?: { name: string }[] }[];
    }[];
    layers: {
        name: string;
        data?: number[];
        objects?: { id?: number; name: string; properties?: unknown }[];
    }[];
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

    // Prop layers depth-sort their tiles against characters; a POI tile that is
    // neither solid, anchored nor flat ground would draw over feet walking on it.
    it("gives every stamped POI prop tile a depth role", () => {
        const map = readMap("forest");
        const poiSets = map.tilesets.filter((set) => set.firstgid >= 539);
        const roles = ["collides", "solidCorners", "sortBase", "ground"];
        const missing = new Set<string>();
        for (const layer of map.layers) {
            if (!BIOMES.forest.map.propLayers.includes(layer.name)) continue;
            for (const raw of layer.data ?? []) {
                // Mask Tiled's flip bits (a mirrored piece keeps its tile's roles).
                const gid = raw & 0x1fffffff;
                const set = poiSets.findLast((s) => s.firstgid <= gid);
                if (!set) continue;
                const tile = set.tiles?.find((t) => t.id === gid - set.firstgid);
                if (!tile?.properties?.some((p) => roles.includes(p.name))) {
                    missing.add(`${set.name}:${gid - set.firstgid}`);
                }
            }
        }
        expect([...missing]).toEqual([]);
    });

    // Masked edge art is opaque: once a character can stand in its open half,
    // it must draw over the tile, not behind it.
    it("marks every half-solid POI edge tile as ground", () => {
        for (const set of readMap("forest").tilesets.filter((s) => s.firstgid >= 539)) {
            for (const tile of set.tiles ?? []) {
                const names = tile.properties?.map((p) => p.name) ?? [];
                if (names.includes("solidCorners"))
                    expect(names, `${set.name}:${tile.id}`).toContain("ground");
            }
        }
    });

    // Anchor packs (#1096): every anchor names real species of its biome. New
    // POI-only species (`poiEnemies`) never spawn at random; a pool species
    // (fairies, fungants) may also lead or fill a pack.
    it.each(BIOME_IDS)("%s anchors name known species of the biome", (id) => {
        const objects = readMap(id).layers.find((layer) => layer.name === "POI")?.objects ?? [];
        const authored = objects.filter((object) => object.name === "anchor");
        const anchors = readAnchors(authored, {
            scale: 1,
            tileSize: 16,
            isSpecies: (s): s is string => s in enemyTypes,
        });
        expect(anchors).toHaveLength(authored.length);
        for (const anchor of anchors) {
            for (const species of [...anchor.species, ...(anchor.leader ? [anchor.leader] : [])]) {
                expect(biomeSpecies(BIOMES[id]) as string[]).toContain(species);
            }
        }
        for (const species of BIOMES[id].poiEnemies ?? []) {
            expect(BIOMES[id].enemies).not.toContain(species);
        }
    });
});
