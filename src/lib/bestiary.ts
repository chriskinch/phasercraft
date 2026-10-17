import enemyTypes from "@config/enemies.json";
import { BIOME_IDS, BIOMES } from "@/scenes/biomes/biomes";
import type { BiomeId } from "@/scenes/biomes/biomes";
import { promoteToMiniboss } from "@config/area";
import { COMPONENT_DEFS, specialById } from "@/types/game";
import type { ComponentType, EnemyType } from "@/types/game";

// The bestiary (#636): per entry, how many the player has killed and which of
// its drops they have picked up. Persisted in the `bestiary` save slice. Every
// species has an entry, and so does its miniboss (`miniboss:<species>`): the
// two will diverge in ability, look and loot.
export interface BestiaryEntry {
    kills: number;
    // Loot-table entry names ("coin", "special", "spore-cap", …), first-seen order.
    seenDrops: string[];
}
export type Bestiary = Record<string, BestiaryEntry>;

export type MinibossId = `miniboss:${EnemyType}`;
export type BestiaryId = EnemyType | MinibossId;

const MINIBOSS_PREFIX = "miniboss:";

export const minibossId = (species: EnemyType): MinibossId => `${MINIBOSS_PREFIX}${species}`;

export const isSpecies = (id: string): id is EnemyType => Object.hasOwn(enemyTypes, id);

// Guarded on type: kill/drop ids come from game objects, not just typed code.
export const isMiniboss = (id: string): id is MinibossId =>
    typeof id === "string" &&
    id.startsWith(MINIBOSS_PREFIX) &&
    isSpecies(id.slice(MINIBOSS_PREFIX.length));

export const isBestiaryId = (id: string): id is BestiaryId => isSpecies(id) || isMiniboss(id);

// The species an entry is (a miniboss's base creature).
export const entrySpecies = (id: BestiaryId): EnemyType =>
    isMiniboss(id) ? (id.slice(MINIBOSS_PREFIX.length) as EnemyType) : id;

// Every species, in the order the biomes list them (forest → tundra), each once.
export const BESTIARY_SPECIES: EnemyType[] = [
    ...new Set(BIOME_IDS.flatMap((id) => BIOMES[id].enemies)),
];
// Any species of a biome can be promoted into its miniboss.
export const BESTIARY_MINIBOSSES: MinibossId[] = BESTIARY_SPECIES.map(minibossId);

// "bog-horror" → "Bog Horror"; "miniboss:orc" → "Orc Miniboss".
export const entryName = (id: string): string => {
    const name = (isMiniboss(id) ? entrySpecies(id) : id)
        .split("-")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ");
    return isMiniboss(id) ? `${name} Miniboss` : name;
};

export const entryBiomes = (id: BestiaryId): BiomeId[] =>
    BIOME_IDS.filter((biome) => BIOMES[biome].enemies.includes(entrySpecies(id)));

const lootNames = (id: BestiaryId): string[] =>
    (isMiniboss(id)
        ? promoteToMiniboss(entrySpecies(id)).loot_table
        : enemyTypes[id].loot_table
    ).map((entry) => entry.name);

// Loot every one of `ids` drops — nothing to learn about any single one.
const sharedBy = (ids: BestiaryId[]): Set<string> =>
    new Set(lootNames(ids[0]).filter((name) => ids.every((id) => lootNames(id).includes(name))));

// Universal drops, left out of the bestiary: today coins, gems, the random
// special and scroll, and the base parts (scrap, cloth, ichor); minibosses also
// all share the Soul Prism. Derived, so a drop stops being universal on its own.
export const SHARED_CREATURE_DROPS = sharedBy(BESTIARY_SPECIES);
export const SHARED_MINIBOSS_DROPS = sharedBy(BESTIARY_MINIBOSSES);

// What an entry can drop that not every creature (or every miniboss) does: its
// loot-table entry names, in table order. A miniboss's is its promoted table.
export const entryDrops = (id: BestiaryId): string[] => {
    const shared = isMiniboss(id) ? SHARED_MINIBOSS_DROPS : SHARED_CREATURE_DROPS;
    return lootNames(id).filter((name) => !shared.has(name));
};

// The entries the player has seen drop `name`, among those it is not a shared
// drop of: creatures, then minibosses.
export const revealedSources = (bestiary: Bestiary, name: string): BestiaryId[] =>
    [...BESTIARY_SPECIES, ...BESTIARY_MINIBOSSES].filter(
        (id) => bestiary[id]?.seenDrops.includes(name) && entryDrops(id).includes(name)
    );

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
    (isComponent(name) ? COMPONENT_DEFS[name].name : (specialById(name)?.name ?? entryName(name)));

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
// id or malformed entry is dropped rather than failing the load.
export const migrateBestiary = (loaded: unknown): Bestiary => {
    if (!loaded || typeof loaded !== "object") return {};
    return Object.fromEntries(
        Object.entries(loaded).filter(([id, entry]) => isBestiaryId(id) && isEntry(entry))
    );
};

// Where a world drop came from, so picking it up can reveal it in the bestiary.
export interface LootSource {
    // The bestiary id of what dropped it (a species, or its miniboss).
    entry: string;
    // The loot-table entry that rolled it.
    drop: string;
}
