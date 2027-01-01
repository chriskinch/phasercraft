import { createAction, PayloadAction } from "@reduxjs/toolkit";
import pull from "lodash/pull";
import type { EnemyType } from "@/types/game";
import { isKnownClass } from "@/lib/classKits";
import { isUnlocked } from "@/lib/biomeUnlocks";
import type { HintKind } from "@/lib/firstHints";
import { changeTrip } from "./haul";
import type { PlayerName } from "@entities/Player/AssignClass";
import type { BiomeId } from "@/scenes/biomes/biomes";
import type { ActiveBane, ActiveBoon, ActiveStack } from "@entities/UI/baneDefs";
import type { TravelDestination, DebugSpawnRequest, GameState } from "./state";
import type { ActionReducerMapBuilder } from "@reduxjs/toolkit";

export const switchUi = createAction("SWITCH_UI", (menu: string) => ({
    payload: { menu },
}));

export const toggleFilter = createAction("TOGGLE_FILTER", (key: string) => ({
    payload: { key },
}));

export const toggleHUD = createAction("TOGGLE_HUD", (showHUD: boolean) => ({
    payload: { showHUD },
}));

export const toggleUi = createAction("TOGGLE_UI", (menu: string | undefined) => ({
    payload: { menu },
}));

export const requestTravel = createAction("REQUEST_TRAVEL", (destination: TravelDestination) => ({
    payload: { destination },
}));

export const clearTravelRequest = createAction("CLEAR_TRAVEL_REQUEST");

// Start the ascension trial with `second` as the pick (the altar's picker).
export const requestTrial = createAction("REQUEST_TRIAL", (second: PlayerName) => ({
    payload: { second },
}));

export const clearTrialRequest = createAction("CLEAR_TRIAL_REQUEST");

export const requestDebugSpawn = createAction(
    "REQUEST_DEBUG_SPAWN",
    (id: EnemyType, miniboss: boolean) => ({ payload: { id, miniboss } })
);

export const clearDebugSpawnRequest = createAction("CLEAR_DEBUG_SPAWN_REQUEST");

export const setPlayerBanes = createAction("SET_PLAYER_BANES", (banes: ActiveBane[]) => ({
    payload: { banes },
}));

export const setPlayerBoons = createAction("SET_PLAYER_BOONS", (boons: ActiveBoon[]) => ({
    payload: { boons },
}));

export const setPlayerStacks = createAction("SET_PLAYER_STACKS", (stacks: ActiveStack[]) => ({
    payload: { stacks },
}));

export const setExplored = createAction("SET_EXPLORED", (biome: BiomeId, data: string) => ({
    payload: { biome, data },
}));

export const setCurrentArea = createAction("SET_CURRENT_AREA", (area: string) => ({
    payload: { area },
}));

export const setPlayerPosition = createAction(
    "SET_PLAYER_POSITION",
    (position: { x: number; y: number }) => ({
        payload: { position },
    })
);

// First-time hints (#1163): records kinds as shown. Already-seen kinds are ignored.
export const markHintsSeen = createAction("MARK_HINTS_SEEN", (kinds: HintKind[]) => ({
    payload: { kinds },
}));

export const addSessionCases = (builder: ActionReducerMapBuilder<GameState>): void => {
    builder
        .addCase(markHintsSeen, (state, action: PayloadAction<{ kinds: HintKind[] }>) => {
            for (const kind of action.payload.kinds) {
                if (!state.hintsSeen.includes(kind)) state.hintsSeen.push(kind);
            }
        })
        .addCase(switchUi, (state, action: PayloadAction<{ menu: string }>) => {
            // Record where we navigated from so a screen's close button can send
            // the player back to the previous screen instead of closing the UI.
            return { ...state, previousMenu: state.menu, ...action.payload };
        })
        .addCase(toggleFilter, (state, action: PayloadAction<{ key: string }>) => {
            const { key } = action.payload;
            key
                ? state.filters.includes(key)
                    ? pull(state.filters, key)
                    : state.filters.push(key)
                : (state.filters = []);
        })
        .addCase(toggleHUD, (state, action: PayloadAction<{ showHUD: boolean }>) => {
            return { ...state, ...action.payload };
        })
        .addCase(toggleUi, (state, action: PayloadAction<{ menu: string | undefined }>) => {
            return { ...state, showUi: !state.showUi, ...action.payload };
        })
        .addCase(
            requestTravel,
            (state, action: PayloadAction<{ destination: TravelDestination }>) => {
                const { destination } = action.payload;
                // A locked biome is refused (#1155): the request never reaches the town.
                if (
                    destination !== "town" &&
                    !isUnlocked(state.unlockedBiomes ?? [], destination)
                ) {
                    return;
                }
                state.travelRequest = destination;
            }
        )
        .addCase(clearTravelRequest, (state) => {
            state.travelRequest = null;
        })
        .addCase(requestTrial, (state, action: PayloadAction<{ second: PlayerName }>) => {
            if (isKnownClass(action.payload.second)) state.trialRequest = action.payload.second;
        })
        .addCase(clearTrialRequest, (state) => {
            state.trialRequest = null;
        })
        .addCase(requestDebugSpawn, (state, action: PayloadAction<DebugSpawnRequest>) => {
            state.debugSpawnRequest = action.payload;
        })
        .addCase(clearDebugSpawnRequest, (state) => {
            state.debugSpawnRequest = null;
        })
        .addCase(setPlayerBanes, (state, action: PayloadAction<{ banes: ActiveBane[] }>) => {
            state.playerBanes = action.payload.banes;
        })
        .addCase(setPlayerStacks, (state, action: PayloadAction<{ stacks: ActiveStack[] }>) => {
            state.playerStacks = action.payload.stacks;
        })
        .addCase(setPlayerBoons, (state, action: PayloadAction<{ boons: ActiveBoon[] }>) => {
            state.playerBoons = action.payload.boons;
        })
        .addCase(setExplored, (state, action: PayloadAction<{ biome: BiomeId; data: string }>) => {
            state.explored[action.payload.biome] = action.payload.data;
        })
        .addCase(setCurrentArea, (state, action: PayloadAction<{ area: string }>) => {
            changeTrip(state, state.currentArea, action.payload.area);
            state.currentArea = action.payload.area;
        })
        .addCase(
            setPlayerPosition,
            (state, action: PayloadAction<{ position: { x: number; y: number } }>) => {
                state.playerPosition = action.payload.position;
            }
        );
};
