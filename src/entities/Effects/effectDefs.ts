import type { EffectValue } from "@entities/UI/StatusEffects";
import { BANE_DEFS, ENEMY_DOT_DEFS } from "@entities/UI/baneDefs";
import type { BaneKind, DotKind, DotTick, EnemyBaneKind } from "@entities/UI/baneDefs";

// Unified status effects (#639): one data-defined format for buffs and debuffs
// on any entity. Callers apply by id with optional per-cast overrides.

/** How often a maintained effect (aura, condition) re-applies itself (ms). */
export const EFFECT_PULSE_MS = 250;
/** A maintained effect's duration: outlives one pulse, so it only lapses when not re-applied. */
export const MAINTAINED_DURATION_MS = 400;

export type EffectPolarity = "buff" | "debuff";

/**
 * How re-application combines:
 * - `refresh`: one instance per slot; re-applying replaces it and restarts its
 *   timer (a ticking one keeps its first application's cadence).
 * - `strongest`: one instance per (id, source); per stat, only the
 *   largest-magnitude delta among them applies.
 * Ticking effects only (#702):
 * - `independent`: every application is its own stack with its own timer;
 *   no refresh, no cap. Stacks tick together.
 * - `group`: stacks (up to `maxStacks`) share one timer; every application
 *   after the first adds `extendMs`; all drop together.
 */
export type EffectStacking = "refresh" | "strongest" | "independent" | "group";

/**
 * Crowd control. `root`: held in place (#698); `stun`: no moving or attacking;
 * `frozen`: a stun that is also immovable (#698); `taunt`: an enemy fights
 * the effect's source (a minion) and nothing else (Primal Bond, #958). Each
 * scales its duration by the target's cc_duration_mult.
 */
export type EffectCC = "slow" | "root" | "stun" | "frozen" | "taunt";

export interface EffectDefinition {
    id: EffectId;
    polarity: EffectPolarity;
    /** Unset for effects whose caster always gives the (level-scaled) duration. */
    durationMs?: number;
    /** Semantic interaction tag (e.g. `weaken`), independent of the id. */
    kind?: EnemyBaneKind | DotKind;
    cc?: EffectCC;
    /**
     * Stat deltas while active: a flat number or a function of the base stat
     * (e.g. `(s) => s * 0.5`). Resolved on read, never written into stats.
     */
    stats?: Record<string, EffectValue>;
    /** Extra damage the holder takes while active, whole percent (summed). */
    damageTakenPct?: number;
    /** A damage pulse every `intervalMs` while active (per stack). */
    tick?: DotTick;
    /** Defaults to `refresh`. */
    stacking?: EffectStacking;
    /** `group` stacking: the cap and the time each later application adds. */
    maxStacks?: number;
    extendMs?: number;
    /** One slot per source (as `strongest` always is), e.g. player vs enemy DoTs. */
    perSource?: boolean;
    /** Ticking `refresh` effects: a re-application restarts the tick cadence too. */
    retick?: boolean;
    /** Defaults to true: dispel() may remove it. */
    dispellable?: boolean;
}

export const EFFECT_IDS = [
    "haste",
    "enrage",
    "frostbolt",
    "rime-aegis",
    "undertow",
    "petrify",
    "charge",
    "battle-stomp",
    "verdict",
    "enfeeble",
    "thrall-slow",
    "thrall-weaken",
    "doom",
    "burn",
    "poison",
    "bleed",
    "root",
    "stun",
    "frozen",
    "taunt",
    "bane-poison",
    "bane-burn",
    "bane-slow",
    "bane-weaken",
    "boon",
] as const;
export type EffectId = (typeof EFFECT_IDS)[number];

function dotDef(kind: DotKind): EffectDefinition {
    const { durationMs, tick, stacking, maxStacks, extendMs } = ENEMY_DOT_DEFS[kind];
    return {
        id: kind,
        polarity: "debuff",
        kind,
        durationMs,
        tick,
        stacking,
        maxStacks,
        extendMs,
        perSource: true,
    };
}

/** The effect id of a player/minion bane kind. */
export function baneEffectId(kind: BaneKind): EffectId {
    return `bane-${kind}`;
}

function baneDef(kind: BaneKind): EffectDefinition {
    const { durationMs, stats, tick } = BANE_DEFS[kind];
    return {
        id: baneEffectId(kind),
        polarity: "debuff",
        kind,
        durationMs,
        stats,
        tick,
        retick: true,
    };
}

/** Stats (and spell durations) are per cast: the applying ability scales them. */
export const EFFECT_DEFS: Readonly<Record<EffectId, EffectDefinition>> = {
    haste: {
        id: "haste",
        polarity: "buff",
        durationMs: MAINTAINED_DURATION_MS,
        stacking: "strongest",
    },
    enrage: {
        id: "enrage",
        polarity: "buff",
        durationMs: MAINTAINED_DURATION_MS,
    },
    // Player spells on enemies (#639 slice 2): one instance per spell, a recast refreshes.
    frostbolt: { id: "frostbolt", polarity: "debuff", cc: "slow" },
    "rime-aegis": { id: "rime-aegis", polarity: "debuff", cc: "slow" },
    undertow: { id: "undertow", polarity: "debuff", cc: "slow" },
    petrify: { id: "petrify", polarity: "debuff", cc: "frozen" },
    charge: { id: "charge", polarity: "debuff", cc: "stun" },
    "battle-stomp": { id: "battle-stomp", polarity: "debuff", cc: "stun" },
    verdict: { id: "verdict", polarity: "debuff", cc: "stun" },
    enfeeble: { id: "enfeeble", polarity: "debuff", kind: "weaken" },
    "thrall-slow": { id: "thrall-slow", polarity: "debuff", kind: "slow", cc: "slow" },
    "thrall-weaken": { id: "thrall-weaken", polarity: "debuff", kind: "weaken" },
    // A delayed hit; Doom owns its timing and removes it (see Doom.ts).
    doom: { id: "doom", polarity: "debuff", kind: "doom" },
    // Enemy DoTs (#702): one slot per source, values from ENEMY_DOT_DEFS.
    burn: dotDef("burn"),
    poison: dotDef("poison"),
    bleed: dotDef("bleed"),
    // Roots (#698): each source holds its own; the enemy is free once none is left.
    root: { id: "root", polarity: "debuff", cc: "root", perSource: true },
    // Generic control on any holder (the player, #639 slice 3c), one per source.
    stun: { id: "stun", polarity: "debuff", cc: "stun", perSource: true },
    frozen: { id: "frozen", polarity: "debuff", cc: "frozen", perSource: true },
    // Taunt (#958): one per taunting minion (its source); Enemy.taunter() picks
    // the nearest live one, so a taunt from a beast that is gone never holds.
    taunt: { id: "taunt", polarity: "debuff", cc: "taunt", perSource: true },
    // Banes on the player and minions (#624), values from BANE_DEFS.
    "bane-poison": baneDef("poison"),
    "bane-burn": baneDef("burn"),
    // A shared hostile slot plus one per owner (applyOwnedSlow); the strongest applies.
    // A crowd control: its duration (never its strength) scales by cc_duration_mult.
    "bane-slow": { ...baneDef("slow"), cc: "slow", stacking: "strongest" },
    "bane-weaken": baneDef("weaken"),
    // Player self-buff spells (#639 slice 3): one per spell (its source), a recast refreshes.
    boon: { id: "boon", polarity: "buff", perSource: true },
};

/** What a caller passes to apply(): the id, its source and optional overrides. */
export interface EffectRequest {
    id: EffectId;
    /** Who applied it: an object, or a tag such as a DoT's `player`/`enemy`. */
    source?: object | string;
    durationMs?: number;
    /** Ticking effects: damage per tick for this application (its stack). */
    damage?: number;
    /** Overrides the definition's tick (damage, interval, combat-text type). */
    tick?: DotTick;
    stats?: Record<string, EffectValue>;
    /** Extra damage the holder takes while active, whole percent. */
    damageTakenPct?: number;
    /** Runs if this application is consumed (consume()), not on expiry or plain removal. */
    onConsumed?: () => void;
    /** Runs when refresh() restarts this application's duration. */
    onRefresh?: () => void;
}
