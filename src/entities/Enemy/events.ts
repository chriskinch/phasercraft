import type { DotKind, DotSource } from "@entities/UI/baneDefs";

/** Scene event: one enemy DoT tick landed (#702). Payload: `DotTickEvent`. */
export const ENEMY_DOT_TICK = "enemy:dot-tick";

export interface DotTickEvent<TTarget = unknown> {
    target: TTarget;
    kind: DotKind;
    source: DotSource;
    /** Damage dealt by this tick (all stacks), before any absorb shield. */
    damage: number;
}

/** What kind of player-owned damage a hit was (#704); `thorns` is the passive reflect. */
export type DamageSourceKind = "weapon" | "spell" | "dot" | "minion" | "thorns";

/**
 * Where a player or allied minion hit came from, passed to `Enemy.hit({ source })`. `id` is
 * the spell's registry key (`SpellType`) for spells and the DoT kind for
 * ticks; unset for weapon and minion attacks. Reactions should key off `kind`, not `id`.
 */
export interface DamageSource {
    kind: DamageSourceKind;
    id?: string;
}

/** A player spell hit; `id` is the spell's `spellType` when it has one. */
export const spellSource = (id?: string): DamageSource =>
    id ? { kind: "spell", id } : { kind: "spell" };

/** The player's basic attack (melee swing or ranged projectile). */
export const WEAPON_SOURCE: DamageSource = Object.freeze({ kind: "weapon" });

/** Thorns (passives): melee damage reflected at the attacker. */
export const THORNS_SOURCE: DamageSource = Object.freeze({ kind: "thorns" });

/**
 * Scene event (#704): the player or their minions dealt damage to an enemy.
 * Fires exactly once per `Enemy.hit` credited to the player or a minion,
 * including their DoT ticks; enemy hits (including death blasts) never emit it. Payload:
 * `PlayerDamageEvent`. Listeners go on the scene emitter and are `off()`ed in
 * their owner's `cleanup()`.
 */
export const PLAYER_DAMAGE_DEALT = "player:damage-dealt";

export interface PlayerDamageEvent<TTarget = unknown> {
    target: TTarget;
    /** Health actually removed: after any absorb shield, capped at what it had. */
    amount: number;
    /** The hit's power as dealt, before absorb or overkill. */
    power: number;
    /** Damage type, e.g. "physical", "magic". */
    type: string;
    crit: boolean;
    source: DamageSource;
}
