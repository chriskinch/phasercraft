import { createAction, PayloadAction } from "@reduxjs/toolkit";
import remove from "lodash/remove";
import type { LootItem } from "@/types/game";
import { appliedStatValue } from "@/lib/statConversion";
import { syncStats } from "./state";
import type { GameState } from "./state";
import type { ActionReducerMapBuilder } from "@reduxjs/toolkit";

export const equipLoot = createAction("EQUIP_LOOT", (loot: LootItem) => ({
    payload: { loot },
}));

export const selectLoot = createAction("SELECT_LOOT", (loot: LootItem) => ({
    payload: { loot },
}));

export const unequipLoot = createAction("UNEQUIP_LOOT", (loot: LootItem) => ({
    payload: { loot },
}));

export const addGearCases = (builder: ActionReducerMapBuilder<GameState>): void => {
    builder
        .addCase(equipLoot, (state, action: PayloadAction<{ loot: LootItem }>) => {
            const {
                loot,
                loot: { stats },
            } = action.payload;
            (state.equipment as Record<string, LootItem | null>)[action.payload.loot.set] = loot;
            remove(state.inventory, (l) => l.id === loot.id);
            stats.map((s) => {
                const current = state.base_stats[s.name];
                if (typeof current === "number") {
                    state.base_stats[s.name] = current + appliedStatValue(s.name, s.value);
                }
            });
            syncStats(state);
        })
        .addCase(selectLoot, (state, action: PayloadAction<{ loot: LootItem }>) => {
            state.selected = action.payload.loot;
        })
        .addCase(unequipLoot, (state, action: PayloadAction<{ loot: LootItem }>) => {
            const {
                loot,
                loot: { stats },
            } = action.payload;
            (state.equipment as Record<string, LootItem | null>)[loot.set] = null;
            state.inventory.push(loot);
            stats.map((s) => {
                const current = state.base_stats[s.name];
                if (typeof current === "number") {
                    state.base_stats[s.name] = current - appliedStatValue(s.name, s.value);
                }
            });
            syncStats(state);
        });
};
