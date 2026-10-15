import { describe, expect, it } from "vitest";
import { gameReducer, godModeSetLevel, loadGame, selectCharacter } from "./gameReducer";
import { MAX_PLAYER_LEVEL, xpForLevel, xpToReachLevel } from "@/lib/playerLevel";

const character = () => gameReducer(undefined, selectCharacter("Warrior"));

describe("godModeSetLevel", () => {
    it("sets matching level and total XP and preserves them on save/load", () => {
        const state = gameReducer(character(), godModeSetLevel(50));
        expect(state.level).toEqual({
            currentLevel: 50,
            xpRemaining: 0,
            toNextLevel: xpForLevel(50),
        });
        expect(state.xp).toBe(xpToReachLevel(50));
        const loaded = gameReducer(undefined, loadGame(state));
        expect(loaded.xp).toBe(state.xp);
        expect(loaded.level).toEqual(state.level);
    });

    it("can lower level and resets progress toward the next level", () => {
        const high = gameReducer(character(), godModeSetLevel(100));
        const low = gameReducer(high, godModeSetLevel(1));
        expect(low.xp).toBe(0);
        expect(low.level).toEqual({ currentLevel: 1, xpRemaining: 0, toNextLevel: 11 });
    });

    it.each([
        [-5, 1],
        [101, MAX_PLAYER_LEVEL],
        [50.9, 50],
    ])("normalizes %s to level %s", (input, expected) => {
        const state = gameReducer(character(), godModeSetLevel(input));
        expect(state.level.currentLevel).toBe(expected);
        expect(state.xp).toBe(xpToReachLevel(expected));
    });

    it.each([NaN, Infinity, -Infinity])("ignores non-finite input %s", (input) => {
        const before = character();
        expect(gameReducer(before, godModeSetLevel(input))).toBe(before);
    });

    it("does nothing without a selected character", () => {
        const before = gameReducer(undefined, { type: "@@INIT" });
        expect(gameReducer(before, godModeSetLevel(50))).toBe(before);
    });
});
