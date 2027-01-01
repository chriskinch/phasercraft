import { createAction, createNextState, PayloadAction } from "@reduxjs/toolkit";
import { isMiniboss } from "@/lib/bestiary";
import {
    FOREST_KILLS_NEEDED,
    FOREST_PARTS_NEEDED,
    FOREST_POIS_NEEDED,
    isForestPart,
    markDone,
    milestone,
    SPELL_LEVEL_NEEDED,
    STANDING_STONES,
    type MilestoneState,
} from "@/lib/questBoard";
import { INITIAL_RECIPES, type ComponentType, type LootItem } from "@/types/game";
import type { BiomeId } from "@/scenes/biomes/biomes";
import type { GameState } from "./state";
import type { ActionReducerMapBuilder, UnknownAction } from "@reduxjs/toolkit";

// The quest board's state (#1165). Milestones are marked done by watching the
// actions that already happen in play (a kill, a sale, an unseal...), so no
// feature has to know about the board. Paying is a board visit
// (src/store/quests.ts).

/** Progression tool: set one milestone's state. */
export const setQuest = createAction("SET_QUEST", (n: number, state: MilestoneState) => ({
    payload: { n, state },
}));

/** The board paid these milestones (rewards follow as their own actions). */
export const markQuestsPaid = createAction("MARK_QUESTS_PAID", (paid: number[]) => ({
    payload: { paid },
}));

/** A quest reward item goes straight into the bags. */
export const grantQuestItem = createAction("GRANT_QUEST_ITEM", (loot: LootItem) => ({
    payload: { loot },
}));

/** The player stepped onto a POI's landmark zone in a biome. */
export const reachLandmark = createAction("REACH_LANDMARK", (biome: BiomeId, poi: string) => ({
    payload: { biome, poi },
}));

const BOSS_MILESTONES: Partial<Record<string, number>> = { forest: 10, desert: 12, tundra: 14 };

const SALES = new Set(["SELL_LOOT", "SELL_COMPONENT", "SELL_COMPONENT_STACK"]);

const payloadOf = <T>(action: UnknownAction): T => (action as unknown as { payload: T }).payload;

// Marks milestones met by what an action did.
function track(state: GameState, action: UnknownAction): void {
    const q = state.quests;
    if (!q) return;
    if (SALES.has(action.type)) return markDone(q, 3);
    switch (action.type) {
        case "RECORD_KILL": {
            const { id } = payloadOf<{ id: string }>(action);
            if (isMiniboss(id)) markDone(q, 8);
            else if (state.currentArea === "forest") {
                q.forestKills += 1;
                if (q.forestKills >= FOREST_KILLS_NEEDED) markDone(q, 1);
            }
            return;
        }
        case "EQUIP_LOOT":
            return markDone(q, 2);
        case "UNSEAL":
            return markDone(q, 5);
        case "CRAFT_ITEM": {
            const { recipeId } = payloadOf<{ recipeId: string }>(action);
            if (!INITIAL_RECIPES.includes(recipeId)) markDone(q, 7);
            return;
        }
        // Learning a passive counts as well as the Arcanum's Attune: an old save
        // with a learned passive has met this one too (questsFromSave).
        case "ATTUNE_PASSIVE_SCROLL":
        case "READ_PASSIVE_SCROLL":
            return markDone(q, 9);
        case "RECORD_BOSS_KILL":
        case "SET_BOSS_KILLED": {
            const { biome, killed } = payloadOf<{ biome: string; killed?: boolean }>(action);
            const n = BOSS_MILESTONES[biome];
            if (n && killed !== false) markDone(q, n);
            return;
        }
        case "ADD_COMPONENT": {
            const { type } = payloadOf<{ type: ComponentType }>(action);
            if (isForestPart(type) && state.unlockedBiomes.includes("desert")) {
                q.forestParts += 1;
                if (q.forestParts >= FOREST_PARTS_NEEDED) markDone(q, 11);
            }
            return;
        }
        case "COMBINE_SCROLLS": {
            // Three scrolls of `level` became one of the next.
            const { level } = payloadOf<{ level: number }>(action);
            if (level + 1 >= SPELL_LEVEL_NEEDED) markDone(q, 13);
            return;
        }
        case "READ_SCROLL": {
            const { level } = payloadOf<{ level: number }>(action);
            if (level >= SPELL_LEVEL_NEEDED) markDone(q, 13);
            return;
        }
    }
}

export const addQuestCases = (builder: ActionReducerMapBuilder<GameState>): void => {
    builder
        .addCase(setQuest, (state, action: PayloadAction<{ n: number; state: MilestoneState }>) => {
            const { n, state: to } = action.payload;
            if (!milestone(n)) return;
            if (to === "open") delete state.quests.status[n];
            else state.quests.status[n] = to;
        })
        .addCase(markQuestsPaid, (state, action: PayloadAction<{ paid: number[] }>) => {
            for (const n of action.payload.paid) if (milestone(n)) state.quests.status[n] = "paid";
        })
        .addCase(grantQuestItem, (state, action: PayloadAction<{ loot: LootItem }>) => {
            state.inventory.push(action.payload.loot);
        })
        .addCase(reachLandmark, (state, action: PayloadAction<{ biome: BiomeId; poi: string }>) => {
            const { biome, poi } = action.payload;
            if (biome !== "forest") return;
            const q = state.quests;
            if (!q.landmarks.includes(poi)) q.landmarks.push(poi);
            if (poi === STANDING_STONES) markDone(q, 4);
            if (q.landmarks.length >= FOREST_POIS_NEEDED) markDone(q, 6);
        });
};

/**
 * Marks the milestones an action met (gameReducer runs it after the action's
 * own case). Only an action that changed the game counts, so a refused sale or
 * unseal never ticks a milestone.
 */
export function trackQuests(before: GameState, after: GameState, action: UnknownAction): GameState {
    if (after === before || !after.quests) return after;
    return createNextState(after, (draft: GameState) => track(draft, action));
}
