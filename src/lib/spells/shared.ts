// Shared by the per-spell value files in this folder and by spellValues.ts.
import type { EffectStrengthKind } from "../effectBonuses";

export interface SpellValueOptions {
    base: number;
    key: string;
    reducer?: (value: number) => number;
    // A heal or a shield: scaled by the player's healing done / shield
    // strength (docs/specs/passives.md → Seams). Unset: damage, untouched.
    kind?: EffectStrengthKind;
}

export const magic = (base: number): SpellValueOptions => ({ base, key: "magic_power" });
export const physical = (base: number): SpellValueOptions => ({ base, key: "attack_power" });
// Magic-scaled healing and shields, tagged for their effect-strength passive.
export const healing = (base: number): SpellValueOptions => ({ ...magic(base), kind: "healing" });
export const shield = (base: number): SpellValueOptions => ({ ...magic(base), kind: "shield" });

// What a spell's `duration` is (docs/specs/passives.md → Seams): an `effect`
// it applies (a boon, DoT/HoT or CC), which the effect-duration bonus extends,
// or a `channel` (the cast's length), a `delayed` hit or a minion's `lifetime`,
// which it leaves alone. `durationTick`: the interval (s) a ticking effect
// (DoT, HoT, per-second boon) ticks at, so the bonus keeps whole ticks.
// `durationCC: "slow"`: the effect is a slow, so its school's slow bonuses
// (slowDurationPct) extend it too and its speed cut takes slowStrengthPct.
// `durationCC: "root"`: the effect is a root, so its school's root-duration
// bonus (rootDurationPct) extends it too.
// `durationBoon`: the effect is a boon on the player, so its school's
// boon-duration bonus (boonDurationPct) extends it too.
export type DurationKind = "effect" | "channel" | "delayed" | "lifetime";
export interface DurationTags {
    durationKind?: DurationKind;
    durationTick?: number;
    durationCC?: "slow" | "root";
    durationBoon?: true;
}

// One spell's L1 values: duration tags plus its own named numbers.
export type SpellValues = DurationTags & Record<string, unknown>;
