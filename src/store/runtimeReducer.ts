import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { SlotState, SpellType } from "@/types/game";

// Label on a town POI's action button (#771).
export type PoiActionLabel = "Enter" | "Travel";

// The POI action button the town scene wants shown: which POI, its label and
// where to draw it, in CSS px from the top-left of the game canvas (centred
// just above the POI zone).
export interface PoiPrompt {
    poi: string;
    label: PoiActionLabel;
    x: number;
    y: number;
}

// Scene-owned UI state. saveStorage persists only the game slice.
export interface RuntimeState {
    abilityStates: Partial<Record<SpellType, SlotState>>;
    // Published by TownScene while the player stands on a usable POI.
    poiPrompt: PoiPrompt | null;
    // Written by the React button on tap; TownScene acts on it and clears it.
    poiRequest: string | null;
}

const initialState: RuntimeState = { abilityStates: {}, poiPrompt: null, poiRequest: null };
const runtime = createSlice({
    name: "runtime",
    initialState,
    reducers: {
        setAbilityState(state, { payload }: PayloadAction<{ spell: SpellType; state: SlotState }>) {
            if (payload.state === "primary") delete state.abilityStates[payload.spell];
            else state.abilityStates[payload.spell] = payload.state;
        },
        setPoiPrompt(state, { payload }: PayloadAction<PoiPrompt | null>) {
            state.poiPrompt = payload;
        },
        requestPoi(state, { payload }: PayloadAction<string>) {
            state.poiRequest = payload;
        },
        clearPoiRequest(state) {
            state.poiRequest = null;
        },
    },
});

export const { setAbilityState, setPoiPrompt, requestPoi, clearPoiRequest } = runtime.actions;
export const runtimeReducer = runtime.reducer;
