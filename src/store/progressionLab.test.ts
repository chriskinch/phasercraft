// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { configureStore } from "@reduxjs/toolkit";
import { gameReducer, selectCharacter } from "./gameReducer";
import { runtimeReducer } from "./runtimeReducer";
import { installProgressionLab } from "./progressionLab";
import { DEFAULT_SETTINGS, writeSettings } from "@services/settingsStorage";

// The goals epic's in-page test seam (#1152): God mode only, and it drives
// the same playtest functions as the Settings tools.

const makeStore = () => {
    const store = configureStore({
        reducer: { game: gameReducer, runtime: runtimeReducer },
        middleware: (m) => m({ serializableCheck: false, immutableCheck: false }),
    });
    store.dispatch(selectCharacter("Warrior"));
    return store;
};

afterEach(() => {
    localStorage.clear();
    delete window.__progressionLab;
});

describe("window.__progressionLab", () => {
    it("is absent without God mode", () => {
        installProgressionLab(makeStore());
        expect(window.__progressionLab).toBeUndefined();
    });

    it("applies a preset in a playtest and ends it, with God mode on", () => {
        writeSettings({ ...DEFAULT_SETTINGS, godMode: true });
        const store = makeStore();
        installProgressionLab(store);
        const lab = window.__progressionLab!;

        lab.applyPreset("forest-boss");
        expect(lab.isPlaytesting()).toBe(true);
        expect(store.getState().game.level.currentLevel).toBe(20);

        lab.endPlaytest();
        expect(lab.isPlaytesting()).toBe(false);
        expect(store.getState().game.level.currentLevel).toBe(1);
    });

    it("lists preset ids and rejects an unknown one", () => {
        writeSettings({ ...DEFAULT_SETTINGS, godMode: true });
        installProgressionLab(makeStore());
        expect(window.__progressionLab!.presetIds()).toContain("tundra-boss");
        expect(() => window.__progressionLab!.applyPreset("nope")).toThrow(/Unknown/);
    });
});
