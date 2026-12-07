import enemyTypes from "@config/enemies.json";
import { BASE_SCHOOLS, schoolParents, type Ascension, type SchoolType } from "@/config/classes";
import { SCROLL_MERGE_COUNT, SPELL_DEFS, SPELL_TYPES } from "@/types/game";
import type { EnemyConfig, EnemyType, SpellLevel, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import { canLearn, hasSchool } from "./classKits";
import { MAX_SPELL_LEVEL } from "./scrollStatus";

// Sealed scrolls (docs/specs/scroll-discovery.md, #1058): which school a
// dropped seal is. Phaser-free; every roll takes an injected RNG.

// Share of seals that ignore the species and roll any base school. Placeholder.
export const SEAL_WILD_CHANCE = 0.2;
// A wild roll weights the player's own schools this many times over. Placeholder.
export const SEAL_WILD_OWN_WEIGHT = 3;
// Consecutive seals of schools the player can't learn after which the next
// seal is one of theirs. Tuned in #1064 (docs/specs/scroll-discovery.md → Tuning).
export const SEAL_PITY_THRESHOLD = 3;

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

// Unseal offers (#1059): which spells a seal offers to pick from.

// Spells a seal offers to pick from. Placeholder.
export const SEAL_OFFER_SIZE = 3;

// A spell's chance of being offered, relative to the others in the pool.
// Placeholder.
export const OFFER_WEIGHT = {
    // Learnable and not yet learned.
    unlearned: 3,
    // Learned, below max level.
    learned: 2,
    // Added to `learned` when one more L1 scroll completes a merge.
    nearMerge: 2,
    // Learned at max level.
    maxed: 0.5,
    // A school the player can't learn.
    offClass: 1,
} as const;

export interface OfferContext {
    character: PlayerName | null;
    ascension: Ascension | null;
    learnedSpells: Partial<Record<SpellType, SpellLevel>>;
    // Unread scrolls, spell → level → count (the `scrolls` save slice).
    scrolls: Partial<Record<SpellType, Partial<Record<SpellLevel, number>>>>;
}

/**
 * The spells a seal of `school` can offer, in catalogue order: the school's
 * own spells, plus the player's combo-school spells that pair it.
 */
export const offerPool = (
    school: SchoolType,
    character: PlayerName | null,
    ascension: Ascension | null
): SpellType[] =>
    SPELL_TYPES.filter((spell) => {
        const own = SPELL_DEFS[spell].school;
        if (own === school) return true;
        return schoolParents(own).includes(school) && hasSchool(character, ascension, own);
    });

/** A spell's weight in an unseal offer (OFFER_WEIGHT). */
export const offerWeight = (
    { character, ascension, learnedSpells, scrolls }: OfferContext,
    spell: SpellType
): number => {
    if (!canLearn(character, ascension, spell)) return OFFER_WEIGHT.offClass;
    const level = learnedSpells[spell];
    if (level === undefined) return OFFER_WEIGHT.unlearned;
    if (level >= MAX_SPELL_LEVEL) return OFFER_WEIGHT.maxed;
    const l1 = scrolls[spell]?.[1] ?? 0;
    const nearMerge = l1 % SCROLL_MERGE_COUNT === SCROLL_MERGE_COUNT - 1;
    return OFFER_WEIGHT.learned + (nearMerge ? OFFER_WEIGHT.nearMerge : 0);
};

/**
 * The spells a seal of `school` offers: SEAL_OFFER_SIZE distinct spells from
 * its pool, drawn by offerWeight without replacement, in draw order. A pool no
 * bigger than that is offered whole, in catalogue order.
 */
export const sealOffer = (
    school: SchoolType,
    ctx: OfferContext,
    rng: Rng = Math.random
): SpellType[] => {
    const size = SEAL_OFFER_SIZE;
    const pool = offerPool(school, ctx.character, ctx.ascension);
    if (pool.length <= size) return pool;
    const left = pool.map((spell) => ({ spell, weight: offerWeight(ctx, spell) }));
    const offer: SpellType[] = [];
    while (offer.length < size) {
        const total = left.reduce((sum, { weight }) => sum + weight, 0);
        let at = rng() * total;
        // Float rounding at the very top of the range falls back to the last.
        let index = left.length - 1;
        for (let i = 0; i < left.length; i++) {
            if (at < left[i]!.weight) {
                index = i;
                break;
            }
            at -= left[i]!.weight;
        }
        offer.push(left.splice(index, 1)[0]!.spell);
    }
    return offer;
};

// Held seals and saved offers (#1060).

// Unread sealed scrolls, school → count. A 0 count is removed.
export type SealStock = Partial<Record<SchoolType, number>>;
// The saved offer of each held seal school: rolled once, kept until picked.
export type SealOffers = Partial<Record<SchoolType, SpellType[]>>;

export const isBaseSchool = (value: unknown): value is SchoolType =>
    BASE_SCHOOLS.includes(value as SchoolType);

/**
 * Whether `offer` could have been rolled for a seal of `school`: distinct
 * spells from its pool, as many as sealOffer gives.
 */
export const isValidOffer = (
    school: SchoolType,
    offer: readonly unknown[],
    character: PlayerName | null,
    ascension: Ascension | null
): offer is SpellType[] => {
    const pool = offerPool(school, character, ascension);
    return (
        offer.length === Math.min(SEAL_OFFER_SIZE, pool.length) &&
        new Set(offer).size === offer.length &&
        offer.every((spell) => pool.includes(spell as SpellType))
    );
};

/**
 * Whether a saved `offer` has the shape of one for a seal of `school`: 1 to
 * SEAL_OFFER_SIZE distinct spells of that school or of a combo school pairing
 * it. Unlike isValidOffer it ignores the character, so an offer saved before an
 * ascension or respec changed the pool still loads (no rerolls).
 */
export const isOfferShape = (school: SchoolType, offer: readonly unknown[]): offer is SpellType[] =>
    offer.length >= 1 &&
    offer.length <= SEAL_OFFER_SIZE &&
    new Set(offer).size === offer.length &&
    offer.every(
        (spell) =>
            SPELL_TYPES.includes(spell as SpellType) &&
            schoolParents(SPELL_DEFS[spell as SpellType].school).includes(school)
    );

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

export interface SealSlices {
    sealedScrolls: SealStock;
    sealOffers: SealOffers;
    sealPity: number;
}

/**
 * Normalise the seal slices of a loaded save. Saves written before sealed
 * scrolls hold none (pity 0). Unknown schools and non-positive counts are
 * dropped; an offer is kept only for a held seal and only if it has an
 * offer's shape (isOfferShape). Never throws.
 */
export const migrateSeals = (loaded: Record<string, unknown>): SealSlices => {
    const sealedScrolls: SealStock = {};
    if (isRecord(loaded.sealedScrolls)) {
        for (const [school, count] of Object.entries(loaded.sealedScrolls)) {
            if (isBaseSchool(school) && Number.isInteger(count) && (count as number) > 0) {
                sealedScrolls[school] = count as number;
            }
        }
    }

    const sealOffers: SealOffers = {};
    if (isRecord(loaded.sealOffers)) {
        for (const [school, offer] of Object.entries(loaded.sealOffers)) {
            if (
                isBaseSchool(school) &&
                sealedScrolls[school] &&
                Array.isArray(offer) &&
                isOfferShape(school, offer)
            ) {
                sealOffers[school] = [...offer];
            }
        }
    }

    const pity = loaded.sealPity;
    const sealPity =
        typeof pity === "number" && Number.isFinite(pity) && pity > 0 ? Math.floor(pity) : 0;

    return { sealedScrolls, sealOffers, sealPity };
};
