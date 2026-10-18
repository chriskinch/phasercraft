import type Enemy from "@entities/Enemy/Enemy";
import { BANE_DEFS } from "@entities/UI/baneDefs";
import type { BaneRequest } from "@entities/UI/baneDefs";
import type { EffectValue } from "@entities/UI/StatusEffects";
import type { CombatType, OnHitAbilityDef } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import type { AbilityHandle } from "./types";
import type Minion from "@entities/Minion/Minion";
import { ENEMY_HIT_MINION } from "@entities/Minion/events";

// Emitted on the scene by Enemy.attack() when a melee swing lands or a ranged
// bolt impacts: (damage, combat_type, attacker).
const ENEMY_ATTACK = "enemy:attack";

/**
 * The bane request an onHit def makes: its kind, with `durationMs` and
 * `magnitude` overriding the BANE_DEFS defaults where given. Magnitude is the
 * tick damage of a DoT bane, or the fraction taken off each stat a stat bane
 * affects (the same stats as its default).
 */
export function onHitBaneRequest(def: OnHitAbilityDef): BaneRequest {
    const request: BaneRequest = { kind: def.bane };
    if (def.durationMs !== undefined) request.durationMs = def.durationMs;
    const { magnitude } = def;
    if (magnitude === undefined) return request;
    const base = BANE_DEFS[def.bane];
    if (base.tick) request.tick = { ...base.tick, damage: magnitude };
    if (base.stats) {
        const stats: Record<string, EffectValue> = {};
        Object.keys(base.stats).forEach((key) => {
            stats[key] = (stat: number) => -stat * magnitude;
        });
        request.stats = stats;
    }
    return request;
}

/**
 * onHit (#625): each of the enemy's attacks that lands on the player (melee
 * swing, ranged bolt impact) applies `def.bane` with probability `def.chance` —
 * or, with `def.every`, only every Nth landed hit, from the first (#632).
 * Hits on a player minion (#731) count the same and bane the minion.
 * Listens for the scene's "enemy:attack" and ENEMY_HIT_MINION, filtered to
 * this enemy; the listeners go on cleanup, so a bolt still in flight when its
 * shooter dies lands without a bane.
 */
export function attachOnHit(
    enemy: Enemy,
    def: OnHitAbilityDef,
    random: () => number = Math.random
): AbilityHandle {
    // Captured now: cleanup can run on SHUTDOWN after `enemy.scene` is cleared.
    const scene = enemy.scene as GameSceneLike;
    const events = scene.events;
    const request = onHitBaneRequest(def);
    let released = false;
    // Landed hits so far, for `every`: the bane may land on hits 1, N+1, 2N+1…
    let hits = 0;

    function land(target: { banes: { apply(request: BaneRequest): void } }): void {
        const nth = hits++;
        if (def.every !== undefined && nth % def.every !== 0) return;
        if (def.chance < 1 && random() >= def.chance) return;
        target.banes.apply(request);
    }

    function onAttack(_damage: number, _type: CombatType, attacker?: Enemy): void {
        if (released || attacker !== enemy) return;
        const player = scene.player;
        if (!player?.alive) return;
        land(player);
    }

    function onMinionHit(
        _damage: number,
        _type: CombatType,
        attacker?: Enemy,
        minion?: Minion
    ): void {
        if (released || attacker !== enemy || !minion?.alive) return;
        land(minion);
    }

    events.on(ENEMY_ATTACK, onAttack);
    events.on(ENEMY_HIT_MINION, onMinionHit);

    return {
        kind: "onHit",
        cleanup: () => {
            if (released) return;
            released = true;
            events.off(ENEMY_ATTACK, onAttack);
            events.off(ENEMY_HIT_MINION, onMinionHit);
        },
    };
}
