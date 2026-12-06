import enemyTypes from "@config/enemies.json";
import { BASE_SCHOOLS, type Ascension, type SchoolType } from "@/config/classes";
import type { EnemyConfig, EnemyType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import { hasSchool } from "./classKits";

// Sealed scrolls (docs/specs/scroll-discovery.md, #1058): which school a
// dropped seal is. Phaser-free; every roll takes an injected RNG.

// Share of seals that ignore the species and roll any base school. Placeholder.
export const SEAL_WILD_CHANCE = 0.2;
// A wild roll weights the player's own schools this many times over. Placeholder.
export const SEAL_WILD_OWN_WEIGHT = 3;
// Consecutive seals of schools the player can't learn after which the next
// seal is one of theirs. Placeholder.
export const SEAL_PITY_THRESHOLD = 4;

export type Rng = () => number;

/** The base schools a species' seals come from (its `scroll_schools`). */
export const speciesScrollSchools = (species: EnemyType): readonly SchoolType[] =>
    (enemyTypes[species] as EnemyConfig).scroll_schools;

/** The base schools the character can learn, in BASE_SCHOOLS order. */
export const ownBaseSchools = (
    character: PlayerName | null,
    ascension: Ascension | null
): SchoolType[] => BASE_SCHOOLS.filter((school) => hasSchool(character, ascension, school));

// An even pick; `items` must not be empty.
const pick = <T>(items: readonly T[], rng: Rng): T =>
    items[Math.min(Math.floor(rng() * items.length), items.length - 1)]!;

// A weighted pick over every base school, the player's own weighted up.
const wildSchool = (own: readonly SchoolType[], rng: Rng): SchoolType => {
    const weights = BASE_SCHOOLS.map((school) => (own.includes(school) ? SEAL_WILD_OWN_WEIGHT : 1));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    let left = rng() * total;
    for (let i = 0; i < BASE_SCHOOLS.length; i++) {
        if (left < weights[i]!) return BASE_SCHOOLS[i]!;
        left -= weights[i]!;
    }
    // Only float rounding at the very top of the range gets here.
    return BASE_SCHOOLS[BASE_SCHOOLS.length - 1]!;
};

export interface SealRollContext {
    speciesSchools: readonly SchoolType[];
    character: PlayerName | null;
    ascension: Ascension | null;
    // The saved seal pity count (nextSealPity).
    pity: number;
    // A boss or miniboss: its seal is always one of the player's schools.
    boss: boolean;
}

/**
 * The school of a dropped seal. A boss, or a full pity count, gives one of the
 * player's schools (the species' own if it has one of them); otherwise
 * SEAL_WILD_CHANCE rolls any base school (own weighted up), else one of the
 * species' schools.
 */
export const rollSealSchool = (
    { speciesSchools, character, ascension, pity, boss }: SealRollContext,
    rng: Rng = Math.random
): SchoolType => {
    const own = ownBaseSchools(character, ascension);
    if (own.length > 0 && (boss || pity >= SEAL_PITY_THRESHOLD)) {
        const shared = speciesSchools.filter((school) => own.includes(school));
        return pick(shared.length > 0 ? shared : own, rng);
    }
    if (speciesSchools.length === 0 || rng() < SEAL_WILD_CHANCE) return wildSchool(own, rng);
    return pick(speciesSchools, rng);
};

/** The seal pity count after a seal of `school`: one of the player's resets it, any other adds one. */
export const nextSealPity = (
    pity: number,
    school: SchoolType,
    character: PlayerName | null,
    ascension: Ascension | null
): number => (hasSchool(character, ascension, school) ? 0 : pity + 1);
