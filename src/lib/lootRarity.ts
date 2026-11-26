import { BIOME_SPECIAL_SOURCES, MONSTER_PART_SOURCES } from "@/types/game";
import type { BiomeSpecialId, LootDropRate, LootTable, MonsterPartType } from "@/types/game";

// Loot rarity by difficulty (#597): the further out and the harsher the biome,
// the more freely an enemy drops its rarer loot — rare on the forest's doorstep,
// common at the tundra's edge. Each kind of loot has a rarity; a rarity's boost
// `k` sets how hard difficulty pushes it: rate × (1 + (multiplier − 1) × k).
// Common loot is untouched; legendary climbs fastest.
//
// `legendary` (#894) is only used by the passive scroll tier roll
// (src/lib/passiveDrops.ts) for now: no loot-table entry has it, and gear
// quality rolls (LootTable.qualityRoll, schematic quality weights) never read
// these rarities.

export type LootRarity = "common" | "uncommon" | "rare" | "epic" | "legendary";

export const RARITY_BOOST: Record<LootRarity, number> = {
    common: 0,
    uncommon: 0.5,
    rare: 1,
    epic: 2,
    legendary: 3,
};

// Each rarity's colour: the gear quality colours (src/entities/Loot/*.ts), with
// uncommon as fine. The gear classes pass theirs as literals, so a test keeps
// these in step with them.
export const RARITY_COLOR: Record<LootRarity, string> = {
    common: "#bbbbbb",
    uncommon: "#00dd00",
    rare: "#0077ff",
    epic: "#9900ff",
    legendary: "#ff9900",
};

// A monster part's rarity follows its species' tier (#630): tiers 1–2 common,
// 3 uncommon, 4–5 rare, 6 epic.
export const tierRarity = (tier: number): LootRarity =>
    tier <= 2 ? "common" : tier === 3 ? "uncommon" : tier <= 5 ? "rare" : "epic";

const MONSTER_PART_RARITY = Object.fromEntries(
    Object.entries(MONSTER_PART_SOURCES).map(([type, { tier }]) => [type, tierRarity(tier)])
) as Record<MonsterPartType, LootRarity>;

// Every kind of loot needs one (a test checks), so new parts (#601) declare a
// rarity and pick up the boost with no more code.
export const LOOT_RARITY: Record<LootDropRate["name"], LootRarity> = {
    coin: "common",
    scrap: "common",
    cloth: "common",
    bone: "common",
    gem: "uncommon",
    ichor: "uncommon",
    scroll: "rare",
    // Like the spell scroll; its tier roll is boosted separately (passiveDrops.ts).
    passive: "rare",
    special: "epic",
    schematic: "epic",
    ...MONSTER_PART_RARITY,
    // A summoner's own special (#635): epic, like the random `special` entry.
    ...(Object.fromEntries(Object.keys(BIOME_SPECIAL_SOURCES).map((id) => [id, "epic"])) as Record<
        BiomeSpecialId,
        LootRarity
    >),
    // Miniboss-only and pinned (MINIBOSS_PINNED_LOOT), so difficulty never boosts it.
    "soul-prism": "epic",
};

/** The boost of a rarity with boost `k` at `multiplier`: 1 + (multiplier − 1) × k. */
export const rarityBoostAt = (k: number, multiplier: number): number => 1 + (multiplier - 1) * k;

/** How much a drop of `name` is boosted at `multiplier` (1 at multiplier 1). */
export function rarityBoost(name: LootDropRate["name"], multiplier: number): number {
    return rarityBoostAt(RARITY_BOOST[LOOT_RARITY[name]], multiplier);
}

/**
 * The loot table an enemy at `multiplier` drops from: each entry's `rate` (and
 * its `bonus`, as `scaleLootTable` does) × its rarity's boost, rounded. Entries
 * named in `pinned` are left as they are — a miniboss's one guaranteed special
 * and scroll stay one. At multiplier 1 the table is returned unchanged.
 */
export function boostLootTable(
    table: LootTable,
    multiplier: number,
    pinned: ReadonlySet<LootDropRate["name"]> = new Set()
): LootTable {
    return table.map((item) => {
        if (pinned.has(item.name)) return item;
        const boost = rarityBoost(item.name, multiplier);
        return {
            ...item,
            rate: Math.round(item.rate * boost),
            bonus: Math.round(item.bonus * boost),
        };
    });
}
