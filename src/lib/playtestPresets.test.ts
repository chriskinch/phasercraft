import { describe, it, expect } from "vitest";
import { GEAR_POOL } from "@/lib/progressionSim";
import { PLAYTEST_PRESETS, presetGear } from "./playtestPresets";

// Playtest presets (#1152): the points in progression the goals spec names,
// with gear matching the sim's picture of each tier.

describe("playtest presets", () => {
    it("lists the spec's six points with their level and gear tier", () => {
        expect(PLAYTEST_PRESETS.map((p) => [p.label, p.level, p.gear])).toEqual([
            ["New player", 1, "none"],
            ["Forest boss", 20, "fine"],
            ["Desert start", 15, "fine"],
            ["Desert boss", 35, "epic"],
            ["Tundra start", 30, "rare"],
            ["Tundra boss", 50, "legendary"],
        ]);
    });

    it("gives no gear for the none tier", () => {
        expect(presetGear("none")).toEqual([]);
    });

    it("fills all four slots, each worth its tier's stat pool", () => {
        const gear = presetGear("epic");
        expect(gear.map((item) => item.set).sort()).toEqual(["amulet", "body", "helm", "weapon"]);
        for (const item of gear) {
            const total = item.stats.reduce((sum, stat) => sum + stat.value, 0);
            expect(total).toBeCloseTo(GEAR_POOL.epic, -1);
            expect(item.cost).toBe(0);
        }
    });

    it("mints unique ids so two sets never collide", () => {
        const ids = [...presetGear("fine"), ...presetGear("fine")].map((item) => item.id);
        expect(new Set(ids).size).toBe(ids.length);
    });
});
