import type Enemy from "@entities/Enemy/Enemy";
import type { AbilityKind, AbilityOf } from "@/types/game";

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
