// @vitest-environment node
import { describe, expect, it } from "vitest";
import { areaLevel, killXp, LEVEL_BANDS, statMultiplierForLevel, xpFalloff } from "./levelBands";

describe("areaLevel", () => {
    it.each(Object.entries(LEVEL_BANDS))("runs %s across its band", (biome, [start, end]) => {
        const id = biome as keyof typeof LEVEL_BANDS;
        expect(areaLevel(id, 0)).toBe(start);
        expect(areaLevel(id, 1)).toBe(end);
        expect(areaLevel(id, 0.5)).toBe((start + end) / 2);
    });

    it("clamps outside the map", () => {
        expect(areaLevel("forest", -1)).toBe(1);
        expect(areaLevel("forest", 2)).toBe(20);
    });
});

describe("statMultiplierForLevel", () => {
    it("is 1 at Lv 1 and rises with level", () => {
        expect(statMultiplierForLevel(1)).toBe(1);
        expect(statMultiplierForLevel(20)).toBeGreaterThan(statMultiplierForLevel(10));
    });
});

describe("xpFalloff", () => {
    it("pays full at or above the player's level", () => {
        expect(xpFalloff(15, 15)).toBe(1);
        expect(xpFalloff(10, 15)).toBe(1);
    });
    it("pays half at 5 below and nothing at 10+ below", () => {
        expect(xpFalloff(20, 15)).toBeCloseTo(0.5);
        expect(xpFalloff(25, 15)).toBe(0);
        expect(xpFalloff(25, 5)).toBe(0);
    });
    it("counts players past 50 as 50", () => {
        expect(xpFalloff(70, 50)).toBe(1);
        expect(xpFalloff(70, 45)).toBeCloseTo(0.5);
    });
});

describe("killXp", () => {
    it("pays more for more health and higher level", () => {
        expect(killXp(200, 10)).toBeGreaterThan(killXp(100, 10));
        expect(killXp(100, 20)).toBeGreaterThan(killXp(100, 10));
        expect(killXp(100, 1)).toBeGreaterThan(0);
    });
});
