import { describe, expect, it } from "vitest";
import type { PlayerStats } from "@/types/game";
import { LEVEL_STAT_GAINS, withLevelStats } from "./levelStats";

const base = {
    attack_power: 50,
    magic_power: 10,
    health_max: 1300,
    defence: 60,
    critical_chance: 10,
} as unknown as PlayerStats;

describe("withLevelStats", () => {
    it("adds nothing at level 1", () => {
        expect(withLevelStats(base, 1)).toBe(base);
    });

    it("adds the flat gains once per level past 1", () => {
        const at50 = withLevelStats(base, 50);
        expect(at50.attack_power).toBe(50 + 49 * LEVEL_STAT_GAINS.attack_power);
        expect(at50.magic_power).toBe(10 + 49 * LEVEL_STAT_GAINS.magic_power);
        expect(at50.health_max).toBe(1300 + 49 * LEVEL_STAT_GAINS.health_max);
        expect(at50.defence).toBe(60 + 49 * LEVEL_STAT_GAINS.defence);
        expect(at50.critical_chance).toBe(10);
    });

    it("leaves stats the player lacks alone and does not mutate", () => {
        const partial = { attack_power: 5 } as unknown as PlayerStats;
        expect(withLevelStats(partial, 3)).toEqual({
            attack_power: 5 + 2 * LEVEL_STAT_GAINS.attack_power,
        });
        expect(partial.attack_power).toBe(5);
    });
});
