// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BIOMES, build } from "./generate-biome-maps.mjs";

// Stamping a POI with `pad: false` (docs/map-poi.md): only its footprint, and the
// other half of a tree or boulder split across its edge, may change.

type Layer = { name: string; type: string; data?: number[] };
type Map = { layers: Layer[]; width: number };
type Biome = { pois: { file: string; x: number; y: number; pad?: boolean }[] };

const RESOURCE_GID = 239;
const CAVE = "assets/maps/poi/forest-cave-entrance.tmj";
// The cave .tmj reused as a 10×10 organic POI, at the Fallen Keep's site.
const SITE = { x: 105, y: 90, w: 10, h: 10 };

const forest = BIOMES.forest as Biome;
const base = build("forest", forest) as Map;
const organic = build("forest", {
    ...forest,
    pois: [...forest.pois, { file: CAVE, x: SITE.x, y: SITE.y, pad: false }],
}) as Map;

const tiles = (map: Map, name: string) => map.layers.find((l) => l.name === name)?.data ?? [];
const inSite = (x: number, y: number) =>
    x >= SITE.x && x < SITE.x + SITE.w && y >= SITE.y && y < SITE.y + SITE.h;

describe("generate-biome-maps: pad: false POIs", () => {
    it("leaves padded POIs as committed", () => {
        const committed = readFileSync(
            resolve(__dirname, "../public/graphics/tilesets/biomes/forest-map.tmj"),
            "utf8"
        );
        expect(`${JSON.stringify(base)}\n`).toBe(committed);
    });

    it("changes nothing outside the footprint except split props", () => {
        const width = base.width;
        const outside: string[] = [];
        for (const layer of base.layers) {
            if (layer.type !== "tilelayer") continue;
            const before = tiles(base, layer.name);
            const after = tiles(organic, layer.name);
            before.forEach((gid, i) => {
                if (gid === after[i]) return;
                const x = i % width;
                const y = Math.floor(i / width);
                if (inSite(x, y)) return;
                // A prop half cleared beside the footprint: one tile out (a canopy
                // above, a base below, a boulder's other column).
                const isProp = layer.name === "structure" || layer.name === "structure props";
                const nearSite =
                    x >= SITE.x - 1 &&
                    x <= SITE.x + SITE.w &&
                    y >= SITE.y - 1 &&
                    y <= SITE.y + SITE.h;
                if (isProp && nearSite && after[i] === 0) return;
                outside.push(`${layer.name} ${x},${y}: ${gid} -> ${after[i]}`);
            });
        }
        expect(outside).toEqual([]);
    });

    it("leaves no orphan tree halves across the footprint edge", () => {
        const width = base.width;
        const structure = tiles(organic, "structure");
        const props = tiles(organic, "structure props");
        const before = tiles(base, "structure");
        const pairs: (readonly [number, number])[] = BIOMES.forest.vegetation.map(
            ([canopy = 0, trunk = 0]) => [canopy + RESOURCE_GID, trunk + RESOURCE_GID] as const
        );
        const orphans: string[] = [];
        let split = 0;
        for (let i = width; i < structure.length; i++) {
            const x = i % width;
            const y = Math.floor(i / width);
            const above = i - width;
            if (inSite(x, y) && inSite(x, y - 1)) continue;
            // Count the trees the footprint's edge cut through in the base map.
            if (pairs.some(([, trunk]) => before[i] === trunk) && inSite(x, y) !== inSite(x, y - 1))
                split++;
            const trunk = pairs.find(([, t]) => structure[i] === t);
            const canopy = pairs.find(([c]) => props[above] === c);
            if (!inSite(x, y) && trunk && props[above] !== trunk[0])
                orphans.push(`trunk ${x},${y}`);
            if (!inSite(x, y - 1) && canopy && structure[i] !== canopy[1])
                orphans.push(`canopy ${x},${y - 1}`);
        }
        expect(orphans).toEqual([]);
        // The site must actually exercise the split case.
        expect(split).toBeGreaterThan(0);
    });

    it("lays no soil or water under the footprint", () => {
        for (const name of ["terrain", "paths"]) {
            const before = tiles(base, name);
            const after = tiles(organic, name);
            // Only the POI's own painted cells may differ from the biome.
            const cave = JSON.parse(readFileSync(resolve(__dirname, "..", CAVE), "utf8")) as {
                layers: Layer[];
            };
            const painted = cave.layers.find((l) => l.name === name)?.data ?? [];
            before.forEach((gid, i) => {
                const x = i % base.width;
                const y = Math.floor(i / base.width);
                if (!inSite(x, y)) return;
                if (painted[(y - SITE.y) * SITE.w + (x - SITE.x)]) return;
                expect(after[i], `${name} ${x},${y}`).toBe(gid);
            });
        }
    });
});
