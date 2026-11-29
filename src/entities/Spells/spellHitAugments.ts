import { SPELL_DEFS } from "@/types/game";
import type { SpellType } from "@/types/game";
import { AUGMENT_PARAMS, schoolAugments } from "@/lib/augments";
import type { AugmentId, EpicAugmentId } from "@/types/augments";
import type { PlayerDamageEvent } from "@entities/Enemy/events";
import type Banes from "@entities/UI/Banes";

// The spell-hit augment hook (docs/specs/passives.md → Augment hook pattern):
// school-wide augments that react when a player spell hits an enemy directly.
// The one shared place for them: keyed by the hit's source (`kind: "spell"`,
// so DoT ticks, weapon, minion and thorns hits never trigger) and the spell's
// exact school (a fire epic is not a flare one). No spell names. The player
// calls it from its PLAYER_DAMAGE_DEALT listener.

/** What a hit augment touches on its target (the Enemy seam). */
export interface SpellHitTarget {
    banes: Pick<Banes, "hasDot" | "applyDot">;
}

type SpellHitAugment = (target: SpellHitTarget) => void;

/**
 * A passive-added burn (Kindling, Burning Retort). Never replaces a burn
 * (Rules → Burn never downgrades): on an already-burning target it does nothing.
 */
export function applyPassiveBurn(
    target: SpellHitTarget,
    { burnDurationSec, burnTickDamage }: { burnDurationSec: number; burnTickDamage: number }
): void {
    if (target.banes.hasDot("burn")) return;
    target.banes.applyDot({
        kind: "burn",
        source: "player",
        damage: burnTickDamage,
        durationMs: burnDurationSec * 1000,
    });
}

const ON_SPELL_HIT: Partial<Record<EpicAugmentId, SpellHitAugment>> = {
    kindling: (target) => applyPassiveBurn(target, AUGMENT_PARAMS.kindling),
};

/**
 * Runs the active school augments of the spell behind `event`, if it was a
 * player spell's direct hit. `augments` is only read for a spell hit.
 */
export function applySpellHitAugments(
    { source, target }: PlayerDamageEvent<SpellHitTarget>,
    augments: () => readonly AugmentId[]
): void {
    if (source.kind !== "spell" || !source.id) return;
    const def = SPELL_DEFS[source.id as SpellType] as (typeof SPELL_DEFS)[SpellType] | undefined;
    if (!def) return;
    for (const id of schoolAugments(augments(), def.school)) ON_SPELL_HIT[id]?.(target);
}
