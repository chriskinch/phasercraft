import enemyTypes from "@config/enemies.json";
import { BIOME_IDS, BIOMES } from "@/scenes/biomes/biomes";
import type { BiomeId } from "@/scenes/biomes/biomes";
import { COMPONENT_DEFS, specialById } from "@/types/game";
import type { ComponentType, EnemyType } from "@/types/game";

// The bestiary (#636): per species, how many the player has killed and which
// of its drops they have picked up. Persisted in the `bestiary` save slice.
export interface BestiaryEntry {
    kills: number;
    // Loot-table entry names ("coin", "special", "spore-cap", …), first-seen order.
    seenDrops: string[];
}
export type Bestiary = Record<string, BestiaryEntry>;

// Every species, in the order the biomes list them (forest → tundra), each once.
export const BESTIARY_SPECIES: EnemyType[] = [
    ...new Set(BIOME_IDS.flatMap((id) => BIOMES[id].enemies)),
];

export const isSpecies = (id: string): id is EnemyType => Object.hasOwn(enemyTypes, id);

// "bog-horror" → "Bog Horror".
export const speciesName = (id: string): string =>
    id
        .split("-")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ");

export const speciesBiomes = (id: EnemyType): BiomeId[] =>
    BIOME_IDS.filter((biome) => BIOMES[biome].enemies.includes(id));

// What a species can drop: its loot-table entry names, in table order.
export const speciesDrops = (id: EnemyType): string[] =>
    enemyTypes[id].loot_table.map((entry) => entry.name);

// The species the player has seen drop `name`, in bestiary order.
export const revealedSources = (bestiary: Bestiary, name: string): EnemyType[] =>
    BESTIARY_SPECIES.filter((id) => bestiary[id]?.seenDrops.includes(name));

const isComponent = (name: string): name is ComponentType => Object.hasOwn(COMPONENT_DEFS, name);

const DROP_NAMES: Record<string, string> = {
    coin: "Coins",
    gem: "Gems",
    special: "Special item",
    scroll: "Spell scroll",
};

// Player-facing name of a loot-table entry.
export const dropName = (name: string): string =>
    DROP_NAMES[name] ??
    (isComponent(name)
        ? COMPONENT_DEFS[name].name
        : (specialById(name)?.name ?? speciesName(name)));

// Image for a loot-table entry, relative like LootIcon's; null for the random
// `special` entry, which has no one picture.
export const dropIcon = (name: string): string | null => {
    if (name === "coin" || name === "gem") return `graphics/images/loot/crafting/${name}.png`;
    if (name === "scroll") return "graphics/images/scroll-drop.png";
    if (isComponent(name)) return `graphics/images/loot/crafting/${COMPONENT_DEFS[name].icon}.png`;
    const special = specialById(name);
    return special ? `graphics/images/loot/misc/${special.icon}.png` : null;
};

const isEntry = (value: unknown): value is BestiaryEntry => {
    if (!value || typeof value !== "object") return false;
    const { kills, seenDrops } = value as Partial<BestiaryEntry>;
    return (
        Number.isInteger(kills) &&
        (kills as number) >= 0 &&
        Array.isArray(seenDrops) &&
        seenDrops.every((drop) => typeof drop === "string")
    );
};

// A loaded save's bestiary: saves written before it have none, and an unknown
// species or malformed entry is dropped rather than failing the load.
export const migrateBestiary = (loaded: unknown): Bestiary => {
    if (!loaded || typeof loaded !== "object") return {};
    return Object.fromEntries(
        Object.entries(loaded).filter(([id, entry]) => isSpecies(id) && isEntry(entry))
    );
};

// Where a world drop came from, so picking it up can reveal it in the bestiary.
export interface LootSource {
    species: string;
    // The loot-table entry that rolled it.
    drop: string;
}
