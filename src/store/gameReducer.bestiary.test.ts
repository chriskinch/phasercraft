import { describe, it, expect } from "vitest";
import { gameReducer, loadGame, recordDrop, recordKill } from "./gameReducer";

const initial = () => gameReducer(undefined, { type: "@@INIT" });

describe("bestiary slice (#636)", () => {
    it("starts empty", () => {
        expect(initial().bestiary).toEqual({});
    });

    it("recordKill counts kills per species", () => {
        let state = gameReducer(initial(), recordKill("orc"));
        state = gameReducer(state, recordKill("orc"));
        state = gameReducer(state, recordKill("boar"));
        expect(state.bestiary).toEqual({
            orc: { kills: 2, seenDrops: [] },
            boar: { kills: 1, seenDrops: [] },
        });
    });

    it("recordKill counts a miniboss as its own entry", () => {
        const state = gameReducer(initial(), recordKill("miniboss:orc"));
        expect(state.bestiary).toEqual({ "miniboss:orc": { kills: 1, seenDrops: [] } });
    });

    it("recordKill ignores a key that is not a species", () => {
        expect(gameReducer(initial(), recordKill("ascension-boss")).bestiary).toEqual({});
    });

    it("recordDrop records each drop once, in first-seen order", () => {
        let state = gameReducer(initial(), recordKill("orc"));
        state = gameReducer(state, recordDrop("orc", "orc-tooth"));
        state = gameReducer(state, recordDrop("orc", "coin"));
        state = gameReducer(state, recordDrop("orc", "orc-tooth"));
        expect(state.bestiary.orc).toEqual({ kills: 1, seenDrops: ["orc-tooth", "coin"] });
    });

    it("recordDrop ignores an unknown species", () => {
        expect(gameReducer(initial(), recordDrop("dragon", "coin")).bestiary).toEqual({});
    });

    it("loadGame defaults a save without a bestiary to empty", () => {
        const loaded = gameReducer(
            gameReducer(initial(), recordKill("orc")),
            loadGame({ coins: 5 })
        );
        expect(loaded.bestiary).toEqual({});
    });

    it("loadGame keeps a saved bestiary", () => {
        const bestiary = { troll: { kills: 4, seenDrops: ["troll-hide"] } };
        expect(gameReducer(initial(), loadGame({ bestiary })).bestiary).toEqual(bestiary);
    });
});
