import type { PassiveType } from "@/types/game";
import type { EffectValue } from "./StatusEffects";

// One data-defined status-effect shape (#624). Player banes use it today;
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

export const BANE_KINDS = ["poison", "burn", "slow", "weaken"] as const;
export type BaneKind = (typeof BANE_KINDS)[number];
/** Enemy-only interaction kinds do not add player bane defaults. */
export type EnemyBaneKind = BaneKind | "doom";

export type BaneDef = EffectDef<BaneKind>;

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
export const BANE_DEFS: Readonly<Record<BaneKind, BaneDef>> = {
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

/** Damage-over-time kinds an enemy can carry (#702). Interaction tags, not spell names. */
export const DOT_KINDS = ["burn", "poison", "bleed"] as const;
export type DotKind = (typeof DOT_KINDS)[number];

/** Who applied a DoT; ticks report it so player-owned damage can be counted (#704). */
export type DotSource = "player" | "enemy" | "minion";

/**
 * How re-application combines (maintainer-set per kind, #702):
 * - `refresh`: one instance; re-applying resets the remaining duration to
 *   `durationMs`, ticking stays on the first application's cadence.
 * - `independent`: every application is its own stack with its own
 *   `durationMs` timer; no refresh, no cap. Stacks tick together.
 * - `group`: stacks (up to `maxStacks`) share one timer of `durationMs`;
 *   every application after the first adds `extendMs`; all drop together.
 */
export type DotStacking = "refresh" | "independent" | "group";

export interface DotDef extends EffectDef<DotKind> {
    tick: DotTick;
    stacking: DotStacking;
    maxStacks?: number;
    extendMs?: number;
}

const POISON_TICK = BANE_DEFS.poison.tick ?? { damage: 0, intervalMs: 1000, type: "poison" };

/**
 * Enemy DoT defaults. Burn reuses the player BANE_DEFS values; poison its
 * cadence and duration at 6 per stack; bleed is enemy-only. Damage per tick
 * is per stack. Spells may override damage and duration per application.
 */
export const ENEMY_DOT_DEFS: Readonly<Record<DotKind, DotDef>> = {
    burn: {
        ...BANE_DEFS.burn,
        kind: "burn",
        tick: BANE_DEFS.burn.tick ?? { damage: 20, intervalMs: 500, type: "burn" },
        stacking: "refresh",
    },
    poison: {
        ...BANE_DEFS.poison,
        kind: "poison",
        tick: { ...POISON_TICK, damage: 6 },
        stacking: "independent",
    },
    bleed: {
        kind: "bleed",
        durationMs: 5000,
        tick: { damage: 8, intervalMs: 1000, type: "bleed" },
        stacking: "group",
        maxStacks: 5,
        extendMs: 1000,
    },
};

/** What a caller passes to apply(): the kind, optionally overriding its defaults. */
export type BaneRequest = { kind: BaneKind } & Partial<Omit<BaneDef, "kind">>;

export const resolveBane = (request: BaneRequest): BaneDef => ({
    ...BANE_DEFS[request.kind],
    ...request,
});

/** Read-only Redux mirror of one active player bane, for the HUD. */
/** Read-only Redux mirror of one active player boon, for the HUD. */
export interface ActiveBoon {
    /** Its spell's `atlas-icons` frame. */
    icon: string;
    durationMs: number;
    /** Scene-clock time (scene.time.now, pause-aware) at which it expires. */
    expiresAt: number;
}

/** Read-only Redux mirror of one live stacking buff (Devotion), for the HUD. */
export interface ActiveStack {
    /** The passive's id, e.g. "Devotion". */
    passive: PassiveType;
    stacks: number;
}

/** Control states a holder can carry (#639): shown like banes in the HUD. */
export type ControlKind = "stun" | "root" | "frozen";

export interface ActiveBane {
    kind: BaneKind | ControlKind;
    durationMs: number;
    /** Scene-clock time (scene.time.now, pause-aware) at which it expires. */
    expiresAt: number;
}
