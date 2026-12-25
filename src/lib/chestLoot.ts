import { lootDifficulty } from "@helpers/levelBands";
import enemyTypes from "@config/enemies";
import {
    MINIBOSS_PINNED_LOOT,
    MINIBOSS_SCALING,
    promoteToMiniboss,
    scaleLootTable,
} from "@config/area";
import { boostLootTable } from "@/lib/lootRarity";
import type { EnemyConfig, EnemyType, LootDropRate, LootTable } from "@/types/game";

// Chests (#1097): opened once per run, their loot spilling through the same
// drop pipeline as a kill. A small chest rolls like one of the area's
// creatures; a large one (the Hoard) like that creature's miniboss, its
// one-off special pinned. Both scale with distance like the creature would,
// and both are worth well over the kill they roll as (CHEST_LOOT).

export type ChestSize = "small" | "large";

// A `chest-spot` places a bonus small chest this often per run, unless its
// `chance` property says otherwise.
export const CHEST_SPOT_CHANCE = 0.25;

/** The loot a chest drops, in the shape `dropLoot` takes. */
export interface ChestLoot {
    loot_table: LootTable;
    coin_multiplier: number;
    tier: number;
    boss: boolean;
    species: EnemyType;
}

// How much better a chest is than the kill it rolls as. A small chest is
// `loot` kills' worth of drops, each coin worth `coin` × more, plus one
// guaranteed treasure picked by `treasure` weight. A large chest is the
// miniboss's table with its drops × `loot` and coins worth × `coin` more,
// `pinned` of each of the miniboss's one-off drops (special, scroll, passive,
// schematic) and a `soulPrism` (drops × 100) chance of a Soul Prism.
export const CHEST_LOOT = {
    small: {
        loot: 5,
        coin: 3,
        treasure: { scroll: 40, passive: 30, schematic: 20, special: 10 },
    },
    large: { loot: 2, coin: 2, pinned: 2, soulPrism: 2 },
} as const satisfies {
    small: { loot: number; coin: number; treasure: Partial<Record<LootDropRate["name"], number>> };
    large: { loot: number; coin: number; pinned: number; soulPrism: number };
};

/** A small chest's guaranteed treasure, picked by CHEST_LOOT weight. */
export function chestTreasure(random: () => number = Math.random): LootDropRate["name"] {
    const entries = Object.entries(CHEST_LOOT.small.treasure) as [LootDropRate["name"], number][];
    const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
    let roll = random() * total;
    for (const [name, weight] of entries) {
        roll -= weight;
        if (roll < 0) return name;
    }
    return entries[entries.length - 1]![0];
}

/**
 * The loot of a `size` chest standing at `difficulty`, rolled as `species`:
 * a regular kill's table (small) or its miniboss's (large), made richer by
 * CHEST_LOOT, with the rarer entries boosted by difficulty and coins worth
 * `difficulty` × more, exactly as BiomeScene spawns that creature. `random`
 * picks a small chest's treasure.
 */
export function chestLoot(
    size: ChestSize,
    species: EnemyType,
    difficulty: number,
    random: () => number = Math.random
): ChestLoot {
    const base = enemyTypes[species] as EnemyConfig;
    const tier = base.tier ?? 1;
    if (size === "large") {
        const { loot, coin, pinned, soulPrism } = CHEST_LOOT.large;
        const miniboss = promoteToMiniboss(species).loot_table.map((item) => {
            if (item.name === "soul-prism") return { ...item, rate: soulPrism };
            if (MINIBOSS_PINNED_LOOT.has(item.name)) return { ...item, rate: item.rate * pinned };
            return {
                ...item,
                rate: Math.round(item.rate * loot),
                bonus: Math.round(item.bonus * loot),
            };
        });
        return {
            loot_table: boostLootTable(miniboss, lootDifficulty(difficulty), MINIBOSS_PINNED_LOOT),
            coin_multiplier: MINIBOSS_SCALING.coin_multiplier * coin * difficulty,
            tier,
            boss: true,
            species,
        };
    }
    const { loot, coin } = CHEST_LOOT.small;
    return {
        loot_table: [
            ...boostLootTable(scaleLootTable(base.loot_table, loot), lootDifficulty(difficulty)),
            { name: chestTreasure(random), rate: 100, bonus: 0 },
        ],
        coin_multiplier: base.coin_multiplier * coin * difficulty,
        tier,
        boss: false,
        species,
    };
}

/** Which of the area's creatures a chest rolls its loot as. */
export function chestSpecies(
    pool: readonly EnemyType[],
    random: () => number = Math.random
): EnemyType {
    if (!pool.length) throw new Error("chestSpecies: empty creature pool");
    return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))] as EnemyType;
}

/** A Tiled object, as Phaser parses it from the map's object layer. */
export interface ChestMapObject {
    name: string;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    properties?: Array<{ name: string; value: unknown }>;
}

/** A chest to place this run: its base's top-left in world px. */
export interface ChestPlacement {
    id: string;
    size: ChestSize;
    x: number;
    y: number;
}

const property = (object: ChestMapObject, name: string): unknown =>
    object.properties?.find((p) => p.name === name)?.value;

/** A `chest` object's `size` property: "large", else small. */
export const chestSize = (value: unknown): ChestSize => (value === "large" ? "large" : "small");

/**
 * The chests of this run, from the map's `POI` object layer: every `chest`
 * (its `size` property), plus a small chest at each `chest-spot` that rolls
 * under its `chance` (default CHEST_SPOT_CHANCE). Objects are in unscaled map
 * px; the object's top-left is the chest base's top-left tile.
 */
export function readChests(
    objects: readonly ChestMapObject[],
    scale: number,
    random: () => number = Math.random
): ChestPlacement[] {
    const placements: ChestPlacement[] = [];
    objects.forEach((object, index) => {
        let size: ChestSize;
        if (object.name === "chest") {
            size = chestSize(property(object, "size"));
        } else if (object.name === "chest-spot") {
            const chance = property(object, "chance");
            const odds = typeof chance === "number" ? chance : CHEST_SPOT_CHANCE;
            if (!(random() < odds)) return;
            size = "small";
        } else {
            return;
        }
        placements.push({
            id: `chest-${index}`,
            size,
            x: (object.x ?? 0) * scale,
            y: (object.y ?? 0) * scale,
        });
    });
    return placements;
}
