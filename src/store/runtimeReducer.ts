import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { PassiveType, SlotState, SpellType } from "@/types/game";
import { loadGame } from "./game/save";
import type { GameState } from "./game/state";
import type { BiomeId } from "@/scenes/biomes/biomes";
import { freshPacingLog, tickPacing, type PacingLog } from "@/lib/pacingLog";
import type { HintKind } from "@/lib/firstHints";

// Label on a POI's action button: town POIs (#771), biome chests (#1097).
export type PoiActionLabel = "Enter" | "Travel" | "Open";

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
    // Published by TownScene while the player stands on a usable POI, and by
    // BiomeScene beside a closed chest.
    poiPrompt: PoiPrompt | null;
    // Written by the React button on tap; TownScene acts on it and clears it.
    poiRequest: string | null;
    // Passives learned this session and not yet tapped in the passive picker
    // (its purple "New" pill). Session-only by design: not saved, so a reload
    // clears it.
    newPassives: PassiveType[];
    // Passive picker "Show all": also lists in-school passives not yet
    // learned. Session-only like newPassives: a reload resets it.
    passiveShowAll: boolean;
    // The dash's cooldown for the HUD (#1168): wall-clock ms when it is ready
    // again, and the cooldown's length. Null before the first dash.
    dashCooldown: { readyAt: number; cooldownMs: number } | null;
    // Bumped by the HUD's dash button; the player dashes along its move.
    dashRequest: number;
    // God-mode playtest (#1151): the real game, held while the player tests in
    // the sandbox slot, restored as-is when the playtest ends. Never saved.
    playtest: GameState | null;
    // Its pacing log (#1152): play time, levels reached, deaths.
    pacing: PacingLog | null;
    // First-time hints waiting to show (#1163), oldest first; the head is on
    // screen. Session-only: a hint lost to a reload is already marked seen.
    hintQueue: { id: number; kind: HintKind }[];
    nextHintId: number;
    // God-mode "Go to Area Lv" (#1152): where the next entry into `biome`
    // places the player. BiomeScene reads and clears it on create.
    goTo: { biome: BiomeId; areaLevel: number } | null;
    // The goal (#1160, Goal.id) the HUD goal line named when the player
    // minimised it; null while the line is open. Session-only: a load opens it.
    minimisedGoal: string | null;
}

const initialState: RuntimeState = {
    abilityStates: {},
    poiPrompt: null,
    poiRequest: null,
    newPassives: [],
    passiveShowAll: false,
    dashCooldown: null,
    dashRequest: 0,
    playtest: null,
    pacing: null,
    hintQueue: [],
    nextHintId: 1,
    goTo: null,
    minimisedGoal: null,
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
        setDashCooldown(
            state,
            { payload }: PayloadAction<{ readyAt: number; cooldownMs: number } | null>
        ) {
            state.dashCooldown = payload;
        },
        requestDash(state) {
            state.dashRequest += 1;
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
        setPassiveShowAll(state, { payload }: PayloadAction<boolean>) {
            state.passiveShowAll = payload;
        },
        beginPlaytest: {
            reducer(state, { payload }: PayloadAction<{ game: GameState; now: number }>) {
                state.playtest = payload.game;
                state.pacing = freshPacingLog(payload.now);
            },
            prepare: (game: GameState, now = Date.now()) => ({ payload: { game, now } }),
        },
        finishPlaytest(state) {
            state.playtest = null;
            state.pacing = null;
        },
        resetPacing(state, { payload }: PayloadAction<number>) {
            if (state.pacing) state.pacing = freshPacingLog(payload);
        },
        tickPlaytest(state, { payload }: PayloadAction<number>) {
            if (state.pacing) state.pacing = tickPacing(state.pacing, payload);
        },
        recordPlaytestLevel(state, { payload }: PayloadAction<number>) {
            state.pacing?.levels.push({ level: payload, playMs: state.pacing.playMs });
        },
        setGoTo(state, { payload }: PayloadAction<{ biome: BiomeId; areaLevel: number } | null>) {
            state.goTo = payload;
        },
        minimiseGoal(state, { payload }: PayloadAction<string>) {
            state.minimisedGoal = payload;
        },
        openGoal(state) {
            state.minimisedGoal = null;
        },
        recordPlaytestDeath(
            state,
            { payload }: PayloadAction<{ biome: string; areaLevel: number }>
        ) {
            state.pacing?.deaths.push({ ...payload, playMs: state.pacing.playMs });
        },
        queueHints(state, { payload }: PayloadAction<HintKind[]>) {
            for (const kind of payload) state.hintQueue.push({ id: state.nextHintId++, kind });
        },
        // Drops the hint on screen (by id, so a stale timer can't drop the next).
        hintDone(state, { payload }: PayloadAction<number>) {
            state.hintQueue = state.hintQueue.filter((hint) => hint.id !== payload);
        },
    },
    extraReducers: (builder) => {
        builder.addCase(loadGame, (state) => {
            state.minimisedGoal = null;
        });
    },
});

export const {
    setAbilityState,
    setPoiPrompt,
    requestPoi,
    setDashCooldown,
    requestDash,
    clearPoiRequest,
    markPassivesNew,
    markPassiveSeen,
    clearNewPassives,
    setPassiveShowAll,
    beginPlaytest,
    finishPlaytest,
    resetPacing,
    tickPlaytest,
    recordPlaytestLevel,
    recordPlaytestDeath,
    queueHints,
    hintDone,
    setGoTo,
    minimiseGoal,
    openGoal,
} = runtime.actions;
export const runtimeReducer = runtime.reducer;
