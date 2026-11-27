import { PASSIVE_DEFS, STAT_NAMES, isPassiveType } from "@/types/game";
import type { AugmentId, PassiveStat, PassiveType, PlayerStats, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import type { Ascension } from "@/config/classes";
import { isPassiveInactive } from "./passiveStatus";
import { conversionFor } from "./statConversion";

// The passive resolver (docs/specs/passives.md → Data model): pure and
// Phaser-free, the single source the UI and the runtime read. It sums the
// equipped, active passives; inactive ones (a legendary whose ability isn't
// slotted, an epic or legendary whose school the character lacks) contribute
// nothing. No caps (maintainer, for now).

// The existing player stats (STAT_NAMES), applied to the stat pipeline here.
export type PassiveStatName = (typeof STAT_NAMES)[keyof typeof STAT_NAMES];
// The passive-only pool, consumed by later seams (duration, resource, combat
// extras, CC reduction).
export type PassiveModName = Exclude<PassiveStat, PassiveStatName>;

const STAT_NAME_SET: ReadonlySet<string> = new Set(Object.values(STAT_NAMES));
const isStatName = (key: string): key is PassiveStatName => STAT_NAME_SET.has(key);

// The game-state paths the resolver reads: a change to any of them can change
// the resolved stats and augments.
export const PASSIVE_INPUT_PATHS = [
    "passiveLoadout",
    "learnedPassives",
    "abilityLoadout",
    "character",
    "ascension",
] as const;

// The slice of game state the resolver reads (GameState satisfies it).
export interface PassiveResolverInput {
    passiveLoadout: readonly (PassiveType | null)[];
    learnedPassives: readonly PassiveType[];
    abilityLoadout: readonly (SpellType | null)[];
    character: PlayerName | null;
    ascension: Ascension | null;
}

export interface ResolvedPassives {
    // Whole percent of the total stat, except `critical_chance` (points).
    stats: Partial<Record<PassiveStatName, number>>;
    // The new passive stats, summed (whole percent).
    mods: Partial<Record<PassiveModName, number>>;
    // Augments of the active epic and legendary passives, in slot order.
    augments: AugmentId[];
    // Equipped passives that have no effect right now, in slot order.
    inactive: PassiveType[];
}

// The distinct, learned passives in the loadout, in slot order. Passives are
// unique by id; a duplicate or unlearned id (only a bad save) counts once / never.
const equippedPassives = ({ passiveLoadout, learnedPassives }: PassiveResolverInput) => {
    const seen = new Set<PassiveType>();
    for (const id of passiveLoadout) {
        if (id === null || !isPassiveType(id) || !learnedPassives.includes(id)) continue;
        seen.add(id);
    }
    return [...seen];
};

export const resolvePassives = (input: PassiveResolverInput): ResolvedPassives => {
    const resolved: ResolvedPassives = { stats: {}, mods: {}, augments: [], inactive: [] };
    for (const id of equippedPassives(input)) {
        if (isPassiveInactive(id, input)) {
            resolved.inactive.push(id);
            continue;
        }
        const def = PASSIVE_DEFS[id];
        for (const [key, value] of Object.entries(def.stats)) {
            if (typeof value !== "number") continue;
            const bucket: Record<string, number> = isStatName(key) ? resolved.stats : resolved.mods;
            bucket[key] = (bucket[key] ?? 0) + value;
        }
        if (def.augment) resolved.augments.push(def.augment);
    }
    return resolved;
};

// Applies resolved passive stat bonuses to the total stats (base + gear +
// boons). `critical_chance` adds points. A percent bonus scales the stat up,
// except for the interval stats (`attack_speed`, `health_regen_rate`, where
// lower is faster): those shrink by the percent, as Focus's attack-speed boon
// does. Stats the player doesn't have are left alone. Pure: returns a copy, or
// `stats` itself when there is nothing to apply.
export const applyPassiveStats = (
    stats: PlayerStats,
    bonus: ResolvedPassives["stats"]
): PlayerStats => {
    const entries = Object.entries(bonus).filter(
        (entry): entry is [PassiveStatName, number] =>
            typeof entry[1] === "number" && entry[1] !== 0 && typeof stats[entry[0]] === "number"
    );
    if (!entries.length) return stats;
    const next: PlayerStats = { ...stats };
    for (const [key, value] of entries) {
        const total = stats[key] as number;
        if (key === STAT_NAMES.CRITICAL_CHANCE) next[key] = total + value;
        else if (!conversionFor(key).higherIsBetter) next[key] = total * (1 - value / 100);
        else next[key] = total * (1 + value / 100);
    }
    return next;
};

// The resource-pool mods (S3), as % of the total after gear and boons:
// `resource_max` raises `resource_max`, `resource_regen` raises
// `resource_regen_value` (the amount per regen tick). Health is untouched.
// Keys the stats don't have are left alone. Pure: returns a copy, or `stats`
// itself when there is nothing to apply.
const RESOURCE_MODS = [
    ["resource_max", "resource_max"],
    ["resource_regen", "resource_regen_value"],
] as const satisfies readonly (readonly [PassiveModName, keyof PlayerStats])[];

export const applyPassiveMods = (
    stats: PlayerStats,
    mods: ResolvedPassives["mods"]
): PlayerStats => {
    let next = stats;
    for (const [mod, key] of RESOURCE_MODS) {
        const value = mods[mod];
        const total = stats[key];
        if (typeof value !== "number" || value === 0 || typeof total !== "number") continue;
        if (next === stats) next = { ...stats };
        next[key] = total * (1 + value / 100);
    }
    return next;
};

// The final player stats: `total` (base + gear + boons) with the state's
// active passives applied.
export const withPassiveStats = (total: PlayerStats, input: PassiveResolverInput): PlayerStats => {
    const { stats, mods } = resolvePassives(input);
    return applyPassiveMods(applyPassiveStats(total, stats), mods);
};

// CC-reduction seam (docs/specs/passives.md → Seams): the multiplier on the
// duration of control (stuns, roots, freezes, hostile slows) applied to the
// player. `cc_reduction` is whole percent; only the duration shortens, never a
// slow's strength (maintainer, as for boss resistance). No caps: 100% or more
// is immunity (a zero duration is not applied).
export const ccDurationMultFor = (input: PassiveResolverInput): number =>
    Math.max(0, 1 - (resolvePassives(input).mods.cc_reduction ?? 0) / 100);

// Character-screen order of the passive-only stats (F9 design review): combat
// first, then effect strength, then resource.
export const PASSIVE_TOTAL_ORDER: readonly PassiveModName[] = [
    "cooldown_reduction",
    "damage_reduction",
    "lifesteal",
    "cc_reduction",
    "crit_damage",
    "thorns",
    "effect_duration",
    "healing_done",
    "shield_strength",
    "resource_regen",
    "resource_max",
    "cost_reduction",
];

export interface PassiveTotal {
    stat: PassiveModName;
    // Whole percent, summed over the active passives.
    value: number;
}

// The passive-only stats as the Character screen lists them: the stacked
// totals of the active passives, in PASSIVE_TOTAL_ORDER, zero rows left out
// (maintainer, F9). Takes resolved `mods` so a caller can memoise on them.
export const passiveTotalsFrom = (mods: ResolvedPassives["mods"]): PassiveTotal[] =>
    PASSIVE_TOTAL_ORDER.flatMap((stat) => {
        const value = mods[stat] ?? 0;
        return value !== 0 ? [{ stat, value }] : [];
    });

export const passiveTotals = (input: PassiveResolverInput): PassiveTotal[] =>
    passiveTotalsFrom(resolvePassives(input).mods);
