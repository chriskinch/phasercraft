import { SPELL_DEFS } from "@/types/game";
import type { SpellType } from "@/types/game";
import type { AnySchool } from "@/config/classes";
import {
    AUGMENT_PARAMS,
    schoolAugments,
    schoolBonuses,
    summonStatsMultiplier,
} from "@/lib/augments";
import type { AugmentId, EpicAugmentId } from "@/types/augments";
import type { DeathContext } from "@entities/Enemy/death";
import type Minion from "./Minion";
import type { MinionSummon } from "./Allies";

// The minion augment hook (docs/specs/passives.md → Augment hook pattern):
// school-wide augments for minions a player spell raises. The one shared place
// for them: keyed by the minion's summon source (a spell) and that spell's
// exact school (an undead thrall is not a dark minion). No spell names. Allies
// calls it on every summon and on every enemy kill.

/** What a kill augment touches on a live minion (the Minion seam). */
export type KillAugmentMinion = Pick<Minion, "source" | "extendLifespan">;

type SummonAugment = (summon: MinionSummon) => MinionSummon;
type KillAugment = (minion: KillAugmentMinion) => void;

const ON_SUMMON: Partial<Record<EpicAugmentId, SummonAugment>> = {
    // Grave Pact: a timed minion lasts longer; an unlimited one stays unlimited.
    gravePact: (summon) => {
        if (summon.duration == null) return summon;
        const { minionDurationPct } = AUGMENT_PARAMS.gravePact;
        return { ...summon, duration: summon.duration * (1 + minionDurationPct / 100) };
    },
};

const ON_KILL: Partial<Record<EpicAugmentId, KillAugment>> = {
    // Grave Pact: every kill adds to each raised minion's remaining lifespan.
    gravePact: (minion) => minion.extendLifespan(AUGMENT_PARAMS.gravePact.killExtendSec),
};

/** The school of the spell a minion was summoned by; null for a non-spell source. */
export function summonSchool(source: string): AnySchool | null {
    const def = SPELL_DEFS[source as SpellType] as (typeof SPELL_DEFS)[SpellType] | undefined;
    return def?.school ?? null;
}

// The summon stats school bonus (Rootbound): the minion's attack power and max
// health scale by its source spell's school bonus (summed over that school's
// active epics, `schoolBonuses`), snapshotted at summon. Speed, reach, attack
// interval and regen are left alone.
function scaleSummonStats(summon: MinionSummon, multiplier: number): MinionSummon {
    if (multiplier === 1) return summon;
    const { stats } = summon;
    return {
        ...summon,
        stats: {
            ...stats,
            attack_power: stats.attack_power * multiplier,
            health_max: stats.health_max * multiplier,
        },
    };
}

/**
 * `summon` with the active school augments of its source spell applied: the
 * school's summon stats bonus, then each epic's own summon augment.
 */
export function applySummonAugments(
    summon: MinionSummon,
    augments: () => readonly AugmentId[]
): MinionSummon {
    const school = summonSchool(summon.source);
    if (!school) return summon;
    const active = augments();
    const scaled = scaleSummonStats(summon, summonStatsMultiplier(schoolBonuses(active, school)));
    return schoolAugments(active, school).reduce(
        (next, id) => ON_SUMMON[id]?.(next) ?? next,
        scaled
    );
}

/**
 * Runs the active school augments of each live minion's source spell for a
 * kill by the player or a minion. `augments` is only read when one counts.
 */
export function applyKillAugments(
    { killer }: Pick<DeathContext, "killer">,
    minions: readonly KillAugmentMinion[],
    augments: () => readonly AugmentId[]
): void {
    if ((killer !== "player" && killer !== "minion") || minions.length === 0) return;
    const active = augments();
    if (active.length === 0) return;
    for (const minion of minions) {
        const school = summonSchool(minion.source);
        if (!school) continue;
        for (const id of schoolAugments(active, school)) ON_KILL[id]?.(minion);
    }
}
