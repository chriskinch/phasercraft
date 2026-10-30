import { SPELL_VALUES } from "@/lib/spellValues";

/** Veilstep's per-bane bonuses; `baneCount` counts distinct active banes. */
export function veilstepStrikeModifiers(baseCritChance: number, baneCount: number) {
    return {
        critChance: Math.min(
            100,
            baseCritChance + SPELL_VALUES.Veilstep.critPointsPerBane * baneCount
        ),
        damageMultiplier:
            SPELL_VALUES.Veilstep.baseDamageMultiplier *
            (1 + SPELL_VALUES.Veilstep.damageBonusPerBane) ** baneCount,
    };
}
