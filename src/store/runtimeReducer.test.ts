// @vitest-environment node
import { describe, expect, it } from "vitest";
import { configureStore } from "@reduxjs/toolkit";
import {
    gameReducer,
    addPassiveScroll,
    loadGame,
    readPassiveScroll,
    setCurrentArea,
} from "./gameReducer";
import type { GameState } from "./gameReducer";
import {
    markPassiveSeen,
    markPassivesNew,
    runtimeReducer,
    setAbilityState,
    setPassiveFilter,
} from "./runtimeReducer";
import { newPassivesMiddleware } from "./newPassivesMiddleware";

describe("runtime ability state", () => {
    it("starts with primary abilities and exposes an alternate while active", () => {
        const initial = runtimeReducer(undefined, { type: "@@INIT" });
        expect(initial.abilityStates).toEqual({});

        const active = runtimeReducer(
            initial,
            setAbilityState({ spell: "SummonBeast", state: "alternate" })
        );
        expect(active.abilityStates.SummonBeast).toBe("alternate");
        expect(initial.abilityStates).toEqual({});
    });

    it("clears an ended alternate without resetting another ability", () => {
        const initial = {
            abilityStates: { SummonBeast: "alternate", Fireball: "alternate" },
            poiPrompt: null,
            poiRequest: null,
        } as const;

        const ended = runtimeReducer(
            {
                ...initial,
                newPassives: [],
                passiveFilters: { allSchools: false, needsAbility: false },
            },
            setAbilityState({ spell: "SummonBeast", state: "primary" })
        );
        expect(ended.abilityStates).toEqual({ Fireball: "alternate" });
        expect(initial.abilityStates.SummonBeast).toBe("alternate");
        expect(
            runtimeReducer(ended, setAbilityState({ spell: "SummonBeast", state: "primary" }))
        ).toEqual(ended);
    });
});

describe("passive picker filters", () => {
    it("start off and toggle independently", () => {
        let state = runtimeReducer(undefined, { type: "@@INIT" });
        expect(state.passiveFilters).toEqual({ allSchools: false, needsAbility: false });
        state = runtimeReducer(state, setPassiveFilter({ filter: "needsAbility", on: true }));
        expect(state.passiveFilters).toEqual({ allSchools: false, needsAbility: true });
        state = runtimeReducer(state, setPassiveFilter({ filter: "allSchools", on: true }));
        state = runtimeReducer(state, setPassiveFilter({ filter: "needsAbility", on: false }));
        expect(state.passiveFilters).toEqual({ allSchools: true, needsAbility: false });
    });
});

describe("new passives (the passive picker's New pill)", () => {
    it("marks passives new once and clears one when it is seen", () => {
        let state = runtimeReducer(undefined, { type: "@@INIT" });
        expect(state.newPassives).toEqual([]);
        state = runtimeReducer(state, markPassivesNew(["Brawn", "Kindling"]));
        state = runtimeReducer(state, markPassivesNew(["Brawn"]));
        expect(state.newPassives).toEqual(["Brawn", "Kindling"]);
        state = runtimeReducer(state, markPassiveSeen("Brawn"));
        expect(state.newPassives).toEqual(["Kindling"]);
    });

    const makeStore = (game: Partial<GameState> = {}) => {
        const base = gameReducer(undefined, { type: "@@INIT" });
        const preloaded: GameState = {
            ...base,
            character: "Mage",
            currentArea: "town",
            learnedPassives: ["Vigor"],
            ...game,
        };
        return configureStore({
            reducer: { game: gameReducer, runtime: runtimeReducer },
            preloadedState: { game: preloaded },
            middleware: (getDefault) => getDefault().concat(newPassivesMiddleware),
        });
    };

    it("marks a passive new when a scroll read learns it, mid-run included", () => {
        const store = makeStore();
        store.dispatch(setCurrentArea("forest"));
        store.dispatch(addPassiveScroll("Brawn"));
        store.dispatch(readPassiveScroll("Brawn"));
        expect(store.getState().runtime.newPassives).toEqual(["Brawn"]);
    });

    it("does not mark a refused read or an already-known passive", () => {
        const store = makeStore();
        // No scroll held: refused.
        store.dispatch(readPassiveScroll("Brawn"));
        // Already learned: refused.
        store.dispatch(addPassiveScroll("Vigor"));
        store.dispatch(readPassiveScroll("Vigor"));
        expect(store.getState().runtime.newPassives).toEqual([]);
    });

    it("loading a save is not learning: it clears the list", () => {
        const store = makeStore();
        store.dispatch(addPassiveScroll("Brawn"));
        store.dispatch(readPassiveScroll("Brawn"));
        store.dispatch(loadGame({ learnedPassives: ["Brawn", "Kindling", "Vigor"] }));
        expect(store.getState().game.learnedPassives).toContain("Kindling");
        expect(store.getState().runtime.newPassives).toEqual([]);
    });
});
