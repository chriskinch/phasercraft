// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
    applyDifficulty,
    difficultyAt,
    difficultyLevel,
    difficultyMultiplier,
    distanceFraction,
    maxSpawnableDistance,
    REFERENCE_SPECIES_POWER,
    speciesLevelFactor,
    speciesPower,
} from "./difficulty";
import enemies from "@config/enemies.json";
import { BIOMES } from "@/scenes/biomes/biomes";
import type { WalkabilityGrid } from "./walkability";

// A 4x3 grid of 10 px tiles; `open` lists the spawnable tiles as [x, y].
function grid(open: [number, number][]): WalkabilityGrid {
    const spawnable = new Uint8Array(12);
    open.forEach(([x, y]) => (spawnable[y * 4 + x] = 1));
    return { width: 4, height: 3, tileWidth: 10, tileHeight: 10, spawnable };
}

describe("maxSpawnableDistance", () => {
    it("measures to the centre of the furthest spawnable tile", () => {
        const start = { x: 5, y: 5 };
        // Tile (3, 2)'s centre is (35, 25): 30 across, 20 down.
        expect(
            maxSpawnableDistance(
                grid([
                    [0, 0],
                    [1, 0],
                    [3, 2],
                ]),
                start
            )
        ).toBeCloseTo(Math.hypot(30, 20));
    });

    it("ignores tiles that are not spawnable", () => {
        expect(maxSpawnableDistance(grid([[1, 0]]), { x: 5, y: 5 })).toBeCloseTo(10);
    });

    it("is 0 for a map with nowhere to spawn", () => {
        expect(maxSpawnableDistance(grid([]), { x: 5, y: 5 })).toBe(0);
    });
});

describe("distanceFraction", () => {
    const start = { x: 100, y: 100 };

    it("runs from 0 at the start to 1 at the max distance", () => {
        expect(distanceFraction(start, start, 1000)).toBe(0);
        expect(distanceFraction({ x: 600, y: 100 }, start, 1000)).toBeCloseTo(0.5);
        expect(distanceFraction({ x: 100, y: 1100 }, start, 1000)).toBeCloseTo(1);
    });

    it("clamps beyond the max, and is 0 with no max", () => {
        expect(distanceFraction({ x: 5000, y: 100 }, start, 1000)).toBe(1);
        expect(distanceFraction({ x: 5000, y: 100 }, start, 0)).toBe(0);
    });
});

describe("difficultyMultiplier", () => {
    it.each([
        // biome, fraction, expected (max multiplier 3)
        [1, 0, 1],
        [1, 1, 3],
        [1, 0.5, 2],
        [1.5, 0, 1.5],
        [1.5, 1, 4.5],
        [2, 0, 2],
        [2, 1, 6],
    ])("biome %s at %s of the way out is %s", (biome, fraction, expected) => {
        expect(difficultyMultiplier(biome, fraction, 3)).toBeCloseTo(expected);
    });
});

const SPECIES = enemies as unknown as Record<
    string,
    { health_max: number; damage: number; attack_speed: number }
>;
const levelOf = (id: string, multiplier: number) => difficultyLevel(multiplier, SPECIES[id]!);

describe("difficultyLevel", () => {
    it("is the multiplier × 5, rounded, for an average-threat species", () => {
        expect(difficultyLevel(1)).toBe(5);
        expect(difficultyLevel(1.5)).toBe(8);
        expect(difficultyLevel(2.34)).toBe(12);
        expect(difficultyLevel(6)).toBe(30);
    });

    it("scales by the species' threat factor, never below 1", () => {
        expect(difficultyLevel(2, 1.5)).toBe(15);
        expect(difficultyLevel(1, 0.01)).toBe(1);
        expect(difficultyLevel(1, { health_max: 1, damage: 1, attack_speed: 1 })).toBe(1);
    });

    it.each([
        ["fairy", 1, 4],
        ["fungiant", 3, 21],
        ["imp", 1.5, 7],
        ["dinosaur", 1.5, 15],
        ["dinosaur", 4.5, 45],
        ["frost-ninja", 2, 13],
        ["troll", 2, 24],
        ["troll", 6, 72],
    ])("labels %s at difficulty %s as Lv %s", (id, multiplier, expected) => {
        expect(levelOf(id, multiplier)).toBe(expected);
    });

    it("reads a desert-start brute as more dangerous than a weak forest-edge one", () => {
        expect(levelOf("dinosaur", 1.5)).toBeGreaterThan(levelOf("fairy", 3));
    });
});

describe("speciesPower", () => {
    it("is √(max health × damage per second)", () => {
        expect(speciesPower({ health_max: 100, damage: 50, attack_speed: 2 })).toBe(50);
    });

    it("is 0 for a species that never attacks", () => {
        expect(speciesPower({ health_max: 100, damage: 50, attack_speed: 0 })).toBe(0);
    });

    it("references the forest pool's geometric mean", () => {
        const pool = BIOMES.forest.enemies.map((id) => speciesPower(SPECIES[id]!));
        const geoMean = Math.exp(pool.reduce((s, p) => s + Math.log(p), 0) / pool.length);
        expect(Math.abs(geoMean - REFERENCE_SPECIES_POWER)).toBeLessThan(1);
    });
});

describe("speciesLevelFactor", () => {
    it("is 1 at the reference power and √ of the ratio elsewhere", () => {
        const at = (power: number) =>
            speciesLevelFactor({ health_max: power, damage: power, attack_speed: 1 });
        expect(at(REFERENCE_SPECIES_POWER)).toBeCloseTo(1);
        expect(at(REFERENCE_SPECIES_POWER * 4)).toBeCloseTo(2);
    });
});

describe("applyDifficulty", () => {
    const stats = { damage: 60, health_max: 100, speed: 50, attack_speed: 0.98 };

    it("scales health and damage only, to whole points", () => {
        expect(applyDifficulty(stats, 2.5)).toEqual({
            damage: 150,
            health_max: 250,
            speed: 50,
            attack_speed: 0.98,
        });
        expect(applyDifficulty({ ...stats, damage: 25 }, 1.5).damage).toBe(38);
    });

    it("scales a flat health regen value with health (#633)", () => {
        expect(applyDifficulty({ ...stats, health_regen_value: 8 }, 2).health_regen_value).toBe(16);
        expect(applyDifficulty(stats, 2)).not.toHaveProperty("health_regen_value");
    });

    it("leaves stats unchanged at 1", () => {
        expect(applyDifficulty(stats, 1)).toEqual(stats);
    });
});

describe("difficultyAt", () => {
    const context = {
        start: { x: 0, y: 0 },
        maxDistance: 1000,
        biomeFactor: 1.5,
        maxMultiplier: 3,
    };

    it("gives the multiplier and the distance fraction together", () => {
        expect(difficultyAt({ x: 0, y: 0 }, context)).toEqual({ multiplier: 1.5, fraction: 0 });
        const half = difficultyAt({ x: 300, y: 400 }, context);
        expect(half.fraction).toBeCloseTo(0.5);
        expect(half.multiplier).toBeCloseTo(3);
        expect(difficultyAt({ x: 5000, y: 0 }, context)).toEqual({ multiplier: 4.5, fraction: 1 });
    });
});
