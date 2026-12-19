import type Enemy from "@entities/Enemy/Enemy";
import Coin from "@entities/Loot/Coin";
import CombatText from "@entities/UI/CombatText";
import store from "@store";
import { addCoins } from "@store/gameReducer";
import { playSfx } from "@services/sfx";
import type { CombatType, StealAbilityDef } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import type { AbilityHandle } from "./types";

// Emitted on the scene by Enemy.attack() when a melee swing lands or a ranged
// bolt impacts: (damage, combat_type, attacker).
const ENEMY_ATTACK = "enemy:attack";
// The enemy emits this on its own emitter when its health runs out.
const ENEMY_DEAD = "enemy:dead";

// The "-Ng" text shown when coins are stolen.
const STOLEN_TINT = 0xffcc33;

// Stolen coins spill back out as at most this many pickups.
export const MAX_STOLEN_PICKUPS = 5;

/**
 * Coins a steal takes from a player holding `coins`: `fraction` of them,
 * rounded down, at least 1 and at most `max`, never more than they hold.
 */
export function stealAmount(coins: number, def: Pick<StealAbilityDef, "fraction" | "max">): number {
    const held = Math.max(0, Math.floor(coins));
    if (held === 0) return 0;
    return Math.min(held, def.max, Math.max(1, Math.floor(held * def.fraction)));
}

/**
 * Splits `total` coins into at most `pickups` near-equal whole values, largest
 * first, that sum to `total`. Empty when there is nothing to drop.
 */
export function splitCoins(total: number, pickups: number = MAX_STOLEN_PICKUPS): number[] {
    const count = Math.min(Math.max(0, Math.floor(total)), pickups);
    if (count === 0) return [];
    const base = Math.floor(total / count);
    const extra = total - base * count;
    return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
}

/** The player's purse, read from and taken out of Redux. A seam for tests. */
export interface Purse {
    coins(): number;
    take(amount: number): void;
}

/** Side effects of a steal: feedback when it lands, the coins back on death. */
export interface StealEffects {
    stolen(enemy: Enemy, amount: number): void;
    drop(enemy: Enemy, values: number[]): void;
}

const storePurse: Purse = {
    coins: () => store.getState().game.coins,
    take: (amount) => {
        store.dispatch(addCoins(-amount));
    },
};

export const sceneEffects: StealEffects = {
    stolen: (enemy, amount) => {
        const player = (enemy.scene as GameSceneLike).player;
        playSfx("coin");
        if (!player) return;
        // Gold, a little above the damage numbers, so the theft reads apart from the hit.
        new CombatText(enemy.scene, {
            x: player.x,
            y: player.y - 12,
            value: `-${amount}g`,
        }).setTint(STOLEN_TINT);
    },
    // No bestiary `source`: these are the player's own coins, not a drop.
    drop: (enemy, values) => {
        values.forEach((value) => {
            const coin = new Coin({ scene: enemy.scene, x: enemy.x, y: enemy.y });
            coin.value = value;
        });
    },
};

/**
 * steal (#1099): each of this enemy's attacks to land on the player takes
 * stealAmount() of their coins, at most `def.count` times and once every
 * `def.cooldown` s (scene clock); a hit on a broke player takes nothing and
 * starts no cooldown. After the last steal the enemy retreats: it runs from
 * the player until `def.distance` px away, and again whenever they close in.
 * If it dies, everything it stole spills back out where it fell, on top of its
 * own loot; a despawn keeps it. Hits on minions steal nothing.
 */
export function attachSteal(
    enemy: Enemy,
    def: StealAbilityDef,
    purse: Purse = storePurse,
    effects: StealEffects = sceneEffects
): AbilityHandle {
    // Captured now: cleanup can run on SHUTDOWN after `enemy.scene` is cleared.
    const scene = enemy.scene as GameSceneLike;
    const events = scene.events;
    const clock = scene.time;
    let released = false;
    let steals = 0;
    let stolen = 0;
    let readyAt = -Infinity;

    function onAttack(_damage: number, _type: CombatType, attacker?: Enemy): void {
        if (released || steals >= def.count || attacker !== enemy) return;
        if (!scene.player?.alive || clock.now < readyAt) return;
        const amount = stealAmount(purse.coins(), def);
        if (amount === 0) return;
        steals += 1;
        stolen += amount;
        readyAt = clock.now + def.cooldown * 1000;
        purse.take(amount);
        effects.stolen(enemy, amount);
        if (steals < def.count) return;
        events.off(ENEMY_ATTACK, onAttack);
        enemy.retreat_distance = def.distance;
    }

    function onDead(): void {
        if (released) return;
        const amount = stolen;
        release();
        if (amount > 0) effects.drop(enemy, splitCoins(amount));
    }

    function release(): void {
        if (released) return;
        released = true;
        events.off(ENEMY_ATTACK, onAttack);
        enemy.off(ENEMY_DEAD, onDead);
        enemy.retreat_distance = null;
    }

    events.on(ENEMY_ATTACK, onAttack);
    enemy.once(ENEMY_DEAD, onDead);

    return { kind: "steal", cleanup: release };
}
