// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { configureStore } from "@reduxjs/toolkit";
import { gameReducer, selectCharacter, setCurrentArea, setSaveSlot } from "./gameReducer";
import { setTownReady } from "@/lib/townPresence";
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

    describe("town steps (#1155)", () => {
        const labWith = () => {
            writeSettings({ ...DEFAULT_SETTINGS, godMode: true });
            const store = makeStore();
            installProgressionLab(store);
            return { store, lab: window.__progressionLab! };
        };

        it("is in town only once the town scene is ready", () => {
            const { lab } = labWith();
            expect(lab.inTown()).toBe(false);
            setTownReady(true);
            expect(lab.inTown()).toBe(true);
            setTownReady(false);
        });

        it("reports the biome the player is in, or null", () => {
            const { store, lab } = labWith();
            expect(lab.currentBiome()).toBeNull();
            store.dispatch(setCurrentArea("forest"));
            expect(lab.currentBiome()).toBe("forest");
        });

        it("opens the biome picker as the gate does", () => {
            const { store, lab } = labWith();
            lab.enterGate();
            expect(store.getState().game.showUi).toBe(true);
            expect(store.getState().game.menu).toBe("biomeSelect");
        });

        it("opens Settings over the System menu, so closing goes back to it", () => {
            const { store, lab } = labWith();
            lab.openSettings();
            expect(store.getState().game.showUi).toBe(true);
            expect(store.getState().game.menu).toBe("settings");
            expect(store.getState().game.previousMenu).toBe("system");
        });

        it("saves to the current slot", () => {
            const { store, lab } = labWith();
            store.dispatch(setSaveSlot("slot_b"));
            lab.saveGame();
            const saved = JSON.parse(localStorage.getItem("slot_b")!);
            expect(saved.game.unlockedBiomes).toEqual(["forest"]);
        });

        it("saves nothing in a biome (#1164)", () => {
            const { store, lab } = labWith();
            store.dispatch(setSaveSlot("slot_b"));
            store.dispatch(setCurrentArea("forest"));
            lab.saveGame();
            expect(localStorage.getItem("slot_b")).toBeNull();
        });
    });
});
