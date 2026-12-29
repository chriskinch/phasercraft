// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { configureStore } from "@reduxjs/toolkit";
import { gameReducer, setCoins, setSaveSlot, requestTravel } from "./gameReducer";
import { runtimeReducer } from "./runtimeReducer";
import { applyPreset, endPlaytest, goToAreaLevel, isPlaytesting, startPlaytest } from "./playtest";
import { setBiomeUnlocked } from "./gameReducer";
import { PLAYTEST_PRESETS } from "@/lib/playtestPresets";
import { selectCharacter, setLevel } from "./gameReducer";
import { recordPlaytestDeath } from "./runtimeReducer";
import { pacingMiddleware } from "./pacingMiddleware";
import { PLAYTEST_SLOT, readSave, writeSave } from "@services/saveStorage";

// Playtest sandbox (#1151): a copy of the character to test on, saved only to
// its own slot, with the real game put back exactly on end.

const makeStore = () =>
    configureStore({
        reducer: { game: gameReducer, runtime: runtimeReducer },
        middleware: (m) => m({ serializableCheck: false, immutableCheck: false }),
    });

describe("playtest sandbox", () => {
    let store: ReturnType<typeof makeStore>;

    beforeEach(() => {
        store = makeStore();
        store.dispatch(setSaveSlot("slot_a"));
        store.dispatch(setCoins(120));
        writeSave("slot_a", store.getState());
    });

    afterEach(() => localStorage.clear());

    it("saves only to the playtest slot and leaves the real save untouched", () => {
        const before = localStorage.getItem("slot_a");
        startPlaytest(store);
        expect(isPlaytesting(store.getState())).toBe(true);
        expect(store.getState().game.saveSlot).toBe(PLAYTEST_SLOT);

        store.dispatch(setCoins(99999));
        const state = store.getState();
        writeSave(state.game.saveSlot as string, state);

        expect(readSave(PLAYTEST_SLOT)?.game.coins).toBe(99999);
        expect(localStorage.getItem("slot_a")).toBe(before);
    });

    it("restores the real character exactly when it ends", () => {
        const real = store.getState().game;
        startPlaytest(store);
        store.dispatch(setCoins(5));

        endPlaytest(store);

        expect(isPlaytesting(store.getState())).toBe(false);
        expect(store.getState().game).toEqual(real);
        expect(store.getState().game.saveSlot).toBe("slot_a");
    });

    it("clears one-shot requests on restore so ending never travels", () => {
        store.dispatch(requestTravel("forest"));
        startPlaytest(store);
        endPlaytest(store);
        expect(store.getState().game.travelRequest).toBeNull();
    });

    it("ignores a second start and an end with none running", () => {
        startPlaytest(store);
        store.dispatch(setCoins(1));
        startPlaytest(store);
        endPlaytest(store);
        expect(store.getState().game.coins).toBe(120);

        expect(() => endPlaytest(store)).not.toThrow();
        expect(store.getState().game.coins).toBe(120);
    });
});

describe("playtest presets (#1152)", () => {
    const preset = (id: string) => PLAYTEST_PRESETS.find((p) => p.id === id)!;
    let store: ReturnType<typeof makeStore>;

    beforeEach(() => {
        store = makeStore();
        store.dispatch(selectCharacter("Warrior"));
        store.dispatch(setSaveSlot("slot_a"));
    });

    it("starts a playtest and sets level, a full gear set and coins", () => {
        applyPreset(store, preset("desert-boss"));
        const { game } = store.getState();

        expect(isPlaytesting(store.getState())).toBe(true);
        expect(game.level.currentLevel).toBe(35);
        expect(Object.values(game.equipment).every(Boolean)).toBe(true);
        expect(game.coins).toBe(8000);
    });

    it("replaces gear without stacking stats when applied twice", () => {
        applyPreset(store, preset("tundra-boss"));
        const once = store.getState().game.base_stats;
        applyPreset(store, preset("tundra-boss"));
        expect(store.getState().game.base_stats).toEqual(once);
    });

    it("strips gear back to base for the new player preset", () => {
        const base = store.getState().game.base_stats;
        applyPreset(store, preset("forest-boss"));
        applyPreset(store, preset("new-player"));
        const { game } = store.getState();

        expect(Object.values(game.equipment).every((item) => item === null)).toBe(true);
        expect(game.level.currentLevel).toBe(1);
        expect(game.base_stats).toEqual(base);
    });

    it("leaves the real character untouched after the playtest ends", () => {
        const real = store.getState().game;
        applyPreset(store, preset("tundra-boss"));
        endPlaytest(store);
        expect(store.getState().game).toEqual(real);
    });
});

describe("playtest pacing log (#1152)", () => {
    const makeFullStore = () =>
        configureStore({
            reducer: { game: gameReducer, runtime: runtimeReducer },
            middleware: (m) =>
                m({ serializableCheck: false, immutableCheck: false }).concat(pacingMiddleware),
        });

    it("starts empty with a playtest and is gone after it ends", () => {
        const store = makeFullStore();
        store.dispatch(selectCharacter("Warrior"));
        expect(store.getState().runtime.pacing).toBeNull();
        startPlaytest(store);
        expect(store.getState().runtime.pacing?.levels).toEqual([]);
        endPlaytest(store);
        expect(store.getState().runtime.pacing).toBeNull();
    });

    it("logs each level gained in a playtest, but not outside one", () => {
        const store = makeFullStore();
        store.dispatch(selectCharacter("Warrior"));
        const level = (currentLevel: number) =>
            setLevel({ currentLevel, xpRemaining: 0, toNextLevel: 100 });
        store.dispatch(level(2));
        expect(store.getState().runtime.pacing).toBeNull();
        startPlaytest(store);
        store.dispatch(level(3));
        expect(store.getState().runtime.pacing?.levels.map((l) => l.level)).toEqual([3]);
    });

    it("restarts the log from a preset's starting point", () => {
        const store = makeFullStore();
        store.dispatch(selectCharacter("Warrior"));
        applyPreset(store, PLAYTEST_PRESETS.find((p) => p.id === "desert-start")!);
        expect(store.getState().runtime.pacing?.levels).toEqual([]);
    });

    it("records a death with its biome and area level", () => {
        const store = makeFullStore();
        startPlaytest(store);
        store.dispatch(recordPlaytestDeath({ biome: "Forest", areaLevel: 9 }));
        expect(store.getState().runtime.pacing?.deaths).toEqual([
            { biome: "Forest", areaLevel: 9, playMs: expect.any(Number) },
        ]);
    });
});

describe("Go to Area Lv (#1152)", () => {
    afterEach(() => localStorage.clear());

    it("starts a playtest, books the spot and asks to travel there", () => {
        const store = makeStore();
        store.dispatch(setSaveSlot("slot_a"));
        expect(goToAreaLevel(store, "forest", 12)).toBe(true);
        expect(isPlaytesting(store.getState())).toBe(true);
        expect(store.getState().runtime.goTo).toEqual({ biome: "forest", areaLevel: 12 });
        expect(store.getState().game.travelRequest).toBe("forest");
    });

    it("clamps the level to the biome's band", () => {
        const store = makeStore();
        goToAreaLevel(store, "forest", 99);
        expect(store.getState().runtime.goTo).toEqual({ biome: "forest", areaLevel: 20 });
    });

    it("refuses a locked biome and changes nothing", () => {
        const store = makeStore();
        store.dispatch(setBiomeUnlocked("desert", false));
        expect(goToAreaLevel(store, "desert", 20)).toBe(false);
        expect(isPlaytesting(store.getState())).toBe(false);
        expect(store.getState().runtime.goTo).toBeNull();
        expect(store.getState().game.travelRequest).toBeNull();
    });
});
