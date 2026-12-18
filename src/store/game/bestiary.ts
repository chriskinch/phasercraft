import { createAction, PayloadAction } from "@reduxjs/toolkit";
import { isBestiaryId } from "@/lib/bestiary";
import type { GameState } from "./state";
import type { ActionReducerMapBuilder } from "@reduxjs/toolkit";

// A non-minion kill of bestiary entry `id` (#636): a species, or its miniboss
// (`miniboss:<species>`). Unknown ids are ignored.
export const recordKill = createAction("RECORD_KILL", (id: string) => ({
    payload: { id },
}));

// The player picked up `drop` (a loot-table entry name) from bestiary entry `id`.
export const recordDrop = createAction("RECORD_DROP", (id: string, drop: string) => ({
    payload: { id, drop },
}));

export const addLoot = createAction("ADD_LOOT", (id: string) => ({
    payload: { id },
}));

export const addBestiaryCases = (builder: ActionReducerMapBuilder<GameState>): void => {
    builder
        .addCase(recordKill, (state, action: PayloadAction<{ id: string }>) => {
            const { id } = action.payload;
            if (!isBestiaryId(id)) return;
            const entry = (state.bestiary[id] ??= { kills: 0, seenDrops: [] });
            entry.kills += 1;
        })
        .addCase(recordDrop, (state, action: PayloadAction<{ id: string; drop: string }>) => {
            const { id, drop } = action.payload;
            if (!isBestiaryId(id)) return;
            const entry = (state.bestiary[id] ??= { kills: 0, seenDrops: [] });
            if (!entry.seenDrops.includes(drop)) entry.seenDrops.push(drop);
        })
        .addCase(addLoot, (state, action: PayloadAction<{ id: string }>) => {
            const loot = state.loot.find((l) => l.id === action.payload.id);
            if (loot) {
                state.inventory.push(loot);
            }
        });
};
