// @vitest-environment node
import { describe, expect, it } from "vitest";
import { modifyBaneStats } from "./playerBaneStats";

describe("modifyBaneStats", () => {
    it("resolves every modifier against the original stats and combines deltas", () => {
        const stats = Object.freeze({ magic_power: 100, speed: 80, resource_type: "mana" });
        expect(
            modifyBaneStats(stats, [
                { magic_power: (value) => -value * 0.25, speed: -10 },
                {
                    magic_power: (value) => -value * 0.5,
                    speed: -100,
                    missing: -10,
                    resource_type: 20,
                },
            ])
        ).toEqual({ magic_power: 25, speed: 0, resource_type: "mana" });
        expect(stats.magic_power).toBe(100);
    });
    it("re-evaluates arbitrary functions for a new stats snapshot", () => {
        const effects = [{ magic_power: (value: number) => (-value * value) / 100 }];
        expect(modifyBaneStats({ magic_power: 50 }, effects).magic_power).toBe(25);
        expect(modifyBaneStats({ magic_power: 80 }, effects).magic_power).toBe(16);
    });
    it("keeps the input identity when no effects are active", () => {
        const stats = { magic_power: 100 };
        expect(modifyBaneStats(stats, [])).toBe(stats);
    });
});
