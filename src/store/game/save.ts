import { createAction, PayloadAction } from "@reduxjs/toolkit";
import { INITIAL_RECIPES } from "@/types/game";
import { isKnownClass } from "@/lib/classKits";
import { clampXp } from "@/lib/playerLevel";
import { migrateArmoryRestock } from "@/lib/armoryRestock";
import { migrateBestiary } from "@/lib/bestiary";
import { migrateBossKills, migrateFoundArenas, migrateUnlockedBiomes } from "@/lib/biomeUnlocks";
import { migrateHintsSeen, seenFromHoldings } from "@/lib/firstHints";
import { migrateHaul, migrateTrip } from "@/lib/haul";
import { BIOME_IDS, type BiomeId } from "@/scenes/biomes/biomes";
import { migrateQuests, questsFromSave } from "@/lib/questBoard";
import {
    freshMerchant,
    migrateSchematics,
    migrateAbilities,
    migrateAscension,
    syncAscendedStats,
    deriveStats,
} from "./state";
import type { GameState } from "./state";
import type { ActionReducerMapBuilder } from "@reduxjs/toolkit";

const isBiome = (id: unknown): id is BiomeId => BIOME_IDS.includes(id as BiomeId);

export const loadGame = createAction("LOAD_GAME", (state: Partial<GameState>) => ({
    payload: { state },
}));

// Puts back a game held in memory exactly as it was (the playtest's real
// game, #1151), unlike loadGame, which migrates and resets run state. Only the
// one-shot requests are cleared, so restoring never triggers a stale travel.
export const restoreGame = createAction("RESTORE_GAME", (state: GameState) => ({
    payload: { state },
}));

export const setSaveSlot = createAction("SET_SAVE_SLOT", (saveSlot: string) => ({
    payload: { saveSlot },
}));

export const addSaveCases = (builder: ActionReducerMapBuilder<GameState>): void => {
    builder
        .addCase(loadGame, (state, action: PayloadAction<{ state: Partial<GameState> }>) => {
            // Migration: pre-overhaul saves stored components as individual
            // `crafting`-category LootItems inside `inventory`, plus a now-removed
            // `crafting` slice. Discard both (maintainer-confirmed) and guarantee the
            // new `components` slice exists. Only `category === "crafting"` items are
            // dropped, so gear is never touched. Never throws on a partial save.
            //
            // Migration: saves written before the wave mechanic was removed carry
            // a `wave` counter, and saves from before the kill count was removed
            // (#594) carry `enemiesRemaining`/`bossActive`. All were run state the
            // scene overwrote on entry, so drop them.
            const loaded = action.payload.state as GameState & {
                crafting?: unknown;
                wave?: unknown;
                enemiesRemaining?: unknown;
                bossActive?: unknown;
            };
            const inventory = (loaded.inventory ?? []).filter(
                (item) => item.category !== "crafting"
            );
            delete loaded.crafting;
            delete loaded.wave;
            delete loaded.enemiesRemaining;
            delete loaded.bossActive;
            const character = isKnownClass(loaded.character) ? loaded.character : null;
            // Saves written before ascension (or with a bad field) load not ascended.
            const ascension = migrateAscension(character, loaded.ascension);
            const next = {
                ...loaded,
                inventory,
                // A save holding XP past the level cap loads at the cap.
                ...(typeof loaded.xp === "number" ? { xp: clampXp(loaded.xp) } : {}),
                components: loaded.components ?? [],
                // Saves written before the Blacksmith carry no recipe list. Seed
                // them with the starters rather than an empty set, so an existing
                // character isn't locked out of crafting until a schematic drops.
                recipes: loaded.recipes ?? [...INITIAL_RECIPES],
                // Saves written before special items (Step 4d) own none.
                specials: loaded.specials ?? {},
                // Saves written before the minimap have explored nothing.
                explored: loaded.explored ?? {},
                // Saves written before biome unlocks (#1155) keep every biome.
                unlockedBiomes: migrateUnlockedBiomes(loaded.unlockedBiomes),
                bossKills: migrateBossKills(loaded.bossKills),
                // Saves from before the death haul (#1164) have neither.
                trip: migrateTrip(loaded.trip),
                haul: migrateHaul(loaded.haul, isBiome),
                // Saves written before biome bosses (#1156) have found no arena.
                foundArenas: migrateFoundArenas(loaded.foundArenas),
                // Saves from before the quest board start with what they show
                // they have met marked done, unpaid (#1165).
                quests:
                    migrateQuests(loaded.quests) ??
                    questsFromSave({
                        bestiary: loaded.bestiary,
                        equipped: Object.values(loaded.equipment ?? {}).some(Boolean),
                        learnedPassives: (loaded.learnedPassives ?? []).length,
                        topSpellLevel: Math.max(
                            0,
                            ...Object.values(loaded.learnedSpells ?? {}).map((l) => Number(l) || 0)
                        ),
                        bossKills: loaded.bossKills ?? {},
                    }),
                // Saves written before held schematics own none; bad entries drop.
                schematics: migrateSchematics(loaded.schematics),
                // Transient: a request captured mid-save would teleport the
                // player on load.
                travelRequest: null,
                trialRequest: null,
                debugSpawnRequest: null,
                bossTripRequest: null,
                // Ephemeral shop stock — loading a save is a reset, so the
                // Merchant starts fresh rather than restoring any saved stock.
                merchant: freshMerchant(),
                // Saves written before restock costs start fresh.
                armoryRestock: migrateArmoryRestock(loaded.armoryRestock),
                arcanumTab: "merge",
                // Transient: banes belong to the run that applied them.
                playerBanes: [],
                playerBoons: [],
                playerStacks: [],
                // Saves written before the bestiary (#636) have seen nothing.
                bestiary: migrateBestiary(loaded.bestiary),
                // Saves written before abilities get the class kit at L1 and the
                // kit loadout; unknown spell ids are dropped.
                ascension,
                ...migrateAbilities(
                    character,
                    ascension,
                    loaded as unknown as Record<string, unknown>
                ),
            } as GameState;
            // Saves written before first-time hints (#1163) count what they
            // already hold as seen.
            next.hintsSeen = migrateHintsSeen(loaded.hintsSeen) ?? seenFromHoldings(next);
            syncAscendedStats(next);
            // Saved stats may predate the loaded passives (or carry a boon).
            deriveStats(next);
            return next;
        })
        .addCase(restoreGame, (_state, action: PayloadAction<{ state: GameState }>) => ({
            ...action.payload.state,
            travelRequest: null,
            trialRequest: null,
            debugSpawnRequest: null,
            bossTripRequest: null,
        }))
        .addCase(setSaveSlot, (state, action: PayloadAction<{ saveSlot: string }>) => {
            state.saveSlot = action.payload.saveSlot;
        });
};
