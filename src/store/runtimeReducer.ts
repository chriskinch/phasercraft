import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { PassiveType, SlotState, SpellType } from "@/types/game";
import type { PassivePickerFilters } from "@/lib/passiveStatus";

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
    // Passives learned this session and not yet tapped in the passive picker
    // (its purple "New" pill). Session-only by design: not saved, so a reload
    // clears it.
    newPassives: PassiveType[];
    // Passive picker filters (both off = show only passives that would work
    // now). Session-only like newPassives: a reload resets them.
    passiveFilters: PassiveFilters;
}

export type PassiveFilters = PassivePickerFilters;

const initialState: RuntimeState = {
    abilityStates: {},
    poiPrompt: null,
    poiRequest: null,
    newPassives: [],
    passiveFilters: { allSchools: false, needsAbility: false },
};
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
        markPassivesNew(state, { payload }: PayloadAction<PassiveType[]>) {
            for (const id of payload) {
                if (!state.newPassives.includes(id)) state.newPassives.push(id);
            }
        },
        markPassiveSeen(state, { payload }: PayloadAction<PassiveType>) {
            state.newPassives = state.newPassives.filter((id) => id !== payload);
        },
        clearNewPassives(state) {
            state.newPassives = [];
        },
        setPassiveFilter(
            state,
            { payload }: PayloadAction<{ filter: keyof PassiveFilters; on: boolean }>
        ) {
            state.passiveFilters[payload.filter] = payload.on;
        },
    },
});

export const {
    setAbilityState,
    setPoiPrompt,
    requestPoi,
    clearPoiRequest,
    markPassivesNew,
    markPassiveSeen,
    clearNewPassives,
    setPassiveFilter,
} = runtime.actions;
export const runtimeReducer = runtime.reducer;
