// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
    applyDifficulty,
    difficultyLevel,
    distanceFraction,
    maxSpawnableDistance,
    nearestAtDistance,
} from "./difficulty";
import { statMultiplierForLevel } from "./levelBands";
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

describe("difficultyLevel", () => {
    it("is the area level the multiplier stands for, for every species (#1153)", () => {
        for (const level of [1, 10, 20, 35, 50])
            expect(difficultyLevel(statMultiplierForLevel(level))).toBe(level);
    });

    it("rounds, and is never below 1", () => {
        expect(difficultyLevel(statMultiplierForLevel(10.6))).toBe(11);
        expect(difficultyLevel(0.1)).toBe(1);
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

describe("nearestAtDistance (#1152 Go to Area Lv)", () => {
    const start = { x: 5, y: 5 };

    it("picks the spawnable tile centre closest to the wanted distance", () => {
        // Centres (15, 5) at 10, (35, 5) at 30, (35, 25) at ~36.
        const g = grid([
            [1, 0],
            [3, 0],
            [3, 2],
        ]);
        expect(nearestAtDistance(g, start, 28)).toEqual({ x: 35, y: 5 });
        expect(nearestAtDistance(g, start, 12)).toEqual({ x: 15, y: 5 });
    });

    it("skips tiles that are not spawnable, and is null with none", () => {
        expect(nearestAtDistance(grid([[1, 0]]), start, 30)).toEqual({ x: 15, y: 5 });
        expect(nearestAtDistance(grid([]), start, 30)).toBeNull();
    });
});
