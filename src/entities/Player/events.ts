import type Player from "./Player";
import type Enemy from "@entities/Enemy/Enemy";

/** Scene event: modify a basic attack at launch, before its critical multiplier (#716). */
export const PLAYER_WEAPON_ATTACK = "player:weapon-attack";

/**
 * Mutable, weapon-only payload. Listeners may change power and crit, never global
 * stats. A one-use owner must consume itself synchronously in this event, before
 * melee damage or projectile creation. Release listeners in the owner's cleanup().
 * Ranged attacks snapshot the resulting damage and crit until impact.
 */
export interface PlayerWeaponAttack {
    readonly player: Player;
    readonly target: Enemy;
    power: number;
    crit: boolean;
}
