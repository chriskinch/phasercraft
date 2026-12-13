import enemyTypes from "@config/enemies.json";
import { MINIBOSS_PINNED_LOOT, MINIBOSS_SCALING, promoteToMiniboss } from "@config/area";
import { boostLootTable } from "@/lib/lootRarity";
import type { EnemyConfig, EnemyType, LootTable } from "@/types/game";

// Chests (#1097): opened once per run, their loot spilling through the same
// drop pipeline as a kill. A small chest rolls like one of the area's
// creatures; a large one (the Hoard) like that creature's miniboss, its
// one-off special pinned. Both scale with distance like the creature would.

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

/**
 * The loot of a `size` chest standing at `difficulty`, rolled as `species`:
 * a regular kill's table (small) or its miniboss's (large), with the rarer
 * entries boosted by difficulty and coins worth `difficulty` × more, exactly
 * as BiomeScene spawns that creature.
 */
export function chestLoot(size: ChestSize, species: EnemyType, difficulty: number): ChestLoot {
    const base = enemyTypes[species] as EnemyConfig;
    const tier = base.tier ?? 1;
    if (size === "large") {
        const miniboss = promoteToMiniboss(species);
        return {
            loot_table: boostLootTable(miniboss.loot_table, difficulty, MINIBOSS_PINNED_LOOT),
            coin_multiplier: MINIBOSS_SCALING.coin_multiplier * difficulty,
            tier,
            boss: true,
            species,
        };
    }
    return {
        loot_table: boostLootTable(base.loot_table, difficulty),
        coin_multiplier: base.coin_multiplier * difficulty,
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
