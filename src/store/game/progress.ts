import { createAction, PayloadAction } from "@reduxjs/toolkit";
import { opensNext, withUnlocked } from "@/lib/biomeUnlocks";
import type { BiomeId } from "@/scenes/biomes/biomes";
import type { GameState } from "./state";
import type { ActionReducerMapBuilder } from "@reduxjs/toolkit";

// Biome unlocks (#1155). The boss system (#1156) dispatches recordBossKill;
// the Progression tools' fine controls set each part on its own.

/** A biome's boss died: counts the kill, and the first one opens the next biome. */
export const recordBossKill = createAction("RECORD_BOSS_KILL", (biome: BiomeId) => ({
    payload: { biome },
}));

/** Progression tool: lock or unlock a biome. The Forest can't be locked. */
export const setBiomeUnlocked = createAction(
    "SET_BIOME_UNLOCKED",
    (biome: BiomeId, unlocked: boolean) => ({ payload: { biome, unlocked } })
);

/** Progression tool: mark a biome's boss killed (once) or never killed. */
export const setBossKilled = createAction("SET_BOSS_KILLED", (biome: BiomeId, killed: boolean) => ({
    payload: { biome, killed },
}));

/** The player reached `biome`'s boss arena (#1156): the picker names its boss from now on. */
export const markArenaFound = createAction("MARK_ARENA_FOUND", (biome: BiomeId) => ({
    payload: { biome },
}));

/** Progression tool: travel to `biome`'s boss arena (#1156). */
export const requestBossTrip = createAction("REQUEST_BOSS_TRIP", (biome: BiomeId) => ({
    payload: { biome },
}));

export const clearBossTripRequest = createAction("CLEAR_BOSS_TRIP_REQUEST");

export const addProgressCases = (builder: ActionReducerMapBuilder<GameState>): void => {
    builder
        .addCase(recordBossKill, (state, action: PayloadAction<{ biome: BiomeId }>) => {
            const { biome } = action.payload;
            state.bossKills[biome] = (state.bossKills[biome] ?? 0) + 1;
            const next = opensNext(biome);
            if (next) state.unlockedBiomes = withUnlocked(state.unlockedBiomes, next, true);
        })
        .addCase(markArenaFound, (state, action: PayloadAction<{ biome: BiomeId }>) => {
            const found = state.foundArenas ?? [];
            if (!found.includes(action.payload.biome)) {
                state.foundArenas = [...found, action.payload.biome];
            }
        })
        .addCase(requestBossTrip, (state, action: PayloadAction<{ biome: BiomeId }>) => {
            state.bossTripRequest = action.payload.biome;
        })
        .addCase(clearBossTripRequest, (state) => {
            state.bossTripRequest = null;
        })
        .addCase(
            setBiomeUnlocked,
            (state, action: PayloadAction<{ biome: BiomeId; unlocked: boolean }>) => {
                const { biome, unlocked } = action.payload;
                state.unlockedBiomes = withUnlocked(state.unlockedBiomes, biome, unlocked);
            }
        )
        .addCase(
            setBossKilled,
            (state, action: PayloadAction<{ biome: BiomeId; killed: boolean }>) => {
                const { biome, killed } = action.payload;
                if (killed) state.bossKills[biome] = Math.max(1, state.bossKills[biome] ?? 0);
                else delete state.bossKills[biome];
            }
        );
};
