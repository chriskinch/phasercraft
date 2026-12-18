import { RECIPES } from "@/types/game";
import type { Recipe } from "@/types/game";

// Schematic drops (Blacksmith Step 4b, docs/ROADMAP.md). A `schematic` loot-table
// entry drops one schematic; picking it up teaches an unlearnt recipe, rolled at
// collect against the recipes known then, weighted by the dropper's tier.

// Drop rates for the `schematic` loot-table entry, in `Enemy.dropLoot`'s "drops
// per kill x 100" units: 1% from a regular mob, exactly one from a miniboss.
export const SCHEMATIC_DROP_RATE = { mob: 1, miniboss: 100 } as const;

// Species tiers run 1–6 (`tier` in config/enemies/, #598); a dropper outside that
// range rolls as the nearest end.
export const SCHEMATIC_TIER_RANGE = { min: 1, max: 6 } as const;

// Each recipe's relative chance of being the one a schematic teaches, by its
// result's quality and the dropper's tier: low tiers lean fine, high tiers lean
// epic, rare is steady. Placeholder balance (maintainer-agreed shape).
export const SCHEMATIC_QUALITY_WEIGHTS: Record<string, (tier: number) => number> = {
    fine: (tier) => 7 - tier,
    rare: () => 3,
    epic: (tier) => tier,
};

/** `tier` clamped to SCHEMATIC_TIER_RANGE. */
export const clampTier = (tier: number) =>
    Math.min(SCHEMATIC_TIER_RANGE.max, Math.max(SCHEMATIC_TIER_RANGE.min, tier));

/** A recipe's weight in a schematic roll from a dropper of `tier`. */
export const schematicWeight = (recipe: Recipe, tier: number): number =>
    Math.max(0, SCHEMATIC_QUALITY_WEIGHTS[recipe.result.quality]?.(clampTier(tier)) ?? 0);

/**
 * The recipe a schematic teaches: `roll` in [0, 1) walks the unlearnt recipes,
 * each taking a share of the range in proportion to its weight. `undefined`
 * when every recipe is already known — the schematic pays out coins instead.
 */
export const rollSchematic = (
    known: readonly string[],
    tier: number,
    roll: number = Math.random()
): string | undefined => {
    const pool = RECIPES.filter((r) => !known.includes(r.id))
        .map((recipe) => [recipe.id, schematicWeight(recipe, tier)] as const)
        .filter(([, weight]) => weight > 0);
    const total = pool.reduce((sum, [, weight]) => sum + weight, 0);
    if (total <= 0) return undefined;

    let left = roll * total;
    for (const [id, weight] of pool) {
        if (left < weight) return id;
        left -= weight;
    }
    // Only float rounding at the very top of the range gets here.
    return pool[pool.length - 1]![0];
};
