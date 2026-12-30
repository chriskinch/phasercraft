import enemyTypes from "@config/enemies";
import { BIOME_IDS, BIOMES, BOSS_SPECIES, biomeSpecies } from "@/scenes/biomes/biomes";
import type { BiomeId } from "@/scenes/biomes/biomes";
import { promoteToMiniboss } from "@config/area";
import { BASE_SCHOOLS } from "@/config/classes";
import type { SchoolType } from "@/config/classes";
import { speciesScrollSchools } from "@/lib/sealedScrolls";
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

// A biome boss's species (#1156): its own entry, with no miniboss beside it.
export const isBoss = (id: string): boolean => BOSS_SPECIES.has(id as EnemyType);

// Guarded on type: kill/drop ids come from game objects, not just typed code.
export const isMiniboss = (id: string): id is MinibossId =>
    typeof id === "string" &&
    id.startsWith(MINIBOSS_PREFIX) &&
    isSpecies(id.slice(MINIBOSS_PREFIX.length)) &&
    !isBoss(id.slice(MINIBOSS_PREFIX.length));

export const isBestiaryId = (id: string): id is BestiaryId => isSpecies(id) || isMiniboss(id);

// The species an entry is (a miniboss's base creature).
export const entrySpecies = (id: BestiaryId): EnemyType =>
    isMiniboss(id) ? (id.slice(MINIBOSS_PREFIX.length) as EnemyType) : id;

// Every species, in the order the biomes list them (forest → tundra), each once.
// POI-only species follow their biome's spawn pool.
export const BESTIARY_SPECIES: EnemyType[] = [
    ...new Set(BIOME_IDS.flatMap((id) => biomeSpecies(BIOMES[id]))),
];
// Any species of a biome but its boss can be promoted into its miniboss.
export const BESTIARY_MINIBOSSES: MinibossId[] = BESTIARY_SPECIES.filter((id) => !isBoss(id)).map(
    minibossId
);

// "bog-horror" → "Bog Horror"; "miniboss:orc" → "Orc Miniboss".
export const entryName = (id: string): string => {
    const name = (isMiniboss(id) ? entrySpecies(id) : id)
        .split("-")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ");
    return isMiniboss(id) ? `${name} Miniboss` : name;
};

export const entryBiomes = (id: BestiaryId): BiomeId[] =>
    BIOME_IDS.filter((biome) => biomeSpecies(BIOMES[biome]).includes(entrySpecies(id)));

const lootNames = (id: BestiaryId): string[] =>
    (isMiniboss(id)
        ? promoteToMiniboss(entrySpecies(id)).loot_table
        : enemyTypes[id].loot_table
    ).map((entry) => entry.name);

// Coins, gems, scrolls, passive scrolls and schematics drop from everything, so
// the bestiary leaves them out.
export const HIDDEN_DROPS: ReadonlySet<string> = new Set([
    "coin",
    "gem",
    "scroll",
    "passive",
    "schematic",
]);

// What an entry can drop, bar HIDDEN_DROPS: its loot-table entry names, in
// table order. A miniboss's is its promoted table.
export const entryDrops = (id: BestiaryId): string[] =>
    lootNames(id).filter((name) => !HIDDEN_DROPS.has(name));

// The entries the player has seen drop `name`: creatures, then minibosses.
// Never any for a hidden drop.
export const revealedSources = (bestiary: Bestiary, name: string): BestiaryId[] =>
    HIDDEN_DROPS.has(name)
        ? []
        : [...BESTIARY_SPECIES, ...BESTIARY_MINIBOSSES].filter((id) =>
              bestiary[id]?.seenDrops.includes(name)
          );

const isComponent = (name: string): name is ComponentType => Object.hasOwn(COMPONENT_DEFS, name);

const DROP_NAMES: Record<string, string> = {
    special: "Special item",
    schematic: "Schematic",
    scroll: "Spell scroll",
    passive: "Passive scroll",
};

// Player-facing name of a loot-table entry.
export const dropName = (name: string): string =>
    DROP_NAMES[name] ??
    (isComponent(name) ? COMPONENT_DEFS[name].name : (specialById(name)?.name ?? entryName(name)));

// Image for a loot-table entry, relative like LootIcon's; null for the random
// `special` entry, which has no one picture.
export const dropIcon = (name: string): string | null => {
    // Passive scrolls share the spell scroll's sprite until their own lands (F3).
    if (name === "scroll" || name === "passive") return "graphics/images/scroll-drop.png";
    if (name === "schematic") return "graphics/images/loot/book/book_12.png";
    if (isComponent(name)) return `graphics/images/loot/crafting/${COMPONENT_DEFS[name].icon}.png`;
    const special = specialById(name);
    return special ? `graphics/images/loot/misc/${special.icon}.png` : null;
};

// The seenDrops name a looted sealed scroll records (scroll discovery, #1063).
export const sealedDrop = (school: SchoolType): `sealed:${SchoolType}` => `sealed:${school}`;

export interface EntryScrollSchool {
    school: SchoolType;
    revealed: boolean;
}

// An entry's scroll schools (a miniboss's are its species'), in its species'
// order, each revealed once a seal of that school was looted from this entry.
export const entryScrollSchools = (
    id: BestiaryId,
    entry: BestiaryEntry | undefined
): EntryScrollSchool[] =>
    speciesScrollSchools(entrySpecies(id)).map((school) => ({
        school,
        revealed: entry?.seenDrops.includes(sealedDrop(school)) ?? false,
    }));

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

// An entry's filter keys (seenDrops names): its scroll schools as
// `sealed:<school>`, then its drops. What it can hold, seen or not.
export const entryFilterKeys = (id: BestiaryId): string[] => [
    ...speciesScrollSchools(entrySpecies(id)).map(sealedDrop),
    ...entryDrops(id),
];

// Every bestiary filter key: schools in BASE_SCHOOLS order, then drops in the
// order the entries list them, each once.
export const BESTIARY_FILTER_KEYS: string[] = (() => {
    const keys = new Set([...BESTIARY_SPECIES, ...BESTIARY_MINIBOSSES].flatMap(entryFilterKeys));
    const schools = BASE_SCHOOLS.map(sealedDrop).filter((key) => keys.has(key));
    return [...schools, ...[...keys].filter((key) => !key.startsWith("sealed:"))];
})();

// Each biome's entries: its creatures, then their minibosses. A creature that
// lives in several biomes is listed under each.
export const BESTIARY_BIOMES: { biome: BiomeId; ids: BestiaryId[] }[] = BIOME_IDS.map((biome) => {
    const species = biomeSpecies(BIOMES[biome]);
    return {
        biome,
        ids: [...species, ...species.filter((id) => !isBoss(id)).map(minibossId)],
    };
});

// The school a `sealed:<school>` key names, else null.
export const sealedSchool = (key: string): SchoolType | null => {
    const school = key.startsWith("sealed:") ? key.slice("sealed:".length) : "";
    return (BASE_SCHOOLS as readonly string[]).includes(school) ? (school as SchoolType) : null;
};
