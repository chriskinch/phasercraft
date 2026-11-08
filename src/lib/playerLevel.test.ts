// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
    MAX_PLAYER_LEVEL,
    MAX_PLAYER_XP,
    clampXp,
    xpForLevel,
    xpToReachLevel,
} from "./playerLevel";

describe("playerLevel", () => {
    it("caps the player at level 100", () => {
        expect(MAX_PLAYER_LEVEL).toBe(100);
    });

    it("uses the l*l + l*10 per-level curve", () => {
        expect(xpForLevel(1)).toBe(11);
        expect(xpForLevel(2)).toBe(24);
        expect(xpToReachLevel(1)).toBe(0);
        expect(xpToReachLevel(3)).toBe(35);
    });

    it("cumulative XP to reach level 100 is the sum of l^2 + 10l for l = 1..99", () => {
        // sum l^2 (1..99) = 99*100*199/6 = 328350; 10 * sum l = 10 * 4950 = 49500
        expect(MAX_PLAYER_XP).toBe(377850);
        expect(xpToReachLevel(100)).toBe(MAX_PLAYER_XP);
    });

    it("clampXp discards XP past the cap only", () => {
        expect(clampXp(500)).toBe(500);
        expect(clampXp(MAX_PLAYER_XP)).toBe(MAX_PLAYER_XP);
        expect(clampXp(MAX_PLAYER_XP + 1)).toBe(MAX_PLAYER_XP);
    });
});
