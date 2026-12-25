import { describe, it, expect } from "vitest";
import {
    gameReducer,
    loadGame,
    recordBossKill,
    setBiomeUnlocked,
    setBossKilled,
} from "../gameReducer";

// Biome unlocks (#1155): save state and its reducers.

const fresh = () => gameReducer(undefined, { type: "@@INIT" });

describe("biome progress", () => {
    it("starts a new game with only the Forest open and no boss kills", () => {
        expect(fresh().unlockedBiomes).toEqual(["forest"]);
        expect(fresh().bossKills).toEqual({});
    });

    it("counts every boss kill; the first opens the next biome", () => {
        let state = gameReducer(fresh(), recordBossKill("forest"));
        expect(state.bossKills).toEqual({ forest: 1 });
        expect(state.unlockedBiomes).toEqual(["forest", "desert"]);
        state = gameReducer(state, recordBossKill("forest"));
        expect(state.bossKills).toEqual({ forest: 2 });
        expect(state.unlockedBiomes).toEqual(["forest", "desert"]);
        state = gameReducer(state, recordBossKill("tundra"));
        expect(state.unlockedBiomes).toEqual(["forest", "desert"]);
    });

    it("locks and unlocks a biome on its own; the Forest can't be locked", () => {
        let state = gameReducer(fresh(), setBiomeUnlocked("tundra", true));
        expect(state.unlockedBiomes).toEqual(["forest", "tundra"]);
        state = gameReducer(state, setBiomeUnlocked("tundra", false));
        state = gameReducer(state, setBiomeUnlocked("forest", false));
        expect(state.unlockedBiomes).toEqual(["forest"]);
    });

    it("marks a boss killed without opening anything, and unmarks it", () => {
        let state = gameReducer(fresh(), setBossKilled("forest", true));
        expect(state.bossKills).toEqual({ forest: 1 });
        expect(state.unlockedBiomes).toEqual(["forest"]);
        state = gameReducer({ ...state, bossKills: { forest: 4 } }, setBossKilled("forest", true));
        expect(state.bossKills).toEqual({ forest: 4 });
        state = gameReducer(state, setBossKilled("forest", false));
        expect(state.bossKills).toEqual({});
    });

    it("loads an old save with every biome open, and a new one as saved", () => {
        const old = gameReducer(fresh(), loadGame({ character: "Warrior" }));
        expect(old.unlockedBiomes).toEqual(["forest", "desert", "tundra"]);
        expect(old.bossKills).toEqual({});
        const saved = gameReducer(
            fresh(),
            loadGame({ character: "Warrior", unlockedBiomes: ["forest"], bossKills: { forest: 0 } })
        );
        expect(saved.unlockedBiomes).toEqual(["forest"]);
        expect(saved.bossKills).toEqual({});
    });
});
