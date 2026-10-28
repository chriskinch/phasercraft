import type { Time } from "phaser";
import type Enemy from "@entities/Enemy/Enemy";
import type { SummonAbilityDef } from "@/types/game";
import { minionHost, type AbilityHandle } from "./types";

/**
 * summon (#628): every `interval` seconds, while the summoner is alive and the
 * player is within its aggro radius, spawns up to `count` of `species` beside
 * it, never more than `cap` of its own minions alive at once. Runs on a looping
 * `scene.time` timer (pause-aware), removed on the summoner's death or cleanup.
 */
export function attachSummon(enemy: Enemy, def: SummonAbilityDef): AbilityHandle {
    // Captured now: `enemy.scene` is cleared once the enemy is destroyed.
    const scene = enemy.scene;
    const host = minionHost(scene);
    const minions = new Set<Enemy>();
    let timer: Time.TimerEvent | null = null;

    const release = (): void => {
        timer?.remove();
        timer = null;
        minions.clear();
    };

    const summon = (): void => {
        if (!enemy.alive) {
            release();
            return;
        }
        if (!host || !enemy.isInAggroDistance()) return;

        // Dead or despawned minions free their slot.
        minions.forEach((minion) => {
            if (!minion.alive) minions.delete(minion);
        });
        const room = Math.min(def.count, def.cap - minions.size);
        for (let i = 0; i < room; i++) {
            const minion = host.spawnMinion(def.species, enemy);
            if (minion) minions.add(minion);
        }
    };

    if (host) {
        timer = scene.time.addEvent({
            delay: def.interval * 1000,
            // Advance only the first iteration, preserving the full repeat cooldown.
            startAt: (def.interval - (def.initial_delay ?? def.interval)) * 1000,
            callback: summon,
            loop: true,
        });
    }

    return { kind: "summon", cleanup: release };
}
