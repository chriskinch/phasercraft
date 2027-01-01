import { createAction, PayloadAction } from "@reduxjs/toolkit";
import mergeWith from "lodash/mergeWith";
import { PASSIVE_TYPES } from "@/types/game";
import type { PlayerStats, ResourceStats } from "@/types/game";
import { ASCENSION_LEVEL } from "@/config/classes";
import { clampXp, MAX_PLAYER_LEVEL, xpForLevel, xpToReachLevel } from "@/lib/playerLevel";
import { fitPassiveLoadout } from "@/lib/passiveStatus";
import { withLevelStats } from "@/lib/levelStats";
import { RESPEC_COST } from "@/lib/ascensionAltar";
import type { PlayerName } from "@entities/Player/AssignClass";
import { seedAbilities, applyAscend, applyRespec, deriveStats } from "./state";
import type { Level, GameState } from "./state";
import type { ActionReducerMapBuilder } from "@reduxjs/toolkit";

export const addXP = createAction("ADD_XP", (value: number) => ({
    payload: { value },
}));

export const selectCharacter = createAction("SELECT_CHARACTER", (character: PlayerName) => ({
    payload: { character },
}));

// Ascend with a second class (docs/specs/ascension.md). The altar trial (step 6)
// dispatches it on a win; refused below level ASCENSION_LEVEL or if ascended.
export const ascend = createAction("ASCEND", (second: PlayerName) => ({
    payload: { second },
}));

// Swap the second class at the altar for RESPEC_COST (docs/specs/ascension.md,
// step 7b). No trial; refused unless ascended, in town and able to pay.
export const respecAscension = createAction("RESPEC_ASCENSION", (second: PlayerName) => ({
    payload: { second },
}));

// God-mode testing aid: `ascend` without the level gate. Only the God mode
// settings UI dispatches it.
// God-mode testing aid: learn every passive (keeps the order of those already
// learned, appends the rest).
export const godModeLearnAllPassives = createAction("GOD_MODE_LEARN_ALL_PASSIVES");

export const godModeAscend = createAction("GOD_MODE_ASCEND", (second: PlayerName) => ({
    payload: { second },
}));

export const setBaseStats = createAction(
    "SET_BASE_STATS",
    (base_stats: PlayerStats | Record<string, ResourceStats>) => ({
        payload: { base_stats },
    })
);

export const setLevel = createAction("SET_LEVEL", (level: Level) => ({
    payload: { level },
}));

// God-mode testing control: update total XP with the level so entering another
// scene (which derives level from XP) preserves the chosen level.
export const godModeSetLevel = createAction("GOD_MODE_SET_LEVEL", (level: number) => ({
    payload: { level },
}));

export const setStats = createAction(
    "SET_STATS",
    (stats: PlayerStats | Record<string, ResourceStats>) => ({
        payload: { stats },
    })
);

export const updateBaseStats = createAction(
    "UPDATE_BASE_STATS",
    (base_stats: Partial<PlayerStats>) => ({
        payload: { base_stats },
    })
);

export const updateStats = createAction("UPDATE_STATS", (stats: Partial<PlayerStats>) => ({
    payload: { stats },
}));

export const addCharacterCases = (builder: ActionReducerMapBuilder<GameState>): void => {
    builder
        .addCase(addXP, (state, action: PayloadAction<{ value: number }>) => {
            // XP past the level cap (100) is discarded.
            state.xp = clampXp(state.xp + action.payload.value);
        })
        .addCase(ascend, (state, action: PayloadAction<{ second: PlayerName }>) => {
            applyAscend(state, action.payload.second, false);
        })
        .addCase(godModeAscend, (state, action: PayloadAction<{ second: PlayerName }>) => {
            applyAscend(state, action.payload.second, true);
        })
        .addCase(respecAscension, (state, action: PayloadAction<{ second: PlayerName }>) => {
            applyRespec(state, action.payload.second);
        })
        .addCase(selectCharacter, (state, action: PayloadAction<{ character: PlayerName }>) => {
            const { character } = action.payload;
            // A different character means a new game: seed its class kit. Loading a
            // save dispatches loadGame and then selectCharacter with the same
            // character, so the loaded abilities are kept.
            // A new game also starts not ascended.
            const fresh =
                state.character !== character
                    ? { ...seedAbilities(character), ascension: null, explored: {}, hintsSeen: [] }
                    : {};
            return { ...state, showUi: false, ...action.payload, ...fresh };
        })
        .addCase(
            setBaseStats,
            (
                state,
                action: PayloadAction<{ base_stats: PlayerStats | Record<string, ResourceStats> }>
            ) => {
                state.base_stats = {
                    ...state.base_stats,
                    ...(action.payload.base_stats as Partial<PlayerStats>),
                };
                deriveStats(state);
            }
        )
        .addCase(setLevel, (state, action: PayloadAction<{ level: Level }>) => {
            const changed = state.level?.currentLevel !== action.payload.level.currentLevel;
            state.level = action.payload.level;
            // Level gains are part of the derived stats (withLevelStats).
            if (changed) deriveStats(state);
        })
        .addCase(godModeLearnAllPassives, (state) => {
            if (!state.character) return;
            const missing = PASSIVE_TYPES.filter((id) => !state.learnedPassives.includes(id));
            if (missing.length) state.learnedPassives.push(...missing);
        })
        .addCase(godModeSetLevel, (state, action) => {
            if (!state.character || !Number.isFinite(action.payload.level)) return;
            const currentLevel = Math.min(
                MAX_PLAYER_LEVEL,
                Math.max(1, Math.trunc(action.payload.level))
            );
            state.xp = xpToReachLevel(currentLevel);
            state.level = { currentLevel, xpRemaining: 0, toNextLevel: xpForLevel(currentLevel) };
            deriveStats(state);
            // A lower level can re-lock passive slots: refit the loadout as on load.
            const fitted = fitPassiveLoadout(state.passiveLoadout, currentLevel);
            if (fitted.some((id, i) => id !== state.passiveLoadout[i])) {
                state.passiveLoadout = fitted;
            }
        })
        .addCase(
            setStats,
            (
                state,
                action: PayloadAction<{ stats: PlayerStats | Record<string, ResourceStats> }>
            ) => {
                state.stats = { ...state.stats, ...(action.payload.stats as Partial<PlayerStats>) };
            }
        )
        .addCase(updateStats, (state, action: PayloadAction<{ stats: Partial<PlayerStats> }>) => {
            mergeWith(state.stats, action.payload.stats, (o: number, s: number) => o + s);
        });
};
