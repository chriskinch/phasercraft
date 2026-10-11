import type Enemy from "@entities/Enemy/Enemy";
import type { StatusEffect } from "@entities/UI/StatusEffects";
import type { EnrageAbilityDef } from "@/types/game";
import type { AbilityHandle } from "./types";

// Resource emits this on its own emitter whenever the value changes.
const HEALTH_CHANGE = "change";

/**
 * Applies the enrage buff. It multiplies `base_stats` (not just `stats`) so it
 * survives `Banes.calculate`, which rebuilds `stats` from `base_stats`; then
 * recalculates through the banes so any active bane re-applies on top.
 */
export function applyEnrage(enemy: Enemy, def: EnrageAbilityDef): void {
    enemy.base_stats.speed *= def.speed;
    enemy.banes.calculate(enemy.banes.getChildren() as StatusEffect[]);
}

/**
 * enrage (#622): once health drops to `threshold` × max, the enemy's speed is
 * multiplied by `speed` — once only, never stacking. Watches the enemy's health
 * for changes; the listener goes as soon as it fires, or on cleanup.
 */
export function attachEnrage(enemy: Enemy, def: EnrageAbilityDef): AbilityHandle {
    const health = enemy.health;
    let released = false;

    const release = (): void => {
        if (released) return;
        released = true;
        health.off(HEALTH_CHANGE, check);
    };

    function check(): void {
        if (released || !enemy.alive) return;
        const { value, max } = health.stats;
        if (value <= 0 || value > def.threshold * max) return;
        release();
        applyEnrage(enemy, def);
    }

    health.on(HEALTH_CHANGE, check);

    return { kind: "enrage", cleanup: release };
}
