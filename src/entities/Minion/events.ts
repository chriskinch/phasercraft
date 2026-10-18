/**
 * Emitted on the scene when an enemy's attack lands on a minion (#731):
 * (damage, combat_type, attacker: Enemy, minion: Minion). The minion's own
 * counterpart of "enemy:attack" (which is a hit on the player), so on-hit
 * abilities treat both alike.
 */
export const ENEMY_HIT_MINION = "enemy:hit-minion";
