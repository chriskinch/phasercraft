import { SPELL_DEFS } from "@/types/game";
import type { SpellType } from "@/types/game";
import type { AnySchool } from "@/config/classes";
import { AUGMENT_PARAMS, schoolAugments } from "@/lib/augments";
import type { AugmentId, EpicAugmentId } from "@/types/augments";
import type Spell from "./Spell";
import type { DamageReductionStack } from "@entities/Player/DamageReductionStacks";

// The spell-cast augment hook (docs/specs/passives.md → Augment hook pattern):
// school-wide augments that react when the player casts a spell. The one
// shared place for them: keyed by the cast spell's exact school (an arcane epic
// is not a lightning one). No spell names. The player calls it from its
// "spell:cast" listener, which every cast emits once it has paid and started
// its own cooldown.

/** What a cast augment touches on a slotted spell (the Spell seam). */
export type SpellCastSlot = Pick<Spell, "spellType" | "reduceCooldown">;

/** What a cast augment touches on the caster (the Player seam). */
export interface SpellCaster {
    /** Adds a stack of a short damage-reduction buff, keyed by `source`. */
    grantDamageReduction(source: string, stack: DamageReductionStack): void;
    /**
     * Raises the shield by `amount` (default: as far as it goes), up to
     * `maxHpPct` of max health. Never lowers a bigger shield.
     */
    topUpShield(maxHpPct: number, amount?: number): void;
}

interface SpellCast {
    /** The spell just cast. */
    spell: SpellCastSlot;
    /** Its exact school. */
    school: AnySchool;
    /** Every slotted spell, the cast one included. */
    spells: readonly SpellCastSlot[];
    /** The player who cast it. */
    caster: SpellCaster;
}

type SpellCastAugment = (cast: SpellCast) => void;

/** The exact school of a slotted spell; null for one with no registry entry. */
function spellSchool({ spellType }: SpellCastSlot): AnySchool | null {
    if (!spellType) return null;
    const def = SPELL_DEFS[spellType as SpellType] as (typeof SPELL_DEFS)[SpellType] | undefined;
    return def?.school ?? null;
}

const ON_SPELL_CAST: Partial<Record<EpicAugmentId, SpellCastAugment>> = {
    // Leyline: the other slotted spells of the cast's school come back sooner
    // (floored at ready). The cast spell keeps its fresh cooldown.
    leyline: ({ spell, school, spells }) => {
        const { cooldownCutSec } = AUGMENT_PARAMS.leyline;
        for (const other of spells) {
            if (other !== spell && spellSchool(other) === school)
                other.reduceCooldown(cooldownCutSec);
        }
    },
    // Devotion: each cast adds a stack of damage reduction (capped), and
    // restarts the shared timer.
    devotion: ({ caster }) => {
        const { damageReductionPct, durationSec, maxStacks } = AUGMENT_PARAMS.devotion;
        caster.grantDamageReduction("devotion", {
            pctPerStack: damageReductionPct,
            durationMs: durationSec * 1000,
            maxStacks,
        });
    },
    // Stonehide: each cast tops the shield up to a share of max health. A
    // bigger shield already up is left as is (it refreshes, never piles up).
    stonehide: ({ caster }) => {
        caster.topUpShield(AUGMENT_PARAMS.stonehide.shieldMaxHpPct);
    },
};

/**
 * Runs the active school augments of `spell`'s exact school for its cast.
 * `augments` is only read for a spell with a school.
 */
export function applySpellCastAugments(
    spell: SpellCastSlot,
    spells: readonly SpellCastSlot[],
    augments: () => readonly AugmentId[],
    caster: SpellCaster
): void {
    const school = spellSchool(spell);
    if (!school) return;
    for (const id of schoolAugments(augments(), school))
        ON_SPELL_CAST[id]?.({ spell, school, spells, caster });
}
