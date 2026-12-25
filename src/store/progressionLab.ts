import { readSettings } from "@services/settingsStorage";
import { PLAYTEST_PRESETS } from "@/lib/playtestPresets";
import { pacingLogText } from "@/lib/pacingLog";
import { applyPreset, endPlaytest, goToAreaLevel, isPlaytesting, startPlaytest } from "./playtest";
import { areaLevelHere, retuneLab, type RetuneLabApi } from "./retuneLab";
import { writeSave } from "@services/saveStorage";
import { isTownReady } from "@/lib/townPresence";
import { BIOMES, type BiomeId } from "@/scenes/biomes/biomes";
import { switchUi, toggleUi } from "./game/session";
import type { RootState } from "./index";

// In-page test seam for the goals epic (#1150), like the combat epic's
// `window.__combatLab`: acceptance specs and the Progression tools drive the
// same functions. Exists only when God mode is on at load. Each goals feature
// adds its own methods here (haul #1164, quests #1165, ...).

export interface ProgressionLabApi {
    startPlaytest(): void;
    endPlaytest(): void;
    isPlaytesting(): boolean;
    /** Applies a preset by id (see PLAYTEST_PRESETS); throws on an unknown id. */
    applyPreset(id: string): void;
    presetIds(): string[];
    /** Difficulty retune (#1153): area levels, creature numbers, XP. */
    retune: RetuneLabApi;
    // Biome unlocks (#1155): the town's canvas-only steps, done as a player would.
    /** True once TownScene is running with the player in it. */
    inTown(): boolean;
    /** The biome the player is in, or null in town or elsewhere. */
    currentBiome(): string | null;
    /** Steps into the town gate: opens the biome picker, as the gate does. */
    enterGate(): void;
    /** Opens Settings in-game, through the System menu as its button does. */
    openSettings(): void;
    /** Saves to the current slot, as the System menu's Save does. */
    saveGame(): void;
    /** The running playtest's pacing log as copied text; null without one. */
    pacingLog(): string | null;
    /**
     * Go to Area Lv (#1152): travel to `biome` at `level` (clamped to its
     * band), starting a playtest. False for a locked biome.
     */
    goToAreaLevel(biome: BiomeId, level: number): boolean;
    /** The area level where the player stands, rounded; null outside a biome. */
    areaLevelHere(): number | null;
}

declare global {
    interface Window {
        __progressionLab?: ProgressionLabApi;
    }
}

interface StoreLike {
    getState(): RootState;
    dispatch(action: { type: string }): unknown;
}

// Shows `menu` in the overlay, opening it if closed (toggleUi flips it).
function openMenu(store: StoreLike, menu: string): void {
    store.dispatch(switchUi(menu));
    if (!store.getState().game.showUi) store.dispatch(toggleUi(menu));
}

export function progressionLab(store: StoreLike): ProgressionLabApi {
    return {
        startPlaytest: () => startPlaytest(store),
        endPlaytest: () => endPlaytest(store),
        isPlaytesting: () => isPlaytesting(store.getState()),
        applyPreset: (id) => {
            const preset = PLAYTEST_PRESETS.find((p) => p.id === id);
            if (!preset) throw new Error(`Unknown playtest preset "${id}"`);
            applyPreset(store, preset);
        },
        presetIds: () => PLAYTEST_PRESETS.map((p) => p.id),
        retune: retuneLab(store),
        inTown: () => isTownReady(),
        currentBiome: () => {
            const area = store.getState().game.currentArea;
            return area in BIOMES ? area : null;
        },
        enterGate: () => openMenu(store, "biomeSelect"),
        openSettings: () => {
            openMenu(store, "system");
            store.dispatch(switchUi("settings"));
        },
        saveGame: () => {
            const state = store.getState();
            if (state.game.saveSlot) writeSave(state.game.saveSlot, state);
        },
        pacingLog: () => {
            const pacing = store.getState().runtime?.pacing;
            return pacing ? pacingLogText(pacing) : null;
        },
        goToAreaLevel: (biome, level) => goToAreaLevel(store, biome, level),
        areaLevelHere: () => areaLevelHere(),
    };
}

/** Exposes the seam on `window` when God mode is on; removes it otherwise. */
export function installProgressionLab(store: StoreLike): void {
    if (typeof window === "undefined") return;
    if (readSettings().godMode) window.__progressionLab = progressionLab(store);
    else delete window.__progressionLab;
}
