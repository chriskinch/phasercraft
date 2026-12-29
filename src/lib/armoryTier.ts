import { isUnlocked } from "@/lib/biomeUnlocks";
import type { BiomeId } from "@/scenes/biomes/biomes";

// Armory stock follows the biomes the player has opened (#1153, gear tier by
// band): Forest only rolls up to rare, the Desert adds epic, the Tundra adds
// legendary. Sent with a restock as the armory API's `ceiling`; saves from
// before biome locks have every biome open, so they keep today's odds.
export type ArmoryCeiling = "rare" | "epic" | "legendary";

/** The best quality a restock may roll for a player with `unlocked` biomes. */
export function armoryCeiling(unlocked: readonly BiomeId[]): ArmoryCeiling {
    if (isUnlocked(unlocked, "tundra")) return "legendary";
    if (isUnlocked(unlocked, "desert")) return "epic";
    return "rare";
}
