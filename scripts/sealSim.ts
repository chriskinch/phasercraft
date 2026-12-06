// Seal-drop simulation helpers for scripts/sim-seal-drops.ts (#1064). Dev-only:
// nothing in src/ imports this, so it never reaches the bundle. Pure; every
// roll takes an injected RNG.

import enemyTypes from "@config/enemies.json";
import { BASE_SCHOOLS, type Ascension, type SchoolType } from "@/config/classes";
import { speciesWeights, weightedPick } from "@helpers/speciesWeighting";
import {
    OFFER_WEIGHT,
    SEAL_OFFER_SIZE,
    SEAL_PITY_THRESHOLD,
    SEAL_WILD_CHANCE,
    SEAL_WILD_OWN_WEIGHT,
    nextSealPity,
    offerPool,
    ownBaseSchools,
    rollSealSchool,
    sealOffer,
    speciesScrollSchools,
    type OfferContext,
    type Rng,
    type SealRollContext,
} from "@/lib/sealedScrolls";
import { canLearn, STARTING_SPELL } from "@/lib/classKits";
import { MAX_SPELL_LEVEL } from "@/lib/scrollStatus";
import { SCROLL_MERGE_COUNT, SPELL_TYPES } from "@/types/game";
import type { EnemyConfig, EnemyType, SpellLevel, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";

/** Each species' share of spawns in `pool` at distance `fraction`, via the game's tier weighting. */
export const speciesShares = (
    pool: readonly EnemyType[],
    fraction: number
): { species: EnemyType; share: number }[] => {
    const weights = speciesWeights(
        pool.map((id) => (enemyTypes[id] as EnemyConfig).tier),
        fraction
    );
    const total = weights.reduce((sum, w) => sum + w, 0);
    return pool.map((species, i) => ({ species, share: weights[i]! / total }));
};

/** The knobs a tuning what-if varies; `CURRENT_RULES` is what ships. */
export interface SealRules {
    wildChance: number;
    wildOwnWeight: number;
    pityThreshold: number;
    offerWeight: {
        unlearned: number;
        learned: number;
        nearMerge: number;
        maxed: number;
        offClass: number;
    };
}

export const CURRENT_RULES: SealRules = {
    wildChance: SEAL_WILD_CHANCE,
    wildOwnWeight: SEAL_WILD_OWN_WEIGHT,
    pityThreshold: SEAL_PITY_THRESHOLD,
    offerWeight: { ...OFFER_WEIGHT },
};

/** A wild seal's chance of being one of `ownCount` own schools. */
export const wildOwnChance = (ownCount: number, rules: SealRules = CURRENT_RULES): number => {
    const own = ownCount * rules.wildOwnWeight;
    return own / (own + (BASE_SCHOOLS.length - ownCount));
};

/**
 * Exact chance a mob seal (no pity, no boss) is one of `own`, over a species
 * mix: species roll (each school even) or wild roll.
 */
export const ownSealChance = (
    shares: readonly { species: EnemyType; share: number }[],
    own: readonly SchoolType[],
    rules: SealRules = CURRENT_RULES,
    schoolsOf: (species: EnemyType) => readonly SchoolType[] = speciesScrollSchools
): number => {
    if (own.length === 0) return 0;
    const wild = wildOwnChance(own.length, rules);
    return shares.reduce((sum, { species, share }) => {
        const schools = schoolsOf(species);
        const fromSpecies =
            schools.length === 0
                ? wild
                : schools.filter((s) => own.includes(s)).length / schools.length;
        return sum + share * ((1 - rules.wildChance) * fromSpecies + rules.wildChance * wild);
    }, 0);
};

// Mirrors of the lib rolls with the knobs as parameters, for what-ifs. The
// test pins them to the real functions at CURRENT_RULES.

const pick = <T>(items: readonly T[], rng: Rng): T =>
    items[Math.min(Math.floor(rng() * items.length), items.length - 1)]!;

export const variantRollSealSchool = (
    rules: SealRules,
    { speciesSchools, character, ascension, pity, boss }: SealRollContext,
    rng: Rng
): SchoolType => {
    const own = ownBaseSchools(character, ascension);
    if (own.length > 0 && (boss || pity >= rules.pityThreshold)) {
        const shared = speciesSchools.filter((school) => own.includes(school));
        return pick(shared.length > 0 ? shared : own, rng);
    }
    if (speciesSchools.length === 0 || rng() < rules.wildChance) {
        const weights = BASE_SCHOOLS.map((s) => (own.includes(s) ? rules.wildOwnWeight : 1));
        const total = weights.reduce((sum, w) => sum + w, 0);
        let left = rng() * total;
        for (let i = 0; i < BASE_SCHOOLS.length; i++) {
            if (left < weights[i]!) return BASE_SCHOOLS[i]!;
            left -= weights[i]!;
        }
        return BASE_SCHOOLS[BASE_SCHOOLS.length - 1]!;
    }
    return pick(speciesSchools, rng);
};

const variantOfferWeight = (rules: SealRules, ctx: OfferContext, spell: SpellType): number => {
    const w = rules.offerWeight;
    if (!canLearn(ctx.character, ctx.ascension, spell)) return w.offClass;
    const level = ctx.learnedSpells[spell];
    if (level === undefined) return w.unlearned;
    if (level >= MAX_SPELL_LEVEL) return w.maxed;
    const l1 = ctx.scrolls[spell]?.[1] ?? 0;
    return w.learned + (l1 % SCROLL_MERGE_COUNT === SCROLL_MERGE_COUNT - 1 ? w.nearMerge : 0);
};

export const variantSealOffer = (
    rules: SealRules,
    school: SchoolType,
    ctx: OfferContext,
    size: number,
    rng: Rng
): SpellType[] => {
    const pool = offerPool(school, ctx.character, ctx.ascension);
    if (pool.length <= size) return pool;
    const left = pool.map((spell) => ({ spell, weight: variantOfferWeight(rules, ctx, spell) }));
    const offer: SpellType[] = [];
    while (offer.length < size) {
        const total = left.reduce((sum, { weight }) => sum + weight, 0);
        let at = rng() * total;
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

/** The real rolls when `rules` is CURRENT_RULES (same object), else the mirrors. */
const rollers = (rules: SealRules) =>
    rules === CURRENT_RULES
        ? { school: rollSealSchool, offer: sealOffer }
        : {
              school: (ctx: SealRollContext, rng: Rng) => variantRollSealSchool(rules, ctx, rng),
              offer: (s: SchoolType, ctx: OfferContext, size: number, rng: Rng) =>
                  variantSealOffer(rules, s, ctx, size, rng),
          };

/** Every spell the character can learn (base and combo schools). */
export const learnableSpells = (character: PlayerName, ascension: Ascension | null): SpellType[] =>
    SPELL_TYPES.filter((spell) => canLearn(character, ascension, spell));

/** Longest run of `true` in `flags`. */
export const longestRun = (flags: readonly boolean[]): number => {
    let best = 0;
    let run = 0;
    for (const flag of flags) {
        run = flag ? run + 1 : 0;
        best = Math.max(best, run);
    }
    return best;
};

/**
 * The spell a player takes from an offer: the target while chasing L3, else
 * an unlearned spell, else whichever learnable spell is closest to a merge,
 * else the first card.
 */
export const pickFromOffer = (
    offer: readonly SpellType[],
    ctx: OfferContext,
    target: SpellType | null
): SpellType => {
    if (target && offer.includes(target)) return target;
    const learnable = offer.filter((s) => canLearn(ctx.character, ctx.ascension, s));
    const unlearned = learnable.find((s) => ctx.learnedSpells[s] === undefined);
    if (unlearned) return unlearned;
    const open = learnable.filter((s) => (ctx.learnedSpells[s] ?? 0) < MAX_SPELL_LEVEL);
    const closest = [...open].sort(
        (a, b) =>
            ((ctx.scrolls[b]?.[1] ?? 0) % SCROLL_MERGE_COUNT) -
            ((ctx.scrolls[a]?.[1] ?? 0) % SCROLL_MERGE_COUNT)
    )[0];
    return closest ?? offer[0]!;
};

export interface RunInput {
    character: PlayerName;
    ascension: Ascension | null;
    pool: readonly EnemyType[];
    // Distance fraction for each seal; default uniform over the biome.
    fraction?: (rng: Rng) => number;
    rules?: SealRules;
    // Give up after this many seals.
    cap?: number;
}

export interface RunResult {
    seals: number;
    ownSeals: number;
    longestOffStreak: number;
    // Seals the pity count forced to an own school.
    pityForced: number;
    // Seal count at which every learnable spell was learned (null: not by cap).
    learnedAllAt: number | null;
    // Seal count at which the starting spell reached L3 (null: not by cap).
    targetL3At: number | null;
}

/**
 * One character's mob seals, pity carried across drops, until every
 * learnable spell is learned and the starting spell (already L1) holds
 * 9 more L1 scrolls (merge 3 → 1 twice). Off-class seals are sold unopened.
 * L2s are held, not read, so the spell's weight stays `learned` until L3.
 */
export const simulateRun = (input: RunInput, rng: Rng): RunResult => {
    const { character, ascension, pool } = input;
    const rules = input.rules ?? CURRENT_RULES;
    const fraction = input.fraction ?? ((r: Rng) => r());
    const cap = input.cap ?? 5000;
    const roll = rollers(rules);
    const target = STARTING_SPELL[character];
    const needed = new Set(learnableSpells(character, ascension));
    const ctx: OfferContext = {
        character,
        ascension,
        learnedSpells: { [target]: 1 },
        scrolls: {},
    };
    needed.delete(target);
    // L1s merged so far into the target's L3 (SCROLL_MERGE_COUNT² needed).
    let targetL1s = 0;
    const l3Needs = SCROLL_MERGE_COUNT * SCROLL_MERGE_COUNT;
    let pity = 0;
    let ownSeals = 0;
    let offRun = 0;
    let longestOffStreak = 0;
    let pityForced = 0;
    let learnedAllAt: number | null = needed.size === 0 ? 0 : null;
    let targetL3At: number | null = null;
    let seals = 0;
    while (seals < cap && (learnedAllAt === null || targetL3At === null)) {
        seals++;
        const shares = speciesShares(pool, fraction(rng));
        const species = weightedPick(
            shares.map((s) => s.species),
            shares.map((s) => s.share),
            rng
        );
        if (pity >= rules.pityThreshold) pityForced++;
        const school = roll.school(
            {
                speciesSchools: speciesScrollSchools(species),
                character,
                ascension,
                pity,
                boss: false,
            },
            rng
        );
        pity = nextSealPity(pity, school, character, ascension);
        if (pity > 0) {
            offRun++;
            longestOffStreak = Math.max(longestOffStreak, offRun);
            continue;
        }
        offRun = 0;
        ownSeals++;
        const offer = roll.offer(school, ctx, SEAL_OFFER_SIZE, rng);
        const spell = pickFromOffer(offer, ctx, targetL3At === null ? target : null);
        if (ctx.learnedSpells[spell] === undefined) {
            ctx.learnedSpells = { ...ctx.learnedSpells, [spell]: 1 as SpellLevel };
            needed.delete(spell);
            if (needed.size === 0 && learnedAllAt === null) learnedAllAt = seals;
        } else {
            const l1 = (ctx.scrolls[spell]?.[1] ?? 0) + 1;
            ctx.scrolls = { ...ctx.scrolls, [spell]: { 1: l1 } };
            if (spell === target && targetL3At === null) {
                targetL1s++;
                if (targetL1s >= l3Needs) {
                    targetL3At = seals;
                    ctx.learnedSpells = { ...ctx.learnedSpells, [target]: MAX_SPELL_LEVEL };
                }
            }
        }
    }
    return { seals, ownSeals, longestOffStreak, pityForced, learnedAllAt, targetL3At };
};

/** Classes with exactly two base schools, the forest-fairness rule's subjects. */
export const TWO_SCHOOL_CLASSES: readonly PlayerName[] = (
    ["Cleric", "Mage", "Occultist", "Ranger", "Warrior"] as const
).filter((name) => ownBaseSchools(name, null).length === 2);

/**
 * Spread (max − min) of the 2-school classes' own-seal chance in `pool`,
 * worst over `fractions`, with `schoolsOf` as the species → schools table.
 */
export const fairnessSpread = (
    pool: readonly EnemyType[],
    fractions: readonly number[],
    schoolsOf: (species: EnemyType) => readonly SchoolType[] = speciesScrollSchools,
    rules: SealRules = CURRENT_RULES
): number =>
    Math.max(
        ...fractions.map((f) => {
            const shares = speciesShares(pool, f);
            const odds = TWO_SCHOOL_CLASSES.map((c) =>
                ownSealChance(shares, ownBaseSchools(c, null), rules, schoolsOf)
            );
            return Math.max(...odds) - Math.min(...odds);
        })
    );

export type SchoolTable = Partial<Record<EnemyType, readonly SchoolType[]>>;

/**
 * Every table one school swap away from `table`: one school of species A
 * trades places with one of species B. School slot counts stay the same and
 * each species keeps two distinct schools.
 */
export const oneSwapTables = (table: SchoolTable): { table: SchoolTable; swap: string }[] => {
    const ids = Object.keys(table) as EnemyType[];
    const out: { table: SchoolTable; swap: string }[] = [];
    for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
            const a = table[ids[i]!]!;
            const b = table[ids[j]!]!;
            for (const sa of a) {
                for (const sb of b) {
                    if (sa === sb || a.includes(sb) || b.includes(sa)) continue;
                    const next = { ...table };
                    next[ids[i]!] = a.map((s) => (s === sa ? sb : s));
                    next[ids[j]!] = b.map((s) => (s === sb ? sa : s));
                    out.push({ table: next, swap: `${ids[i]} ${sa}↔${sb} ${ids[j]}` });
                }
            }
        }
    }
    return out;
};
