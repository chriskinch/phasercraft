import { describe, expect, it } from "vitest";
import {
    DEFAULT_SIM_OPTIONS,
    allZones,
    encounter,
    playerPower,
    reachByGear,
    simulate,
    zoneAt,
} from "./progressionSim";
import { MAX_PLAYER_LEVEL } from "./playerLevel";

describe("progressionSim", () => {
    const o = DEFAULT_SIM_OPTIONS;

    it("scales a zone with the game's difficulty: biome factor at the start, × max at the edge", () => {
        const forest = o.biomes[0]!;
        expect(zoneAt(forest, 0, o).multiplier).toBe(forest.factor);
        expect(zoneAt(forest, 1, o).multiplier).toBe(forest.factor * o.maxMultiplier);
        expect(zoneAt(forest, 1, o).xp).toBeCloseTo(zoneAt(forest, 1, o).health / 10);
    });

    it("makes better gear strictly stronger", () => {
        const none = playerPower(1, "none", o);
        const legendary = playerPower(1, "legendary", o);
        expect(legendary.dps).toBeGreaterThan(none.dps);
        expect(legendary.health).toBeGreaterThan(none.health);
    });

    it("takes more damage further out", () => {
        const p = playerPower(1, "none", o);
        const zones = allZones(o);
        expect(encounter(zones.at(-1)!, p, o).damageTaken).toBeGreaterThan(
            encounter(zones[0]!, p, o).damageTaken
        );
    });

    it("never reaches less far with better gear", () => {
        const reach = reachByGear(o).map((r) => r.furthest?.multiplier ?? 0);
        for (let i = 1; i < reach.length; i++)
            expect(reach[i]).toBeGreaterThanOrEqual(reach[i - 1]!);
    });

    it("simulates every level below the cap with rising total time", () => {
        const rows = simulate(o);
        expect(rows).toHaveLength(MAX_PLAYER_LEVEL - 1);
        for (let i = 1; i < rows.length; i++)
            expect(rows[i]!.cumulativeHours).toBeGreaterThan(rows[i - 1]!.cumulativeHours);
    });
});
