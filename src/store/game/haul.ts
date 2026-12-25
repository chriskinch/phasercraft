// Death haul (#1164): trips, the satchel a death drops, and recovering it.
import { createAction, PayloadAction } from "@reduxjs/toolkit";
import { BIOMES, type BiomeId } from "@/scenes/biomes/biomes";
import {
    addHaul,
    emptyHaul,
    isEmptyHaul,
    removeHaul,
    takeSnapshot,
    tripGains,
    type HaulContents,
} from "@/lib/haul";
import type { LootItem } from "@/types/game";
import type { GameState } from "./state";
import type { ActionReducerMapBuilder } from "@reduxjs/toolkit";

const isBiome = (area: string): area is BiomeId => area in BIOMES;

/**
 * Called by setCurrentArea before the area changes. Leaving town for a biome
 * starts a trip (departure snapshot). Coming back to town from a biome banks
 * it, and a satchel in the biome just left is lost: its one chance is gone.
 * A trip to any other biome leaves the satchel waiting.
 */
export function changeTrip(state: GameState, from: string, to: string): void {
    if (isBiome(to) && !isBiome(from)) {
        state.trip = takeSnapshot(state);
    } else if (to === "town" && isBiome(from) && state.trip) {
        // No trip means the player died: dropHaul already settled it.
        state.trip = null;
        if (state.haul?.biome === from) state.haul = null;
    }
}

/** The player died at (x, y): the trip's gains drop there; any old satchel is lost. */
export const dropHaul = createAction("DROP_HAUL", (x: number, y: number) => ({
    payload: { x, y },
}));

/** The player walked over the satchel in its biome. */
export const collectHaul = createAction("COLLECT_HAUL");

/** Progression tool: a test satchel at (x, y) in the current biome. */
export const dropTestHaul = createAction(
    "DROP_TEST_HAUL",
    (x: number, y: number, contents: HaulContents) => ({ payload: { x, y, contents } })
);

/** Progression tool: removes the waiting satchel. */
export const clearHaul = createAction("CLEAR_HAUL");

/** Test seam: a gear piece picked up in the field, as a drop would add it. */
export const pickUpGear = createAction("PICK_UP_GEAR", (loot: LootItem) => ({
    payload: { loot },
}));

export const addHaulCases = (builder: ActionReducerMapBuilder<GameState>): void => {
    builder
        .addCase(dropHaul, (state, action: PayloadAction<{ x: number; y: number }>) => {
            const area = state.currentArea;
            // The ascension trial keeps its own rule: no loss, no trip.
            if (!isBiome(area) || !state.trip) return;
            const gains = tripGains(state, state.trip);
            removeHaul(state, gains);
            state.haul = isEmptyHaul(gains)
                ? null
                : { ...gains, biome: area, x: action.payload.x, y: action.payload.y };
            state.trip = null;
        })
        .addCase(collectHaul, (state) => {
            const haul = state.haul;
            if (!haul || haul.biome !== state.currentArea) return;
            const { biome: _b, x: _x, y: _y, ...contents } = haul;
            addHaul(state, contents);
            state.haul = null;
        })
        .addCase(
            dropTestHaul,
            (state, action: PayloadAction<{ x: number; y: number; contents: HaulContents }>) => {
                const area = state.currentArea;
                if (!isBiome(area)) return;
                const { x, y, contents } = action.payload;
                state.haul = { ...emptyHaul(), ...contents, biome: area, x, y };
            }
        )
        .addCase(clearHaul, (state) => {
            state.haul = null;
        })
        .addCase(pickUpGear, (state, action: PayloadAction<{ loot: LootItem }>) => {
            state.inventory.push(action.payload.loot);
        });
};
