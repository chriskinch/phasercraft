import type Enemy from "@entities/Enemy/Enemy";

// Emitted on the enemy's own emitter as its death starts (Enemy.death).
export const ENEMY_DEAD = "enemy:dead";

/**
 * Live allies of `enemy` (itself excluded) within `radius` px of it, from its
 * active group. One pass over the group's Set (getChildren() copies it).
 */
export function alliesInRadius(enemy: Enemy, radius: number): Enemy[] {
    const allies: Enemy[] = [];
    const radiusSq = radius * radius;
    for (const child of enemy.active_group.children) {
        const ally = child as Enemy;
        if (ally === enemy || !ally.alive) continue;
        const dx = ally.x - enemy.x;
        const dy = ally.y - enemy.y;
        if (dx * dx + dy * dy <= radiusSq) allies.push(ally);
    }
    return allies;
}
