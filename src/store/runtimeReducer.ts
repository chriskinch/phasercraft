import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { SlotState, SpellType } from "@/types/game";

// Scene-owned UI state. saveStorage persists only the game slice.
export interface RuntimeState {
    abilityStates: Partial<Record<SpellType, SlotState>>;
}

const initialState: RuntimeState = { abilityStates: {} };
const runtime = createSlice({
    name: "runtime",
    initialState,
    reducers: {
        setAbilityState(state, { payload }: PayloadAction<{ spell: SpellType; state: SlotState }>) {
            if (payload.state === "primary") delete state.abilityStates[payload.spell];
            else state.abilityStates[payload.spell] = payload.state;
        },
    },
});

export const { setAbilityState } = runtime.actions;
export const runtimeReducer = runtime.reducer;
