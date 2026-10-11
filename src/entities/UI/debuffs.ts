import type { EffectValue } from "./StatusEffects";

// One data-defined status-effect shape (#624). Player debuffs use it today;
// it carries no Player- or Redux-specific fields so enemy banes (and later
// boons, #639) can be described the same way.

/** A damage-over-time pulse: `damage` every `intervalMs` while the effect lasts. */
export interface DotTick {
    damage: number;
    intervalMs: number;
    /** Combat-text type (a COMBAT_COLOURS key) the tick is shown as. */
    type: string;
}

export interface EffectDef<TKind extends string = string> {
    kind: TKind;
    durationMs: number;
    /**
     * Stat deltas while active, keyed by stat name: a flat number or a
     * function of the current stat (e.g. `(s) => -s * 0.4`). Resolved on
     * read, never written into the stats, so expiry reverts them exactly.
     */
    stats?: Record<string, EffectValue>;
    tick?: DotTick;
}

export const DEBUFF_KINDS = ["poison", "burn", "slow", "weaken"] as const;
export type DebuffKind = (typeof DEBUFF_KINDS)[number];

export type DebuffDef = EffectDef<DebuffKind>;

/**
 * PLACEHOLDER balance values — the maintainer owns the real numbers. For scale:
 * player health_max is 800–1300 and enemy hits land for roughly 25–150.
 *
 * - poison: 10 damage every 1000ms for 8s (8 ticks, 80 total)
 * - burn:   20 damage every 500ms for 3s (6 ticks, 120 total)
 * - slow:   −40% move speed for 3s
 * - weaken: −25% attack_power and magic_power for 5s. magic_power also scales
 *           heals (Spell.setValue), so weaken currently lowers healing too.
 */
export const DEBUFF_DEFS: Readonly<Record<DebuffKind, DebuffDef>> = {
    poison: {
        kind: "poison",
        durationMs: 8000,
        tick: { damage: 10, intervalMs: 1000, type: "poison" },
    },
    burn: {
        kind: "burn",
        durationMs: 3000,
        tick: { damage: 20, intervalMs: 500, type: "burn" },
    },
    slow: {
        kind: "slow",
        durationMs: 3000,
        stats: { speed: (speed: number) => -speed * 0.4 },
    },
    weaken: {
        kind: "weaken",
        durationMs: 5000,
        stats: {
            attack_power: (power: number) => -power * 0.25,
            magic_power: (power: number) => -power * 0.25,
        },
    },
};

/** What a caller passes to apply(): the kind, optionally overriding its defaults. */
export type DebuffRequest = { kind: DebuffKind } & Partial<Omit<DebuffDef, "kind">>;

export const resolveDebuff = (request: DebuffRequest): DebuffDef => ({
    ...DEBUFF_DEFS[request.kind],
    ...request,
});

/** Read-only Redux mirror of one active player debuff, for the HUD. */
export interface ActiveDebuff {
    kind: DebuffKind;
    durationMs: number;
    /** Scene-clock time (scene.time.now, pause-aware) at which it expires. */
    expiresAt: number;
}
