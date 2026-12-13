import type { Scene } from "phaser";
import Coin from "@entities/Loot/Coin";
import Gem from "@entities/Loot/Gem";
import Special from "@entities/Loot/Special";
import SealedScroll from "@entities/Loot/SealedScroll";
import PassiveScroll from "@entities/Loot/PassiveScroll";
import { dropSchematic } from "@entities/Loot/Schematic";
import Crafting from "@entities/Loot/Crafting";
import { isSpecies } from "@/lib/bestiary";
import { specialById } from "@/types/game";
import type { LootTable } from "@/types/game";

// The loot drop pipeline: a loot table rolled into drop names, each spawned on
// the ground where it fell. Shared by creature kills (Enemy.dropLoot) and
// chests (#1097), so both spill the same way.

/** Who or what the loot falls from. */
export interface DropContext {
    scene: Scene;
    x: number;
    y: number;
    // Bestiary entry credited with each drop (#636); none for a chest.
    entry?: string;
    // Species whose scroll schools a sealed scroll rolls from.
    species?: string;
    // A boss or miniboss: scrolls are the player's schools, passives epic+.
    boss: boolean;
    difficulty: number;
    // Species tier: weights a schematic's recipe.
    tier: number;
    coin_multiplier: number;
}

/**
 * Rolls a loot table into drop names. `rate` is drops × 100: the whole hundreds
 * are guaranteed and the remainder is the chance of one more; a 25% bonus roll
 * adds up to `bonus` on top of any drop.
 */
export function rollLoot(table: LootTable, random: () => number = Math.random): string[] {
    return table.flatMap((item) => {
        const whole = Math.floor(item.rate / 100);
        const isChance = (item.rate % 100) / 100 > random();

        const isBonus = random() < 0.25 && (whole > 0 || isChance);
        const bonus = Math.round(random() * item.bonus);

        const drop = whole + (isChance ? 1 : 0) + (isBonus ? bonus : 0);

        return Array<string>(drop).fill(item.name);
    });
}

/** Spawns one drop `name` at the context's position. */
export function spawnDrop(name: string, context: DropContext): unknown {
    const { scene, x, y, entry, species, boss, difficulty, tier, coin_multiplier } = context;
    const at = { scene, x, y, ...(entry !== undefined && { source: { entry, drop: name } }) };
    switch (name) {
        case "coin":
            return new Coin({ ...at, coin_multiplier });
        case "gem":
            return new Gem({ ...at, coin_multiplier });
        // Explicit cases: `default` routes any other name to Crafting.
        case "special":
            return new Special(at);
        case "soul-prism":
            return new Special({ ...at, id: "soul-prism" });
        // A sealed scroll of one of the species' schools (#1061); a
        // boss's is always one of the player's schools.
        case "scroll":
            return new SealedScroll({
                ...at,
                species: species !== undefined && isSpecies(species) ? species : undefined,
                boss,
            });
        // Tier rolled at the dropper's difficulty; bosses roll epic+ (#894).
        case "passive":
            return new PassiveScroll({ ...at, difficulty, boss });
        case "schematic":
            return dropSchematic({ ...at, tier, coin_multiplier });
        default:
            // A special named outright (#635): a summoner's own biome special.
            if (specialById(name)) return new Special({ ...at, id: name });
            return new Crafting({ ...at, key: name });
    }
}

/** Rolls `table` and spills every drop at the context's position. */
export function dropLoot(
    table: LootTable,
    context: DropContext,
    random: () => number = Math.random
): void {
    rollLoot(table, random).forEach((name) => spawnDrop(name, context));
}
