import type { Time } from "phaser";
import type Enemy from "@entities/Enemy/Enemy";
import type { EffectValue } from "@entities/UI/StatusEffects";
import type { HasteAbilityDef } from "@/types/game";
import type { AbilityHandle } from "./types";
import { ENEMY_DEAD, alliesInRadius } from "./allies";

// How often a haster rescans who is in range (ms).
export const HASTE_SCAN_MS = 250;

/**
 * The haste boon as stat modifiers off each ally's base stats: speed ×
 * `speed`; attack_speed (seconds between attacks) ÷ `attack_speed`.
 */
export function hasteBoon(def: HasteAbilityDef): Record<string, EffectValue> {
    return {
        speed: (base: number) => base * (def.speed - 1),
        attack_speed: (base: number) => base / def.attack_speed - base,
    };
}

/**
 * haste (#629): allies within `radius` carry this enemy's haste boon (through
 * their Banes) while in range. Rescanned every HASTE_SCAN_MS on the scene
 * clock; every boon it granted is cleared when this enemy dies, despawns or
 * the scene shuts down.
 */
export function attachHaste(enemy: Enemy, def: HasteAbilityDef): AbilityHandle {
    const boon = hasteBoon(def);
    const hasted = new Set<Enemy>();
    let released = false;

    const scan = (): void => {
        if (released || !enemy.alive) return;
        const inRange = new Set(alliesInRadius(enemy, def.radius));
        hasted.forEach((ally) => {
            if (inRange.has(ally)) return;
            ally.banes.clearBoon(enemy);
            hasted.delete(ally);
        });
        inRange.forEach((ally) => {
            if (hasted.has(ally)) return;
            ally.banes.setBoon(enemy, boon);
            hasted.add(ally);
        });
    };

    const timer: Time.TimerEvent = enemy.scene.time.addEvent({
        delay: HASTE_SCAN_MS,
        callback: scan,
        loop: true,
    });

    const release = (): void => {
        if (released) return;
        released = true;
        timer.remove();
        enemy.off(ENEMY_DEAD, release);
        hasted.forEach((ally) => ally.banes.clearBoon(enemy));
        hasted.clear();
    };

    enemy.once(ENEMY_DEAD, release);

    return { kind: "haste", cleanup: release };
}
