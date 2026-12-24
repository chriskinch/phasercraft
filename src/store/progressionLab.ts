import { readSettings } from "@services/settingsStorage";
import { PLAYTEST_PRESETS } from "@/lib/playtestPresets";
import { applyPreset, endPlaytest, isPlaytesting, startPlaytest } from "./playtest";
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
    };
}

/** Exposes the seam on `window` when God mode is on; removes it otherwise. */
export function installProgressionLab(store: StoreLike): void {
    if (typeof window === "undefined") return;
    if (readSettings().godMode) window.__progressionLab = progressionLab(store);
    else delete window.__progressionLab;
}
