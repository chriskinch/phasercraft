import { BIOME_IDS, BIOMES, DEFAULT_BIOME, type BiomeId } from "@/scenes/biomes/biomes";

// Biome unlocks (#1155, goals spec "Gate"): each biome after the first opens
// when the boss of the biome before it first dies. The Forest is always open.
// Saves from before this epic carry no unlock list and keep every biome.

export type BossKills = Partial<Record<BiomeId, number>>;

/** The biome a new character can travel to. */
export const STARTING_BIOMES: readonly BiomeId[] = [DEFAULT_BIOME];

const isBiomeId = (id: unknown): id is BiomeId =>
    typeof id === "string" && (BIOME_IDS as string[]).includes(id);

/** The biome whose boss opens `biome`, or null for the Forest. */
export function unlockedBy(biome: BiomeId): BiomeId | null {
    const index = BIOME_IDS.indexOf(biome);
    return index > 0 ? BIOME_IDS[index - 1]! : null;
}

/** The biome a first kill of `biome`'s boss opens, or null after the last. */
export function opensNext(biome: BiomeId): BiomeId | null {
    return BIOME_IDS[BIOME_IDS.indexOf(biome) + 1] ?? null;
}

export const isUnlocked = (unlocked: readonly BiomeId[], biome: BiomeId): boolean =>
    biome === DEFAULT_BIOME || unlocked.includes(biome);

/** A biome boss's name (#1156), e.g. "Thornmane", from its species id. */
export function bossName(biome: BiomeId): string {
    return BIOMES[biome].boss
        .split("-")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ");
}

/** The picker's line for a locked biome: "Defeat the Thornmane in the Forest". */
export function lockHint(biome: BiomeId): string {
    const by = unlockedBy(biome) ?? DEFAULT_BIOME;
    return `Defeat the ${bossName(by)} in the ${BIOMES[by].name}`;
}

/** The banner a boss's first kill shows, or null when it opens nothing (#1156). */
export function unlockBanner(biome: BiomeId): string | null {
    const next = opensNext(biome);
    return next ? `The way to the ${BIOMES[next].name} is open` : null;
}

/** Puts `biome` in or out of the list, in biome order. The Forest stays in. */
export function withUnlocked(unlocked: readonly BiomeId[], biome: BiomeId, on: boolean): BiomeId[] {
    return BIOME_IDS.filter((id) =>
        id === biome ? on || id === DEFAULT_BIOME : isUnlocked(unlocked, id)
    );
}

/** A saved unlock list: missing means a save from before locks (all open). */
export function migrateUnlockedBiomes(saved: unknown): BiomeId[] {
    if (!Array.isArray(saved)) return [...BIOME_IDS];
    return BIOME_IDS.filter((id) => id === DEFAULT_BIOME || saved.filter(isBiomeId).includes(id));
}

/** Saved boss kills: whole positive counts per known biome; anything else drops. */
export function migrateBossKills(saved: unknown): BossKills {
    const kills: BossKills = {};
    if (!saved || typeof saved !== "object") return kills;
    for (const [id, count] of Object.entries(saved)) {
        if (isBiomeId(id) && Number.isInteger(count) && (count as number) > 0) {
            kills[id] = count as number;
        }
    }
    return kills;
}

/** Saved found arenas (#1156): known biomes, each once, in biome order. */
export function migrateFoundArenas(saved: unknown): BiomeId[] {
    if (!Array.isArray(saved)) return [];
    return BIOME_IDS.filter((id) => saved.includes(id));
}
