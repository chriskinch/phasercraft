// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
    gameReducer,
    godModeSetLevel,
    selectCharacter,
    setBaseStats,
    setLevel,
} from "./gameReducer";
import { LEVEL_STAT_GAINS } from "@/lib/levelStats";
import { xpForLevel } from "@/lib/playerLevel";

const seeded = () =>
    gameReducer(
        gameReducer(gameReducer(undefined, { type: "init" }), selectCharacter("Warrior")),
        setBaseStats({ attack_power: 50, health_max: 1300, defence: 60, magic_power: 10 })
    );
const level = (currentLevel: number) =>
    setLevel({ currentLevel, xpRemaining: 0, toNextLevel: xpForLevel(currentLevel) });

describe("level stat gains", () => {
    it("adds the flat gains to derived stats, never to base stats", () => {
        const at10 = gameReducer(seeded(), level(10));
        expect(at10.stats.attack_power).toBe(50 + 9 * LEVEL_STAT_GAINS.attack_power);
        expect(at10.stats.health_max).toBe(1300 + 9 * LEVEL_STAT_GAINS.health_max);
        expect(at10.stats.defence).toBe(60 + 9 * LEVEL_STAT_GAINS.defence);
        expect(at10.base_stats.attack_power).toBe(50);
    });

    it("keeps level gains when gear or base stats change", () => {
        const s = gameReducer(gameReducer(seeded(), level(5)), setBaseStats({ attack_power: 60 }));
        expect(s.stats.attack_power).toBe(60 + 4 * LEVEL_STAT_GAINS.attack_power);
    });

    it("re-derives on a god-mode level change", () => {
        const s = gameReducer(seeded(), godModeSetLevel(20));
        expect(s.stats.magic_power).toBe(10 + 19 * LEVEL_STAT_GAINS.magic_power);
    });
});
