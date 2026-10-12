import type Enemy from "@entities/Enemy/Enemy";
import type { SplitAbilityDef } from "@/types/game";
import { minionHost, type AbilityHandle } from "./types";

// The enemy emits this on its own emitter when its health runs out.
const ENEMY_DEAD = "enemy:dead";

/**
 * split (#628): when the enemy dies (not when it despawns), spawns `count`
 * children of `species` where it fell, drawn `scale` times over, each with
 * `hp` × its max health. Children are minions: no loot, no XP, no abilities of
 * their own (so a splitting species never splits again).
 */
export function attachSplit(enemy: Enemy, def: SplitAbilityDef): AbilityHandle {
    const host = minionHost(enemy.scene);
    let released = false;

    const release = (): void => {
        if (released) return;
        released = true;
        enemy.off(ENEMY_DEAD, split);
    };

    function split(): void {
        if (released) return;
        release();
        if (!host) return;
        const health_max = Math.max(1, Math.round(enemy.base_stats.health_max * def.hp));
        for (let i = 0; i < def.count; i++) {
            host.spawnMinion(def.species, enemy, { scale: def.scale, health_max });
        }
    }

    enemy.once(ENEMY_DEAD, split);

    return { kind: "split", cleanup: release };
}
