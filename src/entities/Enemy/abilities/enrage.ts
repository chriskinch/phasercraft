import type Enemy from "@entities/Enemy/Enemy";
import { maintain } from "@entities/Effects/maintain";
import type { EnrageAbilityDef } from "@/types/game";
import type { AbilityHandle } from "./types";

/**
 * enrage (#622): a maintained self-buff (#639). While health is at or below
 * `threshold` × max, speed is multiplied by `speed`; it lapses once health
 * (or the ratio, if max health changes) is back above the threshold.
 */
export function attachEnrage(enemy: Enemy, def: EnrageAbilityDef): AbilityHandle {
    const stats = { speed: (base: number) => base * (def.speed - 1) };
    const stop = maintain(enemy.scene.time, () => {
        if (!enemy.alive) return;
        const { value, max } = enemy.health.stats;
        if (value <= 0 || value > def.threshold * max) return;
        enemy.effects?.apply({ id: "enrage", source: enemy, stats });
    });
    return { kind: "enrage", cleanup: stop };
}
