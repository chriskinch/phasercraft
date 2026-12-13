import { describe, it, expect, vi } from "vitest";
import { Events } from "phaser";
import Enemy from "@entities/Enemy/Enemy";
import { kiteCircling } from "@entities/Enemy/kite";
import type { StealAbilityDef } from "@/types/game";
import { attachSteal, splitCoins, stealAmount, type Purse, type StealEffects } from "./steal";

// Constructor-free Enemy on the real prototype with its own real emitter; its
// scene is a real emitter (Enemy.attack() emits "enemy:attack" there) carrying
// a stub player. The purse and the scene side effects are injected.

const steal: StealAbilityDef = { kind: "steal", fraction: 0.1, max: 50, distance: 200 };

function makeEnemy(scene: { events: Events.EventEmitter; player: unknown }) {
    const enemy = Object.create(Enemy.prototype) as Enemy;
    const emitter = new Events.EventEmitter();
    Object.assign(enemy, {
        alive: true,
        scene,
        circling_radius: 50,
        kite: null,
        on: emitter.on.bind(emitter),
        once: emitter.once.bind(emitter),
        off: emitter.off.bind(emitter),
        emit: emitter.emit.bind(emitter),
    });
    return enemy;
}

function setup(coins = 100) {
    const events = new Events.EventEmitter();
    const player = { alive: true };
    const scene = { events, player };
    const enemy = makeEnemy(scene);
    const other = makeEnemy(scene);
    const wallet = { coins };
    const purse: Purse = {
        coins: () => wallet.coins,
        take: vi.fn((amount: number) => {
            wallet.coins -= amount;
        }),
    };
    const effects = { stolen: vi.fn(), drop: vi.fn() } satisfies StealEffects;
    const handle = attachSteal(enemy, steal, purse, effects);
    const hit = (by: Enemy = enemy) => events.emit("enemy:attack", 30, "melee", by);
    const die = () => enemy.emit("enemy:dead", enemy);
    return { events, player, enemy, other, wallet, purse, effects, handle, hit, die };
}

describe("stealAmount", () => {
    it("takes the fraction, rounded down", () => {
        expect(stealAmount(100, steal)).toBe(10);
        expect(stealAmount(259, steal)).toBe(25);
    });

    it("caps at max", () => {
        expect(stealAmount(10_000, steal)).toBe(50);
    });

    it("takes at least 1 coin, never more than the player holds", () => {
        expect(stealAmount(3, steal)).toBe(1);
        expect(stealAmount(1, steal)).toBe(1);
        expect(stealAmount(4, { fraction: 1, max: 50 })).toBe(4);
    });

    it("takes nothing from an empty (or negative) purse", () => {
        expect(stealAmount(0, steal)).toBe(0);
        expect(stealAmount(-5, steal)).toBe(0);
    });
});

describe("splitCoins", () => {
    it("splits into at most 5 pickups summing to the total", () => {
        expect(splitCoins(23)).toEqual([5, 5, 5, 4, 4]);
        expect(splitCoins(3)).toEqual([1, 1, 1]);
        expect(splitCoins(0)).toEqual([]);
    });
});

describe("steal", () => {
    it("takes coins on this enemy's first landed hit, then flees", () => {
        const { wallet, purse, effects, enemy, hit } = setup(100);

        hit();

        expect(purse.take).toHaveBeenCalledWith(10);
        expect(wallet.coins).toBe(90);
        expect(effects.stolen).toHaveBeenCalledWith(enemy, 10);
        expect(enemy.kite).toBe(kiteCircling);
        expect(enemy.circling_radius).toBe(200);
    });

    it("steals only once", () => {
        const { purse, hit } = setup(100);

        hit();
        hit();

        expect(purse.take).toHaveBeenCalledTimes(1);
    });

    it("ignores other enemies' hits", () => {
        const { purse, other, enemy, hit } = setup(100);

        hit(other);

        expect(purse.take).not.toHaveBeenCalled();
        expect(enemy.kite).toBeNull();
    });

    it("does not steal from, or flee, a broke player; a later hit can", () => {
        const { purse, wallet, enemy, hit } = setup(0);

        hit();
        expect(purse.take).not.toHaveBeenCalled();
        expect(enemy.kite).toBeNull();

        wallet.coins = 20;
        hit();
        expect(purse.take).toHaveBeenCalledWith(2);
    });

    it("does not steal from a dead player", () => {
        const { purse, player, hit } = setup(100);
        player.alive = false;

        hit();

        expect(purse.take).not.toHaveBeenCalled();
    });

    it("drops the stolen coins when killed", () => {
        const { effects, enemy, hit, die } = setup(100);

        hit();
        die();

        expect(effects.drop).toHaveBeenCalledTimes(1);
        expect(effects.drop).toHaveBeenCalledWith(enemy, [2, 2, 2, 2, 2]);
    });

    it("drops nothing extra when killed before stealing", () => {
        const { effects, die } = setup(100);

        die();

        expect(effects.drop).not.toHaveBeenCalled();
    });

    it("cleanup (despawn) keeps the coins, restores circling and is idempotent", () => {
        const { effects, enemy, handle, hit, die, purse } = setup(100);
        hit();

        handle.cleanup();
        handle.cleanup();
        die();
        hit();

        expect(effects.drop).not.toHaveBeenCalled();
        expect(purse.take).toHaveBeenCalledTimes(1);
        expect(enemy.kite).toBeNull();
        expect(enemy.circling_radius).toBe(50);
    });

    it("releases its scene listener on cleanup", () => {
        const { events, handle } = setup(100);
        const before = events.listenerCount("enemy:attack");

        handle.cleanup();

        expect(events.listenerCount("enemy:attack")).toBe(before - 1);
    });
});
