import type Player from "./Player";
import type Enemy from "@entities/Enemy/Enemy";

/** Scene event: a telegraphed move connected with the player (#1226); carries the enemy. */
export const PLAYER_STRUCK = "player:struck";

/** Scene event: snapshot basic-attack modifiers before calculating damage (#766). */
export const PLAYER_WEAPON_ATTACK = "player:weapon-attack";

/**
 * Mutable, weapon-only payload. Listeners set crit/damageMultiplier here without
 * changing global stats or consuming their effect. One-use owners consume on the
 * existing `player:attack` event, after melee damage or projectile launch. Owners
 * release both listeners in cleanup(). Ranged attacks retain the resulting damage
 * and crit until impact, even after the owner is consumed or expires.
 */
export interface WeaponHit {
    damageMultiplier: number;
    crit: boolean;
}

export interface PlayerWeaponAttack extends WeaponHit {
    readonly player: Player;
    readonly target: Enemy;
    /** Captured at launch; runs only when a live target is actually hit. */
    prepareHit?(target: Enemy, hit: WeaponHit): void;
}
