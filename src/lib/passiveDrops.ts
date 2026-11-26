import { PASSIVE_DEFS, PASSIVE_DROP_WEIGHT, PASSIVE_TIERS, PASSIVE_TYPES } from "@/types/game";
import type { PassiveTier, PassiveType } from "@/types/game";
import { ASCENDED_SCHOOLS, type AnySchool } from "@/config/classes";
import { RARITY_BOOST, rarityBoostAt, type LootRarity } from "./lootRarity";
import { passiveSchool } from "./passiveStatus";

// Passive scroll drops (docs/specs/passives.md → Drops, #894). A `passive`
// loot-table entry drops one passive scroll into the unread `passiveScrolls`
// save slice. The tier is rolled on drop, weighted towards common; difficulty
// pushes the roll up, and bosses/minibosses roll epic or better.

// Drop rates for the `passive` loot-table entry, in `Enemy.dropLoot`'s "drops
// per kill x 100" units: 3% from a regular mob, exactly one from a miniboss.
// Placeholder.
export const PASSIVE_DROP_RATE = { mob: 3, miniboss: 100 } as const;

// The lowest tier a boss or miniboss rolls.
export const PASSIVE_BOSS_FLOOR: PassiveTier = "epic";

// Legendary bad-luck protection (docs/specs/passives.md → Legendary chase,
// #900): each passive drop that isn't legendary adds this much to the base
// legendary weight (1 → 1.25 → 1.5 …), before the difficulty boost; a
// legendary resets it. The count is the saved `passivePity`, never shown.
// Placeholder.
export const PASSIVE_PITY_STEP = 0.25;

/** The pity count after a passive drop of `tier`: a legendary resets it, any other tier adds one. */
export const nextPassivePity = (pity: number, tier: PassiveTier): number =>
    tier === "legendary" ? 0 : pity + 1;

// A tier's weight at multiplier 1, with `pity` added to the legendary's.
const baseTierWeight = (tier: PassiveTier, pity: number): number =>
    tier === "legendary"
        ? PASSIVE_DROP_WEIGHT.legendary + PASSIVE_PITY_STEP * pity
        : PASSIVE_DROP_WEIGHT[tier];

// The loot rarity whose RARITY_BOOST scales each tier's weight with difficulty.
export const PASSIVE_TIER_RARITY: Record<PassiveTier, LootRarity> = {
    common: "common",
    fine: "uncommon",
    rare: "rare",
    epic: "epic",
    legendary: "legendary",
};

const COMBO_SCHOOLS = new Set<AnySchool>(ASCENDED_SCHOOLS);

// Base-school passives drop for anyone, off-school ones included (they can be
// sold or dispelled), like spell scrolls. Combo-school ones never drop yet.
const droppable = (id: PassiveType): boolean => {
    const school = passiveSchool(id);
    return school === null || !COMBO_SCHOOLS.has(school);
};

// The passives a dropped scroll of each tier can be, in catalogue order.
const poolOf = (tier: PassiveTier): readonly PassiveType[] =>
    PASSIVE_TYPES.filter((id) => PASSIVE_DEFS[id].tier === tier && droppable(id));

export const PASSIVE_DROP_POOL: Record<PassiveTier, readonly PassiveType[]> = {
    common: poolOf("common"),
    fine: poolOf("fine"),
    rare: poolOf("rare"),
    epic: poolOf("epic"),
    legendary: poolOf("legendary"),
};

/**
 * Each tier's weight on a passive drop from an enemy at `multiplier`:
 * PASSIVE_DROP_WEIGHT × the tier's rarity boost, with `pity` × PASSIVE_PITY_STEP
 * added to the legendary base first. A boss's tiers below PASSIVE_BOSS_FLOOR,
 * and any tier with nothing to drop, weigh 0.
 */
export const passiveTierWeights = (
    multiplier: number,
    boss: boolean,
    pity = 0
): Record<PassiveTier, number> => {
    const floor = boss ? PASSIVE_TIERS.indexOf(PASSIVE_BOSS_FLOOR) : 0;
    return Object.fromEntries(
        PASSIVE_TIERS.map((tier, i) => [
            tier,
            i < floor || PASSIVE_DROP_POOL[tier].length === 0
                ? 0
                : baseTierWeight(tier, pity) *
                  rarityBoostAt(RARITY_BOOST[PASSIVE_TIER_RARITY[tier]], multiplier),
        ])
    ) as Record<PassiveTier, number>;
};

// Walks `weights` in tier order: a roll in [0, 1) lands in a tier's share.
// Pure: the caller advances its pity count with nextPassivePity.
export const rollPassiveTier = (
    multiplier: number,
    boss: boolean,
    rng: () => number = Math.random,
    pity = 0
): PassiveTier => {
    const weights = passiveTierWeights(multiplier, boss, pity);
    const tiers = PASSIVE_TIERS.filter((tier) => weights[tier] > 0);
    const total = tiers.reduce((sum, tier) => sum + weights[tier], 0);
    let left = rng() * total;
    for (const tier of tiers) {
        if (left < weights[tier]) return tier;
        left -= weights[tier];
    }
    // Only float rounding at the very top of the range gets here.
    return tiers[tiers.length - 1]!;
};

/**
 * The passive a dropped scroll is for: a tier roll at `pity`, then one of its
 * passives uniformly. Its tier (PASSIVE_DEFS[id].tier) advances the pity count.
 */
export const rollPassiveDrop = (
    multiplier: number,
    boss: boolean,
    rng: () => number = Math.random,
    pity = 0
): PassiveType => {
    const pool = PASSIVE_DROP_POOL[rollPassiveTier(multiplier, boss, rng, pity)];
    return pool[Math.min(Math.floor(rng() * pool.length), pool.length - 1)]!;
};
