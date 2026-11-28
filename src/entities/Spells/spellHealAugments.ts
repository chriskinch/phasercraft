import { SPELL_DEFS } from "@/types/game";
import type { SpellType } from "@/types/game";
import { AUGMENT_PARAMS, schoolAugments } from "@/lib/augments";
import { playerAugments } from "@helpers/playerAugments";
import type { AugmentId, EpicAugmentId } from "@/types/augments";
import type Health from "@entities/Resources/Health";
import type Player from "@entities/Player/Player";
import type Spell from "./Spell";

// The spell-heal augment hook (docs/specs/passives.md → Augment hook pattern):
// school-wide augments that react when a player spell heals the player. The
// one shared place for them: keyed by the healing spell's exact school (a
// light epic is not a holy or divine one). No spell names. Every spell heal on
// the player goes through `healFromSpell`, which applies the heal and then runs
// the hook with the overheal (healing past max health).

/** What a heal augment touches on the healed player (the Player seam). */
export type SpellHealTarget = Pick<Player, "health" | "shield">;

interface SpellHeal {
    /** The healing spell's registry key. */
    spellType?: SpellType;
    /** The healed player. */
    target: SpellHealTarget;
    /** Healing past max health (after every heal modifier); 0 when none. */
    overheal: number;
}

type SpellHealAugment = (heal: SpellHeal) => void;

const ON_SPELL_HEAL: Partial<Record<EpicAugmentId, SpellHealAugment>> = {
    // Radiance: the overheal becomes a shield, topping the shield up to at most
    // `shieldMaxHpPct` of max health. A bigger shield already up is left as is.
    radiance: ({ target, overheal }) => {
        const cap = Math.floor(
            (target.health.stats.max * AUGMENT_PARAMS.radiance.shieldMaxHpPct) / 100
        );
        const shield = target.shield.getValue();
        if (shield >= cap) return;
        target.shield.setValue(Math.min(cap, shield + overheal));
    },
};

/**
 * Runs the active school augments of the healing spell's exact school, if the
 * heal overflowed. `augments` is only read for an overheal by a known spell.
 */
export function applySpellHealAugments(
    heal: SpellHeal,
    augments: () => readonly AugmentId[] = playerAugments
): void {
    if (!(heal.overheal > 0) || !heal.spellType) return;
    const def = SPELL_DEFS[heal.spellType] as (typeof SPELL_DEFS)[SpellType] | undefined;
    if (!def) return;
    for (const id of schoolAugments(augments(), def.school)) ON_SPELL_HEAL[id]?.(heal);
}

/**
 * The spell-heal seam: heals `target` by `amount` (combat text `type`) for
 * `spell`, then runs the spell-heal augments when `target` is the spell's
 * player. Same heal as `target.health.adjustValue(amount, type, crit)`.
 */
export function healFromSpell(
    spell: Pick<Spell, "spellType" | "player">,
    target: SpellHealTarget,
    amount: number,
    crit?: boolean,
    type = "heal"
): void {
    // AssignResource("Health") always builds a Health; the union type just
    // doesn't know which resource this field holds.
    const overheal = (target.health as Health).adjustValue(amount, type, crit);
    if (target !== spell.player) return;
    applySpellHealAugments({ spellType: spell.spellType, target, overheal });
}
