import type Enemy from "@entities/Enemy/Enemy";
import type { FleeAbilityDef } from "@/types/game";
import type { AbilityHandle } from "./types";
import { kiteCircling } from "../kite";

/**
 * flee (#629): the enemy keeps its distance from the player, kiting like a
 * Ranged enemy (the shared kite overrides its archetype's circling) once the
 * player is within `distance`. It only moves while the player is within its
 * aggro radius, so `distance` should sit inside that. Cleanup restores the
 * archetype's circling.
 */
export function attachFlee(enemy: Enemy, def: FleeAbilityDef): AbilityHandle {
    const circling_radius = enemy.circling_radius;
    let released = false;

    enemy.circling_radius = def.distance;
    enemy.kite = kiteCircling;

    const release = (): void => {
        if (released) return;
        released = true;
        if (enemy.kite === kiteCircling) enemy.kite = null;
        enemy.circling_radius = circling_radius;
    };

    return { kind: "flee", cleanup: release };
}
