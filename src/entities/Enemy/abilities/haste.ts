import type Enemy from "@entities/Enemy/Enemy";
import type { EffectValue } from "@entities/UI/StatusEffects";
import { maintain } from "@entities/Effects/maintain";
import type { HasteAbilityDef } from "@/types/game";
import type { AbilityHandle } from "./types";
import { ENEMY_DEAD, alliesInRadius } from "./allies";

/**
 * The haste buff as stat deltas off each ally's base stats: speed ×
 * `speed`; attack_speed (seconds between attacks) ÷ `attack_speed`.
 */
export function hasteStats(def: HasteAbilityDef): Record<string, EffectValue> {
    return {
        speed: (base: number) => base * (def.speed - 1),
        attack_speed: (base: number) => base / def.attack_speed - base,
    };
}

/**
 * haste (#629): a maintained buff (#639). Every pulse, allies within
 * `radius` get this enemy's haste; it lapses once they leave range or this
 * enemy dies, despawns or the scene shuts down.
 */
export function attachHaste(enemy: Enemy, def: HasteAbilityDef): AbilityHandle {
    const stats = hasteStats(def);
    const stop = maintain(enemy.scene.time, () => {
        if (!enemy.alive) return;
        for (const ally of alliesInRadius(enemy, def.radius)) {
            ally.effects?.apply({ id: "haste", source: enemy, stats });
        }
    });

    const release = (): void => {
        stop();
        enemy.off(ENEMY_DEAD, release);
    };
    enemy.once(ENEMY_DEAD, release);

    return { kind: "haste", cleanup: release };
}
