import type Enemy from "@entities/Enemy/Enemy";
import type { AbilityKind, AbilityOf, EnemyType } from "@/types/game";

/**
 * What a handler hands back when it attaches an ability to an enemy. The enemy
 * keeps it and calls `cleanup()` from `Enemy.cleanup()` (DESTROY and scene
 * SHUTDOWN), so `cleanup()` must be idempotent and release everything the
 * handler registered: `scene.time` timers `.remove()`d, listeners on other
 * emitters `off()`'d with the same (event, fn, context).
 */
export interface AbilityHandle {
    readonly kind: AbilityKind;
    cleanup(): void;
}

export type AbilityHandler<K extends AbilityKind> = (
    enemy: Enemy,
    def: AbilityOf<K>
) => AbilityHandle;

// One handler per kind: a new kind in the AbilityDef union fails to compile
// until it is registered.
export type AbilityRegistry = { [K in AbilityKind]: AbilityHandler<K> };

export interface MinionSpawnOptions {
    // Its sprite drawn this many times its species' sprite scale (#633); the
    // body, hitbox and HUD stay regular-sized.
    scale?: number;
    // Replaces the minion's difficulty-scaled max health.
    health_max?: number;
}

/**
 * What summon/split (#628) need from the scene: a minion of `species` spawned
 * beside `parent` through the scene's regular spawn path, at the parent's
 * difficulty, counted towards the area's live cap. Null when it cannot spawn
 * (game over). Scenes without it (the town) spawn nothing.
 */
export interface MinionHost {
    spawnMinion(species: EnemyType, parent: Enemy, options?: MinionSpawnOptions): Enemy | null;
}

export function minionHost(scene: unknown): MinionHost | null {
    const host = scene as Partial<MinionHost> | null | undefined;
    return typeof host?.spawnMinion === "function" ? (host as MinionHost) : null;
}
