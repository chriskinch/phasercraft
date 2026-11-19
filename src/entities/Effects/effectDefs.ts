import type { EffectValue } from "@entities/UI/StatusEffects";
import type { EnemyBaneKind } from "@entities/UI/baneDefs";

// Unified status effects (#639): one data-defined format for buffs and debuffs
// on any entity. Callers apply by id with optional per-cast overrides.

/** How often a maintained effect (aura, condition) re-applies itself (ms). */
export const EFFECT_PULSE_MS = 250;
/** A maintained effect's duration: outlives one pulse, so it only lapses when not re-applied. */
export const MAINTAINED_DURATION_MS = 400;

export type EffectPolarity = "buff" | "debuff";

/**
 * How re-application combines:
 * - `refresh`: one instance per id; re-applying replaces it and restarts its timer.
 * - `strongest`: one instance per (id, source); per stat, only the
 *   largest-magnitude delta among them applies.
 */
export type EffectStacking = "refresh" | "strongest";

/**
 * Crowd control. `stun`: no moving or attacking; `frozen`: a stun that is also
 * immovable (#698). Each scales its duration by the target's cc_duration_mult.
 */
export type EffectCC = "slow" | "stun" | "frozen";

export interface EffectDefinition {
    id: EffectId;
    polarity: EffectPolarity;
    /** Unset for effects whose caster always gives the (level-scaled) duration. */
    durationMs?: number;
    /** Semantic interaction tag (e.g. `weaken`), independent of the id. */
    kind?: EnemyBaneKind;
    cc?: EffectCC;
    /**
     * Stat deltas while active: a flat number or a function of the base stat
     * (e.g. `(s) => s * 0.5`). Resolved on read, never written into stats.
     */
    stats?: Record<string, EffectValue>;
    /** Defaults to `refresh`. */
    stacking?: EffectStacking;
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
] as const;
export type EffectId = (typeof EFFECT_IDS)[number];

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
};

/** What a caller passes to apply(): the id, its source and optional overrides. */
export interface EffectRequest {
    id: EffectId;
    source?: object;
    durationMs?: number;
    stats?: Record<string, EffectValue>;
    /** Runs if this application is consumed (consume()), not on expiry or plain removal. */
    onConsumed?: () => void;
}
