import type { EffectValue } from "@entities/UI/StatusEffects";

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

export interface EffectDefinition {
    id: EffectId;
    polarity: EffectPolarity;
    durationMs: number;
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

export const EFFECT_IDS = ["haste", "enrage"] as const;
export type EffectId = (typeof EFFECT_IDS)[number];

/** Stats are per cast: the applying ability scales them. */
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
};

/** What a caller passes to apply(): the id, its source and optional overrides. */
export interface EffectRequest {
    id: EffectId;
    source?: object;
    durationMs?: number;
    stats?: Record<string, EffectValue>;
}
